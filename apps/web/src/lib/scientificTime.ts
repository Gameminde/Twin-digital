import type { AttitudeSample } from "@sbg-ops/types";

/**
 * Which physical clock a sample's plotting time came from.
 *
 * These domains are numerically INCOMPATIBLE: an SBG absolute UTC epoch is ~1.77e12 ms
 * since 1970, while an SBG device-relative clock is ~1e5 ms since power-on. Subtracting
 * one from the other produces a ~56-year "interval", and using one as the window anchor
 * for the other makes every `t >= start` comparison pass, silently widening a declared
 * 30 s window to the whole retained buffer. Any code that windows, differences or plots
 * samples must therefore keep one basis, which is why the basis travels with the value
 * instead of being re-guessable from it.
 */
export type ClockBasisKey = "sbg-utc" | "sbg-device" | "host-monotonic" | "host-wall" | "none";

export interface SampleClock {
  /** Milliseconds in the clock's own domain; NaN when the sample carries no usable clock. */
  ms: number;
  basis: ClockBasisKey;
}

/** True only for bases that are an absolute wall-clock epoch and may be rendered as UTC. */
export function isAbsoluteWallClock(basis: ClockBasisKey): boolean {
  return basis === "sbg-utc" || basis === "host-wall";
}

/**
 * Best available time axis for scientific plotting/rate calculations, WITH its basis.
 * Absolute SBG UTC wins; otherwise the unwrapped SBG device clock, then host monotonic
 * receive time, with host wall-clock receive time as the final fallback.
 *
 * Every branch is `Number.isFinite`-guarded. A `null`/`NaN` field arriving from decoded
 * JSON must never become `0`, because an epoch-anchored window would then accept every
 * sample in the buffer and label the whole thing "last 30 s".
 */
export function sampleClock(sample: AttitudeSample): SampleClock {
  const us = sample.scientificTimestampUs;
  if (us !== undefined && Number.isFinite(us)) return { ms: us / 1000, basis: "sbg-utc" };

  const ext = sample.deviceTimestampExtendedUs;
  if (ext !== undefined && Number.isFinite(ext)) return { ms: ext / 1000, basis: "sbg-device" };

  const mono = sample.hostMonotonicMs;
  if (mono !== undefined && Number.isFinite(mono)) return { ms: mono, basis: "host-monotonic" };

  const wall = sample.hostTimestampMs;
  if (wall !== undefined && Number.isFinite(wall)) return { ms: wall, basis: "host-wall" };

  return { ms: Number.NaN, basis: "none" };
}

/**
 * Milliseconds on the best available clock. Returns NaN rather than a plausible number
 * when the sample carries no finite clock, so callers drop the sample instead of
 * anchoring a window on it.
 */
export function sampleClockMs(sample: AttitudeSample): number {
  return sampleClock(sample).ms;
}

export function clockBasisKey(sample: AttitudeSample): ClockBasisKey {
  return sampleClock(sample).basis;
}

/** True when both samples may share a time axis. */
export function sameClockDomain(a: AttitudeSample, b: AttitudeSample): boolean {
  const ka = clockBasisKey(a);
  return ka !== "none" && ka === clockBasisKey(b);
}

/**
 * Keep independent sbgECom log families from corrupting one another's rate estimate.
 *
 * `originalSource` is consulted first because the replay engine relabels every emitted
 * sample as `source: "replay"` and preserves the true origin in `originalSource`. Without
 * that, replaying a session that logged EKF_EULER and SHIP_MOTION at 100 Hz each collapses
 * both families into one key and reports a single ~200 Hz instrument.
 */
export function sampleFamilyKey(sample: AttitudeSample): string {
  const origin = sample.originalSource ?? sample.source;
  if (origin !== "rs232-sbgecom") return origin;
  const log = sample.status?.split(/[;:]/, 1)[0] || "SBGECOM";
  return `${origin}:${log}`;
}

/**
 * One filter for both guards a windowed statistic needs: same log family, same clock
 * domain, AND the same device-time epoch. Returns the samples that may legitimately share
 * the reference sample's axis.
 *
 * THE EPOCH GUARD IS NOT REDUNDANT WITH THE BASIS GUARD. A sensor reboot leaves the basis
 * at "sbg-device" but restarts the device clock near zero, so pre-reset samples carry a
 * much LARGER millisecond value than post-reset ones. Basis alone therefore passes them
 * all, every one satisfies `clock.ms >= start`, and a 30 s window quietly fills with 30
 * minutes of pre-reset history — an inverted time axis rather than an obvious error.
 */
export function samplesInClockWindow(
  samples: AttitudeSample[],
  reference: AttitudeSample,
  windowSec: number
): AttitudeSample[] {
  const refClock = sampleClock(reference);
  if (!Number.isFinite(refClock.ms)) return [];
  const family = sampleFamilyKey(reference);
  const basis = refClock.basis;
  const epoch = reference.deviceTimeEpoch;
  const start = refClock.ms - windowSec * 1000;

  const kept: AttitudeSample[] = [];
  for (const sample of samples) {
    if (sampleFamilyKey(sample) !== family) continue;
    if (sample.deviceTimeEpoch !== epoch) continue;
    const clock = sampleClock(sample);
    if (clock.basis !== basis || !Number.isFinite(clock.ms)) continue;
    if (clock.ms < start) continue;
    kept.push(sample);
  }
  return kept;
}
