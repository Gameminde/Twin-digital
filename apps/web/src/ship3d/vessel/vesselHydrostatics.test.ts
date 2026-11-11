import { describe, expect, it } from "vitest";
import {
  computeVesselHydrostatics,
  fullScaleRollPeriod,
  hasPositiveStability,
  modelRollPeriod,
  ROLL_GYRATION_FACTOR,
  stabilityAtKg
} from "./vesselHydrostatics";

/**
 * The vessel's derived hydrostatics.
 *
 * The purpose of these tests is not to confirm that arithmetic works — it is to pin the
 * *claims the UI is allowed to make*. If GM is shown to an operator, this file is the reason
 * that number can be trusted, and it is also the reason KG appears as an input rather than a
 * constant.
 */

const stats = computeVesselHydrostatics();

describe("displacement closes against the model's real mass", () => {
  it("displaces 298.885 kg at the design draft", () => {
    // The model weighs 298.885 kg. If the hull does not displace that, the twin describes a
    // different ship — and every stability number downstream is fiction.
    expect(stats.displacedMassKg).toBeCloseTo(298.885, 0);
    expect(Math.abs(stats.displacedMassKg - 298.885)).toBeLessThan(0.2);
  });

  it("realises the block coefficient the project's numbers imply", () => {
    expect(stats.impliedBlockCoefficient).toBeCloseTo(0.773462, 5);
    expect(stats.realisedBlockCoefficient).toBeCloseTo(stats.impliedBlockCoefficient, 3);
  });

  it("marks the draft as provisional, because it is", () => {
    // The draft is the number that makes the arithmetic close, but nobody measured it. A
    // derived quantity must not launder a provisional input into an authoritative one.
    expect(stats.draftState).toBe("PROVISIONAL");
    expect(stats.draftM).toBe(0.145);
  });
});

describe("hydrostatic quantities are physically sensible", () => {
  it("places KB between the keel and the waterline", () => {
    expect(stats.hydrostatics.kbM).toBeGreaterThan(0);
    expect(stats.hydrostatics.kbM).toBeLessThan(stats.draftM);
  });

  it("gives a transverse BM well below the longitudinal one", () => {
    // BM_l exceeds BM_t by more than an order of magnitude on any ship-shaped hull. A hull that
    // violates this is not ship-shaped, whatever it looks like.
    expect(stats.hydrostatics.bmLongitudinalM).toBeGreaterThan(stats.hydrostatics.bmTransverseM * 10);
  });

  it("puts KM above KB", () => {
    expect(stats.hydrostatics.kmTransverseM).toBeCloseTo(
      stats.hydrostatics.kbM + stats.hydrostatics.bmTransverseM,
      10
    );
  });

  it("has a waterplane area smaller than the enclosing rectangle", () => {
    const rectangle = stats.hull.loaM * stats.hull.beamM;
    expect(stats.hydrostatics.waterplaneAreaM2).toBeGreaterThan(0);
    expect(stats.hydrostatics.waterplaneAreaM2).toBeLessThan(rectangle);
  });
});

describe("stability is reported as a function of KG, never as a fabricated constant", () => {
  it("computes GM from KM minus the KG the caller supplies", () => {
    const result = stabilityAtKg(stats, 0.09);
    expect(result).not.toBeNull();
    expect(result!.gmM).toBeCloseTo(stats.hydrostatics.kmTransverseM - 0.09, 10);
  });

  it("gives a GM that falls as KG rises", () => {
    const low = stabilityAtKg(stats, 0.06);
    const high = stabilityAtKg(stats, 0.12);
    expect(low!.gmM).toBeGreaterThan(high!.gmM);
  });

  it("gives a roll period in the right direction", () => {
    // A stiffer ship (larger GM) rolls faster — an exact consequence of
    // T = 2π√(k²/(g·GM)), independent of any empirical coefficient.
    const stiff = stabilityAtKg(stats, 0.06)!;
    const tender = stabilityAtKg(stats, 0.13)!;
    expect(stiff.gmM).toBeGreaterThan(tender.gmM);
    expect(stiff.rollPeriodS).toBeLessThan(tender.rollPeriodS);
    // The period must be finite and positive wherever GM > 0.
    expect(Number.isFinite(stiff.rollPeriodS)).toBe(true);
    expect(stiff.rollPeriodS).toBeGreaterThan(0);
  });

  it("labels the gyration radius as an assumption rather than hiding it", () => {
    const result = stabilityAtKg(stats, 0.09)!;
    expect(result.gyrationSource).toBe("ASSUMED_0.40_BEAM_OVER_2");
    expect(result.gyrationRadiusM).toBeCloseTo(ROLL_GYRATION_FACTOR * 0.325, 12);
    expect(result.kgState).toBe("ASSUMED_INPUT");
  });

  it("refuses to report a roll period for a non-positive GM", () => {
    // GM <= 0 has no real roll period. Returning a number — or Infinity — would present an
    // inverted vessel as merely slow to roll. This is the single most dangerous place to
    // fabricate a value, so it returns null and the caller must handle it.
    const aboveMetacentre = stats.hydrostatics.kmTransverseM + 0.01;
    expect(stabilityAtKg(stats, aboveMetacentre)).toBeNull();
    expect(hasPositiveStability(stats, aboveMetacentre)).toBe(false);
    expect(hasPositiveStability(stats, 0.05)).toBe(true);
  });

  it("treats a KG exactly at the metacentre as unstable, not marginally stable", () => {
    // GM = 0 is the boundary; the vessel does not return upright. It must not produce
    // rollPeriodS = Infinity and be displayed as a very slow roll.
    expect(stabilityAtKg(stats, stats.hydrostatics.kmTransverseM)).toBeNull();
  });
});

