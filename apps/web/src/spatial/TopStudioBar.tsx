import { useState } from "react";
import {
  Anchor,
  BarChart3,
  Compass,
  Download,
  Eye,
  FolderCog,
  Layers,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  Radio,
  Shield,
  Sun,
  Waves,
} from "lucide-react";
import type { ExtendedSpatialVisualLayerId } from "../twin3d/SpatialDomainScene3D.js";
import { hasHydroLayer } from "../twin3d/hydroLayer.js";
import { EXEMPLARY_STRUCTURES_CATALOG } from "./domain2dCatalog.js";
import { inputSignature } from "./spatialArchive.js";
import type { SpatialStudioBridgeHooks } from "./types.js";
import { useSpatialStudio, useSpatialStudioV4 } from "./useSpatialStudioState.js";

const VISUAL_LAYERS: readonly { readonly id: ExtendedSpatialVisualLayerId; readonly label: string }[] = [
  { id: "realistic", label: "Vue réaliste" },
  { id: "terrain", label: "Relief du site" },
  { id: "elevation", label: "Surface libre" },
  { id: "agitation_map", label: "Agitation Hm0" },
  { id: "forces", label: "Vitesse" },
  { id: "seiche_ondes_longues", label: "Niveau filtré" },
];

export function getNextBinaryPolarity(effectivePolarity: "dark" | "light"): "dark" | "light" {
  return effectivePolarity === "dark" ? "light" : "dark";
}

