import * as THREE from "three";
import type { WallType, WaveSpectrumComponentDto, WaveSpectrumResponse } from "@sbg-ops/types";
import {
  MAX_WATER_CLIP_PLANES,
  MAX_WATER_OBSTACLES,
  MAX_WATER_PROBES,
  createPremiumWaterUniforms,
  premiumWaterFragmentShader,
  premiumWaterVertexShader,
  type PremiumWaterUniforms,
} from "./waterShader";
import {
  MAX_WAVE_COMPONENTS,
  buildJonswapWaveComponents,
  computeReconstitutedHm0,
  estimateDominantWaveParams,
  evaluateBasinElevation,
  evaluateTemporalEnvelope,
  evaluateWorldWaveKinematics,
  normalizeWaveComponents,
  resolveEffectiveKr,
  rotateWaveComponents,
  type BasinWaveDomain,
  type JonswapFieldConfig,
  type WaveComponent,
  type WaveKinematicsSample,
} from "./waveKinematics";

export interface WaterObstacleFootprint {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}

export interface WaterProbeFootprint {
  x: number;
  z: number;
  radius?: number;
  active?: boolean;
}

export interface WavemakerWaterConfig {
  /** World X coordinate of the wavemaker face. */
  x: number;
  /** Half transverse span along Z (m). */
  halfSpanZ?: number;
  active: boolean;
  displacementM?: number;
}

export interface BasinWaterEngineOptions {
  lengthM: number;
  widthM: number;
  modelLengthM?: number;
  floorY: number;
  waterLevelY?: number;
  /** Optional explicit rest water depth (defaults to `waterLevelY - floorY`). */
  waterDepthM?: number;
  envMap?: THREE.CubeTexture | null;
  quality?: "field" | "high";
  planarReflection?: boolean;
  /** World X of basin x = 0 (defaults to `-lengthM * 0.5`). */
  originX?: number;
  /** World Z of basin y = 0 (defaults to `0`). */
  originZ?: number;
  caustics?: boolean;
  foam?: boolean;
}

export interface SetWaveSpectrumOptions {
  kr?: number;
  parois?: WallType;
  basinLengthM?: number;
  originX?: number;
  originZ?: number;
  waterDepthM?: number;
  waveAngleDeg?: number;
  reflectionPhaseRad?: number;
}

export interface SetJonswapOptions extends JonswapFieldConfig {
  kr?: number;
  parois?: WallType;
  basinLengthM?: number;
  originX?: number;
  originZ?: number;
  reflectionPhaseRad?: number;
}

/**
 * Shared hydraulic-laboratory Three.js WebGL2 water engine.
 *
 * Synchronizes up to 64 directional + reflected JONSWAP spectral components
 * between GPU vertex uniforms and CPU probe/wavemaker evaluation, and renders
 * clear Beer-Lambert cyan-teal water optics revealing the graduated concrete floor.
 */
export class BasinWaterEngine {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly uniforms: PremiumWaterUniforms;

  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly dummyTexture: THREE.DataTexture;
  private readonly fallbackCubeFaces: THREE.DataTexture[];
  private readonly fallbackCubeTexture: THREE.CubeTexture;
  private readonly reflectionTarget: THREE.WebGLRenderTarget | null;

  private components: WaveComponent[] = [];
  private domain: BasinWaveDomain;
  private elapsedSec = 0;

