/** Provenance tags from lem-physics / lem-domain + measured [M]. */
export type ProvenanceMarker = "[V]" | "[L]" | "[C]" | "[F]" | "[M]" | "[NV]";

export interface ProvenanceRef {
  niveau: ProvenanceMarker;
  source: string;
  presentable: boolean;
}

/** GET /api/health */
export interface LemEngineHealthResponse {
  status: "ok" | "degraded" | "error";
  service: string;
  version: string;
  capabilities: string[];
  timestamp_ms: number;
}

/** GET /api/catalog */
export interface DjenDjenEssaiDto {
  code: string; // "A-0" .. "A-8"
  periode_retour_ans: number;
  niveau_m: number;
  hs_m: number;
  tp_s: number;
  direction_deg: number;
  duree_min: number;
  provenance: ProvenanceRef;
}

export interface AlgerianSiteReturnLevelDto {
  return_period_years: number;
  hs_m: number;
  ci95_m?: [number, number];
  tp_power_law_s?: number;
}

export interface AlgerianSiteDto {
  id: string; // "bouismail" | "alger" | "arzew" | "djendjen" | "benihaoua" | "larhat"
  label: string;
  lat?: number;
  lon?: number;
  distance_cote_km?: number;
  t0?: string;
  t1?: string;
  n_years?: number;
  n_peaks?: number;
  threshold_m?: number;
  xi: number | null;
  sigma: number | null;
  bootstrap_converged: boolean | null;
  correlation_tp_r: number | null;
  hs_max_m?: number;
  has_netcdf: boolean;
  return_levels: AlgerianSiteReturnLevelDto[];
  provenance: ProvenanceRef;
}

export interface CatalogResponse {
  djen_djen_essais: DjenDjenEssaiDto[];
  sites: AlgerianSiteDto[];
  provenance_notes: ProvenanceRef[];
  enclosures?: BasinEnclosureMetaDto[];
  sensor_plan_presets?: SensorPlanPresetMetaDto[];
}

/** POST /api/froude/evaluate */
export type WallType = "Absorbantes" | "Reflechissantes";
export type SafetyLevel = "Moyenne" | "Design";
export type SlopeArmorType =
  | "Lisse"
  | "RochesUneCoucheImperm"
  | "RochesUneCouchePerm"
  | "RochesDeuxCouchesImperm"
  | "EnrochementDeuxCouches"
  | "RochesDeuxCouchesPerm"
  | "Cubes"
  | "CubesRainures"
  | "Tetrapodes"
  | "Dolos"
  | "Accropode"
  | string;
export type EngineeringVerdict = "TIENT" | "NE TIENT PAS" | "SANS_SEUIL";

export interface FroudeEvaluateRequest {
  scale_denominator: number; // e.g. 60 for 1:60
  basin_length_m: number;
  basin_width_m: number;
  water_depth_modele_m: number;
  niveau_eau_reel_m?: number;
  parois?: WallType;
  hm0_reel_m: number;
  tp_reel_s: number;
  tm_minus_1_0_reel_s?: number;
  tm_reel_s?: number;
  cube_m?: number;
  cot_alpha?: number;
  revanche_m?: number;
  dn50_m?: number;
  delta?: number;
  n_vagues?: number;
  sd_admissible?: number;
  permeabilite?: number;
  q_admissible_l_s_m?: number;
  revetement?: SlopeArmorType;
  incidence_deg?: number;
  hm0_ic95_reel_m?: [number, number];
  niveau_surete?: SafetyLevel;
  provenance_entrees?: Partial<Record<string, ProvenanceMarker>>;
}

export interface ScaleAlertDto {
  critere: string;
  detail: string;
  critique: boolean;
}

export interface ScaleAlertFlags {
  re_bloc_low: boolean;
  bd_low: boolean;
  wave_breaking: boolean;
  surface_tension: boolean;
}

export interface BilanSimilitudeDto {
  lambda: number;
  lambda_t: number;
  facteur_debit: number;
  facteur_masse: number;
  hm0_modele_m: number;
  tp_modele_s: number;
  rapport_h_sur_d: number;
  nb_blocs_largeur: number;
  reynolds_bloc: number;
  alertes: ScaleAlertDto[];
  flags: ScaleAlertFlags;
}

export interface EngineeringResultDto {
  valeur: number;
  unite: string;
  plage_min: number;
  plage_max: number;
  niveau_confiance: number;
  verdict: EngineeringVerdict;
  presentable: boolean;
  provenance: ProvenanceRef;
  biais: string[];
  manques: string[];
}

export type EngineeringCalculationOutcome =
  | { status: "computed"; result: EngineeringResultDto; manques: string[] }
  | { status: "incomplete"; manques: string[] };

export interface FroudeEvaluateResponse {
  bilan: BilanSimilitudeDto;
  flags: ScaleAlertFlags;
  eurotop: EngineeringCalculationOutcome;
  van_der_meer: EngineeringCalculationOutcome;
  traceability: ProvenanceRef[];
}

/** POST /api/wave/spectrum */
export interface WaveSpectrumRequest {
  scale_denominator: number;
  water_depth_modele_m: number;
  basin_length_m: number;
  basin_width_m: number;
  parois: WallType;
  hm0_reel_m: number;
  tp_reel_s: number;
  gamma?: number;
  direction_deg?: number;
  /** Explicit oblique attack angle β in degrees (-90° < β < 90°). */
  beta_deg?: number | null;
  kr?: number;
  nb_composantes?: number; // 32..64
}

export interface WaveSpectrumComponentDto {
  amplitude: number;
  k: number;
  omega: number;
  theta: number;
  phase: number;
  cx: number;
  cy: number;
}

export interface WaveSpectrumResponse {
  composantes: WaveSpectrumComponentDto[];
  kr: number;
  hm0_modele_m: number;
  tp_modele_s: number;
  hm0_reconstitue_m: number;
  longueur_onde_pic_modele_m: number;
  profondeur_modele_m: number;
  longueur_modele_m: number;
  largeur_modele_m: number;
  parois: WallType;
  provenance: ProvenanceRef;
}

