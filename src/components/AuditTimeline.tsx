import type { Role } from "@/generated/prisma/client";
import { getAuditActionLabel } from "@/lib/audit";
import { formatRoleLabel } from "@/lib/auth";

export interface AuditTimelineEntry {
  id: string;
  action: string;
  field: string | null;
  fromValue: string | null;
  toValue: string | null;
  comment: string | null;
  createdAt: Date;
  actor: {
    id: string;
    name: string;
    role: Role;
  } | null;
}

function getDotTone(action: string): string {
  switch (action) {
    case "APPROVAL_RECORDED":
    case "PERMIT_ACTIVATED":
    case "PERMIT_RESUMED":
    case "PERMIT_CLOSED_VERIFIED":
    case "EXTENSION_APPROVED":
      return "bg-emerald-600";
    case "PERMIT_REJECTED":
    case "EXTENSION_REJECTED":
    case "PERMIT_EXPIRED":
      return "bg-red-600";
    case "PERMIT_SUSPENDED":
    case "PERMIT_SUBMITTED":
    case "EXTENSION_REQUESTED":
      return "bg-amber-600";
    case "FIELD_UPDATED":
      return "bg-sky-600";
    default:
      return "bg-slate-500";
  }
}

function formatReadableValue(raw: string): string {
  if (/^[A-Z0-9_]+$/.test(raw)) {
    return raw.replaceAll("_", " ");
  }
  return raw;
}

function formatTimestamp(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function AuditTimeline({ entries }: { entries: AuditTimelineEntry[] }) {
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Audit Timeline</h3>
        <span className="text-xs text-slate-500 tabular-nums">
          {entries.length} {entries.length === 1 ? "event" : "events"}
        </span>
      </div>

      {entries.length === 0 ? (
        <p className="text-xs text-slate-600">
          No audit events recorded for this permit yet.
        </p>
      ) : (
        <ol className="relative space-y-4 border-l border-slate-200 pl-4">
          {entries.map((entry) => (
            <li key={entry.id} className="relative">
              <span
                aria-hidden="true"
                className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${getDotTone(entry.action)}`}
              />
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <span className="font-semibold text-slate-900">
                    {getAuditActionLabel(entry.action)}
                  </span>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {formatTimestamp(entry.createdAt)}
                  </span>
                </div>

                <p className="text-slate-600">
                  {entry.actor
                    ? `${entry.actor.name} · ${formatRoleLabel(entry.actor.role)}`
                    : "System · Auto-Expiry"}
                  {entry.field ? (
                    <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                      {entry.field}
                    </span>
                  ) : null}
                </p>

                {entry.fromValue || entry.toValue ? (
                  <p className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                    {entry.fromValue ? (
                      <span className="max-w-full break-words rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                        {formatReadableValue(entry.fromValue)}
                      </span>
                    ) : null}
                    {entry.fromValue && entry.toValue ? (
                      <span aria-hidden="true" className="text-slate-400">
                        →
                      </span>
                    ) : null}
                    {entry.toValue ? (
                      <span className="max-w-full break-words rounded bg-slate-900 px-1.5 py-0.5 font-medium text-white">
                        {formatReadableValue(entry.toValue)}
                      </span>
                    ) : null}
                  </p>
                ) : null}

                {entry.comment ? (
                  <p className="break-words pt-0.5 text-slate-700">
                    {entry.comment}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
