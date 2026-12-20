import * as THREE from "three";
import type {
  MultilayerStructureResponse,
  SolverNlsw1dResponse,
  SpecCoupeDigueMulticoucheDto,
  StudyEvaluateResponse,
  StudyStructureDto,
  TrameNlsw1dDto,
} from "@sbg-ops/types";
import { disposeSubtree } from "../ship3d/vessel/materials";
import { WATER_GRAVITY, solveDispersionWaveNumber } from "../ship3d/water/waveKinematics";
import type { ArmorVisualBlockType } from "./ArmorUnitGeometries";
import { getScaledArmorUnitGeometry, onCadUnitsUpdated, preloadCadUnitGeometries } from "./CadUnitCache";

export type DiagnosticRenderMode = "heatmap" | "realistic";

export interface FlumeProbeInput {
  readonly id: string;
  readonly label: string;
  readonly kind: "sonde_resistive" | "capteur_pression_wall" | "bac_franchissement";
  readonly role: string;
  readonly xBasinM: number;
  readonly zBasinM: number;
  readonly zElevationM?: number;
}

export interface FlumeLiveProbeSample {
  readonly id: string;
  readonly label: string;
  readonly role: string;
  readonly xBasinM: number;
  readonly xProtoM: number;
  readonly etaProtoM: number;
  readonly etaModelCm: number;
}

export interface FlumeLiveTelemetrySample {
  readonly simTimeS: number;
  readonly physicsSource: "NLSW_1D" | "SPECTRAL_STOKES";
  readonly nlswTimeS: number | null;
  readonly nlswProgress: number | null;
  readonly wavemakerStrokeM: number;
  readonly runupInstM: number;
  readonly qInstLsM: number;
  readonly uToeMps: number;
  readonly catchTankFillPct: number;
  readonly probes: readonly FlumeLiveProbeSample[];
}

export interface FlumeDiagnosticPin {
  readonly id: string;
  readonly title: string;
  readonly value: string;
  readonly tone: "safe" | "warn" | "fail" | "info";
  readonly screenX: number;
  readonly screenY: number;
  readonly visible: boolean;
}

export interface FlumeDiagnosticSummary {
  readonly verdict: "TIENT" | "LIMITE" | "NE TIENT PAS";
  readonly utilization: number;
  readonly armorUtilization: number;
  readonly overtoppingUtilization: number;
  readonly hm0M: number;
  readonly tpS: number;
  readonly depthM: number;
  readonly rcM: number;
  readonly ru2pctM: number;
  readonly qLsM: number;
  readonly qEurotopLsM: number | null;
  readonly qEurotopDesignLsM: number | null;
  readonly qNlswLsM: number | null;
  readonly qAdmLsM: number;
  readonly krEstime: number;
  readonly dnActualM: number;
  readonly dnRequiredM: number;
  readonly sfSliding: number | null;
  readonly sfOverturning: number | null;
  readonly godaP1Kpa: number | null;
  readonly scourDepthM: number | null;
  readonly failureReason: string;
  readonly failureReasons: readonly string[];
}

export interface GlassFlumeSyncInput {
  readonly structure: StudyStructureDto;
  readonly multilayerSpec: SpecCoupeDigueMulticoucheDto;
  readonly hm0M: number | null;
  readonly tpS: number | null;
  readonly betaDeg: number;
  readonly gamma: number;
  readonly depthPiedM: number | null;
  readonly niveauZhM: number;
  readonly qAdmissibleLsM: number | null;
  readonly sfCaissonMin: number | null;
  readonly diagnosticMode: DiagnosticRenderMode;
  readonly studyEval: StudyEvaluateResponse | null;
  readonly multilayerEval: MultilayerStructureResponse | null;
  readonly nlswEval: SolverNlsw1dResponse | null;
  readonly probes?: readonly FlumeProbeInput[];
  readonly basinLengthM?: number;
  readonly basinWidthM?: number;
  readonly scaleDenominator?: number;
  readonly selectedProbeId?: string | null;
  readonly singularProbeIds?: readonly string[];
  readonly polarity?: "dark" | "light";
}

interface ArmorInstanceMeta {
  readonly basePos: THREE.Vector3;
  readonly baseQuat: THREE.Quaternion;
  readonly scale: number;
  readonly inSplashZone: boolean;
  readonly extractedSlotIndex: number;
}

interface FlumeProbeVisual {
  readonly id: string;
  readonly label: string;
  readonly role: string;
  readonly kind: FlumeProbeInput["kind"];
  readonly xBasinM: number;
  readonly xFlumeM: number;
  readonly zFlumeM: number;
  readonly ringMesh: THREE.Mesh | null;
  readonly rodGroup: THREE.Group;
}

interface DropletParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  mode: "overtop" | "splash";
}

const FLUME_X_MIN = -52;
const FLUME_X_MAX = 28;
const FLUME_LENGTH = FLUME_X_MAX - FLUME_X_MIN;
const FLUME_WIDTH = 14.0;
const FLUME_HALF_Z = FLUME_WIDTH * 0.5;
const SURF_NX = 96;
const SURF_NZ = 14;
const DROPLET_COUNT = 120;

const COLOR_SAFE = new THREE.Color(0x10b981);
const COLOR_WARN = new THREE.Color(0xf59e0b);
const COLOR_FAIL = new THREE.Color(0xef4444);

function kdForBlock(bloc: string): number {
  switch (bloc) {
    case "tetrapode":
      return 8.0;
    case "accropode":
      return 12.0;
    case "core_loc_ou_xbloc":
      return 16.0;
    case "dolos":
      return 15.8;
    case "antifer":
      return 7.0;
    case "cube_une_couche":
      return 7.5;
    case "cube_deux_couches":
    default:
      return 6.5;
  }
}

function gammaFForBlock(bloc: string): number {
  switch (bloc) {
    case "tetrapode":
      return 0.38;
    case "dolos":
      return 0.43;
    case "core_loc_ou_xbloc":
      return 0.44;
    case "accropode":
      return 0.46;
    case "antifer":
    case "cube_deux_couches":
      return 0.47;
    case "cube_une_couche":
      return 0.49;
    case "enrochement":
      return 0.4;
    default:
      return 0.55;
  }
}

/**
 * Computes comprehensive engineering diagnostics combining exact Rust engine outputs
 * (when evaluated) with analytical EurOtop 2018 / Hudson / Goda / Sumer-Fredsoe physics
 * so the 3D scene and HUD remain continuously consistent.
 */
