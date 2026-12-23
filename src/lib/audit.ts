import type { Prisma } from "@/generated/prisma/client";

export interface AuditLogInput {
  permitId: string;
  actorId: string;
  action: string;
  field?: string | null;
  fromValue?: string | null;
  toValue?: string | null;
  comment?: string | null;
}

export async function writeAuditLog(
  tx: Prisma.TransactionClient,
  input: AuditLogInput,
) {
  return tx.auditLog.create({
    data: {
      permitId: input.permitId,
      actorId: input.actorId,
      action: input.action,
      field: input.field ?? null,
      fromValue: input.fromValue ?? null,
      toValue: input.toValue ?? null,
      comment: input.comment ?? null,
    },
  });
}

const ACTION_LABELS: Record<string, string> = {
  PERMIT_CREATED: "Created permit draft",
  PERMIT_SUBMITTED: "Submitted for approval",
  APPROVAL_RECORDED: "Recorded approval",
  STATUS_CHANGED: "Status updated",
  PERMIT_REJECTED: "Rejected permit",
  PERMIT_ACTIVATED: "Activated permit",
  PERMIT_SUSPENDED: "Suspended permit",
  PERMIT_RESUMED: "Resumed permit",
  PERMIT_CANCELLED: "Cancelled permit",
  PERMIT_CLOSED: "Marked work complete",
  PERMIT_CLOSED_VERIFIED: "Verified closure",
  PERMIT_EXPIRED: "Auto-expired",
  FIELD_UPDATED: "Updated field",
  EXTENSION_REQUESTED: "Requested extension",
  EXTENSION_APPROVED: "Approved extension",
  EXTENSION_REJECTED: "Rejected extension",
  WORK_LOG_ADDED: "Logged work entry",
};

export function getAuditActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action.replaceAll("_", " ");
}
