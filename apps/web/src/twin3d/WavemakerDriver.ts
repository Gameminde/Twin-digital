import * as THREE from "three";
import type { BasinWaterEngine } from "../ship3d/water/BasinWaterEngine";
import type { WaveComponent } from "../ship3d/water/waveKinematics";
import { WaveDirectionIndicator } from "./WaveDirectionIndicator";

export type WavemakerType = "piston" | "flap";

export interface WavemakerKinematicsState {
  /** Horizontal stroke at the free-surface level (m), +X into the basin. */
  displacementM: number;
  /** Horizontal paddle velocity at free surface (m/s). */
  velocityMps: number;
  /** Flap hinge tilt angle around Z (radians, negative tilts top toward +X). */
  flapAngleRad: number;
  /** Incident wave elevation eta(x_b = 0, y_b, t) right at the paddle face (m). */
  etaAtPaddleM: number;
}

export interface WavemakerSegmentState extends WavemakerKinematicsState {
  readonly index: number;
  readonly yBasinM: number;
  readonly worldZ: number;
}

export interface WavemakerDriverOptions {
  /** Wavemaker type: piston (translating board) or bottom-hinged flap. */
  type?: WavemakerType;
  /** World X coordinate of the neutral paddle face (`basin x = 0`). */
  originX: number;
  /** World Z center of the paddle. */
  originZ?: number;
  /** Basin width along Z (m). */
  widthM: number;
  /** Basin water depth (m). */
  waterDepthM: number;
  /** World Y of the tank floor. */
  floorY: number;
  /** Height of paddle top above calm waterline (m). */
  freeboardM?: number;
  /** Optional physical stroke cap (m) to prevent mechanical overrun on tiny frequencies. */
  maxStrokeM?: number;
  /** Number of articulated snake paddles along Y (auto >= 8 on wide 3D basins when omitted). */
  paddleSegments?: number;
  /** Initial directional attack angle beta in degrees (for surface wave-ray indicator). */
  waveAngleDeg?: number;
  /** Render directional wave-ray + attack-angle indicator arc ahead of structure (default true). */
  showDirectionIndicator?: boolean;
  /** Basin longitudinal X placement of directional wave-ray indicator (m). */
  indicatorBasinX?: number;
}

/**
 * Biesel (1951) linear wavemaker transfer function `H / S_0` (= `eta_a / stroke_a`).
 * Safeguarded against overflow at deep-water `kd >> 1` and near-zero `kd`.
 */
export function computeBieselTransfer(kd: number, type: WavemakerType): number {
  if (!Number.isFinite(kd) || kd <= 0) return 1;
  if (kd > 20) {
    return type === "piston" ? 2.0 : 2.0 * (1.0 - 1.0 / kd);
  }
  const sinhKd = Math.sinh(kd);
  const coshKd = Math.cosh(kd);
  const sinh2Kd = Math.sinh(2 * kd);
  const denom = 2 * kd + sinh2Kd;
  if (denom <= 1e-12) return type === "piston" ? kd : 0.5 * kd;

  if (type === "piston") {
    return (4 * sinhKd * sinhKd) / denom;
  }
  const num = 4 * (sinhKd / kd) * (kd * sinhKd - coshKd + 1);
  return Math.max(0.05, num / denom);
}

/**
 * Computes directional multi-paddle snake wavemaker stroke `X_p(y_b, t)` and
 * velocity at transverse paddle position `yBasinM`, including exact oblique
 * snake phase lag `k_y * yBasinM = k * sin(theta) * yBasinM`.
 */
