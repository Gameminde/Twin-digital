import { expect, it } from "vitest";
import type { AttitudeSample, ExperimentalSetup, SessionMetadata } from "@sbg-ops/types";
import { deriveRecordingUiState, estimateObservedRate, formatDuration, joinDisplayPath, missingSetupCount } from "./fieldDashboard";

function session(completionStatus: SessionMetadata["completionStatus"]): SessionMetadata {
  return { id: "session-1", startedAtMs: 1, deviceLabel: "run", operatorNote: "", sampleCount: 0, diagnosticsCount: 0, completionStatus };
}

it("formats recording duration deterministically", () => {
  expect(formatDuration(3_661_000)).toBe("01:01:01");
  // A measured zero is a zero. An unknown duration is not: this assertion used to demand
  // "00:00:00" for undefined, which pinned a fabricated clock in place with a green test.
  expect(formatDuration(0)).toBe("00:00:00");
  expect(formatDuration(undefined)).toBe("--:--:--");
  expect(formatDuration(Number.NaN)).toBe("--:--:--");
  expect(formatDuration(-1)).toBe("--:--:--");
});

it("joins the real agent storage root without changing platform separators", () => {
  expect(joinDisplayPath("D:\\Lab\\apps\\agent\\sessions", "session-1")).toBe("D:\\Lab\\apps\\agent\\sessions\\session-1");
  expect(joinDisplayPath("/opt/sbg/apps/agent/sessions/", "session-1")).toBe("/opt/sbg/apps/agent/sessions/session-1");
});

it("keeps recording/saving/saved/interrupted operator states distinct", () => {
  expect(deriveRecordingUiState(true, false, session("recording"))).toBe("recording");
  expect(deriveRecordingUiState(false, true, session("recording"))).toBe("saving");
  expect(deriveRecordingUiState(false, false, session("complete"))).toBe("saved");
  expect(deriveRecordingUiState(false, false, session("interrupted"))).toBe("interrupted");
});

it("reports a fully populated physical setup as complete", () => {
  const setup: ExperimentalSetup = {
    schemaVersion: 1, scaleRatio: 100, modelLengthM: 4, modelBeamM: 0.65, targetModelMassKg: 298.885,
    measuredModelMassKg: 298.8, measuredDraftM: 0.15, draftReferenceLabel: "keel",
    waterLevelM: 0, waterDepthM: 1.5, waterTemperatureC: 20, waterDensityKgM3: 998,
    basinDatumLabel: "basin datum", centerOfGravityM: { xM: 0, yM: 0, zM: 0.1 },
    sbgSensorM: { xM: 0, yM: 0, zM: 0.15 }, monitoringPointM: { xM: 0, yM: 0, zM: 0 },
    shipMotionMonitoringMode: "bare-imu"
  };
  expect(missingSetupCount(setup)).toBe(0);
});

it("estimates the real stream rate across batched host chunks instead of the inter-chunk median", () => {
  const samples: AttitudeSample[] = [];
  for (let i = 0; i < 200; i++) {
    const chunk = Math.floor(i / 4);
    samples.push({
      source: "rs232-tss1",
      hostTimestampMs: 1_000_000 + chunk * 100,
      hostMonotonicMs: chunk * 100,
      hostChunkSequence: chunk,
      hostChunkSampleIndex: i % 4,
      hostChunkSampleCount: 4,
      timingBasis: "host-chunk",
      timingQuality: "coarse",
      rollDeg: 0,
      quality: "good",
      raw: "tss1"
    });
  }
  const rate = estimateObservedRate(samples);
  expect(rate).not.toBeNull();
  expect(rate as number).toBeGreaterThan(39);
  expect(rate as number).toBeLessThan(42);
});
