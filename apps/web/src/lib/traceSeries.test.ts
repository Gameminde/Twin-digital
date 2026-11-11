import { describe, expect, it } from "vitest";
import type { AttitudeSample } from "@sbg-ops/types";
import { MOTION_CHANNELS, type ChannelDescriptor } from "./channelDisplay.js";
import {
  buildSeries,
  decimatePreservingPeaks,
  formatChannel,
  formatTick,
  nearestPoint,
  resolveScale,
  type TracePoint
} from "./traceSeries.js";

const ROLL = channel("rollDeg");
const HEAVE = channel("heaveM");
const YAW = channel("yawDeg");

function channel(key: string): ChannelDescriptor {
  const found = MOTION_CHANNELS.find((candidate) => candidate.key === key);
  if (!found) throw new Error(`no descriptor for ${key}`);
  return found;
}

/** A sample carrying only a host clock and the fields under test. */
function sample(hostTimestampMs: number, values: Partial<AttitudeSample> = {}): AttitudeSample {
  return { hostTimestampMs, source: "rs232-nmea", quality: "good", ...values } as AttitudeSample;
}

describe("buildSeries", () => {
  it("returns null when fewer than two in-window samples carry the channel", () => {
    const samples = [sample(1000, { rollDeg: 1 }), sample(1100)];
    expect(buildSeries(samples, ROLL, 30)).toBeNull();
  });

  it("returns null for a channel no sample carries, rather than a flat line at zero", () => {
    const samples = [sample(1000, { rollDeg: 1 }), sample(1100, { rollDeg: 2 })];
    expect(buildSeries(samples, HEAVE, 30)).toBeNull();
  });

  it("excludes samples older than the window", () => {
    const samples = [
      sample(0, { rollDeg: 99 }),
      sample(59_000, { rollDeg: 1 }),
      sample(60_000, { rollDeg: 2 })
    ];
    const series = buildSeries(samples, ROLL, 30);
    expect(series).not.toBeNull();
    expect(series?.count).toBe(2);
    // The out-of-window 99° must not reach the extent, or the auto scale is set by data
    // that is no longer on screen.
    expect(series?.max).toBe(2);
  });

  it("skips non-finite readings without ending the series", () => {
    const samples = [
      sample(1000, { rollDeg: 1 }),
      sample(1100, { rollDeg: Number.NaN }),
      sample(1200, { rollDeg: 3 })
    ];
    const series = buildSeries(samples, ROLL, 30);
    expect(series?.count).toBe(2);
    expect(series?.points.map((point) => point.v)).toEqual([1, 3]);
  });

  it("takes the extent over every in-window sample, not the decimated subset", () => {
    // 20k samples with a single one-sample spike. Decimation must not be able to hide it
    // from the p-p readout even if it were dropped from the drawn points.
    const samples: AttitudeSample[] = [];
    for (let index = 0; index < 20_000; index++) {
      samples.push(sample(index * 25, { rollDeg: index === 7777 ? 12.5 : Math.sin(index / 40) }));
    }
    const series = buildSeries(samples, ROLL, 600);
    expect(series?.count).toBe(20_000);
    expect(series?.max).toBe(12.5);
  });

  it("does not throw on a buffer large enough to exceed the argument limit", () => {
    // Math.min(...arr) throws RangeError somewhere around 100k arguments; this is the
    // regression that motivated the single-pass extent.
    const samples: AttitudeSample[] = [];
    for (let index = 0; index < 200_000; index++) samples.push(sample(index * 5, { rollDeg: index % 7 }));
    expect(() => buildSeries(samples, ROLL, 3600)).not.toThrow();
    expect(buildSeries(samples, ROLL, 3600)?.max).toBe(6);
  });
});

