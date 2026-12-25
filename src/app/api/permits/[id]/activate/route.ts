import { NextRequest, NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import { expireStalePermits } from "@/lib/expiry";
import { notifyPermitEvent } from "@/lib/notifications";
import { canActivatePermit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import {
  assertTransition,
  checkActivationWindow,
  checkAllApproversApproved,
} from "@/lib/state-machine";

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

  const { id } = await context.params;
  await expireStalePermits();
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: {
      id: true,
      permitNumber: true,
      type: true,
      status: true,
      requesterId: true,
      equipment: { select: { areaId: true, area: { select: { name: true } } } },
      plannedStart: true,
      plannedEnd: true,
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
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const permCheck = canActivatePermit(session, {
    requesterId: permit.requesterId,
    areaId: permit.equipment.areaId,
  });
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  const transitionCheck = assertTransition(permit.status, "ACTIVE");
  if (!transitionCheck.ok) {
    return NextResponse.json(
      { error: transitionCheck.error },
      { status: 409 },
    );
  }

  const quorumCheck = checkAllApproversApproved(permit.approvals);
  if (!quorumCheck.ok) {
    return NextResponse.json({ error: quorumCheck.error }, { status: 409 });
  }

  const now = new Date();
  const windowCheck = checkActivationWindow({
    plannedStart: permit.plannedStart,
    plannedEnd: permit.plannedEnd,
    now,
  });
  if (!windowCheck.ok) {
    return NextResponse.json({ error: windowCheck.error }, { status: 409 });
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
        conflictError: `SIMOPS conflict: cannot activate ${permit.permitNumber} while ${first.permitNumber} (${first.type.replaceAll("_", " ")}, ${first.status}) overlaps in ${first.areaName} (${first.equipmentTag}).`,
        conflicts: blockingConflicts,
      };
    }

    const updated = await tx.permit.updateMany({
      where: {
        id: permit.id,
        status: "APPROVED",
        plannedStart: { lte: now },
        plannedEnd: { gt: now },
      },
      data: {
        status: "ACTIVE",
        activatedAt: now,
      },
    });

    if (updated.count === 0) {
      return null;
    }

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "PERMIT_ACTIVATED",
      fromValue: "APPROVED",
      toValue: "ACTIVE",
    });

    const activated = await tx.permit.findUnique({
      where: { id: permit.id },
      select: {
        id: true,
        permitNumber: true,
        status: true,
        activatedAt: true,
      },
    });
    return { permit: activated };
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

  const warnings = await findPermitConflicts({
    type: permit.type,
    areaId: permit.equipment.areaId,
    plannedStart: permit.plannedStart,
    plannedEnd: permit.plannedEnd,
    excludePermitId: permit.id,
    now,
  });

  notifyPermitEvent({
    event: "PERMIT_ACTIVATED",
    permitNumber: permit.permitNumber,
    recipients: [`Area Owner (${permit.equipment.area.name})`, "Safety Officers"],
    summary: `Activated by ${session.name}. Work window open until ${permit.plannedEnd.toISOString()}.`,
  });

  return NextResponse.json(
    { permit: result.permit, conflicts: warnings },
    { status: 200 },
  );
}
