import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  MAX_WATER_CLIP_PLANES,
  MAX_WATER_OBSTACLES,
  MAX_WATER_PROBES,
  createPremiumWaterUniforms,
  premiumWaterFragmentShader,
  premiumWaterVertexShader,
} from "./waterShader";
import {
  MAX_WAVE_COMPONENTS,
  WATER_GRAVITY,
  buildJonswapWaveComponents,
  computeReconstitutedHm0,
  evaluateBasinElevation,
  evaluateClapotisPartielOblique,
  evaluateTemporalEnvelope,
  evaluateWorldWaveKinematics,
  solveDispersionWaveNumber,
} from "./waveKinematics";
import { BasinWaterEngine } from "./BasinWaterEngine";

describe("premiumWaterShader — invariants de compilation", () => {
  const shaders = {
    vertex: premiumWaterVertexShader,
    fragment: premiumWaterFragmentShader,
  } as const;

  it.each(Object.entries(shaders))("%s : aucun backtick (il refermerait le template)", (_name, source) => {
    expect(source.includes("`")).toBe(false);
  });

  it.each(Object.entries(shaders))("%s : aucun #include (texte mort dans un ShaderMaterial)", (_name, source) => {
    expect(source).not.toContain("#include");
  });

  it("ne redéclare pas toneMappingExposure (ERROR: redefinition)", () => {
    expect(premiumWaterFragmentShader).not.toMatch(/uniform\s+float\s+toneMappingExposure/);
  });

  it("appelle linearToOutputTexel une seule fois, en fin de chaîne", () => {
    const occurrences = premiumWaterFragmentShader.match(/linearToOutputTexel\s*\(/g) ?? [];
    expect(occurrences).toHaveLength(1);
    const assignments = premiumWaterFragmentShader.match(/gl_FragColor\s*=[^;]+;/g) ?? [];
    expect(assignments.length).toBeGreaterThan(0);
    expect(assignments[assignments.length - 1]).toContain("linearToOutputTexel");
  });

  it("supporte jusqu'à 64 composantes JONSWAP et les plans de coupe dynamiques", () => {
    expect(premiumWaterVertexShader).toContain("uWaveKinematics[MAX_WAVES]");
    expect(premiumWaterVertexShader).toContain("uWaveParams[MAX_WAVES]");
    expect(premiumWaterVertexShader).toContain("uBasinOrigin");
    expect(premiumWaterFragmentShader).toContain("uClipPlanes[MAX_CLIPS]");
    expect(premiumWaterFragmentShader).toContain("uWavemaker");
    expect(premiumWaterFragmentShader).toContain("uProbes[MAX_PROBES]");
  });
});

describe("createPremiumWaterUniforms — optique claire de laboratoire", () => {
  const uniforms = createPremiumWaterUniforms();
  const luminance = (c: { r: number; g: number; b: number }) =>
    0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

  it("utilise une palette cyan-sarcelle Beer-Lambert non doublement convertie", () => {
    const midLum = luminance(uniforms.uMidColor.value);
    const surfaceLum = luminance(uniforms.uSurfaceColor.value);
    const deepLum = luminance(uniforms.uDeepColor.value);
    expect(deepLum).toBeGreaterThan(0.03);
    expect(midLum).toBeGreaterThan(deepLum);
    expect(surfaceLum).toBeGreaterThan(midLum);
    // Remains darker than concrete quay (~0.30 linear) so structures stand out cleanly
    expect(midLum).toBeLessThan(0.25);
    expect(surfaceLum).toBeLessThan(0.28);
  });

  it("expose les emplacements d'occlusion, sondes, houle et coupe initialisés", () => {
    expect(uniforms.uObstacles.value).toHaveLength(MAX_WATER_OBSTACLES);
    expect(uniforms.uObstacleCount.value).toBe(0);
    expect(uniforms.uProbes.value).toHaveLength(MAX_WATER_PROBES);
    expect(uniforms.uProbeCount.value).toBe(0);
    expect(uniforms.uWaveKinematics.value).toHaveLength(MAX_WAVE_COMPONENTS);
    expect(uniforms.uWaveParams.value).toHaveLength(MAX_WAVE_COMPONENTS);
    expect(uniforms.uWaveCount.value).toBe(0);
    expect(uniforms.uClipPlanes.value).toHaveLength(MAX_WATER_CLIP_PLANES);
    expect(uniforms.uClipPlaneCount.value).toBe(0);
    expect(uniforms.uWavemaker.value.z).toBe(0);
  });
});

describe("waveKinematics & BasinWaterEngine — synchronisation CPU/GPU", () => {
  it("résout la dispersion complète omega^2 = g * k * tanh(k * d)", () => {
    const depth = 1.0;
    const tpModel = 14.2 / Math.sqrt(60); // 1.833 s (Djen Djen 1:60)
    const omega = (2 * Math.PI) / tpModel;
    const k = solveDispersionWaveNumber(omega, depth)!;
    expect(k).toBeDefined();
    const residual = Math.abs(omega * omega - WATER_GRAVITY * k * Math.tanh(k * depth));
    expect(residual).toBeLessThan(1e-10);
  });

  it("génère un spectre JONSWAP déterministe avec Hm0 cohérent jusqu'à 64 composantes", () => {
    const compsA = buildJonswapWaveComponents({
      hsM: 9.6,
      tpS: 14.2,
      scaleDenominator: 60,
      waterDepthM: 1.0,
      componentCount: 48,
    });
    const compsB = buildJonswapWaveComponents({
      hsM: 9.6,
      tpS: 14.2,
      scaleDenominator: 60,
      waterDepthM: 1.0,
      componentCount: 48,
    });
    expect(compsA).toHaveLength(48);
    expect(compsA).toEqual(compsB);

    const hm0Rec = computeReconstitutedHm0(compsA);
    const expectedModelHm0 = 9.6 / 60; // 0.160 m
    expect(Math.abs(hm0Rec - expectedModelHm0) / expectedModelHm0).toBeLessThan(0.05);
  });

  it("reproduit exactement les nœuds fixes et ventres 2a du clapotis (Kr = 1)", () => {
    const L = 10.0;
    const depth = 1.0;
    const omega = (2 * Math.PI) / 1.833;
    const k = solveDispersionWaveNumber(omega, depth)!;
    const amp = 0.025;
    const mono = [{ amplitude: amp, k, omega, theta: 0, phase: 0, cx: 1, cy: 0 }];

    let maxEnv = 0;
    let minEnv = Infinity;
    for (let i = 1; i < 400; i += 1) {
      const x = (L * i) / 400;
      const env = evaluateTemporalEnvelope(mono, x, 0, L, 1.0);
      maxEnv = Math.max(maxEnv, env);
      minEnv = Math.min(minEnv, env);
    }
    expect(maxEnv).toBeCloseTo(2 * amp, 3);
    expect(minEnv).toBeLessThan(0.02 * amp);

    // At the wall x = L, envelope equals 2a and instantaneous peak occurs at t = (k * L) / omega
    expect(evaluateTemporalEnvelope(mono, L, 0, L, 1.0)).toBeCloseTo(2 * amp, 6);
    const tWallPeak = (k * L) / omega;
    expect(evaluateBasinElevation(mono, L, 0, tWallPeak, L, 1.0)).toBeCloseTo(2 * amp, 6);

    // At a quarter-wavelength node from the wall x_node = L - pi / (2 * k), eta stays ~0 for all t
    const xNode = L - Math.PI / (2 * k);
    for (const t of [0, 0.37, 0.91, 1.43]) {
      expect(Math.abs(evaluateBasinElevation(mono, xNode, 0, t, L, 1.0))).toBeLessThan(1e-9);
    }
  });

  it("synchronise les uniforms GPU et l'évaluation CPU aux sondes dans BasinWaterEngine", () => {
    const engine = new BasinWaterEngine({
      lengthM: 36.3,
      widthM: 26.0,
      floorY: -1.0,
      waterLevelY: 0.0,
      originX: -18.15,
      originZ: 0,
      quality: "high",
    });

    const comps = engine.setJonswapSeaState({
      hsM: 9.6,
      tpS: 14.2,
      scaleDenominator: 60,
      waterDepthM: 1.0,
      componentCount: 32,
      parois: "Reflechissantes",
      kr: 0.85,
    });
    expect(comps).toHaveLength(32);
    expect(engine.uniforms.uWaveCount.value).toBe(32);
    expect(engine.uniforms.uBasinOrigin.value.w).toBeCloseTo(0.85, 6);
    expect(engine.uniforms.uWaveKinematics.value[0].x).toBeCloseTo(comps[0].amplitude, 8);
    expect(engine.uniforms.uWaveKinematics.value[0].w).toBeCloseTo(comps[0].omega, 8);
    expect(engine.uniforms.uWaveParams.value[0].x).toBeCloseTo(comps[0].phase, 8);

    engine.setTime(1.25);
    const worldX = -2.0; // xb = 16.15 m
    const worldZ = 0.0;
    const kin = engine.evaluateKinematics(worldX, worldZ);
    const direct = evaluateBasinElevation(comps, worldX - -18.15, 0, 1.25, 36.3, 0.85);
    expect(kin.eta).toBeCloseTo(direct, 10);
    expect(Math.hypot(...kin.normal)).toBeCloseTo(1.0, 8);

    engine.setContactFootprints([{ x: 0, z: 0, halfX: 2, halfZ: 0.4 }]);
    expect(engine.uniforms.uObstacleCount.value).toBe(1);
    engine.setProbeFootprints([{ x: -1, z: 0, radius: 0.02 }]);
    expect(engine.uniforms.uProbeCount.value).toBe(1);
    engine.setClippingPlanes([new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)]);
    expect(engine.uniforms.uClipPlaneCount.value).toBe(1);

    // Fallback 6-face CubeTexture prevents unbound samplerCube warnings when envMap is omitted
    expect(engine.uniforms.uHasEnvMap.value).toBe(0);
    expect(engine.uniforms.uEnvMap.value).toBeInstanceOf(THREE.CubeTexture);
    expect(engine.uniforms.uEnvMap.value?.images).toHaveLength(6);

    const customCube = new THREE.CubeTexture();
    engine.setEnvMap(customCube, 1.2);
    expect(engine.uniforms.uHasEnvMap.value).toBe(1);
    expect(engine.uniforms.uEnvMap.value).toBe(customCube);
    engine.setEnvMap(null);
    expect(engine.uniforms.uHasEnvMap.value).toBe(0);
    expect(engine.uniforms.uEnvMap.value).toBeInstanceOf(THREE.CubeTexture);

    engine.dispose();
  });

  it("enforces oblique partial clapotis (ux, uy, eta) and +-beta lateral mirror symmetry", () => {
    const betaDeg = 27.5;
    const base = {
      waveHeightM: 0.14,
      periodS: 1.85,
      waterDepthM: 1.0,
      basinLengthM: 20.0,
      kr: 0.999999,
      reflectionPhaseRad: 0,
    };

    // At reflecting wall x = L with kr -> 1: |ux| -> 0 while longitudinal orbital velocity uy persists
    const atWall = evaluateClapotisPartielOblique(
      { ...base, waveAngleDeg: betaDeg },
      20.0,
      1.8,
      0.2,
      -1.0,
    );
    expect(Math.abs(atWall.ux)).toBeLessThan(1e-5);
    expect(Math.abs(atWall.uy)).toBeGreaterThan(0.05);

    // AG-02 symmetry check under beta <-> -beta and y <-> -y
    const posBeta = evaluateClapotisPartielOblique(
      { ...base, kr: 0.65, waveAngleDeg: betaDeg },
      14.2,
      2.75,
      0.73,
      -0.4,
    );
    const negBeta = evaluateClapotisPartielOblique(
      { ...base, kr: 0.65, waveAngleDeg: -betaDeg },
      14.2,
      -2.75,
      0.73,
      -0.4,
    );
    expect(negBeta.eta).toBeCloseTo(posBeta.eta, 12);
    expect(negBeta.ux).toBeCloseTo(posBeta.ux, 12);
    expect(negBeta.uy).toBeCloseTo(-posBeta.uy, 12);
    expect(negBeta.envelopeAmplitudeM).toBeCloseTo(posBeta.envelopeAmplitudeM, 12);

    // BasinWaterEngine angle rotation & reflection phase delta_R parity with CPU solver
    const engine = new BasinWaterEngine({
      lengthM: 20,
      widthM: 16,
      floorY: -1,
      waterDepthM: 1,
      originX: -10,
      quality: "field",
    });
    engine.setJonswapSeaState({
      hsM: 6,
      tpS: 10,
      scaleDenominator: 50,
      waterDepthM: 1,
      waveAngleDeg: 32,
      kr: 0.7,
      parois: "Reflechissantes",
      reflectionPhaseRad: 0.5,
      componentCount: 12,
    });
    expect(engine.getWaveAngleDeg()).toBeCloseTo(32, 6);
    expect(engine.uniforms.uReflectionPhase.value).toBeCloseTo(0.5, 8);
    const kyPos = engine.uniforms.uWaveKinematics.value[0].z;
    const kxPos = engine.uniforms.uWaveKinematics.value[0].y;
    engine.setWaveAngleDeg(-32);
    expect(engine.getWaveAngleDeg()).toBeCloseTo(-32, 6);
    expect(engine.uniforms.uWaveKinematics.value[0].y).toBeCloseTo(kxPos, 8);
    expect(engine.uniforms.uWaveKinematics.value[0].z).toBeCloseTo(-kyPos, 8);

    const directCheck = evaluateWorldWaveKinematics(
      engine.getComponents(),
      engine.getDomain(),
      2.5,
      -1.7,
      0.9,
      -0.5,
    );
    const engKin = engine.evaluateKinematics(2.5, -1.7, 0.9, -0.5);
    expect(engKin.ux).toBeCloseTo(directCheck.ux, 10);
    expect(engKin.uy).toBeCloseTo(directCheck.uy, 10);

    engine.dispose();
  });
});
