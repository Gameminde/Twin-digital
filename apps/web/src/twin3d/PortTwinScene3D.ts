import * as THREE from "three";
import { createStandaloneTestVessel } from "../ship3d/vessel/createStandaloneTestVessel";
import { disposeSubtree } from "../ship3d/vessel/materials";
import type { TestVesselHandle } from "../ship3d/vessel/vesselTypes";
import { solveAsymmetricCatenary } from "../ship3d/vessel/catenary";
import type {
  BreakwaterArmorKind,
  PortSelectedEntityId,
  PortTwinConfig1_1,
  PortTwinEvaluation1_1,
  QuayArchitectureId,
} from "../spatial/portTwinPhysics";
import {
  cloneCachedQuayModule,
  getScaledArmorUnitGeometry,
  getScaledVoronoiRockGeometry,
  onCadUnitsUpdated,
  preloadCadUnitGeometries,
  type ExemplaryQuayCadKind,
} from "./CadUnitCache";
import { packNaturalBreakwaterArmor } from "./NaturalArmorPacker";

export interface SbgSixDofPose {
  readonly rollDeg: number | null;
  readonly pitchDeg: number | null;
  readonly yawDeg: number | null;
  readonly heaveM: number | null;
  readonly surgeM: number | null;
  readonly swayM: number | null;
}

export interface PortHawserLiveSample {
  readonly id: string;
  readonly label: string;
  readonly tensionKn: number;
  readonly tensionMblPct: number;
}

export interface PortTwinSceneSyncInput {
  readonly config: PortTwinConfig1_1;
  readonly evaluation: PortTwinEvaluation1_1 | null;
  readonly selectedEntity: PortSelectedEntityId;
  readonly hoveredEntity: PortSelectedEntityId | null;
  readonly sbgPose?: SbgSixDofPose | null;
  readonly polarity?: "dark" | "light";
}

const DOMAIN_X_MIN = -480;
const DOMAIN_X_MAX = 480;
const DOMAIN_Z_MIN = -360;
const DOMAIN_Z_MAX = 320;

const QUAI_NORD_FACE_Z = 158.0;
const QUAI_NORD_CENTER_X = -35.0;
const VESSEL_BERTH_CENTER_X = -78.0;
const QUAI_EST_FACE_X = 268.0;
const QUAI_EST_CENTER_Z = 52.0;
const FOND_DARSE_X = -296.0;

/**
 * Injects a physical intertidal & wave-swash Wetness Line into a MeshStandardMaterial:
 * surfaces in `[y = -1.8 m .. +uWetHeightM]` darken (`albedo * 0.56`) and become glossy (`roughness -> 0.14`).
 */
function applyWetnessLineShader(
  mat: THREE.MeshStandardMaterial,
  wetHeightUniform: { value: number },
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetHeightM = wetHeightUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vWorldPosWet;",
      )
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvWorldPosWet = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uWetHeightM;\nvarying vec3 vWorldPosWet;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float wetBand = 1.0 - smoothstep(-0.2, max(0.8, uWetHeightM), vWorldPosWet.y);
        float algaeBand = exp(-pow((vWorldPosWet.y - 0.15) / 0.75, 2.0));
        // Subtle triplanar micro-grain so concrete & stone never look flat plastic
        float grain = sin(vWorldPosWet.x * 1.7 + vWorldPosWet.z * 1.3) * 0.035
                    + sin(vWorldPosWet.x * 6.1 - vWorldPosWet.y * 5.3) * 0.025;
        diffuseColor.rgb *= (1.0 + grain);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.52, 0.56, 0.60), wetBand * 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.27, 0.22), algaeBand * 0.26);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        float wetRough = 1.0 - smoothstep(-0.2, max(0.8, uWetHeightM), vWorldPosWet.y);
        roughnessFactor = mix(roughnessFactor, 0.14, wetRough * 0.88);`,
      );
  };
  mat.customProgramCacheKey = () => "port-wetness-line-v1";
}

/**
 * Evaluates continuous harbor & coastal terrain elevation `y(x, z)` in 1:1 metres (ZH = 0).
 */
export function evaluateHarborBathymetryY(
  x: number,
  z: number,
  channelDepthM: number,
): number {
  const dBassin = -Math.max(8.0, channelDepthM);

  // North port terminal apron & coastal hinterland (`z >= QUAI_NORD_FACE_Z`)
  if (z >= QUAI_NORD_FACE_Z) {
    const inland = z - QUAI_NORD_FACE_Z;
    if (inland <= 22.0) {
      // Recessed 0.22 m below CAD quay deck top (+4.5 m) to guarantee zero coplanar z-fighting!
      return 4.28;
    }
    if (inland <= 92.0) {
      return 4.5; // Flat paved container terminal apron
    }
    // Gentle Mediterranean coastal hills rising behind the port terminal
    const hill = Math.min(26.0, ((inland - 92.0) / 68.0) * 18.0);
    const ridge = 3.2 * Math.sin(x * 0.014) + 1.8 * Math.cos(z * 0.022);
    return 4.5 + hill + ridge * Math.min(1.0, (inland - 92.0) / 35.0);
  }

  // East terminal mole (`x >= QUAI_EST_FACE_X` and `z >= -72`)
  if (x >= QUAI_EST_FACE_X && z >= -72.0) {
    return x - QUAI_EST_FACE_X <= 22.0 ? 4.28 : 4.5;
  }

  // Western rocky headland rooting the Main Breakwater (`x <= -296` and `z >= -105`)
  if (x <= -296.0 && z >= -105.0) {
    if (x > -318.0) return 4.28;
    const wDist = Math.min(1.0, (-318.0 - x) / 65.0);
    return 4.5 + wDist * 9.5 + 1.4 * Math.sin(z * 0.04 + x * 0.03);
  }

  // Offshore shoaling seabed (`z < -95`): -34 m offshore shoaling to `(dBassin - 3.0)` at breakwater toe
  if (z < -95.0) {
    const t = Math.max(0, Math.min(1, (-95.0 - z) / (-95.0 - DOMAIN_Z_MIN)));
    const base = (dBassin - 2.5) * (1 - t) + -34.0 * t;
    const ripple = 0.45 * Math.sin(x * 0.025 + z * 0.018);
    return base + ripple;
  }

  // Dredged navigation channel & inner harbor turning basin
  return dBassin + 0.18 * Math.sin(x * 0.03) * Math.cos(z * 0.03);
}

const HARBOR_WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uHm0Large;
  uniform float uHm0Pied;
  uniform float uTp;
  uniform float uWaveDirRad;
  uniform float uPassX;
  uniform float uPassZ;
  uniform float uDigueAngleTan;
  uniform float uKrNord;
  uniform float uKrEst;
  uniform sampler2D uAgitationTex;

  varying vec3 vWorldPos;
  varying float vLocalHs;
  varying float vWaveEta;
  varying float vFoamMask;

  float evalOceanEta(vec2 xz, float hsLocal) {
    float ampScale = clamp(hsLocal * 0.34, 0.01, 4.2);
    float w0 = 6.2831853 / max(3.5, uTp);
    float k0 = (w0 * w0) / 9.81 * 1.18;

    vec2 dirInc = vec2(-sin(uWaveDirRad), cos(uWaveDirRad));
    float zDigue = -90.0 + (xz.x + 120.0) * uDigueAngleTan;

    float eta = 0.0;
    if (xz.y < zDigue) {
      // Open sea multidirectional JONSWAP-like wave train
      vec2 d1 = normalize(dirInc + vec2(0.16, 0.05));
      vec2 d2 = normalize(dirInc + vec2(-0.19, 0.08));
      eta += 0.56 * ampScale * sin(dot(xz, dirInc) * k0 - w0 * uTime);
      eta += 0.28 * ampScale * sin(dot(xz, d1) * (k0 * 1.34) - (w0 * 1.16) * uTime + 1.3);
      eta += 0.18 * ampScale * sin(dot(xz, d2) * (k0 * 1.78) - (w0 * 1.33) * uTime + 2.7);
    } else {
      // Diffracted radial wave fronts emanating smoothly from the Harbor Entrance Pass
      vec2 fromPass = xz - vec2(uPassX, uPassZ);
      float rPass = length(fromPass) + 1.0;
      eta += 0.62 * ampScale * sin(rPass * k0 - w0 * uTime);
      eta += 0.25 * ampScale * sin(rPass * (k0 * 1.42) - (w0 * 1.19) * uTime + 0.9);

      // Partial standing clapotis reflection in front of Quai Nord & Quai Est
      float distNord = max(0.0, 158.0 - xz.y);
      float reflNord = uKrNord * exp(-distNord / 95.0);
      eta += 0.42 * ampScale * reflNord * sin((158.0 - distNord) * k0 + w0 * uTime);

      float distEst = max(0.0, 268.0 - xz.x);
      float reflEst = uKrEst * exp(-distEst / 85.0);
      eta += 0.32 * ampScale * reflEst * sin((268.0 - distEst) * k0 + w0 * uTime + 0.6);
    }
    return eta;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec2 uvField = vec2(
      clamp((wp.x - (-420.0)) / 840.0, 0.0, 1.0),
      clamp((wp.z - (-320.0)) / 640.0, 0.0, 1.0)
    );
    float hsLocal = texture2D(uAgitationTex, uvField).r;
    float eta = evalOceanEta(wp.xz, hsLocal);
    wp.y += eta;

    vWorldPos = wp.xyz;
    vLocalHs = hsLocal;
    vWaveEta = eta;
    vFoamMask = smoothstep(0.55, 1.65, abs(eta) / max(0.25, hsLocal * 0.42)) * smoothstep(0.65, 2.4, hsLocal);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const HARBOR_WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uChannelDepth;
  uniform int uVisualMode; // 0 = realistic, 1 = agitation_map, 2 = forces
  uniform vec3 uSunDir;
  uniform float uHsPiancLimit;

  varying vec3 vWorldPos;
  varying float vLocalHs;
  varying float vWaveEta;
  varying float vFoamMask;

  vec3 agitationColorRamp(float hs) {
    // Calm emerald (< 0.35 m) -> turquoise (0.55 m) -> amber (0.95 m) -> crimson (> 1.5 m)
    vec3 cCalm = vec3(0.06, 0.68, 0.52);
    vec3 cMod  = vec3(0.14, 0.72, 0.86);
    vec3 cWarn = vec3(0.95, 0.62, 0.11);
    vec3 cCrit = vec3(0.91, 0.20, 0.25);
    if (hs < 0.45) return mix(cCalm, cMod, clamp(hs / 0.45, 0.0, 1.0));
    if (hs < 0.90) return mix(cMod, cWarn, clamp((hs - 0.45) / 0.45, 0.0, 1.0));
    return mix(cWarn, cCrit, clamp((hs - 0.90) / 0.85, 0.0, 1.0));
  }

  void main() {
    // Multi-scale capillary surface normal for realistic Mediterranean sun glints & Fresnel
    vec2 p = vWorldPos.xz;
    float r1 = sin(p.x * 0.42 + uTime * 1.5) * cos(p.y * 0.37 - uTime * 1.2);
    float r2 = sin(p.x * 1.15 - p.y * 0.92 + uTime * 2.1);
    float slopeScale = 0.035 + 0.055 * clamp(vLocalHs / 3.0, 0.05, 1.2);
    vec3 dxPos = dFdx(vWorldPos);
    vec3 dyPos = dFdy(vWorldPos);
    vec3 geomN = normalize(cross(dxPos, dyPos));
    if (geomN.y < 0.0) geomN = -geomN;
    vec3 N = normalize(geomN + vec3((r1 + 0.5 * r2) * slopeScale, 0.0, (r2 - 0.5 * r1) * slopeScale));

    vec3 V = normalize(cameraPosition - vWorldPos);
    float NoV = clamp(dot(N, V), 0.02, 1.0);
    float fresnel = 0.025 + 0.975 * pow(1.0 - NoV, 4.6);

    // Beer-Lambert depth tinting: deep sapphire offshore -> emerald/teal in dredged harbor
    float offshoreFactor = smoothstep(-75.0, -240.0, vWorldPos.z);
    vec3 deepSapphire = vec3(0.025, 0.135, 0.265);
    vec3 harborTeal   = vec3(0.045, 0.245, 0.315);
    vec3 skyReflect   = vec3(0.46, 0.64, 0.82);

    vec3 waterBody = mix(harborTeal, deepSapphire, offshoreFactor);
    vec3 baseColor = mix(waterBody, skyReflect, clamp(fresnel * 0.82, 0.0, 0.88));

    // Specular sun reflection
    vec3 H = normalize(normalize(uSunDir) + V);
    float spec = pow(max(dot(N, H), 0.0), 140.0) * 1.15;
    baseColor += vec3(1.0, 0.97, 0.90) * spec;

    // Whitecap & breakwater splash foam
    float crestFoam = smoothstep(0.32, 0.95, vWaveEta / max(0.35, vLocalHs * 0.55)) * smoothstep(1.1, 3.2, vLocalHs);
    float splashDigue = exp(-pow((vWorldPos.z - (-92.0)) / 8.5, 2.0)) * step(-315.0, vWorldPos.x) * step(vWorldPos.x, 120.0) * clamp(vLocalHs / 4.0, 0.0, 0.75);
    float totalFoam = clamp(crestFoam * 0.65 + vFoamMask * 0.35 + splashDigue, 0.0, 0.88);
    baseColor = mix(baseColor, vec3(0.92, 0.96, 0.99), totalFoam);

    if (uVisualMode == 1) {
      // Scientific Iso-Hs Agitation Map blended onto 3D undulating waves
      vec3 heat = agitationColorRamp(vLocalHs);
      float isoStep = abs(fract(vLocalHs / 0.25 - 0.5) - 0.5);
      float contourLine = 1.0 - smoothstep(0.0, 0.055, isoStep);
      float piancLine = 1.0 - smoothstep(0.0, 0.035, abs(vLocalHs - uHsPiancLimit));
      baseColor = mix(baseColor, heat, 0.68);
      baseColor = mix(baseColor, vec3(0.98, 0.99, 1.0), contourLine * 0.32);
      baseColor = mix(baseColor, vec3(1.0, 0.92, 0.25), piancLine * 0.75);
    } else if (uVisualMode == 2) {
      // Forces & Rupture mode: subtle calm dark sea so structural utilization & hawser tensions pop
      baseColor = mix(baseColor * 0.78, agitationColorRamp(vLocalHs), 0.22);
    }

    gl_FragColor = vec4(baseColor, 0.93);
  }
`;

