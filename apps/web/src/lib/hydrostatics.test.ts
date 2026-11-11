import { describe, expect, it } from "vitest";
import {
  computeHydrostatics,
  integratedWithTrapezoidTail,
  simpson,
  trapezoid,
  wigleyAnalytic,
  wigleyHalfBreadth
} from "./hydrostatics";

/**
 * Hydrostatics validation.
 *
 * The Wigley hull is the only hull whose volume, waterplane area and inertias have exact
 * closed forms, which is precisely why it is the standard validation case. These tests assert
 * the integrator against those closed forms — not "approximately", but to a tolerance tight
 * enough that a wrong Simpson weight or a sign error cannot survive.
 *
 * The dimensions used throughout are the project's real 1:100 model, so a passing test also
 * says something about the vessel we actually have.
 */

const LOA = 4.0;
const BEAM = 0.65;
const DRAFT = 0.145;

function wigleyHull() {
  return {
    loaM: LOA,
    beamM: BEAM,
    depthM: 0.21,
    halfBreadthAt: wigleyHalfBreadth(LOA, BEAM, DRAFT)
  };
}

describe("Simpson's rule", () => {
  it("integrates a cubic exactly", () => {
    // Simpson's 1/3 rule is exact for polynomials up to degree 3. Use x² from 0 to 2: 8/3.
    const step = 0.25;
    const values = Array.from({ length: 9 }, (_, i) => (i * step) ** 2);
    expect(simpson(values, step)).toBeCloseTo(8 / 3, 12);
  });

  it("integrates x³ exactly over an even interval count", () => {
    const step = 0.25;
    const values = Array.from({ length: 9 }, (_, i) => (i * step) ** 3);
    // ∫₀² x³ dx = 4
    expect(simpson(values, step)).toBeCloseTo(4, 12);
  });

  it("falls back to a trapezoidal tail on an odd interval count instead of dropping data", () => {
    // x² sampled at 0, 0.5, 1.0, ... 2.5 — five intervals, so Simpson's parity does not hold.
    const step = 0.5;
    const values = Array.from({ length: 6 }, (_, i) => (i * step) ** 2);
    const result = simpson(values, step);
    // Composite: Simpson over 0..2.0 (= 8/3) plus one trapezoid over 2.0..2.5.
    // ∫₀²·⁵ x² dx = 5.2083…, and the trapezoidal tail underestimates it slightly — which is
    // exactly the behaviour being asserted: an answer is produced, with a known method.
    const simpsonPart = 8 / 3;
    const tailPart = (step / 2) * (values[4] + values[5]); // (0.25)·(4 + 6.25) = 2.5625
    expect(tailPart).toBeCloseTo(2.5625, 10);
    expect(result).toBeCloseTo(simpsonPart + tailPart, 10);
    // 5.2292 versus the exact 5.2083 — close, and from above here.
    expect(result).toBeGreaterThan(5.2);
    expect(result).toBeLessThan(5.25);
    expect(integratedWithTrapezoidTail(6)).toBe(true);
    expect(integratedWithTrapezoidTail(5)).toBe(false);
  });

  it("degenerates safely", () => {
    expect(simpson([], 1)).toBe(0);
    expect(simpson([5], 1)).toBe(0);
    expect(trapezoid([], 1)).toBe(0);
  });
});

describe("Wigley hull hydrostatics — validated against closed forms", () => {
  const analytic = wigleyAnalytic(LOA, BEAM, DRAFT);
  const computed = computeHydrostatics(wigleyHull(), DRAFT, { stations: 401, sectionSamples: 201 });

  it("reproduces the exact displaced volume", () => {
    // ∇ = (4/9)·L·B·T. The 4/9 is dimension-free: EVERY Wigley has Cb = 4/9 exactly.
    expect(analytic.volumeM3).toBeCloseTo((4 / 9) * LOA * BEAM * DRAFT, 12);
    expect(computed.volumeM3 / analytic.volumeM3).toBeCloseTo(1, 6);
  });

  it("reproduces the exact block coefficient of 4/9", () => {
    // This is the single most useful validation number in hull work: an integrator that does
    // not return 0.4444... here is wrong, whatever its other outputs look like.
    expect(computed.blockCoefficient).toBeCloseTo(4 / 9, 6);
    expect(analytic.blockCoefficient).toBe(4 / 9);
  });

  it("reproduces the exact waterplane area", () => {
    expect(computed.waterplaneAreaM2 / analytic.waterplaneAreaM2).toBeCloseTo(1, 6);
  });

  it("reproduces the exact transverse waterplane inertia", () => {
    // I_t = (2/3)·(L/2)·(B/2)³·(32/35)
    expect(computed.transverseInertiaM4 / analytic.transverseInertiaM4).toBeCloseTo(1, 6);
  });

  it("reproduces the exact longitudinal waterplane inertia about amidships", () => {
    // I_l = B·L³/30. An earlier version of the module carried B·L³/120 — off by a factor of
    // four — which this assertion catches at the first decimal.
    const lcfOffset = computed.waterplaneAreaM2 * computed.lcfM ** 2;
    const aboutAmidships = computed.longitudinalInertiaM4 + lcfOffset;
    expect(aboutAmidships / analytic.longitudinalInertiaAboutAmidships).toBeCloseTo(1, 5);
  });

  it("reproduces the exact vertical centre of buoyancy, KB = 5T/8", () => {
    // The section's moment-to-area ratio is independent of x for a Wigley, so KB is 5/8 of the
    // draft for every Wigley regardless of its proportions.
    expect(computed.kbM).toBeCloseTo(analytic.kbM, 6);
    expect(computed.kbM).toBeCloseTo(0.625 * DRAFT, 6);
  });

  it("places LCB and LCF at amidships by symmetry", () => {
    expect(computed.lcbM).toBeCloseTo(0, 6);
    expect(computed.lcfM).toBeCloseTo(0, 6);
  });

  it("derives BM and KM consistently from the integrals", () => {
    expect(computed.bmTransverseM).toBeCloseTo(computed.transverseInertiaM4 / computed.volumeM3, 10);
    expect(computed.kmTransverseM).toBeCloseTo(computed.kbM + computed.bmTransverseM, 10);
    // For any real hull BM_l >> BM_t, because the waterplane is far longer than it is wide.
    expect(computed.bmLongitudinalM).toBeGreaterThan(computed.bmTransverseM);
  });

  it("is stable under refinement — the answer does not depend on the grid", () => {
    const coarse = computeHydrostatics(wigleyHull(), DRAFT, { stations: 101, sectionSamples: 51 });
    const fine = computeHydrostatics(wigleyHull(), DRAFT, { stations: 401, sectionSamples: 201 });
    expect(coarse.volumeM3 / fine.volumeM3).toBeCloseTo(1, 5);
    expect(coarse.kbM / fine.kbM).toBeCloseTo(1, 4);
  });
});

