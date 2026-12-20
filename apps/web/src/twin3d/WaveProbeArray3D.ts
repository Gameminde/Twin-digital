import * as THREE from "three";
import { MAX_WATER_PROBES } from "../ship3d/water/waterShader";
import { estimateDominantWaveParams } from "../ship3d/water/waveKinematics";
import type { BasinWaterEngine, WaterProbeFootprint } from "../ship3d/water/BasinWaterEngine";

export type BasinSensorType = "SondeResistive" | "CapteurPressionWall" | "BacFranchissement";
export type SingularityStatus = "ok" | "singular";

export interface WaveProbeConfig {
  id: string;
  label: string;
  /** Longitudinal position in basin frame (m from wavemaker x = 0). */
  xBasinM: number;
  /** Lateral position in basin frame (m from centerline y = 0). */
  zBasinM?: number;
  /** Vertical elevation offset relative to calm waterline 0 (m, negative = submerged). */
  zElevationM?: number;
  /** Instrumentation sensor family (defaults to resistive wave gauge). */
  sensorType?: BasinSensorType;
  /** Catch tank trough width (m model) when `sensorType === "BacFranchissement"`. */
  widthM?: number;
  /** Optional accent color for collar/ring & label badge. */
  color?: number;
}

export interface WaveProbeReading {
  id: string;
  label: string;
  sensorType: BasinSensorType;
  xBasinM: number;
  zBasinM: number;
  zElevationM: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  etaM: number;
  envelopeM: number;
  singularityStatus: SingularityStatus;
  selected: boolean;
  hovered: boolean;
}

export interface ProjectedProbeTooltip extends WaveProbeReading {
  screenX: number;
  screenY: number;
  visible: boolean;
}

export interface ProbeConditioningPair {
  a: string;
  b: string;
  dxM: number;
  sinSqKxDx: number;
}

export interface ProbeConditioningReport {
  readonly statusByProbeId: Readonly<Record<string, SingularityStatus>>;
  readonly singularPairs: readonly ProbeConditioningPair[];
  readonly minSinSq: number;
  readonly illConditioned: boolean;
}

export interface WaveProbeArrayOptions {
  probes?: ReadonlyArray<WaveProbeConfig>;
  basinLengthM: number;
  basinWidthM?: number;
  originX?: number;
  originZ?: number;
  waterLevelY?: number;
  floorY: number;
  gantryHeightAboveWaterM?: number;
  showLabels?: boolean;
  onSelectProbe?: (probeId: string | null) => void;
  onHoverProbe?: (probeId: string | null) => void;
}

const DEFAULT_PROBE_COLORS = [0x38bdf8, 0x22d3ee, 0xf59e0b, 0x34d399, 0xa78bfa, 0xfb7185];
const SINGULAR_WARNING_COLOR = 0xef4444;
const PRESSURE_SENSOR_COLOR = 0x38bdf8;
const CATCH_TANK_COLOR = 0x10b981;

/**
 * Default asymmetric 4-probe Mansard & Funke spacing centered in mid-basin.
 */
export function defaultProbeConfigs(basinLengthM: number): WaveProbeConfig[] {
  const mid = basinLengthM * 0.44;
  return [
    { id: "S1", label: "S1", sensorType: "SondeResistive", xBasinM: Math.max(0.5, mid - 0.55), zBasinM: 0, color: DEFAULT_PROBE_COLORS[0] },
    { id: "S2", label: "S2", sensorType: "SondeResistive", xBasinM: Math.max(0.8, mid - 0.18), zBasinM: 0, color: DEFAULT_PROBE_COLORS[1] },
    { id: "S3", label: "S3", sensorType: "SondeResistive", xBasinM: Math.min(basinLengthM - 1.2, mid + 0.43), zBasinM: 0, color: DEFAULT_PROBE_COLORS[2] },
    { id: "S4", label: "S4", sensorType: "SondeResistive", xBasinM: Math.min(basinLengthM - 0.6, mid + 1.38), zBasinM: 0, color: DEFAULT_PROBE_COLORS[3] },
  ];
}

/**
 * Evaluates Goda / Mansard & Funke `sin^2(k_x * dx)` spacing conditioning across
 * resistive gauges to highlight near-half-wavelength `L/2` singular pairs.
 */
