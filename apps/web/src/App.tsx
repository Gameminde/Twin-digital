import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AttitudeSample,
  CommandResult,
  DiagnosticEvent,
  ConnectionState,
  ExperimentalSetup,
  FusedMotionState,
  PashrVariant,
  RecordingMode,
  ReplayStatus,
  SessionMetadata
} from "@sbg-ops/types";
import { RealtimeClient } from "./lib/realtimeClient.js";
import { AppShell } from "./components/AppShell.js";
import { appendTelemetryBatch } from "./lib/telemetryBuffer.js";
import type { AgentLinkStatus } from "./lib/agentEndpoint.js";
import {
  applyZeroToMotionState,
  applyZeroToSamples,
  canZeroAttitude,
  captureAttitudeZero,
  type AttitudeZero
} from "./lib/attitudeZero.js";

const UI_SAMPLE_FLUSH_MS = 100;
const UI_MOTION_FLUSH_MS = 33;

/**
 * The agent source revision this web bundle was built against, injected by Vite from
 * `apps/agent/src/ws/realtimeServer.ts`'s mtime. The running agent reports its own mtime
 * of the same file. Equal => the dashboard is talking to an agent built from this code.
 * Different => a stale agent process is holding the port, and the dashboard is silently
 * running old logic. That is the failure mode where a fix appears to do nothing.
 */
const AGENT_SOURCE_MTIME = (() => {
  const injected = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_AGENT_SOURCE_MTIME;
  return typeof injected === "string" && injected.length > 0 ? injected : null;
})();

