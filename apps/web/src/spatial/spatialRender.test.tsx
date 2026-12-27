import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  CalibrateJumeauResponse,
  ClashAnalogueMatchDto,
  FroudeEvaluateResponse,
  SeparateV2Response,
  StudyEvaluateResponse,
} from "@sbg-ops/types";
import { LemEngineError, type LemEngineClient } from "../lib/lemEngineClient.js";
import { computeLocalScaleGuardrails } from "../twin/twinCatalog.js";
import { AtlasView } from "./atlas/AtlasView.js";
import {
  CommandBarPanel,
  ContextualInspector,
  DEFAULT_PORT_TWIN_CONFIG_1_1,
  ParametricCut2DSvg,
  ParametricCut2DView,
  SpatialStudio,
  SpatialStudioProvider,
  TwinTelemetryDock,
  VvuqClashSheetPanel,
  buildCasePresetDefaults,
  buildFastPreviewDomain2D,
  buildPresetSpatialProject,
  buildSpatialCommandItems,
  evaluatePortTwinLocal1_1,
  filterSpatialCommands,
  toGuardrailInputs,
  useSpatialStudio,
  type SpatialStudioActions,
  type SpatialStudioState,
} from "./index.js";

function SeamConsumerProbe({
  onCapture,
}: {
  readonly onCapture?: (actions: SpatialStudioActions) => void;
}) {
  const { state, actions } = useSpatialStudio();
  onCapture?.(actions);
  return (
    <div
      data-testid="verdict-capsule"
      data-case={state.casePresetId}
      data-stale={String(state.studyStale)}
      data-polarity={state.polarity}
      data-toggle-fn={String(typeof actions.togglePolarity === "function")}
      data-local-guardrails={state.localGuardrails ? "present" : "null"}
      data-draft-errors={String(Object.keys(state.draftErrors).length)}
    >
      Verdict Slot ({state.probes.length} sondes)
    </div>
  );
}

