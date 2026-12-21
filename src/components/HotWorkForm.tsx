"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { PlantOption } from "@/lib/assets";

const DEFAULT_PRECAUTIONS = [
  "Combustibles cleared within 10 metres",
  "Fire extinguisher staged and within expiry",
  "Fire watch briefed with alarm procedure",
  "Hot work sparks containment blankets in place",
];

const inputClass =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20";

export function HotWorkForm({ plants }: { plants: PlantOption[] }) {
  const router = useRouter();

  const [title, setTitle] = useState("");
  const [workDescription, setWorkDescription] = useState("");
  const [contractorTeam, setContractorTeam] = useState("");
  const [plantId, setPlantId] = useState("");
  const [areaId, setAreaId] = useState("");
  const [equipmentId, setEquipmentId] = useState("");

  const selectedPlant = plants.find((p) => p.id === plantId);
  const availableAreas = selectedPlant?.areas ?? [];
  const selectedArea = availableAreas.find((a) => a.id === areaId);
  const availableEquipment = selectedArea?.equipment ?? [];
  const [plannedStart, setPlannedStart] = useState("");
  const [plannedEnd, setPlannedEnd] = useState("");
  const [hazardsText, setHazardsText] = useState("");
  const [ppeText, setPpeText] = useState("");
  const [checklist, setChecklist] = useState(() =>
    DEFAULT_PRECAUTIONS.map((item) => ({ item, checked: false })),
  );

  // Hot Work specific fields
  const [hotWorkType, setHotWorkType] = useState<
    "welding" | "grinding" | "cutting" | "soldering"
  >("welding");
  const [fireWatchAssigned, setFireWatchAssigned] = useState("");
  const [fireExtinguisherType, setFireExtinguisherType] = useState("");
  const [combustiblesClearedRadiusM, setCombustiblesClearedRadiusM] =
    useState("10");
  const [lelPercent, setLelPercent] = useState("0");
  const [o2Percent, setO2Percent] = useState("20.9");
  const [gasTestedAt, setGasTestedAt] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/permits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "HOT_WORK",
          title,
          workDescription,
          contractorTeam,
          equipmentId,
          plannedStart: new Date(plannedStart).toISOString(),
          plannedEnd: new Date(plannedEnd).toISOString(),
          hazardsIdentified: hazardsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          ppeRequired: ppeText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          precautionsChecklist: checklist,
          typeData: {
            hotWorkType,
            fireWatchAssigned,
            fireExtinguisherType,
            combustiblesClearedRadiusM: Number(combustiblesClearedRadiusM),
            gasTest: {
              lelPercent: Number(lelPercent),
              o2Percent: Number(o2Percent),
              testedAt: new Date(gasTestedAt).toISOString(),
            },
          },
        }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Failed to create Hot Work permit.");
        return;
      }

      router.push("/permits");
      router.refresh();
    } catch {
      setError("Network error while saving permit. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-slate-900">
          Work & Location Details
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="hw-title"
              className="block text-sm font-medium text-slate-800"
            >
              Permit Title
            </label>
            <input
              id="hw-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Weld bracket onto condensate pipe rack"
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="hw-description"
              className="block text-sm font-medium text-slate-800"
            >
              Work Description
            </label>
            <textarea
              id="hw-description"
              rows={3}
              required
              value={workDescription}
              onChange={(e) => setWorkDescription(e.target.value)}
              placeholder="Exact task scope, tools, and boundaries."
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="hw-contractor"
              className="block text-sm font-medium text-slate-800"
            >
              Contractor / Team
            </label>
            <input
              id="hw-contractor"
              type="text"
              required
              value={contractorTeam}
              onChange={(e) => setContractorTeam(e.target.value)}
              placeholder="Apex Mechanical Contractors"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="hw-plant"
              className="block text-sm font-medium text-slate-800"
            >
              Plant
            </label>
            <select
              id="hw-plant"
              required
              value={plantId}
              onChange={(e) => {
                setPlantId(e.target.value);
                setAreaId("");
                setEquipmentId("");
              }}
              className={inputClass}
            >
              <option value="">Select plant</option>
              {plants.map((plant) => (
                <option key={plant.id} value={plant.id}>
                  {plant.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="hw-area"
              className="block text-sm font-medium text-slate-800"
            >
              Area
            </label>
            <select
              id="hw-area"
              required
              disabled={!plantId}
              value={areaId}
              onChange={(e) => {
                setAreaId(e.target.value);
                setEquipmentId("");
              }}
              className={`${inputClass} disabled:bg-slate-100 disabled:text-slate-500`}
            >
              <option value="">Select area</option>
              {availableAreas.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="hw-equipment"
              className="block text-sm font-medium text-slate-800"
            >
              Equipment
            </label>
            <select
              id="hw-equipment"
              required
              disabled={!areaId}
              value={equipmentId}
              onChange={(e) => setEquipmentId(e.target.value)}
              className={`${inputClass} disabled:bg-slate-100 disabled:text-slate-500`}
            >
              <option value="">Select equipment</option>
              {availableEquipment.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.tag} — {eq.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="hw-start"
              className="block text-sm font-medium text-slate-800"
            >
              Planned Start
            </label>
            <input
              id="hw-start"
              type="datetime-local"
              required
              value={plannedStart}
              onChange={(e) => setPlannedStart(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="hw-end"
              className="block text-sm font-medium text-slate-800"
            >
              Planned End
            </label>
            <input
              id="hw-end"
              type="datetime-local"
              required
              value={plannedEnd}
              onChange={(e) => setPlannedEnd(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>
        </div>
      </section>

      <section className="space-y-4 border-t border-slate-200 pt-6">
        <h3 className="text-base font-semibold text-slate-900">
          Hot Work Controls & Gas Test
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="hw-kind"
              className="block text-sm font-medium text-slate-800"
            >
              Type of Hot Work
            </label>
            <select
              id="hw-kind"
              value={hotWorkType}
              onChange={(e) =>
                setHotWorkType(
                  e.target.value as
                    | "welding"
                    | "grinding"
                    | "cutting"
                    | "soldering",
                )
              }
              className={inputClass}
            >
              <option value="welding">Welding</option>
              <option value="grinding">Grinding</option>
              <option value="cutting">Cutting</option>
              <option value="soldering">Soldering</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="hw-firewatch"
              className="block text-sm font-medium text-slate-800"
            >
              Fire Watch Assigned
            </label>
            <input
              id="hw-firewatch"
              type="text"
              required
              value={fireWatchAssigned}
              onChange={(e) => setFireWatchAssigned(e.target.value)}
              placeholder="Suresh Babu"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="hw-extinguisher"
              className="block text-sm font-medium text-slate-800"
            >
              Fire Extinguisher Type Present
            </label>
            <input
              id="hw-extinguisher"
              type="text"
              required
              value={fireExtinguisherType}
              onChange={(e) => setFireExtinguisherType(e.target.value)}
              placeholder="ABC Dry Powder 9kg"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="hw-radius"
              className="block text-sm font-medium text-slate-800"
            >
              Combustibles Cleared Radius (m)
            </label>
            <input
              id="hw-radius"
              type="number"
              min="0"
              max="100"
              step="0.5"
              required
              value={combustiblesClearedRadiusM}
              onChange={(e) => setCombustiblesClearedRadiusM(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="hw-lel"
              className="block text-sm font-medium text-slate-800"
            >
              Gas Test — LEL (%)
            </label>
            <input
              id="hw-lel"
              type="number"
              min="0"
              max="100"
              step="0.1"
              required
              value={lelPercent}
              onChange={(e) => setLelPercent(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="hw-o2"
              className="block text-sm font-medium text-slate-800"
            >
              Gas Test — O2 (%)
            </label>
            <input
              id="hw-o2"
              type="number"
              min="0"
              max="100"
              step="0.1"
              required
              value={o2Percent}
              onChange={(e) => setO2Percent(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="hw-gas-time"
              className="block text-sm font-medium text-slate-800"
            >
              Gas Test Time
            </label>
            <input
              id="hw-gas-time"
              type="datetime-local"
              required
              value={gasTestedAt}
              onChange={(e) => setGasTestedAt(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>
        </div>
      </section>

      <section className="space-y-4 border-t border-slate-200 pt-6">
        <h3 className="text-base font-semibold text-slate-900">
          Hazards, PPE & Precautions
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="hw-hazards"
              className="block text-sm font-medium text-slate-800"
            >
              Hazards Identified (comma-separated)
            </label>
            <input
              id="hw-hazards"
              type="text"
              value={hazardsText}
              onChange={(e) => setHazardsText(e.target.value)}
              placeholder="Open flame, Hot sparks, Flammable vapour"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="hw-ppe"
              className="block text-sm font-medium text-slate-800"
            >
              PPE Required (comma-separated)
            </label>
            <input
              id="hw-ppe"
              type="text"
              value={ppeText}
              onChange={(e) => setPpeText(e.target.value)}
              placeholder="Welding helmet, FR coveralls, Leather gloves"
              className={inputClass}
            />
          </div>
        </div>

        <fieldset className="space-y-2.5">
          <legend className="text-sm font-medium text-slate-800">
            Precautions Checklist
          </legend>
          {checklist.map((entry, idx) => (
            <label
              key={entry.item}
              className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 hover:bg-slate-100"
            >
              <input
                type="checkbox"
                checked={entry.checked}
                onChange={(e) => {
                  const next = [...checklist];
                  next[idx] = { ...entry, checked: e.target.checked };
                  setChecklist(next);
                }}
                className="h-4 w-4 rounded border-slate-300 accent-amber-600"
              />
              <span>{entry.item}</span>
            </label>
          ))}
        </fieldset>
      </section>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-6">
        <button
          type="button"
          onClick={() => router.push("/permits")}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? "Saving draft..." : "Save Hot Work Draft"}
        </button>
      </div>
    </form>
  );
}
