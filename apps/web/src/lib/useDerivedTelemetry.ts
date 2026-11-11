import { useEffect, useMemo, useState } from "react";
import { useDistanceUnit } from "./unitPreference.js";
import type {
  AttitudeSample,
  ConnectionState,
  DiagnosticEvent,
  ExperimentalSetup,
  FusedMotionState,
  ReplayStatus,
  SessionMetadata
} from "@sbg-ops/types";
import {
  MOTION_CHANNELS,
  POSE_CHANNELS,
  displayFor,
  poseIntegrity,
  type ChannelDescriptor,
  type ChannelDisplay
} from "./channelDisplay.js";
import {
  circularPeakToPeak,
  decodeYield,
  extentOfWindow,
  intervalStats,
  windowSpanSec,
  zeroCrossingsInWindow,
  type DecodeYield,
  type Extent,
  type IntervalStats
} from "./derivedMetrics.js";
import {
  deriveRecordingUiState,
  estimateObservedRate,
  joinDisplayPath,
  missingSetupCount,
  type RecordingUiState
} from "./fieldDashboard.js";
import { samplesInClockWindow } from "./scientificTime.js";

/**
 * All derived state for the shell, in one place.
 *
 * Every field here is either a measurement or `null`/`undefined`. Nothing in this module
 * substitutes a plausible default for something the agent did not report — that
 * substitution (`?? 0`, `"100.0%"`, `"40.0 Hz"`, `"COM4"`) is the defect this replaces.
 */

/** Window used for extrema, zero crossings and interval statistics. */
export const ANALYSIS_WINDOW_SEC = 30;

export type AcquisitionMode = "LIVE" | "REPLAY" | "WAITING" | "OFFLINE";

export interface ChannelRow {
  descriptor: ChannelDescriptor;
  display: ChannelDisplay;
}

export interface ChannelExtrema {
  descriptor: ChannelDescriptor;
  extent: Extent | null;
  crossings: { crossings: number; spanSec: number } | null;
  /**
   * Peak-to-peak amplitude. For an absolute bearing this is the circular arc, not
   * `max - min`: a 1 deg swing either side of North spans 359 deg linearly and 2 deg
   * physically, and reporting the former would be a 180x error on a real measurement.
   */
  peakToPeak: number | null;
}

export interface PacketStats {
  totalSamples: number;
  /** Samples missing between chunk sequence numbers, or null when the transport carries no sequence. */
  dropped: number | null;
  expected: number | null;
  dropRatio: number | null;
  /** True when at least one chunk sequence was non-finite, so the counts above are partial. */
  corrupt: boolean;
}

export interface DerivedTelemetry {
  nowMs: number;
  latestSample: AttitudeSample | undefined;

  /** Currently supplied channels only, kept in axis-major order. */
  channels: ChannelRow[];
  pose: ReturnType<typeof poseIntegrity>;

  sampleRateHz: number | null;
  decode: DecodeYield | null;
  intervals: IntervalStats | null;
  windowSpanSec: number | null;
  extrema: ChannelExtrema[];
  packets: PacketStats;

  acquisitionMode: AcquisitionMode;
  lastSampleAgeMs: number | null;

  recordingState: RecordingUiState;
  recordingElapsedMs: number | undefined;
  displayedSession: SessionMetadata | undefined;
  sessionPath: string;
  recordedSampleCount: number;

  setupMissing: number;
  experimentalSetup: ExperimentalSetup | undefined;
  /** Setup that describes the data on screen — a replayed session carries its own. */
  motionExperimentalSetup: ExperimentalSetup | undefined;

  errorCount: number;
  warningCount: number;
  health: { label: string; severity: "nominal" | "warning" | "critical" };
}

export interface DerivedTelemetryInput {
  samples: AttitudeSample[];
  motionState: FusedMotionState | null;
  connectionState: ConnectionState | null;
  diagnosticEvents: DiagnosticEvent[];
  sessions: SessionMetadata[];
  replayStatus: ReplayStatus | null;
  wsConnected: boolean;
  stopRequested: boolean;
  displayedSession: SessionMetadata | undefined;
  activeSession: SessionMetadata | undefined;
}

