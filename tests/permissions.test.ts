import { describe, expect, it } from "vitest";
import {
  canActivatePermit,
  canApprovePermit,
  canCancelPermit,
  canClosePermit,
  canDecideExtension,
  canEditPermit,
  canLogWork,
  canRejectPermit,
  canRequestExtension,
  canResumePermit,
  canSubmitPermit,
  canSuspendPermit,
  canVerifyClosure,
  type ActorContext,
  type PermitAccessContext,
} from "@/lib/permissions";

const BOILER_BAY = "area-boiler";
const TANK_FARM = "area-tank";

const requester: ActorContext = {
  id: "u-req",
  role: "REQUESTER",
  assignedAreaId: null,
};
const areaOwnerBoiler: ActorContext = {
  id: "u-ao-boiler",
  role: "AREA_OWNER",
  assignedAreaId: BOILER_BAY,
};
const areaOwnerUnassigned: ActorContext = {
  id: "u-ao-none",
  role: "AREA_OWNER",
  assignedAreaId: null,
};
const safetyOfficer: ActorContext = {
  id: "u-safety",
  role: "SAFETY_OFFICER",
  assignedAreaId: null,
};
const admin: ActorContext = {
  id: "u-admin",
  role: "ADMIN",
  assignedAreaId: null,
};

const boilerPermitByRequester: PermitAccessContext = {
  requesterId: requester.id,
  areaId: BOILER_BAY,
};
const tankPermitByRequester: PermitAccessContext = {
  requesterId: requester.id,
  areaId: TANK_FARM,
};

describe("Self-approval prevention across all roles", () => {
  it("blocks every role from approving, rejecting, or verifying their own permit", () => {
    for (const actor of [requester, areaOwnerBoiler, safetyOfficer, admin]) {
      const ownPermit: PermitAccessContext = {
        requesterId: actor.id,
        areaId: BOILER_BAY,
      };
      expect(canApprovePermit(actor, ownPermit).ok).toBe(false);
      expect(canRejectPermit(actor, ownPermit).ok).toBe(false);
      expect(canVerifyClosure(actor, ownPermit).ok).toBe(false);
      expect(canDecideExtension(actor, ownPermit, requester.id).ok).toBe(false);
      expect(
        canDecideExtension(actor, boilerPermitByRequester, actor.id).ok,
      ).toBe(false);
    }
  });

  it("blocks an admin who closed Step 1 from independently verifying Step 2", () => {
    expect(
      canVerifyClosure(admin, boilerPermitByRequester, admin.id).ok,
    ).toBe(false);
    expect(
      canVerifyClosure(safetyOfficer, boilerPermitByRequester, admin.id),
    ).toEqual({ ok: true });
  });
});

describe("Area Owner scoping", () => {
  it("allows approvals, edits, and work logs only in the assigned area", () => {
    expect(canApprovePermit(areaOwnerBoiler, boilerPermitByRequester)).toEqual({
      ok: true,
    });
    expect(canRejectPermit(areaOwnerBoiler, boilerPermitByRequester)).toEqual({
      ok: true,
    });
    expect(canLogWork(areaOwnerBoiler, boilerPermitByRequester)).toEqual({
      ok: true,
    });
    expect(
      canEditPermit(areaOwnerBoiler, boilerPermitByRequester, "PENDING_APPROVAL"),
    ).toEqual({ ok: true });

    expect(canApprovePermit(areaOwnerBoiler, tankPermitByRequester).ok).toBe(
      false,
    );
    expect(canRejectPermit(areaOwnerBoiler, tankPermitByRequester).ok).toBe(
      false,
    );
    expect(canLogWork(areaOwnerBoiler, tankPermitByRequester).ok).toBe(false);
    expect(
      canEditPermit(areaOwnerBoiler, tankPermitByRequester, "PENDING_APPROVAL")
        .ok,
    ).toBe(false);

    expect(canApprovePermit(areaOwnerUnassigned, boilerPermitByRequester).ok).toBe(
      false,
    );
  });
});

describe("Role-specific workflow permissions", () => {
  it("restricts requester to owner lifecycle actions", () => {
    expect(canSubmitPermit(requester, boilerPermitByRequester)).toEqual({
      ok: true,
    });
    expect(canActivatePermit(requester, boilerPermitByRequester)).toEqual({
      ok: true,
    });
    expect(canClosePermit(requester, boilerPermitByRequester)).toEqual({
      ok: true,
    });
    expect(canCancelPermit(requester, boilerPermitByRequester)).toEqual({
      ok: true,
    });
    expect(canRequestExtension(requester, boilerPermitByRequester)).toEqual({
      ok: true,
    });
    expect(canEditPermit(requester, boilerPermitByRequester, "DRAFT")).toEqual({
      ok: true,
    });

    expect(canSuspendPermit(requester).ok).toBe(false);
    expect(canResumePermit(requester).ok).toBe(false);
    expect(canVerifyClosure(requester, boilerPermitByRequester).ok).toBe(false);
    expect(
      canSubmitPermit(requester, { requesterId: "other", areaId: BOILER_BAY })
        .ok,
    ).toBe(false);
    expect(
      canClosePermit(requester, { requesterId: "other", areaId: BOILER_BAY })
        .ok,
    ).toBe(false);
  });

  it("grants safety officer oversight controls without requester closure ownership", () => {
    expect(canApprovePermit(safetyOfficer, tankPermitByRequester)).toEqual({
      ok: true,
    });
    expect(canSuspendPermit(safetyOfficer)).toEqual({ ok: true });
    expect(canResumePermit(safetyOfficer)).toEqual({ ok: true });
    expect(canVerifyClosure(safetyOfficer, tankPermitByRequester)).toEqual({
      ok: true,
    });
    expect(
      canDecideExtension(safetyOfficer, tankPermitByRequester, requester.id),
    ).toEqual({ ok: true });
    expect(canClosePermit(safetyOfficer, tankPermitByRequester).ok).toBe(false);
    expect(canRequestExtension(safetyOfficer, tankPermitByRequester).ok).toBe(
      false,
    );
  });

  it("allows non-self admin oversight and blocks draft editing by non-owner area owner", () => {
    expect(canApprovePermit(admin, tankPermitByRequester)).toEqual({
      ok: true,
    });
    expect(canVerifyClosure(admin, tankPermitByRequester)).toEqual({
      ok: true,
    });
    expect(
      canEditPermit(areaOwnerBoiler, boilerPermitByRequester, "DRAFT").ok,
    ).toBe(false);
    expect(canEditPermit(admin, boilerPermitByRequester, "DRAFT")).toEqual({
      ok: true,
    });
  });
});
