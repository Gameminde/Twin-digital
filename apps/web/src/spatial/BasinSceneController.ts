import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type {
  Domain2DBinaryResult,
  MultilayerStructureResponse,
  SolverNlsw1dResponse,
  SpecCoupeDigueMulticoucheDto,
  StudyEvaluateResponse,
  TrameNlsw1dDto,
  WaveSpectrumResponse,
} from "@sbg-ops/types";
import { prototypeToModelLength, prototypeToModelTime } from "../twin/twinCatalog.js";
import type { TwinBasinConfig, TwinProbePosition, TwinStudyConfig } from "../twin/twinTypes.js";
import {
  BasinWaterEngine,
  type FlumeDiagnosticPin,
  type FlumeLiveTelemetrySample,
  type FlumeProbeInput,
  GlassFlumeScene3D,
  GraduatedBasinTankHandle,
  LabHallEnvironmentHandle,
  LightingHandle,
  PerformanceGuard,
  PortTwinScene3D,
  RENDER_PROFILES,
  RenderProfileId,
  SbgSixDofPose,
  SectionClipController,
  SectionClipMode,
  SectionClipState,
  SpatialDomainScene3D,
  type StructureGizmoMode,
  WATER_GRAVITY,
  WaveProbeArray3D,
  WavemakerDriver,
  applyRenderProfile,
  createBasinWaterEngine,
  createGraduatedBasinTank,
  createLabHallEnvironment,
  createLighting,
  createPerformanceGuard,
  solveDispersionWaveNumber,
} from "../twin3d";
import { raycastBasinZone } from "./basinRaycaster.js";
import { resolveQuayFrame2D } from "../twin3d/QuayApronStitcher.js";
import { vesselClassSpecs } from "./portTwinPhysics.js";
import type {
  PortSelectedEntityId,
  PortTwinConfig1_1,
  PortTwinEvaluation1_1,
} from "./portTwinPhysics.js";
import {
  evaluateBathymetryNatural1_1,
  sampleStructureEndpointsDepth,
  type DragDepthReadout,
  type SpatialDomainProjectConfig,
  type SpatialOuvrageItem,
  type SpatialSelectedTarget,
  type SpatialWaveGaugeItem,
} from "./domain2dCatalog.js";
import { mapStudyStructureTo3D, mapTwinProbesTo3D } from "./studyMapping.js";
import type {
  BasinCameraPresetId,
  DiagnosticMode,
  InspectZone,
  LemTwinSceneDebugHandle,
  SceneViewMode,
} from "./types.js";
import {
  getSpatialV4SceneBridgeSnapshot,
  registerSpatialGlbSceneExporter,
  subscribeSpatialV4SceneBridge,
  type SpatialV4SceneBridgeSnapshot,
} from "./useSpatialStudioState.js";

export interface BasinSceneSyncPayload {
  readonly basin: TwinBasinConfig;
  readonly study: TwinStudyConfig;
  readonly multilayerSpec: SpecCoupeDigueMulticoucheDto;
  readonly probes: readonly TwinProbePosition[];
  readonly selectedProbeId: string | null;
  readonly activeZone: InspectZone;
  readonly hoveredZone: InspectZone | null;
  readonly sectionClipMode: SectionClipMode;
  readonly sectionClipOffsetZ: number;
  readonly sectionClipOffsetX: number;
  readonly renderProfileId: RenderProfileId;
  readonly paused: boolean;
  readonly spectrum: WaveSpectrumResponse | null;
  readonly backgroundHex: string;
  readonly sceneViewMode?: SceneViewMode;
  readonly diagnosticMode?: DiagnosticMode;
  readonly studyEvalResult?: StudyEvaluateResponse | null;
  readonly multilayerEvalResult?: MultilayerStructureResponse | null;
  readonly nlswEvalResult?: SolverNlsw1dResponse | null;
  readonly nlswPlaying?: boolean;
  readonly singularProbeIds?: readonly string[];
  readonly polarity?: "dark" | "light";
  readonly portTwinConfig?: PortTwinConfig1_1;
  readonly portTwinEval?: PortTwinEvaluation1_1 | null;
  readonly portSelectedEntity?: PortSelectedEntityId;
  readonly portHoveredEntity?: PortSelectedEntityId | null;
  readonly sbgPortPose?: SbgSixDofPose | null;
  readonly spatialProject?: SpatialDomainProjectConfig;
  readonly spatialSolverResult?: Domain2DBinaryResult | null;
  readonly spatialSelectedTarget?: SpatialSelectedTarget;
  readonly spatialHoveredTarget?: SpatialSelectedTarget | null;
  readonly spatialWaveGauges?: readonly SpatialWaveGaugeItem[];
  readonly gaugePlacementArmed?: boolean;
}

export type OuvrageTransformPatch = Partial<
  Pick<
    SpatialOuvrageItem,
    "cxM" | "czM" | "longueurM" | "largeurM" | "angleDeg" | "sommetsXZ"
  >
>;

export interface BasinSceneCallbacks {
  readonly onSelectZone: (zone: InspectZone, probeId: string | null) => void;
  readonly onHoverZone: (zone: InspectZone | null, probeId: string | null) => void;
  readonly onSelectPortEntity?: (entity: PortSelectedEntityId) => void;
  readonly onHoverPortEntity?: (entity: PortSelectedEntityId | null) => void;
  readonly onSelectSpatialTarget?: (target: SpatialSelectedTarget) => void;
  readonly onHoverSpatialTarget?: (target: SpatialSelectedTarget | null) => void;
  readonly onTransformOuvrage?: (
    id: string,
    patch: OuvrageTransformPatch,
    commit: boolean,
  ) => void;
  readonly onDragReadoutChange?: (readout: DragDepthReadout | null) => void;
  readonly onPlaceWaveGauge?: (xM: number, zM: number) => void;
  readonly onMoveWaveGauge?: (id: number, xM: number, zM: number) => void;
  readonly onMoveProbe?: (probeId: string, xBasinM: number, zBasinM: number) => void;
  readonly onDiagnosticPins?: (pins: readonly FlumeDiagnosticPin[]) => void;
  readonly onLiveTelemetry?: (sample: FlumeLiveTelemetrySample) => void;
  readonly onFpsSample: (fps: number | null) => void;
  readonly onClipStateChange: (state: SectionClipState) => void;
  readonly onProfileFallback?: (profile: RenderProfileId) => void;
}

export function computeBasinCameraFraming(
  basin: { lengthM: number; widthM: number; originX: number; originZ: number; waterLevelY: number },
  aspect = 1.6,
): {
  fov: number;
  position: [number, number, number];
  target: [number, number, number];
} {
  const span = Math.max(basin.lengthM, basin.widthM * 1.15);
  const centerX = basin.originX + basin.lengthM * 0.5;
  const safeAspect = Math.max(0.75, Number.isFinite(aspect) && aspect > 0 ? aspect : 1.6);
  const narrowPullback = safeAspect < 1.35 ? 1.35 / safeAspect : 1.0;
  return {
    fov: 42,
    position: [
      centerX - span * 0.72 * narrowPullback,
      Math.max(6.5, span * 0.46 * narrowPullback),
      basin.originZ + Math.max(9.5, span * 1.02 * narrowPullback),
    ],
    target: [centerX - basin.lengthM * 0.03, basin.waterLevelY + 0.05, basin.originZ],
  };
}

function detectGpuTier(): { isSoftware: boolean; isLegacyOrIntegrated: boolean } {
  try {
    const probeCanvas = document.createElement("canvas");
    const gl = probeCanvas.getContext("webgl2") ?? probeCanvas.getContext("webgl");
    if (!gl) return { isSoftware: false, isLegacyOrIntegrated: false };
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererStr = String(
      dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    );
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    const isSoftware = /swiftshader|llvmpipe|softpipe|software|microsoft basic/i.test(rendererStr);
    // Keep hardware MSAA & 1024 shadows active when running on dedicated NVIDIA GeForce GPUs;
    // only disable heavy passes on Intel HD integrated graphics or software rasterizers.
    const isLegacyOrIntegrated =
      isSoftware || /intel.*hd graphics|mali|adreno/i.test(rendererStr);
    return { isSoftware, isLegacyOrIntegrated };
  } catch {
    return { isSoftware: false, isLegacyOrIntegrated: false };
  }
}

export class BasinSceneController {
  private readonly host: HTMLElement;
  private readonly callbacks: BasinSceneCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly isLegacyGpu: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly environment: LabHallEnvironmentHandle;
  private readonly raycaster = new THREE.Raycaster();
  private readonly perfGuard: PerformanceGuard;
  private readonly resizeObserver: ResizeObserver;

  private lighting: LightingHandle;
  private spatialScene!: SpatialDomainScene3D;
  private portScene!: PortTwinScene3D;
  private flumeScene!: GlassFlumeScene3D;
  private tank!: GraduatedBasinTankHandle;
  private water!: BasinWaterEngine;
  private wavemaker!: WavemakerDriver;
  private probeArray!: WaveProbeArray3D;
  private clipController!: SectionClipController;
  private pinSyncAccumMs = 0;
  private telemetryAccumMs = 0;

  private activeBoxHelper: THREE.Box3Helper | null = null;
  private hoverBoxHelper: THREE.Box3Helper | null = null;

  private rafId: number | null = null;
  private lastTickMs = 0;
  private simTimeSec = 0;
  private fpsAccumMs = 0;
  private fpsFrames = 0;
  private currentFps: number | null = null;
  private disposed = false;

  private pointerDownPos: { x: number; y: number; button: number } | null = null;
  private draggingProbeId: string | null = null;
  private draggingWaveGaugeId: number | null = null;
  private adaptiveDprScale = 1.0;
  private draggingOuvrageGizmo: {
    ouvrageId: string;
    mode: StructureGizmoMode;
    vertexIndex?: number;
    startOuv: SpatialOuvrageItem;
    grabOffsetX: number;
    grabOffsetZ: number;
    anchorX: number;
    anchorZ: number;
    planeY: number;
    moved: boolean;
    lastPatch: OuvrageTransformPatch | null;
  } | null = null;
  private lastDomainFramingSig = "";
  private readonly dragWaterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly dragIntersectPt = new THREE.Vector3();
  private lastHoverCheckMs = 0;

  private cameraTween: {
    startMs: number;
    durationMs: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
  } | null = null;

  private currentState: BasinSceneSyncPayload;
  private v4BridgeSnap: SpatialV4SceneBridgeSnapshot = getSpatialV4SceneBridgeSnapshot();
  private readonly unsubscribeV4Bridge: () => void;
  private currentStructureKey = "";
  private currentBasinSignature = "";
  private currentSeaSignature = "";
  private currentProbesSignature = "";

