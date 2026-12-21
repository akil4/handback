"use client";

import { useState } from "react";
import { ConfinedSpaceForm } from "@/components/ConfinedSpaceForm";
import { HotWorkForm } from "@/components/HotWorkForm";
import type { PlantOption } from "@/lib/assets";

type SelectedType = "HOT_WORK" | "CONFINED_SPACE";

export function CreatePermitSwitcher({ plants }: { plants: PlantOption[] }) {
  const [selected, setSelected] = useState<SelectedType>("HOT_WORK");

  return (
    <div className="space-y-8">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setSelected("HOT_WORK")}
          className={`rounded-xl border px-4 py-3.5 text-left transition ${
            selected === "HOT_WORK"
              ? "border-amber-600 bg-amber-50 text-slate-900"
              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
          }`}
        >
          <span className="block text-sm font-semibold">Hot Work</span>
          <span className="mt-0.5 block text-xs text-slate-600">
            Welding, grinding, cutting
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSelected("CONFINED_SPACE")}
          className={`rounded-xl border px-4 py-3.5 text-left transition ${
            selected === "CONFINED_SPACE"
              ? "border-amber-600 bg-amber-50 text-slate-900"
              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
          }`}
        >
          <span className="block text-sm font-semibold">
            Confined Space Entry
          </span>
          <span className="mt-0.5 block text-xs text-slate-600">
            Tanks, vessels, sumps
          </span>
        </button>

        <div
          aria-disabled="true"
          className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3.5 text-left opacity-70"
        >
          <span className="block text-sm font-semibold text-slate-500">
            Working at Height
          </span>
          <span className="mt-0.5 block text-xs text-slate-500">
            Coming soon
          </span>
        </div>

        <div
          aria-disabled="true"
          className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3.5 text-left opacity-70"
        >
          <span className="block text-sm font-semibold text-slate-500">
            Electrical / LOTO
          </span>
          <span className="mt-0.5 block text-xs text-slate-500">
            Coming soon
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        {selected === "HOT_WORK" ? (
          <HotWorkForm plants={plants} />
        ) : (
          <ConfinedSpaceForm plants={plants} />
        )}
      </div>
    </div>
  );
}
