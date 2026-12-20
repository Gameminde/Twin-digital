import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { disposeSubtree } from "../ship3d/vessel/materials";

export const CAD_MODEL_PATHS = {
  basinStructure: "/basin_structure.glb",
  wavemakerPaddle: "/wavemaker_paddle.glb",
  waveProbeRig: "/wave_probe_rig.glb",
  dikeRubbleCubes: "/dike_rubble_cubes.glb",
  dikeCaisson: "/dike_caisson.glb",
  armorCubeGrooved: "/armor_cube_grooved.glb",
  posteAQuaiV2: "/poste_a_quai_v2.glb",
  hullV2: "/hull_v2.glb",
  // Legacy M0 fallback paths
  hullLegacy: "/hull.glb",
  posteAQuaiLegacy: "/poste_a_quai.glb",
  amarrageNavire: "/amarrage_navire.glb",
} as const;

export type LabMaterialPreset =
  | "preserve"
  | "concrete"
  | "wet-concrete"
  | "armor-rock"
  | "steel"
  | "anodized-aluminum"
  | "acrylic-glass"
  | "painted-hull";

export interface AssetBounds {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly center: readonly [number, number, number];
  readonly meshCount: number;
  readonly triangleCount: number;
  readonly meshNames: readonly string[];
}

export class CadAssetDimensionError extends Error {
  constructor(
    message: string,
    readonly actual: readonly [number, number, number],
    readonly expected: readonly [number, number, number],
  ) {
    super(message);
    this.name = "CadAssetDimensionError";
  }
}

export interface LoadCadGlbOptions {
  /** Friendly scene node name. */
  name?: string;
  /** Strip legacy CAD water reference slabs matching `/^MER_PLAN/i` (default true). */
  stripWaterPlane?: boolean;
  /** Material styling preset (default `"preserve"`). */
  materialPreset?: LabMaterialPreset;
  /** Override uniform scale factor (default 1). */
  scale?: number;
  /** Rotate -90 deg around X when loading unrotated OCCT Z-up assets (default `"none"`). */
  orientation?: "none" | "z-up-to-y-up";
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Optional dimension check `[expectedX, expectedY, expectedZ]` in metres. */
  expectedSizeM?: readonly [number, number, number];
  /** Relative dimension check tolerance (default 0.05). */
  tolerance?: number;
}

export interface LoadedCadAsset {
  readonly url: string;
  readonly root: THREE.Group;
  readonly bounds: AssetBounds;
  dispose(): void;
}

const CAD_WATER_SLAB_RE = /^MER_PLAN/i;

export function measureAssetBounds(object: THREE.Object3D): AssetBounds {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
  const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  const minVec = box.isEmpty() ? new THREE.Vector3() : box.min;
  const maxVec = box.isEmpty() ? new THREE.Vector3() : box.max;

  let meshCount = 0;
  let triangleCount = 0;
  const meshNames: string[] = [];

  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;
    if (mesh.name) meshNames.push(mesh.name);
    const geom = mesh.geometry as THREE.BufferGeometry | undefined;
    if (!geom) return;
    const index = geom.getIndex();
    const pos = geom.getAttribute("position");
    triangleCount += index ? index.count / 3 : pos ? pos.count / 3 : 0;
  });

  return {
    min: [minVec.x, minVec.y, minVec.z],
    max: [maxVec.x, maxVec.y, maxVec.z],
    size: [size.x, size.y, size.z],
    center: [center.x, center.y, center.z],
    meshCount,
    triangleCount: Math.round(triangleCount),
    meshNames,
  };
}

