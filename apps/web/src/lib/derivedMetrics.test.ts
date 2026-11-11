import { describe, expect, it } from "vitest";
import type { AttitudeSample, SerialConnectionState } from "@sbg-ops/types";
import {
  decodeYield,
  extentInWindow,
  extentOf,
  formatHz,
  formatMs,
  formatPercent,
  intervalStats,
  quantileSorted,
  windowSpanSec,
  zeroCrossings
} from "./derivedMetrics";

function serial(overrides: Partial<SerialConnectionState> = {}): SerialConnectionState {
  return {
    enabled: true,
    port: "COM7",
    baudRate: 115200,
    dataBits: 8,
    parity: "none",
    stopBits: 1,
    open: true,
    detectedProtocol: "tss1",
    bytesReceived: 4096,
    linesReceived: 1000,
    framesDecoded: 994,
    ...overrides
  };
}

/** 40 Hz stream on the host monotonic clock. */
function stream(count: number, periodMs = 25, startMs = 0): AttitudeSample[] {
  const samples: AttitudeSample[] = [];
  for (let index = 0; index < count; index++) {
    samples.push({
      source: "rs232-tss1",
      hostTimestampMs: 1_700_000_000_000 + startMs + index * periodMs,
      hostMonotonicMs: startMs + index * periodMs,
      rollDeg: Math.sin(index / 4),
      quality: "good",
      raw: "tss1"
    });
  }
  return samples;
}

describe("decodeYield", () => {
  it("computes a real yield from frames and lines", () => {
    const result = decodeYield(serial());
    expect(result).not.toBeNull();
    expect(result!.ratio).toBeCloseTo(0.994, 6);
    expect(result!.rejected).toBe(6);
  });

  it("returns null instead of a percentage when no lines have arrived", () => {
    // This is the case the hardcoded "LINK INTEGRITY 100.0%" got wrong: a closed port
    // with zero traffic was reported as a perfect link.
    expect(decodeYield(serial({ linesReceived: 0, framesDecoded: 0 }))).toBeNull();
  });

  it("returns null for binary framed protocols where lines are not a denominator", () => {
    expect(decodeYield(serial({ detectedProtocol: "sbgecom" }))).toBeNull();
    expect(decodeYield(serial({ detectedProtocol: "none" }))).toBeNull();
    expect(decodeYield(serial({ detectedProtocol: "unknown" }))).toBeNull();
  });

  it("clamps a yield above one rather than reporting more than 100%", () => {
    expect(decodeYield(serial({ framesDecoded: 1200 }))!.ratio).toBe(1);
  });

  it("returns null for an absent connection state", () => {
    expect(decodeYield(undefined)).toBeNull();
  });
});

describe("intervalStats", () => {
  it("recovers the nominal interval of a clean stream", () => {
    const stats = intervalStats(stream(200), 30);
    expect(stats).not.toBeNull();
    expect(stats!.medianMs).toBeCloseTo(25, 6);
    expect(stats!.jitterMs).toBeCloseTo(0, 6);
  });

  it("surfaces a dropout as a max gap", () => {
    // A single long gap is a dropout, not jitter: it sits above p95, so it must be
    // reported by maxGapMs. Folding it into a spread statistic would hide it.
    const samples = [...stream(100), ...stream(100, 25, 25 * 100 + 500)];
    const stats = intervalStats(samples, 60);
    expect(stats!.maxGapMs).toBeGreaterThan(400);
    expect(stats!.medianMs).toBeCloseTo(25, 6);
  });

  it("reports non-zero jitter only when the routine intervals themselves spread", () => {
    // 90% of intervals at 25 ms with a 10% tail at 40 ms: median 25, p95 40, jitter 15.
    const samples: AttitudeSample[] = [];
    let clock = 0;
    for (let index = 0; index < 200; index++) {
      clock += index % 10 === 0 ? 40 : 25;
      samples.push({
        source: "rs232-tss1",
        hostTimestampMs: 1_700_000_000_000 + clock,
        hostMonotonicMs: clock,
        rollDeg: 0,
        quality: "good",
        raw: "tss1"
      });
    }
    const stats = intervalStats(samples, 60);
    expect(stats!.medianMs).toBeCloseTo(25, 6);
    expect(stats!.p95Ms).toBeCloseTo(40, 6);
    expect(stats!.jitterMs).toBeCloseTo(15, 6);
  });

  it("returns null when there is not enough data to measure an interval", () => {
    expect(intervalStats(stream(1), 30)).toBeNull();
    expect(intervalStats(stream(2), 30)).toBeNull();
    expect(intervalStats([], 30)).toBeNull();
  });

  it("returns null for a non-positive window", () => {
    expect(intervalStats(stream(50), 0)).toBeNull();
    expect(intervalStats(stream(50), -5)).toBeNull();
  });
});

