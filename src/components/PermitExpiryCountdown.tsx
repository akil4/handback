"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const EXPIRING_SOON_MS = 2 * 60 * 60 * 1000;

function formatRemaining(ms: number, showSeconds: boolean): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${hours}h left`;
  }
  if (hours > 0) {
    return showSeconds
      ? `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s left`
      : `${hours}h ${minutes}m left`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, "0")}s left`;
  }
  return `${seconds}s left`;
}

/**
 * Live countdown for ACTIVE permits. When the planned end elapses while a
 * tab is open, triggers a single refresh so server-side lazy expiry commits EXPIRED.
 */
export function PermitExpiryCountdown({
  plannedEndIso,
  variant = "compact",
  permitStatus = "ACTIVE",
}: {
  plannedEndIso: string;
  variant?: "compact" | "banner";
  permitStatus?: "ACTIVE" | "SUSPENDED";
}) {
  const isSuspended = permitStatus === "SUSPENDED";
  const router = useRouter();
  const refreshedOnExpiry = useRef(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const endMs = new Date(plannedEndIso).getTime();

  useEffect(() => {
    const update = () => {
      const current = Date.now();
      setNowMs(current);
      if (
        !Number.isNaN(endMs) &&
        current >= endMs &&
        !refreshedOnExpiry.current
      ) {
        refreshedOnExpiry.current = true;
        router.refresh();
      }
    };

    const initialTimer = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 1000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [endMs, router]);

  if (Number.isNaN(endMs)) {
    return null;
  }

  if (nowMs === null) {
    if (variant === "banner") {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm text-slate-600">
          <span>Active validity countdown</span>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Syncing timer...
          </span>
        </div>
      );
    }
    return (
      <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
        Checking window...
      </div>
    );
  }

  const remainingMs = endMs - nowMs;
  const isPastEnd = remainingMs <= 0;
  const isExpiringSoon = !isPastEnd && remainingMs <= EXPIRING_SOON_MS;

  if (variant === "banner") {
    const containerClass = isPastEnd
      ? "border-rose-200 bg-rose-50 text-rose-900"
      : isExpiringSoon
        ? "border-amber-300 bg-amber-50 text-amber-950"
        : "border-emerald-200 bg-emerald-50 text-emerald-950";

    const badgeClass = isPastEnd
      ? "bg-rose-100 text-rose-800"
      : isExpiringSoon
        ? "bg-amber-200/80 text-amber-950"
        : "bg-emerald-100 text-emerald-900";

    return (
      <div
        role={isPastEnd || isExpiringSoon ? "status" : undefined}
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-3.5 text-sm ${containerClass}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
          >
            {isPastEnd
              ? "Past Planned End"
              : isSuspended
                ? isExpiringSoon
                  ? "Suspended · Expiring Soon"
                  : "Suspended · Window Active"
                : isExpiringSoon
                  ? "Expiring Soon"
                  : "Validity Active"}
          </span>
          <span className="text-xs sm:text-sm">
            {isPastEnd
              ? "Planned validity window has elapsed. Stop work and close or replace this permit."
              : isSuspended
                ? "Work is suspended. This permit will still auto-expire when the planned window ends."
                : isExpiringSoon
                  ? "Less than 2 hours remaining before this permit window ends."
                  : "Permit is within its approved validity window."}
          </span>
        </div>
        <span className="font-mono text-sm font-semibold tabular-nums">
          {isPastEnd ? "00m 00s left" : formatRemaining(remainingMs, true)}
        </span>
      </div>
    );
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
      {isPastEnd ? (
        <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
          Window ended
        </span>
      ) : isExpiringSoon ? (
        <>
          <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
            Expiring soon
          </span>
          <span className="font-medium text-amber-900">
            {formatRemaining(remainingMs, false)}
          </span>
        </>
      ) : (
        <span className="text-slate-600">
          {formatRemaining(remainingMs, false)}
        </span>
      )}
    </div>
  );
}
