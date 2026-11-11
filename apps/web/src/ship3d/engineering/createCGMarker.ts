import * as THREE from "three";
import { createLabelSprite } from "../vessel/textures";
import type { VesselMaterials } from "../vessel/materials";

export function createCGMarker(mats: VesselMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = "CG_MARKER";

  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.012, 18, 14), mats.markerCG);
  sphere.renderOrder = 8;
  g.add(sphere);

  const arm = 0.038;
  const x = new THREE.Mesh(
    new THREE.BoxGeometry(arm * 2, 0.0022, 0.0022),
    mats.markerCG,
  );
  const y = new THREE.Mesh(
    new THREE.BoxGeometry(0.0022, arm * 2, 0.0022),
    mats.markerCG,
  );
  const z = new THREE.Mesh(
    new THREE.BoxGeometry(0.0022, 0.0022, arm * 2),
    mats.markerCG,
  );
  x.renderOrder = y.renderOrder = z.renderOrder = 8;
  g.add(x, y, z);

  const label = createLabelSprite("CG", "#f0c040");
  label.position.set(0, 0.05, 0);
  g.add(label);

  return g;
}
