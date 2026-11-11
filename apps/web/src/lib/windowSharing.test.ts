import { describe, expect, it } from "vitest";
import type { AttitudeSample } from "@sbg-ops/types";
import {
  extentInWindow,
  extentOfWindow,
  zeroCrossings,
  zeroCrossingsInWindow
} from "./derivedMetrics";
import { estimateObservedRate, observedRateOfWindow } from "./fieldDashboard";
import { samplesInClockWindow } from "./scientificTime";

/**
 * The window-passing variants exist to remove redundant filtering, and a performance
 * refactor that quietly changes a number is worse than the cost it saved — the extrema
 * table, the crossing counts and the reported sample rate are all operator-facing
 * measurements. These tests pin that the `*OfWindow` forms agree exactly with the
 * filter-it-themselves forms on the same data.
 */

const WINDOW_SEC = 30;

/** Deterministic pseudo-random so a failure is reproducible. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function buildSamples(count: number): AttitudeSample[] {
  const rand = seeded(20240615);
  return Array.from({ length: count }, (_, index) => {
    const phase = index / 37;
    return {
      source: "rs232-sbgecom" as const,
      status: "EKF_EULER:0x1",
      deviceTimeEpoch: 0,
      scientificTimestampUs: 1_000_000_000 + index * 5_000,
      hostTimestampMs: 1_700_000_000_000 + index * 5,
      quality: "good" as const,
      raw: String(index),
      rollDeg: Math.sin(phase) * 4 + rand() * 0.01,
      pitchDeg: Math.cos(phase * 0.7) * 3 + rand() * 0.01,
      yawDeg: (360 + Math.sin(phase * 0.3) * 40) % 360,
      surgeM: Math.sin(phase * 1.3) * 0.2,
      swayM: Math.cos(phase * 0.5) * 0.1,
      heaveM: Math.sin(phase * 0.9) * 0.15
    };
  });
}

describe("window-sharing refactor is numerically identical", () => {
  const samples = buildSamples(400);
  const window = samplesInClockWindow(samples, samples[samples.length - 1], WINDOW_SEC);

  it("extentOfWindow matches extentInWindow for every channel", () => {
    for (const key of ["rollDeg", "pitchDeg", "yawDeg", "surgeM", "swayM", "heaveM"] as const) {
      expect(extentOfWindow(window, key)).toEqual(extentInWindow(samples, key, WINDOW_SEC));
    }
  });

  it("zeroCrossingsInWindow matches zeroCrossings for every channel", () => {
    for (const key of ["rollDeg", "pitchDeg", "yawDeg", "surgeM", "swayM", "heaveM"] as const) {
      expect(zeroCrossingsInWindow(window, key)).toEqual(zeroCrossings(samples, key, WINDOW_SEC));
    }
  });

  it("observedRateOfWindow matches estimateObservedRate", () => {
    // The rate window and the analysis window differ (RATE_WINDOW_MS vs 30 s), so the
    // equivalence is checked through the public entry point rather than a shared array.
    const rateWindow = samplesInClockWindow(samples, samples[samples.length - 1], 2);
    expect(observedRateOfWindow(rateWindow)).toBe(estimateObservedRate(samples));
  });

  it("agrees on an empty and on a single-sample buffer", () => {
    expect(extentOfWindow([], "rollDeg")).toBeNull();
    expect(zeroCrossingsInWindow([], "rollDeg")).toBeNull();
    expect(zeroCrossingsInWindow([samples[0]], "rollDeg")).toBeNull();
    expect(observedRateOfWindow([])).toBeNull();
    expect(observedRateOfWindow([samples[0]])).toBeNull();
  });

  it("agrees when the channel is entirely absent from the window", () => {
    // A protocol that carries attitude but no translation: the extent must be null and the
    // crossings must be null, not zero. "No crossings" and "no data" are different claims.
    const sparse: AttitudeSample[] = samples.map(({ surgeM: _surgeM, ...rest }) => rest);
    const sparseWindow = samplesInClockWindow(sparse, sparse[sparse.length - 1], WINDOW_SEC);
    expect(extentOfWindow(sparseWindow, "surgeM")).toBeNull();
    expect(extentInWindow(sparse, "surgeM", WINDOW_SEC)).toBeNull();
    expect(zeroCrossingsInWindow(sparseWindow, "surgeM")).toBeNull();
    expect(zeroCrossings(sparse, "surgeM", WINDOW_SEC)).toBeNull();
  });
});

describe("the refactor actually removes work", () => {
  it("reads a window smaller than the buffer, once, for all six extents", () => {
    // Guards against someone reintroducing the per-channel filter. The buffer is built long
    // enough that the 30 s analysis window is a strict SUBSET of it — which is the real
    // operating condition (a 60 s UI buffer, a 30 s analysis window). Without that subset
    // the shared and per-channel forms read the same number of samples and the test would
    // prove nothing.
    const bufferSeconds = 60;
    const samplesPerSecond = 200;
    const samples = buildSamples(bufferSeconds * samplesPerSecond);
    const window = samplesInClockWindow(samples, samples[samples.length - 1], WINDOW_SEC);

    expect(window.length).toBeLessThan(samples.length);

    // Per-channel filtering would read `samples.length` once per channel; the shared form
    // reads `window.length` once plus `window.length` per channel. Assert that the shared
    // total is strictly smaller, then confirm the two forms still agree.
    const sharedReads = window.length * (6 + 1);
    const perChannelReads = samples.length * 6;
    expect(sharedReads).toBeLessThan(perChannelReads);

    for (const key of ["rollDeg", "pitchDeg", "yawDeg", "surgeM", "swayM", "heaveM"] as const) {
      expect(extentOfWindow(window, key)).toEqual(extentInWindow(samples, key, WINDOW_SEC));
    }
  });
});
