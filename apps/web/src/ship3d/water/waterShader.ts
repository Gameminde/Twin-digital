import * as THREE from "three";
import { MAX_WAVE_COMPONENTS } from "./waveKinematics";

export const MAX_WATER_OBSTACLES = 8;
export const MAX_WATER_PROBES = 24;
export const MAX_WATER_CLIP_PLANES = 2;
export const NLSW_PROFILE_SAMPLES = 64;

export interface PremiumWaterUniforms {
  uTime: THREE.IUniform<number>;
  uEnvMap: THREE.IUniform<THREE.CubeTexture | null>;
  uHasEnvMap: THREE.IUniform<number>;
  uReflectionMap: THREE.IUniform<THREE.Texture | null>;
  uReflectMatrix: THREE.IUniform<THREE.Matrix4>;
  uUsePlanar: THREE.IUniform<number>;
  uDeepColor: THREE.IUniform<THREE.Color>;
  uMidColor: THREE.IUniform<THREE.Color>;
  uSurfaceColor: THREE.IUniform<THREE.Color>;
  uHighlightColor: THREE.IUniform<THREE.Color>;
  uFloorColor: THREE.IUniform<THREE.Color>;
  uFloorY: THREE.IUniform<number>;
  uAbsorption: THREE.IUniform<number>;
  uNormalStrength: THREE.IUniform<number>;
  uDisplace: THREE.IUniform<number>;
  uKeyDirection: THREE.IUniform<THREE.Vector3>;
  uKeyColor: THREE.IUniform<THREE.Color>;
  uEnvIntensity: THREE.IUniform<number>;
  uRoughness: THREE.IUniform<number>;
  /** Rectangular submerged contact footprints: (cx, cz, halfX, halfZ). */
  uObstacles: THREE.IUniform<THREE.Vector4[]>;
  uObstacleCount: THREE.IUniform<number>;
  /** Cylindrical wave probe footprints: (wx, wz, radius, active). */
  uProbes: THREE.IUniform<THREE.Vector4[]>;
  uProbeCount: THREE.IUniform<number>;
  /** Wavemaker paddle meniscus: (worldX, halfSpanZ, active, displacementM). */
  uWavemaker: THREE.IUniform<THREE.Vector4>;
  /** Spectral wave kinematics (amplitude, kx, ky, omega), up to 64 components. */
  uWaveKinematics: THREE.IUniform<THREE.Vector4[]>;
  /** Spectral wave parameters (phase, k, 0, 0), up to 64 components. */
  uWaveParams: THREE.IUniform<THREE.Vector4[]>;
  uWaveCount: THREE.IUniform<number>;
  /** Basin coordinate frame: (originX, originZ, basinLengthM, kr). */
  uBasinOrigin: THREE.IUniform<THREE.Vector4>;
  /** Reflection phase lag delta_R at reflecting structure face (radians). */
  uReflectionPhase: THREE.IUniform<number>;
  /** Dynamic section clipping planes (normal.x, normal.y, normal.z, constant). */
  uClipPlanes: THREE.IUniform<THREE.Vector4[]>;
  uClipPlaneCount: THREE.IUniform<number>;
  uCausticsIntensity: THREE.IUniform<number>;
  uFoamIntensity: THREE.IUniform<number>;
  /** Physical emergent structure barrier: (barrierBasinX, transmissionKt, halfSpanZ, active). */
  uStructureBarrier: THREE.IUniform<THREE.Vector4>;
  /** 1D NLSW finite-volume free-surface profile samples (model metres relative to SWL). */
  uNlswSamples: THREE.IUniform<number[]>;
  /** NLSW domain mapping in basin X: (xStartBasinM, xEndBasinM, xFrontRunupBasinM, active). */
  uNlswDomain: THREE.IUniform<THREE.Vector4>;
}

