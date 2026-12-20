import type {
  AlgerianSiteDto,
  BasinEnclosureRequestDto,
  ClashAnaloguesRequest,
  CopernicusSiteV2Dto,
  DjenDjenEssaiDto,
  ProbeRoleDto,
  ProbeTypeDto,
  PropagationPiedDto,
  ScaleAlertDto,
  ScaleAlertFlags,
  SensorPlanPresetDto,
  SensorPlanPresetMetaDto,
  StudyEvaluateRequest,
  StudyStructureDto,
} from "@sbg-ops/types";
import {
  BASIN_ENCLOSURE_PRESETS,
  WATER_GRAVITY,
  solveDispersionWaveNumber,
} from "../twin3d";
import type {
  ProbeSpacingDiagnostic,
  StudyStructureKind,
  TwinBasinConfig,
  TwinBasinEnclosureId,
  TwinProbePosition,
  TwinSeaStateV2Config,
  TwinStructureParams,
  TwinStudyConfig,
  TwinWaveParams,
} from "./twinTypes";

const NU_EAU_DOUCE = 1.0e-6;

export const BOU_ISMAIL_NETCDF_DEFAULT_PATH = "data/houle/bouismail_2024_01.nc";

/** Exact Djen Djen 1:60 campaign presets from `crates/scene/src/essais.rs` (MODIMAR Table 4.1). */
export const DEFAULT_DJEN_DJEN_ESSAIS: readonly DjenDjenEssaiDto[] = [
  {
    code: "A-0",
    periode_retour_ans: 1,
    niveau_m: 0.23,
    hs_m: 6.0,
    tp_s: 12.0,
    direction_deg: 340.0,
    duree_min: 46,
    provenance: { niveau: "[L]", source: "MODIMAR Tableau 4.1 (houles réfractées N340°)", presentable: true },
  },
  {
    code: "A-1",
    periode_retour_ans: 2,
    niveau_m: 0.25,
    hs_m: 6.3,
    tp_s: 12.3,
    direction_deg: 340.0,
    duree_min: 46,
    provenance: { niveau: "[L]", source: "MODIMAR Tableau 4.1", presentable: true },
  },
  {
    code: "A-2",
    periode_retour_ans: 10,
    niveau_m: 0.4,
    hs_m: 7.6,
    tp_s: 14.2,
    direction_deg: 340.0,
    duree_min: 46,
    provenance: { niveau: "[L]", source: "MODIMAR Tableau 4.1", presentable: true },
  },
  {
    code: "A-3",
    periode_retour_ans: 20,
    niveau_m: 0.43,
    hs_m: 8.2,
    tp_s: 14.2,
    direction_deg: 340.0,
    duree_min: 46,
    provenance: { niveau: "[L]", source: "MODIMAR Tableau 4.1", presentable: true },
  },
  {
    code: "A-4",
    periode_retour_ans: 50,
    niveau_m: 0.85,
    hs_m: 9.0,
    tp_s: 14.2,
    direction_deg: 340.0,
    duree_min: 46,
    provenance: { niveau: "[L]", source: "MODIMAR Tableau 4.1", presentable: true },
  },
  {
    code: "A-5",
    periode_retour_ans: 50,
    niveau_m: -0.47,
    hs_m: 9.0,
    tp_s: 14.2,
    direction_deg: 340.0,
    duree_min: 46,
    provenance: { niveau: "[L]", source: "MODIMAR Tableau 4.1", presentable: true },
  },
  {
    code: "A-6",
    periode_retour_ans: 100,
    niveau_m: 0.87,
    hs_m: 9.6,
    tp_s: 14.2,
    direction_deg: 340.0,
    duree_min: 46,
    provenance: { niveau: "[L]", source: "MODIMAR Tableau 4.1", presentable: true },
  },
  {
    code: "A-7",
    periode_retour_ans: 300,
    niveau_m: 0.9,
    hs_m: 10.5,
    tp_s: 15.3,
    direction_deg: 340.0,
    duree_min: 46,
    provenance: { niveau: "[L]", source: "MODIMAR Tableau 4.1", presentable: true },
  },
  {
    code: "A-8",
    periode_retour_ans: 300,
    niveau_m: -0.51,
    hs_m: 10.5,
    tp_s: 15.3,
    direction_deg: 340.0,
    duree_min: 46,
    provenance: { niveau: "[L]", source: "MODIMAR Tableau 4.1", presentable: true },
  },
];

/** Initial Algerian V1 fallback mirroring `data/houle/extremes_results.json` until `/api/catalog` loads. */
export const DEFAULT_ALGERIAN_SITES: readonly AlgerianSiteDto[] = [
  {
    id: "bouismail",
    label: "Bou-Ismail (LEM Hydra)",
    lat: 36.646,
    lon: 2.667,
    distance_cote_km: 5.065,
    xi: -0.127,
    sigma: 0.871,
    bootstrap_converged: true,
    correlation_tp_r: 0.48,
    hs_max_m: 6.43,
    has_netcdf: true,
    return_levels: [
      { return_period_years: 10, hs_m: 5.33, tp_power_law_s: 10.9 },
      { return_period_years: 100, hs_m: 6.27, tp_power_law_s: 11.7 },
    ],
    provenance: { niveau: "[F]", source: "data/houle/extremes_results.json", presentable: true },
  },
  {
    id: "alger",
    label: "Alger",
    lat: 36.79,
    lon: 3.12,
    distance_cote_km: 2.077,
    xi: -0.11,
    sigma: 0.89,
    bootstrap_converged: true,
    correlation_tp_r: 0.46,
    hs_max_m: 6.95,
    has_netcdf: false,
    return_levels: [
      { return_period_years: 10, hs_m: 5.6, tp_power_law_s: 11.2 },
      { return_period_years: 100, hs_m: 6.8, tp_power_law_s: 12.1 },
    ],
    provenance: { niveau: "[F]", source: "data/houle/extremes_results.json", presentable: true },
  },
  {
    id: "arzew",
    label: "Arzew",
    lat: 35.86,
    lon: -0.25,
    distance_cote_km: 5.69,
    xi: -0.09,
    sigma: 0.82,
    bootstrap_converged: true,
    correlation_tp_r: 0.44,
    hs_max_m: 6.1,
    has_netcdf: true,
    return_levels: [
      { return_period_years: 10, hs_m: 4.95, tp_power_law_s: 10.5 },
      { return_period_years: 100, hs_m: 5.95, tp_power_law_s: 11.4 },
    ],
    provenance: { niveau: "[F]", source: "data/houle/extremes_results.json", presentable: true },
  },
  {
    id: "djendjen",
    label: "Djen Djen",
    lat: 36.84,
    lon: 5.88,
    distance_cote_km: 4.188,
    xi: -0.08,
    sigma: 0.94,
    bootstrap_converged: true,
    correlation_tp_r: 0.49,
    hs_max_m: 8.9,
    has_netcdf: true,
    return_levels: [
      { return_period_years: 10, hs_m: 7.4, tp_power_law_s: 13.8 },
      { return_period_years: 100, hs_m: 9.6, tp_power_law_s: 14.2 },
    ],
    provenance: { niveau: "[F]", source: "data/houle/extremes_results.json", presentable: true },
  },
  {
    id: "benihaoua",
    label: "Beni Haoua",
    lat: 36.55,
    lon: 1.58,
    distance_cote_km: 2.934,
    xi: -0.1,
    sigma: 0.85,
    bootstrap_converged: true,
    correlation_tp_r: 0.45,
    hs_max_m: 6.6,
    has_netcdf: false,
    return_levels: [
      { return_period_years: 10, hs_m: 5.3, tp_power_law_s: 11.0 },
      { return_period_years: 100, hs_m: 6.45, tp_power_law_s: 12.0 },
    ],
    provenance: { niveau: "[F]", source: "data/houle/extremes_results.json", presentable: true },
  },
  {
    id: "larhat",
    label: "Larhat ([NV] brut V1)",
    distance_cote_km: 0.761,
    xi: null,
    sigma: null,
    bootstrap_converged: null,
    correlation_tp_r: null,
    has_netcdf: true,
    return_levels: [],
    provenance: { niveau: "[NV]", source: "data/houle/tmp/larhat_*.nc", presentable: false },
  },
];

