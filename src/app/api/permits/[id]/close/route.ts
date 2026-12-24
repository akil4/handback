import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { expireStalePermits } from "@/lib/expiry";
import { notifyPermitEvent } from "@/lib/notifications";
import { canClosePermit } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { optionalSignatureSchema } from "@/lib/signatures";
import { assertTransition } from "@/lib/state-machine";

const closeSchema = z.object({
  completionNotes: z
    .string()
    .trim()
    .min(5, "Provide completion notes (at least 5 characters).")
    .max(2000, "Completion notes cannot exceed 2000 characters."),
  signatureData: optionalSignatureSchema,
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

  const { id } = await context.params;
  await expireStalePermits({ permitId: id });
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      requesterId: true,
      equipment: {
        select: {
          areaId: true,
          area: { select: { name: true } },
        },
      },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const permCheck = canClosePermit(session, {
    requesterId: permit.requesterId,
    areaId: permit.equipment.areaId,
  });
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  const transitionCheck = assertTransition(permit.status, "CLOSED");
  if (!transitionCheck.ok) {
    return NextResponse.json(
      { error: transitionCheck.error },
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

  const parsed = closeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Completion notes are required.",
      },
      { status: 400 },
    );
  }

  const closedAt = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.permit.updateMany({
      where: { id: permit.id, status: "ACTIVE" },
      data: {
        status: "CLOSED",
        closedAt,
        closedById: session.id,
        completionNotes: parsed.data.completionNotes,
        closerSignature: parsed.data.signatureData,
      },
    });

    if (updated.count === 0) {
      return null;
    }

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "PERMIT_CLOSED",
      fromValue: "ACTIVE",
      toValue: "CLOSED",
      comment: parsed.data.completionNotes,
    });

    return tx.permit.findUnique({
      where: { id: permit.id },
      select: {
        id: true,
        permitNumber: true,
        status: true,
        closedAt: true,
        completionNotes: true,
        closerSignature: true,
        closedBy: {
          select: { id: true, name: true, email: true, role: true },
        },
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
    event: "PERMIT_CLOSED",
    permitNumber: permit.permitNumber,
    recipients: [
      "Safety Officer",
      `Area Owner (${permit.equipment.area.name})`,
    ],
    summary: `Work marked complete by ${session.name}. Awaiting Safety Officer verification.`,
  });

  return NextResponse.json({ permit: result }, { status: 200 });
}
