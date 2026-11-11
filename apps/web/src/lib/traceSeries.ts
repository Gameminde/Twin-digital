import type { AttitudeSample } from "@sbg-ops/types";
import { sampleClock, samplesInClockWindow } from "./scientificTime.js";
import { extentOf } from "./derivedMetrics.js";
import type { ChannelDescriptor } from "./channelDisplay.js";
import { convertDistance, formatDistance, type DistanceUnit } from "./units.js";

/**
 * The data layer behind the motion traces.
 *
 * It lives outside the component for the same reason the readout derivation does: the
 * claims made here — that the extent describes every in-window sample, that decimation
 * never drops a peak, that the cursor lands on a real measurement — are the ones worth
 * holding with tests, and a canvas component is not a testable place to hold them.
 */

/** One drawable point. Decimation selects points, so this is always a real sample. */
export interface TracePoint {
  t: number;
  v: number;
}

export interface TraceSeries {
  start: number;
  end: number;
  points: TracePoint[];
  /** Extent over every in-window sample, not over the decimated subset. */
  min: number;
  max: number;
  /** How many in-window samples the extent was taken over. */
  count: number;
  /**
   * Median spacing between in-window samples, in ms. Null/undefined when fewer than two
   * points survive or the spacing is not yet known. Used to break the polyline across
   * dropouts instead of drawing a straight line through a gap that was never measured.
   */
  medianDtMs?: number | null;
}

export type ScaleMode = "auto" | "fixed";

export interface TraceScale {
  min: number;
  max: number;
  /** Heading is a compass bearing: 0–360, wrapping, with no meaningful zero line. */
  circular: boolean;
}

/** Drawn-point ceiling per facet. Above roughly this, points land under 1px of each other. */
export const MAX_DRAWN_POINTS = 1600;

/**
 * Builds the in-window series for one channel.
 *
 * The extent is taken over every in-window sample before decimation, so the p–p readout
 * describes the data rather than the subset that happened to be drawn. Returns null when
 * there is nothing to plot, which is what makes "no source" a state rather than a guess:
 * a facet with no series renders as absent instead of as a flat line at zero.
 */
export function buildSeries(
  samples: AttitudeSample[],
  channel: ChannelDescriptor,
  windowSec: number
): TraceSeries | null {
  if (samples.length < 2 || !Number.isFinite(windowSec) || windowSec <= 0) return null;
  const reference = samples[samples.length - 1];
  const end = sampleClock(reference).ms;
  if (!Number.isFinite(end)) return null;
  const start = end - windowSec * 1000;

  // One log family and one clock basis only. Without this, a mid-run basis switch makes
  // every retained sample satisfy `t >= start` and the facet claims a 30 s window while
  // drawing the entire buffer.
  const raw: TracePoint[] = [];
  for (const sample of samplesInClockWindow(samples, reference, windowSec)) {
    const value = sample[channel.key];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    raw.push({ t: sampleClock(sample).ms, v: value });
  }
  if (raw.length < 2) return null;

  const extent = extentOf(raw.map((point) => point.v));
  if (!extent) return null;

  const deltas: number[] = [];
  for (let i = 1; i < raw.length; i++) {
    const delta = raw[i].t - raw[i - 1].t;
    if (delta > 0) deltas.push(delta);
  }
  deltas.sort((a, b) => a - b);
  const medianDtMs = deltas.length > 0 ? deltas[Math.floor((deltas.length - 1) / 2)] : null;

  return {
    start,
    end,
    points: decimatePreservingPeaks(raw, MAX_DRAWN_POINTS),
    min: extent.min,
    max: extent.max,
    count: extent.count,
    medianDtMs
  };
}

/**
 * Peak-preserving decimation. It reduces canvas work only — the browser buffer, the CSV
 * export and the recorded files retain every sample.
 *
 * Averaging buckets would be the usual choice and is wrong here: it understates motion
 * extremes, and the extremes are the measurement. Each bucket contributes its first, its
 * minimum, its maximum and its last point, in time order, so the drawn envelope touches
 * every peak the full-rate series reaches.
 */
