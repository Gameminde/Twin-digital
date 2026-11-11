import { describe, it, expect } from "vitest";
import { formatDeg, formatMeters, formatBaud, formatTimestamp, formatUtcMicroseconds, convertDistance, formatDistance } from "./units.js";

describe("units formatting utilities", () => {
  describe("formatDeg", () => {
    it("formats positive degrees with plus sign and default 2 decimals", () => {
      expect(formatDeg(12.3456)).toBe("+12.35°");
      expect(formatDeg(0.1)).toBe("+0.10°");
    });

    it("formats negative degrees with minus sign", () => {
      expect(formatDeg(-5.6789)).toBe("-5.68°");
      expect(formatDeg(-0.5)).toBe("-0.50°");
    });

    it("formats zero with positive sign", () => {
      expect(formatDeg(0)).toBe("+0.00°");
    });

    it("supports custom decimal precision", () => {
      expect(formatDeg(12.3456, 1)).toBe("+12.3°");
      expect(formatDeg(12.3456, 4)).toBe("+12.3456°");
      expect(formatDeg(-7.89, 0)).toBe("-8°");
    });

    it("returns placeholder for undefined, null, or NaN", () => {
      expect(formatDeg(undefined)).toBe("--");
      expect(formatDeg(null as unknown as number)).toBe("--");
      expect(formatDeg(NaN)).toBe("--");
    });
  });

  describe("formatMeters", () => {
    it("formats positive heave displacement with plus sign and 'm' unit", () => {
      expect(formatMeters(1.234)).toBe("+1.23 m");
      expect(formatMeters(0.05)).toBe("+0.05 m");
    });

    it("formats negative heave displacement", () => {
      expect(formatMeters(-0.75)).toBe("-0.75 m");
    });

    it("formats zero meters", () => {
      expect(formatMeters(0)).toBe("+0.00 m");
    });

    it("supports custom decimal precision", () => {
      expect(formatMeters(1.2346, 3)).toBe("+1.235 m");
      expect(formatMeters(1.5, 3)).toBe("+1.500 m");
      expect(formatMeters(1.6, 0)).toBe("+2 m");
    });

    it("returns placeholder for undefined, null, or NaN", () => {
      expect(formatMeters(undefined)).toBe("--");
      expect(formatMeters(null as unknown as number)).toBe("--");
      expect(formatMeters(NaN)).toBe("--");
    });
  });

  describe("distance unit conversion", () => {
    it("converts metres to centimetres exactly", () => {
      expect(convertDistance(0.087, "cm")).toBeCloseTo(8.7, 10);
      expect(convertDistance(0.087, "m")).toBe(0.087);
    });

    it("keeps the PHYSICAL resolution constant when switching units", () => {
      // The channel declares 3 decimals of metres = 1 mm. A centimetre is 100x a metre,
      // so the same 1 mm is 1 decimal of cm — two fewer decimals, not one. Three
      // decimals of cm would advertise 0.1 mm, finer than the float32 wire value carries.
      expect(formatDistance(0.087, "m", 3)).toBe("+0.087 m");
      expect(formatDistance(0.087, "cm", 3)).toBe("+8.7 cm");
      // Both resolve 1 mm.
      expect(formatDistance(0.0004, "m", 3)).toBe("+0.000 m");
      expect(formatDistance(0.0004, "cm", 3)).toBe("+0.0 cm");
    });

    it("preserves the sign", () => {
      expect(formatDistance(-0.05, "cm", 3)).toBe("-5.0 cm");
      expect(formatDistance(0, "cm", 3)).toBe("+0.0 cm");
    });

    it("reports a non-finite value as absent rather than as NaN", () => {
      expect(formatDistance(Number.NaN, "cm")).toBe("--");
      expect(formatDistance(Number.POSITIVE_INFINITY, "m")).toBe("--");
    });
  });

  describe("formatBaud", () => {
    it("formats standard baud rates with bps suffix and locale formatting", () => {
      expect(formatBaud(115200)).toBe(`${(115200).toLocaleString()} bps`);
      expect(formatBaud(9600)).toBe(`${(9600).toLocaleString()} bps`);
      expect(formatBaud(921600)).toBe(`${(921600).toLocaleString()} bps`);
    });

    it("returns placeholder for undefined, null, or NaN", () => {
      expect(formatBaud(undefined)).toBe("--");
      expect(formatBaud(null as unknown as number)).toBe("--");
      expect(formatBaud(NaN)).toBe("--");
    });
  });

  describe("formatTimestamp", () => {
    it("formats epoch millisecond timestamp to HH:MM:SS.mmm", () => {
      // Create a known date
      const timestamp = new Date("2026-08-14T14:30:15.123Z").getTime();
      const result = formatTimestamp(timestamp);
      expect(result).toMatch(/^\d{2}:\d{2}:\d{2}\.123$/);
    });

    it("zero-pads milliseconds", () => {
      const d = new Date(2026, 7, 14, 10, 20, 30, 7);
      const result = formatTimestamp(d.getTime());
      expect(result).toMatch(/\.007$/);
    });

    it("returns placeholder for invalid, zero, negative or non-numeric timestamps", () => {
      expect(formatTimestamp(undefined)).toBe("--");
      expect(formatTimestamp(null as unknown as number)).toBe("--");
      expect(formatTimestamp(NaN)).toBe("--");
      expect(formatTimestamp(0)).toBe("--");
      expect(formatTimestamp(-1000)).toBe("--");
    });
  });
  it("formats scientific UTC at integer microsecond resolution", () => {
    expect(formatUtcMicroseconds(1_787_040_615_123_456)).toBe("2026-08-18T08:10:15.123456 UTC");
    expect(formatUtcMicroseconds(undefined)).toBe("--");
  });

});
