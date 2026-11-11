/**
 * Regression tests for the audit findings.
 *
 * Each test below pins a defect that was found by tracing the real data path. The
 * comments state the physical consequence, because a test that only records the expected
 * value will happily be updated to match a future regression.
 */
import { describe, expect, it } from "vitest";
import type { AttitudeSample } from "@sbg-ops/types";
import { SbgOrientationAdapter } from "./SbgOrientationAdapter";
import { SbgMotionController } from "./SbgMotionController";
import { sampleClock, samplesInClockWindow, sampleFamilyKey } from "../../lib/scientificTime.js";
import { intervalStats, extentInWindow } from "../../lib/derivedMetrics";

const D = Math.PI / 180;

function sample(overrides: Partial<AttitudeSample> = {}): AttitudeSample {
  return { ...({ source: "rs232-sbgecom", hostTimestampMs: 1_000_000 } as AttitudeSample), ...overrides };
}

describe("SbgOrientationAdapter frame transform", () => {
  const adapter = new SbgOrientationAdapter();

  it("is a proper rotation, not a reflection", () => {
    // A reflection would det = -1 and silently mirror the vessel, flipping roll and sway.
    // Build T from the images of the three SBG basis vectors and take its determinant.
    const col = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z] as const;
    const fwd = col(adapter.positionSbgToThree(1, 0, 0)); // SBG +X forward
    const stbd = col(adapter.positionSbgToThree(0, 1, 0)); // SBG +Y starboard
    const down = col(adapter.positionSbgToThree(0, 0, 1)); // SBG +Z down
    // det of the matrix whose COLUMNS are fwd, stbd, down
    const det =
      fwd[0] * (stbd[1] * down[2] - stbd[2] * down[1]) -
      fwd[1] * (stbd[0] * down[2] - stbd[2] * down[0]) +
      fwd[2] * (stbd[0] * down[1] - stbd[1] * down[0]);
    expect(det).toBeCloseTo(1, 9);
  });

  it("maps the SBG triad to the documented Three triad", () => {
    // SBG +Y is STARBOARD, and it must land on Three +Z — the adapter's own header
    // previously claimed it became "+Y UP", which contradicts its code.
    const stbd = adapter.positionSbgToThree(0, 1, 0);
    expect(stbd.x).toBeCloseTo(0, 9);
    expect(stbd.y).toBeCloseTo(0, 9);
    expect(stbd.z).toBeCloseTo(1, 9);
    // SBG +Z is DOWN and must land on Three -Y, because Three +Y is up.
    const down = adapter.positionSbgToThree(0, 0, 1);
    expect(down.y).toBeCloseTo(-1, 9);
  });

  it("round-trips a position through the forward and inverse transforms", () => {
    const three = adapter.positionSbgToThree(1.5, -2.25, 3.75);
    const back = adapter.positionThreeToSbg(three.x, three.y, three.z);
    expect(back.x).toBeCloseTo(1.5, 9);
    expect(back.y).toBeCloseTo(-2.25, 9);
    expect(back.z).toBeCloseTo(3.75, 9);
  });

  it("produces unit quaternions for any attitude", () => {
    for (const [r, p, y] of [[0, 0, 0], [45, 30, 200], [89, 0, 359], [-80, 85, 17]]) {
      const q = adapter.eulerToSbgQuaternion(r * D, p * D, y * D);
      expect(q.length()).toBeCloseTo(1, 12);
      const out = adapter.quaternionSbgToThree(q.w, q.x, q.y, q.z);
      expect(out.length()).toBeCloseTo(1, 12);
    }
  });

  it("keeps relative attitude in the body-to-body order", () => {
    const cur = adapter.eulerToSbgQuaternion(20 * D, 10 * D, 30 * D);
    const ref = adapter.eulerToSbgQuaternion(5 * D, 0, 0);
    const rel = adapter.relativeQuaternion(cur, ref);
    const wrong = ref.clone().multiply(cur.clone().invert());
    // ref⁻¹ ⊗ cur is not the same quaternion as ref ⊗ cur⁻¹; the relative transform
    // must be the former.
    expect(rel.x).not.toBeCloseTo(wrong.x, 6);
  });
});

