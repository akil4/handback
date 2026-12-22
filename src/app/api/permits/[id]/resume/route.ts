import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
      { error: "Only Safety Officers or Admins can resume a suspended permit." },
      { status: 403 },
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

  if (permit.status !== "SUSPENDED") {
    return NextResponse.json(
      { error: `Only SUSPENDED permits can be resumed (current: ${permit.status}).` },
      { status: 400 },
    );
  }

  const updated = await prisma.permit.update({
    where: { id: permit.id },
    data: {
      status: "ACTIVE",
      suspensionReason: null,
    },
    select: { id: true, permitNumber: true, status: true },
  });

  return NextResponse.json({ permit: updated }, { status: 200 });
}
