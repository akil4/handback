import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { notifyPermitEvent } from "@/lib/notifications";
import { canVerifyClosure } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { optionalSignatureSchema } from "@/lib/signatures";
import { assertTransition } from "@/lib/state-machine";

const verifySchema = z.object({
  areaCleanConfirmed: z.literal(true, {
    error: "Confirm the work area is clean, safe, and ready to hand back.",
  }),
  verificationNotes: z
    .string()
    .trim()
    .min(3, "Provide verification notes (at least 3 characters).")
    .max(2000, "Verification notes cannot exceed 2000 characters."),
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
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      requesterId: true,
      closedById: true,
      requester: { select: { email: true } },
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

  const permCheck = canVerifyClosure(
    session,
    {
      requesterId: permit.requesterId,
      areaId: permit.equipment.areaId,
    },
    permit.closedById,
  );
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  const transitionCheck = assertTransition(permit.status, "CLOSED_VERIFIED");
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

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Area-clean confirmation and verification notes are required.",
      },
      { status: 400 },
    );
  }

  const verifiedAt = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.permit.updateMany({
      where: { id: permit.id, status: "CLOSED" },
      data: {
        status: "CLOSED_VERIFIED",
        verifiedAt,
        verifiedById: session.id,
        verificationNotes: parsed.data.verificationNotes,
        verifierSignature: parsed.data.signatureData,
        areaCleanConfirmed: true,
      },
    });

    if (updated.count === 0) {
      return null;
    }

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "PERMIT_CLOSED_VERIFIED",
      fromValue: "CLOSED",
      toValue: "CLOSED_VERIFIED",
      comment: parsed.data.verificationNotes,
    });

    return tx.permit.findUnique({
      where: { id: permit.id },
      select: {
        id: true,
        permitNumber: true,
        status: true,
        verifiedAt: true,
        verificationNotes: true,
        verifierSignature: true,
        areaCleanConfirmed: true,
        verifiedBy: {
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
    event: "PERMIT_CLOSED_VERIFIED",
    permitNumber: permit.permitNumber,
    recipients: [
      permit.requester.email,
      `Area Owner (${permit.equipment.area.name})`,
    ],
    summary: `Closure verified and area handed back by ${session.name}.`,
  });

  return NextResponse.json({ permit: result }, { status: 200 });
}
