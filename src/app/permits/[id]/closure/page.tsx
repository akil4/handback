import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ClosurePanel } from "@/components/ClosurePanel";
import { WorkLogPanel } from "@/components/WorkLogPanel";
import { formatRoleLabel, getSession } from "@/lib/auth";
import { expireStalePermits } from "@/lib/expiry";
import { getPermitTypeLabel } from "@/lib/permit-registry";
import { canClosePermit, canVerifyClosure } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const STATUS_BADGES: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  PENDING_APPROVAL: "bg-amber-100 text-amber-800",
  APPROVED: "bg-sky-100 text-sky-800",
  ACTIVE: "bg-emerald-100 text-emerald-800",
  SUSPENDED: "bg-orange-100 text-orange-800",
  EXPIRED: "bg-rose-100 text-rose-800",
  CLOSED: "bg-slate-200 text-slate-700",
  CLOSED_VERIFIED: "bg-emerald-100 text-emerald-900",
  REJECTED: "bg-red-100 text-red-800",
  CANCELLED: "bg-slate-100 text-slate-500",
};

async function ClosureContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/permits/${id}/closure`)}`);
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
      requesterId: true,
      closedAt: true,
      completionNotes: true,
      closerSignature: true,
      verifiedAt: true,
      verificationNotes: true,
      verifierSignature: true,
      areaCleanConfirmed: true,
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
      requester: {
        select: { id: true, name: true, role: true },
      },
      closedBy: {
        select: { id: true, name: true, role: true },
      },
      verifiedBy: {
        select: { id: true, name: true, role: true },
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
    },
  });

  if (!permit) {
    notFound();
  }

  const access = {
    requesterId: permit.requesterId,
    areaId: permit.equipment.areaId,
  };
  const closeCheck = canClosePermit(session, access);
  const verifyCheck = canVerifyClosure(
    session,
    access,
    permit.closedBy?.id ?? null,
  );

  const serializedLogs = permit.workLogs.map((entry) => ({
    ...entry,
    recordedAt: entry.recordedAt.toISOString(),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-slate-500">
              {permit.permitNumber}
            </span>
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                STATUS_BADGES[permit.status] ?? "bg-slate-100 text-slate-700"
              }`}
            >
              {permit.status.replaceAll("_", " ")}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              {getPermitTypeLabel(permit.type)}
            </span>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Closure &amp; Area Handback
          </h2>
          <p className="text-sm text-slate-600">
            {permit.title} · {permit.equipment.area.plant.name} →{" "}
            {permit.equipment.area.name} →{" "}
            <span className="font-mono text-xs font-medium text-slate-800">
              {permit.equipment.tag}
            </span>
          </p>
        </div>

        <div className="text-right text-xs text-slate-600">
          <div>
            Signed in as{" "}
            <span className="font-semibold text-slate-900">{session.name}</span>
          </div>
          <div>{formatRoleLabel(session.role)}</div>
        </div>
      </div>

      <ClosurePanel
        permitId={permit.id}
        permitNumber={permit.permitNumber}
        status={permit.status}
        canClose={closeCheck.ok}
        canVerify={verifyCheck.ok}
        isRequester={session.id === permit.requesterId}
        isCloser={Boolean(permit.closedBy?.id && session.id === permit.closedBy.id)}
        closedAt={permit.closedAt ? permit.closedAt.toISOString() : null}
        closedByName={permit.closedBy?.name ?? null}
        completionNotes={permit.completionNotes}
        closerSignature={permit.closerSignature}
        verifiedAt={permit.verifiedAt ? permit.verifiedAt.toISOString() : null}
        verifiedByName={permit.verifiedBy?.name ?? null}
        verificationNotes={permit.verificationNotes}
        verifierSignature={permit.verifierSignature}
        areaCleanConfirmed={permit.areaCleanConfirmed}
      />

      <WorkLogPanel
        permitId={permit.id}
        status={permit.status}
        entries={serializedLogs}
        defaultWorkerName={session.name}
        readOnly
      />
    </div>
  );
}

export default function PermitClosurePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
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
          <Suspense
            fallback={
              <Link
                href="/permits"
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Back to Permits
              </Link>
            }
          >
            <BackToDetailLink params={params} />
          </Suspense>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-10">
        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
              Loading closure checklist...
            </div>
          }
        >
          <ClosureContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function BackToDetailLink({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Link
      href={`/permits/${id}`}
      className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
    >
      Back to Permit
    </Link>
  );
}
