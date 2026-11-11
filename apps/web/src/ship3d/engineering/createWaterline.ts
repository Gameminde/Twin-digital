import * as THREE from "three";
import { halfBreadthWaterline, xnOf } from "../vessel/hullMath";
import { HULL_PARAMS } from "../vessel/vesselConfig";
import { createWaterGridTexture } from "../vessel/textures";
import type { VesselMaterials } from "../vessel/materials";
import type { HullParams } from "../vessel/vesselTypes";

export function createWaterSurface(mats: VesselMaterials): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(18, 18, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mats.water);
  mesh.name = "WATER_SURFACE";
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

export function createWaterGrid(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(18, 18, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: createWaterGridTexture(),
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.0015;
  mesh.name = "WATER_GRID";
  mesh.renderOrder = 2;
  return mesh;
}

/**
 * The waterplane outline, traced from the hull's own waterline half-breadth.
 *
 * This used to be an ellipse with hardcoded axes `loa * 0.51` by `beam * 0.56`. An ellipse
 * is not a ship's waterplane: the hull is parallel-sided through the midships body, tapers
 * into a slender entrance forward and a clamped run aft (see `halfBreadthWaterline`). The
 * ellipse was simultaneously ~12 % too wide at midships and the wrong shape everywhere
 * else, so the one annotation whose entire job is to show where the water meets the hull
 * did not follow the hull. It is enabled by default in `createTestVessel`, which made it
 * the most visible false statement in the viewport.
 *
 * Traced as a closed loop: up the starboard side from transom to stem, then back down the
 * port side, so the outline is a single continuous polyline rather than an implicit
 * assumption of bilateral symmetry.
 */
export function createWaterlineRing(p: HullParams = HULL_PARAMS): THREE.Line {
  const n = 96;
  const y = 0.002; // lift above the surface plane to avoid z-fighting with the water quad
  const starboard: THREE.Vector3[] = [];
  const port: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    // Walk the length aft-to-forward. `stationX` cosine-clusters stations toward the ends,
    // which puts the resolution where the waterplane actually curves.
    const u = i / (n - 1);
    const x = -p.loa * 0.5 + u * p.loa;
    const halfBreadth = halfBreadthWaterline(xnOf(x, p), p);
    starboard.push(new THREE.Vector3(x, y, halfBreadth));
    port.push(new THREE.Vector3(x, y, -halfBreadth));
  }
  // Stem to transom: forward along starboard, then aft along port. Duplicating neither end
  // point keeps the stroke continuous through both the bow and the stern turn.
  const pts = [...starboard, ...port.reverse()];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color: 0xb6e2f2,
    transparent: true,
    opacity: 0.55,
  });
  const line = new THREE.Line(geo, mat);
  line.name = "WATERLINE_RING";
  return line;
}
