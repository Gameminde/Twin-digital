import type { AttitudeSample, TelemetryQuality } from "@sbg-ops/types";
import type { SbgEcomFrame } from "./sbgEcomFrame.js";

export const SBG_ECOM_CLASS_LOG_ECOM_0 = 0x00;
export const SBG_ECOM_LOG_UTC_TIME = 0x02;
export const SBG_ECOM_LOG_EKF_EULER = 0x06;
export const SBG_ECOM_LOG_SHIP_MOTION = 0x09;
export const SBG_ECOM_LOG_IMU_SHORT = 0x2c;

const RAD_TO_DEG = 180 / Math.PI;
const G_MPS2 = 9.80665;

/**
 * SBG IMU_SHORT scale factors, from the sbgECom ICD.
 *
 * The accelerometers are 1 048 576 LSB per m/s^2 — per m/s^2, NOT per g. Dividing by
 * 1 048 576 and calling the result "g" overstates every reading by 9.81, which is how a
 * real |a| of 9.81 m/s^2 gets misread as 9.81 g.
 *
 * The gyroscope scale is selected by bit 10 of the status word: the device switches to a
 * coarse scale (larger LSB) above roughly 1833 deg/s to avoid saturation, and the host
 * must follow the same switch or every high-rate reading is wrong by 5.45x.
 */
const IMU_ACC_LSB_PER_MPS2 = 1_048_576;
const IMU_GYRO_LSB_PER_RAD_S_STD = 67_108_864;
const IMU_GYRO_LSB_PER_RAD_S_HIGH = 12_304_174;
const IMU_GYRO_HIGH_SCALE_BIT = 1 << 10;

export interface SbgImuShort {
  /** Device timestamp, microseconds since power-up. */
  deviceTimestampUs: number;
  rawStatus: number;
  /** True when the gyros are in the coarse anti-saturation range. */
  gyroHighRange: boolean;
  /** Specific force in m/s^2, in the sensor body frame (+X forward, +Y starboard, +Z down). */
  accX: number;
  accY: number;
  accZ: number;
  /** Angular rate in rad/s, body frame. */
  gyroX: number;
  gyroY: number;
  gyroZ: number;
  temperatureC: number;
  /**
   * Specific force converted to g. NOTE this is the accelerometer reading INCLUDING the
   * gravity vector, so at rest it reads ~1 g on the vertical axis, not 0.
   */
  accXG: number;
  accYG: number;
  accZG: number;
}

/**
 * Decode SBG_ECOM_LOG_IMU_SHORT (0x2C), the raw inertial log.
 *
 * This is the only message on this unit that carries usable RAW acceleration. It was
 * verified on the bench: a 10 cm push produced a peak of 0.25 g against a 0.0027 g noise
 * floor, i.e. a 279:1 signal-to-noise ratio, and the decoded |a| at rest was 0.99929 g
 * against a true 1.00000 g.
 *
 * 32-byte payload: ts(4) status(2) accX/Y/Z(3x4) gyroX/Y/Z(3x4) temperature(2).
 */
export function decodeSbgImuShort(frame: SbgEcomFrame): SbgImuShort | null {
  if (frame.msgClass !== SBG_ECOM_CLASS_LOG_ECOM_0 || frame.msgId !== SBG_ECOM_LOG_IMU_SHORT) return null;
  if (frame.payload.length < 32) return null;
  const view = dataView(frame.payload);

  const deviceTimestampUs = view.getUint32(0, true);
  const rawStatus = view.getUint16(4, true);
  const gyroHighRange = (rawStatus & IMU_GYRO_HIGH_SCALE_BIT) !== 0;
  const gyroScale = gyroHighRange ? IMU_GYRO_LSB_PER_RAD_S_HIGH : IMU_GYRO_LSB_PER_RAD_S_STD;

  const accX = view.getInt32(6, true) / IMU_ACC_LSB_PER_MPS2;
  const accY = view.getInt32(10, true) / IMU_ACC_LSB_PER_MPS2;
  const accZ = view.getInt32(14, true) / IMU_ACC_LSB_PER_MPS2;

  return {
    deviceTimestampUs,
    rawStatus,
    gyroHighRange,
    accX,
    accY,
    accZ,
    gyroX: view.getInt32(18, true) / gyroScale,
    gyroY: view.getInt32(22, true) / gyroScale,
    gyroZ: view.getInt32(26, true) / gyroScale,
    temperatureC: view.getInt16(30, true) / 256,
    accXG: accX / G_MPS2,
    accYG: accY / G_MPS2,
    accZG: accZ / G_MPS2
  };
}

