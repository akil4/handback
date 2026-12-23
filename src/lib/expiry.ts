import type { PermitStatus } from "@/generated/prisma/client";
import { writeAuditLog } from "@/lib/audit";
import { notifyPermitEvent } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

export const EXPIRABLE_STATUSES: readonly PermitStatus[] = [
  "APPROVED",
  "ACTIVE",
  "SUSPENDED",
];

export interface ExpireStaleResult {
  expiredCount: number;
  expiredPermitNumbers: string[];
}

/**
 * Transitions any APPROVED, ACTIVE, or SUSPENDED permit whose plannedEnd has
 * elapsed to terminal status EXPIRED. Uses atomic conditional updates so
 * concurrent readers or cron runs never write duplicate audit rows.
 */
export async function expireStalePermits(options?: {
  permitId?: string;
  now?: Date;
}): Promise<ExpireStaleResult> {
  const now = options?.now ?? new Date();

  const candidates = await prisma.permit.findMany({
    where: {
      ...(options?.permitId ? { id: options.permitId } : {}),
      status: { in: [...EXPIRABLE_STATUSES] },
      plannedEnd: { lte: now },
    },
    select: {
      id: true,
      permitNumber: true,
      status: true,
      plannedEnd: true,
      requester: { select: { email: true } },
      equipment: { select: { area: { select: { name: true } } } },
    },
  });

  if (candidates.length === 0) {
    return { expiredCount: 0, expiredPermitNumbers: [] };
  }

  const expiredPermitNumbers: string[] = [];

  for (const candidate of candidates) {
    const didExpire = await prisma.$transaction(async (tx) => {
      const updated = await tx.permit.updateMany({
        where: {
          id: candidate.id,
          status: candidate.status,
          plannedEnd: { lte: now },
        },
        data: { status: "EXPIRED" },
      });

      if (updated.count === 0) {
        return false;
      }

      await writeAuditLog(tx, {
        permitId: candidate.id,
        actorId: null,
        action: "PERMIT_EXPIRED",
        fromValue: candidate.status,
        toValue: "EXPIRED",
        comment: `Automatically expired after planned end (${candidate.plannedEnd.toISOString()}) elapsed.`,
      });

      return true;
    });

    if (didExpire) {
      expiredPermitNumbers.push(candidate.permitNumber);
      notifyPermitEvent({
        event: "PERMIT_EXPIRED",
        permitNumber: candidate.permitNumber,
        recipients: [
          candidate.requester.email,
          `Area Owner (${candidate.equipment.area.name})`,
          "Safety Officers",
        ],
        summary: `Auto-expired from ${candidate.status} after planned end elapsed. Raise a new permit to continue work.`,
      });
    }
  }

  return {
    expiredCount: expiredPermitNumbers.length,
    expiredPermitNumbers,
  };
}