/** POST /api/jumeau/mansard-funke */
export interface MansardFunkeRequest {
  probes_x_m: number[];
  dt_s: number;
  eta_series: number[][]; // [probeIndex][sampleIndex]
  water_depth_m: number;
  f_min_hz?: number;
  f_max_hz?: number;
}

export interface MansardFunkeResponse {
  freqs_hz: number[];
  s_inc: number[];
  s_ref: number[];
  kr_f: number[];
  kr_global: number;
  singular_masked_bins: number[];
  hm0_inc_m?: number;
  hm0_ref_m?: number;
  provenance?: ProvenanceRef;
}

/** POST /api/ingest/parse */
export type IngestFormat = "csv" | "json" | "netcdf" | "ekinox" | "auto";
export type LengthUnit = "m" | "cm" | "mm";

export interface IngestParseRequest {
  filename?: string;
  format?: IngestFormat;
  unit?: LengthUnit;
  /** UTF-8 text payload (CSV/JSON/Ekinox) or base64 for binary NetCDF (.nc). */
  payload: string;
  encoding?: "utf8" | "base64";
  probes_x_m?: number[];
  dt_s?: number;
}

export interface IngestProbeSeriesDto {
  label: string;
  x_m?: number;
  values_m: number[];
}

export interface IngestParseResponse {
  detected_format: Exclude<IngestFormat, "auto">;
  dt_s: number;
  sample_count: number;
  time_s: number[];
  probes: IngestProbeSeriesDto[];
  metadata: Record<string, string | number | boolean>;
  warnings: string[];
  provenance: ProvenanceRef;
}

/** POST /api/jumeau/calibrate */
export interface CalibrationResidualsDto {
  rmse_m: number;
  delta_hm0_pct: number;
  delta_tp_pct: number;
  within_3pct: boolean;
}

export interface CalibrateJumeauRequest {
  parsed?: IngestParseResponse;
  raw_payload?: string;
  format?: IngestFormat;
  unit?: LengthUnit;
  probes_x_m: number[];
  dt_s?: number;
  water_depth_m: number;
  target_hs_m: number;
  target_tp_s: number;
  gamma?: number;
  f_min_hz?: number;
  f_max_hz?: number;
}

export interface CalibrateJumeauResponse {
  time_s: number[];
  measured_eta: number[];
  reconstructed_eta: number[];
  simulated_eta: number[];
  residuals: CalibrationResidualsDto;
  calibrated_kr: number;
  mansard_funke: MansardFunkeResponse;
  provenance: ProvenanceRef;
}

/** WebSocket (/ws) protocol */
export type LemEngineWsServerMessage =
  | { type: "hello"; version: string; capabilities: string[] }
  | { type: "pong" }
  | { type: "waveFrame"; t_s: number; probes_eta_m: number[] }
  | { type: "calibrationProgress"; stage: string; progress_pct: number }
  | { type: "error"; message: string };

export type LemEngineWsClientMessage =
  | {
      type: "subscribeWave";
      interval_ms?: number;
      probes_x_m?: number[];
      probes_xy_m?: [number, number][];
      hm0_reel_m?: number;
      tp_reel_s?: number;
      gamma?: number;
      direction_deg?: number;
      beta_deg?: number;
      scale_denominator?: number;
      water_depth_modele_m?: number;
      basin_length_m?: number;
      basin_width_m?: number;
      parois?: WallType;
      kr?: number;
    }
  | { type: "unsubscribeWave" }
  | { type: "ping" };

// =========================================================================
// WAVE 2B-3 — Option A V2 DTOs (1:1 mirror of crates/engine/src/dto.rs)
// Strict nullability (`number | null`): never coerce missing inputs to `0`.
// =========================================================================

export type ProbeRoleDto =
  | "large_reference"
  | "incident_reflechi"
  | "pied_ouvrage"
  | "oblique2d"
  | "libre";

export type SensorPlanPresetDto =
  | "rampe_canal1d"
  | "reseau_oblique2d"
  | "profil_musoir"
  | "mixte_caisson";

export type ProbeTypeDto =
  | {
      kind: "sonde_resistive";
      id: string;
      x_m: number;
      y_m: number;
      role?: ProbeRoleDto | null;
    }
  | {
      kind: "capteur_pression_wall";
      id: string;
      x_m: number;
      z_m: number;
    }
  | {
      kind: "bac_franchissement";
      id: string;
      x_m: number;
      y_m: number;
      largeur_m: number;
    };

export interface BasinEnclosureMetaDto {
  id: string;
  label: string;
  provenance: ProvenanceMarker;
  longueur_m: number;
  largeur_m: number;
  profondeur_m: number;
  scale_denominator: number;
  parois: WallType;
  directionnel: boolean;
  obliquite_min_deg: number;
  obliquite_max_deg: number;
  x_utile_max_m: number;
  demi_largeur_utile_m: number;
  x_absorbeur_debut_m: number;
  largeur_amortisseur_lateral_m: number;
}

export interface SensorPlanPresetMetaDto {
  id: SensorPlanPresetDto;
  label: string;
  sensors: ProbeTypeDto[];
}

export type BasinEnclosureRequestDto =
  | { kind: "lem_n01_musoir" }
  | { kind: "lem_n02" }
  | { kind: "lem_canal2d_hydra"; echelle?: number | null }
  | { kind: "lem_bassin3d_26x19"; echelle?: number | null }
  | { kind: "lem_bassin3d_34x19"; echelle?: number | null }
  | {
      kind: "lem_canal2d";
      longueur_m: number;
      largeur_m: number;
      profondeur_m: number;
      echelle: number;
    }
  | {
      kind: "custom_basin";
      longueur_m: number;
      largeur_m: number;
      profondeur_m: number;
      echelle: number;
      parois: WallType;
      obliquite_max_deg: number;
      longueur_absorbeur_m: number;
    };

export type ArmorBlockTypeDto =
  | "antifer"
  | "cube_deux_couches"
  | "tetrapode"
  | "dolos"
  | "accropode"
  | "cube_une_couche"
  | "core_loc_ou_xbloc";

