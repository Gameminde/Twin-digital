import { WATER_GRAVITY, solveDispersionWaveNumber } from "../ship3d/water/waveKinematics.js";

export type QuayArchitectureId =
  | "jarlan_perfore"
  | "pieux_talus"
  | "poids_plein"
  | "plage_absorbante";

export type BreakwaterArchitectureId = "talus_multicouche" | "caisson_mixte";

export type BreakwaterArmorKind =
  | "roche_voronoi"
  | "antifer"
  | "accropode"
  | "tetrapode";

export type HarborVesselClassId =
  | "porte_conteneurs_400m"
  | "methanier_295m"
  | "vraquier_225m"
  | "roro_190m";

export type PortVisualLayerId = "realistic" | "agitation_map" | "forces" | "elevation";

export type PortSelectedEntityId =
  | "ocean"
  | "digue_principale"
  | "quai_nord"
  | "quai_est"
  | "fond_darse"
  | "navire";

export type EkinoxPortSourceMode = "twin_hydro" | "sbg_live_or_replay";

export interface PortTwinConfig1_1 {
  readonly siteName: string;
  readonly hm0LargeM: number | null;
  readonly tpS: number | null;
  readonly dirHouleDeg: number;
  readonly niveauZhM: number;
  readonly profondeurBassinM: number;

  readonly digueArchitecture: BreakwaterArchitectureId;
  readonly digueArmorKind: BreakwaterArmorKind;
  readonly digueAngleDeg: number;
  readonly digueLongueurM: number;
  readonly digueRcM: number;
  readonly digueDnM: number;
  readonly digueCotAlpha: number;
  readonly largeurPasseM: number;

  readonly quaiNordArch: QuayArchitectureId;
  readonly quaiNordLongueurM: number;
  readonly quaiNordCoteM: number;
  readonly quaiEstArch: QuayArchitectureId;
  readonly fondDarseArch: QuayArchitectureId;

  readonly navireClasse: HarborVesselClassId;
  readonly amarrageMouPct: number;
  readonly nbAussieres: number;
  readonly ekinoxSourceMode: EkinoxPortSourceMode;

  readonly surgicalCutActive: boolean;
  readonly visualLayer: PortVisualLayerId;
}

export interface PortDigueEval1_1 {
  readonly hm0PiedM: number;
  readonly longueurOndePiedM: number;
  readonly krDigue: number;
  readonly ktTransmission: number;
  readonly qSurverseLsM: number;
  readonly dnRequisM: number;
  readonly utilisationStabilite: number;
  readonly verdict: "TIENT" | "LIMITE" | "RUPTURE";
}

export interface PortQuaiEval1_1 {
  readonly id: "quai_nord" | "quai_est" | "fond_darse";
  readonly label: string;
  readonly architecture: QuayArchitectureId;
  readonly krEffectif: number;
  readonly kdDiffraction: number;
  readonly hsDevantQuaiM: number;
  readonly hsOndeLongueM: number;
  readonly energieAbsorbeePct: number;
  readonly statutCalme: "CALME" | "AGITÉ" | "CRITIQUE";
}

export interface PortNavireEval1_1 {
  readonly classe: HarborVesselClassId;
  readonly loaM: number;
  readonly beamM: number;
  readonly draftM: number;
  readonly tRollPropreS: number;
  readonly hsPosteM: number;
  readonly hsAdmPiancM: number;
  readonly roulisMaxDeg: number;
  readonly tangageMaxDeg: number;
  readonly pilonnementMaxM: number;
  readonly cavalementMaxM: number;
  readonly embardeeMaxM: number;
  readonly lacetMaxDeg: number;
  readonly tensionMaxKn: number;
  readonly tensionMblPct: number;
  readonly compressionDefenseKn: number;
  readonly verdictTenue: "SOUS LES SEUILS" | "VIGILANCE" | "ALERTE RUPTURE";
}

export interface PortAgitationGrid2D {
  readonly nx: number;
  readonly nz: number;
  readonly xMinM: number;
  readonly xMaxM: number;
  readonly zMinM: number;
  readonly zMaxM: number;
  readonly hsM: Float32Array;
}

export interface PortTwinEvaluation1_1 {
  readonly digue: PortDigueEval1_1;
  readonly quaiNord: PortQuaiEval1_1;
  readonly quaiEst: PortQuaiEval1_1;
  readonly fondDarse: PortQuaiEval1_1;
  readonly facteurReverberationBassin: number;
  readonly navire: PortNavireEval1_1;
  readonly grilleAgitation: PortAgitationGrid2D;
  readonly provenance: string;
  readonly fromRustEngine: boolean;
}

