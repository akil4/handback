import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { PermitStatus } from "@/generated/prisma/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  assertTransition,
  getApprovalQuorumStatus,
  type ApprovalRole,
} from "@/lib/state-machine";

const approveSchema = z.object({
  comment: z.string().trim().max(500).optional(),
  asRole: z.enum(["AREA_OWNER", "SAFETY_OFFICER"]).optional(),
});

const APPROVER_ROLES = new Set(["AREA_OWNER", "SAFETY_OFFICER", "ADMIN"]);

class WorkflowConflictError extends Error {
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

  if (!APPROVER_ROLES.has(session.role)) {
    return NextResponse.json(
      {
        error:
          "Only Area Owners, Safety Officers, or Admins can approve permits.",
      },
      { status: 403 },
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
          status: true,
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
        throw new WorkflowConflictError("Permit not found.", 404);
      }

      if (permit.status !== "PENDING_APPROVAL") {
        const transitionCheck = assertTransition(permit.status, "APPROVED");
        throw new WorkflowConflictError(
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
        throw new WorkflowConflictError(
          "You have already recorded an approval for this permit. A second approver must sign off.",
          409,
        );
      }

      const currentQuorum = getApprovalQuorumStatus(permit.approvals);
      let recordedRole: ApprovalRole;

      if (session.role === "AREA_OWNER" || session.role === "SAFETY_OFFICER") {
        recordedRole = session.role;
      } else {
        // Admin fills one missing required approval slot (never both at once).
        const requestedRole = parsed.data.asRole;
        const candidate = requestedRole ?? currentQuorum.missingRoles[0];
        if (!candidate) {
          throw new WorkflowConflictError(
            "All required approvals have already been recorded.",
            409,
          );
        }
        recordedRole = candidate;
      }

      if (!currentQuorum.missingRoles.includes(recordedRole)) {
        throw new WorkflowConflictError(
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
        },
        select: {
          id: true,
          role: true,
          decision: true,
          comment: true,
          createdAt: true,
        },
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
          throw new WorkflowConflictError(
            "Permit state changed concurrently. Refresh and try again.",
            409,
          );
        }
        nextStatus = "APPROVED";
      }

      return {
        permit: {
          id: permit.id,
          permitNumber: permit.permitNumber,
          status: nextStatus,
        },
        approval,
        quorum: nextQuorum,
      };
    });

    return NextResponse.json(outcome, { status: 200 });
  } catch (err) {
    if (err instanceof WorkflowConflictError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
