import { useEffect, useState } from "react";
import type { AttitudeSample, ConnectionState, ReplayStatus, SessionMetadata } from "@sbg-ops/types";
import { Activity, Anchor, ChevronDown, ChevronUp, Compass, Cable, Pause, Play, SlidersHorizontal, Square } from "lucide-react";
import type { DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { TelemetryGraphs } from "../TelemetryGraphs";
import { ExtremaPanel } from "./ExtremaPanel";
import { GraphsSplitter } from "./GraphsSplitter";
import { ImuPanel } from "./ImuPanel";
import { MooringPanel } from "./MooringPanel";
import { SeakeepingPanel, type SeakeepingSeaState } from "./SeakeepingPanel";
import { SetupPanel } from "./SetupPanel";
import type { LiveMooringLineState } from "./mooringLines3d";

export type TelemetryTabId = "dof6" | "rao" | "mooring" | "setup";
export type Dof6SubView = "traces" | "summary";

export interface TelemetryDrawerProps {
  readonly initialTab?: TelemetryTabId;
  readonly graphsHeight: number;
  readonly onGraphsHeightChange: (next: number) => void;
  readonly focused: boolean;
  readonly onFocusToggle: () => void;
  readonly collapsed?: boolean;
  readonly onCollapseToggle?: () => void;
  readonly samples: AttitudeSample[];
  readonly derived: DerivedTelemetry;
  readonly connectionState: ConnectionState | null;
  readonly sessions: SessionMetadata[];
  readonly replayStatus: ReplayStatus | null;
  readonly recording: boolean;
  readonly seaState: SeakeepingSeaState;
  readonly onSeaStateChange: (next: SeakeepingSeaState) => void;
  readonly slackPercent: number;
  readonly onSlackPercentChange: (next: number) => void;
  readonly liveMooringLines: readonly LiveMooringLineState[];
  readonly onEditSetup: () => void;
  readonly onStartReplay: (sessionId: string, speed: number) => void;
  readonly onPauseReplay: () => void;
  readonly onStopReplay: () => void;
  readonly onOpenSessions: () => void;
}

const TABS: readonly { id: TelemetryTabId; label: string; icon: typeof Activity }[] = [
  { id: "dof6", label: "Courbes 6-DOF", icon: Activity },
  { id: "rao", label: "Spectre & RAO Roulis", icon: Compass },
  { id: "mooring", label: "Amarrage & Caténaire 3D", icon: Anchor },
  { id: "setup", label: "Setup · Série & Replay", icon: SlidersHorizontal },
];

/**
 * Tiroir inférieur à onglets (remplace l'empilement de 5 cartes vides).
 * Garde un encombrement constant à 1366x768 et 1920x1080 tout en offrant
 * tracés 6-DOF, calibration RAO/JONSWAP, caténaires 3D et contrôle série/replay.
 */
export function TelemetryDrawer({
  initialTab = "dof6",
  graphsHeight,
  onGraphsHeightChange,
  focused,
  onFocusToggle,
  collapsed = false,
  onCollapseToggle,
  samples,
  derived,
  connectionState,
  sessions,
  replayStatus,
  recording,
  seaState,
  onSeaStateChange,
  slackPercent,
  onSlackPercentChange,
  liveMooringLines,
  onEditSetup,
  onStartReplay,
  onPauseReplay,
  onStopReplay,
  onOpenSessions,
}: TelemetryDrawerProps) {
  const [activeTab, setActiveTabState] = useState<TelemetryTabId>(initialTab);
  const setActiveTab = (next: TelemetryTabId) => {
    setActiveTabState(next);
    if (collapsed && onCollapseToggle) onCollapseToggle();
  };
  const [dof6View, setDof6View] = useState<Dof6SubView>("traces");
  const [selectedSessionId, setSelectedSessionId] = useState("");

  useEffect(() => {
    if (!sessions.length) {
      setSelectedSessionId("");
      return;
    }
    if (!sessions.some((s) => s.id === selectedSessionId)) {
      setSelectedSessionId(sessions[0].id);
    }
  }, [sessions, selectedSessionId]);

  const serial = connectionState?.serial;
  const ethernet = connectionState?.ethernet;
  const replayPlaying = replayStatus?.active ?? false;
  const replayProgress =
    replayStatus && typeof replayStatus.progressPercent === "number" && Number.isFinite(replayStatus.progressPercent)
      ? replayStatus.progressPercent
      : null;

  return (
    <section className={`telemetry-drawer${collapsed ? " is-collapsed" : ""}`} aria-label="Tiroir de télémétrie et calibration">
      <GraphsSplitter height={graphsHeight} onHeightChange={onGraphsHeightChange} />

      <header className="drawer-header">
        <div className="drawer-tabs" role="tablist" aria-label="Onglets télémétrie et calibration">
          {TABS.map(({ id, label, icon: Icon }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                id={`telemetry-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`telemetry-panel-${id}`}
                className={`drawer-tab${selected ? " active" : ""}`}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={13} aria-hidden />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="drawer-header-meta">
          {activeTab === "dof6" && (
            <div className="drawer-subtoggle" role="group" aria-label="Mode d'affichage 6-DOF">
              <button
                type="button"
                className={dof6View === "traces" ? "active" : ""}
                aria-pressed={dof6View === "traces"}
                onClick={() => setDof6View("traces")}
              >
                Tracés 6-DOF
              </button>
              <button
                type="button"
                className={dof6View === "summary" ? "active" : ""}
                aria-pressed={dof6View === "summary"}
                onClick={() => setDof6View("summary")}
              >
                Extrema &amp; IMU
              </button>
            </div>
          )}
          {activeTab !== "setup" && (
            <button
              type="button"
              className="action quiet drawer-setup-chip"
              onClick={() => setActiveTab("setup")}
              title="Basculer vers le résumé physique, port série et replay"
            >
              Setup : {derived.setupMissing === 0 ? "complet" : `${derived.setupMissing} open`}
            </button>
          )}
          {onCollapseToggle && (
            <button
              type="button"
              className="action quiet drawer-collapse-btn"
              onClick={onCollapseToggle}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand telemetry drawer" : "Collapse telemetry drawer"}
              title={collapsed ? "Expand drawer" : "Collapse drawer to maximize 3D stage"}
            >
              {collapsed ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
            </button>
          )}
        </div>
      </header>

      {!collapsed && (
      <div
        id={`telemetry-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`telemetry-tab-${activeTab}`}
        className={`drawer-body${activeTab === "dof6" && dof6View === "traces" ? " drawer-body-flush" : ""}`}
      >
        {activeTab === "dof6" && dof6View === "traces" && (
          <TelemetryGraphs samples={samples} focused={focused} onFocusToggle={onFocusToggle} />
        )}

        {activeTab === "dof6" && dof6View === "summary" && (
          <div className="drawer-grid-two">
            <div className="drawer-card-compact">
              <ExtremaPanel derived={derived} />
            </div>
            <div className="drawer-card-compact">
              <ImuPanel samples={samples} />
            </div>
          </div>
        )}

        {activeTab === "rao" && (
          <SeakeepingPanel
            derived={derived}
            hsM={seaState.hsM}
            tpS={seaState.tpS}
            dampingRatio={seaState.dampingRatio}
            directionDeg={seaState.directionDeg}
            onSeaStateChange={onSeaStateChange}
            showRaoChart
            compact
          />
        )}

        {activeTab === "mooring" && (
          <MooringPanel
            waterDepthM={derived.experimentalSetup?.waterDepthM}
            slackPercent={slackPercent}
            onSlackPercentChange={onSlackPercentChange}
            liveLines={liveMooringLines}
            compact
          />
        )}

        {activeTab === "setup" && (
          <div className="drawer-grid-three">
            <div className="drawer-card-compact">
              <SetupPanel derived={derived} onEditSetup={onEditSetup} />
            </div>

            <section className="drawer-card-compact" aria-label="Liaison capteur et port série">
              <header className="ops-card-head">
                <div>
                  <h2>Liaison série &amp; agent</h2>
                </div>
                <Cable size={15} className="head-icon" aria-hidden />
              </header>
              <dl className="setup-live-summary">
                <div>
                  <dt>Port série</dt>
                  <dd className="readout">{serial?.port || "Non configuré"}</dd>
                </div>
                <div>
                  <dt>Débit</dt>
                  <dd className="readout">{serial?.baudRate ? `${serial.baudRate} Bd` : "--"}</dd>
                </div>
                <div>
                  <dt>Protocole</dt>
                  <dd className="readout">{serial?.detectedProtocol || "--"}</dd>
                </div>
                <div>
                  <dt>Trames</dt>
                  <dd className="readout">{serial ? serial.framesDecoded.toLocaleString() : "--"}</dd>
                </div>
                <div>
                  <dt>Ethernet</dt>
                  <dd className="readout">
                    {ethernet?.enabled ? (ethernet.reachable ? "accessible" : "hors ligne") : "désactivé"}
                  </dd>
                </div>
                <div>
                  <dt>Cadence</dt>
                  <dd className="readout">
                    {derived.sampleRateHz === null ? "--" : `${derived.sampleRateHz.toFixed(1)} Hz`}
                  </dd>
                </div>
              </dl>
              <div className="drawer-inline-actions">
                <button type="button" className="action quiet" onClick={onEditSetup}>
                  Configurer liaison
                </button>
              </div>
            </section>

            <section className="drawer-card-compact" aria-label="Relecture rapide de session">
              <header className="ops-card-head">
                <div>
                  <h2>Replay rapide ({sessions.length})</h2>
                </div>
                <span className="seakeeping-provenance readout">
                  {replayProgress === null ? "--" : `${replayProgress.toFixed(0)} %`}
                </span>
              </header>
              <select
                aria-label="Session à relire"
                className="drawer-replay-select"
                value={selectedSessionId}
                onChange={(event) => setSelectedSessionId(event.target.value)}
                disabled={!sessions.length || recording}
              >
                {!sessions.length ? (
                  <option value="">Aucune session enregistrée</option>
                ) : (
                  sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.deviceLabel || "Essai"} ({session.sampleCount.toLocaleString()} éch.)
                    </option>
                  ))
                )}
              </select>
              <div className="drawer-inline-actions">
                <button
                  type="button"
                  className="action primary"
                  disabled={!selectedSessionId || recording}
                  onClick={() => (replayPlaying ? onPauseReplay() : onStartReplay(selectedSessionId, 1))}
                >
                  {replayPlaying ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
                  <span>{replayPlaying ? "Pause" : "Lire"}</span>
                </button>
                <button
                  type="button"
                  className="action quiet"
                  disabled={!selectedSessionId || recording}
                  onClick={onStopReplay}
                >
                  <Square size={12} aria-hidden />
                  <span>Stop</span>
                </button>
                <button type="button" className="action quiet" onClick={onOpenSessions}>
                  Sessions
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
      )}
    </section>
  );
}