export type ConcreteZoneDto =
  | "tronc_deferlant"
  | "tronc_non_deferlant"
  | "musoir_deferlant"
  | "musoir_non_deferlant";

export type ConcreteEurotopRevetementDto =
  | "antifer"
  | "cubes_une_couche"
  | "cubes_deux_couches"
  | "accropode_i"
  | "monocouche_imbrique_avance"
  | "tetrapodes"
  | "dolos";

export type PileShapeDto = "circulaire" | "carre90" | "carre45";

export type WeirCrestShapeDto =
  | "crete_epaisse_arrondie"
  | "crete_epaisse_arrondie_parement_incline"
  | "crete_epaisse_arete_vive"
  | "evacuateur_terre"
  | "ogee_charge_de_projet";

export type StudyStructureDto =
  | {
      kind: "talus_enrochement";
      nom: string;
      cot_alpha: number;
      dn50_m?: number | null;
      delta?: number | null;
      permeabilite?: number | null;
      n_vagues?: number | null;
      sd_admissible?: number | null;
      rc_m?: number | null;
      revetement?: SlopeArmorType | null;
    }
  | {
      kind: "talus_blocs_beton";
      nom: string;
      cot_alpha: number;
      dn_m?: number | null;
      rho_beton: number;
      bloc: ArmorBlockTypeDto;
      zone: ConcreteZoneDto;
      nod_admissible: number;
      n_vagues?: number | null;
      rc_m?: number | null;
      revetement_eurotop: ConcreteEurotopRevetementDto;
    }
  | {
      kind: "caisson_composite";
      nom: string;
      d_berme_m: number;
      h_prime_m: number;
      h_c_m: number;
      largeur_b_m: number;
      largeur_berme_bm_m: number;
      w_eff_kn_par_m?: number | null;
      mu_frottement: number;
      regle_moins_15_deg: boolean;
      rho_roche_berme: number;
      reflexion_clapotis?: number | null;
      d50_sediment_m?: number | null;
    }
  | {
      kind: "pieu";
      nom: string;
      forme: PileShapeDto;
      diametre_m: number;
      rugosite_m: number;
      z_evaluation_m: number;
    }
  | {
      kind: "conduite_sous_marine";
      nom: string;
      diametre_m: number;
      enfouissement_initial_m: number;
      d50_sediment_m?: number | null;
    }
  | {
      kind: "barrage_deversoir";
      nom: string;
      largeur_m: number;
      hauteur_crete_p_m?: number | null;
      charge_h0_m: number;
      forme: WeirCrestShapeDto;
      coeff_c_impose?: number | null;
    }
  | {
      kind: "sablette_fond";
      nom: string;
      d50_sediment_m: number;
      rho_sediment: number;
      reflexion_r: number;
    }
  | { kind: "port_agitation"; nom: string }
  | { kind: "navire_tenue6_dof"; nom: string };

export interface BathymetrieLargePiedDto {
  d_large_m: number;
  d_toe_m: number;
  pente_avant_plage_tan?: number | null;
  k_d?: number | null;
}

export interface SeaStateV2Dto {
  hm0_m?: number | null;
  tp_s?: number | null;
  tm_minus_1_0_s?: number | null;
  tm_s?: number | null;
  beta_deg?: number | null;
  profondeur_toe_m?: number | null;
  hm0_ic95?: [number, number] | null;
  est_au_large: boolean;
  bathymetrie_transfert?: BathymetrieLargePiedDto | null;
  provenance_houle: ProvenanceMarker;
  source_houle?: string | null;
}

export interface StudyEvaluateRequest {
  id: string;
  titre: string;
  structure: StudyStructureDto;
  etat_mer: SeaStateV2Dto;
  q_admissible_l_s_m?: number | null;
  sf_caisson_min?: number | null;
  duree_affouillement_s?: number | null;
  niveau_surete?: SafetyLevel | null;
  include_clash_analogues?: boolean | null;
  clash_query?: ClashAnaloguesRequest | null;
}

export interface PlageDto {
  min: number;
  max: number;
  niveau_confiance: number;
}

export interface PropagationPiedDto {
  l_0_m: number;
  l_toe_m: number;
  beta_toe_deg: number;
  k_r: number;
  k_s_lin_large: number;
  k_s_lin_toe: number;
  k_s_shuto: number;
  h_0_m: number;
  h_0_prime_m: number;
  h_1_3_toe_m: number;
  h_max_toe_m: number;
  h_b_goda_2010_m: number;
  t_m_minus_1_0_s: number;
  q_b: number;
}

export interface DeanDiagnosticDto {
  ursell: number;
  l_lin_m: number;
  ratio_l_d: number;
  seuil_fenton_mckee: number;
  avis_non_lineaire: boolean;
  bascule_non_lineaire_obligatoire: boolean;
  theorie_recommandee: string;
}

export interface IndicateursCaissonV2Dto {
  p1_kpa: number;
  alpha_2: number;
  alpha_i: number;
  p_total_kn_par_m: number;
  u_total_kn_par_m: number;
  sf_glissement: number | null;
  sf_renversement: number | null;
  berme_ns: number | null;
  berme_dn50_m: number | null;
  berme_m50_t: number | null;
  gamma_beta_vertical: number;
  clapotis_shields_pied_ratio: number | null;
  clapotis_shields_noeud_ratio: number | null;
}

export interface IndicateursAffouillementV2Dto {
  kc: number;
  s_m_m: number | null;
  ratio_shields: number | null;
  echelle_temps_s: number | null;
  en_mouvement: boolean | null;
}

export type StudyVerdictV2 = "TIENT" | "NE TIENT PAS" | "calculé, sans seuil" | "SANS_SEUIL";

export interface StudyEngineeringResultDto {
  valeur: number;
  unite: string;
  plage_min: number;
  plage_max: number;
  niveau_confiance: number;
  verdict: StudyVerdictV2;
  presentable: boolean;
  provenance: ProvenanceRef;
  biais: string[];
  manques: string[];
}

