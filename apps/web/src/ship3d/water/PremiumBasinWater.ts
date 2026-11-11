import * as THREE from "three";
import {
  createPremiumWaterUniforms,
  premiumWaterFragmentShader,
  premiumWaterVertexShader,
  type PremiumWaterUniforms,
} from "./waterShader";

export interface PremiumBasinWaterHandle {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  setTime(elapsedSec: number): void;
  setWaterLevel(y: number): void;
  setFloorY(y: number): void;
  setKeyDirection(direction: THREE.Vector3): void;
  /**
   * Déclare les rectangles au sol des obstacles immergés (navire, quai) pour que
   * l'eau se fonce à leur contact. Sans lui, la ligne de flottaison est une
   * coupure nette et l'œil lit « posé sur » au lieu de « immergé ».
   *
   * @param footprint centre (x, z) et demi-tailles (x, z) — au plus 2.
   */
  setContactFootprints(footprints: ReadonlyArray<{ x: number; z: number; halfX: number; halfZ: number }>): void;
  prepareReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
}

export interface PremiumBasinWaterOptions {
  lengthM: number;
  widthM: number;
  modelLengthM: number;
  floorY: number;
  envMap: THREE.CubeTexture;
  quality?: "field" | "high";
  planarReflection?: boolean;
}

/**
 * Controlled-basin visual water. It is a rendering subsystem only: it never
 * computes or feeds vessel motion and therefore cannot alter scientific data.
 */
