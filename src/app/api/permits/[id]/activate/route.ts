import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  assertTransition,
  checkActivationWindow,
  checkAllApproversApproved,
} from "@/lib/state-machine";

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
    select: {
      id: true,
      status: true,
      plannedStart: true,
      plannedEnd: true,
      approvals: {
        select: {
          approverId: true,
          role: true,
          decision: true,
        },
      },
    },
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const transitionCheck = assertTransition(permit.status, "ACTIVE");
  if (!transitionCheck.ok) {
    return NextResponse.json(
      { error: transitionCheck.error },
      { status: 409 },
    );
  }

  const quorumCheck = checkAllApproversApproved(permit.approvals);
  if (!quorumCheck.ok) {
    return NextResponse.json({ error: quorumCheck.error }, { status: 409 });
  }

  const now = new Date();
  const windowCheck = checkActivationWindow({
    plannedStart: permit.plannedStart,
    plannedEnd: permit.plannedEnd,
    now,
  });
  if (!windowCheck.ok) {
    return NextResponse.json({ error: windowCheck.error }, { status: 409 });
  }

  const updated = await prisma.permit.updateMany({
    where: { id: permit.id, status: "APPROVED" },
    data: {
      status: "ACTIVE",
      activatedAt: now,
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
      activatedAt: true,
    },
  });

  return NextResponse.json({ permit: result }, { status: 200 });
}
