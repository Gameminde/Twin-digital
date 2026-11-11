import * as fs from "node:fs";
import * as path from "node:path";
import type { ExperimentalEnvironment, ExperimentalSetup, ShipMotionMonitoringMode, VesselPointM } from "@sbg-ops/types";
import { missingExcitationFields } from "@sbg-ops/types";

const MAX_TEXT = 2048;

export function createDefaultExperimentalSetup(nowMs = Date.now()): ExperimentalSetup {
  return {
    schemaVersion: 1,
    scaleRatio: 100,
    modelLengthM: 4.0,
    modelBeamM: 0.65,
    targetModelMassKg: 298.885,
    shipMotionMonitoringMode: "unknown",
    updatedAtMs: nowMs
  };
}

/**
 * Validate and normalize operator-entered physical setup.
 * Optional values are kept absent rather than guessed. Unknown fields are ignored.
 */
export function validateExperimentalSetup(value: unknown, nowMs = Date.now()): ExperimentalSetup {
  if (!isRecord(value)) throw new Error("Experimental setup must be an object");

  const setup: ExperimentalSetup = {
    schemaVersion: 1,
    scaleRatio: requiredFinite(value.scaleRatio, "scaleRatio", 1, 100_000),
    modelLengthM: requiredFinite(value.modelLengthM, "modelLengthM", 0.01, 1000),
    modelBeamM: requiredFinite(value.modelBeamM, "modelBeamM", 0.01, 1000),
    targetModelMassKg: requiredFinite(value.targetModelMassKg, "targetModelMassKg", 0.001, 100_000_000),
    updatedAtMs: nowMs
  };

  setup.measuredModelMassKg = optionalFinite(value.measuredModelMassKg, "measuredModelMassKg", 0.001, 100_000_000);
  setup.measuredDraftM = optionalFinite(value.measuredDraftM, "measuredDraftM", 0, 100, false);
  setup.draftReferenceLabel = optionalText(value.draftReferenceLabel, "draftReferenceLabel", 256);
  setup.waterLevelM = optionalFinite(value.waterLevelM, "waterLevelM", -10_000, 10_000);
  setup.waterDepthM = optionalFinite(value.waterDepthM, "waterDepthM", 0, 10_000, false);
  setup.waterTemperatureC = optionalFinite(value.waterTemperatureC, "waterTemperatureC", -5, 100);
  setup.waterDensityKgM3 = optionalFinite(value.waterDensityKgM3, "waterDensityKgM3", 500, 2000);
  setup.basinDatumLabel = optionalText(value.basinDatumLabel, "basinDatumLabel", 256);
  setup.shipMotionMonitoringMode = optionalMonitoringMode(value.shipMotionMonitoringMode);
  setup.monitoringPointLabel = optionalText(value.monitoringPointLabel, "monitoringPointLabel", 256);
  setup.operatorSetupNote = optionalText(value.operatorSetupNote, "operatorSetupNote", MAX_TEXT);
  setup.centerOfGravityM = optionalPoint(value.centerOfGravityM, "centerOfGravityM");
  setup.sbgSensorM = optionalPoint(value.sbgSensorM, "sbgSensorM");
  setup.monitoringPointM = optionalPoint(value.monitoringPointM, "monitoringPointM");
  // The excitation. Without this line the field was accepted by the type, sent by the form,
  // and then silently dropped here — the whole wave/tow record would have existed in the UI
  // and nowhere on disk. `compact` below removes the object only when every field in it is
  // undefined, so a partial excitation still round-trips with exactly the parts provided.
  setup.environment = optionalEnvironment(value.environment);

  return compact(setup);
}

/**
 * Validate the run excitation.
 *
 * Every numeric bound here is a physical plausibility limit, not a preference: a tow speed of
 * 40 m/s is not a wave-basin measurement, and a wave period of 0 s would produce an infinite
 * frequency downstream. Nothing is defaulted — an absent field stays absent, which is the
 * entire contract of `ExperimentalSetup`.
 */