  // Reusable scratch objects for planar reflection pass
  private readonly virtualCamera = new THREE.PerspectiveCamera();
  private readonly reflectorWorldPosition = new THREE.Vector3();
  private readonly cameraWorldPosition = new THREE.Vector3();
  private readonly normal = new THREE.Vector3(0, 1, 0);
  private readonly rotationMatrix = new THREE.Matrix4();
  private readonly lookAtPosition = new THREE.Vector3(0, 0, -1);
  private readonly view = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly reflectorPlane = new THREE.Plane();
  private readonly clipPlane = new THREE.Vector4();
  private readonly q = new THREE.Vector4();
  private readonly bias = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0,
  );

  constructor(options: BasinWaterEngineOptions) {
    const quality = options.quality ?? "high";
    const modelLen = options.modelLengthM ?? options.lengthM;
    const segmentsX = quality === "high" ? 180 : 88;
    const aspect = Math.max(0.2, options.widthM / Math.max(0.2, options.lengthM));
    const segmentsZ = Math.max(24, Math.round(segmentsX * aspect));

    this.geometry = new THREE.PlaneGeometry(options.lengthM, options.widthM, segmentsX, segmentsZ);
    this.geometry.rotateX(-Math.PI / 2);

    this.uniforms = createPremiumWaterUniforms();
    const fallback = createFallbackCubeTexture();
    this.fallbackCubeFaces = fallback.faces;
    this.fallbackCubeTexture = fallback.cube;
    this.uniforms.uEnvMap.value = options.envMap ?? this.fallbackCubeTexture;
    this.uniforms.uHasEnvMap.value = options.envMap ? 1 : 0;
    this.uniforms.uFloorY.value = options.floorY;
    this.uniforms.uNormalStrength.value = quality === "high" ? 0.145 : 0.11;
    this.uniforms.uDisplace.value =
      (quality === "high" ? 0.0012 : 0.00085) * Math.max(0.5, modelLen / 4);
    this.uniforms.uCausticsIntensity.value = options.caustics === false ? 0 : quality === "high" ? 0.48 : 0.18;
    this.uniforms.uFoamIntensity.value = options.foam === false ? 0 : 0.85;

    const originX = options.originX ?? -options.lengthM * 0.5;
    const originZ = options.originZ ?? 0;
    const waterLevelY = options.waterLevelY !== undefined && Number.isFinite(options.waterLevelY)
      ? options.waterLevelY
      : 0;
    const waterDepthM = Math.max(0.05, options.waterDepthM ?? waterLevelY - options.floorY);
    this.domain = {
      originX,
      originZ,
      basinLengthM: options.lengthM,
      kr: 0,
      waterDepthM,
      reflectionPhaseRad: 0,
    };
    this.uniforms.uBasinOrigin.value.set(originX, originZ, options.lengthM, 0);
    this.uniforms.uReflectionPhase.value = 0;

    this.dummyTexture = createDummyTexture();
    this.uniforms.uReflectionMap.value = this.dummyTexture;

    const planarEnabled = options.planarReflection ?? false;
    this.reflectionTarget = planarEnabled
      ? new THREE.WebGLRenderTarget(quality === "high" ? 384 : 192, quality === "high" ? 384 : 192, {
          type: THREE.HalfFloatType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: true,
        })
      : null;

    if (this.reflectionTarget) {
      this.reflectionTarget.texture.name = "BASIN_WATER_REFLECTION";
      this.uniforms.uReflectionMap.value = this.reflectionTarget.texture;
      this.uniforms.uUsePlanar.value = 1;
    }

    this.material = new THREE.ShaderMaterial({
      name: "BASIN_WATER_ENGINE",
      uniforms: this.uniforms as unknown as Record<string, THREE.IUniform>,
      vertexShader: premiumWaterVertexShader,
      fragmentShader: premiumWaterFragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = "PREMIUM_BASIN_WATER";
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;

    if (options.waterLevelY !== undefined && Number.isFinite(options.waterLevelY)) {
      this.mesh.position.y = options.waterLevelY;
    }
  }

  /**
   * Uploads up to 64 resolved spectral components directly from `lem-engine`
   * (`POST /api/wave/spectrum`) or custom JS spectral models into GPU uniforms.
   */
  setWaveSpectrum(
    input: ReadonlyArray<WaveSpectrumComponentDto | WaveComponent> | WaveSpectrumResponse,
    options: SetWaveSpectrumOptions = {},
  ): WaveComponent[] {
    const rawComponents = Array.isArray(input) ? input : (input as WaveSpectrumResponse).composantes;
    const responseMeta = Array.isArray(input) ? undefined : (input as WaveSpectrumResponse);

    let normalized = normalizeWaveComponents(rawComponents);
    if (options.waveAngleDeg !== undefined) {
      normalized = rotateWaveComponents(normalized, options.waveAngleDeg);
    }
    this.components = normalized;

    const parois = options.parois ?? responseMeta?.parois;
    const kr = resolveEffectiveKr(parois, options.kr ?? responseMeta?.kr);
    const basinLengthM =
      options.basinLengthM ?? responseMeta?.longueur_modele_m ?? this.domain.basinLengthM;
    const originX = options.originX ?? this.domain.originX;
    const originZ = options.originZ ?? this.domain.originZ;
    const waterDepthM = Math.max(0.05, options.waterDepthM ?? this.domain.waterDepthM ?? 1.0);
    const reflectionPhaseRad =
      options.reflectionPhaseRad !== undefined && Number.isFinite(options.reflectionPhaseRad)
        ? options.reflectionPhaseRad
        : this.domain.reflectionPhaseRad ?? 0;

    this.domain = { originX, originZ, basinLengthM, kr, waterDepthM, reflectionPhaseRad };
    this.uniforms.uBasinOrigin.value.set(originX, originZ, basinLengthM, kr);
    this.uniforms.uReflectionPhase.value = reflectionPhaseRad;
    this.uploadWaveComponents(normalized);
    return this.components;
  }

  private uploadWaveComponents(list: readonly WaveComponent[]): void {
    const kinSlots = this.uniforms.uWaveKinematics.value;
    const paramSlots = this.uniforms.uWaveParams.value;
    const count = Math.min(MAX_WAVE_COMPONENTS, list.length);

    for (let i = 0; i < MAX_WAVE_COMPONENTS; i += 1) {
      if (i < count) {
        const c = list[i];
        kinSlots[i].set(c.amplitude, c.k * c.cx, c.k * c.cy, c.omega);
        paramSlots[i].set(c.phase, c.k, 0, 0);
      } else {
        kinSlots[i].set(0, 0, 0, 0);
        paramSlots[i].set(0, 0, 0, 0);
      }
    }
    this.uniforms.uWaveCount.value = count;
  }

  /**
   * Builds a synchronized JONSWAP directional spectrum directly in TypeScript
   * and binds it to both GPU shader uniforms and CPU probe evaluation.
   */
  setJonswapSeaState(config: SetJonswapOptions): WaveComponent[] {
    const components = buildJonswapWaveComponents(config);
    return this.setWaveSpectrum(components, {
      kr: config.kr,
      parois: config.parois,
      basinLengthM: config.basinLengthM,
      originX: config.originX,
      originZ: config.originZ,
      waterDepthM: config.waterDepthM,
      reflectionPhaseRad: config.reflectionPhaseRad,
    });
  }

  /** Rotates existing spectral components to mean wave attack angle `waveAngleDeg` (deg). */
  setWaveAngleDeg(waveAngleDeg: number): void {
    this.components = rotateWaveComponents(this.components, waveAngleDeg);
    this.uploadWaveComponents(this.components);
  }

  /** Returns the dominant spectral wave attack angle beta (deg from +X). */
  getWaveAngleDeg(): number {
    return estimateDominantWaveParams(this.components)?.waveAngleDeg ?? 0;
  }

  /** Sets reflection phase shift delta_R (radians) at the reflecting wall x = L. */
  setReflectionPhaseRad(reflectionPhaseRad: number): void {
    if (!Number.isFinite(reflectionPhaseRad)) {
      throw new RangeError(`reflectionPhaseRad doit etre fini (recu ${reflectionPhaseRad}).`);
    }
    this.domain = { ...this.domain, reflectionPhaseRad };
    this.uniforms.uReflectionPhase.value = reflectionPhaseRad;
  }

  setCalmWater(): void {
    this.components = [];
    this.uniforms.uWaveCount.value = 0;
  }

  getComponents(): readonly WaveComponent[] {
    return this.components;
  }

  getDomain(): Readonly<BasinWaveDomain> {
    return this.domain;
  }

  getKr(): number {
    return this.domain.kr;
  }

  getReconstitutedHm0(): number {
    return computeReconstitutedHm0(this.components);
  }

  /**
   * Evaluates synchronized surface elevation `y_world` at world `(worldX, worldZ)`
   * and time `timeSec` (defaults to current engine clock).
   */
  evaluateElevation(worldX: number, worldZ: number, timeSec = this.elapsedSec): number {
    if (this.components.length === 0) return this.mesh.position.y;
    const xb = worldX - this.domain.originX;
    const yb = worldZ - this.domain.originZ;
    return (
      this.mesh.position.y +
      evaluateBasinElevation(
        this.components,
        xb,
        yb,
        timeSec,
        this.domain.basinLengthM,
        this.domain.kr,
        this.domain.reflectionPhaseRad ?? 0,
      )
    );
  }

  /**
   * Evaluates elevation relative to calm waterline in basin coordinates (`x_b in [0, L]`).
   */
  evaluateElevationBasin(basinX: number, basinY = 0, timeSec = this.elapsedSec): number {
    return evaluateBasinElevation(
      this.components,
      basinX,
      basinY,
      timeSec,
      this.domain.basinLengthM,
      this.domain.kr,
      this.domain.reflectionPhaseRad ?? 0,
    );
  }

  /**
   * Evaluates elevation, spatial derivatives, analytical surface normal, and orbital
   * velocities `(ux, uy, uz)` in world space (defaults to surface `zFromSwlM = 0`).
   */
  evaluateKinematics(
    worldX: number,
    worldZ: number,
    timeSec = this.elapsedSec,
    zFromSwlM = 0,
  ): WaveKinematicsSample {
    const sample = evaluateWorldWaveKinematics(
      this.components,
      this.domain,
      worldX,
      worldZ,
      timeSec,
      zFromSwlM,
    );
    return {
      ...sample,
      eta: this.mesh.position.y + sample.eta,
    };
  }

  evaluateEnvelopeBasin(basinX: number, basinY = 0): number {
    return evaluateTemporalEnvelope(
      this.components,
      basinX,
      basinY,
      this.domain.basinLengthM,
      this.domain.kr,
      this.domain.reflectionPhaseRad ?? 0,
    );
  }

  setTime(elapsedSec: number): void {
    this.elapsedSec = Number.isFinite(elapsedSec) ? elapsedSec : 0;
    this.uniforms.uTime.value = this.elapsedSec;
  }

  getTime(): number {
    return this.elapsedSec;
  }

  setWaterLevel(y: number): void {
    this.mesh.position.y = Number.isFinite(y) ? y : 0;
  }

  setFloorY(y: number): void {
    if (Number.isFinite(y)) {
      this.uniforms.uFloorY.value = y;
    }
  }

  setFloorColor(color: THREE.ColorRepresentation): void {
    this.uniforms.uFloorColor.value.set(color);
  }

  setKeyDirection(direction: THREE.Vector3): void {
    this.uniforms.uKeyDirection.value.copy(direction).normalize();
  }

  /**
   * Configures a physical emergent structure wave barrier in basin coordinates
   * so incident waves attenuate behind emergent breakwaters/caissons instead of
   * transmitting through them like ghosts.
   */
  setStructureBarrier(barrierBasinXM: number, transmissionKt: number, halfSpanZM: number): void {
    if (!Number.isFinite(barrierBasinXM) || !Number.isFinite(halfSpanZM)) return;
    const kt = Number.isFinite(transmissionKt) ? Math.max(0, Math.min(1, transmissionKt)) : 0;
    this.uniforms.uStructureBarrier.value.set(barrierBasinXM, kt, Math.max(0.05, halfSpanZM), 1.0);
  }

  clearStructureBarrier(): void {
    this.uniforms.uStructureBarrier.value.set(1e6, 0.0, 1e6, 0.0);
  }

  /**
   * Drives the 3D free-surface elevation directly from a 1D NLSW finite-volume
   * solver frame (`eta - swl` in model metres) mapped across `[xStartBasinM, xEndBasinM]`.
   */
  setNlswWaveProfile(
    samplesModelM: readonly number[],
    xStartBasinM: number,
    xEndBasinM: number,
    xFrontRunupBasinM: number,
  ): void {
    if (samplesModelM.length < 2 || !Number.isFinite(xStartBasinM) || !Number.isFinite(xEndBasinM)) {
      this.clearNlswWaveProfile();
      return;
    }
    const target = this.uniforms.uNlswSamples.value;
    const nOut = target.length;
    const nIn = samplesModelM.length;
    for (let i = 0; i < nOut; i += 1) {
      const u = (i / Math.max(1, nOut - 1)) * (nIn - 1);
      const i0 = Math.floor(u);
      const i1 = Math.min(nIn - 1, i0 + 1);
      const frac = u - i0;
      const v0 = samplesModelM[i0] ?? 0;
      const v1 = samplesModelM[i1] ?? 0;
      const val = v0 * (1 - frac) + v1 * frac;
      target[i] = Number.isFinite(val) ? val : 0;
    }
    this.uniforms.uNlswDomain.value.set(
      xStartBasinM,
      Math.max(xStartBasinM + 0.05, xEndBasinM),
      Number.isFinite(xFrontRunupBasinM) ? xFrontRunupBasinM : xEndBasinM,
      1.0,
    );
  }

  clearNlswWaveProfile(): void {
    this.uniforms.uNlswDomain.value.set(0.0, 1.0, 1.0, 0.0);
  }

  setKeyColor(color: THREE.ColorRepresentation): void {
    this.uniforms.uKeyColor.value.set(color);
  }

  setEnvMap(cubeTexture: THREE.CubeTexture | null, intensity?: number): void {
    this.uniforms.uEnvMap.value = cubeTexture ?? this.fallbackCubeTexture;
    this.uniforms.uHasEnvMap.value = cubeTexture ? 1 : 0;
    if (intensity !== undefined && Number.isFinite(intensity)) {
      this.uniforms.uEnvIntensity.value = intensity;
    }
  }

  setAbsorption(absorption: number): void {
    if (Number.isFinite(absorption) && absorption >= 0) {
      this.uniforms.uAbsorption.value = absorption;
    }
  }

  setCausticsIntensity(intensity: number): void {
    if (Number.isFinite(intensity) && intensity >= 0) {
      this.uniforms.uCausticsIntensity.value = intensity;
    }
  }

  setFoamIntensity(intensity: number): void {
    if (Number.isFinite(intensity) && intensity >= 0) {
      this.uniforms.uFoamIntensity.value = intensity;
    }
  }

  setBasinOrigin(originX: number, originZ = 0, basinLengthM = this.domain.basinLengthM): void {
    this.domain = { ...this.domain, originX, originZ, basinLengthM };
    this.uniforms.uBasinOrigin.value.set(originX, originZ, basinLengthM, this.domain.kr);
  }

  setContactFootprints(footprints: ReadonlyArray<WaterObstacleFootprint>): void {
    const slots = this.uniforms.uObstacles.value;
    const count = Math.min(MAX_WATER_OBSTACLES, footprints.length);
    for (let i = 0; i < slots.length; i += 1) {
      const fp = i < count ? footprints[i] : null;
      slots[i].set(fp ? fp.x : 1e6, fp ? fp.z : 1e6, fp ? fp.halfX : 0, fp ? fp.halfZ : 0);
    }
    this.uniforms.uObstacleCount.value = count;
  }

  setProbeFootprints(probes: ReadonlyArray<WaterProbeFootprint>): void {
    const slots = this.uniforms.uProbes.value;
    const count = Math.min(MAX_WATER_PROBES, probes.length);
    for (let i = 0; i < slots.length; i += 1) {
      const pr = i < count ? probes[i] : null;
      slots[i].set(
        pr ? pr.x : 1e6,
        pr ? pr.z : 1e6,
        pr ? Math.max(0.005, pr.radius ?? 0.015) : 0,
        pr && pr.active !== false ? 1 : 0,
      );
    }
    this.uniforms.uProbeCount.value = count;
  }

  setWavemaker(config: WavemakerWaterConfig): void {
    this.uniforms.uWavemaker.value.set(
      config.x,
      Math.max(0.1, config.halfSpanZ ?? 10),
      config.active ? 1 : 0,
      config.displacementM ?? 0,
    );
  }

  setClippingPlanes(planes: ReadonlyArray<THREE.Plane>): void {
    const slots = this.uniforms.uClipPlanes.value;
    const count = Math.min(MAX_WATER_CLIP_PLANES, planes.length);
    for (let i = 0; i < slots.length; i += 1) {
      if (i < count) {
        const p = planes[i];
        slots[i].set(p.normal.x, p.normal.y, p.normal.z, p.constant);
      } else {
        slots[i].set(0, 0, 0, 1);
      }
    }
    this.uniforms.uClipPlaneCount.value = count;
  }

  prepareReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.reflectionTarget || !(camera instanceof THREE.PerspectiveCamera)) return;

    this.mesh.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    this.reflectorWorldPosition.setFromMatrixPosition(this.mesh.matrixWorld);
    this.cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);

    this.view.subVectors(this.reflectorWorldPosition, this.cameraWorldPosition);
    if (this.view.dot(this.normal) > 0) return;
    this.view.reflect(this.normal).negate().add(this.reflectorWorldPosition);

    this.rotationMatrix.extractRotation(camera.matrixWorld);
    this.lookAtPosition.set(0, 0, -1).applyMatrix4(this.rotationMatrix).add(this.cameraWorldPosition);
    this.target
      .subVectors(this.reflectorWorldPosition, this.lookAtPosition)
      .reflect(this.normal)
      .negate()
      .add(this.reflectorWorldPosition);

    this.virtualCamera.position.copy(this.view);
    this.virtualCamera.up.set(0, 1, 0).applyMatrix4(this.rotationMatrix).reflect(this.normal);
    this.virtualCamera.lookAt(this.target);
    this.virtualCamera.near = camera.near;
    this.virtualCamera.far = camera.far;
    this.virtualCamera.fov = camera.fov;
    this.virtualCamera.aspect = camera.aspect;
    this.virtualCamera.updateMatrixWorld();
    this.virtualCamera.projectionMatrix.copy(camera.projectionMatrix);
    this.virtualCamera.projectionMatrixInverse.copy(this.virtualCamera.projectionMatrix).invert();

    this.uniforms.uReflectMatrix.value
      .copy(this.bias)
      .multiply(this.virtualCamera.projectionMatrix)
      .multiply(this.virtualCamera.matrixWorldInverse);

    this.reflectorPlane.setFromNormalAndCoplanarPoint(this.normal, this.reflectorWorldPosition);
    this.reflectorPlane.applyMatrix4(this.virtualCamera.matrixWorldInverse);
    this.clipPlane.set(
      this.reflectorPlane.normal.x,
      this.reflectorPlane.normal.y,
      this.reflectorPlane.normal.z,
      this.reflectorPlane.constant,
    );

    const projection = this.virtualCamera.projectionMatrix;
    this.q.x = (Math.sign(this.clipPlane.x) + projection.elements[8]) / projection.elements[0];
    this.q.y = (Math.sign(this.clipPlane.y) + projection.elements[9]) / projection.elements[5];
    this.q.z = -1;
    this.q.w = (1 + projection.elements[10]) / projection.elements[14];
    this.clipPlane.multiplyScalar(2 / this.clipPlane.dot(this.q));
    projection.elements[2] = this.clipPlane.x;
    projection.elements[6] = this.clipPlane.y;
    projection.elements[10] = this.clipPlane.z + 1 - 0.003;
    projection.elements[14] = this.clipPlane.w;
    this.virtualCamera.projectionMatrixInverse.copy(projection).invert();

    const previousTarget = renderer.getRenderTarget();
    const previousXr = renderer.xr.enabled;
    const previousShadowAuto = renderer.shadowMap.autoUpdate;
    this.mesh.visible = false;
    try {
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this.reflectionTarget);
      renderer.clear();
      renderer.render(scene, this.virtualCamera);
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.xr.enabled = previousXr;
      renderer.shadowMap.autoUpdate = previousShadowAuto;
      this.mesh.visible = true;
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.dummyTexture.dispose();
    for (const face of this.fallbackCubeFaces) {
      face.dispose();
    }
    this.fallbackCubeTexture.dispose();
    this.reflectionTarget?.dispose();
  }
}

export function createBasinWaterEngine(options: BasinWaterEngineOptions): BasinWaterEngine {
  return new BasinWaterEngine(options);
}

function createDummyTexture(): THREE.DataTexture {
  const data = new Uint8Array([24, 92, 114, 255]);
  const texture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createFallbackCubeTexture(): {
  cube: THREE.CubeTexture;
  faces: THREE.DataTexture[];
} {
  const faceRgba = [
    new Uint8Array([175, 200, 214, 255]),
    new Uint8Array([165, 192, 208, 255]),
    new Uint8Array([225, 238, 245, 255]),
    new Uint8Array([92, 114, 125, 255]),
    new Uint8Array([182, 206, 220, 255]),
    new Uint8Array([168, 195, 210, 255]),
  ];
  const faces = faceRgba.map((data) => {
    const dt = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  });
  const cube = new THREE.CubeTexture(faces);
  cube.colorSpace = THREE.SRGBColorSpace;
  cube.minFilter = THREE.LinearFilter;
  cube.magFilter = THREE.LinearFilter;
  cube.generateMipmaps = false;
  cube.needsUpdate = true;
  return { cube, faces };
}
