export type ConflictSeverity = "BLOCKING" | "WARNING";

export interface PermitConflict {
  id: string;
  permitNumber: string;
  type: string;
  status: string;
  title: string;
  equipmentTag: string;
  equipmentName: string;
  areaName: string;
  plannedStart: string;
  plannedEnd: string;
  overlapMinutes: number;
  severity: ConflictSeverity;
}

export function getConflictingPermitType(
  type: string,
): "HOT_WORK" | "CONFINED_SPACE" | null {
  if (type === "HOT_WORK") return "CONFINED_SPACE";
  if (type === "CONFINED_SPACE") return "HOT_WORK";
  return null;
}

export function windowsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return (
    aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime()
  );
}

export function computeOverlapMinutes(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): number {
  const start = Math.max(aStart.getTime(), bStart.getTime());
  const end = Math.min(aEnd.getTime(), bEnd.getTime());
  if (end <= start) return 0;
  return Math.round((end - start) / 60000);
}

export function formatOverlapDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}m overlap`;
  }
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hours}h overlap` : `${hours}h ${rem}m overlap`;
}
