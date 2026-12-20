import type { WaveSpectrumComponentDto, WallType } from "@sbg-ops/types";

export const MAX_WAVE_COMPONENTS = 64;
export const WATER_GRAVITY = 9.80665;

export interface WaveComponent {
  readonly amplitude: number;
  readonly k: number;
  readonly omega: number;
  readonly theta: number;
  readonly phase: number;
  readonly cx: number;
  readonly cy: number;
}

export interface JonswapFieldConfig {
  /** Significant wave height in MODEL metres (or full-scale when scaleDenominator > 1). */
  hsM: number;
  /** Peak period in MODEL seconds (or full-scale when scaleDenominator > 1). */
  tpS: number;
  /** Water depth in MODEL metres. */
  waterDepthM: number;
  /** Optional Froude scale denominator (e.g. 60 for 1:60). Defaults to 1 (inputs already in model units). */
  scaleDenominator?: number;
  /** JONSWAP peak enhancement factor gamma (default 3.3). */
  gamma?: number;
  /** Mean propagation angle in degrees from +X (default 0). */
  directionDeg?: number;
  /** Alias for mean wave attack angle beta in degrees from +X. */
  waveAngleDeg?: number;
  /** Directional spreading half-angle in degrees for subtle 3D short-crestedness (default 0 for long-crested flume). */
  directionalSpreadDeg?: number;
  /** Number of spectral components (clamped to [1, 64], default 48). */
  componentCount?: number;
  /** Deterministic PRNG seed matching Rust Congruentiel default when omitted. */
  seed?: number;
}

export interface BasinWaveDomain {
  /** World X coordinate corresponding to basin x = 0 (wavemaker plane). */
  originX: number;
  /** World Z coordinate corresponding to basin centerline y = 0. */
  originZ: number;
  /** Basin longitudinal length L in model metres (reflecting wall at x = L). */
  basinLengthM: number;
  /** Wall reflection coefficient Kr in [0, 1] (0 for Absorbing). */
  kr: number;
  /** Rest water depth d in model metres (defaults to 1.0 when omitted). */
  waterDepthM?: number;
  /** Optional reflection phase lag delta_R at x = L wall (radians, default 0). */
  reflectionPhaseRad?: number;
}

export interface WaveKinematicsSample {
  /** Instantaneous free-surface elevation eta(x, z, t) in metres. */
  eta: number;
  /** Spatial slope d(eta)/dx along longitudinal axis. */
  dEtaDx: number;
  /** Spatial slope d(eta)/dz along transverse axis. */
  dEtaDz: number;
  /** Unit surface normal [nx, ny, nz] in Three.js Y-up coordinates. */
  normal: readonly [number, number, number];
  /** Steepness magnitude hypot(dEtaDx, dEtaDz). */
  slope: number;
  /** Horizontal orbital velocity u_x along longitudinal +X axis (m/s). */
  ux: number;
  /** Horizontal orbital velocity u_y along transverse +Z axis (m/s). */
  uy: number;
  /** Vertical orbital velocity u_z along +Y axis (m/s). */
  uz: number;
}

export interface DominantWaveParams {
  amplitude: number;
  k: number;
  omega: number;
  wavelengthM: number;
  periodS: number;
  waveAngleDeg: number;
  cx: number;
  cy: number;
}

export interface ClapotisObliqueParams {
  /** Incident wave height H_I in model metres. */
  waveHeightM: number;
  /** Wave period T in model seconds. */
  periodS: number;
  /** Rest water depth d in model metres. */
  waterDepthM: number;
  /** Basin length L to reflecting wall at x_b = L (model metres). */
  basinLengthM: number;
  /** Reflection amplitude ratio R = Kr in [0, 1]. */
  kr: number;
  /** Wave attack angle beta in (-89.9, 89.9) degrees from +X. */
  waveAngleDeg: number;
  /** Reflection phase shift delta_R (radians, default 0). */
  reflectionPhaseRad?: number;
}

export interface ClapotisObliqueSample extends WaveKinematicsSample {
  /** Theoretical Parseval / peak temporal elevation envelope amplitude (m). */
  envelopeAmplitudeM: number;
}

/**
 * Deterministic xorshift64* PRNG matching `crates/scene/src/houle.rs` (`Congruentiel`)
 * so browser-side fallback spectra remain repeatable across parameter adjustments.
 */
class SeededRng {
  private state: bigint;

  constructor(seed = 0x5eed_0001) {
    const clean = BigInt(Math.max(1, Math.floor(Math.abs(seed))));
    this.state = clean | 1n;
  }

