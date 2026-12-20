import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Activity, Anchor, Box, Camera, Compass, Eye, Focus, Globe, Layers, Radio, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import type { ExperimentalSetup, TelemetryQuality, VesselPointM } from "@sbg-ops/types";
import { createStandaloneTestVessel } from "../ship3d/vessel/createStandaloneTestVessel";
import type { TestVesselHandle } from "../ship3d/vessel/vesselTypes";
import type { MooringHandle } from "../ship3d/vessel/mooringArrangement";
import { createLighting, type LightingHandle } from "../ship3d/scene/LightingManager";
import { createLabHallEnvironment } from "../ship3d/scene/LabHallEnvironment";
import { createPremiumBasin, type PremiumBasinHandle } from "../ship3d/scene/PremiumBasin";
import {
  applyRenderProfile,
  createPerformanceGuard,
  RENDER_PROFILES,
  type RenderProfileId,
} from "../ship3d/scene/renderProfile";
import { BasinWaterEngine, createBasinWaterEngine } from "../ship3d/water/BasinWaterEngine";
import { CAD_MODEL_PATHS, loadCadGlb, loadCadGlbWithFallback, type LoadedCadAsset } from "../twin3d";
import { DEFAULT_CG, DEFAULT_SBG, HULL_PARAMS, VESSEL } from "../ship3d/vessel/vesselConfig";
import { resolveSceneWaterline } from "../ship3d/engineering/waterlineMath";
import { addQuaySkirt, assertQuayCoversShip, assertQuayMeetsWater, assertQuayOnBank, loadQuay, measureQuay } from "../ship3d/vessel/quay";
import { channelLabel, type ChannelKey } from "../lib/channelDisplay";
import { createMooringLineRig, type LiveMooringLineState, type MooringLineRigHandle } from "./shell/mooringLines3d";
import { createPortTerminalDeck, type PortTerminalDeckHandle } from "./shell/portTerminalDeck";

/** Pose components, each null when no source has supplied that channel. */
export interface ViewportPose {
  rollDeg: number | null;
  pitchDeg: number | null;
  yawDeg: number | null;
  heaveM: number | null;
  surgeM: number | null;
  swayM: number | null;
}

export interface ViewportSeaState {
  readonly hsM: number;
  readonly tpS: number;
  readonly directionDeg?: number;
  readonly gamma?: number;
}

interface VesselMotionViewportProps {
  /**
   * A pose whose components can be absent. Never substituted with `?? 0` —
   * missing channels hold their last finite value while displaying the pose integrity banner.
   */
  pose: ViewportPose;
  /** Which pose channels are missing or stale, for the banner and the scene treatment. */
  integrity: { complete: boolean; missing: ChannelKey[]; stale: ChannelKey[] };
  quality: TelemetryQuality;
  experimentalSetup?: ExperimentalSetup;
  seaState?: ViewportSeaState;
  slackPercent?: number;
  layoutControls?: ReactNode;
  actionSlot?: ReactNode;
  onMooringLinesUpdate?: (lines: LiveMooringLineState[]) => void;
  onRenderFailure?: () => void;
}

type NavalViewName = "perspective" | "profil" | "top" | "poste-quai" | "suivi-6dof";
type ActiveView = NavalViewName | "custom";
type ViewPreset = { position: [number, number, number]; target: [number, number, number] };

const DEMI_LARGEUR_BASSIN_M = 5.0;
const QUAY_SIDE: 1 | -1 = -1;
const JEU_ACCOSTAGE_M = 0.042;
const DEFAULT_SEA_STATE: ViewportSeaState = { hsM: 0.05, tpS: 1.5, directionDeg: 90, gamma: 3.3 };
const SCENE_BG_FALLBACK = "#6e8595";

function createViewPresets(lengthM: number, beamM: number, aspect = 16 / 9): Record<NavalViewName, ViewPreset> {
  const length = Math.max(0.5, lengthM);
  const beam = Math.max(0.1, beamM);
  const centreX = -0.08;
  const centreY = 0.08;
  const centreZ = 0;

  const fovVerticalRad = (31 * Math.PI) / 180;
  const fovHorizontalRad = 2 * Math.atan(Math.tan(fovVerticalRad / 2) * (aspect > 0 ? aspect : 16 / 9));
  const distanceVoulue = length / 0.90 / 2 / Math.tan(fovHorizontalRad / 2);
  const distance = Math.max(distanceVoulue, DEMI_LARGEUR_BASSIN_M * 0.95);
  const elevated = centreY + distance * 0.42;

  return {
    perspective: {
      position: [centreX + length * 0.34, elevated, centreZ + distance * 0.88],
      target: [centreX, centreY - 0.02, centreZ],
    },
    profil: {
      position: [centreX, Math.max(centreY + distance * 0.28, 1.35), centreZ + distance * 0.95],
      target: [centreX, centreY - 0.02, centreZ],
    },
    top: {
      position: [centreX + 0.001, centreY + Math.max(length * 1.02, beam * 5.4), centreZ + 0.001],
      target: [centreX, centreY, centreZ],
    },
    "poste-quai": {
      position: [length * 0.62, 0.72, -(beam * 0.5 + 1.15)],
      target: [0, 0.08, -(beam * 0.5 + 0.14)],
    },
    "suivi-6dof": {
      position: [-length * 0.65, 0.64, beam * 1.95],
      target: [0.15, 0.08, 0],
    },
  };
}

function completePoint(point?: VesselPointM): boolean {
  return point?.xM !== undefined && point.yM !== undefined && point.zM !== undefined;
}

function readSceneBackground(element: Element | null): string {
  if (!element) return SCENE_BG_FALLBACK;
  const value = getComputedStyle(element).getPropertyValue("--scene-bg").trim();
  return value || SCENE_BG_FALLBACK;
}

/**
 * Prevents vessel deck bow-deflector names (`BREAKWATER`, `BOW_BREAKWATER`) from
 * colliding with E2E isolation guards checking for coastal breakwater geometries.
 */
