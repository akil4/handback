import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { PermitStatus } from "@/generated/prisma/client";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import { notifyPermitEvent } from "@/lib/notifications";
import { canApprovePermit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { optionalSignatureSchema } from "@/lib/signatures";
import {
  assertTransition,
  getApprovalQuorumStatus,
  type ApprovalRole,
} from "@/lib/state-machine";

const approveSchema = z.object({
  comment: z.string().trim().max(500).optional(),
  asRole: z.enum(["AREA_OWNER", "SAFETY_OFFICER"]).optional(),
  signatureData: optionalSignatureSchema,
});

class WorkflowError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  let body: unknown = {};
  const rawText = await request.text();
  if (rawText.trim()) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { error: "Request body must be valid JSON." },
        { status: 400 },
      );
    }
  }

  const parsed = approveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid approval payload." },
      { status: 400 },
    );
  }

  const { id } = await context.params;

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const permit = await tx.permit.findUnique({
        where: { id },
        select: {
          id: true,
          permitNumber: true,
          type: true,
          status: true,
          plannedStart: true,
          plannedEnd: true,
          requesterId: true,
          requester: { select: { email: true } },
          equipment: { select: { areaId: true } },
          approvals: {
            select: {
              approverId: true,
              role: true,
              decision: true,
            },
          },
        },
      });

      if (!permit) {
        throw new WorkflowError("Permit not found.", 404);
      }

      const permCheck = canApprovePermit(session, {
        requesterId: permit.requesterId,
        areaId: permit.equipment.areaId,
      });
      if (!permCheck.ok) {
        throw new WorkflowError(permCheck.error, 403);
      }

      if (permit.status !== "PENDING_APPROVAL") {
        const transitionCheck = assertTransition(permit.status, "APPROVED");
        throw new WorkflowError(
          transitionCheck.ok
            ? `Permit is not pending approval (current: ${permit.status}).`
            : transitionCheck.error,
          409,
        );
      }

      if (
        permit.approvals.some(
          (entry) =>
            entry.approverId === session.id && entry.decision === "APPROVED",
        )
      ) {
        throw new WorkflowError(
          "You have already recorded an approval for this permit. A second approver must sign off.",
          409,
        );
      }

      const currentQuorum = getApprovalQuorumStatus(permit.approvals);
      let recordedRole: ApprovalRole;

      if (session.role === "AREA_OWNER" || session.role === "SAFETY_OFFICER") {
        recordedRole = session.role;
      } else {
        const requestedRole = parsed.data.asRole;
        const candidate = requestedRole ?? currentQuorum.missingRoles[0];
        if (!candidate) {
          throw new WorkflowError(
            "All required approvals have already been recorded.",
            409,
          );
        }
        recordedRole = candidate;
      }

      if (!currentQuorum.missingRoles.includes(recordedRole)) {
        throw new WorkflowError(
          `${recordedRole} approval has already been recorded for this permit.`,
          409,
        );
      }

      const approval = await tx.permitApproval.create({
        data: {
          permitId: permit.id,
          approverId: session.id,
          role: recordedRole,
          decision: "APPROVED",
          comment: parsed.data.comment || null,
          signatureData: parsed.data.signatureData,
        },
        select: {
          id: true,
          role: true,
          decision: true,
          comment: true,
          signatureData: true,
          createdAt: true,
        },
      });

      await writeAuditLog(tx, {
        permitId: permit.id,
        actorId: session.id,
        action: "APPROVAL_RECORDED",
        fromValue: permit.status,
        toValue: `${recordedRole} approved`,
        comment: parsed.data.comment || null,
      });

      const nextQuorum = getApprovalQuorumStatus([
        ...permit.approvals,
        { approverId: session.id, role: recordedRole, decision: "APPROVED" },
      ]);

      let nextStatus: PermitStatus = permit.status;
      if (nextQuorum.isQuorumMet) {
        const updateCheck = await tx.permit.updateMany({
          where: { id: permit.id, status: "PENDING_APPROVAL" },
          data: { status: "APPROVED" },
        });
        if (updateCheck.count === 0) {
          throw new WorkflowError(
            "Permit state changed concurrently. Refresh and try again.",
            409,
          );
        }
        await writeAuditLog(tx, {
          permitId: permit.id,
          actorId: session.id,
          action: "STATUS_CHANGED",
          fromValue: "PENDING_APPROVAL",
          toValue: "APPROVED",
          comment: "All required approvers have signed off.",
        });
        nextStatus = "APPROVED";
      }

      return {
        requesterEmail: permit.requester.email,
        areaId: permit.equipment.areaId,
        type: permit.type,
        plannedStart: permit.plannedStart,
        plannedEnd: permit.plannedEnd,
        permit: {
          id: permit.id,
          permitNumber: permit.permitNumber,
          status: nextStatus,
        },
        approval,
        quorum: nextQuorum,
      };
    });

    const conflicts = await findPermitConflicts({
      type: outcome.type,
      areaId: outcome.areaId,
      plannedStart: outcome.plannedStart,
      plannedEnd: outcome.plannedEnd,
      excludePermitId: outcome.permit.id,
    });

    notifyPermitEvent({
      event: outcome.quorum.isQuorumMet
        ? "PERMIT_APPROVED"
        : "PERMIT_PARTIALLY_APPROVED",
      permitNumber: outcome.permit.permitNumber,
      recipients: outcome.quorum.isQuorumMet
        ? [outcome.requesterEmail]
        : outcome.quorum.missingRoles,
      summary: outcome.quorum.isQuorumMet
        ? `Fully approved after sign-off by ${session.name}. Ready to activate inside planned window.`
        : `Approved by ${session.name} (${outcome.approval.role}). Waiting on: ${outcome.quorum.missingRoles.join(", ")}.`,
    });

    return NextResponse.json(
      {
        permit: outcome.permit,
        approval: outcome.approval,
        quorum: outcome.quorum,
        conflicts,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof WorkflowError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
