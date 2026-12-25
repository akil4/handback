import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AuditTimeline } from "@/components/AuditTimeline";
import { ConflictBanner } from "@/components/ConflictBanner";
import { ExtensionPanel } from "@/components/ExtensionPanel";
import {
  PermitActionPanel,
  type PermitAllowedActions,
} from "@/components/PermitActionPanel";
import { PermitExpiryCountdown } from "@/components/PermitExpiryCountdown";
import { PermitQrBadge } from "@/components/PermitQrBadge";
import { WorkLogPanel } from "@/components/WorkLogPanel";
import { formatRoleLabel, getSession } from "@/lib/auth";
import { findPermitConflicts } from "@/lib/conflicts";
import { expireStalePermits } from "@/lib/expiry";
import {
  canActivatePermit,
  canApprovePermit,
  canCancelPermit,
  canClosePermit,
  canEditPermit,
  canLogWork,
  canRejectPermit,
  canResumePermit,
  canSubmitPermit,
  canSuspendPermit,
  canVerifyClosure,
} from "@/lib/permissions";
import { generatePermitQrDataUrl } from "@/lib/qr";
import {
  formatFieldValue,
  getNestedValue,
  getPermitTypeDefinition,
  getPermitTypeLabel,
  type ChecklistItem,
} from "@/lib/permit-registry";
import {
  formatRequiredRole,
  getApprovalQuorumStatus,
  isTerminalStatus,
  REQUIRED_APPROVAL_ROLES,
} from "@/lib/state-machine";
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

