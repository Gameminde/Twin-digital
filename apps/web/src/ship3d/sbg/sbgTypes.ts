/**
 * SBG vessel-motion types.
 *
 * SBG / vessel body frame (input):
 *   +X = FORWARD / BOW
 *   +Y = STARBOARD
 *   +Z = DOWN
 *
 * Translations in that frame:
 *   +SURGE = FORWARD
 *   +SWAY  = STARBOARD
 *   +HEAVE = DOWN
 *
 * Angular convention (right-handed in the SBG frame):
 *   +ROLL  = starboard down / port up
 *   +PITCH = bow up
 *   +YAW   = bow to starboard
 *
 * Units:
 *   translations — metres
 *   angles       — radians
 *   quaternion   — q0 = W, q1 = X, q2 = Y, q3 = Z (Hamilton, scalar first)
 */

export interface VesselMotion {
  surge: number;
  sway: number;
  heave: number;
  roll: number;
  pitch: number;
  yaw: number;
}

export interface SbgQuaternion {
  q0: number;
  q1: number;
  q2: number;
  q3: number;
}

export interface RenderedMotion {
  position: { x: number; y: number; z: number };
  quaternion: { x: number; y: number; z: number; w: number };
}

export const ZERO_MOTION: VesselMotion = {
  surge: 0,
  sway: 0,
  heave: 0,
  roll: 0,
  pitch: 0,
  yaw: 0,
};

export const IDENTITY_SBG_QUAT: SbgQuaternion = {
  q0: 1,
  q1: 0,
  q2: 0,
  q3: 0,
};
