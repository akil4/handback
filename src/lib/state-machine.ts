export type PermitStatusValue =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "ACTIVE"
  | "SUSPENDED"
  | "EXPIRED"
  | "CLOSED"
  | "CLOSED_VERIFIED"
  | "REJECTED"
  | "CANCELLED";

export type ApprovalRole = "AREA_OWNER" | "SAFETY_OFFICER";

export const REQUIRED_APPROVAL_ROLES: readonly ApprovalRole[] = [
  "AREA_OWNER",
  "SAFETY_OFFICER",
];

export const TERMINAL_STATUSES: ReadonlySet<PermitStatusValue> = new Set([
  "REJECTED",
  "EXPIRED",
  "CLOSED_VERIFIED",
  "CANCELLED",
]);

export const ALLOWED_TRANSITIONS: Readonly<
  Record<PermitStatusValue, readonly PermitStatusValue[]>
> = {
  DRAFT: ["PENDING_APPROVAL", "CANCELLED"],
  PENDING_APPROVAL: ["APPROVED", "REJECTED", "CANCELLED"],
  APPROVED: ["ACTIVE", "EXPIRED", "CANCELLED"],
  ACTIVE: ["SUSPENDED", "EXPIRED", "CLOSED", "CANCELLED"],
  SUSPENDED: ["ACTIVE", "EXPIRED", "CANCELLED"],
  EXPIRED: [],
  CLOSED: ["CLOSED_VERIFIED", "CANCELLED"],
  CLOSED_VERIFIED: [],
  REJECTED: [],
  CANCELLED: [],
};

export interface ApprovalRecordLike {
  approverId: string;
  role: string;
  decision: "APPROVED" | "REJECTED";
}

export interface ApprovalQuorumStatus {
  approvedRoles: ApprovalRole[];
  missingRoles: ApprovalRole[];
  hasRejected: boolean;
  isQuorumMet: boolean;
}

export function isTerminalStatus(status: PermitStatusValue): boolean {
  return TERMINAL_STATUSES.has(status);
}

export function canTransition(
  from: PermitStatusValue,
  to: PermitStatusValue,
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertTransition(
  from: PermitStatusValue,
  to: PermitStatusValue,
): { ok: true } | { ok: false; error: string } {
  if (canTransition(from, to)) {
    return { ok: true };
  }

  const allowed = ALLOWED_TRANSITIONS[from];
  if (allowed.length === 0) {
    return {
      ok: false,
      error: `Illegal transition: permit is in terminal status ${from} and cannot move to ${to}.`,
    };
  }

  return {
    ok: false,
    error: `Illegal transition from ${from} to ${to}. Allowed next states: ${allowed.join(", ")}.`,
  };
}

export function getApprovalQuorumStatus(
  approvals: readonly ApprovalRecordLike[],
): ApprovalQuorumStatus {
  const hasRejected = approvals.some((entry) => entry.decision === "REJECTED");
  const approvedSet = new Set<ApprovalRole>();

  for (const entry of approvals) {
    if (
      entry.decision === "APPROVED" &&
      (entry.role === "AREA_OWNER" || entry.role === "SAFETY_OFFICER")
    ) {
      approvedSet.add(entry.role);
    }
  }

  const approvedRoles = REQUIRED_APPROVAL_ROLES.filter((role) =>
    approvedSet.has(role),
  );
  const missingRoles = REQUIRED_APPROVAL_ROLES.filter(
    (role) => !approvedSet.has(role),
  );

  return {
    approvedRoles,
    missingRoles,
    hasRejected,
    isQuorumMet: !hasRejected && missingRoles.length === 0,
  };
}

export function checkAllApproversApproved(
  approvals: readonly ApprovalRecordLike[],
): { ok: true } | { ok: false; error: string } {
  const quorum = getApprovalQuorumStatus(approvals);
  if (quorum.hasRejected) {
    return {
      ok: false,
      error: "Cannot activate a permit that has a recorded rejection.",
    };
  }
  if (!quorum.isQuorumMet) {
    return {
      ok: false,
      error: `Cannot activate permit before all required approvers approve. Missing: ${quorum.missingRoles.join(", ")}.`,
    };
  }
  return { ok: true };
}

export function checkActivationWindow(input: {
  plannedStart: Date;
  plannedEnd: Date;
  now?: Date;
}): { ok: true } | { ok: false; error: string } {
  const now = input.now ?? new Date();

  if (now.getTime() < input.plannedStart.getTime()) {
    return {
      ok: false,
      error: `Permit cannot be activated before its planned start time (${input.plannedStart.toISOString()}).`,
    };
  }

  if (now.getTime() >= input.plannedEnd.getTime()) {
    return {
      ok: false,
      error: `Permit validity window ended at ${input.plannedEnd.toISOString()}. Raise a new permit instead.`,
    };
  }

  return { ok: true };
}

export function formatRequiredRole(role: ApprovalRole): string {
  return role === "AREA_OWNER" ? "Area Owner" : "Safety Officer";
}