export function computeFlumeDiagnostics(input: GlassFlumeSyncInput): FlumeDiagnosticSummary {
  const propagatedToeHm0 = input.studyEval?.propagation?.h_1_3_toe_m;
  const rawHm0 =
    propagatedToeHm0 !== undefined && Number.isFinite(propagatedToeHm0) && propagatedToeHm0 > 0
      ? propagatedToeHm0
      : input.hm0M !== null && input.hm0M > 0
        ? input.hm0M
        : 6.0;
  const hm0 = rawHm0;
  const tp = input.tpS !== null && input.tpS > 0 ? input.tpS : 11.0;
  const dBase =
    input.depthPiedM !== null && input.depthPiedM > 0
      ? input.depthPiedM
      : Math.max(6.0, -input.multilayerSpec.cote_fond_pied_zh_m);
  const depth = Math.max(3.5, dBase + input.niveauZhM);
  const qAdm = input.qAdmissibleLsM !== null && input.qAdmissibleLsM > 0 ? input.qAdmissibleLsM : 5.0;
  const sfMin = input.sfCaissonMin !== null && input.sfCaissonMin > 0 ? input.sfCaissonMin : 1.2;

  const tm10 = tp / 1.1;
  const l0 = (WATER_GRAVITY * tm10 * tm10) / (2 * Math.PI);
  const s0 = hm0 / Math.max(1.0, l0);
  const cosBeta = Math.cos((Math.min(80, Math.abs(input.betaDeg)) * Math.PI) / 180);
  const gammaBeta = Math.max(0.7, 1 - 0.0022 * Math.min(80, Math.abs(input.betaDeg)));

  const s = input.structure;
  let rc = 6.0;
  let cotAlpha = 1.5;
  let gf = 0.47;
  let dnActual = 2.0;
  let dnReq = 1.6;
  let sfSlide: number | null = null;
  let sfOverturn: number | null = null;
  let godaP1: number | null = null;
  let scourM: number | null = null;

  if (s.kind === "talus_blocs_beton") {
    cotAlpha = Math.max(1.1, s.cot_alpha);
    rc =
      s.rc_m !== null && s.rc_m !== undefined
        ? Math.max(0.2, s.rc_m)
        : Math.max(0.2, input.multilayerSpec.revanche_mur_rc_m);
    dnActual =
      s.dn_m !== null && s.dn_m !== undefined && s.dn_m > 0
        ? s.dn_m
        : input.multilayerSpec.carapace.kind === "bloc_beton"
          ? input.multilayerSpec.carapace.dn_m
          : 2.2;
    gf = gammaFForBlock(s.bloc);
    const delta = Math.max(0.4, s.rho_beton / Math.max(950, input.multilayerSpec.rho_eau_mer_kg_m3) - 1);
    const kd = kdForBlock(s.bloc) * (s.zone.startsWith("musoir") ? 0.72 : 1.0);
    dnReq = hm0 / (delta * Math.cbrt(kd * cotAlpha));
  } else if (s.kind === "talus_enrochement") {
    cotAlpha = Math.max(1.2, s.cot_alpha);
    rc =
      s.rc_m !== null && s.rc_m !== undefined
        ? Math.max(0.2, s.rc_m)
        : Math.max(0.2, input.multilayerSpec.revanche_mur_rc_m);
    dnActual = s.dn50_m !== null && s.dn50_m !== undefined && s.dn50_m > 0 ? s.dn50_m : 1.5;
    gf = 0.4;
    const delta = s.delta !== null && s.delta !== undefined && s.delta > 0 ? s.delta : 1.58;
    const xiM = 1 / cotAlpha / Math.sqrt(Math.max(0.005, s0));
    const perm = s.permeabilite !== null && s.permeabilite !== undefined ? s.permeabilite : 0.4;
    const sd = s.sd_admissible !== null && s.sd_admissible !== undefined ? s.sd_admissible : 2.0;
    const ns = 6.2 * Math.pow(perm, 0.18) * Math.pow(sd / Math.sqrt(3000), 0.2) * Math.pow(xiM, -0.5);
    dnReq = hm0 / (delta * Math.max(0.8, ns));
  } else if (s.kind === "caisson_composite") {
    cotAlpha = 0.12;
    rc = Math.max(0.3, s.h_c_m);
    gf = 1.0;
    const b = Math.max(2.0, s.largeur_b_m);
    const hWall = Math.max(2.0, s.h_prime_m) + rc;
    const hDesign = Math.min(1.8 * hm0, depth * 0.88);
    godaP1 = input.studyEval?.caisson?.p1_kpa ?? 0.5 * (1 + cosBeta) * (0.6 + 0.5) * 10.05 * hDesign;
    const pTotal = input.studyEval?.caisson?.p_total_kn_par_m ?? godaP1 * hWall * 0.72;
    const uTotal = input.studyEval?.caisson?.u_total_kn_par_m ?? 0.5 * godaP1 * 0.75 * b;
    const wEff =
      s.w_eff_kn_par_m !== null && s.w_eff_kn_par_m !== undefined && s.w_eff_kn_par_m > 0
        ? s.w_eff_kn_par_m
        : b * (rc * 21 + s.h_prime_m * 11);
    sfSlide =
      input.studyEval?.caisson?.sf_glissement ??
      (s.mu_frottement * Math.max(10, wEff - uTotal)) / Math.max(1, pTotal);
    sfOverturn =
      input.studyEval?.caisson?.sf_renversement ??
      (wEff * b * 0.5) / Math.max(1, pTotal * hWall * 0.42 + uTotal * b * 0.66);
    dnActual = b;
    dnReq = b * (sfMin / Math.max(0.25, Math.min(sfSlide, sfOverturn)));
  } else if (s.kind === "pieu") {
    rc = Math.max(3.0, hm0 * 0.85);
    const dPile = Math.max(0.4, s.diametre_m);
    const omegaP = (2 * Math.PI) / tp;
    const kP = solveDispersionWaveNumber(omegaP, depth) ?? omegaP / Math.sqrt(WATER_GRAVITY * depth);
    const uBottom = (Math.PI * hm0) / (tp * Math.sinh(Math.min(10, Math.max(0.08, kP * depth))));
    const kc = (uBottom * tp) / dPile;
    const sSumer =
      kc > 6 ? 1.3 * dPile * (1 - Math.exp(-0.03 * (kc - 6))) : 0.12 * dPile * Math.min(1, kc / 6);
    scourM = input.studyEval?.affouillement?.s_m_m ?? sSumer;
    dnActual = dPile * 1.1;
    dnReq = Math.max(0.2, scourM * 1.25);
  } else if (s.kind === "conduite_sous_marine") {
    rc = Math.max(2.0, hm0 * 0.6);
    const dPipe = Math.max(0.3, s.diametre_m);
    scourM =
      input.studyEval?.affouillement?.s_m_m ?? 0.62 * dPipe * Math.min(1.6, hm0 / Math.max(2, depth * 0.35));
    dnActual = Math.max(0.15, s.enfouissement_initial_m + dPipe * 0.35);
    dnReq = Math.max(0.1, scourM);
  } else if (s.kind === "barrage_deversoir") {
    const pCrest =
      s.hauteur_crete_p_m !== null && s.hauteur_crete_p_m !== undefined ? s.hauteur_crete_p_m : depth * 0.7;
    rc = Math.max(0.5, pCrest - depth * 0.55);
    dnActual = Math.max(1.0, s.largeur_m);
    dnReq = dnActual * 0.6;
  } else {
    rc = Math.max(2.5, hm0 * 0.65);
    const d50 = Math.max(0.00008, s.kind === "sablette_fond" ? s.d50_sediment_m : 0.00025);
    const rhoSed = s.kind === "sablette_fond" && s.rho_sediment > 1200 ? s.rho_sediment : 2650;
    const refl = s.kind === "sablette_fond" ? Math.max(0, Math.min(1, s.reflexion_r)) : 0.85;
    const deltaSed = Math.max(0.4, rhoSed / 1025 - 1);
    const omegaS = (2 * Math.PI) / tp;
    const kS = solveDispersionWaveNumber(omegaS, depth) ?? omegaS / Math.sqrt(WATER_GRAVITY * depth);
    const uOrb =
      ((Math.PI * hm0 * (1 + 0.55 * refl)) / (tp * Math.sinh(Math.min(10, Math.max(0.08, kS * depth)))));
    const aOrb = Math.max(0.05, uOrb / Math.max(0.1, omegaS));
    const fw = Math.min(0.3, Math.exp(5.5 * Math.pow((2.5 * d50) / aOrb, 0.2) - 6.3));
    const shields = (0.5 * fw * uOrb * uOrb) / Math.max(1e-5, deltaSed * WATER_GRAVITY * d50);
    scourM = input.studyEval?.affouillement?.s_m_m ?? Math.min(4.5, 0.18 * hm0 * Math.sqrt(Math.min(9, shields)));
    // Sheet-flow / severe mobile-bed erosion threshold theta_lim ~ 0.85
    dnActual = d50;
    dnReq = d50 * Math.pow(shields / 0.85, 0.75);
  }

  const isSlopeBreakwater = s.kind === "talus_blocs_beton" || s.kind === "talus_enrochement";
  const mlEval = isSlopeBreakwater ? input.multilayerEval?.evaluation : undefined;
  if (mlEval && isSlopeBreakwater) {
    if (mlEval.dn_carapace_requis_m !== null && mlEval.dn_carapace_requis_m > 0) {
      dnReq = mlEval.dn_carapace_requis_m;
    }
  }

  const tanAlpha = 1 / Math.max(0.15, cotAlpha);
  const xi = tanAlpha / Math.sqrt(Math.max(0.004, s0));
  const ruAnalytical =
    s.kind === "caisson_composite"
      ? 1.35 * hm0 * gammaBeta
      : hm0 *
        Math.min(
          1.65 * gammaBeta * gf * xi,
          gammaBeta * gf * (4.0 - 1.5 / Math.sqrt(Math.max(0.3, xi))),
        );

  const ruEurotop =
    mlEval && mlEval.ru_2pct_eurotop_m !== null && Number.isFinite(mlEval.ru_2pct_eurotop_m)
      ? mlEval.ru_2pct_eurotop_m
      : Math.max(0.2, ruAnalytical);
  const ruNlsw = input.nlswEval && Number.isFinite(input.nlswEval.ru_2pct_m) ? input.nlswEval.ru_2pct_m : null;
  const ru2pct = ruNlsw !== null ? Math.max(ruNlsw, ruEurotop) : ruEurotop;

  let qAnalyticalLsM = 0;
  if (s.kind === "caisson_composite") {
    qAnalyticalLsM =
      0.047 *
      Math.exp(-Math.pow((2.35 * rc) / (hm0 * gammaBeta), 1.3)) *
      Math.sqrt(WATER_GRAVITY * Math.pow(hm0, 3)) *
      1000;
  } else if (s.kind === "barrage_deversoir") {
    qAnalyticalLsM = 1.95 * Math.pow(Math.max(0.1, s.charge_h0_m), 1.5) * 1000;
  } else if (isSlopeBreakwater) {
    const qBreak =
      (0.023 / Math.sqrt(tanAlpha)) *
      gammaBeta *
      xi *
      Math.exp(-Math.pow((2.7 * rc) / Math.max(0.15, xi * hm0 * gf * gammaBeta), 1.3));
    const qNonBreak = 0.09 * Math.exp(-Math.pow((1.5 * rc) / Math.max(0.15, hm0 * gf * gammaBeta), 1.3));
    qAnalyticalLsM = Math.min(qBreak, qNonBreak) * Math.sqrt(WATER_GRAVITY * Math.pow(hm0, 3)) * 1000;
  }

  const qEurotopDesignLsM =
    input.studyEval?.surverse && Number.isFinite(input.studyEval.surverse.valeur)
      ? input.studyEval.surverse.valeur
      : null;
  const qEurotopLsM =
    mlEval && Number.isFinite(mlEval.q_eurotop_moyen_l_s_m)
      ? mlEval.q_eurotop_moyen_l_s_m
      : qEurotopDesignLsM;
  const qNlswLsM =
    input.nlswEval && Number.isFinite(input.nlswEval.q_moyen_l_s_m) ? input.nlswEval.q_moyen_l_s_m : null;

  const qLsM = Math.max(
    qNlswLsM ?? 0,
    qEurotopLsM ?? (qNlswLsM === null ? qAnalyticalLsM : 0),
  );
  const krEstime =
    input.nlswEval && Number.isFinite(input.nlswEval.kr_estime)
      ? input.nlswEval.kr_estime
      : s.kind === "caisson_composite"
        ? 0.82
        : Math.min(0.65, 0.1 * xi * xi / (xi * xi + 4.6));

  const armorUtil = dnReq / Math.max(0.00005, dnActual);
  const qCheck = Math.max(qLsM, qEurotopLsM ?? 0, qEurotopDesignLsM ?? 0);
  const qRatio = Math.max(0, qCheck) / Math.max(0.05, qAdm);
  const overtopUtil =
    s.kind === "barrage_deversoir" ||
    s.kind === "pieu" ||
    s.kind === "conduite_sous_marine" ||
    s.kind === "sablette_fond"
      ? 0.25
      : qRatio <= 1.0
        ? Math.pow(qRatio, 0.72) * 0.74
        : Math.min(6.0, 1.0 + Math.log10(qRatio) * 1.45);
  const util = Math.max(armorUtil, overtopUtil);

  let verdict: "TIENT" | "LIMITE" | "NE TIENT PAS" =
    util > 1.0 ? "NE TIENT PAS" : util > 0.78 ? "LIMITE" : "TIENT";
  if (input.studyEval?.verdict === "NE TIENT PAS" || mlEval?.verdict_global === "NE TIENT PAS") {
    verdict = "NE TIENT PAS";
  } else if (input.studyEval?.verdict === "TIENT" && armorUtil <= 1.0 && overtopUtil <= 1.0) {
    verdict = util > 0.85 ? "LIMITE" : "TIENT";
  }

  let failureReason =
    s.kind === "caisson_composite" && sfSlide !== null && sfOverturn !== null
      ? `Stabilité Goda & surverse conformes (SF_g=${sfSlide.toFixed(2)}, SF_r=${sfOverturn.toFixed(2)})`
      : "Marge de stabilité et franchissement conformes";
  const failureReasons: string[] = [];
  if (verdict === "NE TIENT PAS") {
    if (s.kind === "caisson_composite" && sfSlide !== null && sfSlide < sfMin) {
      failureReasons.push(`Glissement caisson (SF_g=${sfSlide.toFixed(2)} < ${sfMin.toFixed(2)})`);
    }
    if (s.kind === "caisson_composite" && sfOverturn !== null && sfOverturn < sfMin) {
      failureReasons.push(`Renversement caisson (SF_r=${sfOverturn.toFixed(2)} < ${sfMin.toFixed(2)})`);
    }
    if (armorUtil > 1.0 && (s.kind === "talus_blocs_beton" || s.kind === "talus_enrochement")) {
      failureReasons.push(`Extraction carapace (Dn=${dnActual.toFixed(2)}m < requis ${dnReq.toFixed(2)}m)`);
    }
    if (overtopUtil > 1.0) {
      failureReasons.push(`Surverse Crête (q=${qCheck.toFixed(1)} > ${qAdm.toFixed(1)} L/s/m)`);
    }
    if (mlEval && !mlEval.filtre.conforme) {
      failureReasons.push(`Filtre sous-couche hors CIRIA §5.4 (Dn_car/Dn_f=${mlEval.filtre.ratio_dn_carapace_filtre.toFixed(2)})`);
    }
    if (mlEval && mlEval.butee.tient === false) {
      failureReasons.push(`Butée de pied instable (Bt/Dn=${mlEval.butee.ratio_bt_sur_dn.toFixed(2)}, min 3.0)`);
    }
    if (scourM !== null && armorUtil > 1.0) {
      failureReasons.push(`Affouillement critique (S=${scourM.toFixed(2)} m)`);
    }
    if (failureReasons.length === 0) {
      failureReasons.push("Dépassement des critères admissibles");
    }
    failureReason = failureReasons[0];
  } else if (verdict === "LIMITE") {
    failureReason = `Sollicitation proche du seuil (U=${Math.round(util * 100)}%)`;
    failureReasons.push(failureReason);
  }

  return {
    verdict,
    utilization: util,
    armorUtilization: armorUtil,
    overtoppingUtilization: overtopUtil,
    hm0M: hm0,
    tpS: tp,
    depthM: depth,
    rcM: rc,
    ru2pctM: ru2pct,
    qLsM,
    qEurotopLsM,
    qEurotopDesignLsM,
    qNlswLsM,
    qAdmLsM: qAdm,
    krEstime,
    dnActualM: dnActual,
    dnRequiredM: dnReq,
    sfSliding: sfSlide,
    sfOverturning: sfOverturn,
    godaP1Kpa: godaP1,
    scourDepthM: scourM,
    failureReason,
    failureReasons,
  };
}

function extrudeSection(points: readonly [number, number][], spanZ: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < points.length; i += 1) {
    const [x, y] = points[i];
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, { depth: spanZ, bevelEnabled: false, steps: 1 });
  geom.translate(0, 0, -spanZ * 0.5);
  return geom;
}

/**
 * Integrated Prototype-Scale Glass Wave Flume Digital Twin ("Canal Vitré Jumeau 3D").
 * Couples:
 * - Continuous temporal interpolation of Rust 1D NLSW finite-volume hydrodynamic frames (eta, h, u, run-up, q),
 * - Physical 3D resistive wave gauges (S1..SN), wall pressure cells (P1..P2), and load-cell overtopping catch tank,
 * - OpenCASCADE B-Rep coastal armor units with velocity-driven hydrodynamic rocking & failure extraction,
 * - Unobstructed observation glass with calibrated laser datum lines.
 */
export class GlassFlumeScene3D {
  readonly group = new THREE.Group();

  private readonly stageGroup = new THREE.Group();
  private readonly flumeFrameGroup = new THREE.Group();
  private readonly structureGroup = new THREE.Group();
  private readonly probesGroup = new THREE.Group();
  private readonly diagnosticGroup = new THREE.Group();

  private topWaterGeom!: THREE.PlaneGeometry;
  private topWaterMesh!: THREE.Mesh;
  private sideCurtainGeom!: THREE.BufferGeometry;
  private sideCurtainMesh!: THREE.Mesh;
  private wavemakerBlade!: THREE.Group;

  private sprayMesh!: THREE.InstancedMesh;
  private readonly droplets: DropletParticle[] = [];
  private catchTankWaterMesh: THREE.Mesh | null = null;
  private catchTankBaseY = 0;
  private catchTankMaxH = 2.6;
  private cumulativeOvertopFill = 0.08;

  private armorInstancedMesh: THREE.InstancedMesh | null = null;
  private armorMeta: ArmorInstanceMeta[] = [];
  private probeVisuals: FlumeProbeVisual[] = [];

  private currentInput: GlassFlumeSyncInput | null = null;
  private currentSummary: FlumeDiagnosticSummary | null = null;
  private currentStructSig = "";
  private currentProbesSig = "";
  private activeNlswFrame: TrameNlsw1dDto | null = null;
  private activeNlswRes: SolverNlsw1dResponse | null = null;
  private nlswScrubPinned = false;

