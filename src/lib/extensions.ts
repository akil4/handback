export const MAX_EXTENSIONS_PER_PERMIT = 2;
export const MAX_EXTENSION_HOURS = 4;
export const MIN_EXTENSION_MINUTES = 15;

export const MAX_EXTENSION_MS = MAX_EXTENSION_HOURS * 60 * 60 * 1000;
export const MIN_EXTENSION_MS = MIN_EXTENSION_MINUTES * 60 * 1000;

export function validateExtensionRequest(input: {
  currentPlannedEnd: Date;
  requestedEnd: Date;
  approvedExtensionsCount: number;
  hasPendingExtension: boolean;
  now?: Date;
}): { ok: true; deltaMinutes: number } | { ok: false; error: string } {
  const now = input.now ?? new Date();

  if (now.getTime() >= input.currentPlannedEnd.getTime()) {
    return {
      ok: false,
      error:
        "Permit validity window has already elapsed and cannot be extended. Raise a new permit instead.",
    };
  }

  if (input.hasPendingExtension) {
    return {
      ok: false,
      error:
        "There is already a pending extension request on this permit. Wait for Safety Officer review first.",
    };
  }

  if (input.approvedExtensionsCount >= MAX_EXTENSIONS_PER_PERMIT) {
    return {
      ok: false,
      error: `Maximum of ${MAX_EXTENSIONS_PER_PERMIT} approved extensions per permit has been reached. Raise a new permit instead.`,
    };
  }

  const deltaMs =
    input.requestedEnd.getTime() - input.currentPlannedEnd.getTime();
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
    return {
      ok: false,
      error: `Requested end time must be after the current planned end (${input.currentPlannedEnd.toISOString()}).`,
    };
  }

  if (deltaMs < MIN_EXTENSION_MS) {
    return {
      ok: false,
      error: `Extension must add at least ${MIN_EXTENSION_MINUTES} minutes beyond the current planned end.`,
    };
  }

  if (deltaMs > MAX_EXTENSION_MS) {
    return {
      ok: false,
      error: `Each extension cannot exceed ${MAX_EXTENSION_HOURS} hours beyond the current planned end.`,
    };
  }

  return { ok: true, deltaMinutes: Math.round(deltaMs / 60000) };
}

export function formatExtensionDuration(
  previousEnd: Date,
  requestedEnd: Date,
): string {
  const minutes = Math.round(
    (requestedEnd.getTime() - previousEnd.getTime()) / 60000,
  );
  if (minutes < 60) {
    return `+${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `+${hours}h` : `+${hours}h ${rem}m`;
}
