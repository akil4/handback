import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const approveSchema = z.object({
  comment: z.string().trim().max(500).optional(),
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
      { error: "Only Area Owners, Safety Officers, or Admins can approve permits." },
      { status: 403 },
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

  const parsed = approveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid approval payload." },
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
      { error: `Permit is not pending approval (current: ${permit.status}).` },
      { status: 400 },
    );
  }

  // Initial pass: records approval and immediately flips status to APPROVED.
  // (Quorum, self-approval, and area-scope checks will be hardened next.)
  const [approval, updated] = await prisma.$transaction([
    prisma.permitApproval.create({
      data: {
        permitId: permit.id,
        approverId: session.id,
        role: session.role,
        decision: "APPROVED",
        comment: parsed.data.comment || null,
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
      data: { status: "APPROVED" },
      select: { id: true, permitNumber: true, status: true },
    }),
  ]);

  return NextResponse.json({ permit: updated, approval }, { status: 200 });
}
