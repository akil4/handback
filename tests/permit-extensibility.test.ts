import { describe, expect, it } from "vitest";
import { z } from "zod";
import { computePermitFieldDiffs } from "@/lib/audit";
import {
  buildTypeDataPayload,
  createInitialTypeFormValues,
  createPermitRegistry,
  hotWorkDefinition,
  listPermitTypes,
  registerPermitType,
  validateTypeData,
  type PermitTypeDefinition,
} from "@/lib/permit-registry";

const excavationDefinition: PermitTypeDefinition = {
  type: "EXCAVATION",
  label: "Excavation & Trenching",
  shortLabel: "Excavation",
  description: "Mechanical or manual ground disturbance deeper than 0.3m.",
  riskTag: "Cave-in / Utilities",
  defaultHazards: ["Buried cables", "Trench collapse"],
  defaultPpe: ["Hard hat", "Safety boots"],
  defaultPrecautions: ["Underground utility scan signed off"],
  sections: [
    {
      id: "excavation-controls",
      title: "Excavation Controls",
      fields: [
        {
          name: "trenchDepthM",
          label: "Max Trench Depth",
          kind: "number",
          required: true,
          unit: "m",
          min: 0.3,
          max: 20,
          defaultValue: "1.5",
        },
        {
          name: "shoringMethod",
          label: "Shoring Method",
          kind: "select",
          required: true,
          defaultValue: "sloping",
          options: [
            { value: "sloping", label: "Sloping" },
            { value: "trench_box", label: "Trench Box" },
          ],
        },
        {
          name: "utilityScanCleared",
          label: "Utility Scan Cleared",
          kind: "boolean",
          defaultValue: false,
        },
        {
          name: "spotterNames",
          label: "Spotters",
          kind: "string-list",
        },
      ],
    },
  ],
  schema: z.object({
    trenchDepthM: z.coerce.number().finite().min(0.3).max(20),
    shoringMethod: z.enum(["sloping", "trench_box"]),
    utilityScanCleared: z.boolean(),
    spotterNames: z.array(z.string().trim().min(1)).default([]),
  }),
};

describe("Permit registry extensibility", () => {
  it("supports registering a 5th permit type without modifying core types", () => {
    const registry = createPermitRegistry(listPermitTypes());
    expect(registry.size).toBe(4);

    registerPermitType(registry, excavationDefinition);
    expect(registry.size).toBe(5);
    expect(registry.get("EXCAVATION")?.shortLabel).toBe("Excavation");

    expect(() => registerPermitType(registry, excavationDefinition)).toThrow(
      /already registered/,
    );

    const defaults = createInitialTypeFormValues(excavationDefinition);
    defaults.utilityScanCleared = true;
    defaults.spotterNames = "Arun, Bala";

    const payload = buildTypeDataPayload(excavationDefinition, defaults);
    const valid = validateTypeData(excavationDefinition, payload);
    expect(valid).toEqual({
      success: true,
      data: {
        trenchDepthM: 1.5,
        shoringMethod: "sloping",
        utilityScanCleared: true,
        spotterNames: ["Arun", "Bala"],
      },
    });

    const invalid = validateTypeData(excavationDefinition, {
      ...payload,
      trenchDepthM: 0.1,
    });
    expect(invalid.success).toBe(false);
  });
});

describe("Audit field diff calculation", () => {
  it("records genuine field changes and skips minute-equivalent datetime drift", () => {
    const before = {
      title: "Initial weld",
      workDescription: "Replace bracket",
      contractorTeam: "Apex A",
      hazardsIdentified: ["Sparks"],
      ppeRequired: ["Gloves"],
      precautionsChecklist: [
        { item: "Extinguisher staged", checked: true },
        { item: "Area barricaded", checked: false },
      ],
      typeData: {
        hotWorkType: "welding",
        fireWatchAssigned: "Suresh K",
        fireExtinguisherType: "ABC 9kg",
        combustiblesClearedRadiusM: 10,
        gasTest: {
          lelPercent: 0,
          o2Percent: 20.9,
          testedAt: "2026-12-25T08:15:42.123Z",
        },
      },
    };

    const identicalDiffs = computePermitFieldDiffs(
      before,
      {
        ...before,
        typeData: {
          ...before.typeData,
          gasTest: {
            ...before.typeData.gasTest,
            testedAt: "2026-12-25T08:15:00.000Z",
          },
        },
      },
      hotWorkDefinition,
    );
    expect(identicalDiffs).toEqual([]);

    const diffs = computePermitFieldDiffs(
      before,
      {
        ...before,
        title: "Revised weld",
        precautionsChecklist: [
          { item: "Extinguisher staged", checked: false },
          { item: "Area barricaded", checked: true },
        ],
        typeData: {
          ...before.typeData,
          fireWatchAssigned: "Karthik R",
          gasTest: {
            lelPercent: 0.5,
            o2Percent: 20.9,
            testedAt: "2026-12-25T08:15:00.000Z",
          },
        },
      },
      hotWorkDefinition,
    );

    expect(diffs.map((d) => d.field)).toEqual([
      "title",
      "precautionsChecklist",
      "fireWatchAssigned",
      "gasTest.lelPercent",
    ]);
  });
});