function optionalEnvironment(value: unknown): ExperimentalEnvironment | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw new Error("environment must be an object");

  const environment: ExperimentalEnvironment = {
    towSpeedMps: optionalFinite(value.towSpeedMps, "environment.towSpeedMps", 0, 40),
    towHeadingDeg: optionalFinite(value.towHeadingDeg, "environment.towHeadingDeg", 0, 360),
    waveMakerProgram: optionalText(value.waveMakerProgram, "environment.waveMakerProgram", 256),
    // allowZero = false: a period or height of zero is not a degenerate test, it is an error.
    wavePeriodS: optionalFinite(value.wavePeriodS, "environment.wavePeriodS", 0, 3600, false),
    waveHeightM: optionalFinite(value.waveHeightM, "environment.waveHeightM", 0, 100, false),
    waveScaleBasis: optionalScaleBasis(value.waveScaleBasis),
    measuredWaveHeightM: optionalFinite(value.measuredWaveHeightM, "environment.measuredWaveHeightM", 0, 100, false),
    measuredWavePeriodS: optionalFinite(value.measuredWavePeriodS, "environment.measuredWavePeriodS", 0, 3600, false),
    waveProbeStationLabel: optionalText(value.waveProbeStationLabel, "environment.waveProbeStationLabel", 256),
    ambientTemperatureC: optionalFinite(value.ambientTemperatureC, "environment.ambientTemperatureC", -5, 100),
    environmentNote: optionalText(value.environmentNote, "environment.environmentNote", MAX_TEXT),
    updatedAtMs: undefined
  };

  // A partially-filled excitation is legitimate (the operator may measure the wave but not
  // tow). An object with NOTHING in it is not a partial record, it is an empty one, and
  // storing it would make `missingExcitationFields` report four gaps for a run where the
  // operator never opened the section at all. Drop it.
  const provided = Object.entries(environment).some(
    ([key, fieldValue]) => key !== "updatedAtMs" && fieldValue !== undefined
  );
  return provided ? environment : undefined;
}

function optionalScaleBasis(value: unknown): "model" | "full" | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (value === "model" || value === "full") return value;
  // Deliberately strict. An unrecognised basis must not be coerced to "model": the two bases
  // differ by a factor of ten in period, so a typo silently becomes a wrong RAO.
  throw new Error("environment.waveScaleBasis must be 'model' or 'full'");
}

export function loadExperimentalSetupSync(filePath: string): ExperimentalSetup {
  if (!fs.existsSync(filePath)) return createDefaultExperimentalSetup();
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    const savedUpdatedAtMs = isRecord(parsed) && typeof parsed.updatedAtMs === "number" && Number.isFinite(parsed.updatedAtMs)
      ? parsed.updatedAtMs
      : Date.now();
    return validateExperimentalSetup(parsed, savedUpdatedAtMs);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Experimental setup file is invalid: ${path.resolve(filePath)} (${detail})`);
  }
}

export function saveExperimentalSetupSync(filePath: string, setup: ExperimentalSetup): void {
  const dir = path.dirname(path.resolve(filePath));
  fs.mkdirSync(dir, { recursive: true });
  const target = path.resolve(filePath);
  const temp = `${target}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(setup, null, 2), "utf-8");
  fs.renameSync(temp, target);
}

export function cloneExperimentalSetup(setup: ExperimentalSetup): ExperimentalSetup {
  return JSON.parse(JSON.stringify(setup)) as ExperimentalSetup;
}


export interface ExperimentalSetupIssue {
  severity: "warning" | "error";
  code: string;
  message: string;
  recommendedAction: string;
}

/** Cross-field physical sanity checks. These do not infer missing measurements. */
export function experimentalSetupIssues(setup: ExperimentalSetup): ExperimentalSetupIssue[] {
  const issues: ExperimentalSetupIssue[] = [];
  if (setup.measuredDraftM !== undefined && setup.waterDepthM !== undefined && setup.waterDepthM <= setup.measuredDraftM) {
    issues.push({
      severity: "error",
      code: "WATER_DEPTH_NOT_ABOVE_DRAFT",
      message: `Water depth (${setup.waterDepthM} m) is not greater than measured draft (${setup.measuredDraftM} m).`,
      recommendedAction: "Verify the basin depth/datum and draft measurement before the run; the model would be grounded or the entered references are inconsistent."
    });
  }
  if (setup.measuredDraftM !== undefined && setup.measuredDraftM > setup.modelLengthM) {
    issues.push({
      severity: "error",
      code: "DRAFT_EXCEEDS_MODEL_LENGTH",
      message: `Measured draft (${setup.measuredDraftM} m) exceeds model length (${setup.modelLengthM} m).`,
      recommendedAction: "Correct units or the measured draft before recording a calibrated basin run."
    });
  }
  if (setup.measuredModelMassKg !== undefined && setup.targetModelMassKg > 0) {
    const deviation = Math.abs(setup.measuredModelMassKg - setup.targetModelMassKg) / setup.targetModelMassKg;
    if (deviation > 0.05) {
      issues.push({
        severity: "warning",
        code: "MODEL_MASS_DIFFERS_FROM_TARGET",
        message: `Measured model mass differs from target by ${(deviation * 100).toFixed(2)}%.`,
        recommendedAction: "Confirm the intended loading/ballast condition and document why the measured mass differs from the target."
      });
    }
  }
  return issues;
}

