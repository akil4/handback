import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { notifyPermitEvent } from "@/lib/notifications";
import { canRejectPermit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { assertTransition } from "@/lib/state-machine";

const rejectSchema = z.object({
  reason: z.string().trim().min(3, "A rejection reason is required."),
});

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = rejectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Rejection reason required." },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      requesterId: true,
      requester: { select: { email: true } },
      equipment: { select: { areaId: true } },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const permCheck = canRejectPermit(session, {
    requesterId: permit.requesterId,
    areaId: permit.equipment.areaId,
  });
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  const transitionCheck = assertTransition(permit.status, "REJECTED");
  if (!transitionCheck.ok) {
    return NextResponse.json(
      { error: transitionCheck.error },
      { status: 409 },
    );
  }

  const outcome = await prisma.$transaction(async (tx) => {
    const updateCheck = await tx.permit.updateMany({
      where: { id: permit.id, status: permit.status },
      data: {
        status: "REJECTED",
        rejectionReason: parsed.data.reason,
      },
    });

    if (updateCheck.count === 0) {
      return null;
    }

    const approval = await tx.permitApproval.create({
      data: {
        permitId: permit.id,
        approverId: session.id,
        role: session.role,
        decision: "REJECTED",
        comment: parsed.data.reason,
      },
      select: {
        id: true,
        role: true,
        decision: true,
        comment: true,
        createdAt: true,
      },
    });

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "PERMIT_REJECTED",
      fromValue: permit.status,
      toValue: "REJECTED",
      comment: parsed.data.reason,
    });

    const updated = await tx.permit.findUnique({
      where: { id: permit.id },
      select: {
        id: true,
        permitNumber: true,
        status: true,
        rejectionReason: true,
      },
    });

    return { permit: updated, approval };
  });

  if (!outcome) {
    return NextResponse.json(
      { error: "Permit state changed concurrently. Refresh and try again." },
      { status: 409 },
    );
  }

  notifyPermitEvent({
    event: "PERMIT_REJECTED",
    permitNumber: permit.permitNumber,
    recipients: [permit.requester.email],
    summary: `Rejected by ${session.name}: ${parsed.data.reason}`,
  });

  return NextResponse.json(outcome, { status: 200 });
}
