import * as THREE from "three";
import { CONTAINER, HULL_PARAMS } from "./vesselConfig";
import { profileDeck, xnOf } from "./hullMath";
import { CONTAINER_COLORS, type VesselMaterials } from "./materials";
import type { HullParams } from "./vesselTypes";

interface StackSpec {
  x: number;
  z: number;
  tiers: number;
  colorIndex: number;
}

function bayXs(): number[] {
  const pitch = 0.1258;
  const fwd: number[] = [];
  const firstFwd = -0.855;
  for (let i = 0; i < 20; i++) fwd.push(firstFwd + i * pitch + pitch * 0.5);
  const aft: number[] = [];
  const firstAft = -1.695;
  for (let i = 0; i < 4; i++) aft.push(firstAft + i * pitch + pitch * 0.5);
  return [...aft, ...fwd];
}

function rowZs(nRows: number, width: number): number[] {
  const zs: number[] = [];
  const span = (nRows - 1) * width;
  const z0 = -span * 0.5;
  for (let i = 0; i < nRows; i++) zs.push(z0 + i * width);
  return zs;
}

function tierCount(bayIndex: number, nBays: number, rowIndex: number, nRows: number): number {
  const bayT = bayIndex / Math.max(nBays - 1, 1);
  const fromSide = Math.min(rowIndex, nRows - 1 - rowIndex);
  let h = 8;
  if (fromSide <= 0) h = 6;
  else if (fromSide === 1) h = 7;
  if (bayT < 0.08 || bayT > 0.94) h = Math.min(h, 6);
  else if (bayT < 0.16 || bayT > 0.88) h = Math.min(h, 7);
  if (bayIndex < 4) h = Math.min(h, 6);

  // Deterministic operational variation: avoids an unrealistically perfect
  // top silhouette without introducing random frame-to-frame changes.
  const v = hash(bayIndex + 17, rowIndex + 31) % 11;
  if (v === 0) h = Math.max(4, h - 2);
  else if (v <= 2) h = Math.max(5, h - 1);
  return h;
}

function hash(i: number, j: number): number {
  let n = (i * 73856093) ^ (j * 19349663);
  n = (n ^ (n >>> 13)) >>> 0;
  return n;
}

export function createContainers(
  mats: VesselMaterials,
  p: HullParams = HULL_PARAMS,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "CONTAINERS";

  const dim = CONTAINER.ft40hc;
  const xs = bayXs();
  const zs = rowZs(22, dim.w + 0.0006);
  const stacks: StackSpec[] = [];

  xs.forEach((x, bi) => {
    zs.forEach((z, ri) => {
      const tiers = tierCount(bi, xs.length, ri, zs.length);
      const colorIndex = hash(bi, ri) % CONTAINER_COLORS.length;
      stacks.push({ x, z, tiers, colorIndex });
    });
  });

  const geo = new THREE.BoxGeometry(dim.l * 0.985, dim.h * 0.97, dim.w * 0.97);
  const mesh = new THREE.InstancedMesh(geo, mats.container, 4200);
  mesh.name = "CONTAINER_INSTANCES";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let n = 0;

  for (const s of stacks) {
    const deckY = profileDeck(xnOf(s.x, p), p) + 0.007;
    for (let t = 0; t < s.tiers; t++) {
      dummy.position.set(s.x, deckY + dim.h * (t + 0.5), s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      const shade = 1 - ((hash(s.colorIndex, t) % 18) / 120);
      color.setHex(CONTAINER_COLORS[s.colorIndex]).multiplyScalar(shade);
      mesh.setColorAt(n, color);
      n += 1;
    }
  }

  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  group.add(mesh);

  const lashMat = new THREE.MeshStandardMaterial({
    color: 0x4a5054,
    roughness: 0.55,
    metalness: 0.35,
  });
  const lashBays = [2, 6, 10, 14, 18];
  for (const bi of lashBays) {
    if (bi >= xs.length - 1) continue;
    const x = (xs[bi] + xs[bi + 1]) * 0.5;
    const deckY = profileDeck(xnOf(x, p), p);
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.055, p.beam * 0.78),
      lashMat,
    );
    bridge.position.set(x, deckY + 0.03, 0);
    bridge.castShadow = true;
    bridge.name = `LASHING_BRIDGE_${bi}`;
    group.add(bridge);
    for (const z of [-p.beam * 0.34, 0, p.beam * 0.34]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.09, 0.008), lashMat);
      post.position.set(x, deckY + 0.05, z);
      post.castShadow = true;
      group.add(post);
    }
  }

  return group;
}
