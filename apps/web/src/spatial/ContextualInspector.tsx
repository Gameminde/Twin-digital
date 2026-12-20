import { useRef, type ChangeEvent, type CSSProperties } from "react";
import {
  AlertTriangle,
  Anchor,
  Box,
  Copy,
  Download,
  ExternalLink,
  Plus,
  Radio,
  Shield,
  Square,
  Trash2,
  Upload,
  Waves,
  X,
} from "lucide-react";
import type { ClasseNavirePortuaireDto, FamilleOuvrage2DDto } from "@sbg-ops/types";
import {
  EXEMPLARY_STRUCTURES_CATALOG,
  evaluateBathymetryNatural1_1,
  sampleStructureEndpointsDepth,
} from "./domain2dCatalog.js";
import { vesselClassSpecs, type BreakwaterArmorKind } from "./portTwinPhysics.js";
import type { CasePresetId } from "./types.js";
import { useSpatialStudio, useSpatialStudioV4 } from "./useSpatialStudioState.js";
import { WorkbenchBasinStep } from "./WorkbenchBasinLab.js";
import { TerrainProfile } from "./TerrainProfile";
import { WorkbenchBathymetryStep, WorkbenchMetoceanStep } from "./WorkbenchMetoceanBathy.js";
import { WorkbenchSolverStep, WorkbenchStructureStep } from "./WorkbenchStructureSolver.js";

