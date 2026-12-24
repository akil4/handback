import type {
  PermitStatus,
  PermitType,
  Prisma,
  Role,
} from "@/generated/prisma/client";
import { expireStalePermits } from "@/lib/expiry";
import { prisma } from "@/lib/prisma";

const VALID_STATUSES = new Set<string>([
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "ACTIVE",
  "SUSPENDED",
  "EXPIRED",
  "CLOSED",
  "CLOSED_VERIFIED",
  "REJECTED",
  "CANCELLED",
]);

const VALID_TYPES = new Set<string>([
  "HOT_WORK",
  "CONFINED_SPACE",
  "WORKING_AT_HEIGHT",
  "LOTO",
]);

export interface PermitFilterInput {
  status?: string | null;
  type?: string | null;
  areaId?: string | null;
  from?: string | null;
  to?: string | null;
  myApprovals?: boolean;
}

export interface ParsedPermitFilters {
  status?: PermitStatus;
  type?: PermitType;
  areaId?: string;
  from?: string;
  to?: string;
  myApprovals: boolean;
}

export function parsePermitFilters(raw: PermitFilterInput): ParsedPermitFilters {
  return {
    status: raw.status && VALID_STATUSES.has(raw.status) ? (raw.status as PermitStatus) : undefined,
    type: raw.type && VALID_TYPES.has(raw.type) ? (raw.type as PermitType) : undefined,
    areaId: raw.areaId?.trim() || undefined,
    from: raw.from?.trim() || undefined,
    to: raw.to?.trim() || undefined,
    myApprovals: Boolean(raw.myApprovals),
  };
}

function parseDateBoundary(value: string, endOfDay: boolean): Date | undefined {
  const iso = value.length === 10
    ? `${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`
    : value;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export const permitListSelect = {
  id: true,
  permitNumber: true,
  type: true,
  status: true,
  title: true,
  contractorTeam: true,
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
  plannedStart: true,
  plannedEnd: true,
  createdAt: true,
  requesterId: true,
  requester: {
    select: { id: true, name: true, email: true, role: true },
  },
} as const;

export async function queryFilteredPermits(
  filters: ParsedPermitFilters,
  session: { id: string; role: Role; assignedAreaId?: string | null },
  options?: { skipExpire?: boolean },
) {
  if (!options?.skipExpire) {
    await expireStalePermits();
  }

  const andConditions: Prisma.PermitWhereInput[] = [];

  if (filters.status) {
    andConditions.push({ status: filters.status });
  }

  if (filters.type) {
    andConditions.push({ type: filters.type });
  }

  if (filters.areaId) {
    andConditions.push({ equipment: { areaId: filters.areaId } });
  }

  if (filters.from) {
    const fromDate = parseDateBoundary(filters.from, false);
    if (fromDate) {
      andConditions.push({ plannedEnd: { gte: fromDate } });
    }
  }

  if (filters.to) {
    const toDate = parseDateBoundary(filters.to, true);
    if (toDate) {
      andConditions.push({ plannedStart: { lte: toDate } });
    }
  }

  if (filters.myApprovals) {
    if (session.role === "REQUESTER") {
      return [];
    }

    andConditions.push({ status: "PENDING_APPROVAL" });
    andConditions.push({ requesterId: { not: session.id } });

    if (session.role === "AREA_OWNER") {
      const assignedAreaId =
        session.assignedAreaId !== undefined
          ? session.assignedAreaId
          : (
              await prisma.user.findUnique({
                where: { id: session.id },
                select: { assignedAreaId: true },
              })
            )?.assignedAreaId;
      if (!assignedAreaId) {
        return [];
      }
      andConditions.push({
        equipment: { areaId: assignedAreaId },
      });
    }
  }

  return prisma.permit.findMany({
    where: andConditions.length > 0 ? { AND: andConditions } : undefined,
    orderBy: { createdAt: "desc" },
    select: permitListSelect,
  });
}

export async function getAreaFilterOptions() {
  return prisma.area.findMany({
    orderBy: [{ plant: { name: "asc" } }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      plant: { select: { name: true } },
    },
  });
}

export interface DashboardSpotlight {
  activeCount: number;
  expiringSoonPermits: Array<{
    id: string;
    permitNumber: string;
    title: string;
    plannedEnd: Date;
    areaName: string;
  }>;
  pendingMyApprovalCount: number;
  awaitingVerificationCount: number;
}

export async function getDashboardSpotlight(session: {
  id: string;
  role: Role;
  assignedAreaId?: string | null;
}): Promise<DashboardSpotlight> {
  const now = new Date();
  const inTwoHours = new Date(now.getTime() + 2 * 60 * 60 * 1000);

  const pendingWhere: Prisma.PermitWhereInput =
    session.role === "REQUESTER"
      ? { id: "__none__" }
      : {
          status: "PENDING_APPROVAL",
          requesterId: { not: session.id },
          ...(session.role === "AREA_OWNER"
            ? { equipment: { areaId: session.assignedAreaId ?? "__none__" } }
            : {}),
        };

  const [
    activeCount,
    expiringSoonPermits,
    pendingMyApprovalCount,
    awaitingVerificationCount,
  ] = await Promise.all([
    prisma.permit.count({
      where: { status: "ACTIVE", plannedEnd: { gt: now } },
    }),
    prisma.permit.findMany({
      where: {
        status: "ACTIVE",
        plannedEnd: { gt: now, lte: inTwoHours },
      },
      orderBy: { plannedEnd: "asc" },
      take: 5,
      select: {
        id: true,
        permitNumber: true,
        title: true,
        plannedEnd: true,
        equipment: { select: { area: { select: { name: true } } } },
      },
    }),
    prisma.permit.count({ where: pendingWhere }),
    prisma.permit.count({ where: { status: "CLOSED" } }),
  ]);

  return {
    activeCount,
    expiringSoonPermits: expiringSoonPermits.map((row) => ({
      id: row.id,
      permitNumber: row.permitNumber,
      title: row.title,
      plannedEnd: row.plannedEnd,
      areaName: row.equipment.area.name,
    })),
    pendingMyApprovalCount,
    awaitingVerificationCount,
  };
}
