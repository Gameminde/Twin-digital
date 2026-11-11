import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AttitudeSample, ExperimentalSetup } from "@sbg-ops/types";
import { SetupPanel } from "./SetupPanel";
import { ExperimentalSetupPanel } from "../ExperimentalSetupPanel";
import { ProvenanceStack } from "./ProvenanceStack";
import type { AttitudeZero } from "../../lib/attitudeZero";
import { RollInclinometerGauge } from "./RollInclinometerGauge";

/**
 * Regressions found by the adversarial re-audit, each of which the green suite did not see.
 *
 * The common shape: a component held the RIGHT information and displayed the WRONG claim, or
 * held a value and never passed it on. Neither produces a type error and neither fails a test
 * that only asserts what IS rendered — you have to assert what must NOT be claimed.
 */

function setupWithMode(mode: "bare-imu" | "configured-point" | "unknown" | undefined): ExperimentalSetup {
  const setup: ExperimentalSetup = {
    schemaVersion: 1,
    scaleRatio: 100,
    modelLengthM: 4,
    modelBeamM: 0.65,
    targetModelMassKg: 298.885,
    updatedAtMs: 1000
  };
  if (mode !== undefined) setup.shipMotionMonitoringMode = mode;
  return setup;
}

/** A minimal DerivedTelemetry carrying only what these components read. */
function derivedWith(sample: AttitudeSample | undefined, setup?: ExperimentalSetup) {
  return {
    latestSample: sample,
    sampleRateHz: 200,
    experimentalSetup: setup,
    setupMissing: 12,
    channels: [
      { descriptor: { key: "rollDeg", label: "Roll", axis: "x" as const, kind: "rotation" as const }, display: { value: 1.5, quality: "good", state: "live" } },
      { descriptor: { key: "pitchDeg", label: "Pitch", axis: "y" as const, kind: "rotation" as const }, display: { value: -0.5, quality: "good", state: "live" } },
      { descriptor: { key: "yawDeg", label: "Yaw", axis: "z" as const, kind: "rotation" as const }, display: { value: 42, quality: "good", state: "live" } }
    ]
  } as unknown as Parameters<typeof ProvenanceStack>[0]["derived"];
}

function sampleWith(sigmas: Partial<Pick<AttitudeSample, "rollStdDevDeg" | "pitchStdDevDeg" | "yawStdDevDeg">>): AttitudeSample {
  return {
    hostTimestampMs: 1_700_000_000_000,
    scientificTimestampUs: 1_700_000_000_000_000,
    timingBasis: "sbg-device-utc",
    timingQuality: "precise",
    quality: "good",
    rollDeg: 1.5,
    pitchDeg: -0.5,
    yawDeg: 42,
    ...sigmas
  } as AttitudeSample;
}

const NO_ZERO: AttitudeZero | null = null;

describe("SetupPanel monitoring mode is never inferred", () => {
  /**
   * "Bare IMU" (id=0) is the one configuration that licenses treating surge / sway / velocity
   * / acceleration as certified measurements at the IMU point. An ABSENT mode rendered as
   * "Bare IMU", so the summary card asserted the strongest possible claim about exactly the
   * configuration nobody had confirmed — while ExperimentalSetupPanel counted the same absence
   * as a missing field.
   */
  it("does not render Bare IMU when the mode is absent", () => {
    const html = renderToStaticMarkup(
      <SetupPanel derived={derivedWith(undefined, setupWithMode(undefined))} onEditSetup={() => {}} />
    );
    expect(html).not.toContain('title="Règle SBG : Bare IMU (id=0) obligatoire pour certifier surge/sway/vel/accel">Bare IMU (id=0)');
    expect(html).toContain("not provided");
  });

  it("does not render Bare IMU for the explicit unknown mode", () => {
    const html = renderToStaticMarkup(
      <SetupPanel derived={derivedWith(undefined, setupWithMode("unknown"))} onEditSetup={() => {}} />
    );
    expect(html).not.toContain('title="Règle SBG : Bare IMU (id=0) obligatoire pour certifier surge/sway/vel/accel">Bare IMU (id=0)');
  });

  it("renders Bare IMU only when the mode actually says so", () => {
    const html = renderToStaticMarkup(
      <SetupPanel derived={derivedWith(undefined, setupWithMode("bare-imu"))} onEditSetup={() => {}} />
    );
    expect(html).toContain("Bare IMU (id=0)");
  });

  it("distinguishes a configured monitoring point from both", () => {
    const html = renderToStaticMarkup(
      <SetupPanel derived={derivedWith(undefined, setupWithMode("configured-point"))} onEditSetup={() => {}} />
    );
    expect(html).toContain("Configured monitoring point");
    expect(html).not.toContain('title="Règle SBG : Bare IMU (id=0) obligatoire pour certifier surge/sway/vel/accel">Bare IMU (id=0)');
  });
});

describe("ExperimentalSetupPanel declares a placeholder basis", () => {
  /**
   * With no saved setup the draft is seeded from FALLBACK_SETUP (scaleRatio 100, modelLengthM
   * 4). Those invented constants flow into summarizeExcitation's Froude scaling, so the panel
   * produced a confident-looking excitation table for a scale factor nobody entered. The
   * numbers stay (a form needs a starting point) but the claim must be qualified.
   */
  it("warns that scale values are placeholders when no setup is saved", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel setup={undefined} locked={false} onSave={() => {}} />
    );
    expect(html).toContain("No saved setup");
  });

  it("does not warn about placeholders when a saved setup is supplied", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel setup={setupWithMode("bare-imu")} locked={false} onSave={() => {}} />
    );
    expect(html).not.toContain("No saved setup");
  });
});

describe("ProvenanceStack forwards the EKF heading uncertainty", () => {
  /**
   * yawStdDevDeg was decoded from EKF_EULER, typed on AttitudeSample, declared on the gauge's
   * props and rendered on the gauge face — and never passed by the one place that mounts it.
   * The value travelled from the binary log to the last component and disappeared.
   */
  it("passes yawStdDevDeg from the latest sample to the gauge", () => {
    const html = renderToStaticMarkup(
      <ProvenanceStack
        derived={derivedWith(sampleWith({ yawStdDevDeg: 0.37 }))}
        attitudeZero={NO_ZERO}
        canZero
        onZero={() => {}}
        onClearZero={() => {}}
      />
    );
    // The gauge renders the sigma beside the heading, one decimal place.
    expect(html).toContain("±0.4°");
  });

  it("shows no sigma when the device did not supply one", () => {
    const html = renderToStaticMarkup(
      <ProvenanceStack
        derived={derivedWith(sampleWith({}))}
        attitudeZero={NO_ZERO}
        canZero
        onZero={() => {}}
        onClearZero={() => {}}
      />
    );
    // A blank here is correct: no sigma was reported, so none is displayed. Asserting the
    // absence is the point — a "±0.0°" would claim perfect certainty.
    expect(html).not.toContain("±0.0°");
    expect(html).toContain("42");
  });

  it("gauge renders the numeric sigma in its accessible title when given one", () => {
    const withSigma = renderToStaticMarkup(
      <RollInclinometerGauge rollDeg={1} pitchDeg={0} yawDeg={42} yawStdDevDeg={0.37} />
    );
    expect(withSigma).toContain("0.37");
    const withoutSigma = renderToStaticMarkup(
      <RollInclinometerGauge rollDeg={1} pitchDeg={0} yawDeg={42} yawStdDevDeg={null} />
    );
    expect(withoutSigma).not.toContain("Écart-type EKF sur le cap");
  });
});