const HAWSER_DEFS: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly shipNormX: number;
  readonly shipNormZ: number;
  readonly bollardOffsetX: number;
}> = [
  { id: "L1", label: "Pointe AV-1", shipNormX: 0.46, shipNormZ: 0.42, bollardOffsetX: 235 },
  { id: "L2", label: "Pointe AV-2", shipNormX: 0.43, shipNormZ: 0.46, bollardOffsetX: 205 },
  { id: "L3", label: "Traversier AV", shipNormX: 0.32, shipNormZ: 0.49, bollardOffsetX: 135 },
  { id: "L4", label: "Garde AV", shipNormX: 0.18, shipNormZ: 0.49, bollardOffsetX: 55 },
  { id: "L5", label: "Garde AR", shipNormX: -0.18, shipNormZ: 0.49, bollardOffsetX: -55 },
  { id: "L6", label: "Traversier AR", shipNormX: -0.32, shipNormZ: 0.49, bollardOffsetX: -135 },
  { id: "L7", label: "Pointe AR-1", shipNormX: -0.43, shipNormZ: 0.46, bollardOffsetX: -205 },
  { id: "L8", label: "Pointe AR-2", shipNormX: -0.46, shipNormZ: 0.42, bollardOffsetX: -235 },
];

export class PortTwinScene3D {
  public readonly group = new THREE.Group();
  public readonly pickTargets: Map<PortSelectedEntityId, THREE.Object3D[]> = new Map();

  private readonly terrainGroup = new THREE.Group();
  private readonly breakwaterGroup = new THREE.Group();
  private readonly quaiNordGroup = new THREE.Group();
  private readonly quaiEstGroup = new THREE.Group();
  private readonly fondDarseGroup = new THREE.Group();
  private readonly vesselAnchorGroup = new THREE.Group();
  private readonly hawsersGroup = new THREE.Group();
  private readonly selectionHighlightGroup = new THREE.Group();
  private readonly surgicalCutPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  private readonly surgicalCapGroup = new THREE.Group();

  private readonly wetHeightUniform = { value: 2.2 };
  private agitationTex: THREE.DataTexture;
  private waterMesh!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private vesselHandle: TestVesselHandle | null = null;
  private vesselBaseScale = 100.0;
  private currentVesselLoaM = 400.0;

  private readonly hawserLines: Array<{
    readonly def: (typeof HAWSER_DEFS)[number];
    readonly mesh: THREE.Mesh<THREE.TubeGeometry, THREE.MeshStandardMaterial>;
    readonly points: THREE.Vector3[];
  }> = [];

  private terrainSig = "";
  private breakwaterSig = "";
  private quaysSig = "";
  private vesselSig = "";
  private cadRefreshRevision = 0;
  private readonly unsubCad: () => void;

  private lastSync: PortTwinSceneSyncInput | null = null;

  constructor() {
    this.group.name = "PORT_TWIN_1_1_WORLD";
    this.terrainGroup.name = "PORT_TERRAIN_1_1";
    this.breakwaterGroup.name = "PORT_MAIN_BREAKWATER_1_1";
    this.quaiNordGroup.name = "PORT_QUAI_NORD_1_1";
    this.quaiEstGroup.name = "PORT_QUAI_EST_1_1";
    this.fondDarseGroup.name = "PORT_FOND_DARSE_1_1";
    this.vesselAnchorGroup.name = "PORT_MOORED_VESSEL_1_1";
    this.hawsersGroup.name = "PORT_MOORING_HAWSERS_1_1";

    this.agitationTex = this.createAgitationTexture(32, 24);
    this.buildOceanMesh();
    this.initHawserMeshes();

    this.group.add(
      this.terrainGroup,
      this.breakwaterGroup,
      this.quaiNordGroup,
      this.quaiEstGroup,
      this.fondDarseGroup,
      this.vesselAnchorGroup,
      this.hawsersGroup,
      this.surgicalCapGroup,
      this.selectionHighlightGroup,
    );

    preloadCadUnitGeometries();
    this.unsubCad = onCadUnitsUpdated(() => {
      this.cadRefreshRevision += 1;
      if (this.lastSync) {
        this.breakwaterSig = "";
        this.quaysSig = "";
        this.sync(this.lastSync);
      }
    });
  }

