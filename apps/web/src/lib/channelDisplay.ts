import type {
  FusedMotionState,
  MotionChannelReading,
  TelemetryQuality,
  TimingBasis,
  TimingQuality
} from "@sbg-ops/types";
import { formatDeg, formatDistance, type DistanceUnit } from "./units.js";

/**
 * Presentation state of a single motion channel.
 *
 * The agent is the scientific source of truth for freshness: MotionChannelReading
 * carries `stale` and `ageMs`, and FusedMotionState carries `staleAfterMs`. This module
 * exists so the web app stops discarding those fields and substituting `?? 0`, which
 * rendered a dead sensor as a perfectly level vessel.
 */
export type ChannelState = "live" | "stale" | "absent";

export type ChannelKey = "rollDeg" | "pitchDeg" | "yawDeg" | "heaveM" | "surgeM" | "swayM";

/** Canonical SBG body axis a quantity belongs to: +X forward, +Y starboard, +Z down. */
export type MotionAxis = "x" | "y" | "z";
export type MotionKind = "rotation" | "translation";

export interface ChannelDescriptor {
  key: ChannelKey;
  label: string;
  unit: "°" | "m";
  axis: MotionAxis;
  kind: MotionKind;
  /**
   * Rotation/translation identity glyph. Hue encodes the axis only, so two channels
   * sharing an axis share a colour; this glyph plus the label carry the rest, keeping
   * identity off hue alone.
   */
  glyph: string;
  decimals: number;
  minAutoHalfSpan: number;
  fixedHalfSpan: number;
}

/**
 * Fixed channel order: axis-major (X, Y, Z), rotation before translation.
 * Hue follows the axis, never the row number, so hiding a channel never repaints the rest.
 */
export const MOTION_CHANNELS: readonly ChannelDescriptor[] = [
  { key: "rollDeg", label: "Roll", unit: "°", axis: "x", kind: "rotation", glyph: "↻", decimals: 2, minAutoHalfSpan: 0.5, fixedHalfSpan: 10 },
  { key: "surgeM", label: "Surge", unit: "m", axis: "x", kind: "translation", glyph: "↔", decimals: 3, minAutoHalfSpan: 0.01, fixedHalfSpan: 0.25 },
  { key: "pitchDeg", label: "Pitch", unit: "°", axis: "y", kind: "rotation", glyph: "↻", decimals: 2, minAutoHalfSpan: 0.5, fixedHalfSpan: 10 },
  { key: "swayM", label: "Sway", unit: "m", axis: "y", kind: "translation", glyph: "↔", decimals: 3, minAutoHalfSpan: 0.01, fixedHalfSpan: 0.25 },
  { key: "yawDeg", label: "Heading", unit: "°", axis: "z", kind: "rotation", glyph: "↻", decimals: 2, minAutoHalfSpan: 0.5, fixedHalfSpan: 180 },
  { key: "heaveM", label: "Heave", unit: "m", axis: "z", kind: "translation", glyph: "↕", decimals: 3, minAutoHalfSpan: 0.01, fixedHalfSpan: 0.25 }
] as const;

export interface ChannelDisplay {
  state: ChannelState;
  /** Formatted reading, or "--" when no source has ever supplied this channel. */
  text: string;
  /** Present only when a finite reading exists; absent channels expose no number at all. */
  value?: number;
  /** Age at render time, not at agent-send time. See effectiveAgeMs. */
  ageMs?: number;
  ageText: string;
  /** Short label always rendered beside the state glyph, so state never rides on colour. */
  stateLabel: string;
  basis?: TimingBasis;
  timingQuality?: TimingQuality;
  quality?: TelemetryQuality;
}

/** Fallback staleness horizon when the agent has not supplied one. */
const DEFAULT_STALE_AFTER_MS = 1000;