export interface StudyEvaluateResponse {
  id: string;
  titre: string;
  domaine: string;
  capacite_status: "calculable" | "estimation_non_disponible" | string;
  modules: string[];
  est_presentable: boolean;
  verdict: StudyVerdictV2;
  plage?: PlageDto;
  biais: string[];
  manques: string[];
  entrees_non_verifiees: string[];
  provenances: ProvenanceRef[];
  message_indisponibilite?: string;
  surverse?: StudyEngineeringResultDto;
  grandeur_principale?: StudyEngineeringResultDto;
  propagation?: PropagationPiedDto;
  dean?: DeanDiagnosticDto;
  caisson?: IndicateursCaissonV2Dto;
  affouillement?: IndicateursAffouillementV2Dto;
  clash?: ClashAnaloguesResponse;
}

export type ExportFormatDto = "txt" | "json";

export interface StudyExportRequest {
  titre: string;
  horodatage: string;
  evaluation: StudyEvaluateRequest;
  format?: ExportFormatDto | null;
  allow_non_verifie_draft?: boolean | null;
}

export interface StudyExportResponse {
  nom_fichier: string;
  statut_domaine: string;
  est_presentable: boolean;
  bloque_par_r04: boolean;
  est_brouillon_nv: boolean;
  raison_blocage_r04?: string;
  entrees_non_verifiees: string[];
  manques: string[];
  verdict_global: StudyVerdictV2;
  format: ExportFormatDto;
  contenu_texte: string;
  indicateurs: Record<string, string>;
  evaluation: StudyEvaluateResponse;
}

export interface StudyExportBlockedResponse {
  error: "r04_blocked" | string;
  message: string;
  bloque_par_r04: boolean;
  est_presentable: boolean;
  entrees_non_verifiees: string[];
  manques: string[];
}

export type ClashKernelModeDto = "gaussien" | "inverse_carre" | "uniforme";
export type ClashPoolModeDto = "wf_fiable_seulement" | "tout_corpus";
export type ClashEnvelopeStatusDto =
  | "in_domain"
  | "marginal"
  | "extrapolated"
  | "out_of_domain";

export interface ClashAnaloguesRequest {
  hm0_toe_m: number;
  tm_m1_0_toe_s: number;
  beta_deg: number;
  h_m: number;
  ht_m: number;
  bt_m: number;
  hb_m: number;
  b_berm_m: number;
  rc_m: number;
  ac_m: number;
  gc_m: number;
  cotad: number;
  cotaincl: number;
  gf: number;
  k?: number | null;
  kernel?: ClashKernelModeDto | null;
  pool?: ClashPoolModeDto | null;
  exclude_reference_id?: number | null;
}

export interface ClashAnalogueMatchDto {
  id: number;
  test_name: string;
  reference_id: number;
  reference_citation: string | null;
  wf_pool_eligible: boolean;
  distance: number;
  poids_noyau: number;
  log10_q_star: number;
  q_obs_m3_s_m: number;
  q_reechelle_m3_s_m: number;
}

export interface ClashAnaloguesResponse {
  corpus_rows: number;
  wf_pool_rows: number;
  k: number;
  kernel: ClashKernelModeDto;
  pool: ClashPoolModeDto;
  envelope: ClashEnvelopeStatusDto;
  est_presentable: boolean;
  q_median_m3_s_m: number | null;
  quantiles_q_m3_s_m: [number, number, number, number, number] | null;
  quantiles_log10_q_star: [number, number, number, number, number];
  d_min: number;
  d_mean: number;
  bandwidth: number;
  analogues: ClashAnalogueMatchDto[];
  provenance: ProvenanceRef;
  diagnostic: string;
}

export interface QuasiSingularPairDto {
  index_i: number;
  index_j: number;
  min_sin2_kx_dx: number;
}

export interface ProbeOutOfBoundsDto {
  id: string;
  x_m: number;
  y_m: number;
}

export interface LimitesBatteursDto {
  x_batteur_m: number;
  obliquite_min_deg: number;
  obliquite_max_deg: number;
  x_utile_max_m: number;
  demi_largeur_utile_m: number;
  directionnel: boolean;
}

export interface ZonesAmortissementDto {
  x_absorbeur_debut_m: number;
  longueur_absorbeur_m: number;
  largeur_amortisseur_lateral_m: number;
  kr_nominal_absorbeur: number;
}

export interface ProbeConditioningDto {
  nb_sondes: number;
  beta_deg: number;
  det_norm_min: number;
  det_norm_moy: number;
  frequences_testees_hz: number[];
  frequences_singulieres_hz: number[];
  paires_quasi_singulieres: QuasiSingularPairDto[];
  est_exploitable: boolean;
  sans_singularite: boolean;
}

export interface ProbeCheckRequest {
  enclosure?: BasinEnclosureRequestDto | null;
  probes?: ProbeTypeDto[] | null;
  preset?: SensorPlanPresetDto | null;
  x_ouvrage_m?: number | null;
  water_depth_m?: number | null;
  f_min_hz: number;
  f_max_hz: number;
  beta_deg: number;
  n_freq?: number | null;
}

export interface ProbeCheckResponse {
  conditioning: ProbeConditioningDto;
  hors_veine_utile: ProbeOutOfBoundsDto[];
  sensors: ProbeTypeDto[];
  enclosure_provenance?: ProvenanceMarker;
  limites_batteurs?: LimitesBatteursDto;
  zones_amortissement?: ZonesAmortissementDto;
  provenance: ProvenanceRef;
}

export interface SeparateV2Request {
  enclosure?: BasinEnclosureRequestDto | null;
  probes?: ProbeTypeDto[] | null;
  probes_x_m?: number[] | null;
  probes_y_m?: number[] | null;
  preset?: SensorPlanPresetDto | null;
  x_ouvrage_m?: number | null;
  eta_series: number[][];
  dt_s: number;
  water_depth_m: number;
  beta_deg: number;
  f_min_hz?: number | null;
  f_max_hz?: number | null;
}

