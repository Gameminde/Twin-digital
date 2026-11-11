/**
 * Hull geometry and hydrostatics — the foundation of the digital twin.
 *
 * ## Why this module exists
 *
 * The procedural hull in `apps/web/src/ship3d/vessel/` is explicit about what it is not. Three
 * separate documents say the same thing:
 *
 *   `CORRECTION_PLAN.md:130`       "visualization only and must not be used as hydrostatic evidence"
 *   `SCIENTIFIC_CHANGELOG_V3_2.md:48`  "ne doit pas servir à dériver déplacement, KB/BM/KM/GM, RAOs"
 *   `README.md:112`                "not a validated hydrostatic lines plan"
 *
 * That constraint is correct and it is also the reason no prediction was possible. A vessel
 * whose waterplane area cannot be integrated has no GM, no righting moment, no natural roll
 * period — so there is nothing to compare a measurement against.
 *
 * This module supplies the missing half: a hull defined by offsets, integrated properly, whose
 * answers can be checked against a case with a known closed form.
 *
 * ## The validation case comes first
 *
 * Every hydrostatics routine is wrong until it reproduces the Wigley hull. The Wigley form
 *
 *     y(x, z) = (B/2) · (1 − (2x/L)²) · (1 − (z/T)²)        z = 0 at the waterline, z = −T at the keel
 *
 * is the one hull whose volume, waterplane area and waterplane inertia all have exact closed
 * forms. The test suite asserts the integrator against them to near machine precision, so a
 * sign error or a Simpson-weight mistake cannot hide behind "the numbers look plausible".
 *
 * ## Conventions
 *
 * - Vessel frame: **x forward, y starboard, z UP**, waterline at z = 0, keel at z = −draft.
 *   This is the seakeeping convention, NOT the SBG body frame (which is z-down). The
 *   conversion lives in `sbgFrame.ts` so the sign flip happens exactly once, in one place.
 * - Volumes in m³, areas in m², inertias in m⁴, lengths in m.
 * - Heel angle φ and trim angle θ are radians internally; helpers accept degrees at the edges.
 */

/** A hull described by its principal dimensions and a half-breadth function. */
export interface HullGeometry {
  /** Length overall, m. */
  readonly loaM: number;
  /** Maximum beam, m. */
  readonly beamM: number;
  /** Moulded depth (keel to deck at side), m. */
  readonly depthM: number;
  /**
   * Half-breadth at longitudinal position `x` and height `z`, in metres.
   *
   * `x` runs from −loaM/2 (stern) to +loaM/2 (bow); `z` runs from −draft to 0 at the design
   * waterline. The function must return 0 outside the hull and must not return a negative
   * value. It is allowed to be discontinuous at a transom.
   */
  halfBreadthAt(x: number, z: number): number;
}

// ---------------------------------------------------------------------------
// Numerical integration
// ---------------------------------------------------------------------------

/**
 * Composite Simpson's 1/3 rule over a uniform grid.
 *
 * Requires an EVEN number of intervals (an odd number of points). When the caller supplies an
 * odd interval count the last interval is integrated with the trapezoidal rule rather than
 * silently dropping a sample or throwing — a partial answer with a named method is better than
 * a crash in the middle of a stability calculation, and the caller can detect the compromise
 * by checking `integratedWithTrapezoidTail`.
 */
export function simpson(values: readonly number[], step: number): number {
  const n = values.length;
  if (n < 2) return 0;
  const intervals = n - 1;
  const evenIntervals = intervals - (intervals % 2);
  let sum = 0;
  if (evenIntervals >= 2) {
    sum = values[0] + values[evenIntervals];
    for (let i = 1; i < evenIntervals; i++) {
      sum += values[i] * (i % 2 === 1 ? 4 : 2);
    }
    sum *= step / 3;
  }
  // Trapezoidal tail for the leftover interval.
  if (evenIntervals < intervals) {
    sum += (step / 2) * (values[intervals - 1] + values[intervals]);
  }
  return sum;
}

/** True when `simpson` had to fall back to a trapezoidal tail for this many points. */
export function integratedWithTrapezoidTail(pointCount: number): boolean {
  const intervals = Math.max(0, pointCount - 1);
  return intervals % 2 === 1;
}

/** Composite trapezoidal rule. Second-order; used only where Simpson's parity is impossible. */
export function trapezoid(values: readonly number[], step: number): number {
  const n = values.length;
  if (n < 2) return 0;
  let sum = (values[0] + values[n - 1]) / 2;
  for (let i = 1; i < n - 1; i++) sum += values[i];
  return sum * step;
}

// ---------------------------------------------------------------------------
// Hydrostatic quantities
// ---------------------------------------------------------------------------