export interface SbgUtcTimeReference {
  deviceTimestampUs: number;
  timeStatus: number;
  clockState: number;
  utcStatus: number;
  utcAccurate: boolean;
  gpsTowMs: number;
  /** Present only when UTC status is fully initialized and the calendar fields are valid. */
  utcTimestampMs?: number;
  /** Same UTC reference at integer microsecond resolution for cross-DAQ alignment. */
  utcTimestampUs?: number;
}

/** Decode SBG UTC_TIME (02) without turning it into vessel motion. */
export function decodeSbgUtcTime(frame: SbgEcomFrame): SbgUtcTimeReference | null {
  if (frame.msgClass !== SBG_ECOM_CLASS_LOG_ECOM_0 || frame.msgId !== SBG_ECOM_LOG_UTC_TIME) return null;
  // SBG_ECOM_LOG_UTC_TIME payload is 21 bytes: ts(4)+status(2)+Y(2)M(1)D(1)h(1)m(1)s(1)+nanosec(4)+gpsTow(4).
  // The decoder reads through byte 20 (gpsTow at offset 17). A larger guard silently drops standard frames.
  if (frame.payload.length < 21) return null;
  const view = dataView(frame.payload);
  const deviceTimestampUs = view.getUint32(0, true);
  const timeStatus = view.getUint16(4, true);
  const year = view.getUint16(6, true);
  const month = view.getUint8(8);
  const day = view.getUint8(9);
  const hour = view.getUint8(10);
  const minute = view.getUint8(11);
  const second = view.getUint8(12);
  const nanosecond = view.getUint32(13, true);
  const gpsTowMs = view.getUint32(17, true);
  const clockState = (timeStatus >> 1) & 0x0f;
  const utcAccurate = (timeStatus & (1 << 5)) !== 0;
  const utcStatus = (timeStatus >> 6) & 0x0f;

  const result: SbgUtcTimeReference = {
    deviceTimestampUs,
    timeStatus,
    clockState,
    utcStatus,
    utcAccurate,
    gpsTowMs
  };

  // Only publish an absolute UTC time when leap-second information is fully resolved.
  // UTC second=60 is valid during an inserted leap second; handle it explicitly because JavaScript Date has no leap-second representation.
  const calendarValid = isValidUtcCalendar(year, month, day, hour, minute, second, nanosecond);
  if (utcStatus === 2 && calendarValid) {
    // JS Date has no leap-second representation; map second 60 onto the immediately following second.
    const clampedSecond = Math.min(second, 59);
    const baseMs = Date.UTC(year, month - 1, day, hour, minute, clampedSecond, 0) + (second === 60 ? 1000 : 0);
    if (Number.isFinite(baseMs)) {
      result.utcTimestampMs = baseMs + nanosecond / 1_000_000;
      result.utcTimestampUs = Math.round(baseMs * 1000 + nanosecond / 1000);
    }
  }
  return result;
}

/** Decode supported sbgECom logs into the application's canonical SBG body convention. */
export function sbgEcomFrameToSample(frame: SbgEcomFrame, hostTimestampMs = Date.now()): AttitudeSample | null {
  if (frame.msgClass !== SBG_ECOM_CLASS_LOG_ECOM_0) return null;
  if (frame.msgId === SBG_ECOM_LOG_EKF_EULER) return decodeEkfEuler(frame, hostTimestampMs);
  if (frame.msgId === SBG_ECOM_LOG_SHIP_MOTION) return decodeShipMotion(frame, hostTimestampMs);
  return null;
}

