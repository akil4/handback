import "dotenv/config";
import bcrypt from "bcryptjs";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  ApprovalDecision,
  ExtensionStatus,
  PermitStatus,
  PermitType,
  PrismaClient,
  Role,
} from "../src/generated/prisma/client";
import { normalizePostgresUrl } from "../src/lib/db-url";

const rawConnectionString =
  process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!rawConnectionString) {
  throw new Error("DATABASE_URL or DATABASE_URL_UNPOOLED must be set.");
}

const connectionString = normalizePostgresUrl(rawConnectionString);

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const HOUR_MS = 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

function roundToMinute(ms: number): Date {
  return new Date(Math.floor(ms / MIN_MS) * MIN_MS);
}

interface SeedChildApproval {
  approverId: string;
  role: Role;
  decision: ApprovalDecision;
  comment: string | null;
  offsetMin: number;
}

interface SeedChildAudit {
  actorId: string | null;
  action: string;
  field?: string | null;
  fromValue?: string | null;
  toValue?: string | null;
  comment?: string | null;
  offsetMin: number;
}

interface SeedChildWorkLog {
  loggedById: string;
  entryType: "WORK_NOTE" | "ENTRY" | "EXIT";
  workerName: string;
  notes: string;
  offsetMin: number;
}

interface SeedChildExtension {
  requestedById: string;
  previousEnd: Date;
  requestedEnd: Date;
  reason: string;
  status: ExtensionStatus;
  decidedById?: string | null;
  decisionNote?: string | null;
  decidedAt?: Date | null;
}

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

  // 4. Users (4 demo logins; Area Owner assigned to Boiler Bay)
  const defaultPasswordHash = await bcrypt.hash("demo1234", 10);

  const userDefs = [
    {
      name: "Ravi Kumar",
      email: "requester@handback.demo",
      role: Role.REQUESTER,
      assignedAreaId: null,
    },
    {
      name: "Meera Nair",
      email: "areaowner@handback.demo",
      role: Role.AREA_OWNER,
      assignedAreaId: boilerBay.id,
    },
    {
      name: "Arjun Menon",
      email: "safety@handback.demo",
      role: Role.SAFETY_OFFICER,
      assignedAreaId: null,
    },
    {
      name: "Priya Sharma",
      email: "admin@handback.demo",
      role: Role.ADMIN,
      assignedAreaId: null,
    },
  ];

  const users: Record<Role, { id: string }> = {} as Record<Role, { id: string }>;
  for (const user of userDefs) {
    users[user.role] = await prisma.user.upsert({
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

  const nowMs = Math.floor(Date.now() / MIN_MS) * MIN_MS;
  const rel = (offsetMs: number) => roundToMinute(nowMs + offsetMs);

  const permitSpecs: Array<{
    permitNumber: string;
    type: PermitType;
    status: PermitStatus;
    title: string;
    workDescription: string;
    contractorTeam: string;
    equipmentTag: string;
    hazardsIdentified: string[];
    ppeRequired: string[];
    precautionsChecklist: Array<{ item: string; checked: boolean }>;
    typeData: Record<string, unknown>;
    plannedStart: Date;
    plannedEnd: Date;
    activatedAt?: Date | null;
    suspendedAt?: Date | null;
    closedAt?: Date | null;
    closedById?: string | null;
    completionNotes?: string | null;
    verifiedAt?: Date | null;
    verifiedById?: string | null;
    verificationNotes?: string | null;
    areaCleanConfirmed?: boolean;
    rejectionReason?: string | null;
    suspensionReason?: string | null;
    cancellationReason?: string | null;
    requesterId: string;
    approvals?: SeedChildApproval[];
    audits?: SeedChildAudit[];
    workLogs?: SeedChildWorkLog[];
    extensions?: SeedChildExtension[];
  }> = [
    // 1. ACTIVE — Expiring soon (+75m), overlaps PTW-2026-0003 in Boiler Bay, has pending extension + work log
    {
      permitNumber: "PTW-2026-0001",
      type: PermitType.HOT_WORK,
      status: PermitStatus.ACTIVE,
      title: "Weld pipe rack bracket near Boiler Bay",
      workDescription:
        "MIG welding a replacement support bracket on condensate return line section B-3.",
      contractorTeam: "Apex Mechanical Contractors",
      equipmentTag: "BLR-PIPE-01",
      hazardsIdentified: ["Open flame", "Hot sparks", "Adjacent gas line"],
      ppeRequired: ["Welding helmet", "FR coveralls", "Leather gloves"],
      precautionsChecklist: [
        { item: "Combustibles cleared within 10m", checked: true },
        { item: "ABC fire extinguisher staged", checked: true },
        { item: "Fire watch assigned", checked: true },
        { item: "Spark containment blankets in place", checked: true },
      ],
      typeData: {
        hotWorkType: "welding",
        fireWatchAssigned: "Suresh Babu",
        fireExtinguisherType: "ABC Dry Powder 9kg",
        combustiblesClearedRadiusM: 10,
        gasTest: {
          lelPercent: 0,
          o2Percent: 20.9,
          testedAt: rel(-95 * MIN_MS).toISOString(),
        },
      },
      plannedStart: rel(-2 * HOUR_MS),
      plannedEnd: rel(75 * MIN_MS),
      activatedAt: rel(-90 * MIN_MS),
      requesterId: users[Role.REQUESTER].id,
      approvals: [
        {
          approverId: users[Role.AREA_OWNER].id,
          role: Role.AREA_OWNER,
          decision: ApprovalDecision.APPROVED,
          comment: "Drain valve isolated and Boiler Bay housekeeping cleared.",
          offsetMin: -115,
        },
        {
          approverId: users[Role.SAFETY_OFFICER].id,
          role: Role.SAFETY_OFFICER,
          decision: ApprovalDecision.APPROVED,
          comment: "Zero LEL confirmed; fire watch stationed continuously.",
          offsetMin: -100,
        },
      ],
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CREATED",
          toValue: "DRAFT",
          comment: "Initial Hot Work draft created.",
          offsetMin: -150,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_SUBMITTED",
          fromValue: "DRAFT",
          toValue: "PENDING_APPROVAL",
          offsetMin: -140,
        },
        {
          actorId: users[Role.AREA_OWNER].id,
          action: "APPROVAL_RECORDED",
          fromValue: "PENDING_APPROVAL",
          toValue: "AREA_OWNER approved",
          comment: "Drain valve isolated and Boiler Bay housekeeping cleared.",
          offsetMin: -115,
        },
        {
          actorId: users[Role.SAFETY_OFFICER].id,
          action: "APPROVAL_RECORDED",
          fromValue: "PENDING_APPROVAL",
          toValue: "SAFETY_OFFICER approved",
          comment: "Zero LEL confirmed; fire watch stationed continuously.",
          offsetMin: -100,
        },
        {
          actorId: users[Role.SAFETY_OFFICER].id,
          action: "STATUS_CHANGED",
          fromValue: "PENDING_APPROVAL",
          toValue: "APPROVED",
          comment: "All required approvers have signed off.",
          offsetMin: -100,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_ACTIVATED",
          fromValue: "APPROVED",
          toValue: "ACTIVE",
          offsetMin: -90,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "WORK_LOG_ADDED",
          field: "ENTRY",
          toValue: "Ravi Kumar",
          comment: "Welding crew entered Boiler Bay with spark blankets staged.",
          offsetMin: -80,
        },
      ],
      workLogs: [
        {
          loggedById: users[Role.REQUESTER].id,
          entryType: "ENTRY",
          workerName: "Ravi Kumar",
          notes: "Welding crew entered Boiler Bay with fire watch Suresh Babu on post.",
          offsetMin: -80,
        },
        {
          loggedById: users[Role.SAFETY_OFFICER].id,
          entryType: "WORK_NOTE",
          workerName: "Arjun Menon",
          notes: "Mid-shift gas re-check clean: O2 20.9%, LEL 0.0%.",
          offsetMin: -35,
        },
      ],
      extensions: [
        {
          requestedById: users[Role.REQUESTER].id,
          previousEnd: rel(75 * MIN_MS),
          requestedEnd: rel(195 * MIN_MS),
          reason:
            "Need two extra hours to complete root-pass grinding and dye-penetrant inspection.",
          status: ExtensionStatus.PENDING,
        },
      ],
    },

    // 2. DRAFT — Ready to edit & submit
    {
      permitNumber: "PTW-2026-0002",
      type: PermitType.CONFINED_SPACE,
      status: PermitStatus.DRAFT,
      title: "Internal inspection of Storage Tank T-204",
      workDescription:
        "Scheduled ultrasonic thickness check and sludge level inspection inside Tank T-204.",
      contractorTeam: "SouthTech Inspection Crew",
      equipmentTag: "TNK-204",
      hazardsIdentified: ["Oxygen deficiency", "Toxic vapour", "Limited egress"],
      ppeRequired: ["Full-body harness", "Multi-gas detector", "SCBA standby"],
      precautionsChecklist: [
        { item: "Isolation blinds verified", checked: false },
        { item: "Forced ventilation running", checked: false },
        { item: "Rescue tripod staged outside manway", checked: false },
      ],
      typeData: {
        spaceId: "CS-T204",
        entryPoint: "North Manway M1",
        standbyAttendantName: "Karthik Raja",
        rescuePlan: "Tripod winch retrieval with plant ERT on standby.",
        ventilationMethod: "Forced-air blower (2000 CFM)",
        atmosphericTest: {
          o2Percent: 20.8,
          lelPercent: 0,
          h2sPpm: 0,
          coPpm: 0,
          testedAt: rel(-30 * MIN_MS).toISOString(),
        },
        entryExitLog: [],
      },
      plannedStart: rel(24 * HOUR_MS),
      plannedEnd: rel(28 * HOUR_MS),
      requesterId: users[Role.REQUESTER].id,
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CREATED",
          toValue: "DRAFT",
          comment: "Initial Confined Space draft created.",
          offsetMin: -45,
        },
      ],
    },

    // 3. PENDING_APPROVAL — Overlaps PTW-2026-0001 in Boiler Bay (SIMOPS Conflict!)
    {
      permitNumber: "PTW-2026-0003",
      type: PermitType.CONFINED_SPACE,
      status: PermitStatus.PENDING_APPROVAL,
      title: "Inspect boiler stack plenum duct",
      workDescription:
        "Visual refractory check and ash clearance inside lower plenum access hatch.",
      contractorTeam: "Kaveri Industrial Services",
      equipmentTag: "BLR-STK-02",
      hazardsIdentified: ["Toxic fumes", "Low oxygen", "Adjacent hot work"],
      ppeRequired: ["Full-body harness", "Multi-gas detector", "Dust respirator"],
      precautionsChecklist: [
        { item: "Flue dampers locked shut", checked: true },
        { item: "Forced ventilation running", checked: true },
        { item: "Rescue tripod and harness staged", checked: false },
      ],
      typeData: {
        spaceId: "CS-BLR-PLENUM",
        entryPoint: "Lower West Hatch H2",
        standbyAttendantName: "Manoj Pillai",
        rescuePlan: "Harness winch recovery via West Hatch with ERT notified.",
        ventilationMethod: "Dual axial exhaust fans (1500 CFM)",
        atmosphericTest: {
          o2Percent: 20.9,
          lelPercent: 0,
          h2sPpm: 0,
          coPpm: 2,
          testedAt: rel(-20 * MIN_MS).toISOString(),
        },
        entryExitLog: [],
      },
      plannedStart: rel(-15 * MIN_MS),
      plannedEnd: rel(3 * HOUR_MS),
      requesterId: users[Role.REQUESTER].id,
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CREATED",
          toValue: "DRAFT",
          comment: "Initial Confined Space draft created.",
          offsetMin: -60,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_SUBMITTED",
          fromValue: "DRAFT",
          toValue: "PENDING_APPROVAL",
          offsetMin: -30,
        },
      ],
    },

    // 4. APPROVED — Planned start is +2h (demonstrates early activation lock!)
    {
      permitNumber: "PTW-2026-0004",
      type: PermitType.LOTO,
      status: PermitStatus.APPROVED,
      title: "11kV switchgear breaker relay calibration",
      workDescription:
        "Rack out feeder breaker, apply LOTO locks and temporary earth, and test protection relays.",
      contractorTeam: "VoltSafe Power Engineers",
      equipmentTag: "SUB-SWG-11",
      hazardsIdentified: ["High voltage shock", "Arc flash"],
      ppeRequired: [
        "Insulated electrical gloves",
        "Arc-flash face shield",
        "Dielectric safety boots",
      ],
      precautionsChecklist: [
        { item: "Upstream breaker racked out and locked", checked: true },
        { item: "Danger tags affixed at every isolation point", checked: true },
        { item: "Zero-energy state verified with calibrated tester", checked: true },
      ],
      typeData: {
        equipmentTag: "SUB-SWG-11",
        voltageLevel: "11kV (HV)",
        isolationPoints: ["MCC-2 Feeder B1", "Local Isolator S11", "Control Fuse F4"],
        lockNumbers: ["LOTO-214", "LOTO-215"],
        tagNumbers: ["TAG-501", "TAG-502"],
        earthingApplied: true,
        testedDeadBy: "Senthil Nathan (HV Authorized)",
      },
      plannedStart: rel(2 * HOUR_MS),
      plannedEnd: rel(6 * HOUR_MS),
      requesterId: users[Role.REQUESTER].id,
      approvals: [
        {
          approverId: users[Role.AREA_OWNER].id,
          role: Role.AREA_OWNER,
          decision: ApprovalDecision.APPROVED,
          comment: "Switchgear bay access scheduled for afternoon window.",
          offsetMin: -50,
        },
        {
          approverId: users[Role.SAFETY_OFFICER].id,
          role: Role.SAFETY_OFFICER,
          decision: ApprovalDecision.APPROVED,
          comment: "Arc-flash PPE and earthing plan verified.",
          offsetMin: -40,
        },
      ],
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CREATED",
          toValue: "DRAFT",
          offsetMin: -120,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_SUBMITTED",
          fromValue: "DRAFT",
          toValue: "PENDING_APPROVAL",
          offsetMin: -90,
        },
        {
          actorId: users[Role.AREA_OWNER].id,
          action: "APPROVAL_RECORDED",
          fromValue: "PENDING_APPROVAL",
          toValue: "AREA_OWNER approved",
          offsetMin: -50,
        },
        {
          actorId: users[Role.SAFETY_OFFICER].id,
          action: "APPROVAL_RECORDED",
          fromValue: "PENDING_APPROVAL",
          toValue: "SAFETY_OFFICER approved",
          offsetMin: -40,
        },
        {
          actorId: users[Role.SAFETY_OFFICER].id,
          action: "STATUS_CHANGED",
          fromValue: "PENDING_APPROVAL",
          toValue: "APPROVED",
          comment: "All required approvers have signed off.",
          offsetMin: -40,
        },
      ],
    },

    // 5. SUSPENDED — High wind pause, still inside valid window (+3h)
    {
      permitNumber: "PTW-2026-0005",
      type: PermitType.WORKING_AT_HEIGHT,
      status: PermitStatus.SUSPENDED,
      title: "Stack platform handrail weld touch-up",
      workDescription:
        "Inspect and tighten corroded handrail bolts on the upper Boiler Stack platform.",
      contractorTeam: "Skyline Rigging Team",
      equipmentTag: "BLR-STK-02",
      hazardsIdentified: ["Fall from elevation", "Falling objects", "High wind"],
      ppeRequired: [
        "Full-body harness",
        "Double-lanyard with shock absorber",
        "Chin-strap safety helmet",
      ],
      precautionsChecklist: [
        { item: "Lower work zone barricaded", checked: true },
        { item: "Anchor point load-rated and checked", checked: true },
        { item: "Tools tethered", checked: true },
      ],
      typeData: {
        heightM: 14.5,
        accessMethod: "scaffold",
        fallArrestEquipment: "EN 361 full-body harness with twin shock-absorbing lanyard",
        anchorPointChecked: true,
        barricadingBelow: true,
      },
      plannedStart: rel(-2 * HOUR_MS),
      plannedEnd: rel(3 * HOUR_MS),
      activatedAt: rel(-100 * MIN_MS),
      suspendedAt: rel(-25 * MIN_MS),
      suspensionReason:
        "Wind gusts exceeded 35 km/h on stack anemometer. Work paused pending drop below safe limit.",
      requesterId: users[Role.REQUESTER].id,
      approvals: [
        {
          approverId: users[Role.AREA_OWNER].id,
          role: Role.AREA_OWNER,
          decision: ApprovalDecision.APPROVED,
          comment: "Platform clearance confirmed.",
          offsetMin: -140,
        },
        {
          approverId: users[Role.SAFETY_OFFICER].id,
          role: Role.SAFETY_OFFICER,
          decision: ApprovalDecision.APPROVED,
          comment: "Scaffold green-tagged and wind check briefed.",
          offsetMin: -125,
        },
      ],
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CREATED",
          toValue: "DRAFT",
          offsetMin: -180,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_SUBMITTED",
          fromValue: "DRAFT",
          toValue: "PENDING_APPROVAL",
          offsetMin: -165,
        },
        {
          actorId: users[Role.SAFETY_OFFICER].id,
          action: "STATUS_CHANGED",
          fromValue: "PENDING_APPROVAL",
          toValue: "APPROVED",
          offsetMin: -125,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_ACTIVATED",
          fromValue: "APPROVED",
          toValue: "ACTIVE",
          offsetMin: -100,
        },
        {
          actorId: users[Role.SAFETY_OFFICER].id,
          action: "PERMIT_SUSPENDED",
          fromValue: "ACTIVE",
          toValue: "SUSPENDED",
          comment: "Wind gusts exceeded 35 km/h on stack anemometer.",
          offsetMin: -25,
        },
      ],
    },

    // 6. EXPIRED — Past window with System · Auto-Expiry audit entry
    {
      permitNumber: "PTW-2026-0006",
      type: PermitType.HOT_WORK,
      status: PermitStatus.EXPIRED,
      title: "Grind weld seam on conveyor guard frame",
      workDescription:
        "Surface grinding of burred edges along Hydraulic Press Conveyor 04 side rail.",
      contractorTeam: "Deccan Fabrication Unit",
      equipmentTag: "PRS-CNV-04",
      hazardsIdentified: ["Hot sparks", "Noise", "Rotating parts nearby"],
      ppeRequired: ["Face shield", "Hearing protection", "Leather gloves"],
      precautionsChecklist: [
        { item: "Combustibles cleared within 10m", checked: true },
        { item: "Fire extinguisher staged", checked: true },
      ],
      typeData: {
        hotWorkType: "grinding",
        fireWatchAssigned: "Prakash Rao",
        fireExtinguisherType: "CO2 4.5kg",
        combustiblesClearedRadiusM: 12,
        gasTest: {
          lelPercent: 0,
          o2Percent: 20.9,
          testedAt: rel(-26 * HOUR_MS).toISOString(),
        },
      },
      plannedStart: rel(-26 * HOUR_MS),
      plannedEnd: rel(-22 * HOUR_MS),
      activatedAt: rel(-25 * HOUR_MS),
      requesterId: users[Role.REQUESTER].id,
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CREATED",
          toValue: "DRAFT",
          offsetMin: -1680,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_ACTIVATED",
          fromValue: "APPROVED",
          toValue: "ACTIVE",
          offsetMin: -1500,
        },
        {
          actorId: null,
          action: "PERMIT_EXPIRED",
          fromValue: "ACTIVE",
          toValue: "EXPIRED",
          comment: "Automatically expired after planned end elapsed.",
          offsetMin: -1320,
        },
      ],
    },

    // 7. CLOSED — Awaiting Safety Officer Step 2 verification
    {
      permitNumber: "PTW-2026-0007",
      type: PermitType.CONFINED_SPACE,
      status: PermitStatus.CLOSED,
      title: "Desilting Effluent Sump Pit T-301",
      workDescription:
        "Vacuum desilting and sump pump intake screen wash inside Pit T-301.",
      contractorTeam: "AquaClean Plant Services",
      equipmentTag: "TNK-301",
      hazardsIdentified: ["H2S vapour", "Slippery footing", "Limited egress"],
      ppeRequired: ["Full-body harness", "Multi-gas detector", "Chemical boots"],
      precautionsChecklist: [
        { item: "Inlet valves locked and blinded", checked: true },
        { item: "Forced ventilation running", checked: true },
        { item: "Standby attendant logged all entries/exits", checked: true },
      ],
      typeData: {
        spaceId: "CS-SUMP-301",
        entryPoint: "Top Grating Hatch G1",
        standbyAttendantName: "Deepak Verma",
        rescuePlan: "Tripod harness hoist retrieval; ERT on 2-minute standby.",
        ventilationMethod: "Portable centrifugal blower (1800 CFM)",
        atmosphericTest: {
          o2Percent: 20.7,
          lelPercent: 0,
          h2sPpm: 0,
          coPpm: 0,
          testedAt: rel(-6 * HOUR_MS).toISOString(),
        },
        entryExitLog: [],
      },
      plannedStart: rel(-6 * HOUR_MS),
      plannedEnd: rel(-1 * HOUR_MS),
      activatedAt: rel(-5.5 * HOUR_MS),
      closedAt: rel(-40 * MIN_MS),
      closedById: users[Role.REQUESTER].id,
      completionNotes:
        "Intake screen cleared, sludge removed, all tools and crew exited pit cleanly.",
      requesterId: users[Role.REQUESTER].id,
      workLogs: [
        {
          loggedById: users[Role.REQUESTER].id,
          entryType: "ENTRY",
          workerName: "Deepak Verma",
          notes: "Two technicians entered sump pit after clean gas reading.",
          offsetMin: -320,
        },
        {
          loggedById: users[Role.REQUESTER].id,
          entryType: "EXIT",
          workerName: "Deepak Verma",
          notes: "All crew and hoses exited sump pit; grating temporarily placed.",
          offsetMin: -50,
        },
      ],
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CREATED",
          toValue: "DRAFT",
          offsetMin: -420,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_ACTIVATED",
          fromValue: "APPROVED",
          toValue: "ACTIVE",
          offsetMin: -330,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CLOSED",
          fromValue: "ACTIVE",
          toValue: "CLOSED",
          comment: "Intake screen cleared, sludge removed, all tools and crew exited pit cleanly.",
          offsetMin: -40,
        },
      ],
    },

    // 8. CLOSED_VERIFIED — Complete 2-step handback trail
    {
      permitNumber: "PTW-2026-0008",
      type: PermitType.LOTO,
      status: PermitStatus.CLOSED_VERIFIED,
      title: "Conveyor drive motor bearing replacement",
      workDescription:
        "Isolated drive starter, replaced worn DE bearing on Conveyor 04 motor, and restored guards.",
      contractorTeam: "Pune Reliability Team",
      equipmentTag: "PRS-CNV-04",
      hazardsIdentified: ["Electrical shock", "Stored mechanical energy"],
      ppeRequired: ["Insulated gloves", "Safety glasses", "Steel-toe boots"],
      precautionsChecklist: [
        { item: "Main breaker locked out", checked: true },
        { item: "Zero-energy verified", checked: true },
        { item: "Guards reinstalled prior to handback", checked: true },
      ],
      typeData: {
        equipmentTag: "PRS-CNV-04",
        voltageLevel: "415V AC (LV)",
        isolationPoints: ["MCC-4 Feeder C7", "Local Disconnect LD-04"],
        lockNumbers: ["LOTO-308"],
        tagNumbers: ["TAG-612"],
        earthingApplied: false,
        testedDeadBy: "Vikram Joshi",
      },
      plannedStart: rel(-30 * HOUR_MS),
      plannedEnd: rel(-24 * HOUR_MS),
      activatedAt: rel(-29.5 * HOUR_MS),
      closedAt: rel(-25 * HOUR_MS),
      closedById: users[Role.REQUESTER].id,
      completionNotes:
        "Bearing replaced, belt tension verified, lock and tag removed only after guard reinstall.",
      verifiedAt: rel(-24.5 * HOUR_MS),
      verifiedById: users[Role.SAFETY_OFFICER].id,
      verificationNotes:
        "Area inspected clean, guards bolted, normal conveyor startup cleared.",
      areaCleanConfirmed: true,
      requesterId: users[Role.REQUESTER].id,
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CLOSED",
          fromValue: "ACTIVE",
          toValue: "CLOSED",
          comment: "Bearing replaced and guards reinstalled.",
          offsetMin: -1500,
        },
        {
          actorId: users[Role.SAFETY_OFFICER].id,
          action: "PERMIT_CLOSED_VERIFIED",
          fromValue: "CLOSED",
          toValue: "CLOSED_VERIFIED",
          comment: "Area inspected clean, guards bolted, normal conveyor startup cleared.",
          offsetMin: -1470,
        },
      ],
    },

    // 9. REJECTED — Missing anchor certification
    {
      permitNumber: "PTW-2026-0009",
      type: PermitType.WORKING_AT_HEIGHT,
      status: PermitStatus.REJECTED,
      title: "Temporary lifeline install on Tank T-204 roof",
      workDescription:
        "Rig temporary horizontal lifeline along Tank T-204 roof edge for painting crew.",
      contractorTeam: "Vertex Coatings",
      equipmentTag: "TNK-204",
      hazardsIdentified: ["Fall from elevation", "Tank roof edge exposure"],
      ppeRequired: ["Full-body harness", "Twin lanyard", "Helmet"],
      precautionsChecklist: [
        { item: "Anchor point load-rated and checked", checked: false },
        { item: "Drop-zone barricaded", checked: true },
      ],
      typeData: {
        heightM: 9.0,
        accessMethod: "ladder",
        fallArrestEquipment: "Standard harness with single lanyard",
        anchorPointChecked: false,
        barricadingBelow: true,
      },
      plannedStart: rel(-12 * HOUR_MS),
      plannedEnd: rel(-8 * HOUR_MS),
      rejectionReason:
        "Anchor point load certification is missing and single lanyard does not provide 100% tie-off.",
      requesterId: users[Role.REQUESTER].id,
      approvals: [
        {
          approverId: users[Role.SAFETY_OFFICER].id,
          role: Role.SAFETY_OFFICER,
          decision: ApprovalDecision.REJECTED,
          comment:
            "Anchor point load certification is missing and single lanyard does not provide 100% tie-off.",
          offsetMin: -780,
        },
      ],
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_SUBMITTED",
          fromValue: "DRAFT",
          toValue: "PENDING_APPROVAL",
          offsetMin: -820,
        },
        {
          actorId: users[Role.SAFETY_OFFICER].id,
          action: "PERMIT_REJECTED",
          fromValue: "PENDING_APPROVAL",
          toValue: "REJECTED",
          comment:
            "Anchor point load certification is missing and single lanyard does not provide 100% tie-off.",
          offsetMin: -780,
        },
      ],
    },

    // 10. CANCELLED — Work deferred to next outage
    {
      permitNumber: "PTW-2026-0010",
      type: PermitType.HOT_WORK,
      status: PermitStatus.CANCELLED,
      title: "Cut cable tray bracket outside Substation Bay",
      workDescription:
        "Trim redundant steel angle iron on cable tray corridor outside Panel 11.",
      contractorTeam: "VoltSafe Power Engineers",
      equipmentTag: "SUB-SWG-11",
      hazardsIdentified: ["Sparks", "Adjacent LV cabling"],
      ppeRequired: ["Face shield", "FR coveralls", "Welding gloves"],
      precautionsChecklist: [
        { item: "Cable blankets staged", checked: false },
      ],
      typeData: {
        hotWorkType: "cutting",
        fireWatchAssigned: "Nitin Kulkarni",
        fireExtinguisherType: "CO2 9kg",
        combustiblesClearedRadiusM: 8,
        gasTest: {
          lelPercent: 0,
          o2Percent: 20.9,
          testedAt: rel(-180 * MIN_MS).toISOString(),
        },
      },
      plannedStart: rel(48 * HOUR_MS),
      plannedEnd: rel(52 * HOUR_MS),
      cancellationReason:
        "Deferred to quarterly shutdown window per plant operations planner.",
      requesterId: users[Role.REQUESTER].id,
      audits: [
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CREATED",
          toValue: "DRAFT",
          offsetMin: -240,
        },
        {
          actorId: users[Role.REQUESTER].id,
          action: "PERMIT_CANCELLED",
          fromValue: "DRAFT",
          toValue: "CANCELLED",
          comment:
            "Deferred to quarterly shutdown window per plant operations planner.",
          offsetMin: -120,
        },
      ],
    },
  ];

  for (const spec of permitSpecs) {
    const equipment = equipmentByTag[spec.equipmentTag];
    const data = {
      type: spec.type,
      status: spec.status,
      title: spec.title,
      workDescription: spec.workDescription,
      contractorTeam: spec.contractorTeam,
      equipmentId: equipment.id,
      hazardsIdentified: spec.hazardsIdentified,
      ppeRequired: spec.ppeRequired,
      precautionsChecklist: spec.precautionsChecklist,
      typeData: spec.typeData as object,
      plannedStart: spec.plannedStart,
      plannedEnd: spec.plannedEnd,
      activatedAt: spec.activatedAt ?? null,
      suspendedAt: spec.suspendedAt ?? null,
      closedAt: spec.closedAt ?? null,
      closedById: spec.closedById ?? null,
      completionNotes: spec.completionNotes ?? null,
      verifiedAt: spec.verifiedAt ?? null,
      verifiedById: spec.verifiedById ?? null,
      verificationNotes: spec.verificationNotes ?? null,
      areaCleanConfirmed: spec.areaCleanConfirmed ?? false,
      rejectionReason: spec.rejectionReason ?? null,
      suspensionReason: spec.suspensionReason ?? null,
      cancellationReason: spec.cancellationReason ?? null,
      requesterId: spec.requesterId,
    };

    const permit = await prisma.permit.upsert({
      where: { permitNumber: spec.permitNumber },
      update: data,
      create: {
        permitNumber: spec.permitNumber,
        ...data,
      },
      select: { id: true },
    });

    if (spec.approvals && spec.approvals.length > 0) {
      const count = await prisma.permitApproval.count({
        where: { permitId: permit.id },
      });
      if (count === 0) {
        await prisma.permitApproval.createMany({
          data: spec.approvals.map((entry) => ({
            permitId: permit.id,
            approverId: entry.approverId,
            role: entry.role,
            decision: entry.decision,
            comment: entry.comment,
            createdAt: rel(entry.offsetMin * MIN_MS),
          })),
        });
      }
    }

    if (spec.audits && spec.audits.length > 0) {
      const count = await prisma.auditLog.count({
        where: { permitId: permit.id },
      });
      if (count === 0) {
        await prisma.auditLog.createMany({
          data: spec.audits.map((entry) => ({
            permitId: permit.id,
            actorId: entry.actorId,
            action: entry.action,
            field: entry.field ?? null,
            fromValue: entry.fromValue ?? null,
            toValue: entry.toValue ?? null,
            comment: entry.comment ?? null,
            createdAt: rel(entry.offsetMin * MIN_MS),
          })),
        });
      }
    }

    if (spec.workLogs && spec.workLogs.length > 0) {
      const count = await prisma.workLog.count({
        where: { permitId: permit.id },
      });
      if (count === 0) {
        await prisma.workLog.createMany({
          data: spec.workLogs.map((entry) => ({
            permitId: permit.id,
            loggedById: entry.loggedById,
            entryType: entry.entryType,
            workerName: entry.workerName,
            notes: entry.notes,
            recordedAt: rel(entry.offsetMin * MIN_MS),
          })),
        });
      }
    }

    if (spec.extensions && spec.extensions.length > 0) {
      const count = await prisma.permitExtension.count({
        where: { permitId: permit.id },
      });
      if (count === 0) {
        await prisma.permitExtension.createMany({
          data: spec.extensions.map((entry) => ({
            permitId: permit.id,
            requestedById: entry.requestedById,
            previousEnd: entry.previousEnd,
            requestedEnd: entry.requestedEnd,
            reason: entry.reason,
            status: entry.status,
            decidedById: entry.decidedById ?? null,
            decisionNote: entry.decisionNote ?? null,
            decidedAt: entry.decidedAt ?? null,
          })),
        });
      }
    }
  }

  const summary = {
    plants: await prisma.plant.count(),
    areas: await prisma.area.count(),
    equipment: await prisma.equipment.count(),
    users: await prisma.user.count(),
    permits: await prisma.permit.count(),
    approvals: await prisma.permitApproval.count(),
    auditLogs: await prisma.auditLog.count(),
    workLogs: await prisma.workLog.count(),
    extensions: await prisma.permitExtension.count(),
  };

  console.log("Seed complete:", JSON.stringify(summary));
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