  private createAgitationTexture(nx: number, nz: number): THREE.DataTexture {
    const data = new Float32Array(nx * nz * 4);
    for (let i = 0; i < nx * nz; i += 1) {
      data[i * 4] = 0.5;
      data[i * 4 + 3] = 1.0;
    }
    const tex = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  private buildOceanMesh(): void {
    const widthX = DOMAIN_X_MAX - DOMAIN_X_MIN;
    const depthZ = 210 - DOMAIN_Z_MIN;
    const geom = new THREE.PlaneGeometry(widthX, depthZ, 196, 148);
    geom.rotateX(-Math.PI / 2);

    const mat = new THREE.ShaderMaterial({
      name: "HARBOR_OCEAN_1_1_SHADER",
      uniforms: {
        uTime: { value: 0 },
        uHm0Large: { value: 5.8 },
        uHm0Pied: { value: 5.2 },
        uTp: { value: 11.8 },
        uWaveDirRad: { value: (340 * Math.PI) / 180 },
        uPassX: { value: 140 },
        uPassZ: { value: -85 },
        uDigueAngleTan: { value: 0 },
        uKrNord: { value: 0.35 },
        uKrEst: { value: 0.25 },
        uChannelDepth: { value: 16.5 },
        uVisualMode: { value: 0 },
        uSunDir: { value: new THREE.Vector3(-0.45, 0.68, -0.58).normalize() },
        uHsPiancLimit: { value: 0.5 },
        uAgitationTex: { value: this.agitationTex },
      },
      vertexShader: HARBOR_WATER_VERTEX_SHADER,
      fragmentShader: HARBOR_WATER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });

    this.waterMesh = new THREE.Mesh(geom, mat);
    this.waterMesh.name = "PORT_OCEAN_SURFACE_1_1";
    this.waterMesh.position.set(
      (DOMAIN_X_MIN + DOMAIN_X_MAX) * 0.5,
      0,
      (DOMAIN_Z_MIN + 210) * 0.5,
    );
    this.waterMesh.userData.portEntityId = "ocean";
    this.group.add(this.waterMesh);
  }

  private initHawserMeshes(): void {
    const pts = Array.from({ length: 20 }, (_, i) => new THREE.Vector3(i, 4, 150));
    for (const def of HAWSER_DEFS) {
      const curve = new THREE.CatmullRomCurve3(pts);
      const geom = new THREE.TubeGeometry(curve, 18, 0.32, 6, false);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x064e3b,
        emissiveIntensity: 0.35,
        roughness: 0.45,
        metalness: 0.25,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.name = `PORT_HAWSER_${def.id}`;
      mesh.castShadow = true;
      mesh.userData.portEntityId = "navire";
      this.hawsersGroup.add(mesh);
      this.hawserLines.push({ def, mesh, points: pts.map((p) => p.clone()) });
    }
  }

  private rebuildTerrainAndTerminal(cfg: PortTwinConfig1_1): void {
    disposeSubtree(this.terrainGroup);
    this.terrainGroup.clear();

    const nx = 96;
    const nz = 76;
    const wX = DOMAIN_X_MAX - DOMAIN_X_MIN;
    const wZ = DOMAIN_Z_MAX - DOMAIN_Z_MIN;
    const geom = new THREE.PlaneGeometry(wX, wZ, nx, nz);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.getAttribute("position") as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cDeepSand = new THREE.Color(0x253746);
    const cChannel = new THREE.Color(0x364a58);
    const cApron = new THREE.Color(0x4e5964);
    const cHinterland = new THREE.Color(0x56634d);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i) + (DOMAIN_X_MIN + DOMAIN_X_MAX) * 0.5;
      const z = pos.getZ(i) + (DOMAIN_Z_MIN + DOMAIN_Z_MAX) * 0.5;
      const y = evaluateHarborBathymetryY(x, z, cfg.profondeurBassinM);
      pos.setY(i, y);

      if (y >= 4.2 && z > QUAI_NORD_FACE_Z + 94) {
        tmp.copy(cHinterland).offsetHSL(0, 0, Math.min(0.1, (y - 4.5) * 0.004));
      } else if (y >= 3.8) {
        tmp.copy(cApron);
      } else if (y > -20) {
        tmp.copy(cChannel);
      } else {
        tmp.copy(cDeepSand);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
    });
    applyWetnessLineShader(terrainMat, this.wetHeightUniform);

    const terrainMesh = new THREE.Mesh(geom, terrainMat);
    terrainMesh.position.set(
      (DOMAIN_X_MIN + DOMAIN_X_MAX) * 0.5,
      0,
      (DOMAIN_Z_MIN + DOMAIN_Z_MAX) * 0.5,
    );
    terrainMesh.receiveShadow = true;
    terrainMesh.name = "PORT_BATHYMETRY_TERRAIN";
    this.terrainGroup.add(terrainMesh);

