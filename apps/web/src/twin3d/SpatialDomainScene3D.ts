import * as THREE from "three";
import { hasHydroLayer, hydroScale } from "./hydroLayer";
import { buildLNGDeck } from "./lngDeck";
import { couleurRelief, coupeTerrain, trancheRelief } from "./siteRelief";
import type {
  Domain2DBinaryResult,
  FamilleOuvrage2DDto,
  Flatbed20ProbesResponseDto,
} from "@sbg-ops/types";
import { solveAsymmetricCatenary } from "../ship3d/vessel/catenary";
import { createStandaloneTestVessel } from "../ship3d/vessel/createStandaloneTestVessel";
import { disposeSubtree } from "../ship3d/vessel/materials";
import type { TestVesselHandle } from "../ship3d/vessel/vesselTypes";
import { WATER_GRAVITY, solveDispersionWaveNumber } from "../ship3d/water/waveKinematics";
import {
  evaluateBathymetryNatural1_1,
  type SpatialDomainProjectConfig,
  type SpatialOuvrageItem,
  type SpatialSelectedTarget,
  type SpatialWaveGaugeItem,
} from "../spatial/domain2dCatalog";
import { vesselClassSpecs, type BreakwaterArmorKind } from "../spatial/portTwinPhysics";
import {
  cloneCachedQuayModule,
  getScaledArmorUnitGeometry,
  getScaledVoronoiRockGeometry,
  onCadUnitsUpdated,
  preloadCadUnitGeometries,
  type ExemplaryQuayCadKind,
} from "./CadUnitCache";
import { buildCoastalCorridorGeometry } from "./CoastalCorridorBuilder";
import {
  packCurvilinearCorridorArmor,
  type CompactInstanceBucketBuffers,
  type PackedArmorTransferBundle,
} from "./NaturalArmorPacker";
import type { SbgSixDofPose } from "./PortTwinScene3D";
import {
  buildStitchedQuayAprons,
  isQuayStructureFamille,
  resolveQuayFrame2D,
} from "./QuayApronStitcher";

export type StructureGizmoMode =
  | "move"
  | "end_a"
  | "end_b"
  | "width"
  | "vertex"
  | "insert_vertex";

export type SpatialPickHit =
  | {
      readonly kind: "gizmo";
      readonly ouvrageId: string;
      readonly mode: StructureGizmoMode;
      readonly vertexIndex?: number;
      readonly point: THREE.Vector3;
    }
  | { readonly kind: "ouvrage"; readonly ouvrageId: string; readonly point: THREE.Vector3 }
  | { readonly kind: "gauge"; readonly gaugeId: number; readonly point: THREE.Vector3 }
  | { readonly kind: "navire"; readonly point: THREE.Vector3 }
  | { readonly kind: "ocean"; readonly point: THREE.Vector3 };

export type ExtendedSpatialVisualLayerId =
  | SpatialDomainProjectConfig["visualLayer"]
  | "seiche_ondes_longues";

export interface FlatbedBenchmark3DSyncInput {
  readonly active: boolean;
  readonly depthD0M: number;
  readonly hm0M: number;
  readonly tpS: number;
  readonly result: Flatbed20ProbesResponseDto | null;
}

export interface SingularSpatialGaugePair {
  readonly idA: number;
  readonly idB: number;
  readonly labelA: string;
  readonly labelB: string;
  readonly longitudinalSpacingM: number;
  readonly wavelengthM: number;
  readonly sin2Phase: number;
  readonly severity: "critical" | "warning";
}

export interface ArmorReynoldsScaleDiagnostic {
  readonly applicable: boolean;
  readonly scaleDenominator: number;
  readonly hm0ModelM: number | null;
  readonly dn50ModelM: number | null;
  readonly reynoldsArmor: number | null;
  readonly lowScaleWarning: boolean;
}

const NU_FRESH_WATER_M2_S = 1.0e-6;
const HAWSER_TUBE_SEGMENTS = 14;
const HAWSER_RADIAL_SEGMENTS = 5;
const HAWSER_RADIUS_M = 0.14;
const BENCHMARK_TARGET_COL_HEIGHT_M = 14.0;

/**
 * OCIMF MEG4 instant mooring hawser load color thresholds (`Q21`):
 * - `< 50 %` MBL: safety yellow (`0xfbbf24`)
 * - `50–75 %` MBL: OCIMF MEG4 WLL exceedance orange (`0xf97316`)
 * - `> 75 %` MBL: snap-load critical red (`0xef4444`)
 */
export function resolveHawserMeg4ColorHex(tensionMblPct: number): number {
  if (tensionMblPct > 75) return 0xef4444;
  if (tensionMblPct >= 50) return 0xf97316;
  return 0xfbbf24;
}

/**
 * Computes normalized elastomeric buckling-cone fender compression ratio (`[0, 0.58]`)
 * along the inward berth normal when `swayM < 0` or `defenseInstKn > 0` (`PIANC WG211`, `Q21`).
 */
export function computeQuayFenderCompressionRatio(
  swayM: number,
  defenseInstKn: number,
  displacementT: number,
): number {
  const swayComp = swayM < 0 ? Math.min(0.58, -swayM / 1.6) : 0;
  const ratedBatteryKn = Math.max(800, displacementT * 14.5 * 1e-3);
  const forceComp =
    defenseInstKn > 0
      ? Math.min(
          0.58,
          0.45 * Math.tanh(defenseInstKn / ratedBatteryKn) +
            0.13 * Math.min(1.0, defenseInstKn / (ratedBatteryKn * 1.5)),
        )
      : 0;
  return Math.max(swayComp, forceComp);
}

/**
 * Linearly interpolates 8-channel `LEM3` Cummins 6-DOF pose + mooring/fender loads (`Q23`).
 */
export function interpolateLem3Pose6Dof(
  prev: readonly number[] | null | undefined,
  curr: readonly number[] | null | undefined,
  alpha: number,
): [number, number, number, number, number, number, number, number] | null {
  if (!curr || curr.length < 6) return null;
  const t = Math.max(0, Math.min(1, alpha));
  const out: [number, number, number, number, number, number, number, number] = [
    curr[0],
    curr[1],
    curr[2],
    curr[3],
    curr[4],
    curr[5],
    curr.length >= 7 ? curr[6] : 0,
    curr.length >= 8 ? curr[7] : 0,
  ];
  if (!prev || prev.length < 6) return out;
  for (let k = 0; k < 8; k += 1) {
    const a = k < prev.length && Number.isFinite(prev[k]) ? prev[k] : out[k];
    const b = k < curr.length && Number.isFinite(curr[k]) ? curr[k] : a;
    out[k] = a + (b - a) * t;
  }
  return out;
}

/**
 * Detects any pair of free 3D spatial wave gauges whose longitudinal spacing along the
 * incident wave propagation axis hits the Goda & Suzuki / Mansard & Funke half-wavelength
 * singularity `sin^2(k_x * dx) < 0.08` (`Q12`).
 */
export function detectSingularSpatialGaugePairs(
  project: SpatialDomainProjectConfig,
  gauges: readonly SpatialWaveGaugeItem[],
  constantDepthOverrideM?: number | null,
): {
  readonly singularGaugeIds: ReadonlySet<number>;
  readonly severityByGaugeId: ReadonlyMap<number, "critical" | "warning">;
  readonly pairs: readonly SingularSpatialGaugePair[];
} {
  const singularGaugeIds = new Set<number>();
  const severityByGaugeId = new Map<number, "critical" | "warning">();
  const pairs: SingularSpatialGaugePair[] = [];
  if (gauges.length < 2 || !(project.tpS > 0 && Number.isFinite(project.tpS))) {
    return { singularGaugeIds, severityByGaugeId, pairs };
  }

  const omega = (2 * Math.PI) / Math.max(1.5, project.tpS);
  const dirRad = (project.dirHouleDeg * Math.PI) / 180;
  const propX = Math.sin(dirRad);
  const propZ = Math.cos(dirRad);

  for (let i = 0; i < gauges.length; i += 1) {
    const gA = gauges[i];
    const dA =
      typeof constantDepthOverrideM === "number" && constantDepthOverrideM > 0
        ? constantDepthOverrideM
        : Math.max(0.4, project.niveauEauZhM - evaluateBathymetryNatural1_1(project, gA.xM, gA.zM));
    for (let j = i + 1; j < gauges.length; j += 1) {
      const gB = gauges[j];
      const dB =
        typeof constantDepthOverrideM === "number" && constantDepthOverrideM > 0
          ? constantDepthOverrideM
          : Math.max(
              0.4,
              project.niveauEauZhM - evaluateBathymetryNatural1_1(project, gB.xM, gB.zM),
            );
      const meanDepth = Math.max(0.4, 0.5 * (dA + dB));
      const kSolved = solveDispersionWaveNumber(omega, meanDepth);
      const k =
        typeof kSolved === "number" && Number.isFinite(kSolved) && kSolved > 0
          ? kSolved
          : omega / Math.sqrt(WATER_GRAVITY * meanDepth);
      const wavelengthM = (2 * Math.PI) / Math.max(1e-6, k);
      const dxLong = Math.abs((gB.xM - gA.xM) * propX + (gB.zM - gA.zM) * propZ);
      const sinVal = Math.sin(k * dxLong);
      const sin2Phase = sinVal * sinVal;

      if (sin2Phase < 0.08) {
        const severity: "critical" | "warning" = sin2Phase < 0.02 ? "critical" : "warning";
        singularGaugeIds.add(gA.id);
        singularGaugeIds.add(gB.id);
        if (severity === "critical" || !severityByGaugeId.has(gA.id)) {
          severityByGaugeId.set(gA.id, severity);
        }
        if (severity === "critical" || !severityByGaugeId.has(gB.id)) {
          severityByGaugeId.set(gB.id, severity);
        }
        pairs.push({
          idA: gA.id,
          idB: gB.id,
          labelA: gA.label,
          labelB: gB.label,
          longitudinalSpacingM: dxLong,
          wavelengthM,
          sin2Phase,
          severity,
        });
      }
    }
  }

  return { singularGaugeIds, severityByGaugeId, pairs };
}

/**
 * Evaluates armor layer viscous scale indicator `Re_a = sqrt(g * Hm0_m) * Dn50_m / nu`
 * per CIRIA C683 / Rock Manual (`AG-06`, `Q22`), preserving `null` on missing inputs (`AG-04`).
 */
export function computeArmorReynoldsScaleDiagnostic(params: {
  readonly scaleDenominator: number;
  readonly hm0ProtoM: number | null;
  readonly dn50ProtoM: number | null;
  readonly froudeReynoldsOverride?: number | null;
}): ArmorReynoldsScaleDiagnostic {
  const scale = params.scaleDenominator;
  if (!(Number.isFinite(scale) && scale > 1.0)) {
    return {
      applicable: false,
      scaleDenominator: scale,
      hm0ModelM: null,
      dn50ModelM: null,
      reynoldsArmor: null,
      lowScaleWarning: false,
    };
  }
  if (
    typeof params.froudeReynoldsOverride === "number" &&
    Number.isFinite(params.froudeReynoldsOverride) &&
    params.froudeReynoldsOverride > 0
  ) {
    const hm0Mod =
      params.hm0ProtoM !== null && Number.isFinite(params.hm0ProtoM) && params.hm0ProtoM > 0
        ? params.hm0ProtoM / scale
        : null;
    const dnMod =
      params.dn50ProtoM !== null && Number.isFinite(params.dn50ProtoM) && params.dn50ProtoM > 0
        ? params.dn50ProtoM / scale
        : null;
    return {
      applicable: true,
      scaleDenominator: scale,
      hm0ModelM: hm0Mod,
      dn50ModelM: dnMod,
      reynoldsArmor: params.froudeReynoldsOverride,
      lowScaleWarning: params.froudeReynoldsOverride < 3.0e4,
    };
  }
  if (
    params.hm0ProtoM === null ||
    !(Number.isFinite(params.hm0ProtoM) && params.hm0ProtoM > 0) ||
    params.dn50ProtoM === null ||
    !(Number.isFinite(params.dn50ProtoM) && params.dn50ProtoM > 0)
  ) {
    return {
      applicable: false,
      scaleDenominator: scale,
      hm0ModelM: null,
      dn50ModelM: null,
      reynoldsArmor: null,
      lowScaleWarning: false,
    };
  }
  const hm0ModelM = params.hm0ProtoM / scale;
  const dn50ModelM = params.dn50ProtoM / scale;
  const reynoldsArmor =
    (Math.sqrt(WATER_GRAVITY * hm0ModelM) * dn50ModelM) / NU_FRESH_WATER_M2_S;
  return {
    applicable: true,
    scaleDenominator: scale,
    hm0ModelM,
    dn50ModelM,
    reynoldsArmor,
    lowScaleWarning: reynoldsArmor < 3.0e4,
  };
}

export interface SpatialDomainSceneSyncInput {
  readonly project: SpatialDomainProjectConfig;
  readonly solverResult: Domain2DBinaryResult | null;
  readonly selectedTarget: SpatialSelectedTarget;
  readonly hoveredTarget: SpatialSelectedTarget | null;
  readonly sbgPose?: SbgSixDofPose | null;
  readonly polarity?: "dark" | "light";
  readonly waveGauges?: readonly SpatialWaveGaugeItem[];
  readonly visualLayerOverride?: ExtendedSpatialVisualLayerId | null;
  readonly flatbedBenchmark?: FlatbedBenchmark3DSyncInput | null;
  readonly arrivalPerfMs?: number;
}

/**
 * Shared ANGLE Direct3D 11 / HLSL FXC-safe GLSL library:
 * - Dave Hoskins `sin()`-free hash (zero precision banding on Intel/AMD ANGLE drivers);
 * - Sigg & Hadwiger 4-tap hardware-bilinear B-spline bicubic texture sampling (zero dynamic loops);
 * - Inigo Quilez Biplanar procedural world-space grain with explicit `if/else` axis selection.
 */
const GLSL_SHARED_COASTAL_LIB = /* glsl */ `
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float valueNoise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  vec4 sampleBicubicBSpline(sampler2D tex, vec2 uv, vec2 texSize, vec2 invTexSize) {
    vec2 coord = uv * texSize - 0.5;
    vec2 index = floor(coord);
    vec2 f = coord - index;
    vec2 f2 = f * f;
    vec2 f3 = f2 * f;

    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
    vec2 w1 = (3.0 * f3 - 6.0 * f2 + 4.0) / 6.0;
    vec2 w2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) / 6.0;
    vec2 w3 = f3 / 6.0;

    vec2 g0 = w0 + w1;
    vec2 g1 = w2 + w3;
    vec2 h0 = ((index - 0.5 + w1 / max(vec2(1e-5), g0)) * invTexSize);
    vec2 h1 = ((index + 1.5 + w3 / max(vec2(1e-5), g1)) * invTexSize);

    vec4 t00 = texture2D(tex, vec2(h0.x, h0.y));
    vec4 t10 = texture2D(tex, vec2(h1.x, h0.y));
    vec4 t01 = texture2D(tex, vec2(h0.x, h1.y));
    vec4 t11 = texture2D(tex, vec2(h1.x, h1.y));

    vec4 col0 = mix(t10, t00, g0.x);
    vec4 col1 = mix(t11, t01, g0.x);
    return mix(col1, col0, g0.y);
  }

  float evalBiplanarRockConcrete(vec3 p, vec3 n, float scale) {
    float nLen = length(n);
    vec3 an = nLen > 1e-4 ? abs(n / nLen) : vec3(0.0, 1.0, 0.0);
    vec2 uvA;
    vec2 uvB;
    float wA;
    float wB;
    if (an.x >= an.y && an.x >= an.z) {
      uvA = p.yz;
      wA = an.x;
      if (an.y >= an.z) { uvB = p.xz; wB = an.y; }
      else { uvB = p.xy; wB = an.z; }
    } else if (an.y >= an.x && an.y >= an.z) {
      uvA = p.xz;
      wA = an.y;
      if (an.x >= an.z) { uvB = p.yz; wB = an.x; }
      else { uvB = p.xy; wB = an.z; }
    } else {
      uvA = p.xy;
      wA = an.z;
      if (an.x >= an.y) { uvB = p.yz; wB = an.x; }
      else { uvB = p.xz; wB = an.y; }
    }
    float pA = pow(wA, 4.0);
    float pB = pow(wB, 4.0);
    float invW = 1.0 / max(1e-4, pA + pB);
    float nA = valueNoise2D(uvA * scale) * 0.65 + valueNoise2D(uvA * scale * 3.1) * 0.35;
    float nB = valueNoise2D(uvB * scale) * 0.65 + valueNoise2D(uvB * scale * 3.1) * 0.35;
    return (nA * pA + nB * pB) * invW;
  }

  float evalAnalyticalCaustics(vec2 xz, float timeS) {
    vec2 uv1 = xz * 0.42 + vec2(timeS * 0.24, -timeS * 0.19);
    vec2 uv2 = xz * 0.57 + vec2(-timeS * 0.21, timeS * 0.27);
    float n1 = valueNoise2D(uv1);
    float n2 = valueNoise2D(uv2 + vec2(4.7, 2.3));
    float ridge1 = 1.0 - abs(n1 * 2.0 - 1.0);
    float ridge2 = 1.0 - abs(n2 * 2.0 - 1.0);
    return pow(clamp(ridge1 * ridge2 * 1.35, 0.0, 1.0), 3.4);
  }
`;

interface SharedCoastalMaterialUniforms {
  readonly uTime: { value: number };
  readonly uSwl: { value: number };
  readonly uWetHeightM: { value: number };
  readonly uDomainMin: { value: THREE.Vector2 };
  readonly uDomainSize: { value: THREE.Vector2 };
  readonly uCelerisTex: { value: THREE.DataTexture };
  readonly uBathyHsTex: { value: THREE.DataTexture };
  readonly uSunDir: { value: THREE.Vector3 };
  readonly uWaterClarity: { value: number };
  readonly uIsDamMode: { value: number };
  readonly uDamAxisZ: { value: number };
  readonly uTailwaterY: { value: number };
  readonly uFogColor: { value: THREE.Color };
}

interface BiplanarShaderOptions {
  readonly grainScale?: number;
  readonly concreteJointGridM?: number;
  readonly useQuaternionInstancing?: boolean;
  readonly apronFrame?: THREE.Vector4;
}

/**
 * Enhances any `MeshStandardMaterial` (seabed, Voronoi boulders, Antifer/Accropode units, quays, aprons) with:
 * 1. Optional 36-byte quaternion instancing (`aPosScale`, `aQuat`, `aMeta`);
 * 2. Inigo Quilez Biplanar procedural mineral/concrete texture (0 MB VRAM);
 * 3. 4-band biological tidal zonation (salt crust, barnacles, green *Ulva* algae, Lagarde wet porosity darkening);
 * 4. Zero-framebuffer-copy underwater RGB Beer-Lambert extinction + analytical solar caustics!
 */
