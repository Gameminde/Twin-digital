import type { SpecCoupeDigueMulticoucheDto, StudyStructureDto } from "@sbg-ops/types";
import type { FlumeDiagnosticSummary } from "../twin3d";
import type { CasePresetId } from "./types.js";

/**
 * Authentic experimental measurements from the LEM Hydra physical scale-model report
 * ("RAPPORT D'ETUDE DE STABILITES _DJEN DJEN - V2.docx", Oct. 2026, Table 4.1 & Table 5.2).
 * Notice `qMesureLsM` is strictly `null` because overtopping was observed qualitatively, never measured by load cell.
 */
export interface LemExperimentalCampaignRef {
  readonly code: string;
  readonly sourceCitation: string;
  readonly provenance: "[F]";
  readonly periodeRetourAns: number;
  readonly niveauZhM: number;
  readonly hsGenM: number;
  readonly hsPiedMesureM: number | null;
  readonly blocsBcrDeplaces: number;
  readonly nodPartiel: number;
  readonly nodCumule: number;
  readonly qMesureLsM: null;
  readonly observationBassin: string;
  readonly verdictExperimental: "CONFORME" | "DEBUT_DOMMAGE" | "RUPTURE_ASSISE";
}

const DJEN_DJEN_CAMPAIGN_REFS: Readonly<Record<string, LemExperimentalCampaignRef>> = {
  "djendjen-A0": {
    code: "Essai A-0 (T=1 an)",
    sourceCitation: "Rapport Essais Bassin LEM Hydra Oct. 2026 · Tab. 4.1 & 5.2",
    provenance: "[F]",
    periodeRetourAns: 1,
    niveauZhM: 0.23,
    hsGenM: 6.0,
    hsPiedMesureM: 6.21,
    blocsBcrDeplaces: 0,
    nodPartiel: 0.0,
    nodCumule: 0.0,
    qMesureLsM: null,
    observationBassin: "Rien à signaler · Assise stable",
    verdictExperimental: "CONFORME",
  },
  "djendjen-A1": {
    code: "Essai A-1 (T=2 ans)",
    sourceCitation: "Rapport Essais Bassin LEM Hydra Oct. 2026 · Tab. 4.1 & 5.2",
    provenance: "[F]",
    periodeRetourAns: 2,
    niveauZhM: 0.25,
    hsGenM: 6.3,
    hsPiedMesureM: 6.5,
    blocsBcrDeplaces: 0,
    nodPartiel: 0.0,
    nodCumule: 0.0,
    qMesureLsM: null,
    observationBassin: " Premiers franchissements observés au musoir · 0 bloc déplacé",
    verdictExperimental: "CONFORME",
  },
  "djendjen-A2": {
    code: "Essai A-2 (T=10 ans)",
    sourceCitation: "Rapport Essais Bassin LEM Hydra Oct. 2026 · Tab. 4.1 & 5.2",
    provenance: "[F]",
    periodeRetourAns: 10,
    niveauZhM: 0.4,
    hsGenM: 7.6,
    hsPiedMesureM: 7.19,
    blocsBcrDeplaces: 3,
    nodPartiel: 0.06,
    nodCumule: 0.06,
    qMesureLsM: null,
    observationBassin: "Glissement prématuré de 3 blocs BCR 8 m³ au musoir",
    verdictExperimental: "DEBUT_DOMMAGE",
  },
  "djendjen-A3": {
    code: "Essai A-3 (T=20 ans)",
    sourceCitation: "Rapport Essais Bassin LEM Hydra Oct. 2026 · Tab. 4.1 & 5.2",
    provenance: "[F]",
    periodeRetourAns: 20,
    niveauZhM: 0.43,
    hsGenM: 8.2,
    hsPiedMesureM: 7.65,
    blocsBcrDeplaces: 0,
    nodPartiel: 0.0,
    nodCumule: 0.06,
    qMesureLsM: null,
    observationBassin: "Franchissements importants · Stabilisation temporaire",
    verdictExperimental: "DEBUT_DOMMAGE",
  },
  "djendjen-A4": {
    code: "Essai A-4 (T=50 ans PM)",
    sourceCitation: "Rapport Essais Bassin LEM Hydra Oct. 2026 · Tab. 4.1 & 5.2",
    provenance: "[F]",
    periodeRetourAns: 50,
    niveauZhM: 0.85,
    hsGenM: 9.0,
    hsPiedMesureM: 9.07,
    blocsBcrDeplaces: 8,
    nodPartiel: 0.16,
    nodCumule: 0.22,
    qMesureLsM: null,
    observationBassin: "Limite de stabilité atteinte · 8 blocs BCR 8 m³ déplacés",
    verdictExperimental: "DEBUT_DOMMAGE",
  },
  "djendjen-A5": {
    code: "Essai A-5 (T=50 ans BM)",
    sourceCitation: "Rapport Essais Bassin LEM Hydra Oct. 2026 · Tab. 4.1 & 5.2",
    provenance: "[F]",
    periodeRetourAns: 50,
    niveauZhM: -0.47,
    hsGenM: 9.0,
    hsPiedMesureM: null,
    blocsBcrDeplaces: 7,
    nodPartiel: 0.14,
    nodCumule: 1.45,
    qMesureLsM: null,
    observationBassin: "Basse mer (−0,47 m ZH) : 7 blocs BCR supplémentaires déplacés",
    verdictExperimental: "RUPTURE_ASSISE",
  },
  "djendjen-A6": {
    code: "Essai A-6 (T=100 ans PM)",
    sourceCitation: "Rapport Essais Bassin LEM Hydra Oct. 2026 · Tab. 4.1 & 5.2",
    provenance: "[F]",
    periodeRetourAns: 100,
    niveauZhM: 0.87,
    hsGenM: 9.6,
    hsPiedMesureM: 9.07,
    blocsBcrDeplaces: 19,
    nodPartiel: 0.38,
    nodCumule: 0.6,
    qMesureLsM: null,
    observationBassin: "Dommage intermédiaire (Nod > 0,5) · 19 blocs BCR 8 m³ extraits",
    verdictExperimental: "RUPTURE_ASSISE",
  },
  "djendjen-A7": {
    code: "Essai A-7 (T=300 ans PM)",
    sourceCitation: "Rapport Essais Bassin LEM Hydra Oct. 2026 · Tab. 4.1 & 5.2",
    provenance: "[F]",
    periodeRetourAns: 300,
    niveauZhM: 0.9,
    hsGenM: 10.5,
    hsPiedMesureM: 10.3,
    blocsBcrDeplaces: 36,
    nodPartiel: 0.71,
    nodCumule: 1.31,
    qMesureLsM: null,
    observationBassin: "Brèche arrière musoir · 36 blocs BCR extraits + départ 1–3 t",
    verdictExperimental: "RUPTURE_ASSISE",
  },
  "djendjen-A8": {
    code: "Essai A-8 (T=300 ans BM)",
    sourceCitation: "Rapport Essais Bassin LEM Hydra Oct. 2026 · Tab. 4.1 & 5.2",
    provenance: "[F]",
    periodeRetourAns: 300,
    niveauZhM: -0.51,
    hsGenM: 10.5,
    hsPiedMesureM: null,
    blocsBcrDeplaces: 28,
    nodPartiel: 0.55,
    nodCumule: 2.0,
    qMesureLsM: null,
    observationBassin: "Basse mer (−0,51 m ZH) : 28 blocs extraits · Nod cumulé = 2,00",
    verdictExperimental: "RUPTURE_ASSISE",
  },
};

