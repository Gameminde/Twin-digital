import type { AttitudeSample } from "@sbg-ops/types";
import { sampleClockMs, sameClockDomain } from "./scientificTime";

export const DEFAULT_BUFFER_WINDOW_MS = 60 * 1000;
// 12k keeps a full 60-second window at 200 Hz sbgECom motion-log rate (~12k samples).
// Keeping the UI history bounded protects the browser from memory bloat and V8 heap exhaustion,
// while scientific recording on disk inside the agent remains complete and untouched.
export const DEFAULT_HARD_SAMPLE_LIMIT = 12_000;

/**
 * UI-only history buffer. The agent records every scientific sample independently;
 * this helper only bounds the browser history used by plots.
 *
 * THE TRIM MUST USE THE SAMPLE CLOCK, NOT THE HOST CLOCK.
 *
 * This function used to compare `sample.hostTimestampMs` — the browser's wall clock at
 * receive time — while every consumer downstream windows on the `sampleClock` basis defined
 * in `scientificTime.ts`. On a live sbgECom run the two happen to agree to within a few
 * milliseconds, which is why the mismatch survived. On a REPLAY they do not: the replay
 * engine re-emits historical samples whose `hostTimestampMs` is the original acquisition
 * time (hours or days old) while appending them now, in replay order. A single replayed
 * sample therefore sets a cutoff far in the past, the loop evicts nothing, and the buffer
 * silently grows past its window holding an unbounded history; the mirror case — a live
 * sample following replayed ones — evicts the entire history at once.
 *
 * The `hardSampleLimit` backstop hides both failure modes from memory monitoring, so the
 * visible symptom is not a crash but a plot window that quietly disagrees with the timing
 * panel beside it. Using `sampleClockMs` puts the trim on the same axis as everything that
 * reads the result.
 *
 * A clock-domain guard is also required, for the reason spelled out on
 * `samplesInClockWindow`: when the batch crosses a domain boundary (a replay start, a
 * device reboot), trimming against the previous contents' clock is meaningless because the
 * two sets do not share an origin. In that case the caller's fresh batch is authoritative
 * and the stale history is dropped rather than compared.
 */
export function appendTelemetryBatch(
  previous: AttitudeSample[],
  batch: AttitudeSample[],
  bufferWindowMs = DEFAULT_BUFFER_WINDOW_MS,
  hardSampleLimit = DEFAULT_HARD_SAMPLE_LIMIT
): AttitudeSample[] {
  if (batch.length === 0) return previous;
  const newest = batch[batch.length - 1];

  // Crossing a clock domain means the old history cannot be ordered against the new
  // samples, so keeping any of it would draw a discontinuous axis as a continuous one.
  const previousTail = previous.length > 0 ? previous[previous.length - 1] : undefined;
  const comparable = previousTail !== undefined && sameClockDomain(previousTail, newest);
  const base = comparable ? previous : [];

  const cutoff = sampleClockMs(newest) - bufferWindowMs;
  let first = 0;
  while (first < base.length && sampleClockMs(base[first]) < cutoff) first++;
  const kept = first > 0 ? base.slice(first) : base;
  const combined = kept.concat(batch);
  return combined.length > hardSampleLimit ? combined.slice(-hardSampleLimit) : combined;
}