function applyCoastalBiplanarAndCausticsShader(
  mat: THREE.MeshStandardMaterial,
  shared: SharedCoastalMaterialUniforms,
  opts: BiplanarShaderOptions = {},
): void {
  const grainScale = opts.grainScale ?? 1.65;
  const jointGridM = opts.concreteJointGridM ?? 0.0;
  const instQuat = Boolean(opts.useQuaternionInstancing);

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uSwl = shared.uSwl;
    shader.uniforms.uWetHeightM = shared.uWetHeightM;
    shader.uniforms.uDomainMin = shared.uDomainMin;
    shader.uniforms.uDomainSize = shared.uDomainSize;
    shader.uniforms.uCelerisTex = shared.uCelerisTex;
    shader.uniforms.uBathyHsTex = shared.uBathyHsTex;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.uWaterClarity = shared.uWaterClarity;
    shader.uniforms.uIsDamMode = shared.uIsDamMode;
    shader.uniforms.uDamAxisZ = shared.uDamAxisZ;
    shader.uniforms.uTailwaterY = shared.uTailwaterY;
    shader.uniforms.uGrainScale = { value: grainScale };
    shader.uniforms.uJointGridM = { value: jointGridM };
    shader.uniforms.uApronFrame = { value: opts.apronFrame ?? new THREE.Vector4() };

    const instVertDecl = instQuat
      ? /* glsl */ `
        attribute vec4 aPosScale;
        attribute vec4 aQuat;
        attribute float aMeta;
        varying float vInstShade;
        vec3 rotateByQuat(vec3 v, vec4 q) {
          return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
        }
      `
      : /* glsl */ `varying float vInstShade;`;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vWorldPosCoast;\nvarying vec3 vWorldNormCoast;\n${instVertDecl}`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        instQuat
          ? `#include <beginnormal_vertex>\nobjectNormal = rotateByQuat(objectNormal, aQuat);`
          : `#include <beginnormal_vertex>`,
      )
      .replace(
        "#include <begin_vertex>",
        instQuat
          ? `#include <begin_vertex>
            transformed = rotateByQuat(transformed * aPosScale.w, aQuat) + aPosScale.xyz;
            vInstShade = mod(aMeta, 2.0);`
          : `#include <begin_vertex>\nvInstShade = 1.0;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 wpCoast = modelMatrix * vec4(transformed, 1.0);
        vWorldPosCoast = wpCoast.xyz;
        vec3 rawWnCoast = mat3(modelMatrix) * objectNormal;
        float rawWnLen = length(rawWnCoast);
        vWorldNormCoast = rawWnLen > 1e-4 ? (rawWnCoast / rawWnLen) : vec3(0.0, 1.0, 0.0);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        uniform float uSwl;
        uniform float uWetHeightM;
        uniform vec2 uDomainMin;
        uniform vec2 uDomainSize;
        uniform sampler2D uCelerisTex;
        uniform vec4 uApronFrame;
        uniform sampler2D uBathyHsTex;
        uniform vec3 uSunDir;
        uniform float uWaterClarity;
        uniform float uIsDamMode;
        uniform float uDamAxisZ;
        uniform float uTailwaterY;
        uniform float uGrainScale;
        uniform float uJointGridM;
        varying vec3 vWorldPosCoast;
        varying vec3 vWorldNormCoast;
        varying float vInstShade;
        ${GLSL_SHARED_COASTAL_LIB}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        diffuseColor.rgb *= vInstShade;
        vec2 grid = vec2(textureSize(uCelerisTex, 0));
        vec2 fraction = clamp((vWorldPosCoast.xz - uDomainMin) / uDomainSize, 0.0, 1.0);
        vec2 domUv = (fraction * (grid - 1.0) + 0.5) / grid;
        vec4 celSample = texture2D(uCelerisTex, domUv);
        vec4 batSample = texture2D(uBathyHsTex, domUv);
        float etaDecoded = celSample.r;
        float localSwl = (uIsDamMode > 0.5 && vWorldPosCoast.z > uDamAxisZ + 2.0)
          ? mix(uSwl, uTailwaterY, smoothstep(uDamAxisZ + 2.0, uDamAxisZ + 17.5, vWorldPosCoast.z))
          : uSwl;
        float etaSurf = uIsDamMode > 0.5 ? localSwl : max(localSwl, batSample.r) + etaDecoded;
        float foamSurf = clamp(celSample.a, 0.0, 1.0);
        float zWetLocal = uIsDamMode > 0.5 ? (localSwl + 0.55) : max(uWetHeightM, batSample.b);

        // 1. Inigo Quilez Biplanar procedural mineral / concrete micro-detail
        float grain = evalBiplanarRockConcrete(vWorldPosCoast, vWorldNormCoast, uGrainScale);
        diffuseColor.rgb *= (0.88 + 0.24 * grain);

        // Optional harbor terminal concrete slab expansion joints (6 m x 6 m)
        if (uJointGridM > 0.5 && vWorldNormCoast.y > 0.7) {
          vec2 axis = uApronFrame.zw;
          bool apron = dot(axis, axis) > 0.5;
          vec2 offset = vWorldPosCoast.xz - uApronFrame.xy;
          vec2 local = apron ? vec2(dot(offset, axis), dot(offset, vec2(axis.y, -axis.x))) : offset;
          vec2 slab = local / uJointGridM;
          vec2 fw = max(fwidth(slab), vec2(0.001));
          vec2 joints = 1.0 - smoothstep(vec2(0.0), fw + 0.008, abs(fract(slab + 0.5) - 0.5));
          float joint = max(joints.x * min(1.0, 0.028 / fw.x), joints.y * min(1.0, 0.028 / fw.y));
          float tone = hash12(floor(slab));
          diffuseColor.rgb *= (0.83 + 0.26 * tone) * (1.0 - joint * 0.52);
          if (apron) {
            // Superficial pavement wear and markings follow the berth, never its bounding box.
            float across = abs(local.y);
            float pixel = clamp(fwidth(across), 0.04, 1.6);
            float lane = 1.0 - smoothstep(4.5, 4.9, abs(across - 10.0));
            float wear = 1.0 - smoothstep(0.4, 1.4, abs(abs(across - 10.0) - 2.7));
            diffuseColor.rgb *= 0.87 + 0.25 * valueNoise2D(local * vec2(0.026, 0.19))
                              - 0.32 * lane - 0.085 * wear;
            float stripe = 1.0 - smoothstep(0.12, 0.12 + pixel, abs(across - 3.2));
            float dash = 1.0 - smoothstep(0.10, 0.10 + pixel, abs(across - 10.0));
            dash *= step(0.55, fract(local.x / 9.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.34, 0.065), stripe * (0.5 + 0.25 * grain));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46), dash * 0.54);
          }
        }

        // 2. 4-Band Biological Intertidal Zonation + Sébastien Lagarde Splash Porosity Darkening
        float relSwl = vWorldPosCoast.y - localSwl;
        float wetFactor = 1.0 - smoothstep(-0.20, max(0.55, zWetLocal - localSwl), relSwl);
        float algaeBand = exp(-pow(abs(relSwl + 0.12) / 0.52, 2.0)) * smoothstep(0.15, 0.75, grain) * (1.0 - uIsDamMode * 0.7);
        float barnacleBand = exp(-pow(abs(relSwl - 0.58) / 0.36, 2.0)) * smoothstep(0.45, 0.85, grain) * (1.0 - uIsDamMode);
        float saltBand = exp(-pow(abs(relSwl - 1.65) / 0.65, 2.0)) * smoothstep(0.52, 0.90, grain) * (1.0 - uIsDamMode);

        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.54, 0.59, 0.64), wetFactor * 0.78);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.27, 0.19), algaeBand * 0.30);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.69, 0.66), barnacleBand * 0.20);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.90), saltBand * 0.14);

        // 3. Zero-Framebuffer-Copy Underwater RGB Beer-Lambert + Analytical Dual-Grid Caustics
        float subDepth = etaSurf - vWorldPosCoast.y;
        if (subDepth > 0.01) {
          float invClar = 1.0 / max(0.8, uWaterClarity);
          vec2 refractProj = vWorldPosCoast.xz + uSunDir.xz * (subDepth * 0.36);
          float caust = evalAnalyticalCaustics(refractProj, uTime);
          float caustMask = exp(-subDepth * 0.14 * invClar) * (1.0 - foamSurf * 0.72) * max(0.22, vWorldNormCoast.y);
          diffuseColor.rgb += vec3(0.36, 0.56, 0.62) * caust * caustMask * (0.58 * uWaterClarity * 0.75);

          vec3 absorbRgb = exp(-vec3(0.22, 0.068, 0.044) * invClar * min(28.0, subDepth));
          vec3 pelagicScatter = mix(vec3(0.04, 0.17, 0.26), vec3(0.09, 0.34, 0.46), clamp(uWaterClarity - 1.0, 0.0, 1.0));
          diffuseColor.rgb = mix(pelagicScatter, diffuseColor.rgb * absorbRgb, exp(-subDepth * 0.036 * invClar));
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        float relWetR = vWorldPosCoast.y - uSwl;
        float wetRoughF = 1.0 - smoothstep(-0.20, max(0.55, uWetHeightM - uSwl), relWetR);
        roughnessFactor = mix(roughnessFactor, 0.12, wetRoughF * 0.88);`,
      );
  };
  mat.customProgramCacheKey = () =>
    `coastal-biplanar-v5-${instQuat ? "q" : "m"}-${grainScale.toFixed(2)}-${jointGridM.toFixed(1)}`;
}

