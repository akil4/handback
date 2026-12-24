"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ConflictBanner } from "@/components/ConflictBanner";
import type { PlantOption } from "@/lib/assets";
import type { PermitConflict } from "@/lib/conflict-utils";
import {
  buildTypeDataPayload,
  commonPermitSchema,
  createInitialTypeFormValues,
  extractFormValuesFromTypeData,
  formatFieldValue,
  getNestedValue,
  listPermitTypes,
  validateTypeData,
  type ChecklistItem,
  type DynamicFormValues,
  type PermitFieldDef,
  type PermitTypeDefinition,
} from "@/lib/permit-registry";

export interface InitialPermitDraft {
  id: string;
  permitNumber: string;
  status?: string;
  type: string;
  title: string;
  workDescription: string;
  contractorTeam: string;
  plantId: string;
  areaId: string;
  equipmentId: string;
  plannedStart: string;
  plannedEnd: string;
  plannedStartIso?: string;
  plannedEndIso?: string;
  hazardsIdentified: string[];
  ppeRequired: string[];
  precautionsChecklist: ChecklistItem[];
  typeData: Record<string, unknown>;
}

const STEPS = [
  { id: 0, label: "Type & Location" },
  { id: 1, label: "Safety Controls" },
  { id: 2, label: "Hazards & PPE" },
  { id: 3, label: "Review & Save" },
] as const;

const inputClass =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20 disabled:bg-slate-100 disabled:text-slate-500";

