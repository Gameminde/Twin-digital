import * as THREE from "three";

export interface LightingOptions {
  /** Shadow map resolution (default 2048). */
  shadowMapSize?: number;
  /** Override shadow frustum half-extent in metres (defaults to `1.2 * modelLengthM`). */
  shadowExtentM?: number;
  /** Whether the key directional light casts shadows (default true). */
  castShadow?: boolean;
}

export interface LightingHandle {
  group: THREE.Group;
  keyDirection: THREE.Vector3;
  keyLight: THREE.DirectionalLight;
  setShadowsEnabled(enabled: boolean): void;
  dispose(): void;
}

/**
 * Bright hydraulic-laboratory lighting rig tuned for clear cyan-teal basin
 * water, graduated concrete floors, armor blocks, and painted ship hulls.
 */
export function createLighting(
  scene: THREE.Scene,
  modelLengthM = 4,
  options: LightingOptions = {},
): LightingHandle {
  const group = new THREE.Group();
  group.name = "PREMIUM_LIGHTING_RIG";
  const L = Math.max(0.5, modelLengthM);
  const shadowSize = Math.max(512, Math.round(options.shadowMapSize ?? 2048));

  // Skylight ceiling + wet concrete floor bounce
  const hemi = new THREE.HemisphereLight(0xe6f2fa, 0x5c727d, 0.95);
  hemi.name = "HEMI_FILL";
  group.add(hemi);

  const ambient = new THREE.AmbientLight(0xd4e4ee, 0.34);
  ambient.name = "AMBIENT_LIFT";
  group.add(ambient);

  const key = new THREE.DirectionalLight(new THREE.Color("#f8fbfe"), 2.35);
  key.name = "KEY_LIGHT";
  key.position.set(L * 1.35, L * 2.15, L * 1.25);
  key.target.position.set(0, 0, 0);
  key.castShadow = options.castShadow ?? true;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  const extent = Math.max(1.5, options.shadowExtentM ?? L * 1.25);
  key.shadow.camera.left = -extent;
  key.shadow.camera.right = extent;
  key.shadow.camera.top = extent;
  key.shadow.camera.bottom = -extent;
  key.shadow.camera.near = Math.max(0.08, L * 0.04);
  key.shadow.camera.far = L * 9;
  key.shadow.bias = -0.00018;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 1.8;
  group.add(key, key.target);

  const fill = new THREE.DirectionalLight(new THREE.Color("#b4cde0"), 0.85);
  fill.name = "COOL_FILL";
  fill.position.set(-L * 1.25, L * 1.15, -L * 1.45);
  fill.target.position.set(0, 0, 0);
  group.add(fill, fill.target);

  const rim = new THREE.DirectionalLight(new THREE.Color("#e8f2f7"), 0.72);
  rim.name = "EDGE_RIM";
  rim.position.set(-L * 1.55, L * 1.25, L * 1.15);
  rim.target.position.set(0, 0, 0);
  group.add(rim, rim.target);

  const lowBow = new THREE.DirectionalLight(0x95b3c2, 0.38);
  lowBow.name = "LOW_HULL_FILL";
  lowBow.position.set(L * 1.25, L * 0.25, -L * 0.45);
  lowBow.target.position.set(L * 0.25, -L * 0.04, 0);
  group.add(lowBow, lowBow.target);

  scene.add(group);
  const keyDirection = new THREE.Vector3().subVectors(key.position, key.target.position).normalize();

  return {
    group,
    keyDirection,
    keyLight: key,
    setShadowsEnabled(enabled: boolean) {
      key.castShadow = enabled;
    },
    dispose() {
      key.shadow.map?.dispose();
      group.removeFromParent();
    },
  };
}
