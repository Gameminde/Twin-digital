import * as THREE from "three";
import type { BasinWaterEngine } from "../ship3d/water/BasinWaterEngine";

export type SectionClipMode = "off" | "longitudinal" | "transverse" | "both";

export interface SectionClipBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface SectionClipState {
  mode: SectionClipMode;
  longitudinalEnabled: boolean;
  longitudinalZ: number;
  longitudinalSide: 1 | -1;
  transverseEnabled: boolean;
  transverseX: number;
  transverseSide: 1 | -1;
}

export interface SectionClipControllerOptions {
  bounds?: SectionClipBounds;
  showGuides?: boolean;
  waterProfileSamples?: number;
}

const DEFAULT_BOUNDS: SectionClipBounds = {
  minX: -18,
  maxX: 18,
  minY: -1.5,
  maxY: 1.5,
  minZ: -13,
  maxZ: 13,
};

/**
 * Dynamic `(x, z)` longitudinal and transverse section clipping plane controller.
 *
 * Synchronizes Three.js material/renderer `clippingPlanes` alongside
 * `BasinWaterEngine.setClippingPlanes` and renders an optional cut-frame outline
 * plus a live 2D water profile curve along the longitudinal section slice.
 */
export class SectionClipController {
  readonly group: THREE.Group;

  private bounds: SectionClipBounds;
  private state: SectionClipState = {
    mode: "off",
    longitudinalEnabled: false,
    longitudinalZ: 0,
    longitudinalSide: -1,
    transverseEnabled: false,
    transverseX: 0,
    transverseSide: -1,
  };

