import { describe, expect, it } from "vitest";
import { MotionFusionEngine } from "../src/telemetry/motionFusionEngine.js";

const raw = (overrides: Record<string, unknown>) => ({
  source: "rs232-tss1" as const,
  hostTimestampMs: 1000,
  quality: "good" as const,
  raw: ":test",
  ...overrides
});

describe("MotionFusionEngine", () => {
  it("keeps independently timestamped channels instead of replacing missing values with zero", () => {
    const fusion = new MotionFusionEngine(1500);
    fusion.ingest(raw({ rollDeg: 4.2, pitchDeg: -1.1, heaveM: 0.25 }));
    const state = fusion.ingest({
      source: "rs232-nmea",
      hostTimestampMs: 1100,
      yawDeg: 245.8,
      quality: "good",
      raw: "$HEHDT"
    });

    expect(state.rollDeg?.value).toBe(4.2);
    expect(state.pitchDeg?.value).toBe(-1.1);
    expect(state.heaveM?.value).toBe(0.25);
    expect(state.yawDeg?.value).toBe(245.8);
    expect(state.rollDeg?.hostTimestampMs).toBe(1000);
    expect(state.yawDeg?.hostTimestampMs).toBe(1100);
  });

  it("marks old channels stale rather than silently treating them as current", () => {
    const fusion = new MotionFusionEngine(500);
    fusion.ingest(raw({ rollDeg: 1 }));
    const state = fusion.snapshot(1600);
    expect(state.rollDeg?.stale).toBe(true);
    expect(state.rollDeg?.ageMs).toBe(600);
    expect(state.quality).toBe("degraded");
  });

  it("accepts heading exactly zero as a valid channel", () => {
    const fusion = new MotionFusionEngine();
    const state = fusion.ingest({
      source: "rs232-nmea",
      hostTimestampMs: 1000,
      yawDeg: 0,
      quality: "good",
      raw: "$HEHDT,0.00"
    });
    expect(state.yawDeg?.value).toBe(0);
  });
  it("retains device-time epoch and UTC provenance per fused channel", () => {
    const fusion = new MotionFusionEngine();
    const state = fusion.ingest(raw({
      rollDeg: 2,
      deviceTimestampUs: 123,
      deviceTimestampExtendedUs: 4_294_967_419,
      deviceTimeEpoch: 3,
      deviceUtcTimestampMs: 1_786_998_000_123,
      deviceUtcAccurate: true
    }));
    expect(state.rollDeg?.deviceTimeEpoch).toBe(3);
    expect(state.rollDeg?.deviceUtcTimestampMs).toBe(1_786_998_000_123);
    expect(state.rollDeg?.deviceUtcAccurate).toBe(true);
  });

});
