/**
 * Attitude-zero (tare) math.
 *
 * The datum freezes the rig's REST attitude so a trace shows the boat's RESPONSE from it.
 * Roll/pitch come from gravity and are always available; heading needs a GNSS lock and is
 * often absent on a table-top unit. The two are therefore tared INDEPENDENTLY — requiring
 * all three made the control permanently dead on exactly the bench this is for.
 */
import { describe, expect, it } from "vitest";
import {
  applyAttitudeZero,
  applyZeroToMotionState,
  applyZeroToSample,
  applyZeroToSamples,
  canZeroAttitude,
  captureAttitudeZero,
  describeAttitudeZero,
  wrapDegrees
} from "./attitudeZero";

const at = (rollDeg: number, pitchDeg: number, yawDeg?: number) => ({ rollDeg, pitchDeg, yawDeg });

describe("wrapDegrees", () => {
  it("wraps a small positive turn", () => {
    expect(wrapDegrees(2)).toBeCloseTo(2, 9);
  });
  it("wraps a turn through north instead of reporting -358", () => {
    expect(wrapDegrees(1 - 359)).toBeCloseTo(2, 9);
  });
  it("wraps the other way through south", () => {
    expect(wrapDegrees(359 - 1)).toBeCloseTo(-2, 9);
  });
  it("maps exactly opposite to +180", () => {
    expect(wrapDegrees(180)).toBeCloseTo(180, 9);
    expect(wrapDegrees(-180)).toBeCloseTo(180, 9);
  });
});

describe("canZeroAttitude", () => {
  it("is armed by roll or pitch alone — a GNSS-less unit must still be tared", () => {
    expect(canZeroAttitude(at(1, 2))).toBe(true);      // no yaw: still zeroable
    expect(canZeroAttitude({ rollDeg: 1 })).toBe(true);
    expect(canZeroAttitude({ pitchDeg: 2 })).toBe(true);
    expect(canZeroAttitude({ yawDeg: 3 })).toBe(true);
    expect(canZeroAttitude({})).toBe(false);
  });
  it("rejects a non-finite-only reading", () => {
    expect(canZeroAttitude({ rollDeg: NaN })).toBe(false);
  });
});

describe("captureAttitudeZero", () => {
  it("tares only the angles the unit actually publishes", () => {
    const zero = captureAttitudeZero(at(2, 1), 1000);
    expect(zero).not.toBeNull();
    expect(zero!.rollDeg).toBe(2);
    expect(zero!.pitchDeg).toBe(1);
    expect(zero!.yawDeg).toBeUndefined();       // no heading lock -> no heading datum
  });

  it("tares heading too when it is present", () => {
    const zero = captureAttitudeZero(at(2, 1, 90), 1000);
    expect(zero!.yawDeg).toBe(90);
  });

  it("returns null when nothing is measurable", () => {
    expect(captureAttitudeZero({}, 1000)).toBeNull();
  });
});

describe("applyAttitudeZero", () => {
  it("subtracts the captured attitude so the current reading becomes 0", () => {
    const zero = captureAttitudeZero(at(2.31, -1.04, 214.5), 1000);
    const applied = applyAttitudeZero(at(2.31, -1.04, 214.5), zero);
    expect(applied!.rollDeg).toBeCloseTo(0, 9);
    expect(applied!.pitchDeg).toBeCloseTo(0, 9);
    expect(applied!.yawDeg).toBeCloseTo(0, 9);
  });

  it("shows post-zero movement as a signed excursion", () => {
    const zero = captureAttitudeZero(at(2, 1, 100), 1000);
    const applied = applyAttitudeZero(at(7, 4, 107), zero);
    expect(applied!.rollDeg).toBeCloseTo(5, 9);
    expect(applied!.pitchDeg).toBeCloseTo(3, 9);
    expect(applied!.yawDeg).toBeCloseTo(7, 9);
  });

  it("reads -1 deg for a 1 deg turn to port after zeroing at 90", () => {
    const zero = captureAttitudeZero(at(0, 0, 90), 1000);
    expect(applyAttitudeZero(at(0, 0, 89), zero)!.yawDeg).toBeCloseTo(-1, 9);
  });

  it("passes through an angle the datum does not cover", () => {
    // A roll/pitch-only datum must NOT blank a live heading.
    const zero = captureAttitudeZero(at(1, 2), 1000);
    const applied = applyAttitudeZero(at(3, 4, 120), zero);
    expect(applied!.rollDeg).toBeCloseTo(2, 9);
    expect(applied!.pitchDeg).toBeCloseTo(2, 9);
    expect(applied!.yawDeg).toBe(120);   // untouched, not zeroed
  });

  it("leaves a non-attitude reading alone rather than half-applying", () => {
    const zero = captureAttitudeZero(at(1, 2), 1000);
    expect(applyAttitudeZero({ rollDeg: NaN }, zero)).toBeNull();
  });

  it("is a no-op with no zero", () => {
    expect(applyAttitudeZero(at(5, 5, 5), null)).toBeNull();
  });
});