/**
 * Initial Copernicus V2 coastal presets mirroring `data/houle/sites_v2_joint.json` +
 * `data/houle/larhat_extremes_v2.json` until live `GET /api/datasets/copernicus` responds.
 */
export const DEFAULT_COPERNICUS_V2_SITES: readonly CopernicusSiteV2Dto[] = [
  {
    id: "djendjen",
    label: "Djen Djen",
    status: "ValidComputed",
    provenance_tag: "[V]/[C]",
    provenance: {
      niveau: "[F]",
      source: "data/houle/sites_v2_joint.json ([V]/[C])",
      presentable: true,
    },
    lat: 36.85416793823242,
    lon: 5.750000476837158,
    dist_km: 4.188349502395276,
    n_years: 41.7,
    n_valid_records: 365837,
    n_sea_points: 26,
    n_land_points: 22,
    threshold_p97_5_m: 3.1550002098083496,
    n_peaks: 520,
    xi: -0.14867453915197207,
    sigma: 1.1433566873818795,
    vtm02_available: false,
    vtm02_mean_s: null,
    vtm10_available: false,
    vtm10_mean_s: null,
    legacy_tp_power_law_r2: null,
    return_levels: [
      { return_period_years: 1, hs_m: 5.560033364973236 },
      { return_period_years: 2, hs_m: 6.07757597435669 },
      { return_period_years: 5, hs_m: 6.68478473914112 },
      { return_period_years: 10, hs_m: 7.092190398186073 },
      { return_period_years: 20, hs_m: 7.459702425741974 },
      { return_period_years: 30, hs_m: 7.657766307684849 },
      { return_period_years: 50, hs_m: 7.890887260091143 },
      { return_period_years: 100, hs_m: 8.180189970783363 },
      { return_period_years: 200, hs_m: 8.441163826750802 },
    ],
    tp_conditional_by_hs: [],
    joint_sector_stats: [],
  },
  {
    id: "bouismail",
    label: "Bou-Ismail (LEM Hydra)",
    status: "ValidComputed",
    provenance_tag: "[V]/[C]",
    provenance: {
      niveau: "[F]",
      source: "data/houle/sites_v2_joint.json ([V]/[C])",
      presentable: true,
    },
    lat: 36.64583206176758,
    lon: 2.6666672229766846,
    dist_km: 5.065395488317288,
    n_years: 41.7,
    n_valid_records: 365837,
    n_sea_points: 11,
    n_land_points: 14,
    threshold_p97_5_m: 2.1740000247955322,
    n_peaks: 542,
    xi: -0.1272589566783019,
    sigma: 0.870863830909464,
    vtm02_available: false,
    vtm02_mean_s: null,
    vtm10_available: false,
    vtm10_mean_s: null,
    legacy_tp_power_law_r2: null,
    return_levels: [
      { return_period_years: 1, hs_m: 4.079170389381207 },
      { return_period_years: 2, hs_m: 4.496095092078509 },
      { return_period_years: 5, hs_m: 4.993712559978613 },
      { return_period_years: 10, hs_m: 5.333421898157457 },
      { return_period_years: 20, hs_m: 5.644449365536766 },
      { return_period_years: 30, hs_m: 5.814068639101864 },
      { return_period_years: 50, hs_m: 6.015673953006322 },
      { return_period_years: 100, hs_m: 6.2690984548775335 },
      { return_period_years: 200, hs_m: 6.501126168367613 },
    ],
    tp_conditional_by_hs: [],
    joint_sector_stats: [],
  },
  {
    id: "alger",
    label: "Port d'Alger",
    status: "ValidComputed",
    provenance_tag: "[V]/[C]",
    provenance: {
      niveau: "[F]",
      source: "data/houle/sites_v2_joint.json ([V]/[C])",
      presentable: true,
    },
    lat: 36.77083206176758,
    lon: 3.083333969116211,
    dist_km: 2.0768175234649684,
    n_years: 41.7,
    n_valid_records: 365837,
    n_sea_points: 18,
    n_land_points: 18,
    threshold_p97_5_m: 2.1019999980926514,
    n_peaks: 483,
    xi: -0.04421117024726357,
    sigma: 0.7201050857236703,
    vtm02_available: false,
    vtm02_mean_s: null,
    vtm10_available: false,
    vtm10_mean_s: null,
    legacy_tp_power_law_r2: null,
    return_levels: [
      { return_period_years: 1, hs_m: 3.7732319577063684 },
      { return_period_years: 2, hs_m: 4.214362436646687 },
      { return_period_years: 5, hs_m: 4.777139647606633 },
      { return_period_years: 10, hs_m: 5.187972221205831 },
      { return_period_years: 20, hs_m: 5.586405879495201 },
      { return_period_years: 30, hs_m: 5.813876782544817 },
      { return_period_years: 50, hs_m: 6.094712137324637 },
      { return_period_years: 100, hs_m: 6.465780410903873 },
      { return_period_years: 200, hs_m: 6.8256498546095035 },
    ],
    tp_conditional_by_hs: [],
    joint_sector_stats: [],
  },
  {
    id: "arzew",
    label: "Arzew",
    status: "ValidComputed",
    provenance_tag: "[V]/[C]",
    provenance: {
      niveau: "[F]",
      source: "data/houle/sites_v2_joint.json ([V]/[C])",
      presentable: true,
    },
    lat: 35.89583206176758,
    lon: -0.2916661500930786,
    dist_km: 5.690327161627737,
    n_years: 41.7,
    n_valid_records: 365837,
    n_sea_points: 17,
    n_land_points: 37,
    threshold_p97_5_m: 1.6090000867843628,
    n_peaks: 575,
    xi: 0.07673526292816313,
    sigma: 0.472145292227802,
    vtm02_available: false,
    vtm02_mean_s: null,
    vtm10_available: false,
    vtm10_mean_s: null,
    legacy_tp_power_law_r2: null,
    return_levels: [
      { return_period_years: 1, hs_m: 2.9809078963987234 },
      { return_period_years: 2, hs_m: 3.3919795275907267 },
      { return_period_years: 5, hs_m: 3.970050835675977 },
      { return_period_years: 10, hs_m: 4.435158105857834 },
      { return_period_years: 20, hs_m: 4.925673603248457 },
      { return_period_years: 30, hs_m: 5.2249366467182075 },
      { return_period_years: 50, hs_m: 5.615463201208438 },
      { return_period_years: 100, hs_m: 6.170457286574277 },
      { return_period_years: 200, hs_m: 6.755770003199057 },
    ],
    tp_conditional_by_hs: [],
    joint_sector_stats: [],
  },
  {
    id: "larhat",
    label: "Larhat (El Marssa)",
    status: "ValidComputed",
    provenance_tag: "[V]/[C]",
    provenance: {
      niveau: "[C]",
      source: "data/houle/sites_v2_joint.json + data/houle/larhat_extremes_v2.json ([F]/[C] réanalyse démasquée)",
      presentable: true,
    },
    lat: 36.5625,
    lon: 1.7916672229766846,
    dist_km: 0.7613324064003808,
    t0: "1985-01-01T00:00:00",
    t1: "2026-09-30T23:00:00",
    n_years: 41.74674880219028,
    n_valid_records: 365952,
    n_sea_points: 27,
    n_land_points: 9,
    threshold_p97_5_m: 1.9970000982284546,
    n_peaks: 552,
    xi: -0.09507607898460499,
    sigma: 0.7489569390083647,
    hs_max_m: 6.850000381469727,
    vtm02_available: true,
    vtm02_mean_s: 3.884217972636885,
    vtm10_available: true,
    vtm10_mean_s: 5.255700836441863,
    dm_mean_deg: 151.69130879266632,
    legacy_tp_power_law_r2: null,
    return_levels: [
      { return_period_years: 1, hs_m: 3.7116893737869967, ci95_m: [3.5275482201082036, 3.8432156798146506] },
      { return_period_years: 2, hs_m: 4.104732452194455, ci95_m: [3.816749418287749, 4.2869520340023275] },
      { return_period_years: 5, hs_m: 4.586102497268749, ci95_m: [4.128023617146832, 4.867055997887251] },
      { return_period_years: 10, hs_m: 4.923378020963508, ci95_m: [4.321643919080498, 5.298228900043405] },
      { return_period_years: 20, hs_m: 5.239143081565022, ci95_m: [4.491355190392791, 5.717142233134557] },
      { return_period_years: 30, hs_m: 5.414433830091282, ci95_m: [4.581321172827769, 5.956615891307205] },
      { return_period_years: 50, hs_m: 5.625868735329274, ci95_m: [4.671446969207354, 6.26105857255872] },
      { return_period_years: 100, hs_m: 5.896830958122768, ci95_m: [4.7796671485438145, 6.672099971868868] },
      { return_period_years: 200, hs_m: 6.150511989476064, ci95_m: [4.871882324746354, 7.071460430153645] },
    ],
    tp_conditional_by_hs: [],
    joint_sector_stats: [],
  },
  {
    id: "benihaoua",
    label: "Béni Haoua",
    status: "ValidComputed",
    provenance_tag: "[V]/[C]",
    provenance: {
      niveau: "[F]",
      source: "data/houle/sites_v2_joint.json ([V]/[C])",
      presentable: true,
    },
    lat: 36.5625,
    lon: 1.583333969116211,
    dist_km: 2.9337374173483406,
    n_years: 41.7,
    n_valid_records: 365837,
    n_sea_points: 10,
    n_land_points: 10,
    threshold_p97_5_m: 2.2060000896453857,
    n_peaks: 562,
    xi: -0.06296304552661847,
    sigma: 0.7231860175534618,
    vtm02_available: false,
    vtm02_mean_s: null,
    vtm10_available: false,
    vtm10_mean_s: null,
    legacy_tp_power_law_r2: null,
    return_levels: [
      { return_period_years: 1, hs_m: 3.940563801032475 },
      { return_period_years: 2, hs_m: 4.356984246305515 },
      { return_period_years: 5, hs_m: 4.880296624394973 },
      { return_period_years: 10, hs_m: 5.256586714160497 },
      { return_period_years: 20, hs_m: 5.6168077099230995 },
      { return_period_years: 30, hs_m: 5.8203496354394915 },
      { return_period_years: 50, hs_m: 6.069494671070453 },
      { return_period_years: 100, hs_m: 6.3950012410998385 },
      { return_period_years: 200, hs_m: 6.706607376824322 },
    ],
    tp_conditional_by_hs: [],
    joint_sector_stats: [],
  },
];

