import { describe, expect, it } from "vitest";
import { parseTss1Line, tss1ToAttitudeSample } from "../src/tss1";
import * as fs from "node:fs";
import * as path from "node:path";

describe("parseTss1Line", () => {
  it("decodes observed Ekinox TSS1 line including acceleration fields", () => {
    const result = parseTss1Line(":00FFF0  0000U 0013 -0035");
    expect(result).toEqual({
      protocol: "tss1",
      status: "U",
      swayAccelLeftMps2: 0,
      verticalAccelDownMps2: -0.01,
      heaveM: 0,
      rollDeg: 0.13,
      pitchDeg: -0.35,
      raw: ":00FFF0  0000U 0013 -0035"
    });
  });

  it("decodes the official SBG example and acceleration resolutions", () => {
    const result = parseTss1Line(":1A4770 -0016H 0429 -0680");
    expect(result).not.toBeNull();
    expect(result?.swayAccelLeftMps2).toBeCloseTo(0.9971, 6);
    expect(result?.verticalAccelDownMps2).toBeCloseTo(11.43, 6);
    expect(result?.heaveM).toBe(-0.16);
    expect(result?.rollDeg).toBe(4.29);
    expect(result?.pitchDeg).toBe(-6.8);
    expect(result?.status).toBe("H");
  });

  it("decodes non-zero heave values", () => {
    const result = parseTss1Line(":00FFF3  0002U 0015 -0037");
    expect(result?.heaveM).toBe(0.02);
    expect(result?.rollDeg).toBe(0.15);
    expect(result?.pitchDeg).toBe(-0.37);
    expect(result?.verticalAccelDownMps2).toBeCloseTo(-0.008125, 9);
  });

  it("decodes negative heave and negative roll", () => {
    const result = parseTss1Line(":00FFF4 -0025u -0120 -0036");
    expect(result?.status).toBe("u");
    expect(result?.heaveM).toBe(-0.25);
    expect(result?.rollDeg).toBe(-1.2);
    expect(result?.pitchDeg).toBe(-0.36);
  });

  it("decodes negative roll when minus sign is attached directly to status flag", () => {
    const result = parseTss1Line(":00FFF0  0000U-0013 -0035");
    expect(result).not.toBeNull();
    expect(result?.rollDeg).toBe(-0.13);
    expect(result?.pitchDeg).toBe(-0.35);
    expect(result?.status).toBe("U");
  });

  it("decodes negative roll and pitch when delimiter spaces are omitted", () => {
    const result = parseTss1Line(":00FFF0 0000U-0013-0035");
    expect(result).not.toBeNull();
    expect(result?.rollDeg).toBe(-0.13);
    expect(result?.pitchDeg).toBe(-0.35);
  });

  it("accepts the documented roll/pitch limits and rejects values outside ±99.99°", () => {
    expect(parseTss1Line(":00FFF0 0000U -0001 -0035")?.rollDeg).toBe(-0.01);
    expect(parseTss1Line(":00FFF0 0000U -1542 -0035")?.rollDeg).toBe(-15.42);
    expect(parseTss1Line(":00FFF0 0000U -4500 -0035")?.rollDeg).toBe(-45);
    expect(parseTss1Line(":00FFF0 0000U -9999  9999")?.rollDeg).toBe(-99.99);
    expect(parseTss1Line(":00FFF0 0000U -9999  9999")?.pitchDeg).toBe(99.99);
    expect(parseTss1Line(":00FFF0 0000U -10000 -0035")).toBeNull();
    expect(parseTss1Line(":00FFF0 0000U 0013 10000")).toBeNull();
    expect(parseTss1Line(":00FFF0 0000U -17999 -0035")).toBeNull();
  });

  it("accepts a space between the mandatory XX and AAAA acceleration fields", () => {
    const result = parseTss1Line(":00 FFF0  0000U 0013 -0035");
    expect(result).not.toBeNull();
    expect(result?.verticalAccelDownMps2).toBe(-0.01);
    expect(result?.rollDeg).toBe(0.13);
  });

  it("rejects arbitrary or malformed acceleration headers instead of treating them as TSS1", () => {
    expect(parseTss1Line(":garbage 0000U 0000 0000")).toBeNull();
    expect(parseTss1Line(":ZZFFFF 0000U 0000 0000")).toBeNull();
    expect(parseTss1Line(":00ZZZZ 0000U 0000 0000")).toBeNull();
    expect(parseTss1Line(":0FFF0 0000U 0000 0000")).toBeNull();
    expect(parseTss1Line(":00000 0000U 0000 0000")).toBeNull();
  });

  it("rejects undocumented status flags", () => {
    expect(parseTss1Line(":00FFF0 0000X 0000 0000")).toBeNull();
    expect(parseTss1Line(":00FFF0 00000 0000 0000")).toBeNull();
  });

  it("rejects extra, missing, non-numeric, or malformed motion fields", () => {
    expect(parseTss1Line(":00FFF0 NaN_U 0013 -0035")).toBeNull();
    expect(parseTss1Line(":00FFF0 0000U Inf -0035")).toBeNull();
    expect(parseTss1Line(":00FFF0 0000U 0013")).toBeNull();
    expect(parseTss1Line(":00FFF0 0000U 0013 -0035 EXTRA")).toBeNull();
    expect(parseTss1Line(":00FFF0 000U 0013 -0035")).toBeNull();
    expect(parseTss1Line(":00FFF0 0000U 013 -0035")).toBeNull();
  });

  it("rejects binary, empty, and unrelated NMEA data", () => {
    expect(parseTss1Line("")).toBeNull();
    expect(parseTss1Line("\u0000\u0001\u0002")).toBeNull();
    expect(parseTss1Line("$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47")).toBeNull();
  });

  it("decodes all lines in the real sample fixture", () => {
    const fixturePath = path.join(__dirname, "../fixtures/tss1-sample.txt");
    const content = fs.readFileSync(fixturePath, "utf-8");
    const lines = content.split(/\r?\n/).filter(Boolean);
    expect(lines.length).toBeGreaterThanOrEqual(5);

    for (const line of lines) {
      const sample = parseTss1Line(line);
      expect(sample).not.toBeNull();
      expect(sample?.protocol).toBe("tss1");
      expect(typeof sample?.rollDeg).toBe("number");
      expect(typeof sample?.pitchDeg).toBe("number");
      expect(typeof sample?.heaveM).toBe("number");
      expect(typeof sample?.swayAccelLeftMps2).toBe("number");
      expect(typeof sample?.verticalAccelDownMps2).toBe("number");
    }
  });
  it("sign-extends the 8-bit sway acceleration field like the 16-bit vertical field", () => {
    // Regression: 0x80..0xFF was read as a large positive magnitude instead of a negative one,
    // so a small to-RIGHT sway acceleration decoded as a physically impossible +9.78 m/s^2 to-LEFT.
    expect(parseTss1Line(":FF0000  0000U 0013 -0035")?.swayAccelLeftMps2).toBeCloseTo(-0.03835, 9);
    expect(parseTss1Line(":800000  0000U 0013 -0035")?.swayAccelLeftMps2).toBeCloseTo(-4.9088, 9);
    // 0x7F is the largest positive value in the field and must remain positive.
    expect(parseTss1Line(":7F0000  0000U 0013 -0035")?.swayAccelLeftMps2).toBeCloseTo(4.87045, 9);
    expect(parseTss1Line(":000000  0000U 0013 -0035")?.swayAccelLeftMps2).toBe(0);
  });
});

