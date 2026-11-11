import type { ProtocolType, RecordingPreflight, TimingQuality } from "@sbg-ops/types";

export interface RecordingPreflightInput {
  nowMs: number;
  serialOpen: boolean;
  serialPort: string;
  protocol: ProtocolType;
  latestSampleTimestampMs?: number;
  timingQuality?: TimingQuality;
  staleAfterMs: number;
  storageWritable: boolean;
  storageRoot: string;
  blockingPhysicalIssueCount: number;
}

/**
 * Pure recording gate. It deliberately treats timing as a separate, non-blocking
 * check here: synchronized-vs-diagnostic policy is applied by the command handler.
 */
export function buildRecordingPreflight(input: RecordingPreflightInput): RecordingPreflight {
  const recognizedProtocol = input.protocol === "tss1" || input.protocol === "nmea" || input.protocol === "sbgecom";
  const freshThresholdMs = Math.max(1500, input.staleAfterMs * 2);
  const latestAgeMs = input.latestSampleTimestampMs === undefined
    ? Number.POSITIVE_INFINITY
    : Math.max(0, input.nowMs - input.latestSampleTimestampMs);
  const timingQuality = input.timingQuality ?? "none";

  const checks: RecordingPreflight["checks"] = [
    { key: "agent", ok: true, blocking: true, message: "Local acquisition agent is running." },
    { key: "serial", ok: input.serialOpen, blocking: true, message: input.serialOpen ? `${input.serialPort} is open.` : `${input.serialPort} is not open.` },
    { key: "protocol", ok: recognizedProtocol, blocking: true, message: recognizedProtocol ? `Protocol ${input.protocol.toUpperCase()} recognized.` : "No supported telemetry protocol has been recognized." },
    { key: "fresh-data", ok: latestAgeMs <= freshThresholdMs, blocking: true, message: latestAgeMs <= freshThresholdMs ? `Valid sample received ${Math.round(latestAgeMs)} ms ago.` : "No fresh valid telemetry sample is available." },
    { key: "storage", ok: input.storageWritable, blocking: true, message: input.storageWritable ? `Session storage is writable (${input.storageRoot}).` : `Session storage is not writable (${input.storageRoot}).` },
    { key: "physical-setup", ok: input.blockingPhysicalIssueCount === 0, blocking: true, message: input.blockingPhysicalIssueCount === 0 ? "No blocking physical-setup inconsistency." : `Physical setup has ${input.blockingPhysicalIssueCount} blocking inconsistency/inconsistencies.` },
    {
      key: "timing",
      ok: timingQuality === "precise",
      blocking: false,
      message: timingMessage(timingQuality)
    }
  ];

  return {
    ready: checks.every((check) => !check.blocking || check.ok),
    evaluatedAtMs: input.nowMs,
    timingQuality,
    checks
  };
}

function timingMessage(timingQuality: TimingQuality | "none"): string {
  switch (timingQuality) {
    case "precise": return "Absolute SBG UTC microsecond timing is available.";
    case "utc-unconfirmed": return "SBG UTC exists but the sensor has not confirmed UTC accuracy.";
    case "device-relative": return "SBG device microsecond time is available but no absolute UTC reference is active.";
    case "coarse": return "ASCII TSS1/NMEA uses host serial-chunk time only; do not use it for sub-second phase/RAO alignment.";
    default: return "No timing source has been established yet.";
  }
}
