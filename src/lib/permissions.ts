import type { PermitStatus, Role } from "@/generated/prisma/client";

export interface ActorContext {
  id: string;
  role: Role;
  assignedAreaId: string | null;
}

export interface PermitAccessContext {
  requesterId: string;
  areaId: string;
}

export type PermissionCheck = { ok: true } | { ok: false; error: string };

const APPROVER_ROLES = new Set<Role>(["AREA_OWNER", "SAFETY_OFFICER", "ADMIN"]);

export function canSubmitPermit(
  actor: ActorContext,
  permit: PermitAccessContext,
): PermissionCheck {
  if (actor.id === permit.requesterId || actor.role === "ADMIN") {
    return { ok: true };
  }
  return {
    ok: false,
    error: "Only the permit requester or an Admin can submit this permit.",
  };
}

export function canApprovePermit(
  actor: ActorContext,
  permit: PermitAccessContext,
): PermissionCheck {
  if (actor.id === permit.requesterId) {
    return {
      ok: false,
      error: "You cannot approve your own permit, even with an approver role.",
    };
  }

  if (!APPROVER_ROLES.has(actor.role)) {
    return {
      ok: false,
      error:
        "Only Area Owners, Safety Officers, or Admins can approve permits.",
    };
  }

  if (actor.role === "AREA_OWNER") {
    if (!actor.assignedAreaId || actor.assignedAreaId !== permit.areaId) {
      return {
        ok: false,
        error:
          "Area Owners can only approve permits for equipment in their assigned area.",
      };
    }
  }

  return { ok: true };
}

export function canRejectPermit(
  actor: ActorContext,
  permit: PermitAccessContext,
): PermissionCheck {
  if (actor.id === permit.requesterId) {
    return {
      ok: false,
      error:
        "You cannot reject your own permit. Cancel it instead if it is no longer needed.",
    };
  }

  if (!APPROVER_ROLES.has(actor.role)) {
    return {
      ok: false,
      error: "Only Area Owners, Safety Officers, or Admins can reject permits.",
    };
  }

  if (actor.role === "AREA_OWNER") {
    if (!actor.assignedAreaId || actor.assignedAreaId !== permit.areaId) {
      return {
        ok: false,
        error:
          "Area Owners can only reject permits for equipment in their assigned area.",
      };
    }
  }

  return { ok: true };
}

export function canActivatePermit(
  actor: ActorContext,
  permit: PermitAccessContext,
): PermissionCheck {
  if (
    actor.id === permit.requesterId ||
    actor.role === "SAFETY_OFFICER" ||
    actor.role === "ADMIN"
  ) {
    return { ok: true };
  }
  return {
    ok: false,
    error:
      "Only the permit requester, a Safety Officer, or an Admin can activate this permit.",
  };
}

export function canSuspendPermit(actor: ActorContext): PermissionCheck {
  if (actor.role === "SAFETY_OFFICER" || actor.role === "ADMIN") {
    return { ok: true };
  }
  return {
    ok: false,
    error: "Only Safety Officers or Admins can suspend an active permit.",
  };
}

export function canResumePermit(actor: ActorContext): PermissionCheck {
  if (actor.role === "SAFETY_OFFICER" || actor.role === "ADMIN") {
    return { ok: true };
  }
  return {
    ok: false,
    error: "Only Safety Officers or Admins can resume a suspended permit.",
  };
}

export function canCancelPermit(
  actor: ActorContext,
  permit: PermitAccessContext,
): PermissionCheck {
  if (
    actor.id === permit.requesterId ||
    actor.role === "SAFETY_OFFICER" ||
    actor.role === "ADMIN"
  ) {
    return { ok: true };
  }
  return {
    ok: false,
    error:
      "Only the permit requester, a Safety Officer, or an Admin can cancel this permit.",
  };
}

export function canClosePermit(
  actor: ActorContext,
  permit: PermitAccessContext,
): PermissionCheck {
  if (actor.id === permit.requesterId || actor.role === "ADMIN") {
    return { ok: true };
  }
  return {
    ok: false,
    error: "Only the permit requester or an Admin can mark work complete.",
  };
}

export function canVerifyClosure(
  actor: ActorContext,
  permit: PermitAccessContext,
  closedById?: string | null,
): PermissionCheck {
  if (actor.id === permit.requesterId) {
    return {
      ok: false,
      error: "You cannot verify closure of your own permit.",
    };
  }
  if (closedById && actor.id === closedById) {
    return {
      ok: false,
      error:
        "You cannot verify closure of a permit that you marked complete in Step 1.",
    };
  }
  if (actor.role === "SAFETY_OFFICER" || actor.role === "ADMIN") {
    return { ok: true };
  }
  return {
    ok: false,
    error: "Only Safety Officers or Admins can verify permit closure.",
  };
}

export function canLogWork(
  actor: ActorContext,
  permit: PermitAccessContext,
): PermissionCheck {
  if (
    actor.id === permit.requesterId ||
    actor.role === "SAFETY_OFFICER" ||
    actor.role === "ADMIN"
  ) {
    return { ok: true };
  }
  if (
    actor.role === "AREA_OWNER" &&
    actor.assignedAreaId !== null &&
    actor.assignedAreaId === permit.areaId
  ) {
    return { ok: true };
  }
  return {
    ok: false,
    error:
      "Only the permit requester, the assigned Area Owner, a Safety Officer, or an Admin can add work log entries.",
  };
}

export function canEditPermit(
  actor: ActorContext,
  permit: PermitAccessContext,
  status: PermitStatus,
): PermissionCheck {
  if (status === "DRAFT") {
    if (actor.id === permit.requesterId || actor.role === "ADMIN") {
      return { ok: true };
    }
    return {
      ok: false,
      error: "You can only edit your own draft permits.",
    };
  }

  if (
    actor.id === permit.requesterId ||
    actor.role === "SAFETY_OFFICER" ||
    actor.role === "ADMIN"
  ) {
    return { ok: true };
  }

  if (
    actor.role === "AREA_OWNER" &&
    actor.assignedAreaId !== null &&
    actor.assignedAreaId === permit.areaId
  ) {
    return { ok: true };
  }

  return {
    ok: false,
    error:
      "Only the permit requester, the assigned Area Owner, a Safety Officer, or an Admin can edit this submitted permit.",
  };
}

export function canRequestExtension(
  actor: ActorContext,
  permit: PermitAccessContext,
): PermissionCheck {
  if (actor.id === permit.requesterId || actor.role === "ADMIN") {
    return { ok: true };
  }
  return {
    ok: false,
    error: "Only the permit requester or an Admin can request an extension.",
  };
}

export function canDecideExtension(
  actor: ActorContext,
  permit: PermitAccessContext,
  requestedById: string,
): PermissionCheck {
  if (actor.id === permit.requesterId || actor.id === requestedById) {
    return {
      ok: false,
      error:
        "You cannot approve or reject an extension on your own permit or request.",
    };
  }
  if (actor.role === "SAFETY_OFFICER" || actor.role === "ADMIN") {
    return { ok: true };
  }
  return {
    ok: false,
    error: "Only Safety Officers or Admins can decide extension requests.",
  };
}