describe("applyZeroToSample", () => {
  it("leaves TRANSLATION channels untouched", () => {
    const zero = captureAttitudeZero(at(2, 1, 90), 1000);
    const sample = { ...at(4, 3, 95), surgeM: 0.21, swayM: -0.13, heaveM: 0.05 };
    const out = applyZeroToSample(sample, zero) as typeof sample;
    expect(out.surgeM).toBe(0.21);
    expect(out.swayM).toBe(-0.13);
    expect(out.heaveM).toBe(0.05);
    expect(out.rollDeg).toBeCloseTo(2, 9);
    expect(out.pitchDeg).toBeCloseTo(2, 9);
    expect(out.yawDeg).toBeCloseTo(5, 9);
  });

  it("preserves every non-attitude field verbatim", () => {
    const zero = captureAttitudeZero(at(2, 1, 90), 1000);
    const sample = { ...at(4, 3, 95), source: "rs232-sbgecom" as const, quality: "good" as const };
    const out = applyZeroToSample(sample, zero);
    expect(out.source).toBe("rs232-sbgecom");
    expect(out.quality).toBe("good");
  });

  it("passes a sample with no attitude through unchanged", () => {
    const zero = captureAttitudeZero(at(2, 1), 1000);
    const sample = { heaveM: 0.05, surgeM: 0.1 };
    expect(applyZeroToSample(sample, zero)).toEqual(sample);
  });

  it("does not mutate its input", () => {
    const zero = captureAttitudeZero(at(2, 1, 90), 1000);
    const sample = { ...at(4, 3, 95) };
    applyZeroToSample(sample, zero);
    expect(sample.rollDeg).toBe(4);
    expect(sample.yawDeg).toBe(95);
  });
});

describe("applyZeroToMotionState", () => {
  it("zeroes the value but keeps age, staleness and clock", () => {
    const zero = captureAttitudeZero(at(2, 1, 90), 1000);
    const state = {
      hostTimestampMs: 5_000,
      rollDeg: { value: 5, ageMs: 12, stale: false, source: "rs232-sbgecom" as const },
      pitchDeg: { value: 3, ageMs: 400, stale: false, source: "rs232-sbgecom" as const },
      yawDeg: { value: 95, ageMs: 9_000, stale: true, source: "rs232-sbgecom" as const }
    };
    const out = applyZeroToMotionState(state, zero)!;
    expect((out.rollDeg as { value: number }).value).toBeCloseTo(3, 9);
    expect((out.rollDeg as { ageMs: number }).ageMs).toBe(12);
    // Heading was STALE before the zero; it must still be stale after.
    expect((out.yawDeg as { stale: boolean }).stale).toBe(true);
    expect((out.yawDeg as { ageMs: number }).ageMs).toBe(9_000);
  });

  it("is a no-op with no zero or no state", () => {
    expect(applyZeroToMotionState(null, captureAttitudeZero(at(1, 1), 1))).toBeNull();
    expect(applyZeroToMotionState({ rollDeg: 1 } as never, null)).toEqual({ rollDeg: 1 });
  });
});

describe("applyZeroToSamples", () => {
  it("applies to a stream and leaves translation alone", () => {
    const zero = captureAttitudeZero(at(2, 1, 90), 1000);
    const stream = [
      { ...at(3, 2, 92), heaveM: 0.1 },
      { ...at(4, 3, 95), heaveM: 0.2 }
    ];
    const out = applyZeroToSamples(stream, zero);
    expect(out).toHaveLength(2);
    expect(out[0].rollDeg).toBeCloseTo(1, 9);
    expect(out[1].heaveM).toBe(0.2);
  });

  it("returns the identical array reference when no zero is set", () => {
    const stream = [{ ...at(1, 1, 1) }];
    expect(applyZeroToSamples(stream, null)).toBe(stream);
  });
});

describe("describeAttitudeZero", () => {
  it("states the captured offsets and that raw data is preserved", () => {
    const text = describeAttitudeZero(captureAttitudeZero(at(-1.5, 2.25, 359.5), 1000));
    expect(text).toContain("-1.50");
    expect(text).toContain("+2.25");
    expect(text).toMatch(/raw instrument reading is preserved/i);
  });

  it("explains the datum is a change from the rest attitude, not absolute", () => {
    const text = describeAttitudeZero(captureAttitudeZero(at(1, 1), 1000));
    expect(text).toMatch(/change from that attitude|rest attitude/i);
  });

  it("says so plainly when nothing is zeroed", () => {
    expect(describeAttitudeZero(null)).toMatch(/no zero applied/i);
  });
});