export function computeWavemakerKinematicsAt(
  timeSec: number,
  components: readonly WaveComponent[],
  waterDepthM: number,
  yBasinM: number,
  type: WavemakerType = "piston",
  maxStrokeM = Math.max(0.15, waterDepthM * 0.45),
): WavemakerKinematicsState {
  const depth = Math.max(0.05, waterDepthM);
  let displacementM = 0;
  let velocityMps = 0;
  let etaAtPaddleM = 0;

  for (let i = 0; i < components.length; i += 1) {
    const c = components[i];
    const biesel = Math.max(0.08, computeBieselTransfer(c.k * depth, type));
    const strokeAmp = c.amplitude / biesel;
    const ky = c.k * c.cy;
    const arg = ky * yBasinM - c.omega * timeSec + c.phase;
    etaAtPaddleM += c.amplitude * Math.cos(arg);
    displacementM += -strokeAmp * Math.sin(arg);
    velocityMps += strokeAmp * c.omega * Math.cos(arg);
  }

  const clampedDisp = Math.max(-maxStrokeM, Math.min(maxStrokeM, displacementM));
  const flapAngleRad = type === "flap" ? -Math.atan2(clampedDisp, depth) : 0;

  return {
    displacementM: clampedDisp,
    velocityMps,
    flapAngleRad,
    etaAtPaddleM,
  };
}

/**
 * Centerline wavemaker stroke `X_p(y_b = 0, t)` and velocity `dX_p/dt`
 * strictly in phase with `eta_inc(x_b = 0, y_b = 0, t)`.
 */
export function computeWavemakerKinematics(
  timeSec: number,
  components: readonly WaveComponent[],
  waterDepthM: number,
  type: WavemakerType = "piston",
  maxStrokeM = Math.max(0.15, waterDepthM * 0.45),
): WavemakerKinematicsState {
  return computeWavemakerKinematicsAt(timeSec, components, waterDepthM, 0, type, maxStrokeM);
}

interface SnakeSegmentNode {
  pivot: THREE.Group;
  yBasinM: number;
  state: WavemakerKinematicsState;
}

/**
 * Animated hydraulic laboratory wavemaker driver synchronized with `BasinWaterEngine`.
 * Supports single 2D paddle flumes AND segmented multi-paddle snake articulation with
 * oblique `k_y * y` phase lag plus a synchronized water-surface wave-ray indicator.
 */
export class WavemakerDriver {
  readonly group: THREE.Group;
  readonly pivotGroup: THREE.Group;
  readonly snakeGroup: THREE.Group;
  readonly directionIndicator: WaveDirectionIndicator | null;

  private type: WavemakerType;
  private originX: number;
  private originZ: number;
  private widthM: number;
  private waterDepthM: number;
  private floorY: number;
  private maxStrokeM: number;
  private readonly freeboardM: number;
  private paddleSegments: number;

  private readonly proceduralGroup: THREE.Group;
  private readonly reactionFrameGroup: THREE.Group;
  private segmentNodes: SnakeSegmentNode[] = [];
  private cadAttachment: THREE.Object3D | null = null;
  private readonly disposableResources: Array<{ dispose(): void }> = [];
  private lastState: WavemakerKinematicsState = {
    displacementM: 0,
    velocityMps: 0,
    flapAngleRad: 0,
    etaAtPaddleM: 0,
  };

  constructor(options: WavemakerDriverOptions) {
    this.type = options.type ?? "piston";
    this.originX = options.originX;
    this.originZ = options.originZ ?? 0;
    this.widthM = Math.max(0.4, options.widthM);
    this.waterDepthM = Math.max(0.1, options.waterDepthM);
    this.floorY = options.floorY;
    this.freeboardM = options.freeboardM ?? 0.22;
    this.maxStrokeM = options.maxStrokeM ?? Math.max(0.18, this.waterDepthM * 0.45);
    this.paddleSegments =
      options.paddleSegments !== undefined
        ? Math.max(1, Math.round(options.paddleSegments))
        : this.widthM > 3.0
          ? Math.max(8, Math.min(28, Math.round(this.widthM / 1.0)))
          : 1;

    this.group = new THREE.Group();
    this.group.name = "WAVEMAKER_ASSEMBLY";

    this.pivotGroup = new THREE.Group();
    this.pivotGroup.name = "WAVEMAKER_PADDLE_PIVOT";
    this.pivotGroup.position.set(this.originX, this.floorY, this.originZ);
    this.group.add(this.pivotGroup);

    this.snakeGroup = new THREE.Group();
    this.snakeGroup.name = "WAVEMAKER_SNAKE_SEGMENTS";
    this.group.add(this.snakeGroup);

    this.proceduralGroup = new THREE.Group();
    this.proceduralGroup.name = "WAVEMAKER_PROCEDURAL_PADDLE";
    this.pivotGroup.add(this.proceduralGroup);

    this.reactionFrameGroup = new THREE.Group();
    this.reactionFrameGroup.name = "WAVEMAKER_REACTION_FRAME";
    this.group.add(this.reactionFrameGroup);

    this.rebuildProceduralPaddles();

    if (options.showDirectionIndicator ?? true) {
      const indicatorXBasin = options.indicatorBasinX ?? Math.min(8.0, Math.max(1.8, this.widthM * 0.28));
      this.directionIndicator = new WaveDirectionIndicator({
        worldX: this.originX + indicatorXBasin,
        worldZ: this.originZ,
        waterLevelY: this.floorY + this.waterDepthM,
        scaleLengthM: Math.min(3.4, Math.max(1.1, this.widthM * 0.14)),
        waveAngleDeg: options.waveAngleDeg ?? 0,
      });
      this.group.add(this.directionIndicator.group);
    } else {
      this.directionIndicator = null;
    }
  }

