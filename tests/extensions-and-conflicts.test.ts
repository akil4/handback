import { describe, expect, it } from "vitest";
import {
  computeOverlapMinutes,
  formatOverlapDuration,
  getConflictingPermitType,
  windowsOverlap,
} from "@/lib/conflict-utils";
import {
  formatExtensionDuration,
  MAX_EXTENSION_HOURS,
  MAX_EXTENSIONS_PER_PERMIT,
  validateExtensionRequest,
} from "@/lib/extensions";
import {
  isValidSignatureDataUrl,
  optionalSignatureSchema,
} from "@/lib/signatures";

describe("Extension cap and window rules", () => {
  const now = new Date("2026-12-25T09:00:00.000Z");
  const currentEnd = new Date("2026-12-25T10:00:00.000Z");

  it("accepts extensions between 15m and 4h while under cap", () => {
    expect(
      validateExtensionRequest({
        currentPlannedEnd: currentEnd,
        requestedEnd: new Date(currentEnd.getTime() + 15 * 60_000),
        approvedExtensionsCount: 0,
        hasPendingExtension: false,
        now,
      }),
    ).toEqual({ ok: true, deltaMinutes: 15 });

    expect(
      validateExtensionRequest({
        currentPlannedEnd: currentEnd,
        requestedEnd: new Date(
          currentEnd.getTime() + MAX_EXTENSION_HOURS * 3600_000,
        ),
        approvedExtensionsCount: 1,
        hasPendingExtension: false,
        now,
      }),
    ).toEqual({ ok: true, deltaMinutes: 240 });
  });

  it("rejects out-of-range durations, duplicate pending requests, cap breaches, and elapsed windows", () => {
    expect(
      validateExtensionRequest({
        currentPlannedEnd: currentEnd,
        requestedEnd: new Date(currentEnd.getTime() + 10 * 60_000),
        approvedExtensionsCount: 0,
        hasPendingExtension: false,
        now,
      }).ok,
    ).toBe(false);

    expect(
      validateExtensionRequest({
        currentPlannedEnd: currentEnd,
        requestedEnd: new Date(currentEnd.getTime() + 241 * 60_000),
        approvedExtensionsCount: 0,
        hasPendingExtension: false,
        now,
      }).ok,
    ).toBe(false);

    expect(
      validateExtensionRequest({
        currentPlannedEnd: currentEnd,
        requestedEnd: new Date(currentEnd.getTime() + 60 * 60_000),
        approvedExtensionsCount: 0,
        hasPendingExtension: true,
        now,
      }).ok,
    ).toBe(false);

    expect(
      validateExtensionRequest({
        currentPlannedEnd: currentEnd,
        requestedEnd: new Date(currentEnd.getTime() + 60 * 60_000),
        approvedExtensionsCount: MAX_EXTENSIONS_PER_PERMIT,
        hasPendingExtension: false,
        now,
      }).ok,
    ).toBe(false);

    expect(
      validateExtensionRequest({
        currentPlannedEnd: currentEnd,
        requestedEnd: new Date(currentEnd.getTime() + 60 * 60_000),
        approvedExtensionsCount: 0,
        hasPendingExtension: false,
        now: currentEnd,
      }).ok,
    ).toBe(false);
  });

  it("formats extension durations cleanly", () => {
    const start = new Date("2026-12-25T10:00:00.000Z");
    expect(
      formatExtensionDuration(start, new Date("2026-12-25T10:45:00.000Z")),
    ).toBe("+45m");
    expect(
      formatExtensionDuration(start, new Date("2026-12-25T12:00:00.000Z")),
    ).toBe("+2h");
    expect(
      formatExtensionDuration(start, new Date("2026-12-25T11:30:00.000Z")),
    ).toBe("+1h 30m");
  });
});

describe("SIMOPS conflict helpers", () => {
  it("pairs HOT_WORK and CONFINED_SPACE exclusively", () => {
    expect(getConflictingPermitType("HOT_WORK")).toBe("CONFINED_SPACE");
    expect(getConflictingPermitType("CONFINED_SPACE")).toBe("HOT_WORK");
    expect(getConflictingPermitType("WORKING_AT_HEIGHT")).toBeNull();
    expect(getConflictingPermitType("LOTO")).toBeNull();
  });

  it("detects overlapping windows and treats touching boundaries as non-overlapping", () => {
    const t8 = new Date("2026-12-25T08:00:00.000Z");
    const t10 = new Date("2026-12-25T10:00:00.000Z");
    const t12 = new Date("2026-12-25T12:00:00.000Z");
    const t930 = new Date("2026-12-25T09:30:00.000Z");

    expect(windowsOverlap(t8, t10, t930, t12)).toBe(true);
    expect(computeOverlapMinutes(t8, t10, t930, t12)).toBe(30);
    expect(formatOverlapDuration(30)).toBe("30m overlap");
    expect(formatOverlapDuration(90)).toBe("1h 30m overlap");
    expect(windowsOverlap(t8, t10, t10, t12)).toBe(false);
    expect(computeOverlapMinutes(t8, t10, t10, t12)).toBe(0);
  });
});

describe("Signature data URL validation", () => {
  const validPng =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  it("accepts valid PNG data URLs and normalizes blanks to null", () => {
    expect(isValidSignatureDataUrl(validPng)).toBe(true);
    expect(optionalSignatureSchema.parse(validPng)).toBe(validPng);
    expect(optionalSignatureSchema.parse("")).toBeNull();
    expect(optionalSignatureSchema.parse(undefined)).toBeNull();
  });

  it("rejects non-PNG MIME types, invalid base64, and oversized payloads", () => {
    expect(
      optionalSignatureSchema.safeParse(
        "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
      ).success,
    ).toBe(false);
    expect(
      optionalSignatureSchema.safeParse("data:image/png;base64,not!valid")
        .success,
    ).toBe(false);
    expect(
      optionalSignatureSchema.safeParse(
        `data:image/png;base64,${"A".repeat(100_001)}`,
      ).success,
    ).toBe(false);
  });
});
