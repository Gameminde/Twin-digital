import { describe, expect, it } from "vitest";
import { buildRecordingPreflight } from "../src/telemetry/recordingPreflight";

describe("recording preflight", () => {
  const base = {
    nowMs: 10_000,
    serialOpen: true,
    serialPort: "COM4",
    protocol: "sbgecom" as const,
    latestSampleTimestampMs: 9_950,
    timingQuality: "precise" as const,
    staleAfterMs: 1500,
    storageWritable: true,
    storageRoot: "D:\\SBG\\sessions",
    blockingPhysicalIssueCount: 0
  };

  it("is ready when link, data, storage and setup are valid", () => {
    const result = buildRecordingPreflight(base);
    expect(result.ready).toBe(true);
    expect(result.timingQuality).toBe("precise");
    expect(result.checks.find((check) => check.key === "timing")?.ok).toBe(true);
  });

  it("keeps coarse timing non-blocking for diagnostic capture while exposing the warning", () => {
    const result = buildRecordingPreflight({ ...base, protocol: "tss1", timingQuality: "coarse" });
    expect(result.ready).toBe(true);
    const timing = result.checks.find((check) => check.key === "timing");
    expect(timing?.ok).toBe(false);
    expect(timing?.blocking).toBe(false);
    expect(timing?.message).toMatch(/host serial-chunk/i);
  });

  it("blocks recording when fresh telemetry is absent", () => {
    const result = buildRecordingPreflight({ ...base, latestSampleTimestampMs: 1_000 });
    expect(result.ready).toBe(false);
    expect(result.checks.find((check) => check.key === "fresh-data")?.ok).toBe(false);
  });
});