export function getLemExperimentalRef(casePresetId: CasePresetId): LemExperimentalCampaignRef | null {
  return casePresetId in DJEN_DJEN_CAMPAIGN_REFS ? DJEN_DJEN_CAMPAIGN_REFS[casePresetId] : null;
}

/**
 * Computes a physically justified structural reinforcement patch so an engineer can test
 * and prove in 1 click how upgrading armor mass, slope, crest freeboard, or caisson width
 * resolves an observed hydraulic failure (`NE TIENT PAS` -> `TIENT`).
 */
function solveReinforcedFreeboardRc(
  hm0M: number,
  qAdmLsM: number,
  gf: number,
  cotAlpha: number,
  currentRcM: number,
): number {
  const safeHm0 = Math.max(0.5, hm0M);
  const qTarget = Math.max(0.15, qAdmLsM * 0.32);
  const qScaleLsM = Math.sqrt(9.80665 * safeHm0 * safeHm0 * safeHm0) * 1000;
  const qStar = Math.max(1e-7, qTarget / Math.max(1, qScaleLsM));

  // EurOtop 2018 Eq. 5.13 (+1 sigma Design ceiling: c_qm_max = 0.1035, c_qe_max = 1.35, exp = 1.3)
  const ratioMax = Math.max(1.05, -Math.log(Math.min(0.95, qStar / 0.1035)));
  const rcNonBreak = (Math.pow(ratioMax, 1 / 1.3) * safeHm0 * gf) / 1.35;

  // EurOtop 2018 Eq. 5.12 (+1 sigma Design breaking branch: c_qm = 0.026, c_qe = 2.5)
  const tanA = 1 / Math.max(1.2, cotAlpha);
  const xiEst = Math.max(1.8, tanA / 0.19);
  const prefBreak = Math.max(0.02, (0.026 / Math.sqrt(tanA)) * xiEst);
  const ratioBreak = Math.max(1.05, -Math.log(Math.min(0.95, qStar / prefBreak)));
  const rcBreak = (Math.pow(ratioBreak, 1 / 1.3) * xiEst * safeHm0 * gf) / 2.5;

  // EurOtop uses min(q_break, q_max), so satisfying the smaller required Rc suffices; add 6% margin
  const rcSolved = Math.min(rcNonBreak, rcBreak) * 1.06;
  return Number(Math.min(22.0, Math.max(currentRcM, rcSolved)).toFixed(2));
}

