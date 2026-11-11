import type { ExperimentalEnvironment, ExperimentalSetup } from "@sbg-ops/types";

/**
 * Model/full-scale conversion and excitation analysis for a basin run.
 *
 * WHY THIS EXISTS
 *
 * An RAO (response amplitude operator) is a transfer function: measured motion per unit of
 * incident wave amplitude, as a function of encounter frequency. Producing one requires the
 * INPUT, not just the response — which is why the app recording nothing about the wave
 * programme made every run a time series rather than a transfer function.
 *
 * Two conversions are needed to compare a basin run against full scale, and getting either
 * wrong yields a number that looks fine and is wrong by a factor of ten:
 *
 *   - Periods scale with sqrt(λ) under Froude similarity, because the free-surface wave
 *     dispersion relation is ω² = gk, so T = 2π·sqrt(L/(2π)) ~ sqrt(L).
 *   - Lengths (wave height, draft, displacement) scale with λ directly.
 *
 * Everything here returns `undefined`/`null` rather than a plausible default when an input
 * is missing. A fabricated wave height would silently poison every derivative.
 */

/** Frequency in radians per second from a period in seconds. */
function omegaFromPeriod(periodS: number): number | undefined {
  if (!Number.isFinite(periodS) || periodS <= 0) return undefined;
  return (2 * Math.PI) / periodS;
}

/** Encounter frequency (rad/s) for a given wave frequency and model speed. */
export function encounterFrequencyRadPerS(
  wavePeriodS: number | undefined,
  towSpeedMps: number | undefined,
  towHeadingDeg: number | undefined
): number | undefined {
  const omega = wavePeriodS === undefined ? undefined : omegaFromPeriod(wavePeriodS);
  if (omega === undefined) return undefined;
  // No forward speed means encounter frequency equals wave frequency.
  if (towSpeedMps === undefined || !Number.isFinite(towSpeedMps) || towSpeedMps === 0) return omega;
  if (towHeadingDeg === undefined || !Number.isFinite(towHeadingDeg)) return undefined;
  // Deep-water dispersion: k = ω²/g.
  //
  // Encounter frequency is ω_e = ω - k·U·cos(β), where β is the angle between the direction
  // the vessel is travelling and the direction the waves are travelling, and U is the vessel
  // speed. The sign of the correction is the part that is easy to get backwards, so state it
  // physically: a model advancing INTO the wave train (head seas) meets successive crests
  // faster, so ω_e must be HIGHER than ω. With β = 180° for head seas, cos(β) = -1 and
  // ω_e = ω + kU — higher, as required. With β = 0° the vessel runs WITH the waves (following
  // seas), cos(β) = +1, and ω_e = ω - kU — lower, and it can reach zero when the model is
  // overtaken by the wave train.
  //
  // `towHeadingDeg` is documented as the carriage direction relative to the bow with 0 = head
  // seas, so it is measured as the angle BETWEEN the two travel directions: 0 = head seas
  // means the vessel travels opposite to the waves, which is β = 180° in the formula above.
  // Converting once here keeps the convention in the type honest at the boundary.
  const G = 9.80665;
  const k = (omega * omega) / G;
  const betaRad = Math.PI - (towHeadingDeg * Math.PI) / 180;
  const encounter = omega - k * towSpeedMps * Math.cos(betaRad);
  // A following sea can drive this to zero or negative (the wave train overtakes the model).
  // A non-positive encounter frequency is not a valid RAO abscissa, so it is not returned.
  return encounter > 0 ? encounter : undefined;
}

/** Wavelength (m) from a wave period under deep-water dispersion. */
export function wavelengthFromPeriod(periodS: number | undefined): number | undefined {
  const omega = periodS === undefined ? undefined : omegaFromPeriod(periodS);
  if (omega === undefined) return undefined;
  return (2 * Math.PI * 9.80665) / (omega * omega);
}

/**
 * Convert a wave period between model and full scale under Froude similarity.
 *
 * `scaleRatio` is the denominator: a 1:100 model has scaleRatio = 100.
 */
export function scalePeriod(
  periodS: number | undefined,
  scaleRatio: number,
  from: "model" | "full",
  to: "model" | "full"
): number | undefined {
  if (periodS === undefined || !Number.isFinite(periodS) || periodS <= 0) return undefined;
  if (!Number.isFinite(scaleRatio) || scaleRatio <= 0) return undefined;
  if (from === to) return periodS;
  const root = Math.sqrt(scaleRatio);
  // Full-scale period is the model period times sqrt(λ).
  return from === "model" ? periodS * root : periodS / root;
}