export const DEFAULT_BASIN_CONFIG: TwinBasinConfig = {
  enclosureId: "LemN01Musoir",
  scaleDenominator: 60,
  lengthM: 36.3,
  widthM: 26.0,
  waterDepthModeleM: 1.0,
  directional: true,
  maxObliquityDeg: 45,
  endAbsorberLengthM: 3.5,
  sideAbsorberWidthM: 1.0,
};

export const DEFAULT_WAVE_PARAMS: TwinWaveParams = {
  hsProtoM: 6.0,
  tpProtoS: 12.0,
  gamma: 3.3,
  incidenceDeg: 0,
  niveauZhM: 0.23,
  parois: "Reflechissantes",
  kr: 0.35,
};

export const DEFAULT_SEA_STATE_V2: TwinSeaStateV2Config = {
  hm0ProtoM: 9.6,
  tpProtoS: 14.2,
  tmMinus10ProtoS: 12.9,
  tmProtoS: 12.0,
  betaDeg: 20.0,
  gamma: 3.3,
  niveauZhM: 0.87,
  dureeTempeteS: 21600,
  parois: "Reflechissantes",
  kr: 0.35,
  estAuLarge: true,
  hLargeProtoM: 60.0,
  hPiedProtoM: 20.0,
  cotPenteFond: 50.0,
  kDiffraction: null,
  hm0Ic95: null,
  provenanceHoule: "[L]",
  sourceHoule: "Djen Djen A-6 (MODIMAR Tableau 4.1)",
};

