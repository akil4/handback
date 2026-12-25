import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PermitFilters } from "@/components/PermitFilters";
import { PermitExpiryCountdown } from "@/components/PermitExpiryCountdown";
import { formatRoleLabel, getSession } from "@/lib/auth";
import { getConflictSeverityMap } from "@/lib/conflicts";
import { expireStalePermits } from "@/lib/expiry";
import {
  getAreaFilterOptions,
  getDashboardSpotlight,
  parsePermitFilters,
  queryFilteredPermits,
} from "@/lib/permit-queries";
import { getPermitTypeLabel } from "@/lib/permit-registry";

const STATUS_BADGES: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  PENDING_APPROVAL: "bg-amber-100 text-amber-800",
  APPROVED: "bg-sky-100 text-sky-800",
  ACTIVE: "bg-emerald-100 text-emerald-800",
  SUSPENDED: "bg-orange-100 text-orange-800",
  EXPIRED: "bg-rose-100 text-rose-800",
  CLOSED: "bg-slate-200 text-slate-700",
  CLOSED_VERIFIED: "bg-slate-200 text-slate-800",
  REJECTED: "bg-red-100 text-red-800",
  CANCELLED: "bg-slate-100 text-slate-500",
};

function formatShortWindow(start: Date, end: Date): string {
  const fmt = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
  return `${fmt.format(start)} — ${fmt.format(end)}`;
}

type SearchParamsInput = {
  status?: string | string[];
  type?: string | string[];
  areaId?: string | string[];
  from?: string | string[];
  to?: string | string[];
  myApprovals?: string | string[];
};

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return value ?? "";
}

