import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { ReplayEngine } from "../src/telemetry/replayEngine.js";
import { SessionStore } from "../src/telemetry/sessionStore.js";
import type { AttitudeSample } from "@sbg-ops/types";
import * as fs from "node:fs";

describe("ReplayEngine", () => {
  const testDir = "./test-replay-" + Date.now();
  let store: SessionStore;
  let engine: ReplayEngine;
  let sessionId: string;

  beforeEach(() => {
    store = new SessionStore(testDir);
    const meta = store.startSession("Ekinox-Replay-Test", "Replay Engine verification");
    sessionId = meta.id;

    // Add 10 samples spaced by 50ms (0 to 450ms offset from 1700000000000)
    for (let i = 0; i < 10; i++) {
      const sample: AttitudeSample = {
        source: "rs232-tss1",
        hostTimestampMs: 1700000000000 + i * 50,
        rollDeg: i * 1.0,
        pitchDeg: -i * 0.5,
        heaveM: i * 0.1,
        quality: "good",
        raw: `:00FFF${i} 0000U 0000 0000`
      };
      store.appendSample(sample);
    }
    store.endSession();

    engine = new ReplayEngine(store);
  });

  afterEach(() => {
    engine.stop();
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 40 });
    }
  });

  it("loads a valid session and reports status", () => {
    const loaded = engine.loadSession(sessionId);
    expect(loaded).toBe(true);

    const status = engine.status;
    expect(status.active).toBe(false);
    expect(status.sessionId).toBe(sessionId);
    expect(status.progressPercent).toBe(0);
    expect(status.speed).toBe(1.0);
  });

  it("fails to load non-existent session", () => {
    const loaded = engine.loadSession("non-existent-session-id");
    expect(loaded).toBe(false);
  });

  it("seeks by progress ratio (0.0 to 1.0)", () => {
    engine.loadSession(sessionId);

    const emittedSamples: AttitudeSample[] = [];
    engine.on("sample", (s) => emittedSamples.push(s));

    // Seek to 50% (index 4 or 5 out of 10)
    engine.seek(0.5);
    expect(engine.status.progressPercent).toBeGreaterThanOrEqual(44);
    expect(engine.status.progressPercent).toBeLessThanOrEqual(56);
    expect(emittedSamples.length).toBe(1);
    expect(emittedSamples[0].source).toBe("replay");
    expect(emittedSamples[0].originalSource).toBe("rs232-tss1");
    expect(emittedSamples[0].hostTimestampMs).toBe(1700000000200);
    expect(emittedSamples[0].rollDeg).toBeCloseTo(4.0, 0);

    // Seek to start 0.0
    engine.seek(0.0);
    expect(engine.status.progressPercent).toBe(0);
    expect(emittedSamples[emittedSamples.length - 1].rollDeg).toBe(0.0);

    // Seek to end 1.0
    engine.seek(1.0);
    expect(engine.status.progressPercent).toBe(100);
    expect(emittedSamples[emittedSamples.length - 1].rollDeg).toBe(9.0);
  });

  it("seeks by absolute millisecond timestamp", () => {
    engine.loadSession(sessionId);

    const emittedSamples: AttitudeSample[] = [];
    engine.on("sample", (s) => emittedSamples.push(s));

    // Target sample at index 5: timestamp = 1700000000250
    engine.seek(1700000000250);
    const lastSample = emittedSamples[emittedSamples.length - 1];
    expect(lastSample).toBeDefined();
    expect(lastSample.rollDeg).toBeCloseTo(5.0, 0);
  });

  it("plays, pauses, and stops replay emitting samples", async () => {
    engine.loadSession(sessionId);

    const samples: AttitudeSample[] = [];
    engine.on("sample", (s) => samples.push(s));

    // Play at fast speed (4x) so 50ms intervals become ~12.5ms
    engine.play(4.0);
    expect(engine.status.active).toBe(true);
    expect(engine.status.speed).toBe(4.0);

    await new Promise((r) => setTimeout(r, 60));

    expect(samples.length).toBeGreaterThan(1);
    for (const s of samples) {
      expect(s.source).toBe("replay");
    }

    // Pause
    engine.pause();
    expect(engine.status.active).toBe(false);
    const countAtPause = samples.length;

    await new Promise((r) => setTimeout(r, 50));
    expect(samples.length).toBe(countAtPause);

    // Stop
    engine.stop();
    expect(engine.status.active).toBe(false);
    expect(engine.status.progressPercent).toBe(0);
  });
});