/**
 * Hydraulic-laboratory water palette in working linear space.
 *
 * `THREE.Color(hexString)` already converts sRGB -> linear via Three.js color
 * management; calling `.convertSRGBToLinear()` afterwards would double-convert
 * and darken the basin water by an order of magnitude.
 *
 * Palette chosen per Section 3.B: shallow clear cyan-teal (`#2c8da3`) tapering
 * to deeper hydraulic cyan (`#0d4f63`) so the graduated concrete floor and
 * submerged dike/hull geometry remain legible beneath the free surface while
 * preserving crisp subject contrast against concrete (`~0.30` linear luminance).
 */
const EAU_DEEP = "#0d4f63";
const EAU_MID = "#156a7e";
const EAU_SURFACE = "#2c8da3";
const EAU_HIGHLIGHT = "#c6edf7";
const EAU_FLOOR = "#4a6570";

function makeVec4Array(count: number, x = 0, y = 0, z = 0, w = 0): THREE.Vector4[] {
  const arr: THREE.Vector4[] = [];
  for (let i = 0; i < count; i += 1) {
    arr.push(new THREE.Vector4(x, y, z, w));
  }
  return arr;
}

export function createPremiumWaterUniforms(): PremiumWaterUniforms {
  return {
    uTime: { value: 0 },
    uEnvMap: { value: null },
    uHasEnvMap: { value: 0 },
    uReflectionMap: { value: null },
    uReflectMatrix: { value: new THREE.Matrix4() },
    uUsePlanar: { value: 0 },
    uDeepColor: { value: new THREE.Color(EAU_DEEP) },
    uMidColor: { value: new THREE.Color(EAU_MID) },
    uSurfaceColor: { value: new THREE.Color(EAU_SURFACE) },
    uHighlightColor: { value: new THREE.Color(EAU_HIGHLIGHT) },
    uFloorColor: { value: new THREE.Color(EAU_FLOOR) },
    uFloorY: { value: -1.0 },
    uAbsorption: { value: 0.58 },
    uNormalStrength: { value: 0.14 },
    uDisplace: { value: 0.0012 },
    uKeyDirection: { value: new THREE.Vector3(0.48, 0.78, 0.42).normalize() },
    uKeyColor: { value: new THREE.Color("#f3f8fb") },
    uEnvIntensity: { value: 1.05 },
    uRoughness: { value: 0.045 },
    uObstacles: { value: makeVec4Array(MAX_WATER_OBSTACLES, 1e6, 1e6, 0, 0) },
    uObstacleCount: { value: 0 },
    uProbes: { value: makeVec4Array(MAX_WATER_PROBES, 1e6, 1e6, 0, 0) },
    uProbeCount: { value: 0 },
    uWavemaker: { value: new THREE.Vector4(-1e6, 1.0, 0.0, 0.0) },
    uWaveKinematics: { value: makeVec4Array(MAX_WAVE_COMPONENTS, 0, 0, 0, 0) },
    uWaveParams: { value: makeVec4Array(MAX_WAVE_COMPONENTS, 0, 0, 0, 0) },
    uWaveCount: { value: 0 },
    uBasinOrigin: { value: new THREE.Vector4(-2.0, 0.0, 4.0, 0.0) },
    uReflectionPhase: { value: 0 },
    uClipPlanes: { value: makeVec4Array(MAX_WATER_CLIP_PLANES, 0, 0, 0, 1) },
    uClipPlaneCount: { value: 0 },
    uCausticsIntensity: { value: 0.48 },
    uFoamIntensity: { value: 0.85 },
    uStructureBarrier: { value: new THREE.Vector4(1e6, 0.0, 1e6, 0.0) },
    uNlswSamples: { value: new Array<number>(NLSW_PROFILE_SAMPLES).fill(0) },
    uNlswDomain: { value: new THREE.Vector4(0.0, 1.0, 1.0, 0.0) },
  };
}

