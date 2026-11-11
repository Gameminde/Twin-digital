import { describe, expect, it } from "vitest";
import type { ExperimentalSetup } from "@sbg-ops/types";
import { deriveExperimentalScience } from "./experimentalScience";

const SETUP: ExperimentalSetup = {
  schemaVersion: 1,
  scaleRatio: 100,
  modelLengthM: 4,
  modelBeamM: 0.65,
  targetModelMassKg: 298.885,
  measuredModelMassKg: 298.8,
  measuredDraftM: 0.15,
  waterDepthM: 1.5,
  waterDensityKgM3: 998,
  shipMotionMonitoringMode: "bare-imu"
};

describe("deriveExperimentalScience", () => {
  it("derives Froude and scale references from entered setup data", () => {
    const derived = deriveExperimentalScience(SETUP);

    expect(derived.froudeTimeRatio).toBeCloseTo(10);
    expect(derived.froudeFrequencyRatio).toBeCloseTo(0.1);
    expect(derived.velocityScaleRatio).toBeCloseTo(10);
    expect(derived.massScaleRatio).toBeCloseTo(1_000_000);
    expect(derived.forceScaleRatio).toBeCloseTo(1_000_000);
    expect(derived.momentScaleRatio).toBeCloseTo(100_000_000);
  });

  it("derives hydrostatic references without substituting missing measurements", () => {
    const derived = deriveExperimentalScience(SETUP);

    // Measured volume uses the MEASURED mass; required volume uses the TARGET mass.
    // They differ whenever the model is not exactly on target, and conflating them
    // pointed the operator the wrong way on trim.
    expect(derived.measuredDisplacedVolumeM3).toBeCloseTo(298.8 / 998);
    expect(derived.requiredDisplacedVolumeM3).toBeCloseTo(SETUP.targetModelMassKg / 998);
    expect(derived.modelDisplacementWeightN).toBeCloseTo(298.8 * 9.80665);
    expect(derived.depthDraftRatio).toBeCloseTo(10);
    expect(derived.depthLengthRatio).toBeCloseTo(0.375);
    expect(derived.draftLengthRatio).toBeCloseTo(0.0375);
    expect(derived.approximateBlockCoefficient).toBeCloseTo((298.8 / 998) / (4 * 0.65 * 0.15));
  });

  it("reports acceleration as unscaled under Froude scaling", () => {
    // a = V/T = √λ / √λ = λ⁰ = 1, even though force scales as λ³ and moment as λ⁴.
    expect(deriveExperimentalScience(SETUP).accelerationScaleRatio).toBeCloseTo(1);
  });

  it("derives full-scale equivalents from model measurements", () => {
    const derived = deriveExperimentalScience(SETUP);

    expect(derived.fullScaleLengthM).toBeCloseTo(400);
    expect(derived.fullScaleBeamM).toBeCloseTo(65);
    expect(derived.fullScaleMassKg).toBeCloseTo(298_800_000);
    expect(derived.fullScaleDisplacementWeightN).toBeCloseTo(298.8 * 9.80665 * 1_000_000);
    expect(derived.targetMassDeltaKg).toBeCloseTo(-0.085);
    expect(derived.targetMassDeltaPercent).toBeCloseTo((-0.085 / 298.885) * 100);
  });

  it("returns undefined for values that cannot be derived from positive finite inputs", () => {
    const derived = deriveExperimentalScience({
      schemaVersion: 1,
      scaleRatio: 0,
      modelLengthM: 0,
      modelBeamM: 0,
      targetModelMassKg: 0,
      measuredModelMassKg: undefined,
      measuredDraftM: undefined,
      waterDepthM: undefined,
      waterDensityKgM3: undefined,
      shipMotionMonitoringMode: "unknown"
    });

    expect(derived.froudeTimeRatio).toBeUndefined();
    expect(derived.requiredDisplacedVolumeM3).toBeUndefined();
    expect(derived.depthDraftRatio).toBeUndefined();
    expect(derived.approximateBlockCoefficient).toBeUndefined();
    expect(derived.fullScaleMassKg).toBeUndefined();
  });
});