  next(): number {
    let x = this.state;
    const mask = (1n << 64n) - 1n;
    x = (x ^ (x >> 12n)) & mask;
    x = (x ^ ((x << 25n) & mask)) & mask;
    x = (x ^ (x >> 27n)) & mask;
    this.state = x;
    const v = (x * 0x2545_f491_4f6c_dd1dn) & mask;
    return Number(v >> 11n) / 9007199254740992; // 2^53
  }
}

/**
 * Solves linear water wave dispersion `omega^2 = g * k * tanh(k * d)` for `k` (rad/m).
 * Returns `undefined` for non-positive or non-finite inputs.
 */
export function solveDispersionWaveNumber(omega: number, waterDepthM: number): number | undefined {
  if (!(omega > 0) || !(waterDepthM > 0) || !Number.isFinite(omega) || !Number.isFinite(waterDepthM)) {
    return undefined;
  }
  const relaxation = 0.5;
  let k = omega / Math.sqrt(WATER_GRAVITY * waterDepthM);
  for (let i = 0; i < 500; i += 1) {
    const kh = k * waterDepthM;
    const t = kh < 1e-9 ? kh : Math.tanh(kh);
    if (!(t > 0)) return undefined;
    const target = (omega * omega) / (WATER_GRAVITY * t);
    if (!Number.isFinite(target)) return undefined;
    const next = (1 - relaxation) * k + relaxation * target;
    if (Math.abs(next - k) <= 1e-13 * Math.max(k, 1e-12)) return next;
    k = next;
  }
  return undefined;
}

/**
 * Normalizes DTO or custom wave components, clamping to MAX_WAVE_COMPONENTS (64)
 * and dropping malformed entries.
 */
export function normalizeWaveComponents(
  components: ReadonlyArray<WaveSpectrumComponentDto | WaveComponent>,
): WaveComponent[] {
  const out: WaveComponent[] = [];
  for (let i = 0; i < components.length && out.length < MAX_WAVE_COMPONENTS; i += 1) {
    const c = components[i];
    if (
      !Number.isFinite(c.amplitude) ||
      !Number.isFinite(c.k) ||
      !Number.isFinite(c.omega) ||
      !Number.isFinite(c.phase) ||
      c.amplitude < 0 ||
      c.k <= 0 ||
      c.omega <= 0
    ) {
      continue;
    }
    const theta = Number.isFinite(c.theta) ? c.theta : 0;
    const cx = Number.isFinite(c.cx) ? c.cx : Math.cos(theta);
    const cy = Number.isFinite(c.cy) ? c.cy : Math.sin(theta);
    out.push({
      amplitude: c.amplitude,
      k: c.k,
      omega: c.omega,
      theta,
      phase: c.phase,
      cx,
      cy,
    });
  }
  return out;
}

/**
 * Generates up to 64 JONSWAP spectral wave components in TypeScript using the
 * exact dispersion relation and deterministic phase seeding matching `lem-scene`.
 */
export function buildJonswapWaveComponents(config: JonswapFieldConfig): WaveComponent[] {
  const scale = config.scaleDenominator && config.scaleDenominator > 1 ? config.scaleDenominator : 1;
  const hsModel = config.hsM / scale;
  const tpModel = config.tpS / Math.sqrt(scale);
  const depth = config.waterDepthM;
  const gamma = Math.max(1, config.gamma ?? 3.3);
  const count = Math.max(1, Math.min(MAX_WAVE_COMPONENTS, Math.round(config.componentCount ?? 48)));

  if (!(hsModel > 0) || !(tpModel > 0) || !(depth > 0)) return [];
  if (!Number.isFinite(hsModel) || !Number.isFinite(tpModel) || !Number.isFinite(depth)) return [];

  const fp = 1 / tpModel;
  const fMin = 0.5 * fp;
  const fMax = 2.5 * fp;
  const df = (fMax - fMin) / count;

  const rawDensity: number[] = [];
  const freqs: number[] = [];
  let unitM0 = 0;

  for (let i = 0; i < count; i += 1) {
    const u = (i + 0.5) / count;
    const f = fMin + u * (fMax - fMin);
    const sigma = f <= fp ? 0.07 : 0.09;
    const exponent = -Math.pow((f - fp) / (sigma * fp), 2) * 0.5;
    const r = Math.exp(exponent);
    const pmShape = Math.pow(f, -5) * Math.exp(-1.25 * Math.pow(fp / f, 4));
    const sUnit = pmShape * Math.pow(gamma, r);
    freqs.push(f);
    rawDensity.push(sUnit);
    unitM0 += sUnit * df;
  }

  if (!(unitM0 > 0) || !Number.isFinite(unitM0)) return [];
  const targetM0 = (hsModel * hsModel) / 16;
  const scaleEnergy = targetM0 / unitM0;

  const rawAngleDeg = config.directionDeg ?? config.waveAngleDeg ?? 0;
  if (!Number.isFinite(rawAngleDeg)) {
    throw new RangeError(`directionDeg/waveAngleDeg doit etre fini (recu ${rawAngleDeg}).`);
  }
  const meanTheta = (rawAngleDeg * Math.PI) / 180;
  const spreadRad = ((Math.max(0, config.directionalSpreadDeg ?? 0)) * Math.PI) / 180;
  const rng = new SeededRng(config.seed ?? 0x5eed_0001);

  const components: WaveComponent[] = [];
  for (let i = 0; i < count; i += 1) {
    const f = freqs[i];
    const s = rawDensity[i] * scaleEnergy;
    const amplitude = Math.sqrt(Math.max(0, 2 * s * df));
    const omega = 2 * Math.PI * f;
    const k = solveDispersionWaveNumber(omega, depth);
    const phase = rng.next() * 2 * Math.PI;
    const dirOffset = spreadRad > 0 ? (rng.next() * 2 - 1) * spreadRad : 0;
    const theta = meanTheta + dirOffset;
    if (!k || !(amplitude > 0) || !Number.isFinite(amplitude)) continue;
    components.push({
      amplitude,
      k,
      omega,
      theta,
      phase,
      cx: Math.cos(theta),
      cy: Math.sin(theta),
    });
  }
  return components;
}