export interface PortEvaluateEngineRequest {
  readonly hm0_large_m: number;
  readonly tp_s: number;
  readonly dir_houle_deg: number;
  readonly niveau_zh_m: number;
  readonly profondeur_bassin_m: number;
  readonly digue_architecture: string;
  readonly digue_angle_deg: number;
  readonly digue_longueur_m: number;
  readonly digue_rc_m: number;
  readonly digue_dn_m: number;
  readonly digue_cot_alpha: number;
  readonly digue_kd: number;
  readonly largeur_passe_m: number;
  readonly quai_nord_arch: string;
  readonly quai_nord_longueur_m: number;
  readonly quai_nord_cote_m: number;
  readonly quai_est_arch: string;
  readonly fond_darse_arch: string;
  readonly navire_classe: string;
  readonly amarrage_mou_pct: number;
  readonly nb_aussieres: number;
}

export interface PortEvaluateEngineResponse {
  readonly digue: {
    readonly hm0_pied_m: number;
    readonly longueur_onde_pied_m: number;
    readonly kr_digue: number;
    readonly kt_transmission: number;
    readonly q_surverse_l_s_m: number;
    readonly dn_requis_m: number;
    readonly utilisation_stabilite: number;
    readonly verdict: string;
  };
  readonly quai_nord: {
    readonly id: string;
    readonly label: string;
    readonly architecture: string;
    readonly kr_effectif: number;
    readonly kd_diffraction: number;
    readonly hs_devant_quai_m: number;
    readonly hs_onde_longue_m: number;
    readonly energie_absorbee_pct: number;
    readonly statut_calme: string;
  };
  readonly quai_est: {
    readonly id: string;
    readonly label: string;
    readonly architecture: string;
    readonly kr_effectif: number;
    readonly kd_diffraction: number;
    readonly hs_devant_quai_m: number;
    readonly hs_onde_longue_m: number;
    readonly energie_absorbee_pct: number;
    readonly statut_calme: string;
  };
  readonly fond_darse: {
    readonly id: string;
    readonly label: string;
    readonly architecture: string;
    readonly kr_effectif: number;
    readonly kd_diffraction: number;
    readonly hs_devant_quai_m: number;
    readonly hs_onde_longue_m: number;
    readonly energie_absorbee_pct: number;
    readonly statut_calme: string;
  };
  readonly facteur_reverberation_bassin: number;
  readonly navire: {
    readonly classe: string;
    readonly hs_poste_m: number;
    readonly hs_adm_pianc_m: number;
    readonly roulis_max_deg: number;
    readonly tangage_max_deg: number;
    readonly pilonnement_max_m: number;
    readonly cavalement_max_m: number;
    readonly embardee_max_m: number;
    readonly lacet_max_deg: number;
    readonly tension_max_kn: number;
    readonly tension_mbl_pct: number;
    readonly compression_defense_kn: number;
    readonly verdict_tenue: string;
  };
  readonly grille_agitation: {
    readonly nx: number;
    readonly nz: number;
    readonly x_min_m: number;
    readonly x_max_m: number;
    readonly z_min_m: number;
    readonly z_max_m: number;
    readonly hs_m: readonly number[];
  };
  readonly provenance: {
    readonly niveau: string;
    readonly source: string;
  };
}

export const DEFAULT_PORT_TWIN_CONFIG_1_1: PortTwinConfig1_1 = {
  siteName: "Port de Djen Djen",
  hm0LargeM: 5.8,
  tpS: 11.8,
  dirHouleDeg: 340,
  niveauZhM: 0.45,
  profondeurBassinM: 16.5,

  digueArchitecture: "talus_multicouche",
  digueArmorKind: "accropode",
  digueAngleDeg: 14,
  digueLongueurM: 700,
  digueRcM: 9.5,
  digueDnM: 2.95,
  digueCotAlpha: 2.5,
  largeurPasseM: 185,

  quaiNordArch: "jarlan_perfore",
  quaiNordLongueurM: 520,
  quaiNordCoteM: 4.5,
  quaiEstArch: "pieux_talus",
  fondDarseArch: "plage_absorbante",

  navireClasse: "porte_conteneurs_400m",
  amarrageMouPct: 2.0,
  nbAussieres: 8,
  ekinoxSourceMode: "twin_hydro",

  surgicalCutActive: false,
  visualLayer: "realistic",
};

function clamp(v: number, minV: number, maxV: number): number {
  return Math.max(minV, Math.min(maxV, v));
}

function posMod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

export function kdForArmorKind(kind: BreakwaterArmorKind): number {
  switch (kind) {
    case "roche_voronoi":
      return 3.8;
    case "antifer":
      return 7.0;
    case "tetrapode":
      return 8.5;
    case "accropode":
      return 12.0;
  }
}

export function quayNominalKr(arch: QuayArchitectureId, tpS: number): number {
  const shift = clamp((tpS - 10.5) * 0.012, -0.04, 0.07);
  switch (arch) {
    case "jarlan_perfore":
      return clamp(0.35 + shift, 0.26, 0.46);
    case "pieux_talus":
      return clamp(0.25 + shift * 0.8, 0.18, 0.35);
    case "poids_plein":
      return clamp(0.95 + shift * 0.2, 0.9, 0.98);
    case "plage_absorbante":
      return clamp(0.18 + shift * 0.6, 0.12, 0.26);
  }
}