async function PermitDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/permits/${id}`)}`);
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
      workDescription: true,
      contractorTeam: true,
      equipment: {
        select: {
          tag: true,
          name: true,
          areaId: true,
          area: {
            select: {
              name: true,
              plant: { select: { name: true, location: true } },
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
      verifiedAt: true,
      verificationNotes: true,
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
        select: { id: true, name: true, role: true },
      },
      verifiedBy: {
        select: { id: true, name: true, role: true },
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
          approverId: true,
          role: true,
          decision: true,
          comment: true,
          signatureData: true,
          createdAt: true,
          approver: {
            select: { id: true, name: true, email: true },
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
            select: { id: true, name: true, role: true },
          },
        },
      },
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!permit) {
    notFound();
  }

  const typeDef = getPermitTypeDefinition(permit.type);
  const quorum = getApprovalQuorumStatus(permit.approvals);
  const qrDataUrl = await generatePermitQrDataUrl(permit.id);
  const conflicts =
    permit.status === "REJECTED" ||
    permit.status === "EXPIRED" ||
    permit.status === "CLOSED" ||
    permit.status === "CLOSED_VERIFIED" ||
    permit.status === "CANCELLED"
      ? []
      : await findPermitConflicts({
          type: permit.type,
          areaId: permit.equipment.areaId,
          plannedStart: permit.plannedStart,
          plannedEnd: permit.plannedEnd,
          excludePermitId: permit.id,
        });
  const access = {
    requesterId: permit.requesterId,
    areaId: permit.equipment.areaId,
  };
  const logPermission = canLogWork(session, access);
  const terminal = isTerminalStatus(permit.status);
  const alreadyApprovedByActor = permit.approvals.some(
    (entry) =>
      entry.approverId === session.id && entry.decision === "APPROVED",
  );
  const actorRoleSlotFilled =
    (session.role === "AREA_OWNER" || session.role === "SAFETY_OFFICER") &&
    !quorum.missingRoles.includes(session.role);

  const canApproveCheck = canApprovePermit(session, access);
  const canRejectCheck = canRejectPermit(session, access);
  const editableStatus =
    permit.status === "DRAFT" ||
    permit.status === "PENDING_APPROVAL" ||
    permit.status === "APPROVED" ||
    permit.status === "ACTIVE" ||
    permit.status === "SUSPENDED";

  const canApproveAction =
    permit.status === "PENDING_APPROVAL" &&
    canApproveCheck.ok &&
    !alreadyApprovedByActor &&
    !actorRoleSlotFilled;

  let helperNotice: string | null = null;
  if (permit.status === "PENDING_APPROVAL" && !canApproveAction) {
    if (session.id === permit.requesterId) {
      helperNotice =
        "Self-approval is blocked. Waiting for independent Area Owner and Safety Officer sign-off.";
    } else if (alreadyApprovedByActor) {
      helperNotice =
        "Your approval is recorded. A second independent approver must complete sign-off.";
    } else if (actorRoleSlotFilled) {
      helperNotice = `${formatRoleLabel(session.role)} approval is already recorded for this permit.`;
    } else if (!canApproveCheck.ok) {
      helperNotice = canApproveCheck.error;
    }
  } else if (
    permit.status === "CLOSED" &&
    (session.id === permit.requesterId ||
      (permit.closedBy?.id && session.id === permit.closedBy.id))
  ) {
    helperNotice =
      session.id === permit.requesterId
        ? "Self-verification is blocked. A Safety Officer or another Admin must verify closure."
        : "You completed Step 1 closure, so a Safety Officer or another Admin must independently verify Step 2.";
  }

  const allowedActions: PermitAllowedActions = {
    canEdit: editableStatus && canEditPermit(session, access, permit.status).ok,
    canSubmit:
      permit.status === "DRAFT" && canSubmitPermit(session, access).ok,
    canApprove: canApproveAction,
    canReject: permit.status === "PENDING_APPROVAL" && canRejectCheck.ok,
    canActivate:
      permit.status === "APPROVED" && canActivatePermit(session, access).ok,
    canSuspend: permit.status === "ACTIVE" && canSuspendPermit(session).ok,
    canResume: permit.status === "SUSPENDED" && canResumePermit(session).ok,
    canClose: permit.status === "ACTIVE" && canClosePermit(session, access).ok,
    canVerify:
      permit.status === "CLOSED" &&
      canVerifyClosure(session, access, permit.closedBy?.id ?? null).ok,
    canCancel: !terminal && canCancelPermit(session, access).ok,
    isTerminal: terminal,
    helperNotice,
  };
  const serializedWorkLogs = permit.workLogs.map((entry) => ({
    ...entry,
    recordedAt: entry.recordedAt.toISOString(),
  }));
  const serializedExtensions = permit.extensions.map((entry) => ({
    ...entry,
    previousEnd: entry.previousEnd.toISOString(),
    requestedEnd: entry.requestedEnd.toISOString(),
    decidedAt: entry.decidedAt ? entry.decidedAt.toISOString() : null,
    createdAt: entry.createdAt.toISOString(),
  }));
  const typeData =
    permit.typeData && typeof permit.typeData === "object"
      ? (permit.typeData as Record<string, unknown>)
      : {};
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
            {permit.title}
          </h2>
          <p className="text-sm text-slate-600">
            {permit.equipment.area.plant.name} → {permit.equipment.area.name} →{" "}
            <span className="font-mono text-xs font-medium text-slate-800">
              {permit.equipment.tag}
            </span>{" "}
            ({permit.equipment.name})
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

      {permit.status === "ACTIVE" || permit.status === "SUSPENDED" ? (
        <PermitExpiryCountdown
          plannedEndIso={permit.plannedEnd.toISOString()}
          variant="banner"
          permitStatus={permit.status}
        />
      ) : null}

      <ConflictBanner conflicts={conflicts} />

      {permit.rejectionReason ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <span className="font-semibold">Rejection reason: </span>
          {permit.rejectionReason}
        </div>
      ) : null}

      {permit.suspensionReason ? (
        <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900">
          <span className="font-semibold">Suspension reason: </span>
          {permit.suspensionReason}
        </div>
      ) : null}

      {permit.cancellationReason ? (
        <div className="rounded-xl border border-slate-200 bg-slate-100 p-4 text-sm text-slate-800">
          <span className="font-semibold">Cancellation reason: </span>
          {permit.cancellationReason}
        </div>
      ) : null}

      <PermitActionPanel
        permitId={permit.id}
        status={permit.status}
        actions={allowedActions}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-semibold text-slate-900">
              Job Details
            </h3>
            <p className="text-sm leading-relaxed text-slate-700">
              {permit.workDescription}
            </p>
            <dl className="grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Requester
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {permit.requester.name} ({formatRoleLabel(permit.requester.role)})
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Contractor / Team
                </dt>
                <dd className="mt-0.5 text-slate-900">
                  {permit.contractorTeam}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Planned Start
                </dt>
                <dd className="mt-0.5 text-slate-900 tabular-nums">
                  {formatDateTime(permit.plannedStart)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Planned End
                </dt>
                <dd className="mt-0.5 text-slate-900 tabular-nums">
                  {formatDateTime(permit.plannedEnd)}
                </dd>
              </div>
            </dl>
          </section>

          {typeDef
            ? typeDef.sections.map((section) => (
                <section
                  key={section.id}
                  className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
                >
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {section.title}
                    </h3>
                    {section.description ? (
                      <p className="mt-0.5 text-xs text-slate-600">
                        {section.description}
                      </p>
                    ) : null}
                  </div>
                  <dl className="grid gap-4 text-sm sm:grid-cols-2">
                    {section.fields.map((field) => (
                      <div key={field.name}>
                        <dt className="text-xs font-medium text-slate-500">
                          {field.label}
                        </dt>
                        <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">
                          {formatFieldValue(
                            field,
                            getNestedValue(typeData, field.name),
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))
            : null}

          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-semibold text-slate-900">
              Hazards, PPE & Precautions
            </h3>
            <div className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <h4 className="text-xs font-medium text-slate-500">
                  Hazards Identified
                </h4>
                <p className="mt-1 text-slate-900">
                  {permit.hazardsIdentified.join(", ") || "None recorded"}
                </p>
              </div>
              <div>
                <h4 className="text-xs font-medium text-slate-500">
                  PPE Required
                </h4>
                <p className="mt-1 text-slate-900">
                  {permit.ppeRequired.join(", ") || "None recorded"}
                </p>
              </div>
            </div>

            {checklist.length > 0 ? (
              <ul className="space-y-2 border-t border-slate-100 pt-4 text-sm">
                {checklist.map((entry) => (
                  <li
                    key={entry.item}
                    className="flex items-center gap-2.5 text-slate-800"
                  >
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-bold ${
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
            ) : null}
          </section>

          <WorkLogPanel
            permitId={permit.id}
            status={permit.status}
            entries={serializedWorkLogs}
            defaultWorkerName={session.name}
            canLog={logPermission.ok}
          />

          {permit.status === "ACTIVE" || serializedExtensions.length > 0 ? (
            <ExtensionPanel
              key={permit.plannedEnd.toISOString()}
              permitId={permit.id}
              status={permit.status}
              currentPlannedEndIso={permit.plannedEnd.toISOString()}
              extensionCount={permit.extensionCount}
              extensions={serializedExtensions}
              currentUserId={session.id}
              userRole={session.role}
              permitRequesterId={permit.requesterId}
            />
          ) : null}
        </div>

        <aside className="space-y-6">
          <PermitQrBadge
            permitId={permit.id}
            permitNumber={permit.permitNumber}
            qrDataUrl={qrDataUrl}
          />

          {["ACTIVE", "CLOSED", "CLOSED_VERIFIED"].includes(permit.status) ? (
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Closure &amp; Handback
                </h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  {permit.status === "CLOSED_VERIFIED"
                    ? "Verified"
                    : permit.status === "CLOSED"
                      ? "Awaiting verify"
                      : "In progress"}
                </span>
              </div>
              {permit.closedAt ? (
                <p className="text-xs text-slate-600">
                  Closed by{" "}
                  <span className="font-medium text-slate-900">
                    {permit.closedBy?.name ?? "—"}
                  </span>{" "}
                  on{" "}
                  <span className="tabular-nums">
                    {formatDateTime(permit.closedAt)}
                  </span>
                </p>
              ) : (
                <p className="text-xs text-slate-600">
                  Record completion notes and hand back the work area once the
                  job ends.
                </p>
              )}
              {permit.verifiedAt ? (
                <p className="text-xs text-emerald-800">
                  Verified by{" "}
                  <span className="font-medium">
                    {permit.verifiedBy?.name ?? "—"}
                  </span>{" "}
                  on{" "}
                  <span className="tabular-nums">
                    {formatDateTime(permit.verifiedAt)}
                  </span>
                </p>
              ) : null}
              <Link
                href={`/permits/${permit.id}/closure`}
                className="inline-flex w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                {permit.status === "CLOSED_VERIFIED"
                  ? "View Closure Record"
                  : permit.status === "CLOSED"
                    ? "Open Verification Checklist"
                    : "Open Closure Checklist"}
              </Link>
            </section>
          ) : null}

          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Approval Trail
              </h3>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {quorum.approvedRoles.length}/{REQUIRED_APPROVAL_ROLES.length}
              </span>
            </div>
            {permit.status === "PENDING_APPROVAL" &&
            quorum.missingRoles.length > 0 ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Waiting for:{" "}
                <span className="font-semibold">
                  {quorum.missingRoles.map(formatRequiredRole).join(", ")}
                </span>
              </p>
            ) : null}
            {permit.approvals.length === 0 ? (
              <p className="text-xs text-slate-600">
                No approvals or rejections recorded yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {permit.approvals.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {entry.approver.name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-medium ${
                          entry.decision === "APPROVED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {entry.decision}
                      </span>
                    </div>
                    <div className="mt-0.5 text-slate-500">
                      {formatRoleLabel(entry.role)} ·{" "}
                      <span className="tabular-nums">
                        {formatDateTime(entry.createdAt)}
                      </span>
                    </div>
                    {entry.comment ? (
                      <p className="mt-2 text-slate-700">{entry.comment}</p>
                    ) : null}
                    {entry.signatureData &&
                    entry.signatureData.startsWith("data:image/png;base64,") ? (
                      <div className="mt-2 inline-block rounded border border-slate-200 bg-white p-1">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={entry.signatureData}
                          alt={`${entry.approver.name} signature`}
                          className="h-10 w-auto"
                        />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <AuditTimeline entries={permit.auditLogs} />
        </aside>
      </div>
    </div>
  );
}

export default function PermitDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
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

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
              Loading permit details...
            </div>
          }
        >
          <PermitDetailContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}