export interface SeparateV2Response {
  freqs_hz: number[];
  s_inc: number[];
  s_ref: number[];
  kr_f: number[];
  kr_global: number;
  singular_masked_bins: number[];
  hm0_inc_m: number;
  hm0_ref_m: number;
  nb_sondes: number;
  beta_deg: number;
  conditioning: ProbeConditioningDto;
  provenance: ProvenanceRef;
}

export interface CopernicusReturnLevelV2Dto {
  return_period_years: number;
  hs_m: number;
  ci95_m?: [number, number];
}

export interface CopernicusSiteV2Dto {
  id: string;
  label: string;
  status: string;
  provenance_tag: string;
  provenance: ProvenanceRef;
  lat: number | null;
  lon: number | null;
  dist_km: number | null;
  t0?: string;
  t1?: string;
  n_years: number | null;
  n_valid_records: number | null;
  n_sea_points: number | null;
  n_land_points: number | null;
  threshold_p97_5_m: number | null;
  n_peaks: number | null;
  xi: number | null;
  sigma: number | null;
  hs_max_m?: number;
  vtm02_available: boolean;
  vtm02_mean_s: number | null;
  vtm10_available: boolean;
  vtm10_mean_s: number | null;
  dm_mean_deg?: number;
  rho_hs_tp?: number;
  legacy_tp_power_law_r2: number | null;
  tp_power_law_deprecation_note?: string;
  return_levels: CopernicusReturnLevelV2Dto[];
  tp_conditional_by_hs: Record<string, unknown>[];
  joint_sector_stats: Record<string, unknown>[];
}

export interface CopernicusDatasetsV2Response {
  schema_version: string;
  dataset_id: string;
  dataset_product: string;
  available_variables: string[];
  missing_variables: string[];
  sites: CopernicusSiteV2Dto[];
  larhat_extremes_reconciliation: Record<string, unknown>;
  provenance: ProvenanceRef;
}

// =========================================================================
// V3 ENGINEERING ENDPOINTS (METOCEAN POT/GPD, BATHYMETRY 1D, MULTILAYER, NLSW 1D)
// =========================================================================

export type MetoceanAnalyzeMode =
  | "table_csv"
  | "timeseries_csv"
  | "netcdf_upload"
  | "local_netcdf";

export interface MetoceanAnalyzeRequest {
  mode: MetoceanAnalyzeMode;
  filename?: string | null;
  content_text?: string | null;
  content_base64?: string | null;
  local_site_id?: string | null;
  seuil_quantile?: number | null;
  seuil_fixe_m?: number | null;
  delai_independance_h?: number | null;
  secteur_min_deg?: number | null;
  secteur_max_deg?: number | null;
  dt_defaut_s?: number | null;
}

export interface CasTempeteImporteDto {
  code: string;
  periode_retour_ans: number | null;
  hm0_m: number;
  ic95_m: [number, number] | null;
  tp_s: number;
  tm_minus_1_0_s: number | null;
  tm_s: number | null;
  periodes_estimees_jonswap: boolean;
  direction_deg: number | null;
  niveau_zh_m: number;
  duree_min: number | null;
  provenance: ProvenanceRef;
}

export interface SecteurRoseHouleDto {
  index: number;
  label: string;
  azimut_centre_deg: number;
  count: number;
  frequence_pct: number;
  hm0_moyen_m: number;
  hm0_max_m: number;
}

export interface TrancheConditionnelleTpDto {
  hs_min_m: number;
  hs_max_m: number;
  count: number;
  hs_moyen_m: number;
  tp_p10_s: number | null;
  tp_p50_s: number | null;
  tp_p90_s: number | null;
  ratio_tm10_tp: number | null;
  ratio_tm02_tp: number | null;
}

export interface AjustementGpdDto {
  seuil_u_m: number;
  xi: number;
  sigma: number;
  n_pics: number;
  lambda_annuel: number;
  methode: string;
  log_vraisemblance: number;
}

export interface NiveauRetourPotDto {
  periode_retour_ans: number;
  hm0_m: number;
  ic95_m: [number, number] | null;
  tp_cond_p10_s: number | null;
  tp_cond_p50_s: number | null;
  tp_cond_p90_s: number | null;
  tm10_estime_s: number | null;
  tm02_estime_s: number | null;
}

export interface AnalyseMetoceanPotDto {
  n_total: number;
  n_valides: number;
  n_apres_filtre_secteur: number;
  duree_annees: number;
  hm0_moyen_m: number;
  hm0_max_m: number;
  hm0_max_dir_deg: number | null;
  rose_houles: SecteurRoseHouleDto[];
  tranches_tp: TrancheConditionnelleTpDto[];
  gpd: AjustementGpdDto;
  bootstrap_converged: boolean;
  niveaux_retour: NiveauRetourPotDto[];
}

export interface MetoceanAnalyzeResponse {
  mode_effectif: "table_csv" | "pot_gpd" | string;
  source: string;
  provenance: ProvenanceRef;
  cas_tempetes: CasTempeteImporteDto[];
  analyse: AnalyseMetoceanPotDto | null;
  notes: string[];
}

export interface BathymetryPointDto {
  x_m: number;
  z_fond_zh_m: number;
}

export interface BathymetryPropagateRequest {
  hm0_large_m: number;
  tp_s: number;
  tm_minus_1_0_s?: number | null;
  azimut_houle_deg: number;
  azimut_normale_ouvrage_deg: number;
  niveau_zh_m: number;
  k_diffraction?: number | null;
  points: BathymetryPointDto[];
}

export interface BathymetryStationDto {
  x_m: number;
  z_fond_zh_m: number;
  d_m: number;
  pente_locale_tan: number;
  hm0_m: number;
  h_max_m: number;
  beta_deg: number;
  longueur_onde_m: number;
  ks: number;
  kr: number;
  ursell: number;
  est_deferle: boolean;
}

export interface BathymetryPropagateResponse {
  beta_large_deg: number;
  d_large_m: number;
  d_pied_m: number;
  hm0_pied_m: number;
  h_max_pied_m: number;
  beta_pied_deg: number;
  tm_minus_1_0_s: number;
  pente_locale_pied_tan: number;
  nb_stations_deferlantes: number;
  stations: BathymetryStationDto[];
  provenance: ProvenanceRef;
}

