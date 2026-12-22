import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const rejectSchema = z.object({
  reason: z.string().trim().min(3, "A rejection reason is required."),
});

const APPROVER_ROLES = new Set(["AREA_OWNER", "SAFETY_OFFICER", "ADMIN"]);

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

  if (!APPROVER_ROLES.has(session.role)) {
    return NextResponse.json(
      { error: "Only Area Owners, Safety Officers, or Admins can reject permits." },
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

  const parsed = rejectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Rejection reason required." },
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

  if (permit.status !== "PENDING_APPROVAL") {
    return NextResponse.json(
      { error: `Permit cannot be rejected from status ${permit.status}.` },
      { status: 400 },
    );
  }

  const [approval, updated] = await prisma.$transaction([
    prisma.permitApproval.create({
      data: {
        permitId: permit.id,
        approverId: session.id,
        role: session.role,
        decision: "REJECTED",
        comment: parsed.data.reason,
      },
      select: {
        id: true,
        role: true,
        decision: true,
        comment: true,
        createdAt: true,
      },
    }),
    prisma.permit.update({
      where: { id: permit.id },
      data: {
        status: "REJECTED",
        rejectionReason: parsed.data.reason,
      },
      select: {
        id: true,
        permitNumber: true,
        status: true,
        rejectionReason: true,
      },
    }),
  ]);

  return NextResponse.json({ permit: updated, approval }, { status: 200 });
}