async function PermitsListContent({
  searchParams,
}: {
  searchParams: Promise<SearchParamsInput>;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login?next=/permits");
  }

  const sp = await searchParams;
  const rawValues = {
    status: firstParam(sp.status),
    type: firstParam(sp.type),
    areaId: firstParam(sp.areaId),
    from: firstParam(sp.from),
    to: firstParam(sp.to),
    myApprovals: firstParam(sp.myApprovals) === "true",
  };

  const parsedFilters = parsePermitFilters(rawValues);
  await expireStalePermits();
  const [permits, areas, spotlight] = await Promise.all([
    queryFilteredPermits(parsedFilters, session, { skipExpire: true }),
    getAreaFilterOptions(),
    getDashboardSpotlight(session),
  ]);
  const conflictSeverityMap = await getConflictSeverityMap(
    permits.map((p) => ({
      id: p.id,
      type: p.type,
      status: p.status,
      plannedStart: p.plannedStart,
      plannedEnd: p.plannedEnd,
      areaId: p.equipment.area.id,
    })),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <p>
          Signed in as{" "}
          <span className="font-semibold text-slate-900">{session.name}</span> (
          {formatRoleLabel(session.role)})
        </p>
        <p className="tabular-nums">
          {permits.length} {permits.length === 1 ? "permit" : "permits"} found
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/permits?status=ACTIVE"
          className="rounded-xl border border-emerald-200 bg-white p-4 transition hover:border-emerald-300"
        >
          <div className="text-xs font-medium text-slate-600">
            Active Permits
          </div>
          <div className="mt-1 text-2xl font-semibold text-emerald-800 tabular-nums">
            {spotlight.activeCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Live work currently authorized
          </div>
        </Link>

        <div
          className={`rounded-xl border p-4 ${
            spotlight.expiringSoonPermits.length > 0
              ? "border-amber-300 bg-amber-50"
              : "border-slate-200 bg-white"
          }`}
        >
          <div className="text-xs font-medium text-slate-700">
            Expiring Within 2h
          </div>
          <div
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              spotlight.expiringSoonPermits.length > 0
                ? "text-amber-900"
                : "text-slate-900"
            }`}
          >
            {spotlight.expiringSoonPermits.length}
          </div>
          {spotlight.expiringSoonPermits.length > 0 ? (
            <ul className="mt-1.5 space-y-0.5 text-[11px]">
              {spotlight.expiringSoonPermits.slice(0, 2).map((item) => (
                <li key={item.id} className="truncate">
                  <Link
                    href={`/permits/${item.id}`}
                    className="font-mono font-semibold text-amber-950 hover:underline"
                  >
                    {item.permitNumber}
                  </Link>{" "}
                  <span className="text-amber-900">· {item.areaName}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-1 text-xs text-slate-500">
              No active permits expiring soon
            </div>
          )}
        </div>

        <Link
          href="/permits?myApprovals=true"
          className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300"
        >
          <div className="text-xs font-medium text-slate-600">
            Awaiting My Approval
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {spotlight.pendingMyApprovalCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {session.role === "REQUESTER"
              ? "Approver roles only"
              : "Pending sign-off in your scope"}
          </div>
        </Link>

        <Link
          href="/permits?status=CLOSED"
          className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300"
        >
          <div className="text-xs font-medium text-slate-600">
            Awaiting Handback Check
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {spotlight.awaitingVerificationCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Closed permits pending Safety verify
          </div>
        </Link>
      </div>

      <PermitFilters areas={areas} values={rawValues} />

      {permits.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            {rawValues.myApprovals
              ? session.role === "REQUESTER"
                ? "Approval queue is for approver roles"
                : "All caught up"
              : rawValues.status === "CLOSED"
                ? "No permits awaiting handback check"
                : "No matching permits"}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {rawValues.myApprovals
              ? session.role === "REQUESTER"
                ? "Requester accounts cannot approve permits. Sign in as an Area Owner, Safety Officer, or Admin to review pending approvals."
                : "No pending permits currently require your approval in your assigned scope."
              : rawValues.status === "CLOSED"
                ? "All closed permits have already been verified by Safety."
                : "Adjust or clear your filters, or raise a new permit request."}
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <Link
              href="/permits"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              {rawValues.myApprovals ? "View All Permits" : "Reset Filters"}
            </Link>
            <Link
              href="/permits/new"
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              New Permit
            </Link>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Permit</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Window (IST)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {permits.map((permit) => {
                const canEditDraft =
                  permit.status === "DRAFT" &&
                  (permit.requesterId === session.id ||
                    session.role === "ADMIN");
                const conflictSeverity = conflictSeverityMap.get(permit.id);
                return (
                  <tr key={permit.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3.5">
                      <Link
                        href={`/permits/${permit.id}`}
                        className="group block"
                      >
                        <div className="font-mono text-xs font-medium text-slate-500">
                          {permit.permitNumber}
                        </div>
                        <div className="font-medium text-slate-900 group-hover:text-amber-700 group-hover:underline">
                          {permit.title}
                        </div>
                        <div className="text-xs text-slate-600">
                          Req: {permit.requester.name}
                        </div>
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-slate-700">
                      {getPermitTypeLabel(permit.type)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      <div>{permit.equipment.area.name}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {permit.equipment.area.plant.name} ·{" "}
                        {permit.equipment.tag}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                      {formatShortWindow(
                        permit.plannedStart,
                        permit.plannedEnd,
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          STATUS_BADGES[permit.status] ??
                          "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {permit.status.replaceAll("_", " ")}
                      </span>
                      {conflictSeverity ? (
                        <div className="mt-1">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              conflictSeverity === "BLOCKING"
                                ? "bg-red-100 text-red-800"
                                : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {conflictSeverity === "BLOCKING"
                              ? "SIMOPS Conflict"
                              : "Overlap Warning"}
                          </span>
                        </div>
                      ) : null}
                      {permit.status === "ACTIVE" ? (
                        <PermitExpiryCountdown
                          plannedEndIso={permit.plannedEnd.toISOString()}
                          variant="compact"
                        />
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/permits/${permit.id}`}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          View
                        </Link>
                        {canEditDraft ? (
                          <Link
                            href={`/permits/${permit.id}/edit`}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            Edit
                          </Link>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function PermitsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsInput>;
}) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-amber-600 text-sm font-bold text-white">
              PTW
            </span>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                Opmaint CMMS
              </h1>
              <p className="text-xs text-slate-500">
                Permit to Work Safety Module
              </p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/approvals"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Approvals
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Account
            </Link>
            <Link
              href="/permits/new"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              New Permit
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="mb-6">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Permits
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Filter plant work permits by status, hazard type, area, date window,
            or pending approvals.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
              Loading permits...
            </div>
          }
        >
          <PermitsListContent searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