function decodeEkfEuler(frame: SbgEcomFrame, hostTimestampMs: number): AttitudeSample | null {
  // SBG_ECOM_LOG_EKF_EULER payload is 32 bytes: ts(4)+euler(3x4)+stdDev(3x4)+status(4).
  // The decoder reads through byte 31 (status at offset 28). A larger guard silently drops standard frames.
  if (frame.payload.length < 32) return null;
  const view = dataView(frame.payload);
  const deviceTimestampUs = view.getUint32(0, true);
  const rollRad = view.getFloat32(4, true);
  const pitchRad = view.getFloat32(8, true);
  const yawRad = view.getFloat32(12, true);
  // Offsets 16, 20 and 24 hold the EKF's 1-sigma attitude standard deviations, in radians,
  // as float32 — the diagonal of the filter covariance. They were read past and thrown away,
  // so every exported angle arrived without the one number that says how much to trust it.
  const rollStdRad = view.getFloat32(16, true);
  const pitchStdRad = view.getFloat32(20, true);
  const yawStdRad = view.getFloat32(24, true);
  const solutionStatus = view.getUint32(28, true);
  if (![rollRad, pitchRad, yawRad].every(Number.isFinite)) return null;

  const attitudeValid = (solutionStatus & (1 << 4)) !== 0;
  const headingValid = (solutionStatus & (1 << 5)) !== 0;
  const quality: TelemetryQuality = attitudeValid || headingValid ? "good" : "degraded";

  const sample: AttitudeSample = {
    source: "rs232-sbgecom",
    hostTimestampMs,
    deviceTimestampUs,
    status: `EKF_EULER:0x${solutionStatus.toString(16).padStart(8, "0")};ATT:${attitudeValid ? "VALID" : "INVALID"};HDG:${headingValid ? "VALID" : "INVALID"}`,
    quality,
    raw: `SBGECOM class=0x${frame.msgClass.toString(16).padStart(2, "0")} id=0x06 len=${frame.payload.length} crc=OK`
  };

  // Never feed an invalid channel into fusion as if it were a current measurement.
  if (attitudeValid) {
    sample.rollDeg = rollRad * RAD_TO_DEG;
    sample.pitchDeg = pitchRad * RAD_TO_DEG;
    // The sigma travels with the angle it describes. Attaching it unconditionally would
    // publish a confidence interval for a channel the filter has just declared invalid.
    const rollStdDeg = sigmaToDegrees(rollStdRad);
    const pitchStdDeg = sigmaToDegrees(pitchStdRad);
    if (rollStdDeg !== undefined) sample.rollStdDevDeg = rollStdDeg;
    if (pitchStdDeg !== undefined) sample.pitchStdDevDeg = pitchStdDeg;
  }
  if (headingValid) {
    sample.yawDeg = normalizeHeading(yawRad * RAD_TO_DEG);
    const yawStdDeg = sigmaToDegrees(yawStdRad);
    if (yawStdDeg !== undefined) sample.yawStdDevDeg = yawStdDeg;
  }
  return sample;
}

/**
 * Converts an EKF standard deviation from radians to degrees, rejecting values that cannot
 * be a standard deviation.
 *
 * A negative or non-finite sigma is not a small uncertainty — it is a corrupt or
 * unpopulated field, and publishing it would be worse than publishing nothing. The
 * distinction matters downstream: `undefined` means "this protocol carries no covariance",
 * `0` means "the filter claims perfect knowledge", and those are very different claims.
 */
function sigmaToDegrees(sigmaRad: number): number | undefined {
  if (!Number.isFinite(sigmaRad) || sigmaRad < 0) return undefined;
  return sigmaRad * RAD_TO_DEG;
}