export function assertAssetDimensions(
  bounds: AssetBounds,
  expected: readonly [number, number, number],
  tolerance = 0.05,
): void {
  const axes = ["X", "Y", "Z"] as const;
  for (let i = 0; i < 3; i += 1) {
    const want = expected[i];
    if (!(want > 0)) continue;
    const got = bounds.size[i];
    const relErr = Math.abs(got - want) / want;
    if (relErr > tolerance) {
      throw new CadAssetDimensionError(
        `CAD asset dimension mismatch on axis ${axes[i]}: got ${got.toFixed(4)} m, expected ${want.toFixed(4)} m (tol ${(tolerance * 100).toFixed(1)}%)`,
        bounds.size,
        expected,
      );
    }
  }
}

export function stripCadWaterSlabs(root: THREE.Object3D): THREE.Object3D[] {
  const removed: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (CAD_WATER_SLAB_RE.test(obj.name)) removed.push(obj);
  });
  for (const obj of removed) {
    obj.removeFromParent();
  }
  return removed;
}

function createMaterialForPreset(preset: Exclude<LabMaterialPreset, "preserve">): THREE.Material {
  switch (preset) {
    case "concrete":
      return new THREE.MeshStandardMaterial({
        color: 0x95a1a8,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.42,
      });
    case "wet-concrete":
      return new THREE.MeshStandardMaterial({
        color: 0x677a84,
        roughness: 0.56,
        metalness: 0.05,
        envMapIntensity: 0.58,
      });
    case "armor-rock":
      return new THREE.MeshStandardMaterial({
        color: 0x808990,
        roughness: 0.84,
        metalness: 0.04,
        envMapIntensity: 0.45,
      });
    case "steel":
      return new THREE.MeshStandardMaterial({
        color: 0xb0bcc4,
        roughness: 0.34,
        metalness: 0.82,
        envMapIntensity: 1.0,
      });
    case "anodized-aluminum":
      return new THREE.MeshStandardMaterial({
        color: 0x3b6e8c,
        roughness: 0.38,
        metalness: 0.68,
        envMapIntensity: 0.9,
      });
    case "acrylic-glass":
      return new THREE.MeshPhysicalMaterial({
        color: 0xdff4fa,
        roughness: 0.08,
        metalness: 0,
        transmission: 0.72,
        transparent: true,
        opacity: 0.34,
        ior: 1.49,
        thickness: 0.03,
        envMapIntensity: 1.1,
      });
    case "painted-hull":
      return new THREE.MeshPhysicalMaterial({
        color: 0x203344,
        roughness: 0.48,
        metalness: 0.1,
        clearcoat: 0.15,
        envMapIntensity: 0.9,
      });
  }
}

export function applyLabMaterialPreset(
  root: THREE.Object3D,
  preset: LabMaterialPreset,
  options: { castShadow?: boolean; receiveShadow?: boolean } = {},
): void {
  const cast = options.castShadow ?? true;
  const receive = options.receiveShadow ?? true;
  const prototype = preset === "preserve" ? null : createMaterialForPreset(preset);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (prototype) {
      mesh.material = prototype.clone();
    } else if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if ("vertexColors" in std && std.vertexColors && !mesh.geometry?.getAttribute("color")) {
          std.vertexColors = false;
          std.needsUpdate = true;
        }
      }
    }
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
  });

  prototype?.dispose();
}

/**
 * Loads a parametric glTF 2.0 `.glb` asset generated by `cad-builder`,
 * normalizing orientation, stripping CAD water slabs, checking bounds, and
 * applying hydraulic-lab PBR styling.
 */
