import { applyConfigPatch, defaultConfig, type AgentConfig } from "./config/defaultConfig.js";
import { NodeSerialReader, type ISerialReader, type SerialChunk } from "./serial/serialReader.js";
import { TelemetryNormalizer } from "./telemetry/normalizer.js";
import { MotionFusionEngine } from "./telemetry/motionFusionEngine.js";
import { EkinoxHttpClient } from "./ethernet/ekinoxHttpClient.js";
import { DiagnosticsEngine } from "./diagnostics/diagnosticsEngine.js";
import { SessionStore } from "./telemetry/sessionStore.js";
import { ReplayEngine } from "./telemetry/replayEngine.js";
import { buildRecordingPreflight } from "./telemetry/recordingPreflight.js";
import { cloneExperimentalSetup, createDefaultExperimentalSetup, experimentalSetupIssues, loadExperimentalSetupSync, missingExperimentalSetupFields, saveExperimentalSetupSync } from "./telemetry/experimentalSetup.js";
import { RealtimeServer } from "./ws/realtimeServer.js";
import type { ConnectionState, WebSocketClientMessage, AttitudeSample, DiagnosticEvent, ExperimentalSetup, GuidedValidationMarker, RecordingPreflight, TimingBasis, TimingQuality } from "@sbg-ops/types";
import { WebSocket } from "ws";

type FatalOrigin = "uncaughtException" | "unhandledRejection" | "main";
let fatalSessionCleanup: ((origin: FatalOrigin, detail: string) => void) | undefined;

function fatalDetail(reason: unknown): string {
  if (reason instanceof Error) return `${reason.name}: ${reason.message}`;
  try { return String(reason); } catch { return "Unknown fatal error"; }
}

/**
 * Node explicitly warns that normal operation must not resume after an
 * uncaughtException. Only synchronous, best-effort scientific-record cleanup
 * is attempted here; the OS closes remaining handles when the process exits.
 */
function terminateAfterFatal(origin: FatalOrigin, reason: unknown): never {
  const detail = fatalDetail(reason);
  console.error(`[FATAL] ${origin}:`, reason);
  try { fatalSessionCleanup?.(origin, detail); } catch (cleanupError) {
    console.error("[FATAL] Session cleanup also failed:", cleanupError);
  }
  process.exit(1);
}

process.on("uncaughtException", (err: Error) => terminateAfterFatal("uncaughtException", err));
process.on("unhandledRejection", (reason: unknown) => terminateAfterFatal("unhandledRejection", reason));

