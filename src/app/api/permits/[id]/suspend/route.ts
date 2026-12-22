import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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

  if (session.role !== "SAFETY_OFFICER" && session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Only Safety Officers or Admins can suspend an active permit." },
      { status: 403 },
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

  const parsed = suspendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Suspension reason required." },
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

  if (permit.status !== "ACTIVE") {
    return NextResponse.json(
      { error: `Only ACTIVE permits can be suspended (current: ${permit.status}).` },
      { status: 400 },
    );
  }

  const updated = await prisma.permit.update({
    where: { id: permit.id },
    data: {
      status: "SUSPENDED",
      suspendedAt: new Date(),
      suspensionReason: parsed.data.reason,
    },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      suspendedAt: true,
      suspensionReason: true,
    },
  });

  return NextResponse.json({ permit: updated }, { status: 200 });
}
