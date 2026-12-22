import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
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
      {
        error: parsed.error.issues[0]?.message ?? "Suspension reason required.",
      },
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
