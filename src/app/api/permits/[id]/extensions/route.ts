import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { expireStalePermits } from "@/lib/expiry";
import {
  formatExtensionDuration,
  validateExtensionRequest,
} from "@/lib/extensions";
import { notifyPermitEvent } from "@/lib/notifications";
import { canRequestExtension } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const requestExtensionSchema = z.object({
  requestedEnd: z
    .string()
    .datetime({ offset: true, message: "Provide a valid requested end time." }),
  reason: z
    .string()
    .trim()
    .min(5, "Provide a justification for the extension (at least 5 characters).")
    .max(1000, "Justification cannot exceed 1000 characters."),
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
      plannedEnd: true,
      extensionCount: true,
      equipment: {
        select: {
          areaId: true,
          area: { select: { name: true } },
        },
      },
      extensions: {
        where: { status: "PENDING" },
        select: { id: true },
        take: 1,
      },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const permCheck = canRequestExtension(session, {
    requesterId: permit.requesterId,
    areaId: permit.equipment.areaId,
  });
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  if (permit.status !== "ACTIVE") {
    return NextResponse.json(
      {
        error: `Extensions can only be requested on ACTIVE permits (current status: ${permit.status}).`,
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

  const parsed = requestExtensionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Invalid extension request.",
      },
      { status: 400 },
    );
  }

  const requestedEnd = new Date(parsed.data.requestedEnd);
  const validation = validateExtensionRequest({
    currentPlannedEnd: permit.plannedEnd,
    requestedEnd,
    approvedExtensionsCount: permit.extensionCount,
    hasPendingExtension: permit.extensions.length > 0,
  });
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 409 });
  }

  const durationLabel = formatExtensionDuration(permit.plannedEnd, requestedEnd);

  const extension = await prisma.$transaction(async (tx) => {
    const existingPending = await tx.permitExtension.findFirst({
      where: { permitId: permit.id, status: "PENDING" },
      select: { id: true },
    });
    if (existingPending) {
      return null;
    }

    const created = await tx.permitExtension.create({
      data: {
        permitId: permit.id,
        requestedById: session.id,
        previousEnd: permit.plannedEnd,
        requestedEnd,
        reason: parsed.data.reason,
        status: "PENDING",
      },
      select: {
        id: true,
        previousEnd: true,
        requestedEnd: true,
        reason: true,
        status: true,
        createdAt: true,
        requestedBy: {
          select: { id: true, name: true, role: true },
        },
      },
    });

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "EXTENSION_REQUESTED",
      field: "plannedEnd",
      fromValue: permit.plannedEnd.toISOString(),
      toValue: requestedEnd.toISOString(),
      comment: `${durationLabel} requested: ${parsed.data.reason}`,
    });

    return created;
  });

  if (!extension) {
    return NextResponse.json(
      { error: "Another extension request is already pending review." },
      { status: 409 },
    );
  }

  notifyPermitEvent({
    event: "EXTENSION_REQUESTED",
    permitNumber: permit.permitNumber,
    recipients: [
      "Safety Officers",
      `Area Owner (${permit.equipment.area.name})`,
    ],
    summary: `${durationLabel} extension requested by ${session.name}. Awaiting Safety Officer approval.`,
  });

  return NextResponse.json({ extension }, { status: 201 });
}
