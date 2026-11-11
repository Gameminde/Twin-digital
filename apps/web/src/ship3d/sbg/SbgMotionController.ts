import * as THREE from "three";
import { sbgAdapter } from "./SbgOrientationAdapter";
import {
  IDENTITY_SBG_QUAT,
  ZERO_MOTION,
  type SbgQuaternion,
  type VesselMotion,
} from "./sbgTypes";

/**
 * Owns the live SBG sample, the experimental reference attitude,
 * and optional visualization-only smoothing.
 *
 * Measured values are never mutated by smoothing.
 * Only the pose written onto `motionRoot` is filtered.
 */
export class SbgMotionController {
  private raw: VesselMotion = { ...ZERO_MOTION };
  private rawQuat: THREE.Quaternion = new THREE.Quaternion();

  private refQuat = new THREE.Quaternion();
  private refPos = new THREE.Vector3();

  private displayPos = new THREE.Vector3();
  private displayQuat = new THREE.Quaternion();
  private targetPos = new THREE.Vector3();
  private targetQuat = new THREE.Quaternion();

  /** Scratch axis for the body->world heading projection. Never escapes this class. */
  private static readonly scratchForward = new THREE.Vector3();

  /** True once displayPos/displayQuat have been seeded from targetPos/targetQuat. */
  private displayInitialized = false;

  /** 0 = no filtering (direct). Typical visual value ≈ 0.08. */
  visualSmoothing = 0;

  constructor() {
    this.rawQuat.identity();
    this.refQuat.identity();
    this.syncTarget();
    this.displayPos.copy(this.targetPos);
    this.displayQuat.copy(this.targetQuat);
    this.displayInitialized = true;
  }

  getRawMotion(): VesselMotion {
    return { ...this.raw };
  }

  setMotion(motion: VesselMotion): void {
    this.raw = { ...motion };
    this.rawQuat = sbgAdapter.eulerToSbgQuaternion(
      motion.roll,
      motion.pitch,
      motion.yaw,
    );
    this.syncTarget();
  }

  setEuler(rollRad: number, pitchRad: number, yawRad: number): void {
    this.raw.roll = rollRad;
    this.raw.pitch = pitchRad;
    this.raw.yaw = yawRad;
    this.rawQuat = sbgAdapter.eulerToSbgQuaternion(rollRad, pitchRad, yawRad);
    this.syncTarget();
  }

  /**
   * Accept a raw SBG quaternion (q0 = W, q1 = X, q2 = Y, q3 = Z).
   *
   * `Quaternion.set` stores components verbatim, and both `applyQuaternion` and
   * `makeRotationFromQuaternion` assume unit length: a 1 % norm error makes every
   * derived transform 1 % short and slightly sheared (det(R) = 0.9988 instead of 1),
   * which reads as a hull drawn 2 % small. Invert() is a pure conjugate, so the error
   * does not cancel in `relativeQuaternion`. A zero-length quaternion is rejected
   * outright, since normalizing it yields NaN.
   */
  setQuaternion(q: SbgQuaternion): void {
    this.rawQuat.set(q.q1, q.q2, q.q3, q.q0);
    if (this.rawQuat.lengthSq() < 1e-12) return;
    this.rawQuat.normalize();
    // Keep the Euler state consistent with what is rendered; otherwise getRawMotion()
    // reports zeros while the vessel visibly rolls.
    //
    // Order MUST be "ZYX". The forward build is eulerToSbgQuaternion's
    // qYaw ⊗ qPitch ⊗ qRoll about SBG body Z (down), Y (starboard), X (forward) — i.e.
    // R = Rz·Ry·Rx, the aerospace NED convention. To invert that, Three.js needs the
    // order whose matrix product matches: "ZYX". "YXZ" means R = Ry·Rx·Rz, a different
    // rotation, so a perfectly valid attitude decomposes into wrong angles: feeding back
    // roll 20 / pitch 10 / yaw 30 returns roll 12.39 / pitch 18.65 / yaw 30.28, an 8.65°
    // error on a single axis that then propagates into everything reading getRawMotion().
    const euler = new THREE.Euler().setFromQuaternion(this.rawQuat, "ZYX");
    this.raw.roll = euler.x;
    this.raw.pitch = euler.y;
    this.raw.yaw = euler.z;
    this.syncTarget();
  }

  /**
   * Capture the current attitude / position as experimental zero.
   * Geometry is not modified.
   */
  zeroAttitude(): void {
    this.refQuat.copy(this.rawQuat);
    this.refPos.set(this.raw.surge, this.raw.sway, this.raw.heave);
    this.syncTarget();
    this.displayPos.copy(this.targetPos);
    this.displayQuat.copy(this.targetQuat);
  }

