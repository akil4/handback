import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatRoleLabel, getSession } from "@/lib/auth";
import { getPermitTypeLabel } from "@/lib/permit-registry";
import { prisma } from "@/lib/prisma";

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
  });
  return `${fmt.format(start)} — ${fmt.format(end)}`;
}

async function PermitsListContent() {
  const session = await getSession();
  if (!session) {
    redirect("/login?next=/permits");
  }

  const permits = await prisma.permit.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      permitNumber: true,
      type: true,
      status: true,
      title: true,
      equipment: {
        select: {
          tag: true,
          name: true,
          area: {
            select: {
              name: true,
              plant: { select: { name: true } },
            },
          },
        },
      },
      plannedStart: true,
      plannedEnd: true,
      requesterId: true,
      requester: {
        select: { name: true, role: true },
      },
    },
  });

  if (permits.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
        <p className="text-sm font-medium text-slate-900">No permits yet</p>
        <p className="mt-1 text-xs text-slate-600">
          Raise a Hot Work or Confined Space permit to get started.
        </p>
        <Link
          href="/permits/new"
          className="mt-4 inline-flex rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Create Permit
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-600">
        Signed in as{" "}
        <span className="font-semibold text-slate-900">{session.name}</span> (
        {formatRoleLabel(session.role)})
      </p>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
            <tr>
              <th className="px-4 py-3">Permit</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Window</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {permits.map((permit) => {
              const canEditDraft =
                permit.status === "DRAFT" &&
                (permit.requesterId === session.id || session.role === "ADMIN");
              return (
                <tr key={permit.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3.5">
                    <div className="font-mono text-xs font-medium text-slate-500">
                      {permit.permitNumber}
                    </div>
                    <div className="font-medium text-slate-900">
                      {permit.title}
                    </div>
                    <div className="text-xs text-slate-600">
                      Req: {permit.requester.name}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-slate-700">
                    {getPermitTypeLabel(permit.type)}
                  </td>
                  <td className="px-4 py-3.5 text-slate-700">
                    <div>{permit.equipment.area.name}</div>
                    <div className="font-mono text-xs text-slate-500">
                      {permit.equipment.area.plant.name} · {permit.equipment.tag}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                    {formatShortWindow(permit.plannedStart, permit.plannedEnd)}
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
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right">
                    {canEditDraft ? (
                      <Link
                        href={`/permits/${permit.id}/edit`}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Resume Draft
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function PermitsPage() {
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
          <Link
            href="/permits/new"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            New Permit
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="mb-6">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Permits
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Active and draft permits recorded in PostgreSQL.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
              Loading permits...
            </div>
          }
        >
          <PermitsListContent />
        </Suspense>
      </main>
    </div>
  );
}
