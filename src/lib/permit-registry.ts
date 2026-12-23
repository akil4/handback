import { z } from "zod";

export const checklistItemSchema = z.object({
  item: z.string().trim().min(1, "Checklist item cannot be empty."),
  checked: z.boolean(),
});

export type ChecklistItem = z.infer<typeof checklistItemSchema>;

export const commonPermitSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters."),
  workDescription: z
    .string()
    .trim()
    .min(5, "Describe the work to be performed."),
  contractorTeam: z
    .string()
    .trim()
    .min(2, "Enter the contractor or team performing the work."),
  equipmentId: z.string().trim().min(1, "Select the equipment item."),
  plannedStart: z
    .string()
    .datetime({ offset: true, message: "Invalid planned start time." }),
  plannedEnd: z
    .string()
    .datetime({ offset: true, message: "Invalid planned end time." }),
  hazardsIdentified: z.array(z.string().trim().min(1)).default([]),
  ppeRequired: z.array(z.string().trim().min(1)).default([]),
  precautionsChecklist: z.array(checklistItemSchema).default([]),
});

export type PermitFieldKind =
  | "text"
  | "textarea"
  | "number"
  | "select"
  | "boolean"
  | "datetime"
  | "string-list";

export interface PermitSelectOption {
  value: string;
  label: string;
}

export interface PermitFieldDef {
  /** Dot-path inside `typeData`, e.g. `"gasTest.lelPercent"` or `"spaceId"`. */
  name: string;
  label: string;
  kind: PermitFieldKind;
  required?: boolean;
  placeholder?: string;
  helpText?: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  rows?: number;
  defaultValue?: string | boolean;
  options?: readonly PermitSelectOption[];
  colSpan?: 1 | 2;
}

export interface PermitSectionDef {
  id: string;
  title: string;
  description?: string;
  fields: readonly PermitFieldDef[];
}

export interface PermitTypeDefinition<
  TType extends string = string,
  TSchema extends z.ZodType = z.ZodType,
> {
  type: TType;
  label: string;
  shortLabel: string;
  description: string;
  riskTag: string;
  defaultHazards: readonly string[];
  defaultPpe: readonly string[];
  defaultPrecautions: readonly string[];
  sections: readonly PermitSectionDef[];
  schema: TSchema;
  /** Optional server-side initializer applied after validation. */
  prepareTypeData?: (parsed: Record<string, unknown>) => Record<string, unknown>;
}

export type PermitTypeRegistry = ReadonlyMap<string, PermitTypeDefinition>;

export function createPermitRegistry(
  definitions: readonly PermitTypeDefinition[],
): Map<string, PermitTypeDefinition> {
  const registry = new Map<string, PermitTypeDefinition>();
  for (const def of definitions) {
    registerPermitType(registry, def);
  }
  return registry;
}

export function registerPermitType(
  registry: Map<string, PermitTypeDefinition>,
  definition: PermitTypeDefinition,
): Map<string, PermitTypeDefinition> {
  if (registry.has(definition.type)) {
    throw new Error(`Permit type "${definition.type}" is already registered.`);
  }
  registry.set(definition.type, definition);
  return registry;
}

