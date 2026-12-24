import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { PermitStatus } from "@/generated/prisma/client";
import { computePermitFieldDiffs, writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import { expireStalePermits } from "@/lib/expiry";
import { canEditPermit } from "@/lib/permissions";
import {
  commonPermitSchema,
  getPermitTypeDefinition,
  validateTypeData,
  type ChecklistItem,
} from "@/lib/permit-registry";
import { prisma } from "@/lib/prisma";

const POST_SUBMISSION_EDITABLE_STATUSES = new Set<PermitStatus>([
  "PENDING_APPROVAL",
  "APPROVED",
  "ACTIVE",
  "SUSPENDED",
]);

const editReasonSchema = z
  .string()
  .trim()
  .min(
    3,
    "Provide a reason for editing a submitted permit (at least 3 characters).",
  )
  .max(500, "Edit reason cannot exceed 500 characters.");

function toChecklistItems(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is ChecklistItem =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as ChecklistItem).item === "string" &&
      typeof (entry as ChecklistItem).checked === "boolean",
  );
}

const permitSelect = {
  id: true,
  permitNumber: true,
  type: true,
  status: true,
  title: true,
  workDescription: true,
  contractorTeam: true,
  equipmentId: true,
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
  hazardsIdentified: true,
  ppeRequired: true,
  precautionsChecklist: true,
  typeData: true,
  plannedStart: true,
  plannedEnd: true,
  activatedAt: true,
  suspendedAt: true,
  closedAt: true,
  completionNotes: true,
  closerSignature: true,
  verifiedAt: true,
  verificationNotes: true,
  verifierSignature: true,
  areaCleanConfirmed: true,
  rejectionReason: true,
  suspensionReason: true,
  cancellationReason: true,
  extensionCount: true,
  requesterId: true,
  requester: {
    select: { id: true, name: true, email: true, role: true },
  },
  closedBy: {
    select: { id: true, name: true, email: true, role: true },
  },
  verifiedBy: {
    select: { id: true, name: true, email: true, role: true },
  },
  extensions: {
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      previousEnd: true,
      requestedEnd: true,
      reason: true,
      status: true,
      decisionNote: true,
      decidedAt: true,
      createdAt: true,
      requestedBy: {
        select: { id: true, name: true, role: true },
      },
      decidedBy: {
        select: { id: true, name: true, role: true },
      },
    },
  },
  approvals: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      role: true,
      decision: true,
      comment: true,
      signatureData: true,
      createdAt: true,
      approver: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  },
  workLogs: {
    orderBy: { recordedAt: "asc" },
    select: {
      id: true,
      entryType: true,
      workerName: true,
      notes: true,
      recordedAt: true,
      loggedBy: {
        select: { id: true, name: true, role: true },
      },
    },
  },
  auditLogs: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      action: true,
      field: true,
      fromValue: true,
      toValue: true,
      comment: true,
      createdAt: true,
      actor: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  },
  createdAt: true,
  updatedAt: true,
} as const;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  await expireStalePermits({ permitId: id });
  const permit = await prisma.permit.findUnique({
    where: { id },
    select: permitSelect,
  });

  if (!permit) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const conflicts =
    permit.status === "REJECTED" ||
    permit.status === "EXPIRED" ||
    permit.status === "CLOSED" ||
    permit.status === "CLOSED_VERIFIED" ||
    permit.status === "CANCELLED"
      ? []
      : await findPermitConflicts({
          type: permit.type,
          areaId: permit.equipment.area.id,
          plannedStart: permit.plannedStart,
          plannedEnd: permit.plannedEnd,
          excludePermitId: permit.id,
        });

  return NextResponse.json({ permit, conflicts }, { status: 200 });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  await expireStalePermits({ permitId: id });
  const existing = await prisma.permit.findUnique({
    where: { id },
    select: {
      id: true,
      type: true,
      status: true,
      requesterId: true,
      title: true,
      workDescription: true,
      contractorTeam: true,
      equipmentId: true,
      equipment: {
        select: { areaId: true },
      },
      hazardsIdentified: true,
      ppeRequired: true,
      precautionsChecklist: true,
      typeData: true,
      plannedStart: true,
      plannedEnd: true,
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Permit not found." }, { status: 404 });
  }

  const isDraft = existing.status === "DRAFT";
  if (!isDraft && !POST_SUBMISSION_EDITABLE_STATUSES.has(existing.status)) {
    return NextResponse.json(
      {
        error: `Permits in ${existing.status} status cannot be edited.`,
      },
      { status: 409 },
    );
  }

  const editPerm = canEditPermit(
    session,
    { requesterId: existing.requesterId, areaId: existing.equipment.areaId },
    existing.status,
  );
  if (!editPerm.ok) {
    return NextResponse.json({ error: editPerm.error }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    const parsedBody = await request.json();
    if (!parsedBody || typeof parsedBody !== "object") {
      return NextResponse.json(
        { error: "Request body must be a JSON object." },
        { status: 400 },
      );
    }
    body = parsedBody as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const typeDef = getPermitTypeDefinition(existing.type);
  if (!typeDef) {
    return NextResponse.json(
      { error: `Unsupported permit type: ${existing.type}` },
      { status: 400 },
    );
  }

  const commonParsed = commonPermitSchema.safeParse(body);
  if (!commonParsed.success) {
    return NextResponse.json(
      {
        error:
          commonParsed.error.issues[0]?.message ?? "Invalid permit fields.",
      },
      { status: 400 },
    );
  }

  const plannedStart = new Date(commonParsed.data.plannedStart);
  const plannedEnd = new Date(commonParsed.data.plannedEnd);
  if (plannedEnd <= plannedStart) {
    return NextResponse.json(
      { error: "Planned end time must be after planned start time." },
      { status: 400 },
    );
  }

  if (!isDraft) {
    if (
      commonParsed.data.equipmentId !== existing.equipmentId ||
      plannedStart.getTime() !== existing.plannedStart.getTime() ||
      plannedEnd.getTime() !== existing.plannedEnd.getTime()
    ) {
      return NextResponse.json(
        {
          error:
            "Equipment location and planned validity window cannot be changed after submission.",
        },
        { status: 409 },
      );
    }
  }

  const typeResult = validateTypeData(typeDef, body.typeData);
  if (!typeResult.success) {
    return NextResponse.json({ error: typeResult.error }, { status: 400 });
  }

  if (isDraft) {
    const equipmentExists = await prisma.equipment.findUnique({
      where: { id: commonParsed.data.equipmentId },
      select: { id: true },
    });
    if (!equipmentExists) {
      return NextResponse.json(
        { error: "Selected equipment item does not exist." },
        { status: 400 },
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.permit.updateMany({
        where: { id: existing.id, status: "DRAFT" },
        data: {
          title: commonParsed.data.title,
          workDescription: commonParsed.data.workDescription,
          contractorTeam: commonParsed.data.contractorTeam,
          equipmentId: equipmentExists.id,
          hazardsIdentified: commonParsed.data.hazardsIdentified,
          ppeRequired: commonParsed.data.ppeRequired,
          precautionsChecklist: commonParsed.data.precautionsChecklist,
          typeData: typeResult.data as object,
          plannedStart,
          plannedEnd,
        },
      });
      if (res.count === 0) return null;
      return tx.permit.findUnique({
        where: { id: existing.id },
        select: permitSelect,
      });
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Permit state changed concurrently. Refresh and try again." },
        { status: 409 },
      );
    }

    const conflicts = await findPermitConflicts({
      type: updated.type,
      areaId: updated.equipment.area.id,
      plannedStart: updated.plannedStart,
      plannedEnd: updated.plannedEnd,
      excludePermitId: updated.id,
    });

    return NextResponse.json({ permit: updated, conflicts }, { status: 200 });
  }

  const reasonParsed = editReasonSchema.safeParse(body.editReason);
  if (!reasonParsed.success) {
    return NextResponse.json(
      {
        error:
          reasonParsed.error.issues[0]?.message ??
          "Reason for editing is required.",
      },
      { status: 400 },
    );
  }

  const diffs = computePermitFieldDiffs(
    {
      title: existing.title,
      workDescription: existing.workDescription,
      contractorTeam: existing.contractorTeam,
      hazardsIdentified: existing.hazardsIdentified,
      ppeRequired: existing.ppeRequired,
      precautionsChecklist: toChecklistItems(existing.precautionsChecklist),
      typeData:
        existing.typeData && typeof existing.typeData === "object"
          ? (existing.typeData as Record<string, unknown>)
          : {},
    },
    {
      title: commonParsed.data.title,
      workDescription: commonParsed.data.workDescription,
      contractorTeam: commonParsed.data.contractorTeam,
      hazardsIdentified: commonParsed.data.hazardsIdentified,
      ppeRequired: commonParsed.data.ppeRequired,
      precautionsChecklist: commonParsed.data.precautionsChecklist,
      typeData: typeResult.data,
    },
    typeDef,
  );

  if (diffs.length === 0) {
    const current = await prisma.permit.findUnique({
      where: { id: existing.id },
      select: permitSelect,
    });
    return NextResponse.json(
      { permit: current, changesLogged: 0 },
      { status: 200 },
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.permit.updateMany({
      where: { id: existing.id, status: existing.status },
      data: {
        title: commonParsed.data.title,
        workDescription: commonParsed.data.workDescription,
        contractorTeam: commonParsed.data.contractorTeam,
        hazardsIdentified: commonParsed.data.hazardsIdentified,
        ppeRequired: commonParsed.data.ppeRequired,
        precautionsChecklist: commonParsed.data.precautionsChecklist,
        typeData: typeResult.data as object,
      },
    });
    if (res.count === 0) return null;

    for (const diff of diffs) {
      await writeAuditLog(tx, {
        permitId: existing.id,
        actorId: session.id,
        action: "FIELD_UPDATED",
        field: diff.field,
        fromValue: diff.fromValue,
        toValue: diff.toValue,
        comment: reasonParsed.data,
      });
    }

    return tx.permit.findUnique({
      where: { id: existing.id },
      select: permitSelect,
    });
  });

  if (!updated) {
    return NextResponse.json(
      { error: "Permit state changed concurrently. Refresh and try again." },
      { status: 409 },
    );
  }

  const conflicts = await findPermitConflicts({
    type: updated.type,
    areaId: updated.equipment.area.id,
    plannedStart: updated.plannedStart,
    plannedEnd: updated.plannedEnd,
    excludePermitId: updated.id,
  });

  return NextResponse.json(
    { permit: updated, changesLogged: diffs.length, conflicts },
    { status: 200 },
  );
}
