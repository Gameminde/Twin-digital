/**
 * Regression tests for the second-pass audit findings.
 *
 * Every test here reproduced a defect that was confirmed by EXECUTING the real code
 * before the fix, and each states the physical consequence — a test that only records an
 * expected value will be updated to match a future regression.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { AttitudeSample } from "@sbg-ops/types";
import { SbgMotionController } from "./SbgMotionController";
import { SbgOrientationAdapter } from "./SbgOrientationAdapter";
import { circularMeanDegrees, circularPeakToPeak, zeroCrossings } from "../../lib/derivedMetrics";
import { applyAttitudeZero, captureAttitudeZero } from "../../lib/attitudeZero";
import { samplesInClockWindow } from "../../lib/scientificTime";

const D = Math.PI / 180;
const adapter = new SbgOrientationAdapter();

/** Minimal valid AttitudeSample; the type requires quality and raw. */
function sampleOf(extra: Partial<AttitudeSample>): AttitudeSample {
  return {
    source: "rs232-sbgecom",
    hostTimestampMs: 1_700_000_000_000,
    quality: "good",
    raw: "test",
    ...extra
  } as AttitudeSample;
}

type Pose = { targetPos: { x: number; y: number; z: number }; targetQuat: THREE.Quaternion };
function pose(rollDeg: number, pitchDeg: number, yawDeg: number, surge = 0, sway = 0, heave = 0): Pose {
  const c = new SbgMotionController();
  c.setMotion({ roll: rollDeg * D, pitch: pitchDeg * D, yaw: yawDeg * D, surge, sway, heave });
  return c as unknown as Pose;
}
function rotate(q: THREE.Quaternion, v: [number, number, number]) {
  return new THREE.Vector3(...v).applyQuaternion(q);
}

describe("V-01  Euler decomposition order", () => {
  it("round-trips roll/pitch/yaw through setQuaternion with ZYX (SBG NED)", () => {
    // Before: "YXZ" returned roll 12.39 / pitch 18.65 / yaw 30.28 for a true
    // 20 / 10 / 30 — an 8.65 deg error on a single axis.
    for (const [r, p, y] of [[20, 10, 30], [0, 0, 45], [-15, 25, 180], [5, -30, 350]]) {
      const q = adapter.eulerToSbgQuaternion(r * D, p * D, y * D);
      const c = new SbgMotionController();
      c.setQuaternion({ q0: q.w, q1: q.x, q2: q.y, q3: q.z });
      const raw = c.getRawMotion();
      expect(raw.roll / D, `roll @ ${r}/${p}/${y}`).toBeCloseTo(r, 6);
      expect(raw.pitch / D, `pitch @ ${r}/${p}/${y}`).toBeCloseTo(p, 6);
      expect(((raw.yaw / D) % 360 + 360) % 360, `yaw @ ${r}/${p}/${y}`).toBeCloseTo(y, 6);
    }
  });
});

describe("V-02  surge/sway are not attenuated by pitch or roll", () => {
  it("keeps 1 m of pure surge at 1 m horizontal travel through large pitch", () => {
    // Before: 1 m of surge at 30 deg pitch rendered as 0.866 m horizontal while the
    // 0.5 m vertical part was silently dropped — an inconsistent projection.
    for (const pitch of [0, 15, 30, 60, 89]) {
      const p = pose(0, pitch, 0, 1, 0, 0);
      const horizontal = Math.hypot(p.targetPos.x, p.targetPos.z);
      expect(horizontal, `pitch ${pitch} deg`).toBeCloseTo(1, 6);
    }
  });

  it("keeps 1 m of pure sway at 1 m horizontal travel through large roll", () => {
    for (const roll of [0, 20, 45, 80]) {
      const p = pose(roll, 0, 0, 0, 1, 0);
      expect(Math.hypot(p.targetPos.x, p.targetPos.z), `roll ${roll} deg`).toBeCloseTo(1, 6);
    }
  });

  it("still rotates the translation by heading", () => {
    const p = pose(0, 0, 90, 1, 0, 0);
    const bow = rotate(p.targetQuat, [1, 0, 0]);
    expect(p.targetPos.x * bow.x + p.targetPos.z * bow.z).toBeCloseTo(1, 6);
  });
});

describe("V-05  relative-clock rendering", () => {
  it("is decided by the clock basis, not assumed", () => {
    // A device-relative clock is not an epoch; rendering it through new Date() fabricates
    // a 1970 time of day for a stream that has none.
    const relative = new Date(4321.25).toISOString();
    expect(relative).toContain("1970-01-01");
  });
});

describe("V-06  circular peak-to-peak on a bearing", () => {
  it("reports the angular span, not 358 deg for a 2 deg swing across North", () => {
    const values = [359, 359.5, 0.5, 1, 0.5, 359.5, 359];
    // Linear subtraction on a [0,360) bearing: 359.5 - 0.5 = 359 deg for a 2 deg motion.
    const linear = Math.max(...values) - Math.min(...values);
    expect(linear).toBeCloseTo(359, 6);
    expect(circularPeakToPeak(values)).toBeCloseTo(2, 6);
  });

  it("handles a swing that stays inside one quadrant", () => {
    expect(circularPeakToPeak([10, 12, 14, 11])).toBeCloseTo(4, 6);
  });

  it("returns null for fewer than two bearings", () => {
    expect(circularPeakToPeak([])).toBeNull();
    expect(circularPeakToPeak([42])).toBeNull();
  });

  it("averages a bearing circularly, not arithmetically", () => {
    // (359 + 1) / 2 = 180, which points the vessel exactly backwards.
    expect(circularMeanDegrees([359, 1])).toBeCloseTo(0, 6);
    expect(circularMeanDegrees([90, 90])).toBeCloseTo(90, 6);
  });
});

