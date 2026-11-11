import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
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
  SessionMetadata
} from "@sbg-ops/types";
import { Columns2, Maximize2, PanelBottom, Power, Square } from "lucide-react";
import { VesselMotionViewport, type ViewportPose } from "./VesselMotionViewport";
import { TelemetryGraphs } from "./TelemetryGraphs";
import { ConnectionPanel } from "./ConnectionPanel";
import { ExperimentalSetupPanel } from "./ExperimentalSetupPanel";
import { InstrumentHeader } from "./shell/InstrumentHeader";
import { ProvenanceStack } from "./shell/ProvenanceStack";
import { RecordingPanel } from "./shell/RecordingPanel";
import { ExtremaPanel } from "./shell/ExtremaPanel";
import { SeakeepingPanel } from "./shell/SeakeepingPanel";
import { MooringPanel } from "./shell/MooringPanel";
import { ImuPanel } from "./shell/ImuPanel";
import { SetupPanel } from "./shell/SetupPanel";
import { SlideOver } from "./shell/SlideOver";
import { PanelErrorBoundary } from "./PanelErrorBoundary";
import { GraphsSplitter } from "./shell/GraphsSplitter";
import { DiagnosticsWorkspace } from "./shell/DiagnosticsWorkspace";
import { SessionsWorkspace } from "./shell/SessionsWorkspace";
import { AcquisitionBadge } from "./shell/TrustPrimitives";
import type { AgentLinkStatus } from "../lib/agentEndpoint";
import type { AttitudeZero } from "../lib/attitudeZero";
import type { Workspace } from "./shell/WorkspaceTabs";
import type { ChannelKey } from "../lib/channelDisplay";
import { formatDuration } from "../lib/fieldDashboard";
import { useDerivedTelemetry, useRenderClock, type ChannelRow } from "../lib/useDerivedTelemetry";
import { useThemeMode } from "../lib/useThemeMode";
import { agentHttpBase } from "../lib/agentEndpoint";
import { LiveAnnouncer, deriveAnnouncements } from "./shell/LiveAnnouncer";

/**
 * Application shell — composition only.
 *
 * This file used to be 814 lines and held the derivation, the formatting and four
 * simultaneous layout toggles. All the derivation now lives in `useDerivedTelemetry`,
 * which is what makes the fabricated readouts impossible rather than merely removed: a
 * component that can only read from the hook has nothing to substitute a default from.
 *
 * The layout matrix is collapsed too. `railCollapsed`, `layoutMode`, `signalsFocus` and
 * `fullscreen3d` were four independent booleans — sixteen layout states, of which perhaps
 * three were ever intended. They become one named `FocusMode` plus fullscreen, which is a
 * browser mode rather than a layout of ours.
 */

interface AppShellProps {
  samples: AttitudeSample[];
  motionState: FusedMotionState | null;
  connectionState: ConnectionState | null;
  diagnosticEvents: DiagnosticEvent[];
  sessions: SessionMetadata[];
  replayStatus: ReplayStatus | null;
  wsConnected: boolean;
  /** Why the agent link is up, down, or reconnecting. */
  linkStatus: AgentLinkStatus;
  /** True when the connected agent was built from different source than this page. */
  agentStale: boolean;
  /** Operator-set test datum (attitude zero), or null when the instrument's own angles are shown. */
  attitudeZero: AttitudeZero | null;
  /** True only when a full attitude (roll + pitch + heading) is currently available. */
  canZero: boolean;
  onZeroAttitude: () => void;
  onClearAttitudeZero: () => void;
  onSetSerial: (port: string, baudRate: number, parity: "none" | "even" | "odd", pashrVariant: PashrVariant) => void;
  onSetEthernet: (targetUrl: string) => void;
  onSetExperimentalSetup: (setup: ExperimentalSetup) => void;
  onStartRecording: (label: string, note: string, recordingMode: RecordingMode) => Promise<CommandResult>;
  onStopRecording: () => Promise<CommandResult>;
  onStartReplay: (sessionId: string, speed: number) => void;
  onPauseReplay: () => void;
  onSeekReplay: (ratio: number) => void;
  onStopReplay: () => void;
}