export function missingExperimentalSetupFields(setup: ExperimentalSetup): string[] {
  const missing: string[] = [];
  if (setup.measuredModelMassKg === undefined) missing.push("measured model mass");
  if (setup.measuredDraftM === undefined) missing.push("measured draft");
  if (!setup.draftReferenceLabel) missing.push("draft reference");
  if (setup.waterLevelM === undefined) missing.push("water level");
  if (setup.waterDepthM === undefined) missing.push("water depth");
  if (setup.waterTemperatureC === undefined) missing.push("water temperature");
  if (setup.waterDensityKgM3 === undefined) missing.push("water density");
  if (!setup.basinDatumLabel) missing.push("basin water-level datum");
  if (!completePoint(setup.centerOfGravityM)) missing.push("CG position");
  if (!completePoint(setup.sbgSensorM)) missing.push("SBG position");
  if (!completePoint(setup.monitoringPointM)) missing.push("monitoring point");
  if (!setup.shipMotionMonitoringMode || setup.shipMotionMonitoringMode === "unknown") missing.push("SBG monitoring-point mode");
  // Excitation belongs in the completeness claim. A fully described model with no recorded
  // wave is precisely the file that cannot be turned into an RAO.
  for (const field of missingExcitationFields(setup.environment)) missing.push(field);
  return missing;
}

function completePoint(point?: VesselPointM): boolean {
  return point?.xM !== undefined && point.yM !== undefined && point.zM !== undefined;
}

function optionalPoint(value: unknown, field: string): VesselPointM | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw new Error(`${field} must be an object`);
  const point: VesselPointM = {
    xM: optionalFinite(value.xM, `${field}.xM`, -1000, 1000),
    yM: optionalFinite(value.yM, `${field}.yM`, -1000, 1000),
    zM: optionalFinite(value.zM, `${field}.zM`, -1000, 1000)
  };
  if (point.xM === undefined && point.yM === undefined && point.zM === undefined) return undefined;
  return point;
}

function requiredFinite(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${field} must be a finite number in [${min}, ${max}]`);
  }
  return value;
}

function optionalFinite(value: unknown, field: string, min: number, max: number, allowZero = true): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (!allowZero && value === 0)) {
    throw new Error(`${field} is outside the allowed range`);
  }
  return value;
}

function optionalMonitoringMode(value: unknown): ShipMotionMonitoringMode | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (value === "bare-imu" || value === "configured-point" || value === "unknown") return value;
  throw new Error("shipMotionMonitoringMode is invalid");
}

function optionalText(value: unknown, field: string, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || value.length > maxLength) throw new Error(`${field} is invalid`);
  return value.trim() || undefined;
}

function compact(setup: ExperimentalSetup): ExperimentalSetup {
  for (const key of Object.keys(setup) as Array<keyof ExperimentalSetup>) {
    if (setup[key] === undefined) delete setup[key];
  }
  // Nested objects need their own pass: `optionalEnvironment` already refuses to return an
  // empty one, but a caller assembling a setup by hand could still leave a husk whose every
  // field is undefined. Serialising that would write `"environment": {}` to disk and make the
  // file claim an excitation section exists when nothing was ever entered.
  if (setup.environment) {
    const environment = setup.environment as unknown as Record<string, unknown>;
    const hasContent = Object.values(environment).some((fieldValue) => fieldValue !== undefined);
    if (!hasContent) delete setup.environment;
  }
  return setup;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
