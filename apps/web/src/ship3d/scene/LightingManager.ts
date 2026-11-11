import * as THREE from "three";

export interface LightingHandle {
  group: THREE.Group;
  keyDirection: THREE.Vector3;
  dispose(): void;
}

/**
 * Controlled engineering lighting tuned for dark painted hulls, off-white
 * superstructure and reflective basin water. The rig is visual only.
 */
export function createLighting(scene: THREE.Scene, modelLengthM = 4): LightingHandle {
  const group = new THREE.Group();
  group.name = "PREMIUM_LIGHTING_RIG";
  const L = Math.max(0.5, modelLengthM);

  const hemi = new THREE.HemisphereLight(0x9db8c4, 0x16231f, 0.65);
  hemi.name = "HEMI_FILL";
  group.add(hemi);

  const ambient = new THREE.AmbientLight(0x6f818b, 0.20);
  ambient.name = "AMBIENT_LIFT";
  group.add(ambient);

  const key = new THREE.DirectionalLight(new THREE.Color("#e8eef3"), 2.65);
  key.name = "KEY_LIGHT";
  key.position.set(L * 1.42, L * 1.95, L * 1.48);
  key.target.position.set(L * 0.04, -L * 0.005, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const extent = L * 1.15;
  key.shadow.camera.left = -extent;
  key.shadow.camera.right = extent;
  key.shadow.camera.top = extent;
  key.shadow.camera.bottom = -extent;
  key.shadow.camera.near = Math.max(0.08, L * 0.04);
  key.shadow.camera.far = L * 8;
  key.shadow.bias = -0.00018;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 1.8;
  group.add(key, key.target);

  const fill = new THREE.DirectionalLight(new THREE.Color("#8fa4b0"), 0.65);
  fill.name = "COOL_FILL";
  fill.position.set(-L * 1.15, L * 1.02, -L * 1.55);
  fill.target.position.set(-L * 0.03, 0, 0);
  group.add(fill, fill.target);

  const rim = new THREE.DirectionalLight(new THREE.Color("#c8d6de"), 0.70);
  rim.name = "EDGE_RIM";
  rim.position.set(-L * 1.55, L * 1.20, L * 1.15);
  rim.target.position.set(-L * 0.16, L * 0.02, 0);
  group.add(rim, rim.target);

  const lowBow = new THREE.DirectionalLight(0x7895a3, 0.30);
  lowBow.name = "LOW_HULL_FILL";
  lowBow.position.set(L * 1.25, L * 0.20, -L * 0.45);
  lowBow.target.position.set(L * 0.30, -L * 0.05, 0);
  group.add(lowBow, lowBow.target);

  scene.add(group);
  const keyDirection = new THREE.Vector3().subVectors(key.position, key.target.position).normalize();

  return {
    group,
    keyDirection,
    dispose() {
      key.shadow.map?.dispose();
      group.removeFromParent();
    },
  };
}
