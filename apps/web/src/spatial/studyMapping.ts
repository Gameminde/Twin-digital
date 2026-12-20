import type {
  CopernicusSiteV2Dto,
  DjenDjenEssaiDto,
  IngestFormat,
  ProbeCheckRequest,
  SpecCoupeDigueMulticoucheDto,
  StudyEvaluateResponse,
  StudyStructureDto,
} from "@sbg-ops/types";
import type { LemEngineClient } from "../lib/lemEngineClient.js";
import {
  DEFAULT_BASIN_CONFIG,
  DEFAULT_COPERNICUS_V2_SITES,
  DEFAULT_DJEN_DJEN_ESSAIS,
  DEFAULT_PROBES,
  DEFAULT_SEA_STATE_V2,
  DEFAULT_STRUCTURE_PARAMS,
  DEFAULT_STUDY_CONFIG,
  buildDefaultStructureV2,
  buildStudyEvaluateRequest,
  prototypeToModelLength,
  prototypeToModelTime,
  resolveBasinPresetConfig,
  resolveCopernicusV2SiteDefaults,
  toBasinEnclosureRequestDto,
} from "../twin/twinCatalog.js";
import type {
  TwinBasinConfig,
  TwinProbePosition,
  TwinStructureParams,
  TwinStudyConfig,
  TwinWaveParams,
} from "../twin/twinTypes.js";
import type { WaveProbeConfig } from "../twin3d";
import type {
  CasePresetDefaults,
  CasePresetId,
  ImportedFilePayload,
  Spatial3DStructureSpec,
  SpatialValidationResult,
} from "./types.js";

/**
 * Maps any of the 9 domain `StudyStructureDto` variants into one of the 4 parametric
 * 3D basin structures supported by `TestStructureBuilder` without hardcoding scale.
 */
