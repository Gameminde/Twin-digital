/**
 * Display unit for a translation channel.
 *
 * Metres are the storage and transport unit — every value on the wire and in the CSV is
 * metres, and the conversion here is presentation only. A model-scale hull moves in
 * centimetres: 0.087 m reads "0.087 m" to three decimals, while the same motion as
 * "8.7 cm" is readable at a glance and matches how the experiment is described. Choosing
 * cm must never change the recorded value or the arithmetic behind it, only its rendering.
 */
export type DistanceUnit = "m" | "cm";

/** 1 m = 100 cm exactly. */
export function convertDistance(metres: number, unit: DistanceUnit): number {
  return unit === "cm" ? metres * 100 : metres;
}

export function distanceUnitLabel(unit: DistanceUnit): string {
  return unit === "cm" ? "cm" : "m";
}

/**
 * Format a length in the operator's chosen unit.
 *
 * `metreDecimals` is the channel's DECLARED precision in metres — 3 decimals is 1 mm. The
 * displayed precision follows the unit so the PHYSICAL resolution never changes: a
 * centimetre is 100x a metre, so centimetres need two FEWER decimals to describe the same
 * resolution (3 decimals of m = 1 mm; 1 decimal of cm = 1 mm). Printing 3 decimals of cm
 * would advertise 0.1 mm, finer than the float32 wire value carries.
 */
export function formatDistance(metres: number, unit: DistanceUnit, metreDecimals = 3): string {
  if (!Number.isFinite(metres)) return "--";
  const value = convertDistance(metres, unit);
  const sign = value >= 0 ? "+" : "";
  const dp = unit === "cm" ? Math.max(0, metreDecimals - 2) : metreDecimals;
  return `${sign}${value.toFixed(dp)} ${distanceUnitLabel(unit)}`;
}

export function formatDeg(deg?: number, decimals = 2): string {
  if (deg === undefined || deg === null || isNaN(deg)) return "--";
  const sign = deg >= 0 ? "+" : "";
  return `${sign}${deg.toFixed(decimals)}°`;
}

export function formatMeters(m?: number, decimals = 2): string {
  if (m === undefined || m === null || isNaN(m)) return "--";
  const sign = m >= 0 ? "+" : "";
  return `${sign}${m.toFixed(decimals)} m`;
}

export function formatBaud(baud?: number): string {
  if (baud === undefined || baud === null || isNaN(baud)) return "--";
  return `${baud.toLocaleString()} bps`;
}

export function formatTimestamp(ms?: number): string {
  if (ms === undefined || ms === null || isNaN(ms) || ms <= 0) return "--";
  const d = new Date(ms);
  if (isNaN(d.getTime())) return "--";
  return d.toTimeString().split(" ")[0] + "." + d.getMilliseconds().toString().padStart(3, "0");
}

export function formatUtcTimestamp(ms?: number): string {
  if (ms === undefined || ms === null || isNaN(ms) || ms <= 0) return "--";
  const d = new Date(ms);
  if (isNaN(d.getTime())) return "--";
  return d.toISOString().replace("T", " ").replace("Z", " UTC");
}

/** Format an absolute epoch timestamp stored as integer microseconds with six fractional digits. */
export function formatUtcMicroseconds(timestampUs?: number): string {
  if (timestampUs === undefined || timestampUs === null || !Number.isFinite(timestampUs) || timestampUs <= 0) return "--";
  const wholeMs = Math.floor(timestampUs / 1000);
  const microRemainder = Math.abs(Math.trunc(timestampUs - wholeMs * 1000));
  const d = new Date(wholeMs);
  if (Number.isNaN(d.getTime())) return "--";
  const iso = d.toISOString();
  return iso.replace(/\.\d{3}Z$/, `.${String(wholeMs % 1000).padStart(3, "0")}${String(microRemainder).padStart(3, "0")} UTC`);
}
