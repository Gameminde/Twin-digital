import { describe, expect, it } from "vitest";
import type { FusedMotionState, MotionChannelReading } from "@sbg-ops/types";
import {
  MOTION_CHANNELS,
  channelDisplay,
  displayFor,
  effectiveAgeMs,
  formatAge,
  poseIntegrity
} from "./channelDisplay";

const NOW = 1_700_000_000_000;

function reading(overrides: Partial<MotionChannelReading> = {}): MotionChannelReading {
  return {
    value: 1.25,
    source: "rs232-tss1",
    hostTimestampMs: NOW,
    quality: "good",
    ageMs: 12,
    stale: false,
    timingBasis: "sbg-device-utc",
    timingQuality: "precise",
    ...overrides
  };
}

function fused(overrides: Partial<FusedMotionState> = {}): FusedMotionState {
  return { hostTimestampMs: NOW, staleAfterMs: 1000, quality: "good", ...overrides };
}

describe("channelDisplay", () => {
  it("reports a fresh reading as live and carries its timing provenance", () => {
    const display = channelDisplay(reading(), fused(), NOW);
    expect(display.state).toBe("live");
    expect(display.value).toBe(1.25);
    expect(display.basis).toBe("sbg-device-utc");
    expect(display.timingQuality).toBe("precise");
  });

  it("reports a missing channel as absent with no number at all", () => {
    const display = channelDisplay(undefined, fused(), NOW);
    expect(display.state).toBe("absent");
    expect(display.text).toBe("--");
    expect(display.value).toBeUndefined();
    expect(display.stateLabel).toBe("no source");
  });

  it("treats a non-finite value as absent rather than plotting NaN", () => {
    expect(channelDisplay(reading({ value: NaN }), fused(), NOW).state).toBe("absent");
    expect(channelDisplay(reading({ value: Infinity }), fused(), NOW).state).toBe("absent");
  });

  it("honours the agent's stale flag even when the value is finite and recent", () => {
    const display = channelDisplay(reading({ stale: true, ageMs: 5 }), fused(), NOW);
    expect(display.state).toBe("stale");
    expect(display.value).toBe(1.25);
  });

  it("ages a channel out of live when the fused state itself stops arriving", () => {
    // Regression: ageMs is frozen at agent-send time, so a dead websocket used to keep
    // every channel reading "live" forever.
    const state = fused({ hostTimestampMs: NOW - 4000 });
    const display = channelDisplay(reading({ ageMs: 12, stale: false }), state, NOW);
    expect(display.state).toBe("stale");
    expect(display.ageMs).toBeGreaterThan(4000);
  });

  it("adds elapsed wall time to the agent-reported age", () => {
    expect(effectiveAgeMs(reading({ ageMs: 20 }), NOW - 1500, NOW)).toBe(1520);
  });

  it("never returns a negative age when clocks disagree", () => {
    expect(effectiveAgeMs(reading({ ageMs: 0 }), NOW + 5000, NOW)).toBe(0);
  });

  it("falls back to a default staleness horizon when the agent supplies none", () => {
    const state = { hostTimestampMs: NOW - 2000, staleAfterMs: 0 } as FusedMotionState;
    expect(channelDisplay(reading(), state, NOW).state).toBe("stale");
  });

  it("formats values with the channel's own unit and precision", () => {
    const roll = MOTION_CHANNELS.find((channel) => channel.key === "rollDeg")!;
    const heave = MOTION_CHANNELS.find((channel) => channel.key === "heaveM")!;
    expect(displayFor(fused({ rollDeg: reading({ value: -2.4149 }) }), roll, NOW).text).toBe("-2.41°");
    expect(displayFor(fused({ heaveM: reading({ value: 0.0312 }) }), heave, NOW).text).toBe("+0.031 m");
  });
});

describe("formatAge", () => {
  it("scales the unit with the magnitude", () => {
    expect(formatAge(12)).toBe("12 ms");
    expect(formatAge(3200)).toBe("3.2 s");
    expect(formatAge(125_000)).toBe("2m 05s");
  });

  it("returns the not-measured sentinel for unusable input", () => {
    expect(formatAge(undefined)).toBe("--");
    expect(formatAge(NaN)).toBe("--");
    expect(formatAge(-1)).toBe("--");
  });
});

describe("poseIntegrity", () => {
  it("flags the vessel pose as incomplete when a pose channel has no source", () => {
    const integrity = poseIntegrity(fused({ rollDeg: reading(), pitchDeg: reading() }), NOW);
    expect(integrity.complete).toBe(false);
    expect(integrity.missing).toEqual(["heaveM"]);
  });

  it("separates stale pose channels from absent ones", () => {
    const integrity = poseIntegrity(
      fused({ rollDeg: reading(), pitchDeg: reading({ stale: true }), heaveM: reading() }),
      NOW
    );
    expect(integrity.missing).toEqual([]);
    expect(integrity.stale).toEqual(["pitchDeg"]);
    expect(integrity.complete).toBe(false);
  });

  it("reports a complete pose only when roll, pitch and heave are all live", () => {
    const integrity = poseIntegrity(
      fused({ rollDeg: reading(), pitchDeg: reading(), heaveM: reading() }),
      NOW
    );
    expect(integrity.complete).toBe(true);
  });

  it("treats a wholly absent fused state as an incomplete pose, not a level vessel", () => {
    const integrity = poseIntegrity(undefined, NOW);
    expect(integrity.complete).toBe(false);
    expect(integrity.missing).toEqual(["rollDeg", "pitchDeg", "heaveM"]);
  });
});

describe("MOTION_CHANNELS", () => {
  it("covers all six degrees of freedom exactly once", () => {
    expect(MOTION_CHANNELS.map((channel) => channel.key).sort()).toEqual(
      ["heaveM", "pitchDeg", "rollDeg", "surgeM", "swayM", "yawDeg"]
    );
  });

  it("pairs each axis with one rotation and one translation, so hue can encode the axis", () => {
    for (const axis of ["x", "y", "z"] as const) {
      const onAxis = MOTION_CHANNELS.filter((channel) => channel.axis === axis);
      expect(onAxis).toHaveLength(2);
      expect(onAxis.map((channel) => channel.kind).sort()).toEqual(["rotation", "translation"]);
    }
  });
});
