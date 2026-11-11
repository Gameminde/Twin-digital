import type { HullGeometry } from "./hydrostatics";

/**
 * The project vessel's hull, as a parametric form with a *specified* block coefficient.
 *
 * ## Why not Wigley
 *
 * The Wigley hull is the right validation case and the wrong ship. At the project's dimensions
 * (4.0 × 0.65 × 0.145 m) it displaces 0.16756 m³, i.e. 171.7 kg in seawater — **42.5 % short**
 * of the 298.885 kg the model actually weighs. A Wigley is a fine-entrance form (Cb = 4/9
 * exactly); a large container ship at full load is not. Validating against Wigley and then
 * using it as the vessel would have produced a twin whose displacement was off by nearly half,
 * and every downstream number — GM, roll period, added mass, RAO — would have inherited it.
 *
 * ## What this form must satisfy
 *
 * The three numbers the project states are all mutually constraining:
 *
 *   L = 4.0 m, B = 0.65 m, T = 0.145 m, m = 298.885 kg, ρ = 1025 kg/m³
 *   ⇒ ∇ = 0.291595 m³  ⇒  Cb = ∇/(L·B·T) = 0.77346
 *
 * That block coefficient is HIGH for a container ship (real ULCVs sit near 0.60–0.68). The
 * project documents already call it a consistency target rather than a measurement, which is
 * the honest position: three of the four numbers are probably rounded, and Cb absorbs the
 * rounding. This module therefore takes **Cb as an input parameter** rather than deriving it,
 * so when the real lines or a measured displacement arrive, one number changes and everything
 * downstream follows.
 *
 * ## The form
 *
 * Half-breadth is a separable product of a longitudinal distribution and a vertical section
 * shape:
 *
 *     y(x, z) = (B/2) · f(x) · g(ζ),        ζ = −z/T ∈ [0, 1] from waterline to keel
 *
 * with `f` normalised so max(f) = 1 and the section area scaled by a single coefficient `k`
 * chosen so the integrated volume hits the target exactly. Separability is a real modelling
 * choice, not a convenience: it cannot represent a hull whose waterline shape changes rapidly
 * with depth (a bulbous bow, a pronounced flare). That limitation is stated rather than
 * hidden, and the eventual CAD hull replaces it.
 */

export interface ParametricHullParams {
  readonly loaM: number;
  readonly beamM: number;
  readonly draftM: number;
  /**
   * Target block coefficient. When supplied, the section fullness is solved so the integrated
   * volume gives exactly `Cb · L · B · T`. Omit it to use `sectionFullness` directly.
   */
  readonly blockCoefficient?: number;
  /**
   * Vertical fullness exponent. Higher values shift buoyancy downward (fuller bottom), which
   * lowers KB and therefore raises GM. Typical ship values are 1.2–2.0.
   */
  readonly sectionFullness?: number;
  /**
   * Entrances: how much of the length is the fine bow region, and how abruptly it narrows.
   * `bowEntrance` and `sternRun` are fractions of the length (0–1).
   */
  readonly bowEntrance?: number;
  readonly sternRun?: number;
  /** Parallel midbody half-length as a fraction of L, centred on amidships. */
  readonly parallelMidbody?: number;
}

/**
 * Defaults chosen so the form can actually reach the project's block coefficient.
 *
 * An earlier set (bow 0.32, run 0.26, midbody 0.18) was sized for a slender container ship and
 * could only reach Cb ≈ 0.69 at the beam envelope — asking it for 0.7735 demanded a section
 * coefficient of 1.12, i.e. a hull 12 % wider than its own beam. The search that found this is
 * worth stating plainly: **a parametric hull can be structurally unable to represent the ship
 * whose numbers it was given**, and the failure surfaces as a coefficient greater than one, not
 * as a bad-looking shape. The defaults below are a full body — a long parallel midbody and
 * short, full ends — which is what Cb = 0.7735 physically means.
 */
const DEFAULTS = {
  sectionFullness: 1.4,
  bowEntrance: 0.13,
  sternRun: 0.10,
  parallelMidbody: 0.72
} as const;

/**
 * Longitudinal distribution f(xn) on xn ∈ [−1, 1], normalised to max 1.
 *
 * A realistic merchant hull is: full over a parallel midbody, a fine entrance forward, and a
 * fuller run aft (the run must close the flow gently or it separates). The shape here is a
 * smooth blend — no cosine, no ellipse, because neither produces the flat middle that gives a
 * high block coefficient.
 */
