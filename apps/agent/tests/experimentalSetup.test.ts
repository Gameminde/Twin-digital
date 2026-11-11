import { describe, expect, it } from "vitest";
import { createDefaultExperimentalSetup, experimentalSetupIssues, loadExperimentalSetupSync, missingExperimentalSetupFields, validateExperimentalSetup } from "../src/telemetry/experimentalSetup.js";
import * as fs from "node:fs";

describe("experimental setup", () => {
  it("keeps unknown measurements absent instead of inventing values", () => {
    const setup = createDefaultExperimentalSetup(1000);
    expect(setup.measuredDraftM).toBeUndefined();
    expect(setup.waterLevelM).toBeUndefined();
    expect(setup.basinDatumLabel).toBeUndefined();
    expect(setup.scaleRatio).toBe(100);
  });

  it("accepts a complete physical setup, having also recorded the excitation", () => {
    const setup = validateExperimentalSetup({
      schemaVersion: 1,
      scaleRatio: 100,
      modelLengthM: 4,
      modelBeamM: 0.65,
      targetModelMassKg: 298.885,
      measuredModelMassKg: 298.91,
      measuredDraftM: 0.162,
      draftReferenceLabel: "moulded keel",
      waterLevelM: 1.235,
      waterDepthM: 2.8,
      waterTemperatureC: 21.4,
      waterDensityKgM3: 998.1,
      basinDatumLabel: "tank staff gauge zero",
      centerOfGravityM: { xM: -0.02, yM: 0, zM: 0.08 },
      sbgSensorM: { xM: 0.4, yM: 0.03, zM: -0.02 },
      monitoringPointM: { xM: 0, yM: 0, zM: 0 },
      shipMotionMonitoringMode: "bare-imu",
      monitoringPointLabel: "CG",
      // Completeness now includes the INPUT of the run. A fully described model with no
      // recorded wave is the exact file that cannot be turned into an RAO, so "complete"
      // without excitation would be a false claim.
      environment: {
        towSpeedMps: 1.2,
        towHeadingDeg: 0,
        wavePeriodS: 1.5,
        waveHeightM: 0.08,
        waveScaleBasis: "model",
        measuredWaveHeightM: 0.079
      }
    }, 2000);
    expect(setup.measuredDraftM).toBe(0.162);
    expect(setup.updatedAtMs).toBe(2000);
    expect(setup.environment?.wavePeriodS).toBe(1.5);
    expect(missingExperimentalSetupFields(setup)).toEqual([]);
  });

  it("reports the excitation as the only gap when the model is fully described", () => {
    // Model measurements complete, excitation absent: the missing list must name the four
    // excitation fields rather than claiming completeness.
    const setup = validateExperimentalSetup({
      schemaVersion: 1,
      scaleRatio: 100,
      modelLengthM: 4,
      modelBeamM: 0.65,
      targetModelMassKg: 298.885,
      measuredModelMassKg: 298.91,
      measuredDraftM: 0.162,
      draftReferenceLabel: "moulded keel",
      waterLevelM: 1.235,
      waterDepthM: 2.8,
      waterTemperatureC: 21.4,
      waterDensityKgM3: 998.1,
      basinDatumLabel: "tank staff gauge zero",
      centerOfGravityM: { xM: -0.02, yM: 0, zM: 0.08 },
      sbgSensorM: { xM: 0.4, yM: 0.03, zM: -0.02 },
      monitoringPointM: { xM: 0, yM: 0, zM: 0 },
      shipMotionMonitoringMode: "bare-imu"
    }, 2000);
    expect(setup.environment).toBeUndefined();
    expect(missingExperimentalSetupFields(setup)).toEqual([
      "wavePeriodS",
      "waveHeightM",
      "waveScaleBasis",
      "measuredWaveHeightM"
    ]);
  });

  it("drops an empty excitation object rather than persisting a hollow section", () => {
    // An operator who opened the form and typed nothing must not produce
    // `"environment": {}` on disk — that would claim a section exists that holds nothing.
    const setup = validateExperimentalSetup({
      schemaVersion: 1,
      scaleRatio: 100,
      modelLengthM: 4,
      modelBeamM: 0.65,
      targetModelMassKg: 298.885,
      environment: {}
    }, 2000);
    expect(setup.environment).toBeUndefined();
  });

  it("rejects an unrecognised wave scale basis instead of coercing it", () => {
    // Coercing a typo to "model" would mislabel the period by a factor of ten.
    expect(() => validateExperimentalSetup({
      schemaVersion: 1,
      scaleRatio: 100,
      modelLengthM: 4,
      modelBeamM: 0.65,
      targetModelMassKg: 298.885,
      environment: { wavePeriodS: 1.5, waveScaleBasis: "Model" }
    })).toThrow(/waveScaleBasis/u);
  });

  it("rejects a zero wave period, which would be an infinite frequency", () => {
    expect(() => validateExperimentalSetup({
      schemaVersion: 1,
      scaleRatio: 100,
      modelLengthM: 4,
      modelBeamM: 0.65,
      targetModelMassKg: 298.885,
      environment: { wavePeriodS: 0 }
    })).toThrow();
  });

  it("rejects a physically impossible tow speed", () => {
    expect(() => validateExperimentalSetup({
      schemaVersion: 1,
      scaleRatio: 100,
      modelLengthM: 4,
      modelBeamM: 0.65,
      targetModelMassKg: 298.885,
      environment: { towSpeedMps: 200 }
    })).toThrow();
  });

  it("rejects impossible depth and density", () => {
    const base = createDefaultExperimentalSetup();
    expect(() => validateExperimentalSetup({ ...base, waterDepthM: -1 })).toThrow();
    expect(() => validateExperimentalSetup({ ...base, waterDensityKgM3: 50 })).toThrow();
  });
  it("rejects zero draft when an operator claims to have measured draft", () => {
    const base = createDefaultExperimentalSetup();
    expect(() => validateExperimentalSetup({ ...base, measuredDraftM: 0 })).toThrow();
  });

  it("surfaces cross-field physical inconsistencies", () => {
    const setup = validateExperimentalSetup({
      ...createDefaultExperimentalSetup(),
      measuredModelMassKg: 330,
      measuredDraftM: 0.2,
      waterDepthM: 0.15
    });
    const codes = experimentalSetupIssues(setup).map((issue) => issue.code);
    expect(codes).toContain("WATER_DEPTH_NOT_ABOVE_DRAFT");
    expect(codes).toContain("MODEL_MASS_DIFFERS_FROM_TARGET");
  });

  it("does not silently replace a corrupted persisted setup with defaults", () => {
    const filePath = `./test-experimental-setup-${Date.now()}.json`;
    try {
      fs.writeFileSync(filePath, "{broken", "utf-8");
      expect(() => loadExperimentalSetupSync(filePath)).toThrow(/Experimental setup file is invalid/);
    } finally {
      fs.rmSync(filePath, { force: true });
    }
  });

});
