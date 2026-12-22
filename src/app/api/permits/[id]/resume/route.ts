import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { assertTransition } from "@/lib/state-machine";

export async function POST(
  _request: NextRequest,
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
      {
        error: "Only Safety Officers or Admins can resume a suspended permit.",
      },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: { id: true, status: true, plannedEnd: true },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  if (permit.status !== "SUSPENDED") {
    const check = assertTransition(permit.status, "ACTIVE");
    return NextResponse.json(
      {
        error: check.ok
          ? `Only SUSPENDED permits can be resumed (current: ${permit.status}).`
          : check.error,
      },
      { status: 409 },
    );
  }

  if (Date.now() >= permit.plannedEnd.getTime()) {
    return NextResponse.json(
      {
        error:
          "Permit validity window has passed and cannot be resumed. Raise a new permit instead.",
      },
      { status: 409 },
    );
  }

  const updated = await prisma.permit.updateMany({
    where: { id: permit.id, status: "SUSPENDED" },
    data: {
      status: "ACTIVE",
      suspensionReason: null,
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
    select: { id: true, permitNumber: true, status: true },
  });

  return NextResponse.json({ permit: result }, { status: 200 });
}
