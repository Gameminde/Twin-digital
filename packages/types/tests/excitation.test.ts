import { describe, expect, it } from "vitest";
import type { ExperimentalEnvironment, ExperimentalSetup } from "../src/index";
import {
  encounterFrequencyRadPerS,
  missingExcitationFields,
  scaleLength,
  scalePeriod,
  summarizeExcitation,
  wavelengthFromPeriod
} from "../src/excitation";

/**
 * Froude scaling and excitation analysis.
 *
 * These are the numbers that decide whether a basin run can be compared to full scale. The
 * failure mode is not a crash: it is an RAO that is wrong by a factor of ten and looks
 * entirely plausible on a chart. So the tests pin the physics constants explicitly rather
 * than asserting "approximately right".
 */

function setup(scaleRatio = 100): ExperimentalSetup {
  return {
    schemaVersion: 1,
    scaleRatio,
    modelLengthM: 4,
    modelBeamM: 0.65,
    targetModelMassKg: 298.885
  };
}

function environment(overrides: Partial<ExperimentalEnvironment> = {}): ExperimentalEnvironment {
  return {
    wavePeriodS: 1.5,
    waveHeightM: 0.08,
    waveScaleBasis: "model",
    measuredWaveHeightM: 0.08,
    ...overrides
  };
}

describe("scalePeriod", () => {
  it("converts a model period to full scale with sqrt(lambda)", () => {
    // 1:100 model, 1.5 s model period -> 15 s full scale, because sqrt(100) = 10.
    expect(scalePeriod(1.5, 100, "model", "full")).toBeCloseTo(15, 10);
  });

  it("converts a full-scale period back to model scale", () => {
    expect(scalePeriod(15, 100, "full", "model")).toBeCloseTo(1.5, 10);
  });

  it("is its own inverse", () => {
    const there = scalePeriod(2.2, 50, "model", "full");
    expect(there).toBeDefined();
    expect(scalePeriod(there, 50, "full", "model")).toBeCloseTo(2.2, 10);
  });

  it("returns the input unchanged when the basis matches", () => {
    expect(scalePeriod(3.3, 100, "model", "model")).toBe(3.3);
    expect(scalePeriod(3.3, 100, "full", "full")).toBe(3.3);
  });

  it("refuses impossible inputs rather than guessing", () => {
    expect(scalePeriod(undefined, 100, "model", "full")).toBeUndefined();
    expect(scalePeriod(0, 100, "model", "full")).toBeUndefined();
    expect(scalePeriod(-1, 100, "model", "full")).toBeUndefined();
    expect(scalePeriod(Number.NaN, 100, "model", "full")).toBeUndefined();
    expect(scalePeriod(1.5, 0, "model", "full")).toBeUndefined();
    expect(scalePeriod(1.5, Number.NaN, "model", "full")).toBeUndefined();
  });

  it("uses the root, not the ratio — the classic factor-of-ten error", () => {
    // A 1:100 scale with the ratio used directly would give 150 s instead of 15 s.
    const scaled = scalePeriod(1.5, 100, "model", "full");
    expect(scaled).toBeCloseTo(15, 10);
    expect(scaled).not.toBeCloseTo(150, 0);
  });
});

describe("scaleLength", () => {
  it("converts model lengths with the full ratio", () => {
    expect(scaleLength(0.08, 100, "model", "full")).toBeCloseTo(8, 10);
    expect(scaleLength(8, 100, "full", "model")).toBeCloseTo(0.08, 10);
  });

  it("is its own inverse", () => {
    const there = scaleLength(0.125, 40, "model", "full");
    expect(scaleLength(there, 40, "full", "model")).toBeCloseTo(0.125, 10);
  });

  it("refuses impossible inputs", () => {
    expect(scaleLength(undefined, 100, "model", "full")).toBeUndefined();
    expect(scaleLength(1, 0, "model", "full")).toBeUndefined();
    expect(scaleLength(Number.POSITIVE_INFINITY, 100, "model", "full")).toBeUndefined();
  });
});

describe("wavelengthFromPeriod", () => {
  it("recovers the deep-water wavelength for a known period", () => {
    // For T = 2*pi*(1/sqrt(2*pi)) ... use a period whose wavelength is analytic:
    // lambda = g*T^2/(2*pi). For T = 1.5 s -> 9.80665*2.25/6.28318 = 3.5120 m.
    expect(wavelengthFromPeriod(1.5)).toBeCloseTo(3.5121, 3);
  });

  it("grows with the square of the period", () => {
    const short = wavelengthFromPeriod(1)!;
    const double = wavelengthFromPeriod(2)!;
    expect(double / short).toBeCloseTo(4, 6);
  });

  it("refuses a zero or missing period", () => {
    expect(wavelengthFromPeriod(0)).toBeUndefined();
    expect(wavelengthFromPeriod(undefined)).toBeUndefined();
    expect(wavelengthFromPeriod(-2)).toBeUndefined();
  });
});

