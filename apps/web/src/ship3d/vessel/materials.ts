import * as THREE from "three";
import {
  createContainerRoughnessTexture,
  createContainerSideTexture,
  createDeckAlbedoTexture,
  createDeckRoughnessTexture,
  createPaintRoughnessTexture,
  createSteelRoughnessTexture,
} from "./textures";

export interface VesselMaterials {
  hull: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  hatch: THREE.MeshStandardMaterial;
  walkway: THREE.MeshStandardMaterial;
  superstructure: THREE.MeshStandardMaterial;
  superstructureDark: THREE.MeshStandardMaterial;
  window: THREE.MeshStandardMaterial;
  funnel: THREE.MeshStandardMaterial;
  funnelTop: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  propeller: THREE.MeshStandardMaterial;
  rudder: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  lifeboat: THREE.MeshStandardMaterial;
  glassLight: THREE.MeshStandardMaterial;
  navRed: THREE.MeshStandardMaterial;
  navGreen: THREE.MeshStandardMaterial;
  navWhite: THREE.MeshStandardMaterial;
  container: THREE.MeshStandardMaterial;
  markerCG: THREE.MeshStandardMaterial;
  markerSBG: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
}

export const CONTAINER_COLORS = [
  0x6b2e2a,
  0x1e3348,
  0x1f4a4a,
  0x3a4a3c,
  0x3a3e42,
  0xc8c2b4,
  0x8a4b2a,
  0x3a4a5c,
];

export function createVesselMaterials(): VesselMaterials {
  const paintRoughness = createPaintRoughnessTexture();
  const deckAlbedo = createDeckAlbedoTexture();
  const deckRoughness = createDeckRoughnessTexture();
  const containerMap = createContainerSideTexture();
  const containerRoughness = createContainerRoughnessTexture();
  const steelRoughness = createSteelRoughnessTexture();

  return {
    // Hull vertex colors remain the geometry-owned authority for upper/boot/
    // antifouling bands; material color stays white to avoid color multiplication.
    hull: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.50,
      roughnessMap: paintRoughness,
      metalness: 0.08,
      envMapIntensity: 0.92,
      clearcoat: 0.10,
      clearcoatRoughness: 0.58,
      sheen: 0.05,
      sheenColor: new THREE.Color(0x2a3a48),
      sheenRoughness: 0.72,
      side: THREE.FrontSide,
    }),
    deck: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: deckAlbedo,
      roughnessMap: deckRoughness,
      roughness: 0.82,
      metalness: 0.045,
      envMapIntensity: 0.34,
    }),
    hatch: new THREE.MeshPhysicalMaterial({
      color: 0x34423e,
      roughness: 0.76,
      metalness: 0.09,
      envMapIntensity: 0.36,
    }),
    walkway: new THREE.MeshPhysicalMaterial({
      color: 0x59645f,
      roughness: 0.77,
      metalness: 0.07,
      envMapIntensity: 0.30,
    }),
    superstructure: new THREE.MeshPhysicalMaterial({
      color: 0xe2dcd0,
      roughness: 0.61,
      roughnessMap: paintRoughness,
      metalness: 0.025,
      envMapIntensity: 0.62,
      clearcoat: 0.045,
      clearcoatRoughness: 0.66,
    }),
    superstructureDark: new THREE.MeshPhysicalMaterial({
      color: 0xb9b6ae,
      roughness: 0.64,
      metalness: 0.04,
      envMapIntensity: 0.48,
    }),
    window: new THREE.MeshPhysicalMaterial({
      color: 0x0d1b27,
      roughness: 0.13,
      metalness: 0.10,
      envMapIntensity: 1.12,
      clearcoat: 0.36,
      clearcoatRoughness: 0.12,
    }),
    funnel: new THREE.MeshStandardMaterial({
      color: 0xc6c2b9,
      roughness: 0.56,
      metalness: 0.05,
      envMapIntensity: 0.58,
    }),
    funnelTop: new THREE.MeshStandardMaterial({
      color: 0x15191c,
      roughness: 0.48,
      metalness: 0.20,
      envMapIntensity: 0.52,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0x6a7278,
      roughness: 0.40,
      roughnessMap: steelRoughness,
      metalness: 0.60,
      envMapIntensity: 0.98,
    }),
    steelDark: new THREE.MeshStandardMaterial({
      color: 0x333b41,
      roughness: 0.49,
      metalness: 0.48,
      envMapIntensity: 0.78,
    }),
    propeller: new THREE.MeshPhysicalMaterial({
      color: 0x8a6a3a,
      roughness: 0.28,
      metalness: 0.84,
      envMapIntensity: 1.28,
      clearcoat: 0.14,
      clearcoatRoughness: 0.36,
    }),
    rudder: new THREE.MeshStandardMaterial({
      color: 0x702923,
      roughness: 0.59,
      metalness: 0.05,
      envMapIntensity: 0.44,
    }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x121619, roughness: 0.90, metalness: 0.01 }),
    lifeboat: new THREE.MeshPhysicalMaterial({ color: 0xc65b20, roughness: 0.48, metalness: 0.04, envMapIntensity: 0.54 }),
    glassLight: new THREE.MeshPhysicalMaterial({
      color: 0xd8dfe3,
      roughness: 0.18,
      metalness: 0.08,
      emissive: 0x18252c,
      emissiveIntensity: 0.08,
      envMapIntensity: 0.92,
      clearcoat: 0.28,
      clearcoatRoughness: 0.16,
    }),
    navRed: new THREE.MeshStandardMaterial({ color: 0xa71c1c, emissive: 0x7a1010, emissiveIntensity: 0.66, roughness: 0.34 }),
    navGreen: new THREE.MeshStandardMaterial({ color: 0x168122, emissive: 0x0b5b14, emissiveIntensity: 0.66, roughness: 0.34 }),
    navWhite: new THREE.MeshStandardMaterial({ color: 0xf0efe8, emissive: 0xb4b1a7, emissiveIntensity: 0.46, roughness: 0.28 }),
    container: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: containerMap,
      roughnessMap: containerRoughness,
      roughness: 0.58,
      metalness: 0.10,
      envMapIntensity: 0.58,
    }),
    markerCG: new THREE.MeshStandardMaterial({
      color: 0xf1c74d,
      emissive: 0x755b12,
      emissiveIntensity: 0.45,
      roughness: 0.30,
      depthTest: false,
      transparent: true,
      opacity: 0.94,
    }),
    markerSBG: new THREE.MeshStandardMaterial({
      color: 0x42bde9,
      emissive: 0x145b75,
      emissiveIntensity: 0.48,
      roughness: 0.30,
      depthTest: false,
      transparent: true,
      opacity: 0.94,
    }),
    // Legacy helper material; the live viewport uses PremiumBasinWater instead.
    water: new THREE.MeshPhysicalMaterial({
      color: 0x14566a,
      roughness: 0.24,
      metalness: 0,
      clearcoat: 0.38,
      clearcoatRoughness: 0.30,
      envMapIntensity: 0.9,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  };
}