  setReferenceAttitude(q: SbgQuaternion = IDENTITY_SBG_QUAT): void {
    this.refQuat.set(q.q1, q.q2, q.q3, q.q0);
    // A non-unit reference makes every relative attitude non-unit, because invert() is a
    // conjugate that does not undo a norm error.
    if (this.refQuat.lengthSq() >= 1e-12) this.refQuat.normalize();
    this.syncTarget();
  }

  clearReferenceAttitude(): void {
    this.refQuat.identity();
    this.refPos.set(0, 0, 0);
    this.syncTarget();
  }

  setVisualSmoothing(value: number): void {
    const next = Math.max(0, Math.min(1, value));
    if (next === this.visualSmoothing) return;
    this.visualSmoothing = next;
    // Seed the display state on the first value and whenever smoothing is switched off,
    // so enabling it does not interpolate from a stale pose. Without this the vessel
    // visibly "settles into" its current attitude on every page load (measured 108 deg
    // of error on the first frame, ~0.9 s to converge).
    if (next === 0 || !this.displayInitialized) {
      this.displayPos.copy(this.targetPos);
      this.displayQuat.copy(this.targetQuat);
      this.displayInitialized = true;
    }
  }

  /**
   * Advance visualization smoothing and write the pose onto `motionRoot`.
   */
  update(dt: number, motionRoot: THREE.Object3D): void {
    if (this.visualSmoothing <= 0) {
      motionRoot.position.copy(this.targetPos);
      motionRoot.quaternion.copy(this.targetQuat);
      return;
    }
    const alpha = 1 - Math.pow(1 - this.visualSmoothing, Math.max(dt, 0) * 60);
    this.displayPos.lerp(this.targetPos, alpha);
    this.displayQuat.slerp(this.targetQuat, alpha);
    motionRoot.position.copy(this.displayPos);
    motionRoot.quaternion.copy(this.displayQuat);
  }

  applyImmediate(motionRoot: THREE.Object3D): void {
    motionRoot.position.copy(this.targetPos);
    motionRoot.quaternion.copy(this.targetQuat);
    this.displayPos.copy(this.targetPos);
    this.displayQuat.copy(this.targetQuat);
  }

  private syncTarget(): void {
    const qRel = sbgAdapter.relativeQuaternion(this.rawQuat, this.refQuat);
    const rendered = sbgAdapter.quaternionSbgToThree(qRel.w, qRel.x, qRel.y, qRel.z);

    const surge = this.raw.surge - this.refPos.x;
    const sway = this.raw.sway - this.refPos.y;
    const heave = this.raw.heave - this.refPos.z;

    // Rotate body-frame surge/sway into the horizontal plane by HEADING ONLY.
    //
    // Why heading-only: surge and sway are the vessel's HORIZONTAL displacement channels
    // and heave is its vertical one (per SBG's SHIP_MOTION contract). Projecting the body
    // axes through the full attitude quaternion put pitch and roll into the horizontal
    // translation: at 30 deg of pitch, 1 m of surge rendered as 0.866 m of horizontal
    // travel while the accompanying 0.5 m of VERTICAL travel was silently discarded,
    // because Y is pinned to -heave. That is an inconsistent projection — it attenuated
    // the magnitude it kept and threw away the part that explained the difference.
    //
    // Why not extract a yaw angle from the rendered quaternion: the render frame is
    // Three.js Y-up while SBG yaw is right-handed about SBG +Z (DOWN), and T = Rx(+90 deg)
    // maps SBG +Z down to Three -Y. So a naive Euler extraction gives euler.y = -sbgYaw
    // and feeding it back applies the reflection of the correct rotation — at heading 90
    // deg the vessel translated exactly astern while its bow pointed exactly abeam. It is
    // also contaminated by roll/pitch.
    //
    // Instead take the rendered bow, keep only its HORIZONTAL direction, and read the
    // heading straight off that. Exact for any roll/pitch, branch-free, no Euler order to
    // get wrong, and it reduces to the identity at zero roll/pitch.
    const bow = SbgMotionController.scratchForward
      .set(1, 0, 0)
      .applyQuaternion(rendered);
    const heading = Math.atan2(bow.z, bow.x);
    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);

    this.targetPos.set(
      surge * cosH - sway * sinH,
      -heave,
      surge * sinH + sway * cosH
    );
    this.targetQuat.copy(rendered);
  }
}