export interface Hydrostatics {
  /** Displaced volume, m³. */
  readonly volumeM3: number;
  /** Waterplane area, m². */
  readonly waterplaneAreaM2: number;
  /** Block coefficient at the given draft, ∇/(L·B·T). */
  readonly blockCoefficient: number;
  /** Longitudinal centre of buoyancy, m from amidships (+ forward). */
  readonly lcbM: number;
  /** Vertical centre of buoyancy, m above the keel, positive up. */
  readonly kbM: number;
  /** Longitudinal centre of flotation, m from amidships (+ forward). */
  readonly lcfM: number;
  /** Transverse waterplane moment of inertia about the centreline, m⁴. */
  readonly transverseInertiaM4: number;
  /** Longitudinal waterplane moment of inertia about the LCF, m⁴. */
  readonly longitudinalInertiaM4: number;
  /** Transverse metacentric radius BM_t = I_t / ∇, m. */
  readonly bmTransverseM: number;
  /** Longitudinal metacentric radius BM_l = I_l / ∇, m. */
  readonly bmLongitudinalM: number;
  /** Transverse metacentre above keel, KM_t = KB + BM_t, m. */
  readonly kmTransverseM: number;
  /** Longitudinal metacentre above keel, KM_l = KB + BM_l, m. */
  readonly kmLongitudinalM: number;
}

export interface HydrostaticsOptions {
  /** Number of stations along the length (odd count gives an even interval count). */
  readonly stations?: number;
  /** Number of vertical samples per section for the section integral. */
  readonly sectionSamples?: number;
}

const DEFAULT_STATIONS = 201;
const DEFAULT_SECTION_SAMPLES = 101;

/**
 * Integrate the hydrostatics of `hull` at `draftM`, level trim.
 *
 * Every quantity is a genuine integral of the half-breadth function — nothing is tabulated,
 * interpolated from a lookup, or assumed proportional. That is deliberate: the whole point of
 * leaving the procedural hull behind is that these numbers describe a geometry that exists.
 */
export function computeHydrostatics(
  hull: HullGeometry,
  draftM: number,
  options: HydrostaticsOptions = {}
): Hydrostatics {
  if (!(draftM > 0)) throw new Error("draftM must be positive");
  const stations = options.stations ?? DEFAULT_STATIONS;
  const sectionSamples = options.sectionSamples ?? DEFAULT_SECTION_SAMPLES;
  if (stations < 3) throw new Error("stations must be at least 3");
  if (sectionSamples < 3) throw new Error("sectionSamples must be at least 3");

  const halfLoa = hull.loaM / 2;
  const dx = hull.loaM / (stations - 1);
  const dz = draftM / (sectionSamples - 1);

  // Per-station accumulators, integrated along z within each section.
  const sectionArea: number[] = [];
  const sectionAreaMomentX: number[] = []; // for LCB
  const sectionVolumeMomentZ: number[] = []; // for KB, measured from the KEEL upward

  for (let i = 0; i < stations; i++) {
    const x = -halfLoa + i * dx;
    const halfBreadths: number[] = [];
    for (let k = 0; k < sectionSamples; k++) {
      // z measured from the keel upward: 0 at keel, draftM at the waterline.
      const zFromKeel = k * dz;
      const z = -draftM + zFromKeel;
      const y = Math.max(0, hull.halfBreadthAt(x, z));
      halfBreadths.push(2 * y); // full breadth at this height
    }
    // A(x) = ∫ fullBreadth dz
    const area = simpson(halfBreadths, dz);
    sectionArea.push(area);
    sectionAreaMomentX.push(area * x);
    // First moment of area about the KEEL: ∫ fullBreadth · zFromKeel dz
    const momentZ = simpson(
      halfBreadths.map((breadth, k) => breadth * (k * dz)),
      dz
    );
    sectionVolumeMomentZ.push(momentZ);
  }

  const volumeM3 = simpson(sectionArea, dx);
  if (!(volumeM3 > 0)) {
    throw new Error(`computed displacement volume is ${volumeM3}; the hull produced no volume at draft ${draftM} m`);
  }

  const lcbM = simpson(sectionAreaMomentX, dx) / volumeM3;
  const kbM = simpson(sectionVolumeMomentZ, dx) / volumeM3;

  // Waterplane: half-breadths at z = 0.
  const wpHalfBreadth: number[] = [];
  const wpThirdMoment: number[] = [];
  const wpX2: number[] = [];
  for (let i = 0; i < stations; i++) {
    const x = -halfLoa + i * dx;
    const y = Math.max(0, hull.halfBreadthAt(x, 0));
    wpHalfBreadth.push(2 * y); // full breadth
    // I_t integrand: (2/3)·y³ where y is the HALF-breadth.
    wpThirdMoment.push((2 / 3) * y * y * y);
    wpX2.push(2 * y * x * x);
  }

  const waterplaneAreaM2 = simpson(wpHalfBreadth, dx);
  const transverseInertiaM4 = simpson(wpThirdMoment, dx);

  // LCF = first moment of waterplane area about amidships / area.
  const wpMoment: number[] = wpHalfBreadth.map((breadth, i) => breadth * (-halfLoa + i * dx));
  const lcfM = waterplaneAreaM2 > 0 ? simpson(wpMoment, dx) / waterplaneAreaM2 : 0;

  // I_l about the LCF: ∫ 2y·(x − LCF)² dx = ∫2y x² dx − A_wp · LCF².
  const longitudinalInertiaM4 =
    waterplaneAreaM2 > 0 ? Math.max(0, simpson(wpX2, dx) - waterplaneAreaM2 * lcfM * lcfM) : 0;

  const bmTransverseM = transverseInertiaM4 / volumeM3;
  const bmLongitudinalM = longitudinalInertiaM4 / volumeM3;

  return {
    volumeM3,
    waterplaneAreaM2,
    blockCoefficient: volumeM3 / (hull.loaM * hull.beamM * draftM),
    lcbM,
    kbM,
    lcfM,
    transverseInertiaM4,
    longitudinalInertiaM4,
    bmTransverseM,
    bmLongitudinalM,
    kmTransverseM: kbM + bmTransverseM,
    kmLongitudinalM: kbM + bmLongitudinalM
  };
}

