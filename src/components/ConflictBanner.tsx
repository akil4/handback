import Link from "next/link";
import {
  formatOverlapDuration,
  type PermitConflict,
} from "@/lib/conflict-utils";
import { getPermitTypeLabel } from "@/lib/permit-registry";

function formatWindow(startIso: string, endIso: string): string {
  const fmt = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "—";
  }
  return `${fmt.format(start)} — ${fmt.format(end)}`;
}

export function ConflictBanner({
  conflicts,
  heading,
}: {
  conflicts: PermitConflict[];
  heading?: string;
}) {
  if (conflicts.length === 0) {
    return null;
  }

  const hasBlocking = conflicts.some((c) => c.severity === "BLOCKING");
  const wrapperClass = hasBlocking
    ? "border-red-200 bg-red-50 text-red-950"
    : "border-amber-300 bg-amber-50 text-amber-950";
  const badgeClass = hasBlocking
    ? "bg-red-100 text-red-800"
    : "bg-amber-200/80 text-amber-950";
  const itemClass = hasBlocking
    ? "border-red-200 bg-white"
    : "border-amber-200 bg-white";

  return (
    <section
      role="alert"
      className={`space-y-3 rounded-xl border p-5 text-sm ${wrapperClass}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
          >
            {hasBlocking ? "SIMOPS Conflict" : "Schedule Overlap Warning"}
          </span>
          <h3 className="font-semibold">
            {heading ??
              (hasBlocking
                ? "Overlapping Hot Work / Confined Space is currently live in this area"
                : "Overlapping Hot Work / Confined Space scheduled in this area")}
          </h3>
        </div>
        <span className="text-xs font-medium tabular-nums">
          {conflicts.length} {conflicts.length === 1 ? "conflict" : "conflicts"}
        </span>
      </div>

      <p className="text-xs opacity-90">
        {hasBlocking
          ? "Activation is blocked while a conflicting permit in the same area is ACTIVE or SUSPENDED. Reschedule or wait until the conflicting permit is closed."
          : "Coordinate area controls before approving or activating both permits simultaneously."}
      </p>

      <ul className="space-y-2">
        {conflicts.map((conflict) => (
          <li
            key={conflict.id}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${itemClass}`}
          >
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/permits/${conflict.id}`}
                  className="font-mono font-semibold text-slate-900 hover:text-amber-700 hover:underline"
                >
                  {conflict.permitNumber}
                </Link>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                  {getPermitTypeLabel(conflict.type)}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-medium ${
                    conflict.severity === "BLOCKING"
                      ? "bg-red-100 text-red-800"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {conflict.status.replaceAll("_", " ")}
                </span>
              </div>
              <p className="text-slate-800">{conflict.title}</p>
              <p className="text-slate-500">
                {conflict.areaName} ·{" "}
                <span className="font-mono">{conflict.equipmentTag}</span>
              </p>
            </div>

            <div className="text-right text-slate-700 tabular-nums">
              <div className="font-semibold">
                {formatOverlapDuration(conflict.overlapMinutes)}
              </div>
              <div className="text-[11px] text-slate-500">
                {formatWindow(conflict.plannedStart, conflict.plannedEnd)}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