function parseCommaList(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function appendChip(current: string, chip: string): string {
  const items = parseCommaList(current);
  if (items.some((entry) => entry.toLowerCase() === chip.toLowerCase())) {
    return current;
  }
  return items.length > 0 ? `${items.join(", ")}, ${chip}` : chip;
}

function DynamicField({
  field,
  value,
  onChange,
}: {
  field: PermitFieldDef;
  value: string | boolean;
  onChange: (next: string | boolean) => void;
}) {
  const id = `field-${field.name.replaceAll(".", "-")}`;
  const colClass = field.colSpan === 2 ? "sm:col-span-2" : "";

  if (field.kind === "boolean") {
    return (
      <label
        htmlFor={id}
        className={`flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-800 hover:bg-slate-100 ${colClass}`}
      >
        <input
          id={id}
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 accent-amber-600"
        />
        <span className="font-medium">{field.label}</span>
      </label>
    );
  }

  const stringValue = typeof value === "string" ? value : "";

  return (
    <div className={colClass}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {field.label}
        {field.unit ? (
          <span className="ml-1 font-normal text-slate-500">
            ({field.unit})
          </span>
        ) : null}
      </label>

      {field.kind === "textarea" || field.kind === "string-list" ? (
        <textarea
          id={id}
          rows={field.rows ?? 2}
          required={field.required}
          value={stringValue}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          className={inputClass}
        />
      ) : field.kind === "select" ? (
        <select
          id={id}
          required={field.required}
          value={stringValue}
          onChange={(e) => onChange(e.target.value)}
          className={inputClass}
        >
          {(field.options ?? []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : field.kind === "number" ? (
        <input
          id={id}
          type="number"
          min={field.min}
          max={field.max}
          step={field.step}
          required={field.required}
          value={stringValue}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          className={`${inputClass} tabular-nums`}
        />
      ) : field.kind === "datetime" ? (
        <input
          id={id}
          type="datetime-local"
          required={field.required}
          value={stringValue}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} tabular-nums`}
        />
      ) : (
        <input
          id={id}
          type="text"
          required={field.required}
          value={stringValue}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          className={inputClass}
        />
      )}

      {field.helpText ? (
        <p className="mt-1 text-xs text-slate-500">{field.helpText}</p>
      ) : null}
    </div>
  );
}

function buildChecklistFromDef(def: PermitTypeDefinition): ChecklistItem[] {
  return def.defaultPrecautions.map((item) => ({ item, checked: false }));
}

export function DynamicPermitForm({
  plants,
  initialDraft,
}: {
  plants: PlantOption[];
  initialDraft?: InitialPermitDraft;
}) {
  const router = useRouter();
  const registeredTypes = useMemo(() => listPermitTypes(), []);
  const initialDef =
    (initialDraft
      ? registeredTypes.find((def) => def.type === initialDraft.type)
      : undefined) ?? registeredTypes[0];

  const [step, setStep] = useState(0);
  const [selectedType, setSelectedType] = useState(initialDef.type);

  // Common core fields
  const [title, setTitle] = useState(initialDraft?.title ?? "");
  const [workDescription, setWorkDescription] = useState(
    initialDraft?.workDescription ?? "",
  );
  const [contractorTeam, setContractorTeam] = useState(
    initialDraft?.contractorTeam ?? "",
  );
  const [plantId, setPlantId] = useState(initialDraft?.plantId ?? "");
  const [areaId, setAreaId] = useState(initialDraft?.areaId ?? "");
  const [equipmentId, setEquipmentId] = useState(
    initialDraft?.equipmentId ?? "",
  );
  const [plannedStart, setPlannedStart] = useState(
    initialDraft?.plannedStart ?? "",
  );
  const [plannedEnd, setPlannedEnd] = useState(initialDraft?.plannedEnd ?? "");

  // Dynamic type-specific fields
  const [typeValues, setTypeValues] = useState<DynamicFormValues>(() =>
    initialDraft
      ? extractFormValuesFromTypeData(initialDef, initialDraft.typeData)
      : createInitialTypeFormValues(initialDef),
  );

  // Hazards, PPE & checklist
  const [hazardsText, setHazardsText] = useState(
    initialDraft ? initialDraft.hazardsIdentified.join(", ") : "",
  );
  const [ppeText, setPpeText] = useState(
    initialDraft ? initialDraft.ppeRequired.join(", ") : "",
  );
  const [checklist, setChecklist] = useState<ChecklistItem[]>(() =>
    initialDraft && initialDraft.precautionsChecklist.length > 0
      ? initialDraft.precautionsChecklist
      : buildChecklistFromDef(initialDef),
  );
  const [customPrecaution, setCustomPrecaution] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [editReason, setEditReason] = useState("");
  const [previewConflicts, setPreviewConflicts] = useState<PermitConflict[]>(
    [],
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isPostSubmission = Boolean(
    initialDraft?.status && initialDraft.status !== "DRAFT",
  );

  const activeDef =
    registeredTypes.find((def) => def.type === selectedType) ?? initialDef;

  const selectedPlant = plants.find((p) => p.id === plantId);
  const availableAreas = selectedPlant?.areas ?? [];
  const selectedArea = availableAreas.find((a) => a.id === areaId);
  const availableEquipment = selectedArea?.equipment ?? [];
  const selectedEquipment = availableEquipment.find(
    (eq) => eq.id === equipmentId,
  );

  function handleSelectType(nextDef: PermitTypeDefinition) {
    if (initialDraft || nextDef.type === selectedType) {
      return;
    }
    setSelectedType(nextDef.type);
    setTypeValues(createInitialTypeFormValues(nextDef));
    setChecklist(buildChecklistFromDef(nextDef));
    setError(null);
  }

  function validateStep(currentStep: number): string | null {
    if (currentStep === 0) {
      const parsed = commonPermitSchema.safeParse({
        title,
        workDescription,
        contractorTeam,
        equipmentId,
        plannedStart: plannedStart ? new Date(plannedStart).toISOString() : "",
        plannedEnd: plannedEnd ? new Date(plannedEnd).toISOString() : "",
        hazardsIdentified: [],
        ppeRequired: [],
        precautionsChecklist: [],
      });
      if (!parsed.success) {
        return parsed.error.issues[0]?.message ?? "Complete all required fields.";
      }
      if (new Date(plannedEnd) <= new Date(plannedStart)) {
        return "Planned end time must be after planned start time.";
      }
      return null;
    }

    if (currentStep === 1) {
      const payload = buildTypeDataPayload(activeDef, typeValues);
      const result = validateTypeData(activeDef, payload);
      return result.success ? null : result.error;
    }

    return null;
  }

  async function handleNext() {
    const stepError = validateStep(step);
    if (stepError) {
      setError(stepError);
      return;
    }
    setError(null);
    const nextStep = Math.min(step + 1, STEPS.length - 1);
    setStep(nextStep);

    if (
      nextStep === 3 &&
      equipmentId &&
      plannedStart &&
      plannedEnd
    ) {
      try {
        const startIso = isPostSubmission
          ? (initialDraft?.plannedStartIso ??
            new Date(plannedStart).toISOString())
          : new Date(plannedStart).toISOString();
        const endIso = isPostSubmission
          ? (initialDraft?.plannedEndIso ?? new Date(plannedEnd).toISOString())
          : new Date(plannedEnd).toISOString();
        const params = new URLSearchParams({
          type: activeDef.type,
          equipmentId,
          plannedStart: startIso,
          plannedEnd: endIso,
        });
        if (initialDraft?.id) {
          params.set("excludeId", initialDraft.id);
        }
        const res = await fetch(`/api/permits/conflicts?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as { conflicts?: PermitConflict[] };
          setPreviewConflicts(data.conflicts ?? []);
        } else {
          setPreviewConflicts([]);
        }
      } catch {
        setPreviewConflicts([]);
      }
    }
  }

  function handleAddCustomPrecaution() {
    const trimmed = customPrecaution.trim();
    if (!trimmed) {
      return;
    }
    if (
      checklist.some((entry) => entry.item.toLowerCase() === trimmed.toLowerCase())
    ) {
      setCustomPrecaution("");
      return;
    }
    setChecklist((prev) => [...prev, { item: trimmed, checked: false }]);
    setCustomPrecaution("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const step0Error = validateStep(0);
    if (step0Error) {
      setStep(0);
      setError(step0Error);
      return;
    }

    const step1Error = validateStep(1);
    if (step1Error) {
      setStep(1);
      setError(step1Error);
      return;
    }

    if (isPostSubmission && editReason.trim().length < 3) {
      setError(
        "Provide a reason for editing a submitted permit (at least 3 characters).",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = initialDraft
        ? `/api/permits/${initialDraft.id}`
        : "/api/permits";
      const method = initialDraft ? "PATCH" : "POST";

      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: activeDef.type,
          title,
          workDescription,
          contractorTeam,
          equipmentId,
          plannedStart: isPostSubmission
            ? (initialDraft?.plannedStartIso ??
              new Date(plannedStart).toISOString())
            : new Date(plannedStart).toISOString(),
          plannedEnd: isPostSubmission
            ? (initialDraft?.plannedEndIso ??
              new Date(plannedEnd).toISOString())
            : new Date(plannedEnd).toISOString(),
          hazardsIdentified: parseCommaList(hazardsText),
          ppeRequired: parseCommaList(ppeText),
          precautionsChecklist: checklist,
          typeData: buildTypeDataPayload(activeDef, typeValues),
          ...(isPostSubmission ? { editReason: editReason.trim() } : {}),
        }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? `Failed to save ${activeDef.label} permit.`);
        return;
      }

      router.push(
        isPostSubmission && initialDraft
          ? `/permits/${initialDraft.id}`
          : "/permits",
      );
      router.refresh();
    } catch {
      setError("Network error while saving permit. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const reviewTypePayload = buildTypeDataPayload(activeDef, typeValues);

  return (
    <div className="space-y-6">
      <nav aria-label="Permit creation steps" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STEPS.map((item) => {
          const isCurrent = item.id === step;
          const isDone = item.id < step;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id <= step) {
                  setError(null);
                  setStep(item.id);
                }
              }}
              disabled={item.id > step}
              className={`rounded-lg border px-3.5 py-2.5 text-left text-xs font-medium transition ${
                isCurrent
                  ? "border-amber-600 bg-amber-50 text-slate-900"
                  : isDone
                    ? "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                    : "border-slate-200 bg-slate-50 text-slate-500"
              }`}
            >
              <span className="block font-semibold">
                {item.id + 1}. {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      <form
        onSubmit={handleSubmit}
        className="space-y-8 rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
      >
        {step === 0 ? (
          <div className="space-y-8">
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900">
                  Permit Type
                </h3>
                {initialDraft ? (
                  <span className="text-xs text-slate-600">
                    Locked for draft{" "}
                    <span className="font-mono font-medium">
                      {initialDraft.permitNumber}
                    </span>
                  </span>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {registeredTypes.map((def) => {
                  const isSelected = def.type === activeDef.type;
                  const isLockedOut = Boolean(initialDraft) && !isSelected;
                  return (
                    <button
                      key={def.type}
                      type="button"
                      disabled={isLockedOut}
                      onClick={() => handleSelectType(def)}
                      className={`rounded-xl border px-4 py-3.5 text-left transition ${
                        isSelected
                          ? "border-amber-600 bg-amber-50 text-slate-900"
                          : isLockedOut
                            ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400 opacity-60"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <span className="block text-sm font-semibold">
                        {def.label}
                      </span>
                      <span className="mt-1 block text-xs text-slate-600">
                        {def.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-4 border-t border-slate-200 pt-6">
              <h3 className="text-base font-semibold text-slate-900">
                Work & Location Details
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="permit-title"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Permit Title
                  </label>
                  <input
                    id="permit-title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Concise summary of the job"
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="permit-description"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Work Description
                  </label>
                  <textarea
                    id="permit-description"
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
                    htmlFor="permit-contractor"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Contractor / Team
                  </label>
                  <input
                    id="permit-contractor"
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
                    htmlFor="permit-plant"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Plant
                  </label>
                  <select
                    id="permit-plant"
                    required
                    disabled={isPostSubmission}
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
                    htmlFor="permit-area"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Area
                  </label>
                  <select
                    id="permit-area"
                    required
                    disabled={isPostSubmission || !plantId}
                    value={areaId}
                    onChange={(e) => {
                      setAreaId(e.target.value);
                      setEquipmentId("");
                    }}
                    className={inputClass}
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
                    htmlFor="permit-equipment"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Equipment
                  </label>
                  <select
                    id="permit-equipment"
                    required
                    disabled={isPostSubmission || !areaId}
                    value={equipmentId}
                    onChange={(e) => setEquipmentId(e.target.value)}
                    className={inputClass}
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
                    htmlFor="permit-start"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Planned Start
                  </label>
                  <input
                    id="permit-start"
                    type="datetime-local"
                    required
                    disabled={isPostSubmission}
                    value={plannedStart}
                    onChange={(e) => setPlannedStart(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="permit-end"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Planned End
                  </label>
                  <input
                    id="permit-end"
                    type="datetime-local"
                    required
                    disabled={isPostSubmission}
                    value={plannedEnd}
                    onChange={(e) => setPlannedEnd(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
                {isPostSubmission ? (
                  <p className="text-xs text-slate-500 sm:col-span-2">
                    Equipment location and planned validity window are locked
                    after submission to preserve area scope and audit integrity.
                  </p>
                ) : null}
              </div>
            </section>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {activeDef.label} Controls
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  {activeDef.description}
                </p>
              </div>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                {activeDef.riskTag}
              </span>
            </div>

            {activeDef.sections.map((section, idx) => (
              <section
                key={section.id}
                className={`space-y-4 ${idx > 0 ? "border-t border-slate-200 pt-6" : ""}`}
              >
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    {section.title}
                  </h4>
                  {section.description ? (
                    <p className="mt-0.5 text-xs text-slate-600">
                      {section.description}
                    </p>
                  ) : null}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {section.fields.map((field) => (
                    <DynamicField
                      key={field.name}
                      field={field}
                      value={typeValues[field.name] ?? ""}
                      onChange={(nextValue) =>
                        setTypeValues((prev) => ({
                          ...prev,
                          [field.name]: nextValue,
                        }))
                      }
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-6">
            <h3 className="text-base font-semibold text-slate-900">
              Hazards, PPE & Precautions
            </h3>

            <div className="space-y-2">
              <label
                htmlFor="permit-hazards"
                className="block text-sm font-medium text-slate-800"
              >
                Hazards Identified (comma-separated)
              </label>
              <input
                id="permit-hazards"
                type="text"
                value={hazardsText}
                onChange={(e) => setHazardsText(e.target.value)}
                placeholder="List hazards relevant to this job"
                className={inputClass}
              />
              <div className="flex flex-wrap gap-1.5">
                {activeDef.defaultHazards.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      setHazardsText((prev) => appendChip(prev, chip))
                    }
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:border-amber-500 hover:bg-amber-50"
                  >
                    + {chip}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="permit-ppe"
                className="block text-sm font-medium text-slate-800"
              >
                PPE Required (comma-separated)
              </label>
              <input
                id="permit-ppe"
                type="text"
                value={ppeText}
                onChange={(e) => setPpeText(e.target.value)}
                placeholder="List mandatory PPE items"
                className={inputClass}
              />
              <div className="flex flex-wrap gap-1.5">
                {activeDef.defaultPpe.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setPpeText((prev) => appendChip(prev, chip))}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:border-amber-500 hover:bg-amber-50"
                  >
                    + {chip}
                  </button>
                ))}
              </div>
            </div>

            <fieldset className="space-y-2.5 border-t border-slate-200 pt-5">
              <legend className="text-sm font-medium text-slate-800">
                Precautions Checklist
              </legend>
              {checklist.map((entry, idx) => (
                <div
                  key={entry.item}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                >
                  <label className="flex flex-1 cursor-pointer items-center gap-3 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      checked={entry.checked}
                      onChange={(e) => {
                        setChecklist((prev) =>
                          prev.map((item, itemIdx) =>
                            itemIdx === idx
                              ? { ...item, checked: e.target.checked }
                              : item,
                          ),
                        );
                      }}
                      className="h-4 w-4 rounded border-slate-300 accent-amber-600"
                    />
                    <span>{entry.item}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setChecklist((prev) =>
                        prev.filter((_, itemIdx) => itemIdx !== idx),
                      )
                    }
                    className="text-xs font-medium text-slate-500 hover:text-red-700"
                  >
                    Remove
                  </button>
                </div>
              ))}

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  aria-label="Add custom precaution"
                  value={customPrecaution}
                  onChange={(e) => setCustomPrecaution(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCustomPrecaution();
                    }
                  }}
                  placeholder="Add another precaution..."
                  className="block flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                />
                <button
                  type="button"
                  onClick={handleAddCustomPrecaution}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Add
                </button>
              </div>
            </fieldset>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-6">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {isPostSubmission
                  ? "Review Changes & Record Reason"
                  : "Review Draft Before Saving"}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                {isPostSubmission ? (
                  <>
                    Every changed field on{" "}
                    <span className="font-mono font-semibold">
                      {initialDraft?.permitNumber}
                    </span>{" "}
                    will be appended as an immutable audit log entry showing the
                    old value, new value, and your reason.
                  </>
                ) : (
                  <>
                    This permit will be saved in{" "}
                    <span className="font-semibold">DRAFT</span> status. You can
                    submit it for approval once all controls are verified.
                  </>
                )}
              </p>
            </div>

            <ConflictBanner
              conflicts={previewConflicts}
              heading="Potential conflict with another permit in this area"
            />

            <dl className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">Type</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {activeDef.label}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Title</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{title}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Location</dt>
                <dd className="mt-0.5 text-slate-900">
                  {selectedPlant?.name ?? "—"} → {selectedArea?.name ?? "—"} →{" "}
                  <span className="font-mono text-xs">
                    {selectedEquipment?.tag ?? "—"}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Contractor / Team
                </dt>
                <dd className="mt-0.5 text-slate-900">{contractorTeam}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Planned Window
                </dt>
                <dd className="mt-0.5 text-xs text-slate-900 tabular-nums">
                  {plannedStart.replace("T", " ")} →{" "}
                  {plannedEnd.replace("T", " ")}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">
                  Work Description
                </dt>
                <dd className="mt-0.5 text-slate-800">{workDescription}</dd>
              </div>
            </dl>

            {activeDef.sections.map((section) => (
              <div key={section.id} className="space-y-2 border-t border-slate-200 pt-4">
                <h4 className="text-sm font-semibold text-slate-900">
                  {section.title}
                </h4>
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  {section.fields.map((field) => (
                    <div key={field.name}>
                      <dt className="text-xs font-medium text-slate-500">
                        {field.label}
                      </dt>
                      <dd className="mt-0.5 text-slate-900 tabular-nums">
                        {formatFieldValue(
                          field,
                          getNestedValue(reviewTypePayload, field.name),
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}

            <div className="grid gap-4 border-t border-slate-200 pt-4 text-sm sm:grid-cols-2">
              <div>
                <h4 className="text-xs font-medium text-slate-500">Hazards</h4>
                <p className="mt-1 text-slate-900">
                  {parseCommaList(hazardsText).join(", ") || "None listed"}
                </p>
              </div>
              <div>
                <h4 className="text-xs font-medium text-slate-500">PPE</h4>
                <p className="mt-1 text-slate-900">
                  {parseCommaList(ppeText).join(", ") || "None listed"}
                </p>
              </div>
              <div className="sm:col-span-2">
                <h4 className="text-xs font-medium text-slate-500">
                  Precautions ({checklist.filter((c) => c.checked).length}/
                  {checklist.length} checked)
                </h4>
                <ul className="mt-1 space-y-1 text-xs text-slate-700">
                  {checklist.map((entry) => (
                    <li key={entry.item}>
                      {entry.checked ? "[✓]" : "[ ]"} {entry.item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {isPostSubmission ? (
              <div className="border-t border-slate-200 pt-5">
                <label
                  htmlFor="edit-reason"
                  className="block text-sm font-medium text-slate-800"
                >
                  Reason for Edit (required)
                </label>
                <textarea
                  id="edit-reason"
                  required
                  rows={2}
                  minLength={3}
                  maxLength={500}
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g., Updated fire watch assignment for afternoon shift change..."
                  className={inputClass}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-6">
          <button
            type="button"
            onClick={() => {
              if (step === 0) {
                router.push("/permits");
              } else {
                setError(null);
                setStep((prev) => prev - 1);
              }
            }}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            {step === 0 ? "Cancel" : "Back"}
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={handleNext}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              Next: {STEPS[step + 1].label}
            </button>
          ) : (
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting
                ? isPostSubmission
                  ? "Saving changes..."
                  : "Saving draft..."
                : initialDraft
                  ? isPostSubmission
                    ? "Save Changes & Log Audit"
                    : "Update Draft"
                  : `Save ${activeDef.shortLabel} Draft`}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