export function createPremiumBasinWater(options: PremiumBasinWaterOptions): PremiumBasinWaterHandle {
  const quality = options.quality ?? "field";
  const segmentsX = quality === "high" ? 120 : 64;
  const aspect = Math.max(0.2, options.widthM / options.lengthM);
  const segmentsZ = Math.max(24, Math.round(segmentsX * aspect));
  const geometry = new THREE.PlaneGeometry(options.lengthM, options.widthM, segmentsX, segmentsZ);
  geometry.rotateX(-Math.PI / 2);

  const uniforms = createPremiumWaterUniforms();
  uniforms.uEnvMap.value = options.envMap;
  uniforms.uFloorY.value = options.floorY;
  uniforms.uNormalStrength.value = quality === "high" ? 0.19 : 0.145;
  uniforms.uDisplace.value = (quality === "high" ? 0.00135 : 0.00085) * Math.max(0.5, options.modelLengthM / 4);

  const dummy = createDummyTexture();
  uniforms.uReflectionMap.value = dummy;
  const planarEnabled = options.planarReflection ?? true;
  const reflectionTarget = planarEnabled
    ? new THREE.WebGLRenderTarget(quality === "high" ? 384 : 192, quality === "high" ? 384 : 192, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
      })
    : null;
  if (reflectionTarget) {
    reflectionTarget.texture.name = "PREMIUM_BASIN_REFLECTION";
    uniforms.uReflectionMap.value = reflectionTarget.texture;
    uniforms.uUsePlanar.value = 1;
  }

  const material = new THREE.ShaderMaterial({
    name: "PREMIUM_BASIN_WATER",
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: premiumWaterVertexShader,
    fragmentShader: premiumWaterFragmentShader,
    transparent: true,
    depthWrite: false,
    toneMapped: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "PREMIUM_BASIN_WATER";
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;

  const virtualCamera = new THREE.PerspectiveCamera();
  const reflectorWorldPosition = new THREE.Vector3();
  const cameraWorldPosition = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 1, 0);
  const rotationMatrix = new THREE.Matrix4();
  const lookAtPosition = new THREE.Vector3(0, 0, -1);
  const view = new THREE.Vector3();
  const target = new THREE.Vector3();
  const reflectorPlane = new THREE.Plane();
  const clipPlane = new THREE.Vector4();
  const q = new THREE.Vector4();
  const bias = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0,
  );

  const prepareReflection = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => {
    if (!reflectionTarget || !(camera instanceof THREE.PerspectiveCamera)) return;

    mesh.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    reflectorWorldPosition.setFromMatrixPosition(mesh.matrixWorld);
    cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);

    view.subVectors(reflectorWorldPosition, cameraWorldPosition);
    if (view.dot(normal) > 0) return;
    view.reflect(normal).negate().add(reflectorWorldPosition);

    rotationMatrix.extractRotation(camera.matrixWorld);
    lookAtPosition.set(0, 0, -1).applyMatrix4(rotationMatrix).add(cameraWorldPosition);
    target.subVectors(reflectorWorldPosition, lookAtPosition).reflect(normal).negate().add(reflectorWorldPosition);

    virtualCamera.position.copy(view);
    virtualCamera.up.set(0, 1, 0).applyMatrix4(rotationMatrix).reflect(normal);
    virtualCamera.lookAt(target);
    virtualCamera.near = camera.near;
    virtualCamera.far = camera.far;
    virtualCamera.fov = camera.fov;
    virtualCamera.aspect = camera.aspect;
    virtualCamera.updateMatrixWorld();
    virtualCamera.projectionMatrix.copy(camera.projectionMatrix);
    virtualCamera.projectionMatrixInverse.copy(virtualCamera.projectionMatrix).invert();

    // Shader coordinates are already WORLD coordinates, therefore modelMatrix must
    // NOT be multiplied here. This fixes the double-transform bug in the source module.
    uniforms.uReflectMatrix.value.copy(bias)
      .multiply(virtualCamera.projectionMatrix)
      .multiply(virtualCamera.matrixWorldInverse);

    reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition);
    reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
    clipPlane.set(
      reflectorPlane.normal.x,
      reflectorPlane.normal.y,
      reflectorPlane.normal.z,
      reflectorPlane.constant,
    );

    const projection = virtualCamera.projectionMatrix;
    q.x = (Math.sign(clipPlane.x) + projection.elements[8]) / projection.elements[0];
    q.y = (Math.sign(clipPlane.y) + projection.elements[9]) / projection.elements[5];
    q.z = -1;
    q.w = (1 + projection.elements[10]) / projection.elements[14];
    clipPlane.multiplyScalar(2 / clipPlane.dot(q));
    projection.elements[2] = clipPlane.x;
    projection.elements[6] = clipPlane.y;
    projection.elements[10] = clipPlane.z + 1 - 0.003;
    projection.elements[14] = clipPlane.w;
    virtualCamera.projectionMatrixInverse.copy(projection).invert();

    const previousTarget = renderer.getRenderTarget();
    const previousXr = renderer.xr.enabled;
    const previousShadowAuto = renderer.shadowMap.autoUpdate;
    mesh.visible = false;
    try {
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(reflectionTarget);
      renderer.clear();
      renderer.render(scene, virtualCamera);
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.xr.enabled = previousXr;
      renderer.shadowMap.autoUpdate = previousShadowAuto;
      mesh.visible = true;
    }
  };

  return {
    mesh,
    setTime(elapsedSec: number) { uniforms.uTime.value = elapsedSec; },
    setWaterLevel(y: number) { mesh.position.y = Number.isFinite(y) ? y : 0; },
    setFloorY(y: number) { uniforms.uFloorY.value = y; },
    setKeyDirection(direction: THREE.Vector3) { uniforms.uKeyDirection.value.copy(direction).normalize(); },
    setContactFootprints(footprints) {
      const slots = uniforms.uObstacles.value;
      const count = Math.min(slots.length, footprints.length);
      for (let i = 0; i < slots.length; i++) {
        const fp = i < count ? footprints[i] : null;
        slots[i].set(fp ? fp.x : 1e6, fp ? fp.z : 1e6, fp ? fp.halfX : 0, fp ? fp.halfZ : 0);
      }
      uniforms.uObstacleCount.value = count;
    },
    prepareReflection,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      dummy.dispose();
      reflectionTarget?.dispose();
    },
  };
}

function createDummyTexture(): THREE.DataTexture {
  const data = new Uint8Array([10, 25, 32, 255]);
  const texture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export type { PremiumWaterUniforms };