describe("M3 SpatialStudio SSR render & M3->M4 seam", () => {
  it("renders fullscreen 3D viewport, modular top studio bar, object inspector, binary polarity, and M4 slots", () => {
    const html = renderToStaticMarkup(
      <SpatialStudio
        slots={{
          bottomDock: <SeamConsumerProbe />,
          overlaySheet: <div data-testid="vvuq-clash-sheet">VVUQ Sheet</div>,
          commandDialog: <div data-testid="command-bar-dialog">Command Dialog</div>,
        }}
      />,
    );

    expect(html).toContain('data-testid="lem-studio-root"');
    expect(html).toContain('data-polarity="dark"');
    expect(html).toContain('data-testid="basin-viewport-3d"');
    expect(html).toContain('data-testid="viewport-camera-hud"');
    expect(html).toContain('data-testid="cam-preset-overview"');
    expect(html).toContain('data-testid="cam-preset-top_probes"');
    expect(html).toContain('data-testid="cam-preset-structure_closeup"');
    expect(html).toContain('data-testid="open-project-launcher-btn"');
    expect(html).toContain('data-testid="add-ouvrage-menu-btn"');
    expect(html).toContain('data-testid="switch-mode-3d"');
    expect(html).toContain('data-testid="switch-mode-2dv"');

    expect(html).toContain('data-testid="flow-pill-struct"');
    expect(html).toContain('data-testid="flow-pill-wave"');
    expect(html).toContain('data-testid="flow-pill-probes"');
    expect(html).toContain('data-testid="visual-layer-select"');
    expect(html).toContain('data-testid="theme-polarity-toggle"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('data-testid="open-ekinox-btn"');
    expect(html).toContain('data-testid="evaluate-study-btn"');
    expect(html).toContain('data-testid="ouvrage-depth-banner"');
    expect(html).toContain('data-testid="duplicate-ouvrage-btn"');

    // M3->M4 seam slots rendered inside SpatialStudioProvider
    expect(html).toContain('data-testid="verdict-capsule"');
    expect(html).toContain('data-case="djendjen-A6"');
    expect(html).toContain('data-toggle-fn="true"');
    expect(html).toContain('data-local-guardrails="present"');
    expect(html).toContain('data-draft-errors="0"');
    expect(html).toContain('data-testid="vvuq-clash-sheet"');
    expect(html).toContain('data-testid="command-bar-dialog"');

    // Only the workshop loads on first launch; the hydraulic viewport stays unmounted.
    const launcherHtml = renderToStaticMarkup(<SpatialStudio initialLauncherOpen />);
    expect(launcherHtml).toContain("Ouverture du site");
    expect(launcherHtml).not.toContain('data-testid="coastal-atlas"');
    expect(launcherHtml).not.toContain('data-testid="basin-viewport-3d"');
    const atlasHtml = renderToStaticMarkup(<AtlasView back={vi.fn()} openProject={vi.fn()} openHistory={vi.fn()}/>);
    expect(atlasHtml).toContain('data-testid="coastal-atlas"');
    expect(atlasHtml).toContain('data-testid="atlas-project"');
    expect(atlasHtml).toContain('data-testid="atlas-revisions"');
    expect(atlasHtml).not.toContain('data-testid="site-studio"');

    // Zero hardcoded fps or Vantage / ValidationWorkbench residue
    expect(html).not.toContain("60 fps");
    expect(html.toLowerCase()).not.toContain("#080d14");
    expect(html.toLowerCase()).not.toContain("#a3e635");
    expect(html).not.toContain("ValidationWorkbench");
  });

  it("renders the 5-step engineering workbench with 7 verified coastal structures (no [NV] ship/port), 7 LEM basins, NLSW solver, and ParametricCut2DSvg", () => {
    const structHtml = renderToStaticMarkup(
      <SpatialStudioProvider initialInspectorOpen initialActiveZone="struct" initialCut2dOpen>
        <ContextualInspector />
        <ParametricCut2DSvg />
      </SpatialStudioProvider>,
    );
    expect(structHtml).toContain('data-testid="contextual-inspector"');
    expect(structHtml).toContain('data-inspect-zone="struct"');
    expect(structHtml).toContain('data-workbench-step="structure"');
    expect(structHtml).toContain('data-testid="structure-kind-select"');
    expect(structHtml).toContain('data-testid="rc-input"');
    expect(structHtml).toContain('data-testid="predim-multilayer-btn"');
    expect(structHtml).toContain('data-testid="eval-multilayer-btn"');
    expect(structHtml).toContain('data-testid="parametric-cut-2d"');
    expect(structHtml).toContain("Coupe paramétrique cotée (1:60)");
    // Atelier 1 structure selector must NEVER offer dead [NV] ship/port options
    expect(structHtml).not.toContain('value="port_agitation"');
    expect(structHtml).not.toContain('value="navire_tenue6_dof"');

    const metoceanHtml = renderToStaticMarkup(
      <SpatialStudioProvider initialInspectorOpen initialSceneViewMode="flume" initialActiveZone="wave" initialWorkbenchStep="metocean">
        <ContextualInspector />
      </SpatialStudioProvider>,
    );
    expect(metoceanHtml).toContain('data-inspect-zone="wave"');
    expect(metoceanHtml).toContain('data-workbench-step="metocean"');
    expect(metoceanHtml).toContain('data-testid="hs-input"');
    expect(metoceanHtml).toContain('data-testid="tp-input"');
    expect(metoceanHtml).toContain('data-testid="beta-deg-input"');
    expect(metoceanHtml).toContain('data-testid="tm-minus10-input"');
    expect(metoceanHtml).toContain('data-testid="kd-input"');
    expect(metoceanHtml).toContain('data-testid="cot-pente-input"');
    expect(metoceanHtml).toContain('data-testid="run-local-pot-btn"');

    const bathyHtml = renderToStaticMarkup(
      <SpatialStudioProvider initialInspectorOpen initialSceneViewMode="flume" initialWorkbenchStep="bathymetry">
        <ContextualInspector />
      </SpatialStudioProvider>,
    );
    expect(bathyHtml).toContain('data-workbench-step="bathymetry"');
    expect(bathyHtml).toContain('data-testid="run-bathymetry-btn"');
    expect(bathyHtml).toContain('data-testid="bathymetry-svg-chart"');

    const solverHtml = renderToStaticMarkup(
      <SpatialStudioProvider initialInspectorOpen initialSceneViewMode="flume" initialWorkbenchStep="solver">
        <ContextualInspector />
      </SpatialStudioProvider>,
    );
    expect(solverHtml).toContain('data-workbench-step="solver"');
    expect(solverHtml).toContain('data-testid="run-nlsw-btn"');

    const probesHtml = renderToStaticMarkup(
      <SpatialStudioProvider initialInspectorOpen initialSceneViewMode="flume" initialActiveZone="probes">
        <ContextualInspector />
      </SpatialStudioProvider>,
    );
    expect(probesHtml).toContain('data-inspect-zone="probes"');
    expect(probesHtml).toContain('data-workbench-step="basin"');
    expect(probesHtml).toContain('data-testid="enclosure-select"');
    expect(probesHtml).toContain('value="LemCanal2DHydra"');
    expect(probesHtml).toContain('value="LemBassin3D26x19"');
    expect(probesHtml).toContain('value="LemBassin3D34x19"');
    expect(probesHtml).toContain('data-testid="scale-denom-input"');
    expect(probesHtml).toContain('data-testid="basin-width-input"');
    expect(probesHtml).toContain('data-testid="water-depth-input"');
    expect(probesHtml).toContain('data-testid="add-probe-btn"');
    expect(probesHtml).toContain('data-testid="probe-x-0"');
    expect(probesHtml).toContain('data-testid="probe-z-0"');
    expect(probesHtml).toContain('data-testid="probe-x-1"');
    expect(probesHtml).toContain('data-testid="probe-conditioning-pill"');
    expect(probesHtml).toContain('data-testid="export-wavegen-btn"');
    expect(probesHtml).toContain('data-testid="triptych-comparison-table"');
  });

  it("sets localGuardrails=null on larhat, renders Rc = -- on null rc_m, and blocks evaluateStudy on active draftErrors", async () => {
    const larhatHtml = renderToStaticMarkup(
      <SpatialStudioProvider initialCasePresetId="larhat">
        <SeamConsumerProbe />
      </SpatialStudioProvider>,
    );
    expect(larhatHtml).toContain('data-case="larhat"');
    expect(larhatHtml).toContain('data-local-guardrails="null"');

    const djen = buildCasePresetDefaults("djendjen-A6");
    const cutNullHtml = renderToStaticMarkup(
      <ParametricCut2DView
        study={{
          ...djen.study,
          seaState: { ...djen.study.seaState, hm0ProtoM: null },
          structure: {
            ...(djen.study.structure as Extract<typeof djen.study.structure, { kind: "talus_blocs_beton" }>),
            rc_m: null,
          },
        }}
        basin={djen.basin}
        sectionClipState={{
          mode: "off",
          longitudinalEnabled: false,
          longitudinalZ: 0,
          longitudinalSide: -1,
          transverseEnabled: false,
          transverseX: 0,
          transverseSide: -1,
        }}
      />,
    );
    expect(cutNullHtml).toContain("Rc = --");
    expect(cutNullHtml).toContain("Hm0 = --");
    expect(cutNullHtml).not.toContain("6.50");
    expect(cutNullHtml).not.toContain('stroke-dasharray="3 2"');

    const evaluateStudyV2 = vi.fn();
    const mockClient = {
      evaluateStudyV2,
      catalog: vi.fn(),
      fetchCopernicusV2: vi.fn(),
    } as unknown as LemEngineClient;

    let capturedActions: SpatialStudioActions | undefined;
    renderToStaticMarkup(
      <SpatialStudioProvider client={mockClient}>
        <SeamConsumerProbe
          onCapture={(acts) => {
            capturedActions = acts;
          }}
        />
      </SpatialStudioProvider>,
    );
    expect(capturedActions).toBeDefined();
    capturedActions!.setDraftError("water-depth-input", "Doit être strictement positif (> 0).");
    await capturedActions!.evaluateStudy();
    expect(evaluateStudyV2).not.toHaveBeenCalled();
  });
});

function makeMockClashRows(count = 10): ClashAnalogueMatchDto[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: idx + 1,
    test_name: `040-0${idx + 1}`,
    reference_id: 40 + idx,
    reference_citation: idx % 2 === 0 ? "CLASH 2005" : null,
    wf_pool_eligible: true,
    distance: 1.5 + idx * 0.08,
    poids_noyau: 0.12 - idx * 0.005,
    log10_q_star: -2.4,
    q_obs_m3_s_m: 9.05e-4,
    q_reechelle_m3_s_m: 5.38e-1,
  }));
}

