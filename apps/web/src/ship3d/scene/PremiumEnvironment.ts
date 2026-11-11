import * as THREE from "three";

export interface PremiumEnvironmentHandle {
  /** PMREM-filtered environment used by standard/physical materials. */
  environment: THREE.Texture;
  /** Raw cubemap used by the custom basin-water shader. */
  cubeTexture: THREE.CubeTexture;
  dispose(): void;
}

/**
 * Offline procedural laboratory environment. Large luminous panels create
 * controlled reflections on paint, glass, steel and water without requiring
 * external HDR assets or changing any scientific geometry.
 */
export function createPremiumEnvironment(
  renderer: THREE.WebGLRenderer,
  quality: "field" | "high" = "field",
): PremiumEnvironmentHandle {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x071016);

  const shellMaterial = new THREE.MeshBasicMaterial({
    color: 0x101a21,
    side: THREE.BackSide,
  });
  const shell = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), shellMaterial);
  studio.add(shell);

  const resources: THREE.Object3D[] = [shell];
  const addPanel = (
    size: [number, number, number],
    position: [number, number, number],
    color: number,
    intensity = 1,
  ) => {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    studio.add(mesh);
    resources.push(mesh);
  };

  // Broad overhead strips define the hull and container silhouettes.
  addPanel([5.8, 0.05, 1.7], [-2.4, 5.3, 0.6], 0xd9e9f2, 1.9);
  addPanel([5.8, 0.05, 1.7], [2.5, 5.25, -0.8], 0xc8dce8, 1.7);
  addPanel([3.6, 0.05, 1.1], [0.2, 5.15, 3.1], 0xe8f1f4, 1.35);

  // Side bounce is deliberately cooler and weaker than the overhead panels.
  addPanel([0.05, 3.8, 6.4], [-9.2, 1.3, 0.2], 0x6f8999, 1.05);
  addPanel([0.05, 3.2, 5.0], [9.2, 1.1, -1.8], 0x6b8492, 0.78);

  // A very weak warm reflection prevents the off-white superstructure from
  // becoming sterile while keeping the overall scientific palette cool.
  addPanel([3.8, 0.05, 1.0], [1.8, 4.95, -3.8], 0xb8a792, 0.48);

  const cubeSize = quality === "high" ? 256 : 128;
  const cubeTarget = new THREE.WebGLCubeRenderTarget(cubeSize, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const cubeCamera = new THREE.CubeCamera(0.1, 50, cubeTarget);
  const previousTarget = renderer.getRenderTarget();
  cubeCamera.update(renderer, studio);
  renderer.setRenderTarget(previousTarget);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const pmremTarget = pmrem.fromCubemap(cubeTarget.texture);
  pmrem.dispose();

  studio.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => material.dispose());
  });

  return {
    environment: pmremTarget.texture,
    cubeTexture: cubeTarget.texture,
    dispose() {
      pmremTarget.dispose();
      cubeTarget.dispose();
      resources.length = 0;
    },
  };
}