  constructor(
    host: HTMLElement,
    initial: BasinSceneSyncPayload,
    callbacks: BasinSceneCallbacks,
  ) {
    this.host = host;
    this.callbacks = callbacks;
    this.currentState = initial;
    const gpuTier = detectGpuTier();
    this.isSoftwareGl = gpuTier.isSoftware;
    this.isLegacyGpu = gpuTier.isLegacyOrIntegrated;

    const profile = RENDER_PROFILES[initial.renderProfileId];
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isLegacyGpu && profile.antialias,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    applyRenderProfile(this.renderer, profile);
    if (this.isSoftwareGl || this.isLegacyGpu) {
      this.renderer.shadowMap.enabled = false;
      this.renderer.setPixelRatio(1);
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = "basin-viewport-canvas";
    this.host.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.applySceneBackground(initial.backgroundHex);

    this.environment = createLabHallEnvironment(this.renderer, profile.waterQuality);
    this.scene.environment = this.environment.environment;

    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 3200);
    this.renderer.localClippingEnabled = true;
    this.renderer.setSize(width, height, false);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.screenSpacePanning = false;
    this.controls.zoomToCursor = true;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 1250;

    const isPortInit = (initial.sceneViewMode ?? "port_1_1") === "port_1_1";
    this.lighting = createLighting(this.scene, isPortInit ? 420 : 42, {
      shadowExtentM: isPortInit ? 460 : 48,
      shadowMapSize: this.isSoftwareGl || this.isLegacyGpu ? 512 : profile.shadowMapSize,
      castShadow: !this.isSoftwareGl && !this.isLegacyGpu && profile.shadowMap,
    });

    this.spatialScene = new SpatialDomainScene3D();
    this.scene.add(this.spatialScene.group);

    this.portScene = new PortTwinScene3D();
    this.scene.add(this.portScene.group);

    this.flumeScene = new GlassFlumeScene3D();
    this.scene.add(this.flumeScene.group);

    this.perfGuard = createPerformanceGuard({
      onFallback: (fallbackProfile) => {
        applyRenderProfile(this.renderer, fallbackProfile);
        this.callbacks.onProfileFallback?.(fallbackProfile.id);
      },
    });

    this.buildBasinSubtree(initial);
    this.syncFlumeAndModeVisibility(initial, true);
    this.syncZoneHelpers();
    this.attachPointerListeners();
    this.exposeDebugHandle();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.host);
    this.handleResize();

    registerSpatialGlbSceneExporter(() => this.exportActiveSceneGlb());
    this.unsubscribeV4Bridge = subscribeSpatialV4SceneBridge((nextSnap) => {
      const wasBench = Boolean(this.v4BridgeSnap.flatbedBenchmark?.active);
      const nowBench = Boolean(nextSnap.flatbedBenchmark?.active);
      this.v4BridgeSnap = nextSnap;
      if (this.disposed) return;
      if (this.isPortMode() && this.currentState.spatialProject) {
        this.spatialScene.sync({
          project: this.currentState.spatialProject,
          solverResult: this.currentState.spatialSolverResult ?? null,
          selectedTarget: this.currentState.spatialSelectedTarget ?? { kind: "ocean" },
          hoveredTarget: this.currentState.spatialHoveredTarget ?? null,
          sbgPose: this.currentState.sbgPortPose ?? null,
          polarity: this.currentState.polarity,
          waveGauges: this.currentState.spatialWaveGauges,
          visualLayerOverride: nextSnap.visualLayerOverride,
          flatbedBenchmark: nextSnap.flatbedBenchmark,
          arrivalPerfMs: performance.now(),
        });
        if (nowBench && !wasBench) {
          this.frameCameraToFlatbedBenchmark();
        }
      }
    });

