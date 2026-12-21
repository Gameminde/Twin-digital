import type { ReactNode } from "react";
import type * as THREE from "three";
import type {
  BathymetryPointDto,
  BathymetryPropagateResponse,
  CasTempeteImporteDto,
  CatalogResponse,
  CopernicusDatasetsV2Response,
  CopernicusSiteV2Dto,
  DjenDjenEssaiDto,
  Domain2DBinaryResult,
  ExportFormatDto,
  FamilleOuvrage2DDto,
  FroudeEvaluateResponse,
  LengthUnit,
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
import type { LemEngineClient } from "../lib/lemEngineClient.js";
import type { ExportFileExt, ExportFileResult } from "../lib/tauriBridge.js";
import type {
  BasinEnclosurePresetId,
  BasinWaterEngine,
  GraduatedBasinTankHandle,
  RenderProfileId,
  SbgSixDofPose,
  SectionClipController,
  SectionClipMode,
  SectionClipState,
  TestStructureSpec,
  WaveProbeArray3D,
  WaveProbeReading,
  WavemakerDriver,
} from "../twin3d";
import type {
  PortSelectedEntityId,
  PortTwinConfig1_1,
  PortTwinEvaluation1_1,
} from "./portTwinPhysics.js";
import type {
  DragDepthReadout,
  SpatialDomainProjectConfig,
  SpatialOuvrageItem,
  SpatialSelectedTarget,
  SpatialWaveGaugeItem,
} from "./domain2dCatalog.js";
import type {
  ProbeSpacingDiagnostic,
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
import type { computeLocalScaleGuardrails } from "../twin/twinCatalog.js";

export type InspectZone = "struct" | "wave" | "probes";
export type WorkbenchStep = "metocean" | "bathymetry" | "structure" | "solver" | "basin" | "cut_probes";
export type SceneViewMode = "port_1_1" | "flume" | "basin";
export type DiagnosticMode = "heatmap" | "realistic";
export type BasinCameraPresetId =
  | "overview"
  | "side_glass"
  | "top_probes"
  | "structure_closeup"
  | "wavemaker_closeup"
  | "port_quay_nord"
  | "port_vessel_6dof";
export type SmartProbePlanId =
  | "mansard_3"
  | "zelt_4"
  | "cerc_pentagon_5"
  | "shoaling_line_6"
  | "musoir_6"
  | "ouvrage_complet";

export interface AsyncResultState<T> {
  readonly status: "idle" | "running" | "ready" | "error";
  readonly result: T | null;
  readonly error: string | null;
}

export interface LabMeasurementsState {
  readonly qMesureLsM: number | null;
  readonly nodMesure: number | null;
  readonly note: string;
}

export type CasePresetId =
  | "djendjen-A0"
  | "djendjen-A1"
  | "djendjen-A2"
  | "djendjen-A3"
  | "djendjen-A4"
  | "djendjen-A5"
  | "djendjen-A6"
  | "djendjen-A7"
  | "djendjen-A8"
  | "larhat"
  | "arzew"
  | "bouismail"
  | "alger"
  | "benihaoua"
  | "free";

export type LocalScaleGuardrails = ReturnType<typeof computeLocalScaleGuardrails>;

export interface ImportedFilePayload {
  readonly name: string;
  readonly format: "csv" | "tsv" | "json" | "netcdf";
  readonly encoding: "utf8" | "base64";
  readonly content: string;
  readonly unit?: LengthUnit;
}

export interface SpatialValidationResult {
  readonly valid: boolean;
  readonly errors: Readonly<Record<string, string>>;
  readonly globalErrors: readonly string[];
}

export interface BasinZoneHit {
  readonly zone: InspectZone;
  readonly probeId: string | null;
}

export interface SpatialStudioState {
  readonly casePresetId: CasePresetId;
  readonly study: TwinStudyConfig;
  readonly basin: TwinBasinConfig;
  readonly probes: readonly TwinProbePosition[];
  readonly selectedProbeId: string | null;
  readonly activeZone: InspectZone;
  readonly hoveredZone: InspectZone | null;
  readonly inspectorOpen: boolean;
  readonly cut2dOpen: boolean;
  readonly sectionClipMode: SectionClipMode;
  readonly sectionClipOffsetZ: number;
  readonly sectionClipOffsetX: number;
  readonly sectionClipState: SectionClipState;
  readonly vvuqSheetOpen: boolean;
  readonly commandBarOpen: boolean;
  readonly probePlanOpen: boolean;
  readonly activeCameraPreset: BasinCameraPresetId;
  readonly sceneViewMode: SceneViewMode;
  readonly diagnosticMode: DiagnosticMode;
  readonly renderProfileId: RenderProfileId;
  readonly paused: boolean;
  readonly fps: number | null;
  readonly catalog: TwinCatalogState;
  readonly ingest: TwinIngestState;
  readonly calibration: TwinCalibrationState;
  readonly separateV2: TwinSeparateV2State;
  readonly studyEval: TwinStudyEvalState;
  readonly exportState: TwinExportState;
  readonly studyStale: boolean;
  readonly spectrum: WaveSpectrumResponse | null;
  readonly probeCheck: ProbeCheckResponse | null;
  readonly froude: FroudeEvaluateResponse | null;
  readonly engineOnline: boolean;
  readonly polarity: "dark" | "light";
  readonly localGuardrails: LocalScaleGuardrails | null;
  readonly probeSpacing: ProbeSpacingDiagnostic;
  readonly validation: SpatialValidationResult;
  readonly draftErrors: Readonly<Record<string, string>>;
  readonly workbenchStep: WorkbenchStep;
  readonly metocean: AsyncResultState<MetoceanAnalyzeResponse>;
  readonly bathymetryPoints: readonly BathymetryPointDto[];
  readonly azimutHouleDeg: number;
  readonly azimutNormaleOuvrageDeg: number;
  readonly bathymetryEval: AsyncResultState<BathymetryPropagateResponse>;
  readonly multilayerSpec: SpecCoupeDigueMulticoucheDto;
  readonly multilayerEval: AsyncResultState<MultilayerStructureResponse>;
  readonly nlswEval: AsyncResultState<SolverNlsw1dResponse>;
  readonly nlswFrameIndex: number;
  readonly nlswPlaying: boolean;
  readonly labMeasurements: LabMeasurementsState;
  readonly autoSyncPhysics?: boolean;
  readonly telemetryDockOpen?: boolean;
  readonly portTwinConfig: PortTwinConfig1_1;
  readonly portTwinEval: PortTwinEvaluation1_1 | null;
  readonly portSelectedEntity: PortSelectedEntityId;
  readonly portHoveredEntity: PortSelectedEntityId | null;
  readonly portCurvesOpen: boolean;
  readonly sbgPortPose: SbgSixDofPose | null;
  readonly sbgPortConnected: boolean;
  readonly sbgPortSessions: readonly SessionMetadata[];
  readonly sbgActiveSessionId: string | null;
  readonly sbgReplayActive: boolean;
  readonly sbgRollHistoryDeg: readonly number[];
  readonly projectLauncherOpen: boolean;
  readonly awaitingFirstProject?: boolean;
  readonly spatialProject: SpatialDomainProjectConfig;
  readonly spatialSolver: AsyncResultState<Domain2DBinaryResult>;
  readonly spatialSelectedTarget: SpatialSelectedTarget;
  readonly spatialHoveredTarget: SpatialSelectedTarget | null;
  readonly dragReadout: DragDepthReadout | null;
  readonly spatialWaveGauges?: readonly SpatialWaveGaugeItem[];
  readonly gaugePlacementArmed?: boolean;
  readonly celerisLiveStreaming?: boolean;
  readonly spatialGaugeHistory?: Readonly<Record<number, readonly number[]>>;
}

export interface SpatialStudioActions {
  readonly selectZone: (zone: InspectZone, openInspector?: boolean) => void;
  readonly setHoveredZone: (zone: InspectZone | null) => void;
  readonly setInspectorOpen: (open: boolean) => void;
  readonly setSelectedProbeId: (probeId: string | null) => void;
  readonly toggleCut2d: () => void;
  readonly setCut2dOpen: (open: boolean) => void;
  readonly setSectionClipMode: (mode: SectionClipMode) => void;
  readonly setSectionClipOffsets: (offsets: { z?: number; x?: number }) => void;
  readonly setVvuqSheetOpen: (open: boolean) => void;
  readonly toggleVvuqSheet: () => void;
  readonly setCommandBarOpen: (open: boolean) => void;
  readonly toggleCommandBar: () => void;
  readonly setProbePlanOpen: (open: boolean) => void;
  readonly toggleProbePlan: () => void;
  readonly setActiveCameraPreset: (preset: BasinCameraPresetId) => void;
  readonly setSceneViewMode: (mode: SceneViewMode) => void;
  readonly setDiagnosticMode: (mode: DiagnosticMode) => void;
  readonly toggleDiagnosticMode: () => void;
  readonly applySmartProbePlan: (mode: SmartProbePlanId) => void;
  readonly setCasePreset: (presetId: CasePresetId) => void;
  readonly setStructureKind: (kind: StudyStructureKind) => void;
  readonly updateStructure: (patch: Partial<StudyStructureDto>) => void;
  readonly updateSeaState: (patch: Partial<TwinSeaStateV2Config>) => void;
  readonly setBasinEnclosure: (enclosureId: BasinEnclosurePresetId) => void;
  readonly updateBasin: (patch: Partial<TwinBasinConfig>) => void;
  readonly applySensorPlanPreset: (preset: SensorPlanPresetDto) => void;
  readonly addProbe: () => void;
  readonly removeProbe: (probeId: string) => void;
  readonly updateProbe: (probeId: string, patch: Partial<Pick<TwinProbePosition, "xBasinM" | "zBasinM" | "role">>) => void;
  readonly importFilePayload: (file: ImportedFilePayload) => Promise<void>;
  readonly importBrowserFile: (file: File) => Promise<void>;
  readonly evaluateStudy: () => Promise<void>;
  readonly exportStudy: (format: ExportFormatDto, allowNonVerifieDraft?: boolean) => Promise<StudyExportResponse | null>;
  readonly resetExportState: () => void;
  readonly setRenderProfileId: (profile: RenderProfileId) => void;
  readonly setPaused: (paused: boolean) => void;
  readonly setFps: (fps: number | null) => void;
  readonly setSectionClipState: (clip: SectionClipState) => void;
  readonly setPolarity: (polarity: "dark" | "light") => void;
  readonly togglePolarity: () => void;
  readonly setDraftError: (fieldId: string, error: string | null) => void;
  readonly openEkinoxWindow: () => void;
  readonly refreshCatalog: () => Promise<{ catalog: CatalogResponse | null; copernicus: CopernicusDatasetsV2Response | null }>;
  readonly setWorkbenchStep: (step: WorkbenchStep, openInspector?: boolean) => void;
  readonly updateStudyConfig: (
    patch: Partial<Pick<TwinStudyConfig, "qAdmissibleLsM" | "sfCaissonMin" | "dureeAffouillementS" | "safetyLevel">>,
  ) => void;
  readonly runMetoceanAnalysis: (req: MetoceanAnalyzeRequest) => Promise<MetoceanAnalyzeResponse | null>;
  readonly injectMetoceanStorm: (storm: CasTempeteImporteDto) => void;
  readonly setBathymetryPoints: (points: readonly BathymetryPointDto[]) => void;
  readonly setOrientationAngles: (azimutHouleDeg: number, azimutNormaleOuvrageDeg: number) => void;
  readonly runBathymetryPropagation: (applyToStudy?: boolean) => Promise<BathymetryPropagateResponse | null>;
  readonly updateMultilayerSpec: (patch: Partial<SpecCoupeDigueMulticoucheDto>) => void;
  readonly evaluateMultilayer: (predimensionnerFiltreButee?: boolean) => Promise<MultilayerStructureResponse | null>;
  readonly runNlswSimulation: (opts?: {
    regime?: "jonswap" | "reguliere";
    dureeEnTp?: number;
    nCells?: number;
  }) => Promise<SolverNlsw1dResponse | null>;
  readonly setNlswFrameIndex: (index: number) => void;
  readonly setNlswPlaying: (playing: boolean) => void;
  readonly updateLabMeasurements: (patch: Partial<LabMeasurementsState>) => void;
  readonly exportWaveGenCsv: () => Promise<void>;
  readonly toggleAutoSyncPhysics?: () => void;
  readonly toggleTelemetryDock?: () => void;
  readonly applyReinforcementDesign?: () => Promise<void>;
  readonly selectPortEntity: (entity: PortSelectedEntityId, openInspector?: boolean) => void;
  readonly setPortHoveredEntity: (entity: PortSelectedEntityId | null) => void;
  readonly updatePortConfig: (patch: Partial<PortTwinConfig1_1>) => void;
  readonly togglePortCurves: () => void;
  readonly setPortCurvesOpen: (open: boolean) => void;
  readonly startPortSbgReplay: (sessionId?: string) => void;
  readonly stopPortSbgReplay: () => void;
  readonly setProjectLauncherOpen: (open: boolean) => void;
  readonly applySpatialProjectPreset: (
    typeProjet: TypeProjetHydrauliqueDto,
    customPatch?: Partial<SpatialDomainProjectConfig>,
    gauges?: readonly SpatialWaveGaugeItem[],
  ) => void;
  readonly updateSpatialProject: (patch: Partial<SpatialDomainProjectConfig>) => void;
  readonly selectSpatialTarget: (target: SpatialSelectedTarget, openInspector?: boolean) => void;
  readonly setSpatialHoveredTarget: (target: SpatialSelectedTarget | null) => void;
  readonly addSpatialOuvrage: (famille: FamilleOuvrage2DDto) => string;
  readonly duplicateSpatialOuvrage: (id: string) => string | null;
  readonly removeSpatialOuvrage: (id: string) => void;
  readonly updateSpatialOuvrage: (id: string, patch: Partial<SpatialOuvrageItem>) => void;
  readonly transformSpatialOuvrage: (
    id: string,
    patch: Partial<
      Pick<
        SpatialOuvrageItem,
        "cxM" | "czM" | "longueurM" | "largeurM" | "angleDeg" | "sommetsXZ"
      >
    >,
    commit: boolean,
  ) => void;
  readonly setDragReadout: (readout: DragDepthReadout | null) => void;
  readonly runSpatialDomain2DSolver: (fastInteractive?: boolean) => Promise<Domain2DBinaryResult | null>;
  readonly addSpatialWaveGauge?: (xM: number, zM: number) => number;
  readonly moveSpatialWaveGauge?: (id: number, xM: number, zM: number) => void;
  readonly removeSpatialWaveGauge?: (id: number) => void;
  readonly toggleGaugePlacementArmed?: () => void;
  readonly toggleCelerisLiveStreaming?: () => void;
}

export interface SpatialStudioContextValue {
  readonly state: SpatialStudioState;
  readonly actions: SpatialStudioActions;
  readonly client: LemEngineClient;
}

export interface SpatialStudioSlots {
  readonly bottomDock?: ReactNode;
  readonly overlaySheet?: ReactNode;
  readonly commandDialog?: ReactNode;
}

export interface SpatialStudioBridgeHooks {
  readonly lemEngineBaseUrl?: string;
  readonly onOpenEkinoxWindow?: () => void | Promise<void>;
  readonly onRequestImportFile?: () => Promise<ImportedFilePayload | null>;
  readonly onWriteExportFile?: (
    defaultFilename: string,
    content: string,
    filterExt: ExportFileExt,
  ) => Promise<ExportFileResult>;
}

export interface SpatialStudioProps {
  readonly slots?: SpatialStudioSlots;
  readonly bridge?: SpatialStudioBridgeHooks;
  readonly initialCasePresetId?: CasePresetId;
  readonly initialWorkbenchStep?: WorkbenchStep;
  readonly initialInspectorOpen?: boolean;
  readonly initialCut2dOpen?: boolean;
  readonly initialLauncherOpen?: boolean;
  readonly client?: LemEngineClient;
}

export interface Spatial3DStructureSpec
  extends Omit<TestStructureSpec, "basinLengthM" | "basinWidthM" | "waterDepthM" | "originX" | "originZ" | "waterLevelY"> {
  kind: TestStructureSpec["kind"];
}

export interface LemTwinSceneDebugHandle {
  readonly THREE: typeof THREE;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly tank: GraduatedBasinTankHandle;
  readonly waterEngine: BasinWaterEngine;
  readonly wavemaker: WavemakerDriver;
  readonly probeArray: WaveProbeArray3D;
  readonly sectionClip: SectionClipController;
  readonly getState: () => {
    presetId: BasinEnclosurePresetId;
    lengthM: number;
    widthM: number;
    depthM: number;
    includeLabHall: true;
    waveAngleDeg: number;
    activeZone: InspectZone;
    selectedProbeId: string | null;
    clipState: SectionClipState;
    localClippingEnabled: boolean;
    fps: number | null;
    structureKind: StudyStructureKind;
    probeCount: number;
  };
  readonly raycastZoneAtNdc: (ndcX: number, ndcY: number) => BasinZoneHit | null;
  readonly getZoneScreenCenter: (zone: InspectZone) => {
    clientX: number;
    clientY: number;
    ndcX: number;
    ndcY: number;
    visible: boolean;
  } | null;
  readonly getProbeReadings: () => WaveProbeReading[];
}

export interface CasePresetDefaults {
  readonly study: TwinStudyConfig;
  readonly basin: TwinBasinConfig;
  readonly probes: readonly TwinProbePosition[];
  readonly djenDjenEssai?: DjenDjenEssaiDto;
  readonly copernicusSite?: CopernicusSiteV2Dto;
}
