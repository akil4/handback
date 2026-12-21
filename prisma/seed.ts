import "dotenv/config";
import bcrypt from "bcryptjs";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  PermitStatus,
  PermitType,
  PrismaClient,
  Role,
} from "../src/generated/prisma/client";

const connectionString =
  process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL or DATABASE_URL_UNPOOLED must be set.");
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  // 1. Plants
  const chennai = await prisma.plant.upsert({
    where: { name: "Chennai Plant 1" },
    update: { code: "CHN-P1", location: "Sriperumbudur, Chennai" },
    create: {
      code: "CHN-P1",
      name: "Chennai Plant 1",
      location: "Sriperumbudur, Chennai",
    },
  });

  const pune = await prisma.plant.upsert({
    where: { name: "Pune Plant 2" },
    update: { code: "PUN-P2", location: "Chakan MIDC, Pune" },
    create: {
      code: "PUN-P2",
      name: "Pune Plant 2",
      location: "Chakan MIDC, Pune",
    },
  });

  // 2. Areas
  const boilerBay = await prisma.area.upsert({
    where: { plantId_name: { plantId: chennai.id, name: "Boiler Bay" } },
    update: { code: "BLR-BAY" },
    create: { code: "BLR-BAY", name: "Boiler Bay", plantId: chennai.id },
  });

  const tankFarm = await prisma.area.upsert({
    where: { plantId_name: { plantId: chennai.id, name: "Tank Farm" } },
    update: { code: "TNK-FRM" },
    create: { code: "TNK-FRM", name: "Tank Farm", plantId: chennai.id },
  });

  const substationBay = await prisma.area.upsert({
    where: { plantId_name: { plantId: pune.id, name: "Substation Bay" } },
    update: { code: "SUB-BAY" },
    create: { code: "SUB-BAY", name: "Substation Bay", plantId: pune.id },
  });

  const pressLineA = await prisma.area.upsert({
    where: { plantId_name: { plantId: pune.id, name: "Press Line A" } },
    update: { code: "PRS-A" },
    create: { code: "PRS-A", name: "Press Line A", plantId: pune.id },
  });

  // 3. Equipment (6 items across 2 plants / 4 areas)
  const equipmentDefs = [
    {
      tag: "BLR-PIPE-01",
      name: "Condensate Return Pipe Rack",
      areaId: boilerBay.id,
    },
    {
      tag: "BLR-STK-02",
      name: "Boiler Stack Inspection Platform",
      areaId: boilerBay.id,
    },
    {
      tag: "TNK-204",
      name: "Storage Tank T-204",
      areaId: tankFarm.id,
    },
    {
      tag: "TNK-301",
      name: "Effluent Sump Pit T-301",
      areaId: tankFarm.id,
    },
    {
      tag: "SUB-SWG-11",
      name: "11kV Switchgear Panel 11",
      areaId: substationBay.id,
    },
    {
      tag: "PRS-CNV-04",
      name: "Hydraulic Press Conveyor 04",
      areaId: pressLineA.id,
    },
  ];

  const equipmentByTag: Record<string, { id: string }> = {};
  for (const eq of equipmentDefs) {
    equipmentByTag[eq.tag] = await prisma.equipment.upsert({
      where: { tag: eq.tag },
      update: { name: eq.name, areaId: eq.areaId },
      create: eq,
      select: { id: true },
    });
  }

  // 4. Users (assign Area Owner to Boiler Bay)
  const defaultPasswordHash = await bcrypt.hash("demo1234", 10);

  const users = [
    {
      name: "Ravi Kumar",
      email: "requester@opmaint.demo",
      role: Role.REQUESTER,
      assignedAreaId: null,
    },
    {
      name: "Meera Nair",
      email: "areaowner@opmaint.demo",
      role: Role.AREA_OWNER,
      assignedAreaId: boilerBay.id,
    },
    {
      name: "Arjun Menon",
      email: "safety@opmaint.demo",
      role: Role.SAFETY_OFFICER,
      assignedAreaId: null,
    },
    {
      name: "Priya Sharma",
      email: "admin@opmaint.demo",
      role: Role.ADMIN,
      assignedAreaId: null,
    },
  ];

  const createdUsers: Record<string, { id: string }> = {};
  for (const user of users) {
    createdUsers[user.role] = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        role: user.role,
        assignedAreaId: user.assignedAreaId,
      },
      create: {
        ...user,
        passwordHash: defaultPasswordHash,
      },
      select: { id: true },
    });
  }

  // 5. Starter permits
  const now = new Date();
  const inTwoHours = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const tomorrowStart = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowEnd = new Date(now.getTime() + 28 * 60 * 60 * 1000);

  await prisma.permit.upsert({
    where: { permitNumber: "PTW-2026-0001" },
    update: { equipmentId: equipmentByTag["BLR-PIPE-01"].id },
    create: {
      permitNumber: "PTW-2026-0001",
      type: PermitType.HOT_WORK,
      status: PermitStatus.ACTIVE,
      title: "Weld pipe rack bracket near Boiler Bay",
      workDescription:
        "MIG welding a replacement support bracket on condensate return line.",
      contractorTeam: "Apex Mechanical Contractors",
      equipmentId: equipmentByTag["BLR-PIPE-01"].id,
      hazardsIdentified: ["Open flame", "Hot sparks", "Adjacent gas line"],
      ppeRequired: ["Welding helmet", "FR coveralls", "Leather gloves"],
      precautionsChecklist: [
        { item: "Combustibles cleared within 10m", checked: true },
        { item: "ABC fire extinguisher staged", checked: true },
        { item: "Fire watch assigned", checked: true },
      ],
      typeData: {
        hotWorkType: "welding",
        fireWatchAssigned: "Suresh Babu",
        fireExtinguisherType: "ABC Dry Powder 9kg",
        combustiblesClearedRadiusM: 10,
        gasTest: {
          lelPercent: 0,
          o2Percent: 20.9,
          testedAt: now.toISOString(),
        },
      },
      plannedStart: now,
      plannedEnd: inTwoHours,
      requesterId: createdUsers[Role.REQUESTER].id,
    },
  });

  await prisma.permit.upsert({
    where: { permitNumber: "PTW-2026-0002" },
    update: { equipmentId: equipmentByTag["TNK-204"].id },
    create: {
      permitNumber: "PTW-2026-0002",
      type: PermitType.CONFINED_SPACE,
      status: PermitStatus.DRAFT,
      title: "Internal inspection of Storage Tank T-204",
      workDescription:
        "Scheduled ultrasonic thickness check and sludge inspection inside tank.",
      contractorTeam: "SouthTech Inspection Crew",
      equipmentId: equipmentByTag["TNK-204"].id,
      hazardsIdentified: ["Low oxygen", "Toxic vapour", "Limited egress"],
      ppeRequired: ["Full-body harness", "Multi-gas detector", "SCBA standby"],
      precautionsChecklist: [
        { item: "Isolation blinds verified", checked: false },
        { item: "Forced ventilation running", checked: false },
      ],
      typeData: {
        spaceId: "CS-T204",
        entryPoint: "North Manway M1",
        standbyAttendantName: "Karthik Raja",
        rescuePlan: "Tripod winch retrieval with plant ERT on standby",
        ventilationMethod: "Forced-air blower (2000 CFM)",
      },
      plannedStart: tomorrowStart,
      plannedEnd: tomorrowEnd,
      requesterId: createdUsers[Role.REQUESTER].id,
    },
  });

  console.log(
    "Seeded 2 plants, 4 areas, 6 equipment items, 4 users, and 2 starter permits.",
  );
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