describe("Hydrostatics scale correctly and fail loudly", () => {
  it("follows Froude scaling when the hull is scaled by a factor", () => {
    // A hull scaled by k has k³ times the volume and k⁴ times the waterplane inertia.
    const base = computeHydrostatics(wigleyHull(), DRAFT, { stations: 201, sectionSamples: 101 });
    const k = 2;
    const scaled = computeHydrostatics(
      {
        loaM: LOA * k,
        beamM: BEAM * k,
        depthM: 0.21 * k,
        halfBreadthAt: wigleyHalfBreadth(LOA * k, BEAM * k, DRAFT * k)
      },
      DRAFT * k,
      { stations: 201, sectionSamples: 101 }
    );
    expect(scaled.volumeM3 / base.volumeM3).toBeCloseTo(k ** 3, 5);
    expect(scaled.transverseInertiaM4 / base.transverseInertiaM4).toBeCloseTo(k ** 4, 4);
    // Beam and draft both scaled by k, so BM scales by k (length ratio).
    expect(scaled.bmTransverseM / base.bmTransverseM).toBeCloseTo(k, 4);
    // Dimensionless block coefficient is invariant.
    expect(scaled.blockCoefficient).toBeCloseTo(base.blockCoefficient, 8);
  });

  it("refuses a non-positive draft rather than returning zero displacement", () => {
    // A zero or negative draft is not a degenerate hull, it is a caller bug. Returning 0 m³
    // would let a downstream GM computation divide by zero and produce Infinity silently.
    expect(() => computeHydrostatics(wigleyHull(), 0)).toThrow(/draftM must be positive/u);
    expect(() => computeHydrostatics(wigleyHull(), -1)).toThrow();
  });

  it("refuses a hull that produces no volume", () => {
    const empty = {
      loaM: 4,
      beamM: 0.65,
      depthM: 0.2,
      halfBreadthAt: () => 0
    };
    expect(() => computeHydrostatics(empty, 0.145)).toThrow(/no volume/u);
  });

  it("ignores a negative half-breadth instead of letting it subtract buoyancy", () => {
    // A parametric hull can return a tiny negative value at a closure point. Integrating that
    // raw would silently REDUCE displacement, which is worse than clamping. Build a hull that
    // is correct except for a small negative band near the keel and check that the clamped
    // result equals the clean hull's, not something smaller.
    const wigley = wigleyHalfBreadth(LOA, BEAM, DRAFT);
    const withNegativeBand = computeHydrostatics(
      {
        loaM: LOA,
        beamM: BEAM,
        depthM: 0.21,
        // Dip below zero only in the lowest 1 % of the draft.
        halfBreadthAt: (x, z) => (z < -DRAFT * 0.99 ? -0.002 : wigley(x, z))
      },
      DRAFT,
      { stations: 201, sectionSamples: 101 }
    );
    const clean = computeHydrostatics(
      { loaM: LOA, beamM: BEAM, depthM: 0.21, halfBreadthAt: wigley },
      DRAFT,
      { stations: 201, sectionSamples: 101 }
    );
    // The band is clamped to zero, so the volume must match the clean hull — and must NOT be
    // the lower value an unclamped integration would produce.
    expect(withNegativeBand.volumeM3).toBeCloseTo(clean.volumeM3, 10);
    expect(withNegativeBand.volumeM3).toBeGreaterThan(0);
  });

  it("refuses rather than guessing when the half-breadth is negative everywhere", () => {
    // The degenerate case: nothing but negative values. Clamping gives zero volume, and zero
    // volume must be reported as a failure, not returned as a buoyant hull of no size.
    expect(() =>
      computeHydrostatics(
        { loaM: LOA, beamM: BEAM, depthM: 0.21, halfBreadthAt: () => -0.01 },
        DRAFT
      )
    ).toThrow(/no volume/u);
  });
});