export function computeReinforcementDesign(
  structure: StudyStructureDto,
  multilayerSpec: SpecCoupeDigueMulticoucheDto,
  diag: FlumeDiagnosticSummary,
): {
  readonly nextStructure: StudyStructureDto;
  readonly nextMultilayer: SpecCoupeDigueMulticoucheDto;
  readonly summaryLabel: string;
} {
  if (structure.kind === "talus_blocs_beton") {
    const targetCot = Math.max(1.75, structure.cot_alpha);
    const cotGain = Math.cbrt(structure.cot_alpha / targetCot);
    const targetDn = Number(Math.max(diag.dnActualM * 1.08, diag.dnRequiredM * cotGain * 1.38).toFixed(2));
    const qGoverning = Math.max(
      diag.qLsM,
      diag.qEurotopLsM !== null ? diag.qEurotopLsM : 0,
      diag.qEurotopDesignLsM !== null ? diag.qEurotopDesignLsM : 0,
    );
    const needHigherCrest = qGoverning > diag.qAdmLsM * 0.65;
    const gfEst = structure.bloc === "tetrapode" ? 0.38 : structure.bloc === "dolos" ? 0.43 : 0.47;
    const targetRc = needHigherCrest
      ? solveReinforcedFreeboardRc(diag.hm0M, diag.qAdmLsM, gfEst, targetCot, diag.rcM)
      : diag.rcM;
    const filterDn = Number(Math.max(0.95, targetDn * 0.45).toFixed(2));
    const toeDn = Number(Math.max(1.35, targetDn * 0.55).toFixed(2));
    const toeWidthBt = Number(Math.max(multilayerSpec.butee_largeur_bt_m, toeDn * 3.6).toFixed(2));
    const toeThickM = Number(Math.min(7.5, Math.max(multilayerSpec.butee_epaisseur_m, toeDn * 2.05)).toFixed(2));

    const nextStructure: StudyStructureDto = {
      ...structure,
      dn_m: targetDn,
      rc_m: targetRc,
      cot_alpha: targetCot,
    };
    const nextMultilayer: SpecCoupeDigueMulticoucheDto = {
      ...multilayerSpec,
      cot_alpha_ext: targetCot,
      revanche_mur_rc_m: targetRc,
      revanche_carapace_ac_m: Number(Math.max(1.5, targetRc - 0.8).toFixed(2)),
      sous_couche_dn50_m: filterDn,
      butee_dn50_m: toeDn,
      butee_largeur_bt_m: toeWidthBt,
      butee_epaisseur_m: toeThickM,
      carapace:
        multilayerSpec.carapace.kind === "bloc_beton"
          ? { ...multilayerSpec.carapace, dn_m: targetDn }
          : multilayerSpec.carapace,
    };
    return {
      nextStructure,
      nextMultilayer,
      summaryLabel: `Dn=${targetDn.toFixed(2)} m · Rc=${targetRc.toFixed(1)} m · Pente ${targetCot.toFixed(2)}:1`,
    };
  }

  if (structure.kind === "talus_enrochement") {
    const targetCot = Math.max(2.2, structure.cot_alpha);
    const targetDn50 = Number(Math.max(diag.dnActualM * 1.08, diag.dnRequiredM * 1.36).toFixed(2));
    const targetRc = solveReinforcedFreeboardRc(diag.hm0M, diag.qAdmLsM, 0.4, targetCot, diag.rcM);
    const filterDn = Number(Math.max(0.65, targetDn50 * 0.45).toFixed(2));
    const toeDn = Number(Math.max(1.15, targetDn50 * 0.62).toFixed(2));
    const toeWidthBt = Number(Math.max(multilayerSpec.butee_largeur_bt_m, toeDn * 3.6).toFixed(2));
    const toeThickM = Number(Math.min(7.0, Math.max(multilayerSpec.butee_epaisseur_m, toeDn * 2.05)).toFixed(2));
    const nextStructure: StudyStructureDto = {
      ...structure,
      dn50_m: targetDn50,
      rc_m: targetRc,
      cot_alpha: targetCot,
    };
    const nextMultilayer: SpecCoupeDigueMulticoucheDto = {
      ...multilayerSpec,
      cot_alpha_ext: targetCot,
      revanche_mur_rc_m: targetRc,
      revanche_carapace_ac_m: Number(Math.max(1.5, targetRc - 0.8).toFixed(2)),
      sous_couche_dn50_m: filterDn,
      butee_dn50_m: toeDn,
      butee_largeur_bt_m: toeWidthBt,
      butee_epaisseur_m: toeThickM,
      carapace:
        multilayerSpec.carapace.kind === "enrochement"
          ? { ...multilayerSpec.carapace, dn50_m: targetDn50 }
          : multilayerSpec.carapace,
    };
    return {
      nextStructure,
      nextMultilayer,
      summaryLabel: `Dn50=${targetDn50.toFixed(2)} m · Rc=${targetRc.toFixed(1)} m`,
    };
  }

  if (structure.kind === "caisson_composite") {
    // Invert EurOtop 2018 vertical-wall overtopping (+1 sigma Design margin: c1=0.062, c2=2.2) so q_dim <= 0.35 * q_adm
    const safeHm0 = Math.max(0.5, diag.hm0M);
    const qTarget = Math.max(0.15, diag.qAdmLsM * 0.32);
    const qScaleLsM = Math.sqrt(9.80665 * safeHm0 * safeHm0 * safeHm0) * 1000;
    const qStar = Math.max(1e-7, qTarget / Math.max(1, qScaleLsM));
    const ratioVert = Math.max(1.1, -Math.log(Math.min(0.95, qStar / 0.062)));
    const hcOvertop = (Math.pow(ratioVert, 1 / 1.3) * safeHm0) / 2.2;
    const targetHc = Number(Math.min(24.0, Math.max(structure.h_c_m, safeHm0 * 1.45, hcOvertop * 1.06)).toFixed(1));

    // Size caisson width B and buoyant weight Weff against Goda horizontal force + uplift on taller wall
    const wallRatio = (targetHc + Math.max(2.0, structure.h_prime_m)) / Math.max(3.0, structure.h_c_m + structure.h_prime_m);
    const targetB = Number(
      Math.max(structure.largeur_b_m * 1.18, diag.dnRequiredM * Math.max(1.05, wallRatio) * 1.48).toFixed(1),
    );
    const targetWeff = Math.round(targetB * (targetHc * 23.5 + structure.h_prime_m * 14.2));
    return {
      nextStructure: {
        ...structure,
        largeur_b_m: targetB,
        h_c_m: targetHc,
        w_eff_kn_par_m: targetWeff,
      },
      nextMultilayer: multilayerSpec,
      summaryLabel: `B=${targetB.toFixed(1)} m · hc=${targetHc.toFixed(1)} m · Weff=${targetWeff} kN/m`,
    };
  }

  if (structure.kind === "conduite_sous_marine") {
    const scour = diag.scourDepthM !== null && diag.scourDepthM > 0 ? diag.scourDepthM : diag.dnRequiredM;
    const targetDiam = Number(Math.max(structure.diametre_m, 1.4).toFixed(2));
    const targetBurial = Number(Math.max(structure.enfouissement_initial_m + 0.5, scour * 1.45).toFixed(2));
    const curD50 =
      typeof structure.d50_sediment_m === "number" && Number.isFinite(structure.d50_sediment_m)
        ? structure.d50_sediment_m
        : 0.035;
    const targetD50 = Math.max(curD50, 0.035); // protection par matelas d'enrochement / gravier 35 mm
    return {
      nextStructure: {
        ...structure,
        diametre_m: targetDiam,
        enfouissement_initial_m: targetBurial,
        d50_sediment_m: targetD50,
      },
      nextMultilayer: multilayerSpec,
      summaryLabel: `Enfouissement e=${targetBurial.toFixed(2)} m · Matelas d50=35 mm`,
    };
  }

  if (structure.kind === "pieu") {
    const targetDiam = Number(
      Math.max(structure.diametre_m * 2.4, diag.dnRequiredM * 2.2, diag.hm0M * 0.26).toFixed(2),
    );
    return {
      nextStructure: {
        ...structure,
        diametre_m: targetDiam,
      },
      nextMultilayer: multilayerSpec,
      summaryLabel: `Pieu renforcé Ø=${targetDiam.toFixed(2)} m`,
    };
  }

  if (structure.kind === "sablette_fond") {
    // Tapis anti-affouillement en enrochements légers / galets + atténuation de réflexion devant ouvrage
    const targetD50 = Number(Math.max(structure.d50_sediment_m * 60, diag.hm0M * 0.032, 0.18).toFixed(3));
    const targetRefl = Number(Math.min(structure.reflexion_r, 0.35).toFixed(2));
    return {
      nextStructure: {
        ...structure,
        d50_sediment_m: targetD50,
        reflexion_r: targetRefl,
      },
      nextMultilayer: multilayerSpec,
      summaryLabel: `Tapis anti-affouillement d50=${(targetD50 * 1000).toFixed(0)} mm · Kr=${targetRefl.toFixed(2)}`,
    };
  }

  return {
    nextStructure: structure,
    nextMultilayer: multilayerSpec,
    summaryLabel: "Paramètres ajustés",
  };
}
