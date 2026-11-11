import type { AttitudeSample, TelemetryQuality } from "@sbg-ops/types";

export interface Tss1Sample {
  protocol: "tss1";
  status: "U" | "u" | "G" | "g" | "H" | "h" | "F" | "f";
  /** TSS1-native sway acceleration magnitude; positive LEFT per the TSS1 convention. */
  swayAccelLeftMps2: number;
  /** TSS1 vertical acceleration; positive DOWN per the SBG TSS1 definition. */
  verticalAccelDownMps2: number;
  /** TSS1-native heave convention: positive UP. */
  heaveM: number;
  rollDeg: number;
  pitchDeg: number;
  raw: string;
}

/** Stable/unstable flags defined by the SBG TSS1 output specification. */
const TSS1_STABLE_FLAGS = new Set(["U", "G", "H", "F"]);
const TSS1_UNSTABLE_FLAGS = new Set(["u", "g", "h", "f"]);
const TSS1_STATUS_RE = /^[UGHFughf]$/;
const TSS1_SIGNED_4_DIGIT_RE = /^-?\d{4}$/;

/** SBG TSS1 field resolutions. */
const TSS1_SWAY_ACCEL_RESOLUTION_MPS2 = 0.03835;
const TSS1_VERTICAL_ACCEL_RESOLUTION_MPS2 = 0.000625;

/**
 * Parse one SBG TSS1 ASCII frame.
 *
 * Official wire layout:
 *   :XXAAAASMHHHHQMRRRRSMPPPP<CR><LF>
 *
 * XX and AAAA are mandatory hexadecimal acceleration fields. The parser also
 * accepts spacing variants observed from serial terminals/loggers (for example
 * ':00 FFF0 0000U-0013-0035') but it never skips or invents protocol fields.
 *
 * IMPORTANT conventions on the TSS1 wire:
 * - sway acceleration: positive LEFT;
 * - vertical acceleration: positive DOWN;
 * - heave: positive UP;
 * - roll/pitch: ±99.99°.
 *
 * Conversion to the application's canonical SBG body convention happens in
 * tss1ToAttitudeSample().
 */
export function parseTss1Line(line: string): Tss1Sample | null {
  if (!line || typeof line !== "string") return null;
  const trimmed = line.trim();

  // Require the two mandatory hexadecimal acceleration fields. \s* between XX
  // and AAAA preserves compatibility with terminal/log variants such as
  // ':00 FFF0 ...' while rejecting arbitrary text like ':garbage ...'.
  const headerMatch = /^:([0-9A-Fa-f]{2})\s*([0-9A-Fa-f]{4})(.*)$/.exec(trimmed);
  if (!headerMatch) return null;

  const [, swayHex, verticalHex, remainder] = headerMatch;
  if (!swayHex || !verticalHex || remainder === undefined) return null;

  // Normalize only delimiter omissions observed in the field: U-0013 and
  // -0013-0035. We still require exactly three motion tokens after the header.
  const normalizedRemainder = remainder
    .trim()
    .replace(/([A-Za-z0-9])([+-])/g, "$1 $2")
    .replace(/([+-])\s+(\d)/g, "$1$2");

  const parts = normalizedRemainder.split(/\s+/).filter(Boolean);
  if (parts.length !== 3) return null;

  const [heaveStatusPart, rollPart, pitchPart] = parts;
  if (!heaveStatusPart || !rollPart || !pitchPart) return null;
  if (heaveStatusPart.length < 2) return null;

  const status = heaveStatusPart.slice(-1);
  const heavePart = heaveStatusPart.slice(0, -1);
  if (!TSS1_STATUS_RE.test(status)) return null;
  if (!TSS1_SIGNED_4_DIGIT_RE.test(heavePart) || !TSS1_SIGNED_4_DIGIT_RE.test(rollPart) || !TSS1_SIGNED_4_DIGIT_RE.test(pitchPart)) {
    return null;
  }

  const heaveM = parseSignedCentiUnits(heavePart);
  const rollDeg = parseSignedCentiUnits(rollPart);
  const pitchDeg = parseSignedCentiUnits(pitchPart);
  if (!Number.isFinite(heaveM) || !Number.isFinite(rollDeg) || !Number.isFinite(pitchDeg)) return null;

  // The four ASCII digits cap magnitude at 99.99; keep explicit checks so a
  // future parser refactor cannot silently widen the documented physical range.
  if (Math.abs(heaveM) > 99.99 || Math.abs(rollDeg) > 99.99 || Math.abs(pitchDeg) > 99.99) return null;

  const swayRawU8 = Number.parseInt(swayHex, 16);
  const verticalRawU16 = Number.parseInt(verticalHex, 16);
  if (!Number.isInteger(swayRawU8) || !Number.isInteger(verticalRawU16)) return null;

  // Both acceleration fields are signed two's-complement. The 8-bit sway byte must be
  // sign-extended exactly like the 16-bit vertical field below; otherwise 0x80..0xFF
  // (negative / to-RIGHT acceleration) would read as a large positive value.
  const swayRawI8 = swayRawU8 >= 0x80 ? swayRawU8 - 0x100 : swayRawU8;
  const verticalRawI16 = verticalRawU16 >= 0x8000 ? verticalRawU16 - 0x10000 : verticalRawU16;
  const swayAccelLeftMps2 = normalizeNegativeZero(swayRawI8 * TSS1_SWAY_ACCEL_RESOLUTION_MPS2);
  const verticalAccelDownMps2 = normalizeNegativeZero(verticalRawI16 * TSS1_VERTICAL_ACCEL_RESOLUTION_MPS2);

  return {
    protocol: "tss1",
    status: status as Tss1Sample["status"],
    swayAccelLeftMps2,
    verticalAccelDownMps2,
    heaveM: normalizeNegativeZero(heaveM),
    rollDeg: normalizeNegativeZero(rollDeg),
    pitchDeg: normalizeNegativeZero(pitchDeg),
    raw: trimmed
  };
}

function parseSignedCentiUnits(valStr: string): number {
  if (!TSS1_SIGNED_4_DIGIT_RE.test(valStr)) return NaN;
  const val = Number.parseInt(valStr, 10);
  return Number.isFinite(val) ? val / 100 : NaN;
}

function normalizeNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

export function classifyTss1Quality(status: string): TelemetryQuality {
  if (TSS1_STABLE_FLAGS.has(status)) return "good";
  if (TSS1_UNSTABLE_FLAGS.has(status)) return "degraded";
  return "unknown";
}

/**
 * Normalize TSS1 into the application's canonical SBG body convention:
 * +X forward, +Y starboard, +Z down.
 *
 * Therefore:
 * - TSS1 heave +UP becomes canonical heave +DOWN (sign inversion);
 * - TSS1 sway acceleration +LEFT becomes canonical Y acceleration +STARBOARD
 *   (sign inversion);
 * - TSS1 vertical acceleration is already +DOWN and maps directly to +Z.
 */
export function tss1ToAttitudeSample(line: string, hostTimestampMs = Date.now()): AttitudeSample | null {
  const parsed = parseTss1Line(line);
  if (!parsed) return null;

  return {
    source: "rs232-tss1",
    hostTimestampMs,
    rollDeg: parsed.rollDeg,
    pitchDeg: parsed.pitchDeg,
    heaveM: normalizeNegativeZero(-parsed.heaveM),
    accelYMps2: normalizeNegativeZero(-parsed.swayAccelLeftMps2),
    accelZMps2: parsed.verticalAccelDownMps2,
    status: parsed.status,
    quality: classifyTss1Quality(parsed.status),
    raw: parsed.raw
  };
}