export function quayLabelFr(arch: QuayArchitectureId): string {
  switch (arch) {
    case "jarlan_perfore":
      return "Quai Perforé « Jarlan »";
    case "pieux_talus":
      return "Quai sur Pieux + Talus";
    case "poids_plein":
      return "Quai Poids Plein";
    case "plage_absorbante":
      return "Talus Absorbant";
  }
}

export function vesselClassSpecs(classe: HarborVesselClassId): {
  readonly labelFr: string;
  readonly loaM: number;
  readonly beamM: number;
  readonly draftM: number;
  readonly displacementT: number;
  readonly gmM: number;
  readonly tRollPropreS: number;
  readonly mblKn: number;
  readonly hsAdmPiancM: number;
} {
  switch (classe) {
    case "porte_conteneurs_400m":
      return {
        labelFr: "Porte-Conteneurs ULCS (400 m)",
        loaM: 400.0,
        beamM: 61.5,
        draftM: 14.5,
        displacementT: 245000,
        gmM: 2.8,
        tRollPropreS: 18.5,
        mblKn: 1450,
        hsAdmPiancM: 0.5,
      };
    case "methanier_295m":
      return {
        labelFr: "Méthanier LNG (295 m)",
        loaM: 295.0,
        beamM: 46.0,
        draftM: 11.8,
        displacementT: 128000,
        gmM: 3.6,
        tRollPropreS: 14.2,
        mblKn: 1350,
        hsAdmPiancM: 0.45,
      };
    case "vraquier_225m":
      return {
        labelFr: "Vraquier Panamax (225 m)",
        loaM: 225.0,
        beamM: 32.2,
        draftM: 12.8,
        displacementT: 76000,
        gmM: 4.1,
        tRollPropreS: 11.8,
        mblKn: 1050,
        hsAdmPiancM: 0.65,
      };
    case "roro_190m":
      return {
        labelFr: "Car-Ferry / Ro-Ro (190 m)",
        loaM: 190.0,
        beamM: 28.0,
        draftM: 7.6,
        displacementT: 32000,
        gmM: 2.4,
        tRollPropreS: 12.6,
        mblKn: 850,
        hsAdmPiancM: 0.4,
      };
  }
}

export function buildPortEngineRequest(cfg: PortTwinConfig1_1): PortEvaluateEngineRequest | null {
  if (cfg.hm0LargeM === null || cfg.tpS === null) return null;
  if (!Number.isFinite(cfg.hm0LargeM) || !Number.isFinite(cfg.tpS)) return null;
  return {
    hm0_large_m: cfg.hm0LargeM,
    tp_s: cfg.tpS,
    dir_houle_deg: cfg.dirHouleDeg,
    niveau_zh_m: cfg.niveauZhM,
    profondeur_bassin_m: cfg.profondeurBassinM,
    digue_architecture: cfg.digueArchitecture,
    digue_angle_deg: cfg.digueAngleDeg,
    digue_longueur_m: cfg.digueLongueurM,
    digue_rc_m: cfg.digueRcM,
    digue_dn_m: cfg.digueDnM,
    digue_cot_alpha: cfg.digueCotAlpha,
    digue_kd: kdForArmorKind(cfg.digueArmorKind),
    largeur_passe_m: cfg.largeurPasseM,
    quai_nord_arch: cfg.quaiNordArch,
    quai_nord_longueur_m: cfg.quaiNordLongueurM,
    quai_nord_cote_m: cfg.quaiNordCoteM,
    quai_est_arch: cfg.quaiEstArch,
    fond_darse_arch: cfg.fondDarseArch,
    navire_classe: cfg.navireClasse,
    amarrage_mou_pct: cfg.amarrageMouPct,
    nb_aussieres: cfg.nbAussieres,
  };
}

/**
 * Evaluates the exact 1:1 unified Port + Quays + Moored Ship physics in TypeScript
 * (matching `lem_physics::port_agitation::evaluer_port_unifie_1_1` 1:1).
 * Returns `null` when required wave inputs (`hm0LargeM` or `tpS`) are absent (`null`).
 */
