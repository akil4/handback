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
  const defaultPasswordHash = await bcrypt.hash("demo1234", 10);

  const users = [
    {
      name: "Ravi Kumar",
      email: "requester@opmaint.demo",
      role: Role.REQUESTER,
    },
    {
      name: "Meera Nair",
      email: "areaowner@opmaint.demo",
      role: Role.AREA_OWNER,
    },
    {
      name: "Arjun Menon",
      email: "safety@opmaint.demo",
      role: Role.SAFETY_OFFICER,
    },
    {
      name: "Priya Sharma",
      email: "admin@opmaint.demo",
      role: Role.ADMIN,
    },
  ];

  const createdUsers: Record<string, { id: string }> = {};

  for (const user of users) {
    createdUsers[user.role] = await prisma.user.upsert({
      where: { email: user.email },
      update: { name: user.name, role: user.role },
      create: {
        ...user,
        passwordHash: defaultPasswordHash,
      },
      select: { id: true },
    });
  }

  const now = new Date();
  const inTwoHours = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const tomorrowStart = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowEnd = new Date(now.getTime() + 28 * 60 * 60 * 1000);

  await prisma.permit.upsert({
    where: { permitNumber: "PTW-2026-0001" },
    update: {},
    create: {
      permitNumber: "PTW-2026-0001",
      type: PermitType.HOT_WORK,
      status: PermitStatus.ACTIVE,
      title: "Weld pipe rack bracket near Boiler Bay",
      workDescription:
        "MIG welding a replacement support bracket on condensate return line.",
      contractorTeam: "Apex Mechanical Contractors",
      plant: "Chennai Plant 1",
      area: "Boiler Bay",
      equipment: "BLR-PIPE-01",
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
    update: {},
    create: {
      permitNumber: "PTW-2026-0002",
      type: PermitType.CONFINED_SPACE,
      status: PermitStatus.DRAFT,
      title: "Internal inspection of Storage Tank T-204",
      workDescription:
        "Scheduled ultrasonic thickness check and sludge inspection inside tank.",
      contractorTeam: "SouthTech Inspection Crew",
      plant: "Chennai Plant 1",
      area: "Tank Farm",
      equipment: "TNK-204",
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

  console.log("Seeded 4 users and 2 starter permits.");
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
