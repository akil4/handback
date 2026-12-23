import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  commonPermitSchema,
  getPermitTypeDefinition,
  validateTypeData,
} from "@/lib/permit-registry";
import { prisma } from "@/lib/prisma";

const permitSelect = {
  id: true,
  permitNumber: true,
  type: true,
  status: true,
  title: true,
  workDescription: true,
  contractorTeam: true,
  equipmentId: true,
  equipment: {
    select: {
      id: true,
      tag: true,
      name: true,
      area: {
        select: {
          id: true,
          code: true,
          name: true,
          plant: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
      },
    },
  },
  hazardsIdentified: true,
  ppeRequired: true,
  precautionsChecklist: true,
  typeData: true,
  plannedStart: true,
  plannedEnd: true,
  activatedAt: true,
  suspendedAt: true,
  closedAt: true,
  completionNotes: true,
  verifiedAt: true,
  verificationNotes: true,
  areaCleanConfirmed: true,
  rejectionReason: true,
  suspensionReason: true,
  cancellationReason: true,
  requesterId: true,
  requester: {
    select: { id: true, name: true, email: true, role: true },
  },
  closedBy: {
    select: { id: true, name: true, email: true, role: true },
  },
  verifiedBy: {
    select: { id: true, name: true, email: true, role: true },
  },
  approvals: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      role: true,
      decision: true,
      comment: true,
      createdAt: true,
      approver: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  },
  workLogs: {
    orderBy: { recordedAt: "asc" },
    select: {
      id: true,
      entryType: true,
      workerName: true,
      notes: true,
      recordedAt: true,
      loggedBy: {
        select: { id: true, name: true, role: true },
      },
    },
  },
  auditLogs: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      action: true,
      field: true,
      fromValue: true,
      toValue: true,
      comment: true,
      createdAt: true,
      actor: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  },
  createdAt: true,
  updatedAt: true,
} as const;

export async function GET(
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
    select: permitSelect,
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  return NextResponse.json({ permit }, { status: 200 });
}

export async function PATCH(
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

  const { id } = await context.params;
  const existing = await prisma.permit.findUnique({
    where: { id },
    select: { id: true, type: true, status: true, requesterId: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  if (existing.status !== "DRAFT") {
    return NextResponse.json(
      { error: "Only DRAFT permits can be edited with this endpoint." },
      { status: 409 },
    );
  }

  if (existing.requesterId !== session.id && session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "You can only edit your own draft permits." },
      { status: 403 },
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsedBody = await request.json();
    if (!parsedBody || typeof parsedBody !== "object") {
      return NextResponse.json(
        { error: "Request body must be a JSON object." },
        { status: 400 },
      );
    }
    body = parsedBody as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const typeDef = getPermitTypeDefinition(existing.type);
  if (!typeDef) {
    return NextResponse.json(
      { error: `Unsupported permit type: ${existing.type}` },
      { status: 400 },
    );
  }

  const commonParsed = commonPermitSchema.safeParse(body);
  if (!commonParsed.success) {
    return NextResponse.json(
      {
        error:
          commonParsed.error.issues[0]?.message ?? "Invalid permit fields.",
      },
      { status: 400 },
    );
  }

  const plannedStart = new Date(commonParsed.data.plannedStart);
  const plannedEnd = new Date(commonParsed.data.plannedEnd);
  if (plannedEnd <= plannedStart) {
    return NextResponse.json(
      { error: "Planned end time must be after planned start time." },
      { status: 400 },
    );
  }

  const equipmentExists = await prisma.equipment.findUnique({
    where: { id: commonParsed.data.equipmentId },
    select: { id: true },
  });
  if (!equipmentExists) {
    return NextResponse.json(
      { error: "Selected equipment item does not exist." },
      { status: 400 },
    );
  }

  const typeResult = validateTypeData(typeDef, body.typeData);
  if (!typeResult.success) {
    return NextResponse.json({ error: typeResult.error }, { status: 400 });
  }

  const updated = await prisma.permit.update({
    where: { id: existing.id },
    data: {
      title: commonParsed.data.title,
      workDescription: commonParsed.data.workDescription,
      contractorTeam: commonParsed.data.contractorTeam,
      equipmentId: equipmentExists.id,
      hazardsIdentified: commonParsed.data.hazardsIdentified,
      ppeRequired: commonParsed.data.ppeRequired,
      precautionsChecklist: commonParsed.data.precautionsChecklist,
      typeData: typeResult.data as object,
      plannedStart,
      plannedEnd,
    },
    select: permitSelect,
  });

  return NextResponse.json({ permit: updated }, { status: 200 });
}