export async function loadCadGlb(
  url: string,
  options: LoadCadGlbOptions = {},
): Promise<LoadedCadAsset> {
  const loader = new GLTFLoader();
  let gltf;
  try {
    gltf = await loader.loadAsync(url);
  } catch (cause) {
    throw new Error(`Failed to load CAD GLB asset from "${url}"`, { cause });
  }

  const root = new THREE.Group();
  root.name = options.name ?? url.split("/").pop()?.replace(/\.glb$/i, "") ?? "cadAsset";

  if (options.orientation === "z-up-to-y-up") {
    gltf.scene.rotation.x = -Math.PI / 2;
  }
  if (options.scale !== undefined && Number.isFinite(options.scale) && options.scale > 0) {
    gltf.scene.scale.setScalar(options.scale);
  }
  root.add(gltf.scene);

  if (options.stripWaterPlane ?? true) {
    const stripped = stripCadWaterSlabs(root);
    for (const obj of stripped) disposeSubtree(obj);
  }

  applyLabMaterialPreset(root, options.materialPreset ?? "preserve", {
    castShadow: options.castShadow ?? true,
    receiveShadow: options.receiveShadow ?? true,
  });

  const bounds = measureAssetBounds(root);
  if (options.expectedSizeM) {
    assertAssetDimensions(bounds, options.expectedSizeM, options.tolerance ?? 0.05);
  }

  return {
    url,
    root,
    bounds,
    dispose() {
      disposeSubtree(root);
      root.removeFromParent();
    },
  };
}

/**
 * Loads an asset with fallback URLs in order (e.g. `poste_a_quai_v2.glb` -> `poste_a_quai.glb`).
 */
export async function loadCadGlbWithFallback(
  urls: ReadonlyArray<string>,
  options: LoadCadGlbOptions = {},
): Promise<LoadedCadAsset> {
  let lastError: unknown;
  for (const url of urls) {
    try {
      return await loadCadGlb(url, options);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`Unable to load any CAD asset from [${urls.join(", ")}]`);
}

export interface ArmorPlacement {
  x: number;
  y: number;
  z: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  scale?: number;
}

export interface InstancedArmorLayerHandle {
  mesh: THREE.InstancedMesh;
  count: number;
  dispose(): void;
}

/**
 * Builds an instanced Three.js armor cube layer from a loaded `armor_cube_grooved.glb`
 * geometry or a clean chamfered fallback cube matching `crates/scene/src/ouvrage.rs`.
 */
export function buildInstancedArmorLayer(
  placements: ReadonlyArray<ArmorPlacement>,
  options: {
    cubeEdgeM: number;
    sourceGeometry?: THREE.BufferGeometry;
    material?: THREE.Material;
    color?: number;
  },
): InstancedArmorLayerHandle {
  const edge = Math.max(0.005, options.cubeEdgeM);
  const ownsGeometry = !options.sourceGeometry;
  const geometry = options.sourceGeometry ?? new THREE.BoxGeometry(edge, edge, edge);
  const ownsMaterial = !options.material;
  const material =
    options.material ??
    new THREE.MeshStandardMaterial({
      color: options.color ?? 0x859099,
      roughness: 0.82,
      metalness: 0.05,
      envMapIntensity: 0.48,
    });

  const count = placements.length;
  const instanced = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
  instanced.name = "BREAKWATER_ARMOR_INSTANCES";
  instanced.castShadow = true;
  instanced.receiveShadow = true;
  instanced.count = count;

  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  // Compute source normalization if a unit/CAD geometry is supplied with a different edge size
  let baseScale = 1;
  if (options.sourceGeometry) {
    options.sourceGeometry.computeBoundingBox();
    const bb = options.sourceGeometry.boundingBox;
    if (bb) {
      const sz = bb.getSize(new THREE.Vector3());
      const maxDim = Math.max(sz.x, sz.y, sz.z);
      if (maxDim > 1e-6) baseScale = edge / maxDim;
    }
  }

  for (let i = 0; i < count; i += 1) {
    const p = placements[i];
    pos.set(p.x, p.y, p.z);
    euler.set(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0);
    quat.setFromEuler(euler);
    const s = baseScale * (p.scale ?? 1);
    scl.set(s, s, s);
    matrix.compose(pos, quat, scl);
    instanced.setMatrixAt(i, matrix);
  }
  instanced.instanceMatrix.needsUpdate = true;

  return {
    mesh: instanced,
    count,
    dispose() {
      instanced.removeFromParent();
      if (ownsGeometry) geometry.dispose();
      if (ownsMaterial) material.dispose();
    },
  };
}