function computeOrbitalDepthFactors(k: number, depthM: number, zFromSwlM: number): {
  coshOverSinh: number;
  sinhOverSinh: number;
} {
  const kd = k * depthM;
  if (!(kd > 1e-12)) return { coshOverSinh: 1 / Math.max(1e-6, kd), sinhOverSinh: 0 };
  const clampedZ = Math.max(-depthM, Math.min(0, zFromSwlM));
  if (kd > 20) {
    const expAtten = Math.exp(k * clampedZ);
    return { coshOverSinh: expAtten, sinhOverSinh: expAtten };
  }
  const sinhKd = Math.sinh(kd);
  const kDistBed = k * (depthM + clampedZ);
  return {
    coshOverSinh: Math.cosh(kDistBed) / sinhKd,
    sinhOverSinh: Math.sinh(kDistBed) / sinhKd,
  };
}

/**
 * Rotates all wave components to a new mean attack angle `waveAngleDeg` (`beta`)
 * preserving individual spectral energy, frequencies, wavenumbers, phases, and relative spread.
 */
export function rotateWaveComponents(
  components: readonly WaveComponent[],
  waveAngleDeg: number,
): WaveComponent[] {
  if (!Number.isFinite(waveAngleDeg)) {
    throw new RangeError(`waveAngleDeg doit etre fini (recu ${waveAngleDeg}).`);
  }
  const dom = estimateDominantWaveParams(components);
  const currentMeanTheta = dom ? Math.atan2(dom.cy, dom.cx) : 0;
  const targetTheta = (waveAngleDeg * Math.PI) / 180;
  const delta = targetTheta - currentMeanTheta;

  return components.map((c) => {
    const theta = dom ? c.theta + delta : targetTheta;
    return {
      ...c,
      theta,
      cx: Math.cos(theta),
      cy: Math.sin(theta),
    };
  });
}

/**
 * Extracts dominant wave parameters (maximum spectral amplitude mode) matching `ChampHoule::clapotis_oblique`.
 */
export function estimateDominantWaveParams(
  components: readonly WaveComponent[],
): DominantWaveParams | null {
  if (components.length === 0) return null;
  let best = components[0];
  for (let i = 1; i < components.length; i += 1) {
    if (components[i].amplitude > best.amplitude) best = components[i];
  }
  return {
    amplitude: best.amplitude,
    k: best.k,
    omega: best.omega,
    wavelengthM: (2 * Math.PI) / best.k,
    periodS: (2 * Math.PI) / best.omega,
    waveAngleDeg: (Math.atan2(best.cy, best.cx) * 180) / Math.PI,
    cx: best.cx,
    cy: best.cy,
  };
}

/**
 * Evaluates free-surface elevation eta(x_b, y_b, t) in basin coordinates
 * (`x_b = 0` at wavemaker, `x_b = basinLengthM` at end wall, `y_b` lateral)
 * using the exact oblique partial clapotis incident + reflected formula
 * (`SPEC_PHYSIQUE_V2 §3.1`, `crates/scene/src/houle.rs`).
 */