export function mapStudyStructureTo3D(
  structure: StudyStructureDto,
  basin: TwinBasinConfig,
  multilayerSpec?: SpecCoupeDigueMulticoucheDto,
  diagnosticMode?: "heatmap" | "realistic",
  utilization?: number,
): Spatial3DStructureSpec {
  const scale = Number.isFinite(basin.scaleDenominator) && basin.scaleDenominator > 0 ? basin.scaleDenominator : 60;
  const diagExtras =
    diagnosticMode !== undefined
      ? {
          diagnosticMode,
          ...(typeof utilization === "number" && Number.isFinite(utilization) ? { utilization } : {}),
        }
      : {};
  const hasMusoir =
    basin.widthM > 3.0 &&
    (basin.enclosureId === "LemN01Musoir" ||
      basin.enclosureId === "LemBassin3D26x19" ||
      basin.enclosureId === "LemBassin3D34x19" ||
      basin.enclosureId === "CustomBasin");

  const multilayerExtras = multilayerSpec
    ? {
        cotAlphaInt: multilayerSpec.cot_alpha_int,
        armorLayers: multilayerSpec.nb_couches_carapace,
        toeWidthM: prototypeToModelLength(multilayerSpec.butee_largeur_bt_m, scale),
        toeHeightM: prototypeToModelLength(multilayerSpec.butee_epaisseur_m, scale),
        crestWidthM: prototypeToModelLength(multilayerSpec.largeur_crete_gc_m, scale),
        crownWallWidthM: prototypeToModelLength(multilayerSpec.largeur_mur_m, scale),
      }
    : {};

  switch (structure.kind) {
    case "talus_enrochement": {
      const cotAlpha = Number.isFinite(structure.cot_alpha) && structure.cot_alpha > 0 ? structure.cot_alpha : 2.0;
      const hasRc = typeof structure.rc_m === "number" && Number.isFinite(structure.rc_m);
      const hasDn = typeof structure.dn50_m === "number" && Number.isFinite(structure.dn50_m) && structure.dn50_m > 0;
      return {
        kind: "talus_musoir",
        armorFamily: "enrochement",
        armorBlockType: "enrochement",
        cotAlpha,
        ...multilayerExtras,
        ...diagExtras,
        ...(hasRc
          ? { crestFreeboardM: Math.max(0.06, prototypeToModelLength(Math.max(1.0, structure.rc_m!), scale)) }
          : {}),
        ...(hasDn
          ? { dn50ModelM: Math.max(0.014, prototypeToModelLength(Math.max(0.4, structure.dn50_m!), scale)) }
          : {}),
        hasMusoir,
      };
    }
    case "talus_blocs_beton": {
      const cotAlpha = Number.isFinite(structure.cot_alpha) && structure.cot_alpha > 0 ? structure.cot_alpha : 1.5;
      const hasRc = typeof structure.rc_m === "number" && Number.isFinite(structure.rc_m);
      const hasDn = typeof structure.dn_m === "number" && Number.isFinite(structure.dn_m) && structure.dn_m > 0;
      return {
        kind: "talus_musoir",
        armorFamily: structure.bloc === "antifer" ? "antifer" : "cubes",
        armorBlockType: structure.bloc,
        cotAlpha,
        ...multilayerExtras,
        ...diagExtras,
        ...(hasRc
          ? { crestFreeboardM: Math.max(0.06, prototypeToModelLength(Math.max(1.0, structure.rc_m!), scale)) }
          : {}),
        ...(hasDn
          ? { dn50ModelM: Math.max(0.016, prototypeToModelLength(Math.max(0.5, structure.dn_m!), scale)) }
          : {}),
        hasMusoir,
      };
    }
    case "caisson_composite": {
      const hcProto = Number.isFinite(structure.h_c_m) && structure.h_c_m > 0 ? structure.h_c_m : 6.0;
      const bProto = Number.isFinite(structure.largeur_b_m) && structure.largeur_b_m > 0 ? structure.largeur_b_m : 14.0;
      const bmProto =
        Number.isFinite(structure.largeur_berme_bm_m) && structure.largeur_berme_bm_m > 0
          ? structure.largeur_berme_bm_m
          : 5.0;
      const bermHProto =
        Number.isFinite(structure.d_berme_m) && Number.isFinite(structure.h_prime_m) && structure.h_prime_m > structure.d_berme_m
          ? Math.max(1.0, structure.h_prime_m - structure.d_berme_m + 1.5)
          : 3.0;
      return {
        kind: "caisson",
        ...diagExtras,
        crestFreeboardM: Math.max(0.06, prototypeToModelLength(hcProto, scale)),
        caissonWidthM: Math.max(0.32, prototypeToModelLength(bProto, scale)),
        caissonBermWidthM: Math.max(0.18, prototypeToModelLength(bmProto, scale)),
        caissonBermHeightM: Math.max(0.12, prototypeToModelLength(bermHProto, scale)),
        structureAngleDeg: 0,
      };
    }
    case "pieu": {
      const diaProto = Number.isFinite(structure.diametre_m) && structure.diametre_m > 0 ? structure.diametre_m : 2.5;
      return {
        kind: "pieu",
        ...diagExtras,
        pileDiameterM: Math.max(0.03, prototypeToModelLength(diaProto, scale)),
        pileShape: structure.forme,
        crestFreeboardM: Math.max(0.12, basin.waterDepthModeleM * 0.42),
      };
    }
    case "conduite_sous_marine": {
      const diaProto = Number.isFinite(structure.diametre_m) && structure.diametre_m > 0 ? structure.diametre_m : 1.2;
      const burialProto = Number.isFinite(structure.enfouissement_initial_m)
        ? Math.max(0, structure.enfouissement_initial_m)
        : 0.1;
      return {
        kind: "conduite_sous_marine",
        ...diagExtras,
        pileDiameterM: Math.max(0.05, prototypeToModelLength(diaProto, scale)),
        burialModelM: prototypeToModelLength(burialProto, scale),
        crestFreeboardM: Math.max(0.06, basin.waterDepthModeleM * 0.12),
      };
    }
    case "barrage_deversoir": {
      const hasP =
        typeof structure.hauteur_crete_p_m === "number" &&
        Number.isFinite(structure.hauteur_crete_p_m) &&
        structure.hauteur_crete_p_m > 0;
      return {
        kind: "barrage",
        ...diagExtras,
        ...(hasP
          ? {
              crestFreeboardM: Math.max(
                0.08,
                prototypeToModelLength(Math.max(1.5, structure.hauteur_crete_p_m!), scale) * 0.45,
              ),
            }
          : {}),
      };
    }
    case "sablette_fond":
      return {
        kind: "sablette_fond",
        ...diagExtras,
      };
    case "port_agitation":
    case "navire_tenue6_dof":
      return {
        kind: "caisson",
        ...diagExtras,
        crestFreeboardM: Math.max(0.08, basin.waterDepthModeleM * 0.18),
      };
  }
}