export const DEFAULT_STRUCTURE_PARAMS: TwinStructureParams = {
  visualMode: "both",
  revetement: "CubesRainures",
  cotAlpha: 3.0,
  revancheProtoM: 6.0,
  dn50ProtoM: 2.0,
  cubeProtoM: 2.0,
  couches: 2,
  safetyLevel: "Design",
  qAdmissibleLsM: 5.0,
  sdAdmissible: 2.0,
};

export function createProbePosition(
  id: string,
  xBasinM: number,
  zBasinM: number,
  role: ProbeRoleDto = "incident_reflechi",
  kind: ProbeTypeDto["kind"] = "sonde_resistive",
  extraWidthOrZ = 0.3,
  label = id,
): TwinProbePosition {
  let typeCapteur: ProbeTypeDto;
  switch (kind) {
    case "capteur_pression_wall":
      typeCapteur = { kind: "capteur_pression_wall", id, x_m: xBasinM, z_m: extraWidthOrZ };
      break;
    case "bac_franchissement":
      typeCapteur = {
        kind: "bac_franchissement",
        id,
        x_m: xBasinM,
        y_m: zBasinM,
        largeur_m: Math.max(0.05, extraWidthOrZ),
      };
      break;
    case "sonde_resistive":
    default:
      typeCapteur = { kind: "sonde_resistive", id, x_m: xBasinM, y_m: zBasinM, role };
      break;
  }
  return {
    id,
    label,
    typeCapteur,
    role,
    xBasinM,
    zBasinM,
  };
}

export function syncProbePosition(probe: TwinProbePosition): TwinProbePosition {
  const { id, xBasinM, zBasinM, role, typeCapteur } = probe;
  switch (typeCapteur.kind) {
    case "sonde_resistive":
      return {
        ...probe,
        typeCapteur: { kind: "sonde_resistive", id, x_m: xBasinM, y_m: zBasinM, role },
      };
    case "capteur_pression_wall":
      return {
        ...probe,
        typeCapteur: { kind: "capteur_pression_wall", id, x_m: xBasinM, z_m: typeCapteur.z_m },
      };
    case "bac_franchissement":
      return {
        ...probe,
        typeCapteur: {
          kind: "bac_franchissement",
          id,
          x_m: xBasinM,
          y_m: zBasinM,
          largeur_m: typeCapteur.largeur_m,
        },
      };
  }
}

export function probeTypeDtoToTwinProbe(dto: ProbeTypeDto): TwinProbePosition {
  switch (dto.kind) {
    case "sonde_resistive":
      return {
        id: dto.id,
        label: dto.id,
        typeCapteur: dto,
        role: dto.role ?? "libre",
        xBasinM: dto.x_m,
        zBasinM: dto.y_m,
      };
    case "capteur_pression_wall":
      return {
        id: dto.id,
        label: dto.id,
        typeCapteur: dto,
        role: "pied_ouvrage",
        xBasinM: dto.x_m,
        zBasinM: dto.z_m,
      };
    case "bac_franchissement":
      return {
        id: dto.id,
        label: dto.id,
        typeCapteur: dto,
        role: "libre",
        xBasinM: dto.x_m,
        zBasinM: dto.y_m,
      };
  }
}

/**
 * Default 4 asymmetric Mansard & Funke probes (`S1..S4`).
 * First three probes match `Δx12 = 0.18 m`, `Δx23 = 0.43 m` (`cad/wave_basin.py` and
 * `crates/scene/src/jumeau.rs`) centered near `[10.00, 10.18, 10.61, 11.30]` m.
 */
export const DEFAULT_PROBES: readonly TwinProbePosition[] = [
  createProbePosition("S1", 10.0, 0, "incident_reflechi"),
  createProbePosition("S2", 10.18, 0, "incident_reflechi"),
  createProbePosition("S3", 10.61, 0, "incident_reflechi"),
  createProbePosition("S4", 11.3, 0, "incident_reflechi"),
];