export function evaluateBasinElevation(
  components: readonly WaveComponent[],
  basinX: number,
  basinY: number,
  timeSec: number,
  basinLengthM: number,
  kr: number,
  reflectionPhaseRad = 0,
): number {
  const r = Math.max(0, Math.min(1, Number.isFinite(kr) ? kr : 0));
  const deltaR = Number.isFinite(reflectionPhaseRad) ? reflectionPhaseRad : 0;
  let eta = 0;
  for (let i = 0; i < components.length; i += 1) {
    const c = components[i];
    const psiInc = c.k * (basinX * c.cx + basinY * c.cy);
    eta += c.amplitude * Math.cos(psiInc - c.omega * timeSec + c.phase);
    if (r > 0) {
      const psiRef = c.k * (-basinX * c.cx + basinY * c.cy) + 2 * c.k * basinLengthM * c.cx + deltaR;
      eta += c.amplitude * r * Math.cos(psiRef - c.omega * timeSec + c.phase);
    }
  }
  return eta;
}

/**
 * Evaluates free-surface elevation, exact spatial slopes, unit normal, and
 * linear Airy orbital velocities `(ux, uy, uz)` in Three.js world space (`worldX`, `worldZ`).
 * Pass `zFromSwlM = -waterDepthM` to inspect bottom orbital scour velocities (`ux, uy`).
 */
export function evaluateWorldWaveKinematics(
  components: readonly WaveComponent[],
  domain: BasinWaveDomain,
  worldX: number,
  worldZ: number,
  timeSec: number,
  zFromSwlM = 0,
): WaveKinematicsSample {
  const xb = worldX - domain.originX;
  const yb = worldZ - domain.originZ;
  const r = Math.max(0, Math.min(1, Number.isFinite(domain.kr) ? domain.kr : 0));
  const L = domain.basinLengthM;
  const depth = domain.waterDepthM && domain.waterDepthM > 0 ? domain.waterDepthM : 1.0;
  const deltaR = domain.reflectionPhaseRad && Number.isFinite(domain.reflectionPhaseRad)
    ? domain.reflectionPhaseRad
    : 0;

  let eta = 0;
  let dEtaDx = 0;
  let dEtaDz = 0;
  let ux = 0;
  let uy = 0;
  let uz = 0;

  for (let i = 0; i < components.length; i += 1) {
    const c = components[i];
    const kx = c.k * c.cx;
    const ky = c.k * c.cy;
    const { coshOverSinh, sinhOverSinh } = computeOrbitalDepthFactors(c.k, depth, zFromSwlM);
    const uScale = c.amplitude * c.omega * coshOverSinh;
    const wScale = c.amplitude * c.omega * sinhOverSinh;

    const argInc = kx * xb + ky * yb - c.omega * timeSec + c.phase;
    const cosInc = Math.cos(argInc);
    const sinInc = Math.sin(argInc);
    eta += c.amplitude * cosInc;
    dEtaDx -= c.amplitude * kx * sinInc;
    dEtaDz -= c.amplitude * ky * sinInc;
    ux += uScale * c.cx * cosInc;
    uy += uScale * c.cy * cosInc;
    uz += wScale * sinInc;

    if (r > 0) {
      const argRef = -kx * xb + ky * yb + 2 * kx * L + deltaR - c.omega * timeSec + c.phase;
      const aRef = c.amplitude * r;
      const cosRef = Math.cos(argRef);
      const sinRef = Math.sin(argRef);
      eta += aRef * cosRef;
      // d/dx(-kx * x) = -kx -> -aRef * (-kx) * sin = +aRef * kx * sin
      dEtaDx += aRef * kx * sinRef;
      dEtaDz -= aRef * ky * sinRef;
      ux -= r * uScale * c.cx * cosRef;
      uy += r * uScale * c.cy * cosRef;
      uz += r * wScale * sinRef;
    }
  }

  const len = Math.hypot(dEtaDx, 1, dEtaDz) || 1;
  return {
    eta,
    dEtaDx,
    dEtaDz,
    normal: [-dEtaDx / len, 1 / len, -dEtaDz / len],
    slope: Math.hypot(dEtaDx, dEtaDz),
    ux,
    uy,
    uz,
  };
}

/**
 * Evaluates monochromatic oblique partial clapotis (`SPEC_PHYSIQUE_V2 §3.1`)
 * directly via the shared directional solver.
 */
