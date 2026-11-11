import { describe, expect, it } from "vitest";
import type { AttitudeSample } from "@sbg-ops/types";
import { sampleClockMs, sampleFamilyKey } from "./scientificTime.js";

function sample(overrides: Partial<AttitudeSample> = {}): AttitudeSample {
  return {
    source: "rs232-tss1",
    hostTimestampMs: 10_000,
    quality: "good",
    raw: ":000000 0000U 0000 0000",
    ...overrides
  };
}

describe("scientific time selection", () => {
  it("prefers absolute scientific UTC microseconds over every transport clock", () => {
    const s = sample({ scientificTimestampUs: 1_786_998_000_123_456, deviceTimestampExtendedUs: 5_000_000, hostMonotonicMs: 1234 });
    expect(sampleClockMs(s)).toBe(1_786_998_000_123.456);
  });

  it("falls back to the unwrapped SBG device clock when absolute UTC is unavailable", () => {
    expect(sampleClockMs(sample({ deviceTimestampExtendedUs: 5_025_000, hostMonotonicMs: 1234 }))).toBe(5025);
  });

  it("uses host monotonic receive time before wall-clock receive time for coarse ASCII transport", () => {
    expect(sampleClockMs(sample({ hostMonotonicMs: 4321.25 }))).toBe(4321.25);
    expect(sampleClockMs(sample())).toBe(10_000);
  });

  it("keeps independent sbgECom log families separate for rate calculations", () => {
    const ekf = sample({ source: "rs232-sbgecom", status: "EKF_EULER:0x00000030" });
    const ship = sample({ source: "rs232-sbgecom", status: "SHIP_MOTION:0x0001" });
    expect(sampleFamilyKey(ekf)).toBe("rs232-sbgecom:EKF_EULER");
    expect(sampleFamilyKey(ship)).toBe("rs232-sbgecom:SHIP_MOTION");
    expect(sampleFamilyKey(sample())).toBe("rs232-tss1");
  });
});
