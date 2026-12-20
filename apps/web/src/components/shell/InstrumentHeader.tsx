import { useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Command, Moon, Search, Settings2, Square, Sun, X } from "lucide-react";
import type { ConnectionState } from "@sbg-ops/types";
import { WorkspaceTabs, type Workspace } from "./WorkspaceTabs";
import { formatDuration } from "../../lib/fieldDashboard";
import type { DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { resolveEffectiveTheme, type ThemeMode } from "../../lib/useThemeMode";
import { useUnitPreference } from "../../lib/unitPreference";

export interface EkinoxCommand {
  readonly id: string;
  readonly label: string;
  readonly category: string;
  readonly disabled?: boolean;
  readonly onSelect: () => void;
}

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
  onThemeModeChange,
  onCycleTheme
}: {
  workspace: Workspace;
  onWorkspaceChange: (next: Workspace) => void;
  derived: DerivedTelemetry;
  connectionState: ConnectionState | null;
  wsConnected: boolean;
  stopRequested: boolean;
  onStopRecording: () => void;
  onOpenAcquisition: () => void;
  themeMode: ThemeMode;
  onThemeModeChange?: (next: ThemeMode) => void;
  onCycleTheme: () => void;
}) {
  const serial = connectionState?.serial;
  const recording = derived.recordingState === "recording";
  const { distanceUnit, setDistanceUnit } = useUnitPreference();
  const [commandOpen, setCommandOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const commands = useMemo<readonly EkinoxCommand[]>(() => {
    const items: EkinoxCommand[] = [
      { id: "ws-live", label: "Workspace: Live stage", category: "Workspace", onSelect: () => onWorkspaceChange("live") },
      { id: "ws-diag", label: "Workspace: Diagnostics", category: "Workspace", onSelect: () => onWorkspaceChange("diagnostics") },
      { id: "ws-sessions", label: "Workspace: Sessions", category: "Workspace", onSelect: () => onWorkspaceChange("sessions") },
      { id: "open-acq", label: "Acquisition & experimental setup", category: "Hardware", onSelect: onOpenAcquisition },
      {
        id: "unit-toggle",
        label: `Switch length unit (${distanceUnit === "m" ? "cm" : "m"})`,
        category: "Display",
        onSelect: () => setDistanceUnit(distanceUnit === "m" ? "cm" : "m")
      },
      {
        id: "theme-cycle",
        label: "Basculer polarité Modèle A Sombre / Modèle B Clair",
        category: "Display",
        onSelect: () => {
          if (onThemeModeChange) {
            onThemeModeChange(themeMode === "dark" ? "light" : themeMode === "light" ? "system" : "dark");
          } else {
            onCycleTheme();
          }
        }
      },
      {
        id: "route-studio",
        label: "Ouvrir LEM Studio 2026 (Bassin 3D)",
        category: "Navigation",
        onSelect: () => {
          window.location.assign("/");
        }
      }
    ];
    if (recording) {
      items.push({
        id: "stop-rec",
        label: "Stop active recording",
        category: "Recording",
        disabled: stopRequested,
        onSelect: onStopRecording
      });
    }
    return items;
  }, [distanceUnit, onCycleTheme, onOpenAcquisition, onStopRecording, onThemeModeChange, onWorkspaceChange, recording, setDistanceUnit, stopRequested, themeMode]);

  const filteredCommands = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands;
    return commands.filter(
      (cmd) => cmd.label.toLowerCase().includes(needle) || cmd.category.toLowerCase().includes(needle)
    );
  }, [commands, query]);

  const handleThemeSelect = (next: ThemeMode) => {
    if (onThemeModeChange) {
      onThemeModeChange(next);
    } else {
      onCycleTheme();
    }
  };

  const effectivePolarity = resolveEffectiveTheme(themeMode);

  return (
    <header className="ekinox-header" role="banner">
      <div className="ekinox-header-brand">
        <span className="ekinox-brand-mark" aria-hidden>
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none">
            <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.4" opacity="0.7" />
            <path d="M10 1.5V5M10 15v3.5M1.5 10H5M15 10h3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="10" cy="10" r="1.8" fill="currentColor" />
          </svg>
        </span>
        <span className="ekinox-header-title">LEM-INT-MOUVEMENT</span>
        <nav className="ekinox-header-nav" aria-label="Navigation fenêtres">
          <a href="/" className="ekinox-nav-link" title="Retour au Studio 3D Bassin à Houle">
            Studio 3D
          </a>
        </nav>
      </div>

      <div className="ekinox-header-center">
        <WorkspaceTabs active={workspace} onChange={onWorkspaceChange} />
      </div>

      <div className="ekinox-header-utils">
        <div className="unit-switch ekinox-seg" role="group" aria-label="Length unit">
          <span className="visually-hidden-label">Length</span>
          {(["m", "cm"] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              className={`unit-switch-btn ekinox-seg-btn${distanceUnit === unit ? " active is-active" : ""}`}
              aria-pressed={distanceUnit === unit}
              onClick={() => setDistanceUnit(unit)}
              title={unit === "cm" ? "Show lengths in centimetres" : "Show lengths in metres"}
            >
              {unit}
            </button>
          ))}
        </div>

        {recording && (
          <button
            className="header-stop-recording ekinox-btn ekinox-btn-danger"
            type="button"
            disabled={stopRequested}
            onClick={onStopRecording}
          >
            <Square size={12} aria-hidden />
            <span>Stop</span>
            <span className="readout">{formatDuration(derived.recordingElapsedMs)}</span>
          </button>
        )}

        <button
          type="button"
          className={`header-icon-btn ekinox-btn ekinox-btn-quiet${serial?.open ? " configured" : ""}`}
          onClick={onOpenAcquisition}
          title="Configure serial or Ethernet stream and experimental setup"
        >
          <Settings2 size={14} aria-hidden />
          <span>{serial?.open && serial.port ? serial.port : "Acquisition"}</span>
        </button>

        <span
          className={`ws-indicator ${wsConnected ? "up" : "down"}`}
          title={wsConnected ? "Live connection to local agent" : "Agent offline or starting"}
        >
          <span className="ws-dot" aria-hidden />
          <span>{wsConnected ? "Agent live" : "No agent"}</span>
        </span>

        <Dialog.Root
          open={commandOpen}
          onOpenChange={(open) => {
            setCommandOpen(open);
            if (!open) setQuery("");
          }}
        >
          <Dialog.Trigger asChild>
            <button
              type="button"
              className="ekinox-cmd-trigger ekinox-btn ekinox-btn-quiet"
              aria-label="Palette de commandes Ekinox (Ctrl+K)"
              title="Palette de commandes (Ctrl+K)"
            >
              <Command size={13} aria-hidden />
              <span className="ekinox-kbd">Ctrl K</span>
            </button>
          </Dialog.Trigger>

          <Dialog.Portal>
            <Dialog.Overlay className="ekinox-dialog-overlay" />
            <Dialog.Content className="ekinox-dialog-content spatial-sheet">
              <div className="ekinox-dialog-head">
                <Dialog.Title className="ekinox-dialog-title">Commandes Banc Ekinox 6-DOF</Dialog.Title>
                <Dialog.Close asChild>
                  <button type="button" className="ekinox-btn ekinox-btn-quiet" aria-label="Fermer la palette">
                    <X size={14} aria-hidden />
                  </button>
                </Dialog.Close>
              </div>
              <Dialog.Description className="visually-hidden-label">
                Rechercher et exécuter une action du banc d&apos;acquisition inertielle 6-DOF.
              </Dialog.Description>
              <label className="ekinox-dialog-search">
                <Search size={14} aria-hidden />
                <input
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Filtrer : Live, Diagnostics, Sessions, Acquisition, Polarité…"
                  aria-label="Filtrer les commandes"
                />
              </label>
              <ul className="ekinox-dialog-list" role="menu" aria-label="Actions disponibles">
                {filteredCommands.length === 0 ? (
                  <li className="ekinox-dialog-empty">Aucune commande correspondante.</li>
                ) : (
                  filteredCommands.map((cmd) => (
                    <li key={cmd.id} role="none">
                      <button
                        type="button"
                        role="menuitem"
                        className="ekinox-dialog-item"
                        disabled={cmd.disabled}
                        onClick={() => {
                          setCommandOpen(false);
                          setQuery("");
                          cmd.onSelect();
                        }}
                      >
                        <span className="ekinox-dialog-item-label">{cmd.label}</span>
                        <span className="ekinox-dialog-item-cat">{cmd.category}</span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>

        <button
          type="button"
          data-testid="theme-polarity-toggle"
          className="ekinox-btn ekinox-btn-quiet"
          aria-label={
            effectivePolarity === "dark"
              ? "Modèle A — Basculer vers Modèle B Mica Clair"
              : "Modèle B — Basculer vers Modèle A Spatial Sombre"
          }
          aria-pressed={effectivePolarity === "light"}
          title={
            effectivePolarity === "dark"
              ? "Basculer vers Modèle B Mica Clair"
              : "Basculer vers Modèle A Spatial Sombre"
          }
          onClick={() => handleThemeSelect(effectivePolarity === "dark" ? "light" : "dark")}
        >
          {effectivePolarity === "dark" ? <Sun size={13} aria-hidden /> : <Moon size={13} aria-hidden />}
          <span>{effectivePolarity === "dark" ? "Modèle A" : "Modèle B"}</span>
        </button>
      </div>
    </header>
  );
}