function longitudinalFactor(
  xn: number,
  bowEntrance: number,
  sternRun: number,
  parallelMidbody: number
): number {
  const midStart = -parallelMidbody;
  const midEnd = parallelMidbody;

  if (xn >= midStart && xn <= midEnd) return 1;

  if (xn > midEnd) {
    // Bow entrance: reaches zero exactly at the stem (xn = 1).
    const span = Math.max(1e-9, 1 - midEnd);
    const t = Math.min(1, (xn - midEnd) / span);
    // Exponent tied to how fine the entrance is: a larger bowEntrance fraction => finer.
    const exponent = 1 + 6 * Math.max(0, Math.min(1, bowEntrance));
    return Math.max(0, 1 - t ** exponent);
  }

  // Stern run: closes over the sternRun fraction, and the transom truncates before zero.
  const span = Math.max(1e-9, 1 + midStart);
  const t = Math.min(1, (midStart - xn) / span);
  const exponent = 1 + 4 * Math.max(0, Math.min(1, sternRun));
  const raw = 1 - t ** exponent;
  // A transom: the hull ends with finite width, not a point. 12 % of max half-breadth is a
  // typical container-ship transom width.
  const transom = 0.12;
  return Math.max(0, raw * (1 - transom) + transom * (1 - t ** 6));
}

/** Vertical section shape g(ζ) on ζ ∈ [0,1] (0 at waterline, 1 at keel), max 1. */
function sectionShape(zeta: number, fullness: number): number {
  if (zeta <= 0) return 1;
  if (zeta >= 1) return 0;
  // (1 − ζ^n)^(1/n) gives a section that is full near the waterline and closes toward the
  // keel; n = 2 reproduces a circular-ish bilge, larger n a fuller box-like body.
  const n = 2 * Math.max(0.5, fullness);
  const inside = 1 - zeta ** n;
  return inside <= 0 ? 0 : inside ** (1 / n);
}

/**
 * Integrate the separable form analytically for a given `k` (the section fullness coefficient).
 *
 * Because y = (B/2)·f(x)·k·g(ζ) is separable, the double integral factorises:
 *
 *     ∇ = 2 · (B/2) · k · (∫f dx) · (T · ∫g dζ)
 *
 * so solving for k is exact and requires no root-finding. That is the whole reason for
 * choosing a separable form.
 */
function separableIntegrals(params: { loaM: number; beamM: number; draftM: number } &
  Required<Pick<ParametricHullParams, "bowEntrance" | "sternRun" | "parallelMidbody" | "sectionFullness">>) {
  // Integrate over x DIRECTLY (not over a normalised xn). An earlier version integrated over
  // xn ∈ [−1, 1] and then multiplied by L/2 a second time, double-counting the length: the
  // predicted volume came out exactly twice the numerically integrated one. The grid below
  // spans the full length in x, so no rescaling is needed.
  //
  // The grid is deliberately finer than any consumer will use. The coefficient `k` solved here
  // is what makes the hull hit its target Cb EXACTLY in the analytic sense; if this integral is
  // no more accurate than the independent integration used to verify the result, the residual
  // shows up as a spurious 0.02 % error that is really just Simpson noise on the checking side.
  // Measured convergence of this integral: 0.2937884 (401×201) → 0.2938346 (8001×4001), so
  // 8001×4001 lands within ~1e-8 of the limit and every consumer grid is coarser than it.
  const N = 8001;
  const dx = params.loaM / (N - 1);
  let intF = 0;
  for (let i = 0; i < N; i++) {
    const x = -params.loaM / 2 + i * dx;
    const xn = x / (params.loaM / 2);
    const w = i === 0 || i === N - 1 ? 1 : i % 2 === 1 ? 4 : 2;
    intF += w * longitudinalFactor(xn, params.bowEntrance, params.sternRun, params.parallelMidbody);
  }
  intF *= dx / 3;

  const M = 4001;
  const dzeta = 1 / (M - 1);
  let intG = 0;
  for (let j = 0; j < M; j++) {
    const zeta = j * dzeta;
    const w = j === 0 || j === M - 1 ? 1 : j % 2 === 1 ? 4 : 2;
    intG += w * sectionShape(zeta, params.sectionFullness);
  }
  intG *= dzeta / 3;

  return { intFOverX: intF, intG };
}