function sliderProgressStyle(value: number, min: number, max: number): CSSProperties {
  const span = Math.max(1e-6, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  return { "--slider-pct": `${pct.toFixed(1)}%` } as CSSProperties;
}

const ARMOR_OPTIONS: readonly { readonly id: BreakwaterArmorKind; readonly label: string }[] = [
  { id: "roche_voronoi", label: "Enrochement Voronoï Clivé (Naturel)" },
  { id: "antifer", label: "Cubes Rainurés BCR Antifer" },
  { id: "accropode", label: "Blocs Imbriqués Accropode" },
  { id: "tetrapode", label: "Tétrapodes Béton" },
];

const VESSEL_OPTIONS: readonly { readonly id: ClasseNavirePortuaireDto; readonly label: string }[] = [
  { id: "methanier_295m", label: "Méthanier LNG (295 m · T=12,0 m)" },
  { id: "porte_conteneurs_400m", label: "Porte-Conteneurs ULCS (400 m · T=15,5 m)" },
  { id: "vraquier_225m", label: "Vraquier Panamax (225 m · T=13,8 m)" },
  { id: "roro_190m", label: "Car-Ferry / Ro-Ro (190 m · T=7,4 m)" },
];

const SITE_METOCEAN_PRESETS: readonly { readonly id: CasePresetId; readonly label: string; readonly hm0: number; readonly tp: number; readonly dir: number }[] = [
  { id: "djendjen-A6", label: "Djen Djen Centennale (Hs 9,6 m)", hm0: 9.6, tp: 14.2, dir: 15 },
  { id: "djendjen-A0", label: "Djen Djen Exploitation (Hs 5,4 m)", hm0: 5.4, tp: 12.2, dir: 15 },
  { id: "arzew", label: "Arzew Terminal GNL (Hs 4,6 m)", hm0: 4.6, tp: 11.2, dir: 10 },
  { id: "alger", label: "Baie d'Alger (Hs 3,8 m)", hm0: 3.8, tp: 10.4, dir: 20 },
  { id: "bouismail", label: "Littoral Bou-Ismail / Sablette (Hs 2,1 m)", hm0: 2.1, tp: 8.4, dir: 14 },
];

export function ContextualInspector() {
  const { state, actions } = useSpatialStudio();
  const v4 = useSpatialStudioV4();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!state.inspectorOpen) return null;

  // Module 2DV (Canal / Coupe Transversale Multicouche & NLSW 1D)
  if (state.sceneViewMode !== "port_1_1") {
    return (
      <aside
        data-testid="contextual-inspector"
        data-inspect-zone={state.activeZone}
        data-workbench-step={state.workbenchStep}
        className="port-object-inspector spatial-glass"
        aria-label="Atelier Coupe 2DV et Canal Hydraulique"
      >
        <div className="port-inspector-header">
          <div className="flex items-center gap-2 min-w-0">
            <Shield size={15} aria-hidden className="shrink-0 text-[var(--accent-brass)]" />
            <h2 className="port-inspector-heading truncate">Étude Canal &amp; Coupe 2DV</h2>
          </div>
          <button
            type="button"
            aria-label="Fermer l'inspecteur"
            className="port-icon-btn"
            onClick={() => actions.setInspectorOpen(false)}
          >
            <X size={14} aria-hidden />
          </button>
        </div>

        <div className="port-subtabs" role="tablist">
          <button
            type="button"
            className={`port-subtab${state.workbenchStep === "structure" || state.workbenchStep === "solver" ? " is-active" : ""}`}
            onClick={() => actions.setWorkbenchStep("structure", true)}
          >
            Coupe &amp; NLSW 1D
          </button>
          <button
            type="button"
            className={`port-subtab${state.workbenchStep === "metocean" || state.workbenchStep === "bathymetry" ? " is-active" : ""}`}
            onClick={() => actions.setWorkbenchStep("metocean", true)}
          >
            Houle &amp; Profil 1D
          </button>
          <button
            type="button"
            className={`port-subtab${state.workbenchStep === "basin" || state.workbenchStep === "cut_probes" ? " is-active" : ""}`}
            onClick={() => actions.setWorkbenchStep("basin", true)}
          >
            Audit Maquette 1:λ
          </button>
        </div>

        <div className="port-inspector-body">
          {state.workbenchStep === "metocean" ? (
            <WorkbenchMetoceanStep />
          ) : state.workbenchStep === "bathymetry" ? (
            <WorkbenchBathymetryStep />
          ) : state.workbenchStep === "solver" ? (
            <WorkbenchSolverStep />
          ) : state.workbenchStep === "basin" || state.workbenchStep === "cut_probes" ? (
            <WorkbenchBasinStep />
          ) : (
            <WorkbenchStructureStep />
          )}
        </div>
      </aside>
    );
  }

  // Module 3D Spatial Multi-Ouvrages 1:1
  const proj = state.spatialProject;
  const solverRes = state.spatialSolver.status === "ready" ? state.spatialSolver.result : null;
  const sel = state.spatialSelectedTarget;

  const activeOuvrage =
    sel.kind === "ouvrage"
      ? proj.ouvrages.find((o) => o.id === sel.id) ?? proj.ouvrages[0] ?? null
      : null;

  const activeBilan =
    activeOuvrage && solverRes
      ? solverRes.header.bilans_ouvrages.find((b) => b.id === activeOuvrage.id) ?? null
      : null;

  const navireBilan = solverRes ? solverRes.header.bilan_navire : null;

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await actions.importBrowserFile(file);
  };

  const headingTitle =
    sel.kind === "ocean"
      ? "Mer, Houle & Bathymétrie 1:1"
      : sel.kind === "navire" && proj.modules.navire6DOF
        ? "Navire Amarré 6-DOF & SBG"
        : activeOuvrage
          ? activeOuvrage.label
          : "Ouvrages Hydrauliques";

  const domainMaxSpan = Math.max(proj.largeurDomaineXM, proj.longueurDomaineZM);
  const halfX = Math.round(proj.largeurDomaineXM * 0.46);
  const halfZ = Math.round(proj.longueurDomaineZM * 0.46);

  return (
    <aside
      data-testid="contextual-inspector"
      data-inspect-zone={state.activeZone}
      data-selected-target={sel.kind === "ouvrage" ? `ouvrage:${sel.id}` : sel.kind}
      className="port-object-inspector spatial-glass"
      aria-label="Inspecteur contextuel de l'élément 3D sélectionné"
    >
      {/* Header */}
      <div className="port-inspector-header">
        <div className="flex items-center gap-2 min-w-0">
          {sel.kind === "ocean" ? (
            <Waves size={15} aria-hidden className="shrink-0 text-[var(--accent-brass)]" />
          ) : sel.kind === "navire" ? (
            <Anchor size={15} aria-hidden className="shrink-0 text-[var(--accent-brass)]" />
          ) : (
            <Shield size={15} aria-hidden className="shrink-0 text-[var(--accent-brass)]" />
          )}
          <h2 className="port-inspector-heading truncate">{headingTitle}</h2>
        </div>
        <button
          type="button"
          aria-label="Fermer l'inspecteur"
          className="port-icon-btn"
          onClick={() => actions.setInspectorOpen(false)}
        >
          <X size={14} aria-hidden />
        </button>
      </div>

      {/* Sibling Ouvrage Chips when inspecting structures */}
      {sel.kind === "ouvrage" && (
        <div className="port-subtabs port-subtabs-wrap" role="tablist" aria-label="Ouvrages posés dans le domaine">
          {proj.ouvrages.map((ouv) => {
            const isAct = activeOuvrage?.id === ouv.id;
            return (
              <button
                key={ouv.id}
                type="button"
                role="tab"
                data-testid={`select-ouvrage-chip-${ouv.id}`}
                aria-selected={isAct}
                className={`port-subtab truncate max-w-[132px]${isAct ? " is-active" : ""}`}
                onClick={() => actions.selectSpatialTarget({ kind: "ouvrage", id: ouv.id }, true)}
              >
                {ouv.label}
              </button>
            );
          })}
          <button
            type="button"
            data-testid="inspector-quick-add-btn"
            title="Ajouter un nouvel ouvrage dans le domaine"
            className="port-subtab"
            onClick={() => {
              const defFam: FamilleOuvrage2DDto =
                proj.typeProjet === "littoral_plage"
                  ? "epi_brise_lames"
                  : proj.typeProjet === "station_dessalement"
                    ? "prise_dessalement"
                    : proj.typeProjet === "barrage_hydraulique"
                      ? "barrage_deversoir"
                      : "quai_jarlan";
              actions.addSpatialOuvrage(defFam);
            }}
          >
            <Plus size={12} aria-hidden />
          </button>
        </div>
      )}

      <div className="port-inspector-body">
        {/* ================================================================
            1. OCEAN, METOCEAN & ADAPTIVE BATHYMETRY INSPECTOR
            ================================================================ */}
        {sel.kind === "ocean" && (
          <div className="port-section-stack">
            {proj.terrain && <TerrainProfile project={proj} onChange={actions.updateSpatialProject} />}
            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>Climat météo-marin de référence</span>
              </div>
              <select
                aria-label="Climat de référence"
                className="port-select-full"
                value=""
                onChange={(e) => {
                  const found = SITE_METOCEAN_PRESETS.find((s) => s.id === e.target.value);
                  if (found) {
                    actions.updateSpatialProject({
                      hm0LargeM: found.hm0,
                      tpS: found.tp,
                      dirHouleDeg: found.dir,
                    });
                  }
                }}
              >
                <option value="">Choisir un état de mer type…</option>
                {SITE_METOCEAN_PRESETS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              {proj.navire.classe === "methanier_295m" && (
                <small>Silhouette Moss indicative · cuves hors calcul</small>
              )}
            </div>

            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>
                  {proj.typeProjet === "barrage_hydraulique"
                    ? "Charge hydraulique amont H₀"
                    : "Hauteur significative au large Hm0"}
                </span>
                <strong className="tabular-nums">{proj.hm0LargeM.toFixed(2)} m</strong>
              </div>
              <input
                type="range"
                data-testid="port-hm0-slider"
                min={proj.terrain ? 0 : 0.3}
                max={13.0}
                step={0.1}
                value={proj.hm0LargeM}
                style={sliderProgressStyle(proj.hm0LargeM, proj.terrain ? 0 : 0.3, 13.0)}
                onChange={(e) => actions.updateSpatialProject({ hm0LargeM: Number(e.target.value) })}
              />
            </div>

            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>Période de pic Tp</span>
                <strong className="tabular-nums">{proj.tpS.toFixed(1)} s</strong>
              </div>
              <input
                type="range"
                data-testid="port-tp-slider"
                min={3.5}
                max={20.0}
                step={0.2}
                value={proj.tpS}
                style={sliderProgressStyle(proj.tpS, 3.5, 20.0)}
                onChange={(e) => actions.updateSpatialProject({ tpS: Number(e.target.value) })}
              />
            </div>

            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>Incidence houle</span>
                <strong className="tabular-nums">{proj.dirHouleDeg.toFixed(0)}°</strong>
              </div>
              <input
                type="range"
                min={-65}
                max={65}
                step={1}
                value={proj.dirHouleDeg}
                style={sliderProgressStyle(proj.dirHouleDeg, -65, 65)}
                onChange={(e) => actions.updateSpatialProject({ dirHouleDeg: Number(e.target.value) })}
              />
            </div>

            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>Niveau d&apos;eau statique (ZH)</span>
                <strong className="tabular-nums">
                  {proj.niveauEauZhM >= 0 ? "+" : ""}
                  {proj.niveauEauZhM.toFixed(2)} m
                </strong>
              </div>
              <input
                type="range"
                min={-1.5}
                max={6.0}
                step={0.05}
                value={proj.niveauEauZhM}
                style={sliderProgressStyle(proj.niveauEauZhM, -1.5, 6.0)}
                onChange={(e) => actions.updateSpatialProject({ niveauEauZhM: Number(e.target.value) })}
              />
            </div>

            {/* Adaptive Bathymetry & Domain Controls */}
            <div className="port-metrics-card">
              <div className="port-metrics-title">{proj.terrain ? "Repère local · m ZH" : "Bathymétrie synthétique"}</div>
              {!proj.terrain && <>

              <div className="port-control-group">
                <div className="port-control-label-row">
                  <span>Profondeur au large</span>
                  <strong className="tabular-nums">-{proj.profondeurLargeM.toFixed(1)} m</strong>
                </div>
                <input
                  type="range"
                  data-testid="ocean-max-depth-slider"
                  min={2.5}
                  max={120}
                  step={0.5}
                  value={proj.profondeurLargeM}
                  style={sliderProgressStyle(proj.profondeurLargeM, 2.5, 120)}
                  onChange={(e) =>
                    actions.updateSpatialProject({ profondeurLargeM: Number(e.target.value) })
                  }
                />
              </div>

              {proj.typeProjet === "port_maritime" && (
                <div className="port-control-group">
                  <div className="port-control-label-row">
                    <span>Profondeur bassin portuaire</span>
                    <strong className="tabular-nums">-{proj.profondeurBassinPortM.toFixed(1)} m</strong>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={30}
                    step={0.5}
                    value={proj.profondeurBassinPortM}
                    style={sliderProgressStyle(proj.profondeurBassinPortM, 5, 30)}
                    onChange={(e) =>
                      actions.updateSpatialProject({ profondeurBassinPortM: Number(e.target.value) })
                    }
                  />
                </div>
              )}

              <div className="port-control-group">
                <div className="port-control-label-row">
                  <span>Étendue domaine (Lx × Lz)</span>
                  <strong className="tabular-nums">
                    {proj.largeurDomaineXM.toFixed(0)} × {proj.longueurDomaineZM.toFixed(0)} m
                  </strong>
                </div>
                <input
                  type="range"
                  min={140}
                  max={2400}
                  step={20}
                  value={proj.largeurDomaineXM}
                  style={sliderProgressStyle(proj.largeurDomaineXM, 140, 2400)}
                  onChange={(e) => {
                    const lx = Number(e.target.value);
                    const ratio = proj.longueurDomaineZM / Math.max(80, proj.largeurDomaineXM);
                    actions.updateSpatialProject({
                      largeurDomaineXM: lx,
                      longueurDomaineZM: Math.round(Math.max(120, Math.min(2400, lx * ratio))),
                    });
                  }}
                />
              </div>
              </>}
              <label className="flex items-center gap-2 text-xs cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={proj.showIsobaths}
                  onChange={(e) => actions.updateSpatialProject({ showIsobaths: e.target.checked })}
                />
                <span>Isobathes et ligne d’eau</span>
              </label>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.txt,.json,.nc,.cdf,.netcdf"
              className="hidden"
              onChange={(evChange) => void handleFileChange(evChange)}
            />
            <button
              type="button"
              data-testid="import-data-btn"
              className="port-secondary-btn w-full"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={13} aria-hidden />
              <span>Importer Houle Réelle (Copernicus NetCDF / CSV)</span>
            </button>
          </div>
        )}

        {/* ================================================================
            2. DEDICATED PER-STRUCTURE / QUAY INSPECTOR (MOUSE-SYNCED)
            ================================================================ */}
        {sel.kind === "ouvrage" && activeOuvrage && (
          <div className="port-section-stack">
            {/* Name + Duplicate + Delete */}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                data-testid="ouvrage-label-input"
                aria-label="Nom de l'ouvrage"
                className="port-text-input flex-1"
                value={activeOuvrage.label}
                onChange={(e) =>
                  actions.updateSpatialOuvrage(activeOuvrage.id, { label: e.target.value })
                }
              />
              <button
                type="button"
                data-testid="duplicate-ouvrage-btn"
                title="Dupliquer cet ouvrage sur le domaine"
                className="port-secondary-btn px-2.5"
                onClick={() => actions.duplicateSpatialOuvrage(activeOuvrage.id)}
              >
                <Copy size={13} aria-hidden />
                <span>Dupliquer</span>
              </button>
              <button
                type="button"
                data-testid="delete-ouvrage-btn"
                title="Supprimer cet ouvrage"
                aria-label="Supprimer cet ouvrage"
                className="port-icon-btn"
                onClick={() => actions.removeSpatialOuvrage(activeOuvrage.id)}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </div>

            {/* Live Bathymetric Foundation Readout */}
            {(() => {
              const localD = sampleStructureEndpointsDepth(proj, activeOuvrage);
              const dA = activeBilan ? activeBilan.profondeur_debut_m : localD.depthStartM;
              const dB = activeBilan ? activeBilan.profondeur_fin_m : localD.depthEndM;
              const dM = activeBilan ? activeBilan.profondeur_moyenne_m : localD.depthMeanM;
              return (
                <div className="port-foundation-banner" data-testid="ouvrage-depth-banner">
                  <div className="flex items-center justify-between text-xs">
                    <span>Profondeur locale d&apos;assise</span>
                    <strong className="tabular-nums text-[var(--accent-brass)]">
                      d = {dA.toFixed(2)} m → {dB.toFixed(2)} m (moy. {dM.toFixed(2)} m)
                    </strong>
                  </div>
                </div>
              );
            })()}

            {/* Curvilinear Polyline & Longitudinal Toe-Depth Spark-Profile d(s) for embankments */}
            {(activeOuvrage.famille === "digue_talus" ||
              activeOuvrage.famille === "epi_brise_lames" ||
              activeOuvrage.famille === "plage_absorbante") &&
              (() => {
                const hasPoly = Boolean(
                  activeOuvrage.sommetsXZ && activeOuvrage.sommetsXZ.length >= 2,
                );
                const rad = (activeOuvrage.angleDeg * Math.PI) / 180;
                const hL = activeOuvrage.longueurM * 0.5;
                const ctrlPts: ReadonlyArray<readonly [number, number]> =
                  hasPoly && activeOuvrage.sommetsXZ
                    ? activeOuvrage.sommetsXZ
                    : [
                        [
                          activeOuvrage.cxM - hL * Math.cos(rad),
                          activeOuvrage.czM - hL * Math.sin(rad),
                        ],
                        [
                          activeOuvrage.cxM + hL * Math.cos(rad),
                          activeOuvrage.czM + hL * Math.sin(rad),
                        ],
                      ];

                // Sample 14 stations along control polyline for longitudinal seabed depth profile d(s)
                const profSamples: number[] = [];
                const nSt = 14;
                for (let k = 0; k < nSt; k += 1) {
                  const u = k / (nSt - 1);
                  const segFloat = u * (ctrlPts.length - 1);
                  const i0 = Math.min(ctrlPts.length - 2, Math.floor(segFloat));
                  const f = segFloat - i0;
                  const sx = ctrlPts[i0][0] + (ctrlPts[i0 + 1][0] - ctrlPts[i0][0]) * f;
                  const sz = ctrlPts[i0][1] + (ctrlPts[i0 + 1][1] - ctrlPts[i0][1]) * f;
                  const zbLoc = evaluateBathymetryNatural1_1(proj, sx, sz);
                  profSamples.push(Math.max(0, proj.niveauEauZhM - zbLoc));
                }
                const maxProf = Math.max(2.0, ...profSamples);
                const polyLineSvg = profSamples
                  .map((dVal, i) => {
                    const px = (i / (nSt - 1)) * 220;
                    const py = 4 + (dVal / maxProf) * 28;
                    return `${px.toFixed(1)},${py.toFixed(1)}`;
                  })
                  .join(" ");

                const cliRows =
                  activeOuvrage.armorKind === "accropode"
                    ? Math.round(
                        ((activeOuvrage.coteCreteM + maxProf) *
                          Math.hypot(1, activeOuvrage.cotAlpha)) /
                          Math.max(0.4, 0.63 * activeOuvrage.dn50M),
                      )
                    : 0;

                return (
                  <div className="port-curvilinear-card" data-testid="ouvrage-curvilinear-card">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span>
                        {hasPoly
                          ? `Polyligne curviligne (${ctrlPts.length} sommets)`
                          : "Tracé rectiligne (2 extrémités)"}
                      </span>
                      <button
                        type="button"
                        data-testid="toggle-curvilinear-mode-btn"
                        className="port-inline-link-btn"
                        onClick={() => {
                          if (hasPoly) {
                            actions.updateSpatialOuvrage(activeOuvrage.id, {
                              sommetsXZ: undefined,
                            });
                          } else {
                            const nx = Math.sin(rad);
                            const nz = -Math.cos(rad);
                            const bend = Math.max(12, activeOuvrage.longueurM * 0.14);
                            actions.updateSpatialOuvrage(activeOuvrage.id, {
                              sommetsXZ: [
                                [
                                  Number((activeOuvrage.cxM - hL * Math.cos(rad)).toFixed(1)),
                                  Number((activeOuvrage.czM - hL * Math.sin(rad)).toFixed(1)),
                                ],
                                [
                                  Number((activeOuvrage.cxM + nx * bend).toFixed(1)),
                                  Number((activeOuvrage.czM + nz * bend).toFixed(1)),
                                ],
                                [
                                  Number((activeOuvrage.cxM + hL * Math.cos(rad)).toFixed(1)),
                                  Number((activeOuvrage.czM + hL * Math.sin(rad)).toFixed(1)),
                                ],
                              ],
                              rayonCongeM: Math.max(12, Math.round(activeOuvrage.dn50M * 8)),
                            });
                          }
                        }}
                      >
                        {hasPoly ? "Rectifier" : "Courber (3 pts)"}
                      </button>
                    </div>

                    <svg
                      viewBox="0 0 220 36"
                      width="100%"
                      height="36"
                      aria-label="Profil longitudinal de profondeur sous l'ouvrage"
                    >
                      <line
                        x1="0"
                        y1="4"
                        x2="220"
                        y2="4"
                        stroke="currentColor"
                        strokeOpacity="0.22"
                        strokeDasharray="3 3"
                      />
                      <polyline
                        fill="none"
                        stroke="var(--accent-brass)"
                        strokeWidth="1.8"
                        points={polyLineSvg}
                      />
                    </svg>

                    {cliRows > 20 && (
                      <div className="port-physics-alert" role="note">
                        <AlertTriangle size={12} aria-hidden className="shrink-0 mt-0.5" />
                        <span>
                          Monocouche Accropode : {cliRows} rangs sur rampant (&gt; limite CLI 20 rangs).
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

            {/* Architecture Family Selector */}
            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>Architecture &amp; style constructif</span>
              </div>
              <select
                data-testid="ouvrage-famille-select"
                aria-label="Famille d'ouvrage"
                className="port-select-full"
                value={activeOuvrage.famille}
                onChange={(e) =>
                  actions.updateSpatialOuvrage(activeOuvrage.id, {
                    famille: e.target.value as FamilleOuvrage2DDto,
                  })
                }
              >
                {EXEMPLARY_STRUCTURES_CATALOG.map((cat) => (
                  <option key={cat.famille} value={cat.famille}>
                    {cat.shortLabel} ({cat.badge})
                  </option>
                ))}
              </select>
            </div>

            {/* Position & Dimensions synced 2-way with 3D mouse gizmos */}
            <div className="grid grid-cols-2 gap-2">
              <div className="port-control-group">
                <div className="port-control-label-row">
                  <span>Position X</span>
                  <strong className="tabular-nums">{activeOuvrage.cxM.toFixed(1)} m</strong>
                </div>
                <input
                  type="range"
                  min={-halfX}
                  max={halfX}
                  step={1}
                  value={activeOuvrage.cxM}
                  style={sliderProgressStyle(activeOuvrage.cxM, -halfX, halfX)}
                  onChange={(e) =>
                    actions.updateSpatialOuvrage(activeOuvrage.id, { cxM: Number(e.target.value) })
                  }
                />
              </div>

              <div className="port-control-group">
                <div className="port-control-label-row">
                  <span>Position Z (côte)</span>
                  <strong className="tabular-nums">{activeOuvrage.czM.toFixed(1)} m</strong>
                </div>
                <input
                  type="range"
                  data-testid="ouvrage-cz-slider"
                  min={-halfZ}
                  max={halfZ}
                  step={1}
                  value={activeOuvrage.czM}
                  style={sliderProgressStyle(activeOuvrage.czM, -halfZ, halfZ)}
                  onChange={(e) =>
                    actions.updateSpatialOuvrage(activeOuvrage.id, { czM: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>Longueur développée L</span>
                <strong className="tabular-nums">{activeOuvrage.longueurM.toFixed(1)} m</strong>
              </div>
              <input
                type="range"
                data-testid="ouvrage-length-slider"
                min={14}
                max={Math.max(Math.ceil(activeOuvrage.longueurM), Math.round(domainMaxSpan * 0.85))}
                step={2}
                value={activeOuvrage.longueurM}
                style={sliderProgressStyle(activeOuvrage.longueurM, 14, Math.round(domainMaxSpan * 0.85))}
                onChange={(e) =>
                  actions.updateSpatialOuvrage(activeOuvrage.id, { longueurM: Number(e.target.value) })
                }
              />
            </div>

            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>
                  {activeOuvrage.famille === "quai_jarlan"
                    ? "Largeur quai & chambre Jarlan B"
                    : "Largeur d'ouvrage B"}
                </span>
                <strong className="tabular-nums">{activeOuvrage.largeurM.toFixed(1)} m</strong>
              </div>
              <input
                type="range"
                data-testid="ouvrage-width-slider"
                min={3.5}
                max={60}
                step={0.5}
                value={activeOuvrage.largeurM}
                style={sliderProgressStyle(activeOuvrage.largeurM, 3.5, 60)}
                onChange={(e) =>
                  actions.updateSpatialOuvrage(activeOuvrage.id, { largeurM: Number(e.target.value) })
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="port-control-group">
                <div className="port-control-label-row">
                  <span>{activeOuvrage.sommetsXZ?.length ? "Rotation du tracé" : "Orientation θ"}</span>
                  <strong className="tabular-nums">{activeOuvrage.angleDeg.toFixed(0)}°</strong>
                </div>
                <input
                  type="range"
                  data-testid="ouvrage-angle-slider"
                  min={-180}
                  max={180}
                  step={1}
                  value={activeOuvrage.angleDeg}
                  style={sliderProgressStyle(activeOuvrage.angleDeg, -180, 180)}
                  onChange={(e) =>
                    actions.updateSpatialOuvrage(activeOuvrage.id, { angleDeg: Number(e.target.value) })
                  }
                />
              </div>

              <div className="port-control-group">
                <div className="port-control-label-row">
                  <span>Cote crête (ZH)</span>
                  <strong className="tabular-nums">{activeOuvrage.coteCreteM.toFixed(1)} m</strong>
                </div>
                <input
                  type="range"
                  min={proj.typeProjet === "station_dessalement" ? -35 : -4}
                  max={18}
                  step={0.2}
                  value={activeOuvrage.coteCreteM}
                  style={sliderProgressStyle(
                    activeOuvrage.coteCreteM,
                    proj.typeProjet === "station_dessalement" ? -35 : -4,
                    18,
                  )}
                  onChange={(e) =>
                    actions.updateSpatialOuvrage(activeOuvrage.id, { coteCreteM: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            {/* Individual Rust 2DH Hydrodynamic Proof Card */}
            {solverRes?.is_lem3_celeris && !activeBilan && (
              <div className="port-physics-alert" role="note">
                {proj.terrain && proj.hm0LargeM === 0
                  ? "Mer au repos · tenue non évaluée."
                  : "Bilan indisponible : vérifier les stations et les limites du domaine."}
              </div>
            )}
            {activeBilan && (
              <div className="port-metrics-card" data-testid="ouvrage-hydro-bilan">
                <div className="port-metrics-title flex items-center justify-between">
                  <span>{solverRes?.is_lem3_celeris ? "Bilan initial · indicatif" : "Estimation 2DH"}</span>
                  <span
                    className={`port-verdict-pill ${
                      activeBilan.verdict === "TIENT" || activeBilan.verdict === "CALME"
                        ? "is-ok"
                        : activeBilan.verdict === "LIMITE" || activeBilan.verdict === "AGITÉ"
                          ? "is-warn"
                          : "is-crit"
                    }`}
                  >
                    {activeBilan.verdict}
                  </span>
                </div>

                {activeBilan.alerte_physique && (
                  <div className="port-physics-alert" role="note">
                    <AlertTriangle size={13} aria-hidden className="shrink-0 mt-0.5" />
                    <span>{activeBilan.alerte_physique}</span>
                  </div>
                )}

                <div className="port-metrics-grid">
                  <div>
                    <span>{solverRes?.is_lem3_celeris ? "Hm0 · face avant" : "Hs incidente"}</span>
                    <strong className="tabular-nums">{activeBilan.hs_incidente_m.toFixed(2)} m</strong>
                  </div>
                  {(!solverRes?.is_lem3_celeris || !activeOuvrage.famille.startsWith("quai_")) && (
                    <div>
                      <span>{solverRes?.is_lem3_celeris ? "Hm0 · face arrière" : "Hs abritée / poste"}</span>
                      <strong className="tabular-nums">{activeBilan.hs_abritee_m.toFixed(2)} m</strong>
                    </div>
                  )}
                  <div>
                    <span>Kr estimé</span>
                    <strong className="tabular-nums">{activeBilan.kr_effectif.toFixed(2)}</strong>
                  </div>
                  <div>
                    <span title="1 − Kr² : transmission et dissipation non séparées">Part non réfléchie</span>
                    <strong className="tabular-nums">{activeBilan.energie_dissipee_pct.toFixed(0)} %</strong>
                  </div>
                  <div>
                    <span>Effort hydrodynamique</span>
                    <strong className="tabular-nums">{activeBilan.force_max_kn_par_m.toFixed(0)} kN/m</strong>
                  </div>
                  {activeOuvrage.famille !== "prise_dessalement" && (
                    <div>
                      <span>{proj.typeProjet === "barrage_hydraulique" ? "Débit déversé q" : "q indicatif"}</span>
                      <strong className="tabular-nums">
                        {activeBilan.q_franchissement_l_s_m >= 1000
                          ? `${(activeBilan.q_franchissement_l_s_m / 1000).toFixed(2)} m³/s/m`
                          : `${activeBilan.q_franchissement_l_s_m.toFixed(2)} L/s/m`}
                      </strong>
                    </div>
                  )}
                  <div>
                    <span>Sécurité SF gliss / renv</span>
                    <strong className="tabular-nums">
                      {activeBilan.sf_glissement.toFixed(2)} / {activeBilan.sf_renversement.toFixed(2)}
                    </strong>
                  </div>
                  <div>
                    <span>Affouillement pied</span>
                    <strong className="tabular-nums">{activeBilan.affouillement_pied_m.toFixed(2)} m</strong>
                  </div>
                </div>
              </div>
            )}

            {/* Expert Engineering Details Accordion (collapsed by default to avoid clutter) */}
            <details className="port-expert-accordion">
              <summary>Matériaux, Porosité &amp; Souille de Dragage</summary>
              <div className="port-section-stack pt-2">
                {(activeOuvrage.famille === "digue_talus" ||
                  activeOuvrage.famille === "epi_brise_lames" ||
                  activeOuvrage.famille === "plage_absorbante") && (
                  <div className="port-control-group">
                    <div className="port-control-label-row">
                      <span>Carapace 3D</span>
                    </div>
                    <select
                      className="port-select-full"
                      value={activeOuvrage.armorKind}
                      onChange={(e) =>
                        actions.updateSpatialOuvrage(activeOuvrage.id, {
                          armorKind: e.target.value as BreakwaterArmorKind,
                        })
                      }
                    >
                      {ARMOR_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div className="port-control-group">
                    <div className="port-control-label-row">
                      <span>Diamètre Dn50</span>
                      <strong className="tabular-nums">{activeOuvrage.dn50M.toFixed(2)} m</strong>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={3.6}
                      step={0.05}
                      value={activeOuvrage.dn50M}
                      onChange={(e) =>
                        actions.updateSpatialOuvrage(activeOuvrage.id, { dn50M: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="port-control-group">
                    <div className="port-control-label-row">
                      <span>Porosité ε</span>
                      <strong className="tabular-nums">{(activeOuvrage.porosite * 100).toFixed(0)} %</strong>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.55}
                      step={0.02}
                      value={activeOuvrage.porosite}
                      onChange={(e) =>
                        actions.updateSpatialOuvrage(activeOuvrage.id, { porosite: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>

                <div className="port-control-group">
                  <label className="flex items-center justify-between text-xs cursor-pointer">
                    <span>Souille de dragage devant l&apos;ouvrage</span>
                    <input
                      type="checkbox"
                      checked={activeOuvrage.souilleDragageM !== null}
                      onChange={(e) =>
                        actions.updateSpatialOuvrage(activeOuvrage.id, {
                          souilleDragageM: e.target.checked ? 16.5 : null,
                        })
                      }
                    />
                  </label>
                  {activeOuvrage.souilleDragageM !== null && (
                    <div className="pt-1">
                      <div className="flex justify-between text-xs">
                        <span>Cote de dragage</span>
                        <strong className="tabular-nums">-{activeOuvrage.souilleDragageM.toFixed(1)} m</strong>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={28}
                        step={0.5}
                        value={activeOuvrage.souilleDragageM}
                        onChange={(e) =>
                          actions.updateSpatialOuvrage(activeOuvrage.id, {
                            souilleDragageM: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  )}
                </div>
              </div>
            </details>
          </div>
        )}

        {/* ================================================================
            3. SHIP 6-DOF & SBG EKINOX INSPECTOR (ONLY WHEN MODULE ACTIVE)
            ================================================================ */}
        {sel.kind === "navire" && proj.modules.navire6DOF && (
          <div className="port-section-stack">
            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>Navire de projet</span>
              </div>
              <select
                data-testid="port-vessel-select"
                className="port-select-full"
                value={proj.navire.classe}
                onChange={(e) =>
                  actions.updateSpatialProject({
                    navire: { ...proj.navire, classe: e.target.value as ClasseNavirePortuaireDto },
                  })
                }
              >
                {VESSEL_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="port-control-group">
              <div className="port-control-label-row">
                <span>Quai d&apos;accostage (dynamique)</span>
              </div>
              <select
                data-testid="port-berth-quay-select"
                className="port-select-full"
                value={proj.navire.quaiId}
                onChange={(e) =>
                  actions.updateSpatialProject({
                    navire: { ...proj.navire, quaiId: e.target.value },
                  })
                }
              >
                <option value="">Aucun quai sélectionné</option>
                {proj.ouvrages.filter((o) => o.famille.startsWith("quai_")).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="port-control-group">
                <div className="port-control-label-row">
                  <span>Aussières</span>
                  <strong className="tabular-nums">{proj.navire.nbAussieres}</strong>
                </div>
                <input
                  type="range"
                  min={6}
                  max={18}
                  step={2}
                  value={proj.navire.nbAussieres}
                  onChange={(e) =>
                    actions.updateSpatialProject({
                      navire: { ...proj.navire, nbAussieres: Number(e.target.value) },
                    })
                  }
                />
              </div>

              <div className="port-control-group">
                <div className="port-control-label-row">
                  <span>Mou d&apos;amarrage</span>
                  <strong className="tabular-nums">{proj.navire.amarrageMouPct.toFixed(1)} %</strong>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={5.0}
                  step={0.2}
                  value={proj.navire.amarrageMouPct}
                  onChange={(e) =>
                    actions.updateSpatialProject({
                      navire: { ...proj.navire, amarrageMouPct: Number(e.target.value) },
                    })
                  }
                />
              </div>
            </div>

            {navireBilan && (
              <div className="port-metrics-card" data-testid="navire-hydro-bilan">
                <div className="port-metrics-title flex items-center justify-between">
                  <span>{solverRes?.is_lem3_celeris ? "Tenue initiale · indicative" : "Estimation de tenue à quai"}</span>
                  <span
                    className={`port-verdict-pill ${
                      ["TENUE CERTIFIÉE", "SOUS LES SEUILS"].includes(navireBilan.verdict)
                        ? "is-ok"
                        : navireBilan.verdict === "VIGILANCE"
                          ? "is-warn"
                          : "is-crit"
                    }`}
                  >
                    {navireBilan.verdict === "TENUE CERTIFIÉE" ? "SOUS LES SEUILS" : navireBilan.verdict}
                  </span>
                </div>

                {!navireBilan.pied_pilote_ok && (
                  <div className="port-physics-alert" role="alert">
                    <AlertTriangle size={13} aria-hidden className="shrink-0 mt-0.5" />
                    <span>
                      Pied de pilote insuffisant : profondeur au quai ({navireBilan.profondeur_poste_m.toFixed(1)} m) &lt; 1,12 × tirant d&apos;eau ({(vesselClassSpecs(proj.navire.classe).draftM * 1.12).toFixed(1)} m). Activez une souille de dragage ou déplacez le quai !
                    </span>
                  </div>
                )}

                <div className="port-metrics-grid">
                  <div>
                    <span>Hs au poste / seuil interne</span>
                    <strong className="tabular-nums">
                      {navireBilan.hs_poste_m.toFixed(2)} / {navireBilan.hs_adm_pianc_m.toFixed(2)} m
                    </strong>
                  </div>
                  <div>
                    <span>Roulis / Tangage</span>
                    <strong className="tabular-nums">
                      ±{navireBilan.roulis_max_deg.toFixed(2)}° / ±{navireBilan.tangage_max_deg.toFixed(2)}°
                    </strong>
                  </div>
                  <div>
                    <span>Cavalement / Embardée</span>
                    <strong className="tabular-nums">
                      ±{navireBilan.cavalement_max_m.toFixed(2)} m / ±{navireBilan.embardee_max_m.toFixed(2)} m
                    </strong>
                  </div>
                  <div>
                    <span title="Demande estimée avant rupture, pas une tension mesurée">Demande / MBL</span>
                    <strong className="tabular-nums">
                      {navireBilan.tension_max_kn.toFixed(0)} kN ({navireBilan.tension_mbl_pct.toFixed(0)} %)
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* SBG Ekinox Hardware Bridge */}
            <div className="port-metrics-card">
              <div className="port-metrics-title flex items-center gap-1.5">
                <Radio size={13} aria-hidden />
                <span>Centrale Inertielle SBG Ekinox</span>
              </div>
              {state.portTwinConfig.ekinoxSourceMode === "sbg_live_or_replay" && (
                <div role="status" className="text-xs py-1">
                  {!state.sbgPortConnected ? "Agent SBG non connecté" :
                    state.sbgReplayActive ? (state.sbgPortPose ? "Rejeu SBG" : "Rejeu sans mesure récente") :
                    state.sbgActiveSessionId ? "Confirmation en attente" :
                    !state.sbgPortSessions.length ? "Aucune session disponible" : "Agent SBG connecté"}
                  {state.sbgActiveSessionId && <div className="break-all">{state.sbgActiveSessionId}</div>}
                  {state.sbgPortSessions.length > 0 && !state.sbgActiveSessionId && (
                    <select
                      aria-label="Session SBG à rejouer"
                      className="w-full mt-1"
                      value=""
                      onChange={(event) => actions.startPortSbgReplay(event.target.value)}
                    >
                      <option value="" disabled>Choisir la session à rejouer</option>
                      {state.sbgPortSessions.map((s) => <option key={s.id} value={s.id}>{s.id}</option>)}
                    </select>
                  )}
                </div>
              )}
              <div className="flex gap-2 pt-1">
                {state.portTwinConfig.ekinoxSourceMode !== "sbg_live_or_replay" ? (
                  <button
                    type="button"
                    className="port-secondary-btn flex-1"
                    onClick={() => actions.updatePortConfig({ ekinoxSourceMode: "sbg_live_or_replay" })}
                  >
                    Sessions SBG
                  </button>
                ) : (
                  <button
                    type="button"
                    className="port-secondary-btn flex-1"
                    onClick={() => {
                      actions.stopPortSbgReplay();
                      actions.updatePortConfig({ ekinoxSourceMode: "twin_hydro" });
                    }}
                  >
                    <Square size={12} aria-hidden />
                    <span>{state.sbgReplayActive ? "Arrêter le rejeu" : "Fermer"}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="port-secondary-btn"
                  onClick={() => actions.openEkinoxWindow()}
                >
                  <ExternalLink size={12} aria-hidden />
                  <span>Banc SBG</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================
            4. 1-CLICK OPENFOAM (olaFlow) CFD CASE & 3D GLB EXPORT CARD
            ================================================================ */}
        <div className="port-metrics-card mt-3" data-testid="cfd-glb-export-card">
          <div className="port-metrics-title flex items-center justify-between gap-2">
            <span>{proj.terrain ? "Maillage du site" : "Échanges techniques"}</span>
            {!proj.terrain && v4.olaFlowExport.status === "ready" && v4.olaFlowExport.lastResult && (
              <span className="port-verdict-pill is-ok">
                {v4.olaFlowExport.lastResult.files.length} dicts prêts
              </span>
            )}
          </div>
          {!proj.terrain && v4.olaFlowExport.status === "error" && v4.olaFlowExport.error && (
            <div className="port-physics-alert" role="alert" data-testid="olaflow-export-error">
              <AlertTriangle size={12} aria-hidden className="shrink-0 mt-0.5" />
              <span>{v4.olaFlowExport.error}</span>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {!proj.terrain && <button
              type="button"
              data-testid="export-olaflow-btn"
              disabled={v4.olaFlowExport.status === "running"}
              className="port-secondary-btn flex-1"
              onClick={() => {
                void v4.triggerOlaFlowExport();
              }}
            >
              <Download size={13} aria-hidden />
              <span>
                {v4.olaFlowExport.status === "running"
                  ? "Génération olaFlow…"
                  : "Préparer le cas olaFlow"}
              </span>
            </button>}
            <button
              type="button"
              data-testid="export-glb-btn"
              disabled={v4.glbExportStatus === "running"}
              className="port-secondary-btn"
              title="Exporter la scène 3D active au format binaire glTF 2.0 (.glb)"
              onClick={() => {
                void v4.triggerGlbSceneExport();
              }}
            >
              <Box size={13} aria-hidden />
              <span>Export GLB</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
