import * as THREE from "three";
import { profileDeck, xnOf } from "../ship3d/vessel/hullMath";
import type { HullParams } from "../ship3d/vessel/vesselTypes";

// Indicative Moss-type silhouette in the existing 4 m hull frame. Never a mass,
// tank capacity, clearance or hydrodynamic input.
export function buildLNGDeck(hull: HullParams): THREE.Group {
  const deck = new THREE.Group();
  deck.name = "LNG_MOSS_ILLUSTRATIVE";
  const radius = hull.beam * 0.405;
  const centers = [-0.54, 0.005, 0.55, 1.095];
  const paint = new THREE.MeshStandardMaterial({ color: 0xb5b9b5, roughness: 0.58, metalness: 0.12 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x484f51, roughness: 0.72, metalness: 0.28 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xb1542c, roughness: 0.62 });
  const dummy = new THREE.Object3D();
  const batch = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
    const parts = new THREE.InstancedMesh(geometry, material, centers.length);
    centers.forEach((x, index) => {
      dummy.position.set(x, profileDeck(xnOf(x, hull), hull) + y, 0);
      dummy.updateMatrix();
      parts.setMatrixAt(index, dummy.matrix);
    });
    parts.castShadow = true;
    parts.receiveShadow = true;
    deck.add(parts);
  };
  batch(new THREE.CylinderGeometry(radius, radius, 0.042, 32), steel, 0.021);
  batch(new THREE.SphereGeometry(radius, 32, 14, 0, 2 * Math.PI, 0, Math.PI / 2), paint, 0.042);
  batch(new THREE.CylinderGeometry(radius + 0.002, radius + 0.002, 0.012, 32, 1, true), stripe, 0.047);
  batch(new THREE.CylinderGeometry(0.031, 0.037, 0.025, 12), steel, radius + 0.051);
  batch(new THREE.BoxGeometry(0.085, 0.009, 0.062), stripe, radius + 0.065);
  const pipe = new THREE.CylinderGeometry(0.008, 0.008, 2.16, 8);
  pipe.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const manifold = new THREE.Mesh(pipe, steel);
    manifold.position.set(0.29, hull.depth - hull.draft + 0.024, side * (radius + 0.015));
    deck.add(manifold);
  }
  return deck;
}