const SPATIAL_OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSwl;
  uniform float uHm0Large;
  uniform float uTp;
  uniform float uWaveDirRad;
  uniform float uIsCeleris;
  uniform float uVisualMode;
  uniform float uIsDamMode;
  uniform float uDamAxisZ;
  uniform float uDamCrestY;
  uniform float uDamHalfSpanX;
  uniform float uTailwaterY;
  uniform vec2 uDomainMin;
  uniform vec2 uDomainSize;
  uniform vec2 uTexSize;
  uniform vec2 uInvTexSize;
  uniform sampler2D uCelerisTex;
  uniform sampler2D uBathyHsTex;

  varying vec3 vWorldPos;
  varying vec3 vWaterNormal;
  varying float vLocalHs;
  varying float vWaterDepth;
  varying float vFoamAdvected;
  varying vec2 vFlowVel;
  varying float vEtaRel;
  varying float vCrestSteepness;
  varying float vStructSplash;

  vec2 worldToUv(vec2 xz) {
    vec2 fraction = clamp((xz - uDomainMin) / uDomainSize, 0.0, 1.0);
    return (fraction * (uTexSize - 1.0) + 0.5) * uInvTexSize;
  }

  // Analytical 6-component directional dispersive Stokes-2nd-order wave train + exact spatial gradient (zero extra texture taps!)
  vec3 evalDispersiveStokesField(vec2 xz, float hsLoc, float depthM) {
    if (depthM <= 0.03 || hsLoc <= 0.005) return vec3(0.0);
    float amp = clamp(hsLoc * 0.40, 0.01, 5.8);
    float w0 = 6.2831853 / max(2.4, uTp);
    float kDeep = (w0 * w0) / 9.81;
    float kShallow = w0 / sqrt(9.81 * max(0.35, depthM));
    float k0 = mix(kDeep, kShallow, exp(-depthM * 0.11));

    vec2 d0 = vec2(sin(uWaveDirRad), cos(uWaveDirRad));
    vec2 ortho = vec2(d0.y, -d0.x);
    vec2 d1 = normalize(d0 + 0.26 * ortho);
    vec2 d2 = normalize(d0 - 0.22 * ortho);
    vec2 d3 = normalize(d0 + 0.44 * ortho);
    vec2 d4 = normalize(d0 - 0.39 * ortho);
    vec2 d5 = normalize(d0 + 0.11 * ortho);

    float k1 = k0 * 1.31;
    float k2 = k0 * 0.84;
    float k3 = k0 * 1.78;
    float k4 = k0 * 2.25;
    float k5 = k0 * 3.10;

    float p0 = dot(xz, d0) * k0 - w0 * uTime;
    float p1 = dot(xz, d1) * k1 - (w0 * 1.14) * uTime + 1.37;
    float p2 = dot(xz, d2) * k2 - (w0 * 0.91) * uTime + 2.89;
    float p3 = dot(xz, d3) * k3 - (w0 * 1.33) * uTime + 4.15;
    float p4 = dot(xz, d4) * k4 - (w0 * 1.50) * uTime + 0.72;
    float p5 = dot(xz, d5) * k5 - (w0 * 1.76) * uTime + 5.21;

    float stokes = clamp(0.22 / max(0.45, depthM * 0.28), 0.06, 0.28);

    float eta = amp * (
      0.50 * (sin(p0) + stokes * cos(2.0 * p0)) +
      0.24 * (sin(p1) + 0.5 * stokes * cos(2.0 * p1)) +
      0.19 * sin(p2) +
      0.13 * sin(p3) +
      0.09 * sin(p4) +
      0.06 * sin(p5)
    );

    vec2 grad = amp * (
      0.50 * (cos(p0) - 2.0 * stokes * sin(2.0 * p0)) * k0 * d0 +
      0.24 * (cos(p1) - stokes * sin(2.0 * p1)) * k1 * d1 +
      0.19 * cos(p2) * k2 * d2 +
      0.13 * cos(p3) * k3 * d3 +
      0.09 * cos(p4) * k4 * d4 +
      0.06 * cos(p5) * k5 * d5
    );

    return vec3(eta, grad.x, grad.y);
  }

  void main() {
    vec4 worldBase = modelMatrix * vec4(position, 1.0);
    vec2 xz = worldBase.xz;
    vec2 uv = worldToUv(xz);

    vec4 cel = texture2D(uCelerisTex, uv);
    vec4 bat = texture2D(uBathyHsTex, uv);

    float zb = bat.r;
    float hsLoc = max(0.0, bat.g);
    float structSplash = bat.a;

    // Scientific layers: absolute Rust elevation, including run-up above still water.
    // No Stokes animation, prescribed dam jet or cosmetic vertical exaggeration.
    if (uVisualMode > 0.5) {
      float surface = max(uSwl, zb) + cel.r;
      vWaterDepth = surface - zb;
      vLocalHs = hsLoc;
      vFlowVel = cel.gb;
      vFoamAdvected = 0.0;
      vStructSplash = 0.0;
      vCrestSteepness = 0.0;
      vEtaRel = surface - uSwl;
      vWaterNormal = vec3(0.0, 1.0, 0.0);
      vWorldPos = vec3(xz.x, surface, xz.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
      return;
    }

    // Hydraulic Dam & Spillway 3D Longitudinal Profile (Impounded Reservoir -> Creager Nappe -> USBR Hydraulic Jump -> Tailwater)
    if (uIsDamMode > 0.5) {
      float dzDam = xz.y - uDamAxisZ;
      float surfY = uSwl;
      vec2 flowV = vec2(0.0, 0.25);
      float foamDam = 0.0;
      vec3 normDam = vec3(0.0, 1.0, 0.0);
      float steepDam = 0.02;

      if (dzDam < -2.2) {
        // Calm impounded upstream reservoir (gentle wind ripples only, zero ocean swell!)
        float rip = 0.035 * sin(xz.x * 0.19 + uTime * 1.3) * cos(xz.y * 0.23 - uTime * 1.1);
        surfY = uSwl + rip;
        flowV = vec2(0.0, 0.35);
      } else if (dzDam <= 18.2) {
        // Mask out solid concrete non-overflow abutment wings outside the spillway bays
        if (abs(xz.x) > uDamHalfSpanX - 0.8) {
          vec3 dryAbut = position;
          dryAbut.y = zb - 2.0;
          vWaterDepth = 0.0;
          vCrestSteepness = 0.0;
          vWaterNormal = vec3(0.0, 1.0, 0.0);
          vWorldPos = (modelMatrix * vec4(dryAbut, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(dryAbut, 1.0);
          return;
        }
        // Smooth accelerating supercritical Creager overflowing nappe hugging & clearing the WES ogee chute
        float sNappe = clamp((dzDam + 2.2) / 20.4, 0.0, 1.0);
        float crestPassY = max(uDamCrestY + 0.95, uSwl - 0.32);
        float chuteCurve = pow(sNappe, 1.48);
        surfY = mix(crestPassY + (1.0 - smoothstep(0.0, 0.18, sNappe)) * (uSwl - crestPassY), uTailwaterY + 0.42, chuteCurve);
        surfY += 0.045 * sin(xz.x * 0.85 + xz.y * 0.5 - uTime * 7.5) * sNappe;
        float dYdZ = (uTailwaterY - crestPassY) * 1.48 * pow(max(0.02, sNappe), 0.48) / 20.4;
        normDam = normalize(vec3(0.0, 1.0, -dYdZ));
        flowV = vec2(0.0, mix(1.8, 11.5, sNappe));
        foamDam = clamp(0.16 + 0.76 * pow(sNappe, 1.25), 0.0, 0.94);
        steepDam = abs(dYdZ) * 0.55;
      } else {
        // Downstream USBR Type II stilling basin hydraulic jump & calm lower tailwater channel
        float dzJump = dzDam - 18.2;
        float jumpEnv = exp(-dzJump * 0.075);
        float roller = 0.34 * sin(xz.y * 0.62 - uTime * 5.8) * cos(xz.x * 0.28 + uTime * 2.1) * jumpEnv;
        surfY = uTailwaterY + roller + 0.32 * exp(-dzJump * 0.16);
        flowV = vec2(0.0, mix(2.2, 6.5, jumpEnv));
        foamDam = clamp(0.95 * exp(-max(0.0, dzJump - 3.5) * 0.068), 0.0, 0.96);
        steepDam = 0.24 * jumpEnv;
        normDam = normalize(vec3(0.0, 1.0, -0.25 * cos(xz.y * 0.62 - uTime * 5.8) * jumpEnv));
      }

      float damDepth = surfY - zb;
      if (dzDam >= -2.2 && dzDam <= 18.2 && abs(xz.x) <= uDamHalfSpanX - 0.8) {
        // Keep nappe sheet visible over the concrete chute
        damDepth = max(damDepth, 1.25);
      }
      vLocalHs = 0.35 + foamDam * 1.4;
      vFlowVel = flowV;
      vFoamAdvected = foamDam;
      vStructSplash = foamDam * 0.6;
      vEtaRel = surfY - mix(uSwl, uTailwaterY, step(8.0, dzDam));
      vWaterDepth = damDepth;
      vCrestSteepness = steepDam;

      if (damDepth <= 0.03) {
        vec3 dryBank = position;
        dryBank.y = zb - 0.6;
        vWaterDepth = 0.0;
        vWaterNormal = vec3(0.0, 1.0, 0.0);
        vWorldPos = (modelMatrix * vec4(dryBank, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(dryBank, 1.0);
        return;
      }

      vec3 dispDam = position;
      dispDam.y = surfY;
      vWorldPos = (modelMatrix * vec4(dispDam, 1.0)).xyz;
      vWaterNormal = normDam;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(dispDam, 1.0);
      return;
    }

    float depthC = max(0.0, uSwl - zb);

    float etaSolver = cel.r;
    vec2 velC = cel.gb;
    float foamC = clamp(cel.a, 0.0, 1.0);

    vec3 stokes = evalDispersiveStokesField(xz, hsLoc, depthC);
    // In the resolved domain use the solver for displacement; ripples affect optics only.
    float eta = mix(stokes.x, etaSolver, uIsCeleris);

    vLocalHs = hsLoc;
    vFlowVel = velC;
    vFoamAdvected = foamC;
    vStructSplash = structSplash;
    vEtaRel = eta;
    float instDepth = depthC + eta;
    vWaterDepth = instDepth;

    if (depthC <= 0.025 && instDepth <= 0.02) {
      vec3 dryPos = position;
      dryPos.y = zb - 0.45;
      vCrestSteepness = 0.0;
      vWaterNormal = vec3(0.0, 1.0, 0.0);
      vWorldPos = (modelMatrix * vec4(dryPos, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(dryPos, 1.0);
      return;
    }

    vec2 grad = stokes.yz;
    if (uIsCeleris > 0.5) {
      vec2 sx = vec2(uInvTexSize.x, 0.0);
      vec2 sz = vec2(0.0, uInvTexSize.y);
      grad = vec2(texture2D(uCelerisTex, uv + sx).r - texture2D(uCelerisTex, uv - sx).r,
                  texture2D(uCelerisTex, uv + sz).r - texture2D(uCelerisTex, uv - sz).r)
             * 0.5 * (uTexSize - 1.0) / uDomainSize;
    }
    vec3 wNorm = normalize(vec3(-grad.x, 1.0, -grad.y));

    vCrestSteepness = length(grad);
    vec3 displaced = position;
    displaced.y = mix(uSwl, max(uSwl, zb), uIsCeleris) + eta;

    vWorldPos = (modelMatrix * vec4(displaced, 1.0)).xyz;
    vWaterNormal = wNorm;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const SPATIAL_OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uVisualMode;
  uniform float uSwl;
  uniform sampler2D uCelerisTex;
  uniform sampler2D uBathyHsTex;
  uniform vec2 uTexSize;
  uniform float uHm0Large;
  uniform float uWaveDirRad;
  uniform float uWaterClarity;
  uniform float uIsDamMode;
  uniform vec2 uDomainMin;
  uniform vec2 uDomainSize;
  uniform vec3 uFogColor;
  uniform vec3 uSunDir;
  uniform sampler2D uSeicheTex;
  uniform float uLayerLimit;

  varying vec3 vWorldPos;
  varying vec3 vWaterNormal;
  varying float vLocalHs;
  varying float vWaterDepth;
  varying float vFoamAdvected;
  varying vec2 vFlowVel;
  varying float vEtaRel;
  varying float vCrestSteepness;
  varying float vStructSplash;

  ${GLSL_SHARED_COASTAL_LIB}

  vec3 fieldPalette(float t, bool signedField) {
    vec3 low = vec3(0.1059, 0.2588, 0.5020);
    vec3 high = vec3(0.7804, 0.2275, 0.1922);
    if (signedField) {
      vec3 zero = vec3(0.90, 0.93, 0.94);
      return t < 0.5 ? mix(low, zero, 2.0*t) : mix(zero, high, 2.0*t - 1.0);
    }
    vec3 teal = vec3(0.0353, 0.6745, 0.6353);
    vec3 gold = vec3(0.9804, 0.7843, 0.2863);
    if (t < 0.333333) return mix(low, teal, t * 3.0);
    if (t < 0.666667) return mix(teal, gold, t * 3.0 - 1.0);
    return mix(gold, high, t * 3.0 - 2.0);
  }

  vec2 evalWaveletSlope(vec2 p) {
    float nX = valueNoise2D(p) - 0.5;
    float nZ = valueNoise2D(p + vec2(5.7, 3.1)) - 0.5;
    return vec2(nX, nZ);
  }

  void main() {
    if (uVisualMode > 0.5) {
      vec2 node = (vWorldPos.xz - uDomainMin) / uDomainSize * (uTexSize - 1.0);
      ivec2 cell = ivec2(clamp(floor(node + 0.5), vec2(0.0), uTexSize - 1.0));
      float bed = texelFetch(uBathyHsTex, cell, 0).r;
      if (max(uSwl, bed) + texelFetch(uCelerisTex, cell, 0).r - bed <= 0.02) discard;
      vec2 uv = (node + 0.5) / uTexSize;
      vec4 bathy = texture2D(uBathyHsTex, uv);
      vec3 hydro = texture2D(uCelerisTex, uv).rgb;
      float value = uVisualMode < 1.5 ? bathy.g : uVisualMode < 2.5 ? length(hydro.gb)
        : uVisualMode < 3.5 ? texture2D(uSeicheTex, uv).r : max(bathy.r - uSwl, 0.0) + hydro.r;
      bool signedField = uVisualMode > 2.5;
      float t = value / uLayerLimit;
      vec3 colour = fieldPalette(clamp(signedField ? 0.5 + 0.5*t : t, 0.0, 1.0), signedField);
      // Hatching denotes out-of-scale magnitudes; no shading or foam changes the legend.
      if (abs(t) > 1.0) {
        colour *= 1.0 - 0.32 * step(0.78, fract((gl_FragCoord.x + gl_FragCoord.y) / 9.0));
      }
      gl_FragColor = vec4(colour, 1.0);
      return;
    }
    if (vWaterDepth <= 0.018) discard;

    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 V = viewVec / max(1e-4, camDist);
    vec3 L = normalize(uSunDir);

    vec2 propDir = vec2(sin(uWaveDirRad), cos(uWaveDirRad));
    float energyScale = clamp(0.28 + vLocalHs / max(1.2, uHm0Large), 0.25, 1.35);

    // 3-Octave Multi-Scale Sea Normals (visible from 20 m closeup all the way to 1800 m overview!)
    // Octave 1: Macro directional wind-swell facets (~26 m scale — stays crisp at 1500 m!)
    vec2 swellUv = vec2(
      dot(vWorldPos.xz, vec2(propDir.y, -propDir.x)) * 0.065,
      dot(vWorldPos.xz, propDir) * 0.14 - uTime * 0.55
    );
    vec2 octSwell = evalWaveletSlope(swellUv) * 0.13 * energyScale;

    // Octave 2: Medium harbor chop (~9 m scale)
    vec2 chopUv = vWorldPos.xz * 0.22 - propDir * (uTime * 0.85);
    float chopFade = 1.0 - 0.55 * smoothstep(450.0, 1800.0, camDist);
    vec2 octChop = evalWaveletSlope(chopUv) * 0.20 * energyScale * chopFade;

    // Octave 3: Vlachos dual-phase advected capillary ripples (~2.6 m scale)
    float flowPeriod = 7.0;
    float ph0 = fract(uTime / flowPeriod);
    float ph1 = fract(uTime / flowPeriod + 0.5);
    float blendW = abs(1.0 - 2.0 * ph0);
    vec2 advVel = clamp(vFlowVel, vec2(-3.5), vec2(3.5));
    vec2 cap0 = evalWaveletSlope(vWorldPos.xz * 0.72 - advVel * (ph0 * flowPeriod) + vec2(uTime * 0.42, -uTime * 0.31));
    vec2 cap1 = evalWaveletSlope(vWorldPos.xz * 0.72 - advVel * (ph1 * flowPeriod) + vec2(-uTime * 0.29, uTime * 0.38));
    float capFade = 1.0 - 0.75 * smoothstep(220.0, 1250.0, camDist);
    vec2 octCap = mix(cap0, cap1, blendW) * 0.16 * capFade;

    float footprint = max(length(dFdx(vWorldPos.xz)), length(dFdy(vWorldPos.xz)));
    vec2 totalSlope = octSwell + octChop * (1.0 - 0.85 * smoothstep(0.8, 3.0, footprint))
                    + octCap * (1.0 - smoothstep(0.12, 0.85, footprint));
    vec3 N = normalize(vWaterNormal + vec3(totalSlope.x, 0.0, totalSlope.y));

    // High-contrast depth + trough-to-crest marine optics
    vec3 shallowTurquoise = vec3(0.09, 0.54, 0.57);
    vec3 turbidSurf = vec3(0.22, 0.52, 0.48);
    vec3 midTeal = vec3(0.025, 0.335, 0.380);
    vec3 deepCobalt = vec3(0.025, 0.155, 0.230);

    float shallowFactor = exp(-vWaterDepth * 0.22);
    float deepFactor = 1.0 - exp(-vWaterDepth * 0.075);
    float turbidity = clamp(vFoamAdvected * 0.8 + (1.0 - smoothstep(0.3, 2.6, vWaterDepth)) * 0.5, 0.0, 1.0);
    vec3 nearCol = mix(shallowTurquoise, turbidSurf, turbidity * 0.5);
    vec3 waterBody = mix(midTeal, nearCol, shallowFactor);
    waterBody = mix(waterBody, deepCobalt, deepFactor);

    // Trough darkening vs sunlit emerald crest elevation contrast (makes wave trains unmistakably 3D!)
    float crestNorm = clamp(vEtaRel / max(0.45, vLocalHs * 0.55), -1.0, 1.0);
    waterBody *= (1.0 + 0.28 * crestNorm);

    // Barré-Brisebois Emerald Wave-Crest Subsurface Scattering (SSS)
    vec3 backLightDir = normalize(-L + N * 0.65);
    float sss = pow(clamp(dot(V, backLightDir), 0.0, 1.0), 2.6)
              * clamp(max(0.0, crestNorm) * 0.75 + vCrestSteepness * 1.8, 0.0, 1.0);
    waterBody += vec3(0.06, 0.44, 0.38) * sss * 0.78;

    // Schlick Fresnel Sky-Horizon Reflection + Dual-Lobe Solar Specular Sheen
    float cosTheta = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.0204 + 0.9796 * pow(1.0 - cosTheta, 5.0);
    vec3 skyZenith = vec3(0.38, 0.58, 0.78);
    vec3 skyHorizon = vec3(0.70, 0.82, 0.91);
    float reflectedY = clamp(reflect(-V, N).y, 0.0, 1.0);
    vec3 skyCol = mix(skyHorizon, skyZenith, sqrt(reflectedY));
    vec3 col = mix(waterBody, skyCol, clamp(fresnel + 0.09 * (1.0 - reflectedY), 0.0, 0.90));

    vec3 H = normalize(L + V);
    float ndoth = max(dot(N, H), 0.0);
    // Clamp zenithal top-down (Plan 2D) sun glare so isobaths & wave crests never blow out into white blotches
    float zenithDamp = 1.0 - 0.76 * smoothstep(0.74, 0.96, V.y);
    float broadSheen = pow(ndoth, 24.0) * 0.22 * zenithDamp;
    float tightGlint = pow(ndoth, 135.0) * 0.82 * zenithDamp;
    col += vec3(0.96, 0.98, 1.0) * broadSheen + vec3(1.0, 0.97, 0.88) * tightGlint * (1.0 - vFoamAdvected * 0.6);

    // 4-Source Cellular Whitecaps, Surf Rollers, Structure Armor Splash & Shoreline Swash
    float cellA = valueNoise2D(vWorldPos.xz * 0.32 - propDir * (uTime * 0.45));
    float cellB = valueNoise2D(vWorldPos.xz * 1.15 + vec2(uTime * 0.28, -uTime * 0.24));
    float bubblePattern = smoothstep(0.26, 0.78, cellA * 0.62 + cellB * 0.38);

    float whitecaps = smoothstep(0.14, 0.32, vCrestSteepness) * smoothstep(0.08, 0.68, crestNorm) * (1.0 - 0.42 * smoothstep(0.80, 0.98, V.y)) * (1.0 - uIsDamMode);
    float armorSplash = vStructSplash * smoothstep(-0.1, 0.65, crestNorm) * clamp(vLocalHs / 1.4, 0.15, 1.0);
    float swashLace = (1.0 - smoothstep(0.05, 0.85, vWaterDepth)) * (0.70 + 0.275 * sin(dot(vWorldPos.xz, propDir) * 0.45 - uTime * 2.4)) * (1.0 - uIsDamMode * 0.7);

    float foamTotal = clamp(
      (vFoamAdvected * 1.15 + whitecaps * 0.76 + armorSplash * 0.85) * (0.48 + 0.52 * bubblePattern) +
      swashLace * 0.52 * bubblePattern,
      0.0,
      0.95
    );
    col = mix(col, vec3(0.95, 0.98, 1.0), foamTotal * 0.85);

    // Smooth optical shoreline feathering + high subsea clarity for submerged desalination intakes
    float shoreFeather = smoothstep(0.018, 0.14, vWaterDepth);
    float maxAlpha = uWaterClarity > 1.35 ? 0.62 : 0.94;
    float minAlpha = uWaterClarity > 1.35 ? 0.38 : 0.54;
    float alpha = mix(minAlpha, maxAlpha, 1.0 - exp(-vWaterDepth * (0.34 / max(0.8, uWaterClarity))));
    alpha = max(alpha, foamTotal * 0.90) * shoreFeather;

    // Seamless outer horizon atmospheric blend so domain boundaries never terminate in a hard rectangular edge
    vec2 domCenter = uDomainMin + uDomainSize * 0.5;
    vec2 outsideDist = max(vec2(0.0), abs(vWorldPos.xz - domCenter) - uDomainSize * 0.5);
    float horizonSpan = max(uDomainSize.x, uDomainSize.y) * 1.25;
    float horizonFade = smoothstep(0.0, horizonSpan, length(outsideDist));
    col = mix(col, uFogColor, horizonFade * 0.92);
    alpha *= (1.0 - horizonFade * 0.82);

    gl_FragColor = vec4(col, alpha);
  }
`;

function mapFamilleToCadKind(famille: FamilleOuvrage2DDto): ExemplaryQuayCadKind | null {
  switch (famille) {
    case "quai_jarlan":
      return "jarlan_perfore";
    case "quai_pieux_talus":
      return "pieux_talus";
    case "quai_plein":
      return "poids_plein";
    case "digue_caisson":
      return "caisson_crown";
    case "prise_dessalement":
      return "prise_dessalement";
    case "barrage_deversoir":
      return "barrage_deversoir";
    default:
      return null;
  }
}

interface CachedDynamicHawser {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly posAttr: THREE.BufferAttribute;
  readonly normAttr: THREE.BufferAttribute;
  readonly localFairlead: THREE.Vector3;
  readonly bollardWorld: THREE.Vector3;
  readonly restLengthM: number;
  readonly ptsScratch: THREE.Vector3[];
}

interface CachedQuayFenderSet {
  readonly ouvrageId: string;
  readonly berthNx: number;
  readonly berthNz: number;
  coneInst: THREE.InstancedMesh | null;
  panelInst: THREE.InstancedMesh | null;
  fenderMaterial: THREE.MeshStandardMaterial | null;
  transforms: ReadonlyArray<{
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yawRad: number;
  }>;
  readonly glbCones: Array<{ readonly mesh: THREE.Mesh; readonly baseScaleZ: number; readonly baseScaleX: number; readonly baseScaleY: number }>;
  readonly glbPads: Array<{ readonly mesh: THREE.Mesh; readonly basePosZ: number }>;
}

interface Lem3InterpolationSnapshot {
  readonly nx: number;
  readonly nz: number;
  readonly tempsFinalS: number;
  readonly etaZhM: Float32Array;
  readonly uxMps: Float32Array;
  readonly uzMps: Float32Array;
  readonly foam: Float32Array;
  readonly etaSeicheM: Float32Array;
  readonly gaugeEtaById: ReadonlyMap<number, number>;
  readonly pose6dof: [number, number, number, number, number, number, number, number] | null;
}

function createPreallocatedHawserGeometry(): {
  geometry: THREE.BufferGeometry;
  posAttr: THREE.BufferAttribute;
  normAttr: THREE.BufferAttribute;
} {
  const rings = HAWSER_TUBE_SEGMENTS + 1;
  const radCols = HAWSER_RADIAL_SEGMENTS + 1;
  const vertCount = rings * radCols;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let r = 0; r < HAWSER_TUBE_SEGMENTS; r += 1) {
    for (let c = 0; c < HAWSER_RADIAL_SEGMENTS; c += 1) {
      const a = r * radCols + c;
      const b = (r + 1) * radCols + c;
      const d = (r + 1) * radCols + (c + 1);
      const e = r * radCols + (c + 1);
      indices.push(a, b, e, b, d, e);
    }
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const normAttr = new THREE.BufferAttribute(normals, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  normAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("normal", normAttr);
  geometry.setIndex(indices);
  return { geometry, posAttr, normAttr };
}

function updateHawserTubeGeometryInPlace(
  hawser: CachedDynamicHawser,
  fairlead: THREE.Vector3,
  bollard: THREE.Vector3,
): void {
  const pts = hawser.ptsScratch;
  const dx = bollard.x - fairlead.x;
  const dy = bollard.y - fairlead.y;
  const dz = bollard.z - fairlead.z;
  const horizSpan = Math.max(0.25, Math.hypot(dx, dz));
  const chord = Math.hypot(horizSpan, dy);
  const effectiveLen = Math.max(hawser.restLengthM, chord * 1.0008);

  let usedCatenary = false;
  try {
    const solved = solveAsymmetricCatenary({
      X: horizSpan,
      Y: dy,
      L: effectiveLen,
      q: 260,
    });
    const u1 = solved.m - solved.h;
    const u2 = solved.m + solved.h;
    const x0 = solved.a * u1;
    const y0 = solved.a * Math.cosh(u1);
    const invH = 1.0 / horizSpan;
    for (let s = 0; s <= HAWSER_TUBE_SEGMENTS; s += 1) {
      const frac = s / HAWSER_TUBE_SEGMENTS;
      const uVal = u1 + (u2 - u1) * frac;
      const sh = solved.a * uVal - x0;
      const sv = solved.a * Math.cosh(uVal) - y0;
      pts[s].set(fairlead.x + dx * invH * sh, fairlead.y + sv, fairlead.z + dz * invH * sh);
    }
    usedCatenary = true;
  } catch {
    usedCatenary = false;
  }

  if (!usedCatenary) {
    for (let s = 0; s <= HAWSER_TUBE_SEGMENTS; s += 1) {
      const frac = s / HAWSER_TUBE_SEGMENTS;
      pts[s].set(fairlead.x + dx * frac, fairlead.y + dy * frac, fairlead.z + dz * frac);
    }
  }

  const posArr = hawser.posAttr.array as Float32Array;
  const normArr = hawser.normAttr.array as Float32Array;
  const radCols = HAWSER_RADIAL_SEGMENTS + 1;

  let tx = 0;
  let ty = 0;
  let tz = 1;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (let s = 0; s <= HAWSER_TUBE_SEGMENTS; s += 1) {
    const pPrev = pts[Math.max(0, s - 1)];
    const pNext = pts[Math.min(HAWSER_TUBE_SEGMENTS, s + 1)];
    const rx = pNext.x - pPrev.x;
    const ry = pNext.y - pPrev.y;
    const rz = pNext.z - pPrev.z;
    const rLen = Math.hypot(rx, ry, rz);
    if (rLen > 1e-5) {
      tx = rx / rLen;
      ty = ry / rLen;
      tz = rz / rLen;
    }
    // Orthonormal cross-section basis around tangent T = (tx, ty, tz)
    let upX = 0;
    let upY = 1;
    let upZ = 0;
    if (Math.abs(ty) > 0.94) {
      upX = 1;
      upY = 0;
    }
    // B = normalize(T x Up)
    let bx = ty * upZ - tz * upY;
    let by = tz * upX - tx * upZ;
    let bz = tx * upY - ty * upX;
    const bLen = Math.max(1e-5, Math.hypot(bx, by, bz));
    bx /= bLen;
    by /= bLen;
    bz /= bLen;
    // N = B x T
    const nx = by * tz - bz * ty;
    const ny = bz * tx - bx * tz;
    const nz = bx * ty - by * tx;

    const cPt = pts[s];
    if (cPt.x < minX) minX = cPt.x;
    if (cPt.y < minY) minY = cPt.y;
    if (cPt.z < minZ) minZ = cPt.z;
    if (cPt.x > maxX) maxX = cPt.x;
    if (cPt.y > maxY) maxY = cPt.y;
    if (cPt.z > maxZ) maxZ = cPt.z;

    for (let c = 0; c <= HAWSER_RADIAL_SEGMENTS; c += 1) {
      const ang = (c / HAWSER_RADIAL_SEGMENTS) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const vnx = ca * bx + sa * nx;
      const vny = ca * by + sa * ny;
      const vnz = ca * bz + sa * nz;
      const idx3 = (s * radCols + c) * 3;
      posArr[idx3] = cPt.x + vnx * HAWSER_RADIUS_M;
      posArr[idx3 + 1] = cPt.y + vny * HAWSER_RADIUS_M;
      posArr[idx3 + 2] = cPt.z + vnz * HAWSER_RADIUS_M;
      normArr[idx3] = vnx;
      normArr[idx3 + 1] = vny;
      normArr[idx3 + 2] = vnz;
    }
  }

  hawser.posAttr.needsUpdate = true;
  hawser.normAttr.needsUpdate = true;
  if (Number.isFinite(minX)) {
    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    const cz = 0.5 * (minZ + maxZ);
    const rad = Math.max(1.0, Math.hypot(maxX - cx, maxY - cy, maxZ - cz) + HAWSER_RADIUS_M * 2);
    if (!hawser.mesh.geometry.boundingSphere) {
      hawser.mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), rad);
    } else {
      hawser.mesh.geometry.boundingSphere.center.set(cx, cy, cz);
      hawser.mesh.geometry.boundingSphere.radius = rad;
    }
  }
}

export class SpatialDomainScene3D {
  public readonly group = new THREE.Group();

  private readonly terrainGroup = new THREE.Group();
  private sectionSite: THREE.Group | null = null;
  private sectionKey = "";
  private readonly isobathsGroup = new THREE.Group();
  private readonly structuresGroup = new THREE.Group();
  private readonly gaugesGroup = new THREE.Group();
  private readonly benchmarkGroup = new THREE.Group();
  private readonly plumbGroup = new THREE.Group();
  private readonly gizmoGroup = new THREE.Group();
  private readonly vesselGroup = new THREE.Group();
  private readonly hawsersGroup = new THREE.Group();

  private waterMesh!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly horizonWaterGroup = new THREE.Group();
  private celerisTexture!: THREE.DataTexture;
  private bathyHsTexture!: THREE.DataTexture;
  private seicheTexture!: THREE.DataTexture;
  private celerisByteBuf: Uint16Array = new Uint16Array(0);
  private bathyByteBuf: Uint16Array = new Uint16Array(0);
  private seicheByteBuf: Uint16Array = new Uint16Array(0);
  private wetMemoryGrid: Float32Array = new Float32Array(0);
  private texNx = 0;
  private texNz = 0;

  private vesselHandle: Pick<
    TestVesselHandle,
    "root" | "visualRoot" | "setEngineeringLayer" | "dispose"
  > | null = null;
  private loadedVesselClass: string | null = null;
  private hawserMaterial: THREE.MeshStandardMaterial | null = null;
  private dynamicHawsers: CachedDynamicHawser[] = [];
  private lastHawserSig = "";
  private lastHawserMblPct = 28;
  private lastHawserColorHex = 0xfbbf24;
  private berthFenderCompressionRatio = 0;
  private readonly quayFenderSets = new Map<string, CachedQuayFenderSet>();
  private readonly fairleadScratch = new THREE.Vector3();
  private readonly fenderDummy = new THREE.Object3D();

  private lem3PrevSnapshot: Lem3InterpolationSnapshot | null = null;
  private lem3CurrResult: Domain2DBinaryResult | null = null;
  private lem3LastArrivalMs: number | null = null;
  private lem3SpanSec = 0.5;
  private lem3ElapsedSec = 0.5;
  private lem3Alpha = 1.0;
  private lastUpdateSimTimeSec: number | null = null;

  private readonly sharedUniforms: SharedCoastalMaterialUniforms;
  private readonly waterUniforms: Record<string, THREE.IUniform>;
  private readonly unsubscribeCadCache: () => void;

  private lastTerrainSig = "";
  private lastStructuresSig = "";
  private lastOceanGeomSig = "";
  private lastGaugesSig = "";
  private lastBenchmarkSig = "";
  private lastHydroObj: Domain2DBinaryResult | null = null;
  private currentInput: SpatialDomainSceneSyncInput | null = null;

  private readonly pickTargetsByOuvrage = new Map<string, THREE.Object3D[]>();
  private gizmoPickTargets: THREE.Object3D[] = [];
  private gizmoScreenScaleNodes: Array<{ node: THREE.Object3D; baseWorldRadius: number }> = [];
  private gaugeCollarNodes = new Map<number, { collar: THREE.Object3D; xM: number; zM: number }>();
  private benchmarkAnimatedCollars: Array<{
    readonly collar: THREE.Object3D;
    readonly swlY: number;
    readonly ampM: number;
    readonly kRadPerM: number;
    readonly omegaRadPerS: number;
    readonly xRelM: number;
  }> = [];
  private singularGaugeDiagnostics: ReturnType<typeof detectSingularSpatialGaugePairs> = {
    singularGaugeIds: new Set(),
    severityByGaugeId: new Map(),
    pairs: [],
  };
  private gaugePickTargets: THREE.Object3D[] = [];
  private vesselPickTargets: THREE.Object3D[] = [];
  private armorWarningsByOuvrage = new Map<string, string>();
  private longitudinalProfilesByOuvrage = new Map<
    string,
    ReadonlyArray<{ readonly sM: number; readonly depthSeaToeM: number; readonly zbCenterM: number }>
  >();

  constructor() {
    this.group.name = "SPATIAL_DOMAIN_1_1_ROOT";
    this.terrainGroup.name = "SPATIAL_TERRAIN_GROUP";
    this.isobathsGroup.name = "SPATIAL_ISOBATHS_GROUP";
    this.structuresGroup.name = "SPATIAL_STRUCTURES_GROUP";
    this.gaugesGroup.name = "SPATIAL_WAVE_GAUGES_GROUP";
    this.benchmarkGroup.name = "SPATIAL_BENCHMARK_20_PROBES_GROUP";
    this.plumbGroup.name = "SPATIAL_PLUMB_SONDE_GROUP";
    this.gizmoGroup.name = "SPATIAL_MOUSE_GIZMOS_GROUP";
    this.vesselGroup.name = "SPATIAL_VESSEL_GROUP";
    this.hawsersGroup.name = "SPATIAL_HAWSERS_GROUP";
    this.horizonWaterGroup.name = "SPATIAL_HORIZON_WATER_SKIRT";

    this.group.add(
      this.terrainGroup,
      this.horizonWaterGroup,
      this.isobathsGroup,
      this.structuresGroup,
      this.gaugesGroup,
      this.benchmarkGroup,
      this.vesselGroup,
      this.hawsersGroup,
      this.plumbGroup,
      this.gizmoGroup,
    );

    this.allocateHalfFloatSolverTextures(64, 64);

    this.sharedUniforms = {
      uTime: { value: 0 },
      uSwl: { value: 0.4 },
      uWetHeightM: { value: 2.2 },
      uDomainMin: { value: new THREE.Vector2(-460, -370) },
      uDomainSize: { value: new THREE.Vector2(920, 740) },
      uCelerisTex: { value: this.celerisTexture },
      uBathyHsTex: { value: this.bathyHsTexture },
      uSunDir: { value: new THREE.Vector3(-0.48, 0.76, -0.44).normalize() },
      uWaterClarity: { value: 1.0 },
      uIsDamMode: { value: 0.0 },
      uDamAxisZ: { value: -12.0 },
      uTailwaterY: { value: -3.8 },
      uFogColor: { value: new THREE.Color(0x16293d) },
    };

    this.waterUniforms = {
      uTime: this.sharedUniforms.uTime,
      uSwl: this.sharedUniforms.uSwl,
      uHm0Large: { value: 3.5 },
      uTp: { value: 10.0 },
      uWaveDirRad: { value: 0 },
      uIsCeleris: { value: 0.0 },
      uVisualMode: { value: 0 },
      uWaterClarity: this.sharedUniforms.uWaterClarity,
      uIsDamMode: this.sharedUniforms.uIsDamMode,
      uDamAxisZ: this.sharedUniforms.uDamAxisZ,
      uDamCrestY: { value: 2.2 },
      uDamHalfSpanX: { value: 84.0 },
      uTailwaterY: this.sharedUniforms.uTailwaterY,
      uFogColor: this.sharedUniforms.uFogColor,
      uDomainMin: this.sharedUniforms.uDomainMin,
      uDomainSize: this.sharedUniforms.uDomainSize,
      uTexSize: { value: new THREE.Vector2(64, 64) },
      uInvTexSize: { value: new THREE.Vector2(1 / 64, 1 / 64) },
      uCelerisTex: this.sharedUniforms.uCelerisTex,
      uBathyHsTex: this.sharedUniforms.uBathyHsTex,
      uSeicheTex: { value: this.seicheTexture },
      uLayerLimit: { value: 1.0 },
      uSunDir: this.sharedUniforms.uSunDir,
    };

    this.rebuildOceanMesh(920, 740);
    preloadCadUnitGeometries();

    this.unsubscribeCadCache = onCadUnitsUpdated(() => {
      if (this.currentInput) {
        this.lastStructuresSig = "";
        this.sync(this.currentInput);
      }
    });
  }

  private allocateHalfFloatSolverTextures(nx: number, nz: number): void {
    const nCells = nx * nz;
    this.texNx = nx;
    this.texNz = nz;
    this.celerisByteBuf = new Uint16Array(nCells * 4);
    this.bathyByteBuf = new Uint16Array(nCells * 4);
    this.seicheByteBuf = new Uint16Array(nCells);
    this.wetMemoryGrid = new Float32Array(nCells);

    if (this.celerisTexture) this.celerisTexture.dispose();
    if (this.bathyHsTexture) this.bathyHsTexture.dispose();
    if (this.seicheTexture) this.seicheTexture.dispose();

    const mkRgbaTex = (buf: Uint16Array, format: THREE.PixelFormat = THREE.RGBAFormat): THREE.DataTexture => {
      const tex = new THREE.DataTexture(buf, nx, nz, format, THREE.HalfFloatType);
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      return tex;
    };

    this.celerisTexture = mkRgbaTex(this.celerisByteBuf);
    this.bathyHsTexture = mkRgbaTex(this.bathyByteBuf);
    this.seicheTexture = mkRgbaTex(this.seicheByteBuf, THREE.RedFormat);

    if (this.sharedUniforms) {
      this.sharedUniforms.uCelerisTex.value = this.celerisTexture;
      this.sharedUniforms.uBathyHsTex.value = this.bathyHsTexture;
      this.waterUniforms.uSeicheTex.value = this.seicheTexture;
      (this.waterUniforms.uTexSize.value as THREE.Vector2).set(nx, nz);
      (this.waterUniforms.uInvTexSize.value as THREE.Vector2).set(1 / nx, 1 / nz);
    }
  }

  private rebuildOceanMesh(lx: number, lz: number): void {
    if (this.waterMesh) {
      this.waterMesh.geometry.dispose();
      this.waterMesh.material.dispose();
      this.waterMesh.removeFromParent();
    }
    disposeSubtree(this.horizonWaterGroup);
    this.horizonWaterGroup.clear();

    const frame = this.currentInput?.solverResult?.header;
    const scientific = this.getVisualModeUniform() > 0 && frame;
    const segsX = scientific ? frame.nx - 1 : Math.min(164, Math.max(120, Math.round(lx * 0.16)));
    const segsZ = scientific ? frame.nz - 1 : Math.min(164, Math.max(120, Math.round(lz * 0.16)));
    const geom = new THREE.PlaneGeometry(lx, lz, segsX, segsZ);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      vertexShader: SPATIAL_OCEAN_VERTEX_SHADER,
      fragmentShader: SPATIAL_OCEAN_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });
    this.waterMesh = new THREE.Mesh(geom, mat);
    this.waterMesh.name = "SPATIAL_OCEAN_SURFACE";
    this.waterMesh.renderOrder = 2;
    this.group.add(this.waterMesh);
    if (scientific) return;
    // 4-strip outer horizon ocean skirt around [±lx/2, ±lz/2] so the sea never ends in a sharp floating box!
    const pad = Math.max(lx, lz) * 1.45;
    const totalW = lx + 2 * pad;
    const addStrip = (w: number, d: number, cx: number, cz: number, sx: number, sz: number) => {
      const sg = new THREE.PlaneGeometry(w, d, sx, sz);
      sg.rotateX(-Math.PI / 2);
      sg.translate(cx, 0, cz);
      const sm = new THREE.Mesh(sg, mat.clone());
      sm.material.uniforms = this.waterUniforms;
      sm.renderOrder = 1;
      this.horizonWaterGroup.add(sm);
    };
    addStrip(totalW, pad, 0, -(lz * 0.5 + pad * 0.5), 44, 18); // South offshore horizon
    addStrip(totalW, pad, 0, lz * 0.5 + pad * 0.5, 44, 18); // North horizon
    addStrip(pad, lz, -(lx * 0.5 + pad * 0.5), 0, 18, 32); // West flank
    addStrip(pad, lz, lx * 0.5 + pad * 0.5, 0, 18, 32); // East flank
  }

  public getArmorCliWarning(ouvrageId: string): string | null {
    return this.armorWarningsByOuvrage.get(ouvrageId) ?? null;
  }

  public getSingularGaugeDiagnostics(): ReturnType<typeof detectSingularSpatialGaugePairs> {
    return this.singularGaugeDiagnostics;
  }

  public getBerthFenderCompressionRatio(): number {
    return this.berthFenderCompressionRatio;
  }

  public getHawserLiveDiagnostics(): {
    readonly count: number;
    readonly tensionMblPct: number;
    readonly colorHex: number;
  } {
    return {
      count: this.dynamicHawsers.length,
      tensionMblPct: this.lastHawserMblPct,
      colorHex: this.lastHawserColorHex,
    };
  }

  public getVisualModeUniform(): number {
    return Number(this.waterUniforms.uVisualMode.value);
  }

  public getLongitudinalProfile(
    ouvrageId: string,
  ): ReadonlyArray<{ readonly sM: number; readonly depthSeaToeM: number; readonly zbCenterM: number }> {
    return this.longitudinalProfilesByOuvrage.get(ouvrageId) ?? [];
  }

  /**
   * Updates or hides the vertical Dual-Datum plumb-line sonde connecting the horizontal
   * engineering reference plane (`datumY`) to the exact seabed elevation (`zbY`) beneath `(xM, zM)`.
   */
  public setPlumbReadout(
    xM: number,
    zM: number,
    datumY: number,
    zbY: number,
    visible: boolean,
  ): void {
    disposeSubtree(this.plumbGroup);
    this.plumbGroup.clear();
    if (!visible) return;

    const linePts = [new THREE.Vector3(xM, datumY, zM), new THREE.Vector3(xM, zbY, zM)];
    const lGeom = new THREE.BufferGeometry().setFromPoints(linePts);
    const lMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    const line = new THREE.Line(lGeom, lMat);
    line.renderOrder = 9;
    this.plumbGroup.add(line);

    const ringGeom = new THREE.RingGeometry(1.1, 1.65, 24);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    const bedRing = new THREE.Mesh(ringGeom, ringMat);
    bedRing.position.set(xM, zbY + 0.08, zM);
    bedRing.renderOrder = 9;
    this.plumbGroup.add(bedRing);
  }

  public sync(input: SpatialDomainSceneSyncInput): void {
    this.currentInput = input;
    const p = input.project;

    this.sharedUniforms.uWetHeightM.value = Math.max(0.9, p.niveauEauZhM + p.hm0LargeM * 0.44);
    this.sharedUniforms.uSwl.value = p.niveauEauZhM;
    this.sharedUniforms.uWaterClarity.value = p.typeProjet === "station_dessalement" ? 1.95 : 1.0;
    this.sharedUniforms.uFogColor.value.setHex(input.polarity === "light" ? 0xcadceb : 0x16293d);

    const isDam = p.typeProjet === "barrage_hydraulique";
    this.sharedUniforms.uIsDamMode.value = isDam ? 1.0 : 0.0;
    if (isDam) {
      const damOuv = p.ouvrages.find((o) => o.famille === "barrage_deversoir") ?? p.ouvrages[0];
      const damZ = damOuv ? damOuv.czM : -12.0;
      const damCrest = damOuv ? damOuv.coteCreteM : 2.2;
      const damHalfX = damOuv ? damOuv.longueurM * 0.5 : 84.0;
      this.sharedUniforms.uDamAxisZ.value = damZ;
      this.waterUniforms.uDamCrestY.value = damCrest;
      this.waterUniforms.uDamHalfSpanX.value = damHalfX;
      this.sharedUniforms.uTailwaterY.value = Math.min(damCrest - 5.8, -3.8);
    } else {
      this.sharedUniforms.uTailwaterY.value = p.niveauEauZhM;
    }

    const bench = input.flatbedBenchmark?.active ? input.flatbedBenchmark : null;
    const effLayer: ExtendedSpatialVisualLayerId =
      input.visualLayerOverride ?? (p.visualLayer as ExtendedSpatialVisualLayerId);

    this.waterUniforms.uHm0Large.value = Math.max(0.2, bench ? bench.hm0M : p.hm0LargeM);
    this.waterUniforms.uTp.value = Math.max(2.0, bench ? bench.tpS : p.tpS);
    this.waterUniforms.uWaveDirRad.value = bench ? Math.PI * 0.5 : (p.dirHouleDeg * Math.PI) / 180;
    const active = !bench && hasHydroLayer(effLayer, input.solverResult) ? effLayer : "realistic";
    const scale = hydroScale(active, p.hm0LargeM);
    const modeChanged = this.getVisualModeUniform() !== scale.mode;
    this.waterUniforms.uVisualMode.value = scale.mode;
    this.waterUniforms.uLayerLimit.value = scale.limit;
    this.sharedUniforms.uDomainMin.value.set(-p.largeurDomaineXM * 0.5, -p.longueurDomaineZM * 0.5);
    this.sharedUniforms.uDomainSize.value.set(p.largeurDomaineXM, p.longueurDomaineZM);

    const grid = scale.mode ? input.solverResult?.header : null;
    const oceanSig = [p.largeurDomaineXM, p.longueurDomaineZM, grid?.nx, grid?.nz].join(":");
    if (oceanSig !== this.lastOceanGeomSig) {
      this.lastOceanGeomSig = oceanSig;
      this.rebuildOceanMesh(p.largeurDomaineXM, p.longueurDomaineZM);
    }
    const relief = Boolean(p.terrain && effLayer === "terrain" && !bench);
    this.waterMesh.visible = !relief;
    this.horizonWaterGroup.visible = !relief && !p.terrain;
    const sectionKey = relief ? p.terrain!.reference.sha256 + ":" + p.coupeXM : "";
    if (sectionKey !== this.sectionKey) {
      this.sectionKey = sectionKey;
      if (this.sectionSite) {
        this.group.remove(this.sectionSite);
        disposeSubtree(this.sectionSite);
      }
      this.sectionSite = relief ? coupeTerrain(p.terrain!, p.coupeXM) : null;
      if (this.sectionSite) this.group.add(this.sectionSite);
    }
    const dredgeSig = JSON.stringify(p.ouvrages
      .filter((o) => o.souilleDragageM !== null)
      .map(o => [o.cxM, o.czM, o.angleDeg, o.longueurM, o.largeurM, o.souilleDragageM]));
    const terrainSig = [
      p.terrain?.reference.sha256, relief,
      bench ? `flatbed-${bench.depthD0M.toFixed(2)}` : p.typeProjet,
      p.largeurDomaineXM.toFixed(1),
      p.longueurDomaineZM.toFixed(1),
      p.profondeurLargeM.toFixed(2),
      p.coteRivageM.toFixed(2),
      p.profondeurBassinPortM.toFixed(2),
      p.niveauEauZhM.toFixed(2),
      p.showIsobaths ? "iso1" : "iso0",
      dredgeSig,
    ].join(":");

    if (terrainSig !== this.lastTerrainSig) {
      this.lastTerrainSig = terrainSig;
      this.rebuildTerrainAndIsobaths(p, bench ? bench.depthD0M : null, relief);
    }

    if (bench) {
      this.lem3PrevSnapshot = null;
      this.lem3CurrResult = null;
      this.lastHydroObj = null;
      this.uploadAnalyticalHydroFallback(p, bench.depthD0M, bench.hm0M);
    } else if (input.solverResult && (input.solverResult !== this.lastHydroObj || modeChanged)) {
      this.lastHydroObj = input.solverResult;
      this.ingestSolverHydroResult(p, input.solverResult, input.arrivalPerfMs);
    } else if (!input.solverResult) {
      this.lastHydroObj = null;
      this.lem3PrevSnapshot = null;
      this.lem3CurrResult = null;
      this.uploadAnalyticalHydroFallback(p, null, null);
    }

    const structSig = JSON.stringify({
      site: p.terrain?.reference.sha256,
      flatbed: Boolean(bench),
      typeProjet: p.typeProjet,
      domX: p.largeurDomaineXM,
      domZ: p.longueurDomaineZM,
      profPort: p.profondeurBassinPortM,
      profLarge: p.profondeurLargeM,
      coteRivage: p.coteRivageM,
      swl: p.niveauEauZhM,
      ouvrages: bench ? [] : p.ouvrages,
    });

    if (structSig !== this.lastStructuresSig) {
      this.lastStructuresSig = structSig;
      this.rebuildAllStructures(bench ? { ...p, ouvrages: [] } : p);
    }

    if (bench) {
      if (this.lastGaugesSig !== "__bench_off__") {
        this.lastGaugesSig = "__bench_off__";
        disposeSubtree(this.gaugesGroup);
        this.gaugesGroup.clear();
        this.gaugeCollarNodes.clear();
        this.gaugePickTargets = [];
        this.singularGaugeDiagnostics = {
          singularGaugeIds: new Set(),
          severityByGaugeId: new Map(),
          pairs: [],
        };
      }
      const benchSig = JSON.stringify({
        d0: bench.depthD0M,
        hm0: bench.hm0M,
        tp: bench.tpS,
        swl: p.niveauEauZhM,
        sondes: bench.result?.sondes.map((s) => [s.id, s.abscisse_x_m, s.energie_j_m2]) ?? null,
        cible: bench.result?.energie_cible_j_m2 ?? null,
      });
      if (benchSig !== this.lastBenchmarkSig) {
        this.lastBenchmarkSig = benchSig;
        this.rebuildBenchmark20Probes3D(p, bench);
      }
      disposeSubtree(this.gizmoGroup);
      this.gizmoGroup.clear();
      this.gizmoPickTargets = [];
      this.gizmoScreenScaleNodes = [];
      this.syncVessel({ ...p, modules: { ...p.modules, navire6DOF: false } }, null);
      return;
    }

    if (this.lastBenchmarkSig !== "") {
      this.lastBenchmarkSig = "";
      this.benchmarkAnimatedCollars = [];
      disposeSubtree(this.benchmarkGroup);
      this.benchmarkGroup.clear();
    }

    const gauges = input.waveGauges ?? [];
    const gaugesSig = JSON.stringify({
      site: p.terrain?.reference.sha256, dredgeSig,
      gauges,
      tpS: p.tpS,
      dir: p.dirHouleDeg,
      swl: p.niveauEauZhM,
      d0: p.profondeurLargeM,
    });
    if (gaugesSig !== this.lastGaugesSig) {
      this.lastGaugesSig = gaugesSig;
      this.rebuildWaveGauges(p, gauges);
    }
    this.updateGaugeCollars(p, input.solverResult);

    this.rebuildSelectionGizmo(p, input.selectedTarget, input.hoveredTarget);
    this.syncVessel(p, input.solverResult);
  }

  private captureCurrentLem3Snapshot(
    res: Domain2DBinaryResult,
    alpha: number,
  ): Lem3InterpolationSnapshot {
    const nx = res.header.nx;
    const nz = res.header.nz;
    const nCells = nx * nz;
    const prev = this.lem3PrevSnapshot;
    const canBlend = Boolean(prev && prev.nx === nx && prev.nz === nz && alpha < 0.999);
    const t = Math.max(0, Math.min(1, alpha));

    const etaZhM = new Float32Array(nCells);
    const uxMps = new Float32Array(nCells);
    const uzMps = new Float32Array(nCells);
    const foam = new Float32Array(nCells);
    const etaSeicheM = new Float32Array(nCells);

    for (let i = 0; i < nCells; i += 1) {
      const eCur = res.eta_inst_m[i];
      const uxCur = res.u_x_m_s ? res.u_x_m_s[i] : 0;
      const uzCur = res.u_z_m_s ? res.u_z_m_s[i] : 0;
      const fCur = res.ecume_intensite ? res.ecume_intensite[i] : res.deferlement_masque[i];
      const sCur = res.etaSeicheGrid?.[i] ?? 0;

      if (canBlend && prev) {
        etaZhM[i] = prev.etaZhM[i] + (eCur - prev.etaZhM[i]) * t;
        uxMps[i] = prev.uxMps[i] + (uxCur - prev.uxMps[i]) * t;
        uzMps[i] = prev.uzMps[i] + (uzCur - prev.uzMps[i]) * t;
        foam[i] = prev.foam[i] + (fCur - prev.foam[i]) * t;
        etaSeicheM[i] = prev.etaSeicheM[i] + (sCur - prev.etaSeicheM[i]) * t;
      } else {
        etaZhM[i] = eCur;
        uxMps[i] = uxCur;
        uzMps[i] = uzCur;
        foam[i] = fCur;
        etaSeicheM[i] = sCur;
      }
    }

    const gaugeEtaById = new Map<number, number>();
    if (res.header.mesures_jauges) {
      for (const m of res.header.mesures_jauges) {
        const prevEta = canBlend && prev ? prev.gaugeEtaById.get(m.id) : undefined;
        gaugeEtaById.set(
          m.id,
          typeof prevEta === "number" ? prevEta + (m.eta_zh_m - prevEta) * t : m.eta_zh_m,
        );
      }
    }

    const pose6dof = interpolateLem3Pose6Dof(
      canBlend && prev ? prev.pose6dof : null,
      res.header.pose_navire_6dof,
      t,
    );

    return {
      nx,
      nz,
      tempsFinalS: res.header.temps_final_s,
      etaZhM,
      uxMps,
      uzMps,
      foam,
      etaSeicheM,
      gaugeEtaById,
      pose6dof,
    };
  }

  private ingestSolverHydroResult(
    p: SpatialDomainProjectConfig,
    res: Domain2DBinaryResult,
    arrivalPerfMs?: number,
  ): void {
    const isLem3 = Boolean(res.is_lem3_celeris && res.u_x_m_s && res.u_z_m_s);
    const nowMs =
      typeof arrivalPerfMs === "number" && Number.isFinite(arrivalPerfMs)
        ? arrivalPerfMs
        : typeof performance !== "undefined"
          ? performance.now()
          : 0;

    if (
      isLem3 &&
      this.getVisualModeUniform() === 0 &&
      this.lem3CurrResult &&
      this.lem3CurrResult.header.celeris_session_id === res.header.celeris_session_id &&
      this.lem3CurrResult.header.temps_final_s < res.header.temps_final_s &&
      this.lem3CurrResult.header.nx === res.header.nx &&
      this.lem3CurrResult.header.nz === res.header.nz
    ) {
      const prevSnap = this.captureCurrentLem3Snapshot(this.lem3CurrResult, this.lem3Alpha);
      const wallDeltaSec =
        this.lem3LastArrivalMs !== null ? (nowMs - this.lem3LastArrivalMs) * 0.001 : 0;
      const physDeltaSec = Math.max(0.04, res.header.temps_final_s - prevSnap.tempsFinalS);
      this.lem3PrevSnapshot = prevSnap;
      this.lem3CurrResult = res;
      this.lem3LastArrivalMs = nowMs;
      this.lem3SpanSec =
        wallDeltaSec >= 0.025 && wallDeltaSec <= 2.5 ? wallDeltaSec : Math.min(2.5, physDeltaSec);
      this.lem3ElapsedSec = 0;
      this.lem3Alpha = 0;
      this.uploadHydroTexture(p, res, 0);
      return;
    }

    this.lem3PrevSnapshot = null;
    this.lem3CurrResult = isLem3 ? res : null;
    this.lem3LastArrivalMs = nowMs;
    this.lem3SpanSec = 0.5;
    this.lem3ElapsedSec = 0.5;
    this.lem3Alpha = 1.0;
    this.uploadHydroTexture(p, res, 1.0);
  }

  private uploadHydroTexture(
    p: SpatialDomainProjectConfig,
    res: Domain2DBinaryResult,
    alpha = 1.0,
  ): void {
    const nx = res.header.nx;
    const nz = res.header.nz;
    const nCells = nx * nz;
    if (nCells <= 0 || res.hs_champ_m.length < nCells) return;

    if (nx !== this.texNx || nz !== this.texNz) {
      this.allocateHalfFloatSolverTextures(nx, nz);
    }

    const isLem3 = Boolean(res.is_lem3_celeris && res.u_x_m_s && res.u_z_m_s);
    this.waterUniforms.uIsCeleris.value = isLem3 ? 1.0 : 0.0;

    const prevSnap =
      isLem3 &&
      this.lem3PrevSnapshot &&
      this.lem3PrevSnapshot.nx === nx &&
      this.lem3PrevSnapshot.nz === nz &&
      alpha < 0.9999
        ? this.lem3PrevSnapshot
        : null;
    const t = Math.max(0, Math.min(1, alpha));

    const dirRad = (p.dirHouleDeg * Math.PI) / 180;
    const dirX = Math.sin(dirRad);
    const dirZ = Math.cos(dirRad);
    const swl = p.niveauEauZhM;

    const half = THREE.DataUtils.toHalfFloat;

    for (let iz = 0; iz < nz; iz += 1) {
      for (let ix = 0; ix < nx; ix += 1) {
        const i = iz * nx + ix;
        const zb = res.zb_fond_m[i];
        const hs = Math.max(0, res.hs_champ_m[i]);
        const baseLvl = Math.max(swl, zb);
        const rawEtaZh = prevSnap
          ? prevSnap.etaZhM[i] + (res.eta_inst_m[i] - prevSnap.etaZhM[i]) * t
          : res.eta_inst_m[i];
        const etaRel = rawEtaZh - baseLvl;

        const rawUx = res.u_x_m_s ? res.u_x_m_s[i] : res.vitesse_m_s[i] * dirX;
        const rawUz = res.u_z_m_s ? res.u_z_m_s[i] : res.vitesse_m_s[i] * dirZ;
        const ux = prevSnap ? prevSnap.uxMps[i] + (rawUx - prevSnap.uxMps[i]) * t : rawUx;
        const uz = prevSnap ? prevSnap.uzMps[i] + (rawUz - prevSnap.uzMps[i]) * t : rawUz;

        const rawFoam = Math.max(
          0,
          Math.min(1, res.ecume_intensite ? res.ecume_intensite[i] : res.deferlement_masque[i]),
        );
        const foam = prevSnap ? prevSnap.foam[i] + (rawFoam - prevSnap.foam[i]) * t : rawFoam;

        const filtered = res.etaSeicheGrid?.[i] ?? 0;
        const etaSeiche = prevSnap
          ? prevSnap.etaSeicheM[i] + (filtered - prevSnap.etaSeicheM[i]) * t
          : filtered;
        this.seicheByteBuf[i] = half(etaSeiche);

        // Detect steep emergent structure toes/walls so waves splash with white foam along armor & roundheads!
        const zbE = res.zb_fond_m[iz * nx + Math.min(nx - 1, ix + 1)];
        const zbW = res.zb_fond_m[iz * nx + Math.max(0, ix - 1)];
        const zbN = res.zb_fond_m[Math.min(nz - 1, iz + 1) * nx + ix];
        const zbS = res.zb_fond_m[Math.max(0, iz - 1) * nx + ix];
        const maxJump = Math.max(
          Math.abs(zbE - zb),
          Math.abs(zbW - zb),
          Math.abs(zbN - zb),
          Math.abs(zbS - zb),
        );
        const structSplash = zb < swl + 0.5 && maxJump > 1.8 ? Math.min(1.0, (maxJump - 1.5) / 5.0) : 0.0;

        const instSurf = baseLvl + etaRel;
        this.wetMemoryGrid[i] = Math.max(instSurf, this.wetMemoryGrid[i] * 0.992 + swl * 0.008);

        const cOff = i * 4;
        this.celerisByteBuf[cOff] = half(etaRel);
        this.celerisByteBuf[cOff + 1] = half(ux);
        this.celerisByteBuf[cOff + 2] = half(uz);
        this.celerisByteBuf[cOff + 3] = half(foam);
        this.bathyByteBuf[cOff] = half(zb);
        this.bathyByteBuf[cOff + 1] = half(hs);
        this.bathyByteBuf[cOff + 2] = half(this.wetMemoryGrid[i]);
        this.bathyByteBuf[cOff + 3] = half(structSplash);
      }
    }

    this.celerisTexture.needsUpdate = true;
    this.bathyHsTexture.needsUpdate = true;
    this.seicheTexture.needsUpdate = true;
  }

  private uploadAnalyticalHydroFallback(
    p: SpatialDomainProjectConfig,
    constantDepthOverrideM: number | null,
    hm0OverrideM: number | null,
  ): void {
    const nx = 64;
    const nz = 64;
    if (nx !== this.texNx || nz !== this.texNz) {
      this.allocateHalfFloatSolverTextures(nx, nz);
    }
    this.waterUniforms.uIsCeleris.value = 0.0;

    const half = THREE.DataUtils.toHalfFloat;
    const xMin = -p.largeurDomaineXM * 0.5;
    const zMin = -p.longueurDomaineZM * 0.5;
    const dx = p.largeurDomaineXM / (nx - 1);
    const dz = p.longueurDomaineZM / (nz - 1);
    const hm0Ref = hm0OverrideM !== null ? hm0OverrideM : p.hm0LargeM;

    for (let iz = 0; iz < nz; iz += 1) {
      const z = zMin + iz * dz;
      for (let ix = 0; ix < nx; ix += 1) {
        const x = xMin + ix * dx;
        const idx = iz * nx + ix;
        const zb =
          constantDepthOverrideM !== null
            ? p.niveauEauZhM - constantDepthOverrideM
            : evaluateBathymetryNatural1_1(p, x, z);
        const depth = Math.max(0, p.niveauEauZhM - zb);
        const hs =
          constantDepthOverrideM !== null
            ? hm0Ref
            : depth > 0.04
              ? Math.min(hm0Ref, 0.78 * depth)
              : 0;
        const foam =
          constantDepthOverrideM !== null
            ? 0
            : depth > 0.04 && hm0Ref > 0.78 * depth
              ? 0.65
              : 0;
        const cOff = idx * 4;
        this.celerisByteBuf[cOff] = 0;
        this.celerisByteBuf[cOff + 1] = 0;
        this.celerisByteBuf[cOff + 2] = 0;
        this.celerisByteBuf[cOff + 3] = half(foam);
        this.bathyByteBuf[cOff] = half(zb);
        this.bathyByteBuf[cOff + 1] = half(hs);
        this.bathyByteBuf[cOff + 2] = half(p.niveauEauZhM + hs * 0.45);
        this.bathyByteBuf[cOff + 3] = 0;
        this.seicheByteBuf[idx] = 0;
      }
    }
    this.celerisTexture.needsUpdate = true;
    this.bathyHsTexture.needsUpdate = true;
    this.seicheTexture.needsUpdate = true;
  }

  private rebuildTerrainAndIsobaths(
    p: SpatialDomainProjectConfig,
    constantFlatDepthD0M: number | null = null,
    relief = false,
  ): void {
    disposeSubtree(this.terrainGroup);
    this.terrainGroup.clear();
    disposeSubtree(this.isobathsGroup);
    this.isobathsGroup.clear();

    // Subdivide whole survey intervals so every measured node is a vertex.
    const segments = (n: number) => (n - 1) * Math.ceil(120 / (n - 1));
    const nx = p.terrain ? segments(p.terrain.reference.nx) : 148;
    const nz = p.terrain ? segments(p.terrain.reference.nz) : 148;
    const geom = new THREE.PlaneGeometry(p.largeurDomaineXM, p.longueurDomaineZM, nx, nz);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.getAttribute("position") as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const cDeep = new THREE.Color(0x1f3140);
    const cShelf = new THREE.Color(0x3a5260);
    const cSurfSand = new THREE.Color(0xb2a280);
    const cDryBeach = new THREE.Color(0xcab996);
    const cCoastalHill = new THREE.Color(0x4a5746);
    const cPortApron = new THREE.Color(0x494f54);
    const tmp = new THREE.Color();

    const gridDepth = new Float32Array((nx + 1) * (nz + 1));
    const gridY = new Float32Array((nx + 1) * (nz + 1));

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y =
        constantFlatDepthD0M !== null
          ? p.niveauEauZhM - constantFlatDepthD0M
          : evaluateBathymetryNatural1_1(p, x, z);
      pos.setY(i, y);
      gridY[i] = y;
      const depth = p.niveauEauZhM - y;
      gridDepth[i] = depth;

      if (relief && p.terrain) {
        couleurRelief(tmp, y, p.terrain);
      } else if (depth <= -1.2) {
        if (p.typeProjet === "port_maritime" && y < 6.5) {
          tmp.copy(cPortApron);
        } else {
          tmp.copy(cDryBeach).lerp(cCoastalHill, Math.min(1, (-depth - 1.2) / 5.5));
        }
      } else if (depth <= 0.35) {
        tmp.copy(cDryBeach);
      } else if (depth <= 3.5) {
        tmp.copy(cSurfSand).lerp(cShelf, Math.max(0, (depth - 0.9) / 2.6));
      } else if (depth <= 22.0) {
        tmp.copy(cShelf).lerp(cDeep, (depth - 3.5) / 18.5);
      } else {
        tmp.copy(cDeep);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.02,
    });
    if (!relief) applyCoastalBiplanarAndCausticsShader(mat, this.sharedUniforms, { grainScale: 0.85 });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.receiveShadow = true;
    mesh.name = "SPATIAL_BATHYMETRY_MESH";
    this.terrainGroup.add(mesh);
    if (p.terrain) {
      let bottom = p.terrain.reference.min_zh_m;
      for (const y of gridY) bottom = Math.min(bottom, y);
      this.terrainGroup.add(trancheRelief(pos, nx, nz, bottom - Math.max(1, p.longueurDomaineZM * 0.018)));
      if (p.showIsobaths) this.buildBathymetricContours(p, nx, nz, gridDepth, gridY);
      return;
    }

    // Seamless outer coastal/valley terrain skirt around [±Lx/2, ±Lz/2] so land & seabed never float in void
    const halfX = p.largeurDomaineXM * 0.5;
    const halfZ = p.longueurDomaineZM * 0.5;
    const pad = Math.max(p.largeurDomaineXM, p.longueurDomaineZM) * 1.45;
    const addTerrainSkirtStrip = (
      w: number,
      d: number,
      cx: number,
      cz: number,
      sx: number,
      sz: number,
    ) => {
      const sg = new THREE.PlaneGeometry(w, d, sx, sz);
      sg.rotateX(-Math.PI / 2);
      sg.translate(cx, 0, cz);
      const spPos = sg.getAttribute("position") as THREE.BufferAttribute;
      const spCol = new Float32Array(spPos.count * 3);
      for (let k = 0; k < spPos.count; k += 1) {
        const wx = spPos.getX(k);
        const wz = spPos.getZ(k);
        const clampX = Math.max(-halfX, Math.min(halfX, wx));
        const clampZ = Math.max(-halfZ, Math.min(halfZ, wz));
        const distOut = Math.hypot(wx - clampX, wz - clampZ);
        const edgeY =
          constantFlatDepthD0M !== null
            ? p.niveauEauZhM - constantFlatDepthD0M
            : evaluateBathymetryNatural1_1(p, clampX, clampZ);
        // Gentle inland hill rise on dry shore, slight shelf continuation offshore
        const ySkirt =
          constantFlatDepthD0M !== null
            ? edgeY
            : edgeY > p.niveauEauZhM + 0.5
              ? edgeY + Math.min(9.5, distOut * 0.018)
              : edgeY - Math.min(6.0, distOut * 0.008);
        spPos.setY(k, ySkirt);
        const dp = p.niveauEauZhM - ySkirt;
        if (dp <= -1.2) {
          if (p.typeProjet === "port_maritime") {
            tmp.copy(cPortApron).lerp(cCoastalHill, Math.min(1, distOut / 260));
          } else {
            tmp.copy(cDryBeach).lerp(cCoastalHill, Math.min(1, (-dp - 1.2) / 5.5));
          }
        } else if (dp <= 0.35) {
          tmp.copy(cDryBeach);
        } else {
          tmp.copy(cShelf).lerp(cDeep, Math.min(1, Math.max(0, (dp - 3.5) / 18.5)));
        }
        const fogBlend = Math.min(0.85, distOut / (pad * 0.95));
        tmp.lerp(this.sharedUniforms.uFogColor.value, fogBlend);
        spCol[k * 3] = tmp.r;
        spCol[k * 3 + 1] = tmp.g;
        spCol[k * 3 + 2] = tmp.b;
      }
      sg.setAttribute("color", new THREE.BufferAttribute(spCol, 3));
      sg.computeVertexNormals();
      const sMesh = new THREE.Mesh(sg, mat);
      sMesh.name = "SPATIAL_HORIZON_TERRAIN_STRIP";
      this.terrainGroup.add(sMesh);
    };
    const totalW = p.largeurDomaineXM + 2 * pad;
    addTerrainSkirtStrip(totalW, pad, 0, -(halfZ + pad * 0.5), 32, 12);
    addTerrainSkirtStrip(totalW, pad, 0, halfZ + pad * 0.5, 32, 12);
    addTerrainSkirtStrip(pad, p.longueurDomaineZM, -(halfX + pad * 0.5), 0, 12, 24);
    addTerrainSkirtStrip(pad, p.longueurDomaineZM, halfX + pad * 0.5, 0, 12, 24);

    if (p.showIsobaths && constantFlatDepthD0M === null) {
      this.buildBathymetricContours(p, nx, nz, gridDepth, gridY);
    }
  }

  private buildBathymetricContours(
    p: SpatialDomainProjectConfig,
    nx: number,
    nz: number,
    gridDepth: Float32Array,
    gridY: Float32Array,
  ): void {
    const levels = p.terrain ? [0, 1, 2, 5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200] :
      p.profondeurLargeM <= 14
        ? [0.5, 1.0, 1.3, 2.0, 3.5, 5.0, 8.0, 12.0]
        : [1.0, 1.3, 2.5, 5.0, 10.0, 15.0, 20.0, 30.0, 50.0, 80.0];

    const xMin = -p.largeurDomaineXM * 0.5;
    const zMin = -p.longueurDomaineZM * 0.5;
    const dx = p.largeurDomaineXM / nx;
    const dz = p.longueurDomaineZM / nz;
    const cols = nx + 1;

    for (const targetD of levels) {
      if (!p.terrain && targetD > p.profondeurLargeM * 0.98) continue;
      const segs: number[] = [];

      for (let iz = 0; iz < nz; iz += 1) {
        for (let ix = 0; ix < nx; ix += 1) {
          const i00 = iz * cols + ix;
          const i10 = i00 + 1;
          const i01 = (iz + 1) * cols + ix;
          const i11 = i01 + 1;

          const d00 = gridDepth[i00] - targetD;
          const d10 = gridDepth[i10] - targetD;
          const d01 = gridDepth[i01] - targetD;
          const d11 = gridDepth[i11] - targetD;

          const x0 = xMin + ix * dx;
          const z0 = zMin + iz * dz;
          const pts: Array<[number, number, number]> = [];

          const interpEdge = (
            da: number,
            db: number,
            xa: number,
            za: number,
            ya: number,
            xb: number,
            zb: number,
            yb: number,
          ) => {
            if ((da <= 0 && db > 0) || (da > 0 && db <= 0)) {
              const t = da / (da - db);
              pts.push([xa + t * (xb - xa), ya + t * (yb - ya) + 0.12, za + t * (zb - za)]);
            }
          };

          interpEdge(d00, d10, x0, z0, gridY[i00], x0 + dx, z0, gridY[i10]);
          interpEdge(d10, d11, x0 + dx, z0, gridY[i10], x0 + dx, z0 + dz, gridY[i11]);
          interpEdge(d11, d01, x0 + dx, z0 + dz, gridY[i11], x0, z0 + dz, gridY[i01]);
          interpEdge(d01, d00, x0, z0 + dz, gridY[i01], x0, z0, gridY[i00]);

          if (pts.length >= 2) {
            segs.push(pts[0][0], pts[0][1], pts[0][2], pts[1][0], pts[1][1], pts[1][2]);
            if (pts.length === 4) segs.push(...pts[2], ...pts[3]);
          }
        }
      }

      if (segs.length >= 6) {
        const lGeom = new THREE.BufferGeometry();
        lGeom.setAttribute("position", new THREE.Float32BufferAttribute(segs, 3));
        const isShallowTarget = Math.abs(targetD - 1.0) < 0.05 || Math.abs(targetD - 1.3) < 0.05;
        const lMat = new THREE.LineBasicMaterial({
          color: targetD === 0 ? 0xffffff : p.terrain ? 0x103652 : isShallowTarget ? 0xfbbf24 : 0x7dd3fc,
          transparent: true,
          opacity: targetD === 0 ? 0.98 : p.terrain ? 0.64 : isShallowTarget ? 0.78 : 0.34,
        });
        const lines = new THREE.LineSegments(lGeom, lMat);
        lines.name = `ISOBATH_${targetD.toFixed(1)}M`;
        lines.renderOrder = 3;
        this.isobathsGroup.add(lines);
      }
    }
  }

  private createQuaternionInstancedArmorMesh(
    baseGeom: THREE.BufferGeometry,
    bucket: CompactInstanceBucketBuffers,
    baseHex: number,
    isRock: boolean,
  ): THREE.Mesh {
    const instGeom = new THREE.InstancedBufferGeometry();
    instGeom.index = baseGeom.index;
    const posAttr = baseGeom.getAttribute("position");
    const normAttr = baseGeom.getAttribute("normal");
    if (posAttr) instGeom.setAttribute("position", posAttr);
    if (normAttr) instGeom.setAttribute("normal", normAttr);
    instGeom.instanceCount = bucket.count;

    instGeom.setAttribute("aPosScale", new THREE.InstancedBufferAttribute(bucket.posScale, 4));
    instGeom.setAttribute("aQuat", new THREE.InstancedBufferAttribute(bucket.quat, 4));
    instGeom.setAttribute("aMeta", new THREE.InstancedBufferAttribute(bucket.meta, 1));

    // Compute accurate bounding sphere encompassing all instances so frustum culling never clips early
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < bucket.count; i += 1) {
      const x = bucket.posScale[i * 4];
      const y = bucket.posScale[i * 4 + 1];
      const z = bucket.posScale[i * 4 + 2];
      const r = bucket.posScale[i * 4 + 3] * 1.5;
      if (x - r < minX) minX = x - r;
      if (y - r < minY) minY = y - r;
      if (z - r < minZ) minZ = z - r;
      if (x + r > maxX) maxX = x + r;
      if (y + r > maxY) maxY = y + r;
      if (z + r > maxZ) maxZ = z + r;
    }
    if (Number.isFinite(minX)) {
      const cx = 0.5 * (minX + maxX);
      const cy = 0.5 * (minY + maxY);
      const cz = 0.5 * (minZ + maxZ);
      const rad = Math.max(4.0, Math.hypot(maxX - cx, maxY - cy, maxZ - cz));
      instGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), rad);
    }

    const armorMat = new THREE.MeshStandardMaterial({
      color: baseHex,
      roughness: isRock ? 0.89 : 0.77,
      metalness: 0.03,
    });
    applyCoastalBiplanarAndCausticsShader(armorMat, this.sharedUniforms, {
      grainScale: isRock ? 2.4 : 1.7,
      useQuaternionInstancing: true,
    });

    const mesh = new THREE.Mesh(instGeom, armorMat);
    // Core corridor casts the macro embankment shadow; skipping per-instance shadow pass on 1900+ units
    // doubles frame rate on Intel HD 4600 / GeForce GT 740M!
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
  }

  private rebuildAllStructures(
    p: SpatialDomainProjectConfig,
  ): void {
    disposeSubtree(this.structuresGroup);
    this.structuresGroup.clear();
    this.pickTargetsByOuvrage.clear();
    this.armorWarningsByOuvrage.clear();
    this.longitudinalProfilesByOuvrage.clear();
    this.quayFenderSets.clear();
    this.berthFenderCompressionRatio = 0;

    // 1. Build stitched landward terminal aprons (`terre-pleins`), coping beams, bollards & fenders for all quays
    const stitchedAprons = buildStitchedQuayAprons(p);
    const apronByOuvrageId = new Map(stitchedAprons.map((a) => [a.ouvrageId, a]));

    const bollardGeom = new THREE.CylinderGeometry(0.26, 0.34, 0.82, 12);
    const bollardCapGeom = new THREE.CylinderGeometry(0.42, 0.30, 0.18, 12);
    bollardCapGeom.translate(0, 0.44, 0);
    const bollardMat = new THREE.MeshStandardMaterial({
      color: 0x262b30,
      roughness: 0.45,
      metalness: 0.65,
    });

    const fenderConeGeom = new THREE.CylinderGeometry(0.48, 0.72, 1.05, 14);
    fenderConeGeom.rotateX(Math.PI / 2);
    const fenderPanelGeom = new THREE.BoxGeometry(1.35, 2.1, 0.22);
    fenderPanelGeom.translate(0, 0, 0.56);
    const fenderMat = new THREE.MeshStandardMaterial({
      color: 0x181c20,
      roughness: 0.72,
      metalness: 0.12,
    });

    for (let idx = 0; idx < p.ouvrages.length; idx += 1) {
      const ouv = p.ouvrages[idx];
      const pickMeshes: THREE.Object3D[] = [];
      const root = this.buildSingleOuvrage3D(
        p,
        ouv,
        idx,
        null,
        apronByOuvrageId.get(ouv.id) ?? null,
        bollardGeom,
        bollardCapGeom,
        bollardMat,
        fenderConeGeom,
        fenderPanelGeom,
        fenderMat,
        pickMeshes,
      );
      root.userData.ouvrageId = ouv.id;
      root.traverse((child) => {
        child.userData.ouvrageId = ouv.id;
      });
      this.structuresGroup.add(root);
      this.pickTargetsByOuvrage.set(ouv.id, pickMeshes);
    }
  }

  private buildSingleOuvrage3D(
    p: SpatialDomainProjectConfig,
    ouv: SpatialOuvrageItem,
    seedIdx: number,
    tintHex: number | null,
    stitchedApron: ReturnType<typeof buildStitchedQuayAprons>[number] | null,
    bollardGeom: THREE.BufferGeometry,
    bollardCapGeom: THREE.BufferGeometry,
    bollardMat: THREE.Material,
    fenderConeGeom: THREE.BufferGeometry,
    fenderPanelGeom: THREE.BufferGeometry,
    fenderMat: THREE.Material,
    pickMeshesOut: THREE.Object3D[],
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = `OUVRAGE_3D_${ouv.id}`;

    // 1. Curvilinear Multi-Segment Embankment Structures (DigueTalus, EpiBriseLames, PlageAbsorbante)
    if (
      ouv.famille === "digue_talus" ||
      ouv.famille === "epi_brise_lames" ||
      ouv.famille === "plage_absorbante"
    ) {
      const corridor = buildCoastalCorridorGeometry(p, ouv);
      this.longitudinalProfilesByOuvrage.set(ouv.id, corridor.longitudinalProfile);

      const coreMat = new THREE.MeshStandardMaterial({
        color: tintHex !== null ? tintHex : 0x393c3c,
        roughness: 0.94,
        metalness: 0.02,
      });
      applyCoastalBiplanarAndCausticsShader(coreMat, this.sharedUniforms, { grainScale: 2.75 });
      const coreMesh = new THREE.Mesh(corridor.coreAndFoundationGeometry, coreMat);
      coreMesh.castShadow = true;
      coreMesh.receiveShadow = true;
      coreMesh.name = `CORRIDOR_CORE_${ouv.id}`;
      group.add(coreMesh);
      pickMeshesOut.push(coreMesh);

      if (corridor.crownWallGeometry) {
        const crownMat = new THREE.MeshStandardMaterial({
          color: tintHex !== null ? tintHex : 0x777570,
          roughness: 0.74,
          metalness: 0.04,
        });
        applyCoastalBiplanarAndCausticsShader(crownMat, this.sharedUniforms, {
          grainScale: 1.25,
          concreteJointGridM: 6.0,
        });
        const crownMesh = new THREE.Mesh(corridor.crownWallGeometry, crownMat);
        crownMesh.castShadow = true;
        crownMesh.receiveShadow = true;
        crownMesh.name = `CORRIDOR_CROWN_${ouv.id}`;
        group.add(crownMesh);
        pickMeshesOut.push(crownMesh);
      }

      const effectiveArmorKind: BreakwaterArmorKind =
        ouv.famille === "plage_absorbante" ? "roche_voronoi" : ouv.armorKind;
      const isRock = effectiveArmorKind === "roche_voronoi";

      const packed: PackedArmorTransferBundle = packCurvilinearCorridorArmor({
        stations: corridor.stations,
        crestY: ouv.coteCreteM - 0.18,
        halfCrestM: Math.max(1.6, ouv.largeurM * 0.5),
        cotAlpha: Math.max(1.25, ouv.cotAlpha),
        dnM: Math.max(0.7, ouv.dn50M),
        armorKind: effectiveArmorKind,
        startExposedTip: corridor.startExposedTip,
        endExposedTip: corridor.endExposedTip,
        swlM: p.niveauEauZhM,
        hasCrownWall: Boolean(corridor.crownWallGeometry),
        maxInstances: 3100,
        seed: 4100 + seedIdx * 137,
      });

      if (packed.cliRowLimitWarning) {
        this.armorWarningsByOuvrage.set(ouv.id, packed.cliRowLimitWarning);
      }

      const blockMap: Record<
        Exclude<BreakwaterArmorKind, "roche_voronoi">,
        "antifer" | "accropode" | "tetrapode"
      > = {
        antifer: "antifer",
        accropode: "accropode",
        tetrapode: "tetrapode",
      };

      for (const bucket of packed.buckets) {
        if (bucket.count <= 0) continue;
        const unitGeom = isRock
          ? getScaledVoronoiRockGeometry(bucket.variantIndex, 1.0)
          : getScaledArmorUnitGeometry(
              blockMap[effectiveArmorKind as Exclude<BreakwaterArmorKind, "roche_voronoi">],
              1.0,
            );
        const baseHex =
          tintHex !== null
            ? tintHex
            : isRock
              ? bucket.variantIndex === 0
                ? 0x7d8389
                : bucket.variantIndex === 1
                  ? 0x6d747b
                  : 0x5f666d
              : 0x706e69;

        const instMesh = this.createQuaternionInstancedArmorMesh(unitGeom, bucket, baseHex, isRock);
        instMesh.name = `ARMOR_QUAT_${ouv.id}_${bucket.variantIndex}`;
        group.add(instMesh);
      }

      return group;
    }

    // 2. OpenCASCADE B-Rep Modular Structures (Quais Jarlan/Pieux/Plein, DigueCaisson, PriseDessalement, BarrageDeversoir)
    const isQuay = isQuayStructureFamille(ouv.famille);
    const qFrame = isQuay ? resolveQuayFrame2D(p, ouv) : null;
    const rad = (ouv.angleDeg * Math.PI) / 180;
    const cosA = qFrame ? qFrame.tangentX : Math.cos(rad);
    const sinA = qFrame ? qFrame.tangentZ : Math.sin(rad);
    const halfL = Math.max(4.0, ouv.longueurM * 0.5);
    const zbStart = evaluateBathymetryNatural1_1(p, ouv.cxM - halfL * cosA, ouv.czM - halfL * sinA);
    const zbCenter = evaluateBathymetryNatural1_1(p, ouv.cxM, ouv.czM);
    const zbEnd = evaluateBathymetryNatural1_1(p, ouv.cxM + halfL * cosA, ouv.czM + halfL * sinA);
    const toeMinY = Math.min(zbStart, zbCenter, zbEnd) - 0.6;

    const holder = new THREE.Group();
    if (qFrame) {
      const basisMat = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(qFrame.tangentX, 0, qFrame.tangentZ),
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(qFrame.berthNx, 0, qFrame.berthNz),
      );
      holder.quaternion.setFromRotationMatrix(basisMat);
      holder.position.set(ouv.cxM, 0, ouv.czM);
    } else {
      holder.position.set(ouv.cxM, 0, ouv.czM);
      holder.rotation.y = Math.PI - rad;
    }
    group.add(holder);

    const cadKind = mapFamilleToCadKind(ouv.famille);
    if (ouv.famille === "prise_dessalement") {
      const mod = cadKind ? cloneCachedQuayModule(cadKind) : null;
      if (mod) {
        const sx = Math.max(0.75, ouv.largeurM / 15.0);
        const sz = Math.max(0.85, ouv.longueurM / 22.0);
        mod.position.set(0, ouv.coteCreteM, 0);
        mod.scale.set(sx, sx, sz);
        this.decorateCadSubtree(mod, tintHex, pickMeshesOut);
        holder.add(mod);
      } else {
        this.buildFallbackEngineeringSolid(holder, ouv, toeMinY, tintHex, pickMeshesOut);
      }
      return group;
    }

    const moduleSpan = 24.0;
    const nModules = Math.max(1, Math.ceil(ouv.longueurM / moduleSpan));
    const widthScale = Math.max(0.45, ouv.largeurM / 18.0);
    const yOffset = ouv.famille === "barrage_deversoir" ? ouv.coteCreteM : ouv.coteCreteM - 4.5;
    // In `quay_*_1_1.glb`, Z_gltf spans [-18 m, 0 m] (rear at -18, seaward berth face at 0);
    // shifting local Z by `+ouv.largeurM * 0.5` centers the module strictly on [-halfB, +halfB]!
    const localCenterShiftZ = isQuay || ouv.famille === "digue_caisson" ? ouv.largeurM * 0.5 : 0.0;

    let fenderSet: CachedQuayFenderSet | null = null;
    if (isQuay && qFrame) {
      fenderSet = {
        ouvrageId: ouv.id,
        berthNx: qFrame.berthNx,
        berthNz: qFrame.berthNz,
        coneInst: null,
        panelInst: null,
        fenderMaterial: null,
        transforms: stitchedApron ? stitchedApron.fenderTransforms : [],
        glbCones: [],
        glbPads: [],
      };
      this.quayFenderSets.set(ouv.id, fenderSet);
    }

    let builtFromGlb = false;
    if (cadKind) {
      for (let m = 0; m < nModules; m += 1) {
        const mod = cloneCachedQuayModule(cadKind);
        if (!mod) break;
        builtFromGlb = true;
        const totalTiled = nModules * moduleSpan;
        const scaleAlongX = ouv.longueurM / totalTiled;
        const localX = -ouv.longueurM * 0.5 + (m + 0.5) * moduleSpan * scaleAlongX;
        mod.position.set(localX, yOffset, localCenterShiftZ);
        mod.scale.set(scaleAlongX, 1.0, widthScale);
        this.decorateCadSubtree(mod, tintHex, pickMeshesOut, fenderSet);
        holder.add(mod);
      }
    }

    // Add stitched landward terminal apron (`terre-plein`); only add procedural coping/bollards/fenders
    // when `!builtFromGlb` because `quay_*_1_1.glb` already contains 1:1 safety-yellow curbs, rails, bollards & fenders!
    if (stitchedApron) {
      const apronMat = new THREE.MeshStandardMaterial({
        color: tintHex !== null ? tintHex : 0x666766,
        roughness: 0.84,
        metalness: 0.03,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 2,
      });
      applyCoastalBiplanarAndCausticsShader(apronMat, this.sharedUniforms, {
        grainScale: 0.95,
        concreteJointGridM: 6.0,
        apronFrame: qFrame ? new THREE.Vector4(
          ouv.cxM + qFrame.landNx * qFrame.halfB,
          ouv.czM + qFrame.landNz * qFrame.halfB,
          qFrame.tangentX, qFrame.tangentZ,
        ) : undefined,
      });
      const apronMesh = new THREE.Mesh(stitchedApron.apronGeometry, apronMat);
      apronMesh.receiveShadow = true;
      apronMesh.castShadow = true;
      apronMesh.name = `QUAY_TERRE_PLEIN_${ouv.id}`;
      group.add(apronMesh);
      pickMeshesOut.push(apronMesh);

      if (!builtFromGlb) {
        const copingMat = new THREE.MeshStandardMaterial({
          color: tintHex !== null ? tintHex : 0x9ba2a9,
          roughness: 0.68,
          metalness: 0.05,
        });
        applyCoastalBiplanarAndCausticsShader(copingMat, this.sharedUniforms, {
          grainScale: 1.6,
          concreteJointGridM: 3.0,
        });
        const copingMesh = new THREE.Mesh(stitchedApron.copingBeamGeometry, copingMat);
        copingMesh.castShadow = true;
        copingMesh.receiveShadow = true;
        group.add(copingMesh);
        pickMeshesOut.push(copingMesh);

        const dummy = new THREE.Object3D();
        if (stitchedApron.bollardTransforms.length > 0) {
          const bInst = new THREE.InstancedMesh(
            bollardGeom.clone(),
            bollardMat,
            stitchedApron.bollardTransforms.length,
          );
          const cInst = new THREE.InstancedMesh(
            bollardCapGeom.clone(),
            bollardMat,
            stitchedApron.bollardTransforms.length,
          );
          stitchedApron.bollardTransforms.forEach((tr, i) => {
            dummy.position.set(tr.x, tr.y, tr.z);
            dummy.rotation.set(0, tr.yawRad, 0);
            dummy.updateMatrix();
            bInst.setMatrixAt(i, dummy.matrix);
            cInst.setMatrixAt(i, dummy.matrix);
          });
          bInst.instanceMatrix.needsUpdate = true;
          cInst.instanceMatrix.needsUpdate = true;
          group.add(bInst, cInst);
        }

        if (stitchedApron.fenderTransforms.length > 0) {
          const quayFenderMat = (fenderMat as THREE.MeshStandardMaterial).clone();
          const fConeInst = new THREE.InstancedMesh(
            fenderConeGeom.clone(),
            quayFenderMat,
            stitchedApron.fenderTransforms.length,
          );
          fConeInst.name = `QUAY_FENDER_CONES_${ouv.id}`;
          const fPanInst = new THREE.InstancedMesh(
            fenderPanelGeom.clone(),
            quayFenderMat,
            stitchedApron.fenderTransforms.length,
          );
          fPanInst.name = `QUAY_FENDER_PANELS_${ouv.id}`;
          stitchedApron.fenderTransforms.forEach((tr, i) => {
            dummy.position.set(tr.x, tr.y, tr.z);
            dummy.rotation.set(0, tr.yawRad, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            fConeInst.setMatrixAt(i, dummy.matrix);
            fPanInst.setMatrixAt(i, dummy.matrix);
          });
          fConeInst.instanceMatrix.needsUpdate = true;
          fPanInst.instanceMatrix.needsUpdate = true;
          group.add(fConeInst, fPanInst);
          if (fenderSet) {
            fenderSet.coneInst = fConeInst;
            fenderSet.panelInst = fPanInst;
            fenderSet.fenderMaterial = quayFenderMat;
          }
        }
      }
    }

    if (!builtFromGlb) {
      this.buildFallbackEngineeringSolid(holder, ouv, toeMinY, tintHex, pickMeshesOut);
    }

    // Seal foundation into seabed / valley floor (spillway_ogee_1_1.glb base is at yOffset - 10.0, quays at yOffset - 16.0)
    const cadBottomY = ouv.famille === "barrage_deversoir" ? yOffset - 9.85 : yOffset - 15.85;
    if (toeMinY < cadBottomY + 0.5) {
      const sillH = cadBottomY - toeMinY + 0.85;
      const sillShape = new THREE.Shape();
      const halfW = ouv.largeurM * 0.55;
      sillShape.moveTo(-halfW - sillH * 0.85, toeMinY);
      sillShape.lineTo(halfW + sillH * 0.85, toeMinY);
      sillShape.lineTo(halfW + 1.2, toeMinY + sillH);
      sillShape.lineTo(-halfW - 1.2, toeMinY + sillH);
      sillShape.closePath();
      const sillGeom = new THREE.ExtrudeGeometry(sillShape, {
        depth: ouv.longueurM,
        bevelEnabled: false,
      });
      sillGeom.translate(0, 0, -ouv.longueurM * 0.5);
      sillGeom.rotateY(Math.PI / 2);
      const sillMat = new THREE.MeshStandardMaterial({
        color: ouv.famille === "barrage_deversoir" ? 0x7c838a : 0x5c636a,
        roughness: 0.88,
        metalness: 0.03,
      });
      applyCoastalBiplanarAndCausticsShader(sillMat, this.sharedUniforms, { grainScale: 1.8 });
      const sillMesh = new THREE.Mesh(sillGeom, sillMat);
      sillMesh.receiveShadow = true;
      holder.add(sillMesh);
      pickMeshesOut.push(sillMesh);
    }

    // Bank-to-Bank Non-Overflow Concrete Gravity Abutment Wings & USBR Training Walls for `barrage_deversoir`
    if (ouv.famille === "barrage_deversoir") {
      const abutCrestY = Math.max(p.niveauEauZhM + 3.2, ouv.coteCreteM + 4.8);
      const abutBotY = toeMinY - 1.5;
      const wingSpan = Math.max(24.0, p.largeurDomaineXM * 0.68 - halfL + 18.0);
      const abutMat = new THREE.MeshStandardMaterial({
        color: tintHex !== null ? tintHex : 0x8e959c,
        roughness: 0.78,
        metalness: 0.04,
      });
      applyCoastalBiplanarAndCausticsShader(abutMat, this.sharedUniforms, {
        grainScale: 1.15,
        concreteJointGridM: 8.0,
      });

      // Gravity dam cross-section in local Z (upstream +4.2 m, downstream battered to -16.5 m)
      const gravShape = new THREE.Shape();
      gravShape.moveTo(-17.5, abutBotY);
      gravShape.lineTo(4.4, abutBotY);
      gravShape.lineTo(4.4, abutCrestY);
      gravShape.lineTo(-2.8, abutCrestY);
      gravShape.lineTo(-16.2, yOffset - 6.0);
      gravShape.closePath();

      for (const sideSign of [-1, 1] as const) {
        const wGeom = new THREE.ExtrudeGeometry(gravShape, {
          depth: wingSpan,
          bevelEnabled: false,
        });
        wGeom.translate(0, 0, -wingSpan * 0.5);
        wGeom.rotateY(Math.PI / 2);
        const wingMesh = new THREE.Mesh(wGeom, abutMat);
        wingMesh.position.set(sideSign * (halfL + wingSpan * 0.5 - 1.2), 0, 0);
        wingMesh.castShadow = true;
        wingMesh.receiveShadow = true;
        wingMesh.name = `DAM_GRAVITY_ABUTMENT_${sideSign > 0 ? "L" : "R"}`;
        holder.add(wingMesh);
        pickMeshesOut.push(wingMesh);

        // USBR Stilling Basin Lateral Training Wall (`Mur Bajoyer`) extending downstream
        const trainH = Math.max(6.0, (ouv.coteCreteM + 2.8) - abutBotY);
        const trainGeom = new THREE.BoxGeometry(2.2, trainH, 28.0);
        const trainMesh = new THREE.Mesh(trainGeom, abutMat);
        trainMesh.position.set(sideSign * (halfL - 0.8), abutBotY + trainH * 0.5, -20.5);
        trainMesh.castShadow = true;
        trainMesh.receiveShadow = true;
        holder.add(trainMesh);
      }
    }

    return group;
  }

  private decorateCadSubtree(
    mod: THREE.Group,
    tintHex: number | null,
    pickMeshesOut: THREE.Object3D[],
    fenderSet: CachedQuayFenderSet | null = null,
  ): void {
    mod.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      pickMeshesOut.push(mesh);
      if (fenderSet) {
        const upper = mesh.name.toUpperCase();
        if (upper.includes("FENDER_CONE") || upper.includes("FENDER_RUBBER")) {
          fenderSet.glbCones.push({
            mesh,
            baseScaleZ: mesh.scale.z,
            baseScaleX: mesh.scale.x,
            baseScaleY: mesh.scale.y,
          });
        } else if (upper.includes("FENDER_PAD")) {
          fenderSet.glbPads.push({ mesh, basePosZ: mesh.position.z });
        }
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const std = m as THREE.MeshStandardMaterial;
          if (tintHex !== null) {
            std.color.lerp(new THREE.Color(tintHex), 0.52);
          }
          std.envMapIntensity = 0.48;
          const concrete = /concrete|gravity_wall|perforated_wall/.test(std.name);
          if (concrete) std.color.setHex(0x737675);
          if (/fender_rubber|bollard_iron/.test(std.name)) std.color.setHex(0x24282a);
          applyCoastalBiplanarAndCausticsShader(std, this.sharedUniforms, {
            grainScale: 1.5,
            concreteJointGridM: concrete ? 5.5 : 0,
          });
          std.needsUpdate = true;
        }
      }
    });
  }

  private buildFallbackEngineeringSolid(
    holder: THREE.Group,
    ouv: SpatialOuvrageItem,
    toeMinY: number,
    tintHex: number | null,
    pickMeshesOut: THREE.Object3D[],
  ): void {
    const h = Math.max(2.0, ouv.coteCreteM - toeMinY);
    const shape = new THREE.Shape();
    const hw = Math.max(2.0, ouv.largeurM * 0.5);
    shape.moveTo(-hw * 1.12, toeMinY);
    shape.lineTo(hw * 1.12, toeMinY);
    shape.lineTo(hw, toeMinY + h);
    shape.lineTo(-hw, toeMinY + h);
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: ouv.longueurM,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.12,
      bevelThickness: 0.18,
    });
    geom.translate(0, 0, -ouv.longueurM * 0.5);
    geom.rotateY(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: tintHex !== null ? tintHex : 0x8b9299,
      roughness: 0.78,
      metalness: 0.05,
    });
    applyCoastalBiplanarAndCausticsShader(mat, this.sharedUniforms, { grainScale: 1.4 });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    holder.add(mesh);
    pickMeshesOut.push(mesh);
  }

  private rebuildWaveGauges(
    p: SpatialDomainProjectConfig,
    gauges: readonly SpatialWaveGaugeItem[],
  ): void {
    disposeSubtree(this.gaugesGroup);
    this.gaugesGroup.clear();
    this.gaugeCollarNodes.clear();
    this.gaugePickTargets = [];

    const singularity = detectSingularSpatialGaugePairs(p, gauges);
    this.singularGaugeDiagnostics = singularity;

    for (const g of gauges) {
      const zb = evaluateBathymetryNatural1_1(p, g.xM, g.zM);
      const topY = Math.max(p.niveauEauZhM + p.hm0LargeM * 1.1 + 3.2, zb + 3.5);
      const mastH = Math.max(1.5, topY - zb);
      const sev = singularity.severityByGaugeId.get(g.id) ?? null;

      const gRoot = new THREE.Group();
      gRoot.name = `WAVE_GAUGE_3D_${g.id}`;

      const mastGeom = new THREE.CylinderGeometry(0.18, 0.24, mastH, 10);
      const mastMat = new THREE.MeshStandardMaterial({
        color: sev === "critical" ? 0xfca5a5 : 0xe2e8f0,
        roughness: 0.32,
        metalness: 0.78,
      });
      const mast = new THREE.Mesh(mastGeom, mastMat);
      mast.position.set(g.xM, zb + mastH * 0.5, g.zM);
      gRoot.add(mast);

      const beaconHex = sev === "critical" ? 0xef4444 : sev === "warning" ? 0xf97316 : 0x38bdf8;
      const beaconGeom = new THREE.SphereGeometry(0.55, 12, 10);
      const beaconMat = new THREE.MeshBasicMaterial({ color: beaconHex });
      const beacon = new THREE.Mesh(beaconGeom, beaconMat);
      beacon.position.set(g.xM, topY + 0.35, g.zM);
      beacon.userData.gaugeId = g.id;
      gRoot.add(beacon);
      this.gaugePickTargets.push(beacon);

      const collarHex = sev === "critical" ? 0xef4444 : sev === "warning" ? 0xf97316 : 0xf59e0b;
      const collarHolder = new THREE.Group();
      collarHolder.name = `WAVE_GAUGE_COLLAR_${g.id}`;
      collarHolder.position.set(g.xM, p.niveauEauZhM + 0.1, g.zM);
      collarHolder.userData.singularitySeverity = sev;

      const collarGeom = new THREE.TorusGeometry(sev ? 1.42 : 1.15, sev ? 0.30 : 0.22, 10, 24);
      collarGeom.rotateX(Math.PI / 2);
      const collarMat = new THREE.MeshBasicMaterial({
        color: collarHex,
        transparent: true,
        opacity: 0.96,
      });
      const collarRing = new THREE.Mesh(collarGeom, collarMat);
      collarRing.name = `WAVE_GAUGE_TORUS_${g.id}`;
      collarRing.renderOrder = 6;
      collarHolder.add(collarRing);

      if (sev) {
        const warnHaloGeom = new THREE.RingGeometry(1.95, 2.55, 28);
        warnHaloGeom.rotateX(-Math.PI / 2);
        const warnHaloMat = new THREE.MeshBasicMaterial({
          color: collarHex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.88,
        });
        const warnHalo = new THREE.Mesh(warnHaloGeom, warnHaloMat);
        warnHalo.name = `GAUGE_SINGULARITY_HALO_${g.id}`;
        warnHalo.renderOrder = 7;
        collarHolder.add(warnHalo);
      }

      gRoot.add(collarHolder);
      this.gaugesGroup.add(gRoot);
      this.gaugeCollarNodes.set(g.id, { collar: collarHolder, xM: g.xM, zM: g.zM });
    }
  }

  private rebuildBenchmark20Probes3D(
    p: SpatialDomainProjectConfig,
    bench: FlatbedBenchmark3DSyncInput,
  ): void {
    disposeSubtree(this.benchmarkGroup);
    this.benchmarkGroup.clear();
    this.benchmarkAnimatedCollars = [];

    const d0 = Math.max(1.0, bench.depthD0M);
    const swl = p.niveauEauZhM;
    const zb = swl - d0;
    const tp = Math.max(2.0, bench.tpS);
    const omega = (2 * Math.PI) / tp;
    const kSolved = solveDispersionWaveNumber(omega, d0);
    const kPic =
      typeof kSolved === "number" && Number.isFinite(kSolved) && kSolved > 0
        ? kSolved
        : omega / Math.sqrt(WATER_GRAVITY * d0);
    const lPic = bench.result?.longueur_onde_pic_m ?? (2 * Math.PI) / Math.max(1e-5, kPic);

    const nProbes = bench.result?.sondes.length ?? 20;
    const defaultSpanM = 3.0 * lPic;
    const sondes = bench.result?.sondes ?? null;
    const xFirstRaw = sondes && sondes.length > 0 ? sondes[0].abscisse_x_m : 0;
    const xLastRaw =
      sondes && sondes.length > 0 ? sondes[sondes.length - 1].abscisse_x_m : defaultSpanM;
    const spanX = Math.max(12.0, xLastRaw - xFirstRaw);

    const mastMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.28,
      metalness: 0.82,
    });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const collarMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.96,
    });

    const barOffsetZ = -14.0;
    const barBaseY = swl + Math.max(3.6, bench.hm0M * 1.15 + 2.4);
    const targetE = Math.max(1e-6, bench.result?.energie_cible_j_m2 ?? 1.0);
    const colWidth = Math.max(1.6, Math.min(4.2, (spanX / Math.max(1, nProbes - 1)) * 0.42));

    for (let idx = 0; idx < nProbes; idx += 1) {
      const sample = sondes ? sondes[idx] : null;
      const xRel = sample ? sample.abscisse_x_m - xFirstRaw : (idx / Math.max(1, nProbes - 1)) * spanX;
      const xWorld = xRel - spanX * 0.5;
      const probeId = sample ? sample.id : idx + 1;
      const label = sample?.label ?? `G${String(probeId).padStart(2, "0")}`;

      const probeGroup = new THREE.Group();
      probeGroup.name = `BENCHMARK_PROBE_${label}`;

      const topY = barBaseY - 0.35;
      const mastH = Math.max(2.0, topY - zb);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, mastH, 10), mastMat);
      mast.position.set(xWorld, zb + mastH * 0.5, 0);
      probeGroup.add(mast);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 8), beaconMat);
      beacon.position.set(xWorld, topY + 0.3, 0);
      probeGroup.add(beacon);

      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(1.08, 0.22, 10, 24).rotateX(Math.PI / 2),
        collarMat,
      );
      collar.name = `BENCHMARK_COLLAR_${label}`;
      collar.position.set(xWorld, swl + 0.08, 0);
      collar.renderOrder = 6;
      probeGroup.add(collar);

      const hm0Loc = sample ? sample.hm0_mesure_m : bench.hm0M;
      this.benchmarkAnimatedCollars.push({
        collar,
        swlY: swl,
        ampM: Math.max(0.04, hm0Loc * 0.36),
        kRadPerM: kPic,
        omegaRadPerS: omega,
        xRelM: xRel,
      });

      if (sample) {
        const ratioE = Math.max(0.03, sample.energie_j_m2 / targetE);
        const colH = ratioE * BENCHMARK_TARGET_COL_HEIGHT_M;
        const absErrPct = Math.abs(sample.ecart_energie_pct);
        const colHex = absErrPct <= 5.0 ? 0x10b981 : absErrPct <= 12.0 ? 0xf59e0b : 0xef4444;
        const colMat = new THREE.MeshStandardMaterial({
          color: colHex,
          emissive: colHex,
          emissiveIntensity: 0.28,
          roughness: 0.28,
          metalness: 0.14,
          transparent: true,
          opacity: 0.86,
        });
        const colGeom = new THREE.BoxGeometry(colWidth, colH, colWidth);
        const colMesh = new THREE.Mesh(colGeom, colMat);
        colMesh.name = `BENCHMARK_ENERGY_COL_${label}`;
        colMesh.userData.energieJM2 = sample.energie_j_m2;
        colMesh.userData.energieCibleJM2 = targetE;
        colMesh.position.set(xWorld, barBaseY + colH * 0.5, barOffsetZ);
        colMesh.renderOrder = 5;
        probeGroup.add(colMesh);
      }

      this.benchmarkGroup.add(probeGroup);
    }

    // Datum podium rail + horizontal emerald target reference line (`energie_cible_j_m2`)
    const lineHalfSpan = spanX * 0.5 + colWidth * 1.4;
    const railPts = [
      new THREE.Vector3(-lineHalfSpan, barBaseY, barOffsetZ),
      new THREE.Vector3(lineHalfSpan, barBaseY, barOffsetZ),
    ];
    const railLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(railPts),
      new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.65 }),
    );
    railLine.name = "BENCHMARK_ENERGY_BASE_RAIL";
    this.benchmarkGroup.add(railLine);

    if (sondes && sondes.length > 0) {
      const targetY = barBaseY + BENCHMARK_TARGET_COL_HEIGHT_M;
      const targetCurve = new THREE.LineCurve3(
        new THREE.Vector3(-lineHalfSpan, targetY, barOffsetZ),
        new THREE.Vector3(lineHalfSpan, targetY, barOffsetZ),
      );
      const targetTube = new THREE.Mesh(
        new THREE.TubeGeometry(targetCurve, 4, 0.26, 8, false),
        new THREE.MeshBasicMaterial({ color: 0x10b981 }),
      );
      targetTube.name = "BENCHMARK_ENERGY_TARGET_LINE";
      targetTube.userData.energieCibleJM2 = targetE;
      targetTube.renderOrder = 7;
      this.benchmarkGroup.add(targetTube);
    }
  }

  private updateGaugeCollars(
    p: SpatialDomainProjectConfig,
    solverRes: Domain2DBinaryResult | null,
    alpha = 1.0,
  ): void {
    if (this.gaugeCollarNodes.size === 0) return;
    const mesures = solverRes?.header.mesures_jauges;
    const prevMap =
      solverRes?.is_lem3_celeris && this.lem3PrevSnapshot && alpha < 0.9999
        ? this.lem3PrevSnapshot.gaugeEtaById
        : null;
    const t = Math.max(0, Math.min(1, alpha));

    for (const [id, entry] of this.gaugeCollarNodes.entries()) {
      const m = mesures?.find((x) => x.id === id);
      entry.collar.visible = !solverRes?.is_lem3_celeris || Boolean(m);
      if (m && Number.isFinite(m.eta_zh_m)) {
        const prevEta = prevMap ? prevMap.get(id) : undefined;
        const eta = typeof prevEta === "number" ? prevEta + (m.eta_zh_m - prevEta) * t : m.eta_zh_m;
        entry.collar.position.y = eta + 0.08;
      } else {
        entry.collar.position.y = p.niveauEauZhM + 0.08;
      }
    }
  }

  private rebuildSelectionGizmo(
    p: SpatialDomainProjectConfig,
    selected: SpatialSelectedTarget,
    hovered: SpatialSelectedTarget | null,
  ): void {
    disposeSubtree(this.gizmoGroup);
    this.gizmoGroup.clear();
    this.gizmoPickTargets = [];
    this.gizmoScreenScaleNodes = [];

    const activeId =
      selected.kind === "ouvrage"
        ? selected.id
        : hovered?.kind === "ouvrage"
          ? hovered.id
          : null;
    if (!activeId) return;

    const ouv = p.ouvrages.find((o) => o.id === activeId);
    if (!ouv) return;
    const isSelected = selected.kind === "ouvrage" && selected.id === ouv.id;

    const isSubmerged = ouv.coteCreteM < p.niveauEauZhM - 1.2;
    const crownRaise = ouv.famille === "digue_talus" ? 1.72 : ouv.famille === "barrage_deversoir" ? 4.8 : 0.45;
    const gizmoY = isSubmerged ? ouv.coteCreteM + 0.45 : Math.max(p.niveauEauZhM + 0.55, ouv.coteCreteM + crownRaise);
    const handleY = isSubmerged ? p.niveauEauZhM + 0.55 : gizmoY + 0.15;
    const hasPolyline = Boolean(ouv.sommetsXZ && ouv.sommetsXZ.length >= 2);

    if (isSubmerged) {
      // Maritime surface marker buoy + vertical acoustic/tether line down to submerged Velocity-Cap intake
      const tetherPts = [
        new THREE.Vector3(ouv.cxM, handleY, ouv.czM),
        new THREE.Vector3(ouv.cxM, gizmoY, ouv.czM),
      ];
      const tetherLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(tetherPts),
        new THREE.LineBasicMaterial({
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.85,
          depthTest: true,
        }),
      );
      tetherLine.renderOrder = 6;
      this.gizmoGroup.add(tetherLine);
    }

    if (hasPolyline && ouv.sommetsXZ) {
      const spinePts = ouv.sommetsXZ.map(([x, z]) => new THREE.Vector3(x, gizmoY, z));
      const spineGeom = new THREE.BufferGeometry().setFromPoints(spinePts);
      const spineMat = new THREE.LineBasicMaterial({
        color: isSelected ? 0xf59e0b : 0x38bdf8,
        transparent: true,
        opacity: isSelected ? 0.94 : 0.68,
        depthTest: true,
        depthWrite: false,
      });
      const spineLine = new THREE.Line(spineGeom, spineMat);
      spineLine.renderOrder = 7;
      this.gizmoGroup.add(spineLine);
    } else {
      const isQuay = isQuayStructureFamille(ouv.famille);
      const qFrame = isQuay ? resolveQuayFrame2D(p, ouv) : null;
      const rad = (ouv.angleDeg * Math.PI) / 180;
      const cosA = qFrame ? qFrame.tangentX : Math.cos(rad);
      const sinA = qFrame ? qFrame.tangentZ : Math.sin(rad);
      const normX = qFrame ? qFrame.berthNx : Math.sin(rad);
      const normZ = qFrame ? qFrame.berthNz : -Math.cos(rad);
      const halfL = Math.max(4.0, (isSubmerged ? Math.min(26.0, ouv.longueurM) : ouv.longueurM) * 0.5);
      const halfB = Math.max(2.0, (isSubmerged ? Math.min(14.0, ouv.largeurM) : ouv.largeurM) * 0.5);

      const corners: Array<[number, number]> = [
        [-halfL, -halfB],
        [halfL, -halfB],
        [halfL, halfB],
        [-halfL, halfB],
        [-halfL, -halfB],
      ];
      const linePts: THREE.Vector3[] = corners.map(([s, r]) => {
        const wx = ouv.cxM + s * cosA + r * normX;
        const wz = ouv.czM + s * sinA + r * normZ;
        return new THREE.Vector3(wx, gizmoY, wz);
      });
      const outlineGeom = new THREE.BufferGeometry().setFromPoints(linePts);
      const outlineMat = new THREE.LineBasicMaterial({
        color: isSelected ? 0xf59e0b : 0x38bdf8,
        transparent: true,
        opacity: isSelected ? 0.92 : 0.65,
        depthTest: true,
        depthWrite: false,
      });
      const outline = new THREE.Line(outlineGeom, outlineMat);
      outline.renderOrder = 6;
      this.gizmoGroup.add(outline);
    }

    if (!isSelected) return;

    const baseRadius = 1.0;
    const addHandle = (
      mode: StructureGizmoMode,
      wx: number,
      wz: number,
      hex: number,
      scaleFactor = 1.0,
      vertexIndex?: number,
    ) => {
      const handleHolder = new THREE.Group();
      handleHolder.position.set(wx, handleY, wz);

      const ringGeom = new THREE.TorusGeometry(baseRadius * scaleFactor, baseRadius * 0.14 * scaleFactor, 10, 28);
      ringGeom.rotateX(Math.PI / 2);
      const visMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.94,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      });
      const ring = new THREE.Mesh(ringGeom, visMat);
      ring.renderOrder = 8;
      handleHolder.add(ring);

      const coreDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(baseRadius * 0.34 * scaleFactor, baseRadius * 0.34 * scaleFactor, 0.16, 16),
        visMat,
      );
      coreDisc.renderOrder = 8;
      handleHolder.add(coreDisc);

      const hitSphere = new THREE.Mesh(
        new THREE.SphereGeometry(baseRadius * 1.95 * scaleFactor, 10, 8),
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.001,
          depthWrite: false,
          depthTest: false,
        }),
      );
      hitSphere.userData.gizmoMode = mode;
      hitSphere.userData.ouvrageId = ouv.id;
      if (typeof vertexIndex === "number") {
        hitSphere.userData.vertexIndex = vertexIndex;
      }
      handleHolder.add(hitSphere);
      this.gizmoGroup.add(handleHolder);
      this.gizmoPickTargets.push(hitSphere);
      this.gizmoScreenScaleNodes.push({ node: handleHolder, baseWorldRadius: baseRadius });
    };

    if (hasPolyline && ouv.sommetsXZ) {
      // Centroid move handle + individual polyline vertex handles + midpoint `+` insertion handles
      let sumX = 0;
      let sumZ = 0;
      for (const [vx, vz] of ouv.sommetsXZ) {
        sumX += vx;
        sumZ += vz;
      }
      const nV = ouv.sommetsXZ.length;
      addHandle("move", sumX / nV, sumZ / nV, 0xf59e0b, 1.15);

      for (let i = 0; i < nV; i += 1) {
        const [vx, vz] = ouv.sommetsXZ[i];
        addHandle("vertex", vx, vz, 0x38bdf8, 0.95, i);
        if (i < nV - 1 && nV < 8) {
          const [nxp, nzp] = ouv.sommetsXZ[i + 1];
          addHandle("insert_vertex", 0.5 * (vx + nxp), 0.5 * (vz + nzp), 0x10b981, 0.64, i);
        }
      }
    } else {
      const rad = (ouv.angleDeg * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);
      const halfL = Math.max(4.0, ouv.longueurM * 0.5);
      const halfB = Math.max(2.0, ouv.largeurM * 0.5);

      addHandle("move", ouv.cxM, ouv.czM, 0xf59e0b, 1.1);
      addHandle("end_a", ouv.cxM - halfL * cosA, ouv.czM - halfL * sinA, 0x38bdf8, 0.95);
      addHandle("end_b", ouv.cxM + halfL * cosA, ouv.czM + halfL * sinA, 0x38bdf8, 0.95);
      addHandle("width", ouv.cxM + halfB * sinA, ouv.czM - halfB * cosA, 0x10b981, 0.88);
    }
  }

  private syncVessel(
    p: SpatialDomainProjectConfig,
    solverRes: Domain2DBinaryResult | null,
  ): void {
    this.vesselPickTargets = [];

    if (!p.modules.navire6DOF || !p.navire.quaiId) {
      this.vesselGroup.visible = false;
      this.hawsersGroup.visible = false;
      this.applyBerthFenderCompression(null, 0);
      return;
    }

    const berthQuay = p.ouvrages.find((o) => o.id === p.navire.quaiId);
    if (!berthQuay || !berthQuay.famille.startsWith("quai_")) {
      this.vesselGroup.visible = false;
      this.hawsersGroup.visible = false;
      this.applyBerthFenderCompression(null, 0);
      return;
    }

    this.vesselGroup.visible = true;
    this.hawsersGroup.visible = true;
    const specs = vesselClassSpecs(p.navire.classe);

    if (!this.vesselHandle || this.loadedVesselClass !== p.navire.classe) {
      if (this.vesselHandle) {
        this.vesselHandle.dispose();
        this.vesselHandle = null;
      }
      disposeSubtree(this.vesselGroup);
      this.vesselGroup.clear();

      if (typeof document !== "undefined") {
        const hull = {
          loa: 4.0,
          beam: (specs.beamM / specs.loaM) * 4.0,
          draft: (specs.draftM / specs.loaM) * 4.0,
          depth: ((specs.draftM + 13.5) / specs.loaM) * 4.0,
          draftStatus: "PROVISIONAL" as const,
        };
        this.vesselHandle = createStandaloneTestVessel({ hull });
        if (p.navire.classe === "methanier_295m") {
          const visual = this.vesselHandle.visualRoot;
          const hatches = visual.getObjectByName("MAIN_HATCH_RUN");
          if (hatches) hatches.visible = false;
          visual.add(buildLNGDeck(hull));
        }
      } else {
        // Headless SSR / Node test fallback where HTMLCanvasElement is unavailable
        const root = new THREE.Group();
        const visualRoot = new THREE.Group();
        const hullMesh = new THREE.Mesh(
          new THREE.BoxGeometry(
            4.0,
            ((specs.draftM + 13.5) / specs.loaM) * 4.0,
            (specs.beamM / specs.loaM) * 4.0,
          ),
          new THREE.MeshStandardMaterial({ color: 0x334155 }),
        );
        visualRoot.add(hullMesh);
        root.add(visualRoot);
        this.vesselHandle = {
          root,
          visualRoot,
          setEngineeringLayer: () => {},
          dispose: () => {
            disposeSubtree(root);
          },
        };
      }
      this.vesselHandle.setEngineeringLayer("waterline", false);
      this.vesselHandle.setEngineeringLayer("cg", false);
      this.vesselHandle.setEngineeringLayer("leverArm", false);
      this.vesselHandle.setEngineeringLayer("sbg", true);
      if (p.navire.classe !== "porte_conteneurs_400m") {
        this.vesselHandle.visualRoot.traverse((child) => {
          if (child.name.toLowerCase().includes("container")) {
            child.visible = false;
          }
        });
      }
      // Keep the SBG Ekinox IMU deck enclosure proportional at 1:1 prototype vessel scale
      this.vesselHandle.root.traverse((child) => {
        if (child.name.toLowerCase().includes("sbg") && child !== this.vesselHandle?.root) {
          child.scale.multiplyScalar(0.38);
        }
      });
      this.vesselHandle.root.scale.setScalar(specs.loaM / 4.0);
      this.loadedVesselClass = p.navire.classe;
      this.vesselGroup.add(this.vesselHandle.root);
    }

    const qf = resolveQuayFrame2D(p, berthQuay);
    const alongX = -qf.tangentX;
    const alongZ = -qf.tangentZ;
    // Generous PIANC fender + tug clearance (+6.4 m) so even 12° extreme roll never clips hull/bow into the quay!
    const standoff = qf.halfB + specs.beamM * 0.55 + 6.4;
    const shipX = berthQuay.cxM + standoff * qf.berthNx;
    const shipZ = berthQuay.czM + standoff * qf.berthNz;
    const shipYaw = Math.atan2(-alongZ, alongX);

    this.vesselHandle.root.position.set(shipX, p.niveauEauZhM, shipZ);
    this.vesselHandle.root.rotation.set(0, shipYaw, 0);
    this.vesselHandle.root.traverse((child) => {
      child.userData.isNavire = true;
      if ((child as THREE.Mesh).isMesh) {
        this.vesselPickTargets.push(child);
      }
    });

    const nLines = Math.max(4, Math.min(16, p.navire.nbAussieres));
    const hawserSig = [
      berthQuay.id,
      berthQuay.cxM.toFixed(2),
      berthQuay.czM.toFixed(2),
      berthQuay.longueurM.toFixed(2),
      berthQuay.largeurM.toFixed(2),
      berthQuay.angleDeg.toFixed(2),
      berthQuay.coteCreteM.toFixed(2),
      p.navire.classe,
      nLines,
      p.navire.amarrageMouPct.toFixed(2),
      p.niveauEauZhM.toFixed(2),
    ].join("|");

    if (hawserSig !== this.lastHawserSig || this.dynamicHawsers.length !== nLines) {
      this.lastHawserSig = hawserSig;
      disposeSubtree(this.hawsersGroup);
      this.hawsersGroup.clear();
      this.dynamicHawsers = [];

      const hawserMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        roughness: 0.48,
        metalness: 0.15,
        emissive: 0xfbbf24,
        emissiveIntensity: 0.18,
      });
      this.hawserMaterial = hawserMat;

      for (let i = 0; i < nLines; i += 1) {
        const u = (i / (nLines - 1)) * 2 - 1;
        const sFairlead = u * specs.loaM * 0.41;
        const sBollard = u * Math.min(berthQuay.longueurM * 0.45, specs.loaM * 0.47);

        // Rest fairlead world coordinates used strictly to size the unstretched rope length L0
        const restFx = shipX + sFairlead * alongX - specs.beamM * 0.47 * qf.berthNx;
        const restFz = shipZ + sFairlead * alongZ - specs.beamM * 0.47 * qf.berthNz;
        const restFy = p.niveauEauZhM + 6.6;

        const bx = berthQuay.cxM + sBollard * alongX + (qf.halfB - 1.35) * qf.berthNx;
        const bz = berthQuay.czM + sBollard * alongZ + (qf.halfB - 1.35) * qf.berthNz;
        const by = berthQuay.coteCreteM + 0.72;

        const restHoriz = Math.max(1.0, Math.hypot(bx - restFx, bz - restFz));
        const restChord = Math.hypot(restHoriz, by - restFy);
        const restLengthM = restChord * (1 + Math.max(0.004, p.navire.amarrageMouPct * 0.012));

        const { geometry, posAttr, normAttr } = createPreallocatedHawserGeometry();
        const mesh = new THREE.Mesh(geometry, hawserMat);
        mesh.name = `SPATIAL_HAWSER_${i + 1}`;
        mesh.castShadow = false;
        this.hawsersGroup.add(mesh);

        const ptsScratch: THREE.Vector3[] = [];
        for (let s = 0; s <= HAWSER_TUBE_SEGMENTS; s += 1) {
          ptsScratch.push(new THREE.Vector3());
        }

        this.dynamicHawsers.push({
          mesh,
          posAttr,
          normAttr,
          localFairlead: new THREE.Vector3(sFairlead, 6.6, specs.beamM * 0.47),
          bollardWorld: new THREE.Vector3(bx, by, bz),
          restLengthM,
          ptsScratch,
        });
      }
    }

    this.updateVessel6DofHawsersAndFenders(this.sharedUniforms.uTime.value, solverRes);
  }

  private applyBerthFenderCompression(activeQuayId: string | null, compressionRatio: number): void {
    this.berthFenderCompressionRatio = compressionRatio;
    for (const [quayId, set] of this.quayFenderSets.entries()) {
      const c = quayId === activeQuayId ? Math.max(0, Math.min(0.58, compressionRatio)) : 0;
      const radialBulge = 1.0 + 0.22 * c;
      const axialScale = 1.0 - c;

      if (set.coneInst && set.panelInst && set.transforms.length > 0) {
        const coneInwardShift = 0.525 * c;
        const panelInwardShift = 1.05 * c;
        for (let i = 0; i < set.transforms.length; i += 1) {
          const tr = set.transforms[i];
          this.fenderDummy.position.set(
            tr.x - set.berthNx * coneInwardShift,
            tr.y,
            tr.z - set.berthNz * coneInwardShift,
          );
          this.fenderDummy.rotation.set(0, tr.yawRad, 0);
          this.fenderDummy.scale.set(radialBulge, radialBulge, axialScale);
          this.fenderDummy.updateMatrix();
          set.coneInst.setMatrixAt(i, this.fenderDummy.matrix);

          this.fenderDummy.position.set(
            tr.x - set.berthNx * panelInwardShift,
            tr.y,
            tr.z - set.berthNz * panelInwardShift,
          );
          this.fenderDummy.rotation.set(0, tr.yawRad, 0);
          this.fenderDummy.scale.set(1, 1, 1);
          this.fenderDummy.updateMatrix();
          set.panelInst.setMatrixAt(i, this.fenderDummy.matrix);
        }
        set.coneInst.instanceMatrix.needsUpdate = true;
        set.panelInst.instanceMatrix.needsUpdate = true;
      }

      if (set.fenderMaterial) {
        if (c > 0.04) {
          set.fenderMaterial.emissive.setHex(c > 0.36 ? 0xef4444 : 0xf59e0b);
          set.fenderMaterial.emissiveIntensity = Math.min(0.45, c * 0.85);
        } else {
          set.fenderMaterial.emissive.setHex(0x000000);
          set.fenderMaterial.emissiveIntensity = 0;
        }
      }

      for (const gc of set.glbCones) {
        gc.mesh.scale.set(
          gc.baseScaleX * radialBulge,
          gc.baseScaleY * radialBulge,
          gc.baseScaleZ * axialScale,
        );
      }
      for (const gp of set.glbPads) {
        gp.mesh.position.z = gp.basePosZ - 1.35 * c;
      }
    }
  }

  private updateVessel6DofHawsersAndFenders(
    simTimeSec: number,
    solverResOverride?: Domain2DBinaryResult | null,
  ): void {
    if (!this.currentInput || !this.vesselHandle || !this.vesselGroup.visible) return;
    const p = this.currentInput.project;
    const berthQuay = p.ouvrages.find((o) => o.id === p.navire.quaiId);
    if (!berthQuay) return;

    const solverRes =
      solverResOverride !== undefined ? solverResOverride : this.currentInput.solverResult;
    const qf = resolveQuayFrame2D(p, berthQuay);
    const alongX = -qf.tangentX;
    const alongZ = -qf.tangentZ;
    const specs = vesselClassSpecs(p.navire.classe);
    const standoff = qf.halfB + specs.beamM * 0.55 + 6.4;
    const baseShipX = berthQuay.cxM + standoff * qf.berthNx;
    const baseShipZ = berthQuay.czM + standoff * qf.berthNz;
    const shipYaw = Math.atan2(-alongZ, alongX);

    const navEval = solverRes?.header.bilan_navire ?? null;
    const mblKn =
      navEval?.mbl_kn !== undefined && navEval.mbl_kn !== null && Number.isFinite(navEval.mbl_kn) && navEval.mbl_kn > 0
        ? navEval.mbl_kn
        : specs.mblKn;

    let activeSwayM = 0;
    let defenseInstKn = 0;
    let tensionMblPct = navEval?.tension_mbl_pct ?? 28;

    const sbg = this.currentInput.sbgPose;
    const interpPose =
      solverRes?.is_lem3_celeris && this.lem3PrevSnapshot && this.lem3Alpha < 0.9999
        ? interpolateLem3Pose6Dof(
            this.lem3PrevSnapshot.pose6dof,
            solverRes.header.pose_navire_6dof,
            this.lem3Alpha,
          )
        : interpolateLem3Pose6Dof(null, solverRes?.header.pose_navire_6dof, 1.0);

    if (sbg && (sbg.rollDeg !== null || sbg.pitchDeg !== null || sbg.heaveM !== null)) {
      const roll = ((sbg.rollDeg ?? 0) * Math.PI) / 180;
      const pitch = ((sbg.pitchDeg ?? 0) * Math.PI) / 180;
      const yaw = ((sbg.yawDeg ?? 0) * Math.PI) / 180;
      const swayOut = Math.max(-2.5, sbg.swayM ?? 0);
      activeSwayM = swayOut;
      this.vesselHandle.root.rotation.set(roll, shipYaw + yaw, pitch, "YXZ");
      this.vesselHandle.root.position.set(
        baseShipX + (sbg.surgeM ?? 0) * alongX + swayOut * qf.berthNx,
        p.niveauEauZhM - (sbg.heaveM ?? 0), // SBG +Z down, scene +Y up.
        baseShipZ + (sbg.surgeM ?? 0) * alongZ + swayOut * qf.berthNz,
      );
      if (swayOut > 0.05) {
        tensionMblPct = Math.max(tensionMblPct, Math.min(95, 22 + swayOut * 34));
      }
    } else if (interpPose) {
      const [surgeM, swayM, heaveM, rollDeg, pitchDeg, yawDeg, tensionInstKn, defKn] = interpPose;
      const swayClamped = Math.max(-2.5, swayM);
      activeSwayM = swayClamped;
      defenseInstKn = Math.max(0, defKn);
      if (Number.isFinite(tensionInstKn) && tensionInstKn >= 0) {
        tensionMblPct = (tensionInstKn / Math.max(1.0, mblKn)) * 100.0;
      }
      this.vesselHandle.root.position.set(
        baseShipX + surgeM * alongX + swayClamped * qf.berthNx,
        p.niveauEauZhM + heaveM,
        baseShipZ + surgeM * alongZ + swayClamped * qf.berthNz,
      );
      this.vesselHandle.root.rotation.set(
        (rollDeg * Math.PI) / 180,
        shipYaw + (yawDeg * Math.PI) / 180,
        (pitchDeg * Math.PI) / 180,
        "YXZ",
      );
    } else {
      const rollAmp = ((navEval?.roulis_max_deg ?? 1.2) * Math.PI) / 180;
      const pitchAmp = ((navEval?.tangage_max_deg ?? 0.5) * Math.PI) / 180;
      const heaveAmp = navEval?.pilonnement_max_m ?? 0.22;
      const swayAmp = Math.min(0.85, navEval?.embardee_max_m ?? 0.16);
      const surgeAmp = Math.min(0.95, navEval?.cavalement_max_m ?? 0.14);
      const w = (2 * Math.PI) / Math.max(4.5, p.tpS);
      const swayOsc = swayAmp * Math.sin(w * 0.52 * simTimeSec + 0.4);
      const surgeOsc = surgeAmp * Math.sin(w * 0.37 * simTimeSec);
      activeSwayM = swayOsc;

      this.vesselHandle.root.position.set(
        baseShipX + surgeOsc * alongX + swayOsc * qf.berthNx,
        p.niveauEauZhM + heaveAmp * Math.sin(w * simTimeSec + 0.3),
        baseShipZ + surgeOsc * alongZ + swayOsc * qf.berthNz,
      );
      this.vesselHandle.root.rotation.set(
        rollAmp * Math.sin(w * 0.88 * simTimeSec),
        shipYaw + 0.006 * Math.sin(w * 0.45 * simTimeSec),
        pitchAmp * Math.sin(w * simTimeSec + 0.8),
        "YXZ",
      );
      if (navEval) {
        const modFactor = 0.65 + 0.35 * Math.max(0, Math.sin(w * 0.52 * simTimeSec + 0.4));
        tensionMblPct = navEval.tension_mbl_pct * modFactor;
      }
    }

    // 1. Live OCIMF MEG4 hawser color & 6-DOF fairlead-to-bollard catenary recomputation
    const lineHex = resolveHawserMeg4ColorHex(tensionMblPct);
    this.lastHawserMblPct = tensionMblPct;
    this.lastHawserColorHex = lineHex;
    if (this.hawserMaterial) {
      this.hawserMaterial.color.setHex(lineHex);
      this.hawserMaterial.emissive.setHex(lineHex);
    }

    const shipPos = this.vesselHandle.root.position;
    const shipQuat = this.vesselHandle.root.quaternion;
    for (let i = 0; i < this.dynamicHawsers.length; i += 1) {
      const hawser = this.dynamicHawsers[i];
      this.fairleadScratch
        .copy(hawser.localFairlead)
        .applyQuaternion(shipQuat)
        .add(shipPos);
      updateHawserTubeGeometryInPlace(hawser, this.fairleadScratch, hawser.bollardWorld);
    }

    // 2. Compressible PIANC quay fenders when `sway < 0` or `defense_inst_kn > 0`
    const compRatio = computeQuayFenderCompressionRatio(
      activeSwayM,
      defenseInstKn,
      specs.displacementT,
    );
    this.applyBerthFenderCompression(berthQuay.id, compRatio);
  }

  public update(
    simTimeSec: number,
    camera?: THREE.PerspectiveCamera,
    viewportHeightPx = 800,
    dtSec?: number,
  ): void {
    const measuredDtSec =
      typeof dtSec === "number" && Number.isFinite(dtSec)
        ? Math.max(0, dtSec)
        : this.lastUpdateSimTimeSec !== null
          ? Math.max(0, simTimeSec - this.lastUpdateSimTimeSec)
          : 0;
    this.lastUpdateSimTimeSec = simTimeSec;
    this.sharedUniforms.uTime.value = simTimeSec;

    // Screen-invariant CAD gizmo scaling (~18 px handle radius regardless of camera zoom!)
    if (camera && this.gizmoScreenScaleNodes.length > 0) {
      const fovRad = (camera.fov * Math.PI) / 180;
      const pxFactor = (2.0 * Math.tan(fovRad * 0.5)) / Math.max(240, viewportHeightPx);
      for (const item of this.gizmoScreenScaleNodes) {
        const dist = camera.position.distanceTo(item.node.position);
        const worldR = Math.max(0.9, Math.min(18.0, dist * pxFactor * 16.0));
        item.node.scale.setScalar(worldR / Math.max(0.1, item.baseWorldRadius));
      }
    }

    // Animate 20-probe flat-bed benchmark collars (`T6-3D`)
    if (this.benchmarkAnimatedCollars.length > 0) {
      for (const bc of this.benchmarkAnimatedCollars) {
        const ph = bc.kRadPerM * bc.xRelM - bc.omegaRadPerS * simTimeSec;
        const ph2 = bc.kRadPerM * 1.24 * bc.xRelM - bc.omegaRadPerS * 1.12 * simTimeSec + 0.9;
        const eta = bc.ampM * (0.76 * Math.cos(ph) + 0.24 * Math.cos(ph2));
        bc.collar.position.y = bc.swlY + eta + 0.08;
      }
      return;
    }

    // Phase-locked `LEM3` frame-to-frame interpolation (`Q23`) driven by measured `dtSec`
    if (
      this.currentInput &&
      this.lem3PrevSnapshot &&
      this.lem3CurrResult &&
      this.lem3Alpha < 1.0 &&
      measuredDtSec > 0
    ) {
      this.lem3ElapsedSec = Math.min(this.lem3SpanSec, this.lem3ElapsedSec + measuredDtSec);
      const nextAlpha =
        this.lem3SpanSec > 1e-5 ? Math.min(1.0, this.lem3ElapsedSec / this.lem3SpanSec) : 1.0;
      if (Math.abs(nextAlpha - this.lem3Alpha) > 1e-4) {
        this.lem3Alpha = nextAlpha;
        this.uploadHydroTexture(this.currentInput.project, this.lem3CurrResult, this.lem3Alpha);
        this.updateGaugeCollars(this.currentInput.project, this.lem3CurrResult, this.lem3Alpha);
      }
    }

    this.updateVessel6DofHawsersAndFenders(simTimeSec);
  }

  public raycastInteractive(
    raycaster: THREE.Raycaster,
    camera: THREE.Camera,
    ndc: THREE.Vector2,
  ): SpatialPickHit | null {
    raycaster.setFromCamera(ndc, camera);

    if (this.gizmoPickTargets.length > 0) {
      const gHits = raycaster.intersectObjects(this.gizmoPickTargets, false);
      if (gHits.length > 0) {
        const obj = gHits[0].object;
        const mode = obj.userData.gizmoMode as StructureGizmoMode | undefined;
        const ouvrageId = obj.userData.ouvrageId as string | undefined;
        const vertexIndex =
          typeof obj.userData.vertexIndex === "number" ? obj.userData.vertexIndex : undefined;
        if (mode && ouvrageId) {
          return {
            kind: "gizmo",
            ouvrageId,
            mode,
            vertexIndex,
            point: gHits[0].point.clone(),
          };
        }
      }
    }

    if (this.gaugePickTargets.length > 0) {
      const pHits = raycaster.intersectObjects(this.gaugePickTargets, false);
      if (pHits.length > 0) {
        const gaugeId = pHits[0].object.userData.gaugeId as number | undefined;
        if (typeof gaugeId === "number") {
          return { kind: "gauge", gaugeId, point: pHits[0].point.clone() };
        }
      }
    }

    if (this.vesselGroup.visible && this.vesselPickTargets.length > 0) {
      const vHits = raycaster.intersectObjects(this.vesselPickTargets, false);
      if (vHits.length > 0) {
        return { kind: "navire", point: vHits[0].point.clone() };
      }
    }

    const allStructMeshes: THREE.Object3D[] = [];
    for (const list of this.pickTargetsByOuvrage.values()) {
      for (const m of list) allStructMeshes.push(m);
    }
    if (allStructMeshes.length > 0) {
      const sHits = raycaster.intersectObjects(allStructMeshes, false);
      if (sHits.length > 0) {
        let cur: THREE.Object3D | null = sHits[0].object;
        while (cur) {
          if (typeof cur.userData.ouvrageId === "string") {
            return {
              kind: "ouvrage",
              ouvrageId: cur.userData.ouvrageId,
              point: sHits[0].point.clone(),
            };
          }
          cur = cur.parent;
        }
      }
    }

    if (this.waterMesh?.visible) {
      const wHits = raycaster.intersectObject(this.waterMesh, false);
      if (wHits.length > 0) {
        return { kind: "ocean", point: wHits[0].point.clone() };
      }
    }

    const tHits = raycaster.intersectObjects(this.terrainGroup.children, true);
    if (tHits.length > 0) {
      return { kind: "ocean", point: tHits[0].point.clone() };
    }

    return null;
  }

  public dispose(): void {
    this.unsubscribeCadCache();
    if (this.vesselHandle) {
      this.vesselHandle.dispose();
      this.vesselHandle = null;
    }
    if (this.sectionSite) disposeSubtree(this.sectionSite);
    disposeSubtree(this.terrainGroup);
    disposeSubtree(this.horizonWaterGroup);
    disposeSubtree(this.isobathsGroup);
    disposeSubtree(this.structuresGroup);
    disposeSubtree(this.gaugesGroup);
    disposeSubtree(this.benchmarkGroup);
    disposeSubtree(this.plumbGroup);
    disposeSubtree(this.gizmoGroup);
    disposeSubtree(this.hawsersGroup);
    if (this.waterMesh) {
      this.waterMesh.geometry.dispose();
      this.waterMesh.material.dispose();
    }
    if (this.celerisTexture) this.celerisTexture.dispose();
    if (this.bathyHsTexture) this.bathyHsTexture.dispose();
    if (this.seicheTexture) this.seicheTexture.dispose();
  }
}