export function evaluatePortTwinLocal1_1(cfg: PortTwinConfig1_1): PortTwinEvaluation1_1 | null {
  if (cfg.hm0LargeM === null || cfg.tpS === null) return null;
  if (!Number.isFinite(cfg.hm0LargeM) || !Number.isFinite(cfg.tpS) || cfg.tpS <= 0) return null;

  const hm0Large = clamp(cfg.hm0LargeM, 0, 22);
  const tp = clamp(cfg.tpS, 2, 28);
  const dEff = Math.max(4.0, cfg.profondeurBassinM + cfg.niveauZhM);
  const dPied = Math.max(6.0, dEff + 3.5);
  const omega = (2 * Math.PI) / tp;
  const kSolved = solveDispersionWaveNumber(omega, dPied);
  const kPied = typeof kSolved === "number" && kSolved > 0 ? kSolved : (omega * omega) / WATER_GRAVITY;
  const lPied = Math.max(15.0, (2 * Math.PI) / Math.max(1e-4, kPied));

  const kh = kPied * dPied;
  const twoKh = 2.0 * kh;
  const nGroup = 0.5 * (1.0 + twoKh / Math.max(1e-6, Math.sinh(twoKh)));
  const cPied = omega / Math.max(1e-6, kPied);
  const c0 = (WATER_GRAVITY * tp) / (2 * Math.PI);
  const ks = clamp(Math.sqrt((0.5 * c0) / Math.max(0.1, cPied * nGroup)), 0.88, 1.32);

  const normaleDigue = posMod(345 + cfg.digueAngleDeg, 360);
  let deltaInc = posMod(cfg.dirHouleDeg - normaleDigue, 360);
  if (deltaInc > 180) deltaInc -= 360;
  const cosInc = Math.max(0.25, Math.cos((deltaInc * Math.PI) / 180));
  const hm0Pied = Math.min(0.62 * dPied, hm0Large * ks * Math.sqrt(cosInc));

  const rcEff = Math.max(0.4, cfg.digueRcM - cfg.niveauZhM);
  let krDigue = 0.35;
  let gammaF = 0.46;
  let utilStab = 0;
  let dnRequis = 0.1;

  if (cfg.digueArchitecture === "talus_multicouche") {
    const deltaDens = 2450 / 1025 - 1;
    const kd = clamp(kdForArmorKind(cfg.digueArmorKind), 2.0, 18.0);
    const cot = clamp(cfg.digueCotAlpha, 1.3, 4.0);
    dnRequis = hm0Pied > 0.01 ? hm0Pied / (deltaDens * Math.cbrt(kd * cot)) : 0.1;
    utilStab = dnRequis / Math.max(0.25, cfg.digueDnM);
  } else {
    krDigue = 0.85;
    gammaF = 0.92;
    const bCaisson = Math.max(12.0, 14.0 + cfg.digueDnM * 3.0);
    const sfGliss = (bCaisson * 1.38) / (hm0Pied * 2.35 + 0.1);
    utilStab = 1.25 / Math.max(0.15, sfGliss);
    dnRequis = cfg.digueDnM * utilStab;
  }

  const qSurverseLsM =
    hm0Pied > 0.05
      ? 1000 *
        0.09 *
        Math.exp(-2.6 * Math.max(0, rcEff / (hm0Pied * gammaF))) *
        Math.sqrt(WATER_GRAVITY * hm0Pied * hm0Pied * hm0Pied)
      : 0;

  const ktTransmission =
    hm0Pied > 0.1 ? clamp(0.14 * Math.exp((-1.65 * rcEff) / hm0Pied), 0, 0.22) : 0;

  const utilSurverse = Math.pow(qSurverseLsM / 10.0, 0.35);
  const utilDigue = Math.max(utilStab, utilSurverse * 0.82);
  const verdictDigue: PortDigueEval1_1["verdict"] =
    utilDigue <= 0.85 ? "TIENT" : utilDigue <= 1.05 ? "LIMITE" : "RUPTURE";

  const krNord = quayNominalKr(cfg.quaiNordArch, tp);
  const krEst = quayNominalKr(cfg.quaiEstArch, tp);
  const krFond = quayNominalKr(cfg.fondDarseArch, tp);

  const kr2Moyen = 0.45 * krNord * krNord + 0.35 * krEst * krEst + 0.2 * krFond * krFond;
  const passeNorm = clamp(cfg.largeurPasseM / 220.0, 0.45, 1.8);
  const gammaConf = clamp(0.68 / Math.sqrt(passeNorm), 0.38, 0.75);
  const facteurReverb = 1.0 / Math.max(0.22, 1.0 - gammaConf * kr2Moyen);

  const abriLongueur = clamp((cfg.digueLongueurM - 420) / 300, -0.6, 1.4);
  let ecartDir = posMod(cfg.dirHouleDeg - 340, 360);
  if (ecartDir > 180) ecartDir -= 360;
  const abriAngleDeg = 46.0 + cfg.digueAngleDeg * 1.25 + abriLongueur * 15.0 - ecartDir * 0.25;
  const bSurL = clamp(cfg.largeurPasseM / lPied, 0.45, 6.0);

  const calcKdPoste = (angleOmbreDeg: number, distL: number): number => {
    const thetaDeg = clamp(angleOmbreDeg, -25, 90);
    const shadowFactor =
      thetaDeg <= 0
        ? clamp(0.5 - thetaDeg * 0.018, 0.5, 0.95)
        : 0.5 * Math.exp(-thetaDeg / 38.0);
    const radialFactor = Math.sqrt(bSurL / (bSurL + distL * 0.72));
    return clamp(shadowFactor * radialFactor * 1.16, 0.025, 0.96);
  };

  const kdNord = calcKdPoste(abriAngleDeg, 2.6);
  const kdEst = calcKdPoste(abriAngleDeg * 0.54 - 6.0, 2.1);
  const kdFond = calcKdPoste(abriAngleDeg * 0.8 + 5.0, 4.2);

  const hsIncidentBassin = (kd: number): number => {
    const ktBassin = 0.35 * ktTransmission;
    return hm0Pied * Math.hypot(kd, ktBassin);
  };

  const hsDevant = (kd: number, krLocal: number): number => {
    const hIn = hsIncidentBassin(kd);
    const ampReverb = Math.sqrt(
      1.0 + krLocal * krLocal + (facteurReverb - 1.0) * (0.55 + 0.45 * krLocal),
    );
    const clapotisParoi = 1.0 + 0.18 * krLocal * krLocal;
    return hIn * ampReverb * clapotisParoi;
  };

  const hsNord = hsDevant(kdNord, krNord);
  const hsEst = hsDevant(kdEst, krEst);
  const hsFond = hsDevant(kdFond, krFond);

  const hsInNord = hsIncidentBassin(kdNord);
  const hIgBase = 0.22 * Math.pow(Math.max(0, hsInNord), 1.15) * Math.pow(tp / 11.0, 0.75);
  const igAmp = 0.75 + 1.65 * krNord * Math.sqrt(kr2Moyen);
  const hsIgNord = clamp(hIgBase * igAmp, 0.005, 1.6);

  const vSpecs = vesselClassSpecs(cfg.navireClasse);
  const statutQuai = (hs: number, adm: number): PortQuaiEval1_1["statutCalme"] =>
    hs <= adm ? "CALME" : hs <= adm * 1.45 ? "AGITÉ" : "CRITIQUE";

  // omega / omega_0, as in port_agitation::gain_roulis.
  const rFreq = vSpecs.tRollPropreS / tp;
  const zetaRoll = 0.085;
  const raoRoll =
    1.0 / Math.sqrt(Math.pow(1 - rFreq * rFreq, 2) + Math.pow(2 * zetaRoll * rFreq, 2));
  const kBassinSolved = solveDispersionWaveNumber(omega, dEff);
  const kBassin = typeof kBassinSolved === "number" && kBassinSolved > 0 ? kBassinSolved : kPied;
  const penteDeg = (Math.atan(kBassin * hsNord * 0.5) * 180) / Math.PI;
  const facteurClapotis = 0.72 + 0.95 * krNord;
  const roulisMaxDeg = clamp(penteDeg * raoRoll * facteurClapotis * 1.18, 0.05, 16.5);
  const tangageMaxDeg = clamp(penteDeg * 0.42 * 1.45, 0.02, 5.5);
  const pilonnementMaxM = clamp(hsNord * 0.46, 0.01, 3.5);

  const mouFacteur = clamp(0.82 + 0.09 * clamp(cfg.amarrageMouPct, 0.3, 8.0), 0.8, 1.6);
  const cavalementMaxM = clamp((0.36 * hsNord + 1.9 * hsIgNord) * mouFacteur, 0.02, 4.2);
  const embardeeMaxM = clamp(
    (0.3 * hsNord + 1.2 * hsIgNord) * (0.72 + 0.65 * krNord),
    0.02,
    3.2,
  );
  const lacetMaxDeg = clamp(embardeeMaxM * 0.85, 0.02, 4.5);

  const nLignes = clamp(cfg.nbAussieres, 4, 20);
  const pretensionKn = vSpecs.mblKn * (0.14 / (0.6 + 0.2 * clamp(cfg.amarrageMouPct, 0.3, 8.0)));
  const raideurKnM = Math.sqrt(vSpecs.displacementT / 1000) * 44.0;
  const elongM =
    (Math.hypot(cavalementMaxM, embardeeMaxM * 1.15) + ((roulisMaxDeg * Math.PI) / 180) * 5.4) /
    Math.sqrt(nLignes / 8.0);
  const tensionMaxKn = pretensionKn + raideurKnM * elongM;
  const tensionMblPct = (tensionMaxKn / vSpecs.mblKn) * 100.0;
  const compressionDefenseKn = Math.max(
    15.0,
    vSpecs.displacementT * 0.0085 * embardeeMaxM * (1.0 + krNord),
  );

  const verdictTenue: PortNavireEval1_1["verdictTenue"] =
    hsNord <= vSpecs.hsAdmPiancM && roulisMaxDeg <= 2.5 && tensionMblPct <= 50.0
      ? "SOUS LES SEUILS"
      : tensionMblPct <= 72.0 && roulisMaxDeg <= 4.0
        ? "VIGILANCE"
        : "ALERTE RUPTURE";

  const nx = 32;
  const nz = 24;
  const xMinM = -420;
  const xMaxM = 420;
  const zMinM = -320;
  const zMaxM = 320;
  const hsGrid = new Float32Array(nx * nz);
  const xPasse = 155 - cfg.digueAngleDeg * 2.2;
  const zPasse = -85;
  const tanDigue = Math.tan((cfg.digueAngleDeg * Math.PI) / 180) * 0.45;

  for (let iz = 0; iz < nz; iz += 1) {
    const z = zMinM + (iz / (nz - 1)) * (zMaxM - zMinM);
    for (let ix = 0; ix < nx; ix += 1) {
      const x = xMinM + (ix / (nx - 1)) * (xMaxM - xMinM);
      const zDigue = -90 + (x + 120) * tanDigue;
      const dansPasse = Math.abs(x - xPasse) < cfg.largeurPasseM * 0.55;
      let hsPt = hm0Pied;
      if (z < zDigue && !dansPasse) {
        const dist = Math.max(0, zDigue - z);
        hsPt = hm0Pied * (1.0 + 0.25 * krDigue * Math.exp(-dist / 140));
      } else if (z < zDigue + 18 && dansPasse) {
        hsPt = hm0Pied * 0.88;
      } else {
        const dxP = x - xPasse;
        const dzP = Math.max(8, z - zPasse);
        const rM = Math.hypot(dxP, dzP);
        const thetaOmbre =
          (Math.atan2(-dxP, dzP) * 180) / Math.PI +
          cfg.digueAngleDeg * 0.85 +
          abriLongueur * 10.0;
        const kdPt = calcKdPoste(thetaOmbre, rM / lPied);
        const proxNord = Math.exp(-Math.abs(z - 165) / 75);
        const proxEst = Math.exp(-Math.abs(x - 265) / 75);
        const krVois = clamp(proxNord * krNord + proxEst * krEst, 0, 0.98);
        hsPt = hsDevant(kdPt, krVois);
      }
      hsGrid[iz * nx + ix] = hsPt;
    }
  }

  return {
    digue: {
      hm0PiedM: hm0Pied,
      longueurOndePiedM: lPied,
      krDigue,
      ktTransmission,
      qSurverseLsM,
      dnRequisM: dnRequis,
      utilisationStabilite: utilDigue,
      verdict: verdictDigue,
    },
    quaiNord: {
      id: "quai_nord",
      label: "Quai Nord · Poste Navire P1",
      architecture: cfg.quaiNordArch,
      krEffectif: krNord,
      kdDiffraction: kdNord,
      hsDevantQuaiM: hsNord,
      hsOndeLongueM: hsIgNord,
      energieAbsorbeePct: (1 - krNord * krNord) * 100,
      statutCalme: statutQuai(hsNord, vSpecs.hsAdmPiancM),
    },
    quaiEst: {
      id: "quai_est",
      label: "Quai Est · Darse Secondaire P2",
      architecture: cfg.quaiEstArch,
      krEffectif: krEst,
      kdDiffraction: kdEst,
      hsDevantQuaiM: hsEst,
      hsOndeLongueM: hsIgNord * 0.92,
      energieAbsorbeePct: (1 - krEst * krEst) * 100,
      statutCalme: statutQuai(hsEst, 0.6),
    },
    fondDarse: {
      id: "fond_darse",
      label: "Fond de Bassin · Amortisseur",
      architecture: cfg.fondDarseArch,
      krEffectif: krFond,
      kdDiffraction: kdFond,
      hsDevantQuaiM: hsFond,
      hsOndeLongueM: hsIgNord * 0.8,
      energieAbsorbeePct: (1 - krFond * krFond) * 100,
      statutCalme: statutQuai(hsFond, 0.65),
    },
    facteurReverberationBassin: facteurReverb,
    navire: {
      classe: cfg.navireClasse,
      loaM: vSpecs.loaM,
      beamM: vSpecs.beamM,
      draftM: vSpecs.draftM,
      tRollPropreS: vSpecs.tRollPropreS,
      hsPosteM: hsNord,
      hsAdmPiancM: vSpecs.hsAdmPiancM,
      roulisMaxDeg,
      tangageMaxDeg,
      pilonnementMaxM,
      cavalementMaxM,
      embardeeMaxM,
      lacetMaxDeg,
      tensionMaxKn,
      tensionMblPct,
      compressionDefenseKn,
      verdictTenue,
    },
    grilleAgitation: {
      nx,
      nz,
      xMinM,
      xMaxM,
      zMinM,
      zMaxM,
      hsM: hsGrid,
    },
    provenance:
      "[L] Goda (2010) Random Seas ch. 3.4 + Jarlan (1961) + EurOtop (2018) + PIANC WG 115 / OCIMF MEG4",
    fromRustEngine: false,
  };
}

