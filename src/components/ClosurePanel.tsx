"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignaturePad } from "@/components/SignaturePad";

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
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

export function ClosurePanel({
  permitId,
  permitNumber,
  status,
  canClose,
  canVerify,
  isRequester,
  isCloser = false,
  closedAt,
  closedByName,
  completionNotes,
  closerSignature,
  verifiedAt,
  verifiedByName,
  verificationNotes,
  verifierSignature,
  areaCleanConfirmed,
}: {
  permitId: string;
  permitNumber: string;
  status: string;
  canClose: boolean;
  canVerify: boolean;
  isRequester: boolean;
  isCloser?: boolean;
  closedAt: string | null;
  closedByName: string | null;
  completionNotes: string | null;
  closerSignature: string | null;
  verifiedAt: string | null;
  verifiedByName: string | null;
  verificationNotes: string | null;
  verifierSignature: string | null;
  areaCleanConfirmed: boolean;
}) {
  const router = useRouter();
  const [closeNotes, setCloseNotes] = useState("");
  const [closerSigInput, setCloserSigInput] = useState("");
  const [areaClean, setAreaClean] = useState(false);
  const [verifyNotes, setVerifyNotes] = useState("");
  const [verifierSigInput, setVerifierSigInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<"close" | "verify" | null>(null);

  const step1Done = status === "CLOSED" || status === "CLOSED_VERIFIED";
  const step2Done = status === "CLOSED_VERIFIED";

  async function handleCloseSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading("close");

    try {
      const response = await fetch(`/api/permits/${permitId}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          completionNotes: closeNotes,
          ...(closerSigInput ? { signatureData: closerSigInput } : {}),
        }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Unable to close permit.");
        return;
      }

      setCloseNotes("");
      setCloserSigInput("");
      router.refresh();
    } catch {
      setError("Network error while marking work complete.");
    } finally {
      setLoading(null);
    }
  }

  async function handleVerifySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading("verify");

    try {
      const response = await fetch(`/api/permits/${permitId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          areaCleanConfirmed: areaClean,
          verificationNotes: verifyNotes,
          ...(verifierSigInput ? { signatureData: verifierSigInput } : {}),
        }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Unable to verify closure.");
        return;
      }

      setVerifyNotes("");
      setVerifierSigInput("");
      router.refresh();
    } catch {
      setError("Network error while verifying closure.");
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <div
          className={`rounded-xl border p-4 ${
            step1Done
              ? "border-emerald-200 bg-emerald-50"
              : status === "ACTIVE"
                ? "border-amber-300 bg-amber-50"
                : "border-slate-200 bg-white"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Step 1 · Work Completion
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                step1Done
                  ? "bg-emerald-100 text-emerald-800"
                  : status === "ACTIVE"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              {step1Done
                ? "Completed"
                : status === "ACTIVE"
                  ? "Ready"
                  : "Waiting"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Requester records completion notes and moves {permitNumber} to
            CLOSED.
          </p>
        </div>

        <div
          className={`rounded-xl border p-4 ${
            step2Done
              ? "border-emerald-200 bg-emerald-50"
              : status === "CLOSED"
                ? "border-amber-300 bg-amber-50"
                : "border-slate-200 bg-white"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Step 2 · Safety Verification
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                step2Done
                  ? "bg-emerald-100 text-emerald-800"
                  : status === "CLOSED"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              {step2Done
                ? "Verified"
                : status === "CLOSED"
                  ? "Awaiting check"
                  : "Pending Step 1"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Safety Officer confirms area clean and signs off CLOSED VERIFIED.
          </p>
        </div>
      </div>

      {!["ACTIVE", "CLOSED", "CLOSED_VERIFIED"].includes(status) ? (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="text-base font-semibold text-slate-900">
            Closure Not Available
          </h3>
          <p className="text-sm text-slate-600">
            Permit {permitNumber} is currently{" "}
            <span className="font-semibold text-slate-900">
              {status.replaceAll("_", " ")}
            </span>
            . Two-step closure begins only after the permit is ACTIVE.
          </p>
          <Link
            href={`/permits/${permitId}`}
            className="inline-flex rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Return to Permit Detail
          </Link>
        </section>
      ) : (
        <>
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                1. Requester Completion & Handback
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Summarize work finished, tools removed, and equipment readiness.
              </p>
            </div>

            {step1Done ? (
              <dl className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Closed By
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {closedByName ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Closed At
                  </dt>
                  <dd className="mt-0.5 text-slate-900 tabular-nums">
                    {formatDateTime(closedAt)}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium text-slate-500">
                    Completion Notes
                  </dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-slate-800">
                    {completionNotes ?? "—"}
                  </dd>
                </div>
                {closerSignature &&
                closerSignature.startsWith("data:image/png;base64,") ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-slate-500">
                      Requester Signature
                    </dt>
                    <dd className="mt-1 inline-block rounded border border-slate-200 bg-white p-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={closerSignature}
                        alt="Requester closure signature"
                        className="h-16 w-auto"
                      />
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : canClose ? (
              <form onSubmit={handleCloseSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="completion-notes"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Completion Notes (required)
                  </label>
                  <textarea
                    id="completion-notes"
                    required
                    rows={3}
                    minLength={5}
                    maxLength={2000}
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                    placeholder="Confirm work scope finished, guards restored, tools cleared, and crew exited..."
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                  />
                </div>
                <SignaturePad
                  label="Handback Signature (optional)"
                  onChange={setCloserSigInput}
                />
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="submit"
                    disabled={loading !== null}
                    className="min-h-12 w-full rounded-lg bg-slate-900 px-5 py-3 text-base font-semibold text-white hover:bg-slate-800 disabled:opacity-60 sm:min-h-0 sm:w-auto sm:px-4 sm:py-2 sm:text-sm"
                  >
                    {loading === "close"
                      ? "Closing permit..."
                      : "Mark Work Complete & Close"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                Only the permit requester or an Admin can submit Step 1
                completion notes.
              </p>
            )}
          </section>

          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                2. Safety Officer Inspection & Verification
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Independent verification required before returning equipment to
                normal service.
              </p>
            </div>

            {step2Done ? (
              <dl className="grid gap-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-emerald-800">
                    Verified By
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {verifiedByName ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-emerald-800">
                    Verified At
                  </dt>
                  <dd className="mt-0.5 text-slate-900 tabular-nums">
                    {formatDateTime(verifiedAt)}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium text-emerald-800">
                    Area Clean Checklist
                  </dt>
                  <dd className="mt-0.5 font-medium text-emerald-900">
                    {areaCleanConfirmed
                      ? "Confirmed clean, safe, and ready for handback"
                      : "Pending"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium text-emerald-800">
                    Verification Notes
                  </dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-slate-800">
                    {verificationNotes ?? "—"}
                  </dd>
                </div>
                {verifierSignature &&
                verifierSignature.startsWith("data:image/png;base64,") ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-emerald-800">
                      Safety Officer Signature
                    </dt>
                    <dd className="mt-1 inline-block rounded border border-emerald-200 bg-white p-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={verifierSignature}
                        alt="Safety Officer verification signature"
                        className="h-16 w-auto"
                      />
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : status === "ACTIVE" ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                Waiting for Step 1 completion notes from the requester before
                Safety verification can begin.
              </p>
            ) : canVerify ? (
              <form onSubmit={handleVerifySubmit} className="space-y-4">
                <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={areaClean}
                    onChange={(e) => setAreaClean(e.target.checked)}
                    className="mt-0.5 h-5 w-5 rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                  />
                  <span>
                    I confirm the work area is clean, tools and debris are
                    cleared, safety guards and isolations are restored, and the
                    equipment is safe to hand back.
                  </span>
                </label>

                <div>
                  <label
                    htmlFor="verification-notes"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Verification Notes (required)
                  </label>
                  <textarea
                    id="verification-notes"
                    required
                    rows={3}
                    minLength={3}
                    maxLength={2000}
                    value={verifyNotes}
                    onChange={(e) => setVerifyNotes(e.target.value)}
                    placeholder="Housekeeping inspection passed, fire watch cleared, normal operation resumed..."
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                  />
                </div>

                <SignaturePad
                  label="Verification Signature (optional)"
                  onChange={setVerifierSigInput}
                />

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="submit"
                    disabled={loading !== null}
                    className="min-h-12 w-full rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:min-h-0 sm:w-auto sm:px-4 sm:py-2 sm:text-sm"
                  >
                    {loading === "verify"
                      ? "Verifying..."
                      : "Verify & Finalize Closure"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {isRequester
                  ? "Self-verification is blocked. A Safety Officer or another Admin must inspect and verify closure of your permit."
                  : isCloser
                    ? "You marked Step 1 complete, so a Safety Officer or another Admin must independently verify closure."
                    : "Only a Safety Officer or an Admin can inspect and verify permit closure."}
              </p>
            )}
          </section>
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
    </div>
  );
}