/**
 * Every texture slot a Three.js material can hold, discovered rather than enumerated.
 *
 * `disposeMaterials` used to walk a hardcoded list of six slots (`map`, `roughnessMap`,
 * `normalMap`, `metalnessMap`, `alphaMap`, `emissiveMap`). Nine of this module's 23
 * materials are `MeshPhysicalMaterial`, which adds `clearcoatMap`,
 * `clearcoatRoughnessMap`, `clearcoatNormalMap`, `sheenColorMap`, `sheenRoughnessMap`,
 * `iridescenceMap`, `specularMap`, `transmissionMap`, `thicknessMap` and more. None are
 * assigned today, so the gap stayed latent — the day someone adds a clearcoat, the texture
 * would leak silently. Walking the material's own properties removes the need to keep a
 * list complete.
 */
const TEXTURE_SLOT_PATTERN = /map$/iu;

/** Collects every texture reachable from a material, by property name rather than by list. */
export function collectMaterialTextures(material: THREE.Material, into: Set<THREE.Texture>): void {
  const record = material as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!TEXTURE_SLOT_PATTERN.test(key)) continue;
    const value = record[key];
    if (value instanceof THREE.Texture) into.add(value);
  }
  // Uniform-bearing materials (ShaderMaterial) keep maps one level deeper. The basin water
  // holds its environment and reflection cube maps there.
  const uniforms = (material as unknown as { uniforms?: Record<string, { value?: unknown }> }).uniforms;
  if (uniforms) {
    for (const key of Object.keys(uniforms)) {
      const value = uniforms[key]?.value;
      if (value instanceof THREE.Texture) into.add(value);
    }
  }
}

export function disposeMaterials(mats: VesselMaterials): void {
  const textures = new Set<THREE.Texture>();
  for (const material of Object.values(mats)) {
    collectMaterialTextures(material, textures);
    material.dispose();
  }
  textures.forEach((texture) => texture.dispose());
}

/**
 * Disposes every GPU resource reachable from a subtree, across all object kinds.
 *
 * `createTestVessel.dispose()` used to filter on `THREE.Mesh || THREE.InstancedMesh` and
 * therefore missed every `Line`, `LineSegments` and `Sprite` in the scene: the four hull
 * line-work geometries and their materials, the centerline, the lever-arm line, the
 * waterline ring, all twelve reference-axes arrow geometries, and thirteen label sprites
 * each holding its own 256x64 `CanvasTexture` (roughly 3.4 MB of GPU texture per vessel).
 * Materials created inside geometry builders — the lashing bridges, the draft marks, the
 * plane overlays — were never reachable from the `VesselMaterials` record either.
 *
 * Walks `Object3D` rather than `Mesh`, and deduplicates both sets, because geometry and
 * material instances are deliberately shared between siblings (the two basin walls, the
 * single blade geometry reused by five blades).
 */
export function disposeSubtree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const renderable = obj as unknown as { geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] };
    if (renderable.geometry instanceof THREE.BufferGeometry) geometries.add(renderable.geometry);
    const material = renderable.material;
    if (Array.isArray(material)) {
      for (const entry of material) if (entry) materials.add(entry);
    } else if (material instanceof THREE.Material) {
      materials.add(material);
    }
  });
  for (const material of materials) {
    collectMaterialTextures(material, textures);
    material.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
}
