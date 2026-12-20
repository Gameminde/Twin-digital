import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Crosshair, Move, Pause, Play, RotateCcw, X } from "lucide-react";
import { useThemeSignal } from "../lib/useThemeMode.js";
import { BasinSceneController } from "./BasinSceneController.js";
import { pushLiveTelemetrySample } from "./liveTelemetryStore.js";
import type { BasinCameraPresetId } from "./types.js";
import { useSpatialStudio, useSpatialStudioV4 } from "./useSpatialStudioState.js";

function readSceneBgHex(element: HTMLElement | null): string {
  if (typeof window === "undefined" || !element) return "#152638";
  const raw = window.getComputedStyle(element).getPropertyValue("--scene-bg").trim();
  if (raw) return raw;
  const rootRaw = window.getComputedStyle(document.documentElement).getPropertyValue("--scene-bg").trim();
  return rootRaw || "#152638";
}

export function BasinViewport3D() {
  const { state, actions } = useSpatialStudio();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<BasinSceneController | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const themeSignal = useThemeSignal();

  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const activeStudyEval = state.studyStale ? null : state.studyEval.result;
  const activeMultilayerEval = state.studyStale ? null : state.multilayerEval.result;

  const singularProbeIds = useMemo(() => {
    const resistive = state.probes.filter((p) => p.typeCapteur.kind === "sonde_resistive");
    const ids = new Set<string>();
    if (state.probeCheck) {
      for (const pair of state.probeCheck.conditioning.paires_quasi_singulieres) {
        if (pair && typeof pair === "object") {
          const pA = resistive[pair.index_i];
          const pB = resistive[pair.index_j];
          if (pA) ids.add(pA.id);
          if (pB) ids.add(pB.id);
        }
      }
    }
    return Array.from(ids);
  }, [state.probeCheck, state.probes]);

  const latestSyncRef = useRef({
    basin: state.basin,
    study: state.study,
    multilayerSpec: state.multilayerSpec,
    probes: state.probes,
    selectedProbeId: state.selectedProbeId,
    activeZone: state.activeZone,
    hoveredZone: state.hoveredZone,
    sectionClipMode: state.sectionClipMode,
    sectionClipOffsetZ: state.sectionClipOffsetZ,
    sectionClipOffsetX: state.sectionClipOffsetX,
    renderProfileId: state.renderProfileId,
    paused: state.paused,
    spectrum: state.spectrum,
    sceneViewMode: state.sceneViewMode,
    diagnosticMode: state.diagnosticMode,
    studyEvalResult: activeStudyEval,
    multilayerEvalResult: activeMultilayerEval,
    nlswEvalResult: state.nlswEval.result,
    nlswPlaying: state.nlswPlaying,
    singularProbeIds,
    polarity: state.polarity,
    portTwinConfig: state.portTwinConfig,
    portTwinEval: state.portTwinEval,
    portSelectedEntity: state.portSelectedEntity,
    portHoveredEntity: state.portHoveredEntity,
    sbgPortPose: state.sbgPortPose,
    spatialProject: state.spatialProject,
    spatialSolverResult: state.spatialSolver.result,
    spatialSelectedTarget: state.spatialSelectedTarget,
    spatialHoveredTarget: state.spatialHoveredTarget,
    spatialWaveGauges: state.spatialWaveGauges,
    gaugePlacementArmed: state.gaugePlacementArmed,
  });
  latestSyncRef.current = {
    basin: state.basin,
    study: state.study,
    multilayerSpec: state.multilayerSpec,
    probes: state.probes,
    selectedProbeId: state.selectedProbeId,
    activeZone: state.activeZone,
    hoveredZone: state.hoveredZone,
    sectionClipMode: state.sectionClipMode,
    sectionClipOffsetZ: state.sectionClipOffsetZ,
    sectionClipOffsetX: state.sectionClipOffsetX,
    renderProfileId: state.renderProfileId,
    paused: state.paused,
    spectrum: state.spectrum,
    sceneViewMode: state.sceneViewMode,
    diagnosticMode: state.diagnosticMode,
    studyEvalResult: activeStudyEval,
    multilayerEvalResult: activeMultilayerEval,
    nlswEvalResult: state.nlswEval.result,
    nlswPlaying: state.nlswPlaying,
    singularProbeIds,
    polarity: state.polarity,
    portTwinConfig: state.portTwinConfig,
    portTwinEval: state.portTwinEval,
    portSelectedEntity: state.portSelectedEntity,
    portHoveredEntity: state.portHoveredEntity,
    sbgPortPose: state.sbgPortPose,
    spatialProject: state.spatialProject,
    spatialSolverResult: state.spatialSolver.result,
    spatialSelectedTarget: state.spatialSelectedTarget,
    spatialHoveredTarget: state.spatialHoveredTarget,
    spatialWaveGauges: state.spatialWaveGauges,
    gaugePlacementArmed: state.gaugePlacementArmed,
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let controller: BasinSceneController | null = null;
    try {
      controller = new BasinSceneController(
        host,
        {
          ...latestSyncRef.current,
          backgroundHex: readSceneBgHex(host),
        },
        {
          onSelectZone: (zone, probeId) => {
            actionsRef.current.selectZone(zone, true);
            if (zone === "probes") {
              actionsRef.current.setSelectedProbeId(probeId);
            }
          },
          onHoverZone: (zone) => {
            actionsRef.current.setHoveredZone(zone);
          },
          onSelectPortEntity: (entity) => {
            actionsRef.current.selectPortEntity(entity, true);
          },
          onHoverPortEntity: (entity) => {
            actionsRef.current.setPortHoveredEntity(entity);
          },
          onSelectSpatialTarget: (target) => {
            actionsRef.current.selectSpatialTarget(target, true);
          },
          onHoverSpatialTarget: (target) => {
            actionsRef.current.setSpatialHoveredTarget(target);
          },
          onTransformOuvrage: (id, patch, commit) => {
            actionsRef.current.transformSpatialOuvrage(id, patch, commit);
          },
          onDragReadoutChange: (readout) => {
            actionsRef.current.setDragReadout(readout);
          },
          onPlaceWaveGauge: (xM, zM) => {
            actionsRef.current.addSpatialWaveGauge?.(xM, zM);
          },
          onMoveWaveGauge: (id, xM, zM) => {
            actionsRef.current.moveSpatialWaveGauge?.(id, xM, zM);
          },
          onMoveProbe: (probeId, xBasinM, zBasinM) => {
            actionsRef.current.updateProbe(probeId, { xBasinM, zBasinM });
          },
          onLiveTelemetry: (sample) => {
            pushLiveTelemetrySample(sample);
          },
          onFpsSample: (fps) => {
            actionsRef.current.setFps(fps);
          },
          onClipStateChange: (clip) => {
            actionsRef.current.setSectionClipState(clip);
          },
          onProfileFallback: (profile) => {
            actionsRef.current.setRenderProfileId(profile);
          },
        },
      );
      controllerRef.current = controller;
      setWebglError(null);
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? `Contexte WebGL2 indisponible : ${err.message}`
          : "Contexte WebGL2 indisponible dans cet environnement.",
      );
    }

    return () => {
      controller?.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.sync({
      basin: state.basin,
      study: state.study,
      multilayerSpec: state.multilayerSpec,
      probes: state.probes,
      selectedProbeId: state.selectedProbeId,
      activeZone: state.activeZone,
      hoveredZone: state.hoveredZone,
      sectionClipMode: state.sectionClipMode,
      sectionClipOffsetZ: state.sectionClipOffsetZ,
      sectionClipOffsetX: state.sectionClipOffsetX,
      renderProfileId: state.renderProfileId,
      paused: state.paused,
      spectrum: state.spectrum,
      backgroundHex: readSceneBgHex(hostRef.current),
      sceneViewMode: state.sceneViewMode,
      diagnosticMode: state.diagnosticMode,
      studyEvalResult: activeStudyEval,
      multilayerEvalResult: activeMultilayerEval,
      nlswEvalResult: state.nlswEval.result,
      nlswPlaying: state.nlswPlaying,
      singularProbeIds,
      polarity: state.polarity,
      portTwinConfig: state.portTwinConfig,
      portTwinEval: state.portTwinEval,
      portSelectedEntity: state.portSelectedEntity,
      portHoveredEntity: state.portHoveredEntity,
      sbgPortPose: state.sbgPortPose,
      spatialProject: state.spatialProject,
      spatialSolverResult: state.spatialSolver.result,
      spatialSelectedTarget: state.spatialSelectedTarget,
      spatialHoveredTarget: state.spatialHoveredTarget,
      spatialWaveGauges: state.spatialWaveGauges,
      gaugePlacementArmed: state.gaugePlacementArmed,
    });
  }, [
    state.basin,
    state.study,
    state.multilayerSpec,
    state.probes,
    state.selectedProbeId,
    state.activeZone,
    state.hoveredZone,
    state.sectionClipMode,
    state.sectionClipOffsetZ,
    state.sectionClipOffsetX,
    state.renderProfileId,
    state.paused,
    state.spectrum,
    state.sceneViewMode,
    state.diagnosticMode,
    activeStudyEval,
    activeMultilayerEval,
    state.nlswEval.result,
    state.nlswPlaying,
    singularProbeIds,
    state.polarity,
    state.portTwinConfig,
    state.portTwinEval,
    state.portSelectedEntity,
    state.portHoveredEntity,
    state.sbgPortPose,
    state.spatialProject,
    state.spatialSolver.result,
    state.spatialSelectedTarget,
    state.spatialHoveredTarget,
    state.spatialWaveGauges,
    state.gaugePlacementArmed,
    themeSignal,
  ]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.setCameraPreset(state.activeCameraPreset);
  }, [state.activeCameraPreset]);

  const handleSelectPreset = (preset: BasinCameraPresetId) => {
    actions.setActiveCameraPreset(preset);
    controllerRef.current?.setCameraPreset(preset);
  };

  const waveDirDeg = state.spatialProject.dirHouleDeg;
  const compassViews = useMemo(() => {
    const base: Array<{ id: BasinCameraPresetId; shortLabel: string; title: string }> = [
      { id: "overview", shortLabel: "Domaine", title: "Vue globale du domaine 1:1" },
      { id: "structure_closeup", shortLabel: "Ouvrage", title: "Zoom sur l'ouvrage sélectionné" },
      { id: "top_probes", shortLabel: "Plan 2D", title: "Vue zénithale pour placement précis à la souris" },
    ];
    if (state.spatialProject.modules.navire6DOF) {
      base.splice(2, 0, {
        id: "port_vessel_6dof",
        shortLabel: "Navire",
        title: "Zoom Navire Amarré 6-DOF & Aussières",
      });
    }
    return base;
  }, [state.spatialProject.modules.navire6DOF]);

  const dr = state.dragReadout;
  const isPort3D = state.sceneViewMode === "port_1_1";
  const { effectiveVisualLayer, flatbedBenchmark } = useSpatialStudioV4();
  const showHm0 = effectiveVisualLayer === "agitation_map" && state.spatialSolver.result?.is_lem3_celeris;
  const selTarget = state.spatialSelectedTarget;
  const selectedOuvrage =
    isPort3D && selTarget.kind === "ouvrage"
      ? state.spatialProject.ouvrages.find((o) => o.id === selTarget.id) ?? null
      : null;

  const [inlineEditField, setInlineEditField] = useState<"L" | "B" | "Zc" | null>(null);
  const [inlineDraftValue, setInlineDraftValue] = useState<string>("");

  const beginInlineEdit = (field: "L" | "B" | "Zc", currentVal: number) => {
    setInlineEditField(field);
    setInlineDraftValue(currentVal.toFixed(1));
  };

  const commitInlineEdit = () => {
    if (!selectedOuvrage || !inlineEditField) {
      setInlineEditField(null);
      return;
    }
    const parsed = Number(inlineDraftValue.replace(",", "."));
    if (Number.isFinite(parsed)) {
      if (inlineEditField === "L") {
        actions.updateSpatialOuvrage(selectedOuvrage.id, {
          longueurM: Math.max(12, Math.min(1800, parsed)),
        });
      } else if (inlineEditField === "B") {
        actions.updateSpatialOuvrage(selectedOuvrage.id, {
          largeurM: Math.max(3, Math.min(80, parsed)),
        });
      } else {
        actions.updateSpatialOuvrage(selectedOuvrage.id, {
          coteCreteM: Math.max(-35, Math.min(24, parsed)),
        });
      }
    }
    setInlineEditField(null);
  };

  return (
    <div className="spatial-viewport-shell">
      <div
        ref={hostRef}
        data-testid="basin-viewport-3d"
        className="basin-viewport-host"
        aria-label="Scène 3D interactive du jumeau hydraulique et maritime 1:1"
      >
        {webglError && (
          <div className="spatial-status-pill is-error m-4" role="alert">
            <span>{webglError}</span>
          </div>
        )}

        {/* Single Floating <input> Civil-CAD Inline Dimension Pill when a 3D structure is selected */}
        {isPort3D && selectedOuvrage && !dr && (
          <div
            data-testid="inline-cad-dim-bar"
            className="port-inline-cad-bar spatial-glass"
            aria-label="Cotes paramétriques directes de l'ouvrage sélectionné"
          >
            <strong className="truncate max-w-[140px]">{selectedOuvrage.label}</strong>
            {(
              [
                { key: "L" as const, label: "L", val: selectedOuvrage.longueurM },
                { key: "B" as const, label: "B", val: selectedOuvrage.largeurM },
                { key: "Zc" as const, label: "z_c", val: selectedOuvrage.coteCreteM },
              ] as const
            ).map((dim) =>
              inlineEditField === dim.key ? (
                <label key={dim.key} className="port-inline-dim-editor">
                  <span>{dim.label}=</span>
                  <input
                    type="number"
                    step="0.5"
                    autoFocus
                    data-testid={`inline-dim-input-${dim.key}`}
                    className="port-inline-dim-input tabular-nums"
                    value={inlineDraftValue}
                    onChange={(e) => setInlineDraftValue(e.target.value)}
                    onBlur={commitInlineEdit}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitInlineEdit();
                      if (e.key === "Escape") setInlineEditField(null);
                    }}
                  />
                  <span>m</span>
                </label>
              ) : (
                <button
                  key={dim.key}
                  type="button"
                  data-testid={`inline-dim-chip-${dim.key}`}
                  title="Cliquer pour saisir la cote exacte au clavier"
                  className="port-inline-dim-chip tabular-nums"
                  onClick={() => beginInlineEdit(dim.key, dim.val)}
                >
                  {dim.label}={dim.val.toFixed(1)} m
                </button>
              ),
            )}
          </div>
        )}

        {/* Live Floating Mouse-Gizmo Bathymetric + Dual-Datum Plumb + OSnap Readout */}
        {dr && (
          <div
            data-testid="gizmo-drag-readout"
            className="port-drag-hud spatial-glass"
            role="status"
          >
            <Move size={13} aria-hidden className="text-[var(--accent-brass)] shrink-0" />
            <strong>{dr.label}</strong>
            <span className="tabular-nums">
              X={dr.cxM.toFixed(1)} m · Z={dr.czM.toFixed(1)} m
            </span>
            <span className="tabular-nums">
              L={dr.longueurM.toFixed(1)} m × B={dr.largeurM.toFixed(1)} m ({dr.angleDeg.toFixed(0)}°)
            </span>
            <span className="port-drag-depth tabular-nums">
              Fondation : d = {dr.depthStartM.toFixed(2)} m → {dr.depthEndM.toFixed(2)} m
              {typeof dr.zbCursorM === "number" ? ` (z_b=${dr.zbCursorM.toFixed(2)} m)` : ""}
            </span>
            {dr.snapBadge && <span className="port-osnap-badge">{dr.snapBadge}</span>}
          </div>
        )}

        {/* Compact Live Wave Gauges η(t) Strip (Level-2 Progressive Disclosure) */}
        {isPort3D && !flatbedBenchmark.active && (state.spatialWaveGauges ? state.spatialWaveGauges.length > 0 : false) && (
          <div
            data-testid="live-wave-gauges-strip"
            className="port-gauges-strip spatial-glass"
            aria-label={showHm0 ? "Hauteur Hm0 aux jauges" : "Cote de surface libre aux jauges"}
          >
            <strong title={showHm0 ? "Hauteur significative glissante" : "Cote de surface libre par rapport au zéro hydrographique"}>
              {showHm0 ? "Hm0" : "η ZH"}
            </strong>
            {(state.spatialWaveGauges ? state.spatialWaveGauges : []).slice(0, 4).map((g) => {
              const histMap = state.spatialGaugeHistory ? state.spatialGaugeHistory : {};
              const hist = histMap[g.id] ? histMap[g.id] : [];
              const liveMes = state.spatialSolver.result?.header.mesures_jauges?.find(
                (m) => m.id === g.id,
              );
              const reading = showHm0 ? liveMes?.hm0_m : liveMes?.eta_zh_m;
              const sparkPts =
                !showHm0 && reading != null && hist.length >= 2
                  ? hist
                      .slice(-28)
                      .map((v, idx, arr) => {
                        const x = (idx / Math.max(1, arr.length - 1)) * 54;
                        const y =
                          10 -
                          Math.max(
                            -8,
                            Math.min(
                              8,
                              ((v - state.spatialProject.niveauEauZhM) /
                                Math.max(0.5, state.spatialProject.hm0LargeM)) *
                                12,
                            ),
                          );
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(" ")
                  : "";
              const totalGauges = state.spatialWaveGauges ? state.spatialWaveGauges.length : 0;
              return (
                <div key={g.id} className="port-gauge-mini-card">
                  <span className="port-gauge-mini-name">{g.label}</span>
                  {!showHm0 && (
                    <svg width="54" height="20" viewBox="0 0 54 20" aria-hidden="true">
                      <polyline
                        fill="none"
                        stroke="var(--accent-brass)"
                        strokeWidth="1.4"
                        points={sparkPts}
                      />
                    </svg>
                  )}
                  <strong className="tabular-nums">
                    {reading != null && Number.isFinite(reading) ? `${reading.toFixed(2).replace(".", ",")} m` : "--"}
                  </strong>
                  {totalGauges > 1 && (
                    <button
                      type="button"
                      className="port-gauge-del-btn"
                      aria-label={`Supprimer ${g.label}`}
                      onClick={() => actions.removeSpatialWaveGauge?.(g.id)}
                    >
                      <X size={10} aria-hidden />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Discreet Orientation Compass & View Gizmo */}
        <div
          data-testid="viewport-camera-hud"
          className="port-gizmo-cluster"
          role="toolbar"
          aria-label="Boussole d'orientation 3D et cadrages rapides"
        >
          <button
            type="button"
            className="port-compass-orb"
            title={`Houle incidente N${waveDirDeg.toFixed(0)}° — Cliquer pour vue zénithale Plan 2D`}
            onClick={() => handleSelectPreset("top_probes")}
          >
            <svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true">
              <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1.5" />
              <text x="24" y="10.5" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor">
                N
              </text>
              <g transform={`rotate(${waveDirDeg} 24 24)`}>
                <line x1="24" y1="13" x2="24" y2="33" stroke="var(--accent-brass)" strokeWidth="2" strokeLinecap="round" />
                <polygon points="24,36 20.5,29 27.5,29" fill="var(--accent-brass)" />
              </g>
            </svg>
          </button>

          <div className="port-gizmo-pills">
            {compassViews.map((v) => (
              <button
                key={v.id}
                type="button"
                data-testid={`cam-preset-${v.id}`}
                aria-pressed={state.activeCameraPreset === v.id}
                title={v.title}
                className={`port-gizmo-pill${state.activeCameraPreset === v.id ? " is-active" : ""}`}
                onClick={() => handleSelectPreset(v.id)}
              >
                {v.shortLabel}
              </button>
            ))}
            {isPort3D && (
              <>
                <button
                  type="button"
                  data-testid="arm-wave-gauge-btn"
                  aria-pressed={Boolean(state.gaugePlacementArmed)}
                  title="Poser une jauge de houle η(t) d'un clic sur le plan d'eau"
                  className={`port-gizmo-pill${state.gaugePlacementArmed ? " is-active" : ""}`}
                  onClick={() => actions.toggleGaugePlacementArmed?.()}
                >
                  <Crosshair size={11} aria-hidden />
                  <span>+Jauge</span>
                </button>
                <button
                  type="button"
                  data-testid="toggle-celeris-live-btn"
                  disabled={!state.celerisLiveStreaming && state.spatialSolver.status !== "ready"}
                  aria-pressed={Boolean(state.celerisLiveStreaming)}
                  title="Activer/suspendre le flux dispersif temps réel Celeris Boussinesq (LEM3)"
                  className={`port-gizmo-pill${state.celerisLiveStreaming ? " is-active" : ""}`}
                  onClick={() => actions.toggleCelerisLiveStreaming?.()}
                >
                  <Activity size={11} aria-hidden />
                  <span>Celeris</span>
                </button>
              </>
            )}
            <button
              type="button"
              data-testid="viewport-pause-btn"
              aria-pressed={state.paused}
              aria-label={state.paused ? "Reprendre la houle 3D" : "Mettre la houle 3D en pause"}
              title={state.paused ? "Reprendre la houle 3D" : "Pause"}
              className="port-gizmo-icon-btn"
              onClick={() => actions.setPaused(!state.paused)}
            >
              {state.paused ? <Play size={12} aria-hidden /> : <Pause size={12} aria-hidden />}
            </button>
            <button
              type="button"
              aria-label="Recadrer sur le domaine 1:1"
              title="Recadrer"
              className="port-gizmo-icon-btn"
              onClick={() => handleSelectPreset("overview")}
            >
              <RotateCcw size={12} aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