export const hotWorkDefinition: PermitTypeDefinition = {
  type: "HOT_WORK",
  label: "Hot Work",
  shortLabel: "Hot Work",
  description: "Welding, grinding, cutting, or soldering near plant hazards.",
  riskTag: "Open Flame / Sparks",
  defaultHazards: ["Open flame", "Hot sparks", "Flammable vapour"],
  defaultPpe: ["Welding helmet", "FR coveralls", "Leather gloves"],
  defaultPrecautions: [
    "Combustibles cleared within 10 metres",
    "Fire extinguisher staged and within expiry",
    "Fire watch briefed with alarm procedure",
    "Spark containment blankets in place",
  ],
  sections: [
    {
      id: "hot-work-controls",
      title: "Hot Work Controls",
      description: "Ignition source control, fire watch, and area clearance.",
      fields: [
        {
          name: "hotWorkType",
          label: "Type of Hot Work",
          kind: "select",
          required: true,
          defaultValue: "welding",
          options: [
            { value: "welding", label: "Welding" },
            { value: "grinding", label: "Grinding" },
            { value: "cutting", label: "Cutting" },
            { value: "soldering", label: "Soldering" },
          ],
        },
        {
          name: "fireWatchAssigned",
          label: "Fire Watch Assigned",
          kind: "text",
          required: true,
          placeholder: "Suresh Babu",
        },
        {
          name: "fireExtinguisherType",
          label: "Fire Extinguisher Type Present",
          kind: "text",
          required: true,
          placeholder: "ABC Dry Powder 9kg",
        },
        {
          name: "combustiblesClearedRadiusM",
          label: "Combustibles Cleared Radius",
          kind: "number",
          required: true,
          unit: "m",
          min: 0,
          max: 100,
          step: 0.5,
          defaultValue: "10",
        },
      ],
    },
    {
      id: "hot-work-gas-test",
      title: "Pre-Work Gas Test",
      description: "Atmosphere check before any ignition source is introduced.",
      fields: [
        {
          name: "gasTest.lelPercent",
          label: "LEL",
          kind: "number",
          required: true,
          unit: "%",
          min: 0,
          max: 100,
          step: 0.1,
          defaultValue: "0",
        },
        {
          name: "gasTest.o2Percent",
          label: "Oxygen (O₂)",
          kind: "number",
          required: true,
          unit: "%",
          min: 0,
          max: 100,
          step: 0.1,
          defaultValue: "20.9",
        },
        {
          name: "gasTest.testedAt",
          label: "Gas Test Time",
          kind: "datetime",
          required: true,
          colSpan: 2,
        },
      ],
    },
  ],
  schema: z.object({
    hotWorkType: z.enum(["welding", "grinding", "cutting", "soldering"]),
    fireWatchAssigned: z.string().trim().min(2, "Assign a fire watch person."),
    fireExtinguisherType: z
      .string()
      .trim()
      .min(2, "Specify the fire extinguisher type present."),
    combustiblesClearedRadiusM: z.coerce
      .number()
      .finite()
      .min(0, "Radius cannot be negative.")
      .max(100, "Radius must be realistic (<= 100m)."),
    gasTest: z.object({
      lelPercent: z.coerce.number().finite().min(0).max(100),
      o2Percent: z.coerce.number().finite().min(0).max(100),
      testedAt: z
        .string()
        .datetime({ offset: true, message: "Invalid gas test time." }),
    }),
  }),
};

export const confinedSpaceDefinition: PermitTypeDefinition = {
  type: "CONFINED_SPACE",
  label: "Confined Space Entry",
  shortLabel: "Confined Space",
  description: "Entry into tanks, vessels, pits, or enclosed structures.",
  riskTag: "Atmospheric Hazard",
  defaultHazards: ["Oxygen deficiency", "Toxic vapour", "Limited egress"],
  defaultPpe: ["Full-body harness", "Multi-gas detector", "SCBA standby"],
  defaultPrecautions: [
    "Energy and line isolations verified and blinded",
    "Continuous forced ventilation running",
    "Rescue tripod and harness staged outside manway",
    "Communication check completed with standby attendant",
  ],
  sections: [
    {
      id: "confined-space-controls",
      title: "Space & Rescue Controls",
      description: "Entry point, standby attendant, ventilation, and rescue.",
      fields: [
        {
          name: "spaceId",
          label: "Space ID",
          kind: "text",
          required: true,
          placeholder: "CS-T204",
        },
        {
          name: "entryPoint",
          label: "Entry Point",
          kind: "text",
          required: true,
          placeholder: "North Manway M1",
        },
        {
          name: "standbyAttendantName",
          label: "Standby Attendant Name",
          kind: "text",
          required: true,
          placeholder: "Karthik Raja",
        },
        {
          name: "ventilationMethod",
          label: "Ventilation Method",
          kind: "text",
          required: true,
          placeholder: "Forced-air blower (2000 CFM)",
        },
        {
          name: "rescuePlan",
          label: "Rescue Plan",
          kind: "textarea",
          required: true,
          rows: 2,
          colSpan: 2,
          placeholder: "Tripod winch retrieval with plant ERT on standby.",
        },
      ],
    },
    {
      id: "confined-space-gas-test",
      title: "4-Gas Atmospheric Test",
      description: "Verify safe oxygen, flammable, and toxic gas levels.",
      fields: [
        {
          name: "atmosphericTest.o2Percent",
          label: "Oxygen (O₂)",
          kind: "number",
          required: true,
          unit: "%",
          min: 0,
          max: 100,
          step: 0.1,
          defaultValue: "20.9",
        },
        {
          name: "atmosphericTest.lelPercent",
          label: "LEL",
          kind: "number",
          required: true,
          unit: "%",
          min: 0,
          max: 100,
          step: 0.1,
          defaultValue: "0",
        },
        {
          name: "atmosphericTest.h2sPpm",
          label: "H₂S",
          kind: "number",
          required: true,
          unit: "ppm",
          min: 0,
          max: 1000,
          step: 1,
          defaultValue: "0",
        },
        {
          name: "atmosphericTest.coPpm",
          label: "CO",
          kind: "number",
          required: true,
          unit: "ppm",
          min: 0,
          max: 5000,
          step: 1,
          defaultValue: "0",
        },
        {
          name: "atmosphericTest.testedAt",
          label: "Atmospheric Test Time",
          kind: "datetime",
          required: true,
          colSpan: 2,
        },
      ],
    },
  ],
  schema: z.object({
    spaceId: z.string().trim().min(2, "Space ID is required."),
    entryPoint: z.string().trim().min(2, "Entry point is required."),
    atmosphericTest: z.object({
      o2Percent: z.coerce.number().finite().min(0).max(100),
      lelPercent: z.coerce.number().finite().min(0).max(100),
      h2sPpm: z.coerce.number().finite().min(0).max(1000),
      coPpm: z.coerce.number().finite().min(0).max(5000),
      testedAt: z
        .string()
        .datetime({ offset: true, message: "Invalid atmospheric test time." }),
    }),
    standbyAttendantName: z
      .string()
      .trim()
      .min(2, "Standby attendant name is required."),
    rescuePlan: z.string().trim().min(5, "Describe the rescue plan."),
    ventilationMethod: z
      .string()
      .trim()
      .min(2, "Specify the ventilation method."),
  }),
  prepareTypeData: (parsed) => ({
    ...parsed,
    entryExitLog: Array.isArray(parsed.entryExitLog) ? parsed.entryExitLog : [],
  }),
};