export type MateriauCarapaceDto =
  | {
      kind: "enrochement";
      rho_roche_kg_m3: number;
      dn50_m: number;
      permeabilite_p: number;
      sd_admissible: number;
      revetement_eurotop?: string | null;
    }
  | {
      kind: "bloc_beton";
      bloc: ArmorBlockTypeDto;
      zone: ConcreteZoneDto;
      rho_beton_kg_m3: number;
      dn_m: number;
      nod_admissible: number;
      revetement_eurotop: ConcreteEurotopRevetementDto;
    };

export interface SpecCoupeDigueMulticoucheDto {
  nom: string;
  cote_fond_pied_zh_m: number;
  niveau_eau_zh_m: number;
  rho_eau_mer_kg_m3: number;
  cot_alpha_ext: number;
  nb_couches_carapace: number;
  berme_largeur_b_m: number;
  berme_profondeur_hb_m: number;
  carapace: MateriauCarapaceDto;
  sous_couche_dn50_m: number;
  sous_couche_rho_kg_m3: number;
  sous_couche_nb_couches: number;
  noyau_dn50_m: number;
  noyau_rho_kg_m3: number;
  noyau_porosite_nv: number;
  butee_largeur_bt_m: number;
  butee_epaisseur_m: number;
  butee_dn50_m: number;
  butee_rho_kg_m3: number;
  butee_nod_admissible: number;
  revanche_carapace_ac_m: number;
  revanche_mur_rc_m: number;
  largeur_crete_gc_m: number;
  largeur_mur_m: number;
  rho_beton_mur_kg_m3: number;
  cot_alpha_int: number;
  dn50_int_m: number;
  rho_roche_int_kg_m3: number;
}

export interface SollicitationPiedCoupeDto {
  hm0_pied_m: number;
  tp_s: number;
  tm_minus_1_0_s: number;
  tm_s: number;
  beta_deg: number;
  n_vagues: number;
  q_admissible_l_s_m: number | null;
  niveau_surete: SafetyLevel;
  echelle_modele_denom: number;
  rho_eau_bassin_kg_m3?: number | null;
}

export interface MultilayerStructureRequest {
  spec?: SpecCoupeDigueMulticoucheDto | null;
  sollicitation: SollicitationPiedCoupeDto;
  predimensionner_filtre_butee?: boolean | null;
  include_clash_analogues?: boolean | null;
}

export interface PolygoneCouche2DDto {
  id: string;
  label: string;
  points_xz_m: [number, number][];
  epaisseur_normale_m: number;
  aire_m2_par_ml: number;
  tonnage_apparent_t_par_ml: number;
}

export interface VerificationFiltreDto {
  ratio_masse_carapace_filtre: number;
  ratio_dn_carapace_filtre: number;
  conforme: boolean;
  detail: string;
}

export interface VerificationButeePiedDto {
  ht_m: number;
  hm_m: number;
  ratio_ht_sur_h: number;
  ns_capacite: number | null;
  dn50_requis_m: number | null;
  masse_requise_t: number | null;
  ratio_bt_sur_dn: number;
  tient: boolean | null;
  message: string;
}

export interface FicheMaquetteFroudeDto {
  echelle_denom: number;
  rho_eau_mer_kg_m3: number;
  rho_eau_bassin_kg_m3: number;
  delta_proto: number;
  delta_modele: number;
  facteur_correction_masse_densite: number;
  dn_carapace_modele_cm: number;
  masse_carapace_proto_t: number;
  masse_carapace_modele_g: number;
  masse_sous_couche_modele_g: number;
  masse_butee_modele_g: number;
  hauteur_totale_modele_cm: number;
  emprise_base_modele_cm: number;
  revanche_rc_modele_cm: number;
}

export interface EvaluationCoupeMulticoucheDto {
  profondeur_pied_m: number;
  hauteur_totale_m: number;
  emprise_base_m: number;
  epaisseur_carapace_m: number;
  epaisseur_sous_couche_m: number;
  masse_carapace_unitaire_t: number;
  dn_carapace_requis_m: number | null;
  masse_carapace_requise_t: number | null;
  carapace_tient: boolean | null;
  carapace_message: string;
  filtre: VerificationFiltreDto;
  butee: VerificationButeePiedDto;
  q_eurotop_moyen_l_s_m: number | null;
  q_eurotop_design_l_s_m: number | null;
  ru_2pct_eurotop_m: number | null;
  franchissement_tient: boolean | null;
  franchissement_message: string;
  gamma_f: number;
  gamma_b: number;
  verdict_global: string;
  polygones: PolygoneCouche2DDto[];
  maquette: FicheMaquetteFroudeDto;
}

export interface MultilayerStructureResponse {
  spec_effective: SpecCoupeDigueMulticoucheDto;
  evaluation: EvaluationCoupeMulticoucheDto;
  clash: ClashAnaloguesResponse | null;
  provenance: ProvenanceRef;
}

export interface SolverNlsw1dRequest {
  profondeur_pied_m: number;
  niveau_zh_m?: number | null;
  pente_avant_plage_tan?: number | null;
  cot_alpha_ouvrage: number;
  revanche_rc_m: number;
  largeur_crete_m?: number | null;
  hm0_m: number;
  tp_s: number;
  gamma_jonswap?: number | null;
  gamma_f_rugosite?: number | null;
  dn50_carapace_m?: number | null;
  coeff_frottement_fond?: number | null;
  regime?: "jonswap" | "reguliere" | null;
  duree_en_tp?: number | null;
  n_cells?: number | null;
  n_frames?: number | null;
}

export interface TrameNlsw1dDto {
  t_s: number;
  eta_zh_m: number[];
  h_m: number[];
  u_m_s: number[];
  x_front_runup_m: number;
  runup_m: number;
  q_crete_l_s_m: number;
}

