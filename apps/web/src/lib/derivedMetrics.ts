import type { AttitudeSample, ProtocolType, SerialConnectionState } from "@sbg-ops/types";
import { sampleClock, samplesInClockWindow } from "./scientificTime.js";

/**
 * Metrics derived from data the agent actually reports.
 *
 * Every function here replaces a value that was previously hardcoded in the UI
 * ("LINK INTEGRITY 100.0%", "SAMPLE DRIFT < 0.5 ms", "40.0 Hz"). They all return
 * null rather than a plausible-looking number when the inputs cannot support one.
 */

/** Protocols that deliver one ASCII line per sample, where frames/lines is a real yield. */
const LINE_BASED_PROTOCOLS: readonly ProtocolType[] = ["tss1", "nmea"] as const;

export interface DecodeYield {
  /** framesDecoded / linesReceived, clamped to [0, 1]. */
  ratio: number;
  framesDecoded: number;
  linesReceived: number;
  /** Lines that arrived but produced no sample. */
  rejected: number;
}

/**
 * Fraction of received lines that decoded into samples.
 *
 * Only meaningful for line-delimited protocols. sbgECom is a binary framed protocol
 * where `linesReceived` is not a denominator, so this returns null there and the UI
 * shows the raw counters instead of inventing a percentage.
 */
export function decodeYield(serial: SerialConnectionState | undefined): DecodeYield | null {
  if (!serial) return null;
  if (!LINE_BASED_PROTOCOLS.includes(serial.detectedProtocol)) return null;
  const linesReceived = serial.linesReceived;
  const framesDecoded = serial.framesDecoded;
  if (!Number.isFinite(linesReceived) || linesReceived <= 0) return null;
  if (!Number.isFinite(framesDecoded) || framesDecoded < 0) return null;
  const ratio = Math.min(1, framesDecoded / linesReceived);
  return { ratio, framesDecoded, linesReceived, rejected: Math.max(0, linesReceived - framesDecoded) };
}

export interface IntervalStats {
  /** Median inter-SAMPLE interval over the window, in ms. */
  medianMs: number;
  p95Ms: number;
  /** p95 - median: how far the tail runs from the typical interval. */
  jitterMs: number;
  /** Largest single gap, which is what a dropout looks like. */
  maxGapMs: number;
  /** Number of inter-sample intervals that contributed. */
  intervals: number;
  /**
   * Deltas that were <= 0 (duplicate clock, out-of-order arrival) or non-finite.
   * A non-zero value is a clock-integrity signal, not a jitter measurement.
   */
  rejected: number;
  /**
   * The transport (host chunk) period, for protocols that timestamp per chunk rather
   * than per sample. This is NOT the sample period; see intervalStats for why it differs.
   */
  chunkPeriodMs: number | null;
}

/**
 * Inter-sample interval statistics on the best available clock.
 *
 * LINE-BASED PROTOCOLS (TSS1/NMEA) CARRY NO PER-SAMPLE CLOCK. The agent stamps one
 * hostMonotonicMs per serial `data` event and copies it onto every line decoded from that
 * chunk, so N samples share one timestamp and a naive delta is either 0 (dropped) or the
 * CHUNK period. Reported as a sample interval that is high by the chunk factor and
 * structurally incapable of showing the irregularity it exists to show, because chunk
 * boundaries are the most regular quantity in the system.
 *
 * The agent records how many lines shared each chunk (`hostChunkSampleCount`), so the
 * chunk period is divided by the mean lines-per-chunk to recover the sample period.
 * For sbgECom the clock is per-sample device time and the weighting is a no-op.
 *
 * Neither this nor any other panel is a drift measurement against a reference clock.
 */