export const premiumWaterVertexShader = /* glsl */ `
  #define MAX_WAVES 64

  uniform float uTime;
  uniform float uDisplace;
  uniform vec4 uWaveKinematics[MAX_WAVES];
  uniform vec4 uWaveParams[MAX_WAVES];
  uniform int uWaveCount;
  uniform vec4 uBasinOrigin;
  uniform float uReflectionPhase;
  uniform vec4 uStructureBarrier;
  uniform float uNlswSamples[64];
  uniform vec4 uNlswDomain;

  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vWaveElevation;
  varying float vWaveSlope;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    float xb = world.x - uBasinOrigin.x;
    float yb = world.z - uBasinOrigin.y;
    float basinLength = uBasinOrigin.z;
    float kr = clamp(uBasinOrigin.w, 0.0, 1.0);

    float eta = 0.0;
    float dEtaDx = 0.0;
    float dEtaDz = 0.0;

    if (uNlswDomain.w > 0.5) {
      float span = max(0.05, uNlswDomain.y - uNlswDomain.x);
      float uNorm = clamp((xb - uNlswDomain.x) / span, 0.0, 1.0);
      float fIdx = uNorm * 63.0;
      int i0 = int(floor(fIdx));
      int i1 = min(63, i0 + 1);
      float frac = fract(fIdx);
      float eta0 = uNlswSamples[i0];
      float eta1 = uNlswSamples[i1];
      eta = mix(eta0, eta1, frac);
      float dxSample = span / 63.0;
      dEtaDx = (eta1 - eta0) / max(0.01, dxSample);
      dEtaDz = 0.0;
      if (xb > uNlswDomain.z) {
        float dampPastFront = 1.0 - smoothstep(uNlswDomain.z, uNlswDomain.z + 0.18, xb);
        eta *= dampPastFront;
        dEtaDx *= dampPastFront;
      }
      world.y += eta;
      vWorldNormal = normalize(vec3(-dEtaDx, 1.0, -dEtaDz));
    } else if (uWaveCount > 0) {
      for (int i = 0; i < MAX_WAVES; i++) {
        if (i >= uWaveCount) break;
        vec4 kin = uWaveKinematics[i];
        float amp = kin.x;
        float kx = kin.y;
        float ky = kin.z;
        float omega = kin.w;
        float phase = uWaveParams[i].x;

        float argInc = kx * xb + ky * yb - omega * uTime + phase;
        eta += amp * cos(argInc);
        float sInc = sin(argInc);
        dEtaDx -= amp * kx * sInc;
        dEtaDz -= amp * ky * sInc;

        if (kr > 0.0) {
          float argRef = -kx * xb + ky * yb + 2.0 * kx * basinLength + uReflectionPhase - omega * uTime + phase;
          float aRef = amp * kr;
          eta += aRef * cos(argRef);
          float sRef = sin(argRef);
          dEtaDx += aRef * kx * sRef;
          dEtaDz -= aRef * ky * sRef;
        }
      }
      if (uStructureBarrier.w > 0.5 && abs(yb) <= uStructureBarrier.z) {
        float behind = smoothstep(uStructureBarrier.x - 0.15, uStructureBarrier.x + 0.35, xb);
        float atten = mix(1.0, clamp(uStructureBarrier.y, 0.0, 1.0), behind);
        eta *= atten;
        dEtaDx *= atten;
        dEtaDz *= atten;
      }
      world.y += eta;
      vWorldNormal = normalize(vec3(-dEtaDx, 1.0, -dEtaDz));
    } else {
      float calmRipple =
        (valueNoise(world.xz * 0.75 + vec2(uTime * 0.045, uTime * 0.022)) - 0.5) * 0.60 +
        (valueNoise(world.xz * 2.10 + vec2(-uTime * 0.055, uTime * 0.036)) - 0.5) * 0.30 +
        sin(dot(world.xz, normalize(vec2(0.92, 0.38))) * 3.8 + uTime * 0.65) * 0.08;
      eta = calmRipple * uDisplace;
      world.y += eta;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
    }

    vWaveElevation = eta;
    vWaveSlope = length(vec2(dEtaDx, dEtaDz));
    vWorldPosition = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/**
 * Note on `toneMappingExposure` and `linearToOutputTexel`:
 * `WebGLRenderer` injects `uniform float toneMappingExposure` and the output
 * colorspace conversion helper `linearToOutputTexel` into every ShaderMaterial
 * automatically. Never redeclare `toneMappingExposure` or use dead `#include`
 * directives here (verified in `waterShader.test.ts`).
 */
