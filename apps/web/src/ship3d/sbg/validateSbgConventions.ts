import * as THREE from "three";
import { sbgAdapter } from "./SbgOrientationAdapter";

export interface SbgConventionCheck {
  rollPositiveStarboardDown: boolean;
  pitchPositiveBowUp: boolean;
  yawPositiveBowToStarboard: boolean;
  heavePositiveDown: boolean;
  allPassed: boolean;
}

/**
 * Lightweight deterministic self-check for the SBG -> Three.js mapping.
 * This does not require a renderer and can be used by the parent application
 * as a regression check after future refactors.
 */
export function validateSbgConventions(): SbgConventionCheck {
  const a = THREE.MathUtils.degToRad(10);

  const toThree = (roll: number, pitch: number, yaw: number) => {
    const qSbg = sbgAdapter.eulerToSbgQuaternion(roll, pitch, yaw);
    return sbgAdapter.quaternionSbgToThree(qSbg.w, qSbg.x, qSbg.y, qSbg.z);
  };

  const starboard = new THREE.Vector3(0, 0, 1).applyQuaternion(toThree(a, 0, 0));
  const bowPitch = new THREE.Vector3(1, 0, 0).applyQuaternion(toThree(0, a, 0));
  const bowYaw = new THREE.Vector3(1, 0, 0).applyQuaternion(toThree(0, 0, a));
  const heave = sbgAdapter.positionSbgToThree(0, 0, 1);

  const result = {
    rollPositiveStarboardDown: starboard.y < 0,
    pitchPositiveBowUp: bowPitch.y > 0,
    yawPositiveBowToStarboard: bowYaw.z > 0,
    heavePositiveDown: heave.y < 0,
  };

  return {
    ...result,
    allPassed: Object.values(result).every(Boolean),
  };
}