export function intervalStats(samples: AttitudeSample[], windowSec: number): IntervalStats | null {
  if (samples.length < 3 || !Number.isFinite(windowSec) || windowSec <= 0) return null;

  const reference = samples[samples.length - 1];
  const inWindow = samplesInClockWindow(samples, reference, windowSec);
  if (inWindow.length < 3) return null;

  // Single pass. `prev.count` is the number of lines that shared the PREVIOUS sample's
  // host clock; `count` is the number that share THIS sample's. The elapsed span between
  // two distinct clock values is divided by the mean lines-per-clock so the result is a
  // per-sample interval, whether the clock is per-sample (sbgECom device time) or
  // per-chunk (TSS1/NMEA host monotonic). In-chunk duplicates have delta 0 and are not
  // emitted as intervals — they are transport batching, not samples.
  const intervals: number[] = [];
  const chunkDeltas: number[] = [];
  let rejected = 0;
  let prev: { ms: number; count: number } | undefined;

  for (const sample of inWindow) {
    const clock = sampleClock(sample);
    const count = Math.max(1, sample.hostChunkSampleCount ?? 1);
    if (prev) {
      const span = clock.ms - prev.ms;
      if (span > 0) {
        const meanCount = Math.max(1, (count + prev.count) / 2);
        intervals.push(span / meanCount);
        chunkDeltas.push(span);
      } else if (span < 0) {
        rejected++;
      }
    }
    prev = { ms: clock.ms, count };
  }

  if (intervals.length < 2) return null;
  intervals.sort((a, b) => a - b);
  const medianMs = quantileSorted(intervals, 0.5);
  const p95Ms = quantileSorted(intervals, 0.95);
  chunkDeltas.sort((a, b) => a - b);

  return {
    medianMs,
    p95Ms,
    jitterMs: Math.max(0, p95Ms - medianMs),
    maxGapMs: intervals[intervals.length - 1],
    intervals: intervals.length,
    rejected,
    chunkPeriodMs: chunkDeltas.length >= 2 ? quantileSorted(chunkDeltas, 0.5) : null
  };
}

/** Linear-interpolated quantile of an already-ascending array. */
export function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];
  const position = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

/**
 * Actual time span covered by a sample array, in seconds.
 *
 * The UI previously labelled `samples.slice(-300)` as a "30s" window, which is 7.5 s at
 * 40 Hz and 1.5 s at 200 Hz. Any label describing a span must come from the clock.
 */
export function windowSpanSec(samples: AttitudeSample[]): number | null {
  if (samples.length < 2) return null;
  const first = sampleClock(samples[0]);
  const last = sampleClock(samples[samples.length - 1]);
  if (first.basis === "none" || first.basis !== last.basis) return null;
  if (!Number.isFinite(first.ms) || !Number.isFinite(last.ms)) return null;
  const span = (last.ms - first.ms) / 1000;
  return span > 0 ? span : null;
}

export interface Extent {
  min: number;
  max: number;
  count: number;
}

/**
 * Single-pass min/max.
 *
 * Replaces `Math.min(...arr)` / `Math.max(...arr)`, which passes every element as a
 * function argument and throws RangeError once the buffer is large enough — reachable
 * here at 200 Hz over a 5-minute window.
 */
export function extentOf(values: readonly number[]): Extent | null {
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    if (value < min) min = value;
    if (value > max) max = value;
    count++;
  }
  return count > 0 ? { min, max, count } : null;
}

/**
 * Extent of one numeric channel across samples inside a time window, in one pass.
 *
 * The window is anchored on the LAST sample's clock and restricted to samples sharing
 * both its log family and its clock basis. Without the basis restriction, a run whose
 * timing basis upgrades mid-stream (device-relative -> absolute UTC, or UTC lost and
 * cleared) makes every retained sample satisfy `t >= start` because the two domains
 * differ by ~1.77e12 ms, so a declared 30 s window silently measures the whole buffer.
 */
export function extentInWindow(
  samples: AttitudeSample[],
  key: keyof AttitudeSample,
  windowSec: number
): Extent | null {
  if (samples.length === 0 || !Number.isFinite(windowSec) || windowSec <= 0) return null;
  return extentOfWindow(samplesInClockWindow(samples, samples[samples.length - 1], windowSec), key);
}

/**
 * Min/max/count of one channel over samples ALREADY filtered to the analysis window.
 *
 * `extentInWindow` re-filters on every call, which is the right default for a single
 * ad-hoc query and the wrong one inside a loop: the extrema table asks for six channels in
 * a row, so the same twelve-thousand-sample window was re-derived six times per render.
 * Callers that already hold the window pass it here and the filter runs once.
 */
export function extentOfWindow(windowSamples: AttitudeSample[], key: keyof AttitudeSample): Extent | null {
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  for (const sample of windowSamples) {
    const value = sample[key];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (value < min) min = value;
    if (value > max) max = value;
    count++;
  }
  return count > 0 ? { min, max, count } : null;
}

/**
 * Zero crossings of a channel within a time window, with the span that was measured.
 *
 * Returning the span alongside the count is deliberate: the caller cannot label the
 * result without it, which is how the "(30s)" mislabel happened.
 */