export const premiumWaterFragmentShader = /* glsl */ `
  #define MAX_OBSTACLES 8
  #define MAX_PROBES 24
  #define MAX_CLIPS 2

  uniform float uTime;
  uniform samplerCube uEnvMap;
  uniform float uHasEnvMap;
  uniform sampler2D uReflectionMap;
  uniform mat4 uReflectMatrix;
  uniform float uUsePlanar;
  uniform vec3 uDeepColor;
  uniform vec3 uMidColor;
  uniform vec3 uSurfaceColor;
  uniform vec3 uHighlightColor;
  uniform vec3 uFloorColor;
  uniform float uFloorY;
  uniform float uAbsorption;
  uniform float uNormalStrength;
  uniform vec3 uKeyDirection;
  uniform vec3 uKeyColor;
  uniform float uEnvIntensity;
  uniform float uRoughness;
  uniform vec4 uObstacles[MAX_OBSTACLES];
  uniform float uObstacleCount;
  uniform vec4 uProbes[MAX_PROBES];
  uniform float uProbeCount;
  uniform vec4 uWavemaker;
  uniform vec4 uClipPlanes[MAX_CLIPS];
  uniform int uClipPlaneCount;
  uniform float uCausticsIntensity;
  uniform float uFoamIntensity;

  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vWaveElevation;
  varying float vWaveSlope;

  vec3 neutralToneMapping(vec3 color) {
    const float startCompression = 0.8 - 0.04;
    const float desaturation = 0.15;
    float x = min(color.r, min(color.g, color.b));
    float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    color -= offset;
    float peak = max(color.r, max(color.g, color.b));
    if (peak < startCompression) return color;
    float d = 1.0 - startCompression;
    float newPeak = 1.0 - d * d / (peak + d);
    color *= newPeak / peak;
    float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
    return mix(color, vec3(newPeak), g);
  }

  vec3 sRGBTransferOETF(vec3 value) {
    return mix(
      pow(value, vec3(0.41666)) * 1.055 - vec3(0.055),
      value * 12.92,
      vec3(lessThanEqual(value, vec3(0.0031308)))
    );
  }

  vec2 hash22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(dot(hash22(i), f), dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
      mix(dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float capillaryField(vec2 p, float t) {
    float a = noise2(p * 1.15 + vec2(t * 0.045, t * 0.018));
    float b = noise2(p * 3.40 + vec2(-t * 0.068, t * 0.052));
    float c = noise2(p * 9.50 + vec2(t * 0.145, -t * 0.095));
    float d = noise2(p * 22.0 + vec2(-t * 0.210, t * 0.170));
    return a * 0.44 + b * 0.30 + c * 0.17 + d * 0.09;
  }

  vec3 capillaryNormal(vec2 p, float t) {
    float e = 0.035;
    float hL = capillaryField(p - vec2(e, 0.0), t);
    float hR = capillaryField(p + vec2(e, 0.0), t);
    float hD = capillaryField(p - vec2(0.0, e), t);
    float hU = capillaryField(p + vec2(0.0, e), t);
    return normalize(vec3((hL - hR) * uNormalStrength, e * 2.0, (hD - hU) * uNormalStrength));
  }

  float causticPattern(vec2 p, float t) {
    vec2 q = p * 2.1;
    float n1 = noise2(q + vec2(t * 0.22, -t * 0.14));
    float n2 = noise2(q * 1.75 - vec2(t * 0.18, t * 0.27) + n1 * 0.65);
    float ridge = 1.0 - abs(n2);
    return pow(clamp(ridge, 0.0, 1.0), 4.0);
  }

  float fresnelSchlick(float cosTheta, float f0) {
    return f0 + (1.0 - f0) * pow(1.0 - clamp(cosTheta, 0.0, 1.0), 5.0);
  }

  vec3 specularGGX(vec3 N, vec3 V, vec3 L, vec3 lightColor, float roughness) {
    vec3 H = normalize(V + L);
    float NoH = max(dot(N, H), 0.0);
    float NoL = max(dot(N, L), 0.0);
    float a = max(roughness * roughness, 0.0025);
    float a2 = a * a;
    float denom = NoH * NoH * (a2 - 1.0) + 1.0;
    float D = a2 / max(3.14159265 * denom * denom, 0.0001);
    float F = fresnelSchlick(max(dot(H, V), 0.0), 0.02037);
    return lightColor * D * F * NoL;
  }

  void main() {
    for (int c = 0; c < MAX_CLIPS; c++) {
      if (c >= uClipPlaneCount) break;
      if (dot(vWorldPosition, uClipPlanes[c].xyz) + uClipPlanes[c].w < 0.0) {
        discard;
      }
    }

    vec3 V = normalize(cameraPosition - vWorldPosition);
    vec3 waveN = normalize(vWorldNormal);
    vec3 capN = capillaryNormal(vWorldPosition.xz, uTime);
    // Combine exact analytical JONSWAP surface slope with fine capillary normals.
    vec3 N = normalize(vec3(waveN.x + capN.x * 0.42, waveN.y, waveN.z + capN.z * 0.42));
    if (dot(N, V) < 0.0) N = -N;

    float NoV = max(dot(N, V), 0.0);
    float fresnel = fresnelSchlick(NoV, 0.02037);
    vec3 R = reflect(-V, N);
    vec3 fallbackSky = mix(
      vec3(0.32, 0.42, 0.48),
      vec3(0.84, 0.91, 0.96),
      smoothstep(-0.08, 0.68, R.y)
    );
    vec3 envSample = (uHasEnvMap > 0.5)
      ? textureCube(uEnvMap, vec3(-R.x, R.y, R.z)).rgb
      : fallbackSky;
    vec3 env = envSample * uEnvIntensity;

    vec3 reflection = env;
    if (uUsePlanar > 0.5) {
      vec4 reflected = uReflectMatrix * vec4(vWorldPosition, 1.0);
      vec2 uv = reflected.xy / max(reflected.w, 0.0001);
      uv += N.xz * 0.018;
      float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      vec3 planar = texture2D(uReflectionMap, clamp(uv, 0.001, 0.999)).rgb;
      reflection = mix(env, planar, inside * 0.65);
    }

    // Physical Beer-Lambert optical path from surface to graduated basin floor.
    float verticalDepth = max(0.05, vWorldPosition.y - uFloorY);
    vec3 refractedView = normalize(refract(-V, N, 0.75));
    float rayDown = max(-refractedView.y, 0.14);
    float opticalPath = clamp(verticalDepth / rayDown, 0.05, 12.0);
    // Red attenuates rapidly while cyan-teal transmits cleanly to reveal the floor.
    vec3 sigmaRgb = vec3(1.15, 0.34, 0.24) * uAbsorption;
    vec3 transmittance = exp(-sigmaRgb * opticalPath);

    float shallowMix = clamp(exp(-0.55 * verticalDepth) * pow(NoV, 0.65), 0.0, 1.0);
    vec3 body = mix(uDeepColor, uMidColor, pow(NoV, 0.85));
    body = mix(body, uSurfaceColor, shallowMix * 0.68);

    // Subtle refracted floor caustics visible through clear hydraulic water.
    vec3 L = normalize(uKeyDirection);
    vec3 refractedLight = refract(-L, N, 0.75);
    vec2 floorHitXZ = vWorldPosition.xz + refractedLight.xz * (verticalDepth / max(-refractedLight.y, 0.25));
    float caustics = causticPattern(floorHitXZ, uTime) * uCausticsIntensity * pow(NoV, 0.5);
    vec3 underwaterFloor = uFloorColor * (1.0 + caustics * 0.95);
    body = mix(body, underwaterFloor, clamp(transmittance * 0.34, 0.0, 0.45));

    // Contact occlusion + meniscus foam around submerged obstacles (hull, quay, armor).
    float contactShadow = 0.0;
    float meniscusFoam = 0.0;
    float foamGrain = clamp(noise2(vWorldPosition.xz * 18.0 + vec2(uTime * 0.45, -uTime * 0.32)) * 0.5 + 0.5, 0.0, 1.0);

    for (int i = 0; i < MAX_OBSTACLES; i++) {
      vec4 b = (float(i) < uObstacleCount) ? uObstacles[i] : vec4(1e6, 1e6, 0.0, 0.0);
      vec2 d = abs(vWorldPosition.xz - b.xy) - b.zw;
      float outside = length(max(d, vec2(0.0)));
      contactShadow += (1.0 - smoothstep(0.0, 0.14, outside));
      float ring = (1.0 - smoothstep(0.0, 0.055, outside)) * smoothstep(0.0, 0.008, outside + 0.004);
      meniscusFoam += ring * (0.45 + 0.55 * foamGrain);
    }

    // Contact meniscus rings around wave probes S1..S4+.
    for (int p = 0; p < MAX_PROBES; p++) {
      vec4 pr = (float(p) < uProbeCount) ? uProbes[p] : vec4(1e6, 1e6, 0.0, 0.0);
      if (pr.w > 0.5) {
        float dist = length(vWorldPosition.xz - pr.xy) - max(pr.z, 0.005);
        float probeRing = 1.0 - smoothstep(0.0, 0.05, abs(dist));
        float ripple = 0.5 + 0.5 * sin(dist * 95.0 - uTime * 6.0);
        meniscusFoam += probeRing * (0.50 + 0.35 * ripple);
        contactShadow += (1.0 - smoothstep(0.0, 0.04, max(dist, 0.0))) * 0.35;
      }
    }

    // Wavemaker paddle line meniscus and aerated edge.
    if (uWavemaker.z > 0.5 && abs(vWorldPosition.z) <= uWavemaker.y + 0.08) {
      float dxPaddle = abs(vWorldPosition.x - uWavemaker.x);
      float paddleBand = 1.0 - smoothstep(0.0, 0.085, dxPaddle);
      meniscusFoam += paddleBand * (0.45 + 0.55 * foamGrain);
      contactShadow += paddleBand * 0.25;
    }

    // Subtle crest micro-foam on steep wave peaks.
    float crestMask = smoothstep(0.20, 0.48, vWaveSlope) * smoothstep(0.01, 0.07, vWaveElevation);
    float totalFoam = clamp((meniscusFoam + crestMask * foamGrain * 0.45) * uFoamIntensity, 0.0, 0.92);

    body *= 1.0 - clamp(contactShadow, 0.0, 1.0) * 0.26;
    vec3 color = mix(body, reflection, clamp(fresnel * 1.12, 0.03, 0.92));
    color += specularGGX(N, V, L, uKeyColor, uRoughness) * 1.15;
    color += uHighlightColor * pow(1.0 - NoV, 5.5) * 0.08;
    color = mix(color, vec3(0.92, 0.96, 0.98), totalFoam * 0.72);

    // Clear-basin alpha: translucent downward view reveals graduated concrete floor
    // and submerged toe/hull while grazing angles reflect the laboratory hall.
    float pathOpacity = 1.0 - clamp(dot(transmittance, vec3(0.25, 0.42, 0.33)), 0.0, 0.85);
    float alpha = clamp(0.32 + pathOpacity * 0.38 + fresnel * 0.42 + totalFoam * 0.48, 0.34, 0.96);

    vec3 finalColor = neutralToneMapping(color * toneMappingExposure);
    gl_FragColor = linearToOutputTexel(vec4(finalColor, alpha));
  }
`;