describe("encounterFrequencyRadPerS", () => {
  it("equals the wave frequency when the model is not moving", () => {
    const omega = encounterFrequencyRadPerS(2, 0, 0);
    expect(omega).toBeCloseTo((2 * Math.PI) / 2, 10);
  });

  it("equals the wave frequency when no tow speed is supplied", () => {
    const omega = encounterFrequencyRadPerS(2, undefined, undefined);
    expect(omega).toBeCloseTo((2 * Math.PI) / 2, 10);
  });

  it("increases in head seas, because the model meets the waves faster", () => {
    const still = encounterFrequencyRadPerS(2, 0, 0)!;
    const heading = encounterFrequencyRadPerS(2, 1.0, 0)!;
    expect(heading).toBeGreaterThan(still);
  });

  it("decreases in following seas", () => {
    const still = encounterFrequencyRadPerS(2, 0, 0)!;
    const following = encounterFrequencyRadPerS(2, 1.0, 180)!;
    expect(following).toBeLessThan(still);
  });

  it("refuses a tow speed with no heading, since the two only mean something together", () => {
    expect(encounterFrequencyRadPerS(2, 1.0, undefined)).toBeUndefined();
  });

  it("refuses a non-positive encounter frequency instead of returning a negative abscissa", () => {
    // A fast model in a following sea can outrun the wave: omega_e goes non-positive and is
    // not a usable RAO frequency.
    const result = encounterFrequencyRadPerS(2, 200, 180);
    expect(result === undefined || result > 0).toBe(true);
  });

  /**
   * Cross-check against an independent derivation.
   *
   * The dispersion form `omega_e = omega - k*U*cos(beta)` and the phase-speed form
   * `omega_e = 2*pi*(c + U)/lambda` share no constants and no algebra — one comes from
   * differentiating the phase, the other from how fast crests pass a moving observer. If
   * they agree, the implementation is not merely self-consistent, it is correct. This is the
   * check that caught the original sign error, so it is pinned here rather than left in a
   * one-off script.
   */
  it("agrees with the phase-speed derivation for head and following seas", () => {
    const G = 9.80665;
    const towSpeedMps = 1.0;

    for (const periodS of [1.5, 2.0, 2.5]) {
      const omega = (2 * Math.PI) / periodS;
      const k = (omega * omega) / G;
      const lambda = (2 * Math.PI) / k;
      const phaseSpeed = omega / k;

      // Head seas: the model advances into the wave train, so crests pass at c + U.
      const headByPhaseSpeed = ((phaseSpeed + towSpeedMps) / lambda) * 2 * Math.PI;
      expect(encounterFrequencyRadPerS(periodS, towSpeedMps, 0)).toBeCloseTo(headByPhaseSpeed, 8);
      expect(encounterFrequencyRadPerS(periodS, towSpeedMps, 0)).toBeCloseTo(omega + k * towSpeedMps, 8);

      // Following seas: the train overtakes at c - U.
      const followByPhaseSpeed = ((phaseSpeed - towSpeedMps) / lambda) * 2 * Math.PI;
      expect(encounterFrequencyRadPerS(periodS, towSpeedMps, 180)).toBeCloseTo(followByPhaseSpeed, 8);
      expect(encounterFrequencyRadPerS(periodS, towSpeedMps, 180)).toBeCloseTo(omega - k * towSpeedMps, 8);

      // Beam seas at 90 degrees: cos component vanishes, encounter equals wave frequency.
      expect(encounterFrequencyRadPerS(periodS, towSpeedMps, 90)).toBeCloseTo(omega, 8);
    }
  });

  it("orders the three sea states correctly for every period", () => {
    // head > still > following, always. This is the physical invariant the sign error broke.
    for (const periodS of [1.2, 1.8, 2.4, 3.0]) {
      const still = encounterFrequencyRadPerS(periodS, 0, 0)!;
      const head = encounterFrequencyRadPerS(periodS, 0.8, 0)!;
      const following = encounterFrequencyRadPerS(periodS, 0.8, 180)!;
      expect(head).toBeGreaterThan(still);
      expect(still).toBeGreaterThan(following);
    }
  });
});

