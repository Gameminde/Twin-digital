import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createArmorUnitGeometry, createQuarryRockGeometry, type ArmorVisualBlockType } from "./ArmorUnitGeometries";

const MODEL_URLS: Partial<Record<ArmorVisualBlockType, string>> = {
  antifer: "/models/antifer_v3.glb",
  tetrapode: "/models/tetrapod_v3.glb",
  accropode: "/models/accropode_v3.glb",
  core_loc_ou_xbloc: "/models/accropode_v3.glb",
  dolos: "/models/dolos_v3.glb",
  enrochement: "/models/quarry_rock_voronoi_a.glb",
};

export const VORONOI_ROCK_URLS: readonly string[] = [
  "/models/quarry_rock_voronoi_a.glb",
  "/models/quarry_rock_voronoi_b.glb",
  "/models/quarry_rock_voronoi_c.glb",
];

export type ExemplaryQuayCadKind =
  | "jarlan_perfore"
  | "pieux_talus"
  | "poids_plein"
  | "caisson_crown"
  | "prise_dessalement"
  | "barrage_deversoir";

export const QUAY_MODULE_URLS: Readonly<Record<ExemplaryQuayCadKind, string>> = {
  jarlan_perfore: "/models/quay_jarlan_1_1.glb",
  pieux_talus: "/models/quay_piled_1_1.glb",
  poids_plein: "/models/quay_solid_1_1.glb",
  caisson_crown: "/models/caisson_crown_1_1.glb",
  prise_dessalement: "/models/desal_intake_1_1.glb",
  barrage_deversoir: "/models/spillway_ogee_1_1.glb",
};

const unitCache = new Map<string, THREE.BufferGeometry>();
const quaySceneCache = new Map<ExemplaryQuayCadKind, THREE.Group>();
const pendingLoads = new Map<string, Promise<unknown>>();
const listeners = new Set<() => void>();

/**
 * Normalizes a loaded unit-scale (Dn = 1.0 m) B-Rep GLB geometry centered at origin.
 */
function extractNormalizedUnitGeometry(scene: THREE.Object3D): THREE.BufferGeometry | null {
  let found: THREE.BufferGeometry | null = null;
  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    if (found) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const g = mesh.geometry.clone();
      g.applyMatrix4(mesh.matrixWorld);
      found = g;
    }
  });
  if (!found) return null;
  const geom: THREE.BufferGeometry = found;
  geom.computeBoundingBox();
  const box = geom.boundingBox;
  if (box && !box.isEmpty()) {
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    geom.translate(-center.x, -center.y, -center.z);
    geom.scale(1 / maxDim, 1 / maxDim, 1 / maxDim);
  }
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Triggers background loading of OpenCASCADE B-Rep `.glb` unit geometries and
 * 1:1 exemplary quay modules in browser environments, notifying subscribers once ready.
 */
export function preloadCadUnitGeometries(): void {
  if (typeof window === "undefined" || typeof fetch === "undefined") return;
  const loader = new GLTFLoader();
  const allUnitUrls = new Set<string>([
    ...(Object.values(MODEL_URLS).filter(Boolean) as string[]),
    ...VORONOI_ROCK_URLS,
  ]);
  for (const url of allUnitUrls) {
    if (!url || unitCache.has(url) || pendingLoads.has(url)) continue;
    const task = loader
      .loadAsync(url)
      .then((gltf) => {
        const geom = extractNormalizedUnitGeometry(gltf.scene);
        if (geom) {
          unitCache.set(url, geom);
          for (const cb of listeners) cb();
        }
        return geom;
      })
      .catch(() => null);
    pendingLoads.set(url, task);
  }

  for (const [kind, url] of Object.entries(QUAY_MODULE_URLS) as Array<[ExemplaryQuayCadKind, string]>) {
    if (quaySceneCache.has(kind) || pendingLoads.has(url)) continue;
    const task = loader
      .loadAsync(url)
      .then((gltf) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        quaySceneCache.set(kind, root);
        for (const cb of listeners) cb();
        return root;
      })
      .catch(() => null);
    pendingLoads.set(url, task);
  }
}

export function onCadUnitsUpdated(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function ensureQuayGroupNormalsAndMaterials(root: THREE.Group): void {
  if (root.userData.normalsSanitized) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geom = mesh.geometry;
    const normAttr = geom.getAttribute("normal") as THREE.BufferAttribute | undefined;
    let needsRecompute = !normAttr || normAttr.count === 0;
    if (!needsRecompute && normAttr) {
      const checkCount = Math.min(12, normAttr.count);
      for (let i = 0; i < checkCount; i += 1) {
        const len = Math.hypot(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
        if (!Number.isFinite(len) || len < 1e-3) {
          needsRecompute = true;
          break;
        }
      }
    }
    if (needsRecompute) {
      geom.computeVertexNormals();
    } else {
      geom.normalizeNormals();
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const std = m as THREE.MeshStandardMaterial;
        const tag = `${mesh.name} ${std.name}`.toLowerCase();
        const isMetallicHardware = /rail|steel|iron|screen|tainter|gate|hatch|pile|cupronickel/.test(tag);
        if (!isMetallicHardware && std.metalness > 0.18) {
          std.metalness = 0.06;
          std.roughness = Math.max(0.62, std.roughness);
        }
      }
    }
  });
  root.userData.normalsSanitized = true;
}

/**
 * Returns a cloned 1:1 exemplary OpenCASCADE Quay module (`24 m` span) if loaded,
 * or `null` in SSR / while streaming.
 */
export function cloneCachedQuayModule(kind: ExemplaryQuayCadKind): THREE.Group | null {
  const cached = quaySceneCache.get(kind);
  if (!cached) {
    preloadCadUnitGeometries();
    return null;
  }
  ensureQuayGroupNormalsAndMaterials(cached);
  const cloned = cached.clone(true);
  // Clone materials so surgical 3D clipping planes & wetness uniforms stay independent per quay
  cloned.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.material) {
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map((m) => m.clone())
        : mesh.material.clone();
    }
  });
  return cloned;
}

/**
 * Returns one of the 3 Voronoi cleaved quarry rock geometries scaled to `dnM`.
 */
export function getScaledVoronoiRockGeometry(variantIndex: number, dnM: number): THREE.BufferGeometry {
  const s = Math.max(0.01, dnM);
  const idx = ((variantIndex % VORONOI_ROCK_URLS.length) + VORONOI_ROCK_URLS.length) % VORONOI_ROCK_URLS.length;
  const url = VORONOI_ROCK_URLS[idx];
  const cached = unitCache.get(url);
  if (cached) {
    const cloned = cached.clone();
    cloned.scale(s, s, s);
    cloned.computeBoundingSphere();
    return cloned;
  }
  preloadCadUnitGeometries();
  return createQuarryRockGeometry(s, 3 + idx * 7);
}

/**
 * Returns a cloned BufferGeometry scaled to `dnM` using the cached OpenCASCADE B-Rep
 * `.glb` solid if loaded, or synchronous procedural fallback in headless tests / initial frame.
 */
export function getScaledArmorUnitGeometry(
  blockType: ArmorVisualBlockType,
  dnM: number,
): THREE.BufferGeometry {
  const s = Math.max(0.01, dnM);
  const url = MODEL_URLS[blockType];
  if (url) {
    const cached = unitCache.get(url);
    if (cached) {
      const cloned = cached.clone();
      cloned.scale(s, s, s);
      cloned.computeBoundingSphere();
      return cloned;
    }
    preloadCadUnitGeometries();
  }
  return createArmorUnitGeometry(blockType, s);
}