  private readonly planeZ = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  private readonly planeX = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);

  private renderer: THREE.WebGLRenderer | null = null;
  private waterEngine: BasinWaterEngine | null = null;
  private targetMaterials: Set<THREE.Material> = new Set();

  private readonly guideZ: THREE.LineLoop;
  private readonly guideX: THREE.LineLoop;
  private readonly profileLine: THREE.Line;
  private readonly profileSamples: number;
  private readonly profilePositions: Float32Array;
  private showGuides: boolean;

  constructor(options: SectionClipControllerOptions = {}) {
    this.bounds = { ...(options.bounds ?? DEFAULT_BOUNDS) };
    this.showGuides = options.showGuides ?? true;
    this.profileSamples = Math.max(32, options.waterProfileSamples ?? 160);

    this.group = new THREE.Group();
    this.group.name = "SECTION_CLIP_GUIDES";

    const zGeom = new THREE.BufferGeometry();
    zGeom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    const zMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 });
    this.guideZ = new THREE.LineLoop(zGeom, zMat);
    this.guideZ.name = "CLIP_GUIDE_LONGITUDINAL";
    this.guideZ.visible = false;

    const xGeom = new THREE.BufferGeometry();
    xGeom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    const xMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.78 });
    this.guideX = new THREE.LineLoop(xGeom, xMat);
    this.guideX.name = "CLIP_GUIDE_TRANSVERSE";
    this.guideX.visible = false;

    this.profilePositions = new Float32Array(this.profileSamples * 3);
    const pGeom = new THREE.BufferGeometry();
    pGeom.setAttribute("position", new THREE.BufferAttribute(this.profilePositions, 3));
    const pMat = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.95 });
    this.profileLine = new THREE.Line(pGeom, pMat);
    this.profileLine.name = "CLIP_WATER_PROFILE";
    this.profileLine.visible = false;
    this.profileLine.renderOrder = 6;

    this.group.add(this.guideZ, this.guideX, this.profileLine);
    this.rebuildGuideGeometry();
  }

  attach(config: {
    renderer?: THREE.WebGLRenderer | null;
    waterEngine?: BasinWaterEngine | null;
    targetRoot?: THREE.Object3D | null;
    materials?: ReadonlyArray<THREE.Material>;
  }): void {
    if (config.renderer !== undefined) {
      this.renderer = config.renderer;
    }
    if (config.waterEngine !== undefined) {
      this.waterEngine = config.waterEngine;
    }
    if (config.materials) {
      for (const m of config.materials) this.targetMaterials.add(m);
    }
    if (config.targetRoot) {
      this.registerSubtreeMaterials(config.targetRoot);
    }
    this.sync();
  }

  registerSubtreeMaterials(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) {
        for (const m of mat) if (m) this.targetMaterials.add(m);
      } else if (mat) {
        this.targetMaterials.add(mat);
      }
    });
    this.sync();
  }

  setBounds(bounds: Partial<SectionClipBounds>): void {
    this.bounds = { ...this.bounds, ...bounds };
    this.rebuildGuideGeometry();
    this.sync();
  }

  setShowGuides(visible: boolean): void {
    this.showGuides = visible;
    this.sync();
  }

  setMode(mode: SectionClipMode): void {
    this.state = {
      ...this.state,
      mode,
      longitudinalEnabled: mode === "longitudinal" || mode === "both",
      transverseEnabled: mode === "transverse" || mode === "both",
    };
    this.sync();
  }

  setLongitudinalCut(zM: number, side: 1 | -1 = this.state.longitudinalSide, enabled = true): void {
    const clampedZ = Math.max(this.bounds.minZ, Math.min(this.bounds.maxZ, Number.isFinite(zM) ? zM : 0));
    const trans = this.state.transverseEnabled;
    const mode: SectionClipMode = enabled
      ? trans ? "both" : "longitudinal"
      : trans ? "transverse" : "off";
    this.state = {
      ...this.state,
      mode,
      longitudinalEnabled: enabled,
      longitudinalZ: clampedZ,
      longitudinalSide: side,
    };
    this.sync();
  }

  setTransverseCut(xM: number, side: 1 | -1 = this.state.transverseSide, enabled = true): void {
    const clampedX = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, Number.isFinite(xM) ? xM : 0));
    const long = this.state.longitudinalEnabled;
    const mode: SectionClipMode = enabled
      ? long ? "both" : "transverse"
      : long ? "longitudinal" : "off";
    this.state = {
      ...this.state,
      mode,
      transverseEnabled: enabled,
      transverseX: clampedX,
      transverseSide: side,
    };
    this.sync();
  }

  getState(): Readonly<SectionClipState> {
    return { ...this.state };
  }

  getActivePlanes(): THREE.Plane[] {
    const planes: THREE.Plane[] = [];
    if (this.state.longitudinalEnabled) {
      // Three.js keeps points where `normal · p + constant >= 0`.
      // side = -1 => keep z <= zCut (-z + zCut >= 0)
      // side = +1 => keep z >= zCut (+z - zCut >= 0)
      const nz = this.state.longitudinalSide;
      this.planeZ.set(new THREE.Vector3(0, 0, nz), -nz * this.state.longitudinalZ);
      planes.push(this.planeZ);
    }
    if (this.state.transverseEnabled) {
      const nx = this.state.transverseSide;
      this.planeX.set(new THREE.Vector3(nx, 0, 0), -nx * this.state.transverseX);
      planes.push(this.planeX);
    }
    return planes;
  }

  sync(): void {
    const active = this.getActivePlanes();
    if (this.renderer) {
      this.renderer.localClippingEnabled = active.length > 0;
      // Apply globally if no per-material target list was specified, otherwise per-material
      // so UI guides remain completely unclipped.
      if (this.targetMaterials.size === 0) {
        this.renderer.clippingPlanes = active;
      } else {
        this.renderer.clippingPlanes = [];
      }
    }
    for (const mat of this.targetMaterials) {
      mat.clippingPlanes = active.length > 0 ? active : null;
      mat.clipShadows = true;
      mat.needsUpdate = true;
    }
    this.waterEngine?.setClippingPlanes(active);

    this.guideZ.visible = this.showGuides && this.state.longitudinalEnabled;
    this.guideX.visible = this.showGuides && this.state.transverseEnabled;
    this.profileLine.visible =
      this.showGuides && this.state.longitudinalEnabled && Boolean(this.waterEngine);

    this.rebuildGuideGeometry();
  }

  /**
   * Updates the glowing longitudinal water surface cross-section trace along
   * `z = longitudinalZ` whenever longitudinal clipping is active.
   */
  updateWaterProfile(timeSec?: number): void {
    if (!this.profileLine.visible || !this.waterEngine) return;
    const { minX, maxX } = this.bounds;
    const zCut = this.state.longitudinalZ + this.state.longitudinalSide * 0.002;
    const xStart =
      this.state.transverseEnabled && this.state.transverseSide > 0
        ? Math.max(minX, this.state.transverseX)
        : minX;
    const xEnd =
      this.state.transverseEnabled && this.state.transverseSide < 0
        ? Math.min(maxX, this.state.transverseX)
        : maxX;

    const span = Math.max(1e-4, xEnd - xStart);
    for (let i = 0; i < this.profileSamples; i += 1) {
      const u = i / (this.profileSamples - 1);
      const x = xStart + u * span;
      const y = this.waterEngine.evaluateElevation(x, zCut, timeSec) + 0.002;
      this.profilePositions[i * 3] = x;
      this.profilePositions[i * 3 + 1] = y;
      this.profilePositions[i * 3 + 2] = zCut;
    }
    const attr = this.profileLine.geometry.getAttribute("position") as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private rebuildGuideGeometry(): void {
    const { minX, maxX, minY, maxY, minZ, maxZ } = this.bounds;
    // Offset 2 mm into the kept half-space so global clipping never discards guides
    const z = this.state.longitudinalZ + this.state.longitudinalSide * 0.002;
    const zAttr = this.guideZ.geometry.getAttribute("position") as THREE.BufferAttribute;
    const zArr = zAttr.array as Float32Array;
    zArr[0] = minX; zArr[1] = minY; zArr[2] = z;
    zArr[3] = maxX; zArr[4] = minY; zArr[5] = z;
    zArr[6] = maxX; zArr[7] = maxY; zArr[8] = z;
    zArr[9] = minX; zArr[10] = maxY; zArr[11] = z;
    zAttr.needsUpdate = true;

    const x = this.state.transverseX + this.state.transverseSide * 0.002;
    const xAttr = this.guideX.geometry.getAttribute("position") as THREE.BufferAttribute;
    const xArr = xAttr.array as Float32Array;
    xArr[0] = x; xArr[1] = minY; xArr[2] = minZ;
    xArr[3] = x; xArr[4] = minY; xArr[5] = maxZ;
    xArr[6] = x; xArr[7] = maxY; xArr[8] = maxZ;
    xArr[9] = x; xArr[10] = maxY; xArr[11] = minZ;
    xAttr.needsUpdate = true;
  }

  dispose(): void {
    if (this.renderer) {
      this.renderer.clippingPlanes = [];
      this.renderer.localClippingEnabled = false;
    }
    for (const mat of this.targetMaterials) {
      mat.clippingPlanes = null;
      mat.needsUpdate = true;
    }
    this.targetMaterials.clear();
    this.waterEngine?.setClippingPlanes([]);
    this.guideZ.geometry.dispose();
    (this.guideZ.material as THREE.Material).dispose();
    this.guideX.geometry.dispose();
    (this.guideX.material as THREE.Material).dispose();
    this.profileLine.geometry.dispose();
    (this.profileLine.material as THREE.Material).dispose();
    this.group.removeFromParent();
  }
}
