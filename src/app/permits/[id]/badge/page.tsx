import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ConflictBanner } from "@/components/ConflictBanner";
import { PermitExpiryCountdown } from "@/components/PermitExpiryCountdown";
import { PermitQrBadge } from "@/components/PermitQrBadge";
import { getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import { expireStalePermits } from "@/lib/expiry";
import {
  getPermitTypeLabel,
  type ChecklistItem,
} from "@/lib/permit-registry";
import { prisma } from "@/lib/prisma";
import { generatePermitQrDataUrl } from "@/lib/qr";

const STATUS_BADGES: Record<string, string> = {
  DRAFT: "bg-slate-200 text-slate-800",
  PENDING_APPROVAL: "bg-amber-100 text-amber-900",
  APPROVED: "bg-sky-100 text-sky-900",
  ACTIVE: "bg-emerald-600 text-white",
  SUSPENDED: "bg-orange-600 text-white",
  EXPIRED: "bg-rose-700 text-white",
  CLOSED: "bg-slate-700 text-white",
  CLOSED_VERIFIED: "bg-emerald-800 text-white",
  REJECTED: "bg-red-700 text-white",
  CANCELLED: "bg-slate-400 text-white",
};

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(date);
}

async function MobileBadgeContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/permits/${id}/badge`)}`);
  }

  await expireStalePermits({ permitId: id });

  const permit = await prisma.permit.findUnique({
    where: { id },
    select: {
      id: true,
      permitNumber: true,
      type: true,
      status: true,
      title: true,
      contractorTeam: true,
      plannedStart: true,
      plannedEnd: true,
      hazardsIdentified: true,
      ppeRequired: true,
      precautionsChecklist: true,
      requester: { select: { name: true } },
      equipment: {
        select: {
          tag: true,
          name: true,
          areaId: true,
          area: {
            select: {
              name: true,
              plant: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  if (!permit) {
    notFound();
  }

  const [qrDataUrl, conflicts] = await Promise.all([
    generatePermitQrDataUrl(permit.id),
    permit.status === "REJECTED" ||
    permit.status === "EXPIRED" ||
    permit.status === "CLOSED" ||
    permit.status === "CLOSED_VERIFIED" ||
    permit.status === "CANCELLED"
      ? Promise.resolve([])
      : findPermitConflicts({
          type: permit.type,
          areaId: permit.equipment.areaId,
          plannedStart: permit.plannedStart,
          plannedEnd: permit.plannedEnd,
          excludePermitId: permit.id,
        }),
  ]);

  const checklist = Array.isArray(permit.precautionsChecklist)
    ? (permit.precautionsChecklist as unknown[]).filter(
        (entry): entry is ChecklistItem =>
          Boolean(entry) &&
          typeof entry === "object" &&
          typeof (entry as ChecklistItem).item === "string" &&
          typeof (entry as ChecklistItem).checked === "boolean",
      )
    : [];

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 print:border-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-sm font-bold text-slate-900">
            {permit.permitNumber}
          </span>
          <span
            className={`inline-flex rounded-full px-3.5 py-1.5 text-sm font-bold tracking-wide ${
              STATUS_BADGES[permit.status] ?? "bg-slate-200 text-slate-800"
            }`}
          >
            {permit.status.replaceAll("_", " ")}
          </span>
        </div>

        <h2 className="text-xl font-bold leading-snug text-slate-900">
          {permit.title}
        </h2>
        <p className="text-sm font-medium text-slate-700">
          {getPermitTypeLabel(permit.type)} · {permit.equipment.area.plant.name}
        </p>

        <dl className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-slate-500">Area</dt>
            <dd className="font-semibold text-slate-900">
              {permit.equipment.area.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Equipment</dt>
            <dd className="font-mono font-semibold text-slate-900">
              {permit.equipment.tag} — {permit.equipment.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Valid From</dt>
            <dd className="font-medium text-slate-900 tabular-nums">
              {formatDateTime(permit.plannedStart)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Valid Until</dt>
            <dd className="font-medium text-slate-900 tabular-nums">
              {formatDateTime(permit.plannedEnd)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Requester</dt>
            <dd className="text-slate-900">{permit.requester.name}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Crew</dt>
            <dd className="text-slate-900">{permit.contractorTeam}</dd>
          </div>
        </dl>
      </section>

      {permit.status === "ACTIVE" || permit.status === "SUSPENDED" ? (
        <PermitExpiryCountdown
          plannedEndIso={permit.plannedEnd.toISOString()}
          variant="banner"
          permitStatus={permit.status}
        />
      ) : null}

      <ConflictBanner conflicts={conflicts} />

      <PermitQrBadge
        permitId={permit.id}
        permitNumber={permit.permitNumber}
        qrDataUrl={qrDataUrl}
        showBadgeLink={false}
      />

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 print:border-slate-900">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Hazards</h3>
          <p className="mt-1 text-base text-slate-800">
            {permit.hazardsIdentified.join(", ") || "None listed"}
          </p>
        </div>
        <div className="border-t border-slate-100 pt-3">
          <h3 className="text-sm font-bold text-slate-900">Mandatory PPE</h3>
          <p className="mt-1 text-base text-slate-800">
            {permit.ppeRequired.join(", ") || "None listed"}
          </p>
        </div>
        {checklist.length > 0 ? (
          <div className="border-t border-slate-100 pt-3">
            <h3 className="text-sm font-bold text-slate-900">
              Precautions Check ({checklist.filter((c) => c.checked).length}/
              {checklist.length})
            </h3>
            <ul className="mt-2 space-y-2 text-sm">
              {checklist.map((entry) => (
                <li
                  key={entry.item}
                  className="flex items-center gap-3 text-slate-900"
                >
                  <span
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded font-bold ${
                      entry.checked
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {entry.checked ? "✓" : "—"}
                  </span>
                  <span>{entry.item}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-2.5 print:hidden sm:grid-cols-2">
        <Link
          href={`/permits/${permit.id}`}
          className="inline-flex min-h-14 items-center justify-center rounded-xl bg-slate-900 px-5 text-base font-semibold text-white hover:bg-slate-800"
        >
          Open Full Permit &amp; Actions
        </Link>
        {permit.status === "ACTIVE" || permit.status === "CLOSED" ? (
          <Link
            href={`/permits/${permit.id}/closure`}
            className="inline-flex min-h-14 items-center justify-center rounded-xl bg-emerald-700 px-5 text-base font-semibold text-white hover:bg-emerald-800"
          >
            {permit.status === "CLOSED"
              ? "Verify Area Handback"
              : "Close Permit"}
          </Link>
        ) : (
          <Link
            href="/permits"
            className="inline-flex min-h-14 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-base font-semibold text-slate-800 hover:bg-slate-100"
          >
            All Permits
          </Link>
        )}
      </div>
    </div>
  );
}

export default function PermitBadgePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 print:bg-white">
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3.5">
          <Link href="/permits" className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-amber-600 text-xs font-bold text-white">
              PTW
            </span>
            <span className="text-sm font-semibold text-slate-900">
              Field View
            </span>
          </Link>
          <Suspense
            fallback={
              <Link
                href="/permits"
                className="min-h-11 inline-flex items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700"
              >
                Permits
              </Link>
            }
          >
            <BackLink params={params} />
          </Suspense>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 py-5 print:max-w-none print:p-0">
        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-500">
              Loading field badge...
            </div>
          }
        >
          <MobileBadgeContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function BackLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Link
      href={`/permits/${id}`}
      className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
    >
      Full Detail
    </Link>
  );
}