describe("decimatePreservingPeaks", () => {
  const points: TracePoint[] = [];
  for (let index = 0; index < 10_000; index++) {
    points.push({ t: index, v: index === 4321 ? 50 : index === 8765 ? -50 : Math.sin(index / 30) });
  }

  it("returns the input untouched when it already fits", () => {
    const small = points.slice(0, 100);
    expect(decimatePreservingPeaks(small, 1600)).toBe(small);
  });

  it("keeps both extremes — a dropped peak would understate the motion", () => {
    const drawn = decimatePreservingPeaks(points, 1600);
    expect(drawn.length).toBeLessThanOrEqual(1600);
    expect(drawn.some((point) => point.v === 50)).toBe(true);
    expect(drawn.some((point) => point.v === -50)).toBe(true);
  });

  it("keeps the result in time order", () => {
    const drawn = decimatePreservingPeaks(points, 1600);
    for (let index = 1; index < drawn.length; index++) {
      expect(drawn[index].t).toBeGreaterThanOrEqual(drawn[index - 1].t);
    }
  });

  it("keeps the first and last points, so the trace spans the window", () => {
    const drawn = decimatePreservingPeaks(points, 1600);
    expect(drawn[0]).toBe(points[0]);
    expect(drawn[drawn.length - 1]).toBe(points[points.length - 1]);
  });

  it("selects real points rather than averaging them", () => {
    const drawn = decimatePreservingPeaks(points, 1600);
    const originals = new Set(points);
    expect(drawn.every((point) => originals.has(point))).toBe(true);
  });
});

describe("resolveScale", () => {
  it("gives heading the fixed compass circle and marks it circular", () => {
    expect(resolveScale(null, YAW, "auto")).toEqual({ min: 0, max: 360, circular: true });
  });

  it("uses the descriptor's fixed half-span in fixed mode", () => {
    const scale = resolveScale({ start: 0, end: 1, points: [], min: -0.001, max: 0.001, count: 2 }, HEAVE, "fixed");
    expect(scale).toEqual({ min: -HEAVE.fixedHalfSpan, max: HEAVE.fixedHalfSpan, circular: false });
  });

  it("stays symmetric about zero in auto mode so a centred signal does not look biased", () => {
    const scale = resolveScale({ start: 0, end: 1, points: [], min: -0.2, max: 4, count: 9 }, ROLL, "auto");
    expect(scale.min).toBeCloseTo(-scale.max, 12);
    expect(scale.max).toBeGreaterThanOrEqual(4);
  });

  it("never collapses below the descriptor's minimum half-span", () => {
    const scale = resolveScale({ start: 0, end: 1, points: [], min: 0, max: 0, count: 3 }, HEAVE, "auto");
    expect(scale.max).toBe(HEAVE.minAutoHalfSpan);
  });

  it("falls back to the fixed span when there is no series to measure", () => {
    expect(resolveScale(null, ROLL, "auto")).toEqual({ min: -ROLL.fixedHalfSpan, max: ROLL.fixedHalfSpan, circular: false });
  });
});

describe("nearestPoint", () => {
  const points: TracePoint[] = [
    { t: 100, v: 1 },
    { t: 200, v: 2 },
    { t: 300, v: 3 }
  ];

  it("returns null for an empty series", () => {
    expect(nearestPoint([], 150)).toBeNull();
  });

  it("snaps to the closest sample, so the cursor reports a measurement", () => {
    expect(nearestPoint(points, 260)?.point.v).toBe(3);
    expect(nearestPoint(points, 240)?.point.v).toBe(2);
  });

  it("clamps outside the range instead of extrapolating", () => {
    expect(nearestPoint(points, -5000)?.index).toBe(0);
    expect(nearestPoint(points, 5000)?.index).toBe(2);
  });
});

describe("formatting", () => {
  it("uses each channel's declared precision and unit, with the sign printed", () => {
    // The sign is printed deliberately: canonical heave is POSITIVE DOWN, so the sign of
    // a heave reading is exactly the frame-convention question. formatDeg, formatMeters
    // and the extrema table all print it; this view used to be the one that hid it.
    expect(formatChannel(1.234, ROLL)).toBe("+1.23°");
    expect(formatChannel(0.0123, HEAVE)).toBe("+0.012 m");
    expect(formatChannel(-0.0123, HEAVE)).toBe("-0.012 m");
  });

  it("reports a non-finite value as absent rather than as NaN", () => {
    expect(formatChannel(Number.NaN, ROLL)).toBe("--");
  });

  it("drops a decimal for ticks and all of them past ten", () => {
    expect(formatTick(2.5, ROLL)).toBe("2.5°");
    expect(formatTick(10, ROLL)).toBe("10°");
    expect(formatTick(0.25, HEAVE)).toBe("0.25");
  });
});