export const DEFAULT_RENDER_CLOCK_INTERVAL_MS = 500;

/**
 * Ticks every 500 ms by default.
 *
 * Channel ages are computed at render time, so the staleness horizon (1 s by default)
 * needs more than one chance to flip before it expires. A 500 ms tick preserves that
 * safety margin while halving the shell-wide renders that a 250 ms timer forced.
 */
export function useRenderClock(intervalMs = DEFAULT_RENDER_CLOCK_INTERVAL_MS): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return nowMs;
}

export function useDerivedTelemetry(input: DerivedTelemetryInput, nowMs: number): DerivedTelemetry {
  const {
    samples,
    motionState,
    connectionState,
    diagnosticEvents,
    replayStatus,
    wsConnected,
    stopRequested,
    displayedSession,
    activeSession
  } = input;

  const latestSample = samples.length > 0 ? samples[samples.length - 1] : undefined;
  const serial = connectionState?.serial;
  const recording = connectionState?.isRecording ?? false;
  // Read the operator's display-unit preference here so the channel readouts, traces and
  // extrema can never disagree about whether a length is metres or centimetres.
  const distanceUnit = useDistanceUnit();

  const channels = useMemo<ChannelRow[]>(
    () => MOTION_CHANNELS.map((descriptor) => ({
      descriptor,
      display: displayFor(motionState ?? undefined, descriptor, nowMs, distanceUnit)
    })),
    [motionState, nowMs, distanceUnit]
  );

  const pose = useMemo(() => poseIntegrity(motionState ?? undefined, nowMs), [motionState, nowMs]);

  const sampleRateHz = useMemo(() => estimateObservedRate(samples), [samples]);
  const decode = useMemo(() => decodeYield(serial), [serial]);
  const intervals = useMemo(() => intervalStats(samples, ANALYSIS_WINDOW_SEC), [samples]);
  const span = useMemo(() => windowSpanSec(samples), [samples]);

  const extrema = useMemo<ChannelExtrema[]>(
    () => {
      // Guard before indexing: the dashboard renders before the first sample arrives, and
      // an empty buffer has no reference sample to anchor a window on.
      if (samples.length === 0) return [];
      // ONE window, computed once, shared by every channel below.
      //
      // This block used to re-derive the window inside the loop: `extentInWindow` filtered
      // it, `zeroCrossings` filtered it again, and both were called once per channel — six
      // of each, so fourteen passes over the same twelve-thousand-sample array per render
      // (measured at 66 ms on a full buffer, i.e. 132% of a core at 20 Hz before Three.js
      // draws anything). The window depends only on `samples`, so computing it once per
      // render is arithmetically identical and removes thirteen passes.
      const inWindow = samplesInClockWindow(samples, samples[samples.length - 1], ANALYSIS_WINDOW_SEC);
      return MOTION_CHANNELS
        .map((descriptor) => {
          const extent = extentOfWindow(inWindow, descriptor.key);
          // A bearing has no linear min/max: its peak-to-peak is the shortest arc.
          const peakToPeak = descriptor.key === "yawDeg"
            ? circularPeakToPeak(inWindow.map((s) => s[descriptor.key] as number))
            : extent
              ? extent.max - extent.min
              : null;
          return {
            descriptor,
            extent,
            peakToPeak,
            crossings: zeroCrossingsInWindow(inWindow, descriptor.key)
          };
        })
        .filter(({ extent }) => extent !== null);
    },
    [samples]
  );

  const packets = useMemo<PacketStats>(() => {
    let dropped = 0;
    let expected = 0;
    let sawSequence = false;
    let sawCorrupt = false;
    for (let index = 1; index < samples.length; index++) {
      const previous = samples[index - 1].hostChunkSequence;
      const current = samples[index].hostChunkSequence;
      if (previous === undefined || current === undefined) continue;
      // A single non-finite sequence would poison the accumulator permanently
      // (NaN + x === NaN forever), so it is detected here rather than absorbed.
      if (!Number.isFinite(previous) || !Number.isFinite(current)) {
        sawCorrupt = true;
        continue;
      }
      if (current <= previous) continue;
      sawSequence = true;
      // Weight by decoded lines per chunk: the chunk counter counts CHUNKS, but the
      // operator cares about SAMPLES, and a chunk carries a variable number of lines
      // (measured on live RS232: 1 to ~23 sbgECom frames share one host timestamp).
      const meanLines = Math.max(
        1,
        ((samples[index - 1].hostChunkSampleCount ?? 1) + (samples[index].hostChunkSampleCount ?? 1)) / 2
      );
      const diff = current - previous;
      expected += diff * meanLines;
      if (diff > 1) dropped += (diff - 1) * meanLines;
    }
    // Without chunk sequence numbers a drop rate is not observable. Reporting 0.00% in
    // that case claims a perfect link on the strength of having no evidence at all.
    if (!sawSequence || expected <= 0) {
      return {
        totalSamples: samples.length,
        dropped: null,
        expected: null,
        dropRatio: null,
        corrupt: sawCorrupt
      };
    }
    return {
      totalSamples: samples.length,
      dropped,
      expected,
      dropRatio: dropped / expected,
      corrupt: sawCorrupt
    };
  }, [samples]);

  const lastSampleAgeMs = latestSample ? Math.max(0, nowMs - latestSample.hostTimestampMs) : null;

  const acquisitionMode: AcquisitionMode = connectionState?.streamMode === "replay"
    ? "REPLAY"
    : wsConnected && lastSampleAgeMs !== null && lastSampleAgeMs < 1800
      ? "LIVE"
      : serial?.open
        ? "WAITING"
        : "OFFLINE";

  const recordingState = deriveRecordingUiState(recording, stopRequested, displayedSession);

  const recordingElapsedMs = activeSession
    ? nowMs - activeSession.startedAtMs
    : displayedSession?.startedAtMs && displayedSession.endedAtMs
      ? displayedSession.endedAtMs - displayedSession.startedAtMs
      : undefined;

  const sessionPath = displayedSession
    ? joinDisplayPath(connectionState?.sessionStorageRoot, displayedSession.id)
    : connectionState?.sessionStorageRoot ?? "No session selected";

  const experimentalSetup = connectionState?.experimentalSetup;
  const replaySession = connectionState?.streamMode === "replay" && replayStatus?.sessionId
    ? input.sessions.find((session) => session.id === replayStatus.sessionId)
    : undefined;

  const errorCount = diagnosticEvents.filter((event) => event.severity === "error").length;
  const warningCount = diagnosticEvents.filter((event) => event.severity === "warning").length;
  const setupMissing = missingSetupCount(experimentalSetup);

  const quality = motionState?.quality ?? latestSample?.quality;
  const health = errorCount > 0
    ? { label: `${errorCount} ERROR${errorCount === 1 ? "" : "S"}`, severity: "critical" as const }
    : !pose.complete && pose.missing.length === POSE_CHANNELS.length
      ? { label: "NO SIGNAL", severity: "critical" as const }
      : quality === "degraded"
        ? { label: "DATA DEGRADED", severity: "warning" as const }
        : warningCount > 0
          ? { label: `${warningCount} WARNING${warningCount === 1 ? "" : "S"}`, severity: "warning" as const }
          : setupMissing > 0
            ? { label: `SETUP ${setupMissing} MISSING`, severity: "warning" as const }
            : !pose.complete
              ? { label: "POSE INCOMPLETE", severity: "warning" as const }
              : { label: "NOMINAL", severity: "nominal" as const };

  return {
    nowMs,
    latestSample,
    channels,
    pose,
    sampleRateHz,
    decode,
    intervals,
    windowSpanSec: span,
    extrema,
    packets,
    acquisitionMode,
    lastSampleAgeMs,
    recordingState,
    recordingElapsedMs,
    displayedSession,
    sessionPath,
    recordedSampleCount: displayedSession?.sampleCount ?? (recording ? samples.length : 0),
    setupMissing,
    experimentalSetup,
    motionExperimentalSetup: replaySession?.experimentalSetup ?? experimentalSetup,
    errorCount,
    warningCount,
    health
  };
}
