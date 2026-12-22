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

  const { id } = await context.params;
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: { id: true, status: true },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  if (permit.status !== "APPROVED") {
    return NextResponse.json(
      { error: `Permit cannot be activated from status ${permit.status}.` },
      { status: 400 },
    );
  }

  const updated = await prisma.permit.update({
    where: { id: permit.id },
    data: {
      status: "ACTIVE",
      activatedAt: new Date(),
    },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      activatedAt: true,
    },
  });

  return NextResponse.json({ permit: updated }, { status: 200 });
}
