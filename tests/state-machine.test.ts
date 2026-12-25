import { describe, expect, it } from "vitest";
import {
  ALLOWED_TRANSITIONS,
  assertTransition,
  canTransition,
  checkActivationWindow,
  checkAllApproversApproved,
  getApprovalQuorumStatus,
  isTerminalStatus,
  TERMINAL_STATUSES,
  type PermitStatusValue,
} from "@/lib/state-machine";

const ALL_STATUSES: PermitStatusValue[] = [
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
];

describe("Permit state machine transitions", () => {
  it("allows every declared transition in ALLOWED_TRANSITIONS", () => {
    for (const from of ALL_STATUSES) {
      for (const to of ALLOWED_TRANSITIONS[from]) {
        expect(canTransition(from, to)).toBe(true);
        expect(assertTransition(from, to)).toEqual({ ok: true });
      }
    }
  });

  it("blocks illegal shortcut and reactivation transitions", () => {
    const illegalPairs: Array<[PermitStatusValue, PermitStatusValue]> = [
      ["DRAFT", "APPROVED"],
      ["DRAFT", "ACTIVE"],
      ["DRAFT", "CLOSED"],
      ["PENDING_APPROVAL", "ACTIVE"],
      ["PENDING_APPROVAL", "CLOSED"],
      ["APPROVED", "CLOSED"],
      ["APPROVED", "CLOSED_VERIFIED"],
      ["ACTIVE", "CLOSED_VERIFIED"],
      ["ACTIVE", "DRAFT"],
      ["SUSPENDED", "CLOSED"],
      ["CLOSED", "ACTIVE"],
      ["EXPIRED", "ACTIVE"],
      ["EXPIRED", "APPROVED"],
      ["EXPIRED", "SUSPENDED"],
      ["REJECTED", "PENDING_APPROVAL"],
      ["REJECTED", "ACTIVE"],
      ["CANCELLED", "DRAFT"],
      ["CLOSED_VERIFIED", "ACTIVE"],
    ];

    for (const [from, to] of illegalPairs) {
      expect(canTransition(from, to)).toBe(false);
      const res = assertTransition(from, to);
      expect(res.ok).toBe(false);
    }
  });

  it("treats REJECTED, EXPIRED, CLOSED_VERIFIED, and CANCELLED as terminal", () => {
    for (const status of TERMINAL_STATUSES) {
      expect(isTerminalStatus(status)).toBe(true);
      expect(ALLOWED_TRANSITIONS[status]).toEqual([]);
      for (const target of ALL_STATUSES) {
        expect(canTransition(status, target)).toBe(false);
      }
    }
  });

  it("allows SUSPENDED permits to expire and never reactivate", () => {
    expect(assertTransition("SUSPENDED", "EXPIRED")).toEqual({ ok: true });
    expect(assertTransition("EXPIRED", "SUSPENDED").ok).toBe(false);
    expect(assertTransition("EXPIRED", "ACTIVE").ok).toBe(false);
  });
});

describe("Approval quorum rules", () => {
  it("requires both AREA_OWNER and SAFETY_OFFICER approvals", () => {
    expect(getApprovalQuorumStatus([]).isQuorumMet).toBe(false);
    expect(checkAllApproversApproved([]).ok).toBe(false);

    const onlyAreaOwner = getApprovalQuorumStatus([
      { approverId: "ao-1", role: "AREA_OWNER", decision: "APPROVED" },
    ]);
    expect(onlyAreaOwner.isQuorumMet).toBe(false);
    expect(onlyAreaOwner.missingRoles).toEqual(["SAFETY_OFFICER"]);

    const onlySafety = getApprovalQuorumStatus([
      { approverId: "so-1", role: "SAFETY_OFFICER", decision: "APPROVED" },
    ]);
    expect(onlySafety.isQuorumMet).toBe(false);
    expect(onlySafety.missingRoles).toEqual(["AREA_OWNER"]);

    const both = getApprovalQuorumStatus([
      { approverId: "ao-1", role: "AREA_OWNER", decision: "APPROVED" },
      { approverId: "so-1", role: "SAFETY_OFFICER", decision: "APPROVED" },
    ]);
    expect(both.isQuorumMet).toBe(true);
    expect(checkAllApproversApproved([
      { approverId: "ao-1", role: "AREA_OWNER", decision: "APPROVED" },
      { approverId: "so-1", role: "SAFETY_OFFICER", decision: "APPROVED" },
    ])).toEqual({ ok: true });
  });

  it("blocks activation when any rejection exists", () => {
    const res = checkAllApproversApproved([
      { approverId: "ao-1", role: "AREA_OWNER", decision: "APPROVED" },
      { approverId: "so-1", role: "SAFETY_OFFICER", decision: "REJECTED" },
    ]);
    expect(res.ok).toBe(false);
  });

  it("blocks a single admin filling both AREA_OWNER and SAFETY_OFFICER slots", () => {
    const singleActor = [
      { approverId: "admin-1", role: "AREA_OWNER", decision: "APPROVED" as const },
      { approverId: "admin-1", role: "SAFETY_OFFICER", decision: "APPROVED" as const },
    ];
    const quorum = getApprovalQuorumStatus(singleActor);
    expect(quorum.hasDistinctApprovers).toBe(false);
    expect(quorum.isQuorumMet).toBe(false);
    expect(checkAllApproversApproved(singleActor).ok).toBe(false);
  });
});

describe("Activation window checks", () => {
  const start = new Date("2026-12-25T08:00:00.000Z");
  const end = new Date("2026-12-25T12:00:00.000Z");

  it("rejects activation before plannedStart", () => {
    const res = checkActivationWindow({
      plannedStart: start,
      plannedEnd: end,
      now: new Date("2026-12-25T07:59:59.000Z"),
    });
    expect(res.ok).toBe(false);
  });

  it("rejects activation at or after plannedEnd", () => {
    expect(
      checkActivationWindow({ plannedStart: start, plannedEnd: end, now: end })
        .ok,
    ).toBe(false);
    expect(
      checkActivationWindow({
        plannedStart: start,
        plannedEnd: end,
        now: new Date("2026-12-25T13:00:00.000Z"),
      }).ok,
    ).toBe(false);
  });

  it("allows activation inside [plannedStart, plannedEnd)", () => {
    expect(
      checkActivationWindow({
        plannedStart: start,
        plannedEnd: end,
        now: start,
      }),
    ).toEqual({ ok: true });
    expect(
      checkActivationWindow({
        plannedStart: start,
        plannedEnd: end,
        now: new Date("2026-12-25T10:30:00.000Z"),
      }),
    ).toEqual({ ok: true });
  });
});
