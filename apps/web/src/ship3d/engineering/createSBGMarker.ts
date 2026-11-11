import * as THREE from "three";
import { createLabelSprite } from "../vessel/textures";
import type { VesselMaterials } from "../vessel/materials";

export function createSBGMarker(mats: VesselMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = "SBG_MARKER";

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.01, 0.014), mats.markerSBG);
  box.renderOrder = 8;
  g.add(box);

  const label = createLabelSprite("SBG", "#3cb4e0");
  label.position.set(0, 0.045, 0);
  g.add(label);

  return g;
}

export function createLeverArm(): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 0),
  ]);
  const mat = new THREE.LineDashedMaterial({
    color: 0x8ec8e0,
    dashSize: 0.02,
    gapSize: 0.01,
    depthTest: false,
  });
  const line = new THREE.Line(geo, mat);
  line.name = "LEVER_ARM";
  line.renderOrder = 9;
  line.computeLineDistances();
  return line;
}

export function updateLeverArm(
  line: THREE.Line,
  from: THREE.Vector3,
  to: THREE.Vector3,
): void {
  const pos = line.geometry.getAttribute("position") as THREE.BufferAttribute;
  pos.setXYZ(0, from.x, from.y, from.z);
  pos.setXYZ(1, to.x, to.y, to.z);
  pos.needsUpdate = true;
  line.computeLineDistances();
  line.visible = from.distanceTo(to) > 1e-4;
}