export function zeroCrossings(
  samples: AttitudeSample[],
  key: keyof AttitudeSample,
  windowSec: number
): { crossings: number; spanSec: number } | null {
  if (samples.length < 2 || !Number.isFinite(windowSec) || windowSec <= 0) return null;
  return zeroCrossingsInWindow(
    samplesInClockWindow(samples, samples[samples.length - 1], windowSec),
    key
  );
}

/**
 * Zero crossings over samples ALREADY filtered to the analysis window.
 *
 * Same reason as `extentOfWindow`: the extrema table calls this once per channel, and each
 * call used to rebuild the identical window.
 */
export function zeroCrossingsInWindow(
  inWindow: AttitudeSample[],
  key: keyof AttitudeSample
): { crossings: number; spanSec: number } | null {
  if (inWindow.length < 2) return null;

  // A BEARING is not a signed signal. Heading lives on [0, 360), so it is never negative
  // and a plain sign-change test can only ever return 0 — a vessel yawing back and forth
  // across North reported no crossings at all. For a circular channel the crossings that
  // matter are of the DEVIATION from the circular mean, which is what "the bow swung past
  // the centreline" actually means.
  const isCircular = key === "yawDeg";
  let centre = 0;
  if (isCircular) {
    const mean = circularMeanDegrees(inWindow.map((s) => s[key] as number));
    if (mean === null) return null;
    centre = mean;
  }

  let crossings = 0;
  let previous: number | undefined;
  let firstClock: number | undefined;
  let lastClock: number | undefined;

  for (const sample of inWindow) {
    const clock = sampleClock(sample);
    const raw = sample[key];
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
    const value = isCircular ? wrapDeg(raw - centre) : raw;
    if (firstClock === undefined) firstClock = clock.ms;
    lastClock = clock.ms;
    if (previous !== undefined && ((previous < 0 && value >= 0) || (previous >= 0 && value < 0))) crossings++;
    previous = value;
  }

  if (firstClock === undefined || lastClock === undefined || lastClock <= firstClock) return null;
  return { crossings, spanSec: (lastClock - firstClock) / 1000 };
}

/** Wrap a degree delta into (-180, +180]. */
function wrapDeg(delta: number): number {
  const wrapped = (((delta + 180) % 360) + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/**
 * Circular peak-to-peak of a bearing channel, in degrees.
 *
 * Heading lives on [0, 360), so linear `max - min` is meaningless: a vessel swinging 1 deg
 * either side of North produces min 0.5 / max 359.5 and a naive subtraction reports 359 deg
 * of travel for a 1 deg motion. The angular span is the complement of the largest empty
 * gap between consecutive bearings, which is the definition of the shortest arc containing
 * all of them. Returns null when there are fewer than two finite bearings.
 */
export function circularPeakToPeak(values: readonly number[]): number | null {
  const angles: number[] = [];
  for (const value of values) {
    if (Number.isFinite(value)) angles.push(((value % 360) + 360) % 360);
  }
  if (angles.length < 2) return null;
  angles.sort((a, b) => a - b);

  let largestGap = angles[0] + 360 - angles[angles.length - 1];
  for (let i = 1; i < angles.length; i++) {
    const gap = angles[i] - angles[i - 1];
    if (gap > largestGap) largestGap = gap;
  }
  const span = 360 - largestGap;
  // A single bearing repeated covers no arc; two antipodal bearings cover exactly 180.
  return span > 0 && Number.isFinite(span) ? Math.min(span, 360) : null;
}

/**
 * Circular mean of a bearing channel, in degrees.
 * The arithmetic mean of 359 and 1 is 180, which points the vessel exactly backwards.
 */
export function circularMeanDegrees(values: readonly number[]): number | null {
  let sinSum = 0;
  let cosSum = 0;
  let count = 0;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    const rad = (value * Math.PI) / 180;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
    count++;
  }
  if (count === 0 || (Math.abs(sinSum) < 1e-12 && Math.abs(cosSum) < 1e-12)) return null;
  return (((Math.atan2(sinSum, cosSum) * 180) / Math.PI) % 360 + 360) % 360;
}

export function formatPercent(ratio: number | null | undefined, decimals = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "--";
  return `${(ratio * 100).toFixed(decimals)}%`;
}

export function formatMs(ms: number | null | undefined, decimals = 2): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "--";
  return `${ms.toFixed(decimals)} ms`;
}

export function formatHz(hz: number | null | undefined, decimals = 1): string {
  if (hz === null || hz === undefined || !Number.isFinite(hz) || hz <= 0) return "--";
  return `${hz.toFixed(decimals)} Hz`;
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "--";
  return value.toLocaleString();
}
