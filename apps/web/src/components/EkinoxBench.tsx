import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AttitudeSample,
  CommandResult,
  ConnectionState,
  DiagnosticEvent,
  ExperimentalSetup,
  FusedMotionState,
  PashrVariant,
  RecordingMode,
  ReplayStatus,
  SessionMetadata,
} from "@sbg-ops/types";
import { RealtimeClient } from "../lib/realtimeClient.js";
import { AppShell } from "./AppShell.js";
import { appendTelemetryBatch } from "../lib/telemetryBuffer.js";
import type { AgentLinkStatus } from "../lib/agentEndpoint.js";
import {
  applyZeroToMotionState,
  applyZeroToSamples,
  canZeroAttitude,
  captureAttitudeZero,
  type AttitudeZero,
} from "../lib/attitudeZero.js";

const UI_SAMPLE_FLUSH_MS = 100;
const UI_MOTION_FLUSH_MS = 33;

const AGENT_SOURCE_MTIME = (() => {
  const injected = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_AGENT_SOURCE_MTIME;
  return typeof injected === "string" && injected.length > 0 ? injected : null;
})();

/**
 * Isolated 6-DOF SBG Ekinox instrumentation bench mounted in dedicated Window 2
 * (`?window=ekinox` / `?view=ekinox`) while keeping all live/replay session
 * workflows cleanly separated from the coastal basin Studio.
 */
export function EkinoxApp() {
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
    lastMessageMs: null,
  });
  const [agentStale, setAgentStale] = useState(false);
  const [attitudeZero, setAttitudeZero] = useState<AttitudeZero | null>(null);

  const zeroedSamples = useMemo(
    () => applyZeroToSamples(samples as unknown as Record<string, unknown>[], attitudeZero) as unknown as AttitudeSample[],
    [samples, attitudeZero],
  );
  const zeroedMotionState = useMemo(
    () => applyZeroToMotionState(motionState, attitudeZero),
    [motionState, attitudeZero],
  );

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

  const canZero = canZeroAttitude(attitudeValues);

  const handleZeroAttitude = useCallback(() => {
    const next = captureAttitudeZero(attitudeValues);
    if (next) setAttitudeZero(next);
  }, [attitudeValues]);
  const handleClearZero = useCallback(() => setAttitudeZero(null), []);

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
    const unsubDiagnostics = client.onDiagnostics((events: DiagnosticEvent[]) =>
      setDiagnosticEvents(events.slice(0, 20)),
    );
    const unsubReplay = client.onReplay((status: ReplayStatus) => {
      setReplayStatus(status);
      if (!status.active && status.progressPercent >= 100) {
        pendingSamplesRef.current = [];
        setSamples([]);
      }
    });
    const unsubSessions = client.onSessions((sessList: SessionMetadata[]) => setSessions(sessList));
    const unsubLink = client.onLinkStatus((status) => setLinkStatus(status));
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

  const handleSetSerial = (
    port: string,
    baudRate: number,
    parity: "none" | "even" | "odd",
    pashrVariant: PashrVariant,
  ) => {
    client.send({ type: "setSerial", port, baudRate, parity, pashrVariant });
  };
  const handleSetEthernet = (targetUrl: string) => client.send({ type: "setEthernet", targetUrl });
  const handleSetExperimentalSetup = (setup: ExperimentalSetup) =>
    client.send({ type: "setExperimentalSetup", setup });
  const handleStartRecording = useCallback(
    async (deviceLabel: string, operatorNote: string, recordingMode: RecordingMode): Promise<CommandResult> => {
      const result = await client.sendCommand({ type: "startRecording", deviceLabel, operatorNote, recordingMode });
      if (result.ok) {
        const rest = captureAttitudeZero(attitudeValues);
        if (rest) setAttitudeZero(rest);
      }
      return result;
    },
    [client, attitudeValues],
  );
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
