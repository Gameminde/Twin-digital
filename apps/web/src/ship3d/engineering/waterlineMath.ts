export type SceneWaterlineStatus = "MEASURED" | "PROVISIONAL";

export interface SceneWaterlineInput {
  hullDraftM: number;
  measuredDraftM?: number;
  cgZM?: number;
}

export interface SceneWaterline {
  surfaceY: number;
  status: SceneWaterlineStatus;
}

const PROVISIONAL_FREEBOARD_GAIN_RATIO = 0.22;
const MIN_PROVISIONAL_FREEBOARD_GAIN_M = 0.018;
const MAX_PROVISIONAL_FREEBOARD_GAIN_M = 0.035;

/**
 * Resolve the visual free-surface height in the Three.js hull frame.
 *
 * The procedural hull is authored with its design waterline at y=0. A measured draft can
 * move that line relative to the provisional hull draft; the CG re-origin must not, because
 * it is an animation pivot change rather than a new free-surface datum.
 */
export function resolveSceneWaterline(input: SceneWaterlineInput): SceneWaterline {
  const hullDraftM = finitePositive(input.hullDraftM) ? input.hullDraftM : 0;
  if (finitePositive(input.measuredDraftM) && hullDraftM > 0) {
    return { surfaceY: input.measuredDraftM - hullDraftM, status: "MEASURED" };
  }

  const provisionalDrop = Math.min(
    MAX_PROVISIONAL_FREEBOARD_GAIN_M,
    Math.max(MIN_PROVISIONAL_FREEBOARD_GAIN_M, hullDraftM * PROVISIONAL_FREEBOARD_GAIN_RATIO)
  );
  return { surfaceY: -provisionalDrop, status: "PROVISIONAL" };
}

function finitePositive(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}