/**
 * The vessel is unusually stiff, and this is a finding rather than a defect.
 *
 * With the project's four numbers (4.0 m, 0.65 m, 0.145 m, 298.885 kg) the block coefficient is
 * forced to 0.7735. A real 400 m container ship runs Cb ≈ 0.62–0.68. Because
 * BM_t ∝ B²/(Cb·T) for a fixed waterplane form, a fuller hull carries a smaller BM relative to
 * its volume — but here the waterplane is ALSO nearly rectangular (parallel midbody 0.72 plus
 * short entrances), which pushes I_t up. The two effects do not cancel, and the result is a
 * BM_t/T of 1.76 against a real-ship band of roughly 1.24–1.72.
 *
 * These tests pin that reality so nobody later "fixes" the number by bending the geometry.
 */
describe("stiffness is a documented consequence of the project's block coefficient", () => {
  it("has BM_t/T above the real container-ship band, and says so", () => {
    const ratio = stats.hydrostatics.bmTransverseM / stats.draftM;
    // Real ULCVs 400 m x 65 m x 14.5 m sit near 1.24-1.72. This hull reaches ~1.76.
    expect(ratio).toBeGreaterThan(1.6);
    expect(ratio).toBeLessThan(2.0);
  });

  it("stiffness follows from Cb being fuller than a real container ship", () => {
    // The implied Cb is what makes the vessel stiff. Asserting the value here means a future
    // change to any of the four inputs will fail this test loudly rather than silently
    // shifting every stability number.
    expect(stats.impliedBlockCoefficient).toBeGreaterThan(0.75);
  });

  it("still produces a finite GM and period for a KG that keeps the deck above water", () => {
    // KG must be below the depth (0.21 m) for the loading to be physical. Within that range
    // the vessel is stable, so the twin always has a number to show — it is simply a stiff one.
    for (const kg of [0.05, 0.08, 0.11, 0.14, 0.17, 0.2]) {
      const result = stabilityAtKg(stats, kg);
      expect(result, `KG ${kg} within depth must give a real GM`).not.toBeNull();
      expect(result!.gmM).toBeGreaterThan(0);
      expect(Number.isFinite(result!.rollPeriodS)).toBe(true);
      expect(result!.rollPeriodS).toBeGreaterThan(0);
    }
  });
});

describe("Froude scaling of the roll period", () => {
  it("scales periods by the square root of the length ratio", () => {
    // λ = 100 => √λ = 10. A 1.9 s model roll is a 19 s full-scale roll.
    expect(fullScaleRollPeriod(1.9)).toBeCloseTo(19.0, 10);
    expect(fullScaleRollPeriod(1.0, 400)).toBeCloseTo(20, 10);
  });

  it("round-trips", () => {
    const model = 1.734;
    expect(modelRollPeriod(fullScaleRollPeriod(model))).toBeCloseTo(model, 12);
  });

  it("produces a full-scale period that lengthens as KG rises", () => {
    // Measured behaviour of this hull, recorded rather than wished for:
    //   KG = 0.05 m -> GM 0.285 m -> model 0.489 s -> full scale  4.9 s
    //   KG = 0.20 m -> GM 0.135 m -> model 0.711 s -> full scale  7.1 s
    // A real ULCV's 18-25 s lies far beyond this range. That gap is documented in the
    // "stiffer than a real container ship" test below; here the point is only that the
    // numbers are stable, finite and monotonic in the right direction.
    const light = fullScaleRollPeriod(stabilityAtKg(stats, 0.05)!.rollPeriodS);
    const heavy = fullScaleRollPeriod(stabilityAtKg(stats, 0.2)!.rollPeriodS);
    expect(light).toBeCloseTo(4.89, 1);
    expect(heavy).toBeCloseTo(7.11, 1);
    // More KG means a longer period. Non-monotonic output would mean a sign error.
    expect(heavy).toBeGreaterThan(light);
  });

  it("records that the vessel is stiffer than a real container ship, and why", () => {
    // The honest gap, stated as a fact rather than smoothed away.
    //
    // BM_t = I_t/∇ = 0.255 m with a draft of 0.145 m gives BM_t/T = 1.76, and KB = 0.079 m
    // gives KM/T = 2.31. A real 400 m ULCV sits near KM/T = 1.2-1.6.
    //
    // To reach a realistic 20 s full-scale roll this hull would need GM = 0.017 m, i.e.
    // KG = 0.318 m — well above its own 0.21 m depth. The model therefore cannot be both as
    // heavy as it is (298.885 kg) and as tender as a real ship, because its block coefficient
    // is forced to 0.7735 where a real container ship runs 0.62-0.68.
    //
    // This is a consequence of the four project numbers, not a defect in the integration. It
    // is asserted so nobody later "corrects" GM by bending the geometry.
    expect(stats.hydrostatics.kmTransverseM / stats.draftM).toBeGreaterThan(2);
    expect(stats.hydrostatics.bmTransverseM / stats.draftM).toBeGreaterThan(1.5);
    const veryHeavy = stabilityAtKg(stats, 0.2)!;
    expect(fullScaleRollPeriod(veryHeavy.rollPeriodS)).toBeLessThan(10);
    // Even at that KG the vessel remains comfortably stable — it is stiff, not unstable.
    expect(veryHeavy.gmM).toBeGreaterThan(0.1);
  });
});