export function buildPresetProbes(
  preset: SensorPlanPresetDto,
  basin: TwinBasinConfig,
  presetsFromCatalog?: readonly SensorPlanPresetMetaDto[],
): TwinProbePosition[] {
  const fromServer = presetsFromCatalog?.find((p) => p.id === preset);
  if (fromServer && fromServer.sensors.length > 0) {
    return fromServer.sensors.map(probeTypeDtoToTwinProbe);
  }
  const xOuvrage = Math.min(basin.lengthM - 2.0, 0.72 * basin.lengthM);
  const xCentre = Math.min(xOuvrage - 1.2, Math.max(0.8, 0.55 * xOuvrage));
  const demiB = 0.25 * basin.widthM;

  switch (preset) {
    case "rampe_canal1d":
      return [
        createProbePosition("S1-LARGE", Math.max(0.5, 0.25 * xOuvrage), 0, "large_reference"),
        createProbePosition("S2-MF1", xCentre - 0.31, 0, "incident_reflechi"),
        createProbePosition("S3-MF2", xCentre, 0, "incident_reflechi"),
        createProbePosition("S4-MF3", xCentre + 0.53, 0, "incident_reflechi"),
        createProbePosition("S5-PIED", Math.max(xCentre + 0.8, xOuvrage - 0.35), 0, "pied_ouvrage"),
        createProbePosition("BAC-01", Math.min(basin.lengthM, xOuvrage + 0.35), 0, "libre", "bac_franchissement", 0.3),
      ];
    case "reseau_oblique2d":
      return [
        createProbePosition("OBL-1", xCentre - 0.43, -0.35 * demiB, "oblique2d"),
        createProbePosition("OBL-2", xCentre - 0.11, 0, "oblique2d"),
        createProbePosition("OBL-3", xCentre + 0.29, 0.35 * demiB, "oblique2d"),
        createProbePosition("OBL-4", xCentre + 0.67, -0.18 * demiB, "oblique2d"),
        createProbePosition("OBL-5-PIED", Math.max(xCentre + 0.9, xOuvrage - 0.3), 0.12 * demiB, "pied_ouvrage"),
        createProbePosition("BAC-OBL", Math.min(basin.lengthM, xOuvrage + 0.35), 0, "libre", "bac_franchissement", 0.4),
      ];
    case "profil_musoir":
      return [
        createProbePosition("MUS-LARGE", Math.max(0.5, 0.25 * xOuvrage), 0, "large_reference"),
        createProbePosition("MUS-2", xCentre - 0.37, 0, "incident_reflechi"),
        createProbePosition("MUS-3", xCentre, 0.15 * demiB, "oblique2d"),
        createProbePosition("MUS-4", xCentre + 0.47, -0.15 * demiB, "oblique2d"),
        createProbePosition("MUS-TETE", Math.max(xCentre + 0.7, xOuvrage - 0.25), 0.25 * demiB, "pied_ouvrage"),
        createProbePosition("MUS-ABRI", Math.min(basin.lengthM - 0.2, xOuvrage + 0.25), 0.4 * demiB, "libre"),
        createProbePosition("P-MUS", xOuvrage, 0, "pied_ouvrage", "capteur_pression_wall", 0),
        createProbePosition("BAC-MUS", Math.min(basin.lengthM, xOuvrage + 0.4), 0, "libre", "bac_franchissement", 0.35),
      ];
    case "mixte_caisson":
      return [
        createProbePosition("CAI-1", xCentre - 0.41, 0, "incident_reflechi"),
        createProbePosition("CAI-2", xCentre, 0, "incident_reflechi"),
        createProbePosition("CAI-3", xCentre + 0.59, 0, "incident_reflechi"),
        createProbePosition("CAI-4-PAROI", Math.max(xCentre + 0.8, xOuvrage - 0.2), 0, "pied_ouvrage"),
        createProbePosition("P-BASE", xOuvrage, -0.5 * basin.waterDepthModeleM, "pied_ouvrage", "capteur_pression_wall", -0.5 * basin.waterDepthModeleM),
        createProbePosition("P-SWL", xOuvrage, 0, "pied_ouvrage", "capteur_pression_wall", 0),
        createProbePosition("P-CRETE", xOuvrage, 0.25 * basin.waterDepthModeleM, "pied_ouvrage", "capteur_pression_wall", 0.25 * basin.waterDepthModeleM),
        createProbePosition("BAC-CAI", Math.min(basin.lengthM, xOuvrage + 0.35), 0, "libre", "bac_franchissement", 0.3),
      ];
  }
}

export function resolveBasinPresetConfig(enclosureId: TwinBasinEnclosureId): TwinBasinConfig {
  const preset = BASIN_ENCLOSURE_PRESETS[enclosureId];
  return {
    enclosureId: preset.id,
    scaleDenominator: preset.scaleDenominator,
    lengthM: preset.lengthM,
    widthM: preset.widthM,
    waterDepthModeleM: preset.depthM,
    directional: preset.directionalWavemaker,
    maxObliquityDeg: preset.maxObliquityDeg,
    endAbsorberLengthM: preset.endAbsorberLengthM,
    sideAbsorberWidthM: preset.sideAbsorberWidthM,
  };
}

export function toBasinEnclosureRequestDto(
  basin: TwinBasinConfig,
  parois: TwinWaveParams["parois"],
): BasinEnclosureRequestDto {
  switch (basin.enclosureId) {
    case "LemCanal2DHydra":
      return { kind: "lem_canal2d_hydra", echelle: 1 / Math.max(1, basin.scaleDenominator) };
    case "LemBassin3D26x19":
      return { kind: "lem_bassin3d_26x19", echelle: 1 / Math.max(1, basin.scaleDenominator) };
    case "LemBassin3D34x19":
      return { kind: "lem_bassin3d_34x19", echelle: 1 / Math.max(1, basin.scaleDenominator) };
    case "LemN01Musoir":
      return { kind: "lem_n01_musoir" };
    case "LemN02":
      return { kind: "lem_n02" };
    case "LemCanal2D":
      return {
        kind: "lem_canal2d",
        longueur_m: basin.lengthM,
        largeur_m: basin.widthM,
        profondeur_m: basin.waterDepthModeleM,
        echelle: basin.scaleDenominator,
      };
    case "CustomBasin":
    default:
      return {
        kind: "custom_basin",
        longueur_m: basin.lengthM,
        largeur_m: basin.widthM,
        profondeur_m: basin.waterDepthModeleM,
        echelle: basin.scaleDenominator,
        parois,
        obliquite_max_deg: basin.maxObliquityDeg ?? 45,
        longueur_absorbeur_m: basin.endAbsorberLengthM ?? 3.5,
      };
  }
}

export function isNonVerifiedStructureKind(kind: StudyStructureKind): boolean {
  return kind === "port_agitation" || kind === "navire_tenue6_dof";
}

export function getStructureVariantLabel(kind: StudyStructureKind): string {
  switch (kind) {
    case "talus_enrochement":
      return "Digue à talus — Enrochement";
    case "talus_blocs_beton":
      return "Digue à talus — Blocs béton (Antifer / Cubes)";
    case "caisson_composite":
      return "Caisson vertical / composite (Goda–Takahashi)";
    case "pieu":
      return "Pieu isolé / Duc d'albe (Sarpkaya & Affouillement)";
    case "conduite_sous_marine":
      return "Conduite sous-marine / Émissaire (Affouillement)";
    case "barrage_deversoir":
      return "Barrage déversoir P-03 (Seuil SI)";
    case "sablette_fond":
      return "Sablette / Fond meuble (Clapotis Shields)";
    case "port_agitation":
      return "Port / Agitation interne [NV]";
    case "navire_tenue6_dof":
      return "Navire à quai / Tenue 6-DOF [NV]";
  }
}