  private toeX = -18;
  private crestFrontX = -2;
  private crestRearX = 5;
  private floorY = -14;
  private gantryY = 12;

  private lastWavemakerStrokeM = 0;
  private lastRunupInstM = 0;
  private lastQInstLsM = 0;
  private lastUToeMps = 0;
  private lastNlswTimeS: number | null = null;
  private lastNlswProgress: number | null = null;

  private readonly disposablePool: Array<{ dispose(): void }> = [];
  private readonly unsubscribeCad: () => void;
  private readonly dummyObj = new THREE.Object3D();
  private readonly projScratch = new THREE.Vector3();

  constructor() {
    this.group.name = "GLASS_FLUME_SCENE_3D";
    this.stageGroup.name = "STUDIO_OPEN_STAGE";
    this.flumeFrameGroup.name = "GLASS_FLUME_CHANNEL";
    this.structureGroup.name = "FLUME_STRUCTURE_GROUP";
    this.probesGroup.name = "FLUME_PROBES_GROUP";
    this.diagnosticGroup.name = "FLUME_PHYSICS_DIAGNOSTICS";

    this.group.add(
      this.stageGroup,
      this.flumeFrameGroup,
      this.structureGroup,
      this.probesGroup,
      this.diagnosticGroup,
    );

    this.buildOpenBlenderStage(-16);
    this.buildWaterMeshes();
    this.buildSprayParticles();

    preloadCadUnitGeometries();
    this.unsubscribeCad = onCadUnitsUpdated(() => {
      if (this.currentInput) {
        this.currentStructSig = "";
        this.sync(this.currentInput);
      }
    });
  }

