import { computeHydrostatics, type Hydrostatics } from "../../lib/hydrostatics";
import {
  buildParametricHull,
  PROJECT_MODEL,
  projectBlockCoefficient,
  type BuiltHull
} from "../../lib/parametricHull";

/**
 * The vessel's hydrostatic state, derived from geometry rather than assumed.
 *
 * ## What changed and why it matters
 *
 * Until now the 3D hull was a picture. Three documents in this repository said so explicitly
 * (`CORRECTION_PLAN.md:130`, `SCIENTIFIC_CHANGELOG_V3_2.md:48`, `README.md:112`) because a
 * procedural surface has no waterplane you can integrate — and without a waterplane there is no
 * GM, no righting moment and no natural roll period. Every one of those quantities was therefore
 * unavailable, which is precisely why the twin could not predict anything.
 *
 * This module closes that gap by deriving the hull from a block coefficient the project's own
 * numbers imply, so the geometry and the mass finally describe the same ship.
 *
 * ## What is still inferred, and is labelled as such
 *
 * - **Draft** is `0.145 m` and remains `PROVISIONAL` in `vesselConfig.ts`. It is the one number
 *   that makes the displacement consistent with the mass, but it was not measured.
 * - **KG** has never been supplied (`DEFAULT_CG` is `{x:0,y:0,z:0}` with status `PROVISIONAL`,
 *   which is a placeholder, not a measurement). GM is therefore reported as a *function of KG*
 *   rather than as a single value. Inventing a KG to make GM look good would be exactly the
 *   fabrication the project forbids.
 * - **Roll radius of gyration** is taken as `0.40·B/2`, the usual approximation for a
 *   container ship. It is labelled `ASSUMED` wherever it influences a result.
 *
 * Nothing here replaces a measurement. Every derived number carries the state of the inputs it
 * came from, so the UI can show a computed GM next to a placeholder KG without either lying.
 */

/** Result state of a derived quantity — mirrors the discipline used across the app. */
export type DerivationState = "DERIVED" | "ASSUMED_INPUT" | "MISSING_INPUT";

export interface VesselHydrostatics {
  /** The built hull used for the integration. */
  readonly hull: BuiltHull;
  /** Full hydrostatic set at the design draft. */
  readonly hydrostatics: Hydrostatics;
  /** Mass implied by displacement at the given water density, kg. */
  readonly displacedMassKg: number;
  /** The block coefficient the project's numbers imply. */
  readonly impliedBlockCoefficient: number;
  /** The block coefficient the hull actually integrates to. */
  readonly realisedBlockCoefficient: number;
  /** Water density used, kg/m³. */
  readonly waterDensityKgM3: number;
  /** Draft used, m — PROVISIONAL. */
  readonly draftM: number;
  readonly draftState: "PROVISIONAL";
}

const WATER_DENSITY_KG_M3 = PROJECT_MODEL.waterDensityKgM3;

/**
 * Build and integrate the vessel hull.
 *
 * Pure and deterministic — the integration grid is fine enough that repeated calls agree to
 * well within any physically meaningful tolerance, and the result is memoised by the caller
 * rather than here so the function stays testable.
 */
export function computeVesselHydrostatics(waterDensityKgM3 = WATER_DENSITY_KG_M3): VesselHydrostatics {
  const impliedCb = projectBlockCoefficient();
  const hull = buildParametricHull({
    loaM: PROJECT_MODEL.loaM,
    beamM: PROJECT_MODEL.beamM,
    draftM: PROJECT_MODEL.draftM,
    blockCoefficient: impliedCb
  });
  // 601 x 301 is fine enough that the volume agrees with the analytic solve to ~1e-4 while
  // staying fast enough to run on every mount of the 3D scene.
  const hydrostatics = computeHydrostatics(hull, PROJECT_MODEL.draftM, {
    stations: 601,
    sectionSamples: 301
  });
  return {
    hull,
    hydrostatics,
    displacedMassKg: hydrostatics.volumeM3 * waterDensityKgM3,
    impliedBlockCoefficient: impliedCb,
    realisedBlockCoefficient: hydrostatics.blockCoefficient,
    waterDensityKgM3,
    draftM: PROJECT_MODEL.draftM,
    draftState: "PROVISIONAL"
  };
}

// ---------------------------------------------------------------------------
// Stability as a function of KG — never a single fabricated number
// ---------------------------------------------------------------------------

export interface StabilityAtKg {
  /** The KG the caller supplied, m above keel. */
  readonly kgM: number;
  /** Metacentric height GM = KM_t − KG, m. */
  readonly gmM: number;
  /** Natural roll period, s. */
  readonly rollPeriodS: number;
  /** The roll radius of gyration used, m. */
  readonly gyrationRadiusM: number;
  /** How the gyration radius was obtained. */
  readonly gyrationSource: "ASSUMED_0.40_BEAM_OVER_2";
  /** State of the KG input. */
  readonly kgState: DerivationState;
}

/** Non-dimensional roll radius of gyration for a container ship, as a fraction of B/2. */
export const ROLL_GYRATION_FACTOR = 0.4;

const GRAVITY = 9.80665;

/**
 * Roll period and GM for a given KG.
 *
 * The roll period comes from the standard single-degree-of-freedom approximation
 *
 *     T = 2π·√(k² / (g·GM))
 *
 * with the gyration radius `k` taken as `0.40·B/2`. That coefficient is an industry rule of
 * thumb for container ships, not a measurement of this model — the caller receives it as
 * `gyrationSource` so it can be presented honestly.
 *
 * Returns `null` rather than a number when GM is non-positive: a negative GM is a stable-but-
 * inverted condition in which the roll period has no real value, and returning `Infinity` or a
 * negative period would be worse than admitting the vessel does not float upright.
 */
export function stabilityAtKg(stats: VesselHydrostatics, kgM: number): StabilityAtKg | null {
  const gmM = stats.hydrostatics.kmTransverseM - kgM;
  if (!(gmM > 0)) return null;
  const gyrationRadiusM = ROLL_GYRATION_FACTOR * (PROJECT_MODEL.beamM / 2);
  const rollPeriodS = 2 * Math.PI * Math.sqrt((gyrationRadiusM * gyrationRadiusM) / (GRAVITY * gmM));
  return {
    kgM,
    gmM,
    rollPeriodS,
    gyrationRadiusM,
    gyrationSource: "ASSUMED_0.40_BEAM_OVER_2",
    kgState: "ASSUMED_INPUT"
  };
}

/** True when the supplied KG produces a positive GM and a real roll period. */
export function hasPositiveStability(stats: VesselHydrostatics, kgM: number): boolean {
  return stabilityAtKg(stats, kgM) !== null;
}

/**
 * Full-scale roll period for a model-measured period, by Froude similarity.
 *
 * Periods scale as √λ. With λ = 100, the full-scale period is ten times the model's — a useful
 * cross-check, because a measured model period that implies an absurd full-scale period is
 * evidence that something in the model or the measurement is wrong.
 *
 * `scaleRatio` is typed `number`, not the literal `100`: a basin may run a different scale, and
 * pinning it to this project's ratio would make the function silently unusable elsewhere.
 */
export function fullScaleRollPeriod(modelPeriodS: number, scaleRatio: number = PROJECT_MODEL.scaleRatio): number {
  return modelPeriodS * Math.sqrt(scaleRatio);
}

/** Inverse of `fullScaleRollPeriod`. */
export function modelRollPeriod(fullScalePeriodS: number, scaleRatio: number = PROJECT_MODEL.scaleRatio): number {
  return fullScalePeriodS / Math.sqrt(scaleRatio);
}