/** Converts `TwinProbePosition[]` into `WaveProbeConfig[]` for `WaveProbeArray3D`. */
export function mapTwinProbesTo3D(probes: readonly TwinProbePosition[]): WaveProbeConfig[] {
  return probes.map((probe) => {
    switch (probe.typeCapteur.kind) {
      case "capteur_pression_wall":
        return {
          id: probe.id,
          label: probe.label,
          sensorType: "CapteurPressionWall",
          xBasinM: probe.xBasinM,
          zBasinM: 0,
          zElevationM: probe.typeCapteur.z_m,
        };
      case "bac_franchissement":
        return {
          id: probe.id,
          label: probe.label,
          sensorType: "BacFranchissement",
          xBasinM: probe.xBasinM,
          zBasinM: probe.zBasinM,
          widthM: probe.typeCapteur.largeur_m,
        };
      case "sonde_resistive":
      default:
        return {
          id: probe.id,
          label: probe.label,
          sensorType: "SondeResistive",
          xBasinM: probe.xBasinM,
          zBasinM: probe.zBasinM,
        };
    }
  });
}

/** Derives `TwinStructureParams` and `TwinWaveParams` from V2 state for local Froude guardrails. Returns `null` when required prototype inputs are missing. */
export function toGuardrailInputs(
  study: TwinStudyConfig,
): { wave: TwinWaveParams; structure: TwinStructureParams } | null {
  const { seaState, structure } = study;
  if (
    seaState.hm0ProtoM === null ||
    !Number.isFinite(seaState.hm0ProtoM) ||
    !(seaState.hm0ProtoM > 0) ||
    seaState.tpProtoS === null ||
    !Number.isFinite(seaState.tpProtoS) ||
    !(seaState.tpProtoS > 0) ||
    study.qAdmissibleLsM === null ||
    !Number.isFinite(study.qAdmissibleLsM) ||
    !(study.qAdmissibleLsM > 0)
  ) {
    return null;
  }

  let dnProto: number;
  let cotAlpha: number;
  let revanche: number;

  if (structure.kind === "talus_enrochement") {
    if (
      structure.dn50_m === null ||
      structure.dn50_m === undefined ||
      !Number.isFinite(structure.dn50_m) ||
      !(structure.dn50_m > 0) ||
      structure.rc_m === null ||
      structure.rc_m === undefined ||
      !Number.isFinite(structure.rc_m) ||
      structure.rc_m < 0
    ) {
      return null;
    }
    dnProto = structure.dn50_m;
    cotAlpha = structure.cot_alpha;
    revanche = structure.rc_m;
  } else if (structure.kind === "talus_blocs_beton") {
    if (
      structure.dn_m === null ||
      structure.dn_m === undefined ||
      !Number.isFinite(structure.dn_m) ||
      !(structure.dn_m > 0) ||
      structure.rc_m === null ||
      structure.rc_m === undefined ||
      !Number.isFinite(structure.rc_m) ||
      structure.rc_m < 0
    ) {
      return null;
    }
    dnProto = structure.dn_m;
    cotAlpha = structure.cot_alpha;
    revanche = structure.rc_m;
  } else {
    return null;
  }

  const wave: TwinWaveParams = {
    hsProtoM: seaState.hm0ProtoM,
    tpProtoS: seaState.tpProtoS,
    gamma: seaState.gamma,
    incidenceDeg: seaState.betaDeg,
    niveauZhM: seaState.niveauZhM,
    parois: seaState.parois,
    kr: seaState.kr,
    ...(seaState.tmMinus10ProtoS !== null ? { tmMinus10ProtoS: seaState.tmMinus10ProtoS } : {}),
    ...(seaState.tmProtoS !== null ? { tmProtoS: seaState.tmProtoS } : {}),
  };

  return {
    wave,
    structure: {
      ...DEFAULT_STRUCTURE_PARAMS,
      cotAlpha,
      revancheProtoM: revanche,
      dn50ProtoM: dnProto,
      cubeProtoM: dnProto,
      safetyLevel: study.safetyLevel,
      qAdmissibleLsM: study.qAdmissibleLsM,
    },
  };
}

