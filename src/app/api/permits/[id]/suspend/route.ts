import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { expireStalePermits } from "@/lib/expiry";
import { notifyPermitEvent } from "@/lib/notifications";
import { canSuspendPermit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { assertTransition } from "@/lib/state-machine";

const suspendSchema = z.object({
  reason: z.string().trim().min(3, "Provide a reason for suspending work."),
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

  const permCheck = canSuspendPermit(session);
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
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

  const parsed = suspendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Suspension reason required.",
      },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  await expireStalePermits({ permitId: id });
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      requester: { select: { email: true } },
      equipment: { select: { area: { select: { name: true } } } },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const transitionCheck = assertTransition(permit.status, "SUSPENDED");
  if (!transitionCheck.ok) {
    return NextResponse.json(
      { error: transitionCheck.error },
      { status: 409 },
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.permit.updateMany({
      where: { id: permit.id, status: "ACTIVE" },
      data: {
        status: "SUSPENDED",
        suspendedAt: new Date(),
        suspensionReason: parsed.data.reason,
      },
    });

    if (updated.count === 0) {
      return null;
    }

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "PERMIT_SUSPENDED",
      fromValue: "ACTIVE",
      toValue: "SUSPENDED",
      comment: parsed.data.reason,
    });

    return tx.permit.findUnique({
      where: { id: permit.id },
      select: {
        id: true,
        permitNumber: true,
        status: true,
        suspendedAt: true,
        suspensionReason: true,
      },
    });
  });

  if (!result) {
    return NextResponse.json(
      { error: "Permit state changed concurrently. Refresh and try again." },
      { status: 409 },
    );
  }

  notifyPermitEvent({
    event: "PERMIT_SUSPENDED",
    permitNumber: permit.permitNumber,
    recipients: [
      permit.requester.email,
      `Area Owner (${permit.equipment.area.name})`,
    ],
    summary: `Suspended immediately by ${session.name}: ${parsed.data.reason}`,
  });

  return NextResponse.json({ permit: result }, { status: 200 });
}