    // Realistic Port Terminal Superstructures on North Apron:
    // 2 STS Portainer Cranes + Articulated Container Yard Stacks + High-mast Port Lights
    this.buildPortTerminalFurniture();
  }

  private buildPortTerminalFurniture(): void {
    const craneMat = new THREE.MeshStandardMaterial({
      color: 0xd97706, // Classic maritime port crane amber-ochre / steel
      roughness: 0.46,
      metalness: 0.52,
    });
    const steelDark = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.5,
      metalness: 0.65,
    });

    // Concrete quay coping apron & maritime safety yellow edge line behind Quai Nord CAD deck (`z > +178`)
    const copingStrip = new THREE.Mesh(
      new THREE.BoxGeometry(560, 0.24, 14.0),
      new THREE.MeshStandardMaterial({ color: 0x6f7a85, roughness: 0.84 }),
    );
    copingStrip.position.set(QUAI_NORD_CENTER_X, 4.46, QUAI_NORD_FACE_Z + 25.0);
    copingStrip.receiveShadow = true;
    this.terrainGroup.add(copingStrip);

    const yellowEdge = new THREE.Mesh(
      new THREE.BoxGeometry(520, 0.14, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 }),
    );
    yellowEdge.position.set(QUAI_NORD_CENTER_X, 4.58, QUAI_NORD_FACE_Z - 1.25);
    this.terrainGroup.add(yellowEdge);

    for (const craneX of [-158, -8]) {
      const crane = new THREE.Group();
      crane.position.set(craneX, 4.5, QUAI_NORD_FACE_Z + 10.5);

      const legGeom = new THREE.BoxGeometry(2.1, 56, 2.1);
      for (const lx of [-9.5, 9.5]) {
        for (const lz of [-8.0, 8.0]) {
          const leg = new THREE.Mesh(legGeom, craneMat);
          leg.position.set(lx, 28, lz);
          leg.castShadow = true;
          crane.add(leg);
        }
      }
      // Cross portal beams
      for (const lx of [-9.5, 9.5]) {
        const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.4, 18.0), craneMat);
        tieBeam.position.set(lx, 26, 0);
        crane.add(tieBeam);
      }
      // Super-Post-Panamax outreach boom extending cleanly above 24-row ULCS container stacks!
      const boom = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.8, 108), craneMat);
      boom.position.set(0, 55.5, -28);
      boom.castShadow = true;
      crane.add(boom);

      // Apex A-frame & diagonal forestay / backstay tie-rods
      const apex = new THREE.Mesh(new THREE.BoxGeometry(19, 18, 2.4), craneMat);
      apex.position.set(0, 65, 2);
      crane.add(apex);

      const stayGeom = new THREE.CylinderGeometry(0.28, 0.28, 52, 8);
      const forestay = new THREE.Mesh(stayGeom, steelDark);
      forestay.position.set(0, 62, -22);
      forestay.rotation.x = 1.24;
      crane.add(forestay);

      const trolley = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.8, 6.2), steelDark);
      trolley.position.set(0, 52.8, -38);
      crane.add(trolley);

      this.terrainGroup.add(crane);
    }

    // Container yard stacks on apron (`z = 195 .. 235 m`) using 1 InstancedMesh for crisp realism at zero draw cost
    const boxGeom = new THREE.BoxGeometry(12.2, 2.9, 2.44);
    const boxMat = new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0.28 });
    const palette = [
      new THREE.Color(0x1e3a5f),
      new THREE.Color(0x0f766e),
      new THREE.Color(0x9a3412),
      new THREE.Color(0x374151),
      new THREE.Color(0xb45309),
      new THREE.Color(0x1d4ed8),
    ];
    const placements: Array<{ pos: THREE.Vector3; col: THREE.Color }> = [];
    let seed = 19;
    for (let row = 0; row < 4; row += 1) {
      for (let bay = 0; bay < 14; bay += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const tiers = 1 + (seed % 4);
        const bx = -225 + bay * 28 + (row % 2) * 3.5;
        const bz = QUAI_NORD_FACE_Z + 36 + row * 11.5;
        for (let t = 0; t < tiers; t += 1) {
          placements.push({
            pos: new THREE.Vector3(bx, 4.5 + 1.45 + t * 2.92, bz),
            col: palette[(seed + t * 3) % palette.length],
          });
        }
      }
    }
    const inst = new THREE.InstancedMesh(boxGeom, boxMat, placements.length);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < placements.length; i += 1) {
      m4.makeTranslation(placements[i].pos.x, placements[i].pos.y, placements[i].pos.z);
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, placements[i].col);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    this.terrainGroup.add(inst);
  }

  private rebuildBreakwaters(
    cfg: PortTwinConfig1_1,
    evalRes: PortTwinEvaluation1_1 | null,
  ): void {
    disposeSubtree(this.breakwaterGroup);
    this.breakwaterGroup.clear();

    const clipPlanes = cfg.surgicalCutActive ? [this.surgicalCutPlane] : [];

    // Main Breakwater geometry from Western root `(-315, -95)` along angle `digueAngleDeg`
    const startX = -315.0;
    const startZ = -95.0;
    const rad = (cfg.digueAngleDeg * Math.PI) / 180;
    const dirX = Math.cos(rad);
    const dirZ = Math.sin(rad) * 0.45;
    const dirNorm = Math.hypot(dirX, dirZ);
    const ux = dirX / dirNorm;
    const uz = dirZ / dirNorm;
    const len = Math.max(320, Math.min(640, cfg.digueLongueurM * 0.72));
    const endX = startX + ux * len;
    const endZ = startZ + uz * len;

    // Seaward normal pointing South-South-West toward open sea (`z < -95`)
    const seaNX = uz;
    const seaNZ = -ux;

    const toeY = -Math.max(12.0, cfg.profondeurBassinM + 2.5);
    const crestY = Math.max(3.5, cfg.digueRcM);
    const totalH = crestY - toeY;
    const cot = cfg.digueArchitecture === "caisson_mixte" ? 1.5 : cfg.digueCotAlpha;

    // Position surgical 3D cut plane cleanly through the outer third of the Main Breakwater or active Quay
    if (cfg.surgicalCutActive) {
      this.surgicalCutPlane.setFromNormalAndCoplanarPoint(
        new THREE.Vector3(-ux, 0, -uz),
        new THREE.Vector3(startX + ux * (len * 0.66), 0, startZ + uz * (len * 0.66)),
      );
    }

    const util = evalRes ? evalRes.digue.utilisationStabilite : 0.55;
    const forcesMode = cfg.visualLayer === "forces";
    const statusColor =
      util <= 0.85 ? 0x10b981 : util <= 1.05 ? 0xf59e0b : 0xef4444;

    // 1. Multilayer Core + Filter Underlayer + Toe Berm + Concrete Wave Crown Wall
    const coreShape = new THREE.Shape();
    const halfCrest = 5.5;
    const seaToeR = halfCrest + totalH * cot;
    const leeToeR = halfCrest + totalH * 1.65;

    if (cfg.digueArchitecture === "talus_multicouche") {
      // Inner quarry-run core (`Noyau TVC`)
      coreShape.moveTo(-leeToeR + 3.5, toeY);
      coreShape.lineTo(seaToeR - 4.5, toeY);
      coreShape.lineTo(halfCrest - 1.2, crestY - 2.6);
      coreShape.lineTo(-halfCrest + 1.0, crestY - 2.6);
      coreShape.closePath();

      const coreGeom = new THREE.ExtrudeGeometry(coreShape, { depth: len, bevelEnabled: false });
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x5c5349,
        roughness: 0.92,
        metalness: 0.02,
        clippingPlanes: clipPlanes,
      });
      applyWetnessLineShader(coreMat, this.wetHeightUniform);
      const coreMesh = new THREE.Mesh(coreGeom, coreMat);
      this.orientExtrusionAlongAxis(coreMesh, startX, startZ, ux, uz, seaNX, seaNZ);
      coreMesh.userData.portEntityId = "digue_principale";
      this.breakwaterGroup.add(coreMesh);

      // Secondary filter underlayer (`Sous-couche filtre CIRIA`) + Toe Berm (`Butée de pied`)
      const filterShape = new THREE.Shape();
      filterShape.moveTo(-leeToeR, toeY);
      filterShape.lineTo(seaToeR + 5.5, toeY);
      filterShape.lineTo(seaToeR + 4.2, toeY + 3.2);
      filterShape.lineTo(seaToeR - 1.2, toeY + 3.2);
      filterShape.lineTo(halfCrest, crestY - 1.4);
      filterShape.lineTo(-halfCrest, crestY - 1.4);
      filterShape.closePath();

      const filterGeom = new THREE.ExtrudeGeometry(filterShape, { depth: len, bevelEnabled: false });
      const filterMat = new THREE.MeshStandardMaterial({
        color: 0x4b5560,
        roughness: 0.88,
        metalness: 0.03,
        clippingPlanes: clipPlanes,
      });
      applyWetnessLineShader(filterMat, this.wetHeightUniform);
      const filterMesh = new THREE.Mesh(filterGeom, filterMat);
      this.orientExtrusionAlongAxis(filterMesh, startX, startZ, ux, uz, seaNX, seaNZ);
      filterMesh.castShadow = true;
      filterMesh.receiveShadow = true;
      filterMesh.userData.portEntityId = "digue_principale";
      this.breakwaterGroup.add(filterMesh);

      // Conical 3D Roundhead core (`Musoir 3D`)
      const musoirCone = new THREE.Mesh(
        new THREE.ConeGeometry(seaToeR * 0.92, totalH - 1.2, 28),
        filterMat,
      );
      musoirCone.position.set(endX, toeY + (totalH - 1.2) * 0.5, endZ);
      musoirCone.castShadow = true;
      musoirCone.receiveShadow = true;
      musoirCone.userData.portEntityId = "digue_principale";
      this.breakwaterGroup.add(musoirCone);

      // Concrete Crown Parapet Wall (`Mur de garde à bec déflecteur`)
      const crownShape = new THREE.Shape();
      crownShape.moveTo(-halfCrest, crestY - 1.5);
      crownShape.lineTo(halfCrest, crestY - 1.5);
      crownShape.lineTo(halfCrest, crestY - 0.5);
      crownShape.lineTo(-0.8, crestY - 0.5);
      crownShape.lineTo(-0.8, crestY + 1.8);
      crownShape.lineTo(0.4, crestY + 2.4); // Bullnose wave return lip
      crownShape.lineTo(-halfCrest * 0.65, crestY + 2.4);
      crownShape.closePath();

      const crownGeom = new THREE.ExtrudeGeometry(crownShape, { depth: len, bevelEnabled: false });
      const crownMat = new THREE.MeshStandardMaterial({
        color: forcesMode ? statusColor : 0x9aa5ae,
        roughness: 0.74,
        metalness: 0.05,
        clippingPlanes: clipPlanes,
      });
      applyWetnessLineShader(crownMat, this.wetHeightUniform);
      const crownMesh = new THREE.Mesh(crownGeom, crownMat);
      this.orientExtrusionAlongAxis(crownMesh, startX, startZ, ux, uz, seaNX, seaNZ);
      crownMesh.castShadow = true;
      crownMesh.receiveShadow = true;
      crownMesh.userData.portEntityId = "digue_principale";
      this.breakwaterGroup.add(crownMesh);

      // Natural Non-Grid Poisson-Disk + Contact-Relaxed Armor Layer (Voronoi Rocks OR Concrete B-Rep Units)
      this.populateBreakwaterNaturalArmor(
        cfg,
        startX,
        startZ,
        endX,
        endZ,
        seaNX,
        seaNZ,
        toeY + 2.2,
        crestY - 0.8,
        cot,
        halfCrest,
        forcesMode ? statusColor : null,
        clipPlanes,
      );
    } else {
      // Composite Vertical Caisson Breakwater (`Digue Mixte Caisson`, Kr ~ 0.85)
      const bermH = Math.max(4.5, totalH * 0.32);
      const bermShape = new THREE.Shape();
      bermShape.moveTo(-26, toeY);
      bermShape.lineTo(30, toeY);
      bermShape.lineTo(16, toeY + bermH);
      bermShape.lineTo(-16, toeY + bermH);
      bermShape.closePath();
      const bermGeom = new THREE.ExtrudeGeometry(bermShape, { depth: len, bevelEnabled: false });
      const bermMat = new THREE.MeshStandardMaterial({
        color: 0x565e66,
        roughness: 0.9,
        clippingPlanes: clipPlanes,
      });
      const bermMesh = new THREE.Mesh(bermGeom, bermMat);
      this.orientExtrusionAlongAxis(bermMesh, startX, startZ, ux, uz, seaNX, seaNZ);
      bermMesh.userData.portEntityId = "digue_principale";
      this.breakwaterGroup.add(bermMesh);

      const caisShape = new THREE.Shape();
      caisShape.moveTo(-11, toeY + bermH);
      caisShape.lineTo(11, toeY + bermH);
      caisShape.lineTo(11, crestY + 1.5);
      caisShape.lineTo(12.2, crestY + 2.4);
      caisShape.lineTo(-11, crestY + 2.4);
      caisShape.closePath();
      const caisGeom = new THREE.ExtrudeGeometry(caisShape, { depth: len, bevelEnabled: false });
      const caisMat = new THREE.MeshStandardMaterial({
        color: forcesMode ? statusColor : 0x8f9ba4,
        roughness: 0.76,
        clippingPlanes: clipPlanes,
      });
      applyWetnessLineShader(caisMat, this.wetHeightUniform);
      const caisMesh = new THREE.Mesh(caisGeom, caisMat);
      this.orientExtrusionAlongAxis(caisMesh, startX, startZ, ux, uz, seaNX, seaNZ);
      caisMesh.castShadow = true;
      caisMesh.receiveShadow = true;
      caisMesh.userData.portEntityId = "digue_principale";
      this.breakwaterGroup.add(caisMesh);
    }

    // Roundhead Navigation Beacon (`Feu vert du Musoir`)
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 2.2, 11.5, 16),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 }),
    );
    tower.position.set(endX, crestY + 6.5, endZ);
    tower.castShadow = true;
    tower.userData.portEntityId = "digue_principale";
    this.breakwaterGroup.add(tower);

    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.6, 2.4, 16),
      new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: 1.35,
        roughness: 0.2,
      }),
    );
    lantern.position.set(endX, crestY + 12.8, endZ);
    this.breakwaterGroup.add(lantern);

    // Eastern Counter-Breakwater (`Contre-Digue Est`) framing the Harbor Entrance Pass of width `largeurPasseM`
    const passGap = Math.max(95, cfg.largeurPasseM);
    const leeTipX = endX + passGap;
    const leeTipZ = endZ + 12.0;
    const leeRootX = DOMAIN_X_MAX - 35;
    const leeRootZ = -65.0;
    const leeDx = leeRootX - leeTipX;
    const leeDz = leeRootZ - leeTipZ;
    const leeLen = Math.max(40, Math.hypot(leeDx, leeDz));
    if (leeLen > 45) {
      const lux = leeDx / leeLen;
      const luz = leeDz / leeLen;
      const lShape = new THREE.Shape();
      lShape.moveTo(-22, toeY + 2);
      lShape.lineTo(24, toeY + 2);
      lShape.lineTo(5.5, 6.2);
      lShape.lineTo(-5.5, 6.2);
      lShape.closePath();
      const lGeom = new THREE.ExtrudeGeometry(lShape, { depth: leeLen, bevelEnabled: false });
      const lMat = new THREE.MeshStandardMaterial({ color: 0x677078, roughness: 0.88 });
      applyWetnessLineShader(lMat, this.wetHeightUniform);
      const lMesh = new THREE.Mesh(lGeom, lMat);
      this.orientExtrusionAlongAxis(lMesh, leeTipX, leeTipZ, lux, luz, luz, -lux);
      lMesh.castShadow = true;
      lMesh.receiveShadow = true;
      lMesh.userData.portEntityId = "digue_principale";
      this.breakwaterGroup.add(lMesh);

      const redBeacon = new THREE.Mesh(
        new THREE.CylinderGeometry(1.3, 1.9, 9.5, 14),
        new THREE.MeshStandardMaterial({
          color: 0xef4444,
          emissive: 0xb91c1c,
          emissiveIntensity: 0.65,
        }),
      );
      redBeacon.position.set(leeTipX, 10.5, leeTipZ);
      this.breakwaterGroup.add(redBeacon);
    }

    this.registerEntityTargets("digue_principale", this.breakwaterGroup);
  }

  /**
   * Aligns an `ExtrudeGeometry` (extruded along `+Z_local` from `0..len`, with cross-section X_local = seaward, Y_local = vertical)
   * cleanly onto a world horizontal axis `(startX, startZ) -> +u * (ux, uz)`.
   */
  private orientExtrusionAlongAxis(
    mesh: THREE.Mesh,
    startX: number,
    startZ: number,
    ux: number,
    uz: number,
    seaNX: number,
    seaNZ: number,
  ): void {
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(seaNX, 0, seaNZ),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(ux, 0, uz),
    );
    basis.setPosition(startX, 0, startZ);
    mesh.applyMatrix4(basis);
  }

  private populateBreakwaterNaturalArmor(
    cfg: PortTwinConfig1_1,
    startX: number,
    startZ: number,
    endX: number,
    endZ: number,
    seaNX: number,
    seaNZ: number,
    toeY: number,
    crestY: number,
    cotAlpha: number,
    crestSeawardOffsetM: number,
    overrideHex: number | null,
    clipPlanes: THREE.Plane[],
  ): void {
    const isRock = cfg.digueArmorKind === "roche_voronoi";
    const samples = packNaturalBreakwaterArmor({
      startXZ: [startX, startZ],
      endXZ: [endX, endZ],
      seawardNormalXZ: [seaNX, seaNZ],
      toeY,
      crestY,
      cotAlpha,
      crestSeawardOffsetM,
      dnM: Math.max(1.2, cfg.digueDnM),
      layers: 2,
      isGradedRock: isRock,
      variantCount: isRock ? 3 : 1,
      includeRoundhead: true,
      maxInstances: 2400,
      seed: 202605,
    });

    if (samples.length === 0) return;

    const bucketCount = isRock ? 3 : 1;
    const buckets: Array<typeof samples> = Array.from({ length: bucketCount }, () => []);
    for (const s of samples) {
      buckets[s.variantIndex % bucketCount].push(s);
    }

    const blockMap: Record<Exclude<BreakwaterArmorKind, "roche_voronoi">, "antifer" | "accropode" | "tetrapode"> = {
      antifer: "antifer",
      accropode: "accropode",
      tetrapode: "tetrapode",
    };

    const dummyM = new THREE.Matrix4();
    const scaleVec = new THREE.Vector3();
    const tint = new THREE.Color();

    for (let b = 0; b < bucketCount; b += 1) {
      const list = buckets[b];
      if (list.length === 0) continue;

      const unitGeom = isRock
        ? getScaledVoronoiRockGeometry(b, 1.0)
        : getScaledArmorUnitGeometry(blockMap[cfg.digueArmorKind as Exclude<BreakwaterArmorKind, "roche_voronoi">], 1.0);

      const baseHex =
        overrideHex !== null
          ? overrideHex
          : isRock
            ? b === 0
              ? 0x7a7f85
              : b === 1
                ? 0x6b7278
                : 0x5f666c
            : 0x8b97a1;

      const mat = new THREE.MeshStandardMaterial({
        color: baseHex,
        roughness: isRock ? 0.89 : 0.8,
        metalness: 0.03,
        clippingPlanes: clipPlanes,
      });
      applyWetnessLineShader(mat, this.wetHeightUniform);

      const inst = new THREE.InstancedMesh(unitGeom, mat, list.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.name = `BREAKWATER_NATURAL_ARMOR_${b}`;
      inst.userData.portEntityId = "digue_principale";

      for (let i = 0; i < list.length; i += 1) {
        const item = list[i];
        scaleVec.setScalar(item.scale);
        dummyM.compose(item.position, item.quaternion, scaleVec);
        inst.setMatrixAt(i, dummyM);

        // Subtle stone-to-stone quarry mineral variation so zero repetition is visible
        const shade = item.layer === 0 ? 0.82 : 0.94 + ((i * 37) % 13) * 0.01;
        tint.setRGB(shade, shade, shade * (isRock ? 0.99 : 1.01));
        inst.setColorAt(i, tint);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      this.breakwaterGroup.add(inst);
    }
  }

  private rebuildExemplaryQuays(cfg: PortTwinConfig1_1): void {
    disposeSubtree(this.quaiNordGroup);
    this.quaiNordGroup.clear();
    disposeSubtree(this.quaiEstGroup);
    this.quaiEstGroup.clear();
    disposeSubtree(this.fondDarseGroup);
    this.fondDarseGroup.clear();

    const cutQuayPlane = cfg.surgicalCutActive
      ? [new THREE.Plane(new THREE.Vector3(-1, 0, 0), QUAI_NORD_CENTER_X + 196)]
      : [];

    // 1. Quai Nord · Poste Navire P1 (along z = QUAI_NORD_FACE_Z, facing South `-Z` toward harbor water -> rotY = Math.PI)
    this.buildQuayLine(
      this.quaiNordGroup,
      "quai_nord",
      cfg.quaiNordArch,
      QUAI_NORD_CENTER_X,
      QUAI_NORD_FACE_Z,
      Math.max(240, Math.min(560, cfg.quaiNordLongueurM)),
      Math.PI,
      cfg.quaiNordCoteM,
      cutQuayPlane,
    );

    // 2. Quai Est · Poste Secondaire P2 (along x = QUAI_EST_FACE_X, land at `+X`, water at `-X` -> rotY = -Math.PI / 2)
    this.buildQuayLine(
      this.quaiEstGroup,
      "quai_est",
      cfg.quaiEstArch,
      QUAI_EST_FACE_X,
      QUAI_EST_CENTER_Z,
      216,
      -Math.PI / 2,
      4.5,
      [],
    );

    // 3. Fond de Bassin Ouest (`fond_darse` along x = FOND_DARSE_X, land at `-X`, water at `+X` -> rotY = +Math.PI / 2)
    this.buildQuayLine(
      this.fondDarseGroup,
      "fond_darse",
      cfg.fondDarseArch,
      FOND_DARSE_X,
      48,
      216,
      Math.PI / 2,
      4.5,
      [],
    );

    this.registerEntityTargets("quai_nord", this.quaiNordGroup);
    this.registerEntityTargets("quai_est", this.quaiEstGroup);
    this.registerEntityTargets("fond_darse", this.fondDarseGroup);
  }

  private buildQuayLine(
    targetGroup: THREE.Group,
    entityId: PortSelectedEntityId,
    arch: QuayArchitectureId,
    centerX: number,
    centerZ: number,
    totalLengthM: number,
    rotY: number,
    crownM: number,
    clipPlanes: THREE.Plane[],
  ): void {
    const holder = new THREE.Group();
    holder.position.set(centerX, 0, centerZ);
    holder.rotation.y = rotY;
    holder.scale.y = Math.max(0.65, crownM / 4.5);

    if (arch === "plage_absorbante") {
      // Sloped 1:3.5 absorbing rubble-mound spending beach packed with Voronoi rocks (`Kr ~ 0.18`)
      const beachShape = new THREE.Shape();
      beachShape.moveTo(-18, -16.5);
      beachShape.lineTo(38, -16.5);
      beachShape.lineTo(2, 4.2);
      beachShape.lineTo(-18, 4.5);
      beachShape.closePath();
      const bGeom = new THREE.ExtrudeGeometry(beachShape, {
        depth: totalLengthM,
        bevelEnabled: false,
      });
      bGeom.translate(0, 0, -totalLengthM * 0.5);
      bGeom.rotateY(Math.PI / 2);
      const bMat = new THREE.MeshStandardMaterial({
        color: 0x5c5852,
        roughness: 0.92,
        clippingPlanes: clipPlanes,
      });
      applyWetnessLineShader(bMat, this.wetHeightUniform);
      const bMesh = new THREE.Mesh(bGeom, bMat);
      bMesh.receiveShadow = true;
      bMesh.userData.portEntityId = entityId;
      holder.add(bMesh);

      const rocks = packNaturalBreakwaterArmor({
        startXZ: [-totalLengthM * 0.48, 0],
        endXZ: [totalLengthM * 0.48, 0],
        seawardNormalXZ: [0, 1],
        toeY: -15.5,
        crestY: 3.8,
        cotAlpha: 2.2,
        crestSeawardOffsetM: 2.0,
        dnM: 1.55,
        layers: 1,
        isGradedRock: true,
        variantCount: 3,
        includeRoundhead: false,
        maxInstances: 420,
        seed: 771,
      });
      const rGeom = getScaledVoronoiRockGeometry(0, 1.0);
      const rMat = new THREE.MeshStandardMaterial({
        color: 0x6f757b,
        roughness: 0.9,
        clippingPlanes: clipPlanes,
      });
      applyWetnessLineShader(rMat, this.wetHeightUniform);
      const rInst = new THREE.InstancedMesh(rGeom, rMat, Math.max(1, rocks.length));
      const m4 = new THREE.Matrix4();
      const sv = new THREE.Vector3();
      for (let i = 0; i < rocks.length; i += 1) {
        sv.setScalar(rocks[i].scale);
        m4.compose(rocks[i].position, rocks[i].quaternion, sv);
        rInst.setMatrixAt(i, m4);
      }
      rInst.instanceMatrix.needsUpdate = true;
      rInst.userData.portEntityId = entityId;
      holder.add(rInst);

      targetGroup.add(holder);
      return;
    }

    const moduleSpan = 24.0;
    const nModules = Math.max(2, Math.round(totalLengthM / moduleSpan));
    const startOffset = -((nModules - 1) * moduleSpan) * 0.5;
    const cadTemplate = cloneCachedQuayModule(arch as ExemplaryQuayCadKind);

    for (let m = 0; m < nModules; m += 1) {
      const mx = startOffset + m * moduleSpan;
      let modGroup: THREE.Group;
      if (cadTemplate) {
        modGroup = m === 0 ? cadTemplate : cadTemplate.clone(true);
      } else {
        modGroup = this.buildProceduralQuayModuleFallback(arch);
      }
      modGroup.position.set(mx, 0, 0);
      modGroup.traverse((obj) => {
        obj.userData.portEntityId = entityId;
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mt of mats) {
            mt.clippingPlanes = clipPlanes;
            if (mt instanceof THREE.MeshStandardMaterial) {
              applyWetnessLineShader(mt, this.wetHeightUniform);
            }
          }
        }
      });
      holder.add(modGroup);
    }

    targetGroup.add(holder);
  }

  /**
   * Instant synchronous fallback before async `.glb` finishes loading (and in Node SSR tests),
   * faithfully reproducing Jarlan orifices, Piled columns + slope, or Solid wall.
   */
  private buildProceduralQuayModuleFallback(
    arch: Exclude<QuayArchitectureId, "plage_absorbante">,
  ): THREE.Group {
    const g = new THREE.Group();
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x9aa6ae, roughness: 0.78 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x73818a, roughness: 0.85 });
    const darkChamber = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(24, 1.3, 18), deckMat);
    deck.position.set(0, 3.85, -9);
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);

    if (arch === "jarlan_perfore") {
      const rear = new THREE.Mesh(new THREE.BoxGeometry(24, 19.2, 12), wallMat);
      rear.position.set(0, -6.4, -12);
      g.add(rear);
      const front = new THREE.Mesh(new THREE.BoxGeometry(24, 19.2, 1.4), wallMat);
      front.position.set(0, -6.4, -0.7);
      g.add(front);
      // Visual dark dissipation orifices along waterline
      const holeGeom = new THREE.CylinderGeometry(0.82, 0.82, 1.6, 14);
      holeGeom.rotateX(Math.PI / 2);
      for (let i = 0; i < 8; i += 1) {
        const hx = -10.2 + i * 2.9;
        for (const hy of [-0.4, -3.2]) {
          const h = new THREE.Mesh(holeGeom, darkChamber);
          h.position.set(hx, hy, -0.7);
          g.add(h);
        }
      }
    } else if (arch === "pieux_talus") {
      const pileGeom = new THREE.CylinderGeometry(0.58, 0.58, 19.5, 12);
      const pileMat = new THREE.MeshStandardMaterial({ color: 0x52606d, metalness: 0.55, roughness: 0.45 });
      for (const px of [-9.6, -4.8, 0, 4.8, 9.6]) {
        for (const pz of [-2.4, -8.6, -14.8]) {
          const p = new THREE.Mesh(pileGeom, pileMat);
          p.position.set(px, -6.5, pz);
          p.castShadow = true;
          g.add(p);
        }
      }
      const slope = new THREE.Mesh(new THREE.BoxGeometry(24, 14, 14), wallMat);
      slope.position.set(0, -10.5, -11);
      slope.rotation.x = 0.52;
      g.add(slope);
    } else {
      const solid = new THREE.Mesh(new THREE.BoxGeometry(24, 20.5, 18), wallMat);
      solid.position.set(0, -6.8, -9);
      g.add(solid);
    }

    // Fenders & Bollards
    const fenderMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85 });
    const bollardMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.4 });
    for (const fx of [-9, -3, 3, 9]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.2, 1.5), fenderMat);
      f.position.set(fx, 1.4, 0.75);
      g.add(f);
    }
    for (const bx of [-8, 0, 8]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 0.95, 12), bollardMat);
      b.position.set(bx, 4.95, -1.5);
      g.add(b);
    }
    return g;
  }

  private rebuildMooredVessel(
    cfg: PortTwinConfig1_1,
    evalRes: PortTwinEvaluation1_1 | null,
  ): void {
    if (this.vesselHandle) {
      this.vesselHandle.dispose();
      this.vesselHandle = null;
    }
    this.vesselAnchorGroup.clear();

    const loaM = evalRes ? evalRes.navire.loaM : 400.0;
    const beamM = evalRes ? evalRes.navire.beamM : 61.5;
    const draftM = evalRes ? evalRes.navire.draftM : 14.5;
    this.currentVesselLoaM = loaM;

    // `createStandaloneTestVessel` builds a crisp 4.00 m (1:100) ship model.
    // Scaling by `loaM / 4.0` yields an exact 1:1 prototype ship (400 m, 295 m, 225 m, or 190 m)!
    this.vesselBaseScale = loaM / 4.0;
    const handle = createStandaloneTestVessel({
      hull: {
        loa: 4.0,
        beam: (beamM / loaM) * 4.0,
        draft: (draftM / loaM) * 4.0,
        depth: ((draftM + 13.5) / loaM) * 4.0,
      },
    });
    handle.setEngineeringLayer("waterline", false);
    handle.setEngineeringLayer("cg", false);
    handle.setEngineeringLayer("leverArm", false);
    handle.setEngineeringLayer("sbg", true);
    if (cfg.navireClasse !== "porte_conteneurs_400m") {
      handle.visualRoot.traverse((child) => {
        if (child.name.toLowerCase().includes("container")) {
          child.visible = false;
        }
      });
    }
    handle.root.scale.setScalar(this.vesselBaseScale);

    // Moor starboard/port cleanly alongside Quai Nord (`z = QUAI_NORD_FACE_Z - beamM * 0.5 - 3.8 m` fender gap),
    // leaving ~100 m of unobstructed Quai Nord berth modules visible forward of the bow!
    const berthZ = QUAI_NORD_FACE_Z - beamM * 0.5 - 3.8;
    this.vesselAnchorGroup.position.set(VESSEL_BERTH_CENTER_X, 0, berthZ);
    this.vesselAnchorGroup.add(handle.root);

    // Add glowing SBG Ekinox inertial unit dome on the ship bridge / deck CG
    const sbgDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.016, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      }),
    );
    sbgDome.position.set(-0.62, 0.36, 0);
    sbgDome.name = "PORT_SBG_EKINOX_UNIT";
    handle.motionRoot.add(sbgDome);

    handle.root.traverse((obj) => {
      obj.userData.portEntityId = "navire";
    });

    this.vesselHandle = handle;
    this.registerEntityTargets("navire", this.vesselAnchorGroup, this.hawsersGroup);
  }

  private registerEntityTargets(
    id: PortSelectedEntityId,
    ...roots: THREE.Object3D[]
  ): void {
    this.pickTargets.set(id, roots);
  }

  private syncSelectionOutline(
    selected: PortSelectedEntityId,
    hovered: PortSelectedEntityId | null,
  ): void {
    disposeSubtree(this.selectionHighlightGroup);
    this.selectionHighlightGroup.clear();

    const makeRing = (
      targetId: PortSelectedEntityId,
      hex: number,
      opacity: number,
    ): void => {
      if (targetId === "ocean") return;
      const roots = this.pickTargets.get(targetId);
      if (!roots || roots.length === 0) return;
      const box = new THREE.Box3();
      for (const r of roots) {
        r.updateMatrixWorld(true);
        box.expandByObject(r);
      }
      if (box.isEmpty()) return;
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const pad = 4.0;
      const pts = [
        new THREE.Vector3(center.x - size.x * 0.5 - pad, 5.2, center.z - size.z * 0.5 - pad),
        new THREE.Vector3(center.x + size.x * 0.5 + pad, 5.2, center.z - size.z * 0.5 - pad),
        new THREE.Vector3(center.x + size.x * 0.5 + pad, 5.2, center.z + size.z * 0.5 + pad),
        new THREE.Vector3(center.x - size.x * 0.5 - pad, 5.2, center.z + size.z * 0.5 + pad),
        new THREE.Vector3(center.x - size.x * 0.5 - pad, 5.2, center.z - size.z * 0.5 - pad),
      ];
      const lineGeom = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: hex,
        transparent: true,
        opacity,
      });
      this.selectionHighlightGroup.add(new THREE.Line(lineGeom, lineMat));
    };

    makeRing(selected, 0x38bdf8, 0.85);
    if (hovered && hovered !== selected) {
      makeRing(hovered, 0x94a3b8, 0.48);
    }
  }

  public sync(input: PortTwinSceneSyncInput): void {
    this.lastSync = input;
    const { config, evaluation } = input;

    // Update wetness swash height from incident / breakwater runup
    const hm0Pied = evaluation ? evaluation.digue.hm0PiedM : config.hm0LargeM !== null ? config.hm0LargeM : 4.0;
    this.wetHeightUniform.value = Math.max(1.6, hm0Pied * 0.62 + config.niveauZhM);

    // 1. Upload 2D Harbor Agitation Field into GPU DataTexture
    if (evaluation) {
      const g = evaluation.grilleAgitation;
      if (
        this.agitationTex.image.width !== g.nx ||
        this.agitationTex.image.height !== g.nz
      ) {
        this.agitationTex.dispose();
        this.agitationTex = this.createAgitationTexture(g.nx, g.nz);
        this.waterMesh.material.uniforms.uAgitationTex.value = this.agitationTex;
      }
      const dst = this.agitationTex.image.data as Float32Array;
      for (let i = 0; i < g.hsM.length; i += 1) {
        dst[i * 4] = g.hsM[i];
        dst[i * 4 + 3] = 1.0;
      }
      this.agitationTex.needsUpdate = true;
    }

    // 2. Sync Ocean uniforms
    const u = this.waterMesh.material.uniforms;
    u.uHm0Large.value = config.hm0LargeM !== null ? config.hm0LargeM : 0.2;
    u.uHm0Pied.value = hm0Pied;
    u.uTp.value = config.tpS !== null ? config.tpS : 10.0;
    u.uWaveDirRad.value = (config.dirHouleDeg * Math.PI) / 180;
    u.uPassX.value = 155 - config.digueAngleDeg * 2.2;
    u.uPassZ.value = -85;
    u.uDigueAngleTan.value = Math.tan((config.digueAngleDeg * Math.PI) / 180) * 0.45;
    u.uKrNord.value = evaluation ? evaluation.quaiNord.krEffectif : 0.35;
    u.uKrEst.value = evaluation ? evaluation.quaiEst.krEffectif : 0.25;
    u.uChannelDepth.value = config.profondeurBassinM;
    u.uVisualMode.value =
      config.visualLayer === "agitation_map" ? 1 : config.visualLayer === "forces" ? 2 : 0;
    u.uHsPiancLimit.value = evaluation ? evaluation.navire.hsAdmPiancM : 0.5;
    this.waterMesh.position.y = config.niveauZhM;
    this.registerEntityTargets("ocean", this.waterMesh);

    // 3. Rebuild Terrain only when bathymetry changes
    const nextTerrainSig = `${config.profondeurBassinM.toFixed(2)}`;
    if (nextTerrainSig !== this.terrainSig) {
      this.rebuildTerrainAndTerminal(config);
      this.terrainSig = nextTerrainSig;
    }

    // 4. Rebuild Breakwaters when geometry / armor / visual layer / surgical cut changes
    const utilBucket = evaluation ? evaluation.digue.verdict : "na";
    const nextBwSig = JSON.stringify({
      arch: config.digueArchitecture,
      armor: config.digueArmorKind,
      ang: config.digueAngleDeg,
      len: config.digueLongueurM,
      rc: config.digueRcM,
      dn: config.digueDnM,
      cot: config.digueCotAlpha,
      passe: config.largeurPasseM,
      depth: config.profondeurBassinM,
      cut: config.surgicalCutActive,
      vis: config.visualLayer === "forces" ? utilBucket : "real",
      rev: this.cadRefreshRevision,
    });
    if (nextBwSig !== this.breakwaterSig) {
      this.rebuildBreakwaters(config, evaluation);
      this.breakwaterSig = nextBwSig;
    }

    // 5. Rebuild Quays when architecture, length, crown, or surgical cut changes
    const nextQuaysSig = JSON.stringify({
      qn: config.quaiNordArch,
      qnl: config.quaiNordLongueurM,
      qnc: config.quaiNordCoteM,
      qe: config.quaiEstArch,
      fd: config.fondDarseArch,
      cut: config.surgicalCutActive,
      rev: this.cadRefreshRevision,
    });
    if (nextQuaysSig !== this.quaysSig) {
      this.rebuildExemplaryQuays(config);
      this.quaysSig = nextQuaysSig;
    }

    // 6. Rebuild Moored Ship when vessel class changes
    const nextVesselSig = `${config.navireClasse}`;
    if (nextVesselSig !== this.vesselSig) {
      this.rebuildMooredVessel(config, evaluation);
      this.vesselSig = nextVesselSig;
    }

    this.syncSelectionOutline(input.selectedEntity, input.hoveredEntity);
  }

  /**
   * Steps continuous 1:1 ocean waves, 6-DOF moored vessel motion (Twin Hydro OR SBG Ekinox),
   * and real-time 3D catenary mooring hawser tensions & colors.
   */
  public update(simTimeSec: number): PortHawserLiveSample[] {
    this.waterMesh.material.uniforms.uTime.value = simTimeSec;

    const sync = this.lastSync;
    if (!sync || !this.vesselHandle) return [];

    const { config, evaluation, sbgPose } = sync;
    const zh = config.niveauZhM;

    let rollDeg = 0;
    let pitchDeg = 0;
    let yawDeg = 0;
    let heaveM = 0;
    let surgeM = 0;
    let swayM = 0;

    const hasLiveSbg =
      config.ekinoxSourceMode === "sbg_live_or_replay" &&
      sbgPose !== null &&
      sbgPose !== undefined &&
      (sbgPose.rollDeg !== null || sbgPose.pitchDeg !== null || sbgPose.heaveM !== null);

    if (hasLiveSbg && sbgPose) {
      rollDeg = typeof sbgPose.rollDeg === "number" && Number.isFinite(sbgPose.rollDeg) ? sbgPose.rollDeg : 0;
      pitchDeg = typeof sbgPose.pitchDeg === "number" && Number.isFinite(sbgPose.pitchDeg) ? sbgPose.pitchDeg : 0;
      yawDeg = typeof sbgPose.yawDeg === "number" && Number.isFinite(sbgPose.yawDeg) ? sbgPose.yawDeg : 0;
      heaveM = typeof sbgPose.heaveM === "number" && Number.isFinite(sbgPose.heaveM) ? sbgPose.heaveM : 0;
      surgeM = typeof sbgPose.surgeM === "number" && Number.isFinite(sbgPose.surgeM) ? sbgPose.surgeM : 0;
      swayM = typeof sbgPose.swayM === "number" && Number.isFinite(sbgPose.swayM) ? sbgPose.swayM : 0;
    } else if (evaluation && config.tpS !== null && config.tpS > 0) {
      const nav = evaluation.navire;
      const wWave = (2 * Math.PI) / config.tpS;
      const wRoll = (2 * Math.PI) / nav.tRollPropreS;
      const wIg = (2 * Math.PI) / Math.max(46, config.tpS * 4.4);
      const groupEnv = 0.72 + 0.28 * Math.sin(wIg * simTimeSec + 0.5);

      rollDeg =
        nav.roulisMaxDeg *
        groupEnv *
        (0.68 * Math.sin(wRoll * simTimeSec) + 0.32 * Math.sin(wWave * simTimeSec + 0.8));
      pitchDeg = nav.tangageMaxDeg * groupEnv * Math.sin(wWave * simTimeSec + 1.4);
      heaveM = nav.pilonnementMaxM * groupEnv * Math.sin(wWave * simTimeSec + 0.3);
      surgeM =
        nav.cavalementMaxM *
        (0.65 * Math.sin(wIg * simTimeSec) + 0.35 * Math.sin(wWave * simTimeSec - 0.5));
      // Sway away from quay fenders (`-Z`) is larger than compression into fenders (`+Z`)
      const rawSway = Math.sin(wIg * simTimeSec * 1.15 + 0.9) * 0.6 + Math.sin(wWave * simTimeSec) * 0.4;
      swayM = rawSway >= 0 ? rawSway * nav.embardeeMaxM * 0.32 : rawSway * nav.embardeeMaxM;
      yawDeg = nav.lacetMaxDeg * 0.65 * Math.sin(wIg * simTimeSec + 1.8);
    }

    // Apply 6-DOF pose to the 1:1 ship (`vesselHandle.motionRoot` is inside `scale = vesselBaseScale`,
    // so translational metres are divided by `vesselBaseScale` while angles are invariant!)
    const invScale = 1.0 / Math.max(1e-3, this.vesselBaseScale);
    this.vesselAnchorGroup.position.y = zh;
    this.vesselHandle.setSbgMotion({
      roll: THREE.MathUtils.degToRad(rollDeg),
      pitch: THREE.MathUtils.degToRad(pitchDeg),
      yaw: THREE.MathUtils.degToRad(yawDeg),
      surge: surgeM * invScale,
      sway: swayM * invScale,
      heave: heaveM * invScale,
    });
    this.vesselAnchorGroup.updateMatrixWorld(true);

    // Update 8 real-time 3D Catenary Mooring Hawsers & MBL Stress Colors
    return this.updateCatenaryHawsers(config, evaluation);
  }

  private updateCatenaryHawsers(
    cfg: PortTwinConfig1_1,
    evalRes: PortTwinEvaluation1_1 | null,
  ): PortHawserLiveSample[] {
    if (!this.vesselHandle) return [];
    const loaScale = this.currentVesselLoaM / 400.0;
    const bollardY = cfg.quaiNordCoteM + 0.85;
    const bollardZ = QUAI_NORD_FACE_Z + 1.45;
    const deckLocalY = 0.088; // deck height in 4.0m normalized vessel space
    const bittLocalVec = new THREE.Vector3();
    const quayWorldVec = new THREE.Vector3();

    const peakPct = evalRes ? evalRes.navire.tensionMblPct : 24;
    const peakKn = evalRes ? evalRes.navire.tensionMaxKn : 320;
    const slackRatio = Math.max(0.004, cfg.amarrageMouPct / 100);
    const outSamples: PortHawserLiveSample[] = [];

    for (let idx = 0; idx < this.hawserLines.length; idx += 1) {
      const slot = this.hawserLines[idx];
      const def = slot.def;

      // Bitt in normalized 4m vessel space -> world 1:1 coordinates
      bittLocalVec.set(def.shipNormX * 4.0, deckLocalY, def.shipNormZ * 0.65);
      bittLocalVec.applyMatrix4(this.vesselHandle.motionRoot.matrixWorld);

      quayWorldVec.set(VESSEL_BERTH_CENTER_X + def.bollardOffsetX * loaScale, bollardY, bollardZ);

      const dx = quayWorldVec.x - bittLocalVec.x;
      const dy = quayWorldVec.y - bittLocalVec.y;
      const dz = quayWorldVec.z - bittLocalVec.z;
      const horizSpan = Math.max(1.0, Math.hypot(dx, dz));
      const chord = Math.hypot(horizSpan, dy);
      const lineLen = chord * (1.0 + slackRatio);

      let linePct = peakPct * (0.76 + 0.24 * ((idx % 3) * 0.5));
      try {
        const solved = solveAsymmetricCatenary({
          X: horizSpan,
          Y: dy,
          L: lineLen,
          q: 260,
        });
        const u1 = solved.m - solved.h;
        const u2 = solved.m + solved.h;
        const x0 = solved.a * u1;
        const y0 = solved.a * Math.cosh(u1);
        for (let s = 0; s < slot.points.length; s += 1) {
          const frac = s / (slot.points.length - 1);
          const u = u1 + (u2 - u1) * frac;
          const sh = solved.a * u - x0;
          const sv = solved.a * Math.cosh(u) - y0;
          slot.points[s].set(
            bittLocalVec.x + (dx / horizSpan) * sh,
            Math.max(-cfg.profondeurBassinM + 0.2, bittLocalVec.y + sv),
            bittLocalVec.z + (dz / horizSpan) * sh,
          );
        }
      } catch {
        // Taut straight hawser under heavy surge/sway excursion
        linePct = Math.max(linePct, 85);
        for (let s = 0; s < slot.points.length; s += 1) {
          const frac = s / (slot.points.length - 1);
          slot.points[s].set(
            bittLocalVec.x + dx * frac,
            bittLocalVec.y + dy * frac,
            bittLocalVec.z + dz * frac,
          );
        }
      }

      const nextCurve = new THREE.CatmullRomCurve3(slot.points);
      const nextGeom = new THREE.TubeGeometry(nextCurve, 16, 0.34, 6, false);
      slot.mesh.geometry.dispose();
      slot.mesh.geometry = nextGeom;

      // Color hawser strictly by % MBL safety state: Green (<48%) -> Amber (48-72%) -> Red (>72%)
      if (linePct <= 48) {
        slot.mesh.material.color.setHex(0x10b981);
        slot.mesh.material.emissive.setHex(0x065f46);
      } else if (linePct <= 72) {
        slot.mesh.material.color.setHex(0xf59e0b);
        slot.mesh.material.emissive.setHex(0x92400e);
      } else {
        slot.mesh.material.color.setHex(0xef4444);
        slot.mesh.material.emissive.setHex(0x991b1b);
      }

      outSamples.push({
        id: def.id,
        label: def.label,
        tensionKn: peakKn * (linePct / Math.max(1, peakPct)),
        tensionMblPct: linePct,
      });
    }

    return outSamples;
  }

  public raycastEntity(
    raycaster: THREE.Raycaster,
    camera: THREE.Camera,
    ndc: THREE.Vector2,
  ): PortSelectedEntityId | null {
    raycaster.setFromCamera(ndc, camera);
    // Prioritize solid structures & ship first, then ocean surface
    const orderedIds: readonly PortSelectedEntityId[] = [
      "navire",
      "quai_nord",
      "quai_est",
      "fond_darse",
      "digue_principale",
    ];
    let bestId: PortSelectedEntityId | null = null;
    let bestDist = Infinity;

    for (const id of orderedIds) {
      const roots = this.pickTargets.get(id);
      if (!roots) continue;
      for (const r of roots) {
        const hits = raycaster.intersectObject(r, true);
        for (const h of hits) {
          if (h.distance < bestDist) {
            bestDist = h.distance;
            bestId = id;
          }
          break;
        }
      }
    }
    if (bestId) return bestId;

    const waterHits = raycaster.intersectObject(this.waterMesh, false);
    if (waterHits.length > 0) return "ocean";
    return null;
  }

  public dispose(): void {
    this.unsubCad();
    this.agitationTex.dispose();
    if (this.vesselHandle) {
      this.vesselHandle.dispose();
      this.vesselHandle = null;
    }
    disposeSubtree(this.group);
    this.group.clear();
  }
}
