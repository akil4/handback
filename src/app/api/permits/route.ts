import { NextRequest, NextResponse } from "next/server";
import type { PermitType } from "@/generated/prisma/client";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import {
  parsePermitFilters,
  queryFilteredPermits,
} from "@/lib/permit-queries";
import {
  commonPermitSchema,
  getPermitTypeDefinition,
  listPermitTypes,
  validateTypeData,
} from "@/lib/permit-registry";
import { prisma } from "@/lib/prisma";

const permitEquipmentSelect = {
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
} as const;

async function generateNextPermitNumber(): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `PTW-${year}-`;
  const existing = await prisma.permit.findMany({
    where: { permitNumber: { startsWith: prefix } },
    select: { permitNumber: true },
    orderBy: { permitNumber: "desc" },
    take: 1,
  });

  const lastSeq = existing[0]
    ? Number.parseInt(existing[0].permitNumber.slice(prefix.length), 10)
    : 0;
  const nextSeq = Number.isFinite(lastSeq) ? lastSeq + 1 : 1;
  return `${prefix}${String(nextSeq).padStart(4, "0")}`;
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const sp = request.nextUrl.searchParams;
  const filters = parsePermitFilters({
    status: sp.get("status"),
    type: sp.get("type"),
    areaId: sp.get("areaId"),
    from: sp.get("from"),
    to: sp.get("to"),
    myApprovals: sp.get("myApprovals") === "true",
  });

  const permits = await queryFilteredPermits(filters, session);
  return NextResponse.json({ permits }, { status: 200 });
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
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

  const rawType = typeof body.type === "string" ? body.type : "";
  const typeDef = getPermitTypeDefinition(rawType);
  if (!typeDef) {
    const supported = listPermitTypes()
      .map((def) => def.type)
      .join(", ");
    return NextResponse.json(
      { error: `Unsupported permit type. Supported types: ${supported}.` },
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

  const permitNumber = await generateNextPermitNumber();
  const created = await prisma.$transaction(async (tx) => {
    const permit = await tx.permit.create({
      data: {
        permitNumber,
        type: typeDef.type as PermitType,
        status: "DRAFT",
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
        requesterId: session.id,
      },
      select: {
        id: true,
        permitNumber: true,
        type: true,
        status: true,
        title: true,
        equipment: { select: permitEquipmentSelect },
        plannedStart: true,
        plannedEnd: true,
        typeData: true,
      },
    });

    await writeAuditLog(tx, {
      permitId: permit.id,
      actorId: session.id,
      action: "PERMIT_CREATED",
      fromValue: null,
      toValue: "DRAFT",
      comment: `Initial ${typeDef.shortLabel} draft created.`,
    });

    return permit;
  });

  const conflicts = await findPermitConflicts({
    type: created.type,
    areaId: created.equipment.area.id,
    plannedStart: created.plannedStart,
    plannedEnd: created.plannedEnd,
    excludePermitId: created.id,
  });

  return NextResponse.json({ permit: created, conflicts }, { status: 201 });
}
