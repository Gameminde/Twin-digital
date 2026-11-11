import { describe, expect, it } from "vitest";
import { parseNmeaAttitude, verifyNmeaChecksum } from "../src/nmea";

function computeChecksum(content: string): string {
  let c = 0;
  for (let i = 0; i < content.length; i++) {
    c ^= content.charCodeAt(i);
  }
  return c.toString(16).toUpperCase().padStart(2, "0");
}

describe("verifyNmeaChecksum", () => {
  it("verifies valid NMEA sentences with matching checksums", () => {
    const body1 = "PRDID,-0.35,0.13,12.5";
    const cs1 = computeChecksum(body1);
    expect(verifyNmeaChecksum(`$${body1}*${cs1}`)).toBe(true);

    const body2 = "PASHR,123456.78,123.45,T,1.23,-0.45,0.02,0.05,0.05,0.10,1,1";
    const cs2 = computeChecksum(body2);
    expect(verifyNmeaChecksum(`$${body2}*${cs2}`)).toBe(true);

    const body3 = "HEHDT,180.50,T";
    const cs3 = computeChecksum(body3);
    expect(verifyNmeaChecksum(`$${body3}*${cs3}`)).toBe(true);
  });

  it("rejects corrupted or mismatched checksums", () => {
    expect(verifyNmeaChecksum("$PRDID,-0.35,0.13,12.5*00")).toBe(false);
    expect(verifyNmeaChecksum("$PRDID,-0.35,0.13,12.5*FF")).toBe(false);
  });

  it("rejects sentences without proper start delimiter or asterisk", () => {
    expect(verifyNmeaChecksum("PRDID,-0.35,0.13,12.5*56")).toBe(false);
    expect(verifyNmeaChecksum("$PRDID,-0.35,0.13,12.5")).toBe(false);
    expect(verifyNmeaChecksum("")).toBe(false);
    expect(verifyNmeaChecksum("$*00")).toBe(true); // empty body XOR = 00
    expect(verifyNmeaChecksum("$PRDID*ZZ")).toBe(false); // non-hex
  });
});

describe("parseNmeaAttitude", () => {
  it("parses valid $PRDID sentence with correct pitch, roll, yaw and rs232-nmea source", () => {
    const body = "PRDID,-0.35,0.13,12.5";
    const sentence = `$${body}*${computeChecksum(body)}`;
    const sample = parseNmeaAttitude(sentence, 1700000001000);

    expect(sample).not.toBeNull();
    expect(sample).toEqual({
      source: "rs232-nmea",
      hostTimestampMs: 1700000001000,
      rollDeg: 0.13,
      pitchDeg: -0.35,
      yawDeg: 12.5,
      quality: "good",
      raw: sentence
    });
  });

  it("parses valid $PASHR sentence with heading, roll, pitch, and heave", () => {
    const body = "PASHR,123456.78,123.45,T,1.23,-0.45,0.02,0.05,0.05,0.10,1,1";
    const sentence = `$${body}*${computeChecksum(body)}`;
    const sample = parseNmeaAttitude(sentence, 1700000002000);

    expect(sample).not.toBeNull();
    expect(sample).toEqual({
      source: "rs232-nmea",
      hostTimestampMs: 1700000002000,
      rollDeg: 1.23,
      pitchDeg: -0.45,
      yawDeg: 123.45,
      heaveM: 0.02,
      status: "IMU:1;PASHR:SBG",
      quality: "degraded",
      raw: sentence
    });
  });


  it("treats PASHR imuStatus=0 as healthy", () => {
    const body = "PASHR,123456.78,123.45,T,1.23,-0.45,0.02,0.05,0.05,0.10,1,0";
    const sentence = `$${body}*${computeChecksum(body)}`;
    const sample = parseNmeaAttitude(sentence, 1700000002000);
    expect(sample?.quality).toBe("good");
    expect(sample?.status).toBe("IMU:0;PASHR:SBG");
  });

  it("normalizes the WASSP PASHR +UP heave variant into canonical +DOWN", () => {
    const body = "PASHR,123456.78,123.45,T,1.23,-0.45,0.20,0.05,0.05,0.10,1,0";
    const sentence = `$${body}*${computeChecksum(body)}`;
    expect(parseNmeaAttitude(sentence, 1, { pashrVariant: "sbg" })?.heaveM).toBe(0.2);
    expect(parseNmeaAttitude(sentence, 1, { pashrVariant: "wassp" })?.heaveM).toBe(-0.2);
  });

  it("parses valid $HEHDT heading sentence", () => {
    const body = "HEHDT,245.80,T";
    const sentence = `$${body}*${computeChecksum(body)}`;
    const sample = parseNmeaAttitude(sentence, 1700000003000);

    expect(sample).not.toBeNull();
    expect(sample).toEqual({
      source: "rs232-nmea",
      hostTimestampMs: 1700000003000,
      yawDeg: 245.8,
      quality: "good",
      raw: sentence
    });
  });

  it("rejects corrupted NMEA sentences due to checksum failure", () => {
    // Corrupted data with wrong checksum
    expect(parseNmeaAttitude("$PRDID,-0.35,0.13,12.5*00")).toBeNull();
    expect(parseNmeaAttitude("$PASHR,123456.78,123.45,T,1.23,-0.45,0.02*99")).toBeNull();
  });

  it("rejects out-of-bounds roll, pitch, or heave values", () => {
    // Out-of-bounds roll (> 180)
    const bodyRoll = "PRDID,0.0,195.0,0.0";
    expect(parseNmeaAttitude(`$${bodyRoll}*${computeChecksum(bodyRoll)}`)).toBeNull();

    // Out-of-bounds pitch (> 90)
    const bodyPitch = "PRDID,95.0,0.0,0.0";
    expect(parseNmeaAttitude(`$${bodyPitch}*${computeChecksum(bodyPitch)}`)).toBeNull();

    // Out-of-bounds heave in PASHR (> 100)
    const bodyHeave = "PASHR,123456.78,0.0,T,0.0,0.0,150.0";
    expect(parseNmeaAttitude(`$${bodyHeave}*${computeChecksum(bodyHeave)}`)).toBeNull();
  });

  it("rejects non-numeric NaN / Infinity values", () => {
    const bodyNaN = "PRDID,NaN,0.0,0.0";
    expect(parseNmeaAttitude(`$${bodyNaN}*${computeChecksum(bodyNaN)}`)).toBeNull();

    const bodyInf = "PRDID,0.0,Infinity,0.0";
    expect(parseNmeaAttitude(`$${bodyInf}*${computeChecksum(bodyInf)}`)).toBeNull();
  });

  it("rejects garbage, TSS1, or empty input", () => {
    expect(parseNmeaAttitude("")).toBeNull();
    expect(parseNmeaAttitude(":00FFF0  0000U 0013 -0035")).toBeNull();
    expect(parseNmeaAttitude("not a nmea string")).toBeNull();
  });
});
