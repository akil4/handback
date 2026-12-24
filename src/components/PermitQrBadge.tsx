"use client";

import { useState } from "react";
import Link from "next/link";

export function PermitQrBadge({
  permitId,
  permitNumber,
  qrDataUrl,
  showBadgeLink = true,
}: {
  permitId: string;
  permitNumber: string;
  qrDataUrl: string;
  showBadgeLink?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      const targetUrl = `${window.location.origin}/permits/${permitId}`;
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 print:border-slate-900">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          Field QR Badge
        </h3>
        <span className="font-mono text-[11px] font-medium text-slate-500">
          {permitNumber}
        </span>
      </div>

      <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 print:bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={qrDataUrl}
          alt={`QR code for permit ${permitNumber}`}
          width={180}
          height={180}
          className="h-44 w-44 rounded bg-white p-1"
        />
        <p className="text-center text-[11px] text-slate-600">
          Scan on site to open live status &amp; safety controls
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-11 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 sm:min-h-0 sm:py-2"
        >
          Print Badge
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 sm:min-h-0 sm:py-2"
        >
          {copied ? "Link Copied" : "Copy Link"}
        </button>
      </div>

      {showBadgeLink ? (
        <Link
          href={`/permits/${permitId}/badge`}
          className="flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 print:hidden sm:min-h-0 sm:py-2"
        >
          Open Mobile Field View
        </Link>
      ) : null}
    </section>
  );
}
