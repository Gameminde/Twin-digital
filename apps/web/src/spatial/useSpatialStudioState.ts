import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  BathymetryPointDto,
  BathymetryPropagateResponse,
  CasTempeteImporteDto,
  Domain2DBinaryResult,
  ExportFormatDto,
  FamilleOuvrage2DDto,
  FroudeEvaluateResponse,
  FusedMotionState,
  MetoceanAnalyzeRequest,
  MetoceanAnalyzeResponse,
  MultilayerStructureResponse,
  ProbeCheckResponse,
  SensorPlanPresetDto,
  SessionMetadata,
  SolverNlsw1dResponse,
  SpecCoupeDigueMulticoucheDto,
  StudyExportResponse,
  StudyStructureDto,
  TypeProjetHydrauliqueDto,
  WaveSpectrumResponse,
} from "@sbg-ops/types";
import {
  LemEngineClient,
  LemEngineError,
  exportOlaFlowCase,
  fetchFlatbed20ProbesBenchmark,
  isR04BlockedError,
  type Flatbed20ProbesRequestDto,
  type Flatbed20ProbesResponseDto,
  type OlaFlowCaseExportRequestDto,
  type OlaFlowCaseExportResponseDto,
} from "../lib/lemEngineClient.js";
import { RealtimeClient } from "../lib/realtimeClient.js";
import { writeExportFile } from "../lib/tauriBridge.js";
import { resolveEffectiveTheme, useThemeMode, useThemeSignal } from "../lib/useThemeMode.js";
import {
  DEFAULT_ALGERIAN_SITES,
  DEFAULT_BASIN_CONFIG,
  DEFAULT_COPERNICUS_V2_SITES,
  DEFAULT_DJEN_DJEN_ESSAIS,
  DEFAULT_PROBES,
  DEFAULT_STUDY_CONFIG,
  buildDefaultStructureV2,
  buildPresetProbes,
  buildStudyEvaluateRequest,
  computeLocalScaleGuardrails,
  createProbePosition,
  evaluateProbeSpacing,
  prototypeToModelLength,
  prototypeToModelTime,
  resolveBasinPresetConfig,
  syncProbePosition,
  toBasinEnclosureRequestDto,
} from "../twin/twinCatalog.js";
import type {
  StudyStructureKind,
  TwinBasinConfig,
  TwinCalibrationState,
  TwinCatalogState,
  TwinExportState,
  TwinIngestState,
  TwinProbePosition,
  TwinSeaStateV2Config,
  TwinSeparateV2State,
  TwinStudyConfig,
  TwinStudyEvalState,
} from "../twin/twinTypes.js";
import type { BasinEnclosurePresetId, RenderProfileId, SbgSixDofPose, SectionClipMode, SectionClipState } from "../twin3d";
import {
  DEFAULT_PORT_TWIN_CONFIG_1_1,
  buildPortEngineRequest,
  evaluatePortTwinLocal1_1,
  mapPortEngineResponseToLocal,
  type PortEvaluateEngineResponse,
  type PortSelectedEntityId,
  type PortTwinConfig1_1,
  type PortTwinEvaluation1_1,
} from "./portTwinPhysics.js";
import {
  buildDefaultWaveGauges,
  buildFastPreviewDomain2D,
  buildPresetSpatialProject,
  editOuvrageGeometry,
  getCatalogEntry,
  toDomain2DSimulateRequest,
  type DragDepthReadout,
  type SpatialDomainProjectConfig,
  type SpatialOuvrageItem,
  type SpatialSelectedTarget,
  type SpatialWaveGaugeItem,
} from "./domain2dCatalog.js";
import { inputSignature, sameRevision, sameTerrain } from "./spatialArchive.js";
import {
  buildCasePresetDefaults,
  buildProbeCheckRequest,
  detectFileFormat,
  runTwoStepStudyEvaluation,
  toEngineIngestFormat,
  toGuardrailInputs,
  validateStudyClient,
} from "./studyMapping.js";
import type {
  AsyncResultState,
  BasinCameraPresetId,
  CasePresetId,
  DiagnosticMode,
  ImportedFilePayload,
  InspectZone,
  LabMeasurementsState,
  SceneViewMode,
  SmartProbePlanId,
  SpatialStudioActions,
  SpatialStudioBridgeHooks,
  SpatialStudioContextValue,
  SpatialStudioState,
  WorkbenchStep,
} from "./types.js";
import { WATER_GRAVITY, computeFlumeDiagnostics, solveDispersionWaveNumber } from "../twin3d";
import {
  computeArmorReynoldsScaleDiagnostic,
  detectSingularSpatialGaugePairs,
  type ArmorReynoldsScaleDiagnostic,
  type ExtendedSpatialVisualLayerId,
  type FlatbedBenchmark3DSyncInput,
} from "../twin3d/SpatialDomainScene3D.js";
import { computeReinforcementDesign } from "./lemExperimentalRef.js";
import { resetLiveTelemetryHistory } from "./liveTelemetryStore.js";

const SpatialStudioContext = createContext<SpatialStudioContextValue | null>(null);

export interface SpatialV4SceneBridgeSnapshot {
  readonly visualLayerOverride: ExtendedSpatialVisualLayerId | null;
  readonly flatbedBenchmark: FlatbedBenchmark3DSyncInput | null;
}

function domainKey(project: SpatialDomainProjectConfig, gauges: readonly SpatialWaveGaugeItem[]) {
  return (project.archive?.revision.sha256 ?? "") + ":" + inputSignature(project, gauges);
}

function domainFailure(error: unknown) {
  if (error instanceof LemEngineError && error.status > 0) {
    return `Calcul refusé (HTTP ${error.status}) : ${error.message}`;
  }
  return "Moteur indisponible ou réponse illisible.";
}

export interface SpatialStudioV4OverlayState {
  readonly seicheLayerActive: boolean;
  readonly effectiveVisualLayer: ExtendedSpatialVisualLayerId;
  readonly flatbedBenchmark: {
    readonly active: boolean;
    readonly status: "idle" | "running" | "ready" | "error";
    readonly depthD0M: number;
    readonly hm0M: number;
    readonly tpS: number;
    readonly result: Flatbed20ProbesResponseDto | null;
    readonly error: string | null;
  };
  readonly olaFlowExport: {
    readonly status: "idle" | "running" | "ready" | "error";
    readonly lastResult: OlaFlowCaseExportResponseDto | null;
    readonly error: string | null;
  };
  readonly glbExportStatus: "idle" | "running" | "ready" | "error";
  readonly singularSpatialGauges: ReturnType<typeof detectSingularSpatialGaugePairs>;
  readonly armorReynoldsDiagnostic: ArmorReynoldsScaleDiagnostic;
  readonly setVisualLayerV4: (layer: ExtendedSpatialVisualLayerId) => void;
  readonly toggleFlatbed20ProbesMode: () => Promise<Flatbed20ProbesResponseDto | null>;
  readonly runFlatbed20ProbesBenchmark: () => Promise<Flatbed20ProbesResponseDto | null>;
  readonly triggerOlaFlowExport: () => Promise<OlaFlowCaseExportResponseDto | null>;
  readonly triggerGlbSceneExport: () => Promise<boolean>;
}

const DEFAULT_V4_SCENE_BRIDGE: SpatialV4SceneBridgeSnapshot = {
  visualLayerOverride: null,
  flatbedBenchmark: null,
};

let currentV4BridgeSnapshot: SpatialV4SceneBridgeSnapshot = DEFAULT_V4_SCENE_BRIDGE;
const v4BridgeListeners = new Set<(snap: SpatialV4SceneBridgeSnapshot) => void>();
let activeGlbSceneExporter: (() => Promise<ArrayBuffer | null>) | null = null;

function publishSpatialV4SceneBridge(next: SpatialV4SceneBridgeSnapshot): void {
  currentV4BridgeSnapshot = next;
  for (const listener of v4BridgeListeners) {
    listener(next);
  }
}

export function getSpatialV4SceneBridgeSnapshot(): SpatialV4SceneBridgeSnapshot {
  return currentV4BridgeSnapshot;
}

export function subscribeSpatialV4SceneBridge(
  listener: (snap: SpatialV4SceneBridgeSnapshot) => void,
): () => void {
  v4BridgeListeners.add(listener);
  return () => {
    v4BridgeListeners.delete(listener);
  };
}

export function registerSpatialGlbSceneExporter(
  exporter: (() => Promise<ArrayBuffer | null>) | null,
): void {
  activeGlbSceneExporter = exporter;
}

const FALLBACK_V4_OVERLAY_STATE: SpatialStudioV4OverlayState = {
  seicheLayerActive: false,
  effectiveVisualLayer: "realistic",
  flatbedBenchmark: {
    active: false,
    status: "idle",
    depthD0M: 12.0,
    hm0M: 1.5,
    tpS: 8.0,
    result: null,
    error: null,
  },
  olaFlowExport: { status: "idle", lastResult: null, error: null },
  glbExportStatus: "idle",
  singularSpatialGauges: {
    singularGaugeIds: new Set(),
    severityByGaugeId: new Map(),
    pairs: [],
  },
  armorReynoldsDiagnostic: {
    applicable: false,
    scaleDenominator: 1,
    hm0ModelM: null,
    dn50ModelM: null,
    reynoldsArmor: null,
    lowScaleWarning: false,
  },
  setVisualLayerV4: () => {},
  toggleFlatbed20ProbesMode: async () => null,
  runFlatbed20ProbesBenchmark: async () => null,
  triggerOlaFlowExport: async () => null,
  triggerGlbSceneExport: async () => false,
};

const SpatialStudioV4Context = createContext<SpatialStudioV4OverlayState>(
  FALLBACK_V4_OVERLAY_STATE,
);

export function useSpatialStudioV4(): SpatialStudioV4OverlayState {
  return useContext(SpatialStudioV4Context);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)));
  }
  return btoa(parts.join(""));
}

async function readBrowserFileAsBase64(file: File): Promise<string> {
  if (typeof FileReader !== "undefined") {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const commaIdx = result.indexOf(",");
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => {
        reject(reader.error ?? new Error(`Lecture impossible pour "${file.name}".`));
      };
      reader.readAsDataURL(file);
    });
  }
  const buf = await file.arrayBuffer();
  return uint8ToBase64(new Uint8Array(buf));
}

export function openEkinoxBrowserPopup(
  targetWindow: Pick<Window, "open"> | undefined = typeof window !== "undefined" ? window : undefined,
): Window | null {
  if (!targetWindow) return null;
  return targetWindow.open("/?window=ekinox", "lem-ekinox");
}

const DEFAULT_BATHYMETRY_POINTS: readonly BathymetryPointDto[] = [
  { x_m: 0, z_fond_zh_m: -45.0 },
  { x_m: 900, z_fond_zh_m: -22.0 },
  { x_m: 1500, z_fond_zh_m: -13.0 },
];

export const DEFAULT_MULTILAYER_SPEC: SpecCoupeDigueMulticoucheDto = {
  nom: "Jetée Djen Djen — Coupe Mixte BCR Antifer (3H:1V)",
  cote_fond_pied_zh_m: -13.0,
  niveau_eau_zh_m: 0.87,
  rho_eau_mer_kg_m3: 1025.0,
  cot_alpha_ext: 3.0,
  nb_couches_carapace: 2,
  berme_largeur_b_m: 0.0,
  berme_profondeur_hb_m: 0.0,
  carapace: {
    kind: "bloc_beton",
    bloc: "antifer",
    zone: "tronc_non_deferlant",
    rho_beton_kg_m3: 2400.0,
    dn_m: 2.0,
    nod_admissible: 0.5,
    revetement_eurotop: "antifer",
  },
  sous_couche_dn50_m: 0.9,
  sous_couche_rho_kg_m3: 2650.0,
  sous_couche_nb_couches: 2,
  noyau_dn50_m: 0.25,
  noyau_rho_kg_m3: 2600.0,
  noyau_porosite_nv: 0.35,
  butee_largeur_bt_m: 6.0,
  butee_epaisseur_m: 3.0,
  butee_dn50_m: 1.25,
  butee_rho_kg_m3: 2650.0,
  butee_nod_admissible: 0.5,
  revanche_carapace_ac_m: 6.0,
  revanche_mur_rc_m: 7.0,
  largeur_crete_gc_m: 6.0,
  largeur_mur_m: 8.0,
  rho_beton_mur_kg_m3: 2400.0,
  cot_alpha_int: 2.0,
  dn50_int_m: 0.95,
  rho_roche_int_kg_m3: 2650.0,
};

const INITIAL_CLIP_STATE: SectionClipState = {
  mode: "off",
  longitudinalEnabled: false,
  longitudinalZ: 0,
  longitudinalSide: -1,
  transverseEnabled: false,
  transverseX: 0,
  transverseSide: -1,
};

function syncMultilayerFromStudy(
  nextStudy: TwinStudyConfig,
  prev: SpecCoupeDigueMulticoucheDto,
): SpecCoupeDigueMulticoucheDto {
  const s = nextStudy.structure;
  const zh = Number.isFinite(nextStudy.seaState.niveauZhM) ? nextStudy.seaState.niveauZhM : prev.niveau_eau_zh_m;
  const piedM = nextStudy.seaState.hPiedProtoM;
  const coteFond =
    typeof piedM === "number" && Number.isFinite(piedM) && piedM > 0 ? -piedM : prev.cote_fond_pied_zh_m;
  if (s.kind === "talus_blocs_beton") {
    const rc = typeof s.rc_m === "number" && Number.isFinite(s.rc_m) && s.rc_m > 0 ? s.rc_m : prev.revanche_mur_rc_m;
    const dn = typeof s.dn_m === "number" && Number.isFinite(s.dn_m) && s.dn_m > 0 ? s.dn_m : 2.2;
    return {
      ...prev,
      cote_fond_pied_zh_m: coteFond,
      niveau_eau_zh_m: zh,
      cot_alpha_ext: Number.isFinite(s.cot_alpha) && s.cot_alpha > 0 ? s.cot_alpha : prev.cot_alpha_ext,
      revanche_mur_rc_m: rc,
      revanche_carapace_ac_m: Number(Math.max(1.0, rc - 0.8).toFixed(2)),
      carapace: {
        kind: "bloc_beton",
        bloc: s.bloc,
        zone: s.zone,
        rho_beton_kg_m3: s.rho_beton,
        dn_m: dn,
        nod_admissible: s.nod_admissible,
        revetement_eurotop: s.revetement_eurotop,
      },
    };
  }
  if (s.kind === "talus_enrochement") {
    const rc = typeof s.rc_m === "number" && Number.isFinite(s.rc_m) && s.rc_m > 0 ? s.rc_m : prev.revanche_mur_rc_m;
    const dn50 = typeof s.dn50_m === "number" && Number.isFinite(s.dn50_m) && s.dn50_m > 0 ? s.dn50_m : 1.8;
    const delta = typeof s.delta === "number" && Number.isFinite(s.delta) && s.delta > 0 ? s.delta : 1.58;
    const perm = typeof s.permeabilite === "number" && Number.isFinite(s.permeabilite) ? s.permeabilite : 0.4;
    const sdAdm = typeof s.sd_admissible === "number" && Number.isFinite(s.sd_admissible) ? s.sd_admissible : 2.0;
    return {
      ...prev,
      cote_fond_pied_zh_m: coteFond,
      niveau_eau_zh_m: zh,
      cot_alpha_ext: Number.isFinite(s.cot_alpha) && s.cot_alpha > 0 ? s.cot_alpha : prev.cot_alpha_ext,
      revanche_mur_rc_m: rc,
      revanche_carapace_ac_m: Number(Math.max(1.0, rc - 0.8).toFixed(2)),
      carapace: {
        kind: "enrochement",
        dn50_m: dn50,
        rho_roche_kg_m3: Math.round((delta + 1) * prev.rho_eau_mer_kg_m3),
        permeabilite_p: perm,
        sd_admissible: sdAdm,
      },
    };
  }
  return { ...prev, cote_fond_pied_zh_m: coteFond, niveau_eau_zh_m: zh };
}

export function studyExportPolicy(
  mode: SceneViewMode,
  evaluation: TwinStudyEvalState,
  stale: boolean,
  serverBlocked: boolean,
) {
  const result = evaluation.result;
  const current = mode !== "port_1_1" && !stale && evaluation.status === "ready" && !!result;
  const final = current && !serverBlocked && result.est_presentable &&
    result.entrees_non_verifiees.length === 0 && result.clash?.envelope !== "out_of_domain";
  return { current, final, draft: current && !final };
}