export function evaluateClapotisPartielOblique(
  params: ClapotisObliqueParams,
  basinX: number,
  basinY: number,
  timeSec: number,
  zFromSwlM = -params.waterDepthM,
): ClapotisObliqueSample {
  if (!Number.isFinite(params.waveHeightM) || params.waveHeightM <= 0) {
    throw new RangeError(`waveHeightM doit etre fini et > 0 (recu ${params.waveHeightM}).`);
  }
  if (!Number.isFinite(params.periodS) || params.periodS <= 0) {
    throw new RangeError(`periodS doit etre fini et > 0 (recu ${params.periodS}).`);
  }
  if (!Number.isFinite(params.waterDepthM) || params.waterDepthM <= 0) {
    throw new RangeError(`waterDepthM doit etre fini et > 0 (recu ${params.waterDepthM}).`);
  }
  if (!Number.isFinite(params.waveAngleDeg) || Math.abs(params.waveAngleDeg) >= 89.95) {
    throw new RangeError(`waveAngleDeg doit appartenir a (-89.95, 89.95) (recu ${params.waveAngleDeg}).`);
  }
  if (!Number.isFinite(params.kr) || params.kr < 0 || params.kr > 1) {
    throw new RangeError(`kr doit appartenir a [0, 1] (recu ${params.kr}).`);
  }

  const omega = (2 * Math.PI) / params.periodS;
  const k = solveDispersionWaveNumber(omega, params.waterDepthM);
  if (!k) {
    throw new RangeError("Echec de resolution de la relation de dispersion pour clapotis oblique.");
  }
  const theta = (params.waveAngleDeg * Math.PI) / 180;
  const comp: WaveComponent = {
    amplitude: 0.5 * params.waveHeightM,
    k,
    omega,
    theta,
    phase: 0,
    cx: Math.cos(theta),
    cy: Math.sin(theta),
  };
  const deltaR = params.reflectionPhaseRad ?? 0;
  const domain: BasinWaveDomain = {
    originX: 0,
    originZ: 0,
    basinLengthM: params.basinLengthM,
    kr: params.kr,
    waterDepthM: params.waterDepthM,
    reflectionPhaseRad: deltaR,
  };
  const kin = evaluateWorldWaveKinematics([comp], domain, basinX, basinY, timeSec, zFromSwlM);
  const envelopeAmplitudeM = evaluateTemporalEnvelope(
    [comp],
    basinX,
    basinY,
    params.basinLengthM,
    params.kr,
    deltaR,
  );
  return {
    ...kin,
    envelopeAmplitudeM,
  };
}

/**
 * Computes significant wave height `Hm0 = 4 * sqrt(sum(a_i^2 / 2))` of the discrete components.
 */
export function computeReconstitutedHm0(components: readonly WaveComponent[]): number {
  let variance = 0;
  for (let i = 0; i < components.length; i += 1) {
    variance += 0.5 * components[i].amplitude * components[i].amplitude;
  }
  return 4 * Math.sqrt(variance);
}

/**
 * Computes theoretical temporal wave amplitude envelope at basin `(xb, yb)`
 * (Parseval RMS amplitude `sqrt(sum |A_n|^2)` matching `ChampHoule::amplitude_temporelle`).
 */
export function evaluateTemporalEnvelope(
  components: readonly WaveComponent[],
  basinX: number,
  basinY: number,
  basinLengthM: number,
  kr: number,
  reflectionPhaseRad = 0,
): number {
  const r = Math.max(0, Math.min(1, Number.isFinite(kr) ? kr : 0));
  const deltaR = Number.isFinite(reflectionPhaseRad) ? reflectionPhaseRad : 0;
  let sumSq = 0;
  for (let i = 0; i < components.length; i += 1) {
    const c = components[i];
    const thInc = c.k * (basinX * c.cx + basinY * c.cy) + c.phase;
    let re = c.amplitude * Math.cos(thInc);
    let im = c.amplitude * Math.sin(thInc);
    if (r > 0) {
      const thRef =
        c.k * (-basinX * c.cx + basinY * c.cy) + 2 * c.k * basinLengthM * c.cx + deltaR + c.phase;
      re += c.amplitude * r * Math.cos(thRef);
      im += c.amplitude * r * Math.sin(thRef);
    }
    sumSq += re * re + im * im;
  }
  return Math.sqrt(sumSq);
}

export function resolveEffectiveKr(parois: WallType | undefined, kr?: number): number {
  if (parois === "Absorbantes") return 0;
  if (kr === undefined || !Number.isFinite(kr)) return parois === "Reflechissantes" ? 0.9 : 0;
  return Math.max(0, Math.min(1, kr));
}
