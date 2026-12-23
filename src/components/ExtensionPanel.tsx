"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  formatExtensionDuration,
  MAX_EXTENSION_HOURS,
  MAX_EXTENSIONS_PER_PERMIT,
} from "@/lib/extensions";
import { isoToDateTimeLocal } from "@/lib/permit-registry";

export interface PermitExtensionEntry {
  id: string;
  previousEnd: string;
  requestedEnd: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  requestedBy: {
    id: string;
    name: string;
    role: string;
  };
  decidedBy: {
    id: string;
    name: string;
    role: string;
  } | null;
}

const STATUS_BADGES: Record<PermitExtensionEntry["status"], string> = {
  PENDING: "bg-amber-100 text-amber-900",
  APPROVED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-red-100 text-red-800",
};

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export function ExtensionPanel({
  permitId,
  status,
  currentPlannedEndIso,
  extensionCount,
  extensions,
  currentUserId,
  userRole,
  permitRequesterId,
}: {
  permitId: string;
  status: string;
  currentPlannedEndIso: string;
  extensionCount: number;
  extensions: PermitExtensionEntry[];
  currentUserId: string;
  userRole: string;
  permitRequesterId: string;
}) {
  const router = useRouter();
  const defaultNewEnd = () => {
    const baseMs = new Date(currentPlannedEndIso).getTime();
    if (Number.isNaN(baseMs)) return "";
    return isoToDateTimeLocal(new Date(baseMs + 2 * 3600_000).toISOString());
  };

  const [requestedEnd, setRequestedEnd] = useState(defaultNewEnd);
  const [reason, setReason] = useState("");
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>(
    {},
  );
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const hasPending = extensions.some((ext) => ext.status === "PENDING");
  const capReached = extensionCount >= MAX_EXTENSIONS_PER_PERMIT;
  const isActive = status === "ACTIVE";
  const canRequest = currentUserId === permitRequesterId || userRole === "ADMIN";
  const canShowRequestForm = isActive && !hasPending && !capReached && canRequest;

  async function handleRequestSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!requestedEnd) {
      setError("Select a requested new end time.");
      return;
    }

    setBusyKey("request");
    try {
      const response = await fetch(`/api/permits/${permitId}/extensions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestedEnd: new Date(requestedEnd).toISOString(),
          reason,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Failed to request extension.");
        return;
      }

      setReason("");
      router.refresh();
    } catch {
      setError("Network error while requesting extension.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDecision(
    extensionId: string,
    decision: "APPROVED" | "REJECTED",
  ) {
    setError(null);
    setBusyKey(`${extensionId}:${decision}`);
    try {
      const response = await fetch(
        `/api/permits/${permitId}/extensions/${extensionId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            note: decisionNotes[extensionId] ?? "",
          }),
        },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Failed to record extension decision.");
        return;
      }

      setDecisionNotes((prev) => ({ ...prev, [extensionId]: "" }));
      router.refresh();
    } catch {
      setError("Network error while deciding extension.");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Permit Extensions
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Maximum {MAX_EXTENSIONS_PER_PERMIT} approved extensions per permit
            (up to {MAX_EXTENSION_HOURS} hours each), requiring Safety Officer
            approval.
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 tabular-nums">
          {extensionCount}/{MAX_EXTENSIONS_PER_PERMIT} used
        </span>
      </div>

      {extensions.length > 0 ? (
        <ul className="space-y-3">
          {extensions.map((entry) => {
            const isOwnRequest =
              currentUserId === permitRequesterId ||
              currentUserId === entry.requestedBy.id;
            const canDecide =
              entry.status === "PENDING" &&
              isActive &&
              !isOwnRequest &&
              (userRole === "SAFETY_OFFICER" || userRole === "ADMIN");

            return (
              <li
                key={entry.id}
                className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGES[entry.status]}`}
                    >
                      {entry.status}
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {formatExtensionDuration(
                        new Date(entry.previousEnd),
                        new Date(entry.requestedEnd),
                      )}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {formatDateTime(entry.createdAt)}
                  </span>
                </div>

                <p className="text-xs text-slate-700 tabular-nums">
                  {formatDateTime(entry.previousEnd)} →{" "}
                  <span className="font-semibold text-slate-900">
                    {formatDateTime(entry.requestedEnd)}
                  </span>
                </p>
                <p className="text-sm text-slate-800">{entry.reason}</p>
                <p className="text-xs text-slate-500">
                  Requested by {entry.requestedBy.name}
                  {entry.decidedBy
                    ? ` · Decided by ${entry.decidedBy.name}${entry.decidedAt ? ` (${formatDateTime(entry.decidedAt)})` : ""}`
                    : ""}
                </p>
                {entry.decisionNote ? (
                  <p className="rounded border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                    <span className="font-semibold">Decision note: </span>
                    {entry.decisionNote}
                  </p>
                ) : null}

                {canDecide ? (
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <input
                      type="text"
                      value={decisionNotes[entry.id] ?? ""}
                      onChange={(e) =>
                        setDecisionNotes((prev) => ({
                          ...prev,
                          [entry.id]: e.target.value,
                        }))
                      }
                      placeholder="Approval note or mandatory rejection reason..."
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => handleDecision(entry.id, "APPROVED")}
                        className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        {busyKey === `${entry.id}:APPROVED`
                          ? "Approving..."
                          : "Approve Extension"}
                      </button>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => handleDecision(entry.id, "REJECTED")}
                        className="rounded-lg bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                      >
                        {busyKey === `${entry.id}:REJECTED`
                          ? "Rejecting..."
                          : "Reject"}
                      </button>
                    </div>
                  </div>
                ) : entry.status === "PENDING" && isActive ? (
                  <p className="text-xs text-amber-800">
                    {isOwnRequest
                      ? "Self-approval is blocked. A Safety Officer or another Admin must review this request."
                      : "Waiting for Safety Officer review."}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs text-slate-600">
          No extensions requested for this permit.
        </p>
      )}

      {capReached && isActive ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          Maximum of {MAX_EXTENSIONS_PER_PERMIT} approved extensions reached.
          Raise a new permit if additional time is needed.
        </p>
      ) : null}

      {canShowRequestForm ? (
        <form
          onSubmit={handleRequestSubmit}
          className="space-y-3 border-t border-slate-100 pt-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="ext-requested-end"
                className="block text-xs font-medium text-slate-600"
              >
                Requested New End Time (max +{MAX_EXTENSION_HOURS}h)
              </label>
              <input
                id="ext-requested-end"
                type="datetime-local"
                required
                value={requestedEnd}
                onChange={(e) => setRequestedEnd(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
              />
            </div>
            <div className="flex items-end text-xs text-slate-500 tabular-nums">
              Current end: {formatDateTime(currentPlannedEndIso)}
            </div>
          </div>

          <div>
            <label
              htmlFor="ext-reason"
              className="block text-xs font-medium text-slate-600"
            >
              Justification (required)
            </label>
            <textarea
              id="ext-reason"
              required
              rows={2}
              minLength={5}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why work needs additional time and confirm controls remain valid..."
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busyKey !== null}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busyKey === "request" ? "Submitting..." : "Request Extension"}
            </button>
          </div>
        </form>
      ) : null}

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