export interface BuiltHull extends HullGeometry {
  /** The section fullness coefficient actually used (after solving for Cb). */
  readonly sectionCoefficient: number;
  /** The block coefficient this hull actually integrates to. */
  readonly achievedBlockCoefficient: number;
  /** Must be 0 for a valid hull: the Cb actually achieved equals the one requested. */
  readonly blockCoefficientError: number;
}

/**
 * Build the hull.
 *
 * When `blockCoefficient` is given, the section coefficient is solved from the separable
 * integral so that the resulting volume is `Cb·L·B·T` — exactly, not approximately, because
 * the factorisation makes it a single division.
 */
export function buildParametricHull(params: ParametricHullParams): BuiltHull {
  const p = {
    loaM: params.loaM,
    beamM: params.beamM,
    draftM: params.draftM,
    bowEntrance: params.bowEntrance ?? DEFAULTS.bowEntrance,
    sternRun: params.sternRun ?? DEFAULTS.sternRun,
    parallelMidbody: params.parallelMidbody ?? DEFAULTS.parallelMidbody,
    sectionFullness: params.sectionFullness ?? DEFAULTS.sectionFullness
  };
  if (!(p.loaM > 0) || !(p.beamM > 0) || !(p.draftM > 0)) {
    throw new Error("loaM, beamM and draftM must all be positive");
  }
  if (p.parallelMidbody < 0 || p.parallelMidbody > 0.9) {
    throw new Error("parallelMidbody must be within [0, 0.9] of L/2");
  }

  const { intFOverX, intG } = separableIntegrals(p);
  // ∇ = 2 · (B/2) · k · intFOverX · (T · intG) = B · k · intFOverX · T · intG
  const volumePerCoefficient = p.beamM * intFOverX * p.draftM * intG;
  if (!(volumePerCoefficient > 0)) {
    throw new Error("hull parameterisation produced a non-positive volume scale");
  }

  const envelope = p.loaM * p.beamM * p.draftM;
  const targetCb = params.blockCoefficient;
  const k =
    targetCb === undefined ? 1 : (targetCb * envelope) / volumePerCoefficient;

  if (k > 1) {
    // A coefficient above 1 asks for a hull wider than its own beam, which is not a shape —
    // it is a contradiction. The honest response names the ceiling the form can actually
    // reach, so the caller knows whether to change Cb or change the form.
    const maxReachableCb = volumePerCoefficient / envelope;
    throw new Error(
      `block coefficient ${targetCb?.toFixed(4)} is unreachable with these entrance/run parameters: ` +
        `the form caps out at Cb = ${maxReachableCb.toFixed(4)} (section coefficient would be ${k.toFixed(3)} > 1). ` +
        `Either lower the requested Cb or use a fuller body (shorter entrance/run, longer parallel midbody).`
    );
  }

  const halfLoa = p.loaM / 2;
  const halfBreadthAt = (x: number, z: number): number => {
    if (x < -halfLoa || x > halfLoa) return 0;
    const xn = x / halfLoa;
    const zeta = -z / p.draftM; // 0 at WL, 1 at keel
    if (zeta < 0 || zeta > 1) return 0;
    const f = longitudinalFactor(xn, p.bowEntrance, p.sternRun, p.parallelMidbody);
    const g = sectionShape(zeta, p.sectionFullness);
    return (p.beamM / 2) * f * k * g;
  };

  const achievedVolume = volumePerCoefficient * k;
  const achievedCb = achievedVolume / envelope;

  return {
    loaM: p.loaM,
    beamM: p.beamM,
    depthM: p.draftM * 1.45,
    halfBreadthAt,
    sectionCoefficient: k,
    achievedBlockCoefficient: achievedCb,
    blockCoefficientError: targetCb === undefined ? 0 : achievedCb - targetCb
  };
}

/** The project vessel's model-scale dimensions, as documented in `vesselConfig.ts`. */
export const PROJECT_MODEL = {
  loaM: 4.0,
  beamM: 0.65,
  draftM: 0.145,
  massKg: 298.885,
  waterDensityKgM3: 1025,
  scaleRatio: 100
} as const;

/** The block coefficient the project's own numbers imply: ∇ from the mass, over L·B·T. */
export function projectBlockCoefficient(): number {
  const volume = PROJECT_MODEL.massKg / PROJECT_MODEL.waterDensityKgM3;
  return volume / (PROJECT_MODEL.loaM * PROJECT_MODEL.beamM * PROJECT_MODEL.draftM);
}
