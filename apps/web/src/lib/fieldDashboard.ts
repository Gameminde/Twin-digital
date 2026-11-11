import type { AttitudeSample, ExperimentalSetup, SessionMetadata } from "@sbg-ops/types";
import { sampleClock, samplesInClockWindow } from "./scientificTime.js";

/** Window for the observed-rate estimate. Labeled in the UI so the figure is honest. */
export const RATE_WINDOW_MS = 5000;

export type RecordingUiState = "standby" | "recording" | "saving" | "saved" | "interrupted";

export function estimateObservedRate(samples: AttitudeSample[]): number | null {
  if (samples.length < 4) return null;
  // Endpoints form: (N-1) intervals over the span those intervals cover. Immune to the
  // host-chunk timestamp duplication that breaks a per-sample delta on TSS1/NMEA.
  // Family- AND clock-basis-scoped, so two sbgECom logs or a basis switch cannot inflate it.
  return observedRateOfWindow(
    samplesInClockWindow(samples, samples[samples.length - 1], RATE_WINDOW_MS / 1000)
  );
}

/**
 * Observed rate over samples ALREADY filtered to a window.
 *
 * Split out for the same reason as `extentOfWindow`: the hook derives the analysis window
 * once and several statistics read from it, so re-filtering inside each one multiplies a
 * twelve-thousand-sample pass across every render.
 */
export function observedRateOfWindow(recent: AttitudeSample[]): number | null {
  if (recent.length < 4) return null;
  const start = sampleClock(recent[0]).ms;
  const finish = sampleClock(recent[recent.length - 1]).ms;
  const spanMs = finish - start;
  if (!Number.isFinite(spanMs) || spanMs <= 0) return null;
  return ((recent.length - 1) * 1000) / spanMs;
}

/**
 * An unknown duration is `--:--:--`, not `00:00:00`.
 *
 * This returned a zero clock for `undefined`, and a test asserted it. That is the same
 * `?? 0` fabrication this redesign exists to remove, hiding one level down in a
 * formatter: `recordingElapsedMs` is undefined whenever the agent reports an
 * `activeSessionId` the web app has no metadata for — which happens on every page load
 * and every websocket reconnect during a run, because connection state arrives over the
 * socket and the session list over HTTP. The operator saw `Stop · 00:00:00` next to
 * `1 200 samples` on a run that had been going for minutes.
 *
 * A caller that means a genuine, measured zero passes `0`, which still formats as
 * `00:00:00`.
 */
export function formatDuration(durationMs: number | undefined): string {
  if (durationMs === undefined || !Number.isFinite(durationMs) || durationMs < 0) return "--:--:--";
  const totalSeconds = Math.floor(durationMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

export function joinDisplayPath(root: string | undefined, sessionId: string): string {
  if (!root) return `apps/agent/sessions/${sessionId}`;
  const separator = root.includes("\\") ? "\\" : "/";
  return `${root.replace(/[\\/]+$/, "")}${separator}${sessionId}`;
}

export function formatSetupPoint(point: ExperimentalSetup["centerOfGravityM"]): string {
  if (!point || point.xM === undefined || point.yM === undefined || point.zM === undefined) return "NOT SET";
  return `X ${point.xM.toFixed(3)} · Y ${point.yM.toFixed(3)} · Z ${point.zM.toFixed(3)} m`;
}

export function missingSetupCount(setup?: ExperimentalSetup): number {
  if (!setup) return 12;
  const required = [
    setup.measuredModelMassKg,
    setup.measuredDraftM,
    setup.draftReferenceLabel?.trim(),
    setup.waterLevelM,
    setup.waterDepthM,
    setup.waterTemperatureC,
    setup.waterDensityKgM3,
    setup.basinDatumLabel?.trim(),
    setup.centerOfGravityM?.xM !== undefined && setup.centerOfGravityM?.yM !== undefined && setup.centerOfGravityM?.zM !== undefined,
    setup.sbgSensorM?.xM !== undefined && setup.sbgSensorM?.yM !== undefined && setup.sbgSensorM?.zM !== undefined,
    setup.monitoringPointM?.xM !== undefined && setup.monitoringPointM?.yM !== undefined && setup.monitoringPointM?.zM !== undefined,
    setup.shipMotionMonitoringMode && setup.shipMotionMonitoringMode !== "unknown"
  ];
  return required.filter((value) => value === undefined || value === false || value === "").length;
}

export function deriveRecordingUiState(recording: boolean, stopRequested: boolean, session?: SessionMetadata): RecordingUiState {
  if (recording) return "recording";
  if (stopRequested) return "saving";
  if (session?.completionStatus === "interrupted" || session?.completionStatus === "recording") return "interrupted";
  if (session?.completionStatus === "complete") return "saved";
  return "standby";
}