  private buildOpenBlenderStage(stageY: number): void {
    this.stageGroup.clear();
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.92,
      metalness: 0.06,
    });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 64), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = stageY;
    ground.receiveShadow = true;
    ground.name = "BLENDER_STUDIO_FLOOR";
    this.stageGroup.add(ground);

    const gridMajor = new THREE.GridHelper(190, 38, 0x0ea5e9, 0x1e293b);
    gridMajor.position.y = stageY + 0.03;
    (gridMajor.material as THREE.Material).transparent = true;
    (gridMajor.material as THREE.Material).opacity = 0.34;
    this.stageGroup.add(gridMajor);

    this.disposablePool.push(ground.geometry, groundMat, gridMajor.geometry, gridMajor.material as THREE.Material);
  }

  private buildWaterMeshes(): void {
    this.topWaterGeom = new THREE.PlaneGeometry(FLUME_LENGTH, FLUME_WIDTH, SURF_NX - 1, SURF_NZ - 1);
    this.topWaterGeom.rotateX(-Math.PI / 2);
    this.topWaterGeom.translate((FLUME_X_MIN + FLUME_X_MAX) * 0.5, 0, 0);

    const vCount = this.topWaterGeom.getAttribute("position").count;
    const colors = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i += 1) {
      colors[i * 3] = 0.05;
      colors[i * 3 + 1] = 0.46;
      colors[i * 3 + 2] = 0.68;
    }
    this.topWaterGeom.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const topMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.82,
      clearcoatRoughness: 0.14,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 1.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.topWaterMesh = new THREE.Mesh(this.topWaterGeom, topMat);
    this.topWaterMesh.receiveShadow = true;
    this.topWaterMesh.renderOrder = 3;
    this.topWaterMesh.name = "FLUME_WATER_SURFACE";
    this.group.add(this.topWaterMesh);

    // Vertical underwater cross-section curtain flush against +Z observation glass
    this.sideCurtainGeom = new THREE.BufferGeometry();
    const curtainPos = new Float32Array(SURF_NX * 2 * 3);
    const curtainCol = new Float32Array(SURF_NX * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < SURF_NX; i += 1) {
      const x = FLUME_X_MIN + (i / (SURF_NX - 1)) * FLUME_LENGTH;
      const topIdx = i * 2;
      const botIdx = i * 2 + 1;
      curtainPos[topIdx * 3] = x;
      curtainPos[topIdx * 3 + 1] = 0;
      curtainPos[topIdx * 3 + 2] = FLUME_HALF_Z - 0.03;
      curtainPos[botIdx * 3] = x;
      curtainPos[botIdx * 3 + 1] = -14;
      curtainPos[botIdx * 3 + 2] = FLUME_HALF_Z - 0.03;

      curtainCol[topIdx * 3] = 0.12;
      curtainCol[topIdx * 3 + 1] = 0.62;
      curtainCol[topIdx * 3 + 2] = 0.84;
      curtainCol[botIdx * 3] = 0.02;
      curtainCol[botIdx * 3 + 1] = 0.16;
      curtainCol[botIdx * 3 + 2] = 0.29;

      if (i < SURF_NX - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, c, b, d);
      }
    }
    this.sideCurtainGeom.setAttribute("position", new THREE.BufferAttribute(curtainPos, 3));
    this.sideCurtainGeom.setAttribute("color", new THREE.BufferAttribute(curtainCol, 3));
    this.sideCurtainGeom.setIndex(indices);
    this.sideCurtainGeom.computeVertexNormals();

    const sideMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.sideCurtainMesh = new THREE.Mesh(this.sideCurtainGeom, sideMat);
    this.sideCurtainMesh.name = "FLUME_WATER_GLASS_CURTAIN";
    this.sideCurtainMesh.renderOrder = 2;
    this.group.add(this.sideCurtainMesh);

    this.disposablePool.push(this.topWaterGeom, topMat, this.sideCurtainGeom, sideMat);
  }

  private buildSprayParticles(): void {
    const dropGeom = new THREE.IcosahedronGeometry(0.22, 0);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0xe0f7ff,
      transparent: true,
      opacity: 0.84,
    });
    this.sprayMesh = new THREE.InstancedMesh(dropGeom, dropMat, DROPLET_COUNT);
    this.sprayMesh.name = "FLUME_OVERTOPPING_SPRAY";
    this.sprayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.sprayMesh);
    this.disposablePool.push(dropGeom, dropMat);

    for (let i = 0; i < DROPLET_COUNT; i += 1) {
      this.droplets.push({
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: (i / DROPLET_COUNT) * 1.8,
        maxLife: 1.8,
        mode: i < 100 ? "overtop" : "splash",
      });
    }
  }

  public sync(input: GlassFlumeSyncInput): FlumeDiagnosticSummary {
    this.currentInput = input;
    if (input.nlswEval) {
      this.activeNlswRes = input.nlswEval;
    }
    const summary = computeFlumeDiagnostics(input);
    this.currentSummary = summary;

    const sig = JSON.stringify({
      s: input.structure,
      m: input.multilayerSpec,
      d: summary.depthM.toFixed(2),
      rc: summary.rcM.toFixed(2),
      ru: summary.ru2pctM.toFixed(2),
      q: summary.qLsM.toFixed(2),
      v: summary.verdict,
      u: summary.armorUtilization.toFixed(2),
      ou: summary.overtoppingUtilization.toFixed(2),
      dm: input.diagnosticMode,
      pol: input.polarity ?? "dark",
    });

    const structRebuilt = sig !== this.currentStructSig;
    if (structRebuilt) {
      this.currentStructSig = sig;
      this.rebuildChannelAndStructure(input, summary);
    }

    const probesSig = JSON.stringify({
      p: input.probes ?? [],
      len: input.basinLengthM ?? 36.3,
      wid: input.basinWidthM ?? 26.0,
      scale: input.scaleDenominator ?? 60,
      sel: input.selectedProbeId ?? null,
      sing: input.singularProbeIds ?? [],
      toe: this.toeX.toFixed(2),
      gantry: this.gantryY.toFixed(2),
    });

    if (structRebuilt || probesSig !== this.currentProbesSig) {
      this.currentProbesSig = probesSig;
      this.rebuildFlumeProbes(input, summary);
    }

    return summary;
  }

  public getDiagnostics(): FlumeDiagnosticSummary | null {
    return this.currentSummary;
  }

  public syncNlswFrame(
    frame: TrameNlsw1dDto | null,
    solverRes: SolverNlsw1dResponse | null,
    pinnedScrub = false,
  ): void {
    this.activeNlswFrame = frame;
    this.activeNlswRes = solverRes;
    this.nlswScrubPinned = pinnedScrub;
  }

  private resolveProbeMappingParams(basinLengthM = 36.3): {
    readonly wavemakerFlumeX: number;
    readonly toeLimitX: number;
    readonly availSpan: number;
    readonly structBasinX: number;
  } {
    const wavemakerFlumeX = FLUME_X_MIN + 6.5;
    const toeLimitX = this.toeX - 2.2;
    const availSpan = Math.max(8.0, toeLimitX - wavemakerFlumeX);
    const safeLen = Math.max(4.0, basinLengthM);
    const structBasinX = Math.max(2.4, safeLen - Math.min(5.8, Math.max(2.2, safeLen * 0.17)));
    return { wavemakerFlumeX, toeLimitX, availSpan, structBasinX };
  }

  /**
   * Maps a basin model coordinate `xBasinM` to prototype flume X using an exact
   * invertible affine map across the offshore approach zone `[wavemakerFlumeX .. toeLimitX]`.
   */
  public basinXToFlumeX(xBasinM: number, basinLengthM = 36.3): number {
    const { wavemakerFlumeX, availSpan, structBasinX } = this.resolveProbeMappingParams(basinLengthM);
    const frac = Math.max(0.05, Math.min(0.98, xBasinM / Math.max(1.0, structBasinX)));
    return wavemakerFlumeX + frac * availSpan;
  }

  /** Exact inverse mapping from prototype flume X back to basin model `xBasinM` for 3D probe dragging. */
  public flumeXToBasinX(xFlumeM: number, basinLengthM = 36.3): number {
    const { wavemakerFlumeX, availSpan, structBasinX } = this.resolveProbeMappingParams(basinLengthM);
    const frac = Math.max(0.05, Math.min(0.98, (xFlumeM - wavemakerFlumeX) / availSpan));
    return Number((frac * structBasinX).toFixed(4));
  }

  public flumeZToBasinZ(zFlumeM: number, basinWidthM = 26.0): number {
    if (basinWidthM <= 1.8) return 0;
    const frac = Math.max(-0.46, Math.min(0.46, zFlumeM / FLUME_WIDTH));
    return Number((frac * basinWidthM).toFixed(2));
  }

  private rebuildFlumeProbes(input: GlassFlumeSyncInput, diag: FlumeDiagnosticSummary): void {
    disposeSubtree(this.probesGroup);
    this.probesGroup.clear();
    this.probeVisuals = [];

    const probes = input.probes ?? [];
    if (probes.length === 0) return;

    const basinLen = input.basinLengthM && input.basinLengthM > 0 ? input.basinLengthM : 36.3;
    const basinWid = input.basinWidthM && input.basinWidthM > 0 ? input.basinWidthM : 26.0;
    const singularSet = new Set(input.singularProbeIds ?? []);

    // Overhead stainless instrumentation gantry bridge along the flume
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.78 });
    const gantryBeam = new THREE.Mesh(
      new THREE.BoxGeometry(FLUME_LENGTH - 2.0, 0.32, 0.36),
      gantryMat,
    );
    gantryBeam.position.set((FLUME_X_MIN + FLUME_X_MAX) * 0.5, this.gantryY, 0);
    gantryBeam.name = "FLUME_GANTRY_BEAM";
    this.probesGroup.add(gantryBeam);

    const resistiveFlumeXs = probes
      .filter((pr) => pr.kind === "sonde_resistive")
      .map((pr) => ({ id: pr.id, x: this.basinXToFlumeX(pr.xBasinM, basinLen) }));

    for (const p of probes) {
      const isSelected = p.id === input.selectedProbeId;
      const isSingular = singularSet.has(p.id);
      const xFlume =
        p.kind === "bac_franchissement"
          ? this.crestRearX + 2.4
          : p.kind === "capteur_pression_wall"
            ? this.crestFrontX - 0.15
            : this.basinXToFlumeX(p.xBasinM, basinLen);
      const zFlume =
        basinWid <= 1.8
          ? 0
          : Math.max(-FLUME_HALF_Z * 0.78, Math.min(FLUME_HALF_Z * 0.78, (p.zBasinM / basinWid) * FLUME_WIDTH));

      const rodGroup = new THREE.Group();
      rodGroup.name = `FLUME_PROBE_${p.id}`;
      rodGroup.userData = { probeId: p.id, zone: "probes" };

      if (p.kind === "sonde_resistive") {
        let minNeighborDx = 2.0;
        for (const other of resistiveFlumeXs) {
          if (other.id !== p.id) {
            minNeighborDx = Math.min(minNeighborDx, Math.abs(other.x - xFlume));
          }
        }
        const pickRadius = Math.max(0.02, Math.min(0.62, minNeighborDx * 0.42));
        const rodTopY = this.gantryY;
        const rodBotY = Math.max(this.floorY + 0.6, -diag.hm0M * 1.15);
        const rodH = Math.max(2.0, rodTopY - rodBotY);
        const accentHex = isSingular ? 0xef4444 : isSelected ? 0xf59e0b : 0x22d3ee;

        // Mounting clamp on overhead gantry
        const clampMesh = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(0.58, pickRadius * 1.6), 0.62, 0.62),
          new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.32, metalness: 0.45 }),
        );
        clampMesh.position.set(xFlume, rodTopY, zFlume);
        clampMesh.userData = { probeId: p.id, zone: "probes" };
        rodGroup.add(clampMesh);

        // Twin stainless resistive wires + non-overlapping pick cylinder
        const wireMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.88 });
        const wireA = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, rodH, 10), wireMat);
        wireA.position.set(xFlume - 0.09, rodBotY + rodH * 0.5, zFlume);
        wireA.userData = { probeId: p.id, zone: "probes" };
        const wireB = wireA.clone();
        wireB.position.x = xFlume + 0.09;
        wireB.userData = { probeId: p.id, zone: "probes" };
        rodGroup.add(wireA, wireB);

        // Non-overlapping pick cylinder sized to < 0.42 * neighbor spacing so S1..S4 pick individually
        const pickCyl = new THREE.Mesh(
          new THREE.CylinderGeometry(pickRadius, pickRadius, rodH + 1.0, 8),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        pickCyl.position.set(xFlume, rodBotY + rodH * 0.5, zFlume);
        pickCyl.name = `FLUME_PROBE_PICK_${p.id}`;
        pickCyl.userData = { probeId: p.id, zone: "probes", pickableHidden: true };
        rodGroup.add(pickCyl);

        // Glowing surface-tracking meniscus ring
        const ringGeom = new THREE.TorusGeometry(isSelected ? 0.62 : 0.48, 0.09, 10, 24);
        ringGeom.rotateX(Math.PI / 2);
        const ringMesh = new THREE.Mesh(
          ringGeom,
          new THREE.MeshBasicMaterial({ color: accentHex }),
        );
        ringMesh.position.set(xFlume, 0.04, zFlume);
        ringMesh.name = `FLUME_PROBE_RING_${p.id}`;
        ringMesh.userData = { probeId: p.id, zone: "probes" };
        rodGroup.add(ringMesh);

        this.probesGroup.add(rodGroup);
        this.probeVisuals.push({
          id: p.id,
          label: p.label,
          role: p.role,
          kind: p.kind,
          xBasinM: p.xBasinM,
          xFlumeM: xFlume,
          zFlumeM: zFlume,
          ringMesh,
          rodGroup,
        });
      } else if (p.kind === "capteur_pression_wall") {
        const ySensor = Math.max(this.floorY + 1.0, Math.min(diag.rcM - 0.3, (p.zElevationM ?? 0) * (input.scaleDenominator ?? 60) * 0.25));
        const cellMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.42, 0.28, 18),
          new THREE.MeshStandardMaterial({
            color: isSelected ? 0xf59e0b : 0x38bdf8,
            emissive: isSelected ? 0x78350f : 0x0c4a6e,
            roughness: 0.3,
            metalness: 0.6,
          }),
        );
        cellMesh.rotation.z = Math.PI / 2;
        cellMesh.position.set(xFlume, ySensor, FLUME_HALF_Z * 0.45);
        cellMesh.name = `FLUME_PRESSURE_${p.id}`;
        cellMesh.userData = { probeId: p.id, zone: "probes" };
        rodGroup.add(cellMesh);
        this.probesGroup.add(rodGroup);
        this.probeVisuals.push({
          id: p.id,
          label: p.label,
          role: p.role,
          kind: p.kind,
          xBasinM: p.xBasinM,
          xFlumeM: xFlume,
          zFlumeM: FLUME_HALF_Z * 0.45,
          ringMesh: null,
          rodGroup,
        });
      }
    }
  }

  private rebuildChannelAndStructure(input: GlassFlumeSyncInput, diag: FlumeDiagnosticSummary): void {
    disposeSubtree(this.flumeFrameGroup);
    disposeSubtree(this.structureGroup);
    disposeSubtree(this.diagnosticGroup);
    this.flumeFrameGroup.clear();
    this.structureGroup.clear();
    this.diagnosticGroup.clear();
    this.armorInstancedMesh = null;
    this.armorMeta = [];
    this.catchTankWaterMesh = null;
    this.cumulativeOvertopFill = Math.min(0.75, Math.max(0.06, diag.qLsM / Math.max(1, diag.qAdmLsM * 3.0)));

    const isLight = input.polarity === "light";
    this.floorY = -diag.depthM;
    this.stageGroup.position.y = 0;
    const stageFloor = this.stageGroup.getObjectByName("BLENDER_STUDIO_FLOOR") as THREE.Mesh | undefined;
    if (stageFloor) {
      stageFloor.position.y = this.floorY - 1.4;
      const floorMat = stageFloor.material as THREE.MeshStandardMaterial;
      floorMat.color.setHex(isLight ? 0xcfdbe6 : 0x0f172a);
    }
    for (const child of this.stageGroup.children) {
      if (child instanceof THREE.GridHelper) {
        child.position.y = this.floorY - 1.36;
      }
    }

    const wallTopY = Math.max(diag.rcM + 5.2, diag.hm0M * 1.15 + 3.4);
    this.gantryY = wallTopY + 0.38;
    const totalWallH = wallTopY - this.floorY;

    // 1. Clean Calibrated Glass Wave Flume Architecture (zero thick black mullions blocking the slope!)
    const bedMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0x334155 : 0x1e293b,
      roughness: 0.88,
      metalness: 0.08,
    });
    const steelFrameMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.36, metalness: 0.78 });
    const rearWallMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0x293b52 : 0x172133,
      roughness: 0.84,
      metalness: 0.1,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
    });

    const bedSlab = new THREE.Mesh(new THREE.BoxGeometry(FLUME_LENGTH + 2.0, 1.2, FLUME_WIDTH + 1.2), bedMat);
    bedSlab.position.set((FLUME_X_MIN + FLUME_X_MAX) * 0.5, this.floorY - 0.6, 0);
    bedSlab.receiveShadow = true;
    this.flumeFrameGroup.add(bedSlab);

    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(FLUME_LENGTH + 1.2, totalWallH, 0.42), rearWallMat);
    rearWall.position.set((FLUME_X_MIN + FLUME_X_MAX) * 0.5, this.floorY + totalWallH * 0.5, -FLUME_HALF_Z - 0.24);
    rearWall.receiveShadow = true;
    this.flumeFrameGroup.add(rearWall);

    // Front Crystal-Clear Observation Glass (+Z) with subtle etched glass panel seams
    const glassPane = new THREE.Mesh(new THREE.BoxGeometry(FLUME_LENGTH, totalWallH, 0.06), glassMat);
    glassPane.position.set((FLUME_X_MIN + FLUME_X_MAX) * 0.5, this.floorY + totalWallH * 0.5, FLUME_HALF_Z + 0.04);
    glassPane.renderOrder = 5;
    glassPane.name = "FLUME_OBSERVATION_GLASS";
    this.flumeFrameGroup.add(glassPane);

    const railTop = new THREE.Mesh(new THREE.BoxGeometry(FLUME_LENGTH + 0.8, 0.22, 0.26), steelFrameMat);
    railTop.position.set((FLUME_X_MIN + FLUME_X_MAX) * 0.5, wallTopY + 0.11, FLUME_HALF_Z + 0.06);
    this.flumeFrameGroup.add(railTop);

    const railBot = new THREE.Mesh(new THREE.BoxGeometry(FLUME_LENGTH + 0.8, 0.24, 0.3), steelFrameMat);
    railBot.position.set((FLUME_X_MIN + FLUME_X_MAX) * 0.5, this.floorY - 0.05, FLUME_HALF_Z + 0.06);
    this.flumeFrameGroup.add(railBot);

    // Subtle hairline glass panel joints (0.04 m wide, translucent) so structure cross-section is 100% unobstructed
    const seamMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.22 });
    const seamGeom = new THREE.BoxGeometry(0.04, totalWallH, 0.08);
    for (let x = FLUME_X_MIN + 16; x <= FLUME_X_MAX - 8; x += 16) {
      const seam = new THREE.Mesh(seamGeom, seamMat);
      seam.position.set(x, this.floorY + totalWallH * 0.5, FLUME_HALF_Z + 0.07);
      this.flumeFrameGroup.add(seam);
    }

    // End frame posts only at FLUME_X_MIN and FLUME_X_MAX
    const endPostGeom = new THREE.BoxGeometry(0.26, totalWallH + 0.3, 0.3);
    for (const endX of [FLUME_X_MIN, FLUME_X_MAX]) {
      const post = new THREE.Mesh(endPostGeom, steelFrameMat);
      post.position.set(endX, this.floorY + totalWallH * 0.5, FLUME_HALF_Z + 0.08);
      this.flumeFrameGroup.add(post);
    }

    // Offshore Piston Wavemaker at X = FLUME_X_MIN
    this.wavemakerBlade = new THREE.Group();
    this.wavemakerBlade.name = "FLUME_WAVEMAKER_GROUP";
    this.wavemakerBlade.position.set(FLUME_X_MIN + 1.4, this.floorY, 0);
    const paddleMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32, metalness: 0.48 });
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.7, totalWallH * 0.92, FLUME_WIDTH - 0.18), paddleMat);
    paddle.position.set(0, totalWallH * 0.46, 0);
    paddle.castShadow = true;
    const ramGeom = new THREE.CylinderGeometry(0.24, 0.24, 5.5, 14);
    ramGeom.rotateZ(Math.PI / 2);
    const ramA = new THREE.Mesh(ramGeom, steelFrameMat);
    ramA.position.set(-2.8, totalWallH * 0.62, -FLUME_WIDTH * 0.26);
    const ramB = ramA.clone();
    ramB.position.z = FLUME_WIDTH * 0.26;
    this.wavemakerBlade.add(paddle, ramA, ramB);
    this.flumeFrameGroup.add(this.wavemakerBlade);

    // 2. Build Active Prototype Coastal Structure + Failure Mechanics
    const s = input.structure;
    if (s.kind === "talus_blocs_beton" || s.kind === "talus_enrochement") {
      this.buildMultilayerBreakwater(input, diag);
    } else if (s.kind === "caisson_composite") {
      this.buildCaissonWithGodaForces(input, diag);
    } else if (s.kind === "pieu") {
      this.buildMonopileWithScour(input, diag);
    } else if (s.kind === "conduite_sous_marine") {
      this.buildSubseaPipelineWithScour(input, diag);
    } else if (s.kind === "barrage_deversoir") {
      this.buildOgeeSpillwayDam(input, diag);
    } else {
      this.buildMobileSandbedSection(diag);
    }

    // 3. Laser Datum Lines & Metric Elevation Scale on Front Glass
    this.buildGlassDatumLasers(diag, wallTopY);
  }

  private resolveStatusColor(utilization: number, mode: DiagnosticRenderMode, realisticHex: number): THREE.Color {
    if (mode === "realistic" && utilization <= 1.0) {
      return new THREE.Color(realisticHex);
    }
    if (utilization > 1.0) return COLOR_FAIL.clone().lerp(new THREE.Color(realisticHex), 0.24);
    if (utilization > 0.78) return COLOR_WARN.clone().lerp(new THREE.Color(realisticHex), 0.28);
    return mode === "heatmap"
      ? COLOR_SAFE.clone().lerp(new THREE.Color(realisticHex), 0.42)
      : new THREE.Color(realisticHex);
  }

  private buildMultilayerBreakwater(input: GlassFlumeSyncInput, diag: FlumeDiagnosticSummary): void {
    const spec = input.multilayerSpec;
    const s = input.structure;
    const cotExt =
      s.kind === "talus_blocs_beton" || s.kind === "talus_enrochement" ? Math.max(1.2, s.cot_alpha) : 1.5;
    const cotInt = Math.max(1.3, spec.cot_alpha_int);

    const acM = Math.min(diag.rcM, Math.max(diag.rcM * 0.82, spec.revanche_carapace_ac_m));
    const crestW = Math.max(4.0, spec.largeur_crete_gc_m);
    const wallW = Math.max(3.5, spec.largeur_mur_m);
    const dn = Math.max(0.8, diag.dnActualM);
    const blockType: ArmorVisualBlockType = s.kind === "talus_blocs_beton" ? s.bloc : "enrochement";
    const layers =
      blockType === "accropode" || blockType === "core_loc_ou_xbloc" || blockType === "cube_une_couche"
        ? 1
        : Math.max(1, Math.min(2, spec.nb_couches_carapace));
    const armorThick = dn * (layers === 1 ? 1.15 : 1.95);
    const filterThick = Math.max(1.2, spec.sous_couche_dn50_m * 2.0);
    const toeW = Math.max(3.5, spec.butee_largeur_bt_m);
    const toeH = Math.max(1.8, spec.butee_epaisseur_m);

    const crestArmorY = acM;
    const slopeH = crestArmorY - this.floorY;
    this.crestFrontX = -crestW * 0.35;
    this.crestRearX = this.crestFrontX + crestW * 0.85 + wallW * 0.45;
    this.toeX = Math.max(FLUME_X_MIN + 14, this.crestFrontX - slopeH * Math.min(2.6, cotExt));
    const leeToeX = Math.min(FLUME_X_MAX - 2.0, this.crestRearX + slopeH * Math.min(2.0, cotInt));

    const spanZ = FLUME_WIDTH - 0.12;

    const coreMat = new THREE.MeshStandardMaterial({ color: 0x736757, roughness: 0.92, metalness: 0.03 });
    const filterMat = new THREE.MeshStandardMaterial({ color: 0x52606d, roughness: 0.88, metalness: 0.05 });
    const toeMat = new THREE.MeshStandardMaterial({
      color: this.resolveStatusColor(diag.armorUtilization * 0.92, input.diagnosticMode, 0x475569),
      roughness: 0.86,
      metalness: 0.06,
    });
    const crownColor = this.resolveStatusColor(diag.overtoppingUtilization, input.diagnosticMode, 0xcbd5e1);
    const crownMat = new THREE.MeshStandardMaterial({ color: crownColor, roughness: 0.48, metalness: 0.08 });

    // Core TVC trapezoid pressed cleanly to front glass so cross-section layers are immediately legible
    const coreGeom = extrudeSection(
      [
        [this.toeX + armorThick + filterThick, this.floorY],
        [this.crestFrontX + armorThick * 0.6, crestArmorY - filterThick * 0.8],
        [this.crestRearX - 0.8, crestArmorY - filterThick * 0.8],
        [leeToeX - filterThick * 1.1, this.floorY],
      ],
      spanZ * 0.996,
    );
    const coreMesh = new THREE.Mesh(coreGeom, coreMat);
    coreMesh.receiveShadow = true;
    coreMesh.name = "FLUME_DIKE_CORE";
    this.structureGroup.add(coreMesh);

    const isFailed = diag.armorUtilization > 1.0;
    const filterGeom = extrudeSection(
      [
        [this.toeX + armorThick * 0.85, this.floorY],
        [this.crestFrontX + armorThick * 0.2, crestArmorY - 0.3],
        [this.crestRearX + 0.5, crestArmorY - 0.3],
        [leeToeX, this.floorY],
        [leeToeX - filterThick * 1.1, this.floorY],
        [this.crestRearX - 0.8, crestArmorY - filterThick * 0.8],
        [this.crestFrontX + armorThick * 0.6, crestArmorY - filterThick * 0.8],
        [this.toeX + armorThick + filterThick, this.floorY],
      ],
      spanZ * 0.998,
    );
    const filterMesh = new THREE.Mesh(filterGeom, filterMat);
    filterMesh.receiveShadow = true;
    filterMesh.name = "FLUME_DIKE_FILTER";
    this.structureGroup.add(filterMesh);

    const toeGeom = extrudeSection(
      [
        [this.toeX - toeW, this.floorY],
        [this.toeX - toeW + toeH * 1.2, this.floorY + toeH],
        [this.toeX + armorThick, this.floorY + toeH],
        [this.toeX + armorThick + 1.0, this.floorY],
      ],
      spanZ,
    );
    const toeMesh = new THREE.Mesh(toeGeom, toeMat);
    toeMesh.castShadow = true;
    toeMesh.receiveShadow = true;
    toeMesh.name = "FLUME_DIKE_TOE_BERM";
    this.structureGroup.add(toeMesh);

    const slabBaseY = crestArmorY - 0.6;
    const crownTopY = diag.rcM;
    const wallStartX = this.crestFrontX + armorThick * 0.25;
    const wallThick = Math.max(1.4, wallW * 0.28);
    const crownGeom = extrudeSection(
      [
        [wallStartX, slabBaseY],
        [wallStartX, crownTopY - 0.5],
        [wallStartX - 0.65, crownTopY],
        [wallStartX + wallThick, crownTopY],
        [wallStartX + wallThick * 1.15, slabBaseY + 1.1],
        [wallStartX + wallW, slabBaseY + 1.1],
        [wallStartX + wallW, slabBaseY],
      ],
      spanZ,
    );
    const crownMesh = new THREE.Mesh(crownGeom, crownMat);
    crownMesh.castShadow = true;
    crownMesh.receiveShadow = true;
    crownMesh.name = "FLUME_CROWN_WALL";
    this.structureGroup.add(crownMesh);

    this.buildOvertoppingCatchTank(wallStartX + wallW + 2.0, slabBaseY, diag);

    const effCot = (this.crestFrontX - (this.toeX + armorThick * 0.7)) / Math.max(1.0, crestArmorY - (this.floorY + toeH * 0.45));
    const slopeAngle = Math.atan(1 / Math.max(1.0, effCot));
    const slopeLen = Math.hypot(
      crestArmorY - (this.floorY + toeH * 0.45),
      this.crestFrontX - (this.toeX + armorThick * 0.7),
    );
    const spacing = dn * 1.08;
    const rows = Math.max(6, Math.min(20, Math.round(slopeLen / spacing)));
    const cols = Math.max(5, Math.min(14, Math.round((spanZ - dn) / spacing)));

    const nx = -Math.sin(slopeAngle);
    const ny = Math.cos(slopeAngle);
    const metaList: ArmorInstanceMeta[] = [];
    let extractedCount = 0;

    for (let layer = 0; layer < layers; layer += 1) {
      const nOff = (layer + 0.48) * dn * 0.78;
      for (let r = 0; r < rows; r += 1) {
        const v = (r + 0.45) / rows;
        const bx = this.toeX + armorThick * 0.7 + v * (this.crestFrontX - (this.toeX + armorThick * 0.7));
        const by = this.floorY + toeH * 0.45 + v * (crestArmorY - (this.floorY + toeH * 0.45));
        const inSplash = by >= -diag.hm0M * 0.75 && by <= Math.min(crestArmorY - dn * 0.6, diag.hm0M * 0.85);

        for (let c = 0; c < cols; c += 1) {
          const stagger = (r + layer) % 2 === 0 ? 0 : 0.42 / cols;
          const u = Math.max(-0.48, Math.min(0.48, (c + 0.5) / cols - 0.5 + stagger));
          const bz = u * (spanZ - dn * 1.1);
          const jitter = (((r * 13 + c * 7 + layer * 19) % 11) - 5) * 0.035;

          const shouldExtract =
            isFailed &&
            layer === layers - 1 &&
            inSplash &&
            (r + c) % 4 === 0 &&
            extractedCount < 16;

          let pos: THREE.Vector3;
          if (shouldExtract) {
            const k = extractedCount;
            extractedCount += 1;
            pos = new THREE.Vector3(
              this.toeX - toeW * (0.22 + (k % 4) * 0.18),
              this.floorY + toeH + dn * (0.45 + (k % 2) * 0.48),
              bz,
            );
          } else {
            pos = new THREE.Vector3(
              bx + nx * nOff + jitter * dn * 0.3,
              by + ny * nOff + jitter * dn * 0.22,
              bz,
            );
          }

          const euler = new THREE.Euler(
            jitter * 1.2 + (shouldExtract ? 0.8 : 0),
            (r * 0.8 + c * 1.3 + layer * 1.9) *
              (blockType === "antifer" || blockType === "cube_deux_couches" ? 0.18 : 1.05),
            -slopeAngle + (shouldExtract ? 0.65 : jitter * 0.22),
          );
          const quat = new THREE.Quaternion().setFromEuler(euler);
          metaList.push({
            basePos: pos,
            baseQuat: quat,
            scale: blockType === "enrochement" ? 0.88 + ((r + c) % 3) * 0.11 : 0.98,
            inSplashZone: inSplash,
            extractedSlotIndex: shouldExtract ? extractedCount : -1,
          });
        }
      }
    }

    const unitGeom = getScaledArmorUnitGeometry(blockType, dn);
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: blockType === "enrochement" ? 0.88 : 0.64,
      metalness: 0.06,
    });
    const inst = new THREE.InstancedMesh(unitGeom, armorMat, metaList.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.name = "FLUME_B_REP_ARMOR_UNITS";

    const neutralConcrete = new THREE.Color(blockType === "enrochement" ? 0x7c8690 : 0xb8c4d0);
    for (let i = 0; i < metaList.length; i += 1) {
      const m = metaList[i];
      this.dummyObj.position.copy(m.basePos);
      this.dummyObj.quaternion.copy(m.baseQuat);
      this.dummyObj.scale.setScalar(m.scale);
      this.dummyObj.updateMatrix();
      inst.setMatrixAt(i, this.dummyObj.matrix);

      const unitCol = neutralConcrete.clone();
      if (m.extractedSlotIndex >= 0) {
        unitCol.copy(COLOR_FAIL);
      } else if (input.diagnosticMode === "heatmap") {
        const localU = m.inSplashZone ? diag.armorUtilization : diag.armorUtilization * 0.68;
        if (localU > 1.0) unitCol.copy(COLOR_FAIL).lerp(neutralConcrete, 0.22);
        else if (localU > 0.78) unitCol.copy(COLOR_WARN).lerp(neutralConcrete, 0.25);
        else unitCol.copy(COLOR_SAFE).lerp(neutralConcrete, 0.38);
      }
      inst.setColorAt(i, unitCol);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

    this.armorInstancedMesh = inst;
    this.armorMeta = metaList;
    this.structureGroup.add(inst);
  }

  private buildCaissonWithGodaForces(input: GlassFlumeSyncInput, diag: FlumeDiagnosticSummary): void {
    const s = input.structure;
    if (s.kind !== "caisson_composite") return;

    const spanZ = FLUME_WIDTH - 0.14;
    const b = Math.max(6.0, s.largeur_b_m);
    const bm = Math.max(3.0, s.largeur_berme_bm_m);
    const bermTopY = -Math.max(2.0, s.h_prime_m);
    const bermH = Math.max(1.5, bermTopY - this.floorY);
    const caissonH = diag.rcM - bermTopY;
    this.crestFrontX = -b * 0.5;
    this.crestRearX = b * 0.5;
    this.toeX = this.crestFrontX - bm - bermH * 1.8;

    const bermMat = new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.9, metalness: 0.04 });
    const caissonCol = this.resolveStatusColor(diag.armorUtilization, input.diagnosticMode, 0xb8c2cc);
    const caissonMat = new THREE.MeshStandardMaterial({ color: caissonCol, roughness: 0.52, metalness: 0.08 });
    const parapetCol = this.resolveStatusColor(diag.overtoppingUtilization, input.diagnosticMode, 0xcbd5e1);
    const parapetMat = new THREE.MeshStandardMaterial({ color: parapetCol, roughness: 0.48, metalness: 0.08 });

    const bermGeom = extrudeSection(
      [
        [this.toeX, this.floorY],
        [this.crestFrontX - bm, bermTopY],
        [this.crestRearX + bm * 0.7, bermTopY],
        [this.crestRearX + bm * 0.7 + bermH * 1.6, this.floorY],
      ],
      spanZ,
    );
    const bermMesh = new THREE.Mesh(bermGeom, bermMat);
    bermMesh.receiveShadow = true;
    bermMesh.name = "FLUME_CAISSON_BERM";
    this.structureGroup.add(bermMesh);

    const caissonGroup = new THREE.Group();
    caissonGroup.name = "FLUME_CAISSON_MONOLITH";
    if (diag.armorUtilization > 1.0) {
      caissonGroup.position.set(Math.min(2.2, (diag.armorUtilization - 1.0) * 2.5), 0.08, 0);
      caissonGroup.rotation.z = -Math.min(0.08, (diag.armorUtilization - 1.0) * 0.06);
    }

    const body = new THREE.Mesh(new THREE.BoxGeometry(b, caissonH, spanZ * 0.98), caissonMat);
    body.position.set(0, bermTopY + caissonH * 0.5, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    caissonGroup.add(body);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(b * 0.2, 1.6, spanZ * 0.98), parapetMat);
    parapet.position.set(-b * 0.4, diag.rcM + 0.8, 0);
    caissonGroup.add(parapet);
    this.structureGroup.add(caissonGroup);

    this.buildOvertoppingCatchTank(this.crestRearX + 2.2, 0, diag);

    const pWidth = Math.min(12.0, Math.max(4.0, (diag.godaP1Kpa ?? 120) / 18));
    const prismColor = diag.armorUtilization > 1.0 ? 0xef4444 : 0x38bdf8;
    const prismMat = new THREE.MeshBasicMaterial({
      color: prismColor,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pGeom = extrudeSection(
      [
        [this.crestFrontX, bermTopY],
        [this.crestFrontX - pWidth * 0.72, bermTopY],
        [this.crestFrontX - pWidth, 0],
        [this.crestFrontX - pWidth * 0.35, diag.rcM],
        [this.crestFrontX, diag.rcM],
      ],
      spanZ * 0.45,
    );
    const pMesh = new THREE.Mesh(pGeom, prismMat);
    pMesh.position.z = FLUME_HALF_Z * 0.42;
    pMesh.name = "GODA_3D_PRESSURE_PRISM";
    this.diagnosticGroup.add(pMesh);

    const uGeom = extrudeSection(
      [
        [this.crestFrontX, bermTopY],
        [this.crestRearX, bermTopY],
        [this.crestFrontX, bermTopY - Math.min(bermH * 0.8, pWidth * 0.45)],
      ],
      spanZ * 0.45,
    );
    const uMesh = new THREE.Mesh(uGeom, prismMat);
    uMesh.position.z = FLUME_HALF_Z * 0.42;
    uMesh.name = "GODA_3D_UPLIFT_PRISM";
    this.diagnosticGroup.add(uMesh);

    for (let k = 0; k < 4; k += 1) {
      const yArrow = bermTopY + ((k + 0.5) / 4) * caissonH;
      const len = pWidth * (k === 2 ? 0.95 : 0.65);
      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(this.crestFrontX - len - 0.3, yArrow, FLUME_HALF_Z * 0.42),
        len,
        prismColor,
        0.9,
        0.55,
      );
      this.diagnosticGroup.add(arrow);
    }
  }

  private buildMonopileWithScour(input: GlassFlumeSyncInput, diag: FlumeDiagnosticSummary): void {
    const s = input.structure;
    if (s.kind !== "pieu") return;
    const dPile = Math.max(1.2, s.diametre_m);
    const r = dPile * 0.5;
    const pileTopY = Math.max(diag.rcM + 3.0, diag.hm0M + 4.0);
    const pileH = pileTopY - this.floorY;
    this.toeX = -dPile * 2;
    this.crestFrontX = -r;
    this.crestRearX = r;

    const scourDepth = Math.min(4.5, diag.scourDepthM ?? dPile * 0.6);
    const sandCol = this.resolveStatusColor(diag.armorUtilization, input.diagnosticMode, 0xb8a47e);
    const sandMat = new THREE.MeshStandardMaterial({ color: sandCol, roughness: 0.92, metalness: 0.02 });

    const bedGeom = new THREE.PlaneGeometry(34, FLUME_WIDTH - 0.2, 44, 24);
    bedGeom.rotateX(-Math.PI / 2);
    const pos = bedGeom.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dist = Math.hypot(x, z);
      const pit = -scourDepth * Math.exp(-Math.pow(Math.max(0, dist - r * 0.8) / (dPile * 1.4), 2));
      pos.setY(i, this.floorY + 0.35 + pit);
    }
    bedGeom.computeVertexNormals();
    const bedMesh = new THREE.Mesh(bedGeom, sandMat);
    bedMesh.name = "FLUME_PILE_SCOUR_BED";
    this.structureGroup.add(bedMesh);

    const steelCol = this.resolveStatusColor(diag.armorUtilization * 0.75, input.diagnosticMode, 0xcbd5e1);
    const steelMat = new THREE.MeshStandardMaterial({ color: steelCol, roughness: 0.32, metalness: 0.76 });
    const tpMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4, metalness: 0.3 });

    const isSquare = s.forme === "carre90" || s.forme === "carre45";
    const shaftGeom = isSquare
      ? new THREE.BoxGeometry(dPile, pileH, dPile)
      : new THREE.CylinderGeometry(r, r, pileH, 32);
    const shaft = new THREE.Mesh(shaftGeom, steelMat);
    shaft.position.set(0, this.floorY + pileH * 0.5, 0);
    if (s.forme === "carre45") shaft.rotation.y = Math.PI / 4;
    shaft.castShadow = true;
    this.structureGroup.add(shaft);

    const tpH = Math.max(3.5, pileTopY - 1.5);
    const tp = new THREE.Mesh(
      isSquare
        ? new THREE.BoxGeometry(dPile * 1.08, tpH, dPile * 1.08)
        : new THREE.CylinderGeometry(r * 1.08, r * 1.08, tpH, 28),
      tpMat,
    );
    tp.position.set(0, 1.5 + tpH * 0.5, 0);
    if (s.forme === "carre45") tp.rotation.y = Math.PI / 4;
    this.structureGroup.add(tp);
  }

  private buildSubseaPipelineWithScour(input: GlassFlumeSyncInput, diag: FlumeDiagnosticSummary): void {
    const s = input.structure;
    if (s.kind !== "conduite_sous_marine") return;
    const dPipe = Math.max(0.8, s.diametre_m);
    const r = dPipe * 0.5;
    const scour = Math.min(2.5, diag.scourDepthM ?? dPipe * 0.5);
    this.toeX = -dPipe * 3;
    this.crestFrontX = -r;
    this.crestRearX = r;

    const sandMat = new THREE.MeshStandardMaterial({ color: 0xb9a682, roughness: 0.94, metalness: 0.02 });
    const pipeCol = this.resolveStatusColor(diag.armorUtilization, input.diagnosticMode, 0x475569);
    const pipeMat = new THREE.MeshStandardMaterial({ color: pipeCol, roughness: 0.42, metalness: 0.65 });

    const bedGeom = extrudeSection(
      [
        [-16, this.floorY],
        [-5, this.floorY + 0.6],
        [-dPipe * 1.2, this.floorY - scour * 0.7],
        [dPipe * 1.2, this.floorY - scour],
        [6, this.floorY + 0.85],
        [16, this.floorY],
      ],
      FLUME_WIDTH - 0.16,
    );
    this.structureGroup.add(new THREE.Mesh(bedGeom, sandMat));

    const pipeGeom = new THREE.CylinderGeometry(r, r, FLUME_WIDTH - 0.2, 28);
    pipeGeom.rotateX(Math.PI / 2);
    const pipe = new THREE.Mesh(pipeGeom, pipeMat);
    pipe.position.set(0, this.floorY + r + 0.35 - Math.min(r * 0.8, s.enfouissement_initial_m), 0);
    pipe.castShadow = true;
    this.structureGroup.add(pipe);
  }

  private buildOgeeSpillwayDam(input: GlassFlumeSyncInput, diag: FlumeDiagnosticSummary): void {
    const s = input.structure;
    if (s.kind !== "barrage_deversoir") return;
    const crestY = diag.rcM;
    const weirH = crestY - this.floorY;
    const weirLen = Math.max(10, weirH * 1.4);
    this.toeX = -weirLen * 0.35;
    this.crestFrontX = -2;
    this.crestRearX = weirLen * 0.8;

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, roughness: 0.54, metalness: 0.06 });
    const ogeeGeom = extrudeSection(
      [
        [-weirLen * 0.35, this.floorY],
        [-weirLen * 0.35, crestY - 1.2],
        [-1.5, crestY],
        [1.5, crestY - 0.4],
        [weirLen * 0.55, this.floorY + 1.2],
        [weirLen * 1.1, this.floorY + 1.2],
        [weirLen * 1.15, this.floorY + 2.4],
        [weirLen * 1.25, this.floorY],
      ],
      FLUME_WIDTH - 0.16,
    );
    const dam = new THREE.Mesh(ogeeGeom, concreteMat);
    dam.castShadow = true;
    dam.receiveShadow = true;
    this.structureGroup.add(dam);
  }

  private buildMobileSandbedSection(diag: FlumeDiagnosticSummary): void {
    this.toeX = -14;
    this.crestFrontX = 0;
    this.crestRearX = 14;
    const sandCol = this.resolveStatusColor(diag.armorUtilization, "heatmap", 0xc8b284);
    const sandMat = new THREE.MeshStandardMaterial({ color: sandCol, roughness: 0.94, metalness: 0.02 });
    const geom = new THREE.PlaneGeometry(36, FLUME_WIDTH - 0.2, 64, 20);
    geom.rotateX(-Math.PI / 2);
    const pos = geom.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.floorY + 0.8 + 0.35 * Math.sin(x * 0.9) + 0.12 * Math.cos(z * 0.7));
    }
    geom.computeVertexNormals();
    this.structureGroup.add(new THREE.Mesh(geom, sandMat));
  }

  private buildOvertoppingCatchTank(xTank: number, baseY: number, diag: FlumeDiagnosticSummary): void {
    const tankW = 4.4;
    const tankH = 2.8;
    const tankZ = FLUME_WIDTH * 0.68;
    this.catchTankBaseY = baseY;
    this.catchTankMaxH = tankH - 0.22;

    const tankMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.4,
      metalness: 0.72,
      transparent: true,
      opacity: 0.62,
    });
    const shell = new THREE.Mesh(new THREE.BoxGeometry(tankW, tankH, tankZ), tankMat);
    shell.position.set(xTank, baseY + tankH * 0.5, 0);
    shell.name = "BAC_SURVERSE_3D";
    this.diagnosticGroup.add(shell);

    const fillRatio = Math.min(0.95, Math.max(0.06, diag.qLsM / Math.max(1, diag.qAdmLsM * 2.5)));
    const waterH = this.catchTankMaxH * fillRatio;
    const fillCol = diag.qLsM > diag.qAdmLsM ? 0xef4444 : 0x38bdf8;
    const fillMat = new THREE.MeshBasicMaterial({ color: fillCol, transparent: true, opacity: 0.84 });
    const fillMesh = new THREE.Mesh(new THREE.BoxGeometry(tankW - 0.3, 1.0, tankZ - 0.3), fillMat);
    fillMesh.scale.y = Math.max(0.08, waterH);
    fillMesh.position.set(xTank, baseY + waterH * 0.5 + 0.11, 0);
    this.catchTankWaterMesh = fillMesh;
    this.diagnosticGroup.add(fillMesh);
  }

  private buildGlassDatumLasers(diag: FlumeDiagnosticSummary, wallTopY: number): void {
    const zGlass = FLUME_HALF_Z + 0.08;

    // 1. SWL 0.00 m cyan datum line
    const swlBar = new THREE.Mesh(
      new THREE.BoxGeometry(FLUME_LENGTH, 0.07, 0.07),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    swlBar.position.set((FLUME_X_MIN + FLUME_X_MAX) * 0.5, 0, zGlass);
    this.diagnosticGroup.add(swlBar);

    // 2. Crown Freeboard Rc line
    const rcBar = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.1, 0.1),
      new THREE.MeshBasicMaterial({ color: diag.ru2pctM > diag.rcM ? 0xef4444 : 0x10b981 }),
    );
    rcBar.position.set(this.crestFrontX + 2.0, diag.rcM, zGlass);
    this.diagnosticGroup.add(rcBar);

    // 3. Run-up Ru2% laser bar right at the seaward slope
    const ruColor = diag.ru2pctM > diag.rcM ? 0xef4444 : 0xf59e0b;
    const ruBar = new THREE.Mesh(
      new THREE.BoxGeometry(12, 0.11, 0.12),
      new THREE.MeshBasicMaterial({ color: ruColor }),
    );
    ruBar.position.set(this.crestFrontX - 4.5, Math.min(wallTopY - 0.4, diag.ru2pctM), zGlass + 0.03);
    ruBar.name = "LASER_RU2PCT_BAR";
    this.diagnosticGroup.add(ruBar);

    // 4. Vertical graduated depth staff on front glass near toe
    const staffX = Math.max(FLUME_X_MIN + 6, this.toeX - 3.5);
    const staffH = wallTopY - this.floorY;
    const staffLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, staffH, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55 }),
    );
    staffLine.position.set(staffX, this.floorY + staffH * 0.5, zGlass);
    this.diagnosticGroup.add(staffLine);

    const tickGeom = new THREE.BoxGeometry(0.65, 0.05, 0.06);
    const tickMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
    for (let yTick = Math.ceil(this.floorY / 5) * 5; yTick <= wallTopY - 1; yTick += 5) {
      const tick = new THREE.Mesh(tickGeom, tickMat);
      tick.position.set(staffX + 0.3, yTick, zGlass);
      this.diagnosticGroup.add(tick);
    }
  }

  /**
   * Resolves continuous time-interpolated NLSW frame state `(f0, f1, alpha)` so 3D water,
   * run-up tongue, velocity drag, and probe gauges animate smoothly at full display refresh rate.
   */
  private resolveNlswBlend(timeSec: number): {
    f0: TrameNlsw1dDto;
    f1: TrameNlsw1dDto;
    alpha: number;
    res: SolverNlsw1dResponse;
    tSim: number;
    progress: number;
  } | null {
    const res = this.activeNlswRes ?? this.currentInput?.nlswEval ?? null;
    if (!res || res.frames.length === 0 || res.x_m.length < 3) return null;

    if (this.nlswScrubPinned && this.activeNlswFrame) {
      const idx = Math.max(0, res.frames.indexOf(this.activeNlswFrame));
      return {
        f0: this.activeNlswFrame,
        f1: this.activeNlswFrame,
        alpha: 0,
        res,
        tSim: this.activeNlswFrame.t_s,
        progress: res.frames.length > 1 ? idx / (res.frames.length - 1) : 0,
      };
    }

    const n = res.frames.length;
    if (n === 1) {
      return { f0: res.frames[0], f1: res.frames[0], alpha: 0, res, tSim: res.frames[0].t_s, progress: 0 };
    }

    const tStart = res.frames[0].t_s;
    const tEnd = res.frames[n - 1].t_s;
    const spanS = Math.max(1.0, tEnd - tStart);
    // Real-time 1.25x playback through the 4*Tp NLSW hydrodynamic window
    const localT = ((timeSec * 1.25) % spanS + spanS) % spanS;
    const u = (localT / spanS) * (n - 1);
    const i0 = Math.max(0, Math.min(n - 2, Math.floor(u)));
    const alpha = u - i0;
    const f0 = res.frames[i0];
    const f1 = res.frames[i0 + 1];
    return {
      f0,
      f1,
      alpha,
      res,
      tSim: f0.t_s + (f1.t_s - f0.t_s) * alpha,
      progress: u / (n - 1),
    };
  }

  private evaluateWaveAt(
    x: number,
    z: number,
    t: number,
    diag: FlumeDiagnosticSummary,
    nlswBlend: ReturnType<GlassFlumeScene3D["resolveNlswBlend"]>,
  ): { eta: number; uVel: number; foam: number } {
    const kind = this.currentInput?.structure.kind;
    const isSlopedBreakwater = kind === "talus_blocs_beton" || kind === "talus_enrochement";
    const isVerticalMonolith = kind === "caisson_composite" || kind === "barrage_deversoir";
    const isEmergent = isSlopedBreakwater || isVerticalMonolith;

    // 1. Direct continuous spatio-temporal 1D NLSW finite-volume field when solved!
    if (nlswBlend) {
      const { f0, f1, alpha, res } = nlswBlend;
      const xs = res.x_m;
      const zh = this.currentInput?.niveauZhM ?? 0;

      // Behind crest: sheltered harbor water + small overtopping transmission ripple
      if (isEmergent && x > this.crestRearX) {
        const omega = (2 * Math.PI) / Math.max(2.5, diag.tpS);
        const kt = diag.qLsM > 2.0 ? 0.1 : 0.03;
        const etaLee = kt * (diag.hm0M * 0.38) * Math.cos(0.18 * (x - this.crestRearX) - omega * t);
        return { eta: etaLee, uVel: 0, foam: 0 };
      }

      const xShift = x - (this.toeX - res.x_pied_ouvrage_m);
      if (xShift >= xs[0] && xShift <= xs[xs.length - 1]) {
        const gridU = ((xShift - xs[0]) / Math.max(1, xs[xs.length - 1] - xs[0])) * (xs.length - 1);
        const i0 = Math.max(0, Math.min(xs.length - 2, Math.floor(gridU)));
        const fx = gridU - i0;

        const sampleBlend = (arr0: readonly number[], arr1: readonly number[], idx: number) => {
          const v0 = idx < arr0.length ? arr0[idx] : 0;
          const v1 = idx < arr1.length ? arr1[idx] : v0;
          return v0 + (v1 - v0) * alpha;
        };

        const hA = sampleBlend(f0.h_m, f1.h_m, i0);
        const hB = sampleBlend(f0.h_m, f1.h_m, i0 + 1);
        const hLoc = hA + (hB - hA) * fx;

        const eA = sampleBlend(f0.eta_zh_m, f1.eta_zh_m, i0) - zh;
        const eB = sampleBlend(f0.eta_zh_m, f1.eta_zh_m, i0 + 1) - zh;
        let eta = eA + (eB - eA) * fx;

        const uA = sampleBlend(f0.u_m_s, f1.u_m_s, i0);
        const uB = sampleBlend(f0.u_m_s, f1.u_m_s, i0 + 1);
        const uVel = uA + (uB - uA) * fx;

        // Add subtle directional z-phase when beta != 0
        const betaRad = ((this.currentInput?.betaDeg ?? 0) * Math.PI) / 180;
        if (Math.abs(betaRad) > 0.02 && Math.abs(z) > 0.05) {
          eta += 0.06 * diag.hm0M * Math.sin(0.12 * z * Math.sin(betaRad) - 0.8 * t);
        }

        // Clamp dry cells cleanly below solid structure profile so dry armor/caisson roofs never show fake water spikes!
        if (isVerticalMonolith && x >= this.crestFrontX && x <= this.crestRearX) {
          if (eta > diag.rcM + 0.05) {
            return { eta: Math.min(eta, diag.rcM + 0.85), uVel, foam: 0.65 };
          }
          return { eta: -1.2, uVel: 0, foam: 0 };
        }
        if (isSlopedBreakwater && x > this.toeX && hLoc < 0.08) {
          const slopeProg = Math.max(0, Math.min(1, (x - this.toeX) / Math.max(1.0, this.crestFrontX - this.toeX)));
          const slopeSurfY = this.floorY + slopeProg * (diag.rcM - this.floorY);
          return { eta: slopeSurfY - 0.65, uVel: 0, foam: 0 };
        }

        // Physical bore-breaking foam criterion: local Froude jump |u|/sqrt(g*h) & steep wave front -d(eta)/dx
        const dxCell = Math.max(0.4, res.dx_m);
        const frontSlope = Math.max(0, -(eB - eA) / dxCell);
        const froudeLocal = hLoc > 0.18 ? Math.abs(uVel) / Math.sqrt(WATER_GRAVITY * hLoc) : 0;
        const boreFoam = Math.min(
          0.78,
          Math.max(0, (froudeLocal - 0.48) * 1.15) + Math.max(0, (frontSlope - 0.18) * 1.6),
        );

        return { eta, uVel, foam: boreFoam };
      }
    }

    // 2. Analytical Stokes-2 + partial clapotis fallback before NLSW runs
    const omega = (2 * Math.PI) / Math.max(2.5, diag.tpS);
    const k = solveDispersionWaveNumber(omega, diag.depthM) ?? omega / Math.sqrt(WATER_GRAVITY * diag.depthM);
    const amp = diag.hm0M * 0.42;
    const betaRad = ((this.currentInput?.betaDeg ?? 0) * Math.PI) / 180;
    const kx = k * Math.cos(betaRad);
    const kz = k * Math.sin(betaRad);

    if (isEmergent && x > this.crestRearX) {
      const kt = diag.qLsM > 1.0 ? 0.11 : 0.035;
      const etaLee = kt * amp * Math.cos(kx * x + kz * z - omega * t);
      return { eta: etaLee, uVel: 0, foam: 0 };
    }

    const phase1 = kx * x + kz * z - omega * t;
    const phase2 = 1.28 * kx * x + kz * z - 1.14 * omega * t + 1.1;
    const phaseRef = -kx * (x - this.crestFrontX) + kz * z - omega * t + 0.4;
    const kr = diag.krEstime;
    const refDecay = x <= this.crestFrontX ? Math.exp(-Math.max(0, this.crestFrontX - x) * 0.025) : 0;

    let eta =
      0.72 * amp * Math.cos(phase1) +
      0.28 * amp * Math.cos(phase2) +
      0.16 * k * amp * amp * Math.cos(2 * phase1) +
      kr * refDecay * 0.65 * amp * Math.cos(phaseRef);
    const uVel = (omega / Math.max(0.05, k * diag.depthM)) * eta;

    let foam = 0;
    if (isVerticalMonolith && x >= this.crestFrontX && x <= this.crestRearX) {
      if (eta > diag.rcM + 0.05) {
        return { eta: Math.min(eta, diag.rcM + 0.85), uVel, foam: 0.65 };
      }
      return { eta: -1.2, uVel: 0, foam: 0 };
    } else if (isSlopedBreakwater && x > this.toeX && x <= this.crestRearX) {
      const slopeProg = Math.max(0, Math.min(1, (x - this.toeX) / Math.max(1.0, this.crestFrontX - this.toeX)));
      const shoal = 1.0 + 0.36 * slopeProg;
      eta *= shoal;
      const slopeSurfaceY = this.floorY + slopeProg * (diag.rcM - this.floorY);
      if (eta < slopeSurfaceY - 0.45) {
        return { eta: slopeSurfaceY - 0.65, uVel: 0, foam: 0 };
      }
      const swashDepth = eta - slopeSurfaceY;
      foam = swashDepth > 0 && swashDepth < diag.hm0M * 0.32 ? 0.58 : 0.18;
    } else if (isVerticalMonolith && x > this.crestFrontX - 4.5 && x < this.crestFrontX) {
      // Standing clapotis run-up against vertical caisson face
      eta *= 1.28;
      foam = Math.abs(eta) > amp * 0.55 ? 0.45 : 0.12;
    } else if (eta > amp * 0.78) {
      foam = Math.min(0.68, (eta - amp * 0.78) / Math.max(0.25, amp * 0.55));
    }

    return { eta, uVel, foam };
  }

  public update(timeSec: number, dtSec = 0.016): void {
    const diag = this.currentSummary;
    if (!diag) return;

    const nlswBlend = this.resolveNlswBlend(timeSec);

    // 1. Oscillate offshore wavemaker paddle in phase with incident wave generation
    const omega = (2 * Math.PI) / Math.max(2.5, diag.tpS);
    const stroke = Math.min(2.6, diag.hm0M * 0.26) * Math.sin(omega * timeSec);
    this.lastWavemakerStrokeM = stroke;
    if (this.wavemakerBlade) {
      this.wavemakerBlade.position.x = FLUME_X_MIN + 1.4 + stroke;
    }

    // Track instantaneous run-up, crest discharge & toe orbital velocity
    const toeSample = this.evaluateWaveAt(this.toeX - 0.5, 0, timeSec, diag, nlswBlend);
    this.lastUToeMps = toeSample.uVel;
    const wavePhase = Math.max(0, Math.cos(omega * timeSec - 0.4));
    if (nlswBlend) {
      const { f0, f1, alpha, tSim, progress } = nlswBlend;
      const nlswRu = f0.runup_m + (f1.runup_m - f0.runup_m) * alpha;
      const nlswQ = Math.max(0, f0.q_crete_l_s_m + (f1.q_crete_l_s_m - f0.q_crete_l_s_m) * alpha);
      // Couple NLSW swash envelope with EurOtop physical run-up magnification when deep-toe non-hydrostatic cresting governs
      const eurotopSwash = diag.ru2pctM * (0.34 + 0.66 * wavePhase);
      this.lastRunupInstM = Math.max(nlswRu, eurotopSwash);
      this.lastQInstLsM =
        nlswQ > 0.05
          ? nlswQ
          : this.lastRunupInstM > diag.rcM
            ? diag.qLsM * (0.55 + 1.35 * wavePhase)
            : 0;
      this.lastNlswTimeS = tSim;
      this.lastNlswProgress = progress;
    } else {
      this.lastRunupInstM = diag.ru2pctM * (0.35 + 0.65 * wavePhase);
      this.lastQInstLsM = this.lastRunupInstM > diag.rcM ? diag.qLsM * (0.6 + 1.4 * wavePhase) : 0;
      this.lastNlswTimeS = null;
      this.lastNlswProgress = null;
    }

    // Dynamic catch-tank filling when overtopping pulse occurs
    if (this.catchTankWaterMesh) {
      if (dtSec > 0 && this.lastQInstLsM > 0.2) {
        const baseTarget = Math.min(0.94, Math.max(0.1, diag.qLsM / Math.max(1, diag.qAdmLsM * 2.4)));
        this.cumulativeOvertopFill = Math.min(
          0.95,
          this.cumulativeOvertopFill + (baseTarget - this.cumulativeOvertopFill) * Math.min(1, dtSec * 1.5) + dtSec * 0.015,
        );
      }
      const waterH = Math.max(0.12, this.catchTankMaxH * this.cumulativeOvertopFill);
      this.catchTankWaterMesh.scale.y = waterH;
      this.catchTankWaterMesh.position.y = this.catchTankBaseY + waterH * 0.5 + 0.11;
    }

    // 2. Deform 3D top free-surface + analytical wave-slope normals (avoids expensive full-mesh index scan)
    const pos = this.topWaterGeom.getAttribute("position") as THREE.BufferAttribute;
    const norm = this.topWaterGeom.getAttribute("normal") as THREE.BufferAttribute;
    const col = this.topWaterGeom.getAttribute("color") as THREE.BufferAttribute;
    const dxGrid = FLUME_LENGTH / (SURF_NX - 1);
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const { eta, foam } = this.evaluateWaveAt(x, z, timeSec, diag, nlswBlend);
      pos.setY(i, eta);

      const r = 0.04 + foam * 0.84;
      const g = 0.44 + foam * 0.48;
      const b = 0.68 + foam * 0.28;
      col.setXYZ(i, r, g, b);
    }
    for (let rz = 0; rz < SURF_NZ; rz += 1) {
      const rowBase = rz * SURF_NX;
      for (let cx = 0; cx < SURF_NX; cx += 1) {
        const idx = rowBase + cx;
        const yL = pos.getY(rowBase + Math.max(0, cx - 1));
        const yR = pos.getY(rowBase + Math.min(SURF_NX - 1, cx + 1));
        const dhdx = (yR - yL) / (2 * dxGrid);
        const invLen = 1 / Math.hypot(dhdx, 1);
        norm.setXYZ(idx, -dhdx * invLen, invLen, 0);
      }
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
    col.needsUpdate = true;

    // 3. Synchronize front glass underwater vertical curtain cleanly around solid core
    const isEmergentStruct =
      this.currentInput?.structure.kind === "talus_blocs_beton" ||
      this.currentInput?.structure.kind === "talus_enrochement" ||
      this.currentInput?.structure.kind === "caisson_composite" ||
      this.currentInput?.structure.kind === "barrage_deversoir";
    const cPos = this.sideCurtainGeom.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < SURF_NX; i += 1) {
      const x = FLUME_X_MIN + (i / (SURF_NX - 1)) * FLUME_LENGTH;
      const { eta } = this.evaluateWaveAt(x, FLUME_HALF_Z - 0.05, timeSec, diag, nlswBlend);
      let botY = this.floorY;
      let topY = eta;
      if (isEmergentStruct && x > this.toeX && x < this.crestRearX + 12) {
        if (x <= this.crestFrontX) {
          const prog = (x - this.toeX) / Math.max(1, this.crestFrontX - this.toeX);
          const slopeY = this.floorY + prog * (diag.rcM - this.floorY);
          botY = slopeY;
          topY = Math.max(slopeY, eta);
        } else if (x <= this.crestRearX) {
          botY = diag.rcM;
          topY = Math.max(diag.rcM, eta);
        } else {
          const leeProg = Math.min(1, (x - this.crestRearX) / 12);
          const leeY = diag.rcM - leeProg * (diag.rcM - this.floorY);
          botY = leeY;
          topY = Math.max(leeY, eta);
        }
      }
      cPos.setY(i * 2, topY);
      cPos.setY(i * 2 + 1, botY);
    }
    cPos.needsUpdate = true;

    // 4. Update 3D Wave Gauge meniscus rings directly from exact instantaneous wave elevation eta(x_i, t)
    for (const pv of this.probeVisuals) {
      if (pv.ringMesh) {
        const { eta } = this.evaluateWaveAt(pv.xFlumeM, pv.zFlumeM, timeSec, diag, nlswBlend);
        pv.ringMesh.position.y = Math.max(this.floorY + 0.3, eta) + 0.06;
      }
    }

    // 5. Velocity-coupled hydrodynamic rocking of unstable splash-zone armor units when U > 0.82
    if (this.armorInstancedMesh && diag.armorUtilization > 0.82) {
      const dragFactor = Math.min(1.6, 0.45 + Math.abs(this.lastUToeMps) * 0.22);
      const rockAmp = Math.min(0.22, (diag.armorUtilization - 0.8) * 0.14 * dragFactor);
      const qWave = new THREE.Quaternion();
      for (let i = 0; i < this.armorMeta.length; i += 1) {
        const m = this.armorMeta[i];
        if (!m.inSplashZone && m.extractedSlotIndex < 0) continue;
        const wob = Math.sin(omega * timeSec * 1.35 + i * 0.7) * rockAmp;
        qWave.setFromAxisAngle(new THREE.Vector3(0, 0, 1), wob);
        this.dummyObj.position.copy(m.basePos);
        if (m.extractedSlotIndex >= 0) {
          this.dummyObj.position.y += Math.abs(Math.sin(omega * timeSec + i)) * 0.14;
        }
        this.dummyObj.quaternion.copy(m.baseQuat).multiply(qWave);
        this.dummyObj.scale.setScalar(m.scale);
        this.dummyObj.updateMatrix();
        this.armorInstancedMesh.setMatrixAt(i, this.dummyObj.matrix);
      }
      this.armorInstancedMesh.instanceMatrix.needsUpdate = true;
    }

    // 6. Update 3D Overtopping Water Plume & Splash Droplets coupled to instantaneous q(t)
    const activeDischarge = nlswBlend ? this.lastQInstLsM : diag.qLsM;
    const overtopActive = activeDischarge > 0.25 || diag.qLsM > 0.5;
    const jetIntensity = Math.min(1.75, Math.log10(1 + Math.max(activeDischarge, diag.qLsM * 0.5)) * 0.72);
    const crestWavePhase = nlswBlend
      ? this.lastQInstLsM > 0.2
        ? 1.0
        : -1.0
      : Math.cos(omega * timeSec);

    for (let i = 0; i < DROPLET_COUNT; i += 1) {
      const p = this.droplets[i];
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        p.life = 0;
        const zRand = (((i * 37) % 100) / 100 - 0.5) * (FLUME_WIDTH * 0.82);
        if (p.mode === "overtop" && overtopActive && crestWavePhase > -0.22) {
          p.x = this.crestFrontX + 0.5;
          p.y = diag.rcM + 0.32;
          p.z = zRand;
          p.vx = (4.6 + (i % 5) * 0.85) * Math.max(0.55, jetIntensity);
          p.vy = (2.4 + (i % 4) * 0.7) * Math.max(0.48, jetIntensity);
          p.vz = (((i * 17) % 10) - 5) * 0.1;
          p.maxLife = 1.35 + (i % 5) * 0.15;
        } else if (p.mode === "splash" && Math.abs(this.lastUToeMps) > 0.4) {
          p.x = this.crestFrontX - 2.2;
          p.y = Math.min(diag.rcM, Math.max(0.4, this.lastRunupInstM * 0.55));
          p.z = zRand;
          p.vx = -1.6 - (i % 4) * 0.55;
          p.vy = 3.8 + (i % 5) * 0.95;
          p.vz = 0;
          p.maxLife = 1.05;
        } else {
          p.y = -200;
        }
      } else if (p.y > -100) {
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        p.z += p.vz * dtSec;
        p.vy -= WATER_GRAVITY * dtSec;
      }

      if (p.y < this.floorY || p.y < -90) {
        this.dummyObj.position.set(0, -200, 0);
        this.dummyObj.scale.setScalar(0.001);
      } else {
        this.dummyObj.position.set(p.x, p.y, p.z);
        const sDrop = p.mode === "overtop" ? 0.8 + jetIntensity * 0.5 : 0.65;
        this.dummyObj.scale.set(sDrop * 1.35, sDrop * 0.82, sDrop);
      }
      this.dummyObj.rotation.set(0, 0, 0);
      this.dummyObj.updateMatrix();
      this.sprayMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.sprayMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Samples live synchronized instrumentation telemetry at the exact 3D wave gauge positions
   * so the UI oscilloscope and proof meters reflect the true physical field in real time.
   */
  public sampleLiveTelemetry(timeSec: number): FlumeLiveTelemetrySample | null {
    const diag = this.currentSummary;
    if (!diag) return null;
    const nlswBlend = this.resolveNlswBlend(timeSec);
    const scale =
      this.currentInput?.scaleDenominator && this.currentInput.scaleDenominator > 0
        ? this.currentInput.scaleDenominator
        : 60;

    const probes: FlumeLiveProbeSample[] = [];
    for (const pv of this.probeVisuals) {
      if (pv.kind !== "sonde_resistive") continue;
      const { eta } = this.evaluateWaveAt(pv.xFlumeM, pv.zFlumeM, timeSec, diag, nlswBlend);
      probes.push({
        id: pv.id,
        label: pv.label,
        role: pv.role,
        xBasinM: pv.xBasinM,
        xProtoM: Number((pv.xFlumeM - this.toeX).toFixed(1)),
        etaProtoM: eta,
        etaModelCm: (eta / scale) * 100,
      });
    }

    return {
      simTimeS: timeSec,
      physicsSource: nlswBlend ? "NLSW_1D" : "SPECTRAL_STOKES",
      nlswTimeS: this.lastNlswTimeS,
      nlswProgress: this.lastNlswProgress,
      wavemakerStrokeM: this.lastWavemakerStrokeM,
      runupInstM: this.lastRunupInstM,
      qInstLsM: this.lastQInstLsM,
      uToeMps: this.lastUToeMps,
      catchTankFillPct: Math.round(this.cumulativeOvertopFill * 100),
      probes,
    };
  }

  public getSummary(): FlumeDiagnosticSummary | null {
    return this.currentSummary;
  }

  public getDiagnosticPins(
    camera: THREE.Camera,
    viewportW: number,
    viewportH: number,
  ): FlumeDiagnosticPin[] {
    const d = this.currentSummary;
    if (!d || viewportW <= 0 || viewportH <= 0) return [];

    const project = (wx: number, wy: number, wz: number) => {
      this.projScratch.set(wx, wy, wz).project(camera);
      const visible =
        this.projScratch.z >= -1 &&
        this.projScratch.z <= 1 &&
        Math.abs(this.projScratch.x) <= 0.94 &&
        Math.abs(this.projScratch.y) <= 0.9;
      const rawX = (this.projScratch.x * 0.5 + 0.5) * viewportW;
      const rawY = (-this.projScratch.y * 0.5 + 0.5) * viewportH;
      return {
        screenX: Math.max(76, Math.min(viewportW - 76, rawX)),
        screenY: Math.max(78, Math.min(viewportH - 22, rawY)),
        visible,
      };
    };

    // Project clean non-overlapping probe station badges along the gantry rail:
    // When zoomed in (>= 50 px apart), render each probe individually; when tightly clustered
    // (Mansard-Funke array in overview), summarize the cluster cleanly so S2..S4 are never silently hidden!
    const pinWorldY = Math.min(this.gantryY + 0.8, Math.max(7.0, d.hm0M * 1.25));
    const resistiveCandidates = this.probeVisuals
      .filter((pv) => pv.kind === "sonde_resistive")
      .map((pv) => ({
        pv,
        pt: project(pv.xFlumeM, pinWorldY, pv.zFlumeM),
      }))
      .filter((item) => item.pt.visible)
      .sort((a, b) => a.pt.screenX - b.pt.screenX);

    const probePins: FlumeDiagnosticPin[] = [];
    let i = 0;
    while (i < resistiveCandidates.length) {
      const group = [resistiveCandidates[i]];
      let j = i + 1;
      while (
        j < resistiveCandidates.length &&
        Math.abs(resistiveCandidates[j].pt.screenX - group[group.length - 1].pt.screenX) < 50
      ) {
        group.push(resistiveCandidates[j]);
        j += 1;
      }

      const singularSet = new Set(this.currentInput?.singularProbeIds ?? []);
      if (group.length === 1) {
        const { pv, pt } = group[0];
        const isSing = singularSet.has(pv.id);
        probePins.push({
          id: `probe-${pv.id}`,
          title: isSing ? `${pv.id} (Sing.!)` : pv.id,
          value: `X=${pv.xBasinM.toFixed(1)}m`,
          tone: isSing ? "fail" : pv.id === this.currentInput?.selectedProbeId ? "warn" : "info",
          ...pt,
        });
      } else {
        const selId = this.currentInput?.selectedProbeId ?? null;
        const hasSel = group.some((g) => g.pv.id === selId);
        const hasSing = group.some((g) => singularSet.has(g.pv.id));
        const first = group[0];
        const last = group[group.length - 1];
        const midX = (first.pt.screenX + last.pt.screenX) * 0.5;
        const midY = (first.pt.screenY + last.pt.screenY) * 0.5;
        probePins.push({
          id: `probe-group-${first.pv.id}-${last.pv.id}`,
          title: `Rampe ${first.pv.id}–${last.pv.id}${hasSing ? " (Sing.!)" : hasSel && selId ? ` (★ ${selId})` : ""}`,
          value: `X=${first.pv.xBasinM.toFixed(1)}..${last.pv.xBasinM.toFixed(1)}m`,
          tone: hasSing ? "fail" : hasSel ? "warn" : "info",
          screenX: midX,
          screenY: midY,
          visible: true,
        });
      }
      i = j;
    }

    return probePins;
  }

  public dispose(): void {
    this.unsubscribeCad();
    disposeSubtree(this.flumeFrameGroup);
    disposeSubtree(this.structureGroup);
    disposeSubtree(this.probesGroup);
    disposeSubtree(this.diagnosticGroup);
    for (const item of this.disposablePool) {
      item.dispose();
    }
    this.disposablePool.length = 0;
    this.group.removeFromParent();
  }
}