async function main() {
  console.log("=================================================");
  console.log("       SBG Ops 3D - Local Hardware Agent         ");
  console.log("=================================================");

  const currentConfig: AgentConfig = JSON.parse(JSON.stringify(defaultConfig)) as AgentConfig;

  const experimentalSetupPath = currentConfig.storage.experimentalSetupPath;
  // An unreadable persisted setup must not brick the workstation: with no agent running the
  // operator has no UI left to correct it. loadExperimentalSetupSync deliberately throws rather
  // than substituting defaults for a saved file, so the failure is caught here and carried as a
  // standing error condition instead of being swallowed. The unreadable file is left untouched as
  // evidence and is replaced only when the operator explicitly saves a valid setup.
  let experimentalSetupLoadError: string | undefined;
  let currentExperimentalSetup: ExperimentalSetup;
  try {
    currentExperimentalSetup = loadExperimentalSetupSync(experimentalSetupPath);
  } catch (err: unknown) {
    experimentalSetupLoadError = err instanceof Error ? err.message : String(err);
    currentExperimentalSetup = createDefaultExperimentalSetup();
    console.error(`[Experimental Setup] ${experimentalSetupLoadError}`);
    console.error("[Experimental Setup] Running on UNVERIFIED default physical metadata. Re-enter and save the setup before treating any run as a calibrated experiment.");
  }

  const sessionStore = new SessionStore(currentConfig.storage.sessionsDir, {
    pashrVariant: currentConfig.telemetry.pashrVariant,
    scaleRatio: currentExperimentalSetup.scaleRatio,
    experimentalSetup: currentExperimentalSetup
  });
  const normalizer = new TelemetryNormalizer({
    pashrVariant: currentConfig.telemetry.pashrVariant,
    shipMotionMonitoringMode: currentExperimentalSetup.shipMotionMonitoringMode ?? "unknown"
  });
  // Tracks the nominal SBG log rate currently pushed into the normalizer, so that
  // applyNominalRateIfChanged() can tell a real transition from a repeated read.
  let lastAppliedNominalRateHz: number | undefined = undefined;
  const liveFusion = new MotionFusionEngine(currentConfig.telemetry.staleAfterMs);
  const replayFusion = new MotionFusionEngine(currentConfig.telemetry.staleAfterMs);
  const ethClient = new EkinoxHttpClient(currentConfig.ethernet.defaultTargetUrl);
  const diagEngine = new DiagnosticsEngine();
  const replayEngine = new ReplayEngine(sessionStore);

  let serialReader: ISerialReader = new NodeSerialReader();
  let lastSerialError: string | undefined;
  let hasReceivedSamples = false;
  let latestLiveSample: AttitudeSample | undefined;
  let reconnectTimer: NodeJS.Timeout | undefined;
  let reconnectAttempt = 0;
  let isIntentionallyClosing = false;
  let isSettingUpPort = false;
  let replayExclusive = false;
  let currentDiagnostics: DiagnosticEvent[] = [];
  let serialLossHandledSessionId: string | undefined;
  let lastTimingReferenceQuality: TimingQuality | "none" = "none";

  const currentConnectionState: ConnectionState = {
    ethernet: {
      enabled: true,
      targetUrl: currentConfig.ethernet.defaultTargetUrl,
      reachable: false
    },
    serial: {
      enabled: true,
      port: currentConfig.serial.defaultPort,
      baudRate: currentConfig.serial.defaultBaudRate,
      dataBits: currentConfig.serial.dataBits,
      parity: currentConfig.serial.parity,
      stopBits: currentConfig.serial.stopBits,
      open: false,
      detectedProtocol: "none",
      pashrVariant: currentConfig.telemetry.pashrVariant,
      bytesReceived: 0,
      linesReceived: 0,
      framesDecoded: 0,
      crcRejectedFrames: 0,
      droppedSampleEstimate: null,
      deviceSampleRateHz: null
    },
    sessionStorageRoot: sessionStore.storageRoot,
    isRecording: false,
    experimentalSetup: cloneExperimentalSetup(currentExperimentalSetup),
    experimentalSetupLocked: false,
    streamMode: "live"
  };

  /**
   * Push the declared SBG output rate into the normalizer, but ONLY on a real transition.
   *
   * `setNominalRateHz` resets `droppedSampleEstimate` and `lastDeviceIntervalUs` (see
   * normalizer.ts) — that is correct behaviour when the rate genuinely changes, and
   * catastrophic when it is called on a read path. It used to run inside
   * getUpdatedConnectionState(), which is invoked on every 500 ms tick, every WebSocket
   * state request and every /api/status; at 20 Hz that discarded roughly one inter-sample
   * interval in ten, so the dropped-sample counter — the only metric that makes a short
   * run measurable — under-reported systematically and non-deterministically.
   *
   * Call this from the places where protocol or rate actually change: config apply,
   * port setup, and protocol-detection transitions. Never from a getter.
   */
  function applyNominalRateIfChanged(force = false): void {
    const hz = normalizer.protocol === "sbgecom" ? currentConfig.telemetry.nominalSbgLogRateHz : undefined;
    if (!force && hz === lastAppliedNominalRateHz) return;
    lastAppliedNominalRateHz = hz;
    normalizer.setNominalRateHz(hz);
  }

  function getUpdatedConnectionState(): ConnectionState {
    // Pure read. No estimator mutation from a getter — see applyNominalRateIfChanged.
    currentConnectionState.serial.detectedProtocol = normalizer.protocol;
    currentConnectionState.serial.pashrVariant = currentConfig.telemetry.pashrVariant;
    currentConnectionState.serial.bytesReceived = normalizer.stats.totalBytes;
    currentConnectionState.serial.linesReceived = normalizer.stats.totalLines;
    currentConnectionState.serial.framesDecoded = normalizer.stats.totalFramesDecoded;
    currentConnectionState.serial.crcRejectedFrames = normalizer.stats.crcRejectedFrames;
    currentConnectionState.serial.droppedSampleEstimate = normalizer.stats.droppedSampleEstimate;
    currentConnectionState.serial.deviceSampleRateHz = normalizer.stats.deviceSampleRateHz;
    currentConnectionState.isRecording = !!sessionStore.activeSession;
    currentConnectionState.activeSessionId = sessionStore.activeSession?.id;
    currentConnectionState.sessionStorageRoot = sessionStore.storageRoot;
    currentConnectionState.experimentalSetup = cloneExperimentalSetup(currentExperimentalSetup);
    currentConnectionState.experimentalSetupLocked = !!sessionStore.activeSession;
    currentConnectionState.streamMode = replayExclusive ? "replay" : "live";
    currentConnectionState.recordingPreflight = evaluateRecordingPreflight();
    return currentConnectionState;
  }

  function evaluateRecordingPreflight(): RecordingPreflight {
    const hardSetupIssues = experimentalSetupIssues(currentExperimentalSetup).filter((issue) => issue.severity === "error");
    return buildRecordingPreflight({
      nowMs: Date.now(),
      serialOpen: currentConnectionState.serial.open,
      serialPort: currentConnectionState.serial.port,
      protocol: normalizer.protocol,
      latestSampleTimestampMs: latestLiveSample?.hostTimestampMs,
      timingQuality: latestLiveSample?.timingQuality,
      staleAfterMs: currentConfig.telemetry.staleAfterMs,
      storageWritable: sessionStore.checkStorageWritable(),
      storageRoot: sessionStore.storageRoot,
      blockingPhysicalIssueCount: hardSetupIssues.length
    });
  }

  function sendCommandResult(ws: WebSocket, msg: WebSocketClientMessage, ok: boolean, message: string, sessionId?: string): void {
    if (!msg.requestId) return;
    server.sendToClient(ws, {
      type: "commandResult",
      result: { requestId: msg.requestId, command: msg.type, ok, timestampMs: Date.now(), message, sessionId }
    });
  }

  const server = new RealtimeServer({
    port: currentConfig.server.wsPort,
    host: currentConfig.server.bindHost,
    getConnectionState: () => getUpdatedConnectionState(),
    getConfig: () => currentConfig,
    getSessionFile: (sessionId, fileName) => sessionStore.resolveSessionFile(sessionId, fileName),
    onUpdateConfig: async (patch: unknown) => {
      if (sessionStore.activeSession && touchesAcquisitionConfig(patch)) {
        throw new Error("Serial/telemetry configuration is locked while a session is recording.");
      }
      const previousSerial = { ...currentConfig.serial };
      const previousEthernetUrl = currentConfig.ethernet.defaultTargetUrl;
      applyConfigPatch(currentConfig, patch);

      normalizer.setPashrVariant(currentConfig.telemetry.pashrVariant);
      liveFusion.setStaleAfterMs(currentConfig.telemetry.staleAfterMs);
      replayFusion.setStaleAfterMs(currentConfig.telemetry.staleAfterMs);
      sessionStore.setPashrVariant(currentConfig.telemetry.pashrVariant);
      // The declared SBG rate lives in config; re-apply it here (a real transition point).
      applyNominalRateIfChanged();

      const serialChanged =
        previousSerial.defaultPort !== currentConfig.serial.defaultPort ||
        previousSerial.defaultBaudRate !== currentConfig.serial.defaultBaudRate ||
        previousSerial.parity !== currentConfig.serial.parity ||
        previousSerial.dataBits !== currentConfig.serial.dataBits ||
        previousSerial.stopBits !== currentConfig.serial.stopBits;

      if (serialChanged) {
        await setupSerialPort(
          currentConfig.serial.defaultPort,
          currentConfig.serial.defaultBaudRate,
          currentConfig.serial.parity
        );
      }

      if (previousEthernetUrl !== currentConfig.ethernet.defaultTargetUrl) {
        ethClient.setTargetUrl(currentConfig.ethernet.defaultTargetUrl);
        await pollEthernet();
      }
      return currentConfig;
    }
  });

  function broadcastConnectionState(): void {
    server.broadcast({ type: "connectionState", state: getUpdatedConnectionState() });
  }

  function abortRecordingForStorageFailure(code: string, err: unknown): void {
    if (!sessionStore.activeSession) return;
    const message = err instanceof Error ? err.message : String(err);
    const event: DiagnosticEvent = {
      timestampMs: Date.now(),
      severity: "error",
      code,
      message: `Recording stopped because scientific storage failed: ${message}`,
      recommendedAction: "Check disk space, permissions and storage health before starting another run. Treat the interrupted session as incomplete."
    };
    try { sessionStore.appendDiagnostic(event); } catch { /* disk may already be unavailable */ }
    try {
      sessionStore.endSession({ status: "interrupted", reason: "storage-failure", detail: message });
    } catch { /* best-effort manifest close; raw evidence already written up to the failure */ }
    server.broadcast({ type: "diagnostic", event });
    server.broadcast({ type: "sessionsList", sessions: sessionStore.listSessions() });
    broadcastConnectionState();
  }

  function broadcastCurrentMotionState(): void {
    if (replayExclusive) return;
    server.broadcast({ type: "motionState", state: liveFusion.snapshot(Date.now()) });
  }

  function sendCurrentMotionState(ws: WebSocket): void {
    const state = replayExclusive ? replayFusion.snapshot(replayEngine.status.currentTimestampMs ?? Date.now()) : liveFusion.snapshot(Date.now());
    server.sendToClient(ws, { type: "motionState", state });
  }

  /**
   * Standing condition, re-emitted in every snapshot until the operator saves a valid setup.
   * It is not a one-shot boot message: any run started in this state carries defaulted metadata.
   */
  function experimentalSetupLoadDiagnostic(): DiagnosticEvent | undefined {
    if (!experimentalSetupLoadError) return undefined;
    return {
      timestampMs: Date.now(),
      severity: "error",
      code: "EXPERIMENT_SETUP_FILE_UNREADABLE",
      message: `The persisted physical setup could not be read and was NOT applied: ${experimentalSetupLoadError}. The agent is running on unverified default physical metadata.`,
      recommendedAction: "Re-enter the physical setup and save it before treating any run as a calibrated physical experiment. The unreadable file has been left untouched as evidence."
    };
  }

  function runDiagnosticsAndBroadcast(): void {
    const events = diagEngine.diagnose({
      ethernetReachable: currentConnectionState.ethernet.reachable,
      targetUrl: currentConnectionState.ethernet.targetUrl,
      serialOpen: currentConnectionState.serial.open,
      port: currentConnectionState.serial.port,
      detectedProtocol: normalizer.protocol,
      lastSerialError,
      hasSamples: hasReceivedSamples
    });

    const setupLoadEvent = experimentalSetupLoadDiagnostic();
    if (setupLoadEvent) events.unshift(setupLoadEvent);

    const previousByCode = new Map(currentDiagnostics.map((event) => [event.code, event]));
    for (const event of events) {
      const previous = previousByCode.get(event.code);
      const changed = !previous || previous.severity !== event.severity || previous.message !== event.message;
      if (changed && sessionStore.activeSession) sessionStore.appendDiagnostic(event);
    }
    currentDiagnostics = events;
    server.broadcast({ type: "diagnosticsSnapshot", events });
  }

  function cancelReconnect(): void {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    }
  }

  fatalSessionCleanup = (origin: FatalOrigin, detail: string): void => {
    isIntentionallyClosing = true;
    cancelReconnect();
    if (!sessionStore.activeSession) return;

    const event: DiagnosticEvent = {
      timestampMs: Date.now(),
      severity: "error",
      code: "AGENT_FATAL_TERMINATION",
      message: `Agent terminated after ${origin}: ${detail}`,
      recommendedAction: "Treat this run as incomplete. Preserve the session/raw evidence, investigate the fatal error, then restart the agent before another scientific run."
    };
    try { sessionStore.appendDiagnostic(event); } catch { /* disk/process state may already be damaged */ }
    try {
      sessionStore.endSession({
        status: "interrupted",
        reason: "fatal-error",
        detail: `${origin}: ${detail}`
      });
    } catch { /* synchronous best effort only, as required on fatal process paths */ }
  };

  function scheduleReconnect(port: string, baudRate: number, parity: "none" | "even" | "odd" = "none"): void {
    if (!currentConfig.serial.autoOpen || isIntentionallyClosing) return;
    cancelReconnect();
    const delayMs = Math.min(10_000, currentConfig.serial.reconnectIntervalMs * Math.pow(2, reconnectAttempt));
    reconnectAttempt++;
    console.log(`[Serial Auto-Reconnect] Scheduling reconnect to ${port} in ${delayMs}ms (attempt #${reconnectAttempt})...`);
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = undefined;
      await setupSerialPort(port, baudRate, parity);
    }, delayMs);
  }

  normalizer.on("sample", (sample: AttitudeSample) => {
    hasReceivedSamples = true;
    latestLiveSample = sample;
    currentConnectionState.serial.lastFrameTimeMs = Date.now();
    // Protocol detection happens lazily on the first valid frame, so the declared SBG log
    // rate can only be applied once a protocol is known. Do it here, on the real transition
    // (guarded by lastAppliedNominalRateHz), never on a read path.
    applyNominalRateIfChanged();
    const motionState = liveFusion.ingest(sample);
    if (sessionStore.activeSession) {
      try {
        sessionStore.appendSample(sample);
      } catch (err: unknown) {
        abortRecordingForStorageFailure("TELEMETRY_STORAGE_FAILED", err);
      }
      // A write to an already-open descriptor can fail without throwing (ENOSPC, EBUSY).
      // Surfacing it here ends the run with a real reason instead of continuing to count
      // samples that were never written.
      const writeError = sessionStore.storageWriteError;
      if (writeError && sessionStore.activeSession) {
        abortRecordingForStorageFailure("TELEMETRY_STORAGE_FAILED", writeError);
      }
    }

    // Replay owns the dashboard while loaded/playing/paused; live recording continues independently.
    if (!replayExclusive) {
      server.broadcast({ type: "sample", sample });
      server.broadcast({ type: "motionState", state: motionState });
    }
  });

  normalizer.on("deviceTimeDiscontinuity", (info: { epoch: number; previousRawUs: number; currentRawUs: number }) => {
    const event: DiagnosticEvent = {
      timestampMs: Date.now(),
      severity: "error",
      code: "SBG_DEVICE_TIME_DISCONTINUITY",
      message: `SBG device timestamp jumped backward outside a normal uint32 rollover (epoch ${info.epoch}, ${info.previousRawUs} -> ${info.currentRawUs} us).`,
      recommendedAction: "The active timing epoch is no longer continuous. Preserve the interrupted run, verify whether the SBG rebooted/reset, wait for a new UTC reference, then start a NEW run before phase/RAO analysis."
    };
    try { if (sessionStore.activeSession) sessionStore.appendDiagnostic(event); } catch { /* storage failure handled on next write */ }
    if (sessionStore.activeSession) {
      try {
        sessionStore.endSession({
          status: "interrupted",
          reason: "timing-discontinuity",
          detail: `SBG device clock discontinuity epoch ${info.epoch}: ${info.previousRawUs} -> ${info.currentRawUs} us`
        });
      } catch { /* best effort */ }
      server.broadcast({ type: "sessionsList", sessions: sessionStore.listSessions() });
      broadcastConnectionState();
    }
    server.broadcast({ type: "diagnostic", event });
  });

  normalizer.on("timeReference", (info: { utcAccurate: boolean; deviceTimestampExtendedUs: number; deviceTimeEpoch: number; utcTimestampUs?: number }) => {
    const nextQuality: TimingQuality = info.utcTimestampUs === undefined
      ? "device-relative"
      : info.utcAccurate ? "precise" : "utc-unconfirmed";
    const previousQuality = lastTimingReferenceQuality;
    if (previousQuality === nextQuality) return;
    lastTimingReferenceQuality = nextQuality;

    const event: DiagnosticEvent = {
      timestampMs: Date.now(),
      severity: nextQuality === "precise" ? "info" : "warning",
      code: nextQuality === "precise"
        ? "SBG_UTC_TIME_ACCURATE"
        : nextQuality === "utc-unconfirmed" ? "SBG_UTC_TIME_UNCONFIRMED" : "SBG_UTC_TIME_UNAVAILABLE",
      message: nextQuality === "precise"
        ? `SBG UTC_TIME is accuracy-confirmed for device-time epoch ${info.deviceTimeEpoch}; supported binary motion logs can be aligned by absolute microsecond UTC.`
        : nextQuality === "utc-unconfirmed"
          ? `SBG UTC_TIME is initialized for device-time epoch ${info.deviceTimeEpoch}, but UTC accuracy is not confirmed by the sensor.`
          : `SBG UTC_TIME no longer provides a fully resolved absolute UTC reference for device-time epoch ${info.deviceTimeEpoch}.`,
      recommendedAction: nextQuality === "precise"
        ? "Use scientificTimestampUs/deviceUtcTimestampUs for cross-DAQ alignment. Preserve host time only as transport evidence."
        : "For synchronized multi-card work, restore a fully initialized and accuracy-confirmed UTC/PPS reference before starting or continuing a synchronized run."
    };
    try { if (sessionStore.activeSession) sessionStore.appendDiagnostic(event); } catch { /* best effort */ }
    server.broadcast({ type: "diagnostic", event });

    const active = sessionStore.activeSession;
    if (active?.recordingMode === "synchronized" && previousQuality === "precise" && nextQuality !== "precise") {
      // Documented V3.4 contract: a synchronized run is interrupted rather than silently
      // degraded when the precise UTC reference is lost. Continuing would append rows that
      // cannot be aligned across DAQ cards to a run labelled UTC-locked.
      const detail = `UTC timing quality fell from precise to ${nextQuality} (device-time epoch ${info.deviceTimeEpoch})`;
      const timingEvent: DiagnosticEvent = {
        timestampMs: Date.now(),
        severity: "error",
        code: "SYNCHRONIZED_RECORDING_INTERRUPTED_TIMING_QUALITY",
        message: `UTC-locked run ${active.id} was interrupted because UTC timing quality fell from PRECISE to ${nextQuality.toUpperCase()}. Every row recorded before the interruption keeps its timestamps.`,
        recommendedAction: "Preserve this interrupted run as evidence. Restore an accuracy-confirmed SBG UTC/PPS reference, then start a NEW synchronized run; do not merge pre- and post-loss data as one continuous UTC-locked experiment."
      };
      try { sessionStore.appendDiagnostic(timingEvent); } catch { /* best effort */ }
      try {
        sessionStore.endSession({ status: "interrupted", reason: "timing-quality-loss", detail });
      } catch { /* best effort */ }
      server.broadcast({ type: "diagnostic", event: timingEvent });
      server.broadcast({ type: "sessionsList", sessions: sessionStore.listSessions() });
      broadcastConnectionState();
    }
  });


  replayEngine.on("reset", () => replayFusion.reset());
  replayEngine.on("sample", (sample: AttitudeSample) => {
    // Defense in depth: a loaded replay may still emit on seek(), but it must never
    // contaminate the operator stream unless replay explicitly owns the dashboard.
    if (!replayExclusive) return;
    const motionState = replayFusion.ingest(sample);
    server.broadcast({ type: "sample", sample });
    server.broadcast({ type: "motionState", state: motionState });
  });
  replayEngine.on("status", (status) => {
    const completed = !status.active && status.progressPercent >= 100;
    if (completed) {
      replayExclusive = false;
      server.broadcast({ type: "motionState", state: liveFusion.snapshot(Date.now()) });
      broadcastConnectionState();
    }
    server.broadcast({ type: "replayStatus", status });
  });

  function handleSerialChunk(chunk: SerialChunk): void {
    // Capture the evidence bytes first so a decoder/storage failure cannot lose the original serial chunk.
    if (sessionStore.activeSession) {
      const ok = sessionStore.appendRawChunk(chunk.bytes, chunk.timestampMs, chunk.monotonicMs, chunk.sequence);
      if (!ok) abortRecordingForStorageFailure("RAW_CAPTURE_STORAGE_FAILED", new Error("Unable to append raw RS232 evidence to disk."));
    }
    normalizer.processSerialChunk(chunk.bytes, chunk.timestampMs, chunk.monotonicMs, chunk.sequence);
  }

  function interruptRecordingForSerialLoss(detail: string): void {
    const active = sessionStore.activeSession;
    if (!active || serialLossHandledSessionId === active.id) return;
    serialLossHandledSessionId = active.id;
    const event: DiagnosticEvent = {
      timestampMs: Date.now(),
      severity: "error",
      code: "SERIAL_LINK_LOST_DURING_RECORDING",
      message: `Scientific recording ${active.id} was interrupted because the serial telemetry link was lost: ${detail}`,
      recommendedAction: "Preserve this interrupted run as evidence. Allow the agent to reconnect, verify fresh data and timing, then start a NEW run; do not merge pre- and post-reconnect data as one continuous experiment."
    };
    try { sessionStore.appendDiagnostic(event); } catch { /* best effort */ }
    try {
      sessionStore.endSession({ status: "interrupted", reason: "serial-link-loss", detail });
    } catch { /* best effort */ }
    server.broadcast({ type: "diagnostic", event });
    server.broadcast({ type: "sessionsList", sessions: sessionStore.listSessions() });
    broadcastConnectionState();
  }

  async function setupSerialPort(port: string, baudRate: number, parity: "none" | "even" | "odd" = "none"): Promise<void> {
    if (isSettingUpPort) return;
    isSettingUpPort = true;

    try {
      cancelReconnect();
      normalizer.reset();
      liveFusion.reset();
      hasReceivedSamples = false;
      latestLiveSample = undefined;
      lastTimingReferenceQuality = "none";
      lastSerialError = undefined;
      // A new port means protocol detection restarts, so the previously applied rate no
      // longer describes the stream. Forget it so the next detected protocol re-applies.
      lastAppliedNominalRateHz = undefined;
      normalizer.setNominalRateHz(undefined);

      isIntentionallyClosing = true;
      await serialReader.close();
      isIntentionallyClosing = false;
      serialReader.removeAllListeners();

      if (port.toUpperCase() === "SIMULATED" || port.toUpperCase() === "MOCK") {
        // The telemetry signal generator has been removed: this workstation records
        // measurements, so there is no code path that can synthesise them. Fail loudly
        // rather than opening a port named SIMULATED and reporting an obscure OS error.
        const message = `port "${port}" is not a serial device — the simulated telemetry generator has been removed`;
        console.error(`[Serial] ${message}`);
        lastSerialError = message;
        currentConnectionState.serial.open = false;
        broadcastConnectionState();
        runDiagnosticsAndBroadcast();
        return;
      }

      console.log(`[Serial] Connecting to ${port} @ ${baudRate} baud (${parity})...`);
      serialReader = new NodeSerialReader();
      serialReader.on("chunk", handleSerialChunk);
      serialReader.on("error", (err: Error) => {
        console.error("[Serial Error]", err.message);
        lastSerialError = err.message;
        currentConnectionState.serial.open = false;
        if (!isIntentionallyClosing) interruptRecordingForSerialLoss(`serial error on ${port}: ${err.message}`);
        broadcastConnectionState();
        runDiagnosticsAndBroadcast();
      });
      serialReader.on("close", () => {
        console.log(`[Serial] Port ${port} closed.`);
        currentConnectionState.serial.open = false;
        if (!isIntentionallyClosing) interruptRecordingForSerialLoss(`port ${port} closed unexpectedly`);
        broadcastConnectionState();
        if (!isIntentionallyClosing && currentConfig.serial.autoOpen) scheduleReconnect(port, baudRate, parity);
      });

      await serialReader.open({
        port,
        baudRate,
        parity,
        dataBits: currentConfig.serial.dataBits,
        stopBits: currentConfig.serial.stopBits
      });

      currentConnectionState.serial.open = true;
      currentConnectionState.serial.port = port;
      currentConnectionState.serial.baudRate = baudRate;
      currentConnectionState.serial.parity = parity;
      currentConnectionState.serial.dataBits = currentConfig.serial.dataBits;
      currentConnectionState.serial.stopBits = currentConfig.serial.stopBits;
      reconnectAttempt = 0;
      serialLossHandledSessionId = undefined;
      console.log(`[Serial] Successfully opened ${port}.`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[Serial] Could not open physical port ${port}: ${message}.`);
      lastSerialError = message;
      currentConnectionState.serial.open = false;
      if (currentConfig.serial.autoOpen) scheduleReconnect(port, baudRate, parity);
    } finally {
      isSettingUpPort = false;
    }
    broadcastConnectionState();
    runDiagnosticsAndBroadcast();
  }

  async function pollEthernet(): Promise<void> {
    const ethState = await ethClient.toConnectionState();
    currentConnectionState.ethernet = ethState;
    broadcastConnectionState();
    runDiagnosticsAndBroadcast();
  }

  function replayBlockedDiagnostic(action: string): DiagnosticEvent {
    return {
      timestampMs: Date.now(),
      severity: "warning",
      code: "REPLAY_COMMAND_BLOCKED_DURING_RECORDING",
      message: `Replay ${action} command was ignored while scientific recording is active.`,
      recommendedAction: "Stop the active recording before controlling replay."
    };
  }

  server.on("clientMessage", async (msg: WebSocketClientMessage, ws: WebSocket) => {
    // Handler-level guard. This callback is `async`, so a throw inside the switch — a disk
    // full during startRecording, a replay file that vanished mid-load, a malformed progress
    // value — escapes as an unhandled promise rejection rather than reaching any caller. The
    // agent has a process-level unhandledRejection handler, and that handler terminates the
    // process: a single bad message from one dashboard tab would kill acquisition for every
    // client and interrupt the recording in progress. Catch here and answer the requesting
    // client with a real NACK instead, so the failure is local to one request.
    try {
      await handleClientMessage(msg, ws);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[WS] clientMessage "${msg.type}" failed:`, err);
      try {
        sendCommandResult(ws, msg, false, `Command "${msg.type}" failed: ${message}`);
        server.sendToClient(ws, {
          type: "diagnostic",
          event: {
            timestampMs: Date.now(),
            severity: "error",
            code: "CLIENT_COMMAND_FAILED",
            message: `Command "${msg.type}" failed: ${message}`,
            recommendedAction: "Check the agent log for the stack trace. Acquisition is unaffected."
          }
        });
      } catch (reportErr: unknown) {
        // The socket may already be gone. Nothing left to tell anyone.
        console.error("[WS] failed to report the command failure to the client:", reportErr);
      }
    }
  });

  async function handleClientMessage(msg: WebSocketClientMessage, ws: WebSocket): Promise<void> {
    switch (msg.type) {
      case "requestState":
        server.sendToClient(ws, { type: "connectionState", state: getUpdatedConnectionState() });
        server.sendToClient(ws, { type: "sessionsList", sessions: sessionStore.listSessions() });
        server.sendToClient(ws, { type: "replayStatus", status: replayEngine.status });
        server.sendToClient(ws, { type: "diagnosticsSnapshot", events: currentDiagnostics });
        sendCurrentMotionState(ws);
        sendCommandResult(ws, msg, true, "Current agent state sent.");
        break;

      case "startRecording": {
        const recordingMode = msg.recordingMode ?? "diagnostic";
        if (sessionStore.activeSession) {
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "warning",
            code: "RECORDING_ALREADY_ACTIVE",
            message: `Recording is already active (${sessionStore.activeSession.id}). A second run was not started.`,
            recommendedAction: "Stop the current run explicitly before starting another session."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          sendCommandResult(ws, msg, false, event.message, sessionStore.activeSession.id);
          break;
        }
        if (replayExclusive) {
          replayEngine.stop();
          replayExclusive = false;
          broadcastConnectionState();
          server.broadcast({ type: "motionState", state: liveFusion.snapshot(Date.now()) });
        }
        const preflight = evaluateRecordingPreflight();
        const blockingFailures = preflight.checks.filter((check) => check.blocking && !check.ok);
        if (blockingFailures.length > 0) {
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "error",
            code: "RECORDING_PREFLIGHT_FAILED",
            message: `Recording was not started: ${blockingFailures.map((check) => `${check.key}: ${check.message}`).join(" | ")}`,
            recommendedAction: "Restore the serial link, wait for fresh recognized telemetry, verify writable storage/physical setup, then start a new run."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          sendCommandResult(ws, msg, false, event.message);
          break;
        }
        const setupIssues = experimentalSetupIssues(currentExperimentalSetup);
        const hardSetupIssues = setupIssues.filter((issue) => issue.severity === "error");
        if (hardSetupIssues.length > 0) {
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "error",
            code: "RECORDING_BLOCKED_PHYSICAL_SETUP",
            message: `Recording was not started because the physical setup contains ${hardSetupIssues.length} blocking inconsistency/inconsistencies: ${hardSetupIssues.map((issue) => issue.code).join(", ")}.`,
            recommendedAction: "Correct the measured draft/water-depth or unit/reference inconsistency, save the setup, then start a new recording."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          sendCommandResult(ws, msg, false, event.message);
          break;
        }
        const preferredBasis: TimingBasis = latestLiveSample?.timingBasis ?? "host-chunk";
        const timingQuality: TimingQuality | "none" = latestLiveSample?.timingQuality ?? "none";
        // Documented V3.4 contract (README, RELIABILITY_CHANGELOG_V3_4, CORRECTION_PLAN):
        // a SYNCHRONIZED TEST is blocked unless timing is precise. Arming one on coarse or
        // unconfirmed timing would label the run as UTC-locked evidence that cannot in fact
        // be aligned against other DAQ cards.
        if (recordingMode === "synchronized" && timingQuality !== "precise") {
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "error",
            code: "SYNCHRONIZED_RECORDING_BLOCKED_TIMING",
            message: `UTC-locked capture was not started because the timing grade is ${String(timingQuality).toUpperCase()} instead of PRECISE.`,
            recommendedAction: "Wait for an accuracy-confirmed SBG UTC/PPS reference (timing grade PRECISE), or use DIAGNOSTIC CAPTURE for coarse-timed hardware and visual checks."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          sendCommandResult(ws, msg, false, event.message);
          break;
        }
        sessionStore.setExperimentalSetup(currentExperimentalSetup);
        sessionStore.setAcquisitionSetup({
          serialPort: currentConfig.serial.defaultPort,
          baudRate: currentConfig.serial.defaultBaudRate,
          dataBits: currentConfig.serial.dataBits,
          parity: currentConfig.serial.parity,
          stopBits: currentConfig.serial.stopBits,
          pashrVariant: currentConfig.telemetry.pashrVariant,
          staleAfterMs: currentConfig.telemetry.staleAfterMs,
          detectedProtocolAtStart: normalizer.protocol
        });
        sessionStore.setTimingPolicy({
          preferredBasis,
          qualityAtStart: timingQuality,
          note: timingQuality === "precise"
            ? "Absolute SBG device UTC microsecond time is the scientific alignment clock."
            : timingQuality === "utc-unconfirmed"
              ? "Absolute SBG UTC is present but accuracy is not confirmed; verify synchronization before phase-sensitive analysis."
              : timingQuality === "device-relative"
                ? "SBG microsecond device time is available only as a relative clock until UTC_TIME becomes usable."
                : "ASCII timing uses host serial-chunk receive time. It is suitable for coarse chronology only and must not be used as a per-sample phase/RAO clock."
        });
        let meta;
        try {
          meta = sessionStore.startSession(msg.deviceLabel, msg.operatorNote, recordingMode);
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "error",
            code: "RECORDING_START_STORAGE_FAILED",
            message: `Recording could not start because the session evidence files could not be created: ${message}`,
            recommendedAction: "Check storage path, permissions and disk health before retrying. No run was armed."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          sendCommandResult(ws, msg, false, event.message);
          break;
        }
        serialLossHandledSessionId = undefined;
        for (const event of currentDiagnostics) sessionStore.appendDiagnostic(event);
        // Guarantee this run's own evidence records defaulted physical metadata even if the
        // periodic diagnostics sweep has not yet published the standing condition.
        const setupLoadEvent = experimentalSetupLoadDiagnostic();
        if (setupLoadEvent) {
          const setupLoadCode = setupLoadEvent.code;
          if (!currentDiagnostics.some((event) => event.code === setupLoadCode)) {
            sessionStore.appendDiagnostic(setupLoadEvent);
            server.broadcast({ type: "diagnostic", event: setupLoadEvent });
          }
        }
        const missingSetup = missingExperimentalSetupFields(currentExperimentalSetup);
        if (missingSetup.length > 0) {
          const setupWarning: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "warning",
            code: "EXPERIMENT_SETUP_INCOMPLETE",
            message: `Session started with missing physical metadata: ${missingSetup.join(", ")}.`,
            recommendedAction: "Complete measured draft/water conditions and CG/SBG/monitoring-point coordinates before interpreting the run as a fully calibrated physical experiment."
          };
          sessionStore.appendDiagnostic(setupWarning);
          server.broadcast({ type: "diagnostic", event: setupWarning });
        }
        for (const issue of setupIssues) {
          const event: DiagnosticEvent = { timestampMs: Date.now(), ...issue };
          sessionStore.appendDiagnostic(event);
          server.broadcast({ type: "diagnostic", event });
        }
        if (recordingMode === "diagnostic" && timingQuality !== "precise") {
          const timingWarning: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "warning",
            code: "DIAGNOSTIC_CAPTURE_NON_PRECISE_TIMING",
            message: `Diagnostic capture started with timing grade ${String(timingQuality).toUpperCase()}. Cross-DAQ sub-second alignment is not guaranteed.`,
            recommendedAction: "Do not use this run for phase/RAO or multi-card time alignment unless a precise external timing relationship is established independently."
          };
          sessionStore.appendDiagnostic(timingWarning);
          server.broadcast({ type: "diagnostic", event: timingWarning });
        }
        console.log(`[Recording] Started session ${meta.id}`);
        broadcastConnectionState();
        server.broadcast({ type: "sessionsList", sessions: sessionStore.listSessions() });
        sendCommandResult(ws, msg, true, `Recording started: ${meta.id}`, meta.id);
        break;
      }

      case "stopRecording": {
        if (!sessionStore.activeSession) {
          sendCommandResult(ws, msg, false, "No active recording exists to stop.");
          break;
        }
        let ended;
        try {
          ended = sessionStore.endSession();
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "error",
            code: "SESSION_FINALIZE_FAILED",
            message: `Recording was disarmed but the final session manifest could not be committed: ${message}`,
            recommendedAction: "Treat this run as incomplete until the evidence directory is inspected. Preserve raw/NDJSON/CSV files and check disk health before another run."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          server.broadcast({ type: "sessionsList", sessions: sessionStore.listSessions() });
          broadcastConnectionState();
          sendCommandResult(ws, msg, false, event.message);
          break;
        }
        console.log(`[Recording] Ended session ${ended?.id}`);
        broadcastConnectionState();
        server.broadcast({ type: "sessionsList", sessions: sessionStore.listSessions() });
        sendCommandResult(ws, msg, true, `Recording closed and manifest saved: ${ended?.id ?? "unknown session"}`, ended?.id);
        break;
      }

      case "appendValidationMarker": {
        const active = sessionStore.activeSession;
        if (!active) {
          sendCommandResult(ws, msg, false, "No active recording exists for a validation marker.");
          break;
        }
        const timestampMs = Date.now();
        const marker: GuidedValidationMarker = {
          ...msg.marker,
          timestampMs,
          elapsedS: Math.max(0, (timestampMs - active.startedAtMs) / 1000)
        };
        if (!sessionStore.appendValidationMarker(marker)) {
          const detail = sessionStore.storageWriteError?.message ?? "The validation marker could not be written.";
          abortRecordingForStorageFailure("VALIDATION_MARKER_STORAGE_FAILED", new Error(detail));
          sendCommandResult(ws, msg, false, `Validation marker was not saved: ${detail}`, active.id);
          break;
        }
        sendCommandResult(ws, msg, true, `Validation marker saved: ${marker.testId}/${marker.action}.`, active.id);
        break;
      }

      case "setSerial": {
        if (sessionStore.activeSession) {
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "warning",
            code: "ACQUISITION_CONFIG_LOCKED",
            message: "Serial and PASHR configuration cannot be changed while a session is recording.",
            recommendedAction: "Stop the current recording, change the acquisition configuration, then start a new session."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          break;
        }
        applyConfigPatch(currentConfig, {
          serial: {
            defaultPort: msg.port,
            defaultBaudRate: msg.baudRate,
            parity: msg.parity ?? currentConfig.serial.parity,
            dataBits: msg.dataBits ?? currentConfig.serial.dataBits,
            stopBits: msg.stopBits ?? currentConfig.serial.stopBits
          },
          ...(msg.pashrVariant ? { telemetry: { pashrVariant: msg.pashrVariant } } : {})
        });
        normalizer.setPashrVariant(currentConfig.telemetry.pashrVariant);
        sessionStore.setPashrVariant(currentConfig.telemetry.pashrVariant);
        await setupSerialPort(currentConfig.serial.defaultPort, currentConfig.serial.defaultBaudRate, currentConfig.serial.parity);
        break;
      }

      case "setExperimentalSetup": {
        if (sessionStore.activeSession) {
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "warning",
            code: "EXPERIMENT_SETUP_LOCKED",
            message: "Experimental setup cannot be changed while a session is recording.",
            recommendedAction: "Stop the current recording, update the setup, then start a new session."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          break;
        }
        const nextSetup = cloneExperimentalSetup(msg.setup);
        const blockingIssues = experimentalSetupIssues(nextSetup).filter((issue) => issue.severity === "error");
        if (blockingIssues.length > 0) {
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "error",
            code: "EXPERIMENT_SETUP_REJECTED",
            message: `Experimental setup was not saved: ${blockingIssues.map((issue) => `${issue.code}: ${issue.message}`).join(" | ")}`,
            recommendedAction: "Correct the inconsistent physical measurements/references, then save again."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          break;
        }
        try {
          saveExperimentalSetupSync(experimentalSetupPath, nextSetup);
          currentExperimentalSetup = nextSetup;
          // The operator has now supplied a valid setup, so the unreadable-file condition is cleared.
          experimentalSetupLoadError = undefined;
          normalizer.setShipMotionMonitoringMode(currentExperimentalSetup.shipMotionMonitoringMode ?? "unknown");
          sessionStore.setExperimentalSetup(currentExperimentalSetup);
          broadcastConnectionState();
        } catch (err: unknown) {
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "error",
            code: "EXPERIMENT_SETUP_SAVE_FAILED",
            message: `Experimental setup was not changed because it could not be persisted: ${err instanceof Error ? err.message : String(err)}`,
            recommendedAction: "Check disk permissions/health, then save the setup again before recording."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
        }
        break;
      }

      case "setEthernet":
        applyConfigPatch(currentConfig, { ethernet: { defaultTargetUrl: msg.targetUrl } });
        ethClient.setTargetUrl(currentConfig.ethernet.defaultTargetUrl);
        await pollEthernet();
        break;

      case "startReplay": {
        if (sessionStore.activeSession) {
          const event: DiagnosticEvent = {
            timestampMs: Date.now(),
            severity: "warning",
            code: "REPLAY_BLOCKED_DURING_RECORDING",
            message: "Replay cannot take ownership of the dashboard while a scientific recording is active.",
            recommendedAction: "Stop the current recording before starting replay, so the operator cannot accidentally hide live vessel motion."
          };
          server.sendToClient(ws, { type: "diagnostic", event });
          break;
        }
        const sameLoadedSession = replayEngine.status.sessionId === msg.sessionId;
        if (sameLoadedSession || replayEngine.loadSession(msg.sessionId)) {
          replayExclusive = true;
          broadcastConnectionState();
          replayEngine.play(msg.speed ?? 1);
        }
        break;
      }

      case "pauseReplay":
        if (sessionStore.activeSession) {
          server.sendToClient(ws, { type: "diagnostic", event: replayBlockedDiagnostic("pause") });
          break;
        }
        replayEngine.pause();
        break;

      case "seekReplay":
        if (sessionStore.activeSession) {
          server.sendToClient(ws, { type: "diagnostic", event: replayBlockedDiagnostic("seek") });
          break;
        }
        replayEngine.seek(msg.progress);
        break;

      case "stopReplay":
        if (sessionStore.activeSession) {
          server.sendToClient(ws, { type: "diagnostic", event: replayBlockedDiagnostic("stop") });
          break;
        }
        replayEngine.stop();
        replayExclusive = false;
        broadcastConnectionState();
        server.broadcast({ type: "motionState", state: liveFusion.snapshot(Date.now()) });
        break;
    }
  }

  server.on("clientConnected", (ws: WebSocket) => {
    console.log("[WS] Dashboard client connected.");
    server.sendToClient(ws, { type: "connectionState", state: getUpdatedConnectionState() });
    server.sendToClient(ws, { type: "sessionsList", sessions: sessionStore.listSessions() });
    server.sendToClient(ws, { type: "replayStatus", status: replayEngine.status });
    server.sendToClient(ws, { type: "diagnosticsSnapshot", events: currentDiagnostics });
    sendCurrentMotionState(ws);
  });

  try {
    await server.start();
  } catch (err) {
    // The most common field failure is starting a second agent while one is already
    // running. Node's default EADDRINUSE dump is a stack trace that tells the operator
    // nothing about what to do, and the symptom on the dashboard is a healthy-looking UI
    // talking to the OLD process — which silently serves pre-fix code.
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EADDRINUSE") {
      const address = `${currentConfig.server.bindHost}:${currentConfig.server.wsPort}`;
      console.error(`\n[SBG Agent] FAILED: port ${address} is already in use.`);
      console.error("  Another SBG Ops agent is almost certainly already running.");
      console.error("  The dashboard will keep talking to THAT process, which may be running older code.");
      console.error("  Stop it first (taskkill /IM node.exe /FI \"WINDOWTITLE eq *SBG*\" or close its console),");
      console.error(`  or change server.wsPort, then start the agent again.\n`);
    } else {
      console.error("[SBG Agent] FAILED to start the realtime server:", err);
    }
    throw err;
  }
  await setupSerialPort(currentConfig.serial.defaultPort, currentConfig.serial.defaultBaudRate, currentConfig.serial.parity);
  await pollEthernet();
  setInterval(pollEthernet, currentConfig.ethernet.pollIntervalMs);

  // State broadcast also ages live channel freshness even if the serial stream stops.
  setInterval(() => {
    broadcastConnectionState();
    broadcastCurrentMotionState();
  }, 500);

  const shutdown = async (signal: "SIGINT" | "SIGTERM"): Promise<void> => {
    if (isIntentionallyClosing) return;
    console.log(`\n[SBG Agent] Shutting down cleanly after ${signal}...`);
    isIntentionallyClosing = true;
    cancelReconnect();
    if (sessionStore.activeSession) {
      sessionStore.endSession({
        status: "interrupted",
        reason: "process-signal",
        detail: `Agent received ${signal} before the operator stopped recording.`
      });
    }
    await serialReader.close();
    await server.stop();
    process.exit(0);
  };

  process.on("SIGINT", () => { void shutdown("SIGINT"); });
  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
}

function touchesAcquisitionConfig(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const patch = value as Record<string, unknown>;
  return Object.prototype.hasOwnProperty.call(patch, "serial") || Object.prototype.hasOwnProperty.call(patch, "telemetry");
}

main().catch((err) => terminateAfterFatal("main", err));