export function App() {
  const [samples, setSamples] = useState<AttitudeSample[]>([]);
  const [motionState, setMotionState] = useState<FusedMotionState | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState | null>(null);
  const [diagnosticEvents, setDiagnosticEvents] = useState<DiagnosticEvent[]>([]);
  const [sessions, setSessions] = useState<SessionMetadata[]>([]);
  const [replayStatus, setReplayStatus] = useState<ReplayStatus | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [linkStatus, setLinkStatus] = useState<AgentLinkStatus>({
    phase: "closed",
    reason: "",
    attempts: 0,
    retryInMs: null,
    lastOpenMs: null,
    lastMessageMs: null
  });
  const [agentStale, setAgentStale] = useState(false);
  /** Operator-set test datum. Applied to DISPLAY only; recorded files stay raw. */
  const [attitudeZero, setAttitudeZero] = useState<AttitudeZero | null>(null);

  // The datum is applied ONCE, here, so every consumer below — channel readouts, traces,
  // extrema, zero crossings, the 3D viewport — sees the same numbers. Applying it in each
  // view instead is how a dashboard ends up plotting zeroed roll beside a live raw yaw.
  const zeroedSamples = useMemo(
    () => applyZeroToSamples(samples as unknown as Record<string, unknown>[], attitudeZero) as unknown as AttitudeSample[],
    [samples, attitudeZero]
  );
  const zeroedMotionState = useMemo(
    () => applyZeroToMotionState(motionState, attitudeZero),
    [motionState, attitudeZero]
  );

  // The fused motion state stores each channel as a reading OBJECT
  // ({ value, ageMs, stale, source }), so the numbers the tare needs must be lifted out
  // before they are tested or captured. Passing the objects straight to canZeroAttitude
  // made it always false and left the Zero control permanently disabled.
  const attitudeValues = useMemo(() => {
    const state = zeroedMotionState as unknown as Record<string, unknown> | null;
    const lift = (key: string): number | undefined => {
      const channel = state?.[key];
      if (typeof channel === "number") return channel;
      if (channel && typeof channel === "object" && typeof (channel as { value?: unknown }).value === "number") {
        return (channel as { value: number }).value;
      }
      return undefined;
    };
    return { rollDeg: lift("rollDeg"), pitchDeg: lift("pitchDeg"), yawDeg: lift("yawDeg") };
  }, [zeroedMotionState]);

  // A zero is armed as soon as any gravity-referenced angle (roll or pitch) is present.
  // Heading is suppressed without a GNSS lock, so a table-top unit can still be zeroed
  // on roll/pitch alone; the datum simply carries no heading component.
  const canZero = canZeroAttitude(attitudeValues);

  const handleZeroAttitude = useCallback(() => {
    const next = captureAttitudeZero(attitudeValues);
    if (next) setAttitudeZero(next);
  }, [attitudeValues]);
  const handleClearZero = useCallback(() => setAttitudeZero(null), []);

  // The agent remains the scientific source of truth. These refs only coalesce browser
  // rendering work so the UI does not re-render the entire dashboard for every 40–200 Hz frame.
  const pendingSamplesRef = useRef<AttitudeSample[]>([]);
  const sampleFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingMotionRef = useRef<FusedMotionState | null>(null);
  const motionFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const client = useMemo(() => new RealtimeClient(), []);

  useEffect(() => {
    client.connect();

    const flushSamples = () => {
      sampleFlushTimerRef.current = null;
      const batch = pendingSamplesRef.current;
      pendingSamplesRef.current = [];
      if (batch.length > 0) setSamples((prev) => appendTelemetryBatch(prev, batch));
    };

    const scheduleSampleFlush = () => {
      if (sampleFlushTimerRef.current) return;
      sampleFlushTimerRef.current = setTimeout(flushSamples, UI_SAMPLE_FLUSH_MS);
    };

    const flushMotion = () => {
      motionFlushTimerRef.current = null;
      if (pendingMotionRef.current) setMotionState(pendingMotionRef.current);
    };

    const scheduleMotionFlush = () => {
      if (motionFlushTimerRef.current) return;
      motionFlushTimerRef.current = setTimeout(flushMotion, UI_MOTION_FLUSH_MS);
    };

    const unsubSample = client.onSample((sample: AttitudeSample) => {
      pendingSamplesRef.current.push(sample);
      scheduleSampleFlush();
    });
    const unsubMotion = client.onMotionState((state: FusedMotionState) => {
      pendingMotionRef.current = state;
      scheduleMotionFlush();
    });
    const unsubState = client.onState((state: ConnectionState) => {
      setConnectionState(state);
      setWsConnected(true);
    });
    const unsubDiag = client.onDiagnostic((event: DiagnosticEvent) => {
      setDiagnosticEvents((prev) => {
        const exists = prev.some((e) => e.code === event.code);
        if (exists) return prev.map((e) => (e.code === event.code ? event : e));
        return [event, ...prev].slice(0, 20);
      });
    });
    const unsubDiagnostics = client.onDiagnostics((events: DiagnosticEvent[]) => setDiagnosticEvents(events.slice(0, 20)));
    const unsubReplay = client.onReplay((status: ReplayStatus) => {
      setReplayStatus(status);
      if (!status.active && status.progressPercent >= 100) {
        pendingSamplesRef.current = [];
        setSamples([]);
      }
    });
    const unsubSessions = client.onSessions((sessList: SessionMetadata[]) => setSessions(sessList));

    // Surface WHY the link is unhealthy, not just that it is. A bare "disconnected" pill
    // is the single most common frontend/backend complaint, and the browser deliberately
    // hides the reason, so the client has to carry it to the operator.
    const unsubLink = client.onLinkStatus((status) => setLinkStatus(status));
    // A stale agent on the port serves a healthy dashboard running older code, which
    // makes every fix look ineffective. Compare build identities and say so loudly.
    // CRITICAL: the identity must be CLEARED when the link drops. It describes a
    // connection that no longer exists, and a latched "stale" banner over a dead agent
    // tells the operator to restart something that is already stopped.
    const unsubInfo = client.onServerInfo((info) => {
      setAgentStale(AGENT_SOURCE_MTIME !== null && info.buildId !== AGENT_SOURCE_MTIME);
    });
    const clearStaleOnLinkChange = (status: AgentLinkStatus) => {
      if (status.phase !== "open") setAgentStale(false);
    };
    client.onLinkStatus(clearStaleOnLinkChange);

    const interval = setInterval(() => setWsConnected(client.isConnected), 1000);
    return () => {
      unsubSample();
      unsubMotion();
      unsubState();
      unsubDiag();
      unsubDiagnostics();
      unsubReplay();
      unsubSessions();
      unsubLink();
      unsubInfo();
      clearInterval(interval);
      if (sampleFlushTimerRef.current) clearTimeout(sampleFlushTimerRef.current);
      if (motionFlushTimerRef.current) clearTimeout(motionFlushTimerRef.current);
      sampleFlushTimerRef.current = null;
      motionFlushTimerRef.current = null;
      pendingSamplesRef.current = [];
      pendingMotionRef.current = null;
      client.disconnect();
    };
  }, [client]);

  const handleSetSerial = (port: string, baudRate: number, parity: "none" | "even" | "odd", pashrVariant: PashrVariant) => {
    client.send({ type: "setSerial", port, baudRate, parity, pashrVariant });
  };
  const handleSetEthernet = (targetUrl: string) => client.send({ type: "setEthernet", targetUrl });
  const handleSetExperimentalSetup = (setup: ExperimentalSetup) => client.send({ type: "setExperimentalSetup", setup });
  const handleStartRecording = useCallback(async (deviceLabel: string, operatorNote: string, recordingMode: RecordingMode): Promise<CommandResult> => {
    const result = await client.sendCommand({ type: "startRecording", deviceLabel, operatorNote, recordingMode });
    // Auto-capture the rest attitude as the datum the moment a run begins.
    //
    // This is the reference the operator was asking about. The EKF reports attitude
    // against LOCAL GRAVITY, not against the rig, so a unit bolted down with a mounting
    // bias reads a steady non-zero roll. That steady value IS the rig's rest attitude and
    // is the only meaningful zero for a response measurement. Freezing it at the start of
    // the run means every trace is "change from the attitude the boat actually held at
    // rest", and starting a run mid-session no longer inherits whatever the rig happened
    // to be doing a moment earlier. The raw values stay in the recorded files.
    if (result.ok) {
      const rest = captureAttitudeZero(attitudeValues);
      if (rest) setAttitudeZero(rest);
    }
    return result;
  }, [client, attitudeValues]);
  const handleStopRecording = (): Promise<CommandResult> => client.sendCommand({ type: "stopRecording" });
  const handleStartReplay = (sessionId: string, speed: number) => {
    pendingSamplesRef.current = [];
    pendingMotionRef.current = null;
    setSamples([]);
    setMotionState(null);
    client.send({ type: "startReplay", sessionId, speed });
  };
  const handlePauseReplay = () => client.send({ type: "pauseReplay" });
  const handleSeekReplay = (ratio: number) => {
    // Seeking changes acquisition time discontinuously. Start a new UI epoch so
    // old and newly sought samples can never coexist in one chronological plot.
    pendingSamplesRef.current = [];
    pendingMotionRef.current = null;
    setSamples([]);
    setMotionState(null);
    client.send({ type: "seekReplay", progress: ratio });
  };
  const handleStopReplay = () => {
    pendingSamplesRef.current = [];
    setSamples([]);
    client.send({ type: "stopReplay" });
  };

  return (
    <AppShell
      samples={zeroedSamples}
      motionState={zeroedMotionState}
      connectionState={connectionState}
      diagnosticEvents={diagnosticEvents}
      sessions={sessions}
      replayStatus={replayStatus}
      wsConnected={wsConnected}
      linkStatus={linkStatus}
      agentStale={agentStale}
      attitudeZero={attitudeZero}
      canZero={canZero}
      onZeroAttitude={handleZeroAttitude}
      onClearAttitudeZero={handleClearZero}
      onSetSerial={handleSetSerial}
      onSetEthernet={handleSetEthernet}
      onSetExperimentalSetup={handleSetExperimentalSetup}
      onStartRecording={handleStartRecording}
      onStopRecording={handleStopRecording}
      onStartReplay={handleStartReplay}
      onPauseReplay={handlePauseReplay}
      onSeekReplay={handleSeekReplay}
      onStopReplay={handleStopReplay}
    />
  );
}