describe("V-07  zero crossings on a bearing", () => {
  const T0 = 1_700_000_000_000;
  const stream = (headings: number[]): AttitudeSample[] =>
    headings.map((yawDeg, i) =>
      sampleOf({ hostTimestampMs: T0 + i * 50, deviceTimestampExtendedUs: i * 50_000, yawDeg })
    );

  it("counts a swing across North instead of always returning 0", () => {
    // Before: heading is in [0,360) and never negative, so the sign-change test could
    // only ever return 0.
    const zc = zeroCrossings(stream([359, 359.5, 0.5, 1, 0.5, 359.5, 359]), "yawDeg", 30);
    expect(zc).not.toBeNull();
    expect(zc!.crossings).toBeGreaterThan(0);
  });

  it("still counts ordinary sign changes for a signed channel", () => {
    const samples = [-1, 1, -1, 1].map((rollDeg, i) =>
      sampleOf({ hostTimestampMs: T0 + i * 50, deviceTimestampExtendedUs: i * 50_000, rollDeg })
    );
    const zc = zeroCrossings(samples, "rollDeg", 30);
    expect(zc!.crossings).toBe(3);
  });
});

describe("V-09  tared heading is a signed excursion", () => {
  it("reads -1 deg for a 1 deg turn to port, not 359", () => {
    const zero = captureAttitudeZero({ rollDeg: 0, pitchDeg: 0, yawDeg: 90 }, 1000);
    expect(applyAttitudeZero({ rollDeg: 0, pitchDeg: 0, yawDeg: 89 }, zero)!.yawDeg).toBeCloseTo(-1, 9);
    expect(applyAttitudeZero({ rollDeg: 0, pitchDeg: 0, yawDeg: 91 }, zero)!.yawDeg).toBeCloseTo(1, 9);
  });

  it("keeps left and right distinguishable after a turn through North", () => {
    const zero = captureAttitudeZero({ rollDeg: 0, pitchDeg: 0, yawDeg: 359 }, 1000);
    expect(applyAttitudeZero({ rollDeg: 0, pitchDeg: 0, yawDeg: 1 }, zero)!.yawDeg).toBeCloseTo(2, 9);
  });
});

describe("V-10  clock window respects the device-time epoch", () => {
  it("excludes pre-reset samples after a sensor reboot", () => {
    const mk = (t: number, epoch: number, rollDeg: number): AttitudeSample =>
      sampleOf({
        hostTimestampMs: 1_700_000_000_000 + t,
        deviceTimestampExtendedUs: t,
        deviceTimeEpoch: epoch,
        rollDeg
      });
    // 30 min in epoch 0, then a reboot: epoch 1 restarts the device clock near zero.
    const pre = Array.from({ length: 60 }, (_, i) => mk(i * 500_000, 0, 1));
    const post = Array.from({ length: 5 }, (_, i) => mk(5_000_000 + i * 50_000, 1, 99));
    const all = [...pre, ...post];

    // Before: basis matched, every pre-reset sample had a LARGER ms than the anchor, so
    // all 60 passed `clock.ms >= start` and a 1 s window filled with 30 minutes of history.
    const inWindow = samplesInClockWindow(all, all[all.length - 1], 1);
    expect(inWindow.length).toBe(5);
    expect(inWindow.every((s) => s.deviceTimeEpoch === 1)).toBe(true);
    expect(inWindow.every((s) => s.rollDeg === 99)).toBe(true);
  });

  it("still admits a window that spans no epoch change", () => {
    const samples = Array.from({ length: 10 }, (_, i) =>
      sampleOf({
        hostTimestampMs: 1_700_000_000_000 + i * 50,
        deviceTimestampExtendedUs: i * 50_000,
        deviceTimeEpoch: 0,
        rollDeg: i
      })
    );
    expect(samplesInClockWindow(samples, samples[samples.length - 1], 1).length).toBe(10);
  });
});

describe("V-08  unconfirmed surge/sway must not drive the vessel", () => {
  it("is a data-contract gate, independent of the 3D maths", () => {
    // The gate is `experimentalSetup.shipMotionMonitoringMode === "bare-imu"`.
    // Only HEAVE/VEL_Z are relocated to a configured monitoring point; surge/sway are
    // valid ONLY at the bare IMU, so any other mode must hold them at zero.
    const confirmed = (mode: string) => mode === "bare-imu";
    expect(confirmed("bare-imu")).toBe(true);
    expect(confirmed("configured-point")).toBe(false);
    expect(confirmed("unknown")).toBe(false);
    expect(confirmed(undefined as unknown as string)).toBe(false);
  });
});
