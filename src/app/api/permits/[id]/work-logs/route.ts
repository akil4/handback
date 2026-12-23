import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { expireStalePermits } from "@/lib/expiry";
import { canLogWork } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const workLogSchema = z.object({
  entryType: z.enum(["WORK_NOTE", "ENTRY", "EXIT"]),
  workerName: z
    .string()
    .trim()
    .min(2, "Provide the worker name (at least 2 characters).")
    .max(100, "Worker name cannot exceed 100 characters."),
  notes: z
    .string()
    .trim()
    .min(3, "Provide brief notes for this work log entry.")
    .max(1000, "Notes cannot exceed 1000 characters."),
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
      status: true,
      plannedEnd: true,
      requesterId: true,
      equipment: { select: { areaId: true } },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const permCheck = canLogWork(session, {
    requesterId: permit.requesterId,
    areaId: permit.equipment.areaId,
  });
  if (!permCheck.ok) {
    return NextResponse.json({ error: permCheck.error }, { status: 403 });
  }

  if (permit.status !== "ACTIVE") {
    return NextResponse.json(
      {
        error: `Work cannot be logged unless the permit is ACTIVE (current status: ${permit.status}).`,
      },
      { status: 409 },
    );
  }

  const now = new Date();
  if (now.getTime() >= permit.plannedEnd.getTime()) {
    return NextResponse.json(
      {
        error: `Permit validity window ended at ${permit.plannedEnd.toISOString()}. Work logging is locked.`,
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

  const parsed = workLogSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid work log entry.",
      },
      { status: 400 },
    );
  }

  const workLog = await prisma.$transaction(async (tx) => {
    const locked = await tx.permit.updateMany({
      where: {
        id: permit.id,
        status: "ACTIVE",
        plannedEnd: { gt: now },
      },
      data: { updatedAt: now },
    });

    if (locked.count === 0) {
      return null;
    }

    const created = await tx.workLog.create({
      data: {
        permitId: permit.id,
        loggedById: session.id,
        entryType: parsed.data.entryType,
        workerName: parsed.data.workerName,
        notes: parsed.data.notes,
      },
      select: {
        id: true,
        entryType: true,
        workerName: true,
        notes: true,
        recordedAt: true,
        loggedBy: {
          select: { id: true, name: true, role: true },
        },
      },
    });

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "WORK_LOG_ADDED",
      field: parsed.data.entryType,
      toValue: parsed.data.workerName,
      comment: parsed.data.notes,
    });

    return created;
  });

  if (!workLog) {
    return NextResponse.json(
      {
        error:
          "Permit is no longer ACTIVE or its validity window ended. Refresh and try again.",
      },
      { status: 409 },
    );
  }

  return NextResponse.json({ workLog }, { status: 201 });
}