export function decimatePreservingPeaks(points: TracePoint[], maxPoints: number): TracePoint[] {
  if (points.length <= maxPoints) return points;
  const bucketCount = Math.max(1, Math.floor(maxPoints / 4));
  const bucketSize = points.length / bucketCount;
  const result: TracePoint[] = [];
  for (let bucket = 0; bucket < bucketCount; bucket++) {
    const from = Math.floor(bucket * bucketSize);
    const to = Math.min(points.length, Math.floor((bucket + 1) * bucketSize));
    if (from >= to) continue;
    let minPoint = points[from];
    let maxPoint = points[from];
    for (let index = from; index < to; index++) {
      if (points[index].v < minPoint.v) minPoint = points[index];
      if (points[index].v > maxPoint.v) maxPoint = points[index];
    }
    const selected = [points[from], minPoint, maxPoint, points[to - 1]].sort((a, b) => a.t - b.t);
    for (const point of selected) if (result[result.length - 1] !== point) result.push(point);
  }
  return result;
}

/**
 * Vertical scale for a facet.
 *
 * Auto scale is symmetric about zero: a vessel oscillates about an equilibrium, and an
 * asymmetric axis makes a centred signal look biased. Heading is exempt — it is a bearing
 * on a fixed 0–360 circle, where a "half span about zero" has no meaning.
 */
export function resolveScale(
  series: TraceSeries | null,
  channel: ChannelDescriptor,
  mode: ScaleMode
): TraceScale {
  if (channel.key === "yawDeg") return { min: 0, max: 360, circular: true };
  if (mode === "fixed" || !series) {
    return { min: -channel.fixedHalfSpan, max: channel.fixedHalfSpan, circular: false };
  }
  const observed = Math.max(Math.abs(series.min), Math.abs(series.max));
  const half = Math.max(channel.minAutoHalfSpan, observed * 1.16);
  return { min: -half, max: half, circular: false };
}

/** Nearest drawn point to a timestamp, so the cursor always reports a real sample. */
export function nearestPoint(points: TracePoint[], ms: number): { point: TracePoint; index: number } | null {
  if (points.length === 0) return null;
  let bestIndex = 0;
  let bestDistance = Infinity;
  for (let index = 0; index < points.length; index++) {
    const distance = Math.abs(points[index].t - ms);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }
  return { point: points[bestIndex], index: bestIndex };
}

/**
 * A channel value with its unit, at the channel's own declared precision.
 *
 * The leading sign is printed deliberately. Canonical heave is POSITIVE DOWN, so the
 * sign of a heave reading is exactly the frame-convention question; suppressing it here
 * (while formatDeg/formatMeters and the extrema table both print it) made the same
 * number read "+0.031 m" in one view and "0.031 m" in another.
 */
export function formatChannel(value: number, channel: ChannelDescriptor, distanceUnit: DistanceUnit = "m"): string {
  if (!Number.isFinite(value)) return "--";
  if (channel.unit === "°") {
    const sign = value >= 0 ? "+" : "";
    return `${sign}${value.toFixed(channel.decimals)}°`;
  }
  return formatDistance(value, distanceUnit, channel.decimals);
}

/** Axis ticks drop a decimal: the scale needs magnitude, the readouts carry precision. */
export function formatTick(value: number, channel: ChannelDescriptor, distanceUnit: DistanceUnit = "m"): string {
  if (channel.unit === "°") {
    const decimals = Math.abs(value) >= 10 ? 0 : Math.max(1, channel.decimals - 1);
    return `${value.toFixed(decimals)}°`;
  }
  // Ticks never carry a sign, and the converted magnitude is what belongs on the axis.
  const converted = convertDistance(value, distanceUnit);
  const decimals = Math.abs(converted) >= 10 ? 0 : Math.max(1, distanceUnit === "cm" ? 0 : channel.decimals - 1);
  return converted.toFixed(decimals);
}
