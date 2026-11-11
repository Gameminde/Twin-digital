import * as THREE from "three";
import { createLabelSprite } from "../vessel/textures";

function makeAxis(
  dir: THREE.Vector3,
  color: number,
  length: number,
): THREE.ArrowHelper {
  const arrow = new THREE.ArrowHelper(
    dir.clone().normalize(),
    new THREE.Vector3(0, 0, 0),
    length,
    color,
    length * 0.18,
    length * 0.08,
  );
  arrow.line.material = new THREE.LineBasicMaterial({
    color,
    depthTest: false,
  });
  const cone = arrow.cone.material as THREE.MeshBasicMaterial;
  cone.depthTest = false;
  arrow.renderOrder = 9;
  return arrow;
}

export function createBodyAxes(): THREE.Group {
  const g = new THREE.Group();
  g.name = "BODY_AXES";
  const L = 0.28;
  g.add(makeAxis(new THREE.Vector3(1, 0, 0), 0xe05050, L));
  g.add(makeAxis(new THREE.Vector3(0, 1, 0), 0x50c060, L));
  g.add(makeAxis(new THREE.Vector3(0, 0, 1), 0x4080e0, L));
  const lx = createLabelSprite("X FWD", "#e05050");
  lx.position.set(L + 0.04, 0, 0);
  const ly = createLabelSprite("Y UP", "#50c060");
  ly.position.set(0, L + 0.04, 0);
  const lz = createLabelSprite("Z STBD", "#4080e0");
  lz.position.set(0, 0, L + 0.04);
  g.add(lx, ly, lz);
  return g;
}

/**
 * SBG body-frame triad expressed in the Three.js ship frame.
 *   SBG +X = Three +X  (forward)
 *   SBG +Y = Three +Z  (starboard)
 *   SBG +Z = Three −Y  (down)
 */
export function createSbgAxes(): THREE.Group {
  const g = new THREE.Group();
  g.name = "SBG_AXES";
  const L = 0.22;
  g.add(makeAxis(new THREE.Vector3(1, 0, 0), 0xff6670, L));
  g.add(makeAxis(new THREE.Vector3(0, 0, 1), 0x70e090, L));
  g.add(makeAxis(new THREE.Vector3(0, -1, 0), 0x70b0ff, L));
  const lx = createLabelSprite("SBG X FWD", "#ff6670");
  lx.position.set(L + 0.05, 0.02, 0);
  const ly = createLabelSprite("SBG Y STBD", "#70e090");
  ly.position.set(0.02, 0.02, L + 0.05);
  const lz = createLabelSprite("SBG Z DOWN", "#70b0ff");
  lz.position.set(0.02, -(L + 0.05), 0);
  g.add(lx, ly, lz);
  return g;
}

export function createWorldAxes(): THREE.Group {
  const g = new THREE.Group();
  g.name = "WORLD_AXES";
  const L = 0.45;
  g.add(makeAxis(new THREE.Vector3(1, 0, 0), 0xaa3333, L));
  g.add(makeAxis(new THREE.Vector3(0, 1, 0), 0x339944, L));
  g.add(makeAxis(new THREE.Vector3(0, 0, 1), 0x3355aa, L));
  const title = createLabelSprite("THREE.JS WORLD", "#d0d8e0");
  title.position.set(0, 0.12, 0);
  title.scale.set(0.22, 0.05, 1);
  g.add(title);
  const lx = createLabelSprite("+X FWD", "#aa3333");
  lx.position.set(L + 0.06, 0, 0);
  const ly = createLabelSprite("+Y UP", "#339944");
  ly.position.set(0, L + 0.06, 0);
  const lz = createLabelSprite("+Z STBD", "#3355aa");
  lz.position.set(0, 0, L + 0.06);
  g.add(lx, ly, lz);
  g.position.set(-2.4, 0.02, -1.1);
  return g;
}

export function createMotionOrigin(): THREE.Group {
  const g = new THREE.Group();
  g.name = "MOTION_ORIGIN";
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.03, 0.002, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0xf0c040, depthTest: false }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.renderOrder = 8;
  g.add(ring);
  const label = createLabelSprite("MOTION ORIGIN", "#f0c040");
  label.position.set(0, -0.05, 0);
  label.scale.set(0.18, 0.04, 1);
  g.add(label);
  return g;
}
