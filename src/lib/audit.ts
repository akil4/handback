import type { Prisma } from "@/generated/prisma/client";
import {
  formatFieldValue,
  getNestedValue,
  type ChecklistItem,
  type PermitFieldDef,
  type PermitTypeDefinition,
} from "@/lib/permit-registry";

export interface AuditFieldDiff {
  field: string;
  fromValue: string;
  toValue: string;
}

export interface PermitEditableSnapshot {
  title: string;
  workDescription: string;
  contractorTeam: string;
  hazardsIdentified: readonly string[];
  ppeRequired: readonly string[];
  precautionsChecklist: readonly ChecklistItem[];
  typeData: Record<string, unknown>;
}

function formatListValue(items: readonly string[]): string {
  const cleaned = items.map((item) => item.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned.join(", ") : "None";
}

function normalizeStringList(items: readonly string[]): string {
  return JSON.stringify(items.map((item) => item.trim()).filter(Boolean));
}

function normalizeChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is ChecklistItem =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as ChecklistItem).item === "string" &&
      typeof (entry as ChecklistItem).checked === "boolean",
  );
}

function buildChecklistDiff(
  beforeRaw: readonly ChecklistItem[],
  afterRaw: readonly ChecklistItem[],
): AuditFieldDiff | null {
  const beforeMap = new Map<string, boolean>();
  const afterMap = new Map<string, boolean>();

  for (const entry of beforeRaw) {
    beforeMap.set(entry.item.trim(), entry.checked);
  }
  for (const entry of afterRaw) {
    afterMap.set(entry.item.trim(), entry.checked);
  }

  const allItems = new Set([...beforeMap.keys(), ...afterMap.keys()]);
  const beforeChanges: string[] = [];
  const afterChanges: string[] = [];

  for (const item of allItems) {
    const prev = beforeMap.get(item);
    const next = afterMap.get(item);
    if (prev === next) continue;

    beforeChanges.push(
      prev === undefined
        ? `${item}: Not listed`
        : `${item}: ${prev ? "Checked" : "Unchecked"}`,
    );
    afterChanges.push(
      next === undefined
        ? `${item}: Removed`
        : `${item}: ${next ? "Checked" : "Unchecked"}`,
    );
  }

  if (beforeChanges.length === 0) {
    return null;
  }

  return {
    field: "precautionsChecklist",
    fromValue: beforeChanges.join("; "),
    toValue: afterChanges.join("; "),
  };
}

function areFieldValuesEqual(
  field: PermitFieldDef,
  before: unknown,
  after: unknown,
): boolean {
  if (field.kind === "boolean") {
    return Boolean(before) === Boolean(after);
  }
  if (field.kind === "number") {
    if (before === after) return true;
    if (
      before === undefined ||
      before === null ||
      before === "" ||
      after === undefined ||
      after === null ||
      after === ""
    ) {
      return false;
    }
    return Number(before) === Number(after);
  }
  if (field.kind === "string-list") {
    const prevArr = Array.isArray(before) ? before.map(String) : [];
    const nextArr = Array.isArray(after) ? after.map(String) : [];
    return normalizeStringList(prevArr) === normalizeStringList(nextArr);
  }
  if (field.kind === "datetime") {
    const prevTime =
      typeof before === "string" ? new Date(before).getTime() : NaN;
    const nextTime = typeof after === "string" ? new Date(after).getTime() : NaN;
    if (Number.isNaN(prevTime) && Number.isNaN(nextTime)) return true;
    if (Number.isNaN(prevTime) || Number.isNaN(nextTime)) return false;
    // datetime-local inputs omit seconds; compare at minute precision to avoid phantom diffs.
    return Math.floor(prevTime / 60000) === Math.floor(nextTime / 60000);
  }
  return String(before ?? "").trim() === String(after ?? "").trim();
}

export function computePermitFieldDiffs(
  before: PermitEditableSnapshot,
  after: PermitEditableSnapshot,
  typeDef: PermitTypeDefinition,
): AuditFieldDiff[] {
  const diffs: AuditFieldDiff[] = [];

  const textFields: Array<{
    key: "title" | "workDescription" | "contractorTeam";
    label: string;
  }> = [
    { key: "title", label: "title" },
    { key: "workDescription", label: "workDescription" },
    { key: "contractorTeam", label: "contractorTeam" },
  ];

  for (const { key, label } of textFields) {
    const prev = before[key].trim();
    const next = after[key].trim();
    if (prev !== next) {
      diffs.push({
        field: label,
        fromValue: prev || "—",
        toValue: next || "—",
      });
    }
  }

  if (
    normalizeStringList(before.hazardsIdentified) !==
    normalizeStringList(after.hazardsIdentified)
  ) {
    diffs.push({
      field: "hazardsIdentified",
      fromValue: formatListValue(before.hazardsIdentified),
      toValue: formatListValue(after.hazardsIdentified),
    });
  }

  if (
    normalizeStringList(before.ppeRequired) !==
    normalizeStringList(after.ppeRequired)
  ) {
    diffs.push({
      field: "ppeRequired",
      fromValue: formatListValue(before.ppeRequired),
      toValue: formatListValue(after.ppeRequired),
    });
  }

  const checklistDiff = buildChecklistDiff(
    normalizeChecklist(before.precautionsChecklist),
    normalizeChecklist(after.precautionsChecklist),
  );
  if (checklistDiff) {
    diffs.push(checklistDiff);
  }

  for (const section of typeDef.sections) {
    for (const field of section.fields) {
      const prev = getNestedValue(before.typeData, field.name);
      const next = getNestedValue(after.typeData, field.name);
      if (!areFieldValuesEqual(field, prev, next)) {
        diffs.push({
          field: field.name,
          fromValue: formatFieldValue(field, prev),
          toValue: formatFieldValue(field, next),
        });
      }
    }
  }

  return diffs;
}

export interface AuditLogInput {
  permitId: string;
  actorId?: string | null;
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
      actorId: input.actorId ?? null,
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
