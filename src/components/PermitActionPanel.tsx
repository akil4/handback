"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignaturePad } from "@/components/SignaturePad";

const TERMINAL_STATUSES = new Set([
  "REJECTED",
  "EXPIRED",
  "CLOSED_VERIFIED",
  "CANCELLED",
]);

export function PermitActionPanel({
  permitId,
  status,
}: {
  permitId: string;
  status: string;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [signatureData, setSignatureData] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);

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
  ) {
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
        return;
      }

      setNote("");
      setSignatureData("");
      router.refresh();
    } catch {
      setError("Network error while running action.");
    } finally {
      setLoadingAction(null);
    }
  }

  const isTerminal = TERMINAL_STATUSES.has(status);

  // Initial pass: renders controls based on status only.
  // (Role/ownership-based action filtering will be tightened in a later iteration.)
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          Workflow Actions
        </h3>
        <span className="text-xs text-slate-500">
          Current state: {status.replaceAll("_", " ")}
        </span>
      </div>

      {isTerminal ? (
        <p className="text-sm text-slate-600">
          This permit is in a terminal state and cannot be modified.
        </p>
      ) : (
        <>
          <div>
            <label
              htmlFor="action-note"
              className="block text-xs font-medium text-slate-600"
            >
              Comment / Reason (required for reject & suspend)
            </label>
            <textarea
              id="action-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional approval comment or mandatory rejection/suspension reason..."
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            />
          </div>

          {status === "PENDING_APPROVAL" ? (
            <SignaturePad
              label="Approver Signature (optional, saved with approval)"
              onChange={setSignatureData}
            />
          ) : null}

          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            {status === "DRAFT" ? (
              <>
                <Link
                  href={`/permits/${permitId}/edit`}
                  className="inline-flex min-h-12 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-3 text-base font-medium text-slate-700 hover:bg-slate-100 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
                >
                  Edit Draft
                </Link>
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
              </>
            ) : null}

            {status === "PENDING_APPROVAL" ? (
              <>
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
                <button
                  type="button"
                  disabled={loadingAction !== null}
                  onClick={() => runAction("reject", { reason: note })}
                  className="min-h-12 rounded-lg bg-red-700 px-5 py-3 text-base font-semibold text-white hover:bg-red-800 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
                >
                  {loadingAction === "reject" ? "Rejecting..." : "Reject"}
                </button>
              </>
            ) : null}

            {status === "APPROVED" ? (
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => runAction("activate")}
                className="min-h-12 rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                {loadingAction === "activate" ? "Activating..." : "Activate"}
              </button>
            ) : null}

            {status === "ACTIVE" ? (
              <>
                <button
                  type="button"
                  disabled={loadingAction !== null}
                  onClick={() => runAction("suspend", { reason: note })}
                  className="min-h-12 rounded-lg bg-amber-600 px-5 py-3 text-base font-semibold text-white hover:bg-amber-700 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
                >
                  {loadingAction === "suspend" ? "Suspending..." : "Suspend"}
                </button>
                <Link
                  href={`/permits/${permitId}/closure`}
                  className="inline-flex min-h-12 items-center justify-center rounded-lg bg-slate-900 px-5 py-3 text-base font-semibold text-white hover:bg-slate-800 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
                >
                  Close Permit
                </Link>
              </>
            ) : null}

            {status === "CLOSED" ? (
              <Link
                href={`/permits/${permitId}/closure`}
                className="inline-flex min-h-12 items-center justify-center rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                Verify Closure
              </Link>
            ) : null}

            {status === "SUSPENDED" ? (
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={() => runAction("resume")}
                className="min-h-12 rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                {loadingAction === "resume" ? "Resuming..." : "Resume"}
              </button>
            ) : null}

            {["PENDING_APPROVAL", "APPROVED", "ACTIVE", "SUSPENDED"].includes(
              status,
            ) ? (
              <Link
                href={`/permits/${permitId}/edit`}
                className="inline-flex min-h-12 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-3 text-base font-medium text-slate-700 hover:bg-slate-100 sm:min-h-0 sm:px-4 sm:py-2 sm:text-sm"
              >
                Edit Details
              </Link>
            ) : null}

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
          </div>
        </>
      )}

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}
    </section>
  );
}