describe("tss1ToAttitudeSample", () => {
  it("normalizes TSS1 into canonical SBG axes and classifies stable U as good", () => {
    const sample = tss1ToAttitudeSample(":1A4770 -0016H 0429 -0680", 1700000000000);
    expect(sample).not.toBeNull();
    expect(sample?.source).toBe("rs232-tss1");
    expect(sample?.hostTimestampMs).toBe(1700000000000);
    expect(sample?.rollDeg).toBe(4.29);
    expect(sample?.pitchDeg).toBe(-6.8);
    expect(sample?.heaveM).toBe(0.16); // wire -UP -> canonical +DOWN
    expect(sample?.accelYMps2).toBeCloseTo(-0.9971, 6); // wire +LEFT -> canonical -Y
    expect(sample?.accelZMps2).toBeCloseTo(11.43, 6); // already +DOWN
    expect(sample?.status).toBe("H");
    expect(sample?.quality).toBe("good");
  });

  it("classifies lowercase unstable states as degraded", () => {
    const sample = tss1ToAttitudeSample(":00FFF4 -0025u -0120 -0036", 1700000000000);
    expect(sample?.status).toBe("u");
    expect(sample?.quality).toBe("degraded");
  });

  it("classifies all documented uppercase aided states as stable and lowercase states as degraded", () => {
    for (const flag of ["U", "G", "H", "F"]) {
      expect(tss1ToAttitudeSample(`:00FFF0 0000${flag} 0000 0000`, 1)?.quality).toBe("good");
    }
    for (const flag of ["u", "g", "h", "f"]) {
      expect(tss1ToAttitudeSample(`:00FFF0 0000${flag} 0000 0000`, 1)?.quality).toBe("degraded");
    }
  });

  it("converts TSS1-native +UP heave to canonical SBG +DOWN without negative zero", () => {
    expect(tss1ToAttitudeSample(":00FFF0 0020U 0000 0000", 1)?.heaveM).toBe(-0.2);
    expect(tss1ToAttitudeSample(":00FFF0 -0020U 0000 0000", 1)?.heaveM).toBe(0.2);
    expect(Object.is(tss1ToAttitudeSample(":00FFF0 0000U 0000 0000", 1)?.heaveM, -0)).toBe(false);
  });

  it("returns null for invalid or corrupted lines", () => {
    expect(tss1ToAttitudeSample("invalid line")).toBeNull();
    expect(tss1ToAttitudeSample(":garbage 0000U 0000 0000")).toBeNull();
    expect(tss1ToAttitudeSample(":00FFF0 0000U -17999 -0035")).toBeNull();
  });

  it("maps negative TSS1 sway acceleration to positive canonical +Y (starboard)", () => {
    // Wire +LEFT inverts to canonical +STARBOARD, so a negative wire value becomes positive.
    expect(tss1ToAttitudeSample(":FF0000 0000U 0000 0000", 1)?.accelYMps2).toBeCloseTo(0.03835, 9);
  });
});
