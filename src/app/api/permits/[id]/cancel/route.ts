import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { expireStalePermits } from "@/lib/expiry";
import { notifyPermitEvent } from "@/lib/notifications";
import { canCancelPermit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { assertTransition } from "@/lib/state-machine";

const cancelSchema = z.object({
  reason: z.string().trim().max(500).optional(),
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

  const parsed = cancelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid cancel payload." },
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
      requesterId: true,
      requester: { select: { email: true } },
      equipment: { select: { areaId: true } },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const permCheck = canCancelPermit(session, {
    requesterId: permit.requesterId,
    areaId: permit.equipment.areaId,
  });
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  const transitionCheck = assertTransition(permit.status, "CANCELLED");
  if (!transitionCheck.ok) {
    return NextResponse.json(
      { error: transitionCheck.error },
      { status: 409 },
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.permit.updateMany({
      where: { id: permit.id, status: permit.status },
      data: {
        status: "CANCELLED",
        cancellationReason: parsed.data.reason || null,
      },
    });

    if (updated.count === 0) {
      return null;
    }

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "PERMIT_CANCELLED",
      fromValue: permit.status,
      toValue: "CANCELLED",
      comment: parsed.data.reason || null,
    });

    return tx.permit.findUnique({
      where: { id: permit.id },
      select: {
        id: true,
        permitNumber: true,
        status: true,
        cancellationReason: true,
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
    event: "PERMIT_CANCELLED",
    permitNumber: permit.permitNumber,
    recipients: [permit.requester.email],
    summary: `Cancelled by ${session.name}${parsed.data.reason ? `: ${parsed.data.reason}` : "."}`,
  });

  return NextResponse.json({ permit: result }, { status: 200 });
}