export interface SolverNlsw1dResponse {
  duree_simulee_s: number;
  duree_analyse_s: number;
  nb_pas_temps: number;
  dx_m: number;
  x_pied_ouvrage_m: number;
  x_crete_debut_m: number;
  x_crete_fin_m: number;
  erreur_masse_relative: number;
  ru_max_m: number;
  ru_2pct_m: number;
  q_moyen_l_s_m: number;
  v_max_par_vague_l_m: number;
  nb_vagues_incidentes: number;
  nb_vagues_franchissantes: number;
  kr_estime: number;
  hm0_pied_simule_m: number;
  x_m: number[];
  z_fond_zh_m: number[];
  eta_max_zh_m: number[];
  eta_min_zh_m: number[];
  hm0_local_m: number[];
  t_serie_s: number[];
  runup_serie_m: number[];
  q_crete_serie_l_s_m: number[];
  eta_pied_serie_m: number[];
  frames: TrameNlsw1dDto[];
  provenance: ProvenanceRef;
}

// =========================================================================
// V3.2 — 1:1 Multi-Structure 2DH Spatial Domain Solver (JSON + Zero-Copy Binary LEM2)
// =========================================================================

export type TypeProjetHydrauliqueDto =
  | "port_maritime"
  | "littoral_plage"
  | "station_dessalement"
  | "barrage_hydraulique";

export type FamilleOuvrage2DDto =
  | "digue_talus"
  | "digue_caisson"
  | "quai_jarlan"
  | "quai_pieux_talus"
  | "quai_plein"
  | "epi_brise_lames"
  | "plage_absorbante"
  | "prise_dessalement"
  | "barrage_deversoir";

export type ClasseNavirePortuaireDto =
  | "porte_conteneurs_400m"
  | "methanier_295m"
  | "vraquier_225m"
  | "roro_190m";

export interface Domain2DJaugeDto {
  id: number;
  x_m: number;
  z_m: number;
}

export interface Domain2DJaugeMesureDto {
  id: number;
  eta_zh_m: number;
  hm0_m?: number | null;
  energie_j_m2?: number | null;
}

export interface Domain2DOuvrageDto {
  id: string;
  label: string;
  famille: FamilleOuvrage2DDto;
  cx_m: number;
  cz_m: number;
  longueur_m: number;
  largeur_m: number;
  angle_deg: number;
  cote_crete_m: number;
  cot_alpha?: number;
  dn50_m?: number;
  kd_hudson?: number;
  porosite?: number;
  souille_dragage_m?: number | null;
  sommets_xz?: [number, number][];
  rayon_conge_m?: number;
}

export interface Domain2DNavireRequestDto {
  classe: ClasseNavirePortuaireDto;
  quai_id: string;
  amarrage_mou_pct?: number;
  nb_aussieres?: number;
}

export interface SourceTerrainDto {
  readonly nom: string;
  readonly texte: string;
  readonly controle?: { readonly nom: string; readonly texte: string };
}

export interface BilanControleTerrainDto {
  readonly nom: string;
  readonly sha256: string;
  readonly source: string;
  readonly date_leve: string;
  readonly repere_horizontal: string;
  readonly rattachement_zh: string;
  readonly origine_controles: string;
  readonly tolerance_m: number;
  readonly nb_profil: number;
  readonly nb_temoins: number;
  readonly hors_tolerance: number;
  readonly biais_m: number;
  readonly rmse_m: number;
  readonly max_abs_m: number;
  readonly id_max: string;
}

export interface EcartTerrainDto {
  readonly id: string;
  readonly x_m: number;
  readonly z_m: number;
  readonly cote_zh_m: number;
  readonly grille_zh_m: number;
  readonly ecart_m: number;
  readonly hors_tolerance: boolean;
}

export interface ReferenceTerrainDto {
  readonly nom: string;
  readonly sha256: string;
  readonly nx: number;
  readonly nz: number;
  readonly centre_x_m: number;
  readonly centre_z_m: number;
  readonly largeur_m: number;
  readonly longueur_m: number;
  readonly min_zh_m: number;
  readonly max_zh_m: number;
  readonly profondeur_large_zh_m: number;
  readonly controle?: BilanControleTerrainDto;
}

export interface ApercuTerrainDto {
  readonly reference: ReferenceTerrainDto;
  readonly cotes_zh_m: readonly number[];
  readonly ecarts?: readonly EcartTerrainDto[];
}

export interface Domain2DSimulateRequestDto {
  terrain?: SourceTerrainDto;
  type_projet: TypeProjetHydrauliqueDto;
  largeur_domaine_x_m: number;
  longueur_domaine_z_m: number;
  profondeur_large_m: number;
  cote_rivage_m: number;
  profondeur_bassin_port_m: number;
  hm0_large_m: number;
  tp_s: number;
  dir_houle_deg: number;
  niveau_eau_zh_m: number;
  resolution_grille?: number;
  nb_pas_temps?: number;
  ouvrages: Domain2DOuvrageDto[];
  navire?: Domain2DNavireRequestDto | null;
  celeris_session_id?: string;
  celeris_step_only?: boolean;
  celeris_substeps?: number;
  jauges?: Domain2DJaugeDto[];
}

export interface Domain2DOuvrageBilanDto {
  id: string;
  label: string;
  famille: FamilleOuvrage2DDto;
  profondeur_debut_m: number;
  profondeur_fin_m: number;
  profondeur_moyenne_m: number;
  emprise_fond_max_m: number;
  volume_estime_m3: number;
  hs_incidente_m: number;
  hs_abritee_m: number;
  kr_effectif: number;
  energie_dissipee_pct: number;
  force_max_kn_par_m: number;
  q_franchissement_l_s_m: number;
  dn50_requis_m: number;
  sf_glissement: number;
  sf_renversement: number;
  affouillement_pied_m: number;
  taux_utilisation: number;
  verdict: string;
  alerte_physique: string | null;
}

export interface Domain2DNavireBilanDto {
  quai_id: string;
  classe: ClasseNavirePortuaireDto;
  profondeur_poste_m: number;
  tirant_eau_m: number;
  pied_pilote_ok: boolean;
  hs_poste_m: number;
  hs_adm_pianc_m: number;
  roulis_max_deg: number;
  tangage_max_deg: number;
  pilonnement_max_m: number;
  cavalement_max_m: number;
  embardee_max_m: number;
  lacet_max_deg: number;
  tension_max_kn: number;
  tension_mbl_pct: number;
  mbl_kn?: number | null;
  compression_defense_kn: number;
  verdict: string;
}