    this.lastTickMs = performance.now();
    this.animate(this.lastTickMs);
  }

  private frameCameraToFlatbedBenchmark(): void {
    const sp = this.currentState.spatialProject;
    const spanX = sp ? sp.largeurDomaineXM : 400;
    this.cameraTween = {
      startMs: performance.now(),
      durationMs: 360,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(0, Math.max(44, spanX * 0.13), Math.max(150, spanX * 0.41)),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(0, 6.5, -5.0),
    };
  }

  private applySceneBackground(hex: string, isPortMode = true, domainSpanM = 900): void {
    const fallback = isPortMode ? "#152638" : "#121c2a";
    const color = new THREE.Color(hex || fallback);
    if (isPortMode && color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.12) {
      color.setHex(0x16293d);
    }
    this.scene.background = color;
    this.scene.fog = isPortMode
      ? new THREE.Fog(color.getHex(), Math.max(240, domainSpanM * 0.72), Math.max(950, domainSpanM * 2.8))
      : new THREE.Fog(color.getHex(), 75, 240);
  }

  private computeBasinSignature(basin: TwinBasinConfig): string {
    return `${basin.enclosureId ?? "CustomBasin"}|${basin.lengthM}|${basin.widthM}|${basin.waterDepthModeleM}`;
  }

  private computeStructureSignature(
    study: TwinStudyConfig,
    basin: TwinBasinConfig,
    multilayerSpec: SpecCoupeDigueMulticoucheDto,
    diagnosticMode?: DiagnosticMode,
    utilizationBucket?: string,
  ): string {
    return JSON.stringify({
      s: study.structure,
      m: multilayerSpec,
      scale: basin.scaleDenominator,
      enclosure: basin.enclosureId,
      dm: diagnosticMode ?? "heatmap",
      ub: utilizationBucket ?? "na",
    });
  }

  private computeSeaSignature(
    study: TwinStudyConfig,
    basin: TwinBasinConfig,
    spectrum: WaveSpectrumResponse | null,
  ): string {
    return JSON.stringify({
      hm0: study.seaState.hm0ProtoM,
      tp: study.seaState.tpProtoS,
      beta: study.seaState.betaDeg,
      gamma: study.seaState.gamma,
      parois: study.seaState.parois,
      kr: study.seaState.kr,
      zh: study.seaState.niveauZhM,
      scale: basin.scaleDenominator,
      depth: basin.waterDepthModeleM,
      dir: basin.directional,
      specId: spectrum ? `${spectrum.hm0_modele_m}:${spectrum.composantes.length}` : null,
    });
  }

  private computeProbesSignature(probes: readonly TwinProbePosition[]): string {
    return JSON.stringify(probes);
  }

  private buildBasinSubtree(payload: BasinSceneSyncPayload): void {
    const { basin, study, probes, renderProfileId } = payload;
    const profile = RENDER_PROFILES[renderProfileId];
    const safeDepth = basin.waterDepthModeleM > 0 && Number.isFinite(basin.waterDepthModeleM) ? basin.waterDepthModeleM : 1.0;
    const safeLen = basin.lengthM > 0 && Number.isFinite(basin.lengthM) ? basin.lengthM : 36.3;
    const safeWid = basin.widthM > 0 && Number.isFinite(basin.widthM) ? basin.widthM : 26.0;
    const paroisAbs = study.seaState.parois === "Absorbantes";

    const diagInit = this.flumeScene.getDiagnostics();
    const initUtil = diagInit ? diagInit.utilization : undefined;
    const structure3D = mapStudyStructureTo3D(
      study.structure,
      basin,
      payload.multilayerSpec,
      payload.diagnosticMode ?? "heatmap",
      initUtil,
    );

    this.tank = createGraduatedBasinTank({
      presetId: basin.enclosureId ?? "LemN01Musoir",
      lengthM: safeLen,
      widthM: safeWid,
      depthM: safeDepth,
      includeLabHall: true,
      viewingWindows: true,
      absorptionBeach: paroisAbs,
      sideAbsorbers: paroisAbs && safeWid > 3,
      structure: structure3D,
    });
    this.scene.add(this.tank.group);

    this.water = createBasinWaterEngine({
      lengthM: this.tank.lengthM,
      widthM: this.tank.widthM,
      modelLengthM: this.tank.lengthM,
      floorY: this.tank.floorY,
      waterLevelY: this.tank.waterLevelY,
      waterDepthM: this.tank.depthM,
      originX: this.tank.originX,
      originZ: this.tank.originZ,
      envMap: this.environment.cubeTexture,
      quality: this.isSoftwareGl ? "field" : profile.waterQuality,
      planarReflection: false,
      caustics: !this.isSoftwareGl && profile.caustics,
      foam: profile.foam,
    });
    this.water.mesh.position.set(
      this.tank.originX + this.tank.lengthM * 0.5,
      this.tank.waterLevelY,
      this.tank.originZ,
    );
    this.water.setKeyDirection(this.environment.keyDirection);
    const structHandle = this.tank.getTestStructure();
    this.water.setContactFootprints(structHandle ? structHandle.footprints : []);
    this.scene.add(this.water.mesh);

    this.wavemaker = new WavemakerDriver({
      type: "piston",
      originX: this.tank.originX,
      originZ: this.tank.originZ,
      widthM: this.tank.widthM,
      waterDepthM: this.tank.depthM,
      floorY: this.tank.floorY,
      waveAngleDeg: study.seaState.betaDeg,
      showDirectionIndicator: true,
    });
    this.scene.add(this.wavemaker.group);

    this.probeArray = new WaveProbeArray3D({
      probes: mapTwinProbesTo3D(probes),
      basinLengthM: this.tank.lengthM,
      basinWidthM: this.tank.widthM,
      originX: this.tank.originX,
      originZ: this.tank.originZ,
      waterLevelY: this.tank.waterLevelY,
      floorY: this.tank.floorY,
      showLabels: true,
    });
    this.probeArray.setSelectedProbe(payload.selectedProbeId);
    this.scene.add(this.probeArray.group);

    this.clipController = new SectionClipController({
      bounds: {
        minX: this.tank.originX - 0.5,
        maxX: this.tank.originX + this.tank.lengthM + 0.5,
        minY: this.tank.floorY - 0.2,
        maxY: this.tank.waterLevelY + 1.2,
        minZ: this.tank.originZ - this.tank.widthM * 0.5 - 0.5,
        maxZ: this.tank.originZ + this.tank.widthM * 0.5 + 0.5,
      },
      showGuides: true,
    });
    this.clipController.attach({
      renderer: this.renderer,
      waterEngine: this.water,
      targetRoot: this.tank.group,
    });
    this.clipController.registerSubtreeMaterials(this.wavemaker.group);
    this.scene.add(this.clipController.group);

    this.applyClipSettings(payload);
    this.syncStructureWaterBarrier();
    this.applyWaveAndConditioning(payload);

    this.currentBasinSignature = this.computeBasinSignature(basin);
    const ubInit =
      typeof initUtil === "number" ? (initUtil > 1.0 ? "fail" : initUtil > 0.78 ? "warn" : "safe") : "na";
    this.currentStructureKey = this.computeStructureSignature(
      study,
      basin,
      payload.multilayerSpec,
      payload.diagnosticMode,
      ubInit,
    );
    this.currentProbesSignature = this.computeProbesSignature(probes);
    this.currentSeaSignature = this.computeSeaSignature(study, basin, payload.spectrum);
  }

  private disposeBasinSubtree(): void {
    this.clearZoneHelpers();
    this.clipController.dispose();
    this.probeArray.dispose();
    this.wavemaker.dispose();
    this.water.dispose();
    this.tank.dispose();
  }

  private isPortMode(payload: BasinSceneSyncPayload = this.currentState): boolean {
    return (payload.sceneViewMode ?? "port_1_1") === "port_1_1";
  }

  private isFlumeMode(payload: BasinSceneSyncPayload = this.currentState): boolean {
    return (payload.sceneViewMode ?? "port_1_1") === "flume";
  }

  private mapFlumeProbes(probes: readonly TwinProbePosition[]): FlumeProbeInput[] {
    return probes.map((p) => {
      if (p.typeCapteur.kind === "capteur_pression_wall") {
        return {
          id: p.id,
          label: p.label,
          kind: "capteur_pression_wall",
          role: p.role,
          xBasinM: p.xBasinM,
          zBasinM: p.zBasinM,
          zElevationM: p.typeCapteur.z_m,
        };
      }
      if (p.typeCapteur.kind === "bac_franchissement") {
        return {
          id: p.id,
          label: p.label,
          kind: "bac_franchissement",
          role: p.role,
          xBasinM: p.xBasinM,
          zBasinM: p.zBasinM,
        };
      }
      return {
        id: p.id,
        label: p.label,
        kind: "sonde_resistive",
        role: p.role,
        xBasinM: p.xBasinM,
        zBasinM: p.zBasinM,
      };
    });
  }

  private syncFlumeAndModeVisibility(payload: BasinSceneSyncPayload, reframeCamera: boolean): void {
    const portOn = this.isPortMode(payload);
    const flumeOn = this.isFlumeMode(payload);
    const basinOn = !portOn && !flumeOn;
    const useSpatial = Boolean(portOn && payload.spatialProject);

    this.spatialScene.group.visible = useSpatial;
    this.portScene.group.visible = portOn && !useSpatial;
    this.flumeScene.group.visible = flumeOn;
    this.tank.group.visible = basinOn;
    this.water.mesh.visible = basinOn;
    this.wavemaker.group.visible = basinOn;
    this.probeArray.group.visible = basinOn;
    this.clipController.group.visible = basinOn;

    const domainSpanM = payload.spatialProject
      ? Math.max(payload.spatialProject.largeurDomaineXM, payload.spatialProject.longueurDomaineZM)
      : 900;
    this.applySceneBackground(payload.backgroundHex, portOn, domainSpanM);

    let domainChanged = false;
    if (useSpatial && payload.spatialProject) {
      const sp = payload.spatialProject;
      const domSig = `${sp.terrain?.reference.sha256 ?? ""}:${sp.typeProjet}:${sp.largeurDomaineXM.toFixed(0)}:${sp.longueurDomaineZM.toFixed(0)}`;
      if (domSig !== this.lastDomainFramingSig) {
        domainChanged = this.lastDomainFramingSig.length > 0;
        this.lastDomainFramingSig = domSig;
      }
      this.controls.maxDistance = Math.max(950, domainSpanM * 2.35);
      this.camera.far = Math.max(3600, domainSpanM * 5.2);
      this.camera.updateProjectionMatrix();

      this.spatialScene.sync({
        project: sp,
        solverResult: payload.spatialSolverResult ?? null,
        selectedTarget: payload.spatialSelectedTarget ?? { kind: "ocean" },
        hoveredTarget: payload.spatialHoveredTarget ?? null,
        sbgPose: payload.sbgPortPose ?? null,
        polarity: payload.polarity,
        waveGauges: payload.spatialWaveGauges,
        visualLayerOverride: this.v4BridgeSnap.visualLayerOverride,
        flatbedBenchmark: this.v4BridgeSnap.flatbedBenchmark,
        arrivalPerfMs: performance.now(),
      });
    } else if (portOn && payload.portTwinConfig) {
      this.portScene.sync({
        config: payload.portTwinConfig,
        evaluation: payload.portTwinEval ?? null,
        selectedEntity: payload.portSelectedEntity ?? "quai_nord",
        hoveredEntity: payload.portHoveredEntity ?? null,
        sbgPose: payload.sbgPortPose ?? null,
        polarity: payload.polarity,
      });
    } else {
      this.flumeScene.sync({
        structure: payload.study.structure,
        multilayerSpec: payload.multilayerSpec,
        hm0M: payload.study.seaState.hm0ProtoM,
        tpS: payload.study.seaState.tpProtoS,
        betaDeg: payload.study.seaState.betaDeg,
        gamma: payload.study.seaState.gamma,
        depthPiedM: payload.study.seaState.hPiedProtoM,
        niveauZhM: payload.study.seaState.niveauZhM,
        qAdmissibleLsM: payload.study.qAdmissibleLsM,
        sfCaissonMin: payload.study.sfCaissonMin,
        diagnosticMode: payload.diagnosticMode ?? "heatmap",
        studyEval: payload.studyEvalResult ?? null,
        multilayerEval: payload.multilayerEvalResult ?? null,
        nlswEval: payload.nlswEvalResult ?? null,
        probes: this.mapFlumeProbes(payload.probes),
        basinLengthM: payload.basin.lengthM,
        basinWidthM: payload.basin.widthM,
        scaleDenominator: payload.basin.scaleDenominator,
        selectedProbeId: payload.selectedProbeId,
        singularProbeIds: payload.singularProbeIds,
        polarity: payload.polarity,
      });
    }

    if (!flumeOn && this.callbacks.onDiagnosticPins) {
      this.callbacks.onDiagnosticPins([]);
    }

    if (reframeCamera || domainChanged) {
      if (portOn) {
        this.cameraTween = null;
        this.camera.fov = 40;
        this.camera.near = 0.8;
        this.camera.far = Math.max(3600, domainSpanM * 5.2);
        this.camera.updateProjectionMatrix();
        if (this.v4BridgeSnap.flatbedBenchmark?.active) {
          this.camera.position.set(0, Math.max(44, domainSpanM * 0.13), Math.max(150, domainSpanM * 0.41));
          this.controls.target.set(0, 6.5, -5.0);
        } else if (payload.spatialProject?.terrain) {
          const frame = this.frameSurvey(payload.spatialProject);
          this.camera.position.copy(frame.position);
          this.controls.target.copy(frame.target);
        } else if (payload.spatialProject && payload.spatialProject.typeProjet === "barrage_hydraulique") {
          // Frame from downstream/oblique looking up at the Creager spillway chute, USBR jump, and upstream reservoir!
          this.camera.position.set(domainSpanM * 0.34, domainSpanM * 0.22, domainSpanM * 0.42);
          this.controls.target.set(0, -0.5, 4);
        } else {
          this.camera.position.set(domainSpanM * 0.28, domainSpanM * 0.24, -domainSpanM * 0.42);
          this.controls.target.set(0, 2.5, domainSpanM * 0.05);
        }
        this.controls.update();
      } else if (flumeOn) {
        this.cameraTween = null;
        this.camera.fov = 42;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(-12, 13.5, 68);
        this.controls.target.set(-11, -1.8, 0);
        this.controls.update();
      } else {
        this.frameCameraToBasin();
      }
    }
  }

  private frameSurvey(project: SpatialDomainProjectConfig) {
    const span = Math.max(project.largeurDomaineXM, project.longueurDomaineZM);
    const ref = project.terrain!.reference;
    const radius = Math.max(span, ref.max_zh_m - ref.min_zh_m);
    const target = new THREE.Vector3(-0.22 * radius, (ref.min_zh_m + ref.max_zh_m) / 2, -0.025 * radius);
    const position = target.clone().add(new THREE.Vector3(0.35, 0.72, -0.90)
      .multiplyScalar(radius * Math.max(1.2, 2.09 / this.camera.aspect)));
    return { target, position };
  }

  private frameCameraToBasin(): void {
    const framing = computeBasinCameraFraming(this.tank, this.camera.aspect);
    this.cameraTween = null;
    this.camera.fov = framing.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(...framing.position);
    this.controls.target.set(...framing.target);
    this.controls.update();
  }

  /**
   * Smoothly flies the camera to a curated hydraulic-laboratory vantage point,
   * adapting automatically between Prototype Glass Flume and Full 3D Basin modes.
   */
  public setCameraPreset(preset: BasinCameraPresetId): void {
    if (!this.tank) return;
    let toPos: THREE.Vector3;
    let toTarget: THREE.Vector3;

    if (this.isPortMode()) {
      const sp = this.currentState.spatialProject;
      const span = sp ? Math.max(sp.largeurDomaineXM, sp.longueurDomaineZM) : 900;
      const selTarget = this.currentState.spatialSelectedTarget;
      const selOuv =
        sp && selTarget && selTarget.kind === "ouvrage"
          ? sp.ouvrages.find((o) => o.id === selTarget.id)
          : sp && sp.ouvrages.length > 0
            ? sp.ouvrages[0]
            : null;
      const berthOuv =
        sp && sp.modules.navire6DOF
          ? sp.ouvrages.find((o) => o.id === sp.navire.quaiId)
          : null;

      if (preset === "wavemaker_closeup") {
        toPos = new THREE.Vector3(span * 0.24, span * 0.14, -span * 0.44);
        toTarget = new THREE.Vector3(0, 0, -span * 0.16);
      } else if (preset === "structure_closeup" || preset === "side_glass" || preset === "port_quay_nord") {
        const cx = selOuv ? selOuv.cxM : 0;
        const cz = selOuv ? selOuv.czM : 0;
        const zoomSpan = selOuv ? Math.max(55, selOuv.longueurM * 0.62) : span * 0.22;
        toPos = new THREE.Vector3(cx + zoomSpan * 0.65, zoomSpan * 0.44, cz - zoomSpan * 0.78);
        toTarget = new THREE.Vector3(cx, 1.5, cz);
      } else if (preset === "port_vessel_6dof" && berthOuv && sp) {
        const frame = resolveQuayFrame2D(sp, berthOuv);
        const ship = vesselClassSpecs(sp.navire.classe);
        const reach = frame.halfB + ship.beamM * 0.55 + 6.4;
        const distance = ship.loaM * Math.max(1.06, 2.21 / this.camera.aspect);
        // Leave the starboard inspector clear at the standard desktop framing.
        const offset = distance * this.camera.aspect * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 0.14;
        const dx = 0.8 * frame.berthNx - 0.6 * frame.tangentX;
        const dz = 0.8 * frame.berthNz - 0.6 * frame.tangentZ;
        toTarget = new THREE.Vector3(
          berthOuv.cxM + reach * frame.berthNx + offset * dz,
          sp.niveauEauZhM + ship.draftM,
          berthOuv.czM + reach * frame.berthNz - offset * dx,
        );
        toPos = toTarget.clone().addScaledVector(new THREE.Vector3(dx, 0.31, dz), distance);
      } else if (preset === "top_probes") {
        toPos = new THREE.Vector3(0, span * 0.86, 4);
        toTarget = new THREE.Vector3(0, 0, 0);
      } else if (sp?.terrain) {
        const frame = this.frameSurvey(sp);
        toPos = frame.position;
        toTarget = frame.target;
      } else if (sp && sp.typeProjet === "barrage_hydraulique") {
        toPos = new THREE.Vector3(span * 0.34, span * 0.22, span * 0.42);
        toTarget = new THREE.Vector3(0, -0.5, 4);
      } else {
        toPos = new THREE.Vector3(span * 0.28, span * 0.24, -span * 0.42);
        toTarget = new THREE.Vector3(0, 2.5, span * 0.05);
      }
    } else if (this.isFlumeMode()) {
      const diag = this.flumeScene.getDiagnostics();
      const extraRc = diag ? Math.max(0, diag.rcM - 9.0) : 0;
      if (preset === "side_glass") {
        toTarget = new THREE.Vector3(-10, -2.0 + extraRc * 0.35, 0);
        toPos = new THREE.Vector3(-10, -0.5 + extraRc * 0.35, 58 + extraRc * 1.45);
      } else if (preset === "structure_closeup") {
        toTarget = new THREE.Vector3(-3, 1.2 + extraRc * 0.45, 0);
        toPos = new THREE.Vector3(-22, 10.5 + extraRc * 0.65, 29 + extraRc * 1.15);
      } else if (preset === "top_probes") {
        toTarget = new THREE.Vector3(-24, 0, 0);
        toPos = new THREE.Vector3(-24, 58 + extraRc * 0.8, 4);
      } else if (preset === "wavemaker_closeup") {
        toTarget = new THREE.Vector3(-44, 0, 0);
        toPos = new THREE.Vector3(-22, 12, 32);
      } else {
        toTarget = new THREE.Vector3(-11, -1.8 + extraRc * 0.32, 0);
        toPos = new THREE.Vector3(-12, 13.5 + extraRc * 0.55, 68 + extraRc * 1.55);
      }
    } else {
      const len = this.tank.lengthM;
      const wid = this.tank.widthM;
      const centerX = this.tank.originX + len * 0.5;
      const waterY = this.tank.waterLevelY;
      const struct = this.tank.getTestStructure();
      const structX = struct ? struct.centerX : this.tank.originX + len * 0.82;

      if (preset === "side_glass") {
        const spanDist = Math.max(4.5, wid * 0.82 + Math.min(18, len * 0.42));
        toTarget = new THREE.Vector3(structX - len * 0.14, waterY - this.tank.depthM * 0.25, this.tank.originZ);
        toPos = new THREE.Vector3(toTarget.x, waterY + Math.max(0.8, wid * 0.08), this.tank.originZ + spanDist);
      } else if (preset === "top_probes") {
        const h = Math.max(11, Math.max(len, wid) * 1.12);
        toTarget = new THREE.Vector3(centerX, waterY, this.tank.originZ);
        toPos = new THREE.Vector3(centerX, waterY + h, this.tank.originZ + 0.85);
      } else if (preset === "structure_closeup") {
        const dist = Math.max(3.6, Math.min(14, Math.max(wid * 0.52, 4.5)));
        toTarget = new THREE.Vector3(structX, waterY + 0.15, this.tank.originZ);
        toPos = new THREE.Vector3(structX - dist * 0.85, waterY + dist * 0.52, this.tank.originZ + dist * 0.78);
      } else if (preset === "wavemaker_closeup") {
        const dist = Math.max(3.8, Math.min(15, Math.max(wid * 0.58, 4.8)));
        toTarget = new THREE.Vector3(this.tank.originX + Math.min(3.5, len * 0.12), waterY + 0.1, this.tank.originZ);
        toPos = new THREE.Vector3(this.tank.originX + dist * 0.72, waterY + dist * 0.5, this.tank.originZ + dist * 0.85);
      } else {
        const framing = computeBasinCameraFraming(this.tank, this.camera.aspect);
        toPos = new THREE.Vector3(...framing.position);
        toTarget = new THREE.Vector3(...framing.target);
      }
    }

    this.cameraTween = {
      startMs: performance.now(),
      durationMs: 340,
      fromPos: this.camera.position.clone(),
      toPos,
      fromTarget: this.controls.target.clone(),
      toTarget,
    };
  }

  private clampCameraToHall(): void {
    if (this.isPortMode()) {
      const sp = this.currentState.spatialProject;
      const halfX = sp ? sp.largeurDomaineXM * 0.56 : 480;
      const halfZ = sp ? sp.longueurDomaineZM * 0.56 : 380;
      this.controls.target.x = Math.max(-halfX, Math.min(halfX, this.controls.target.x));
      this.controls.target.z = Math.max(-halfZ, Math.min(halfZ, this.controls.target.z));
      this.controls.target.y = Math.max(-140, Math.min(95, this.controls.target.y));
      const minCamY = sp && sp.typeProjet === "station_dessalement" ? -28 : 2.2;
      if (this.camera.position.y < minCamY) {
        this.camera.position.y = minCamY;
      }
      return;
    }
    if (this.isFlumeMode()) {
      this.controls.target.x = Math.max(-48, Math.min(28, this.controls.target.x));
      this.controls.target.z = Math.max(-20, Math.min(20, this.controls.target.z));
      this.controls.target.y = Math.max(-22, Math.min(18, this.controls.target.y));
      if (this.camera.position.y < -18) {
        this.camera.position.y = -18;
      }
      return;
    }
    if (!this.tank) return;
    const minY = this.tank.floorY - 0.35;
    const maxY = this.tank.waterLevelY + 4.2;
    const padX = Math.max(12, this.tank.lengthM * 0.65);
    const padZ = Math.max(12, this.tank.widthM * 0.8);
    const cx = this.tank.originX + this.tank.lengthM * 0.5;
    this.controls.target.x = Math.max(cx - padX, Math.min(cx + padX, this.controls.target.x));
    this.controls.target.z = Math.max(this.tank.originZ - padZ, Math.min(this.tank.originZ + padZ, this.controls.target.z));
    this.controls.target.y = Math.max(minY, Math.min(maxY, this.controls.target.y));

    const floorFloorY = this.tank.hallArchitecture ? this.tank.hallArchitecture.hallFloorY : this.tank.floorY - 0.2;
    if (this.camera.position.y < floorFloorY + 0.35) {
      this.camera.position.y = floorFloorY + 0.35;
    }
  }

  private applyWaveAndConditioning(payload: BasinSceneSyncPayload): void {
    const { study, basin, spectrum } = payload;
    const scale = basin.scaleDenominator > 0 ? basin.scaleDenominator : 60;
    const betaDeg = basin.directional === false ? 0 : study.seaState.betaDeg;
    const parois = study.seaState.parois;
    const kr = study.seaState.kr;
    const effectiveDepth = Math.max(
      0.08,
      this.tank.depthM + prototypeToModelLength(study.seaState.niveauZhM, scale),
    );

    this.tank.setPassiveAbsorbers({
      endBeach: parois === "Absorbantes",
      sideWalls: parois === "Absorbantes" && this.tank.widthM > 3,
    });
    this.wavemaker.setWaveAngleDeg(betaDeg);

    if (spectrum && spectrum.composantes.length > 0) {
      this.water.setWaveSpectrum(spectrum, {
        waveAngleDeg: betaDeg,
        parois,
        kr,
        basinLengthM: this.tank.lengthM,
        originX: this.tank.originX,
        originZ: this.tank.originZ,
        waterDepthM: effectiveDepth,
      });
    } else if (
      study.seaState.hm0ProtoM !== null &&
      study.seaState.hm0ProtoM > 0 &&
      study.seaState.tpProtoS !== null &&
      study.seaState.tpProtoS > 0
    ) {
      this.water.setJonswapSeaState({
        hsM: prototypeToModelLength(study.seaState.hm0ProtoM, scale),
        tpS: prototypeToModelTime(study.seaState.tpProtoS, scale),
        waterDepthM: effectiveDepth,
        gamma: study.seaState.gamma,
        directionDeg: betaDeg,
        directionalSpreadDeg: basin.directional === false ? 0 : 12,
        componentCount: 36,
        basinLengthM: this.tank.lengthM,
        originX: this.tank.originX,
        originZ: this.tank.originZ,
        parois,
        kr,
      });
    } else {
      this.water.setCalmWater();
    }

    if (study.seaState.tpProtoS !== null && study.seaState.tpProtoS > 0) {
      const tpMod = prototypeToModelTime(study.seaState.tpProtoS, scale);
      const omega = (2 * Math.PI) / Math.max(0.05, tpMod);
      const k = solveDispersionWaveNumber(omega, effectiveDepth);
      const waveLengthM = k && k > 0 ? (2 * Math.PI) / k : Math.sqrt(WATER_GRAVITY * effectiveDepth) * tpMod;
      if (Number.isFinite(waveLengthM) && waveLengthM > 0) {
        this.probeArray.applyConditioning(waveLengthM, betaDeg);
      }
    }
  }

  private applyClipSettings(payload: BasinSceneSyncPayload): void {
    const mode = payload.sectionClipMode;
    const longOn = mode === "longitudinal" || mode === "both";
    const transOn = mode === "transverse" || mode === "both";
    this.clipController.setLongitudinalCut(payload.sectionClipOffsetZ, -1, longOn);
    this.clipController.setTransverseCut(payload.sectionClipOffsetX, -1, transOn);
    this.callbacks.onClipStateChange(this.clipController.getState());
  }

  sync(next: BasinSceneSyncPayload): void {
    if (this.disposed) return;
    const prev = this.currentState;
    this.currentState = next;

    if (prev.backgroundHex !== next.backgroundHex) {
      this.applySceneBackground(next.backgroundHex);
    }

    if (prev.renderProfileId !== next.renderProfileId) {
      const profile = RENDER_PROFILES[next.renderProfileId];
      applyRenderProfile(this.renderer, profile);
      this.renderer.shadowMap.enabled = !this.isSoftwareGl && profile.shadowMap;
    }

    const prevMode = prev.sceneViewMode ?? "port_1_1";
    const nextMode = next.sceneViewMode ?? "port_1_1";
    if (
      prevMode !== nextMode ||
      prev.spatialProject?.typeProjet !== next.spatialProject?.typeProjet
    ) {
      this.cancelActiveDrag();
    }

    const nextBasinSig = this.computeBasinSignature(next.basin);
    if (nextBasinSig !== this.currentBasinSignature) {
      this.disposeBasinSubtree();
      this.lighting.dispose();
      const profile = RENDER_PROFILES[next.renderProfileId];
      this.lighting = createLighting(this.scene, 42, {
        shadowExtentM: 48,
        shadowMapSize: this.isSoftwareGl ? 512 : profile.shadowMapSize,
        castShadow: !this.isSoftwareGl && profile.shadowMap,
      });
      this.buildBasinSubtree(next);
      this.syncFlumeAndModeVisibility(next, true);
      this.syncZoneHelpers();
      this.exposeDebugHandle();
      return;
    }

    this.syncFlumeAndModeVisibility(next, prevMode !== nextMode);

    const diagCur = this.flumeScene.getDiagnostics();
    const curUtil = diagCur ? diagCur.utilization : undefined;
    const ubCur =
      typeof curUtil === "number" ? (curUtil > 1.0 ? "fail" : curUtil > 0.78 ? "warn" : "safe") : "na";
    const nextStructSig = this.computeStructureSignature(
      next.study,
      next.basin,
      next.multilayerSpec,
      next.diagnosticMode,
      ubCur,
    );
    const structChanged = nextStructSig !== this.currentStructureKey;
    if (structChanged) {
      const handle = this.tank.setTestStructure(
        mapStudyStructureTo3D(
          next.study.structure,
          next.basin,
          next.multilayerSpec,
          next.diagnosticMode ?? "heatmap",
          curUtil,
        ),
      );
      this.water.setContactFootprints(handle ? handle.footprints : []);
      if (handle) {
        this.clipController.registerSubtreeMaterials(handle.group);
      }
      this.syncStructureWaterBarrier();
      this.currentStructureKey = nextStructSig;
    }

    const nextProbesSig = this.computeProbesSignature(next.probes);
    const probesChanged = nextProbesSig !== this.currentProbesSignature;
    if (probesChanged) {
      this.probeArray.setProbes(mapTwinProbesTo3D(next.probes));
      this.currentProbesSignature = nextProbesSig;
      // Force conditioning refresh after probe list updates
      this.currentSeaSignature = "";
    }

    if (prev.selectedProbeId !== next.selectedProbeId) {
      this.probeArray.setSelectedProbe(next.selectedProbeId);
    }

    const nextSeaSig = this.computeSeaSignature(next.study, next.basin, next.spectrum);
    if (nextSeaSig !== this.currentSeaSignature) {
      this.applyWaveAndConditioning(next);
      this.currentSeaSignature = nextSeaSig;
    }

    if (
      prev.sectionClipMode !== next.sectionClipMode ||
      prev.sectionClipOffsetZ !== next.sectionClipOffsetZ ||
      prev.sectionClipOffsetX !== next.sectionClipOffsetX
    ) {
      this.applyClipSettings(next);
    }

    if (
      prev.activeZone !== next.activeZone ||
      prev.hoveredZone !== next.hoveredZone ||
      structChanged ||
      probesChanged
    ) {
      this.syncZoneHelpers();
    }
  }

  private syncStructureWaterBarrier(): void {
    const struct = this.tank?.getTestStructure();
    if (!struct || !this.water) return;
    if (struct.kind === "talus_musoir" || struct.kind === "caisson" || struct.kind === "barrage") {
      const barrierBasinX = struct.centerX - this.tank.originX;
      const halfSpanZ = struct.footprints.reduce((acc, fp) => Math.max(acc, fp.halfZ), this.tank.widthM * 0.45);
      // Emergent coastal breakwater / caisson blocks linear wave transmission behind crest (Kt ~ 0.04 residual)
      this.water.setStructureBarrier(barrierBasinX, 0.04, halfSpanZ);
    } else {
      this.water.clearStructureBarrier();
    }
  }

  /**
   * Drives the 3D free surface directly from a computed 1D NLSW finite-volume frame
   * (mapped from prototype coordinates to basin model metres via Froude scale).
   */
  public syncNlswFrame(
    frame: TrameNlsw1dDto | null,
    solverRes: SolverNlsw1dResponse | null,
    _scaleDenom: number,
    _niveauZhM: number,
    pinnedScrub = false,
  ): void {
    this.flumeScene?.syncNlswFrame(frame, solverRes, pinnedScrub);
    // In 3D Directional Basin mode (`this.water`), keep the GPU 40-component directional
    // JONSWAP + reflection + structure-barrier field active so waves propagate in 3D all
    // the way to the breakwater/musoir and match `probeArray.update(...)` exactly.
    this.water?.clearNlswWaveProfile();
  }

  /**
   * Exports the currently active 3D scene subtree as a binary glTF 2.0 (.glb) buffer
   * ready to open directly in Blender 4.x.
   */
  public async exportActiveSceneGlb(): Promise<ArrayBuffer | null> {
    const exporter = new GLTFExporter();
    const rootTarget = this.isPortMode()
      ? this.currentState.spatialProject
        ? this.spatialScene.group
        : this.portScene.group
      : this.isFlumeMode()
        ? this.flumeScene.group
        : this.tank.group;
    return new Promise<ArrayBuffer | null>((resolve) => {
      exporter.parse(
        rootTarget,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            resolve(null);
          }
        },
        () => resolve(null),
        { binary: true },
      );
    });
  }

  private getZoneRoot(zone: InspectZone): THREE.Object3D | null {
    switch (zone) {
      case "struct":
        return this.tank.getTestStructure()?.group ?? null;
      case "wave":
        return this.wavemaker.group;
      case "probes":
        return this.probeArray.group;
    }
  }

  private clearZoneHelpers(): void {
    if (this.activeBoxHelper) {
      this.activeBoxHelper.removeFromParent();
      this.activeBoxHelper.dispose();
      this.activeBoxHelper = null;
    }
    if (this.hoverBoxHelper) {
      this.hoverBoxHelper.removeFromParent();
      this.hoverBoxHelper.dispose();
      this.hoverBoxHelper = null;
    }
  }

  private syncZoneHelpers(): void {
    this.clearZoneHelpers();
    if (this.isPortMode() || this.isFlumeMode()) return;

    const activeRoot = this.getZoneRoot(this.currentState.activeZone);
    if (activeRoot) {
      const box = new THREE.Box3().setFromObject(activeRoot);
      if (!box.isEmpty()) {
        this.activeBoxHelper = new THREE.Box3Helper(box, 0x3b82f6);
        this.activeBoxHelper.name = "ACTIVE_ZONE_HELPER";
        this.scene.add(this.activeBoxHelper);
      }
    }

    if (this.currentState.hoveredZone && this.currentState.hoveredZone !== this.currentState.activeZone) {
      const hoverRoot = this.getZoneRoot(this.currentState.hoveredZone);
      if (hoverRoot) {
        const box = new THREE.Box3().setFromObject(hoverRoot);
        if (!box.isEmpty()) {
          this.hoverBoxHelper = new THREE.Box3Helper(box, 0x38bdf8);
          this.hoverBoxHelper.name = "HOVER_ZONE_HELPER";
          this.scene.add(this.hoverBoxHelper);
        }
      }
    }
  }

  private clientToNdc(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    return new THREE.Vector2(
      ((clientX - rect.left) / w) * 2 - 1,
      -((clientY - rect.top) / h) * 2 + 1,
    );
  }

  private raycastAtNdc(ndcX: number, ndcY: number) {
    if (this.isFlumeMode()) {
      this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
      const hits = this.raycaster.intersectObject(this.flumeScene.group, true);
      for (const hit of hits) {
        const allowHiddenPick = Boolean(hit.object.userData?.pickableHidden);
        if (!hit.object.visible && !allowHiddenPick) continue;
        let cur: THREE.Object3D | null = hit.object;
        while (cur) {
          const probeId = typeof cur.userData?.probeId === "string" ? cur.userData.probeId : null;
          if (probeId) {
            return { zone: "probes" as const, probeId, point: hit.point.clone(), distance: hit.distance };
          }
          if (cur.name === "FLUME_WAVEMAKER_GROUP") {
            return { zone: "wave" as const, probeId: null, point: hit.point.clone(), distance: hit.distance };
          }
          if (
            cur.name === "FLUME_STRUCTURE_GROUP" ||
            cur.name === "GODA_3D_PRESSURE_PRISM" ||
            cur.name === "FLUME_PILE_SCOUR_BED"
          ) {
            return { zone: "struct" as const, probeId: null, point: hit.point.clone(), distance: hit.distance };
          }
          cur = cur.parent;
        }
      }
      return null;
    }
    return raycastBasinZone(this.raycaster, this.camera, new THREE.Vector2(ndcX, ndcY), {
      probeArray: this.probeArray,
      wavemakerGroup: this.wavemaker.group,
      structGroup: this.tank.getTestStructure()?.group ?? null,
    });
  }

  /**
   * Closest parameter `tAxis` along a 3D unit axis `(axisOrigin, axisDir)` to the camera ray `(rayOrigin, rayDir)`,
   * with graceful plane fallback when the ray is nearly parallel (`denom < 1e-4`) to the axis.
   */
  private projectRayOnto3DSkewAxis(
    ray: THREE.Ray,
    axisOrigin: THREE.Vector3,
    axisDir: THREE.Vector3,
    fallbackPlaneY: number,
  ): number {
    const w0x = ray.origin.x - axisOrigin.x;
    const w0y = ray.origin.y - axisOrigin.y;
    const w0z = ray.origin.z - axisOrigin.z;
    const b = ray.direction.dot(axisDir);
    const denom = 1.0 - b * b;
    if (denom > 1e-4) {
      const d = ray.direction.x * w0x + ray.direction.y * w0y + ray.direction.z * w0z;
      const e = axisDir.x * w0x + axisDir.y * w0y + axisDir.z * w0z;
      return (b * d - e) / denom;
    }
    this.dragWaterPlane.constant = -fallbackPlaneY;
    const fb = new THREE.Vector3();
    if (ray.intersectPlane(this.dragWaterPlane, fb)) {
      return (fb.x - axisOrigin.x) * axisDir.x + (fb.z - axisOrigin.z) * axisDir.z;
    }
    return 0;
  }

  /**
   * Civil-CAD Object Snap (`OSnap`) + Isobath Snap (`-1,0 m`, `-1,3 m`, `-5 m`, `-10 m`, `-15 m`, `-20 m`).
   * Hold `Alt` to bypass snapping for free micro-placement.
   */
  private applyCoastalOSnap(
    sp: SpatialDomainProjectConfig,
    activeOuvId: string,
    rawX: number,
    rawZ: number,
    bypassSnap: boolean,
  ): { x: number; z: number; badge: string | null } {
    if (bypassSnap) return { x: rawX, z: rawZ, badge: null };
    const snapTolM = Math.max(4.5, Math.min(11.0, sp.largeurDomaineXM * 0.011));

    // 1. Endpoint OSnap to sibling structures (for clean L/U quay corners & pass alignment)
    for (const other of sp.ouvrages) {
      if (other.id === activeOuvId) continue;
      if (other.sommetsXZ && other.sommetsXZ.length >= 2) {
        for (const [vx, vz] of other.sommetsXZ) {
          if (Math.hypot(rawX - vx, rawZ - vz) <= snapTolM) {
            return { x: vx, z: vz, badge: `OSnap Extrémité (${other.label})` };
          }
        }
      } else {
        const r = (other.angleDeg * Math.PI) / 180;
        const hL = other.longueurM * 0.5;
        const ends: Array<[number, number]> = [
          [other.cxM - hL * Math.cos(r), other.czM - hL * Math.sin(r)],
          [other.cxM + hL * Math.cos(r), other.czM + hL * Math.sin(r)],
        ];
        for (const [ex, ez] of ends) {
          if (Math.hypot(rawX - ex, rawZ - ez) <= snapTolM) {
            return { x: ex, z: ez, badge: `OSnap Coin (${other.label})` };
          }
        }
      }
    }

    // 2. Bathymetric Isobath Snap on key coastal depths (1.0 m, 1.3 m, 5 m, 10 m, 15 m, 20 m)
    const zbHere = evaluateBathymetryNatural1_1(sp, rawX, rawZ);
    const depthHere = sp.niveauEauZhM - zbHere;
    const keyDepths = sp.profondeurLargeM <= 14 ? [1.0, 1.3, 2.5, 5.0] : [1.0, 1.3, 5.0, 10.0, 15.0, 20.0];
    for (const targetD of keyDepths) {
      if (Math.abs(depthHere - targetD) <= 0.16) {
        // One Newton step along Z bathymetric slope to lock onto exact isobath
        const zbDz = (evaluateBathymetryNatural1_1(sp, rawX, rawZ + 2.0) - zbHere) / 2.0;
        if (Math.abs(zbDz) > 1e-3) {
          const targetZb = sp.niveauEauZhM - targetD;
          const dzCorr = Math.max(-5.0, Math.min(5.0, (targetZb - zbHere) / zbDz));
          return {
            x: rawX,
            z: rawZ + dzCorr,
            badge: `OSnap Isobathe -${targetD.toFixed(1)} m`,
          };
        }
        return { x: rawX, z: rawZ, badge: `OSnap Isobathe -${targetD.toFixed(1)} m` };
      }
    }

    return { x: rawX, z: rawZ, badge: null };
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.cameraTween = null;
    this.pointerDownPos = { x: event.clientX, y: event.clientY, button: event.button };

    if (event.button === 0 && this.isPortMode() && this.currentState.spatialProject) {
      const sp = this.currentState.spatialProject;
      const ndc = this.clientToNdc(event.clientX, event.clientY);

      // Armed Wave Gauge Placement: click anywhere on ocean/basin to drop a live η(t) wave gauge
      if (this.currentState.gaugePlacementArmed && this.callbacks.onPlaceWaveGauge) {
        this.dragWaterPlane.constant = -sp.niveauEauZhM;
        this.raycaster.setFromCamera(ndc, this.camera);
        const dropPt = new THREE.Vector3();
        if (this.raycaster.ray.intersectPlane(this.dragWaterPlane, dropPt)) {
          this.callbacks.onPlaceWaveGauge(dropPt.x, dropPt.z);
          this.spatialScene.setPlumbReadout(0, 0, 0, 0, false);
          this.renderer.domElement.style.cursor = "grab";
          return;
        }
      }

      const hit = this.spatialScene.raycastInteractive(this.raycaster, this.camera, ndc);

      if (hit && hit.kind === "gauge" && this.callbacks.onMoveWaveGauge) {
        this.draggingWaveGaugeId = hit.gaugeId;
        this.dragWaterPlane.constant = -sp.niveauEauZhM;
        this.controls.enabled = false;
        this.renderer.domElement.style.cursor = "move";
        return;
      }

      if (hit && (hit.kind === "gizmo" || hit.kind === "ouvrage") && this.callbacks.onTransformOuvrage) {
        const ouv = sp.ouvrages.find((o) => o.id === hit.ouvrageId);
        if (ouv) {
          this.callbacks.onSelectSpatialTarget?.({ kind: "ouvrage", id: ouv.id });
          let mode: StructureGizmoMode = hit.kind === "gizmo" ? hit.mode : "move";
          let vertexIndex = hit.kind === "gizmo" ? hit.vertexIndex : undefined;
          let workingOuv: SpatialOuvrageItem = ouv;

          // Clicking a midpoint `+` handle inserts a new control vertex into `sommetsXZ` and immediately drags it
          if (
            mode === "insert_vertex" &&
            typeof vertexIndex === "number" &&
            ouv.sommetsXZ &&
            ouv.sommetsXZ.length >= 2 &&
            vertexIndex < ouv.sommetsXZ.length - 1
          ) {
            const pA = ouv.sommetsXZ[vertexIndex];
            const pB = ouv.sommetsXZ[vertexIndex + 1];
            const midPt: [number, number] = [
              Number(((pA[0] + pB[0]) * 0.5).toFixed(1)),
              Number(((pA[1] + pB[1]) * 0.5).toFixed(1)),
            ];
            const nextVerts = [
              ...ouv.sommetsXZ.slice(0, vertexIndex + 1),
              midPt,
              ...ouv.sommetsXZ.slice(vertexIndex + 1),
            ];
            workingOuv = { ...ouv, sommetsXZ: nextVerts };
            this.callbacks.onTransformOuvrage(ouv.id, { sommetsXZ: nextVerts }, false);
            mode = "vertex";
            vertexIndex = vertexIndex + 1;
          }

          const rad = (workingOuv.angleDeg * Math.PI) / 180;
          const halfL = workingOuv.longueurM * 0.5;
          const anchorX =
            mode === "end_b"
              ? workingOuv.cxM - halfL * Math.cos(rad)
              : mode === "end_a"
                ? workingOuv.cxM + halfL * Math.cos(rad)
                : workingOuv.cxM;
          const anchorZ =
            mode === "end_b"
              ? workingOuv.czM - halfL * Math.sin(rad)
              : mode === "end_a"
                ? workingOuv.czM + halfL * Math.sin(rad)
                : workingOuv.czM;

          // Dual-Datum horizontal reference plane locked strictly to crest / SWL (zero seabed parallax jump!)
          const planeY = Math.max(sp.niveauEauZhM, workingOuv.coteCreteM);
          this.dragWaterPlane.constant = -planeY;
          this.raycaster.setFromCamera(ndc, this.camera);
          const grabPt = new THREE.Vector3(hit.point.x, planeY, hit.point.z);
          this.raycaster.ray.intersectPlane(this.dragWaterPlane, grabPt);

          this.draggingOuvrageGizmo = {
            ouvrageId: workingOuv.id,
            mode,
            vertexIndex,
            startOuv: workingOuv,
            grabOffsetX: grabPt.x - workingOuv.cxM,
            grabOffsetZ: grabPt.z - workingOuv.czM,
            anchorX,
            anchorZ,
            planeY,
            moved: mode === "vertex" && hit.kind === "gizmo" && hit.mode === "insert_vertex",
            lastPatch:
              workingOuv !== ouv ? { sommetsXZ: workingOuv.sommetsXZ } : null,
          };
          this.controls.enabled = false;
          this.renderer.domElement.style.cursor = mode === "move" ? "move" : "crosshair";
          return;
        }
      }
    }

    if (event.button === 0 && this.callbacks.onMoveProbe) {
      const ndc = this.clientToNdc(event.clientX, event.clientY);
      const hit = this.raycastAtNdc(ndc.x, ndc.y);
      if (hit && hit.zone === "probes" && hit.probeId) {
        this.draggingProbeId = hit.probeId;
        this.dragWaterPlane.constant = this.isFlumeMode() ? 0 : -this.tank.waterLevelY;
        this.controls.enabled = false;
        this.probeArray.setSelectedProbe(hit.probeId);
        this.renderer.domElement.style.cursor = "move";
      }
    }
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (
      this.draggingWaveGaugeId !== null &&
      this.currentState.spatialProject &&
      this.callbacks.onMoveWaveGauge
    ) {
      const sp = this.currentState.spatialProject;
      const ndc = this.clientToNdc(event.clientX, event.clientY);
      this.dragWaterPlane.constant = -sp.niveauEauZhM;
      this.raycaster.setFromCamera(ndc, this.camera);
      if (this.raycaster.ray.intersectPlane(this.dragWaterPlane, this.dragIntersectPt)) {
        const zb = evaluateBathymetryNatural1_1(sp, this.dragIntersectPt.x, this.dragIntersectPt.z);
        this.spatialScene.setPlumbReadout(
          this.dragIntersectPt.x,
          this.dragIntersectPt.z,
          sp.niveauEauZhM,
          zb,
          true,
        );
        this.callbacks.onMoveWaveGauge(
          this.draggingWaveGaugeId,
          this.dragIntersectPt.x,
          this.dragIntersectPt.z,
        );
      }
      return;
    }

    if (
      this.draggingOuvrageGizmo &&
      this.currentState.spatialProject &&
      this.callbacks.onTransformOuvrage
    ) {
      const down = this.pointerDownPos;
      if (!this.draggingOuvrageGizmo.moved && down && Math.hypot(event.clientX - down.x, event.clientY - down.y) < 3) {
        return;
      }
      this.draggingOuvrageGizmo.moved = true;

      const sp = this.currentState.spatialProject;
      const g = this.draggingOuvrageGizmo;
      const ndc = this.clientToNdc(event.clientX, event.clientY);
      this.dragWaterPlane.constant = -g.planeY;
      this.raycaster.setFromCamera(ndc, this.camera);

      if (this.raycaster.ray.intersectPlane(this.dragWaterPlane, this.dragIntersectPt)) {
        const limX = sp.largeurDomaineXM * 0.48;
        const limZ = sp.longueurDomaineZM * 0.48;
        const rawX = Math.max(-limX, Math.min(limX, this.dragIntersectPt.x));
        const rawZ = Math.max(-limZ, Math.min(limZ, this.dragIntersectPt.z));
        const snapped = this.applyCoastalOSnap(sp, g.ouvrageId, rawX, rawZ, event.altKey);
        const px = snapped.x;
        const pz = snapped.z;
        let snapBadge = snapped.badge;

        let patch: OuvrageTransformPatch;
        let plumbX = px;
        let plumbZ = pz;

        if (g.mode === "move") {
          const newCx = Number(Math.max(-limX, Math.min(limX, px - g.grabOffsetX)).toFixed(1));
          const newCz = Number(Math.max(-limZ, Math.min(limZ, pz - g.grabOffsetZ)).toFixed(1));
          const dxMove = newCx - g.startOuv.cxM;
          const dzMove = newCz - g.startOuv.czM;
          plumbX = newCx;
          plumbZ = newCz;
          if (g.startOuv.sommetsXZ && g.startOuv.sommetsXZ.length >= 2) {
            patch = {
              cxM: newCx,
              czM: newCz,
              sommetsXZ: g.startOuv.sommetsXZ.map(([vx, vz]) => [
                Number(Math.max(-limX, Math.min(limX, vx + dxMove)).toFixed(1)),
                Number(Math.max(-limZ, Math.min(limZ, vz + dzMove)).toFixed(1)),
              ]),
            };
          } else {
            patch = { cxM: newCx, czM: newCz };
          }
        } else if (
          g.mode === "vertex" &&
          typeof g.vertexIndex === "number" &&
          g.startOuv.sommetsXZ &&
          g.startOuv.sommetsXZ.length >= 2
        ) {
          const nextVerts = g.startOuv.sommetsXZ.map(([vx, vz], idx) =>
            idx === g.vertexIndex ? ([Number(px.toFixed(1)), Number(pz.toFixed(1))] as const) : ([vx, vz] as const),
          );
          let sumX = 0;
          let sumZ = 0;
          let polyLen = 0;
          for (let i = 0; i < nextVerts.length; i += 1) {
            sumX += nextVerts[i][0];
            sumZ += nextVerts[i][1];
            if (i > 0) {
              polyLen += Math.hypot(
                nextVerts[i][0] - nextVerts[i - 1][0],
                nextVerts[i][1] - nextVerts[i - 1][1],
              );
            }
          }
          patch = {
            sommetsXZ: nextVerts,
            cxM: Number((sumX / nextVerts.length).toFixed(1)),
            czM: Number((sumZ / nextVerts.length).toFixed(1)),
            longueurM: Number(Math.max(12, polyLen).toFixed(1)),
          };
        } else if (g.mode === "end_b" || g.mode === "end_a") {
          const vx = g.mode === "end_b" ? px - g.anchorX : g.anchorX - px;
          const vz = g.mode === "end_b" ? pz - g.anchorZ : g.anchorZ - pz;
          const len = Math.max(
            12,
            Math.min(Math.max(sp.largeurDomaineXM, sp.longueurDomaineZM) * 0.9, Math.hypot(vx, vz)),
          );
          let ang = Number(((Math.atan2(vz, vx) * 180) / Math.PI).toFixed(1));
          // Orthogonal 0° / ±90° / ±180° OSnap within 3.5 deg unless Alt held
          if (!event.altKey) {
            for (const cardinal of [-180, -90, 0, 90, 180]) {
              if (Math.abs(ang - cardinal) <= 3.5) {
                ang = cardinal === -180 ? 180 : cardinal;
                snapBadge = snapBadge ? snapBadge : `OSnap Ortho ${ang}°`;
                break;
              }
            }
          }
          const effRad = (ang * Math.PI) / 180;
          const endX =
            g.mode === "end_b"
              ? g.anchorX + len * Math.cos(effRad)
              : g.anchorX - len * Math.cos(effRad);
          const endZ =
            g.mode === "end_b"
              ? g.anchorZ + len * Math.sin(effRad)
              : g.anchorZ - len * Math.sin(effRad);
          plumbX = endX;
          plumbZ = endZ;
          patch = {
            cxM: Number(((g.anchorX + endX) * 0.5).toFixed(1)),
            czM: Number(((g.anchorZ + endZ) * 0.5).toFixed(1)),
            longueurM: Number(len.toFixed(1)),
            angleDeg: ang,
          };
        } else {
          // 3D Skew-Line projection along transverse axis `(sinA, 0, -cosA)`
          const rad = (g.startOuv.angleDeg * Math.PI) / 180;
          const axisOrigin = new THREE.Vector3(g.startOuv.cxM, g.planeY, g.startOuv.czM);
          const axisDir = new THREE.Vector3(Math.sin(rad), 0, -Math.cos(rad)).normalize();
          const tSkew = Math.abs(
            this.projectRayOnto3DSkewAxis(this.raycaster.ray, axisOrigin, axisDir, g.planeY),
          );
          patch = {
            largeurM: Number(Math.max(3.5, Math.min(75, tSkew * 2)).toFixed(1)),
          };
        }

        g.lastPatch = patch;
        this.callbacks.onTransformOuvrage(g.ouvrageId, patch, false);

        const zbCursor = evaluateBathymetryNatural1_1(sp, plumbX, plumbZ);
        this.spatialScene.setPlumbReadout(plumbX, plumbZ, g.planeY, zbCursor, true);

        const previewOuv: SpatialOuvrageItem = { ...g.startOuv, ...patch };
        const depths = sampleStructureEndpointsDepth(sp, previewOuv);
        this.callbacks.onDragReadoutChange?.({
          ouvrageId: previewOuv.id,
          label: previewOuv.label,
          cxM: previewOuv.cxM,
          czM: previewOuv.czM,
          longueurM: previewOuv.longueurM,
          largeurM: previewOuv.largeurM,
          angleDeg: previewOuv.angleDeg,
          depthStartM: depths.depthStartM,
          depthEndM: depths.depthEndM,
          zbCursorM: Number(zbCursor.toFixed(2)),
          snapBadge,
        });
      }
      return;
    }

    if (this.draggingProbeId && this.callbacks.onMoveProbe) {
      const ndc = this.clientToNdc(event.clientX, event.clientY);
      this.raycaster.setFromCamera(ndc, this.camera);
      if (this.raycaster.ray.intersectPlane(this.dragWaterPlane, this.dragIntersectPt)) {
        if (this.isFlumeMode()) {
          const xBasin = this.flumeScene.flumeXToBasinX(
            this.dragIntersectPt.x,
            this.currentState.basin.lengthM,
          );
          const existingProbe = this.currentState.probes.find((pr) => pr.id === this.draggingProbeId);
          const zBasin = event.shiftKey
            ? this.flumeScene.flumeZToBasinZ(this.dragIntersectPt.z, this.currentState.basin.widthM)
            : existingProbe
              ? existingProbe.zBasinM
              : 0;
          this.callbacks.onMoveProbe(this.draggingProbeId, xBasin, zBasin);
        } else {
          const rawX = this.dragIntersectPt.x - this.tank.originX;
          const rawZ = this.dragIntersectPt.z - this.tank.originZ;
          const xBasin = Number(Math.max(0.4, Math.min(this.tank.lengthM - 0.4, rawX)).toFixed(2));
          const halfW = Math.max(0.05, this.tank.widthM * 0.5 - 0.08);
          const zBasin =
            this.tank.widthM <= 1.8
              ? 0
              : Number(Math.max(-halfW, Math.min(halfW, rawZ)).toFixed(2));
          this.callbacks.onMoveProbe(this.draggingProbeId, xBasin, zBasin);
        }
      }
      return;
    }

    const now = performance.now();
    if (now - this.lastHoverCheckMs < 48) return;
    this.lastHoverCheckMs = now;

    const ndc = this.clientToNdc(event.clientX, event.clientY);
    if (this.isPortMode()) {
      if (this.currentState.spatialProject) {
        const sp = this.currentState.spatialProject;
        if (this.currentState.gaugePlacementArmed) {
          this.renderer.domElement.style.cursor = "crosshair";
          this.dragWaterPlane.constant = -sp.niveauEauZhM;
          this.raycaster.setFromCamera(ndc, this.camera);
          if (this.raycaster.ray.intersectPlane(this.dragWaterPlane, this.dragIntersectPt)) {
            const zb = evaluateBathymetryNatural1_1(sp, this.dragIntersectPt.x, this.dragIntersectPt.z);
            this.spatialScene.setPlumbReadout(
              this.dragIntersectPt.x,
              this.dragIntersectPt.z,
              sp.niveauEauZhM,
              zb,
              true,
            );
          }
          return;
        }
        const hit = this.spatialScene.raycastInteractive(this.raycaster, this.camera, ndc);
        if (hit?.kind === "gizmo") {
          this.renderer.domElement.style.cursor =
            hit.mode === "move" ? "move" : hit.mode === "insert_vertex" ? "copy" : "crosshair";
          this.callbacks.onHoverSpatialTarget?.({ kind: "ouvrage", id: hit.ouvrageId });
        } else if (hit?.kind === "gauge") {
          this.renderer.domElement.style.cursor = "move";
        } else if (hit?.kind === "ouvrage") {
          this.renderer.domElement.style.cursor = "pointer";
          this.callbacks.onHoverSpatialTarget?.({ kind: "ouvrage", id: hit.ouvrageId });
        } else if (hit?.kind === "navire") {
          this.renderer.domElement.style.cursor = "pointer";
          this.callbacks.onHoverSpatialTarget?.({ kind: "navire" });
        } else {
          this.renderer.domElement.style.cursor = "grab";
          this.callbacks.onHoverSpatialTarget?.(null);
        }
        return;
      }
      const entity = this.portScene.raycastEntity(this.raycaster, this.camera, ndc);
      this.renderer.domElement.style.cursor = entity ? "pointer" : "grab";
      this.callbacks.onHoverPortEntity?.(entity);
      return;
    }
    const hit = this.raycastAtNdc(ndc.x, ndc.y);
    this.probeArray.setHoveredProbe(hit?.probeId ?? null);
    this.renderer.domElement.style.cursor = hit ? "pointer" : "grab";
    this.callbacks.onHoverZone(hit?.zone ?? null, hit?.probeId ?? null);
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.draggingWaveGaugeId !== null) {
      this.draggingWaveGaugeId = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = "grab";
      this.pointerDownPos = null;
      this.spatialScene.setPlumbReadout(0, 0, 0, 0, false);
      return;
    }

    if (this.draggingOuvrageGizmo) {
      const finished = this.draggingOuvrageGizmo;
      this.draggingOuvrageGizmo = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = "grab";
      this.pointerDownPos = null;
      this.spatialScene.setPlumbReadout(0, 0, 0, 0, false);
      this.callbacks.onDragReadoutChange?.(null);
      if (finished.moved && finished.lastPatch && this.callbacks.onTransformOuvrage) {
        this.callbacks.onTransformOuvrage(finished.ouvrageId, finished.lastPatch, true);
      }
      return;
    }

    if (this.draggingProbeId) {
      const movedProbeId = this.draggingProbeId;
      this.draggingProbeId = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = "grab";
      const down = this.pointerDownPos;
      this.pointerDownPos = null;
      if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) <= 5) {
        this.callbacks.onSelectZone("probes", movedProbeId);
      }
      return;
    }

    const down = this.pointerDownPos;
    this.pointerDownPos = null;
    if (!down || down.button !== 0 || event.button !== 0) return;

    const dist = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    if (dist > 5) return;

    const ndc = this.clientToNdc(event.clientX, event.clientY);
    if (this.isPortMode()) {
      if (this.currentState.spatialProject) {
        const hit = this.spatialScene.raycastInteractive(this.raycaster, this.camera, ndc);
        if (hit?.kind === "ouvrage" || hit?.kind === "gizmo") {
          this.callbacks.onSelectSpatialTarget?.({ kind: "ouvrage", id: hit.ouvrageId });
        } else if (hit?.kind === "navire") {
          this.callbacks.onSelectSpatialTarget?.({ kind: "navire" });
        } else if (hit?.kind === "ocean") {
          this.callbacks.onSelectSpatialTarget?.({ kind: "ocean" });
        }
        return;
      }
      const entity = this.portScene.raycastEntity(this.raycaster, this.camera, ndc);
      if (entity) {
        this.callbacks.onSelectPortEntity?.(entity);
      }
      return;
    }
    const hit = this.raycastAtNdc(ndc.x, ndc.y);
    if (!hit) return;

    if (hit.zone === "probes") {
      this.probeArray.setSelectedProbe(hit.probeId);
    }
    this.callbacks.onSelectZone(hit.zone, hit.probeId);
  };

  private readonly cancelActiveDrag = (): void => {
    const hadGizmoDrag = this.draggingOuvrageGizmo !== null;
    const hadGaugeDrag = this.draggingWaveGaugeId !== null;
    const hadProbeDrag = this.draggingProbeId !== null;
    if (!hadGizmoDrag && !hadGaugeDrag && !hadProbeDrag && !this.pointerDownPos) return;

    this.draggingOuvrageGizmo = null;
    this.draggingWaveGaugeId = null;
    this.draggingProbeId = null;
    this.pointerDownPos = null;
    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = "grab";
    this.spatialScene.setPlumbReadout(0, 0, 0, 0, false);
    if (hadGizmoDrag) {
      this.callbacks.onDragReadoutChange?.(null);
    }
  };

  private readonly onWheelCancelTween = (): void => {
    this.cameraTween = null;
  };

  private attachPointerListeners(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.cancelActiveDrag);
    canvas.addEventListener("wheel", this.onWheelCancelTween, { passive: true });
    if (typeof window !== "undefined") {
      window.addEventListener("blur", this.cancelActiveDrag);
      window.addEventListener("pointerup", this.onPointerUp);
    }
  }

  private detachPointerListeners(): void {
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.cancelActiveDrag);
    canvas.removeEventListener("wheel", this.onWheelCancelTween);
    if (typeof window !== "undefined") {
      window.removeEventListener("blur", this.cancelActiveDrag);
      window.removeEventListener("pointerup", this.onPointerUp);
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private readonly animate = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const deltaMs = Math.max(0, Math.min(100, nowMs - this.lastTickMs));
    this.lastTickMs = nowMs;

    const dtSec = deltaMs * 0.001;
    if (!this.currentState.paused) {
      this.simTimeSec += dtSec;
    }

    if (this.isPortMode()) {
      if (this.currentState.spatialProject) {
        this.spatialScene.update(
          this.simTimeSec,
          this.camera,
          Math.max(240, this.host.clientHeight),
          this.currentState.paused ? 0 : dtSec,
        );
      } else {
        this.portScene.update(this.simTimeSec);
      }
    } else if (this.isFlumeMode()) {
      this.flumeScene.update(this.simTimeSec, this.currentState.paused ? 0 : dtSec);
    } else {
      this.water.setTime(this.simTimeSec);
      this.wavemaker.update(this.simTimeSec, this.water);
      this.probeArray.update(this.water, this.simTimeSec);
      if (this.clipController.getState().longitudinalEnabled) {
        this.clipController.updateWaterProfile(this.simTimeSec);
      }
    }

    if (this.cameraTween) {
      const elapsed = nowMs - this.cameraTween.startMs;
      const tRaw = Math.min(1, Math.max(0, elapsed / this.cameraTween.durationMs));
      const ease = 1 - Math.pow(1 - tRaw, 3);
      this.camera.position.lerpVectors(this.cameraTween.fromPos, this.cameraTween.toPos, ease);
      this.controls.target.lerpVectors(this.cameraTween.fromTarget, this.cameraTween.toTarget, ease);
      if (tRaw >= 1) {
        this.cameraTween = null;
      }
    }

    this.controls.update();
    this.clampCameraToHall();
    this.renderer.render(this.scene, this.camera);

    this.pinSyncAccumMs += deltaMs;
    if (this.isFlumeMode() && this.pinSyncAccumMs >= 140 && this.callbacks.onDiagnosticPins) {
      this.pinSyncAccumMs = 0;
      const pins = this.flumeScene.getDiagnosticPins(
        this.camera,
        this.host.clientWidth,
        this.host.clientHeight,
      );
      this.callbacks.onDiagnosticPins(pins);
    }

    this.telemetryAccumMs += deltaMs;
    if (this.telemetryAccumMs >= 62 && this.callbacks.onLiveTelemetry && !this.isPortMode()) {
      this.telemetryAccumMs = 0;
      if (this.isFlumeMode()) {
        const sample = this.flumeScene.sampleLiveTelemetry(this.simTimeSec);
        if (sample) {
          this.callbacks.onLiveTelemetry(sample);
        }
      } else {
        // Keep flume physics clock advancing so run-up Ru(t) and overtopping q(t) traces stay dynamic in 3D basin mode too
        this.flumeScene.update(this.simTimeSec, this.currentState.paused ? 0 : 0.062);
        const flumeSample = this.flumeScene.sampleLiveTelemetry(this.simTimeSec);
        const scale =
          this.currentState.basin.scaleDenominator > 0 ? this.currentState.basin.scaleDenominator : 60;
        const readings = this.probeArray.getReadings();
        const probes = readings
          .filter((r) => r.sensorType === "SondeResistive")
          .map((r) => ({
            id: r.id,
            label: r.label,
            role: "bassin",
            xBasinM: r.xBasinM,
            xProtoM: Number((r.xBasinM * scale).toFixed(1)),
            etaProtoM: r.etaM * scale,
            etaModelCm: r.etaM * 100,
          }));
        this.callbacks.onLiveTelemetry({
          simTimeS: this.simTimeSec,
          physicsSource: flumeSample ? flumeSample.physicsSource : "SPECTRAL_STOKES",
          nlswTimeS: flumeSample ? flumeSample.nlswTimeS : null,
          nlswProgress: flumeSample ? flumeSample.nlswProgress : null,
          wavemakerStrokeM: flumeSample ? flumeSample.wavemakerStrokeM : 0,
          runupInstM: flumeSample ? flumeSample.runupInstM : 0,
          qInstLsM: flumeSample ? flumeSample.qInstLsM : 0,
          uToeMps: flumeSample ? flumeSample.uToeMps : 0,
          catchTankFillPct: flumeSample ? flumeSample.catchTankFillPct : 0,
          probes,
        });
      }
    }

    this.fpsAccumMs += deltaMs;
    this.fpsFrames += 1;
    if (this.fpsAccumMs >= 600) {
      const measured = Math.max(1, Math.round((this.fpsFrames * 1000) / this.fpsAccumMs));
      this.currentFps = measured;
      this.callbacks.onFpsSample(measured);
      if (!this.isSoftwareGl) {
        this.perfGuard.recordFrame(1000 / measured);
        // Smooth adaptive pixel-ratio governor keeping 3D viewport >= 45 FPS on integrated GPUs
        if (measured < 42 && this.adaptiveDprScale > 0.85) {
          this.adaptiveDprScale = Math.max(0.85, Number((this.adaptiveDprScale - 0.08).toFixed(2)));
          const baseDpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio, 1.5) : 1.0;
          this.renderer.setPixelRatio(baseDpr * this.adaptiveDprScale);
        } else if (measured > 55 && this.adaptiveDprScale < 1.0) {
          this.adaptiveDprScale = Math.min(1.0, Number((this.adaptiveDprScale + 0.05).toFixed(2)));
          const baseDpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio, 1.5) : 1.0;
          this.renderer.setPixelRatio(baseDpr * this.adaptiveDprScale);
        }
      }
      this.fpsAccumMs = 0;
      this.fpsFrames = 0;
    }
  };

  private exposeDebugHandle(): void {
    const handle: LemTwinSceneDebugHandle = {
      THREE,
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      tank: this.tank,
      waterEngine: this.water,
      wavemaker: this.wavemaker,
      probeArray: this.probeArray,
      sectionClip: this.clipController,
      getState: () => ({
        presetId: this.tank.presetId,
        lengthM: this.tank.lengthM,
        widthM: this.tank.widthM,
        depthM: this.tank.depthM,
        includeLabHall: true,
        waveAngleDeg: this.wavemaker.getWaveAngleDeg(),
        activeZone: this.currentState.activeZone,
        selectedProbeId: this.probeArray.getSelectedProbeId(),
        clipState: this.clipController.getState(),
        localClippingEnabled: this.renderer.localClippingEnabled,
        fps: this.currentFps,
        structureKind: this.currentState.study.structure.kind,
        probeCount: this.probeArray.getReadings().length,
      }),
      raycastZoneAtNdc: (ndcX: number, ndcY: number) => this.raycastAtNdc(ndcX, ndcY),
      getZoneScreenCenter: (zone: InspectZone) => {
        const root = this.getZoneRoot(zone);
        if (!root) return null;
        root.updateWorldMatrix(true, true);
        const rect = this.renderer.domElement.getBoundingClientRect();
        const projectAndVerify = (worldPos: THREE.Vector3) => {
          const projected = worldPos.clone().project(this.camera);
          const visible =
            projected.z >= -1 &&
            projected.z <= 1 &&
            Math.abs(projected.x) <= 1 &&
            Math.abs(projected.y) <= 1;
          return {
            clientX: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
            clientY: rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
            ndcX: projected.x,
            ndcY: projected.y,
            visible,
          };
        };

        const box = new THREE.Box3().setFromObject(root);
        if (!box.isEmpty()) {
          const centerCandidate = projectAndVerify(box.getCenter(new THREE.Vector3()));
          const directHit = this.raycastAtNdc(centerCandidate.ndcX, centerCandidate.ndcY);
          if (centerCandidate.visible && directHit?.zone === zone) {
            return centerCandidate;
          }
        }

        const meshCandidates: THREE.Object3D[] = [];
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.visible) {
            meshCandidates.push(obj);
          }
        });
        const childBox = new THREE.Box3();
        for (const candidate of meshCandidates) {
          childBox.setFromObject(candidate);
          if (childBox.isEmpty()) continue;
          const res = projectAndVerify(childBox.getCenter(new THREE.Vector3()));
          if (!res.visible) continue;
          const hit = this.raycastAtNdc(res.ndcX, res.ndcY);
          if (hit?.zone === zone) {
            return res;
          }
        }

        if (box.isEmpty()) return null;
        return projectAndVerify(box.getCenter(new THREE.Vector3()));
      },
      getProbeReadings: () => this.probeArray.getReadings(),
    };

    (window as unknown as { __lemTwinScene?: LemTwinSceneDebugHandle }).__lemTwinScene = handle;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unsubscribeV4Bridge();
    registerSpatialGlbSceneExporter(null);
    this.resizeObserver.disconnect();
    this.detachPointerListeners();
    this.controls.dispose();
    this.spatialScene.dispose();
    this.portScene.dispose();
    this.flumeScene.dispose();
    this.disposeBasinSubtree();
    this.lighting.dispose();
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    delete (window as unknown as { __lemTwinScene?: LemTwinSceneDebugHandle }).__lemTwinScene;
  }
}