export function formatAge(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return "--";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

/**
 * Age of a reading at render time.
 *
 * `reading.ageMs` was computed by the agent when it assembled the fused state, so it
 * stops advancing the moment the websocket stalls. Adding the elapsed time since
 * `fused.hostTimestampMs` means a dropped link ages every channel out of "live"
 * instead of freezing it there.
 */
export function effectiveAgeMs(reading: MotionChannelReading, fusedHostTimestampMs: number, nowMs: number): number {
  const sinceFused = Math.max(0, nowMs - fusedHostTimestampMs);
  return Math.max(0, reading.ageMs) + sinceFused;
}

export function channelDisplay(
  reading: MotionChannelReading | undefined,
  fused: Pick<FusedMotionState, "hostTimestampMs" | "staleAfterMs"> | undefined,
  nowMs: number,
  descriptor?: ChannelDescriptor,
  distanceUnit: DistanceUnit = "m"
): ChannelDisplay {
  if (!reading || !Number.isFinite(reading.value)) {
    return { state: "absent", text: "--", ageText: "--", stateLabel: "no source" };
  }

  const staleAfterMs = fused?.staleAfterMs !== undefined && Number.isFinite(fused.staleAfterMs) && fused.staleAfterMs > 0
    ? fused.staleAfterMs
    : DEFAULT_STALE_AFTER_MS;
  const ageMs = effectiveAgeMs(reading, fused?.hostTimestampMs ?? nowMs, nowMs);
  const stale = reading.stale || ageMs > staleAfterMs;

  return {
    state: stale ? "stale" : "live",
    text: formatChannelValue(reading.value, reading, descriptor, distanceUnit),
    value: reading.value,
    ageMs,
    ageText: formatAge(ageMs),
    stateLabel: stale ? "stale" : "live",
    basis: reading.timingBasis,
    timingQuality: reading.timingQuality,
    quality: reading.quality
  };
}

/**
 * Formats using the channel's own unit; falls back to degrees-vs-metres by descriptor.
 *
 * `distanceUnit` is presentation only: the value is metres on the wire, in the buffer and
 * in the CSV, and choosing centimetres scales the rendering without touching the data.
 */
export function formatChannelValue(
  value: number | undefined,
  _reading?: MotionChannelReading,
  descriptor?: ChannelDescriptor,
  distanceUnit: DistanceUnit = "m"
): string {
  if (value === undefined || !Number.isFinite(value)) return "--";
  if (descriptor) {
    return descriptor.unit === "°"
      ? formatDeg(value, descriptor.decimals)
      : formatDistance(value, distanceUnit, descriptor.decimals);
  }
  return String(value);
}

/** Reads a channel off a fused state without widening the union at every call site. */
export function readingFor(fused: FusedMotionState | undefined, key: ChannelKey): MotionChannelReading | undefined {
  return fused?.[key];
}

export function displayFor(
  fused: FusedMotionState | undefined,
  descriptor: ChannelDescriptor,
  nowMs: number,
  distanceUnit: DistanceUnit = "m"
): ChannelDisplay {
  const display = channelDisplay(readingFor(fused, descriptor.key), fused, nowMs, descriptor, distanceUnit);
  if (display.value === undefined) return display;
  return { ...display, text: formatChannelValue(display.value, undefined, descriptor, distanceUnit) };
}

/**
 * Channels whose absence makes the rendered vessel pose a fiction rather than a
 * measurement. The viewport must announce these instead of substituting zero.
 */
export const POSE_CHANNELS: readonly ChannelKey[] = ["rollDeg", "pitchDeg", "heaveM"] as const;

export function poseIntegrity(fused: FusedMotionState | undefined, nowMs: number): {
  complete: boolean;
  missing: ChannelKey[];
  stale: ChannelKey[];
} {
  const missing: ChannelKey[] = [];
  const stale: ChannelKey[] = [];
  for (const key of POSE_CHANNELS) {
    const descriptor = MOTION_CHANNELS.find((candidate) => candidate.key === key);
    if (!descriptor) continue;
    const display = displayFor(fused, descriptor, nowMs);
    if (display.state === "absent") missing.push(key);
    else if (display.state === "stale") stale.push(key);
  }
  return { complete: missing.length === 0 && stale.length === 0, missing, stale };
}

export function channelLabel(key: ChannelKey): string {
  return MOTION_CHANNELS.find((candidate) => candidate.key === key)?.label ?? key;
}