describe("SbgMotionController surge/sway world projection", () => {
  // The defect: extracting euler.y from the rendered quaternion and feeding it into a
  // 2-D rotation matrix applies R2D(-sbgYaw) instead of R2D(+sbgYaw), so at heading 90 deg
  // the vessel translated exactly astern while its bow pointed exactly abeam.
  type Pose = { targetPos: { x: number; y: number; z: number }; targetQuat: { x: number; y: number; z: number; w: number } };

  function pose(sbgYawDeg: number, surge: number, sway: number, rollDeg = 0): Pose {
    const controller = new SbgMotionController();
    controller.setMotion({ roll: rollDeg * D, pitch: 0, yaw: sbgYawDeg * D, surge, sway, heave: 0 });
    return controller as unknown as Pose;
  }

  /** Rotate a Three-frame basis vector by the rendered quaternion. */
  function renderAxis(headingDeg: number, axis: [number, number, number]) {
    const { targetQuat } = pose(headingDeg, 0, 0);
    const { x, y, z, w } = targetQuat;
    const [vx, vy, vz] = axis;
    // v' = q v q^-1, expanded
    const tx = 2 * (y * vz - z * vy);
    const ty = 2 * (z * vx - x * vz);
    const tz = 2 * (x * vy - y * vx);
    return {
      x: vx + w * tx + (y * tz - z * ty),
      y: vy + w * ty + (z * tx - x * tz),
      z: vz + w * tz + (x * ty - y * tx)
    };
  }

  it("moves 1 m of pure surge ALONG the rendered bow at every heading", () => {
    for (const heading of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const pos = pose(heading, 1, 0).targetPos;
      const bow = renderAxis(heading, [1, 0, 0]);
      const dot = pos.x * bow.x + pos.z * bow.z;
      expect(dot, `heading ${heading} deg`).toBeCloseTo(1, 6);
    }
  });

  it("moves 1 m of pure sway ALONG the rendered starboard axis at every heading", () => {
    for (const heading of [0, 45, 90, 180, 270]) {
      const pos = pose(heading, 0, 1).targetPos;
      const stbd = renderAxis(heading, [0, 0, 1]);
      const dot = pos.x * stbd.x + pos.z * stbd.z;
      expect(dot, `heading ${heading} deg`).toBeCloseTo(1, 6);
    }
  });

  it("is not contaminated by roll and pitch", () => {
    // A yaw-angle extraction is contaminated by roll/pitch (measured 8.5 deg heading
    // error at roll 30 / pitch -15). Projecting the axes cannot be.
    const a = pose(90, 1, 0, 0).targetPos;
    const b = pose(90, 1, 0, 30).targetPos;
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.z).toBeCloseTo(b.z, 6);
  });

  it("maps positive heave DOWN to negative Three Y", () => {
    // canonical heave is positive DOWN; Three +Y is up.
    expect(pose(0, 0, 0).targetPos.y).toBeCloseTo(0, 9);
    const c = new SbgMotionController();
    c.setMotion({ roll: 0, pitch: 0, yaw: 0, surge: 0, sway: 0, heave: 0.5 });
    expect((c as unknown as Pose).targetPos.y).toBeCloseTo(-0.5, 9);
  });

  it("keeps a non-unit input quaternion from skewing the hull", () => {
    const controller = new SbgMotionController();
    const s = Math.sqrt(0.98); // 1% norm error
    controller.setQuaternion({ q0: s, q1: 0, q2: 0, q3: 0 });
    const q = (controller as unknown as { rawQuat: { length: () => number } }).rawQuat;
    expect(q.length()).toBeCloseTo(1, 12);
  });

  it("rejects a zero-length quaternion instead of producing NaN", () => {
    const controller = new SbgMotionController();
    controller.setQuaternion({ q0: 0, q1: 0, q2: 0, q3: 0 });
    const q = (controller as unknown as { rawQuat: { x: number } }).rawQuat;
    expect(Number.isFinite(q.x)).toBe(true);
  });
});

