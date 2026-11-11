import * as THREE from "three";
import { HULL_PARAMS } from "../vessel/vesselConfig";
import type { HullParams } from "../vessel/vesselTypes";

function planeMesh(
  w: number,
  h: number,
  color: number,
  name: string,
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.renderOrder = 3;
  return m;
}

/**
 * Longitudinal reference plane: the fore-and-aft centreplane, spanning the hull's LENGTH
 * along ±X and its HEIGHT along Y.
 *
 * A `PlaneGeometry(w, h)` lies in the XY plane facing +Z, so its `w` extent already runs
 * along X. To get a centreplane no rotation is needed at all: pass the length as `w` and
 * the height as `h`, and leave the mesh unrotated.
 *
 * This function previously rotated a `loa`-wide plane by +PI/2 about Y. That rotation maps
 * the X extent onto Z, so the plane spanned athwartships and vertically — i.e. it drew the
 * TRANSVERSE section while being named and wired as the longitudinal one. The two planes
 * were swapped: enabling "longitudinal" showed a plane across the ship, and enabling
 * "transverse" showed the centreplane. Both layers default to false, so nothing on screen
 * exposed it.
 */
export function createLongitudinalPlane(p: HullParams = HULL_PARAMS): THREE.Mesh {
  const m = planeMesh(p.loa * 1.08, Math.max(0.7, p.depth * 3.3), 0x4aa0d0, "LONGITUDINAL_PLANE");
  return m;
}

/**
 * Transverse reference plane: the athwartships section, spanning the hull's BEAM along ±Z
 * and its HEIGHT along Y.
 *
 * Reaching Z from a `PlaneGeometry`'s X axis requires exactly a +PI/2 rotation about Y.
 * The previous implementation passed the beam as the plane's WIDTH and then applied two
 * explicit no-op rotations (`rotation.x = 0; rotation.y = 0`), leaving the beam extent
 * along X — so it rendered the longitudinal plane. The no-op assignments were the tell.
 */
export function createTransversePlane(p: HullParams = HULL_PARAMS): THREE.Mesh {
  const m = planeMesh(p.beam * 1.38, Math.max(0.7, p.depth * 3.3), 0xd0a04a, "TRANSVERSE_PLANE");
  m.rotation.y = Math.PI / 2;
  return m;
}

export function createCenterline(p: HullParams = HULL_PARAMS): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-p.loa * 0.55, 0.004, 0),
    new THREE.Vector3(p.loa * 0.55, 0.004, 0),
  ]);
  const mat = new THREE.LineDashedMaterial({
    color: 0xc0d0e0,
    dashSize: 0.06,
    gapSize: 0.03,
  });
  const line = new THREE.Line(geo, mat);
  line.computeLineDistances();
  line.name = "CENTERLINE";
  return line;
}