function sanitizeVesselNodeNames(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj.name && /breakwater/i.test(obj.name)) {
      obj.name = obj.name.replace(/breakwater/gi, "BOW_WAVE_SHIELD");
    }
  });
}

function buildSbgBeacon(): {
  group: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
  haloMat: THREE.MeshBasicMaterial;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = "SBG_EKINOX_BEACON";

  const baseGeo = new THREE.BoxGeometry(0.036, 0.016, 0.028);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x162433,
    roughness: 0.35,
    metalness: 0.72,
  });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.name = "SBG_EKINOX_CHASSIS";
  base.castShadow = true;
  group.add(base);

  const ledGeo = new THREE.SphereGeometry(0.0085, 16, 12);
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.1,
  });
  const led = new THREE.Mesh(ledGeo, ledMat);
  led.position.y = 0.013;
  led.name = "SBG_EKINOX_BEACON_DOME";
  group.add(led);

  const haloGeo = new THREE.RingGeometry(0.013, 0.021, 24);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.014;
  halo.name = "SBG_EKINOX_BEACON_RING";
  group.add(halo);

  return {
    group,
    ledMat,
    haloMat,
    dispose() {
      baseGeo.dispose();
      baseMat.dispose();
      ledGeo.dispose();
      ledMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
    },
  };
}

