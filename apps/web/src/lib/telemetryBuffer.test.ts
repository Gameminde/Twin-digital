import { describe, expect, it } from "vitest";
import type { AttitudeSample } from "@sbg-ops/types";
import { appendTelemetryBatch } from "./telemetryBuffer";

function sample(hostTimestampMs: number): AttitudeSample {
  return { source: "rs232-tss1", hostTimestampMs, quality: "good", raw: String(hostTimestampMs) };
}

/**
 * A sample carrying an explicit SBG device clock, which is the basis every consumer
 * downstream windows on.
 *
 * `sampleClock` reads `scientificTimestampUs` first (sbg-utc) and falls back to
 * `deviceTimestampExtendedUs` (sbg-device); it does NOT read `deviceUtcTimestampUs`. The
 * fixture sets both of the fields it actually consults so the test exercises the real
 * selection order rather than an assumed one.
 */
function deviceSample(hostTimestampMs: number, deviceUs: number): AttitudeSample {
  return {
    source: "rs232-sbgecom",
    hostTimestampMs,
    deviceTimestampUs: deviceUs,
    deviceTimestampExtendedUs: deviceUs,
    scientificTimestampUs: deviceUs,
    timingBasis: "sbg-device-utc",
    timingQuality: "precise",
    quality: "good",
    raw: String(deviceUs)
  };
}

describe("appendTelemetryBatch", () => {
  it("preserves every UI sample in a flushed batch", () => {
    const result = appendTelemetryBatch([sample(1000)], [sample(1025), sample(1050), sample(1075)], 10_000, 100);
    expect(result.map((item) => item.hostTimestampMs)).toEqual([1000, 1025, 1050, 1075]);
  });

  it("trims samples outside the configured time window", () => {
    const result = appendTelemetryBatch([sample(0), sample(1000), sample(2000)], [sample(5000)], 3000, 100);
    expect(result.map((item) => item.hostTimestampMs)).toEqual([2000, 5000]);
  });

  it("enforces the hard browser-history limit without changing newest ordering", () => {
    const result = appendTelemetryBatch([sample(1), sample(2), sample(3)], [sample(4), sample(5)], 10_000, 3);
    expect(result.map((item) => item.hostTimestampMs)).toEqual([3, 4, 5]);
  });

  /**
   * The regression suite below exists because the trim used `hostTimestampMs` while every
   * consumer windows on the sample clock. The two coincide on a live run and diverge by
   * hours on a replay, which is exactly the case no test covered.
   */
  describe("clock-domain correctness", () => {
    it("trims on the device clock, not the browser receive clock", () => {
      // Device clock advances 10 s between the oldest and newest sample, but the host
      // timestamps are all within 3 ms of each other (a burst delivered in one chunk).
      // Trimming on the host clock keeps everything; trimming on the device clock — which
      // is what the plots actually use — must evict the first two.
      const older = deviceSample(1_700_000_000_000, 1_000_000);
      const middle = deviceSample(1_700_000_000_001, 6_000_000);
      const newest = deviceSample(1_700_000_000_002, 11_000_000);

      const result = appendTelemetryBatch([older, middle], [newest], 3_000, 1000);

      // Window is 3 s on the device clock; only the sample at 11 s survives the cutoff of 8 s.
      expect(result).toHaveLength(1);
      expect(result[0]).toBe(newest);
    });

    it("does not let a replayed sample evict live history it cannot be compared against", () => {
      // Live history on the device clock...
      const live = [deviceSample(1_700_000_000_000, 1_000_000), deviceSample(1_700_000_000_010, 2_000_000)];
      // ...then a replay batch on a DIFFERENT clock domain (host-chunk basis, no device time).
      // Comparing across the boundary is meaningless, so the fresh batch wins and the
      // incomparable history is dropped rather than silently ordered against it.
      const replayed = sample(1_600_000_000_000);
      const result = appendTelemetryBatch(live, [replayed], 60_000, 1000);

      expect(result).toHaveLength(1);
      expect(result[0]).toBe(replayed);
    });

    it("keeps history when the batch continues the same clock domain", () => {
      const older = deviceSample(1_700_000_000_000, 1_000_000);
      const newer = deviceSample(1_700_000_000_500, 1_500_000);
      const result = appendTelemetryBatch([older], [newer], 60_000, 1000);

      // Same basis, inside the window: nothing may be dropped.
      expect(result).toHaveLength(2);
      expect(result[0]).toBe(older);
      expect(result[1]).toBe(newer);
    });

    it("starts from an empty history without throwing", () => {
      const first = deviceSample(1_700_000_000_000, 1_000_000);
      expect(appendTelemetryBatch([], [first], 60_000, 1000)).toEqual([first]);
    });

    it("returns the previous array unchanged for an empty batch", () => {
      const previous = [deviceSample(1_700_000_000_000, 1_000_000)];
      // Identity, not just equality: a new array here would trigger a pointless re-render
      // on every flush tick that had nothing to add.
      expect(appendTelemetryBatch(previous, [], 60_000, 1000)).toBe(previous);
    });
  });
});
