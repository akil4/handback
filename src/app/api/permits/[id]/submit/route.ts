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

  const { id } = await context.params;
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: { id: true, status: true },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const check = assertTransition(permit.status, "PENDING_APPROVAL");
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 409 });
  }

  const updated = await prisma.permit.updateMany({
    where: { id: permit.id, status: permit.status },
    data: { status: "PENDING_APPROVAL" },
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
