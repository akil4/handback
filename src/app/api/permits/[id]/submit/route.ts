import { NextRequest, NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import { notifyPermitEvent } from "@/lib/notifications";
import { canSubmitPermit } from "@/lib/permissions";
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

  const { id } = await context.params;
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: {
      id: true,
      permitNumber: true,
      type: true,
      status: true,
      plannedStart: true,
      plannedEnd: true,
      requesterId: true,
      equipment: { select: { areaId: true, area: { select: { name: true } } } },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const permCheck = canSubmitPermit(session, {
    requesterId: permit.requesterId,
    areaId: permit.equipment.areaId,
  });
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  const check = assertTransition(permit.status, "PENDING_APPROVAL");
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 409 });
  }

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.permit.updateMany({
      where: { id: permit.id, status: permit.status },
      data: { status: "PENDING_APPROVAL" },
    });
    if (updated.count === 0) {
      return null;
    }

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "PERMIT_SUBMITTED",
      fromValue: permit.status,
      toValue: "PENDING_APPROVAL",
    });

    return tx.permit.findUnique({
      where: { id: permit.id },
      select: { id: true, permitNumber: true, status: true },
    });
  });

  if (!result) {
    return NextResponse.json(
      { error: "Permit state changed concurrently. Refresh and try again." },
      { status: 409 },
    );
  }

  notifyPermitEvent({
    event: "PERMIT_SUBMITTED",
    permitNumber: permit.permitNumber,
    recipients: [`Area Owner (${permit.equipment.area.name})`, "Safety Officers"],
    summary: `Submitted by ${session.name} for approval.`,
  });

  const conflicts = await findPermitConflicts({
    type: permit.type,
    areaId: permit.equipment.areaId,
    plannedStart: permit.plannedStart,
    plannedEnd: permit.plannedEnd,
    excludePermitId: permit.id,
  });

  return NextResponse.json({ permit: result, conflicts }, { status: 200 });
}