export function buildDefaultStructureV2(kind: StudyStructureKind): StudyStructureDto {
  switch (kind) {
    case "talus_enrochement":
      return {
        kind: "talus_enrochement",
        nom: "Talus enrochement double couche",
        cot_alpha: 2.0,
        dn50_m: 1.45,
        delta: 1.6,
        permeabilite: 0.4,
        n_vagues: 3000,
        sd_admissible: 2.0,
        rc_m: 6.5,
        revetement: "EnrochementDeuxCouches",
      };
    case "talus_blocs_beton":
      return {
        kind: "talus_blocs_beton",
        nom: "Djen Djen — Blocs Antifer",
        cot_alpha: 1.5,
        dn_m: 2.2,
        rho_beton: 2400.0,
        bloc: "antifer",
        zone: "tronc_non_deferlant",
        nod_admissible: 0.5,
        n_vagues: 3000,
        rc_m: 7.0,
        revetement_eurotop: "antifer",
      };
    case "caisson_composite":
      return {
        kind: "caisson_composite",
        nom: "Caisson composite Djen Djen (-13 m/ZH)",
        d_berme_m: 13.0,
        h_prime_m: 15.0,
        h_c_m: 6.0,
        largeur_b_m: 22.0,
        largeur_berme_bm_m: 10.0,
        w_eff_kn_par_m: 4500.0,
        mu_frottement: 0.6,
        regle_moins_15_deg: true,
        rho_roche_berme: 2650.0,
        reflexion_clapotis: 0.9,
        d50_sediment_m: 0.0002,
      };
    case "pieu":
      return {
        kind: "pieu",
        nom: "Pieu circulaire d'appontement",
        forme: "circulaire",
        diametre_m: 2.5,
        rugosite_m: 0.005,
        z_evaluation_m: -5.0,
      };
    case "conduite_sous_marine":
      return {
        kind: "conduite_sous_marine",
        nom: "Émissaire sous-marin Ø 1,2 m",
        diametre_m: 1.2,
        enfouissement_initial_m: 0.1,
        d50_sediment_m: 0.0003,
      };
    case "barrage_deversoir":
      return {
        kind: "barrage_deversoir",
        nom: "Seuil déversoir Ogee",
        largeur_m: 15.0,
        hauteur_crete_p_m: 8.0,
        charge_h0_m: 2.0,
        forme: "ogee_charge_de_projet",
        coeff_c_impose: null,
      };
    case "sablette_fond":
      return {
        kind: "sablette_fond",
        nom: "Fond sableux devant digue",
        d50_sediment_m: 0.00025,
        rho_sediment: 2650.0,
        reflexion_r: 0.85,
      };
    case "port_agitation":
      return {
        kind: "port_agitation",
        nom: "Bassin portuaire (hors périmètre [NV])",
      };
    case "navire_tenue6_dof":
      return {
        kind: "navire_tenue6_dof",
        nom: "Navire amarré 6-DOF (hors périmètre [NV])",
      };
  }
}

export const DEFAULT_STUDY_CONFIG: TwinStudyConfig = {
  id: "djen-djen-a6-v2",
  titre: "Djen Djen A-6 — Blocs Antifer & Transfert Pied",
  structure: buildDefaultStructureV2("talus_blocs_beton"),
  seaState: DEFAULT_SEA_STATE_V2,
  qAdmissibleLsM: 5.0,
  sfCaissonMin: 1.2,
  dureeAffouillementS: 3600,
  safetyLevel: "Design",
};

/** Parses user decimal input strictly: returns `null` when empty or invalid (NEVER `0` on blank — AG-04). */
export { parseOptionalNumberInput } from "../lib/numberInput";

export function buildClashRequestFromStudy(
  study: TwinStudyConfig,
  propagation: PropagationPiedDto | null = null,
): ClashAnaloguesRequest | null {
  const { structure, seaState } = study;

  let hm0: number | null;
  let tm10: number | null;
  let beta: number;

  if (seaState.estAuLarge) {
    if (!propagation) return null;
    hm0 = propagation.h_1_3_toe_m;
    tm10 = propagation.t_m_minus_1_0_s;
    beta = propagation.beta_toe_deg;
  } else {
    hm0 = seaState.hm0ProtoM;
    tm10 = seaState.tmMinus10ProtoS;
    beta = seaState.betaDeg;
  }

  if (
    hm0 === null ||
    tm10 === null ||
    !(hm0 > 0) ||
    !(tm10 > 0) ||
    !Number.isFinite(hm0) ||
    !Number.isFinite(tm10) ||
    !Number.isFinite(beta)
  ) {
    return null;
  }

  const hToe = seaState.estAuLarge
    ? seaState.hPiedProtoM
    : (seaState.hPiedProtoM ?? seaState.hLargeProtoM);
  if (hToe === null || !(hToe > 0) || !Number.isFinite(hToe)) return null;

  if (structure.kind === "talus_enrochement") {
    const rc = structure.rc_m;
    if (rc === null || rc === undefined) return null;
    const gf =
      structure.revetement && structure.revetement.toLowerCase().includes("lisse")
        ? 1.0
        : 0.5;
    return {
      hm0_toe_m: hm0,
      tm_m1_0_toe_s: tm10,
      beta_deg: beta,
      h_m: hToe,
      ht_m: hToe,
      bt_m: 0,
      hb_m: 0,
      b_berm_m: 0,
      rc_m: rc,
      ac_m: rc,
      gc_m: 0,
      cotad: structure.cot_alpha,
      cotaincl: structure.cot_alpha,
      gf,
      k: 10,
      kernel: "gaussien",
      pool: "wf_fiable_seulement",
    };
  }

  if (structure.kind === "talus_blocs_beton") {
    const rc = structure.rc_m;
    if (rc === null || rc === undefined) return null;
    const gf = structure.bloc === "antifer" ? 0.5 : 0.47;
    return {
      hm0_toe_m: hm0,
      tm_m1_0_toe_s: tm10,
      beta_deg: beta,
      h_m: hToe,
      ht_m: hToe,
      bt_m: 0,
      hb_m: 0,
      b_berm_m: 0,
      rc_m: rc,
      ac_m: rc,
      gc_m: 0,
      cotad: structure.cot_alpha,
      cotaincl: structure.cot_alpha,
      gf,
      k: 10,
      kernel: "gaussien",
      pool: "wf_fiable_seulement",
    };
  }

  if (structure.kind === "caisson_composite") {
    return {
      hm0_toe_m: hm0,
      tm_m1_0_toe_s: tm10,
      beta_deg: beta,
      h_m: hToe,
      ht_m: structure.d_berme_m,
      bt_m: structure.largeur_berme_bm_m,
      hb_m: 0,
      b_berm_m: structure.largeur_berme_bm_m,
      rc_m: structure.h_c_m,
      ac_m: structure.h_c_m,
      gc_m: 0,
      cotad: 0,
      cotaincl: 0,
      gf: 1.0,
      k: 10,
      kernel: "gaussien",
      pool: "wf_fiable_seulement",
    };
  }

  return null;
}