/** Client-side AG-03 / AG-04 validation gate mirroring Rust `lem-engine` constraints. */
export function validateStudyClient(
  study: TwinStudyConfig,
  basin: TwinBasinConfig,
  probes: readonly TwinProbePosition[],
): SpatialValidationResult {
  const errors: Record<string, string> = {};
  const globalErrors: string[] = [];

  if (!(basin.scaleDenominator > 0 && Number.isFinite(basin.scaleDenominator))) {
    errors.scaleDenominator = "L'échelle 1:E doit être strictement positive.";
  }
  if (!(basin.widthM > 0 && Number.isFinite(basin.widthM))) {
    errors.basinWidthM = "La largeur du bassin doit être > 0 m.";
  }
  if (!Number.isFinite(study.seaState.niveauZhM)) {
    errors.niveauZhM = "Le niveau statique (+ZH) doit être un nombre fini.";
  }
  if (!(basin.waterDepthModeleM > 0 && Number.isFinite(basin.waterDepthModeleM))) {
    errors.waterDepthModeleM = "La profondeur modèle d doit être > 0 m (AG-03).";
  } else if (
    Number.isFinite(study.seaState.niveauZhM) &&
    basin.scaleDenominator > 0 &&
    Number.isFinite(basin.scaleDenominator) &&
    basin.waterDepthModeleM + prototypeToModelLength(study.seaState.niveauZhM, basin.scaleDenominator) <= 0
  ) {
    errors.waterDepthModeleM = "Profondeur effective ≤ 0 avec +ZH appliqué.";
  }

  if (basin.directional === false && study.seaState.betaDeg !== 0) {
    errors.betaDeg = "Le canal 2D impose β = 0° (houle frontale uniquement).";
  } else {
    const maxObl =
      typeof basin.maxObliquityDeg === "number" && Number.isFinite(basin.maxObliquityDeg)
        ? basin.maxObliquityDeg
        : 45;
    if (!Number.isFinite(study.seaState.betaDeg) || Math.abs(study.seaState.betaDeg) > maxObl) {
      errors.betaDeg = `Angle oblique |β| limité à ${maxObl}° pour cette enceinte.`;
    }
  }

  if (
    study.seaState.hm0ProtoM === null ||
    !Number.isFinite(study.seaState.hm0ProtoM) ||
    !(study.seaState.hm0ProtoM > 0)
  ) {
    errors.hm0ProtoM = "Hm0 doit être renseigné et > 0 m.";
  }
  if (
    study.seaState.tpProtoS === null ||
    !Number.isFinite(study.seaState.tpProtoS) ||
    !(study.seaState.tpProtoS > 0)
  ) {
    errors.tpProtoS = "Tp doit être renseigné et > 0 s (aucune valeur fabriquée).";
  }

  if (
    study.seaState.hPiedProtoM !== null &&
    (!Number.isFinite(study.seaState.hPiedProtoM) || !(study.seaState.hPiedProtoM > 0))
  ) {
    errors.hPiedProtoM = "La profondeur au pied h_pied doit être strictement positive (> 0 m).";
  }
  if (study.seaState.estAuLarge && study.seaState.hLargeProtoM !== null) {
    if (!Number.isFinite(study.seaState.hLargeProtoM) || !(study.seaState.hLargeProtoM > 0)) {
      errors.hLargeProtoM = "La profondeur au large h_large doit être strictement positive (> 0 m).";
    } else if (
      study.seaState.hPiedProtoM !== null &&
      study.seaState.hPiedProtoM > 0 &&
      study.seaState.hLargeProtoM < study.seaState.hPiedProtoM
    ) {
      errors.hLargeProtoM = "h_large doit être ≥ h_pied pour le transfert bathymétrique.";
    }
  }

  const resistiveCount = probes.filter((p) => p.typeCapteur.kind === "sonde_resistive").length;
  if (resistiveCount < 3) {
    errors.probes = "Au moins 3 sondes résistives sont requises (AG-03).";
  }

  for (const msg of Object.values(errors)) {
    globalErrors.push(msg);
  }

  return {
    valid: globalErrors.length === 0,
    errors,
    globalErrors,
  };
}