function buildRenderState(overrides: Partial<SpatialStudioState> = {}): SpatialStudioState {
  const defaults = buildCasePresetDefaults("djendjen-A6");
  const g = toGuardrailInputs(defaults.study);
  return {
    casePresetId: "djendjen-A6",
    study: defaults.study,
    basin: defaults.basin,
    probes: defaults.probes,
    selectedProbeId: "S1",
    activeZone: "struct",
    hoveredZone: null,
    inspectorOpen: false,
    cut2dOpen: false,
    sectionClipMode: "off",
    sectionClipOffsetZ: 0,
    sectionClipOffsetX: 0,
    sectionClipState: {
      mode: "off",
      longitudinalEnabled: false,
      longitudinalZ: 0,
      longitudinalSide: -1,
      transverseEnabled: false,
      transverseX: 0,
      transverseSide: -1,
    },
    vvuqSheetOpen: false,
    commandBarOpen: false,
    probePlanOpen: false,
    activeCameraPreset: "overview",
    sceneViewMode: "flume",
    diagnosticMode: "heatmap",
    renderProfileId: "lab-high",
    paused: false,
    fps: null,
    catalog: { djenDjenEssais: [], sites: [], loadedFromEngine: false },
    ingest: { status: "idle", filename: null, unit: "cm", parsed: null, error: null, maskedAll: false },
    calibration: { status: "idle", mansardFunke: null, result: null, error: null },
    separateV2: { status: "idle", result: null, error: null },
    studyEval: { status: "idle", result: null, error: null },
    exportState: { status: "idle", result: null, blocked: null, error: null },
    studyStale: false,
    spectrum: null,
    probeCheck: null,
    froude: null,
    engineOnline: false,
    polarity: "dark",
    localGuardrails: g ? computeLocalScaleGuardrails(defaults.basin, g.wave, g.structure) : null,
    probeSpacing: { hasOverlap: false, hasSingularityRisk: false, messages: [] },
    validation: { valid: true, errors: {}, globalErrors: [] },
    draftErrors: {},
    workbenchStep: "structure",
    metocean: { status: "idle", result: null, error: null },
    bathymetryPoints: [
      { x_m: 0, z_fond_zh_m: -45 },
      { x_m: 1700, z_fond_zh_m: -13 },
    ],
    azimutHouleDeg: 340,
    azimutNormaleOuvrageDeg: 0,
    bathymetryEval: { status: "idle", result: null, error: null },
    multilayerSpec: {
      nom: "Djen Djen",
      cote_fond_pied_zh_m: -13,
      niveau_eau_zh_m: 0.87,
      rho_eau_mer_kg_m3: 1025,
      cot_alpha_ext: 1.5,
      nb_couches_carapace: 2,
      berme_largeur_b_m: 0,
      berme_profondeur_hb_m: 0,
      carapace: {
        kind: "bloc_beton",
        bloc: "antifer",
        zone: "tronc_non_deferlant",
        rho_beton_kg_m3: 2400,
        dn_m: 2.38,
        nod_admissible: 0.5,
        revetement_eurotop: "antifer",
      },
      sous_couche_dn50_m: 1.05,
      sous_couche_rho_kg_m3: 2650,
      sous_couche_nb_couches: 2,
      noyau_dn50_m: 0.35,
      noyau_rho_kg_m3: 2600,
      noyau_porosite_nv: 0.35,
      butee_largeur_bt_m: 6,
      butee_epaisseur_m: 3,
      butee_dn50_m: 1.25,
      butee_rho_kg_m3: 2650,
      butee_nod_admissible: 0.5,
      revanche_carapace_ac_m: 6,
      revanche_mur_rc_m: 7,
      largeur_crete_gc_m: 6,
      largeur_mur_m: 8,
      rho_beton_mur_kg_m3: 2400,
      cot_alpha_int: 2,
      dn50_int_m: 0.95,
      rho_roche_int_kg_m3: 2650,
    },
    multilayerEval: { status: "idle", result: null, error: null },
    nlswEval: { status: "idle", result: null, error: null },
    nlswFrameIndex: 0,
    nlswPlaying: false,
    labMeasurements: { qMesureLsM: null, nodMesure: null, note: "" },
    portTwinConfig: DEFAULT_PORT_TWIN_CONFIG_1_1,
    portTwinEval: evaluatePortTwinLocal1_1(DEFAULT_PORT_TWIN_CONFIG_1_1),
    portSelectedEntity: "quai_nord",
    portHoveredEntity: null,
    portCurvesOpen: false,
    sbgPortPose: null,
    sbgPortConnected: false,
    sbgPortSessions: [],
    sbgActiveSessionId: null,
    sbgReplayActive: false,
    sbgRollHistoryDeg: [],
    projectLauncherOpen: false,
    spatialProject: buildPresetSpatialProject("port_maritime"),
    spatialSolver: {
      status: "ready",
      result: buildFastPreviewDomain2D(buildPresetSpatialProject("port_maritime")),
      error: null,
    },
    spatialSelectedTarget: { kind: "ouvrage", id: "quai-nord-p1" },
    spatialHoveredTarget: null,
    dragReadout: null,
    ...overrides,
  };
}

