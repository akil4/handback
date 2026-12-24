"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignaturePad } from "@/components/SignaturePad";

export interface PermitAllowedActions {
  canEdit: boolean;
  canSubmit: boolean;
  canApprove: boolean;
  canReject: boolean;
  canActivate: boolean;
  canSuspend: boolean;
  canResume: boolean;
  canClose: boolean;
  canVerify: boolean;
  canCancel: boolean;
  isTerminal: boolean;
  helperNotice: string | null;
}

type ModalAction = "reject" | "suspend" | null;

export function PermitActionPanel({
  permitId,
  status,
  actions,
}: {
  permitId: string;
  status: string;
  actions: PermitAllowedActions;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [signatureData, setSignatureData] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [modalAction, setModalAction] = useState<ModalAction>(null);
  const [modalReason, setModalReason] = useState("");

  useEffect(() => {
    if (!modalAction) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setModalAction(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalAction]);

  async function runAction(
    action:
      | "submit"
      | "approve"
      | "reject"
      | "activate"
      | "suspend"
      | "resume"
      | "cancel",
    body?: Record<string, string>,
  ): Promise<boolean> {
    setError(null);
    setLoadingAction(action);
    try {
      const response = await fetch(`/api/permits/${permitId}/${action}`, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? `Action "${action}" failed.`);
        return false;
      }

      setNote("");
      setSignatureData("");
      setModalReason("");
      router.refresh();
      return true;
    } catch {
      setError("Network error while running action.");
      return false;
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleModalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modalAction) return;
    const trimmed = modalReason.trim();
    if (trimmed.length < 3) {
      setError("Please provide a reason (at least 3 characters).");
      return;
    }
    const ok = await runAction(modalAction, { reason: trimmed });
    if (ok) {
      setModalAction(null);
    }
  }

  const hasAnyButton =
    actions.canEdit ||
    actions.canSubmit ||
    actions.canApprove ||
    actions.canReject ||
    actions.canActivate ||
    actions.canSuspend ||
    actions.canResume ||
    actions.canClose ||
    actions.canVerify ||
    actions.canCancel;

  const showCommentInput = actions.canApprove || actions.canCancel;

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          Workflow Actions
        </h3>
        <span className="text-xs text-slate-500">
          Current state: {status.replaceAll("_", " ")}
        </span>
      </div>

      {actions.isTerminal ? (
        <p className="text-sm text-slate-600">
          This permit is in a terminal state and cannot be modified.
        </p>
      ) : !hasAnyButton ? (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600">
          {actions.helperNotice ??
            "No workflow actions are available for your role on this permit."}
        </p>
      ) : (
        <>
          {actions.helperNotice ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {actions.helperNotice}
            </p>
          ) : null}

          {showCommentInput ? (
            <div>
              <label
                htmlFor="action-note"
                className="block text-xs font-medium text-slate-600"
              >
                {actions.canApprove
                  ? "Approval Comment / Cancellation Note (optional)"
                  : "Cancellation Reason (optional)"}
              </label>
              <textarea
                id="action-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  actions.canApprove
                    ? "Optional note recorded in the approval trail..."
                    : "Optional reason recorded if cancelling this permit..."
                }
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
              />
            </div>
          ) : null}

          {actions.canApprove ? (
            <SignaturePad
              label="Approver Signature (optional, saved with approval)"
              onChange={setSignatureData}
            />
          ) : null}

          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            {actions.canEdit ? (
              <Link
                href={`/permits/${permitId}/edit`}
                className="inline-flex min-h-12 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-3 text-base font-medium text-slate-700 hover:bg-slate-100 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                {status === "DRAFT" ? "Edit Draft" : "Edit Details"}
              </Link>
            ) : null}

            {actions.canSubmit ? (
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => runAction("submit")}
                className="min-h-12 rounded-lg bg-slate-900 px-5 py-3 text-base font-semibold text-white hover:bg-slate-800 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                {loadingAction === "submit"
                  ? "Submitting..."
                  : "Submit for Approval"}
              </button>
            ) : null}

            {actions.canApprove ? (
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => {
                  const payload: Record<string, string> = {};
                  if (note.trim()) payload.comment = note;
                  if (signatureData) payload.signatureData = signatureData;
                  return runAction("approve", payload);
                }}
                className="min-h-12 rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                {loadingAction === "approve" ? "Approving..." : "Approve"}
              </button>
            ) : null}

            {actions.canReject ? (
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => {
                  setError(null);
                  setModalReason(note.trim());
                  setModalAction("reject");
                }}
                className="min-h-12 rounded-lg bg-red-700 px-5 py-3 text-base font-semibold text-white hover:bg-red-800 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                Reject
              </button>
            ) : null}

            {actions.canActivate ? (
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => runAction("activate")}
                className="min-h-12 rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                {loadingAction === "activate" ? "Activating..." : "Activate"}
              </button>
            ) : null}

            {actions.canSuspend ? (
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => {
                  setError(null);
                  setModalReason(note.trim());
                  setModalAction("suspend");
                }}
                className="min-h-12 rounded-lg bg-amber-600 px-5 py-3 text-base font-semibold text-white hover:bg-amber-700 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                Suspend
              </button>
            ) : null}

            {actions.canClose ? (
              <Link
                href={`/permits/${permitId}/closure`}
                className="inline-flex min-h-12 items-center justify-center rounded-lg bg-slate-900 px-5 py-3 text-base font-semibold text-white hover:bg-slate-800 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                Close Permit
              </Link>
            ) : null}

            {actions.canVerify ? (
              <Link
                href={`/permits/${permitId}/closure`}
                className="inline-flex min-h-12 items-center justify-center rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                Verify Closure
              </Link>
            ) : null}

            {actions.canResume ? (
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => runAction("resume")}
                className="min-h-12 rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                {loadingAction === "resume" ? "Resuming..." : "Resume"}
              </button>
            ) : null}

            {actions.canCancel ? (
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() =>
                  runAction("cancel", note.trim() ? { reason: note } : {})
                }
                className="min-h-12 rounded-lg border border-slate-300 bg-white px-5 py-3 text-base font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                {loadingAction === "cancel" ? "Cancelling..." : "Cancel Permit"}
              </button>
            ) : null}
          </div>
        </>
      )}

      {error && !modalAction ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}

      {modalAction ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reason-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && loadingAction === null) {
              setModalAction(null);
            }
          }}
        >
          <form
            onSubmit={handleModalSubmit}
            className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6"
          >
            <div>
              <h4
                id="reason-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                {modalAction === "reject" ? "Reject Permit" : "Suspend Active Permit"}
              </h4>
              <p className="mt-1 text-xs text-slate-600">
                {modalAction === "reject"
                  ? "Rejection is permanent. Provide a clear reason so the requester knows what to fix."
                  : "Suspension halts active work immediately and records this reason in the audit timeline."}
              </p>
            </div>

            <div>
              <label
                htmlFor="modal-reason-input"
                className="block text-xs font-medium text-slate-700"
              >
                Reason (required, min 3 characters)
              </label>
              <textarea
                id="modal-reason-input"
                rows={3}
                required
                minLength={3}
                maxLength={500}
                autoFocus
                value={modalReason}
                onChange={(e) => setModalReason(e.target.value)}
                placeholder={
                  modalAction === "reject"
                    ? "e.g., Gas test reading is missing or outside safe range..."
                    : "e.g., High wind alert / adjacent emergency drill..."
                }
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
              />
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {error}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => setModalAction(null)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 sm:min-h-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  loadingAction !== null || modalReason.trim().length < 3
                }
                className={`min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 sm:min-h-0 ${
                  modalAction === "reject"
                    ? "bg-red-700 hover:bg-red-800"
                    : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {loadingAction === modalAction
                  ? modalAction === "reject"
                    ? "Rejecting..."
                    : "Suspending..."
                  : modalAction === "reject"
                    ? "Confirm Rejection"
                    : "Confirm Suspension"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  );
}
