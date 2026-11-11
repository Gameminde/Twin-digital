import type { CenterOfGravity, HullParams, SbgReference, WaterlineConfig } from "./vesselTypes";

/**
 * Confirmed project values.
 *
 * Full-scale displacement and laboratory-model mass are different quantities.
 * Do not interchange them.
 */
export const VESSEL = {
  type: "Large Container Ship",

  fullScale: {
    loa: 400.0,
    beam: 65.0,
    referenceHeight: 21.0,
    displacement: 298885,
  },

  scaleRatio: 100,

  modelScale: {
    loa: 4.0,
    beam: 0.65,
    referenceHeight: 0.21,
    targetMass: 298.885,
  },
} as const;

/**
 * Procedural geometry assumptions.
 *
 * IMPORTANT:
 * - LOA and beam come from the project data.
 * - `depth` is the supplied vertical reference dimension, not claimed to be
 *   the vessel's total air-draft or moulded depth unless later confirmed.
 * - `draft` is deliberately PROVISIONAL. It exists only so the procedural
 *   hull has a plausible waterline. It must be replaced when a measured
 *   experimental draft is available.
 */
export const HULL_PARAMS: HullParams = {
  loa: VESSEL.modelScale.loa,
  beam: VESSEL.modelScale.beam,
  depth: VESSEL.modelScale.referenceHeight,
  draft: 0.145,
  draftStatus: "PROVISIONAL",
};

/**
 * Physical references are stored in the SBG vessel/body frame:
 * +X forward, +Y starboard, +Z down.
 */
export const DEFAULT_CG: CenterOfGravity = {
  x: 0,
  y: 0,
  z: 0,
  status: "PROVISIONAL",
};

/** SBG sensor position has not yet been measured/supplied. */
export const DEFAULT_SBG: SbgReference = {
  x: 0,
  y: 0,
  z: 0,
  status: "NOT_PROVIDED",
};

export const DEFAULT_WATERLINE: WaterlineConfig = {
  offsetY: 0,
  status: "PROVISIONAL",
};

/** ISO container dimensions at model scale (1:100). */
export const CONTAINER = {
  ft20: { l: 0.06058, w: 0.02438, h: 0.02591 },
  ft40: { l: 0.12192, w: 0.02438, h: 0.02591 },
  ft40hc: { l: 0.12192, w: 0.02438, h: 0.02896 },
} as const;
