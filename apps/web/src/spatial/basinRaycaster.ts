import * as THREE from "three";
import type { WaveProbeArray3D } from "../twin3d";
import type { BasinZoneHit } from "./types.js";

function isObjectChainVisible(object: THREE.Object3D): boolean {
  let cursor: THREE.Object3D | null = object;
  while (cursor) {
    if (!cursor.visible) return false;
    cursor = cursor.parent;
  }
  return true;
}

function isDescendantOf(object: THREE.Object3D, ancestor: THREE.Object3D | null | undefined): boolean {
  if (!ancestor) return false;
  let cursor: THREE.Object3D | null = object;
  while (cursor) {
    if (cursor === ancestor) return true;
    cursor = cursor.parent;
  }
  return false;
}

function findProbeIdInChain(object: THREE.Object3D, stopAt: THREE.Object3D): string | null {
  let cursor: THREE.Object3D | null = object;
  while (cursor) {
    const id = cursor.userData?.probeId;
    if (typeof id === "string" && id.length > 0) return id;
    if (cursor.name.startsWith("WAVE_PROBE_") && cursor.name !== "WAVE_PROBE_ARRAY") {
      return cursor.name.slice("WAVE_PROBE_".length);
    }
    if (cursor === stopAt) break;
    cursor = cursor.parent;
  }
  return null;
}

/**
 * 3-zone direct raycaster for LEM Studio 2026:
 * Raycasts strictly against `[probeArray.group, wavemakerGroup, structGroup]`
 * (explicitly excluding `BASIN_VIEWING_GLASS`, `hallArch`, water surface, and
 * `THREE.Sprite` label badges) and resolves hits into `"probes" | "struct" | "wave"`.
 */
export function raycastBasinZone(
  raycaster: THREE.Raycaster,
  camera: THREE.Camera,
  ndc: THREE.Vector2,
  targets: {
    probeArray: Pick<WaveProbeArray3D, "group" | "pickFromRaycaster">;
    wavemakerGroup: THREE.Object3D;
    structGroup: THREE.Object3D | null;
  },
): BasinZoneHit | null {
  raycaster.setFromCamera(ndc, camera);

  const roots: THREE.Object3D[] = [];
  if (isObjectChainVisible(targets.probeArray.group)) {
    roots.push(targets.probeArray.group);
  }
  if (isObjectChainVisible(targets.wavemakerGroup)) {
    roots.push(targets.wavemakerGroup);
  }
  if (targets.structGroup && isObjectChainVisible(targets.structGroup)) {
    roots.push(targets.structGroup);
  }

  if (roots.length === 0) {
    return null;
  }

  for (const root of roots) {
    root.updateMatrixWorld(true);
  }

  const hits = raycaster
    .intersectObjects(roots, true)
    .filter(
      (hit) =>
        !(hit.object instanceof THREE.Sprite) &&
        !(hit.object instanceof THREE.Line) &&
        hit.object.name !== "WAVE_DIR_ATTACK_SECTOR" &&
        hit.object.userData?.ignoreRaycast !== true &&
        isObjectChainVisible(hit.object),
    );

  if (hits.length === 0) {
    return null;
  }

  const primary = hits[0].object;

  if (isDescendantOf(primary, targets.probeArray.group)) {
    let probeId = findProbeIdInChain(primary, targets.probeArray.group);
    if (!probeId) {
      for (let i = 1; i < hits.length; i += 1) {
        const obj = hits[i].object;
        if (!isDescendantOf(obj, targets.probeArray.group)) break;
        probeId = findProbeIdInChain(obj, targets.probeArray.group);
        if (probeId) break;
      }
    }
    if (!probeId) {
      const picked = targets.probeArray.pickFromRaycaster(raycaster);
      if (picked) {
        const probeRoot = targets.probeArray.group.getObjectByName(`WAVE_PROBE_${picked}`);
        if (!probeRoot || isObjectChainVisible(probeRoot)) {
          probeId = picked;
        }
      }
    }
    return { zone: "probes", probeId };
  }

  if (targets.structGroup && isDescendantOf(primary, targets.structGroup)) {
    return { zone: "struct", probeId: null };
  }

  if (isDescendantOf(primary, targets.wavemakerGroup)) {
    return { zone: "wave", probeId: null };
  }

  return null;
}
