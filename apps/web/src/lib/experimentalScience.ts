import type { ExperimentalSetup } from "@sbg-ops/types";

const STANDARD_GRAVITY_MPS2 = 9.80665;

export interface ExperimentalScience {
  froudeTimeRatio?: number;
  froudeFrequencyRatio?: number;
  velocityScaleRatio?: number;
  massScaleRatio?: number;
  forceScaleRatio?: number;
  momentScaleRatio?: number;
  /**
   * Volume the model actually displaces today: measured mass / water density.
   * Unit trace: kg / (kg·m⁻³) = m³.
   */
  measuredDisplacedVolumeM3?: number;
  /**
   * Volume the model must displace to float at the TARGET mass.
   * Previously this field was named "required" but was computed from the MEASURED mass,
   * so the panel's "required" figure sat below the actual requirement and pointed the
   * operator the wrong way on trim.
   */
  requiredDisplacedVolumeM3?: number;
  modelDisplacementWeightN?: number;
  targetMassDeltaKg?: number;
  targetMassDeltaPercent?: number;
  depthDraftRatio?: number;
  depthLengthRatio?: number;
  draftLengthRatio?: number;
  approximateBlockCoefficient?: number;
  fullScaleLengthM?: number;
  fullScaleBeamM?: number;
  fullScaleMassKg?: number;
  fullScaleDisplacementWeightN?: number;
  /**
   * Froude acceleration scale: a = V/T = √λ / √λ = λ⁰ = 1. Published because the panel
   * lists velocity λ^½, mass λ³, force λ³ and moment λ⁴, and an operator who has just
   * been told force scales as λ³ can reasonably assume acceleration scales too. It does not.
   */
  accelerationScaleRatio?: number;
}

export function deriveExperimentalScience(setup: ExperimentalSetup): ExperimentalScience {
  const lambda = positiveFinite(setup.scaleRatio);
  const modelLengthM = positiveFinite(setup.modelLengthM);
  const modelBeamM = positiveFinite(setup.modelBeamM);
  const targetMassKg = positiveFinite(setup.targetModelMassKg);
  const measuredMassKg = positiveFinite(setup.measuredModelMassKg);
  const measuredDraftM = positiveFinite(setup.measuredDraftM);
  const waterDepthM = positiveFinite(setup.waterDepthM);
  const waterDensityKgM3 = positiveFinite(setup.waterDensityKgM3);

  const timeScale = lambda !== undefined ? Math.sqrt(lambda) : undefined;
  const massScale = lambda !== undefined ? lambda ** 3 : undefined;
  const measuredVolumeM3 =
    measuredMassKg !== undefined && waterDensityKgM3 !== undefined
      ? measuredMassKg / waterDensityKgM3
      : undefined;
  const requiredVolumeM3 =
    targetMassKg !== undefined && waterDensityKgM3 !== undefined
      ? targetMassKg / waterDensityKgM3
      : undefined;
  const modelDisplacementWeightN =
    measuredMassKg !== undefined ? measuredMassKg * STANDARD_GRAVITY_MPS2 : undefined;

  return {
    froudeTimeRatio: timeScale,
    froudeFrequencyRatio: timeScale !== undefined ? 1 / timeScale : undefined,
    velocityScaleRatio: timeScale,
    massScaleRatio: massScale,
    forceScaleRatio: massScale,
    momentScaleRatio: massScale !== undefined && lambda !== undefined ? massScale * lambda : undefined,
    // a = V/T = (λ·λ^0)/(λ·λ^0) — in the same fluid both velocity and time scale as √λ,
    // so acceleration is UNSCALED. Publishing it removes a natural but wrong assumption.
    accelerationScaleRatio: lambda !== undefined ? (Math.sqrt(lambda) / Math.sqrt(lambda)) : undefined,
    measuredDisplacedVolumeM3: measuredVolumeM3,
    requiredDisplacedVolumeM3: requiredVolumeM3,
    modelDisplacementWeightN,
    targetMassDeltaKg:
      measuredMassKg !== undefined && targetMassKg !== undefined ? measuredMassKg - targetMassKg : undefined,
    targetMassDeltaPercent:
      measuredMassKg !== undefined && targetMassKg !== undefined
        ? ((measuredMassKg - targetMassKg) / targetMassKg) * 100
        : undefined,
    depthDraftRatio:
      waterDepthM !== undefined && measuredDraftM !== undefined ? waterDepthM / measuredDraftM : undefined,
    depthLengthRatio:
      waterDepthM !== undefined && modelLengthM !== undefined ? waterDepthM / modelLengthM : undefined,
    draftLengthRatio:
      measuredDraftM !== undefined && modelLengthM !== undefined ? measuredDraftM / modelLengthM : undefined,
    approximateBlockCoefficient:
      measuredVolumeM3 !== undefined &&
      modelLengthM !== undefined &&
      modelBeamM !== undefined &&
      measuredDraftM !== undefined
        ? measuredVolumeM3 / (modelLengthM * modelBeamM * measuredDraftM)
        : undefined,
    fullScaleLengthM:
      lambda !== undefined && modelLengthM !== undefined ? modelLengthM * lambda : undefined,
    fullScaleBeamM:
      lambda !== undefined && modelBeamM !== undefined ? modelBeamM * lambda : undefined,
    fullScaleMassKg:
      massScale !== undefined && measuredMassKg !== undefined ? measuredMassKg * massScale : undefined,
    fullScaleDisplacementWeightN:
      massScale !== undefined && modelDisplacementWeightN !== undefined
        ? modelDisplacementWeightN * massScale
        : undefined
  };
}

function positiveFinite(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
}