  private createPaddleMaterials(): {
    bladeMat: THREE.MeshStandardMaterial;
    steelMat: THREE.MeshStandardMaterial;
    stripeMat: THREE.MeshStandardMaterial;
  } {
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x265e7d,
      roughness: 0.42,
      metalness: 0.35,
      envMapIntensity: 0.85,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xc2cdd4,
      roughness: 0.28,
      metalness: 0.82,
      envMapIntensity: 1.05,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xe67e22,
      roughness: 0.5,
      metalness: 0.1,
    });
    this.disposableResources.push(bladeMat, steelMat, stripeMat);
    return { bladeMat, steelMat, stripeMat };
  }

  private buildSingleBladeUnit(
    parent: THREE.Group,
    segWidth: number,
    paddleH: number,
    thickness: number,
    mats: { bladeMat: THREE.Material; steelMat: THREE.Material; stripeMat: THREE.Material },
    rodSpreadZ: readonly number[],
  ): void {
    const bladeGeom = new THREE.BoxGeometry(thickness, paddleH, segWidth);
    const blade = new THREE.Mesh(bladeGeom, mats.bladeMat);
    blade.position.set(-thickness * 0.5, paddleH * 0.5, 0);
    blade.castShadow = true;
    blade.receiveShadow = true;
    blade.name = "WAVEMAKER_BLADE";
    parent.add(blade);
    this.disposableResources.push(bladeGeom);

    const railGeom = new THREE.BoxGeometry(thickness * 1.35, Math.max(0.025, paddleH * 0.04), segWidth);
    const rail = new THREE.Mesh(railGeom, mats.stripeMat);
    rail.position.set(-thickness * 0.5, paddleH + 0.012, 0);
    rail.castShadow = true;
    parent.add(rail);
    this.disposableResources.push(railGeom);

    const rodLen = Math.max(0.35, this.waterDepthM * 0.65);
    const rodRadius = Math.max(0.012, thickness * 0.28);
    const rodGeom = new THREE.CylinderGeometry(rodRadius, rodRadius, rodLen, 14);
    rodGeom.rotateZ(Math.PI / 2);
    this.disposableResources.push(rodGeom);

    for (const zOff of rodSpreadZ) {
      const rod = new THREE.Mesh(rodGeom, mats.steelMat);
      rod.position.set(-thickness - rodLen * 0.5, paddleH * 0.78, zOff);
      rod.castShadow = true;
      parent.add(rod);
    }
  }

  private rebuildProceduralPaddles(): void {
    this.proceduralGroup.clear();
    this.snakeGroup.clear();
    this.reactionFrameGroup.clear();
    this.segmentNodes = [];
    for (const res of this.disposableResources) res.dispose();
    this.disposableResources.length = 0;

    const paddleH = this.waterDepthM + this.freeboardM;
    const totalW = Math.max(0.3, this.widthM - 0.04);
    const thickness = Math.max(0.035, Math.min(0.08, this.widthM * 0.02));
    const mats = this.createPaddleMaterials();

    // Stationary servo-hydraulic reaction frame & actuator cylinders behind X = originX
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.72,
    });
    const cylinderMat = new THREE.MeshStandardMaterial({
      color: 0x0369a1,
      roughness: 0.36,
      metalness: 0.58,
    });
    this.disposableResources.push(frameMat, cylinderMat);

    const frameBackX = this.originX - Math.max(0.55, this.waterDepthM * 0.62);
    const headerBeamGeom = new THREE.BoxGeometry(0.14, 0.14, totalW + 0.16);
    const headerBeam = new THREE.Mesh(headerBeamGeom, frameMat);
    headerBeam.position.set(frameBackX, this.floorY + paddleH * 0.82, this.originZ);
    headerBeam.castShadow = true;
    this.reactionFrameGroup.add(headerBeam);
    this.disposableResources.push(headerBeamGeom);

    const cylCount = this.paddleSegments > 1 ? Math.min(this.paddleSegments, 14) : Math.max(2, Math.round(totalW / 1.5));
    const cylLen = Math.max(0.28, this.waterDepthM * 0.38);
    const cylGeom = new THREE.CylinderGeometry(0.036, 0.036, cylLen, 12);
    cylGeom.rotateZ(Math.PI / 2);
    const postGeom = new THREE.BoxGeometry(0.1, paddleH * 0.95, 0.1);
    this.disposableResources.push(cylGeom, postGeom);

    for (let k = 0; k < cylCount; k += 1) {
      const frac = cylCount === 1 ? 0.5 : k / (cylCount - 1);
      const zPos = this.originZ + (frac - 0.5) * (totalW * 0.88);
      const cyl = new THREE.Mesh(cylGeom, cylinderMat);
      cyl.position.set(frameBackX + cylLen * 0.32, this.floorY + paddleH * 0.78, zPos);
      cyl.castShadow = true;
      this.reactionFrameGroup.add(cyl);

      if (k === 0 || k === cylCount - 1 || k % 3 === 0) {
        const post = new THREE.Mesh(postGeom, frameMat);
        post.position.set(frameBackX, this.floorY + paddleH * 0.48, zPos);
        post.castShadow = true;
        this.reactionFrameGroup.add(post);
      }
    }

    if (this.paddleSegments <= 1) {
      this.buildSingleBladeUnit(this.proceduralGroup, totalW, paddleH, thickness, mats, [
        -totalW * 0.32,
        totalW * 0.32,
      ]);
      this.segmentNodes.push({
        pivot: this.pivotGroup,
        yBasinM: 0,
        state: { displacementM: 0, velocityMps: 0, flapAngleRad: 0, etaAtPaddleM: 0 },
      });
      return;
    }

    const gap = Math.min(0.025, (totalW / this.paddleSegments) * 0.04);
    const segW = Math.max(0.08, totalW / this.paddleSegments - gap);
    const step = totalW / this.paddleSegments;

    for (let i = 0; i < this.paddleSegments; i += 1) {
      const yBasinM = -totalW * 0.5 + (i + 0.5) * step;
      const segPivot = new THREE.Group();
      segPivot.name = `WAVEMAKER_SNAKE_PADDLE_${i}`;
      segPivot.position.set(this.originX, this.floorY, this.originZ + yBasinM);
      this.buildSingleBladeUnit(segPivot, segW, paddleH, thickness, mats, [0]);
      this.snakeGroup.add(segPivot);
      this.segmentNodes.push({
        pivot: segPivot,
        yBasinM,
        state: { displacementM: 0, velocityMps: 0, flapAngleRad: 0, etaAtPaddleM: 0 },
      });
    }
    this.snakeGroup.visible = this.cadAttachment === null;
  }

  /**
   * Replaces or hides the procedural paddle with a loaded CAD `.glb` mesh
   * (`wavemaker_paddle.glb`), aligning it on the moving pivot.
   */
  attachCadModel(model: THREE.Object3D | null): void {
    if (this.cadAttachment) {
      this.cadAttachment.removeFromParent();
      this.cadAttachment = null;
    }
    if (model) {
      this.proceduralGroup.visible = false;
      this.snakeGroup.visible = false;
      this.cadAttachment = model;
      this.pivotGroup.add(model);
    } else {
      this.proceduralGroup.visible = true;
      this.snakeGroup.visible = this.paddleSegments > 1;
    }
  }

  setType(type: WavemakerType): void {
    this.type = type;
  }

  setWaveAngleDeg(betaDeg: number): void {
    this.directionIndicator?.setWaveAngleDeg(betaDeg);
  }

  getWaveAngleDeg(): number {
    return this.directionIndicator?.getWaveAngleDeg() ?? 0;
  }

  setGeometryConfig(config: {
    originX?: number;
    originZ?: number;
    waterDepthM?: number;
    floorY?: number;
    widthM?: number;
    paddleSegments?: number;
  }): void {
    let rebuild = false;
    if (config.originX !== undefined) this.originX = config.originX;
    if (config.originZ !== undefined) this.originZ = config.originZ;
    if (config.waterDepthM !== undefined) {
      this.waterDepthM = Math.max(0.1, config.waterDepthM);
      rebuild = true;
    }
    if (config.floorY !== undefined) this.floorY = config.floorY;
    if (config.widthM !== undefined) {
      this.widthM = Math.max(0.4, config.widthM);
      rebuild = true;
    }
    if (config.paddleSegments !== undefined) {
      this.paddleSegments = Math.max(1, Math.round(config.paddleSegments));
      rebuild = true;
    }
    if (rebuild) this.rebuildProceduralPaddles();
    this.directionIndicator?.setPosition(
      this.originX + Math.min(8.0, Math.max(1.8, this.widthM * 0.28)),
      this.originZ,
      this.floorY + this.waterDepthM,
    );
  }

  /**
   * Advances paddle & directional snake articulation to `timeSec` in exact phase
   * with `waterEngine`, updates the water meniscus and directional wave-ray arc.
   */
  update(timeSec: number, waterEngine: BasinWaterEngine): WavemakerKinematicsState {
    const components = waterEngine.getComponents();
    const state = computeWavemakerKinematics(
      timeSec,
      components,
      this.waterDepthM,
      this.type,
      this.maxStrokeM,
    );
    this.lastState = state;

    if (this.type === "piston") {
      this.pivotGroup.position.set(this.originX + state.displacementM, this.floorY, this.originZ);
      this.pivotGroup.rotation.set(0, 0, 0);
    } else {
      this.pivotGroup.position.set(this.originX, this.floorY, this.originZ);
      this.pivotGroup.rotation.set(0, 0, state.flapAngleRad);
    }

    if (this.paddleSegments > 1) {
      for (let i = 0; i < this.segmentNodes.length; i += 1) {
        const seg = this.segmentNodes[i];
        const segState = computeWavemakerKinematicsAt(
          timeSec,
          components,
          this.waterDepthM,
          seg.yBasinM,
          this.type,
          this.maxStrokeM,
        );
        seg.state = segState;
        if (this.type === "piston") {
          seg.pivot.position.set(this.originX + segState.displacementM, this.floorY, this.originZ + seg.yBasinM);
          seg.pivot.rotation.set(0, 0, 0);
        } else {
          seg.pivot.position.set(this.originX, this.floorY, this.originZ + seg.yBasinM);
          seg.pivot.rotation.set(0, 0, segState.flapAngleRad);
        }
      }
    } else if (this.segmentNodes[0]) {
      this.segmentNodes[0].state = state;
    }

    this.directionIndicator?.syncFromComponents(components);

    waterEngine.setWavemaker({
      x: this.originX + state.displacementM,
      halfSpanZ: this.widthM * 0.5,
      active: true,
      displacementM: state.displacementM,
    });

    return state;
  }

  getState(): Readonly<WavemakerKinematicsState> {
    return this.lastState;
  }

  getSegmentStates(): readonly WavemakerSegmentState[] {
    return this.segmentNodes.map((seg, index) => ({
      index,
      yBasinM: seg.yBasinM,
      worldZ: this.originZ + seg.yBasinM,
      ...seg.state,
    }));
  }

  getPaddleSegmentsCount(): number {
    return this.paddleSegments;
  }

  dispose(): void {
    this.directionIndicator?.dispose();
    this.group.removeFromParent();
    for (const res of this.disposableResources) {
      res.dispose();
    }
    this.disposableResources.length = 0;
  }
}