describe("scientificTime clock domains", () => {
  it("returns NaN and basis 'none' for a sample with no usable clock", () => {
    // A JSON null must not become 0, which would anchor an epoch window at 1970 and
    // accept every sample in the buffer.
    const clock = sampleClock(sample({ scientificTimestampUs: null as never, hostTimestampMs: NaN }));
    expect(clock.basis).toBe("none");
    expect(Number.isFinite(clock.ms)).toBe(false);
  });

  it("does not mix clock domains inside one window", () => {
    // Older samples carry an absolute UTC epoch (~1.77e12 ms); the newest lost its UTC
    // reference and fell back to a device-relative clock (~1e5 ms). A naive t >= start
    // filter then keeps EVERY sample, so a declared 30 s window measures the whole buffer.
    const samples: AttitudeSample[] = [];
    for (let i = 0; i < 100; i++) {
      samples.push(sample({ scientificTimestampUs: 1_786_998_000_000_000 + i * 50_000, heaveM: Math.sin(i / 5) * 2 }));
    }
    // The clock-basis switch happens here.
    for (let i = 0; i < 5; i++) {
      samples.push(
        sample({ scientificTimestampUs: undefined, deviceTimestampExtendedUs: 500_000 + i * 50_000, heaveM: 0.1 })
      );
    }
    const inWindow = samplesInClockWindow(samples, samples[samples.length - 1], 30);
    // Only the 5 device-relative samples share the newest sample's basis; the 100
    // epoch-stamped ones must be excluded rather than swept in.
    expect(inWindow.length).toBeLessThanOrEqual(5);
    expect(inWindow.every((s) => s.scientificTimestampUs === undefined)).toBe(true);
  });

  it("keeps the replayed log families apart via originalSource", () => {
    // The replay engine relabels every sample as source "replay" and preserves the real
    // origin in originalSource. Without consulting it, two 100 Hz sbgECom logs collapse
    // into one key and the observed rate is reported as ~200 Hz.
    const ekf = sample({ source: "replay", originalSource: "rs232-sbgecom", status: "EKF_EULER:..." });
    const ship = sample({ source: "replay", originalSource: "rs232-sbgecom", status: "SHIP_MOTION:..." });
    expect(sampleFamilyKey(ekf)).not.toBe(sampleFamilyKey(ship));
  });
});

describe("intervalStats weighting and windows", () => {
  it("recovers the SAMPLE period when the clock is per-chunk", () => {
    // The agent stamps one host clock per serial chunk and copies it onto every line, so
    // a naive delta is either 0 or the chunk period. Reporting the chunk period as the
    // sample interval overstates it by the lines-per-chunk factor.
    const samples: AttitudeSample[] = [];
    for (let chunk = 0; chunk < 40; chunk++) {
      for (let line = 0; line < 4; line++) {
        samples.push(
          sample({
            source: "rs232-tss1",
            hostMonotonicMs: 1000 + chunk * 100, // 100 ms chunk period
            hostChunkSampleCount: 4,              // 4 lines share that chunk
            rollDeg: chunk
          })
        );
      }
    }
    const stats = intervalStats(samples, 30);
    expect(stats).not.toBeNull();
    // 100 ms chunk / 4 lines = 25 ms per sample => 40 Hz, not the 10 Hz the chunk period implies.
    expect(stats!.medianMs).toBeCloseTo(25, 1);
  });

  it("leaves a per-sample clock untouched", () => {
    const samples: AttitudeSample[] = [];
    for (let i = 0; i < 200; i++) {
      samples.push(sample({ deviceTimestampExtendedUs: i * 50_000, rollDeg: i })); // exactly 20 Hz
    }
    const stats = intervalStats(samples, 30);
    expect(stats!.medianMs).toBeCloseTo(50, 3);
  });

  it("counts rejected non-positive deltas instead of hiding a clock step", () => {
    const samples: AttitudeSample[] = [];
    for (let i = 0; i < 10; i++) samples.push(sample({ deviceTimestampExtendedUs: i * 50_000, rollDeg: 1 }));
    samples.push(sample({ deviceTimestampExtendedUs: 1000, rollDeg: 1 })); // backward step
    samples.push(sample({ deviceTimestampExtendedUs: 10 * 50_000 + 50_000, rollDeg: 1 }));
    const stats = intervalStats(samples, 30);
    expect(stats!.rejected).toBeGreaterThan(0);
  });
});

describe("extentInWindow basis guard", () => {
  it("does not measure the whole buffer when the basis switches", () => {
    const samples: AttitudeSample[] = [];
    // Old epoch-stamped samples with a large heave.
    for (let i = 0; i < 100; i++) {
      samples.push(sample({ scientificTimestampUs: 1_786_998_000_000_000 + i * 50_000, heaveM: 1.8 }));
    }
    // Newest sample on a device-relative clock with a small heave.
    samples.push(sample({ scientificTimestampUs: undefined, deviceTimestampExtendedUs: 500_000, heaveM: 0.2 }));
    const extent = extentInWindow(samples, "heaveM", 30);
    // Without the basis guard the 1.8 m epoch samples would all pass and peak-to-peak
    // would read 1.6 m while labelled "last 30 s".
    expect(extent).not.toBeNull();
    expect(extent!.count).toBe(1);
    expect(extent!.max).toBeCloseTo(0.2, 6);
  });
});