export function SpatialStudioProvider({
  children,
  bridge,
  initialCasePresetId = "djendjen-A6",
  initialActiveZone = "struct",
  initialWorkbenchStep,
  initialInspectorOpen = false,
  initialCut2dOpen = false,
  initialLauncherOpen = false,
  initialSceneViewMode,
  client: clientOverride,
}: {
  readonly children: ReactNode;
  readonly bridge?: SpatialStudioBridgeHooks;
  readonly initialCasePresetId?: CasePresetId;
  readonly initialActiveZone?: InspectZone;
  readonly initialWorkbenchStep?: WorkbenchStep;
  readonly initialInspectorOpen?: boolean;
  readonly initialCut2dOpen?: boolean;
  readonly initialLauncherOpen?: boolean;
  readonly initialSceneViewMode?: SceneViewMode;
  readonly client?: LemEngineClient;
}) {
  const client = useMemo(
    () => clientOverride ?? new LemEngineClient({ baseUrl: bridge?.lemEngineBaseUrl }),
    [clientOverride, bridge?.lemEngineBaseUrl],
  );

  const initialDefaults = useMemo(
    () =>
      buildCasePresetDefaults(
        initialCasePresetId,
        DEFAULT_DJEN_DJEN_ESSAIS,
        DEFAULT_COPERNICUS_V2_SITES,
      ),
    [initialCasePresetId],
  );

  const [casePresetId, setCasePresetId] = useState<CasePresetId>(initialCasePresetId);
  const [study, setStudy] = useState<TwinStudyConfig>(initialDefaults.study);
  const [basin, setBasin] = useState<TwinBasinConfig>(initialDefaults.basin);
  const [probes, setProbes] = useState<readonly TwinProbePosition[]>(initialDefaults.probes);
  const [selectedProbeId, setSelectedProbeId] = useState<string | null>(
    initialDefaults.probes[0]?.id ?? null,
  );
  const [activeZone, setActiveZone] = useState<InspectZone>(initialActiveZone);
  const [hoveredZone, setHoveredZone] = useState<InspectZone | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(initialInspectorOpen);
  const [cut2dOpen, setCut2dOpen] = useState<boolean>(initialCut2dOpen);
  const [sectionClipMode, setSectionClipModeState] = useState<SectionClipMode>("off");
  const [sectionClipOffsetZ, setSectionClipOffsetZ] = useState<number>(0);
  const [sectionClipOffsetX, setSectionClipOffsetX] = useState<number>(0);
  const [sectionClipState, setSectionClipState] = useState<SectionClipState>(INITIAL_CLIP_STATE);
  const [vvuqSheetOpen, setVvuqSheetOpen] = useState<boolean>(false);
  const [commandBarOpen, setCommandBarOpen] = useState<boolean>(false);
  const [probePlanOpen, setProbePlanOpen] = useState<boolean>(false);
  const [activeCameraPreset, setActiveCameraPreset] = useState<BasinCameraPresetId>("overview");
  const [sceneViewMode, setSceneViewModeState] = useState<SceneViewMode>(() =>
    initialSceneViewMode ? initialSceneViewMode : initialCut2dOpen ? "flume" : "port_1_1",
  );
  const sceneViewRef = useRef(sceneViewMode);
  sceneViewRef.current = sceneViewMode;
  const [diagnosticMode, setDiagnosticMode] = useState<DiagnosticMode>("realistic");
  const [renderProfileId, setRenderProfileId] = useState<RenderProfileId>("lab-high");
  const [paused, setPaused] = useState<boolean>(false);
  const [fps, setFps] = useState<number | null>(null);
  const [engineOnline, setEngineOnline] = useState<boolean>(false);

  const [catalog, setCatalog] = useState<TwinCatalogState>({
    djenDjenEssais: DEFAULT_DJEN_DJEN_ESSAIS,
    sites: DEFAULT_ALGERIAN_SITES,
    loadedFromEngine: false,
    enclosures: undefined,
    sensorPlanPresets: undefined,
    copernicusV2: null,
    copernicusSites: DEFAULT_COPERNICUS_V2_SITES,
  });
  const exportInFlight = useRef(false);
  const blockedEvaluation = useRef<TwinStudyEvalState | null>(null);

  const [ingest, setIngest] = useState<TwinIngestState>({
    status: "idle",
    filename: null,
    unit: "cm",
    parsed: null,
    error: null,
    maskedAll: false,
  });

  const [calibration, setCalibration] = useState<TwinCalibrationState>({
    status: "idle",
    mansardFunke: null,
    result: null,
    error: null,
  });

  const [separateV2, setSeparateV2] = useState<TwinSeparateV2State>({
    status: "idle",
    result: null,
    error: null,
  });

  const [studyEval, setStudyEval] = useState<TwinStudyEvalState>({
    status: "idle",
    result: null,
    error: null,
  });
  const evalEpochRef = useRef<number>(0);
  const studyEvalRef = useRef<TwinStudyEvalState>(studyEval);
  studyEvalRef.current = studyEval;

  const invalidatePendingEvaluation = useCallback((clearResult = false) => {
    evalEpochRef.current += 1;
    if (clearResult) {
      const cleared: TwinStudyEvalState = { status: "idle", result: null, error: null };
      studyEvalRef.current = cleared;
      setStudyEval(cleared);
      return;
    }
    if (studyEvalRef.current.status === "running") {
      const idleEval: TwinStudyEvalState = {
        status: "idle",
        result: studyEvalRef.current.result,
        error: null,
      };
      studyEvalRef.current = idleEval;
      setStudyEval(idleEval);
    }
  }, []);

  const [exportState, setExportState] = useState<TwinExportState>({
    status: "idle",
    result: null,
    blocked: null,
    error: null,
  });

  const [studyStale, setStudyStale] = useState<boolean>(false);
  const studyStaleRef = useRef<boolean>(studyStale);
  studyStaleRef.current = studyStale;
  const setStudyStaleSync = useCallback((next: boolean) => {
    studyStaleRef.current = next;
    setStudyStale(next);
  }, []);
  const [spectrum, setSpectrum] = useState<WaveSpectrumResponse | null>(null);
  const [probeCheck, setProbeCheck] = useState<ProbeCheckResponse | null>(null);
  const [froude, setFroude] = useState<FroudeEvaluateResponse | null>(null);

  // V3 Engineering Workbench State
  const [workbenchStep, setWorkbenchStepState] = useState<WorkbenchStep>(
    initialWorkbenchStep ??
      (initialActiveZone === "struct"
        ? "structure"
        : initialActiveZone === "probes"
          ? "basin"
          : "metocean"),
  );
  const [metocean, setMetocean] = useState<AsyncResultState<MetoceanAnalyzeResponse>>({
    status: "idle",
    result: null,
    error: null,
  });
  const [bathymetryPoints, setBathymetryPointsState] =
    useState<readonly BathymetryPointDto[]>(DEFAULT_BATHYMETRY_POINTS);
  const [azimutHouleDeg, setAzimutHouleDeg] = useState<number>(340);
  const [azimutNormaleOuvrageDeg, setAzimutNormaleOuvrageDeg] = useState<number>(0);
  const [bathymetryEval, setBathymetryEval] = useState<AsyncResultState<BathymetryPropagateResponse>>({
    status: "idle",
    result: null,
    error: null,
  });
  const [multilayerSpec, setMultilayerSpec] = useState<SpecCoupeDigueMulticoucheDto>(() =>
    syncMultilayerFromStudy(initialDefaults.study, DEFAULT_MULTILAYER_SPEC),
  );
  const [multilayerEval, setMultilayerEval] = useState<AsyncResultState<MultilayerStructureResponse>>({
    status: "idle",
    result: null,
    error: null,
  });
  const [nlswEval, setNlswEval] = useState<AsyncResultState<SolverNlsw1dResponse>>({
    status: "idle",
    result: null,
    error: null,
  });
  const [nlswFrameIndex, setNlswFrameIndexState] = useState<number>(0);
  const [nlswPlaying, setNlswPlaying] = useState<boolean>(false);
  const [autoSyncPhysics, setAutoSyncPhysics] = useState<boolean>(true);
  const [telemetryDockOpen, setTelemetryDockOpen] = useState<boolean>(true);
  const [liveCatalogConnected, setLiveCatalogConnected] = useState<boolean>(false);
  const [labMeasurements, setLabMeasurements] = useState<LabMeasurementsState>({
    qMesureLsM: null,
    nodMesure: null,
    note: "",
  });

  const bathymetryPointsRef = useRef(bathymetryPoints);
  bathymetryPointsRef.current = bathymetryPoints;
  const azimutHouleRef = useRef(azimutHouleDeg);
  azimutHouleRef.current = azimutHouleDeg;
  const azimutNormaleRef = useRef(azimutNormaleOuvrageDeg);
  azimutNormaleRef.current = azimutNormaleOuvrageDeg;
  const multilayerSpecRef = useRef(multilayerSpec);
  multilayerSpecRef.current = multilayerSpec;

  const bathyEpoch = useRef(0);
  const sectionEpoch = useRef(0);
  const nlswEpoch = useRef(0);
  const currentToe = useRef<BathymetryPropagateResponse | null>(null);
  const resetPropagation = useCallback(() => {
    ++bathyEpoch.current;
    ++sectionEpoch.current;
    ++nlswEpoch.current;
    currentToe.current = null;
    setBathymetryEval({ status: "idle", result: null, error: null });
    setMultilayerEval({ status: "idle", result: null, error: null });
    setNlswEval({ status: "idle", result: null, error: null });
    setNlswPlaying(false);
    setNlswFrameIndexState(0);
    invalidatePendingEvaluation();
    setStudyStaleSync(true);
    setExportState({ status: "idle", result: null, blocked: null, error: null });
  }, [invalidatePendingEvaluation, setStudyStaleSync]);

  useEffect(() => {
    if (!nlswPlaying || workbenchStep !== "solver") return;
    const frames = nlswEval.result?.frames;
    const nFrames = frames ? frames.length : 0;
    if (nFrames <= 1) return;
    const id = window.setInterval(() => {
      setNlswFrameIndexState((prev) => (prev + 1) % nFrames);
    }, 260);
    return () => window.clearInterval(id);
  }, [nlswPlaying, workbenchStep, nlswEval.result]);

  const { mode, setMode } = useThemeMode();
  const themeSignal = useThemeSignal();
  const polarity = resolveEffectiveTheme(mode);

  useEffect(() => {
    if (themeSignal === 0 || typeof document === "undefined") return;
    const attr = document.documentElement.getAttribute("data-mode");
    if (attr === "dark" || attr === "light") {
      if (attr !== mode) setMode(attr);
    } else if (mode !== "system") {
      const domPol = document.documentElement.classList.contains("dark") ? "dark" : "light";
      if (domPol !== mode) setMode(domPol);
    }
  }, [themeSignal, mode, setMode]);

  const setPolarity = useCallback((next: "dark" | "light") => setMode(next), [setMode]);
  const togglePolarity = useCallback(
    () => setMode(polarity === "dark" ? "light" : "dark"),
    [polarity, setMode],
  );

  const draftErrorsRef = useRef<Record<string, string>>({});
  const [draftErrors, setDraftErrors] = useState<Readonly<Record<string, string>>>({});

  const setDraftError = useCallback((fieldId: string, error: string | null) => {
    if (error === null || error.trim() === "") {
      if (!(fieldId in draftErrorsRef.current)) return;
      delete draftErrorsRef.current[fieldId];
      setDraftErrors({ ...draftErrorsRef.current });
      return;
    }
    if (draftErrorsRef.current[fieldId] === error) return;
    draftErrorsRef.current[fieldId] = error;
    setDraftErrors({ ...draftErrorsRef.current });
  }, []);

  const clearAllDraftErrors = useCallback(() => {
    if (Object.keys(draftErrorsRef.current).length === 0) return;
    draftErrorsRef.current = {};
    setDraftErrors({});
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const [catRes, copRes] = await Promise.allSettled([
        client.catalog(),
        client.fetchCopernicusV2(),
      ]);
      const cat = catRes.status === "fulfilled" ? catRes.value : null;
      const cop = copRes.status === "fulfilled" ? copRes.value : null;
      if (cat || cop) {
        setEngineOnline(true);
        if (cat && Array.isArray(cat.djen_djen_essais) && cat.djen_djen_essais.length > 0) {
          setLiveCatalogConnected(true);
        }
        setCatalog((prev) => ({
          djenDjenEssais: cat?.djen_djen_essais?.length ? cat.djen_djen_essais : prev.djenDjenEssais,
          sites: cat?.sites?.length ? cat.sites : prev.sites,
          loadedFromEngine: true,
          enclosures: cat?.enclosures ?? prev.enclosures,
          sensorPlanPresets: cat?.sensor_plan_presets ?? prev.sensorPlanPresets,
          copernicusV2: cop ?? prev.copernicusV2,
          copernicusSites: cop?.sites?.length ? cop.sites : prev.copernicusSites,
        }));
      }
      return { catalog: cat, copernicus: cop };
    } catch {
      return { catalog: null, copernicus: null };
    }
  }, [client]);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  const guardrailInputs = useMemo(() => toGuardrailInputs(study), [study]);
  const localGuardrails = useMemo(
    () =>
      guardrailInputs
        ? computeLocalScaleGuardrails(basin, guardrailInputs.wave, guardrailInputs.structure)
        : null,
    [basin, guardrailInputs],
  );

  const probeSpacing = useMemo(() => {
    const tpMod =
      study.seaState.tpProtoS !== null && study.seaState.tpProtoS > 0
        ? prototypeToModelTime(study.seaState.tpProtoS, basin.scaleDenominator)
        : 0;
    const effDepth =
      basin.waterDepthModeleM +
      prototypeToModelLength(study.seaState.niveauZhM, basin.scaleDenominator);
    return evaluateProbeSpacing(
      probes,
      tpMod,
      effDepth,
      basin.directional === false ? 0 : study.seaState.betaDeg,
    );
  }, [probes, study.seaState.tpProtoS, study.seaState.niveauZhM, study.seaState.betaDeg, basin]);

  const validation = useMemo(
    () => validateStudyClient(study, basin, probes),
    [study, basin, probes],
  );

  const markStale = useCallback(() => {
    setStudyStaleSync(studyStaleRef.current || studyEval.result !== null);
  }, [studyEval.result, setStudyStaleSync]);

  const setInspectorOpenExplicit = useCallback(
    (open: boolean) => {
      setInspectorOpen(open);
      if (!open) {
        clearAllDraftErrors();
      }
    },
    [clearAllDraftErrors],
  );

  const selectZone = useCallback((zone: InspectZone, openInspector = true) => {
    setActiveZone(zone);
    setWorkbenchStepState(
      zone === "struct" ? "structure" : zone === "probes" ? "basin" : "metocean",
    );
    if (openInspector) {
      setInspectorOpen(true);
    }
  }, []);

  const toggleCut2d = useCallback(() => {
    setCut2dOpen((prev) => {
      const next = !prev;
      setSectionClipModeState(next ? "longitudinal" : "off");
      return next;
    });
  }, []);

  const setCut2dOpenExplicit = useCallback((open: boolean) => {
    setCut2dOpen(open);
    setSectionClipModeState((prevMode) => {
      if (open && prevMode === "off") return "longitudinal";
      if (!open) return "off";
      return prevMode;
    });
  }, []);

  const setSectionClipMode = useCallback((mode: SectionClipMode) => {
    setSectionClipModeState(mode);
    setCut2dOpen(mode !== "off");
  }, []);

  const setSectionClipOffsets = useCallback((offsets: { z?: number; x?: number }) => {
    if (offsets.z !== undefined && Number.isFinite(offsets.z)) {
      setSectionClipOffsetZ(offsets.z);
    }
    if (offsets.x !== undefined && Number.isFinite(offsets.x)) {
      setSectionClipOffsetX(offsets.x);
    }
  }, []);

  const toggleVvuqSheet = useCallback(() => {
    setVvuqSheetOpen((prev) => !prev);
  }, []);

  const toggleCommandBar = useCallback(() => {
    setCommandBarOpen((prev) => !prev);
  }, []);

  const toggleProbePlan = useCallback(() => {
    setProbePlanOpen((prev) => {
      const next = !prev;
      if (next) {
        setWorkbenchStepState("cut_probes");
        setInspectorOpen(true);
      }
      return next;
    });
  }, []);

  const setSceneViewMode = useCallback((mode: SceneViewMode) => {
    isDraggingGizmoRef.current = false;
    setDragReadout(null);
    setGaugePlacementArmed(false);
    sceneViewRef.current = mode;
    setSceneViewModeState(mode);
    setActiveCameraPreset("overview");
  }, []);

  const toggleDiagnosticMode = useCallback(() => {
    setDiagnosticMode((prev) => (prev === "heatmap" ? "realistic" : "heatmap"));
  }, []);

  const resetExportState = useCallback(() => {
    setExportState({ status: "idle", result: null, blocked: null, error: null });
  }, []);

  const setCasePreset = useCallback(
    (nextId: CasePresetId) => {
      invalidatePendingEvaluation(true);
      clearAllDraftErrors();
      setCasePresetId(nextId);
      const defaults = buildCasePresetDefaults(
        nextId,
        catalog.djenDjenEssais,
        catalog.copernicusSites ?? DEFAULT_COPERNICUS_V2_SITES,
        studyRef.current,
        basinRef.current,
        probesRef.current,
      );
      studyRef.current = defaults.study;
      setStudy(defaults.study);
      const syncedSpec = syncMultilayerFromStudy(defaults.study, multilayerSpecRef.current);
      multilayerSpecRef.current = syncedSpec;
      setMultilayerSpec(syncedSpec);
      resetPropagation();
      if (nextId !== "free") {
        basinRef.current = defaults.basin;
        probesRef.current = defaults.probes;
        setBasin(defaults.basin);
        setProbes(defaults.probes);
        setSelectedProbeId(defaults.probes[0]?.id ?? null);
        setProbeCheck(null);
        setSeparateV2({ status: "idle", result: null, error: null });
      }
      setPortTwinConfig((prev) => ({
        ...prev,
        siteName: defaults.study.titre,
        hm0LargeM: defaults.study.seaState.hm0ProtoM,
        tpS: defaults.study.seaState.tpProtoS,
        niveauZhM: defaults.study.seaState.niveauZhM,
        digueArchitecture:
          defaults.study.structure.kind === "caisson_composite"
            ? "caisson_mixte"
            : "talus_multicouche",
        digueRcM:
          defaults.study.structure.kind === "talus_blocs_beton" &&
          typeof defaults.study.structure.rc_m === "number"
            ? defaults.study.structure.rc_m
            : defaults.study.structure.kind === "talus_enrochement" &&
                typeof defaults.study.structure.rc_m === "number"
              ? defaults.study.structure.rc_m
              : prev.digueRcM,
      }));
      setPortEngineEval(null);
      setFroude(null);
      setSpectrum(null);
      resetLiveTelemetryHistory();
      setExportState({ status: "idle", result: null, blocked: null, error: null });
      setStudyStaleSync(true);
    },
    [
      catalog.djenDjenEssais,
      catalog.copernicusSites,
      clearAllDraftErrors,
      invalidatePendingEvaluation,
      resetPropagation,
      setStudyStaleSync,
    ],
  );

  const setStructureKind = useCallback(
    (kind: StudyStructureKind) => {
      invalidatePendingEvaluation();
      clearAllDraftErrors();
      const nextStudy: TwinStudyConfig = {
        ...studyRef.current,
        structure: buildDefaultStructureV2(kind),
      };
      studyRef.current = nextStudy;
      setStudy(nextStudy);
      const syncedSpec = syncMultilayerFromStudy(nextStudy, multilayerSpecRef.current);
      multilayerSpecRef.current = syncedSpec;
      setMultilayerSpec(syncedSpec);
      setMultilayerEval({ status: "idle", result: null, error: null });
      setNlswEval({ status: "idle", result: null, error: null });
      setNlswPlaying(false);
      setFroude(null);
      setExportState({ status: "idle", result: null, blocked: null, error: null });
      setStudyStaleSync(true);
    },
    [clearAllDraftErrors, invalidatePendingEvaluation, setStudyStaleSync],
  );

  const updateStructure = useCallback(
    (patch: Partial<StudyStructureDto>) => {
      invalidatePendingEvaluation();
      const nextStudy: TwinStudyConfig = {
        ...studyRef.current,
        structure: { ...studyRef.current.structure, ...patch } as StudyStructureDto,
      };
      studyRef.current = nextStudy;
      setStudy(nextStudy);
      const syncedSpec = syncMultilayerFromStudy(nextStudy, multilayerSpecRef.current);
      multilayerSpecRef.current = syncedSpec;
      setMultilayerSpec(syncedSpec);
      setMultilayerEval({ status: "idle", result: null, error: null });
      setNlswEval({ status: "idle", result: null, error: null });
      setNlswPlaying(false);
      setFroude(null);
      setExportState({ status: "idle", result: null, blocked: null, error: null });
      setStudyStaleSync(true);
    },
    [invalidatePendingEvaluation, setStudyStaleSync],
  );

  const updateSeaState = useCallback(
    (patch: Partial<TwinSeaStateV2Config>) => {
      resetPropagation();
      const prevStudy = studyRef.current;
      const nextBeta =
        basinRef.current.directional === false
          ? 0
          : patch.betaDeg !== undefined
            ? patch.betaDeg
            : prevStudy.seaState.betaDeg;
      const nextStudy: TwinStudyConfig = {
        ...prevStudy,
        seaState: {
          ...prevStudy.seaState,
          ...patch,
          betaDeg: nextBeta,
        },
      };
      studyRef.current = nextStudy;
      setStudy(nextStudy);
      const syncedSpec = syncMultilayerFromStudy(nextStudy, multilayerSpecRef.current);
      multilayerSpecRef.current = syncedSpec;
      setMultilayerSpec(syncedSpec);
      setFroude(null);
      setSpectrum(null);
      resetLiveTelemetryHistory();
    },
    [resetPropagation],
  );

  const setBasinEnclosure = useCallback(
    (enclosureId: BasinEnclosurePresetId) => {
      invalidatePendingEvaluation();
      clearAllDraftErrors();
      const resolved = resolveBasinPresetConfig(enclosureId);
      basinRef.current = resolved;
      setBasin(resolved);
      if (resolved.directional === false) {
        const nextStudy: TwinStudyConfig = {
          ...studyRef.current,
          seaState: {
            ...studyRef.current.seaState,
            betaDeg: 0,
          },
        };
        studyRef.current = nextStudy;
        setStudy(nextStudy);
      }
      setProbeCheck(null);
      setFroude(null);
      setSpectrum(null);
      setSeparateV2({ status: "idle", result: null, error: null });
      setExportState({ status: "idle", result: null, blocked: null, error: null });
      setStudyStaleSync(true);
    },
    [clearAllDraftErrors, invalidatePendingEvaluation, setStudyStaleSync],
  );

  const updateBasin = useCallback(
    (patch: Partial<TwinBasinConfig>) => {
      invalidatePendingEvaluation();
      const nextBasin: TwinBasinConfig = { ...basinRef.current, ...patch };
      basinRef.current = nextBasin;
      setBasin(nextBasin);
      setProbeCheck(null);
      setFroude(null);
      setSpectrum(null);
      resetLiveTelemetryHistory();
      setExportState({ status: "idle", result: null, blocked: null, error: null });
      setStudyStaleSync(true);
    },
    [invalidatePendingEvaluation, setStudyStaleSync],
  );

  const applySensorPlanPreset = useCallback(
    (preset: SensorPlanPresetDto) => {
      invalidatePendingEvaluation();
      const next = buildPresetProbes(preset, basinRef.current, catalog.sensorPlanPresets);
      probesRef.current = next;
      setProbes(next);
      setSelectedProbeId(next[0]?.id ?? null);
      setProbeCheck(null);
      setExportState({ status: "idle", result: null, blocked: null, error: null });
      setStudyStaleSync(true);
    },
    [catalog.sensorPlanPresets, invalidatePendingEvaluation, setStudyStaleSync],
  );

  const applySmartProbePlan = useCallback(
    (mode: SmartProbePlanId) => {
      invalidatePendingEvaluation();
      const b = basinRef.current;
      const cur = studyRef.current;
      const tpProto = cur.seaState.tpProtoS;
      const tpMod =
        typeof tpProto === "number" && tpProto > 0
          ? prototypeToModelTime(tpProto, b.scaleDenominator)
          : 1.5;
      const effDepth = Math.max(
        0.1,
        b.waterDepthModeleM + prototypeToModelLength(cur.seaState.niveauZhM, b.scaleDenominator),
      );
      const omega = (2 * Math.PI) / Math.max(0.1, tpMod);
      const k = solveDispersionWaveNumber(omega, effDepth);
      const lpRaw = k && k > 0 ? (2 * Math.PI) / k : Math.sqrt(WATER_GRAVITY * effDepth) * tpMod;
      const lp = Math.max(0.6, Math.min(b.lengthM * 0.28, lpRaw));
      const clampX = (x: number) =>
        Number(Math.min(b.lengthM - 0.8, Math.max(0.6, x)).toFixed(2));
      const clampZ = (z: number) => {
        if (b.widthM <= 1.8) return 0;
        const maxZ = Math.max(0.2, b.widthM * 0.42);
        return Number(Math.min(maxZ, Math.max(-maxZ, z)).toFixed(2));
      };

      const xStruct = Math.max(2.4, b.lengthM - Math.min(5.8, Math.max(2.2, b.lengthM * 0.17)));
      const xAnchor = Math.max(1.8, Math.min(xStruct - 2.2, b.lengthM * 0.42));
      let next: TwinProbePosition[] = [];

      if (mode === "mansard_3") {
        // Optimal Mansard & Funke 3-probe non-singular spacing: dx12 = 0.10*Lp, dx13 = 0.28*Lp
        next = [
          createProbePosition("S1", clampX(xAnchor), 0, "incident_reflechi"),
          createProbePosition("S2", clampX(xAnchor + lp * 0.1), 0, "incident_reflechi"),
          createProbePosition("S3", clampX(xAnchor + lp * 0.28), 0, "pied_ouvrage"),
        ];
      } else if (mode === "zelt_4") {
        // Zelt & Skjelbreia 4-probe robust least-squares spacing
        next = [
          createProbePosition("S1", clampX(xAnchor - lp * 0.08), 0, "large_reference"),
          createProbePosition("S2", clampX(xAnchor + lp * 0.02), 0, "incident_reflechi"),
          createProbePosition("S3", clampX(xAnchor + lp * 0.16), 0, "incident_reflechi"),
          createProbePosition("S4", clampX(xAnchor + lp * 0.34), 0, "pied_ouvrage"),
        ];
      } else if (mode === "cerc_pentagon_5") {
        // CERC 5-probe directional pentagon array (center + 4 radius 0.18*Lp)
        const rad = Math.min(lp * 0.18, b.widthM * 0.28);
        next = [
          createProbePosition("S1", clampX(xAnchor), 0, "oblique2d"),
          createProbePosition("S2", clampX(xAnchor + rad), clampZ(0), "oblique2d"),
          createProbePosition("S3", clampX(xAnchor - rad * 0.35), clampZ(rad * 0.92), "oblique2d"),
          createProbePosition("S4", clampX(xAnchor - rad * 0.35), clampZ(-rad * 0.92), "oblique2d"),
          createProbePosition("S5", clampX(xAnchor + rad * 0.65), clampZ(rad * 0.72), "oblique2d"),
        ];
      } else if (mode === "shoaling_line_6") {
        // 6-probe shoaling & breaking propagation profile from wavemaker to toe
        const startX = Math.max(1.2, b.lengthM * 0.12);
        const endX = Math.max(startX + 2.0, xStruct - 1.1);
        next = Array.from({ length: 6 }, (_, i) => {
          const frac = i / 5;
          const role = i === 0 ? "large_reference" : i === 5 ? "pied_ouvrage" : "incident_reflechi";
          return createProbePosition(`S${i + 1}`, clampX(startX + frac * (endX - startX)), 0, role);
        });
      } else if (mode === "musoir_6") {
        next = buildPresetProbes("profil_musoir", b, catalog.sensorPlanPresets);
      } else {
        // Complete structure instrumentation: 3 Mansard-Funke gauges + 2 wall pressure cells + crest catch tank
        next = [
          createProbePosition("S1", clampX(xAnchor), 0, "large_reference"),
          createProbePosition("S2", clampX(xAnchor + lp * 0.1), 0, "incident_reflechi"),
          createProbePosition("S3", clampX(xAnchor + lp * 0.28), 0, "pied_ouvrage"),
          {
            id: "P1",
            label: "P1 (Pied)",
            role: "pied_ouvrage",
            xBasinM: clampX(xStruct - 0.35),
            zBasinM: 0,
            typeCapteur: { kind: "capteur_pression_wall", id: "P1", x_m: clampX(xStruct - 0.35), z_m: -0.25 },
          },
          {
            id: "P2",
            label: "P2 (SWL)",
            role: "pied_ouvrage",
            xBasinM: clampX(xStruct - 0.35),
            zBasinM: 0,
            typeCapteur: { kind: "capteur_pression_wall", id: "P2", x_m: clampX(xStruct - 0.35), z_m: 0.0 },
          },
          {
            id: "BAC1",
            label: "Bac Surverse",
            role: "libre",
            xBasinM: clampX(xStruct + 0.35),
            zBasinM: 0,
            typeCapteur: {
              kind: "bac_franchissement",
              id: "BAC1",
              x_m: clampX(xStruct + 0.35),
              y_m: 0,
              largeur_m: Math.min(0.45, b.widthM * 0.4),
            },
          },
        ];
      }

      probesRef.current = next;
      setProbes(next);
      setSelectedProbeId(next[0]?.id ?? null);
      setProbeCheck(null);
      setExportState({ status: "idle", result: null, blocked: null, error: null });
      setStudyStaleSync(true);
    },
    [catalog.sensorPlanPresets, invalidatePendingEvaluation, setStudyStaleSync],
  );

  const addProbe = useCallback(() => {
    invalidatePendingEvaluation();
    const prev = probesRef.current;
    const idx = prev.length + 1;
    const lastX = prev.length > 0 ? prev[prev.length - 1].xBasinM : basinRef.current.lengthM * 0.3;
    const nextX = Math.min(Math.max(0.5, basinRef.current.lengthM - 1.0), Number((lastX + 0.55).toFixed(2)));
    const id = `S${idx}`;
    const uniqueId = prev.some((p) => p.id === id) ? `S${idx}-${Date.now().toString().slice(-3)}` : id;
    const created = createProbePosition(uniqueId, nextX, 0, "incident_reflechi");
    const next = [...prev, created];
    probesRef.current = next;
    setProbes(next);
    setSelectedProbeId(created.id);
    setProbeCheck(null);
    setStudyStaleSync(true);
  }, [invalidatePendingEvaluation, setStudyStaleSync]);

  const removeProbe = useCallback(
    (probeId: string) => {
      const prev = probesRef.current;
      const target = prev.find((p) => p.id === probeId);
      if (!target) return;
      if (target.typeCapteur.kind === "sonde_resistive") {
        const resistiveCount = prev.filter((p) => p.typeCapteur.kind === "sonde_resistive").length;
        if (resistiveCount <= 3) return;
      }
      invalidatePendingEvaluation();
      const next = prev.filter((p) => p.id !== probeId);
      probesRef.current = next;
      setProbes(next);
      setSelectedProbeId((cur) => (cur === probeId ? (next[0]?.id ?? null) : cur));
      setProbeCheck(null);
      setStudyStaleSync(true);
    },
    [invalidatePendingEvaluation, setStudyStaleSync],
  );

  const probeQuickTimerRef = useRef<number | null>(null);

  const updateProbe = useCallback(
    (probeId: string, patch: Partial<Pick<TwinProbePosition, "xBasinM" | "zBasinM" | "role">>) => {
      invalidatePendingEvaluation();
      const next = probesRef.current.map((probe) => {
        if (probe.id !== probeId) return probe;
        return syncProbePosition({ ...probe, ...patch });
      });
      probesRef.current = next;
      setProbes(next);
      setProbeCheck(null);
      setStudyStaleSync(true);

      if (liveCatalogConnected && typeof window !== "undefined") {
        if (probeQuickTimerRef.current !== null) {
          window.clearTimeout(probeQuickTimerRef.current);
        }
        probeQuickTimerRef.current = window.setTimeout(() => {
          const req = buildProbeCheckRequest(studyRef.current, basinRef.current, probesRef.current);
          if (req !== null) {
            void client
              .checkBasinProbes(req)
              .then((res) => setProbeCheck(res))
              .catch(() => {});
          }
        }, 70);
      }
    },
    [client, invalidatePendingEvaluation, liveCatalogConnected, setStudyStaleSync],
  );

  const importFilePayload = useCallback(
    async (file: ImportedFilePayload) => {
      const trimmedEmpty =
        file.encoding === "utf8" ? file.content.trim().length === 0 : file.content.length === 0;
      if (trimmedEmpty) {
        setIngest((prev) => ({
          ...prev,
          status: "error",
          filename: file.name,
          error: `Fichier "${file.name}" vide ou invalide : impossible d'analyser.`,
        }));
        return;
      }

      invalidatePendingEvaluation();
      setIngest((prev) => ({
        ...prev,
        status: "loading",
        filename: file.name,
        error: null,
      }));

      try {
        const curIngestUnit = ingestRef.current.unit;
        const parsed = await client.ingestParse({
          filename: file.name,
          format: toEngineIngestFormat(file.format),
          encoding: file.encoding,
          payload: file.content,
          unit: file.unit ?? (curIngestUnit === "auto" ? "cm" : curIngestUnit),
          probes_x_m: probesRef.current
            .filter((p) => p.typeCapteur.kind === "sonde_resistive")
            .map((p) => p.xBasinM),
        });
        setEngineOnline(true);

        const maskedAll =
          parsed.sample_count === 0 ||
          parsed.probes.length === 0 ||
          parsed.probes.every((p) => p.values_m.length === 0 || p.values_m.every((v) => !Number.isFinite(v)));

        const nextIngest: TwinIngestState = {
          status: "ready",
          filename: file.name,
          unit: file.unit ?? "cm",
          parsed,
          error: null,
          maskedAll,
        };
        invalidatePendingEvaluation();
        ingestRef.current = nextIngest;
        setIngest(nextIngest);
        setStudyStaleSync(true);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Erreur inconnue lors de l'analyse du fichier importé.";
        setIngest((prev) => ({
          ...prev,
          status: "error",
          filename: file.name,
          error: `Erreur d'import "${file.name}" : ${message}`,
        }));
      }
    },
    [client, invalidatePendingEvaluation, setStudyStaleSync],
  );

  const importBrowserFile = useCallback(
    async (file: File) => {
      const format = detectFileFormat(file.name);
      if (file.size === 0) {
        setIngest((prev) => ({
          ...prev,
          status: "error",
          filename: file.name,
          error: `Fichier "${file.name}" vide : impossible d'importer.`,
        }));
        return;
      }

      if (format === "netcdf") {
        const content = await readBrowserFileAsBase64(file);
        await importFilePayload({ name: file.name, format, encoding: "base64", content });
      } else {
        const content = await file.text();
        await importFilePayload({ name: file.name, format, encoding: "utf8", content });
      }
    },
    [importFilePayload],
  );

  const studyRef = useRef(study);
  studyRef.current = study;
  const basinRef = useRef(basin);
  basinRef.current = basin;
  const probesRef = useRef(probes);
  probesRef.current = probes;
  const ingestRef = useRef(ingest);
  ingestRef.current = ingest;

  const evaluateStudy = useCallback(async () => {
    const activeDraftErrors = Object.values(draftErrorsRef.current);
    if (activeDraftErrors.length > 0) {
      invalidatePendingEvaluation();
      const errEval: TwinStudyEvalState = {
        status: "error",
        result: studyEvalRef.current.result,
        error: activeDraftErrors[0],
      };
      studyEvalRef.current = errEval;
      setStudyEval(errEval);
      return;
    }

    const curStudy = studyRef.current;
    const curBasin = basinRef.current;
    const curProbes = probesRef.current;
    const curIngest = ingestRef.current;

    const check = validateStudyClient(curStudy, curBasin, curProbes);
    if (!check.valid) {
      invalidatePendingEvaluation();
      const errEval: TwinStudyEvalState = {
        status: "error",
        result: studyEvalRef.current.result,
        error: check.globalErrors[0] ?? "Paramètres d'étude invalides.",
      };
      studyEvalRef.current = errEval;
      setStudyEval(errEval);
      return;
    }

    const epoch = ++evalEpochRef.current;
    const runningEval: TwinStudyEvalState = {
      ...studyEvalRef.current,
      status: "running",
      error: null,
    };
    studyEvalRef.current = runningEval;
    setStudyEval(runningEval);
    setExportState({ status: "idle", result: null, blocked: null, error: null });

    try {
      const finalResult = await runTwoStepStudyEvaluation(client, curStudy);
      if (evalEpochRef.current !== epoch) return;
      setEngineOnline(true);

      const hm0 = curStudy.seaState.hm0ProtoM!;
      const tp = curStudy.seaState.tpProtoS!;
      // Offshore Hm0 is not a toe value. Use a matching profile, or an explicit toe input.
      const toe = curStudy.seaState.estAuLarge ? currentToe.current : null;
      const toeHm0 = curStudy.seaState.estAuLarge ? toe?.hm0_pied_m : hm0;
      const beta = curBasin.directional === false ? 0 : curStudy.seaState.betaDeg;

      const resistiveProbes = curProbes.filter((p) => p.typeCapteur.kind === "sonde_resistive");

      const sideTasks: Promise<void>[] = [
        client
          .waveSpectrum({
            scale_denominator: curBasin.scaleDenominator,
            water_depth_modele_m: curBasin.waterDepthModeleM,
            basin_length_m: curBasin.lengthM,
            basin_width_m: curBasin.widthM,
            parois: curStudy.seaState.parois,
            hm0_reel_m: hm0,
            tp_reel_s: tp,
            gamma: curStudy.seaState.gamma,
            beta_deg: beta,
            kr: curStudy.seaState.kr,
            nb_composantes: 40,
          })
          .then((res) => {
            if (evalEpochRef.current !== epoch) return;
            setSpectrum(res);
          })
          .catch(() => {}),
      ];

      const probeCheckReq = buildProbeCheckRequest(curStudy, curBasin, curProbes);
      if (probeCheckReq !== null) {
        sideTasks.push(
          client
            .checkBasinProbes(probeCheckReq)
            .then((res) => {
              if (evalEpochRef.current !== epoch) return;
              setProbeCheck(res);
            })
            .catch(() => {}),
        );
      } else {
        setProbeCheck(null);
      }

      if (
        curIngest.status === "ready" &&
        curIngest.parsed &&
        !curIngest.maskedAll &&
        curIngest.parsed.probes.length >= 3 &&
        resistiveProbes.length >= 3
      ) {
        const hasMissingX = curIngest.parsed.probes.some(
          (p, idx) => !(typeof p.x_m === "number" && Number.isFinite(p.x_m)) && resistiveProbes[idx] === undefined,
        );
        if (hasMissingX) {
          if (evalEpochRef.current !== epoch) return;
          setCalibration((prev) => ({
            ...prev,
            status: "error",
            error: "Positions x_m manquantes pour certaines sondes importées.",
          }));
        } else {
          if (evalEpochRef.current !== epoch) return;
          setCalibration((prev) => ({ ...prev, status: "running", error: null }));
          const probeCount = curIngest.parsed.probes.length;
          const probesX = curIngest.parsed.probes.map((p, idx) =>
            typeof p.x_m === "number" && Number.isFinite(p.x_m)
              ? p.x_m
              : resistiveProbes[idx].xBasinM,
          );
          sideTasks.push(
            client
              .calibrate({
                parsed: curIngest.parsed,
                probes_x_m: probesX.slice(0, probeCount),
                water_depth_m: curBasin.waterDepthModeleM,
                target_hs_m: prototypeToModelLength(hm0, curBasin.scaleDenominator),
                target_tp_s: prototypeToModelTime(tp, curBasin.scaleDenominator),
                gamma: curStudy.seaState.gamma,
              })
              .then((calRes) => {
                if (evalEpochRef.current !== epoch) return;
                setCalibration({
                  status: "ready",
                  mansardFunke: calRes.mansard_funke,
                  result: calRes,
                  error: null,
                });
              })
              .catch((calErr) => {
                if (evalEpochRef.current !== epoch) return;
                setCalibration((prev) => ({
                  ...prev,
                  status: "error",
                  error: calErr instanceof Error ? calErr.message : "Erreur de calibration.",
                }));
              }),
          );

          const hasValidSeries =
            curIngest.parsed.dt_s > 0 &&
            curIngest.parsed.probes.every((p) => p.values_m.length >= 16);
          if (hasValidSeries) {
            if (evalEpochRef.current !== epoch) return;
            setSeparateV2((prev) => ({ ...prev, status: "running", error: null }));
            const probesY =
              resistiveProbes.length >= probeCount
                ? resistiveProbes.slice(0, probeCount).map((p) => p.zBasinM)
                : undefined;
            sideTasks.push(
              client
                .separateWavesV2({
                  enclosure: toBasinEnclosureRequestDto(curBasin, curStudy.seaState.parois),
                  probes_x_m: probesX.slice(0, probeCount),
                  ...(probesY ? { probes_y_m: probesY } : {}),
                  x_ouvrage_m: Number(Math.min(curBasin.lengthM - 1.5, curBasin.lengthM * 0.72).toFixed(2)),
                  eta_series: curIngest.parsed.probes.map((p) => p.values_m),
                  dt_s: curIngest.parsed.dt_s,
                  water_depth_m: curBasin.waterDepthModeleM,
                  beta_deg: beta,
                })
                .then((sepRes) => {
                  if (evalEpochRef.current !== epoch) return;
                  setSeparateV2({
                    status: "ready",
                    result: sepRes,
                    error: null,
                  });
                })
                .catch((sepErr) => {
                  if (evalEpochRef.current !== epoch) return;
                  setSeparateV2((prev) => ({
                    ...prev,
                    status: "error",
                    error:
                      sepErr instanceof Error
                        ? sepErr.message
                        : "Erreur de séparation oblique Zelt & Skjelbreia.",
                  }));
                }),
            );
          }
        }
      }

      if (
        curStudy.structure.kind === "talus_enrochement" ||
        curStudy.structure.kind === "talus_blocs_beton"
      ) {
        const s = curStudy.structure;
        const dn = s.kind === "talus_enrochement" ? s.dn50_m : s.dn_m;
        const hasDn = dn !== null && dn !== undefined && Number.isFinite(dn) && dn > 0;
        const hasRc = s.rc_m !== null && s.rc_m !== undefined && Number.isFinite(s.rc_m);
        sideTasks.push(
          client
            .evaluateFroude({
              scale_denominator: curBasin.scaleDenominator,
              basin_length_m: curBasin.lengthM,
              basin_width_m: curBasin.widthM,
              water_depth_modele_m: curBasin.waterDepthModeleM,
              niveau_eau_reel_m: curStudy.seaState.niveauZhM,
              parois: curStudy.seaState.parois,
              hm0_reel_m: hm0,
              tp_reel_s: tp,
              ...(curStudy.seaState.tmMinus10ProtoS !== null
                ? { tm_minus_1_0_reel_s: curStudy.seaState.tmMinus10ProtoS }
                : {}),
              ...(curStudy.seaState.tmProtoS !== null ? { tm_reel_s: curStudy.seaState.tmProtoS } : {}),
              ...(hasDn ? { cube_m: dn, dn50_m: dn } : {}),
              cot_alpha: s.cot_alpha,
              ...(hasRc ? { revanche_m: s.rc_m! } : {}),
              ...(curStudy.qAdmissibleLsM !== null ? { q_admissible_l_s_m: curStudy.qAdmissibleLsM } : {}),
              incidence_deg: beta,
              niveau_surete: curStudy.safetyLevel,
            })
            .then((frRes) => {
              if (evalEpochRef.current !== epoch) return;
              setFroude(frRes);
            })
            .catch(() => {}),
        );

        if (toeHm0 !== undefined && typeof client.evaluateMultilayerStructure === "function") {
          const sectionRequest = ++sectionEpoch.current;
          const nVaguesVal = s.n_vagues;
          const nVagues = typeof nVaguesVal === "number" && nVaguesVal > 0 ? nVaguesVal : 3000;
          const tm10 =
            curStudy.seaState.tmMinus10ProtoS !== null ? curStudy.seaState.tmMinus10ProtoS : tp / 1.1;
          const tmVal = curStudy.seaState.tmProtoS !== null ? curStudy.seaState.tmProtoS : tp / 1.28;
          sideTasks.push(
            client
              .evaluateMultilayerStructure({
                spec: multilayerSpecRef.current,
                predimensionner_filtre_butee: false,
                include_clash_analogues: true,
                sollicitation: {
                  hm0_pied_m: toeHm0,
                  tp_s: tp,
                  tm_minus_1_0_s: tm10,
                  tm_s: tmVal,
                  beta_deg: beta,
                  n_vagues: nVagues,
                  q_admissible_l_s_m: curStudy.qAdmissibleLsM,
                  niveau_surete: curStudy.safetyLevel,
                  echelle_modele_denom: curBasin.scaleDenominator,
                  rho_eau_bassin_kg_m3: 1000.0,
                },
              })
              .then((mlRes) => {
                if (evalEpochRef.current !== epoch || sectionRequest !== sectionEpoch.current) return;
                setMultilayerEval({ status: "ready", result: mlRes, error: null });
              })
              .catch(() => {}),
          );
        }
      }

      if (toeHm0 !== undefined && typeof client.simulateNlsw1d === "function") {
        const nlswRequest = ++nlswEpoch.current;
        const specCur = multilayerSpecRef.current;
        const dPiedRaw = toe?.d_pied_m ?? curStudy.seaState.hPiedProtoM;
        const dPiedNlsw =
          typeof dPiedRaw === "number" && Number.isFinite(dPiedRaw) && dPiedRaw > 0.5
            ? dPiedRaw
            : Math.max(4.0, -specCur.cote_fond_pied_zh_m);

        let cotAlphaNlsw = specCur.cot_alpha_ext;
        let rcNlsw = specCur.revanche_mur_rc_m;
        let gcNlsw = specCur.largeur_crete_gc_m;
        let gfNlsw = 0.47;
        let dnNlsw =
          specCur.carapace.kind === "bloc_beton" ? specCur.carapace.dn_m : specCur.carapace.dn50_m;

        if (curStudy.structure.kind === "caisson_composite") {
          cotAlphaNlsw = 0.15;
          rcNlsw = curStudy.structure.h_c_m;
          gcNlsw = curStudy.structure.largeur_b_m;
          gfNlsw = 1.0;
        } else if (curStudy.structure.kind === "talus_enrochement") {
          cotAlphaNlsw = curStudy.structure.cot_alpha;
          if (typeof curStudy.structure.rc_m === "number" && Number.isFinite(curStudy.structure.rc_m)) {
            rcNlsw = curStudy.structure.rc_m;
          }
          if (typeof curStudy.structure.dn50_m === "number" && Number.isFinite(curStudy.structure.dn50_m)) {
            dnNlsw = curStudy.structure.dn50_m;
          }
          gfNlsw = 0.4;
        } else if (curStudy.structure.kind === "talus_blocs_beton") {
          cotAlphaNlsw = curStudy.structure.cot_alpha;
          if (typeof curStudy.structure.rc_m === "number" && Number.isFinite(curStudy.structure.rc_m)) {
            rcNlsw = curStudy.structure.rc_m;
          }
          if (typeof curStudy.structure.dn_m === "number" && Number.isFinite(curStudy.structure.dn_m)) {
            dnNlsw = curStudy.structure.dn_m;
          }
        }

        const penteTan =
          curStudy.seaState.cotPenteFond !== null && curStudy.seaState.cotPenteFond > 0
            ? 1 / curStudy.seaState.cotPenteFond
            : 0.015;

        setNlswEval((prev) => ({ ...prev, status: "running", error: null }));
        void client
          .simulateNlsw1d({
            profondeur_pied_m: dPiedNlsw,
            niveau_zh_m: curStudy.seaState.niveauZhM,
            pente_avant_plage_tan: penteTan,
            cot_alpha_ouvrage: Math.max(0.08, cotAlphaNlsw),
            revanche_rc_m: Math.max(0.2, rcNlsw),
            largeur_crete_m: Math.max(1.5, gcNlsw),
            hm0_m: toeHm0,
            tp_s: tp,
            gamma_jonswap: curStudy.seaState.gamma,
            gamma_f_rugosite: gfNlsw,
            dn50_carapace_m: Math.max(0.2, dnNlsw),
            regime: "jonswap",
            duree_en_tp: 18,
            n_cells: 210,
            n_frames: 72,
          })
          .then((nlswRes) => {
            if (evalEpochRef.current !== epoch || nlswRequest !== nlswEpoch.current) return;
            setNlswEval({ status: "ready", result: nlswRes, error: null });
            setNlswFrameIndexState(0);
            setNlswPlaying(true);
          })
          .catch(() => {
            if (evalEpochRef.current !== epoch || nlswRequest !== nlswEpoch.current) return;
            setNlswEval((prev) => (prev.status === "running" ? { ...prev, status: "idle" } : prev));
          });
      }

      await Promise.allSettled(sideTasks);
      if (evalEpochRef.current !== epoch) return;
      const nextEval: TwinStudyEvalState = { status: "ready", result: finalResult, error: null };
      studyEvalRef.current = nextEval;
      setStudyEval(nextEval);
      setStudyStaleSync(false);
    } catch (err) {
      if (evalEpochRef.current !== epoch) return;
      let msg: string;
      if (err instanceof LemEngineError) {
        msg =
          err.status > 0
            ? `Erreur moteur lem-engine (HTTP ${err.status}) : ${err.message}`
            : `Moteur lem-engine indisponible : ${err.message}`;
      } else {
        msg =
          err instanceof Error
            ? `Erreur moteur lem-engine : ${err.message}`
            : "Moteur lem-engine indisponible.";
      }
      const errEval: TwinStudyEvalState = {
        status: "error",
        result: null,
        error: msg,
      };
      studyEvalRef.current = errEval;
      setStudyEval(errEval);
    }
  }, [client, invalidatePendingEvaluation, setStudyStaleSync]);

  const exportStudy = useCallback(
    async (format: ExportFormatDto, allowNonVerifieDraft = false): Promise<StudyExportResponse | null> => {
      const evaluation = studyEvalRef.current;
      const mode = sceneViewRef.current;
      const policy = studyExportPolicy(mode, evaluation, studyStaleRef.current, blockedEvaluation.current === evaluation);
      if (exportInFlight.current || !(allowNonVerifieDraft ? policy.draft : policy.final)) return null;
      const activeDraftErrors = Object.values(draftErrorsRef.current);
      if (activeDraftErrors.length > 0) {
        setExportState({
          status: "error",
          result: null,
          blocked: null,
          error: activeDraftErrors[0],
        });
        return null;
      }

      const curStudy = studyRef.current;
      const curBasin = basinRef.current;
      const curProbes = probesRef.current;
      const check = validateStudyClient(curStudy, curBasin, curProbes);
      if (!check.valid) {
        setExportState({
          status: "error",
          result: null,
          blocked: null,
          error: check.globalErrors[0] ?? "Paramètres d'étude invalides pour l'export.",
        });
        return null;
      }

      const unchanged = () => evaluation === studyEvalRef.current && !studyStaleRef.current &&
        sceneViewRef.current === mode && studyRef.current === curStudy && basinRef.current === curBasin &&
        probesRef.current === curProbes && !Object.keys(draftErrorsRef.current).length;
      exportInFlight.current = true;
      setExportState((prev) => ({ ...prev, status: "running", error: null }));

      try {
        const currentEval = studyEvalRef.current.result;
        const propagation =
          !studyStaleRef.current && curStudy.seaState.estAuLarge && currentEval?.propagation
            ? currentEval.propagation
            : null;
        const evalReq = buildStudyEvaluateRequest(curStudy, true, propagation);
        const resp = await client.exportStudyV2({
          titre: `Coupe 2DV | ${curStudy.titre.trim() || "Étude LEM Studio"}`,
          horodatage: new Date().toISOString(),
          evaluation: evalReq,
          format,
          allow_non_verifie_draft: allowNonVerifieDraft,
        });
        if (!unchanged()) return null;
        if (resp.format !== format || resp.evaluation?.id !== evalReq.id ||
            resp.est_brouillon_nv !== allowNonVerifieDraft ||
            (allowNonVerifieDraft ? !resp.bloque_par_r04 :
              resp.bloque_par_r04 || !resp.est_presentable || !resp.evaluation.est_presentable ||
              resp.entrees_non_verifiees.length > 0 || resp.evaluation.entrees_non_verifiees.length > 0 ||
              resp.evaluation.clash?.envelope === "out_of_domain")) {
          throw new Error("Le document retourné ne correspond pas à la coupe ou au statut demandé.");
        }
        setEngineOnline(true);
        const writer = bridge?.onWriteExportFile ?? writeExportFile;
        const saved = await writer(resp.nom_fichier, resp.contenu_texte, format);
        if (!unchanged() || !saved.saved) return null;
        setExportState({
          status: "ready",
          result: resp,
          blocked: null,
          error: null,
        });
        return resp;
      } catch (err) {
        if (!unchanged()) return null;
        if (isR04BlockedError(err)) {
          blockedEvaluation.current = evaluation;
          setEngineOnline(true);
          setExportState({
            status: "blocked",
            result: null,
            blocked: err.details,
            error: err.details.message || "Export bloqué par verrou R-04 (403 r04_blocked).",
          });
          return null;
        }
        const msg =
          err instanceof LemEngineError && err.status > 0
            ? `Erreur export lem-engine (HTTP ${err.status}) : ${err.message}`
            : err instanceof Error
              ? `Erreur export : ${err.message}`
              : "Erreur d'export lem-engine indisponible.";
        setExportState({
          status: "error",
          result: null,
          blocked: null,
          error: msg,
        });
        return null;
      } finally {
        exportInFlight.current = false;
        setExportState((prev) => prev.status === "running"
          ? { status: "idle", result: null, blocked: null, error: null } : prev);
      }
    },
    [client, bridge],
  );

  const openEkinoxWindow = useCallback(() => {
    if (bridge?.onOpenEkinoxWindow) {
      void bridge.onOpenEkinoxWindow();
      return;
    }
    openEkinoxBrowserPopup();
  }, [bridge]);

  const setWorkbenchStep = useCallback((step: WorkbenchStep, openInspector = true) => {
    setWorkbenchStepState(step);
    const zone: InspectZone =
      step === "metocean" || step === "bathymetry"
        ? "wave"
        : step === "basin"
          ? "probes"
          : "struct";
    setActiveZone(zone);
    if (openInspector) {
      setInspectorOpen(true);
    }
  }, []);

  const updateStudyConfig = useCallback(
    (patch: Partial<Pick<TwinStudyConfig, "qAdmissibleLsM" | "sfCaissonMin" | "dureeAffouillementS" | "safetyLevel">>) => {
      invalidatePendingEvaluation();
      const nextStudy: TwinStudyConfig = { ...studyRef.current, ...patch };
      studyRef.current = nextStudy;
      setStudy(nextStudy);
      setExportState({ status: "idle", result: null, blocked: null, error: null });
      setStudyStaleSync(true);
    },
    [invalidatePendingEvaluation, setStudyStaleSync],
  );

  const runMetoceanAnalysis = useCallback(
    async (req: MetoceanAnalyzeRequest): Promise<MetoceanAnalyzeResponse | null> => {
      setMetocean({ status: "running", result: null, error: null });
      try {
        const res = await client.analyzeMetocean(req);
        setEngineOnline(true);
        setMetocean({ status: "ready", result: res, error: null });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Erreur d'analyse métocéanique.";
        setMetocean({ status: "error", result: null, error: msg });
        return null;
      }
    },
    [client],
  );

  const injectMetoceanStorm = useCallback(
    (storm: CasTempeteImporteDto) => {
      resetPropagation();
      const prev = studyRef.current;
      const nextSea: TwinSeaStateV2Config = {
        ...prev.seaState,
        hm0ProtoM: storm.hm0_m,
        tpProtoS: storm.tp_s,
        tmMinus10ProtoS: storm.tm_minus_1_0_s ?? storm.tp_s / 1.1,
        tmProtoS: storm.tm_s ?? storm.tp_s / 1.28,
        hm0Ic95: storm.ic95_m,
        niveauZhM: storm.niveau_zh_m,
        estAuLarge: true,
        provenanceHoule: storm.provenance.niveau,
        sourceHoule: `${storm.code} · ${storm.provenance.source}`,
      };
      const nextStudy: TwinStudyConfig = {
        ...prev,
        titre: `Étude LEM — ${storm.code} (Hm0=${storm.hm0_m.toFixed(2)} m, Tp=${storm.tp_s.toFixed(1)} s)`,
        seaState: nextSea,
      };
      studyRef.current = nextStudy;
      setStudy(nextStudy);
      if (storm.direction_deg !== null && Number.isFinite(storm.direction_deg)) {
        azimutHouleRef.current = storm.direction_deg;
        setAzimutHouleDeg(storm.direction_deg);
      }
      setMultilayerSpec((m) => {
        const updated = { ...m, niveau_eau_zh_m: storm.niveau_zh_m };
        multilayerSpecRef.current = updated;
        return updated;
      });
      setSpectrum(null);
      setFroude(null);
    },
    [resetPropagation],
  );

  const setBathymetryPoints = useCallback((points: readonly BathymetryPointDto[]) => {
    resetPropagation();
    bathymetryPointsRef.current = points;
    setBathymetryPointsState(points);
  }, [resetPropagation]);

  const setOrientationAngles = useCallback((azHoule: number, azNormale: number) => {
    resetPropagation();
    azimutHouleRef.current = azHoule;
    azimutNormaleRef.current = azNormale;
    setAzimutHouleDeg(azHoule);
    setAzimutNormaleOuvrageDeg(azNormale);
  }, [resetPropagation]);

  const runBathymetryPropagation = useCallback(
    async (applyToStudy = true): Promise<BathymetryPropagateResponse | null> => {
      resetPropagation();
      const revision = bathyEpoch.current;
      const sea = studyRef.current.seaState;
      const hm0 = sea.hm0ProtoM;
      const tp = sea.tpProtoS;
      if (!sea.estAuLarge || hm0 === null || tp === null || !(hm0 > 0) || !(tp > 0)) {
        setBathymetryEval({
          status: "error",
          result: null,
          error: "Renseignez Hm0 et Tp au large à l'étape 1 avant de propager sur la bathymétrie.",
        });
        return null;
      }
      setBathymetryEval({ status: "running", result: null, error: null });
      try {
        const res = await client.propagateBathymetry({
          hm0_large_m: hm0,
          tp_s: tp,
          tm_minus_1_0_s: sea.tmMinus10ProtoS,
          azimut_houle_deg: azimutHouleRef.current,
          azimut_normale_ouvrage_deg: azimutNormaleRef.current,
          niveau_zh_m: sea.niveauZhM,
          k_diffraction: sea.kDiffraction,
          points: [...bathymetryPointsRef.current],
        });
        if (revision !== bathyEpoch.current) return null;
        if (!Number.isFinite(res.hm0_pied_m) || res.hm0_pied_m <= 0 ||
            !Number.isFinite(res.d_pied_m) || res.d_pied_m <= 0) {
          throw new Error("Propagation invalide : hauteur ou profondeur au pied indisponible.");
        }
        setEngineOnline(true);
        setBathymetryEval({ status: "ready", result: res, error: null });
        if (applyToStudy) {
          invalidatePendingEvaluation();
          ++sectionEpoch.current;
          ++nlswEpoch.current;
          currentToe.current = res;
          const pts = bathymetryPointsRef.current;
          const zPied = pts.length > 0 ? pts[pts.length - 1].z_fond_zh_m : -13.0;
          const nextBeta = basinRef.current.directional === false ? 0 : res.beta_pied_deg;
          const nextStudy: TwinStudyConfig = {
            ...studyRef.current,
            seaState: {
              ...studyRef.current.seaState,
              hLargeProtoM: res.d_large_m,
              hPiedProtoM: res.d_pied_m,
              betaDeg: nextBeta,
              cotPenteFond: res.pente_locale_pied_tan > 1e-4 ? 1 / res.pente_locale_pied_tan : 50,
            },
          };
          studyRef.current = nextStudy;
          setStudy(nextStudy);
          setMultilayerSpec((m) => {
            const updated = { ...m, cote_fond_pied_zh_m: zPied, niveau_eau_zh_m: sea.niveauZhM };
            multilayerSpecRef.current = updated;
            return updated;
          });
          setStudyStaleSync(true);
        }
        return res;
      } catch (err) {
        if (revision !== bathyEpoch.current) return null;
        const msg = err instanceof Error ? err.message : "Erreur de propagation bathymétrique 1D.";
        setBathymetryEval({ status: "error", result: null, error: msg });
        return null;
      }
    },
    [client, resetPropagation, invalidatePendingEvaluation, setStudyStaleSync],
  );

  const updateMultilayerSpec = useCallback(
    (patch: Partial<SpecCoupeDigueMulticoucheDto>) => {
      const next: SpecCoupeDigueMulticoucheDto = { ...multilayerSpecRef.current, ...patch };
      multilayerSpecRef.current = next;
      setMultilayerSpec(next);
      // Keep core study structure synchronized so 3D view & standard evaluation match
      const curStruct = studyRef.current.structure;
      if (curStruct.kind === "talus_blocs_beton" && next.carapace.kind === "bloc_beton") {
        updateStructure({
          cot_alpha: next.cot_alpha_ext,
          dn_m: next.carapace.dn_m,
          rho_beton: next.carapace.rho_beton_kg_m3,
          bloc: next.carapace.bloc,
          zone: next.carapace.zone,
          nod_admissible: next.carapace.nod_admissible,
          rc_m: next.revanche_mur_rc_m,
          revetement_eurotop: next.carapace.revetement_eurotop,
        });
      } else if (curStruct.kind === "talus_enrochement" && next.carapace.kind === "enrochement") {
        const delta = next.carapace.rho_roche_kg_m3 / Math.max(900, next.rho_eau_mer_kg_m3) - 1;
        updateStructure({
          cot_alpha: next.cot_alpha_ext,
          dn50_m: next.carapace.dn50_m,
          delta,
          permeabilite: next.carapace.permeabilite_p,
          sd_admissible: next.carapace.sd_admissible,
          rc_m: next.revanche_mur_rc_m,
        });
      }
    },
    [updateStructure],
  );

  const evaluateMultilayer = useCallback(
    async (predimensionnerFiltreButee = false): Promise<MultilayerStructureResponse | null> => {
      const sea = studyRef.current.seaState;
      const request = ++sectionEpoch.current;
      const toe = sea.estAuLarge ? currentToe.current : null;
      const hm0Pied = sea.estAuLarge ? toe?.hm0_pied_m ?? null : sea.hm0ProtoM;
      const tp = sea.tpProtoS;
      if (hm0Pied === null || tp === null || !(hm0Pied > 0) || !(tp > 0)) {
        setMultilayerEval({
          status: "error",
          result: null,
          error: sea.estAuLarge ? "Propager la houle au pied pour cette étude." : "Hm0 et Tp requis au pied.",
        });
        return null;
      }
      setMultilayerEval((prev) => ({ ...prev, status: "running", error: null }));
      try {
        const nVaguesVal =
          studyRef.current.structure.kind === "talus_blocs_beton" ||
          studyRef.current.structure.kind === "talus_enrochement"
            ? studyRef.current.structure.n_vagues
            : null;
        const nVagues = typeof nVaguesVal === "number" && nVaguesVal > 0 ? nVaguesVal : 3000;
        const res = await client.evaluateMultilayerStructure({
          spec: multilayerSpecRef.current,
          predimensionner_filtre_butee: predimensionnerFiltreButee,
          include_clash_analogues: true,
          sollicitation: {
            hm0_pied_m: hm0Pied,
            tp_s: tp,
            tm_minus_1_0_s: sea.tmMinus10ProtoS ?? tp / 1.1,
            tm_s: sea.tmProtoS ?? tp / 1.28,
            beta_deg: sea.betaDeg,
            n_vagues: nVagues,
            q_admissible_l_s_m: studyRef.current.qAdmissibleLsM,
            niveau_surete: studyRef.current.safetyLevel,
            echelle_modele_denom: basinRef.current.scaleDenominator,
            rho_eau_bassin_kg_m3: 1000.0,
          },
        });
        if (request !== sectionEpoch.current) return null;
        setEngineOnline(true);
        if (predimensionnerFiltreButee) {
          multilayerSpecRef.current = res.spec_effective;
          setMultilayerSpec(res.spec_effective);
        }
        setMultilayerEval({ status: "ready", result: res, error: null });
        return res;
      } catch (err) {
        if (request !== sectionEpoch.current) return null;
        const msg = err instanceof Error ? err.message : "Erreur d'évaluation coupe multicouche.";
        setMultilayerEval({ status: "error", result: null, error: msg });
        return null;
      }
    },
    [client],
  );

  const runNlswSimulation = useCallback(
    async (opts?: {
      regime?: "jonswap" | "reguliere";
      dureeEnTp?: number;
      nCells?: number;
    }): Promise<SolverNlsw1dResponse | null> => {
      const cur = studyRef.current;
      const sea = cur.seaState;
      const request = ++nlswEpoch.current;
      const toe = sea.estAuLarge ? currentToe.current : null;
      const hm0Pied = sea.estAuLarge ? toe?.hm0_pied_m ?? null : sea.hm0ProtoM;
      const tp = sea.tpProtoS;
      const dPied = toe?.d_pied_m ?? sea.hPiedProtoM ?? basinRef.current.waterDepthModeleM * basinRef.current.scaleDenominator;
      if (hm0Pied === null || tp === null || !(hm0Pied > 0) || !(tp > 0)) {
        setNlswEval({ status: "error", result: null, error:
          sea.estAuLarge ? "Propager la houle au pied avant le calcul NLSW." : "Hm0 et Tp requis au pied." });
        return null;
      }

      const spec = multilayerSpecRef.current;
      let cotAlpha = spec.cot_alpha_ext;
      let rcM = spec.revanche_mur_rc_m;
      let gcM = spec.largeur_crete_gc_m;
      let gammaF =
        multilayerEval.result && Number.isFinite(multilayerEval.result.evaluation.gamma_f)
          ? multilayerEval.result.evaluation.gamma_f
          : 0.5;
      let dn50 = spec.carapace.kind === "bloc_beton" ? spec.carapace.dn_m : spec.carapace.dn50_m;

      if (cur.structure.kind === "caisson_composite") {
        cotAlpha = 0.15;
        rcM = cur.structure.h_c_m;
        gcM = cur.structure.largeur_b_m;
        gammaF = 1.0;
      } else if (cur.structure.kind === "talus_enrochement") {
        cotAlpha = cur.structure.cot_alpha;
        rcM = cur.structure.rc_m !== null && cur.structure.rc_m !== undefined ? cur.structure.rc_m : spec.revanche_mur_rc_m;
        dn50 = typeof cur.structure.dn50_m === "number" ? cur.structure.dn50_m : dn50;
      } else if (cur.structure.kind === "talus_blocs_beton") {
        cotAlpha = cur.structure.cot_alpha;
        rcM = cur.structure.rc_m !== null && cur.structure.rc_m !== undefined ? cur.structure.rc_m : spec.revanche_mur_rc_m;
        dn50 = typeof cur.structure.dn_m === "number" ? cur.structure.dn_m : dn50;
      }

      const reqDureeEnTp = typeof opts?.dureeEnTp === "number" ? opts.dureeEnTp : 18;
      const reqNCells = typeof opts?.nCells === "number" ? opts.nCells : 220;

      setNlswEval((prev) => ({ ...prev, status: "running", error: null }));
      try {
        const res = await client.simulateNlsw1d({
          profondeur_pied_m: dPied,
          niveau_zh_m: sea.niveauZhM,
          pente_avant_plage_tan:
            sea.cotPenteFond !== null && sea.cotPenteFond > 0 ? 1 / sea.cotPenteFond : 0.015,
          cot_alpha_ouvrage: cotAlpha,
          revanche_rc_m: rcM,
          largeur_crete_m: gcM,
          hm0_m: hm0Pied,
          tp_s: tp,
          gamma_jonswap: sea.gamma,
          gamma_f_rugosite: gammaF,
          dn50_carapace_m: dn50,
          regime: opts?.regime ?? "jonswap",
          duree_en_tp: reqDureeEnTp,
          n_cells: reqNCells,
          n_frames: 80,
        });
        if (request !== nlswEpoch.current) return null;
        setEngineOnline(true);
        setNlswEval({ status: "ready", result: res, error: null });
        setNlswFrameIndexState(0);
        setNlswPlaying(true);
        return res;
      } catch (err) {
        if (request !== nlswEpoch.current) return null;
        const msg = err instanceof Error ? err.message : "Erreur du solveur numérique NLSW 1D.";
        setNlswEval({ status: "error", result: null, error: msg });
        return null;
      }
    },
    [client, multilayerEval.result],
  );

  const setNlswFrameIndex = useCallback((index: number) => {
    setNlswFrameIndexState(Math.max(0, Math.floor(index)));
  }, []);

  const updateLabMeasurements = useCallback((patch: Partial<LabMeasurementsState>) => {
    setLabMeasurements((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleAutoSyncPhysics = useCallback(() => {
    setAutoSyncPhysics((prev) => !prev);
  }, []);

  const toggleTelemetryDock = useCallback(() => {
    setTelemetryDockOpen((prev) => !prev);
  }, []);

  const applyReinforcementDesign = useCallback(async () => {
    const curStudy = studyRef.current;
    const curSpec = multilayerSpecRef.current;
    const diag = computeFlumeDiagnostics({
      structure: curStudy.structure,
      multilayerSpec: curSpec,
      hm0M: curStudy.seaState.hm0ProtoM,
      tpS: curStudy.seaState.tpProtoS,
      betaDeg: curStudy.seaState.betaDeg,
      gamma: curStudy.seaState.gamma,
      depthPiedM: curStudy.seaState.hPiedProtoM,
      niveauZhM: curStudy.seaState.niveauZhM,
      qAdmissibleLsM: curStudy.qAdmissibleLsM,
      sfCaissonMin: curStudy.sfCaissonMin,
      diagnosticMode: "heatmap",
      studyEval: studyEvalRef.current.result,
      multilayerEval: multilayerEval.result,
      nlswEval: nlswEval.result,
    });
    const reinforced = computeReinforcementDesign(curStudy.structure, curSpec, diag);
    invalidatePendingEvaluation();
    const nextStudy: TwinStudyConfig = {
      ...curStudy,
      structure: reinforced.nextStructure,
    };
    studyRef.current = nextStudy;
    setStudy(nextStudy);
    multilayerSpecRef.current = reinforced.nextMultilayer;
    setMultilayerSpec(reinforced.nextMultilayer);
    setStudyStaleSync(true);
    await evaluateStudy();
  }, [evaluateStudy, invalidatePendingEvaluation, multilayerEval.result, nlswEval.result, setStudyStaleSync]);

  // Live Digital Twin reactive synchronization when connected to the real lem-engine server
  useEffect(() => {
    if (sceneViewMode === "port_1_1" || !liveCatalogConnected || !autoSyncPhysics) return;
    if (studyEval.status === "running" || studyEval.status === "error") return;
    if (!validation.valid || Object.keys(draftErrors).length > 0) return;
    const needsEval = studyEval.status === "idle" && studyEval.result === null;
    if (!needsEval && !studyStale) return;
    const timer = window.setTimeout(() => {
      void evaluateStudy();
    }, needsEval ? 40 : 380);
    return () => window.clearTimeout(timer);
  }, [
    sceneViewMode,
    liveCatalogConnected,
    autoSyncPhysics,
    studyStale,
    studyEval.status,
    studyEval.result,
    validation.valid,
    draftErrors,
    study,
    basin,
    probes,
    multilayerSpec,
    evaluateStudy,
  ]);

  const [portTwinConfig, setPortTwinConfig] = useState<PortTwinConfig1_1>(() => ({
    ...DEFAULT_PORT_TWIN_CONFIG_1_1,
    siteName: initialDefaults.study.titre,
    hm0LargeM: initialDefaults.study.seaState.hm0ProtoM,
    tpS: initialDefaults.study.seaState.tpProtoS,
    niveauZhM: initialDefaults.study.seaState.niveauZhM,
  }));
  const [portEngineEval, setPortEngineEval] = useState<PortTwinEvaluation1_1 | null>(null);
  const [portSelectedEntity, setPortSelectedEntity] = useState<PortSelectedEntityId>(() =>
    initialActiveZone === "wave" ? "ocean" : "quai_nord",
  );
  const [portHoveredEntity, setPortHoveredEntity] = useState<PortSelectedEntityId | null>(null);
  const [portCurvesOpen, setPortCurvesOpen] = useState<boolean>(false);
  const [sbgPortPose, setSbgPortPose] = useState<SbgSixDofPose | null>(null);
  const [sbgPortConnected, setSbgPortConnected] = useState<boolean>(false);
  const [sbgPortSessions, setSbgPortSessions] = useState<readonly SessionMetadata[]>([]);
  const [sbgActiveSessionId, setSbgActiveSessionId] = useState<string | null>(null);
  const [sbgReplayActive, setSbgReplayActive] = useState<boolean>(false);
  const [sbgRollHistoryDeg, setSbgRollHistoryDeg] = useState<readonly number[]>([]);
  const sbgRealtimeRef = useRef<RealtimeClient | null>(null);
  const requestedReplay = useRef<string | null>(null);
  const confirmedReplay = useRef<string | null>(null);
  const lastRollTimestamp = useRef<number | undefined>(undefined);

  // V3.2 Modular Multi-Structure 2DH Spatial Domain State
  // Seul le premier choix diffère le calcul. Rouvrir le menu préserve la session active.
  const [launcherState, setProjectLauncherOpen] = useState<boolean | "startup">(initialLauncherOpen ? "startup" : false);
  const projectLauncherOpen = launcherState !== false;
  const awaitingFirstProject = launcherState === "startup";
  const [spatialProject, setSpatialProject] = useState<SpatialDomainProjectConfig>(() =>
    buildPresetSpatialProject("port_maritime"),
  );
  const spatialProjectRef = useRef<SpatialDomainProjectConfig>(spatialProject);
  spatialProjectRef.current = spatialProject;

  const [spatialEngineResult, setSpatialEngineResult] = useState<Domain2DBinaryResult | null>(null);
  const [spatialSolverStatus, setSpatialSolverStatus] = useState<"idle" | "running" | "ready" | "error">("idle");
  const [spatialSolverError, setSpatialSolverError] = useState<string | null>(null);
  const spatialAbortRef = useRef<AbortController | null>(null);
  const isDraggingGizmoRef = useRef<boolean>(false);
  const lastDispatchedDomainSigRef = useRef<string>("");

  const [spatialSelectedTarget, setSpatialSelectedTarget] = useState<SpatialSelectedTarget>(() => ({
    kind: "ouvrage",
    id: "quai-nord-p1",
  }));
  const [spatialHoveredTarget, setSpatialHoveredTarget] = useState<SpatialSelectedTarget | null>(null);
  const [dragReadout, setDragReadout] = useState<DragDepthReadout | null>(null);
  const [spatialWaveGauges, setSpatialWaveGauges] = useState<readonly SpatialWaveGaugeItem[]>(() =>
    buildDefaultWaveGauges("port_maritime"),
  );
  const spatialWaveGaugesRef = useRef<readonly SpatialWaveGaugeItem[]>(spatialWaveGauges);
  spatialWaveGaugesRef.current = spatialWaveGauges;
  const gaugeSeqRef = useRef<number>(3);
  const [gaugePlacementArmed, setGaugePlacementArmed] = useState<boolean>(false);
  const [celerisLiveStreaming, setCelerisLiveStreaming] = useState<boolean>(false);
  const [spatialGaugeHistory, setSpatialGaugeHistory] = useState<
    Readonly<Record<number, readonly number[]>>
  >({});
  const celerisSessionIdRef = useRef("");
  const domainSig = useMemo(() => domainKey(spatialProject, spatialWaveGauges), [spatialProject, spatialWaveGauges]);
  const dragging = isDraggingGizmoRef.current;
  const hasCurrentDomain = sceneViewMode === "port_1_1" && domainSig === lastDispatchedDomainSigRef.current;
  const ouvrageSeqRef = useRef<number>(10);

  // V4 M5 Closure State: Layer 3 Seiche (`Q19`), 20-Probe Flatbed Benchmark (`Q06`), OpenFOAM (`T7`) & GLB
  const [seicheLayerActive, setSeicheLayerActive] = useState<boolean>(false);
  const [flatbedBenchmark, setFlatbedBenchmark] = useState<
    SpatialStudioV4OverlayState["flatbedBenchmark"]
  >(FALLBACK_V4_OVERLAY_STATE.flatbedBenchmark);
  const flatbedActiveRef = useRef<boolean>(false);
  flatbedActiveRef.current = flatbedBenchmark.active;
  const savedProjectBeforeBenchRef = useRef<SpatialDomainProjectConfig | null>(null);
  const savedGaugesBeforeBenchRef = useRef<readonly SpatialWaveGaugeItem[] | null>(null);
  const flatbedAbortRef = useRef<AbortController | null>(null);

  const [olaFlowExport, setOlaFlowExport] = useState<SpatialStudioV4OverlayState["olaFlowExport"]>(
    FALLBACK_V4_OVERLAY_STATE.olaFlowExport,
  );
  const [glbExportStatus, setGlbExportStatus] = useState<"idle" | "running" | "ready" | "error">(
    "idle",
  );

  const appendGaugeMeasurements = useCallback((res: Domain2DBinaryResult) => {
    const mesures = res.header.mesures_jauges;
    if (!mesures || mesures.length === 0) return;
    setSpatialGaugeHistory((prev) => {
      const next: Record<number, readonly number[]> = { ...prev };
      for (const m of mesures) {
        const existing = next[m.id] ? next[m.id] : [];
        next[m.id] = [...existing.slice(-71), Number(m.eta_zh_m.toFixed(3))];
      }
      return next;
    });
  }, []);

  const fastSpatialPreview = useMemo(
    () => buildFastPreviewDomain2D(spatialProject),
    [spatialProject],
  );

  const spatialSolver = useMemo<AsyncResultState<Domain2DBinaryResult>>(
    () => ({
      status: hasCurrentDomain ? spatialSolverStatus : "idle",
      result: hasCurrentDomain && spatialEngineResult ? spatialEngineResult : fastSpatialPreview,
      error: hasCurrentDomain ? spatialSolverError : null,
    }),
    [hasCurrentDomain, spatialSolverStatus, spatialEngineResult, fastSpatialPreview, spatialSolverError],
  );

  const runSpatialDomain2DSolver = useCallback(
    async (fastInteractive = false): Promise<Domain2DBinaryResult | null> => {
      spatialAbortRef.current?.abort();
      const controller = new AbortController();
      spatialAbortRef.current = controller;

      const sessionId = crypto.randomUUID?.() ?? `init-${Date.now()}`;
      celerisSessionIdRef.current = "";

      const curProj = spatialProjectRef.current;
      const curGauges = spatialWaveGaugesRef.current;
      const sig = domainKey(curProj, curGauges);
      lastDispatchedDomainSigRef.current = sig;
      const obsolete = () => controller.signal.aborted || sceneViewRef.current !== "port_1_1" ||
        flatbedActiveRef.current || sig !== domainKey(spatialProjectRef.current, spatialWaveGaugesRef.current);
      setSpatialEngineResult(null);
      setSpatialGaugeHistory({});
      setSpatialSolverStatus("running");
      setSpatialSolverError(null);
      const deadline = setTimeout(() => {
        if (obsolete()) return;
        controller.abort();
        setSpatialSolverStatus("error");
        setSpatialSolverError("Délai du moteur dépassé (30 s).");
        setCelerisLiveStreaming(false);
      }, 30_000);
      controller.signal.addEventListener("abort", () => clearTimeout(deadline), { once: true });

      try {
        const req = toDomain2DSimulateRequest(curProj, {
          fastInteractive,
          celerisSessionId: sessionId,
          celerisStepOnly: false,
          jauges: curGauges.map((g) => ({ id: g.id, x_m: g.xM, z_m: g.zM })),
        });
        const revision = curProj.archive?.signature === inputSignature(curProj, curGauges)
          ? curProj.archive.revision : undefined;
        const res = await client.simulateDomain2DBinary(revision ?? req, controller.signal);
        if (obsolete()) {
          console.info("[LEM] Réponse 2D périmée ignorée", sessionId);
          return null;
        }
        if (!sameRevision(revision, res.header.revision)) {
          throw new LemEngineError("Révision du calcul incohérente.", 409, "spatial-studies/replay");
        }
        if ((curProj.terrain && !res.is_lem3_celeris) ||
            !sameTerrain(res.header.terrain, curProj.terrain?.reference)) {
          setSpatialSolverStatus("error");
          setSpatialSolverError("Le moteur n’a pas confirmé le levé du site.");
          setCelerisLiveStreaming(false);
          return null;
        }
        celerisSessionIdRef.current = res.header.celeris_session_id ?? "";
        setSpatialEngineResult(res);
        appendGaugeMeasurements(res);
        setSpatialSolverStatus("ready");
        setEngineOnline(true);
        return res;
      } catch (err) {
        if (obsolete()) return null;
        setSpatialSolverStatus("error");
        setSpatialSolverError(domainFailure(err));
        setCelerisLiveStreaming(false);
        if (!(err instanceof LemEngineError) || !err.status) setEngineOnline(false);
        return null;
      } finally {
        clearTimeout(deadline);
      }
    },
    [client, appendGaugeMeasurements],
  );

  // Real-time incremental Celeris `LEM3` wave & Cummins 6-DOF streaming loop (sequential, zero request pile-up)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (
      !engineOnline ||
      !celerisLiveStreaming ||
      paused ||
      !hasCurrentDomain || spatialSolverStatus !== "ready" ||
      !spatialEngineResult ||
      !spatialEngineResult.is_lem3_celeris ||
      typeof client.stepCelerisDomain2DBinary !== "function"
    ) {
      return;
    }

    let cancelled = false;
    const stepAbort = new AbortController();
    const activeSessionId = celerisSessionIdRef.current;
    const obsolete = () => cancelled || celerisSessionIdRef.current !== activeSessionId ||
      sceneViewRef.current !== "port_1_1" || domainSig !== domainKey(spatialProjectRef.current, spatialWaveGaugesRef.current);
    const failStep = (message: string) => {
      if (obsolete()) return;
      cancelled = true;
      stepAbort.abort();
      setSpatialEngineResult(null);
      setSpatialGaugeHistory({});
      setCelerisLiveStreaming(false);
      setSpatialSolverStatus("error");
      setSpatialSolverError(message);
    };
    const deadline = window.setTimeout(() => failStep("Délai de la trame dépassé (30 s)."), 30_550);
    const timer = window.setTimeout(() => {
      if (cancelled || isDraggingGizmoRef.current) return;
      const { celeris_frame: frame, temps_final_s: timeS } = spatialEngineResult.header;
      if (!activeSessionId || frame === undefined) {
        failStep("Moteur sans suivi de trame. Mettre à jour lem-engine.");
        return;
      }
      void client
        .stepCelerisDomain2DBinary(
          {
            sessionId: activeSessionId,
            revision: spatialEngineResult.header.revision,
            frame,
            timeS,
            substeps: 5,
          },
          stepAbort.signal,
        )
        .then((nextFrame) => {
          if (!obsolete()) {
            const h = nextFrame.header;
            if (!nextFrame.is_lem3_celeris || h.celeris_session_id !== activeSessionId ||
                !sameRevision(h.revision, spatialEngineResult.header.revision) ||
                !sameTerrain(h.terrain, spatialEngineResult.header.terrain) ||
                h.celeris_frame !== frame + 1 || !(h.temps_final_s > timeS)) {
              failStep("Trame Celeris incohérente. Relancer la simulation.");
              return;
            }
            setSpatialEngineResult(nextFrame);
            appendGaugeMeasurements(nextFrame);
          }
        })
        .catch((error) => failStep(domainFailure(error)))
        .finally(() => window.clearTimeout(deadline));
    }, 550);

    return () => {
      cancelled = true;
      stepAbort.abort();
      window.clearTimeout(timer);
      window.clearTimeout(deadline);
    };
  }, [
    engineOnline,
    celerisLiveStreaming,
    paused,
    domainSig,
    hasCurrentDomain,
    spatialSolverStatus,
    spatialEngineResult,
    client,
    appendGaugeMeasurements,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (awaitingFirstProject || dragging || flatbedBenchmark.active || sceneViewMode !== "port_1_1") return;
    const timer = window.setTimeout(() => {
      if (domainSig !== lastDispatchedDomainSigRef.current) void runSpatialDomain2DSolver(false);
    }, 110);
    return () => {
      window.clearTimeout(timer);
      spatialAbortRef.current?.abort();
      lastDispatchedDomainSigRef.current = "";
      setSpatialGaugeHistory({});
    };
  }, [awaitingFirstProject, domainSig, dragging, flatbedBenchmark.active, sceneViewMode, runSpatialDomain2DSolver]);

  const applySpatialProjectPreset = useCallback(
    (typeProjet: TypeProjetHydrauliqueDto, customPatch?: Partial<SpatialDomainProjectConfig>,
      gauges?: readonly SpatialWaveGaugeItem[]) => {
      isDraggingGizmoRef.current = false;
      flatbedAbortRef.current?.abort();
      flatbedActiveRef.current = false;
      savedProjectBeforeBenchRef.current = null;
      savedGaugesBeforeBenchRef.current = null;
      setFlatbedBenchmark(FALLBACK_V4_OVERLAY_STATE.flatbedBenchmark);
      setDragReadout(null);
      const base = buildPresetSpatialProject(typeProjet);
      const next: SpatialDomainProjectConfig = customPatch ? { ...base, ...customPatch } : base;
      spatialProjectRef.current = next;
      setSpatialProject(next);
      setSeicheLayerActive(false);
      setCelerisLiveStreaming(false);
      const stations = gauges ?? (next.terrain ? [] : buildDefaultWaveGauges(typeProjet));
      gaugeSeqRef.current = Math.max(3, ...stations.map(g => g.id));
      ouvrageSeqRef.current = next.ouvrages.reduce((max, o) => {
        const n = Number(o.id.match(/-(\d+)$/)?.[1]);
        return Number.isSafeInteger(n) ? Math.max(max, n) : max;
      }, 10);
      spatialWaveGaugesRef.current = stations;
      setSpatialWaveGauges(stations);
      setSpatialGaugeHistory({});
      setGaugePlacementArmed(false);
      if (!next.modules.domaine3D && next.modules.canal2DV) {
        setSceneViewModeState("flume");
      } else {
        setSceneViewModeState("port_1_1");
      }
      setActiveCameraPreset("overview");
      const firstOuv = next.ouvrages[0];
      setSpatialSelectedTarget(
        firstOuv ? { kind: "ouvrage", id: firstOuv.id } : { kind: "ocean" },
      );
      setInspectorOpen(true);
    },
    [],
  );

  const updateSpatialProject = useCallback((patch: Partial<SpatialDomainProjectConfig>) => {
    if (patch.visualLayer !== undefined) {
      setSeicheLayerActive(false);
    }
    setSpatialProject((prev) => {
      const next = { ...prev, ...patch };
      spatialProjectRef.current = next;
      return next;
    });
  }, []);

  const selectSpatialTarget = useCallback((target: SpatialSelectedTarget, openInsp = true) => {
    if (!isDraggingGizmoRef.current) {
      setDragReadout(null);
    }
    setSpatialSelectedTarget(target);
    if (target.kind === "ocean") {
      setActiveZone("wave");
    } else if (target.kind === "navire") {
      setActiveZone("probes");
    } else {
      setActiveZone("struct");
    }
    if (openInsp) {
      setInspectorOpen(true);
    }
  }, []);

  const addSpatialOuvrage = useCallback((famille: FamilleOuvrage2DDto): string => {
    ouvrageSeqRef.current += 1;
    const seq = ouvrageSeqRef.current;
    const cat = getCatalogEntry(famille);
    const id = `${famille.replace(/_/g, "-")}-${seq}`;
    setSpatialProject((prev) => {
      const countSame = prev.ouvrages.filter((o) => o.famille === famille).length + 1;
      const spreadX = ((seq % 5) - 2) * (prev.largeurDomaineXM * 0.09);
      const defaultZ =
        prev.typeProjet === "littoral_plage"
          ? prev.longueurDomaineZM * 0.22
          : prev.typeProjet === "barrage_hydraulique"
            ? 0
            : prev.longueurDomaineZM * 0.08;
      const maxLen = Math.min(cat.defaultLongueurM, prev.largeurDomaineXM * 0.45);
      const created: SpatialOuvrageItem = {
        id,
        label: `${cat.shortLabel} #${countSame}`,
        famille,
        armorKind: cat.defaultArmor,
        cxM: Number(spreadX.toFixed(1)),
        czM: Number(defaultZ.toFixed(1)),
        longueurM: Number(Math.max(18, maxLen).toFixed(1)),
        largeurM: cat.defaultLargeurM,
        angleDeg: 0,
        coteCreteM: cat.defaultCoteCreteM,
        cotAlpha: cat.defaultCotAlpha,
        dn50M: cat.defaultDn50M,
        kdHudson: cat.defaultKd,
        porosite: cat.defaultPorosite,
        souilleDragageM: null,
      };
      const next = { ...prev, ouvrages: [...prev.ouvrages, created] };
      spatialProjectRef.current = next;
      return next;
    });
    setSpatialSelectedTarget({ kind: "ouvrage", id });
    setInspectorOpen(true);
    return id;
  }, []);

  const duplicateSpatialOuvrage = useCallback((id: string): string | null => {
    const cur = spatialProjectRef.current;
    const src = cur.ouvrages.find((o) => o.id === id);
    if (!src) return null;
    ouvrageSeqRef.current += 1;
    const newId = `${src.famille.replace(/_/g, "-")}-copie-${ouvrageSeqRef.current}`;
    const offset = Math.max(18, Math.min(65, src.largeurM * 2.4));
    const limX = cur.largeurDomaineXM * 0.44;
    const limZ = cur.longueurDomaineZM * 0.44;
    const copy = editOuvrageGeometry(src, {
      id: newId,
      label: `${src.label} (Copie)`,
      cxM: Number(Math.max(-limX, Math.min(limX, src.cxM + offset)).toFixed(1)),
      czM: Number(Math.max(-limZ, Math.min(limZ, src.czM - offset * 0.5)).toFixed(1)),
    });
    const next: SpatialDomainProjectConfig = {
      ...cur,
      ouvrages: [...cur.ouvrages, copy],
    };
    spatialProjectRef.current = next;
    setSpatialProject(next);
    setSpatialSelectedTarget({ kind: "ouvrage", id: newId });
    setInspectorOpen(true);
    return newId;
  }, []);

  const removeSpatialOuvrage = useCallback((id: string) => {
    isDraggingGizmoRef.current = false;
    setDragReadout(null);
    setSpatialProject((prev) => {
      const remaining = prev.ouvrages.filter((o) => o.id !== id);
      const nextNavire =
        prev.navire.quaiId === id
          ? {
              ...prev.navire,
              quaiId: "",
            }
          : prev.navire;
      const next: SpatialDomainProjectConfig = {
        ...prev,
        ouvrages: remaining,
        navire: nextNavire,
      };
      spatialProjectRef.current = next;
      setSpatialSelectedTarget((curSel) => {
        if (curSel.kind === "ouvrage" && curSel.id === id) {
          return remaining.length > 0 ? { kind: "ouvrage", id: remaining[0].id } : { kind: "ocean" };
        }
        return curSel;
      });
      return next;
    });
  }, []);

  const updateSpatialOuvrage = useCallback((id: string, patch: Partial<SpatialOuvrageItem>) => {
    setSpatialProject((prev) => {
      const next: SpatialDomainProjectConfig = {
        ...prev,
        ouvrages: prev.ouvrages.map((o) => (o.id === id ? editOuvrageGeometry(o, patch) : o)),
        navire: prev.navire.quaiId === id && patch.famille && !patch.famille.startsWith("quai_")
          ? { ...prev.navire, quaiId: "" } : prev.navire,
      };
      spatialProjectRef.current = next;
      return next;
    });
  }, []);

  const transformSpatialOuvrage = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          SpatialOuvrageItem,
          "cxM" | "czM" | "longueurM" | "largeurM" | "angleDeg" | "sommetsXZ"
        >
      >,
      commit: boolean,
    ) => {
      isDraggingGizmoRef.current = !commit;
      setSpatialProject((prev) => {
        const next: SpatialDomainProjectConfig = {
          ...prev,
          ouvrages: prev.ouvrages.map((o) => (o.id === id ? editOuvrageGeometry(o, patch) : o)),
        };
        spatialProjectRef.current = next;
        return next;
      });
    },
    [],
  );

  const addSpatialWaveGauge = useCallback((xM: number, zM: number): number => {
    gaugeSeqRef.current += 1;
    const id = gaugeSeqRef.current;
    const cur = spatialProjectRef.current;
    const limX = cur.largeurDomaineXM * 0.48;
    const limZ = cur.longueurDomaineZM * 0.48;
    const gx = Number(Math.max(-limX, Math.min(limX, xM)).toFixed(1));
    const gz = Number(Math.max(-limZ, Math.min(limZ, zM)).toFixed(1));
    setSpatialWaveGauges((prev) => {
      const capped = prev.length >= 15 ? prev.slice(1) : prev;
      const next = [...capped, { id, label: `G${id}`, xM: gx, zM: gz }];
      spatialWaveGaugesRef.current = next;
      return next;
    });
    setGaugePlacementArmed(false);
    return id;
  }, []);

  const moveSpatialWaveGauge = useCallback((id: number, xM: number, zM: number) => {
    const cur = spatialProjectRef.current;
    const limX = cur.largeurDomaineXM * 0.48;
    const limZ = cur.longueurDomaineZM * 0.48;
    const gx = Number(Math.max(-limX, Math.min(limX, xM)).toFixed(1));
    const gz = Number(Math.max(-limZ, Math.min(limZ, zM)).toFixed(1));
    setSpatialWaveGauges((prev) => {
      const next = prev.map((g) => (g.id === id ? { ...g, xM: gx, zM: gz } : g));
      spatialWaveGaugesRef.current = next;
      return next;
    });
  }, []);

  const removeSpatialWaveGauge = useCallback((id: number) => {
    setSpatialWaveGauges((prev) => {
      const next = prev.filter((g) => g.id !== id);
      spatialWaveGaugesRef.current = next;
      return next;
    });
    setSpatialGaugeHistory((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }, []);

  const toggleGaugePlacementArmed = useCallback(() => {
    setGaugePlacementArmed((prev) => !prev);
  }, []);

  const toggleCelerisLiveStreaming = useCallback(() => {
    setCelerisLiveStreaming((prev) => !prev);
  }, []);

  const setVisualLayerV4 = useCallback((layer: ExtendedSpatialVisualLayerId) => {
    if (layer === "seiche_ondes_longues") {
      setSeicheLayerActive(true);
      return;
    }
    setSeicheLayerActive(false);
    setSpatialProject((prev) => {
      const next = { ...prev, visualLayer: layer };
      spatialProjectRef.current = next;
      return next;
    });
  }, []);

  const runFlatbed20ProbesBenchmark = useCallback(async (): Promise<Flatbed20ProbesResponseDto | null> => {
    flatbedAbortRef.current?.abort();
    const abortCtrl = new AbortController();
    flatbedAbortRef.current = abortCtrl;

    const d0 = 12.0;
    const hm0 = 1.5;
    const tp = 8.0;
    const omega = (2 * Math.PI) / tp;
    const kSolved = solveDispersionWaveNumber(omega, d0);
    const kPic =
      typeof kSolved === "number" && Number.isFinite(kSolved) && kSolved > 0
        ? kSolved
        : omega / Math.sqrt(WATER_GRAVITY * d0);
    const lPic = (2 * Math.PI) / Math.max(1e-5, kPic);
    const spacingM = Number(((3.0 * lPic) / 19.0).toFixed(3));

    setFlatbedBenchmark((prev) => ({
      ...prev,
      active: true,
      status: "running",
      depthD0M: d0,
      hm0M: hm0,
      tpS: tp,
      error: null,
    }));

    const req: Flatbed20ProbesRequestDto = {
      profondeur_d0_m: d0,
      hm0_cible_m: hm0,
      tp_s: tp,
      gamma_jonswap: 3.3,
      nb_sondes: 20,
      espacement_sondes_m: spacingM,
    };

    try {
      const res =
        typeof client.fetchFlatbed20ProbesBenchmark === "function"
          ? await client.fetchFlatbed20ProbesBenchmark(req, abortCtrl.signal)
          : await fetchFlatbed20ProbesBenchmark(req, {
              baseUrl: client.baseUrl,
              signal: abortCtrl.signal,
            });
      if (abortCtrl.signal.aborted) return null;

      setEngineOnline(true);
      setFlatbedBenchmark({
        active: true,
        status: "ready",
        depthD0M: res.profondeur_d0_m,
        hm0M: res.hm0_cible_m,
        tpS: res.tp_s,
        result: res,
        error: null,
      });

      if (res.sondes.length > 0) {
        const xFirst = res.sondes[0].abscisse_x_m;
        const xLast = res.sondes[res.sondes.length - 1].abscisse_x_m;
        const span = Math.max(12.0, xLast - xFirst);
        const mappedGauges: SpatialWaveGaugeItem[] = res.sondes.map((s, idx) => ({
          id: s.id || idx + 1,
          label: s.label || `G${String(idx + 1).padStart(2, "0")}`,
          xM: Number((s.abscisse_x_m - xFirst - span * 0.5).toFixed(2)),
          zM: 0,
        }));
        spatialWaveGaugesRef.current = mappedGauges;
        setSpatialWaveGauges(mappedGauges);
      }

      return res;
    } catch (err) {
      if (abortCtrl.signal.aborted) return null;
      const msg =
        err instanceof Error
          ? err.message
          : "Serveur physique lem-engine indisponible pour le banc étalon 20 sondes.";
      setFlatbedBenchmark((prev) => ({
        ...prev,
        active: true,
        status: "error",
        result: null,
        error: msg,
      }));
      return null;
    }
  }, [client]);

  const toggleFlatbed20ProbesMode = useCallback(async (): Promise<Flatbed20ProbesResponseDto | null> => {
    if (flatbedActiveRef.current) {
      flatbedAbortRef.current?.abort();
      flatbedActiveRef.current = false;
      setFlatbedBenchmark(FALLBACK_V4_OVERLAY_STATE.flatbedBenchmark);
      const restoredProj = savedProjectBeforeBenchRef.current;
      const restoredGauges = savedGaugesBeforeBenchRef.current;
      savedProjectBeforeBenchRef.current = null;
      savedGaugesBeforeBenchRef.current = null;
      if (restoredProj) {
        spatialProjectRef.current = restoredProj;
        setSpatialProject(restoredProj);
      }
      if (restoredGauges) {
        spatialWaveGaugesRef.current = restoredGauges;
        setSpatialWaveGauges(restoredGauges);
      }
      return null;
    }

    spatialAbortRef.current?.abort();
    const curProj = spatialProjectRef.current;
    savedProjectBeforeBenchRef.current = curProj;
    savedGaugesBeforeBenchRef.current = spatialWaveGaugesRef.current;
    flatbedActiveRef.current = true;

    const d0 = 12.0;
    const hm0 = 1.5;
    const tp = 8.0;
    const omega = (2 * Math.PI) / tp;
    const kSolved = solveDispersionWaveNumber(omega, d0);
    const kPic =
      typeof kSolved === "number" && Number.isFinite(kSolved) && kSolved > 0
        ? kSolved
        : omega / Math.sqrt(WATER_GRAVITY * d0);
    const lPic = (2 * Math.PI) / Math.max(1e-5, kPic);
    const span3Lp = 3.0 * lPic;
    const defaultGauges: SpatialWaveGaugeItem[] = Array.from({ length: 20 }, (_, idx) => ({
      id: idx + 1,
      label: `G${String(idx + 1).padStart(2, "0")}`,
      xM: Number(((idx / 19.0) * span3Lp - span3Lp * 0.5).toFixed(2)),
      zM: 0,
    }));

    const benchProj: SpatialDomainProjectConfig = {
      ...curProj,
      terrain: undefined,
      coupeXM: 0,
      projectName: "Étalon 20 Sondes — Canal Fond Plat (-12 m)",
      largeurDomaineXM: Math.max(380, Math.round(5.0 * lPic)),
      longueurDomaineZM: 160,
      profondeurLargeM: d0,
      coteRivageM: -d0,
      profondeurBassinPortM: d0,
      hm0LargeM: hm0,
      tpS: tp,
      dirHouleDeg: 90,
      niveauEauZhM: 0,
      showIsobaths: false,
      visualLayer: "realistic",
      ouvrages: [],
      modules: { ...curProj.modules, domaine3D: true, navire6DOF: false },
    };

    setSeicheLayerActive(false);
    setSceneViewModeState("port_1_1");
    setSpatialSelectedTarget({ kind: "ocean" });
    spatialProjectRef.current = benchProj;
    setSpatialProject(benchProj);
    spatialWaveGaugesRef.current = defaultGauges;
    setSpatialWaveGauges(defaultGauges);
    setSpatialEngineResult(null);

    return runFlatbed20ProbesBenchmark();
  }, [runFlatbed20ProbesBenchmark]);

  const triggerOlaFlowExport = useCallback(async (): Promise<OlaFlowCaseExportResponseDto | null> => {
    const proj = spatialProjectRef.current;
    if (proj.terrain) return null;
    const sel = spatialSelectedTarget;
    const refOuv =
      (sel.kind === "ouvrage" ? proj.ouvrages.find((o) => o.id === sel.id) : null) ??
      proj.ouvrages.find(
        (o) =>
          o.famille === "digue_talus" ||
          o.famille === "epi_brise_lames" ||
          o.famille === "plage_absorbante",
      ) ??
      proj.ouvrages[0] ??
      null;

    const req: OlaFlowCaseExportRequestDto = {
      project_name: proj.projectName,
      hm0_large_m: proj.hm0LargeM,
      tp_s: proj.tpS,
      dir_houle_deg: proj.dirHouleDeg,
      gamma_jonswap: 3.3,
      profondeur_large_m: proj.profondeurLargeM,
      niveau_eau_zh_m: proj.niveauEauZhM,
      largeur_domaine_x_m: proj.largeurDomaineXM,
      longueur_domaine_z_m: proj.longueurDomaineZM,
      dn50_carapace_m: refOuv ? Math.max(0.15, refOuv.dn50M) : 1.8,
      porosite_carapace: refOuv ? Math.max(0.05, Math.min(0.6, refOuv.porosite)) : 0.38,
      cot_alpha: refOuv ? Math.max(0.5, refOuv.cotAlpha) : 2.0,
      cote_crete_m: refOuv ? refOuv.coteCreteM : Math.max(2.5, proj.niveauEauZhM + 4.0),
    };

    setOlaFlowExport({ status: "running", lastResult: null, error: null });
    try {
      const res =
        typeof client.exportOlaFlowCase === "function"
          ? await client.exportOlaFlowCase(req)
          : await exportOlaFlowCase(req, { baseUrl: client.baseUrl });
      const writer = bridge?.onWriteExportFile ?? writeExportFile;
      await writer(`${res.project_slug}_olaflow_case.json`, JSON.stringify(res, null, 2), "json");
      setEngineOnline(true);
      setOlaFlowExport({ status: "ready", lastResult: res, error: null });
      return res;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Impossible de générer le cas OpenFOAM / olaFlow (serveur indisponible).";
      setOlaFlowExport({ status: "error", lastResult: null, error: msg });
      return null;
    }
  }, [client, bridge, spatialSelectedTarget]);

  const triggerGlbSceneExport = useCallback(async (): Promise<boolean> => {
    if (!activeGlbSceneExporter) {
      setGlbExportStatus("error");
      return false;
    }
    setGlbExportStatus("running");
    try {
      const buf = await activeGlbSceneExporter();
      if (!buf || buf.byteLength === 0) {
        setGlbExportStatus("error");
        return false;
      }
      if (typeof document !== "undefined" && typeof URL !== "undefined") {
        const slug =
          spatialProjectRef.current.projectName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "") || "lem_scene_3d";
        const blob = new Blob([buf], { type: "model/gltf-binary" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${slug}_1_1.glb`;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setGlbExportStatus("ready");
      return true;
    } catch {
      setGlbExportStatus("error");
      return false;
    }
  }, []);

  const localPortEval = useMemo(
    () => evaluatePortTwinLocal1_1(portTwinConfig),
    [portTwinConfig],
  );
  const portTwinEval = portEngineEval ?? localPortEval;

  // Authoritative Rust `lem-engine` (`POST /api/port/evaluate`) reconciliation when online
  useEffect(() => {
    if (!engineOnline || !portCurvesOpen || sceneViewMode !== "port_1_1") return;
    const req = buildPortEngineRequest(portTwinConfig);
    if (!req) {
      setPortEngineEval(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void client
        .evaluatePort1_1<typeof req, PortEvaluateEngineResponse>(req)
        .then((dto) => {
          if (!cancelled) {
            setPortEngineEval(mapPortEngineResponseToLocal(dto, portTwinConfig));
          }
        })
        .catch(() => {
          if (!cancelled) setPortEngineEval(null);
        });
    }, 90);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [engineOnline, portTwinConfig, portCurvesOpen, sceneViewMode, client]);

  const clearReplay = useCallback(() => {
    requestedReplay.current = null;
    confirmedReplay.current = null;
    lastRollTimestamp.current = undefined;
    setSbgActiveSessionId(null);
    setSbgReplayActive(false);
    setSbgPortPose(null);
    setSbgRollHistoryDeg([]);
  }, []);

  // The agent broadcasts all sessions. Only accept the one this window requested.
  useEffect(() => {
    if (typeof window === "undefined" || sceneViewMode !== "port_1_1" ||
        portTwinConfig.ekinoxSourceMode !== "sbg_live_or_replay") return;
    const rt = new RealtimeClient();
    sbgRealtimeRef.current = rt;
    const read = (channel: FusedMotionState["rollDeg"]) =>
      channel?.source === "replay" && channel.stale === false && Number.isFinite(channel.value) &&
      Number.isFinite(channel.hostTimestampMs) && channel.quality !== "unknown"
        ? channel.value : null;
    let expiry: number | undefined;
    const unsubMotion = rt.onMotionState((ms) => {
      if (!confirmedReplay.current) return;
      const pose: SbgSixDofPose = {
        rollDeg: read(ms.rollDeg),
        pitchDeg: read(ms.pitchDeg),
        yawDeg: read(ms.yawDeg),
        heaveM: read(ms.heaveM),
        surgeM: read(ms.surgeM),
        swayM: read(ms.swayM),
      };
      setSbgPortPose(Object.values(pose).some((v) => v !== null) ? pose : null);
      const roll = pose.rollDeg;
      if (roll !== null && ms.rollDeg && lastRollTimestamp.current !== ms.rollDeg.hostTimestampMs) {
        lastRollTimestamp.current = ms.rollDeg.hostTimestampMs;
        setSbgRollHistoryDeg((prev) => [...prev.slice(-119), roll]);
      }
      window.clearTimeout(expiry);
      expiry = window.setTimeout(() => setSbgPortPose(null), ms.staleAfterMs);
    });
    const unsubSessions = rt.onSessions(list => setSbgPortSessions(list.filter(s => s.completionStatus !== "recording")));
    const unsubReplay = rt.onReplay((status) => {
      if (status.active && requestedReplay.current && status.sessionId === requestedReplay.current) {
        confirmedReplay.current = status.sessionId;
        setSbgReplayActive(true);
      } else if (confirmedReplay.current) {
        clearReplay();
      }
    });
    const unsubLink = rt.onLinkStatus((status) => {
      setSbgPortConnected(status.phase === "open");
      if (status.phase !== "open") {
        setSbgPortSessions([]);
        clearReplay();
      }
    });
    rt.connect();

    return () => {
      window.clearTimeout(expiry);
      if (confirmedReplay.current) rt.send({ type: "stopReplay" });
      unsubMotion();
      unsubSessions();
      unsubReplay();
      unsubLink();
      rt.disconnect();
      sbgRealtimeRef.current = null;
      setSbgPortConnected(false);
      setSbgPortSessions([]);
      clearReplay();
    };
  }, [portTwinConfig.ekinoxSourceMode, sceneViewMode, clearReplay]);

  useEffect(() => {
    if (!sbgActiveSessionId || sbgReplayActive) return;
    const timeout = setTimeout(() => {
      if (!confirmedReplay.current) clearReplay();
    }, 4000);
    return () => clearTimeout(timeout);
  }, [sbgActiveSessionId, sbgReplayActive, clearReplay]);

  const selectPortEntity = useCallback((entity: PortSelectedEntityId, openInsp = true) => {
    setPortSelectedEntity(entity);
    if (entity === "ocean") {
      setActiveZone("wave");
      setWorkbenchStepState("metocean");
    } else if (entity === "navire") {
      setActiveZone("probes");
      setWorkbenchStepState("basin");
    } else {
      setActiveZone("struct");
      setWorkbenchStepState("structure");
    }
    if (openInsp) {
      setInspectorOpen(true);
    }
  }, []);

  const updatePortConfig = useCallback(
    (patch: Partial<PortTwinConfig1_1>) => {
      if (patch.hm0LargeM !== undefined || patch.tpS !== undefined || patch.niveauZhM !== undefined) {
        resetPropagation();
      }
      setPortEngineEval(null);
      setPortTwinConfig((prev) => {
        const next = { ...prev, ...patch };
        if (
          patch.hm0LargeM !== undefined ||
          patch.tpS !== undefined ||
          patch.niveauZhM !== undefined
        ) {
          const prevStudy = studyRef.current;
          const nextStudy: TwinStudyConfig = {
            ...prevStudy,
            seaState: {
              ...prevStudy.seaState,
              hm0ProtoM: next.hm0LargeM,
              tpProtoS: next.tpS,
              niveauZhM: next.niveauZhM,
            },
          };
          studyRef.current = nextStudy;
          setStudy(nextStudy);
          setStudyStaleSync(true);
        }
        if (patch.digueRcM !== undefined || patch.digueDnM !== undefined || patch.digueCotAlpha !== undefined) {
          const prevStudy = studyRef.current;
          if (prevStudy.structure.kind === "talus_blocs_beton") {
            const nextStudy: TwinStudyConfig = {
              ...prevStudy,
              structure: {
                ...prevStudy.structure,
                rc_m: next.digueRcM,
                dn_m: next.digueDnM,
                cot_alpha: next.digueCotAlpha,
              },
            };
            studyRef.current = nextStudy;
            setStudy(nextStudy);
            setStudyStaleSync(true);
          }
        }
        return next;
      });
    },
    [setStudyStaleSync, resetPropagation],
  );

  const togglePortCurves = useCallback(() => {
    setPortCurvesOpen((prev) => !prev);
  }, []);

  const startPortSbgReplay = useCallback(
    (sessionId?: string) => {
      if (!sessionId || !sbgPortConnected || !sbgRealtimeRef.current || requestedReplay.current ||
          !sbgPortSessions.some((s) => s.id === sessionId)) return;
      requestedReplay.current = sessionId;
      setSbgActiveSessionId(sessionId);
      sbgRealtimeRef.current.send({ type: "startReplay", sessionId, speed: 1 });
    },
    [sbgPortSessions, sbgPortConnected],
  );

  const stopPortSbgReplay = useCallback(() => {
    if (confirmedReplay.current) sbgRealtimeRef.current?.send({ type: "stopReplay" });
    clearReplay();
  }, [clearReplay]);

  const exportWaveGenCsv = useCallback(async () => {
    const cur = studyRef.current;
    const b = basinRef.current;
    const hm0Proto = cur.seaState.hm0ProtoM;
    const tpProto = cur.seaState.tpProtoS;
    if (hm0Proto === null || tpProto === null) return;
    const hm0ModCm = prototypeToModelLength(hm0Proto, b.scaleDenominator) * 100;
    const tpModS = prototypeToModelTime(tpProto, b.scaleDenominator);
    const maq = multilayerEval.result?.evaluation.maquette;
    const lines = [
      "# LEM Hydra — Fiche d'Essai Bassin & Consigne Spectre HR Wallingford WaveGen",
      `# Etude;${cur.titre}`,
      `# Enceinte;${b.enclosureId ?? "CustomBasin"};L=${b.lengthM}m;W=${b.widthM}m;d=${b.waterDepthModeleM}m;Echelle=1/${b.scaleDenominator}`,
      "parametre;valeur_nature;unite_nature;valeur_modele;unite_modele;note",
      `Hm0;${hm0Proto.toFixed(3)};m;${hm0ModCm.toFixed(2)};cm;Froude lambda=1/${b.scaleDenominator}`,
      `Tp;${tpProto.toFixed(3)};s;${tpModS.toFixed(3)};s;Froude sqrt(lambda)`,
      `Gamma_JONSWAP;${cur.seaState.gamma.toFixed(2)};-;${cur.seaState.gamma.toFixed(2)};-;Spectre cible WaveGen`,
      `Obliquite_beta;${cur.seaState.betaDeg.toFixed(1)};deg;${cur.seaState.betaDeg.toFixed(1)};deg;${b.directional ? "Batteur directionnel" : "Canal 2D normal"}`,
      ...(maq
        ? [
            `Masse_carapace;${maq.masse_carapace_proto_t.toFixed(2)};t;${maq.masse_carapace_modele_g.toFixed(1)};g;Corrige eau douce 1000 vs mer ${maq.rho_eau_mer_kg_m3} (k=${maq.facteur_correction_masse_densite.toFixed(4)})`,
            `Masse_sous_couche;-;-;${maq.masse_sous_couche_modele_g.toFixed(1)};g;Sous-couche filtre`,
            `Masse_butee;-;-;${maq.masse_butee_modele_g.toFixed(1)};g;Butee de pied`,
          ]
        : []),
      "",
      "sonde_id;x_modele_m;z_transversal_m;role;type_capteur",
      ...probesRef.current.map(
        (p) => `${p.id};${p.xBasinM.toFixed(3)};${p.zBasinM.toFixed(3)};${p.role};${p.typeCapteur.kind}`,
      ),
    ];
    const writer = bridge?.onWriteExportFile ?? writeExportFile;
    await writer(`wavegen_lem_${cur.id || "etude"}.csv`, lines.join("\n"), "txt");
  }, [bridge, multilayerEval.result]);

  const state: SpatialStudioState = useMemo(
    () => ({
      casePresetId,
      study,
      basin,
      probes,
      selectedProbeId,
      activeZone,
      hoveredZone,
      inspectorOpen,
      cut2dOpen,
      sectionClipMode,
      sectionClipOffsetZ,
      sectionClipOffsetX,
      sectionClipState,
      vvuqSheetOpen,
      commandBarOpen,
      probePlanOpen,
      activeCameraPreset,
      sceneViewMode,
      diagnosticMode,
      renderProfileId,
      paused,
      fps,
      catalog,
      ingest,
      calibration,
      separateV2,
      studyEval,
      exportState,
      studyStale,
      spectrum,
      probeCheck,
      froude,
      engineOnline,
      polarity,
      localGuardrails,
      probeSpacing,
      validation,
      draftErrors,
      workbenchStep,
      metocean,
      bathymetryPoints,
      azimutHouleDeg,
      azimutNormaleOuvrageDeg,
      bathymetryEval,
      multilayerSpec,
      multilayerEval,
      nlswEval,
      nlswFrameIndex,
      nlswPlaying,
      labMeasurements,
      autoSyncPhysics,
      telemetryDockOpen,
      portTwinConfig,
      portTwinEval,
      portSelectedEntity,
      portHoveredEntity,
      portCurvesOpen,
      sbgPortPose,
      sbgPortConnected,
      sbgPortSessions,
      sbgActiveSessionId,
      sbgReplayActive,
      sbgRollHistoryDeg,
      projectLauncherOpen,
      awaitingFirstProject,
      spatialProject,
      spatialSolver,
      spatialSelectedTarget,
      spatialHoveredTarget,
      dragReadout,
      spatialWaveGauges,
      gaugePlacementArmed,
      celerisLiveStreaming,
      spatialGaugeHistory,
    }),
    [
      casePresetId,
      study,
      basin,
      probes,
      selectedProbeId,
      activeZone,
      hoveredZone,
      inspectorOpen,
      cut2dOpen,
      sectionClipMode,
      sectionClipOffsetZ,
      sectionClipOffsetX,
      sectionClipState,
      vvuqSheetOpen,
      commandBarOpen,
      probePlanOpen,
      activeCameraPreset,
      sceneViewMode,
      diagnosticMode,
      renderProfileId,
      paused,
      fps,
      catalog,
      ingest,
      calibration,
      separateV2,
      studyEval,
      exportState,
      studyStale,
      spectrum,
      probeCheck,
      froude,
      engineOnline,
      polarity,
      localGuardrails,
      probeSpacing,
      validation,
      draftErrors,
      workbenchStep,
      metocean,
      bathymetryPoints,
      azimutHouleDeg,
      azimutNormaleOuvrageDeg,
      bathymetryEval,
      multilayerSpec,
      multilayerEval,
      nlswEval,
      nlswFrameIndex,
      nlswPlaying,
      labMeasurements,
      autoSyncPhysics,
      telemetryDockOpen,
      portTwinConfig,
      portTwinEval,
      portSelectedEntity,
      portHoveredEntity,
      portCurvesOpen,
      sbgPortPose,
      sbgPortConnected,
      sbgPortSessions,
      sbgActiveSessionId,
      sbgReplayActive,
      sbgRollHistoryDeg,
      projectLauncherOpen,
      awaitingFirstProject,
      spatialProject,
      spatialSolver,
      spatialSelectedTarget,
      spatialHoveredTarget,
      dragReadout,
      spatialWaveGauges,
      gaugePlacementArmed,
      celerisLiveStreaming,
      spatialGaugeHistory,
    ],
  );

  const actions: SpatialStudioActions = useMemo(
    () => ({
      selectZone,
      setHoveredZone,
      setInspectorOpen: setInspectorOpenExplicit,
      setSelectedProbeId,
      toggleCut2d,
      setCut2dOpen: setCut2dOpenExplicit,
      setSectionClipMode,
      setSectionClipOffsets,
      setVvuqSheetOpen,
      toggleVvuqSheet,
      setCommandBarOpen,
      toggleCommandBar,
      setProbePlanOpen,
      toggleProbePlan,
      setActiveCameraPreset,
      setSceneViewMode,
      setDiagnosticMode,
      toggleDiagnosticMode,
      applySmartProbePlan,
      setCasePreset,
      setStructureKind,
      updateStructure,
      updateSeaState,
      setBasinEnclosure,
      updateBasin,
      applySensorPlanPreset,
      addProbe,
      removeProbe,
      updateProbe,
      importFilePayload,
      importBrowserFile,
      evaluateStudy,
      exportStudy,
      resetExportState,
      setRenderProfileId,
      setPaused,
      setFps,
      setSectionClipState,
      setPolarity,
      togglePolarity,
      setDraftError,
      openEkinoxWindow,
      refreshCatalog,
      setWorkbenchStep,
      updateStudyConfig,
      runMetoceanAnalysis,
      injectMetoceanStorm,
      setBathymetryPoints,
      setOrientationAngles,
      runBathymetryPropagation,
      updateMultilayerSpec,
      evaluateMultilayer,
      runNlswSimulation,
      setNlswFrameIndex,
      setNlswPlaying,
      updateLabMeasurements,
      exportWaveGenCsv,
      toggleAutoSyncPhysics,
      toggleTelemetryDock,
      applyReinforcementDesign,
      selectPortEntity,
      setPortHoveredEntity,
      updatePortConfig,
      togglePortCurves,
      setPortCurvesOpen,
      startPortSbgReplay,
      stopPortSbgReplay,
      setProjectLauncherOpen,
      applySpatialProjectPreset,
      updateSpatialProject,
      selectSpatialTarget,
      setSpatialHoveredTarget,
      addSpatialOuvrage,
      duplicateSpatialOuvrage,
      removeSpatialOuvrage,
      updateSpatialOuvrage,
      transformSpatialOuvrage,
      setDragReadout,
      runSpatialDomain2DSolver,
      addSpatialWaveGauge,
      moveSpatialWaveGauge,
      removeSpatialWaveGauge,
      toggleGaugePlacementArmed,
      toggleCelerisLiveStreaming,
    }),
    [
      selectZone,
      setInspectorOpenExplicit,
      toggleCut2d,
      setCut2dOpenExplicit,
      setSectionClipMode,
      setSectionClipOffsets,
      toggleVvuqSheet,
      toggleCommandBar,
      toggleProbePlan,
      setSceneViewMode,
      toggleDiagnosticMode,
      applySmartProbePlan,
      setCasePreset,
      setStructureKind,
      updateStructure,
      updateSeaState,
      setBasinEnclosure,
      updateBasin,
      applySensorPlanPreset,
      addProbe,
      removeProbe,
      updateProbe,
      importFilePayload,
      importBrowserFile,
      evaluateStudy,
      exportStudy,
      resetExportState,
      setPolarity,
      togglePolarity,
      setDraftError,
      openEkinoxWindow,
      refreshCatalog,
      setWorkbenchStep,
      updateStudyConfig,
      runMetoceanAnalysis,
      injectMetoceanStorm,
      setBathymetryPoints,
      setOrientationAngles,
      runBathymetryPropagation,
      updateMultilayerSpec,
      evaluateMultilayer,
      runNlswSimulation,
      setNlswFrameIndex,
      setNlswPlaying,
      updateLabMeasurements,
      exportWaveGenCsv,
      toggleAutoSyncPhysics,
      toggleTelemetryDock,
      applyReinforcementDesign,
      selectPortEntity,
      updatePortConfig,
      togglePortCurves,
      startPortSbgReplay,
      stopPortSbgReplay,
      applySpatialProjectPreset,
      updateSpatialProject,
      selectSpatialTarget,
      addSpatialOuvrage,
      duplicateSpatialOuvrage,
      removeSpatialOuvrage,
      updateSpatialOuvrage,
      transformSpatialOuvrage,
      runSpatialDomain2DSolver,
      addSpatialWaveGauge,
      moveSpatialWaveGauge,
      removeSpatialWaveGauge,
      toggleGaugePlacementArmed,
      toggleCelerisLiveStreaming,
    ],
  );

  // Keep markStale available for any future action dependencies without unused warnings
  void markStale;
  void DEFAULT_BASIN_CONFIG;
  void DEFAULT_PROBES;
  void DEFAULT_STUDY_CONFIG;

  const effectiveVisualLayer: ExtendedSpatialVisualLayerId = seicheLayerActive
    ? "seiche_ondes_longues"
    : spatialProject.visualLayer;

  useEffect(() => {
    publishSpatialV4SceneBridge({
      visualLayerOverride: seicheLayerActive ? "seiche_ondes_longues" : null,
      flatbedBenchmark: flatbedBenchmark.active
        ? {
            active: true,
            depthD0M: flatbedBenchmark.depthD0M,
            hm0M: flatbedBenchmark.hm0M,
            tpS: flatbedBenchmark.tpS,
            result: flatbedBenchmark.result,
          }
        : null,
    });
  }, [seicheLayerActive, flatbedBenchmark]);

  useEffect(() => {
    return () => {
      publishSpatialV4SceneBridge(DEFAULT_V4_SCENE_BRIDGE);
    };
  }, []);

  const singularSpatialGauges = useMemo(() => {
    if (flatbedBenchmark.active) {
      return FALLBACK_V4_OVERLAY_STATE.singularSpatialGauges;
    }
    return detectSingularSpatialGaugePairs(spatialProject, spatialWaveGauges);
  }, [flatbedBenchmark.active, spatialProject, spatialWaveGauges]);

  const armorReynoldsDiagnostic = useMemo<ArmorReynoldsScaleDiagnostic>(() => {
    const activeFroudeRe =
      !studyStale && froude && Number.isFinite(froude.bilan.reynolds_bloc)
        ? froude.bilan.reynolds_bloc
        : null;
    if (sceneViewMode === "port_1_1") {
      if (spatialProject.terrain) return FALLBACK_V4_OVERLAY_STATE.armorReynoldsDiagnostic;
      const selOuv =
        spatialSelectedTarget.kind === "ouvrage"
          ? spatialProject.ouvrages.find((o) => o.id === spatialSelectedTarget.id)
          : null;
      const armorOuv =
        selOuv ??
        spatialProject.ouvrages.find(
          (o) =>
            o.famille === "digue_talus" ||
            o.famille === "epi_brise_lames" ||
            o.famille === "plage_absorbante",
        ) ??
        null;
      return computeArmorReynoldsScaleDiagnostic({
        scaleDenominator: basin.scaleDenominator,
        hm0ProtoM: spatialProject.hm0LargeM,
        dn50ProtoM: armorOuv ? armorOuv.dn50M : null,
        froudeReynoldsOverride: activeFroudeRe,
      });
    }
    const guardInputs = toGuardrailInputs(study);
    return computeArmorReynoldsScaleDiagnostic({
      scaleDenominator: basin.scaleDenominator,
      hm0ProtoM: study.seaState.hm0ProtoM,
      dn50ProtoM: guardInputs ? guardInputs.structure.cubeProtoM : null,
      froudeReynoldsOverride: activeFroudeRe ?? localGuardrails?.reynoldsBloc ?? null,
    });
  }, [
    studyStale,
    froude,
    sceneViewMode,
    spatialSelectedTarget,
    spatialProject,
    basin.scaleDenominator,
    study,
    localGuardrails,
  ]);

  const v4OverlayValue = useMemo<SpatialStudioV4OverlayState>(
    () => ({
      seicheLayerActive,
      effectiveVisualLayer,
      flatbedBenchmark,
      olaFlowExport,
      glbExportStatus,
      singularSpatialGauges,
      armorReynoldsDiagnostic,
      setVisualLayerV4,
      toggleFlatbed20ProbesMode,
      runFlatbed20ProbesBenchmark,
      triggerOlaFlowExport,
      triggerGlbSceneExport,
    }),
    [
      seicheLayerActive,
      effectiveVisualLayer,
      flatbedBenchmark,
      olaFlowExport,
      glbExportStatus,
      singularSpatialGauges,
      armorReynoldsDiagnostic,
      setVisualLayerV4,
      toggleFlatbed20ProbesMode,
      runFlatbed20ProbesBenchmark,
      triggerOlaFlowExport,
      triggerGlbSceneExport,
    ],
  );

  const value = useMemo<SpatialStudioContextValue>(
    () => ({ state, actions, client }),
    [state, actions, client],
  );

  return createElement(
    SpatialStudioContext.Provider,
    { value },
    createElement(SpatialStudioV4Context.Provider, { value: v4OverlayValue }, children),
  );
}

export function useSpatialStudio(): SpatialStudioContextValue {
  const ctx = useContext(SpatialStudioContext);
  if (!ctx) {
    throw new Error("useSpatialStudio must be used inside <SpatialStudioProvider>");
  }
  return ctx;
}