describe("quantileSorted", () => {
  it("interpolates between neighbours", () => {
    expect(quantileSorted([0, 10], 0.5)).toBe(5);
    expect(quantileSorted([1, 2, 3, 4], 0.5)).toBeCloseTo(2.5, 6);
  });

  it("clamps out-of-range quantiles to the ends", () => {
    expect(quantileSorted([1, 2, 3], -1)).toBe(1);
    expect(quantileSorted([1, 2, 3], 5)).toBe(3);
  });
});

describe("windowSpanSec", () => {
  it("measures the real span rather than assuming a sample count", () => {
    // 300 samples at 40 Hz is 7.475 s, not the 30 s the UI used to claim.
    expect(windowSpanSec(stream(300))!).toBeCloseTo(7.475, 3);
  });

  it("returns null when a span cannot be measured", () => {
    expect(windowSpanSec([])).toBeNull();
    expect(windowSpanSec(stream(1))).toBeNull();
  });
});

describe("extentOf", () => {
  it("finds min and max in a single pass", () => {
    expect(extentOf([3, -1, 7, 0])).toEqual({ min: -1, max: 7, count: 4 });
  });

  it("skips non-finite values", () => {
    expect(extentOf([NaN, 2, Infinity, 5])).toEqual({ min: 2, max: 5, count: 2 });
  });

  it("returns null when nothing is measurable", () => {
    expect(extentOf([])).toBeNull();
    expect(extentOf([NaN, Infinity])).toBeNull();
  });

  it("handles an array far larger than the call-argument limit", () => {
    // Math.min(...arr) throws RangeError around this size, which is reachable at 200 Hz.
    const values = new Array(500_000);
    for (let index = 0; index < values.length; index++) values[index] = index % 1000;
    const extent = extentOf(values);
    expect(extent).toEqual({ min: 0, max: 999, count: 500_000 });
  });
});

describe("extentInWindow", () => {
  it("restricts the extent to the requested window", () => {
    const samples = stream(400);
    const all = extentInWindow(samples, "rollDeg", 3600);
    const recent = extentInWindow(samples, "rollDeg", 1);
    expect(all!.count).toBe(400);
    expect(recent!.count).toBeLessThan(50);
  });

  it("returns null when the channel is absent from every sample", () => {
    expect(extentInWindow(stream(50), "yawDeg", 30)).toBeNull();
  });
});

describe("zeroCrossings", () => {
  it("counts sign changes and reports the span it measured", () => {
    const samples: AttitudeSample[] = [-1, 1, -1, 1].map((value, index) => ({
      source: "rs232-tss1",
      hostTimestampMs: 1_700_000_000_000 + index * 1000,
      hostMonotonicMs: index * 1000,
      rollDeg: value,
      quality: "good",
      raw: "tss1"
    }));
    const result = zeroCrossings(samples, "rollDeg", 60);
    expect(result!.crossings).toBe(3);
    expect(result!.spanSec).toBeCloseTo(3, 6);
  });

  it("returns null rather than a count with an unknown span", () => {
    expect(zeroCrossings(stream(1), "rollDeg", 30)).toBeNull();
  });
});

describe("formatters", () => {
  it("return the not-measured sentinel instead of a plausible number", () => {
    expect(formatPercent(null)).toBe("--");
    expect(formatPercent(undefined)).toBe("--");
    expect(formatMs(null)).toBe("--");
    expect(formatHz(null)).toBe("--");
    expect(formatHz(0)).toBe("--");
  });

  it("format real values with fixed precision", () => {
    expect(formatPercent(0.994)).toBe("99.4%");
    expect(formatMs(0.4231)).toBe("0.42 ms");
    expect(formatHz(40.02)).toBe("40.0 Hz");
  });
});