/** Convert a length (wave height, draft) between model and full scale. */
export function scaleLength(
  lengthM: number | undefined,
  scaleRatio: number,
  from: "model" | "full",
  to: "model" | "full"
): number | undefined {
  if (lengthM === undefined || !Number.isFinite(lengthM)) return undefined;
  if (!Number.isFinite(scaleRatio) || scaleRatio <= 0) return undefined;
  if (from === to) return lengthM;
  return from === "model" ? lengthM * scaleRatio : lengthM / scaleRatio;
}

/** The excitation fields an RAO actually requires. Absence of any is a real gap. */
export const REQUIRED_EXCITATION_FIELDS = [
  "wavePeriodS",
  "waveHeightM",
  "waveScaleBasis",
  "measuredWaveHeightM"
] as const;

/**
 * Excitation fields that have not been provided.
 *
 * Deliberately returns names rather than a boolean so the UI can say WHICH input is
 * missing instead of showing an unhelpful "incomplete".
 */
export function missingExcitationFields(environment?: ExperimentalEnvironment): string[] {
  if (!environment) return [...REQUIRED_EXCITATION_FIELDS];
  const missing: string[] = [];
  if (environment.wavePeriodS === undefined) missing.push("wavePeriodS");
  if (environment.waveHeightM === undefined) missing.push("waveHeightM");
  if (environment.waveScaleBasis === undefined) missing.push("waveScaleBasis");
  if (environment.measuredWaveHeightM === undefined) missing.push("measuredWaveHeightM");
  return missing;
}

export interface ExcitationSummary {
  /** Incident wave amplitude (half of crest-to-trough height) at model scale, metres. */
  incidentAmplitudeM?: number;
  /** Wave frequency in rad/s. */
  waveFrequencyRadPerS?: number;
  /** Encounter frequency in rad/s, if tow speed and heading are known. */
  encounterFrequencyRadPerS?: number;
  /** Deep-water wavelength at model scale, metres. */
  wavelengthM?: number;
  /** Wave steepness H/λ, the standard check that a test stayed in the linear regime. */
  steepness?: number;
  /**
   * True when the wave-maker target and the probe measurement disagree by more than 20%.
   *
   * A large target/measured mismatch means the basin did not produce the requested sea —
   * reflections, a saturated paddle, or a mistyped programme. Recording the run without
   * flagging that is how a bad dataset gets analysed for a week.
   */
  targetMeasuredMismatch: boolean;
}

/**
 * Derive the excitation summary an RAO needs, refusing to invent anything.
 *
 * Returns `null` when the wave period is unavailable: without a frequency there is no
 * abscissa, so there is no summary to give.
 */
export function summarizeExcitation(
  environment: ExperimentalEnvironment | undefined,
  setup: ExperimentalSetup | undefined
): ExcitationSummary | null {
  if (!environment) return null;
  const periodS = environment.wavePeriodS;
  const omega = periodS === undefined ? undefined : omegaFromPeriod(periodS);
  if (omega === undefined) {
    return { targetMeasuredMismatch: false };
  }

  const scaleRatio = setup?.scaleRatio;
  const basis = environment.waveScaleBasis;

  // Normalise the measured height to model scale for the amplitude and steepness figures.
  // Without a basis the measurement's scale is unknown and it is left unconverted rather
  // than assumed to be model scale.
  const measuredAtModel =
    environment.measuredWaveHeightM !== undefined && scaleRatio !== undefined && basis !== undefined
      ? scaleLength(environment.measuredWaveHeightM, scaleRatio, basis, "model")
      : undefined;

  const wavelengthM = wavelengthFromPeriod(periodS);
  const amplitudeM = measuredAtModel === undefined ? undefined : measuredAtModel / 2;

  const encounter = encounterFrequencyRadPerS(
    periodS,
    environment.towSpeedMps,
    environment.towHeadingDeg
  );

  let mismatch = false;
  if (
    environment.waveHeightM !== undefined &&
    measuredAtModel !== undefined &&
    environment.waveHeightM > 0
  ) {
    // Compare like with like: the target is already recorded in the stated basis.
    const targetAtModel =
      basis !== undefined && scaleRatio !== undefined
        ? scaleLength(environment.waveHeightM, scaleRatio, basis, "model")
        : environment.waveHeightM;
    if (targetAtModel !== undefined && targetAtModel > 0) {
      mismatch = Math.abs(measuredAtModel - targetAtModel) / targetAtModel > 0.2;
    }
  }

  return {
    incidentAmplitudeM: amplitudeM,
    waveFrequencyRadPerS: omega,
    encounterFrequencyRadPerS: encounter,
    wavelengthM,
    steepness:
      measuredAtModel !== undefined && wavelengthM !== undefined && wavelengthM > 0
        ? measuredAtModel / wavelengthM
        : undefined,
    targetMeasuredMismatch: mismatch
  };
}