export const workingAtHeightDefinition: PermitTypeDefinition = {
  type: "WORKING_AT_HEIGHT",
  label: "Working at Height",
  shortLabel: "Work at Height",
  description: "Tasks performed at elevation using scaffolds, ladders, MEWP, or rope access.",
  riskTag: "Fall Hazard",
  defaultHazards: [
    "Fall from elevation",
    "Falling objects",
    "Unstable work platform",
  ],
  defaultPpe: [
    "Full-body harness",
    "Double-lanyard with shock absorber",
    "Chin-strap safety helmet",
  ],
  defaultPrecautions: [
    "Lower work zone barricaded and warning signs posted",
    "Anchor point load-rated and visually inspected",
    "Scaffolding tagged green and guardrails intact",
    "Tools tethered to prevent dropped objects",
  ],
  sections: [
    {
      id: "height-controls",
      title: "Elevation & Access Controls",
      description: "Work height, access equipment, fall arrest, and drop-zone protection.",
      fields: [
        {
          name: "heightM",
          label: "Working Height",
          kind: "number",
          required: true,
          unit: "m",
          min: 0.5,
          max: 200,
          step: 0.5,
          placeholder: "6.5",
        },
        {
          name: "accessMethod",
          label: "Access Method",
          kind: "select",
          required: true,
          defaultValue: "scaffold",
          options: [
            { value: "scaffold", label: "Scaffold" },
            { value: "ladder", label: "Ladder" },
            { value: "mewp", label: "MEWP (Aerial Lift)" },
            { value: "rope", label: "Rope Access" },
          ],
        },
        {
          name: "fallArrestEquipment",
          label: "Fall Arrest Equipment",
          kind: "textarea",
          required: true,
          rows: 2,
          colSpan: 2,
          placeholder: "EN 361 full-body harness with twin energy-absorbing lanyard",
        },
        {
          name: "anchorPointChecked",
          label: "Anchor point inspected and certified for fall arrest",
          kind: "boolean",
          defaultValue: false,
        },
        {
          name: "barricadingBelow",
          label: "Barricading and drop-zone signage placed below",
          kind: "boolean",
          defaultValue: false,
        },
      ],
    },
  ],
  schema: z.object({
    heightM: z.coerce
      .number()
      .finite()
      .min(0.5, "Height must be at least 0.5 metres.")
      .max(200, "Height must be realistic (<= 200m)."),
    accessMethod: z.enum(["scaffold", "ladder", "mewp", "rope"]),
    fallArrestEquipment: z
      .string()
      .trim()
      .min(3, "Specify the fall arrest equipment."),
    anchorPointChecked: z.boolean(),
    barricadingBelow: z.boolean(),
  }),
};