export function mapPortEngineResponseToLocal(
  dto: PortEvaluateEngineResponse,
  cfg: PortTwinConfig1_1,
): PortTwinEvaluation1_1 {
  const vSpecs = vesselClassSpecs(cfg.navireClasse);
  const parseDigueVerdict = (v: string): PortDigueEval1_1["verdict"] =>
    v === "TIENT" ? "TIENT" : v === "LIMITE" ? "LIMITE" : "RUPTURE";
  const parseQuaiStatut = (v: string): PortQuaiEval1_1["statutCalme"] =>
    v === "CALME" ? "CALME" : v === "AGITÉ" ? "AGITÉ" : "CRITIQUE";
  const parseNavireVerdict = (v: string): PortNavireEval1_1["verdictTenue"] =>
    v === "SOUS LES SEUILS" || v === "TENUE CERTIFIÉE"
      ? "SOUS LES SEUILS"
      : v === "VIGILANCE" ? "VIGILANCE" : "ALERTE RUPTURE";

  return {
    digue: {
      hm0PiedM: dto.digue.hm0_pied_m,
      longueurOndePiedM: dto.digue.longueur_onde_pied_m,
      krDigue: dto.digue.kr_digue,
      ktTransmission: dto.digue.kt_transmission,
      qSurverseLsM: dto.digue.q_surverse_l_s_m,
      dnRequisM: dto.digue.dn_requis_m,
      utilisationStabilite: dto.digue.utilisation_stabilite,
      verdict: parseDigueVerdict(dto.digue.verdict),
    },
    quaiNord: {
      id: "quai_nord",
      label: dto.quai_nord.label,
      architecture: cfg.quaiNordArch,
      krEffectif: dto.quai_nord.kr_effectif,
      kdDiffraction: dto.quai_nord.kd_diffraction,
      hsDevantQuaiM: dto.quai_nord.hs_devant_quai_m,
      hsOndeLongueM: dto.quai_nord.hs_onde_longue_m,
      energieAbsorbeePct: dto.quai_nord.energie_absorbee_pct,
      statutCalme: parseQuaiStatut(dto.quai_nord.statut_calme),
    },
    quaiEst: {
      id: "quai_est",
      label: dto.quai_est.label,
      architecture: cfg.quaiEstArch,
      krEffectif: dto.quai_est.kr_effectif,
      kdDiffraction: dto.quai_est.kd_diffraction,
      hsDevantQuaiM: dto.quai_est.hs_devant_quai_m,
      hsOndeLongueM: dto.quai_est.hs_onde_longue_m,
      energieAbsorbeePct: dto.quai_est.energie_absorbee_pct,
      statutCalme: parseQuaiStatut(dto.quai_est.statut_calme),
    },
    fondDarse: {
      id: "fond_darse",
      label: dto.fond_darse.label,
      architecture: cfg.fondDarseArch,
      krEffectif: dto.fond_darse.kr_effectif,
      kdDiffraction: dto.fond_darse.kd_diffraction,
      hsDevantQuaiM: dto.fond_darse.hs_devant_quai_m,
      hsOndeLongueM: dto.fond_darse.hs_onde_longue_m,
      energieAbsorbeePct: dto.fond_darse.energie_absorbee_pct,
      statutCalme: parseQuaiStatut(dto.fond_darse.statut_calme),
    },
    facteurReverberationBassin: dto.facteur_reverberation_bassin,
    navire: {
      classe: cfg.navireClasse,
      loaM: vSpecs.loaM,
      beamM: vSpecs.beamM,
      draftM: vSpecs.draftM,
      tRollPropreS: vSpecs.tRollPropreS,
      hsPosteM: dto.navire.hs_poste_m,
      hsAdmPiancM: dto.navire.hs_adm_pianc_m,
      roulisMaxDeg: dto.navire.roulis_max_deg,
      tangageMaxDeg: dto.navire.tangage_max_deg,
      pilonnementMaxM: dto.navire.pilonnement_max_m,
      cavalementMaxM: dto.navire.cavalement_max_m,
      embardeeMaxM: dto.navire.embardee_max_m,
      lacetMaxDeg: dto.navire.lacet_max_deg,
      tensionMaxKn: dto.navire.tension_max_kn,
      tensionMblPct: dto.navire.tension_mbl_pct,
      compressionDefenseKn: dto.navire.compression_defense_kn,
      verdictTenue: parseNavireVerdict(dto.navire.verdict_tenue),
    },
    grilleAgitation: {
      nx: dto.grille_agitation.nx,
      nz: dto.grille_agitation.nz,
      xMinM: dto.grille_agitation.x_min_m,
      xMaxM: dto.grille_agitation.x_max_m,
      zMinM: dto.grille_agitation.z_min_m,
      zMaxM: dto.grille_agitation.z_max_m,
      hsM: Float32Array.from(dto.grille_agitation.hs_m),
    },
    provenance: dto.provenance.source,
    fromRustEngine: true,
  };
}