describe("ReplayEngine pacing across a mid-run timing-grade change", () => {
  const testDir = "./test-replay-mixed-" + Date.now();
  let store: SessionStore;
  let engine: ReplayEngine;
  let sessionId: string;

  beforeEach(() => {
    store = new SessionStore(testDir);
    const meta = store.startSession("Ekinox-Mixed-Clock", "Clock-domain pacing verification");
    sessionId = meta.id;

    // Samples 0..4 carry only host receive time; samples 5..9 also carry SBG microsecond device
    // time, as happens when sensor timing becomes usable part-way through a run. Both domains
    // advance 50 ms per sample, but their absolute values differ by ~1.7e12 ms.
    for (let i = 0; i < 10; i++) {
      const sample: AttitudeSample = {
        source: "rs232-tss1",
        hostTimestampMs: 1700000000000 + i * 50,
        rollDeg: i,
        quality: "good",
        raw: `:00FFF${i} 0000U 0000 0000`
      };
      if (i >= 5) sample.deviceTimestampExtendedUs = 1_500_000 + i * 50_000;
      store.appendSample(sample);
    }
    store.endSession();
    engine = new ReplayEngine(store);
  });

  afterEach(() => {
    engine.stop();
    vi.useRealTimers();
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 40 });
    }
  });

  it("keeps one clock domain instead of collapsing the delay at the transition", () => {
    vi.useFakeTimers();
    engine.loadSession(sessionId);

    const samples: AttitudeSample[] = [];
    engine.on("sample", (s: AttitudeSample) => samples.push(s));

    engine.play(1.0);
    expect(samples).toHaveLength(1);

    // Walk up to the last sample before the timing-grade change.
    for (let expected = 2; expected <= 5; expected++) {
      vi.advanceTimersByTime(49);
      expect(samples).toHaveLength(expected - 1);
      vi.advanceTimersByTime(1);
      expect(samples).toHaveLength(expected);
    }

    // Regression: picking the "best" clock per sample compared microsecond device time against
    // epoch host time here, yielding a negative delta that collapsed to the 1 ms floor and burst
    // the remainder of the run out at once. The transition must still cost a full 50 ms.
    vi.advanceTimersByTime(1);
    expect(samples).toHaveLength(5);
    vi.advanceTimersByTime(49);
    expect(samples).toHaveLength(6);

    // The remaining samples keep the same cadence rather than firing together.
    vi.advanceTimersByTime(1);
    expect(samples).toHaveLength(6);
    vi.advanceTimersByTime(49 + 3 * 50);
    expect(samples).toHaveLength(10);
    expect(samples.map((s) => s.rollDeg)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("does not re-emit the sought sample from a timer armed before the seek", () => {
    vi.useFakeTimers();
    engine.loadSession(sessionId);

    const samples: AttitudeSample[] = [];
    engine.play(1.0);
    engine.on("sample", (s: AttitudeSample) => samples.push(s));

    // Seeking while playing must cancel the pending timer and re-anchor the timeline.
    engine.seek(0.0);
    expect(samples).toHaveLength(1);
    expect(samples[0].rollDeg).toBe(0);

    vi.advanceTimersByTime(50);
    expect(samples).toHaveLength(2);
    expect(samples[1].rollDeg).toBe(1);
  });
});