export function evaluateProbeArrayConditioning(
  configs: ReadonlyArray<WaveProbeConfig>,
  waveLengthM: number,
  waveAngleDeg = 0,
): ProbeConditioningReport {
  if (!Number.isFinite(waveLengthM) || waveLengthM <= 0) {
    throw new RangeError(`waveLengthM doit etre fini et > 0 (recu ${waveLengthM}).`);
  }
  if (!Number.isFinite(waveAngleDeg)) {
    throw new RangeError(`waveAngleDeg doit etre fini (recu ${waveAngleDeg}).`);
  }

  const statusByProbeId: Record<string, SingularityStatus> = {};
  for (const cfg of configs) {
    statusByProbeId[cfg.id] = "ok";
  }

  const resistive = configs.filter((c) => (c.sensorType ?? "SondeResistive") === "SondeResistive");
  if (resistive.length < 2) {
    return { statusByProbeId, singularPairs: [], minSinSq: 1, illConditioned: false };
  }

  const cosBeta = Math.abs(Math.cos((waveAngleDeg * Math.PI) / 180));
  const kx = ((2 * Math.PI) / waveLengthM) * cosBeta;

  const singularPairs: ProbeConditioningPair[] = [];
  let minSinSq = 1;

  for (let i = 0; i < resistive.length; i += 1) {
    for (let j = i + 1; j < resistive.length; j += 1) {
      const a = resistive[i];
      const b = resistive[j];
      const dxM = Math.abs(b.xBasinM - a.xBasinM);
      const s = Math.sin(kx * dxM);
      const sinSq = s * s;
      minSinSq = Math.min(minSinSq, sinSq);
      if (sinSq < 0.08) {
        singularPairs.push({ a: a.id, b: b.id, dxM, sinSqKxDx: sinSq });
        statusByProbeId[a.id] = "singular";
        statusByProbeId[b.id] = "singular";
      }
    }
  }

  return {
    statusByProbeId,
    singularPairs,
    minSinSq,
    illConditioned: singularPairs.length > 0,
  };
}

interface SensorNode {
  config: WaveProbeConfig;
  sensorType: BasinSensorType;
  baseColor: number;
  root: THREE.Group;
  ring: THREE.Mesh | null;
  indicatorMaterial: THREE.MeshStandardMaterial;
  hitMesh: THREE.Mesh;
  badgeSprite: THREE.Sprite;
  badgeTexture: THREE.Texture;
  badgeCanvas: HTMLCanvasElement | null;
  lastRenderedBadgeKey: string;
  reading: WaveProbeReading;
}

/**
 * Dynamic N-sensor 3D hydraulic instrumentation array (`3..N` resistive probes,
 * caisson wall pressure cells, and overtopping crest catch tanks) with movable
 * bridge carriage, `L/2` singularity warning highlights, meniscus sync, and
 * DOM-projected tooltips.
 */
export class WaveProbeArray3D {
  readonly group: THREE.Group;

  private originX: number;
  private originZ: number;
  private basinLengthM: number;
  private basinWidthM: number;
  private waterLevelY: number;
  private floorY: number;
  private gantryHeight: number;
  private showLabels: boolean;
  private selectedId: string | null = null;
  private hoveredId: string | null = null;

  private probes: SensorNode[] = [];
  private gantryGroup: THREE.Group | null = null;
  private spacingBarMeshes: Array<{ a: string; b: string; mat: THREE.MeshStandardMaterial }> = [];
  private lastConditioningKey = "";
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly sharedMaterials: THREE.Material[] = [];
  private readonly onSelectProbe?: (probeId: string | null) => void;
  private readonly onHoverProbe?: (probeId: string | null) => void;
  private readonly scratchVec = new THREE.Vector3();