describe("M4 VerdictCapsule, CommandBarPanel, VvuqClashSheetPanel & Engine pipeline", () => {
  it("renders default M4 VerdictCapsule and CommandBarTrigger when slots are omitted", () => {
    const html = renderToStaticMarkup(<SpatialStudio />);
    expect(html).toContain('data-testid="verdict-capsule"');
    expect(html).toContain('data-testid="verdict-badge"');
    expect(html).toContain('data-testid="verdict-open-sheet-btn"');
    expect(html).toContain('data-testid="command-bar-trigger"');
    expect(html).toContain("Ctrl K");
    expect(html).toContain("Preuve VVUQ");
    expect(html).not.toContain("60 fps");
  });

  it("renders VvuqClashSheetPanel cold [NV] state without 0 fabrication, then evaluated Djen Djen with 10 CLASH rows, Zelt & Skjelbreia, 4 Biais, Froude & R-04", () => {
    const coldHtml = renderToStaticMarkup(
      <VvuqClashSheetPanel
        state={buildRenderState({ localGuardrails: null })}
        allowDraft={false}
        onAllowDraftChange={() => {}}
        onExport={() => {}}
      />,
    );
    expect(coldHtml).toContain('data-testid="vvuq-clash-sheet"');
    expect(coldHtml).toContain('data-testid="r04-status-badge"');
    expect(coldHtml).toContain('data-testid="export-draft-checkbox"');
    expect(coldHtml).toContain('data-testid="export-txt-btn"');
    expect(coldHtml).toContain('data-testid="export-json-btn"');
    expect(coldHtml).toMatch(/non calé|attente/i);
    expect(coldHtml).toContain("[NV]");

    const evalResult: StudyEvaluateResponse = {
      id: "djen-djen-a6-v2",
      titre: "Djen Djen A-6",
      domaine: "TalusBlocsBeton",
      capacite_status: "calculable",
      modules: ["propagation", "dean", "eurotop", "clash"],
      est_presentable: true,
      verdict: "NE TIENT PAS",
      plage: { min: 2.78, max: 3.39, niveau_confiance: 0.9 },
      biais: ["Biais 1 Batteur", "Biais 2 Parois Kr", "Biais 3 <1000 vagues", "Biais 4 Froude"],
      manques: [],
      entrees_non_verifiees: [],
      provenances: [
        { niveau: "[L]", source: "EurOtop 2018", presentable: true },
        { niveau: "[C]", source: "Propagation Snell+Shuto+Goda", presentable: true },
        { niveau: "[F]", source: "CLASH 8864", presentable: true },
      ],
      surverse: {
        valeur: 3.08,
        unite: "l/s/m",
        plage_min: 2.78,
        plage_max: 3.39,
        niveau_confiance: 0.9,
        verdict: "NE TIENT PAS",
        presentable: true,
        provenance: { niveau: "[L]", source: "EurOtop 2018", presentable: true },
        biais: [],
        manques: [],
      },
      propagation: {
        l_0_m: 314.8,
        l_toe_m: 185.2,
        beta_toe_deg: 13.3,
        k_r: 0.96,
        k_s_lin_large: 1.0,
        k_s_lin_toe: 0.92,
        k_s_shuto: 0.95,
        h_0_m: 9.6,
        h_0_prime_m: 9.2,
        h_1_3_toe_m: 9.47,
        h_max_toe_m: 15.1,
        h_b_goda_2010_m: 14.55,
        t_m_minus_1_0_s: 12.9,
        q_b: 0.011,
      },
      dean: {
        ursell: 18.4,
        l_lin_m: 185.2,
        ratio_l_d: 9.26,
        seuil_fenton_mckee: 10.0,
        avis_non_lineaire: true,
        bascule_non_lineaire_obligatoire: false,
        theorie_recommandee: "Stokes ordre 3 / Fenton-McKee",
      },
      clash: {
        corpus_rows: 8864,
        wf_pool_rows: 8195,
        k: 10,
        kernel: "gaussien",
        pool: "wf_fiable_seulement",
        envelope: "in_domain",
        est_presentable: true,
        q_median_m3_s_m: 0.1065,
        quantiles_q_m3_s_m: [0.05, 0.08, 0.1065, 0.14, 0.21],
        quantiles_log10_q_star: [-2, -1.7, -1.5, -1.2, -1],
        d_min: 1.4,
        d_mean: 1.959,
        bandwidth: 0.4,
        analogues: makeMockClashRows(10),
        provenance: { niveau: "[F]", source: "data/clash/clash_analogues_v2.json", presentable: true },
        diagnostic: "in_domain",
      },
    };

    const calRes: CalibrateJumeauResponse = {
      time_s: [0],
      measured_eta: [0],
      reconstructed_eta: [0],
      simulated_eta: [0],
      residuals: { rmse_m: 0.0021, delta_hm0_pct: 1.2, delta_tp_pct: 0.8, within_3pct: true },
      calibrated_kr: 0.34,
      mansard_funke: { freqs_hz: [0.5], s_inc: [0.01], s_ref: [0.001], kr_f: [0.34], kr_global: 0.34, singular_masked_bins: [] },
      provenance: { niveau: "[C]", source: "Calibration multi-sondes", presentable: true },
    };

    const sepRes: SeparateV2Response = {
      freqs_hz: [0.5],
      s_inc: [0.01],
      s_ref: [0.001],
      kr_f: [0.34],
      kr_global: 0.34,
      singular_masked_bins: [],
      hm0_inc_m: 0.158,
      hm0_ref_m: 0.054,
      nb_sondes: 4,
      beta_deg: 20,
      conditioning: {
        nb_sondes: 4,
        beta_deg: 20,
        det_norm_min: 0.84,
        det_norm_moy: 0.91,
        frequences_testees_hz: [0.5],
        frequences_singulieres_hz: [],
        paires_quasi_singulieres: [],
        est_exploitable: true,
        sans_singularite: true,
      },
      provenance: { niveau: "[C]", source: "Zelt & Skjelbreia 1992", presentable: true },
    };

    const froudeRes: FroudeEvaluateResponse = {
      bilan: {
        lambda: 1 / 150,
        lambda_t: Math.sqrt(1 / 150),
        facteur_debit: Math.pow(1 / 150, 1.5),
        facteur_masse: Math.pow(1 / 150, 3),
        hm0_modele_m: 0.064,
        tp_modele_s: 1.16,
        rapport_h_sur_d: 0.82,
        nb_blocs_largeur: 18,
        reynolds_bloc: 12000,
        flags: { re_bloc_low: true, bd_low: true, wave_breaking: true, surface_tension: false },
        alertes: [
          { critere: "Déferlement en cuve (H/d)", detail: "H/d = 0.82 ≥ 0.78", critique: true },
          { critere: "Effet visqueux Re_bloc < 3e4", detail: "Re_bloc = 12 000 < 30 000", critique: false },
        ],
      },
      flags: { re_bloc_low: true, bd_low: true, wave_breaking: true, surface_tension: false },
      eurotop: { status: "incomplete", manques: [] },
      van_der_meer: { status: "incomplete", manques: [] },
      traceability: [{ niveau: "[C]", source: "Froude", presentable: true }],
    };

    const evalHtml = renderToStaticMarkup(
      <VvuqClashSheetPanel
        state={buildRenderState({
          studyEval: { status: "ready", result: evalResult, error: null },
          calibration: { status: "ready", mansardFunke: calRes.mansard_funke, result: calRes, error: null },
          separateV2: { status: "ready", result: sepRes, error: null },
          froude: froudeRes,
          exportState: {
            status: "blocked",
            result: null,
            blocked: {
              error: "r04_blocked",
              message: "Export bloqué par verrou dur R-04 [NV]",
              bloque_par_r04: true,
              est_presentable: false,
              entrees_non_verifiees: ["tm_minus_1_0_s"],
              manques: [],
            },
            error: "Export bloqué par verrou dur R-04 [NV]",
          },
        })}
        allowDraft={false}
        onAllowDraftChange={() => {}}
        onExport={() => {}}
      />,
    );

    expect(evalHtml).toContain("Propagation Large → Pied");
    expect(evalHtml).toContain("Dean / Ursell");
    expect(evalHtml).toContain("Zelt &amp; Skjelbreia");
    expect(evalHtml).toContain("Conforme ±3 %");
    expect(evalHtml).toContain("4 Biais de Bassin LEM");
    expect(evalHtml).toMatch(/8[\s\u00a0\u202f]?864/);
    expect(evalHtml).toContain("d_mean");
    expect(evalHtml).toContain('data-testid="clash-analogues-table"');
    expect(evalHtml.match(/<tr\b/g)?.length).toBe(11); // 1 header + 10 tbody rows
    expect(evalHtml).toContain("403 r04_blocked");
    expect(evalHtml).toContain("Re_bloc");
    expect(evalHtml).toContain("Déferlement en cuve (H/d)");
    expect((evalHtml.match(/\[(V|L|C|F|NV)\]/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it("renders CommandBarPanel with filtered matches and empty state", () => {
    const state = buildRenderState();
    const commands = buildSpatialCommandItems(state, {
      setCasePreset: () => {},
      selectZone: () => {},
      updateSeaState: () => {},
      toggleCut2d: () => {},
      evaluateStudy: async () => {},
      setVvuqSheetOpen: () => {},
      togglePolarity: () => {},
      openEkinoxWindow: () => {},
    });

    const filteredHtml = renderToStaticMarkup(
      <CommandBarPanel
        query="Larhat"
        activeIndex={0}
        filtered={filterSpatialCommands(commands, "Larhat")}
        onQueryChange={() => {}}
        onActiveIndexChange={() => {}}
        onExecute={() => {}}
        onInputKeyDown={() => {}}
      />,
    );
    expect(filteredHtml).toContain('data-testid="command-bar-input"');
    expect(filteredHtml).toContain("Larhat V2");

    const emptyHtml = renderToStaticMarkup(
      <CommandBarPanel
        query="__nonexistent_cmd_xyz__"
        activeIndex={0}
        filtered={filterSpatialCommands(commands, "__nonexistent_cmd_xyz__")}
        onQueryChange={() => {}}
        onActiveIndexChange={() => {}}
        onExecute={() => {}}
        onInputKeyDown={() => {}}
      />,
    );
    expect(emptyHtml).toMatch(/Aucune commande correspondante/i);
  });

  it("calls separateWavesV2 during evaluateStudy on multi-probe ingest, wraps HTTP 500 cleanly, and handles 403 r04_blocked export", async () => {
    const evaluateStudyV2 = vi.fn(async () => ({
      id: "test",
      titre: "Test",
      domaine: "TalusBlocsBeton",
      capacite_status: "calculable",
      modules: [],
      est_presentable: true,
      verdict: "TIENT" as const,
      biais: [],
      manques: [],
      entrees_non_verifiees: [],
      provenances: [{ niveau: "[L]" as const, source: "EurOtop", presentable: true }],
    }));
    const calibrate = vi.fn(async () => ({
      time_s: [0],
      measured_eta: [0],
      reconstructed_eta: [0],
      simulated_eta: [0],
      residuals: { rmse_m: 0.001, delta_hm0_pct: 1, delta_tp_pct: 1, within_3pct: true },
      calibrated_kr: 0.3,
      mansard_funke: { freqs_hz: [0.5], s_inc: [0.01], s_ref: [0.001], kr_f: [0.3], kr_global: 0.3, singular_masked_bins: [] },
      provenance: { niveau: "[C]" as const, source: "Calib", presentable: true },
    }));
    const separateWavesV2 = vi.fn(async () => ({
      freqs_hz: [0.5],
      s_inc: [0.01],
      s_ref: [0.001],
      kr_f: [0.3],
      kr_global: 0.3,
      singular_masked_bins: [],
      hm0_inc_m: 0.15,
      hm0_ref_m: 0.045,
      nb_sondes: 4,
      beta_deg: 20,
      conditioning: {
        nb_sondes: 4,
        beta_deg: 20,
        det_norm_min: 0.85,
        det_norm_moy: 0.9,
        frequences_testees_hz: [0.5],
        frequences_singulieres_hz: [],
        paires_quasi_singulieres: [],
        est_exploitable: true,
        sans_singularite: true,
      },
      provenance: { niveau: "[C]" as const, source: "Zelt & Skjelbreia", presentable: true },
    }));
    const ingestParse = vi.fn(async () => ({
      detected_format: "csv" as const,
      dt_s: 0.05,
      sample_count: 20,
      time_s: Array.from({ length: 20 }, (_, i) => i * 0.05),
      probes: [0, 1, 2, 3].map((i) => ({
        label: `S${i + 1}`,
        x_m: 10 + i * 0.3,
        values_m: Array.from({ length: 20 }, () => 0.01),
      })),
      metadata: {},
      warnings: [],
      provenance: { niveau: "[F]" as const, source: "csv", presentable: true },
    }));
    const exportStudyV2 = vi.fn(async () => {
      throw new LemEngineError("Verrou R-04", 403, "/api/study/export", {
        error: "r04_blocked",
        message: "Verrou R-04 actif",
        bloque_par_r04: true,
        est_presentable: false,
        entrees_non_verifiees: ["tm_minus_1_0_s"],
        manques: [],
      });
    });

    const mockClient = {
      catalog: vi.fn(async () => null),
      fetchCopernicusV2: vi.fn(async () => null),
      ingestParse,
      evaluateStudyV2,
      waveSpectrum: vi.fn(async () => ({})),
      checkBasinProbes: vi.fn(async () => ({})),
      calibrate,
      separateWavesV2,
      evaluateFroude: vi.fn(async () => ({})),
      exportStudyV2,
    } as unknown as LemEngineClient;

    let capturedActions: SpatialStudioActions | undefined;
    function CaptureProbe() {
      const { actions } = useSpatialStudio();
      capturedActions = actions;
      return null;
    }

    renderToStaticMarkup(
      <SpatialStudioProvider client={mockClient} initialSceneViewMode="flume">
        <CaptureProbe />
      </SpatialStudioProvider>,
    );

    expect(capturedActions).toBeDefined();
    await capturedActions!.importFilePayload({
      name: "p16.csv",
      format: "csv",
      encoding: "utf8",
      content: "t;S1;S2;S3;S4\n0;1;1;1;1\n",
    });
    await capturedActions!.evaluateStudy();
    expect(calibrate).toHaveBeenCalledTimes(1);
    expect(separateWavesV2).toHaveBeenCalledTimes(1);

    const exportRes = await capturedActions!.exportStudy("txt", false);
    expect(exportRes).toBeNull();
    expect(exportStudyV2).toHaveBeenCalledTimes(1);
  });

  it("blocks stale Froude Re_bloc in VvuqClashSheetPanel, rejects stale exports, and formats qb defensively", async () => {
    const staleFroude: FroudeEvaluateResponse = {
      bilan: {
        lambda: 1 / 60,
        lambda_t: Math.sqrt(1 / 60),
        facteur_debit: Math.pow(1 / 60, 1.5),
        facteur_masse: Math.pow(1 / 60, 3),
        hm0_modele_m: 0.16,
        tp_modele_s: 1.83,
        rapport_h_sur_d: 0.16,
        nb_blocs_largeur: 780,
        reynolds_bloc: 41000,
        flags: { re_bloc_low: false, bd_low: false, wave_breaking: false, surface_tension: false },
        alertes: [{ critere: "Test alerte", detail: "Ne doit pas fuiter", critique: true }],
      },
      flags: { re_bloc_low: false, bd_low: false, wave_breaking: false, surface_tension: false },
      eurotop: { status: "incomplete", manques: [] },
      van_der_meer: { status: "incomplete", manques: [] },
      traceability: [{ niveau: "[C]", source: "Froude", presentable: true }],
    };

    const sheetStaleHtml = renderToStaticMarkup(
      <VvuqClashSheetPanel
        state={buildRenderState({
          localGuardrails: null,
          studyStale: true,
          froude: staleFroude,
        })}
        allowDraft={false}
        onAllowDraftChange={() => {}}
        onExport={() => {}}
      />,
    );
    expect(sheetStaleHtml).not.toContain("41\u202f000");
    expect(sheetStaleHtml).not.toContain("41 000");
    expect(sheetStaleHtml).not.toContain("Ne doit pas fuiter");
    expect(sheetStaleHtml).toContain("Garde-fous Re_bloc / B/D / H/d non renseignés pour cette géométrie (--).");

    // Verify q_b formatting via fmtNum handles non-finite values without throwing
    const nanPropResult: StudyEvaluateResponse = {
      id: "djen-djen-a6-v2",
      titre: "Djen Djen A-6",
      domaine: "TalusBlocsBeton",
      capacite_status: "calculable",
      modules: ["propagation"],
      est_presentable: true,
      verdict: "TIENT",
      biais: [],
      manques: [],
      entrees_non_verifiees: [],
      provenances: [{ niveau: "[L]", source: "EurOtop", presentable: true }],
      propagation: {
        l_0_m: 314.8,
        l_toe_m: 185.2,
        beta_toe_deg: 13.3,
        k_r: 0.96,
        k_s_lin_large: 1.0,
        k_s_lin_toe: 0.92,
        k_s_shuto: 0.95,
        h_0_m: 9.6,
        h_0_prime_m: 9.2,
        h_1_3_toe_m: 8.75,
        h_max_toe_m: 15.1,
        h_b_goda_2010_m: 14.55,
        t_m_minus_1_0_s: 12.9,
        q_b: Number.NaN,
      },
    };
    const nanPropHtml = renderToStaticMarkup(
      <VvuqClashSheetPanel
        state={buildRenderState({ studyEval: { status: "ready", result: nanPropResult, error: null } })}
        allowDraft={false}
        onAllowDraftChange={() => {}}
        onExport={() => {}}
      />,
    );
    expect(nanPropHtml).toContain("14.55 m · --");

    // Only a fresh evaluation may export its propagation.
    const mockProp = {
      l_0_m: 314.5,
      l_toe_m: 162.4,
      beta_toe_deg: 13.3,
      k_r: 0.96,
      k_s_lin_large: 1.0,
      k_s_lin_toe: 0.98,
      k_s_shuto: 1.02,
      h_0_m: 9.8,
      h_0_prime_m: 9.4,
      h_1_3_toe_m: 8.75,
      h_max_toe_m: 14.1,
      h_b_goda_2010_m: 14.55,
      t_m_minus_1_0_s: 12.9,
      q_b: 0.011,
    };
    const exportPayloads: Array<{ clash_query: unknown }> = [];
    const evaluateStudyV2 = vi.fn(async () => ({
      id: "djen-djen-a6-v2",
      titre: "Djen Djen A-6",
      domaine: "TalusBlocsBeton",
      capacite_status: "calculable",
      modules: ["propagation", "clash"],
      est_presentable: true,
      verdict: "NE TIENT PAS" as const,
      biais: [],
      manques: [],
      entrees_non_verifiees: [],
      provenances: [{ niveau: "[L]" as const, source: "EurOtop", presentable: true }],
      propagation: mockProp,
      clash: {
        corpus_rows: 8864,
        wf_pool_rows: 8195,
        k: 10,
        kernel: "gaussien" as const,
        pool: "wf_fiable_seulement" as const,
        envelope: "in_domain" as const,
        est_presentable: true,
        q_median_m3_s_m: 0.003,
        quantiles_q_m3_s_m: [0.001, 0.002, 0.003, 0.004, 0.005],
        quantiles_log10_q_star: [-3, -2.8, -2.5, -2.2, -2],
        d_min: 1.2,
        d_mean: 1.9,
        bandwidth: 0.4,
        analogues: [],
        provenance: { niveau: "[F]" as const, source: "clash", presentable: true },
        diagnostic: "in_domain",
      },
    }));
    const exportStudyV2 = vi.fn(async (req: { evaluation: { clash_query: unknown } }) => {
      exportPayloads.push({ clash_query: req.evaluation.clash_query });
      return {
        nom_fichier: "djen_a6.json",
        format: "json" as const,
        contenu_texte: "{}",
        evaluation: { id: "djen-djen-a-6-v2", est_presentable: true, entrees_non_verifiees: [] },
        bloque_par_r04: false,
        entrees_non_verifiees: [],
        est_brouillon_nv: false,
        verdict: "NE TIENT PAS" as const,
        est_presentable: true,
      };
    });
    const mockClient = {
      catalog: vi.fn(async () => null),
      fetchCopernicusV2: vi.fn(async () => null),
      evaluateStudyV2,
      waveSpectrum: vi.fn(async () => ({})),
      checkBasinProbes: vi.fn(async () => ({})),
      evaluateFroude: vi.fn(async () => staleFroude),
      exportStudyV2,
    } as unknown as LemEngineClient;

    let capturedActions: SpatialStudioActions | undefined;
    function Probe() {
      const { actions } = useSpatialStudio();
      capturedActions = actions;
      return null;
    }

    renderToStaticMarkup(
      <SpatialStudioProvider
        initialSceneViewMode="flume"
        client={mockClient}
        bridge={{ onWriteExportFile: async () => ({ saved: true, path: null }) }}
      >
        <Probe />
      </SpatialStudioProvider>,
    );

    await capturedActions!.evaluateStudy();
    expect(await capturedActions!.exportStudy("json", false)).not.toBeNull();
    expect(exportPayloads[0]?.clash_query).not.toBeNull();

    // Mutating sea state sets studyStale=true -> exportStudy must NOT forward stale propagation
    capturedActions!.updateSeaState({ hm0ProtoM: 8.5 });
    expect(await capturedActions!.exportStudy("json", false)).toBeNull();
    expect(exportPayloads).toHaveLength(1);
  });

  it("renders TwinTelemetryDock 3-instrument bench, [F] LEM Hydra confrontation, and QuasiSingularPairDto safely", () => {
    const arzewDefaults = buildCasePresetDefaults("arzew");
    const stateWithSingularity = buildRenderState({
      probeCheck: {
        wavelength_l_m: 3.1,
        wave_number_k: 2.02,
        conditioning: {
          nb_sondes: 4,
          condition_minimale: 0.012,
          est_bien_conditionne: false,
          paires_quasi_singulieres: [{ index_i: 0, index_j: 1, min_sin2_kx_dx: 0.012 }],
          recommandation: "Écarter S1 et S2",
        },
        recommended_spacings_m: [0.45, 0.72],
        probes_status: [],
      } as unknown as SpatialStudioState["probeCheck"],
    });

    const htmlDjen = renderToStaticMarkup(
      <SpatialStudioProvider>
        <TwinTelemetryDock />
      </SpatialStudioProvider>,
    );
    expect(htmlDjen).toContain('data-testid="twin-telemetry-dock"');
    expect(htmlDjen).toContain("Essai A-6 (T=100 ans PM)");
    expect(htmlDjen).toContain("Tester Renforcement Calculé");
    expect(stateWithSingularity.probeCheck?.conditioning.paires_quasi_singulieres).toHaveLength(1);

    const htmlCaisson = renderToStaticMarkup(
      <SpatialStudioProvider initialCasePresetId="arzew">
        <TwinTelemetryDock />
      </SpatialStudioProvider>,
    );
    expect(arzewDefaults.study.structure.kind).toBe("caisson_composite");
    expect(htmlCaisson).toContain("SF_g");
  });
});