/**
 * Named layouts, mutually exclusive.
 *   balanced — stage, channels, traces and the four cards
 *   stage    — the basin fills the window; channels stay, everything else folds
 *   traces   — the plots fill the window
 */
type FocusMode = "balanced" | "stage" | "traces";

const AGENT_HTTP_BASE = agentHttpBase();
const DEFAULT_RUN_LABEL = "LEM-INT-MOUVEMENT";

export function AppShell(props: AppShellProps) {
  const { samples, motionState, connectionState, diagnosticEvents, sessions, replayStatus, wsConnected, linkStatus, agentStale, attitudeZero, canZero, onZeroAttitude, onClearAttitudeZero } = props;

  const [workspace, setWorkspace] = useState<Workspace>("live");
  const [focus, setFocus] = useState<FocusMode>("balanced");
  const [graphsHeight, setGraphsHeight] = useState(168);
  const [acquisitionOpen, setAcquisitionOpen] = useState(false);
  const [runLabel, setRunLabel] = useState(DEFAULT_RUN_LABEL);
  const [runNote, setRunNote] = useState("");
  const [recordingMode, setRecordingMode] = useState<RecordingMode>("diagnostic");
  const [stopRequested, setStopRequested] = useState(false);
  const [recentSessionId, setRecentSessionId] = useState<string | undefined>(undefined);
  const [copiedPath, setCopiedPath] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [stage3dEnabled, setStage3dEnabled] = useState(true);
  const [commandFeedback, setCommandFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const lastActiveSessionIdRef = useRef<string | undefined>(undefined);
  const stageRef = useRef<HTMLElement | null>(null);

  const { mode: themeMode, cycle: cycleTheme } = useThemeMode();
  const nowMs = useRenderClock();

  const recording = connectionState?.isRecording ?? false;
  const activeSessionId = connectionState?.activeSessionId;
  const replayActive = connectionState?.streamMode === "replay";
  const preflight = connectionState?.recordingPreflight;

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  // Track which session the operator should be looking at: the running one, or the last
  // one to reach a terminal state so the path and artefacts stay on screen after a stop.
  useEffect(() => {
    if (activeSessionId) {
      lastActiveSessionIdRef.current = activeSessionId;
      setRecentSessionId(activeSessionId);
      setStopRequested(false);
      return;
    }
    const previousId = lastActiveSessionIdRef.current;
    if (!recording && previousId) {
      const terminal = sessions.find((session) => session.id === previousId && session.completionStatus !== "recording");
      if (terminal) {
        setRecentSessionId(terminal.id);
        lastActiveSessionIdRef.current = undefined;
        setStopRequested(false);
      }
    }
  }, [activeSessionId, recording, sessions]);

  const activeSession = activeSessionId ? sessions.find((session) => session.id === activeSessionId) : undefined;
  const recentSession = recentSessionId ? sessions.find((session) => session.id === recentSessionId) : undefined;
  const displayedSession = activeSession ?? recentSession;

  const derived = useDerivedTelemetry(
    {
      samples,
      motionState,
      connectionState,
      diagnosticEvents,
      sessions,
      replayStatus,
      wsConnected,
      stopRequested,
      displayedSession,
      activeSession
    },
    nowMs
  );

  const pose = useMemo(() => viewportPose(derived.channels), [derived.channels]);
  const visualQuality = motionState?.quality ?? derived.latestSample?.quality ?? "unknown";

  const handleStartRecording = useCallback(async () => {
    if (recording || stopRequested) return;
    if (preflight && !preflight.ready) {
      const failed = preflight.checks.filter((check) => check.blocking && !check.ok);
      setCommandFeedback({
        ok: false,
        message: failed.map((check) => check.message).join(" · ") || "Recording preflight is not ready."
      });
      return;
    }
    setRecentSessionId(undefined);
    setStopRequested(false);
    setCommandFeedback(null);
    const result = await props.onStartRecording(runLabel.trim() || DEFAULT_RUN_LABEL, runNote.trim(), recordingMode);
    setCommandFeedback({ ok: result.ok, message: result.message });
  }, [preflight, props, recording, recordingMode, runLabel, runNote, stopRequested]);

  const handleStopRecording = useCallback(async () => {
    if (!recording || stopRequested) return;
    setStopRequested(true);
    const result = await props.onStopRecording();
    setCommandFeedback({ ok: result.ok, message: result.message });
    if (!result.ok) setStopRequested(false);
  }, [props, recording, stopRequested]);

  const handleCopyPath = useCallback(async () => {
    if (!derived.displayedSession) return;
    try {
      await navigator.clipboard.writeText(derived.sessionPath);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 2000);
    } catch {
      setCopiedPath(false);
    }
  }, [derived.displayedSession, derived.sessionPath]);

  const toggleFullscreen = useCallback(async () => {
    if (!stage3dEnabled) return;
    try {
      if (document.fullscreenElement === stageRef.current) await document.exitFullscreen();
      else await stageRef.current?.requestFullscreen();
    } catch {
      // The browser refuses outside a user gesture or in an embedded frame; the layout
      // buttons remain the fallback, so there is nothing to report.
    }
  }, [stage3dEnabled]);

  const handle3dRenderFailure = useCallback(() => {
    setStage3dEnabled(false);
  }, []);

  const dashboardStyle = { ["--graphs-row" as const]: `${graphsHeight}px` } as CSSProperties;

  return (
    <div className="instrument-app">
      {/*
        State changes are announced, sample values are not. At 200 Hz a polite region fed by
        the readouts would never drain, so the reader would narrate a meaningless fraction of
        the numbers while an actual link loss went unheard. This announces the discrete events
        an operator must act on: link loss, timing degradation, stale channels, sequence gaps.
      */}
      <LiveAnnouncer
        announcements={deriveAnnouncements({
          recording,
          recordingSessionId: activeSessionId,
          replaying: replayActive,
          connectionState: wsConnected ? (agentStale ? "stale" : "connected") : "disconnected",
          timingQuality: derived.latestSample?.timingQuality,
          staleChannelCount: derived.channels.filter((row) => row.display.state === "stale").length,
          gapCount: derived.packets.dropped ?? 0
        })}
      />
      <InstrumentHeader
        workspace={workspace}
        onWorkspaceChange={setWorkspace}
        derived={derived}
        connectionState={connectionState}
        wsConnected={wsConnected}
        stopRequested={stopRequested}
        onStopRecording={handleStopRecording}
        onOpenAcquisition={() => setAcquisitionOpen(true)}
        themeMode={themeMode}
        onCycleTheme={cycleTheme}
      />

      {workspace === "live" && (
        <main
          className={`field-dashboard focus-${focus}`}
          style={dashboardStyle}
          id="workspace-panel-live"
          role="tabpanel"
          aria-labelledby="workspace-tab-live"
          tabIndex={-1}
        >
          <section ref={stageRef} className="stage-panel">
            {stage3dEnabled ? (
              // The viewport is the most failure-prone panel in the app: it runs a WebGL
              // render loop over agent-supplied poses, so a single NaN or a context loss can
              // throw. Guarded independently so a rendering fault leaves the acquisition
              // controls, the timing panel and the extrema table fully usable.
              <PanelErrorBoundary name="Vue 3D du navire" resetKey={displayedSession?.id ?? "no-session"}>
                <VesselMotionViewport
                  pose={pose}
                  integrity={derived.pose}
                  quality={visualQuality}
                  experimentalSetup={derived.motionExperimentalSetup}
                  onRenderFailure={handle3dRenderFailure}
                />
              </PanelErrorBoundary>
            ) : (
              <div className="vessel-viewport vessel-viewport-off" role="status">
                <Power size={22} aria-hidden />
                <strong>3D rendering paused</strong>
                <span>Acquisition and exports stay active.</span>
              </div>
            )}

            {/* Fullscreen hides the header and the rail, so the state they carry is
                re-shown here — and only here, so the normal layout states it once. */}
            {fullscreen && (
              <div className="stage-fullscreen-status">
                <AcquisitionBadge mode={derived.acquisitionMode} />
                <span className={`recording-state-chip recording-${derived.recordingState}`}>
                  {derived.recordingState === "recording" ? `Recording · ${formatDuration(derived.recordingElapsedMs)}` : derived.recordingState}
                </span>
                {derived.recordingState === "recording" && (
                  <button className="action danger" type="button" disabled={stopRequested} onClick={handleStopRecording}>
                    <Square size={14} aria-hidden />
                    <span>Stop recording</span>
                  </button>
                )}
              </div>
            )}

            <div className="stage-layout-controls" role="group" aria-label="Layout">
              <button
                type="button"
                className={focus === "balanced" ? "active" : ""}
                aria-pressed={focus === "balanced"}
                aria-label="Balanced layout"
                onClick={() => setFocus("balanced")}
                title="Stage, channels, traces and summary cards together"
              >
                <Columns2 size={14} aria-hidden />
              </button>
              <button
                type="button"
                className={focus === "stage" ? "active" : ""}
                aria-pressed={focus === "stage"}
                aria-label="Stage layout"
                onClick={() => setFocus("stage")}
                title="Give the basin the whole window"
              >
                <Maximize2 size={14} aria-hidden />
              </button>
              <button
                type="button"
                className={focus === "traces" ? "active" : ""}
                aria-pressed={focus === "traces"}
                aria-label="Traces layout"
                onClick={() => setFocus("traces")}
                title="Give the traces the whole window"
              >
                <PanelBottom size={14} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setStage3dEnabled((current) => !current)}
                className={stage3dEnabled ? "" : "active"}
                aria-pressed={!stage3dEnabled}
                title={stage3dEnabled ? "Stop 3D rendering" : "Start 3D rendering"}
                aria-label={stage3dEnabled ? "Stop 3D rendering" : "Start 3D rendering"}
              >
                <Power size={14} aria-hidden />
              </button>
              <button type="button" onClick={toggleFullscreen} disabled={!stage3dEnabled} title="Toggle fullscreen for the basin view" aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}>
                <Maximize2 size={14} aria-hidden />
              </button>
            </div>
          </section>

          <aside className="operator-rail">
            <ProvenanceStack
              derived={derived}
              attitudeZero={attitudeZero}
              canZero={canZero}
              onZero={onZeroAttitude}
              onClearZero={onClearAttitudeZero}
            />
            <RecordingPanel
              derived={derived}
              preflight={preflight}
              runLabel={runLabel}
              runNote={runNote}
              recordingMode={recordingMode}
              stopRequested={stopRequested}
              replayActive={replayActive}
              copiedPath={copiedPath}
              commandFeedback={commandFeedback}
              onRunLabelChange={setRunLabel}
              onRunNoteChange={setRunNote}
              onRecordingModeChange={setRecordingMode}
              onStart={handleStartRecording}
              onStop={handleStopRecording}
              onCopyPath={handleCopyPath}
              onOpenSessions={() => setWorkspace("sessions")}
            />
          </aside>

          <section className="field-graphs">
            <GraphsSplitter height={graphsHeight} onHeightChange={setGraphsHeight} />
            <TelemetryGraphs
              samples={samples}
              focused={focus === "traces"}
              onFocusToggle={() => setFocus((current) => (current === "traces" ? "balanced" : "traces"))}
            />
          </section>

          <section className="field-cards" aria-label="Acquisition summary">
            <ImuPanel samples={samples} />
            <ExtremaPanel derived={derived} />
            {/* La prédiction est placée à côté des extrema mesurés, jamais à leur
                place : le laboratoire doit voir les deux dans le même regard. */}
            <SeakeepingPanel derived={derived} />
            {/* La tension d'aussière est CALCULÉE, pas mesurée : aucune cellule de
                charge n'est installée sur les bouts. La carte le dit sur chaque
                ligne et nomme le modèle employé — une zone quand la ligne reste
                suspendue, deux zones quand elle repose sur le fond — parce que les
                deux ne donnent pas la même tension, et qu'un nombre sans son modèle
                n'est pas un résultat.
                La profondeur vient de la configuration de l'essai quand elle est
                connue — jamais d'une constante supposée. Sans elle, la carte
                n'invente pas de fond : elle affiche l'absence. */}
            <MooringPanel waterDepthM={derived.experimentalSetup?.waterDepthM} />
            <SetupPanel derived={derived} onEditSetup={() => setAcquisitionOpen(true)} />
          </section>
        </main>
      )}

      {workspace === "diagnostics" && (
        <DiagnosticsWorkspace diagnosticEvents={diagnosticEvents} connectionState={connectionState} samples={samples} derived={derived} linkStatus={linkStatus} agentStale={agentStale} />
      )}

      {workspace === "sessions" && (
        <SessionsWorkspace
          sessions={sessions}
          replayStatus={replayStatus}
          connectionState={connectionState}
          recording={recording}
          agentHttpBase={AGENT_HTTP_BASE}
          onStartReplay={props.onStartReplay}
          onPauseReplay={props.onPauseReplay}
          onSeekReplay={props.onSeekReplay}
          onStopReplay={props.onStopReplay}
        />
      )}

      <footer className="instrument-footer">
        <span>Body frame: +X forward · +Y starboard · +Z down (NED). Heave is positive down.</span>
        <span>{modelSummary(derived.experimentalSetup)}</span>
      </footer>

      <SlideOver
        open={acquisitionOpen}
        title="Acquisition and physical setup"
        description="Configure the link and record the physical facts of the test. Recording itself stays on the live dashboard."
        onClose={() => setAcquisitionOpen(false)}
      >
        <ConnectionPanel state={connectionState} onSetSerial={props.onSetSerial} onSetEthernet={props.onSetEthernet} />
        <ExperimentalSetupPanel
          setup={derived.experimentalSetup}
          locked={connectionState?.experimentalSetupLocked ?? false}
          onSave={props.onSetExperimentalSetup}
        />
      </SlideOver>
    </div>
  );
}

/**
 * Nullable pose for the viewport.
 *
 * `display.value` is absent exactly when no source has supplied the channel, so `null`
 * here means "no measurement" and never "zero". The old shell wrote `roll?.value ?? 0`,
 * which rendered a dead sensor as a perfectly level vessel.
 */
function viewportPose(channels: ChannelRow[]): ViewportPose {
  const valueOf = (key: ChannelKey): number | null => {
    const row = channels.find((candidate) => candidate.descriptor.key === key);
    return row?.display.value ?? null;
  };
  return {
    rollDeg: valueOf("rollDeg"),
    pitchDeg: valueOf("pitchDeg"),
    yawDeg: valueOf("yawDeg"),
    heaveM: valueOf("heaveM"),
    surgeM: valueOf("surgeM"),
    swayM: valueOf("swayM")
  };
}

/** The footer states the model or states that there is no model — never `?? 4.0`. */
function modelSummary(setup: ExperimentalSetup | undefined): string {
  if (!setup) return "No experimental setup entered for this session";
  return `Model 1:${setup.scaleRatio} · ${setup.modelLengthM.toFixed(3)} m × ${setup.modelBeamM.toFixed(3)} m`;
}