export function buildStudyEvaluateRequest(
  study: TwinStudyConfig,
  includeClash = false,
  propagation: PropagationPiedDto | null = null,
): StudyEvaluateRequest {
  const { seaState } = study;
  const canTransfer =
    seaState.estAuLarge &&
    seaState.hLargeProtoM !== null &&
    seaState.hPiedProtoM !== null;

  const slopeTan =
    seaState.cotPenteFond !== null && seaState.cotPenteFond > 0
      ? 1 / seaState.cotPenteFond
      : null;

  const clashQuery = includeClash ? buildClashRequestFromStudy(study, propagation) : null;

  return {
    id: study.id,
    titre: study.titre,
    structure: study.structure,
    etat_mer: {
      hm0_m: seaState.hm0ProtoM,
      tp_s: seaState.tpProtoS,
      tm_minus_1_0_s: seaState.tmMinus10ProtoS,
      tm_s: seaState.tmProtoS,
      beta_deg: seaState.betaDeg,
      profondeur_toe_m: seaState.hPiedProtoM,
      hm0_ic95: seaState.hm0Ic95,
      est_au_large: seaState.estAuLarge,
      bathymetrie_transfert: canTransfer
        ? {
            d_large_m: seaState.hLargeProtoM!,
            d_toe_m: seaState.hPiedProtoM!,
            pente_avant_plage_tan: slopeTan,
            k_d: seaState.kDiffraction,
          }
        : null,
      provenance_houle: seaState.provenanceHoule,
      source_houle: seaState.sourceHoule,
    },
    q_admissible_l_s_m: study.qAdmissibleLsM,
    sf_caisson_min: study.sfCaissonMin,
    duree_affouillement_s: study.dureeAffouillementS,
    niveau_surete: study.safetyLevel,
    include_clash_analogues: clashQuery !== null ? true : null,
    clash_query: clashQuery,
  };
}

export function resolveCopernicusV2SiteDefaults(
  site: CopernicusSiteV2Dto,
  preferredReturnPeriodYears = 100,
): {
  hm0ProtoM: number | null;
  tpProtoS: number | null;
  tmMinus10ProtoS: number | null;
  tmProtoS: number | null;
  hm0Ic95: [number, number] | null;
  returnPeriodYears: number | null;
  provenanceHoule: TwinSeaStateV2Config["provenanceHoule"];
  sourceHoule: string;
} {
  const rl =
    site.return_levels.find((r) => r.return_period_years === preferredReturnPeriodYears) ??
    site.return_levels.find((r) => r.return_period_years === 100) ??
    site.return_levels[site.return_levels.length - 1] ??
    null;

  const hm0 = rl ? rl.hs_m : site.hs_max_m ?? null;

  let tpCond: number | null = null;
  if (hm0 !== null && site.tp_conditional_by_hs.length > 0) {
    const match = site.tp_conditional_by_hs.find((row) => {
      const hsMean = typeof row.hs_mean_m === "number" ? row.hs_mean_m : null;
      return hsMean !== null && Math.abs(hsMean - hm0) < 2.0;
    });
    const chosenRow = match ?? site.tp_conditional_by_hs[site.tp_conditional_by_hs.length - 1];
    if (chosenRow && typeof chosenRow.tp_p50_s === "number") {
      tpCond = chosenRow.tp_p50_s;
    } else if (chosenRow && typeof chosenRow.tp_mean_s === "number") {
      tpCond = chosenRow.tp_mean_s;
    }
  }

  return {
    hm0ProtoM: hm0,
    tpProtoS: tpCond,
    tmMinus10ProtoS: site.vtm10_available ? site.vtm10_mean_s : null,
    tmProtoS: site.vtm02_available ? site.vtm02_mean_s : null,
    hm0Ic95: rl?.ci95_m ? [rl.ci95_m[0], rl.ci95_m[1]] : null,
    returnPeriodYears: rl ? rl.return_period_years : null,
    provenanceHoule: site.provenance.niveau,
    sourceHoule: `${site.label}${site.dist_km !== null ? ` (${site.dist_km.toFixed(2)} km)` : ""}`,
  };
}

export function sanitizePositive(value: number, fallback: number, min = 1e-4): number {
  return Number.isFinite(value) && value >= min ? value : fallback;
}

export function froudeLambda(scaleDenominator: number): number {
  const safeDenom = sanitizePositive(scaleDenominator, 60, 1);
  return 1 / safeDenom;
}

export function prototypeToModelLength(protoM: number, scaleDenominator: number): number {
  return protoM * froudeLambda(scaleDenominator);
}

export function prototypeToModelTime(protoS: number, scaleDenominator: number): number {
  return protoS * Math.sqrt(froudeLambda(scaleDenominator));
}

export function modelToPrototypeLength(modelM: number, scaleDenominator: number): number {
  return modelM / froudeLambda(scaleDenominator);
}

export function modelToPrototypeTime(modelS: number, scaleDenominator: number): number {
  return modelS / Math.sqrt(froudeLambda(scaleDenominator));
}

/**
 * Deterministic client-side mirror of `BilanSimilitude::evaluer` in `crates/scene/src/jumeau.rs`
 * used immediately between keystrokes before `/api/froude/evaluate` settles.
 */