describe("missingExcitationFields", () => {
  it("reports every required field when nothing is provided", () => {
    expect(missingExcitationFields(undefined)).toEqual([
      "wavePeriodS",
      "waveHeightM",
      "waveScaleBasis",
      "measuredWaveHeightM"
    ]);
  });

  it("reports an empty list once all required fields are present", () => {
    expect(missingExcitationFields(environment())).toEqual([]);
  });

  it("names the specific gap rather than a boolean", () => {
    expect(missingExcitationFields(environment({ waveScaleBasis: undefined }))).toEqual([
      "waveScaleBasis"
    ]);
    expect(missingExcitationFields(environment({ measuredWaveHeightM: undefined }))).toEqual([
      "measuredWaveHeightM"
    ]);
  });

  it("does not count the optional tow fields as required", () => {
    // A moored decay test legitimately has no tow speed and no heading.
    const moored = environment({ towSpeedMps: undefined, towHeadingDeg: undefined });
    expect(missingExcitationFields(moored)).toEqual([]);
  });
});

describe("summarizeExcitation", () => {
  it("returns null with no environment, because there is no excitation to summarise", () => {
    expect(summarizeExcitation(undefined, setup())).toBeNull();
  });

  it("computes the incident amplitude as half the measured height", () => {
    const summary = summarizeExcitation(environment({ measuredWaveHeightM: 0.1 }), setup())!;
    expect(summary.incidentAmplitudeM).toBeCloseTo(0.05, 10);
  });

  it("computes wave frequency, wavelength and steepness", () => {
    const summary = summarizeExcitation(environment(), setup())!;
    expect(summary.waveFrequencyRadPerS).toBeCloseTo((2 * Math.PI) / 1.5, 10);
    expect(summary.wavelengthM).toBeCloseTo(3.5121, 3);
    // H/lambda = 0.08 / 3.5121
    expect(summary.steepness).toBeCloseTo(0.08 / 3.5121, 5);
  });

  it("converts a full-scale measured height to model scale before use", () => {
    // 8 m full scale at 1:100 is 0.08 m model scale.
    const summary = summarizeExcitation(
      environment({ waveHeightM: 8, measuredWaveHeightM: 8, waveScaleBasis: "full" }),
      setup(100)
    )!;
    expect(summary.incidentAmplitudeM).toBeCloseTo(0.04, 10);
  });

  it("does not flag a mismatch when the target and probe agree", () => {
    const summary = summarizeExcitation(environment(), setup())!;
    expect(summary.targetMeasuredMismatch).toBe(false);
  });

  it("flags a basin that did not produce the requested sea", () => {
    // Target 0.08 m, probe measured 0.04 m — the paddle produced half.
    const summary = summarizeExcitation(environment({ measuredWaveHeightM: 0.04 }), setup())!;
    expect(summary.targetMeasuredMismatch).toBe(true);
  });

  it("tolerates a small target/measured difference", () => {
    // 10% low is inside the 20% tolerance and must not be flagged.
    const summary = summarizeExcitation(environment({ measuredWaveHeightM: 0.072 }), setup())!;
    expect(summary.targetMeasuredMismatch).toBe(false);
  });

  it("leaves the amplitude undefined rather than assuming a scale", () => {
    // No basis means the measurement's scale is unknown; converting it would be a guess.
    const summary = summarizeExcitation(
      environment({ waveScaleBasis: undefined }),
      setup()
    )!;
    expect(summary.incidentAmplitudeM).toBeUndefined();
    expect(summary.steepness).toBeUndefined();
  });

  it("returns a summary with no frequency when the period is absent", () => {
    const summary = summarizeExcitation(
      environment({ wavePeriodS: undefined }),
      setup()
    )!;
    expect(summary.waveFrequencyRadPerS).toBeUndefined();
    expect(summary.wavelengthM).toBeUndefined();
    expect(summary.incidentAmplitudeM).toBeUndefined();
  });

  it("includes the encounter frequency only when tow speed and heading are both known", () => {
    const noTow = summarizeExcitation(environment(), setup())!;
    expect(noTow.encounterFrequencyRadPerS).toBeCloseTo((2 * Math.PI) / 1.5, 10);

    const towing = summarizeExcitation(
      environment({ towSpeedMps: 1.2, towHeadingDeg: 0 }),
      setup()
    )!;
    expect(towing.encounterFrequencyRadPerS).toBeGreaterThan(
      (2 * Math.PI) / 1.5
    );
  });
});
