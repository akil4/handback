import type { PermitStatus, PermitType, Prisma } from "@/generated/prisma/client";
import {
  computeOverlapMinutes,
  getConflictingPermitType,
  windowsOverlap,
  type ConflictSeverity,
  type PermitConflict,
} from "@/lib/conflict-utils";
import { prisma } from "@/lib/prisma";

export {
  computeOverlapMinutes,
  formatOverlapDuration,
  getConflictingPermitType,
  windowsOverlap,
  type ConflictSeverity,
  type PermitConflict,
} from "@/lib/conflict-utils";

export const CONFLICTING_STATUSES: readonly PermitStatus[] = [
  "PENDING_APPROVAL",
  "APPROVED",
  "ACTIVE",
  "SUSPENDED",
];

export const BLOCKING_CONFLICT_STATUSES: ReadonlySet<PermitStatus> = new Set([
  "ACTIVE",
  "SUSPENDED",
]);

export interface FindPermitConflictsInput {
  type: string;
  areaId: string;
  plannedStart: Date;
  plannedEnd: Date;
  excludePermitId?: string;
  now?: Date;
  statuses?: readonly PermitStatus[];
}

type DbClient = Prisma.TransactionClient | typeof prisma;

/**
 * Finds overlapping HOT_WORK <-> CONFINED_SPACE permits in the same plant area.
 * Ignores overdue APPROVED/ACTIVE/SUSPENDED permits whose plannedEnd has passed.
 */
export async function findPermitConflicts(
  input: FindPermitConflictsInput,
  db: DbClient = prisma,
): Promise<PermitConflict[]> {
  const conflictingType = getConflictingPermitType(input.type);
  if (!conflictingType) {
    return [];
  }

  const now = input.now ?? new Date();
  const allowedStatuses = input.statuses ?? CONFLICTING_STATUSES;
  const includePending = allowedStatuses.includes("PENDING_APPROVAL");
  const timedStatuses = allowedStatuses.filter(
    (s) => s !== "PENDING_APPROVAL",
  );

  const statusConditions: Prisma.PermitWhereInput[] = [];
  if (includePending) {
    statusConditions.push({ status: "PENDING_APPROVAL" });
  }
  if (timedStatuses.length > 0) {
    statusConditions.push({
      status: { in: timedStatuses },
      plannedEnd: { gt: now },
    });
  }
  if (statusConditions.length === 0) {
    return [];
  }

  const matches = await db.permit.findMany({
    where: {
      ...(input.excludePermitId ? { id: { not: input.excludePermitId } } : {}),
      type: conflictingType,
      equipment: { areaId: input.areaId },
      plannedStart: { lt: input.plannedEnd },
      plannedEnd: { gt: input.plannedStart },
      OR: statusConditions,
    },
    orderBy: { plannedStart: "asc" },
    select: {
      id: true,
      permitNumber: true,
      type: true,
      status: true,
      title: true,
      plannedStart: true,
      plannedEnd: true,
      equipment: {
        select: {
          tag: true,
          name: true,
          area: { select: { name: true } },
        },
      },
    },
  });

  return matches.map((row) => ({
    id: row.id,
    permitNumber: row.permitNumber,
    type: row.type,
    status: row.status,
    title: row.title,
    equipmentTag: row.equipment.tag,
    equipmentName: row.equipment.name,
    areaName: row.equipment.area.name,
    plannedStart: row.plannedStart.toISOString(),
    plannedEnd: row.plannedEnd.toISOString(),
    overlapMinutes: computeOverlapMinutes(
      input.plannedStart,
      input.plannedEnd,
      row.plannedStart,
      row.plannedEnd,
    ),
    severity: BLOCKING_CONFLICT_STATUSES.has(row.status)
      ? "BLOCKING"
      : "WARNING",
  }));
}

/**
 * Single-query batch helper for dashboard/list conflict indicators (no N+1).
 */
export async function getConflictSeverityMap(
  targetPermits: readonly {
    id: string;
    type: PermitType;
    status: PermitStatus;
    plannedStart: Date;
    plannedEnd: Date;
    areaId: string;
  }[],
  now: Date = new Date(),
): Promise<Map<string, ConflictSeverity>> {
  const result = new Map<string, ConflictSeverity>();
  const areaIds = Array.from(
    new Set(
      targetPermits
        .filter((p) => getConflictingPermitType(p.type) !== null)
        .map((p) => p.areaId),
    ),
  );
  if (areaIds.length === 0) {
    return result;
  }

  const liveCandidates = await prisma.permit.findMany({
    where: {
      type: { in: ["HOT_WORK", "CONFINED_SPACE"] },
      equipment: { areaId: { in: areaIds } },
      OR: [
        { status: "PENDING_APPROVAL" },
        {
          status: { in: ["APPROVED", "ACTIVE", "SUSPENDED"] },
          plannedEnd: { gt: now },
        },
      ],
    },
    select: {
      id: true,
      type: true,
      status: true,
      plannedStart: true,
      plannedEnd: true,
      equipment: { select: { areaId: true } },
    },
  });

  for (const permit of targetPermits) {
    const oppositeType = getConflictingPermitType(permit.type);
    if (!oppositeType) continue;
    if (
      permit.status === "REJECTED" ||
      permit.status === "EXPIRED" ||
      permit.status === "CLOSED" ||
      permit.status === "CLOSED_VERIFIED" ||
      permit.status === "CANCELLED"
    ) {
      continue;
    }

    let highest: ConflictSeverity | null = null;
    for (const candidate of liveCandidates) {
      if (candidate.id === permit.id) continue;
      if (candidate.type !== oppositeType) continue;
      if (candidate.equipment.areaId !== permit.areaId) continue;
      if (
        !windowsOverlap(
          permit.plannedStart,
          permit.plannedEnd,
          candidate.plannedStart,
          candidate.plannedEnd,
        )
      ) {
        continue;
      }

      if (BLOCKING_CONFLICT_STATUSES.has(candidate.status)) {
        highest = "BLOCKING";
        break;
      }
      highest = "WARNING";
    }

    if (highest) {
      result.set(permit.id, highest);
    }
  }

  return result;
}
