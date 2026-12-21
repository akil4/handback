"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { PlantOption } from "@/lib/assets";

const DEFAULT_PRECAUTIONS = [
  "Energy and line isolations verified and blinded",
  "Continuous forced ventilation running",
  "Rescue tripod and harness staged outside manway",
  "Communication check completed with standby attendant",
];

const inputClass =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20";

export function ConfinedSpaceForm({ plants }: { plants: PlantOption[] }) {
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

  // Confined Space specific fields
  const [spaceId, setSpaceId] = useState("");
  const [entryPoint, setEntryPoint] = useState("");
  const [o2Percent, setO2Percent] = useState("20.9");
  const [lelPercent, setLelPercent] = useState("0");
  const [h2sPpm, setH2sPpm] = useState("0");
  const [coPpm, setCoPpm] = useState("0");
  const [atmTestedAt, setAtmTestedAt] = useState("");
  const [standbyAttendantName, setStandbyAttendantName] = useState("");
  const [rescuePlan, setRescuePlan] = useState("");
  const [ventilationMethod, setVentilationMethod] = useState("");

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
          type: "CONFINED_SPACE",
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
            spaceId,
            entryPoint,
            atmosphericTest: {
              o2Percent: Number(o2Percent),
              lelPercent: Number(lelPercent),
              h2sPpm: Number(h2sPpm),
              coPpm: Number(coPpm),
              testedAt: new Date(atmTestedAt).toISOString(),
            },
            standbyAttendantName,
            rescuePlan,
            ventilationMethod,
          },
        }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Failed to create Confined Space permit.");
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
              htmlFor="cs-title"
              className="block text-sm font-medium text-slate-800"
            >
              Permit Title
            </label>
            <input
              id="cs-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Internal inspection of Storage Tank T-204"
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="cs-description"
              className="block text-sm font-medium text-slate-800"
            >
              Work Description
            </label>
            <textarea
              id="cs-description"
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
              htmlFor="cs-contractor"
              className="block text-sm font-medium text-slate-800"
            >
              Contractor / Team
            </label>
            <input
              id="cs-contractor"
              type="text"
              required
              value={contractorTeam}
              onChange={(e) => setContractorTeam(e.target.value)}
              placeholder="SouthTech Inspection Crew"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="cs-plant"
              className="block text-sm font-medium text-slate-800"
            >
              Plant
            </label>
            <select
              id="cs-plant"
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
              htmlFor="cs-area"
              className="block text-sm font-medium text-slate-800"
            >
              Area
            </label>
            <select
              id="cs-area"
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
              htmlFor="cs-equipment"
              className="block text-sm font-medium text-slate-800"
            >
              Equipment
            </label>
            <select
              id="cs-equipment"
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
              htmlFor="cs-start"
              className="block text-sm font-medium text-slate-800"
            >
              Planned Start
            </label>
            <input
              id="cs-start"
              type="datetime-local"
              required
              value={plannedStart}
              onChange={(e) => setPlannedStart(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="cs-end"
              className="block text-sm font-medium text-slate-800"
            >
              Planned End
            </label>
            <input
              id="cs-end"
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
          Confined Space Controls & Atmosphere Test
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="cs-space-id"
              className="block text-sm font-medium text-slate-800"
            >
              Space ID
            </label>
            <input
              id="cs-space-id"
              type="text"
              required
              value={spaceId}
              onChange={(e) => setSpaceId(e.target.value)}
              placeholder="CS-T204"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="cs-entry-point"
              className="block text-sm font-medium text-slate-800"
            >
              Entry Point
            </label>
            <input
              id="cs-entry-point"
              type="text"
              required
              value={entryPoint}
              onChange={(e) => setEntryPoint(e.target.value)}
              placeholder="North Manway M1"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="cs-o2"
              className="block text-sm font-medium text-slate-800"
            >
              O2 (%)
            </label>
            <input
              id="cs-o2"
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

          <div>
            <label
              htmlFor="cs-lel"
              className="block text-sm font-medium text-slate-800"
            >
              LEL (%)
            </label>
            <input
              id="cs-lel"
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
              htmlFor="cs-h2s"
              className="block text-sm font-medium text-slate-800"
            >
              H2S (ppm)
            </label>
            <input
              id="cs-h2s"
              type="number"
              min="0"
              max="1000"
              step="1"
              required
              value={h2sPpm}
              onChange={(e) => setH2sPpm(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="cs-co"
              className="block text-sm font-medium text-slate-800"
            >
              CO (ppm)
            </label>
            <input
              id="cs-co"
              type="number"
              min="0"
              max="5000"
              step="1"
              required
              value={coPpm}
              onChange={(e) => setCoPpm(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="cs-atm-time"
              className="block text-sm font-medium text-slate-800"
            >
              Atmospheric Test Time
            </label>
            <input
              id="cs-atm-time"
              type="datetime-local"
              required
              value={atmTestedAt}
              onChange={(e) => setAtmTestedAt(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="cs-attendant"
              className="block text-sm font-medium text-slate-800"
            >
              Standby Attendant Name
            </label>
            <input
              id="cs-attendant"
              type="text"
              required
              value={standbyAttendantName}
              onChange={(e) => setStandbyAttendantName(e.target.value)}
              placeholder="Karthik Raja"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="cs-ventilation"
              className="block text-sm font-medium text-slate-800"
            >
              Ventilation Method
            </label>
            <input
              id="cs-ventilation"
              type="text"
              required
              value={ventilationMethod}
              onChange={(e) => setVentilationMethod(e.target.value)}
              placeholder="Forced-air blower (2000 CFM)"
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="cs-rescue"
              className="block text-sm font-medium text-slate-800"
            >
              Rescue Plan
            </label>
            <textarea
              id="cs-rescue"
              rows={2}
              required
              value={rescuePlan}
              onChange={(e) => setRescuePlan(e.target.value)}
              placeholder="Tripod winch retrieval with plant ERT on standby."
              className={inputClass}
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
              htmlFor="cs-hazards"
              className="block text-sm font-medium text-slate-800"
            >
              Hazards Identified (comma-separated)
            </label>
            <input
              id="cs-hazards"
              type="text"
              value={hazardsText}
              onChange={(e) => setHazardsText(e.target.value)}
              placeholder="Oxygen deficiency, Toxic vapour, Limited egress"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="cs-ppe"
              className="block text-sm font-medium text-slate-800"
            >
              PPE Required (comma-separated)
            </label>
            <input
              id="cs-ppe"
              type="text"
              value={ppeText}
              onChange={(e) => setPpeText(e.target.value)}
              placeholder="Full-body harness, Multi-gas detector, SCBA standby"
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
          {isSubmitting ? "Saving draft..." : "Save Confined Space Draft"}
        </button>
      </div>
    </form>
  );
}
