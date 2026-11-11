import type { AttitudeSample, PashrVariant, TelemetryQuality } from "@sbg-ops/types";

export interface NmeaParseOptions {
  /**
   * SBG PASHR: heave positive DOWN.
   * WASSP-compatible PASHR: same sentence identifier/shape, but heave positive UP.
   * Because the wire sentence is ambiguous, this must come from device configuration.
   */
  pashrVariant?: PashrVariant;
}

/** Basic NMEA 0183 checksum verifier. */
export function verifyNmeaChecksum(sentence: string): boolean {
  if (!sentence.startsWith("$")) return false;
  const starIndex = sentence.indexOf("*");
  if (starIndex === -1 || starIndex > sentence.length - 3) return false;

  const checksumText = sentence.slice(starIndex + 1, starIndex + 3);
  if (!/^[0-9A-Fa-f]{2}$/.test(checksumText)) return false;
  const expectedChecksum = Number.parseInt(checksumText, 16);

  const content = sentence.slice(1, starIndex);
  let calcChecksum = 0;
  for (let i = 0; i < content.length; i++) {
    calcChecksum ^= content.charCodeAt(i);
  }

  return calcChecksum === expectedChecksum;
}

function validRollPitch(rollDeg: number, pitchDeg: number): boolean {
  return Number.isFinite(rollDeg) && Number.isFinite(pitchDeg) && rollDeg >= -180 && rollDeg <= 180 && pitchDeg >= -90 && pitchDeg <= 90;
}

function validHeading(yawDeg: number | undefined): boolean {
  return yawDeg === undefined || (Number.isFinite(yawDeg) && yawDeg >= 0 && yawDeg <= 360);
}

function pashrQuality(imuStatus: string): TelemetryQuality {
  // SBG documentation: 0 = IMU working correctly, 1 = IMU sensor error.
  if (imuStatus === "0") return "good";
  if (imuStatus === "1") return "degraded";
  return "unknown";
}

/**
 * Parse supported NMEA attitude/heading sentences and normalize them to the canonical
 * SBG vessel frame. Canonical heave is positive DOWN.
 */
export function parseNmeaAttitude(
  sentence: string,
  hostTimestampMs = Date.now(),
  options: NmeaParseOptions = {}
): AttitudeSample | null {
  const trimmed = sentence.trim();
  if (!trimmed.startsWith("$") || !verifyNmeaChecksum(trimmed)) return null;

  const starIndex = trimmed.indexOf("*");
  const content = trimmed.slice(0, starIndex);
  const parts = content.split(",");
  const sentenceType = parts[0].toUpperCase();

  // $PRDID,pitch,roll,heading*CS
  if (sentenceType === "$PRDID") {
    if (parts.length < 3) return null;
    const pitchDeg = Number.parseFloat(parts[1]);
    const rollDeg = Number.parseFloat(parts[2]);
    const yawDeg = parts.length >= 4 && parts[3] !== "" ? Number.parseFloat(parts[3]) : undefined;

    if (!validRollPitch(rollDeg, pitchDeg) || !validHeading(yawDeg)) return null;

    return {
      source: "rs232-nmea",
      hostTimestampMs,
      rollDeg,
      pitchDeg,
      yawDeg,
      quality: "good",
      raw: trimmed
    };
  }

  // $PASHR,hhmmss.sss,heading,T,roll,pitch,heave,rollStd,pitchStd,headingStd,posStatus,imuStatus*CS
  if (sentenceType === "$PASHR") {
    if (parts.length < 6) return null;

    const yawDeg = parts[2] !== "" ? Number.parseFloat(parts[2]) : undefined;
    const rollDeg = Number.parseFloat(parts[4]);
    const pitchDeg = Number.parseFloat(parts[5]);
    const nativeHeaveM = parts.length > 6 && parts[6] !== "" ? Number.parseFloat(parts[6]) : undefined;

    if (!validRollPitch(rollDeg, pitchDeg) || !validHeading(yawDeg)) return null;
    if (nativeHeaveM !== undefined && (!Number.isFinite(nativeHeaveM) || nativeHeaveM < -100 || nativeHeaveM > 100)) return null;

    const imuStatus = parts.length >= 12 ? parts[11]?.trim() ?? "" : "";
    const quality = pashrQuality(imuStatus);
    const variant = options.pashrVariant ?? "sbg";

    const sample: AttitudeSample = {
      source: "rs232-nmea",
      hostTimestampMs,
      rollDeg,
      pitchDeg,
      yawDeg,
      status: imuStatus ? `IMU:${imuStatus};PASHR:${variant.toUpperCase()}` : `PASHR:${variant.toUpperCase()}`,
      quality,
      raw: trimmed
    };

    if (nativeHeaveM !== undefined) {
      // SBG PASHR is already +DOWN. WASSP-compatible PASHR is +UP and must be inverted.
      sample.heaveM = variant === "wassp" ? -nativeHeaveM : nativeHeaveM;
    }

    return sample;
  }

  // $HEHDT,heading,T*CS or $GPHDT,heading,T*CS
  if (sentenceType.endsWith("HDT")) {
    if (parts.length < 2) return null;
    const yawDeg = Number.parseFloat(parts[1]);
    if (!validHeading(yawDeg)) return null;

    return {
      source: "rs232-nmea",
      hostTimestampMs,
      yawDeg,
      quality: "good",
      raw: trimmed
    };
  }

  return null;
}