/**
 * Generates a deterministic 120-point time-series window `[0..60 s]` tailored to the
 * currently selected 3D object so the on-demand `Courbes ▴` drawer shows ONLY what is relevant.
 */
export interface ContextualCurveSeries {
  readonly title: string;
  readonly unit: string;
  readonly primaryLabel: string;
  readonly secondaryLabel: string;
  readonly limitLabel: string | null;
  readonly limitValue: number | null;
  readonly timesS: readonly number[];
  readonly primaryValues: readonly number[];
  readonly secondaryValues: readonly number[];
}

export function buildContextualObjectCurve(
  selectedEntity: PortSelectedEntityId,
  cfg: PortTwinConfig1_1,
  evalRes: PortTwinEvaluation1_1 | null,
): ContextualCurveSeries | null {
  if (!evalRes || cfg.tpS === null || !Number.isFinite(cfg.tpS)) return null;
  const n = 120;
  const dt = 0.5;
  const tp = Math.max(3, cfg.tpS);
  const w1 = (2 * Math.PI) / tp;
  const w2 = w1 * 1.27;
  const wIg = (2 * Math.PI) / Math.max(42, tp * 4.5);

  const timesS: number[] = [];
  const primaryValues: number[] = [];
  const secondaryValues: number[] = [];

  for (let i = 0; i < n; i += 1) {
    const t = i * dt;
    timesS.push(t);
    const waveGroupEnv = 0.68 + 0.32 * Math.sin(wIg * t + 0.4);
    const carrier = 0.66 * Math.sin(w1 * t) + 0.34 * Math.sin(w2 * t + 1.15);

    if (selectedEntity === "ocean" || selectedEntity === "digue_principale") {
      const etaLarge = evalRes.digue.hm0PiedM * 0.5 * waveGroupEnv * carrier;
      const runup = Math.max(0, etaLarge * 1.75 + 0.45 * evalRes.digue.hm0PiedM * waveGroupEnv);
      primaryValues.push(runup);
      secondaryValues.push(etaLarge);
    } else if (
      selectedEntity === "quai_nord" ||
      selectedEntity === "quai_est" ||
      selectedEntity === "fond_darse"
    ) {
      const qEval =
        selectedEntity === "quai_est"
          ? evalRes.quaiEst
          : selectedEntity === "fond_darse"
            ? evalRes.fondDarse
            : evalRes.quaiNord;
      const etaQuaiActuel =
        qEval.hsDevantQuaiM * 0.5 * waveGroupEnv * carrier +
        qEval.hsOndeLongueM * 0.5 * Math.sin(wIg * t);
      // Compare directly with what a Solid Reflective Quay (Kr=0.95) would suffer at the exact same berth
      const pleinRatio = Math.sqrt((1 + 0.95 * 0.95) / (1 + qEval.krEffectif * qEval.krEffectif)) * 1.28;
      primaryValues.push(etaQuaiActuel);
      secondaryValues.push(etaQuaiActuel * pleinRatio);
    } else {
      // This model uses a synthetic time base, never the SBG acquisition clock.
      const wRoll = (2 * Math.PI) / evalRes.navire.tRollPropreS;
      const predRoll =
        evalRes.navire.roulisMaxDeg *
        (0.72 * Math.sin(wRoll * t + 0.3) * waveGroupEnv + 0.28 * Math.sin(w1 * t));
      primaryValues.push(predRoll);
      const tensionPct =
        evalRes.navire.tensionMblPct *
        (0.54 + 0.46 * Math.abs(Math.sin(wIg * t * 0.8 + 0.2) * 0.65 + Math.sin(wRoll * t) * 0.35));
      secondaryValues.push(tensionPct);
    }
  }

  if (selectedEntity === "ocean" || selectedEntity === "digue_principale") {
    return {
      title: "Run-Up & Houle au Pied de la Digue Principale (1:1)",
      unit: "m",
      primaryLabel: "Run-up Ru(t) sur carapace (m)",
      secondaryLabel: "Élévation η_pied(t) (m)",
      limitLabel: `Crête Digue Rc = ${cfg.digueRcM.toFixed(1)} m`,
      limitValue: cfg.digueRcM,
      timesS,
      primaryValues,
      secondaryValues,
    };
  }

  if (
    selectedEntity === "quai_nord" ||
    selectedEntity === "quai_est" ||
    selectedEntity === "fond_darse"
  ) {
    const qEval =
      selectedEntity === "quai_est"
        ? evalRes.quaiEst
        : selectedEntity === "fond_darse"
          ? evalRes.fondDarse
          : evalRes.quaiNord;
    return {
      title: `Agitation Locale au ${qEval.label} (${quayLabelFr(qEval.architecture)}, Kr = ${qEval.krEffectif.toFixed(2)})`,
      unit: "m",
      primaryLabel: `η(t) ${quayLabelFr(qEval.architecture)} (m)`,
      secondaryLabel: "Référence Quai Plein Kr=0,95 (m)",
      limitLabel: `Seuil PIANC = ±${(evalRes.navire.hsAdmPiancM * 0.5).toFixed(2)} m`,
      limitValue: evalRes.navire.hsAdmPiancM * 0.5,
      timesS,
      primaryValues,
      secondaryValues,
    };
  }

  return {
    title: "Navire amarré et tension simulée des aussières",
    unit: "° / %",
    primaryLabel: "Roulis simulé (°)",
    secondaryLabel: "Tension Aussières (% MBL × 0,1)",
    limitLabel: "Seuil PIANC Roulis 2,5°",
    limitValue: 2.5,
    timesS,
    primaryValues,
    secondaryValues: secondaryValues.map((v) => v * 0.1),
  };
}
