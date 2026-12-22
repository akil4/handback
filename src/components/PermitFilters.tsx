"use client";

import { useRouter } from "next/navigation";
import { listPermitTypes } from "@/lib/permit-registry";

const STATUS_OPTIONS = [
  { value: "DRAFT", label: "Draft" },
  { value: "PENDING_APPROVAL", label: "Pending Approval" },
  { value: "APPROVED", label: "Approved" },
  { value: "ACTIVE", label: "Active" },
  { value: "SUSPENDED", label: "Suspended" },
  { value: "EXPIRED", label: "Expired" },
  { value: "CLOSED", label: "Closed" },
  { value: "CLOSED_VERIFIED", label: "Closed Verified" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELLED", label: "Cancelled" },
] as const;

export interface AreaOptionItem {
  id: string;
  name: string;
  plant: { name: string };
}

export interface PermitFilterValues {
  status: string;
  type: string;
  areaId: string;
  from: string;
  to: string;
  myApprovals: boolean;
}

const controlClass =
  "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20";

export function PermitFilters({
  areas,
  values,
}: {
  areas: AreaOptionItem[];
  values: PermitFilterValues;
}) {
  const router = useRouter();
  const permitTypes = listPermitTypes();

  function updateQuery(patch: Partial<PermitFilterValues>) {
    const next: PermitFilterValues = { ...values, ...patch };
    const params = new URLSearchParams();
    if (next.status) params.set("status", next.status);
    if (next.type) params.set("type", next.type);
    if (next.areaId) params.set("areaId", next.areaId);
    if (next.from) params.set("from", next.from);
    if (next.to) params.set("to", next.to);
    if (next.myApprovals) params.set("myApprovals", "true");

    const qs = params.toString();
    router.push(qs ? `/permits?${qs}` : "/permits");
  }

  const hasFilters = Boolean(
    values.status ||
      values.type ||
      values.areaId ||
      values.from ||
      values.to ||
      values.myApprovals,
  );

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label
            htmlFor="filter-status"
            className="block text-xs font-medium text-slate-600"
          >
            Status
          </label>
          <select
            id="filter-status"
            value={values.status}
            onChange={(e) => updateQuery({ status: e.target.value })}
            className={controlClass}
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-type"
            className="block text-xs font-medium text-slate-600"
          >
            Permit Type
          </label>
          <select
            id="filter-type"
            value={values.type}
            onChange={(e) => updateQuery({ type: e.target.value })}
            className={controlClass}
          >
            <option value="">All types</option>
            {permitTypes.map((def) => (
              <option key={def.type} value={def.type}>
                {def.shortLabel}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-area"
            className="block text-xs font-medium text-slate-600"
          >
            Area
          </label>
          <select
            id="filter-area"
            value={values.areaId}
            onChange={(e) => updateQuery({ areaId: e.target.value })}
            className={controlClass}
          >
            <option value="">All areas</option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.plant.name} — {area.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-from"
            className="block text-xs font-medium text-slate-600"
          >
            From Date
          </label>
          <input
            id="filter-from"
            type="date"
            value={values.from}
            onChange={(e) => updateQuery({ from: e.target.value })}
            className={`${controlClass} tabular-nums`}
          />
        </div>

        <div>
          <label
            htmlFor="filter-to"
            className="block text-xs font-medium text-slate-600"
          >
            To Date
          </label>
          <input
            id="filter-to"
            type="date"
            value={values.to}
            onChange={(e) => updateQuery({ to: e.target.value })}
            className={`${controlClass} tabular-nums`}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={values.myApprovals}
            onChange={(e) => updateQuery({ myApprovals: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 accent-amber-600"
          />
          <span>My approvals pending</span>
        </label>

        {hasFilters ? (
          <button
            type="button"
            onClick={() => router.push("/permits")}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Clear filters
          </button>
        ) : null}
      </div>
    </div>
  );
}
