import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import { expireStalePermits } from "@/lib/expiry";
import {
  formatExtensionDuration,
  MAX_EXTENSIONS_PER_PERMIT,
  validateExtensionRequest,
} from "@/lib/extensions";
import { notifyPermitEvent } from "@/lib/notifications";
import { canDecideExtension } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const decideExtensionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().trim().max(1000).optional(),
});

class ExtensionConflictError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; extensionId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const { id, extensionId } = await context.params;
  await expireStalePermits({ permitId: id });

  const extension = await prisma.permitExtension.findFirst({
    where: { id: extensionId, permitId: id },
    select: {
      id: true,
      permitId: true,
      requestedById: true,
      previousEnd: true,
      requestedEnd: true,
      reason: true,
      status: true,
      permit: {
        select: {
          id: true,
          permitNumber: true,
          type: true,
          status: true,
          requesterId: true,
          plannedStart: true,
          plannedEnd: true,
          extensionCount: true,
          requester: { select: { email: true } },
          equipment: {
            select: {
              areaId: true,
              area: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  if (!extension) {
    return NextResponse.json(
      { error: "Extension request not found." },
      { status: 404 },
    );
  }

  const permCheck = canDecideExtension(
    session,
    {
      requesterId: extension.permit.requesterId,
      areaId: extension.permit.equipment.areaId,
    },
    extension.requestedById,
  );
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  if (extension.status !== "PENDING") {
    return NextResponse.json(
      {
        error: `Extension request has already been decided (${extension.status}).`,
      },
      { status: 409 },
    );
  }

  if (extension.permit.status !== "ACTIVE") {
    return NextResponse.json(
      {
        error: `Cannot decide extension because permit is ${extension.permit.status}.`,
      },
      { status: 409 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = decideExtensionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid extension decision.",
      },
      { status: 400 },
    );
  }

  const note = parsed.data.note?.trim() ?? "";
  if (parsed.data.decision === "REJECTED" && note.length < 3) {
    return NextResponse.json(
      {
        error:
          "Provide a rejection reason (at least 3 characters) when rejecting an extension.",
      },
      { status: 400 },
    );
  }

  const now = new Date();
  if (parsed.data.decision === "APPROVED") {
    const check = validateExtensionRequest({
      currentPlannedEnd: extension.permit.plannedEnd,
      requestedEnd: extension.requestedEnd,
      approvedExtensionsCount: extension.permit.extensionCount,
      hasPendingExtension: false,
      now,
    });
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 409 });
    }
  }

  const durationLabel = formatExtensionDuration(
    extension.previousEnd,
    extension.requestedEnd,
  );

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const updatedExt = await tx.permitExtension.updateMany({
        where: { id: extension.id, permitId: id, status: "PENDING" },
        data: {
          status: parsed.data.decision,
          decidedById: session.id,
          decisionNote: note || null,
          decidedAt: now,
        },
      });
      if (updatedExt.count === 0) {
        throw new ExtensionConflictError(
          "Extension request was already decided concurrently.",
        );
      }

      if (parsed.data.decision === "APPROVED") {
        const blockingConflicts = await findPermitConflicts(
          {
            type: extension.permit.type,
            areaId: extension.permit.equipment.areaId,
            plannedStart: extension.permit.plannedStart,
            plannedEnd: extension.requestedEnd,
            excludePermitId: id,
            now,
            statuses: ["ACTIVE", "SUSPENDED"],
          },
          tx,
        );
        if (blockingConflicts.length > 0) {
          const first = blockingConflicts[0];
          throw new ExtensionConflictError(
            `SIMOPS conflict: extending ${extension.permit.permitNumber} overlaps live permit ${first.permitNumber} (${first.type.replaceAll("_", " ")}, ${first.status}) in ${first.areaName}.`,
          );
        }

        const updatedPermit = await tx.permit.updateMany({
          where: {
            id,
            status: "ACTIVE",
            plannedEnd: { gt: now },
            extensionCount: { lt: MAX_EXTENSIONS_PER_PERMIT },
          },
          data: {
            plannedEnd: extension.requestedEnd,
            extensionCount: { increment: 1 },
          },
        });
        if (updatedPermit.count === 0) {
          throw new ExtensionConflictError(
            "Permit expired, changed state, or reached the extension cap concurrently.",
          );
        }

        await writeAuditLog(tx, {
          permitId: id,
          actorId: session.id,
          action: "EXTENSION_APPROVED",
          field: "plannedEnd",
          fromValue: extension.permit.plannedEnd.toISOString(),
          toValue: extension.requestedEnd.toISOString(),
          comment: note || `${durationLabel} extension approved.`,
        });
      } else {
        await writeAuditLog(tx, {
          permitId: id,
          actorId: session.id,
          action: "EXTENSION_REJECTED",
          field: "plannedEnd",
          fromValue: extension.permit.plannedEnd.toISOString(),
          toValue: extension.permit.plannedEnd.toISOString(),
          comment: note,
        });
      }

      const freshExt = await tx.permitExtension.findUnique({
        where: { id: extension.id },
        select: {
          id: true,
          previousEnd: true,
          requestedEnd: true,
          reason: true,
          status: true,
          decisionNote: true,
          decidedAt: true,
          decidedBy: { select: { id: true, name: true, role: true } },
        },
      });
      const freshPermit = await tx.permit.findUnique({
        where: { id },
        select: {
          id: true,
          permitNumber: true,
          status: true,
          plannedEnd: true,
          extensionCount: true,
        },
      });

      return { extension: freshExt, permit: freshPermit };
    });

    notifyPermitEvent({
      event: "EXTENSION_DECIDED",
      permitNumber: extension.permit.permitNumber,
      recipients: [
        extension.permit.requester.email,
        `Area Owner (${extension.permit.equipment.area.name})`,
      ],
      summary:
        parsed.data.decision === "APPROVED"
          ? `Extension (${durationLabel}) approved by ${session.name}.`
          : `Extension (${durationLabel}) rejected by ${session.name}: ${note}`,
    });

    return NextResponse.json(outcome, { status: 200 });
  } catch (err) {
    if (err instanceof ExtensionConflictError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