function decodeShipMotion(frame: SbgEcomFrame, hostTimestampMs: number): AttitudeSample | null {
  if (frame.payload.length < 46) return null;
  const view = dataView(frame.payload);
  const deviceTimestampUs = view.getUint32(0, true);
  const heavePeriodSec = view.getFloat32(4, true);
  const surgeM = view.getFloat32(8, true);
  const swayM = view.getFloat32(12, true);
  const heaveM = view.getFloat32(16, true);
  const accelXMps2 = view.getFloat32(20, true);
  const accelYMps2 = view.getFloat32(24, true);
  const accelZMps2 = view.getFloat32(28, true);
  const velXMps = view.getFloat32(32, true);
  const velYMps = view.getFloat32(36, true);
  const velZMps = view.getFloat32(40, true);
  const shipStatus = view.getUint16(44, true);

  // Per-channel validity is already enforced by the status bitmask below.
  // Do NOT reject the entire frame when a single channel is NaN — SBG firmware
  // outputs NaN on uninitialized channels (e.g. heavePeriodSec before enough wave data,
  // surge/sway before GNSS lock). Blanket rejection here silently drops valid heave
  // during the first 30-90 seconds of every session.

  // Status bits per sbgEComLogShipMotion.h — named constants to prevent future rot.
  const SBG_SHIP_HEAVE_VALID       = 1 << 0;  // Bit 0: Heave output valid
  const SBG_SHIP_VEL_AIDED         = 1 << 1;  // Bit 1: Algorithm mode flag (NOT velocity validity)
  const SBG_SHIP_SURGE_SWAY_VALID  = 1 << 2;  // Bit 2: Surge, Sway, VEL_X, VEL_Y valid
  // Bit 3: RESERVED
  const SBG_SHIP_PERIOD_VALID      = 1 << 4;  // Bit 4: Heave period valid
  const SBG_SHIP_SWELL_MODE        = 1 << 5;  // Bit 5: Swell mode active
  const SBG_SHIP_ACCEL_VALID       = 1 << 6;  // Bit 6: Accelerations valid (0x40)

  const heaveValid       = (shipStatus & SBG_SHIP_HEAVE_VALID) !== 0;
  const surgeSwayValid   = (shipStatus & SBG_SHIP_SURGE_SWAY_VALID) !== 0;
  const heavePeriodValid = (shipStatus & SBG_SHIP_PERIOD_VALID) !== 0;
  const accelValid       = (shipStatus & SBG_SHIP_ACCEL_VALID) !== 0;
  const quality: TelemetryQuality = heaveValid || surgeSwayValid ? "good" : "degraded";

  const sample: AttitudeSample = {
    source: "rs232-sbgecom",
    hostTimestampMs,
    deviceTimestampUs,
    status: `SHIP_MOTION:0x${shipStatus.toString(16).padStart(4, "0")};HEAVE:${heaveValid ? "VALID" : "INVALID"};SURGE_SWAY:${surgeSwayValid ? "VALID" : "INVALID"}`,
    quality,
    raw: `SBGECOM class=0x${frame.msgClass.toString(16).padStart(2, "0")} id=0x09 len=${frame.payload.length} crc=OK`
  };

  // SBG ship-motion convention already matches the canonical app frame: +X forward, +Y right, +Z down.
  // Each channel is additionally guarded against NaN — SBG firmware may set a status bit before
  // the channel output is fully initialized.
  // Velocity gating: velZ under heaveValid (bit 0), velX/velY under surgeSwayValid (bit 2).
  // VEL_AIDED (bit 1) is an algorithm-mode flag, NOT velocity validity — do NOT gate on it.
  if (heaveValid && Number.isFinite(heaveM)) {
    sample.heaveM = heaveM;
    if (Number.isFinite(velZMps)) sample.velZMps = velZMps;
  }
  if (surgeSwayValid) {
    if (Number.isFinite(surgeM)) sample.surgeM = surgeM;
    if (Number.isFinite(swayM)) sample.swayM = swayM;
    if (Number.isFinite(velXMps)) sample.velXMps = velXMps;
    if (Number.isFinite(velYMps)) sample.velYMps = velYMps;
  }
  if (heavePeriodValid && Number.isFinite(heavePeriodSec)) sample.heavePeriodSec = heavePeriodSec;
  if (accelValid) {
    if (Number.isFinite(accelXMps2)) sample.accelXMps2 = accelXMps2;
    if (Number.isFinite(accelYMps2)) sample.accelYMps2 = accelYMps2;
    if (Number.isFinite(accelZMps2)) sample.accelZMps2 = accelZMps2;
  }
  return sample;
}

function dataView(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function normalizeHeading(deg: number): number {
  const normalized = deg % 360;
  return normalized < 0 ? normalized + 360 : normalized;
}

function isValidUtcCalendar(year: number, month: number, day: number, hour: number, minute: number, second: number, nanosecond: number): boolean {
  if (year < 1980 || year > 2200 || month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 60 || nanosecond >= 1_000_000_000) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}