export function buildCasePresetDefaults(
  presetId: CasePresetId,
  djenDjenEssais: readonly DjenDjenEssaiDto[] = DEFAULT_DJEN_DJEN_ESSAIS,
  copernicusSites: readonly CopernicusSiteV2Dto[] = DEFAULT_COPERNICUS_V2_SITES,
  currentStudy?: TwinStudyConfig,
  currentBasin?: TwinBasinConfig,
  currentProbes?: readonly TwinProbePosition[],
): CasePresetDefaults {
  if (presetId.startsWith("djendjen-")) {
    const rawSuffix = presetId.replace("djendjen-", "");
    const normalizedCode = /^A\d+$/.test(rawSuffix) ? `A-${rawSuffix.slice(1)}` : rawSuffix;
    const essai =
      djenDjenEssais.find((e) => e.code === normalizedCode || e.code === rawSuffix) ??
      DEFAULT_DJEN_DJEN_ESSAIS.find((e) => e.code === normalizedCode || e.code === rawSuffix) ??
      DEFAULT_DJEN_DJEN_ESSAIS.find((e) => e.code === "A-6")!;
    const isA6 = essai.code === "A-6";
    const tm10Est = Number((essai.tp_s / 1.1).toFixed(2));
    const tmEst = Number((essai.tp_s / 1.28).toFixed(2));
    return {
      djenDjenEssai: essai,
      basin: { ...DEFAULT_BASIN_CONFIG },
      probes: DEFAULT_PROBES.map((p) => ({ ...p })),
      study: {
        ...DEFAULT_STUDY_CONFIG,
        id: `djen-djen-${essai.code.toLowerCase()}-v2`,
        titre: `Djen Djen ${essai.code} (T=${essai.periode_retour_ans} ans) — Blocs Antifer`,
        structure: buildDefaultStructureV2("talus_blocs_beton"),
        seaState: {
          ...DEFAULT_SEA_STATE_V2,
          hm0ProtoM: essai.hs_m,
          tpProtoS: essai.tp_s,
          tmMinus10ProtoS: isA6 ? 12.9 : tm10Est,
          tmProtoS: isA6 ? 12.0 : tmEst,
          betaDeg: 20.0,
          niveauZhM: essai.niveau_m,
          kDiffraction: 1.0,
          provenanceHoule: essai.provenance.niveau,
          sourceHoule: `Djen Djen ${essai.code} (${essai.provenance.source})`,
        },
      },
    };
  }

  if (presetId === "free") {
    return {
      basin: currentBasin ? { ...currentBasin } : resolveBasinPresetConfig("CustomBasin"),
      probes: currentProbes ? currentProbes.map((p) => ({ ...p })) : DEFAULT_PROBES.map((p) => ({ ...p })),
      study: currentStudy
        ? {
            ...currentStudy,
            id: "libre-custom-v2",
            titre: "Étude libre — Configuration personnalisée [NV]",
            seaState: {
              ...currentStudy.seaState,
              provenanceHoule: "[NV]",
              sourceHoule: "Configuration libre [NV]",
            },
          }
        : {
            ...DEFAULT_STUDY_CONFIG,
            id: "libre-custom-v2",
            titre: "Étude libre — Configuration personnalisée [NV]",
            seaState: {
              ...DEFAULT_SEA_STATE_V2,
              provenanceHoule: "[NV]",
              sourceHoule: "Configuration libre [NV]",
            },
          },
    };
  }

  const site =
    copernicusSites.find((s) => s.id === presetId) ??
    DEFAULT_COPERNICUS_V2_SITES.find((s) => s.id === presetId) ??
    DEFAULT_COPERNICUS_V2_SITES[0];
  const resolved = resolveCopernicusV2SiteDefaults(site, 100);
  const isArzew = site.id === "arzew";
  const isLarhat = site.id === "larhat";

  const periodTag = resolved.returnPeriodYears !== null ? ` (T=${resolved.returnPeriodYears})` : "";

  return {
    copernicusSite: site,
    basin: { ...DEFAULT_BASIN_CONFIG },
    probes: DEFAULT_PROBES.map((p) => ({ ...p })),
    study: {
      id: `${site.id}-t100-v2`,
      titre: isArzew
        ? `${site.label} · Caisson Goda–Takahashi${periodTag}`
        : `${site.label} · Ouvrage Côtier V2${periodTag}`,
      structure: buildDefaultStructureV2(
        isArzew ? "caisson_composite" : isLarhat ? "talus_enrochement" : "talus_blocs_beton",
      ),
      seaState: {
        hm0ProtoM: resolved.hm0ProtoM,
        tpProtoS: resolved.tpProtoS,
        tmMinus10ProtoS: resolved.tmMinus10ProtoS,
        tmProtoS: resolved.tmProtoS,
        betaDeg: isArzew ? 20.0 : 15.0,
        gamma: 3.3,
        niveauZhM: isLarhat ? 0.5 : 0.45,
        dureeTempeteS: 21600,
        parois: "Reflechissantes",
        kr: 0.35,
        estAuLarge: !isArzew,
        hLargeProtoM: isArzew ? null : isLarhat ? 45.0 : 55.0,
        hPiedProtoM: isArzew ? 18.0 : isLarhat ? 14.0 : 18.0,
        cotPenteFond: isArzew ? null : 45.0,
        kDiffraction: isArzew ? null : 1.0,
        hm0Ic95: resolved.hm0Ic95,
        provenanceHoule: resolved.provenanceHoule,
        sourceHoule: resolved.sourceHoule,
      },
      qAdmissibleLsM: 5.0,
      sfCaissonMin: 1.2,
      dureeAffouillementS: 3600,
      safetyLevel: "Design",
    },
  };
}