export interface SpatialRevisionRef {
  etude_id: string;
  numero: number;
  sha256: string;
}

export interface SpatialStudyMetadata {
  titre: string;
  site_id: string;
  variante: string;
  seuil_hm0_m: number | null;
}

export interface SpatialStudyInput extends SpatialStudyMetadata {
  domaine: Domain2DSimulateRequestDto;
  carapaces: string[];
  libelles_jauges: string[];
}

export interface SpatialStudyRecord {
  revision: SpatialRevisionRef;
  dossier: {
    schema: number;
    moteur: string;
    terrain: ReferenceTerrainDto | null;
    etude: SpatialStudyInput;
  };
}

export interface SpatialStudyIndex {
  revisions: (SpatialStudyMetadata & {
    revision: SpatialRevisionRef;
    cree_ms: number;
    hm0_large_m: number;
  })[];
  illisibles: number;
}

export interface CelerisStepRequest {
  revision?: SpatialRevisionRef;
  celeris_session_id: string;
  celeris_frame: number;
  temps_final_s: number;
  celeris_step_only: true;
  celeris_substeps: number;
}

export interface Domain2DHeaderDto {
  revision?: SpatialRevisionRef;
  terrain?: ReferenceTerrainDto;
  celeris_session_id?: string;
  celeris_frame?: number;
  nx: number;
  nz: number;
  x_min_m: number;
  x_max_m: number;
  z_min_m: number;
  z_max_m: number;
  dx_m: number;
  dz_m: number;
  temps_final_s: number;
  bilans_ouvrages: Domain2DOuvrageBilanDto[];
  bilan_navire: Domain2DNavireBilanDto | null;
  mesures_jauges?: Domain2DJaugeMesureDto[];
  pose_navire_6dof?: [number, number, number, number, number, number, number, number] | null;
  provenance: ProvenanceRef;
}

export interface Domain2DBinaryResult {
  header: Domain2DHeaderDto;
  zb_fond_m: Float32Array;
  hs_champ_m: Float32Array;
  eta_inst_m: Float32Array;
  vitesse_m_s: Float32Array;
  deferlement_masque: Float32Array;
  /** Composante zonale de vitesse `u_x(x,z,t)` (m/s) issue du flux temps réel `LEM3` Celeris. */
  u_x_m_s?: Float32Array;
  /** Composante méridienne de vitesse `u_z(x,z,t)` (m/s) issue du flux temps réel `LEM3` Celeris. */
  u_z_m_s?: Float32Array;
  /** Champ d'écume advecté persistant `F_foam(x,z,t)` borné dans `[0, 1]` (`LEM3` Celeris). */
  ecume_intensite?: Float32Array;
  /** Champ d'ondes longues / seiche passe-bas `eta_seiche(x,z,t)` (m) issu du 7e plan binaire `LEM3`. */
  etaSeicheGrid?: Float32Array;
  /** Indique si le paquet provient du solveur dispersif à phase résolue `LEM3` (`0x334D454C`). */
  is_lem3_celeris?: boolean;
}

// =========================================================================
// V4 — T6 Flat-Bed 20-Probe Non-Reflecting Spectral Benchmark & T7 olaFlow Export
// =========================================================================

/** POST /api/solver/flatbed-20probes */
export interface Flatbed20ProbesRequestDto {
  profondeur_d0_m?: number;
  hm0_cible_m?: number;
  tp_s?: number;
  gamma_jonswap?: number;
  nb_sondes?: number;
  espacement_sondes_m?: number | null;
  duree_analyse_en_tp?: number;
  mode_diffusif_lax_temoin?: boolean;
}

export interface FlatbedProbeSampleDto {
  id: number;
  label: string;
  abscisse_x_m: number;
  distance_en_lp: number;
  m0_m2: number;
  hm0_mesure_m: number;
  energie_j_m2: number;
  ecart_hm0_pct: number;
  ecart_energie_pct: number;
}

export interface Flatbed20ProbesResponseDto {
  profondeur_d0_m: number;
  tp_s: number;
  gamma_jonswap: number;
  longueur_onde_pic_m: number;
  dx_m: number;
  dt_s: number;
  nb_pas_temps: number;
  hm0_cible_m: number;
  energie_cible_j_m2: number;
  hm0_moyen_m: number;
  energie_moyenne_j_m2: number;
  dispersion_inter_sondes_hm0_pct: number;
  derive_energie_g1_gn_pct: number;
  coeff_reflexion_kr: number;
  en_bonne_position: boolean;
  sondes: FlatbedProbeSampleDto[];
  provenance: ProvenanceRef;
}

/** POST /api/export/olaflow-case */
export interface OlaFlowCaseExportRequestDto {
  project_name?: string | null;
  hm0_large_m: number;
  tp_s: number;
  dir_houle_deg?: number;
  gamma_jonswap?: number;
  profondeur_large_m: number;
  niveau_eau_zh_m?: number;
  largeur_domaine_x_m?: number | null;
  longueur_domaine_z_m?: number | null;
  x_min_m?: number | null;
  x_max_m?: number | null;
  y_min_m?: number | null;
  y_max_m?: number | null;
  z_min_m?: number | null;
  z_max_m?: number | null;
  dn50_carapace_m: number;
  porosite_carapace: number;
  cot_alpha: number;
  cote_crete_m: number;
  dn50_filtre_m?: number | null;
  porosite_filtre?: number | null;
  dn50_noyau_m?: number | null;
  porosite_noyau?: number | null;
  duree_simulation_s?: number | null;
  stl_ouvrage_nom?: string | null;
}

export interface OlaFlowGeneratedFileDto {
  relative_path: string;
  content: string;
}

export interface OlaFlowCaseExportResponseDto {
  project_slug: string;
  readme_instructions: string;
  files: OlaFlowGeneratedFileDto[];
  provenance: ProvenanceRef;
}

