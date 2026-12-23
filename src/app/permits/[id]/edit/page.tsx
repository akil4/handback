import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  DynamicPermitForm,
  type InitialPermitDraft,
} from "@/components/DynamicPermitForm";
import { getPlantHierarchy } from "@/lib/assets";
import { getSession } from "@/lib/auth";
import { expireStalePermits } from "@/lib/expiry";
import { canEditPermit } from "@/lib/permissions";
import {
  isoToDateTimeLocal,
  type ChecklistItem,
} from "@/lib/permit-registry";
import { prisma } from "@/lib/prisma";

const EDITABLE_STATUSES = new Set([
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "ACTIVE",
  "SUSPENDED",
]);

async function EditDraftLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/permits/${id}/edit`)}`);
  }

  await expireStalePermits({ permitId: id });

  const [permit, plants] = await Promise.all([
    prisma.permit.findUnique({
      where: { id },
      select: {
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
            areaId: true,
            area: { select: { plantId: true } },
          },
        },
        hazardsIdentified: true,
        ppeRequired: true,
        precautionsChecklist: true,
        typeData: true,
        plannedStart: true,
        plannedEnd: true,
        requesterId: true,
      },
    }),
    getPlantHierarchy(),
  ]);

  if (!permit) {
    notFound();
  }

  if (!EDITABLE_STATUSES.has(permit.status)) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        <p className="font-semibold">
          {permit.permitNumber} cannot be edited ({permit.status.replaceAll("_", " ")}).
        </p>
        <p className="mt-1 text-amber-800">
          Closed, verified, expired, rejected, and cancelled permits are locked
          for audit integrity.
        </p>
        <Link
          href={`/permits/${permit.id}`}
          className="mt-4 inline-flex rounded-lg border border-amber-300 bg-white px-4 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100"
        >
          Back to Permit
        </Link>
      </div>
    );
  }

  const editCheck = canEditPermit(
    session,
    { requesterId: permit.requesterId, areaId: permit.equipment.areaId },
    permit.status,
  );
  if (!editCheck.ok) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
        <p className="font-semibold">Not permitted</p>
        <p className="mt-1">{editCheck.error}</p>
        <Link
          href={`/permits/${permit.id}`}
          className="mt-4 inline-flex rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-medium text-red-900 hover:bg-red-100"
        >
          Back to Permit
        </Link>
      </div>
    );
  }

  const checklist = Array.isArray(permit.precautionsChecklist)
    ? (permit.precautionsChecklist as unknown[]).filter(
        (entry): entry is ChecklistItem =>
          Boolean(entry) &&
          typeof entry === "object" &&
          typeof (entry as ChecklistItem).item === "string" &&
          typeof (entry as ChecklistItem).checked === "boolean",
      )
    : [];

  const initialDraft: InitialPermitDraft = {
    id: permit.id,
    permitNumber: permit.permitNumber,
    status: permit.status,
    type: permit.type,
    title: permit.title,
    workDescription: permit.workDescription,
    contractorTeam: permit.contractorTeam,
    plantId: permit.equipment.area.plantId,
    areaId: permit.equipment.areaId,
    equipmentId: permit.equipmentId,
    plannedStart: isoToDateTimeLocal(permit.plannedStart.toISOString()),
    plannedEnd: isoToDateTimeLocal(permit.plannedEnd.toISOString()),
    plannedStartIso: permit.plannedStart.toISOString(),
    plannedEndIso: permit.plannedEnd.toISOString(),
    hazardsIdentified: permit.hazardsIdentified,
    ppeRequired: permit.ppeRequired,
    precautionsChecklist: checklist,
    typeData:
      permit.typeData && typeof permit.typeData === "object"
        ? (permit.typeData as Record<string, unknown>)
        : {},
  };

  return (
    <div className="space-y-6">
      {permit.status !== "DRAFT" ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-5 py-3.5 text-sm text-sky-900">
          <span className="font-semibold">Audit notice:</span>{" "}
          {permit.permitNumber} is already{" "}
          {permit.status.replaceAll("_", " ")}. Every changed field will be
          logged individually (old value → new value) with your reason in the
          audit timeline.
        </div>
      ) : null}
      <DynamicPermitForm plants={plants} initialDraft={initialDraft} />
    </div>
  );
}

export default function EditPermitDraftPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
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
            href="/permits"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Back to Permits
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="mb-8">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Edit Permit
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Update draft details or record audited field edits after submission.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
              Loading draft permit...
            </div>
          }
        >
          <EditDraftLoader params={params} />
        </Suspense>
      </main>
    </div>
  );
}
