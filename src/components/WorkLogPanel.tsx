"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export interface WorkLogEntry {
  id: string;
  entryType: string;
  workerName: string;
  notes: string;
  recordedAt: string;
  loggedBy: {
    id: string;
    name: string;
    role: string;
  };
}

const ENTRY_TYPE_META: Record<string, { label: string; badgeClass: string }> = {
  WORK_NOTE: {
    label: "Work Note",
    badgeClass: "bg-slate-100 text-slate-700",
  },
  ENTRY: {
    label: "Entry",
    badgeClass: "bg-emerald-100 text-emerald-800",
  },
  EXIT: {
    label: "Exit",
    badgeClass: "bg-amber-100 text-amber-800",
  },
};

function formatRecordedAt(iso: string): string {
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

export function WorkLogPanel({
  permitId,
  status,
  entries,
  defaultWorkerName,
  canLog = true,
  readOnly = false,
}: {
  permitId: string;
  status: string;
  entries: WorkLogEntry[];
  defaultWorkerName: string;
  canLog?: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [entryType, setEntryType] = useState<"WORK_NOTE" | "ENTRY" | "EXIT">(
    "WORK_NOTE",
  );
  const [workerName, setWorkerName] = useState(defaultWorkerName);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isActive = status === "ACTIVE";
  const showForm = !readOnly && isActive && canLog;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/permits/${permitId}/work-logs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryType, workerName, notes }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Failed to record work log entry.");
        return;
      }

      setNotes("");
      router.refresh();
    } catch {
      setError("Network error while saving work log entry.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Work Logs</h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Field notes, crew entry, and exit records permitted only while
            ACTIVE.
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 tabular-nums">
          {entries.length} {entries.length === 1 ? "entry" : "entries"}
        </span>
      </div>

      {entries.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-sm text-slate-600">
          No work log entries recorded yet.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {entries.map((entry) => {
            const meta = ENTRY_TYPE_META[entry.entryType] ?? {
              label: entry.entryType.replaceAll("_", " "),
              badgeClass: "bg-slate-100 text-slate-700",
            };
            return (
              <li key={entry.id} className="space-y-1.5 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <span className="font-medium text-slate-900">
                      {entry.workerName}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {formatRecordedAt(entry.recordedAt)}
                  </span>
                </div>
                <p className="text-slate-700">{entry.notes}</p>
                <p className="text-xs text-slate-500">
                  Logged by {entry.loggedBy.name}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {!readOnly ? (
        isActive ? (
          showForm ? (
            <form
              onSubmit={handleSubmit}
              className="space-y-3 border-t border-slate-100 pt-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="work-log-type"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Entry Type
                  </label>
                  <select
                    id="work-log-type"
                    value={entryType}
                    onChange={(e) =>
                      setEntryType(
                        e.target.value as "WORK_NOTE" | "ENTRY" | "EXIT",
                      )
                    }
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                  >
                    <option value="WORK_NOTE">Work Note</option>
                    <option value="ENTRY">Entry</option>
                    <option value="EXIT">Exit</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="work-log-worker"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Worker / Lead Name
                  </label>
                  <input
                    id="work-log-worker"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={workerName}
                    onChange={(e) => setWorkerName(e.target.value)}
                    placeholder="Name of worker or supervisor"
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="work-log-notes"
                  className="block text-xs font-medium text-slate-600"
                >
                  Notes
                </label>
                <textarea
                  id="work-log-notes"
                  required
                  rows={2}
                  minLength={3}
                  maxLength={1000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Gas check reading, crew entry/exit update, or task progress..."
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                />
              </div>

              <div className="flex items-center justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting ? "Saving..." : "Add Work Log"}
                </button>
              </div>
            </form>
          ) : (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Only the permit requester, the assigned Area Owner, a Safety
              Officer, or an Admin can add work log entries.
            </p>
          )
        ) : (
          <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
            Work logging is locked while permit status is{" "}
            <span className="font-semibold text-slate-800">
              {status.replaceAll("_", " ")}
            </span>
            . Entries can only be recorded when the permit is ACTIVE.
          </p>
        )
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
