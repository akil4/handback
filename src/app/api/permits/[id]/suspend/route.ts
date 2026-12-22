import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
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

  const updated = await prisma.permit.updateMany({
    where: { id: permit.id, status: "ACTIVE" },
    data: {
      status: "SUSPENDED",
      suspendedAt: new Date(),
      suspensionReason: parsed.data.reason,
    },
  });

  if (updated.count === 0) {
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

  const result = await prisma.permit.findUnique({
    where: { id: permit.id },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      suspendedAt: true,
      suspensionReason: true,
    },
  });

  return NextResponse.json({ permit: result }, { status: 200 });
}