export const lotoDefinition: PermitTypeDefinition = {
  type: "LOTO",
  label: "Electrical / Isolation (LOTO)",
  shortLabel: "Electrical / LOTO",
  description: "Lockout/Tagout isolation, earthing, and zero-energy verification.",
  riskTag: "Arc Flash / Shock",
  defaultHazards: [
    "High voltage shock",
    "Arc flash",
    "Unexpected re-energization",
  ],
  defaultPpe: [
    "Insulated electrical gloves",
    "Arc-flash face shield",
    "Dielectric safety boots",
  ],
  defaultPrecautions: [
    "Upstream breaker racked out and locked",
    "Danger tags affixed at every isolation point",
    "Zero-energy state verified with calibrated tester",
    "Temporary protective earthing applied where required",
  ],
  sections: [
    {
      id: "loto-controls",
      title: "Isolation & Zero-Energy Verification",
      description: "Equipment identity, isolation points, locks, tags, and dead-test sign-off.",
      fields: [
        {
          name: "equipmentTag",
          label: "Equipment Tag",
          kind: "text",
          required: true,
          placeholder: "SUB-SWG-11",
        },
        {
          name: "voltageLevel",
          label: "Voltage Level",
          kind: "select",
          required: true,
          defaultValue: "415V AC (LV)",
          options: [
            { value: "230V AC (LV)", label: "230V AC (LV)" },
            { value: "415V AC (LV)", label: "415V AC (LV)" },
            { value: "3.3kV (MV)", label: "3.3kV (MV)" },
            { value: "11kV (HV)", label: "11kV (HV)" },
            { value: "33kV (HV)", label: "33kV (HV)" },
            { value: "DC Control", label: "DC Control" },
          ],
        },
        {
          name: "isolationPoints",
          label: "Isolation Points List",
          kind: "string-list",
          required: true,
          colSpan: 2,
          placeholder: "MCC-2 Feeder B1, Local Isolator S11, Control Fuse F4",
          helpText: "Separate each isolation point with a comma or new line.",
        },
        {
          name: "lockNumbers",
          label: "Lock Numbers",
          kind: "string-list",
          required: true,
          placeholder: "LOTO-101, LOTO-102",
          helpText: "Separate lock IDs with commas or new lines.",
        },
        {
          name: "tagNumbers",
          label: "Tag Numbers",
          kind: "string-list",
          required: true,
          placeholder: "TAG-401, TAG-402",
          helpText: "Separate danger tag IDs with commas or new lines.",
        },
        {
          name: "testedDeadBy",
          label: "Tested Dead By",
          kind: "text",
          required: true,
          placeholder: "Authorized Electrical Engineer name",
        },
        {
          name: "earthingApplied",
          label: "Temporary protective earthing applied",
          kind: "boolean",
          defaultValue: false,
        },
      ],
    },
  ],
  schema: z.object({
    equipmentTag: z.string().trim().min(2, "Equipment tag is required."),
    voltageLevel: z.string().trim().min(2, "Voltage level is required."),
    isolationPoints: z
      .array(z.string().trim().min(1))
      .min(1, "List at least one isolation point."),
    lockNumbers: z
      .array(z.string().trim().min(1))
      .min(1, "Enter at least one lock number."),
    tagNumbers: z
      .array(z.string().trim().min(1))
      .min(1, "Enter at least one tag number."),
    earthingApplied: z.boolean(),
    testedDeadBy: z
      .string()
      .trim()
      .min(2, "Specify who verified the circuit dead."),
  }),
};

export const PERMIT_TYPE_REGISTRY: PermitTypeRegistry = createPermitRegistry([
  hotWorkDefinition,
  confinedSpaceDefinition,
  workingAtHeightDefinition,
  lotoDefinition,
]);

export function getPermitTypeDefinition(
  type: string,
  registry: PermitTypeRegistry = PERMIT_TYPE_REGISTRY,
): PermitTypeDefinition | undefined {
  return registry.get(type);
}

export function listPermitTypes(
  registry: PermitTypeRegistry = PERMIT_TYPE_REGISTRY,
): PermitTypeDefinition[] {
  return Array.from(registry.values());
}

export function getPermitTypeLabel(
  type: string,
  registry: PermitTypeRegistry = PERMIT_TYPE_REGISTRY,
): string {
  const def = registry.get(type);
  if (def) {
    return def.shortLabel;
  }
  return type
    .toLowerCase()
    .split("_")
    .map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : ""))
    .join(" ");
}

export type DynamicFormValues = Record<string, string | boolean>;

