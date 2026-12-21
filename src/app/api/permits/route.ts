import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const checklistItemSchema = z.object({
  item: z.string().trim().min(1),
  checked: z.boolean(),
});

const commonFieldsSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters."),
  workDescription: z
    .string()
    .trim()
    .min(5, "Describe the work to be performed."),
  contractorTeam: z
    .string()
    .trim()
    .min(2, "Enter the contractor or team performing the work."),
  equipmentId: z.string().trim().min(1, "Select the equipment item."),
  plannedStart: z
    .string()
    .datetime({ offset: true, message: "Invalid planned start time." }),
  plannedEnd: z
    .string()
    .datetime({ offset: true, message: "Invalid planned end time." }),
  hazardsIdentified: z.array(z.string().trim().min(1)).default([]),
  ppeRequired: z.array(z.string().trim().min(1)).default([]),
  precautionsChecklist: z.array(checklistItemSchema).default([]),
});

const hotWorkTypeDataSchema = z.object({
  hotWorkType: z.enum(["welding", "grinding", "cutting", "soldering"]),
  fireWatchAssigned: z.string().trim().min(2, "Assign a fire watch person."),
  fireExtinguisherType: z
    .string()
    .trim()
    .min(2, "Specify the fire extinguisher type present."),
  combustiblesClearedRadiusM: z.coerce
    .number()
    .finite()
    .min(0, "Radius cannot be negative.")
    .max(100, "Radius must be realistic (<= 100m)."),
  gasTest: z.object({
    lelPercent: z.coerce.number().finite().min(0).max(100),
    o2Percent: z.coerce.number().finite().min(0).max(100),
    testedAt: z
      .string()
      .datetime({ offset: true, message: "Invalid gas test time." }),
  }),
});

const confinedSpaceTypeDataSchema = z.object({
  spaceId: z.string().trim().min(2, "Space ID is required."),
  entryPoint: z.string().trim().min(2, "Entry point is required."),
  atmosphericTest: z.object({
    o2Percent: z.coerce.number().finite().min(0).max(100),
    lelPercent: z.coerce.number().finite().min(0).max(100),
    h2sPpm: z.coerce.number().finite().min(0).max(1000),
    coPpm: z.coerce.number().finite().min(0).max(5000),
    testedAt: z
      .string()
      .datetime({ offset: true, message: "Invalid atmospheric test time." }),
  }),
  standbyAttendantName: z
    .string()
    .trim()
    .min(2, "Standby attendant name is required."),
  rescuePlan: z.string().trim().min(5, "Describe the rescue plan."),
  ventilationMethod: z.string().trim().min(2, "Specify the ventilation method."),
});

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

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const permits = await prisma.permit.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      permitNumber: true,
      type: true,
      status: true,
      title: true,
      contractorTeam: true,
      equipment: { select: permitEquipmentSelect },
      plannedStart: true,
      plannedEnd: true,
      createdAt: true,
      requester: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  });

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

  const commonParsed = commonFieldsSchema.safeParse(body);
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

  const rawType = body.type;
  let validatedTypeData: Record<string, unknown>;

  if (rawType === "HOT_WORK") {
    const hotWorkParsed = hotWorkTypeDataSchema.safeParse(body.typeData);
    if (!hotWorkParsed.success) {
      return NextResponse.json(
        {
          error:
            hotWorkParsed.error.issues[0]?.message ??
            "Invalid Hot Work fields.",
        },
        { status: 400 },
      );
    }
    validatedTypeData = hotWorkParsed.data;
  } else if (rawType === "CONFINED_SPACE") {
    const confinedParsed = confinedSpaceTypeDataSchema.safeParse(body.typeData);
    if (!confinedParsed.success) {
      return NextResponse.json(
        {
          error:
            confinedParsed.error.issues[0]?.message ??
            "Invalid Confined Space fields.",
        },
        { status: 400 },
      );
    }
    validatedTypeData = {
      ...confinedParsed.data,
      entryExitLog: [],
    };
  } else {
    return NextResponse.json(
      {
        error:
          "Only HOT_WORK and CONFINED_SPACE permits are supported right now.",
      },
      { status: 400 },
    );
  }

  const permitNumber = await generateNextPermitNumber();
  const created = await prisma.permit.create({
    data: {
      permitNumber,
      type: rawType,
      status: "DRAFT",
      title: commonParsed.data.title,
      workDescription: commonParsed.data.workDescription,
      contractorTeam: commonParsed.data.contractorTeam,
      equipmentId: equipmentExists.id,
      hazardsIdentified: commonParsed.data.hazardsIdentified,
      ppeRequired: commonParsed.data.ppeRequired,
      precautionsChecklist: commonParsed.data.precautionsChecklist,
      typeData: validatedTypeData as object,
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

  return NextResponse.json({ permit: created }, { status: 201 });
}