export function computeModelTpSeconds(study: TwinStudyConfig, basin: TwinBasinConfig): number | null {
  if (study.seaState.tpProtoS === null || !(study.seaState.tpProtoS > 0)) return null;
  return prototypeToModelTime(study.seaState.tpProtoS, basin.scaleDenominator);
}

export function detectFileFormat(name: string): ImportedFilePayload["format"] {
  const lower = name.trim().toLowerCase();
  if (lower.endsWith(".nc") || lower.endsWith(".cdf")) return "netcdf";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".tsv")) return "tsv";
  return "csv";
}

export function toEngineIngestFormat(format: ImportedFilePayload["format"]): IngestFormat {
  return format === "tsv" ? "csv" : format;
}

export function buildProbeCheckRequest(
  study: TwinStudyConfig,
  basin: TwinBasinConfig,
  probes: readonly TwinProbePosition[],
): ProbeCheckRequest | null {
  const tpProto = study.seaState.tpProtoS;
  if (
    tpProto === null ||
    !Number.isFinite(tpProto) ||
    !(tpProto > 0) ||
    !Number.isFinite(basin.scaleDenominator) ||
    !(basin.scaleDenominator > 0) ||
    !Number.isFinite(basin.waterDepthModeleM) ||
    !(basin.waterDepthModeleM > 0)
  ) {
    return null;
  }
  const tpModelS = prototypeToModelTime(tpProto, basin.scaleDenominator);
  const fp = 1 / Math.max(0.1, tpModelS);
  const fMinHz = Number(Math.max(0.15, fp * 0.45).toFixed(3));
  const fMaxHz = Number(Math.max(fMinHz + 0.3, fp * 2.2).toFixed(3));
  const betaDeg = basin.directional === false ? 0 : study.seaState.betaDeg;

  return {
    enclosure: toBasinEnclosureRequestDto(basin, study.seaState.parois),
    probes: probes.map((p) => p.typeCapteur),
    x_ouvrage_m: Number(Math.min(basin.lengthM - 1.5, basin.lengthM * 0.72).toFixed(2)),
    water_depth_m: basin.waterDepthModeleM,
    f_min_hz: fMinHz,
    f_max_hz: fMaxHz,
    beta_deg: betaDeg,
    n_freq: 32,
  };
}

/**
 * Executes the 2-step V2 study evaluation:
 * 1) Compute offshore -> toe propagation (and primary stability/overtopping) with `clash_query: null`.
 * 2) When `estAuLarge === true` and `propagation` is returned without `clash`, chain a second call
 *    with `propagation` so CLASH analogues use propagated toe wave parameters (never raw offshore Hm0).
 */
export async function runTwoStepStudyEvaluation(
  client: Pick<LemEngineClient, "evaluateStudyV2">,
  study: TwinStudyConfig,
): Promise<StudyEvaluateResponse> {
  const req1 = buildStudyEvaluateRequest(study, true, null);
  let finalResult = await client.evaluateStudyV2(req1);

  if (study.seaState.estAuLarge && finalResult.propagation && !finalResult.clash) {
    const req2 = buildStudyEvaluateRequest(study, true, finalResult.propagation);
    finalResult = await client.evaluateStudyV2(req2);
  }
  return finalResult;
}