export function createInitialTypeFormValues(
  definition: PermitTypeDefinition,
): DynamicFormValues {
  const values: DynamicFormValues = {};
  for (const section of definition.sections) {
    for (const field of section.fields) {
      if (field.kind === "boolean") {
        values[field.name] =
          typeof field.defaultValue === "boolean" ? field.defaultValue : false;
      } else {
        values[field.name] =
          typeof field.defaultValue === "string" ? field.defaultValue : "";
      }
    }
  }
  return values;
}

export function isoToDateTimeLocal(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }
  const offset = parsed.getTimezoneOffset() * 60000;
  return new Date(parsed.getTime() - offset).toISOString().slice(0, 16);
}

export function extractFormValuesFromTypeData(
  definition: PermitTypeDefinition,
  typeData: Record<string, unknown>,
): DynamicFormValues {
  const values = createInitialTypeFormValues(definition);
  for (const section of definition.sections) {
    for (const field of section.fields) {
      const raw = getNestedValue(typeData, field.name);
      if (raw === undefined || raw === null) {
        continue;
      }
      if (field.kind === "boolean") {
        values[field.name] = Boolean(raw);
      } else if (field.kind === "string-list") {
        values[field.name] = Array.isArray(raw) ? raw.join(", ") : String(raw);
      } else if (field.kind === "datetime" && typeof raw === "string") {
        values[field.name] = isoToDateTimeLocal(raw);
      } else {
        values[field.name] = String(raw);
      }
    }
  }
  return values;
}

export function setNestedValue(
  target: Record<string, unknown>,
  path: string,
  value: unknown,
): void {
  const segments = path.split(".");
  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < segments.length - 1; i++) {
    const key = segments[i];
    const existing = cursor[key];
    if (!existing || typeof existing !== "object" || Array.isArray(existing)) {
      cursor[key] = {};
    }
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[segments[segments.length - 1]] = value;
}

export function getNestedValue(
  source: Record<string, unknown>,
  path: string,
): unknown {
  const segments = path.split(".");
  let cursor: unknown = source;
  for (const key of segments) {
    if (!cursor || typeof cursor !== "object" || Array.isArray(cursor)) {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[key];
  }
  return cursor;
}

export function buildTypeDataPayload(
  definition: PermitTypeDefinition,
  values: DynamicFormValues,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};

  for (const section of definition.sections) {
    for (const field of section.fields) {
      const raw = values[field.name];
      if (field.kind === "number") {
        setNestedValue(
          payload,
          field.name,
          raw === "" || raw === undefined ? NaN : Number(raw),
        );
      } else if (field.kind === "boolean") {
        setNestedValue(payload, field.name, Boolean(raw));
      } else if (field.kind === "datetime") {
        const str = typeof raw === "string" ? raw : "";
        setNestedValue(
          payload,
          field.name,
          str ? new Date(str).toISOString() : "",
        );
      } else if (field.kind === "string-list") {
        const str = typeof raw === "string" ? raw : "";
        setNestedValue(
          payload,
          field.name,
          str
            .split(/[\n,]/)
            .map((item) => item.trim())
            .filter(Boolean),
        );
      } else {
        setNestedValue(payload, field.name, typeof raw === "string" ? raw : "");
      }
    }
  }

  return payload;
}

export function validateTypeData(
  definition: PermitTypeDefinition,
  rawTypeData: unknown,
):
  | { success: true; data: Record<string, unknown> }
  | { success: false; error: string } {
  const parsed = definition.schema.safeParse(rawTypeData);
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ??
        `Invalid ${definition.label} fields.`,
    };
  }

  const record = parsed.data as Record<string, unknown>;
  const prepared = definition.prepareTypeData
    ? definition.prepareTypeData(record)
    : record;

  return { success: true, data: prepared };
}

export function formatFieldValue(
  field: PermitFieldDef,
  value: unknown,
): string {
  if (value === undefined || value === null || value === "") {
    return "—";
  }
  if (field.kind === "boolean") {
    return value ? "Yes" : "No";
  }
  if (field.kind === "select" && field.options) {
    const match = field.options.find((opt) => opt.value === String(value));
    return match?.label ?? String(value);
  }
  if (field.kind === "string-list" && Array.isArray(value)) {
    return value.length > 0 ? value.join(", ") : "—";
  }
  if (field.kind === "number") {
    return field.unit ? `${value} ${field.unit}` : String(value);
  }
  if (field.kind === "datetime" && typeof value === "string") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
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
  }
  return String(value);
}
