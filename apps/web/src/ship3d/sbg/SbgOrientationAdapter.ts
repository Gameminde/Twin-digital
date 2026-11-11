import * as THREE from "three";
import type { RenderedMotion, SbgQuaternion, VesselMotion } from "./sbgTypes";

/**
 * Single conversion layer between the SBG body frame and the Three.js render frame.
 *
 * SBG / vessel input          Three.js render (Y-up)
 * ---------------------------- ----------------------------
 * +X  FORWARD / BOW           +X  FORWARD / BOW
 * +Y  STARBOARD               +Z  STARBOARD
 * +Z  DOWN                    -Y  DOWN            (Three.js +Y is up)
 *
 * The frames differ by a +90° rotation about X:
 *   p_three = T · p_sbg
 *   T = Rx(+π/2)
 *
 *   T = | 1  0  0 |        three.x =  sbg.x   (surge, forward)
 *       | 0  0 -1 |        three.y = -sbg.z   (heave down -> -Y, because +Y is up)
 *       | 0  1  0 |        three.z =  sbg.y   (sway, starboard)
 *
 * det(T) = +1: this is a proper rotation, not a reflection, so handedness — and with it
 * the sign of roll and sway — is preserved. Verified in tests.
 *
 * Rotations are converted by conjugation with the same T:
 *   q_three = q_T ⊗ q_sbg ⊗ q_T⁻¹
 *
 * Because T maps SBG +Z (down) to Three -Y, a positive SBG yaw (right-handed about
 * DOWN, i.e. clockwise seen from above) becomes a rotation about Three -Y. Anything
 * consuming the rendered quaternion must not assume euler.y == SBG yaw.
 *
 * Do not apply ad-hoc sign flips anywhere else in the application.
 */
export class SbgOrientationAdapter {
  private readonly qT: THREE.Quaternion;
  private readonly qTInv: THREE.Quaternion;
  private readonly tmpSbg = new THREE.Quaternion();
  private readonly tmpOut = new THREE.Quaternion();
  private readonly qRoll = new THREE.Quaternion();
  private readonly qPitch = new THREE.Quaternion();
  private readonly qYaw = new THREE.Quaternion();

  constructor() {
    this.qT = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      Math.PI / 2,
    );
    this.qTInv = this.qT.clone().invert();
  }

  /**
   * Convert an SBG-frame position (metres) to the Three.js render frame.
   */
  positionSbgToThree(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, -z, y);
  }

  /**
   * Convert a Three.js-frame position back to the SBG frame.
   */
  positionThreeToSbg(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, z, -y);
  }

  /**
   * Build an SBG-frame quaternion from roll / pitch / yaw.
   * The composition qYaw · qPitch · qRoll applies the active rotations in
   * roll → pitch → yaw order, matching the SBG convention used for combined angles.
   */
  eulerToSbgQuaternion(roll: number, pitch: number, yaw: number): THREE.Quaternion {
    this.qRoll.setFromAxisAngle(new THREE.Vector3(1, 0, 0), roll);
    this.qPitch.setFromAxisAngle(new THREE.Vector3(0, 1, 0), pitch);
    this.qYaw.setFromAxisAngle(new THREE.Vector3(0, 0, 1), yaw);
    return this.qYaw.clone().multiply(this.qPitch).multiply(this.qRoll);
  }

  /**
   * Conjugate an SBG quaternion into the Three.js render frame.
   * q0 = W, q1 = X, q2 = Y, q3 = Z.
   */
  quaternionSbgToThree(q0: number, q1: number, q2: number, q3: number): THREE.Quaternion {
    this.tmpSbg.set(q1, q2, q3, q0);
    this.tmpOut.copy(this.qT).multiply(this.tmpSbg).multiply(this.qTInv);
    return this.tmpOut.clone();
  }

  /**
   * Convert a complete SBG 6-DOF sample into a Three.js pose.
   */
  convertMotion(motion: VesselMotion): RenderedMotion {
    const qSbg = this.eulerToSbgQuaternion(motion.roll, motion.pitch, motion.yaw);
    const qThree = this.quaternionSbgToThree(qSbg.w, qSbg.x, qSbg.y, qSbg.z);
    return {
      position: {
        x: motion.surge,
        y: -motion.heave,
        z: motion.sway,
      },
      quaternion: {
        x: qThree.x,
        y: qThree.y,
        z: qThree.z,
        w: qThree.w,
      },
    };
  }

  convertQuaternion(q: SbgQuaternion): RenderedMotion {
    const qThree = this.quaternionSbgToThree(q.q0, q.q1, q.q2, q.q3);
    return {
      position: { x: 0, y: 0, z: 0 },
      quaternion: {
        x: qThree.x,
        y: qThree.y,
        z: qThree.z,
        w: qThree.w,
      },
    };
  }

  /**
   * Relative SBG orientation: q_rel = q_ref⁻¹ ⊗ q_current.
   */
  relativeQuaternion(current: THREE.Quaternion, reference: THREE.Quaternion): THREE.Quaternion {
    return reference.clone().invert().multiply(current);
  }
}

export const sbgAdapter = new SbgOrientationAdapter();
