import { Monitor, Moon, Radio, Settings2, Square, Sun } from "lucide-react";
import type { ConnectionState } from "@sbg-ops/types";
import { AcquisitionBadge, TimingChip } from "./TrustPrimitives";
import { WorkspaceTabs, type Workspace } from "./WorkspaceTabs";
import { formatDuration } from "../../lib/fieldDashboard";
import { formatAge } from "../../lib/channelDisplay";
import type { DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import type { ThemeMode } from "../../lib/useThemeMode";
import { useUnitPreference } from "../../lib/unitPreference";

/**
 * Application header.
 *
 * Carries exactly three things: identity, where you are, and whether the numbers below
 * can be trusted. The trust question is answered once, here, by the TimingChip — the old
 * header showed a WS dot, a link dot and a recording dot, none of which named the clock,
 * while the timing basis was buried in a tile at the bottom of the page.
 *
 * The chip reads the newest sample's own basis and quality. When there is no sample both
 * are `undefined`, which is what makes it say "no timing reference" instead of inventing
 * one — the old header fell back to the string "SCIENTIFIC".
 */
export function InstrumentHeader({
  workspace,
  onWorkspaceChange,
  derived,
  connectionState,
  wsConnected,
  stopRequested,
  onStopRecording,
  onOpenAcquisition,
  themeMode,
  onCycleTheme
}: {
  workspace: Workspace;
  onWorkspaceChange: (next: Workspace) => void;  derived: DerivedTelemetry;
  connectionState: ConnectionState | null;
  wsConnected: boolean;
  stopRequested: boolean;
  onStopRecording: () => void;
  onOpenAcquisition: () => void;
  themeMode: ThemeMode;
  onCycleTheme: () => void;
}) {
  const serial = connectionState?.serial;
  const recording = derived.recordingState === "recording";
  const { distanceUnit, setDistanceUnit } = useUnitPreference();

  return (
    <header className="instrument-header">
      <div className="brand-block">
        <div className="brand-mark" aria-hidden>
          <span>SBG</span>
        </div>
        <div>
          <div className="brand-title">LEM-INT-MOUVEMENT</div>
          <div className="brand-subtitle">Towing tank motion acquisition</div>
        </div>
      </div>

      <WorkspaceTabs active={workspace} onChange={onWorkspaceChange} />

      <div className="header-trust">
        <TimingChip
          basis={derived.latestSample?.timingBasis}
          quality={derived.latestSample?.timingQuality}
          ageText={formatAge(derived.lastSampleAgeMs ?? undefined)}
        />
        <AcquisitionBadge mode={derived.acquisitionMode} />
        <span
          className={`health-chip severity-${derived.health.severity}`}
          title="Worst current condition across diagnostics, data quality, pose completeness and physical setup"
        >
          {derived.health.label}
        </span>
      </div>

      <div className="header-actions">
        {/* Unit switch. Presentation only: metres stay the wire, arithmetic and CSV unit,
            so this changes what is displayed and nothing that is recorded. */}
        <div className="unit-switch" role="group" aria-label="Length unit">
          <span className="unit-switch-label">Length</span>
          {(["m", "cm"] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              className={`unit-switch-btn${distanceUnit === unit ? " active" : ""}`}
              aria-pressed={distanceUnit === unit}
              onClick={() => setDistanceUnit(unit)}
              title={unit === "cm" ? "Show lengths in centimetres" : "Show lengths in metres"}
            >
              {unit}
            </button>
          ))}
        </div>
        {recording && (
          <button className="header-stop-recording" type="button" disabled={stopRequested} onClick={onStopRecording}>
            <Square size={13} aria-hidden />
            <span>Stop · {formatDuration(derived.recordingElapsedMs)}</span>
          </button>
        )}
        <button
          className="header-icon-btn"
          type="button"
          onClick={onOpenAcquisition}
          title={serial?.open ? `Acquisition — ${serial.port} open` : "Acquisition — serial link closed"}
        >
          <Settings2 size={15} aria-hidden />
          <span>Acquisition</span>
        </button>
        <button
          className="header-icon-btn"
          type="button"
          onClick={onCycleTheme}
          title={`Appearance: ${THEME_LABEL[themeMode]}. Click to change.`}
        >
          {themeMode === "dark" ? <Moon size={15} aria-hidden /> : themeMode === "light" ? <Sun size={15} aria-hidden /> : <Monitor size={15} aria-hidden />}
          <span>{THEME_LABEL[themeMode]}</span>
        </button>
        <span
          className={`ws-indicator ${wsConnected ? "up" : "down"}`}
          title={wsConnected ? "Agent websocket connected" : "Agent websocket offline"}
        >
          <Radio size={12} aria-hidden />
          <span>{wsConnected ? "Agent" : "No agent"}</span>
        </span>
      </div>
    </header>
  );
}

const THEME_LABEL: Record<ThemeMode, string> = { system: "System", dark: "Dark", light: "Light" };
