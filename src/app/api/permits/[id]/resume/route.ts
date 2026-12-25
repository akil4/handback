import { NextRequest, NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import { expireStalePermits } from "@/lib/expiry";
import { notifyPermitEvent } from "@/lib/notifications";
import { canResumePermit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { assertTransition } from "@/lib/state-machine";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const permCheck = canResumePermit(session);
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  const { id } = await context.params;
  await expireStalePermits();
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: {
      id: true,
      permitNumber: true,
      type: true,
      status: true,
      plannedStart: true,
      plannedEnd: true,
      equipment: { select: { areaId: true } },
      requester: { select: { email: true } },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  if (permit.status !== "SUSPENDED") {
    const check = assertTransition(permit.status, "ACTIVE");
    return NextResponse.json(
      {
        error: check.ok
          ? `Only SUSPENDED permits can be resumed (current: ${permit.status}).`
          : check.error,
      },
      { status: 409 },
    );
  }

  const now = new Date();
  if (now.getTime() >= permit.plannedEnd.getTime()) {
    return NextResponse.json(
      {
        error:
          "Permit validity window has passed and cannot be resumed. Raise a new permit instead.",
      },
      { status: 409 },
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const blockingConflicts = await findPermitConflicts(
      {
        type: permit.type,
        areaId: permit.equipment.areaId,
        plannedStart: permit.plannedStart,
        plannedEnd: permit.plannedEnd,
        excludePermitId: permit.id,
        now,
        statuses: ["ACTIVE", "SUSPENDED"],
      },
      tx,
    );
    if (blockingConflicts.length > 0) {
      const first = blockingConflicts[0];
      return {
        conflictError: `SIMOPS conflict: cannot resume ${permit.permitNumber} while ${first.permitNumber} (${first.type.replaceAll("_", " ")}, ${first.status}) overlaps in ${first.areaName} (${first.equipmentTag}).`,
        conflicts: blockingConflicts,
      };
    }

    const updated = await tx.permit.updateMany({
      where: {
        id: permit.id,
        status: "SUSPENDED",
        plannedEnd: { gt: now },
      },
      data: {
        status: "ACTIVE",
        suspensionReason: null,
      },
    });

    if (updated.count === 0) {
      return null;
    }

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "PERMIT_RESUMED",
      fromValue: "SUSPENDED",
      toValue: "ACTIVE",
    });

    const resumed = await tx.permit.findUnique({
      where: { id: permit.id },
      select: { id: true, permitNumber: true, status: true },
    });
    return { permit: resumed };
  });

  if (!result) {
    return NextResponse.json(
      { error: "Permit state changed concurrently. Refresh and try again." },
      { status: 409 },
    );
  }

  if ("conflictError" in result) {
    return NextResponse.json(
      { error: result.conflictError, conflicts: result.conflicts },
      { status: 409 },
    );
  }

  notifyPermitEvent({
    event: "PERMIT_RESUMED",
    permitNumber: permit.permitNumber,
    recipients: [permit.requester.email],
    summary: `Resumed by ${session.name}. Work may continue inside valid window.`,
  });

  return NextResponse.json({ permit: result.permit }, { status: 200 });
}
