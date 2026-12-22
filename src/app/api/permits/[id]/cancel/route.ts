import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const cancelSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

const TERMINAL_STATES = new Set([
  "REJECTED",
  "EXPIRED",
  "CLOSED_VERIFIED",
  "CANCELLED",
]);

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
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: { id: true, status: true },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  if (TERMINAL_STATES.has(permit.status)) {
    return NextResponse.json(
      { error: `Permit in terminal status ${permit.status} cannot be cancelled.` },
      { status: 400 },
    );
  }

  const updated = await prisma.permit.update({
    where: { id: permit.id },
    data: {
      status: "CANCELLED",
      cancellationReason: parsed.data.reason || null,
    },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      cancellationReason: true,
    },
  });

  return NextResponse.json({ permit: updated }, { status: 200 });
}