export function TopStudioBar({ bridge }: { readonly bridge?: SpatialStudioBridgeHooks }) {
  const { state, actions } = useSpatialStudio();
  const v4 = useSpatialStudioV4();
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const effectivePolarity = state.polarity;
  const proj = state.spatialProject;
  const sel = state.spatialSelectedTarget;
  const is3DMode = state.sceneViewMode === "port_1_1";

  const prioritizedCatalog = [
    ...EXEMPLARY_STRUCTURES_CATALOG.filter((c) => c.recommendedFor.includes(proj.typeProjet)),
    ...EXEMPLARY_STRUCTURES_CATALOG.filter((c) => !c.recommendedFor.includes(proj.typeProjet)),
  ];

  const isRunning = v4.flatbedBenchmark.active
    ? v4.flatbedBenchmark.status === "running"
    : is3DMode
      ? state.spatialSolver.status === "running"
      : state.studyEval.status === "running";

  return (
    <header className="port-top-bar-44" data-testid="port-top-bar">
      {/* Left: Project Launcher Button + "+ Ajouter Ouvrage" Catalog */}
      <div className="port-top-group">
        <span
          className={`spatial-live-dot${state.engineOnline ? "" : " offline"}`}
          title={
            state.engineOnline
              ? "Moteur Rust natif lem-engine connecté (protocole binaire LEM2)"
              : "Aperçu analytique actif"
          }
          aria-hidden
        />
        <button
          type="button"
          data-testid="open-project-launcher-btn"
          className="port-project-btn"
          title={proj.archive
            ? `${proj.projectName} · ${proj.archive.variante} · ${proj.archive.revision.sha256}`
            : "Nouvelle étude, enregistrement et révisions"}
          onClick={() => actions.setProjectLauncherOpen(true)}
        >
          <FolderCog size={14} aria-hidden />
          <span className="truncate max-w-[148px]">{proj.projectName}</span>
          {is3DMode && proj.archive && <b>R{proj.archive.revision.numero}{
            proj.archive.signature !== inputSignature(proj, state.spatialWaveGauges ?? []) ? " *" : ""
          }</b>}
        </button>

        {is3DMode && (
          <div className="relative">
            <button
              type="button"
              data-testid="add-ouvrage-menu-btn"
              title="Ajouter un ouvrage"
              aria-label="Ajouter un ouvrage"
              aria-expanded={addMenuOpen}
              className="port-add-ouvrage-btn"
              onClick={() => setAddMenuOpen((v) => !v)}
            >
              <Plus size={13} aria-hidden />
              <span>Ajouter</span>
            </button>

            {addMenuOpen && (
              <div
                data-testid="add-ouvrage-popover"
                className="port-catalog-popover spatial-glass"
                role="menu"
              >
                <div className="port-catalog-head">
                  <span>Catalogue d&apos;ouvrages 1:1 (glissables à la souris)</span>
                </div>
                <div className="port-catalog-list">
                  {prioritizedCatalog.map((item) => {
                    const recommended = item.recommendedFor.includes(proj.typeProjet);
                    return (
                      <button
                        key={item.famille}
                        type="button"
                        data-testid={`spawn-ouvrage-${item.famille}`}
                        className={`port-catalog-item${recommended ? " is-recommended" : ""}`}
                        onClick={() => {
                          actions.addSpatialOuvrage(item.famille);
                          setAddMenuOpen(false);
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-xs">{item.shortLabel}</strong>
                          <span className="port-catalog-badge">{item.badge}</span>
                        </div>
                        <span className="port-catalog-desc">{item.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Center: Modular Mode Switch (3D vs 2DV) + Contextual Object Steps */}
      <nav className="port-stage-stepper" aria-label="Navigation modulaire de l'étude">
        {proj.modules.domaine3D && proj.modules.canal2DV && (
          <div className="port-mode-switch" role="group" aria-label="Module d'étude actif">
            <button
              type="button"
              data-testid="switch-mode-3d"
              aria-pressed={is3DMode}
              className={`port-mode-chip${is3DMode ? " is-active" : ""}`}
              onClick={() => actions.setSceneViewMode("port_1_1")}
            >
              <Compass size={12} aria-hidden />
              <span>Domaine 3D</span>
            </button>
            <button
              type="button"
              data-testid="switch-mode-2dv"
              aria-pressed={!is3DMode}
              className={`port-mode-chip${!is3DMode ? " is-active" : ""}`}
              onClick={() => actions.setSceneViewMode("flume")}
            >
              <Layers size={12} aria-hidden />
              <span>Coupe 2DV</span>
            </button>
          </div>
        )}

        {is3DMode && (
          <>
            <button
              type="button"
              data-testid="flow-pill-wave"
              title={`Mer et fonds · profondeur au large ${proj.profondeurLargeM.toFixed(1)} m`}
              aria-pressed={sel.kind === "ocean"}
              className={`port-stage-pill${sel.kind === "ocean" ? " is-active" : ""}`}
              onClick={() => {
                actions.selectSpatialTarget({ kind: "ocean" }, true);
                if (!proj.terrain) actions.setActiveCameraPreset("wavemaker_closeup");
              }}
            >
              <Waves size={14} aria-hidden />
              <span>Mer et fonds</span>
            </button>

            <button
              type="button"
              data-testid="flow-pill-struct"
              title="Ouvrages"
              aria-pressed={sel.kind === "ouvrage"}
              className={`port-stage-pill${sel.kind === "ouvrage" ? " is-active" : ""}`}
              onClick={() => {
                const first = proj.ouvrages[0];
                if (sel.kind === "ouvrage") {
                  actions.setInspectorOpen(true);
                } else if (first) {
                  actions.selectSpatialTarget({ kind: "ouvrage", id: first.id }, true);
                }
                actions.setActiveCameraPreset("structure_closeup");
              }}
            >
              <Shield size={14} aria-hidden />
              <span>Ouvrages ({proj.ouvrages.length})</span>
            </button>

            {proj.modules.navire6DOF && (
              <button
                type="button"
                data-testid="flow-pill-probes"
                title="Navire amarré · 6 degrés de liberté"
                aria-pressed={sel.kind === "navire"}
                className={`port-stage-pill${sel.kind === "navire" ? " is-active" : ""}`}
                onClick={() => {
                  actions.selectSpatialTarget({ kind: "navire" }, true);
                  actions.setActiveCameraPreset("port_vessel_6dof");
                }}
              >
                <Anchor size={14} aria-hidden />
                <span>Navire</span>
              </button>
            )}

            <button
              type="button"
              data-testid="toggle-etalon-20-sondes-btn"
              aria-pressed={v4.flatbedBenchmark.active}
              title="Basculer vers le canal étalon 3D sans réflexion à fond plat (-d0) avec 20 sondes alignées sur 3·Lp"
              className={`port-stage-pill${v4.flatbedBenchmark.active ? " is-active" : ""}`}
              onClick={() => {
                void v4.toggleFlatbed20ProbesMode();
              }}
            >
              <BarChart3 size={14} aria-hidden />
              <span>Étalon</span>
            </button>
          </>
        )}
      </nav>

      {/* Right: Visual Layer + OpenFOAM Export + Ekinox + Theme + Inspector + Simulate */}
      <div className="port-top-group">
        {is3DMode && (
          <>
            <div className="port-layer-select-wrap" title="Calque visuel sur l'océan et les ouvrages 3D">
              <Eye size={13} aria-hidden className="opacity-75" />
              <select
                data-testid="visual-layer-select"
                aria-label="Calque visuel 3D"
                className="port-layer-select"
                value={v4.effectiveVisualLayer}
                onChange={(e) =>
                  v4.setVisualLayerV4(e.target.value as ExtendedSpatialVisualLayerId)
                }
              >
                {VISUAL_LAYERS.map((layer) => {
                  if (layer.id === "terrain" && !proj.terrain) return null;
                  const available = layer.id === "realistic" || layer.id === "terrain" ||
                    (!v4.flatbedBenchmark.active && hasHydroLayer(layer.id, state.spatialSolver.result));
                  return (
                    <option key={layer.id} value={layer.id} disabled={!available}>
                      {layer.label}{!available && " (sans champ LEM3)"}
                    </option>
                  );
                })}
              </select>
            </div>

            {!proj.terrain && <button
              type="button"
              data-testid="export-olaflow-top-btn"
              className="port-stage-pill"
              disabled={v4.olaFlowExport.status === "running"}
              title="Préparer le cas OpenFOAM / olaFlow (sans exécution CFD)"
              aria-label="Préparer le cas OpenFOAM"
              onClick={() => {
                void v4.triggerOlaFlowExport();
              }}
            >
              <Download size={13} aria-hidden />
              <span>
                {v4.olaFlowExport.status === "running"
                  ? "olaFlow…"
                  : "Cas CFD"}
              </span>
            </button>}
          </>
        )}

        {proj.modules.navire6DOF && (
          <button
            type="button"
            data-testid="open-ekinox-btn"
            className="port-icon-btn"
            title="Ouvrir le banc matériel SBG Ekinox 6-DOF"
            aria-label="Ouvrir le banc matériel SBG Ekinox 6-DOF"
            onClick={() => {
              if (bridge?.onOpenEkinoxWindow) {
                void bridge.onOpenEkinoxWindow();
              } else {
                actions.openEkinoxWindow();
              }
            }}
          >
            <Radio size={14} aria-hidden />
          </button>
        )}

        <button
          type="button"
          data-testid="theme-polarity-toggle"
          aria-label={
            effectivePolarity === "dark"
              ? "Basculer vers le thème clair"
              : "Basculer vers le thème sombre"
          }
          aria-pressed={effectivePolarity === "light"}
          title={effectivePolarity === "dark" ? "Thème clair" : "Thème sombre"}
          className="port-icon-btn"
          onClick={actions.togglePolarity}
        >
          {effectivePolarity === "dark" ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />}
        </button>

        <button
          type="button"
          data-testid="toggle-inspector-btn"
          aria-label={state.inspectorOpen ? "Masquer l'inspecteur" : "Afficher l'inspecteur"}
          aria-pressed={state.inspectorOpen}
          title={state.inspectorOpen ? "Masquer l'inspecteur" : "Afficher l'inspecteur"}
          className={`port-icon-btn${state.inspectorOpen ? " is-active" : ""}`}
          onClick={() => actions.setInspectorOpen(!state.inspectorOpen)}
        >
          {state.inspectorOpen ? (
            <PanelRightClose size={14} aria-hidden />
          ) : (
            <PanelRightOpen size={14} aria-hidden />
          )}
        </button>

        <button
          type="button"
          data-testid="evaluate-study-btn"
          className="port-simulate-cta"
          disabled={isRunning}
          onClick={() => {
            if (v4.flatbedBenchmark.active) {
              void v4.runFlatbed20ProbesBenchmark();
            } else if (is3DMode) {
              void actions.runSpatialDomain2DSolver(false);
            } else {
              void actions.evaluateStudy();
            }
          }}
        >
          <Play size={13} aria-hidden />
          <span>{isRunning ? "Calcul…" : "Simuler"}</span>
        </button>
      </div>
    </header>
  );
}