// ---------------------------------------------------------------------------
// The Wigley hull — the only hull with a closed-form answer
// ---------------------------------------------------------------------------

/**
 * The standard Wigley parabolic hull.
 *
 *     y(x, z) = (B/2) · (1 − (2x/L)²) · (1 − (z/T)²)
 *
 * z = 0 at the waterline (where the hull is widest) and z = −T at the keel (where it closes).
 * Both the waterline and the keel are parabolic in x, which is what makes every integral
 * tractable in closed form.
 *
 * Its analytic displacement is a **block coefficient of exactly 4/9**, independent of the
 * dimensions. That constant is the single most useful number in hull-validation work: if an
 * integrator does not return Cb = 0.4444…, it is wrong.
 */
export function wigleyHalfBreadth(loaM: number, beamM: number, draftM: number) {
  const halfLoa = loaM / 2;
  return (x: number, z: number): number => {
    const lateral = 1 - (x / halfLoa) ** 2;
    if (lateral <= 0) return 0;
    const verticalArg = z / draftM; // 0 at WL, -1 at keel
    const vertical = 1 - verticalArg * verticalArg;
    if (vertical <= 0) return 0;
    return (beamM / 2) * lateral * vertical;
  };
}

/** Closed-form hydrostatics of the Wigley hull, for validating `computeHydrostatics`. */
export function wigleyAnalytic(loaM: number, beamM: number, draftM: number) {
  const volumeM3 = (4 / 9) * loaM * beamM * draftM;
  const waterplaneAreaM2 = (2 / 3) * loaM * beamM;
  // I_t = (2/3)·∫ y³ dx at z=0, with y = (B/2)(1−(2x/L)²)
  //     = (2/3)·(L/2)·(B/2)³·∫₋₁¹(1−u²)³ du, and ∫₋₁¹(1−u²)³ du = 32/35.
  const transverseInertiaM4 = (2 / 3) * (loaM / 2) * (beamM / 2) ** 3 * (32 / 35);
  // I_l about amidships = ∫ 2y·x² dx. Substituting u = 2x/L:
  //     = (B·L³/8)·∫₋₁¹(u² − u⁴) du = (B·L³/8)·(4/15) = B·L³/30.
  //
  // An earlier draft of this file carried B·L³/120 here — a factor-of-four slip that the
  // numeric cross-check in the test suite caught immediately (1.3867 m⁴ exact versus 0.3467
  // from the wrong coefficient). Worth recording: it is exactly the class of error that a
  // plausible-looking closed form hides.
  const longitudinalInertiaAboutAmidships = (beamM * loaM ** 3) / 30;
  // KB: first moment of the volume about the KEEL over the volume. With s = z_from_keel/T,
  // the section's girth factor is g(s) = 2s − s², so ∫g ds = 2/3 and ∫g·s ds = 5/12.
  // Section moment / section area = T·(5/12)/(2/3) = 5T/8, independent of x — so KB = 5T/8.
  const kbM = (5 / 8) * draftM;
  return {
    volumeM3,
    waterplaneAreaM2,
    blockCoefficient: 4 / 9,
    transverseInertiaM4,
    longitudinalInertiaAboutAmidships,
    kbM,
    bmTransverseM: transverseInertiaM4 / volumeM3,
    bmLongitudinalM: longitudinalInertiaAboutAmidships / volumeM3,
    lcbM: 0,
    lcfM: 0
  };
}
