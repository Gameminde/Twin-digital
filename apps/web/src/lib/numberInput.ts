/** Parses user decimal input strictly: returns `null` when empty or invalid (NEVER `0` on blank — AG-04). */
export function parseOptionalNumberInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}