export function computeLocalScaleGuardrails(
  basin: TwinBasinConfig,
  wave: TwinWaveParams,
  structure: TwinStructureParams,
): {
  lambda: number;
  lambdaT: number;
  facteurDebit: number;
  facteurMasse: number;
  hm0ModeleM: number;
  tpModeleS: number;
  effectiveDepthModeleM: number;
  rapportHSurD: number;
  nbBlocsLargeur: number;
  reynoldsBloc: number;
  flags: ScaleAlertFlags;
  alertes: ScaleAlertDto[];
  invalidInputReason: string | null;
} {
  if (
    !(basin.scaleDenominator > 0 && Number.isFinite(basin.scaleDenominator)) ||
    !(basin.lengthM > 0 && Number.isFinite(basin.lengthM)) ||
    !(basin.widthM > 0 && Number.isFinite(basin.widthM)) ||
    !(basin.waterDepthModeleM > 0 && Number.isFinite(basin.waterDepthModeleM))
  ) {
    return {
      lambda: 1 / 60,
      lambdaT: Math.sqrt(1 / 60),
      facteurDebit: Math.pow(1 / 60, 1.5),
      facteurMasse: Math.pow(1 / 60, 3),
      hm0ModeleM: 0,
      tpModeleS: 0,
      effectiveDepthModeleM: 0,
      rapportHSurD: 0,
      nbBlocsLargeur: 0,
      reynoldsBloc: 0,
      flags: { re_bloc_low: false, bd_low: false, wave_breaking: false, surface_tension: false },
      alertes: [],
      invalidInputReason: "Paramètres bassin invalides (échelle, dimensions ou profondeur ≤ 0).",
    };
  }

  const lambda = froudeLambda(basin.scaleDenominator);
  const lambdaT = Math.sqrt(lambda);
  const facteurDebit = Math.pow(lambda, 1.5);
  const facteurMasse = Math.pow(lambda, 3);
  const hm0ModeleM = Math.max(0, wave.hsProtoM) * lambda;
  const tpModeleS = Math.max(0, wave.tpProtoS) * lambdaT;
  const effectiveDepth = basin.waterDepthModeleM + wave.niveauZhM * lambda;

  if (!(effectiveDepth > 0 && Number.isFinite(effectiveDepth))) {
    return {
      lambda,
      lambdaT,
      facteurDebit,
      facteurMasse,
      hm0ModeleM,
      tpModeleS,
      effectiveDepthModeleM: 0,
      rapportHSurD: 0,
      nbBlocsLargeur: 0,
      reynoldsBloc: 0,
      flags: { re_bloc_low: false, bd_low: false, wave_breaking: false, surface_tension: false },
      alertes: [],
      invalidInputReason: "Profondeur effective modèle ≤ 0 avec niveau ZH appliqué.",
    };
  }

  const dnMod = Math.max(1e-6, structure.cubeProtoM * lambda);
  const rapportHSurD = hm0ModeleM / effectiveDepth;
  const nbBlocsLargeur = basin.widthM / dnMod;
  const reynoldsBloc = (Math.sqrt(WATER_GRAVITY * Math.max(0, hm0ModeleM)) * dnMod) / NU_EAU_DOUCE;

  const flags: ScaleAlertFlags = {
    re_bloc_low: reynoldsBloc < 3.0e4,
    bd_low: nbBlocsLargeur < 25.0,
    wave_breaking: rapportHSurD >= 0.78,
    surface_tension: tpModeleS < 0.35 || hm0ModeleM < 0.02,
  };

  const alertes: ScaleAlertDto[] = [];
  if (flags.wave_breaking) {
    alertes.push({
      critere: "Déferlement en cuve (H/d)",
      detail: `H/d = ${rapportHSurD.toFixed(2)} ≥ 0.78`,
      critique: true,
    });
  }
  if (flags.surface_tension) {
    alertes.push({
      critere: "Tension superficielle",
      detail: `Tp_mod = ${tpModeleS.toFixed(3)} s / Hm0_mod = ${(hm0ModeleM * 100).toFixed(1)} cm`,
      critique: false,
    });
  }
  if (flags.bd_low) {
    alertes.push({
      critere: "Blocage largeur B/D < 25",
      detail: `B/D = ${nbBlocsLargeur.toFixed(1)} < 25 blocs`,
      critique: nbBlocsLargeur < 20,
    });
  }
  if (flags.re_bloc_low) {
    alertes.push({
      critere: "Effet visqueux Re_bloc < 3e4",
      detail: `Re_bloc = ${Math.round(reynoldsBloc).toLocaleString("fr-FR")} < 30 000`,
      critique: false,
    });
  }

  return {
    lambda,
    lambdaT,
    facteurDebit,
    facteurMasse,
    hm0ModeleM,
    tpModeleS,
    effectiveDepthModeleM: effectiveDepth,
    rapportHSurD,
    nbBlocsLargeur,
    reynoldsBloc,
    flags,
    alertes,
    invalidInputReason: null,
  };
}

/**
 * Checks resistive wave probe spacing `(x, y)` for coincident points or `k_x·Δx + k_y·Δy ≈ nπ`
 * singularities under oblique wave incidence `betaDeg`.
 */
export function evaluateProbeSpacing(
  probes: readonly TwinProbePosition[],
  tpModeleS: number,
  waterDepthModeleM: number,
  betaDeg = 0,
): ProbeSpacingDiagnostic {
  const resistive = probes.filter((p) => p.typeCapteur.kind === "sonde_resistive");
  const messages: string[] = [];
  let hasOverlap = false;
  let hasSingularityRisk = false;

  for (let i = 0; i < resistive.length; i += 1) {
    for (let j = i + 1; j < resistive.length; j += 1) {
      const dx = Math.abs(resistive[i].xBasinM - resistive[j].xBasinM);
      const dy = Math.abs(resistive[i].zBasinM - resistive[j].zBasinM);
      if (Math.hypot(dx, dy) < 0.02) {
        hasOverlap = true;
        messages.push(
          `Sondes ${resistive[i].id} et ${resistive[j].id} confondues / superposées (Δ = ${Math.hypot(dx, dy).toFixed(3)} m) — séparation singulière.`,
        );
      }
    }
  }

  if (tpModeleS > 0 && waterDepthModeleM > 0 && !hasOverlap) {
    const omega = (2 * Math.PI) / tpModeleS;
    const k = solveDispersionWaveNumber(omega, waterDepthModeleM);
    const betaRad = (betaDeg * Math.PI) / 180;
    const kx = k !== undefined ? k * Math.cos(betaRad) : undefined;
    if (kx !== undefined && resistive.length >= 2) {
      let maxSin = 0;
      for (let i = 0; i < resistive.length; i += 1) {
        for (let j = i + 1; j < resistive.length; j += 1) {
          const dx = Math.abs(resistive[i].xBasinM - resistive[j].xBasinM);
          const s = Math.abs(Math.sin(kx * dx));
          maxSin = Math.max(maxSin, s);
        }
      }
      if (maxSin < 0.2) {
        hasSingularityRisk = true;
        messages.push(
          `Espacement proche d'une singularité kx·Δx ≈ nπ (|sin(kx·Δx)| max = ${maxSin.toFixed(2)}).`,
        );
      }
    }
  }

  return { hasOverlap, hasSingularityRisk, messages };
}

export function resolveSiteWaveDefaults(site: AlgerianSiteDto): {
  hsProtoM: number;
  tpProtoS: number;
  returnPeriodYears: number | null;
} {
  const rl100 = site.return_levels.find((r) => r.return_period_years === 100);
  const chosen = rl100 ?? site.return_levels[site.return_levels.length - 1];
  if (chosen && chosen.hs_m > 0) {
    return {
      hsProtoM: chosen.hs_m,
      tpProtoS: chosen.tp_power_law_s && chosen.tp_power_law_s > 0 ? chosen.tp_power_law_s : 11.5,
      returnPeriodYears: chosen.return_period_years,
    };
  }
  return {
    hsProtoM: site.hs_max_m && site.hs_max_m > 0 ? site.hs_max_m : 6.0,
    tpProtoS: 11.5,
    returnPeriodYears: null,
  };
}