  constructor(options: WaveProbeArrayOptions) {
    this.group = new THREE.Group();
    this.group.name = "WAVE_PROBE_ARRAY";
    this.originX = options.originX ?? -options.basinLengthM * 0.5;
    this.originZ = options.originZ ?? 0;
    this.basinLengthM = Math.max(2, options.basinLengthM);
    this.basinWidthM = Math.max(0.5, options.basinWidthM ?? Math.min(18, options.basinLengthM * 0.6));
    this.waterLevelY = options.waterLevelY ?? 0;
    this.floorY = options.floorY;
    this.gantryHeight = options.gantryHeightAboveWaterM ?? Math.max(0.46, Math.min(0.85, this.basinWidthM * 0.035));
    this.showLabels = options.showLabels ?? true;
    this.onSelectProbe = options.onSelectProbe;
    this.onHoverProbe = options.onHoverProbe;

    const initialProbes = options.probes ?? defaultProbeConfigs(options.basinLengthM);
    this.setProbes(initialProbes);
  }

  /**
   * Builds any arbitrary `N >= 1` sensor plan without truncating gauges.
   */
  setProbes(configs: ReadonlyArray<WaveProbeConfig>): void {
    this.clearProbeNodes();
    this.lastConditioningKey = "";
    if (configs.length === 0) return;

    // Adaptive visual scale so probes remain unmistakably readable in both 0.6 m flumes and 36 m 3D basins
    const visualScale = Math.max(1.0, Math.min(2.6, Math.max(this.basinLengthM, this.basinWidthM) / 14));
    const rodRadius = 0.0085 * visualScale;
    const dipBelowWater = Math.min(0.32, Math.max(0.1, (this.waterLevelY - this.floorY) * 0.48));
    const rodLen = this.gantryHeight + dipBelowWater;

    const rodGeom = new THREE.CylinderGeometry(rodRadius, rodRadius, rodLen, 10);
    const ringGeom = new THREE.TorusGeometry(0.055 * visualScale, 0.011 * visualScale, 10, 28);
    ringGeom.rotateX(Math.PI / 2);
    const headGeom = new THREE.BoxGeometry(0.08 * visualScale, 0.058 * visualScale, 0.08 * visualScale);
    const hitRadius = Math.min(0.11, 0.085 * visualScale);
    const hitGeom = new THREE.CylinderGeometry(hitRadius, hitRadius, rodLen + 0.16, 12);

    const pressureDiscGeom = new THREE.CylinderGeometry(0.036 * visualScale, 0.036 * visualScale, 0.022 * visualScale, 16);
    pressureDiscGeom.rotateZ(Math.PI / 2);
    const pressureConduitGeom = new THREE.CylinderGeometry(0.009 * visualScale, 0.009 * visualScale, 0.55, 8);
    const pressureHitGeom = new THREE.SphereGeometry(0.12 * visualScale, 10, 8);

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xd5dfe6,
      roughness: 0.25,
      metalness: 0.85,
      envMapIntensity: 1.0,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.5,
      metalness: 0.35,
    });
    const troughMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.44,
      metalness: 0.58,
    });
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.sharedGeometries.push(
      rodGeom,
      ringGeom,
      headGeom,
      hitGeom,
      pressureDiscGeom,
      pressureConduitGeom,
      pressureHitGeom,
    );
    this.sharedMaterials.push(steelMat, headMat, troughMat, hitMat);

    let minResX = Infinity;
    let maxResX = -Infinity;
    let minResZ = Infinity;
    let maxResZ = -Infinity;
    let resCount = 0;

    for (let i = 0; i < configs.length; i += 1) {
      const cfg = configs[i];
      const sensorType: BasinSensorType = cfg.sensorType ?? "SondeResistive";
      const zBasinM = cfg.zBasinM ?? 0;
      const zElevationM =
        cfg.zElevationM ??
        (sensorType === "CapteurPressionWall"
          ? -Math.max(0.1, (this.waterLevelY - this.floorY) * 0.25)
          : sensorType === "BacFranchissement"
            ? 0.22
            : 0);
      const worldX = this.originX + cfg.xBasinM;
      const worldZ = this.originZ + zBasinM;
      const worldY = this.waterLevelY + zElevationM;

      const root = new THREE.Group();
      root.name = `WAVE_PROBE_${cfg.id}`;
      root.position.set(worldX, 0, worldZ);

      const defaultAccent =
        sensorType === "CapteurPressionWall"
          ? PRESSURE_SENSOR_COLOR
          : sensorType === "BacFranchissement"
            ? CATCH_TANK_COLOR
            : DEFAULT_PROBE_COLORS[i % DEFAULT_PROBE_COLORS.length];
      const accent = cfg.color ?? defaultAccent;
      const indicatorMaterial = new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.15,
      });

      let ring: THREE.Mesh | null = null;
      let hitMesh: THREE.Mesh;
      let labelOffsetY = this.waterLevelY + this.gantryHeight + 0.11;

      if (sensorType === "SondeResistive") {
        minResX = Math.min(minResX, worldX);
        maxResX = Math.max(maxResX, worldX);
        minResZ = Math.min(minResZ, worldZ);
        maxResZ = Math.max(maxResZ, worldZ);
        resCount += 1;

        const rodA = new THREE.Mesh(rodGeom, steelMat);
        rodA.position.set(0, this.waterLevelY + (this.gantryHeight - dipBelowWater) * 0.5, -0.012);
        rodA.castShadow = true;
        const rodB = new THREE.Mesh(rodGeom, steelMat);
        rodB.position.set(0, this.waterLevelY + (this.gantryHeight - dipBelowWater) * 0.5, 0.012);
        rodB.castShadow = true;
        root.add(rodA, rodB);

        const head = new THREE.Mesh(headGeom, headMat);
        head.position.set(0, this.waterLevelY + this.gantryHeight, 0);
        head.castShadow = true;
        root.add(head);

        ring = new THREE.Mesh(ringGeom, indicatorMaterial);
        ring.position.set(0, this.waterLevelY, 0);
        ring.name = `WAVE_PROBE_RING_${cfg.id}`;
        root.add(ring);

        hitMesh = new THREE.Mesh(hitGeom, hitMat);
        hitMesh.position.set(0, this.waterLevelY + (this.gantryHeight - dipBelowWater) * 0.5, 0);
      } else if (sensorType === "CapteurPressionWall") {
        const flange = new THREE.Mesh(pressureDiscGeom, steelMat);
        flange.position.set(0, worldY, 0);
        flange.name = `PRESSURE_CELL_${cfg.id}`;
        root.add(flange);

        const diaphragm = new THREE.Mesh(pressureDiscGeom, indicatorMaterial);
        diaphragm.scale.set(0.65, 1.12, 0.65);
        diaphragm.position.set(-0.004, worldY, 0);
        root.add(diaphragm);

        const conduit = new THREE.Mesh(pressureConduitGeom, steelMat);
        conduit.position.set(0.014, worldY + 0.25, 0);
        root.add(conduit);

        hitMesh = new THREE.Mesh(pressureHitGeom, hitMat);
        hitMesh.position.set(0, worldY, 0);
        labelOffsetY = worldY + 0.18;
      } else {
        // BacFranchissement overtopping catch tank
        const chuteW = Math.max(0.18, cfg.widthM ?? 0.36);
        const trayGeom = new THREE.BoxGeometry(0.28, 0.14, chuteW);
        const lipGeom = new THREE.BoxGeometry(0.12, 0.025, chuteW * 0.96);
        const gaugeGeom = new THREE.CylinderGeometry(0.018, 0.018, 0.18, 12);
        this.sharedGeometries.push(trayGeom, lipGeom, gaugeGeom);

        const tray = new THREE.Mesh(trayGeom, troughMat);
        tray.position.set(0, worldY, 0);
        tray.castShadow = true;
        tray.name = `CATCH_TANK_${cfg.id}`;
        root.add(tray);

        const lip = new THREE.Mesh(lipGeom, steelMat);
        lip.position.set(-0.18, worldY + 0.05, 0);
        lip.rotation.z = 0.28;
        root.add(lip);

        const gauge = new THREE.Mesh(gaugeGeom, indicatorMaterial);
        gauge.position.set(0.11, worldY + 0.03, chuteW * 0.35);
        root.add(gauge);

        hitMesh = new THREE.Mesh(pressureHitGeom, hitMat);
        hitMesh.position.set(0, worldY + 0.04, 0);
        labelOffsetY = worldY + 0.2;
      }

      hitMesh.name = `PROBE_HIT_${cfg.id}`;
      hitMesh.userData.probeId = cfg.id;
      root.add(hitMesh);

      const badgeCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
      let badgeTexture: THREE.Texture;
      if (badgeCanvas) {
        badgeCanvas.width = 208;
        badgeCanvas.height = 76;
        badgeTexture = new THREE.CanvasTexture(badgeCanvas);
      } else {
        badgeTexture = new THREE.DataTexture(new Uint8Array([15, 23, 42, 200]), 1, 1, THREE.RGBAFormat);
        badgeTexture.needsUpdate = true;
      }
      badgeTexture.colorSpace = THREE.SRGBColorSpace;
      const spriteMat = new THREE.SpriteMaterial({
        map: badgeTexture,
        transparent: true,
        depthTest: false,
      });
      const badgeSprite = new THREE.Sprite(spriteMat);
      badgeSprite.position.set(0, labelOffsetY + 0.14 * visualScale, 0);
      badgeSprite.scale.set(0.56 * visualScale, 0.205 * visualScale, 1);
      badgeSprite.visible = this.showLabels;
      badgeSprite.renderOrder = 10;
      root.add(badgeSprite);

      this.group.add(root);
      const reading: WaveProbeReading = {
        id: cfg.id,
        label: cfg.label,
        sensorType,
        xBasinM: cfg.xBasinM,
        zBasinM,
        zElevationM,
        worldX,
        worldY,
        worldZ,
        etaM: 0,
        envelopeM: 0,
        singularityStatus: "ok",
        selected: cfg.id === this.selectedId,
        hovered: cfg.id === this.hoveredId,
      };
      const node: SensorNode = {
        config: { ...cfg, zBasinM, zElevationM, sensorType, color: accent },
        sensorType,
        baseColor: accent,
        root,
        ring,
        indicatorMaterial,
        hitMesh,
        badgeSprite,
        badgeTexture,
        badgeCanvas,
        lastRenderedBadgeKey: "",
        reading,
      };
      this.paintBadge(node);
      this.probes.push(node);
    }

    // Full-width Rolling Laboratory Instrumentation Footbridge ("Passerelle Porte-Sondes sur Rails")
    if (resCount > 0) {
      this.gantryGroup = new THREE.Group();
      this.gantryGroup.name = "PROBE_INSTRUMENT_CARRIAGE";
      const beamMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.42,
        metalness: 0.72,
      });
      const railYellowMat = new THREE.MeshStandardMaterial({
        color: 0xeab308,
        roughness: 0.44,
        metalness: 0.35,
      });
      const deckMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.58,
        metalness: 0.5,
      });
      this.sharedMaterials.push(beamMat, railYellowMat, deckMat);

      const carriageY = this.waterLevelY + this.gantryHeight + 0.036;
      const spanX = Math.max(0.85, maxResX - minResX + 0.65);
      const centerX = (minResX + maxResX) * 0.5;
      const bridgeSpanZ = this.basinWidthM + 0.42;
      const halfBridgeZ = bridgeSpanZ * 0.5;

      // Twin transverse main girders spanning across basin coping walls (-Z to +Z)
      const girderGeom = new THREE.BoxGeometry(0.09 * Math.min(1.8, visualScale), 0.11 * Math.min(1.8, visualScale), bridgeSpanZ);
      const bogieGeom = new THREE.BoxGeometry(Math.max(0.55, spanX * 0.45), 0.16, 0.18);
      const handrailGeom = new THREE.BoxGeometry(0.035, 0.035, bridgeSpanZ);
      const deckGeom = new THREE.BoxGeometry(Math.min(0.68, Math.max(0.34, spanX * 0.28)), 0.03, bridgeSpanZ - 0.12);
      this.sharedGeometries.push(girderGeom, bogieGeom, handrailGeom, deckGeom);

      const frontGirderX = minResX - 0.18;
      const rearGirderX = Math.max(maxResX + 0.18, frontGirderX + 0.52);
      const midBridgeX = (frontGirderX + rearGirderX) * 0.5;

      const girderA = new THREE.Mesh(girderGeom, beamMat);
      girderA.position.set(frontGirderX, carriageY + 0.05, this.originZ);
      girderA.castShadow = true;
      const girderB = new THREE.Mesh(girderGeom, beamMat);
      girderB.position.set(rearGirderX, carriageY + 0.05, this.originZ);
      girderB.castShadow = true;
      this.gantryGroup.add(girderA, girderB);

      // Wheeled end bogies resting on the basin coping walls
      for (const sgn of [-1, 1] as const) {
        const bogie = new THREE.Mesh(bogieGeom, railYellowMat);
        bogie.position.set(midBridgeX, carriageY - 0.04, this.originZ + sgn * halfBridgeZ);
        bogie.castShadow = true;
        this.gantryGroup.add(bogie);
      }

      // Galvanized catwalk deck + safety yellow handrail on wide basins
      if (this.basinWidthM >= 2.2) {
        const catwalk = new THREE.Mesh(deckGeom, deckMat);
        catwalk.position.set(midBridgeX, carriageY + 0.11, this.originZ);
        catwalk.receiveShadow = true;
        const railTop = new THREE.Mesh(handrailGeom, railYellowMat);
        railTop.position.set(rearGirderX, carriageY + 0.72, this.originZ);
        this.gantryGroup.add(catwalk, railTop);
      }

      // Longitudinal instrumentation mounting rails tying each resistive probe mast to the bridge
      const xRailGeom = new THREE.BoxGeometry(spanX, 0.036 * Math.min(1.6, visualScale), 0.05 * Math.min(1.6, visualScale));
      this.sharedGeometries.push(xRailGeom);
      const uniqueZs = Array.from(
        new Set(
          this.probes
            .filter((n) => n.sensorType === "SondeResistive")
            .map((n) => Math.round(n.reading.worldZ * 20) / 20),
        ),
      );
      for (const uz of uniqueZs) {
        const rail = new THREE.Mesh(xRailGeom, beamMat);
        rail.position.set(centerX, carriageY, uz);
        rail.castShadow = true;
        this.gantryGroup.add(rail);
      }

      // Visual longitudinal spacing dimension bars (Delta-X) between consecutive resistive probes
      const resistiveOrdered = this.probes
        .filter((n) => n.sensorType === "SondeResistive")
        .slice()
        .sort((p, q) => p.reading.worldX - q.reading.worldX);
      for (let i = 0; i < resistiveOrdered.length - 1; i += 1) {
        const a = resistiveOrdered[i];
        const b = resistiveOrdered[i + 1];
        const dx = Math.abs(b.reading.worldX - a.reading.worldX);
        if (dx < 0.04) continue;
        const barMat = new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x059669,
          emissiveIntensity: 0.45,
          roughness: 0.35,
        });
        this.sharedMaterials.push(barMat);
        const barGeom = new THREE.BoxGeometry(dx, 0.022 * Math.min(1.6, visualScale), 0.022 * Math.min(1.6, visualScale));
        this.sharedGeometries.push(barGeom);
        const bar = new THREE.Mesh(barGeom, barMat);
        bar.position.set(
          (a.reading.worldX + b.reading.worldX) * 0.5,
          carriageY + 0.038 * Math.min(1.5, visualScale),
          (a.reading.worldZ + b.reading.worldZ) * 0.5,
        );
        bar.name = `PROBE_SPACING_BAR_${a.config.id}_${b.config.id}`;
        this.gantryGroup.add(bar);
        this.spacingBarMeshes.push({ a: a.config.id, b: b.config.id, mat: barMat });
      }

      this.gantryGroup.traverse((obj) => {
        obj.userData.ignoreRaycast = true;
      });
      this.group.add(this.gantryGroup);
    }

    this.group.updateMatrixWorld(true);
  }

  /**
   * Evaluates Mansard & Funke `L/2` spacing singularities across resistive probes
   * and updates indicator highlights (`"singular"` amber-red vs `"ok"`).
   */
  applyConditioning(waveLengthM: number, waveAngleDeg = 0): ProbeConditioningReport {
    const report = evaluateProbeArrayConditioning(
      this.probes.map((p) => p.config),
      waveLengthM,
      waveAngleDeg,
    );
    for (const node of this.probes) {
      const status = report.statusByProbeId[node.config.id] ?? "ok";
      node.reading = { ...node.reading, singularityStatus: status };
      const targetColor = status === "singular" ? SINGULAR_WARNING_COLOR : node.baseColor;
      node.indicatorMaterial.color.setHex(targetColor);
      node.indicatorMaterial.emissive.setHex(targetColor);
      if (this.showLabels) {
        this.paintBadge(node);
      }
    }
    for (const bar of this.spacingBarMeshes) {
      const pairSingular = report.singularPairs.some(
        (p) => (p.a === bar.a && p.b === bar.b) || (p.a === bar.b && p.b === bar.a),
      );
      const col = pairSingular ? SINGULAR_WARNING_COLOR : 0x10b981;
      bar.mat.color.setHex(col);
      bar.mat.emissive.setHex(col);
    }
    return report;
  }

  /**
   * Synchronizes every probe's elevation ring, pressure head / overtopping readout,
   * singularity diagnostics, badge, and water meniscus footprints against `BasinWaterEngine`.
   */
  update(waterEngine: BasinWaterEngine, timeSec = waterEngine.getTime()): WaveProbeReading[] {
    const dom = estimateDominantWaveParams(waterEngine.getComponents());
    if (dom) {
      const condKey = `${dom.wavelengthM.toFixed(4)}:${dom.waveAngleDeg.toFixed(2)}:${this.probes.length}`;
      if (condKey !== this.lastConditioningKey) {
        this.lastConditioningKey = condKey;
        this.applyConditioning(dom.wavelengthM, dom.waveAngleDeg);
      }
    }

    const footprints: WaterProbeFootprint[] = [];
    const readings: WaveProbeReading[] = [];
    const waterBaseY = waterEngine.mesh.position.y;

    for (let i = 0; i < this.probes.length; i += 1) {
      const node = this.probes[i];
      const worldY = waterEngine.evaluateElevation(
        node.reading.worldX,
        node.reading.worldZ,
        timeSec,
      );
      const etaM = worldY - waterBaseY;
      const envelopeM = waterEngine.evaluateEnvelopeBasin(
        node.config.xBasinM,
        node.config.zBasinM ?? 0,
      );

      const isSelected = node.config.id === this.selectedId;
      const isHovered = node.config.id === this.hoveredId;

      if (node.ring) {
        node.ring.position.y = worldY + 0.002;
        const ringScale = isSelected ? 1.45 : isHovered ? 1.25 : 1.0;
        node.ring.scale.set(ringScale, 1, ringScale);
        footprints.push({
          x: node.reading.worldX,
          z: node.reading.worldZ,
          radius: 0.018,
          active: true,
        });
      }
      node.indicatorMaterial.emissiveIntensity =
        node.reading.singularityStatus === "singular"
          ? 1.55
          : isSelected
            ? 1.45
            : isHovered
              ? 1.0
              : 0.55;

      node.reading = {
        ...node.reading,
        etaM,
        envelopeM,
        selected: isSelected,
        hovered: isHovered,
      };
      if (this.showLabels) {
        this.paintBadge(node);
      }
      readings.push(node.reading);
    }

    waterEngine.setProbeFootprints(footprints.slice(0, MAX_WATER_PROBES));
    return readings;
  }

  getReadings(): WaveProbeReading[] {
    return this.probes.map((p) => ({ ...p.reading }));
  }

  getPickTargets(): THREE.Object3D[] {
    return this.probes.map((p) => p.hitMesh);
  }

  pickFromRaycaster(raycaster: THREE.Raycaster): string | null {
    this.group.updateMatrixWorld(true);
    const hits = raycaster.intersectObjects(this.getPickTargets(), false);
    if (hits.length === 0) return null;
    const probeId = hits[0].object.userData?.probeId;
    return typeof probeId === "string" ? probeId : null;
  }

  setSelectedProbe(probeId: string | null): void {
    if (this.selectedId === probeId) return;
    this.selectedId = probeId;
    for (const node of this.probes) {
      node.reading = { ...node.reading, selected: node.config.id === probeId };
      this.paintBadge(node);
    }
    this.onSelectProbe?.(probeId);
  }

  setHoveredProbe(probeId: string | null): void {
    if (this.hoveredId === probeId) return;
    this.hoveredId = probeId;
    for (const node of this.probes) {
      node.reading = { ...node.reading, hovered: node.config.id === probeId };
      this.paintBadge(node);
    }
    this.onHoverProbe?.(probeId);
  }

  getSelectedProbeId(): string | null {
    return this.selectedId;
  }

  /**
   * Projects sensor coordinates into viewport pixels for crisp React HUD tooltips.
   */
  getProjectedTooltips(
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
  ): ProjectedProbeTooltip[] {
    const out: ProjectedProbeTooltip[] = [];
    for (const node of this.probes) {
      const anchorY =
        node.sensorType === "SondeResistive"
          ? this.waterLevelY + this.gantryHeight + 0.06
          : node.reading.worldY + 0.08;
      this.scratchVec.set(node.reading.worldX, anchorY, node.reading.worldZ);
      this.scratchVec.project(camera);
      const visible =
        this.scratchVec.z >= -1 &&
        this.scratchVec.z <= 1 &&
        this.scratchVec.x >= -1.1 &&
        this.scratchVec.x <= 1.1 &&
        this.scratchVec.y >= -1.1 &&
        this.scratchVec.y <= 1.1;
      out.push({
        ...node.reading,
        screenX: (this.scratchVec.x * 0.5 + 0.5) * viewportWidth,
        screenY: (-this.scratchVec.y * 0.5 + 0.5) * viewportHeight,
        visible,
      });
    }
    return out;
  }

  private paintBadge(node: SensorNode): void {
    if (!node.badgeCanvas) return;
    const mm = Math.round(node.reading.etaM * 1000);
    const stateFlag = `${node.reading.selected ? "S" : node.reading.hovered ? "H" : "N"}:${node.reading.singularityStatus}`;
    const key = `${node.config.label}:${mm}:${stateFlag}`;
    if (key === node.lastRenderedBadgeKey) return;
    node.lastRenderedBadgeKey = key;

    const ctx = node.badgeCanvas.getContext("2d");
    if (!ctx) return;
    const { width, height } = node.badgeCanvas;
    ctx.clearRect(0, 0, width, height);

    const active = node.reading.selected || node.reading.hovered;
    const isSingular = node.reading.singularityStatus === "singular";
    ctx.fillStyle = isSingular
      ? "rgba(127, 29, 29, 0.92)"
      : node.reading.selected
        ? "rgba(14, 116, 144, 0.94)"
        : active
          ? "rgba(15, 23, 42, 0.90)"
          : "rgba(15, 23, 42, 0.78)";
    ctx.strokeStyle = isSingular
      ? "#ef4444"
      : node.reading.selected
        ? "#38bdf8"
        : "rgba(148, 163, 184, 0.65)";
    ctx.lineWidth = node.reading.selected || isSingular ? 3 : 2;
    ctx.beginPath();
    ctx.roundRect(4, 4, width - 8, height - 8, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 22px sans-serif";
    ctx.textBaseline = "middle";
    const suffix = isSingular ? " [L/2!]" : "";
    ctx.fillText(`${node.config.label}${suffix}`, 14, height * 0.34);

    const sign = node.reading.etaM >= 0 ? "+" : "";
    ctx.fillStyle = isSingular ? "#fca5a5" : "#7dd3fc";
    ctx.font = "600 20px monospace";
    ctx.fillText(`${sign}${(node.reading.etaM * 100).toFixed(2)} cm`, 14, height * 0.72);

    node.badgeTexture.needsUpdate = true;
  }

  private clearProbeNodes(): void {
    for (const node of this.probes) {
      node.indicatorMaterial.dispose();
      node.badgeTexture.dispose();
      node.badgeSprite.material.dispose();
      node.root.removeFromParent();
    }
    this.probes = [];
    this.spacingBarMeshes = [];
    if (this.gantryGroup) {
      this.gantryGroup.removeFromParent();
      this.gantryGroup = null;
    }
    for (const g of this.sharedGeometries) g.dispose();
    for (const m of this.sharedMaterials) m.dispose();
    this.sharedGeometries.length = 0;
    this.sharedMaterials.length = 0;
  }

  dispose(): void {
    this.clearProbeNodes();
    this.group.removeFromParent();
  }
}