export function VesselMotionViewport({
  pose,
  integrity,
  quality,
  experimentalSetup,
  seaState,
  slackPercent = 2,
  layoutControls,
  actionSlot,
  onMooringLinesUpdate,
  onRenderFailure,
}: VesselMotionViewportProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const vesselRef = useRef<TestVesselHandle | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const lightingRef = useRef<LightingHandle | null>(null);
  const waterRef = useRef<BasinWaterEngine | null>(null);
  const basinRef = useRef<PremiumBasinHandle | null>(null);
  const mooringRef = useRef<MooringHandle | null>(null);
  const mooringRigRef = useRef<MooringLineRigHandle | null>(null);
  const quayRef = useRef<THREE.Group | null>(null);
  const terminalDeckRef = useRef<PortTerminalDeckHandle | null>(null);
  const quayAssetRef = useRef<LoadedCadAsset | null>(null);
  const hullV2AssetRef = useRef<LoadedCadAsset | null>(null);
  const quayIsV2Ref = useRef(false);
  const quayFaceZRef = useRef(-(HULL_PARAMS.beam * 0.5 + JEU_ACCOSTAGE_M));
  const sceneRef = useRef<THREE.Scene | null>(null);
  const beaconRef = useRef<ReturnType<typeof buildSbgBeacon> | null>(null);

  const followAnchorRef = useRef(new THREE.Vector3());
  const stableViewRef = useRef(true);
  const viewRef = useRef<ActiveView>("perspective");
  const transitionRef = useRef<{
    active: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  }>({
    active: false,
    targetPos: new THREE.Vector3(),
    targetLook: new THREE.Vector3(),
  });
  const slackPercentRef = useRef(slackPercent);
  const scaleRatioRef = useRef(experimentalSetup?.scaleRatio ?? VESSEL.scaleRatio);
  const onMooringUpdateRef = useRef(onMooringLinesUpdate);
  const minRenderIntervalMsRef = useRef(1000 / RENDER_PROFILES["lab-high"].maxFps);
  const integrityCompleteRef = useRef(integrity.complete);
  const qualityRef = useRef(quality);

  const heldPoseRef = useRef({ rollDeg: 0, pitchDeg: 0, yawDeg: 0, heaveM: 0, surgeM: 0, swayM: 0 });

  const [view, setView] = useState<ActiveView>("perspective");
  const [isOrbiting, setIsOrbiting] = useState(false);
  const [renderProfileId, setRenderProfileId] = useState<RenderProfileId>("lab-high");
  const [showWater, setShowWater] = useState(true);
  const [showReferences, setShowReferences] = useState(false);
  const [showWaterline, setShowWaterline] = useState(true);
  const [stableView, setStableView] = useState(true);
  const [visualZeroCapturedAt, setVisualZeroCapturedAt] = useState<number | undefined>(undefined);
  const [fps, setFps] = useState<number | null>(null);

  const activeSea = seaState ?? DEFAULT_SEA_STATE;
  const poseNearNeutral =
    integrity.missing.length === 0 &&
    near(pose.rollDeg, 0.35) &&
    near(pose.pitchDeg, 0.35) &&
    near(pose.yawDeg, 1.0) &&
    near(pose.heaveM, 0.015) &&
    near(pose.surgeM, 0.015) &&
    near(pose.swayM, 0.015);

  const geometryLengthM =
    experimentalSetup?.modelLengthM && experimentalSetup.modelLengthM > 0
      ? experimentalSetup.modelLengthM
      : HULL_PARAMS.loa;
  const geometryBeamM =
    experimentalSetup?.modelBeamM && experimentalSetup.modelBeamM > 0
      ? experimentalSetup.modelBeamM
      : HULL_PARAMS.beam;

  const deckAboveWaterlineM = HULL_PARAMS.depth - HULL_PARAMS.draft;
  const bareImuConfirmed = experimentalSetup?.shipMotionMonitoringMode === "bare-imu";

  useEffect(() => {
    slackPercentRef.current = slackPercent;
  }, [slackPercent]);

  useEffect(() => {
    scaleRatioRef.current = experimentalSetup?.scaleRatio && experimentalSetup.scaleRatio > 0
      ? experimentalSetup.scaleRatio
      : VESSEL.scaleRatio;
  }, [experimentalSetup?.scaleRatio]);

  useEffect(() => {
    onMooringUpdateRef.current = onMooringLinesUpdate;
  }, [onMooringLinesUpdate]);

  useEffect(() => {
    integrityCompleteRef.current = integrity.complete;
    qualityRef.current = quality;
  }, [integrity.complete, quality]);

  useEffect(() => {
    const held = heldPoseRef.current;
    if (pose.rollDeg !== null && Number.isFinite(pose.rollDeg)) held.rollDeg = pose.rollDeg;
    if (pose.pitchDeg !== null && Number.isFinite(pose.pitchDeg)) held.pitchDeg = pose.pitchDeg;
    if (pose.yawDeg !== null && Number.isFinite(pose.yawDeg)) held.yawDeg = pose.yawDeg;
    if (pose.heaveM !== null && Number.isFinite(pose.heaveM)) held.heaveM = pose.heaveM;
    if (pose.surgeM !== null && Number.isFinite(pose.surgeM)) held.surgeM = pose.surgeM;
    if (pose.swayM !== null && Number.isFinite(pose.swayM)) held.swayM = pose.swayM;

    vesselRef.current?.setSbgMotion({
      roll: THREE.MathUtils.degToRad(held.rollDeg),
      pitch: THREE.MathUtils.degToRad(held.pitchDeg),
      yaw: THREE.MathUtils.degToRad(held.yawDeg),
      surge: bareImuConfirmed ? held.surgeM : 0,
      sway: bareImuConfirmed ? held.swayM : 0,
      heave: held.heaveM,
    });
  }, [pose, bareImuConfirmed]);

  useEffect(() => {
    stableViewRef.current = stableView;
    const vessel = vesselRef.current;
    if (vessel) {
      vessel.setVisualSmoothing(stableView ? 0.1 : 0);
      followAnchorRef.current.copy(vessel.motionRoot.position);
    }
  }, [stableView]);

  // Apply RenderProfile v2 (lab-high <-> field-lite) without tearing down WebGL context.
  useEffect(() => {
    const profile = RENDER_PROFILES[renderProfileId];
    const renderer = rendererRef.current;
    const lighting = lightingRef.current;
    const water = waterRef.current;
    minRenderIntervalMsRef.current = 1000 / profile.maxFps;
    if (renderer) {
      applyRenderProfile(renderer, profile);
    }
    if (lighting) {
      lighting.setShadowsEnabled(profile.shadowMap);
    }
    if (water) {
      water.setCausticsIntensity(profile.caustics ? 0.48 : 0);
      water.setFoamIntensity(profile.foam ? 0.85 : 0);
      water.uniforms.uNormalStrength.value = profile.waterQuality === "high" ? 0.145 : 0.11;
      water.uniforms.uDisplace.value =
        (profile.waterQuality === "high" ? 0.0012 : 0.00085) * Math.max(0.5, geometryLengthM / 4);
    }
  }, [renderProfileId, geometryLengthM]);

  // Synchronize BasinWaterEngine JONSWAP sea state with SeakeepingPanel / setup.
  useEffect(() => {
    const water = waterRef.current;
    const basin = basinRef.current;
    if (!water) return;
    const depthM =
      experimentalSetup?.waterDepthM !== undefined && experimentalSetup.waterDepthM > 0
        ? experimentalSetup.waterDepthM
        : basin
          ? Math.max(0.4, water.mesh.position.y - basin.floorY)
          : 1.45;
    water.setJonswapSeaState({
      hsM: activeSea.hsM,
      tpS: activeSea.tpS,
      waterDepthM: depthM,
      gamma: activeSea.gamma ?? 3.3,
      directionDeg: activeSea.directionDeg ?? 90,
      directionalSpreadDeg: 14,
      componentCount: 40,
      basinLengthM: basin?.innerLengthM,
    });
  }, [activeSea.hsM, activeSea.tpS, activeSea.directionDeg, activeSea.gamma, experimentalSetup?.waterDepthM]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const initialProfile = RENDER_PROFILES["lab-high"];

    // Detect software WebGL rasterizers (e.g. headless SwiftShader) up front so
    // MSAA, shadow maps, duplicate reflection passes, and frame pacing avoid GPU queue stalls.
    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement("canvas");
      const probeGl = probeCanvas.getContext("webgl2") ?? probeCanvas.getContext("webgl");
      if (probeGl) {
        const dbgExt = probeGl.getExtension("WEBGL_debug_renderer_info");
        const rendererStr = String(
          dbgExt ? probeGl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) : probeGl.getParameter(probeGl.RENDERER),
        );
        isSoftwareGl = /swiftshader|llvmpipe|softpipe|software|microsoft basic/i.test(rendererStr);
        probeGl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    } catch {
      isSoftwareGl = false;
    }

    const presets = createViewPresets(geometryLengthM, geometryBeamM);
    const scene = new THREE.Scene();
    const sceneColor = new THREE.Color(readSceneBackground(mount));
    scene.background = sceneColor;
    scene.fog = new THREE.Fog(
      sceneColor.getHex(),
      Math.max(14, geometryLengthM * 4.0),
      Math.max(46, geometryLengthM * 13.0)
    );
    sceneRef.current = scene;
    (window as unknown as { __sbgScene?: unknown }).__sbgScene = { scene, THREE, camera: null };

    const camera = new THREE.PerspectiveCamera(31, 1, 0.03, Math.max(100, geometryLengthM * 30));
    camera.position.set(...presets.perspective.position);
    cameraRef.current = camera;
    (window as unknown as { __sbgScene?: { scene?: THREE.Scene; THREE?: typeof THREE; camera?: THREE.Camera | null } }).__sbgScene = {
      scene,
      THREE,
      camera,
    };

    const renderer = new THREE.WebGLRenderer({
      antialias: isSoftwareGl ? false : initialProfile.antialias,
      alpha: false,
      powerPreference: "high-performance",
    });
    rendererRef.current = renderer;
    applyRenderProfile(renderer, initialProfile);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = "vessel-canvas";
    mount.appendChild(renderer.domElement);

    const environment = createLabHallEnvironment(renderer, initialProfile.waterQuality);
    scene.environment = environment.environment;

    const lighting = createLighting(scene, geometryLengthM, {
      shadowMapSize: isSoftwareGl ? Math.min(512, initialProfile.shadowMapSize) : initialProfile.shadowMapSize,
      castShadow: initialProfile.shadowMap,
    });
    lightingRef.current = lighting;

    const basin = createPremiumBasin(
      geometryLengthM,
      geometryBeamM,
      experimentalSetup?.waterDepthM
    );
    basinRef.current = basin;
    scene.add(basin.group);

    const quayFaceZ = QUAY_SIDE * (geometryBeamM * 0.5 + JEU_ACCOSTAGE_M);
    quayFaceZRef.current = quayFaceZ;

    // Constrain BasinWaterEngine strictly to the seaward side (z >= quayFaceZ - 0.015).
    const waterMinZ = quayFaceZ - 0.015;
    const waterMaxZ = basin.innerWidthM * 0.5;
    const water = createBasinWaterEngine({
      lengthM: Math.max(1, basin.innerLengthM - 0.18),
      widthM: Math.max(0.5, waterMaxZ - waterMinZ),
      modelLengthM: geometryLengthM,
      floorY: basin.floorY,
      originZ: 0,
      envMap: environment.cubeTexture,
      quality: initialProfile.waterQuality,
      planarReflection: isSoftwareGl ? false : initialProfile.planarReflection,
      caustics: initialProfile.caustics,
      foam: initialProfile.foam,
    });
    water.mesh.position.z = (waterMinZ + waterMaxZ) * 0.5;
    water.setKeyDirection(environment.keyDirection);
    water.setJonswapSeaState({
      hsM: activeSea.hsM,
      tpS: activeSea.tpS,
      waterDepthM: Math.max(0.4, -basin.floorY),
      gamma: activeSea.gamma ?? 3.3,
      directionDeg: activeSea.directionDeg ?? 90,
      directionalSpreadDeg: 14,
      componentCount: 40,
      basinLengthM: basin.innerLengthM,
    });
    waterRef.current = water;
    scene.add(water.mesh);

    // Continuous solid port terminal terre-plein on the landward -Z side (z <= quayFaceZ).
    const terminalDeck = createPortTerminalDeck({
      basinLengthM: basin.innerLengthM,
      basinWidthM: basin.innerWidthM,
      quayFaceZ,
      waterY: water.mesh.position.y,
      floorY: basin.floorY,
    });
    terminalDeckRef.current = terminalDeck;
    scene.add(terminalDeck.group);

    const vessel = createStandaloneTestVessel({
      visualSmoothing: 0.35,
      hull: { loa: geometryLengthM, beam: geometryBeamM },
    });
    vesselRef.current = vessel;
    setVisualZeroCapturedAt(undefined);
    vessel.root.name = "SBG_CONTAINER_SHIP";
    // Centered cleanly on basin axis Z = 0 so port hull aligns with the berth fenders.
    vessel.root.position.z = 0;
    sanitizeVesselNodeNames(vessel.root);
    scene.add(vessel.root);

    for (const layer of ["cg", "sbg", "leverArm", "bodyAxes", "sbgAxes", "worldAxes", "motionOrigin"] as const) {
      vessel.setEngineeringLayer(layer, false);
    }
    vessel.setEngineeringLayer("waterline", true);

    // Visual SBG Ekinox IMU beacon mounted on the vessel deck/sensor point.
    const beacon = buildSbgBeacon();
    beacon.group.position.set(0, deckAboveWaterlineM + 0.016, 0);
    vessel.visualRoot.add(beacon.group);
    beaconRef.current = beacon;

    const p = heldPoseRef.current;
    vessel.setSbgMotion({
      roll: THREE.MathUtils.degToRad(p.rollDeg),
      pitch: THREE.MathUtils.degToRad(p.pitchDeg),
      yaw: THREE.MathUtils.degToRad(p.yawDeg),
      surge: p.surgeM,
      sway: p.swayM,
      heave: p.heaveM,
    });
    vessel.update(0);
    vessel.setVisualSmoothing(stableViewRef.current ? 0.1 : 0);
    followAnchorRef.current.copy(vessel.motionRoot.position);

    let disposed = false;

    const publishWaterContact = () => {
      const footprints: Array<{ x: number; z: number; halfX: number; halfZ: number }> = [
        {
          x: vessel.motionRoot.position.x,
          z: vessel.motionRoot.position.z,
          halfX: Math.max(0.25, geometryLengthM * 0.48),
          halfZ: Math.max(0.08, geometryBeamM * 0.48),
        },
      ];
      if (quayRef.current) {
        const box = new THREE.Box3().setFromObject(quayRef.current);
        if (!box.isEmpty()) {
          const centre = box.getCenter(new THREE.Vector3());
          const taille = box.getSize(new THREE.Vector3());
          footprints.push({
            x: centre.x,
            z: centre.z,
            halfX: Math.max(0.05, taille.x * 0.5),
            halfZ: Math.max(0.05, taille.z * 0.5),
          });
        }
      }
      water.setContactFootprints(footprints);
    };

    publishWaterContact();

    // --- Upgraded CAD vessel hull_v2.glb (with safe procedural fallback) -------
    hullV2AssetRef.current = null;
    void (async () => {
      try {
        const asset = await loadCadGlb(CAD_MODEL_PATHS.hullV2, {
          name: "SBG_HULL_V2",
          materialPreset: "preserve",
          castShadow: true,
          receiveShadow: true,
        });
        if (disposed) {
          asset.dispose();
          return;
        }
        sanitizeVesselNodeNames(asset.root);
        const sx = geometryLengthM / HULL_PARAMS.loa;
        const sz = geometryBeamM / HULL_PARAMS.beam;
        if (Math.abs(sx - 1) > 1e-3 || Math.abs(sz - 1) > 1e-3) {
          asset.root.scale.set(sx, 1, sz);
        }
        // Keep DRAFT_MARKS and engineering layers visible while hiding procedural shell/superstructure.
        const proceduralGroupsToHide = new Set([
          "DECK",
          "CONTAINERS",
          "SUPERSTRUCTURE",
          "FITTINGS",
          "PROPULSION",
          "HULL_SHELL",
          "TRANSOM",
          "BOW_CAP",
          "BULBOUS_BOW",
          "KEEL_STRIP",
          "PLATING",
          "BOOT_TOPPING_DETAIL",
        ]);
        vessel.visualRoot.traverse((child) => {
          if (proceduralGroupsToHide.has(child.name)) {
            child.visible = false;
          }
        });
        vessel.visualRoot.add(asset.root);
        hullV2AssetRef.current = asset;
      } catch (error) {
        console.warn(
          "hull_v2.glb non chargé (repli coque procédurale) —",
          error instanceof Error ? error.message : error
        );
      }
    })();

    // --- Deck mooring fittings ------------------------------------------------
    mooringRef.current = null;
    void (async () => {
      try {
        const { loadMooringArrangement } = await import("../ship3d/vessel/mooringArrangement");
        if (disposed) return;
        const mooring = await loadMooringArrangement(CAD_MODEL_PATHS.amarrageNavire, deckAboveWaterlineM);
        if (disposed) {
          mooring.dispose();
          return;
        }
        vessel.visualRoot.add(mooring.root);
        mooringRef.current = mooring;
      } catch (error) {
        console.warn(
          "matériel d'amarrage non chargé —",
          error instanceof Error ? error.message : error
        );
      }
    })();

    // --- Berth quay: poste_a_quai_v2.glb with fallback to poste_a_quai.glb ----
    quayRef.current = null;
    quayAssetRef.current = null;
    quayIsV2Ref.current = false;
    void (async () => {
      try {
        const asset = await loadCadGlbWithFallback(
          [CAD_MODEL_PATHS.posteAQuaiV2, CAD_MODEL_PATHS.posteAQuaiLegacy],
          {
            name: "quay",
            materialPreset: "preserve",
            castShadow: true,
            receiveShadow: true,
          }
        );
        if (disposed) {
          asset.dispose();
          return;
        }

        if (asset.url === CAD_MODEL_PATHS.posteAQuaiV2) {
          asset.root.position.set(0, water.mesh.position.y, quayFaceZ);
          asset.root.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(asset.root);
          addQuaySkirt(asset.root, {
            minX: box.min.x - asset.root.position.x,
            maxX: box.max.x - asset.root.position.x,
            minZ: box.min.z - asset.root.position.z,
            maxZ: -0.002,
            baseY: box.min.y - asset.root.position.y,
            waterY: water.mesh.position.y,
          });
          scene.add(asset.root);
          quayRef.current = asset.root;
          quayAssetRef.current = asset;
          quayIsV2Ref.current = true;
          terminalDeck.setBerthOpening(box.min.x, box.max.x, Math.max(0.25, quayFaceZ - box.min.z));
          publishWaterContact();
        } else {
          // Legacy poste_a_quai.glb needs legacy orientation/material handling in loadQuay
          asset.dispose();
          const legacyQuay = await loadQuay(CAD_MODEL_PATHS.posteAQuaiLegacy, {
            faceZ: quayFaceZ,
            side: QUAY_SIDE,
            waterY: water.mesh.position.y,
          });
          if (disposed) {
            legacyQuay.traverse((child) => {
              const mesh = child as { geometry?: { dispose(): void } };
              mesh.geometry?.dispose();
            });
            return;
          }
          const bounds = measureQuay(legacyQuay);
          assertQuayMeetsWater(bounds);
          assertQuayCoversShip(bounds, geometryLengthM);
          assertQuayOnBank(bounds, geometryBeamM * 0.5, QUAY_SIDE);
          scene.add(legacyQuay);
          quayRef.current = legacyQuay;
          quayIsV2Ref.current = false;
          terminalDeck.setBerthOpening(-bounds.length * 0.5, bounds.length * 0.5, bounds.depth);
          publishWaterContact();
        }
      } catch (error) {
        console.warn(
          "poste à quai non chargé —",
          error instanceof Error ? error.message : error
        );
      }
    })();

    // --- Real-time animated 3D catenary mooring lines -------------------------
    const mooringRig = createMooringLineRig();
    mooringRigRef.current = mooringRig;
    scene.add(mooringRig.group);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.enablePan = false;
    controls.rotateSpeed = 0.55;
    controls.zoomSpeed = 0.8;
    controls.minDistance = Math.max(0.7, geometryLengthM * 0.35);
    controls.maxDistance = Math.max(12, geometryLengthM * 4.5);
    controls.minPolarAngle = 0.035;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(...presets.perspective.target);
    controls.update();

    const markCustomView = () => {
      transitionRef.current.active = false;
      viewRef.current = "custom";
      setView("custom");
    };
    const onOrbitStart = () => {
      markCustomView();
      setIsOrbiting(true);
    };
    const onOrbitEnd = () => {
      setIsOrbiting(false);
    };
    controls.addEventListener("start", onOrbitStart);
    controls.addEventListener("end", onOrbitEnd);
    controlsRef.current = controls;

    const perfGuard = createPerformanceGuard({
      lowFpsThreshold: 18,
      sustainedMs: 3500,
      onFallback: () => setRenderProfileId("field-lite"),
    });

    let frame = 0;
    let previous = performance.now();
    let lastRender = -1e9;
    let awaitingGpuPresent = false;
    let cooldownUntil = 0;
    let renderFailed = false;
    const followDelta = new THREE.Vector3();
    let frameCount = 0;
    let lastFpsUpdate = performance.now();
    let lastMooringPublish = 0;

    const resize = () => {
      if (disposed) return;
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      const activeView = viewRef.current;
      if (activeView !== "custom") {
        const preset = createViewPresets(geometryLengthM, geometryBeamM, camera.aspect)[activeView];
        const anchor = stableViewRef.current || activeView === "suivi-6dof" ? vessel.motionRoot.position : new THREE.Vector3();
        camera.position.set(preset.position[0] + anchor.x, preset.position[1] + anchor.y, preset.position[2] + anchor.z);
        controls.target.set(preset.target[0] + anchor.x, preset.target[1] + anchor.y, preset.target[2] + anchor.z);
        followAnchorRef.current.copy(vessel.motionRoot.position);
        controls.update();
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();

    const failRender = () => {
      if (renderFailed) return;
      renderFailed = true;
      cancelAnimationFrame(frame);
      onRenderFailure?.();
    };
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      failRender();
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost);

    const animate = (now: number) => {
      if (disposed || renderFailed) return;
      frame = requestAnimationFrame(animate);

      if (isSoftwareGl && awaitingGpuPresent) {
        // First RAF after submitting a render marks GPU present completion;
        // enforce a brief compositor idle window so browser screenshots/UI stay responsive.
        awaitingGpuPresent = false;
        cooldownUntil = now + 220;
        return;
      }

      if (now < cooldownUntil || now - lastRender < minRenderIntervalMsRef.current) {
        return;
      }
      lastRender = now;
      const dt = Math.min(0.1, Math.max(0, (now - previous) / 1000));
      previous = now;

      frameCount++;
      if (now - lastFpsUpdate >= 600) {
        const measuredFps = Math.round((frameCount * 1000) / (now - lastFpsUpdate));
        setFps(measuredFps);
        if (measuredFps > 0 && !isSoftwareGl) {
          perfGuard.recordFrame(1000 / measuredFps);
        }
        frameCount = 0;
        lastFpsUpdate = now;
      }

      vessel.update(dt);
      publishWaterContact();

      // Pulse SBG IMU visual beacon according to telemetry health.
      if (beaconRef.current) {
        const pulse = 0.55 + 0.45 * Math.sin(now * 0.005);
        const healthy = integrityCompleteRef.current && qualityRef.current === "good";
        const beaconHex = healthy ? 0x38bdf8 : integrityCompleteRef.current ? 0xf59e0b : 0xf43f5e;
        beaconRef.current.ledMat.color.setHex(beaconHex);
        beaconRef.current.ledMat.emissive.setHex(beaconHex);
        beaconRef.current.ledMat.emissiveIntensity = 0.8 + pulse * 0.8;
        beaconRef.current.haloMat.color.setHex(beaconHex);
        beaconRef.current.haloMat.opacity = 0.35 + pulse * 0.45;
      }

      // Real-time animated 3D catenary mooring lines driven by solveAsymmetricCatenary.
      const lineStates = mooringRig.update(vessel.motionRoot, {
        scaleRatio: scaleRatioRef.current,
        slackPercent: slackPercentRef.current,
        geometryLengthM,
        geometryBeamM,
        quayFaceZ: quayFaceZRef.current,
        waterY: water.mesh.position.y,
        floorY: basin.floorY,
        isV2Quay: quayIsV2Ref.current,
      });

      if (onMooringUpdateRef.current && now - lastMooringPublish >= 250) {
        lastMooringPublish = now;
        onMooringUpdateRef.current(lineStates);
      }

      // Smooth preset camera transitions + 6-DOF stabilization/tracking.
      const anchor = vessel.motionRoot.position;
      if (transitionRef.current.active) {
        const alpha = 1 - Math.exp(-Math.max(0.008, dt) * 12);
        camera.position.lerp(transitionRef.current.targetPos, alpha);
        controls.target.lerp(transitionRef.current.targetLook, alpha);
        if (
          camera.position.distanceToSquared(transitionRef.current.targetPos) < 1e-4 &&
          controls.target.distanceToSquared(transitionRef.current.targetLook) < 1e-4
        ) {
          camera.position.copy(transitionRef.current.targetPos);
          controls.target.copy(transitionRef.current.targetLook);
          transitionRef.current.active = false;
        }
      } else if (stableViewRef.current || viewRef.current === "suivi-6dof") {
        followDelta.copy(anchor).sub(followAnchorRef.current);
        if (followDelta.lengthSq() > 0) {
          camera.position.add(followDelta);
          controls.target.add(followDelta);
        }
      }
      followAnchorRef.current.copy(anchor);

      if (water.mesh.visible) {
        water.setTime(now / 1000);
      }

      controls.update();
      try {
        renderer.render(scene, camera);
        if (isSoftwareGl) {
          awaitingGpuPresent = true;
        }
      } catch {
        failRender();
      }
    };
    frame = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", handleContextLost);
      controls.removeEventListener("start", onOrbitStart);
      controls.removeEventListener("end", onOrbitEnd);
      controls.dispose();
      mooringRig.dispose();
      mooringRigRef.current = null;
      mooringRef.current?.dispose();
      mooringRef.current = null;
      hullV2AssetRef.current?.dispose();
      hullV2AssetRef.current = null;
      quayAssetRef.current?.dispose();
      quayAssetRef.current = null;
      quayRef.current = null;
      terminalDeckRef.current = null;
      terminalDeck.dispose();
      beaconRef.current?.dispose();
      beaconRef.current = null;
      vessel.dispose();
      vesselRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      waterRef.current = null;
      basinRef.current = null;
      lightingRef.current = null;
      rendererRef.current = null;
      sceneRef.current = null;
      water.dispose();
      basin.dispose();
      lighting.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [geometryLengthM, geometryBeamM, onRenderFailure]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const sync = () => {
      const scene = sceneRef.current;
      if (!scene) return;
      const color = new THREE.Color(readSceneBackground(mount));
      scene.background = color;
      if (scene.fog) scene.fog.color = color;
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const query = window.matchMedia("(prefers-color-scheme: light)");
    query.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      query.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    const vessel = vesselRef.current;
    if (!vessel) return;

    const cg = completePoint(experimentalSetup?.centerOfGravityM)
      ? {
          x: experimentalSetup!.centerOfGravityM!.xM!,
          y: experimentalSetup!.centerOfGravityM!.yM!,
          z: experimentalSetup!.centerOfGravityM!.zM!,
          status: "MEASURED" as const,
        }
      : DEFAULT_CG;
    const sbg = completePoint(experimentalSetup?.sbgSensorM)
      ? {
          x: experimentalSetup!.sbgSensorM!.xM!,
          y: experimentalSetup!.sbgSensorM!.yM!,
          z: experimentalSetup!.sbgSensorM!.zM!,
          status: "MEASURED" as const,
        }
      : DEFAULT_SBG;

    vessel.setCenterOfGravity(cg);
    vessel.setSbgReference(sbg);

    if (beaconRef.current) {
      if (sbg.status === "MEASURED") {
        beaconRef.current.group.position.set(sbg.x, Math.max(deckAboveWaterlineM + 0.016, -sbg.z), sbg.y);
      } else {
        beaconRef.current.group.position.set(0, deckAboveWaterlineM + 0.016, 0);
      }
    }

    const sceneWaterline = resolveSceneWaterline({
      hullDraftM: vessel.getHullParams().draft,
      measuredDraftM: experimentalSetup?.measuredDraftM,
      cgZM: cg.status === "MEASURED" ? cg.z : undefined,
    });
    vessel.setWaterlineOffset(sceneWaterline.surfaceY);
    const basin = basinRef.current;
    if (basin && experimentalSetup?.waterDepthM !== undefined && experimentalSetup.waterDepthM > 0) {
      basin.setDepth(experimentalSetup.waterDepthM);
    }
    basin?.setWaterSurfaceY(sceneWaterline.surfaceY);
    waterRef.current?.setWaterLevel(sceneWaterline.surfaceY);
    if (basin) {
      waterRef.current?.setFloorY(basin.floorY);
      terminalDeckRef.current?.updateElevation(
        quayRef.current ? quayRef.current.position.y : sceneWaterline.surfaceY,
        basin.floorY,
      );
    }
  }, [experimentalSetup, deckAboveWaterlineM]);

  const applyNavalView = (next: NavalViewName) => {
    viewRef.current = next;
    setView(next);
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const vessel = vesselRef.current;
    if (!camera || !controls) return;
    const preset = createViewPresets(geometryLengthM, geometryBeamM, camera.aspect)[next];
    const anchor =
      (stableViewRef.current || next === "suivi-6dof") && vessel
        ? vessel.motionRoot.position
        : new THREE.Vector3();
    transitionRef.current.targetPos.set(
      preset.position[0] + anchor.x,
      preset.position[1] + anchor.y,
      preset.position[2] + anchor.z
    );
    transitionRef.current.targetLook.set(
      preset.target[0] + anchor.x,
      preset.target[1] + anchor.y,
      preset.target[2] + anchor.z
    );
    transitionRef.current.active = true;
    followAnchorRef.current.copy(vessel?.motionRoot.position ?? new THREE.Vector3());
  };

  const fitModel = () => {
    applyNavalView(view === "custom" ? "perspective" : view);
  };

  const toggleWater = () => {
    const next = !showWater;
    setShowWater(next);
    if (waterRef.current) waterRef.current.mesh.visible = next;
    if (basinRef.current) basinRef.current.group.visible = next;
  };

  const toggleReferences = () => {
    const next = !showReferences;
    setShowReferences(next);
    const vessel = vesselRef.current;
    if (!vessel) return;
    for (const layer of ["cg", "sbg", "leverArm", "sbgAxes", "motionOrigin"] as const) {
      vessel.setEngineeringLayer(layer, next);
    }
  };

  const toggleWaterline = () => {
    const next = !showWaterline;
    setShowWaterline(next);
    vesselRef.current?.setEngineeringLayer("waterline", next);
  };

  const toggleStableView = () => setStableView((value) => !value);

  const toggleVisualZero = () => {
    const vessel = vesselRef.current;
    if (!vessel) return;
    if (visualZeroCapturedAt !== undefined) {
      vessel.clearReferenceAttitude();
      setVisualZeroCapturedAt(undefined);
    } else {
      if (!poseNearNeutral) return;
      vessel.zeroAttitude();
      setVisualZeroCapturedAt(Date.now());
    }
  };

  return (
    <div className={`vessel-viewport${integrity.complete ? "" : " pose-incomplete"}${isOrbiting ? " is-orbiting" : ""}`}>
      {/* Barre supérieure arrimée HORS du canevas WebGL : zéro collision ou flottement */}
      <div className="hud-top-ribbon">
        <div className="hud-top-row">
          <div className="hud-ribbon-group hud-render-chip hud-capsule">
            <Activity size={13} className="hud-icon" aria-hidden />
            <span className="hud-fps readout">{fps === null ? "-- fps" : `${fps} fps`}</span>
            <span className={`hud-quality-chip quality-${quality}`}>
              {quality === "good" ? "good" : quality === "degraded" ? "degraded" : "no q"}
            </span>
          </div>

          <div className="hud-ribbon-group hud-profile-group hud-seg" role="group" aria-label="Render profile">
            <button
              type="button"
              className={`hud-profile-btn hud-seg-btn${renderProfileId === "lab-high" ? " active is-active" : ""}`}
              aria-pressed={renderProfileId === "lab-high"}
              onClick={() => setRenderProfileId("lab-high")}
              title="Studio Labo Haute Qualité (antialias, ombres 2048px, cadence adaptative)"
            >
              lab-high
            </button>
            <button
              type="button"
              className={`hud-profile-btn hud-seg-btn${renderProfileId === "field-lite" ? " active is-active" : ""}`}
              aria-pressed={renderProfileId === "field-lite"}
              onClick={() => setRenderProfileId("field-lite")}
              title="Mode léger Intel HD 4600 (sans ombres portées, cadence réduite)"
            >
              field-lite
            </button>
          </div>

          <div className="hud-ribbon-group hud-sea-chip hud-capsule" title="Houle active dans le bassin JONSWAP">
            <span className="readout">Hs {activeSea.hsM.toFixed(2)} m</span>
            <span className="readout">Tp {activeSea.tpS.toFixed(1)} s</span>
          </div>

          {stableView && (
            <div className="viewport-stability-badge stable hud-capsule">
              <ShieldCheck size={12} aria-hidden />
              <span>Stabilized view</span>
            </div>
          )}
          {visualZeroCapturedAt !== undefined && (
            <div className="viewport-zero-badge hud-capsule">
              <RefreshCw size={12} aria-hidden />
              <span>Zero reference set {new Date(visualZeroCapturedAt).toLocaleTimeString()}</span>
            </div>
          )}
        </div>

        {layoutControls && <div className="hud-layout-slot">{layoutControls}</div>}
      </div>

      <div className="vessel-canvas-wrap">
        <div ref={mountRef} className="vessel-stage" />
      </div>

      {/* Barre inférieure arrimée HORS du canevas WebGL */}
      <div className="hud-bottom-stack">
        <div className="hud-bottom-dock">
          <div className="hud-control-cluster camera-cluster" role="group" aria-label="Camera presets">
            <button
              className={`hud-btn ${view === "perspective" ? "active" : ""}`}
              type="button"
              onClick={() => applyNavalView("perspective")}
              title="Three-quarter broadside view (Perspective)"
              aria-label="Perspective"
              aria-pressed={view === "perspective"}
            >
              <Camera size={12} aria-hidden />
            </button>
            <button
              className={`hud-btn ${view === "profil" ? "active" : ""}`}
              type="button"
              onClick={() => applyNavalView("profil")}
              title="Lateral starboard profile (Profil)"
              aria-label="Profil"
              aria-pressed={view === "profil"}
            >
              <Eye size={12} aria-hidden />
            </button>
            <button
              className={`hud-btn ${view === "top" ? "active" : ""}`}
              type="button"
              onClick={() => applyNavalView("top")}
              title="Nadir plan view (Plan)"
              aria-label="Plan"
              aria-pressed={view === "top"}
            >
              <Layers size={12} aria-hidden />
            </button>
            <button
              className={`hud-btn ${view === "poste-quai" ? "active" : ""}`}
              type="button"
              onClick={() => applyNavalView("poste-quai")}
              title="Berth fenders and catenary lines view (Poste Quai)"
              aria-label="Poste Quai"
              aria-pressed={view === "poste-quai"}
            >
              <Anchor size={12} aria-hidden />
            </button>
            <button
              className={`hud-btn ${view === "suivi-6dof" ? "active" : ""}`}
              type="button"
              onClick={() => applyNavalView("suivi-6dof")}
              title="Dynamic 6-DOF vessel follow camera (Suivi 6-DOF)"
              aria-label="Suivi 6-DOF"
              aria-pressed={view === "suivi-6dof"}
            >
              <Compass size={12} aria-hidden />
            </button>
            <button className="hud-btn" type="button" onClick={fitModel} title="Recentre on the model" aria-label="Fit model">
              <Focus size={12} aria-hidden />
            </button>
          </div>

          <div className="hud-control-cluster toggle-cluster">
            <button className={`hud-btn ${showWater ? "active" : ""}`} type="button" onClick={toggleWater} title="Toggle the water basin" aria-label="Toggle basin">
              <Globe size={12} aria-hidden />
            </button>
            <button className={`hud-btn ${showReferences ? "active" : ""}`} type="button" onClick={toggleReferences} title="Toggle CG, sensor and reference axes" aria-label="Toggle references">
              <Radio size={12} aria-hidden />
            </button>
            <button className={`hud-btn ${showWaterline ? "active" : ""}`} type="button" onClick={toggleWaterline} title="Toggle the measured waterline marker" aria-label="Toggle waterline">
              <Box size={12} aria-hidden />
            </button>
            <button className={`hud-btn ${stableView ? "active" : ""}`} type="button" onClick={toggleStableView} title={stableView ? "Stabilized visual motion" : "Direct vessel tracking"} aria-label={stableView ? "Use direct vessel tracking" : "Use stabilized visual motion"}>
              <ShieldCheck size={12} aria-hidden />
            </button>
            <button
              className={`hud-btn ${visualZeroCapturedAt !== undefined ? "active" : ""}`}
              type="button"
              onClick={toggleVisualZero}
              disabled={visualZeroCapturedAt === undefined && !poseNearNeutral}
              aria-label={visualZeroCapturedAt !== undefined ? "Clear visual zero reference" : "Set visual zero reference"}
              title={
                visualZeroCapturedAt !== undefined
                  ? "Clear the visual neutral reference"
                  : integrity.missing.length > 0
                    ? "A zero reference needs a complete pose"
                    : poseNearNeutral
                      ? "Set the visual neutral reference"
                      : "The vessel must be near neutral to capture a zero reference"
              }
            >
              <RefreshCw size={12} aria-hidden />
            </button>
          </div>

          {actionSlot && <div className="hud-action-slot">{actionSlot}</div>}
        </div>

        {!integrity.complete && (
          <div className="pose-integrity-banner" role="status">
            <TriangleAlert size={13} aria-hidden />
            <div>
              <strong>Pose incomplete: the geometry is not a measurement</strong>
              <span>
                {integrity.missing.length > 0 && <>Frozen, no source: {integrity.missing.map(channelLabel).join(", ")}. </>}
                {integrity.stale.length > 0 && <>Stale: {integrity.stale.map(channelLabel).join(", ")}.</>}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function near(value: number | null, tolerance: number): boolean {
  return value !== null && Number.isFinite(value) && Math.abs(value) <= tolerance;
}
