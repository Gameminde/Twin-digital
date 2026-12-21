//! Contrats DTO sérialisés en JSON (`snake_case`) alignés 1:1 avec
//! `packages/types/src/lemEngine.ts`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Marqueurs de provenance `[V]/[L]/[C]/[F]/[M]/[NV]`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ProvenanceMarker {
    #[serde(rename = "[V]")]
    Verifie,
    #[serde(rename = "[L]")]
    Livre,
    #[serde(rename = "[C]")]
    Calcule,
    #[serde(rename = "[F]")]
    Fichier,
    #[serde(rename = "[M]")]
    Mesure,
    #[serde(rename = "[NV]")]
    NonVerifie,
}

impl ProvenanceMarker {
    #[must_use]
    pub fn from_niveau(niveau: lem_physics::Provenance) -> Self {
        match niveau {
            lem_physics::Provenance::Verifie => Self::Verifie,
            lem_physics::Provenance::Livre => Self::Livre,
            lem_physics::Provenance::Calcule => Self::Calcule,
            lem_physics::Provenance::Fichier => Self::Fichier,
            lem_physics::Provenance::NonVerifie => Self::NonVerifie,
        }
    }

    #[must_use]
    pub fn to_niveau(self) -> lem_physics::Provenance {
        match self {
            Self::Verifie => lem_physics::Provenance::Verifie,
            Self::Livre => lem_physics::Provenance::Livre,
            Self::Calcule | Self::Mesure => lem_physics::Provenance::Calcule,
            Self::Fichier => lem_physics::Provenance::Fichier,
            Self::NonVerifie => lem_physics::Provenance::NonVerifie,
        }
    }
}

/// Référence de provenance citable.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProvenanceRef {
    pub niveau: ProvenanceMarker,
    pub source: String,
    pub presentable: bool,
}

/// `GET /api/health`
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthResponse {
    pub status: String,
    pub service: String,
    pub version: String,
    pub capabilities: Vec<String>,
    pub timestamp_ms: u64,
}

/// Essai Djen Djen (`A-0..A-8`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DjenDjenEssaiDto {
    pub code: String,
    pub periode_retour_ans: u32,
    pub niveau_m: f64,
    pub hs_m: f64,
    pub tp_s: f64,
    pub direction_deg: f64,
    pub duree_min: u32,
    pub provenance: ProvenanceRef,
}

/// Niveau de retour sur un site algérien (`data/houle/`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlgerianSiteReturnLevelDto {
    pub return_period_years: u32,
    pub hs_m: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ci95_m: Option<[f64; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tp_power_law_s: Option<f64>,
}

/// Métadonnée et extrêmes d'un site algérien (`data/houle/`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlgerianSiteDto {
    pub id: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lat: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lon: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub distance_cote_km: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub t0: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub t1: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub n_years: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub n_peaks: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub threshold_m: Option<f64>,
    pub xi: Option<f64>,
    pub sigma: Option<f64>,
    pub bootstrap_converged: Option<bool>,
    pub correlation_tp_r: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hs_max_m: Option<f64>,
    pub has_netcdf: bool,
    pub return_levels: Vec<AlgerianSiteReturnLevelDto>,
    pub provenance: ProvenanceRef,
}

/// `GET /api/catalog`
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogResponse {
    pub djen_djen_essais: Vec<DjenDjenEssaiDto>,
    pub sites: Vec<AlgerianSiteDto>,
    pub provenance_notes: Vec<ProvenanceRef>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub enclosures: Option<Vec<BasinEnclosureMetaDto>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sensor_plan_presets: Option<Vec<SensorPlanPresetMetaDto>>,
}

/// Comportement des parois du bassin.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum WallType {
    Absorbantes,
    Reflechissantes,
}

impl From<WallType> for lem_scene::Parois {
    fn from(value: WallType) -> Self {
        match value {
            WallType::Absorbantes => lem_scene::Parois::Absorbantes,
            WallType::Reflechissantes => lem_scene::Parois::Reflechissantes,
        }
    }
}

impl From<lem_scene::Parois> for WallType {
    fn from(value: lem_scene::Parois) -> Self {
        match value {
            lem_scene::Parois::Absorbantes => WallType::Absorbantes,
            lem_scene::Parois::Reflechissantes => WallType::Reflechissantes,
        }
    }
}

/// Niveau de sûreté EurOtop.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SafetyLevel {
    Moyenne,
    Design,
}

/// `POST /api/froude/evaluate` — requête.
#[derive(Debug, Clone, Deserialize)]
pub struct FroudeEvaluateRequest {
    pub scale_denominator: f64,
    pub basin_length_m: f64,
    pub basin_width_m: f64,
    pub water_depth_modele_m: f64,
    pub niveau_eau_reel_m: Option<f64>,
    pub parois: Option<WallType>,
    pub hm0_reel_m: f64,
    pub tp_reel_s: f64,
    pub tm_minus_1_0_reel_s: Option<f64>,
    pub tm_reel_s: Option<f64>,
    pub cube_m: Option<f64>,
    pub cot_alpha: Option<f64>,
    pub revanche_m: Option<f64>,
    pub dn50_m: Option<f64>,
    pub delta: Option<f64>,
    pub n_vagues: Option<f64>,
    pub sd_admissible: Option<f64>,
    pub permeabilite: Option<f64>,
    pub q_admissible_l_s_m: Option<f64>,
    pub revetement: Option<String>,
    pub incidence_deg: Option<f64>,
    pub hm0_ic95_reel_m: Option<[f64; 2]>,
    pub niveau_surete: Option<SafetyLevel>,
    pub provenance_entrees: Option<BTreeMap<String, ProvenanceMarker>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScaleAlertDto {
    pub critere: String,
    pub detail: String,
    pub critique: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScaleAlertFlags {
    pub re_bloc_low: bool,
    pub bd_low: bool,
    pub wave_breaking: bool,
    pub surface_tension: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BilanSimilitudeDto {
    pub lambda: f64,
    pub lambda_t: f64,
    pub facteur_debit: f64,
    pub facteur_masse: f64,
    pub hm0_modele_m: f64,
    pub tp_modele_s: f64,
    pub rapport_h_sur_d: f64,
    pub nb_blocs_largeur: f64,
    pub reynolds_bloc: f64,
    pub alertes: Vec<ScaleAlertDto>,
    pub flags: ScaleAlertFlags,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineeringResultDto {
    pub valeur: f64,
    pub unite: String,
    pub plage_min: f64,
    pub plage_max: f64,
    pub niveau_confiance: f64,
    pub verdict: String,
    pub presentable: bool,
    pub provenance: ProvenanceRef,
    pub biais: Vec<String>,
    pub manques: Vec<String>,
}

/// Résultat d'une évaluation EurOtop ou Van der Meer sans valeurs inventées.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum EngineeringCalculationOutcome {
    Computed {
        result: EngineeringResultDto,
        manques: Vec<String>,
    },
    Incomplete {
        manques: Vec<String>,
    },
}

/// `POST /api/froude/evaluate` — réponse.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FroudeEvaluateResponse {
    pub bilan: BilanSimilitudeDto,
    pub flags: ScaleAlertFlags,
    pub eurotop: EngineeringCalculationOutcome,
    pub van_der_meer: EngineeringCalculationOutcome,
    pub traceability: Vec<ProvenanceRef>,
}

/// `POST /api/wave/spectrum` — requête.
#[derive(Debug, Clone, Deserialize)]
pub struct WaveSpectrumRequest {
    pub scale_denominator: f64,
    pub water_depth_modele_m: f64,
    pub basin_length_m: f64,
    pub basin_width_m: f64,
    pub parois: WallType,
    pub hm0_reel_m: f64,
    pub tp_reel_s: f64,
    pub gamma: Option<f64>,
    pub direction_deg: Option<f64>,
    /// Angle d'attaque oblique explicite β (deg, `-90° < β < 90°`) — prioritaire sur `direction_deg`.
    #[serde(default)]
    pub beta_deg: Option<f64>,
    pub kr: Option<f64>,
    pub nb_composantes: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WaveSpectrumComponentDto {
    pub amplitude: f64,
    pub k: f64,
    pub omega: f64,
    pub theta: f64,
    pub phase: f64,
    pub cx: f64,
    pub cy: f64,
}

/// `POST /api/wave/spectrum` — réponse.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WaveSpectrumResponse {
    pub composantes: Vec<WaveSpectrumComponentDto>,
    pub kr: f64,
    pub hm0_modele_m: f64,
    pub tp_modele_s: f64,
    pub hm0_reconstitue_m: f64,
    pub longueur_onde_pic_modele_m: f64,
    pub profondeur_modele_m: f64,
    pub longueur_modele_m: f64,
    pub largeur_modele_m: f64,
    pub parois: WallType,
    pub provenance: ProvenanceRef,
}

/// `POST /api/jumeau/mansard-funke` — requête.
#[derive(Debug, Clone, Deserialize)]
pub struct MansardFunkeRequest {
    pub probes_x_m: Vec<f64>,
    pub dt_s: f64,
    pub eta_series: Vec<Vec<f64>>,
    pub water_depth_m: f64,
    pub f_min_hz: Option<f64>,
    pub f_max_hz: Option<f64>,
}

/// `POST /api/jumeau/mansard-funke` — réponse.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MansardFunkeResponse {
    pub freqs_hz: Vec<f64>,
    pub s_inc: Vec<f64>,
    pub s_ref: Vec<f64>,
    pub kr_f: Vec<f64>,
    pub kr_global: f64,
    pub singular_masked_bins: Vec<usize>,
    pub hm0_inc_m: f64,
    pub hm0_ref_m: f64,
    pub provenance: ProvenanceRef,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IngestFormat {
    Csv,
    Tsv,
    Json,
    Netcdf,
    Ekinox,
    #[serde(rename = "ekinox-csv")]
    EkinoxCsv,
    Auto,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DetectedIngestFormat {
    Csv,
    Json,
    Netcdf,
    Ekinox,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LengthUnit {
    M,
    Cm,
    Mm,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PayloadEncoding {
    Utf8,
    Base64,
}

/// `POST /api/ingest/parse` — requête.
#[derive(Debug, Clone, Deserialize)]
pub struct IngestParseRequest {
    pub filename: Option<String>,
    pub format: Option<IngestFormat>,
    pub unit: Option<LengthUnit>,
    #[serde(default)]
    pub payload: Option<serde_json::Value>,
    #[serde(default)]
    pub path: Option<String>,
    pub encoding: Option<PayloadEncoding>,
    pub probes_x_m: Option<Vec<f64>>,
    pub dt_s: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IngestProbeSeriesDto {
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub x_m: Option<f64>,
    pub values_m: Vec<f64>,
}

/// `POST /api/ingest/parse` — réponse alignée sur `packages/types/src/lemEngine.ts`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IngestParseResponse {
    pub detected_format: DetectedIngestFormat,
    pub dt_s: f64,
    pub sample_count: usize,
    pub time_s: Vec<f64>,
    pub probes: Vec<IngestProbeSeriesDto>,
    pub metadata: BTreeMap<String, serde_json::Value>,
    pub warnings: Vec<String>,
    pub provenance: ProvenanceRef,
}

/// `POST /api/jumeau/calibrate` — requête.
#[derive(Debug, Clone, Deserialize)]
pub struct CalibrateJumeauRequest {
    pub parsed: Option<IngestParseResponse>,
    #[serde(alias = "parsed_or_raw_payload")]
    pub raw_payload: Option<String>,
    #[serde(default)]
    pub eta_series: Option<Vec<Vec<f64>>>,
    pub format: Option<IngestFormat>,
    pub unit: Option<LengthUnit>,
    pub probes_x_m: Vec<f64>,
    pub dt_s: Option<f64>,
    pub water_depth_m: f64,
    pub target_hs_m: f64,
    pub target_tp_s: f64,
    pub gamma: Option<f64>,
    #[serde(default)]
    pub initial_kr: Option<f64>,
    #[serde(default)]
    pub case_code: Option<String>,
    pub f_min_hz: Option<f64>,
    pub f_max_hz: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalibrationResidualsDto {
    pub rmse_m: f64,
    pub delta_hm0_pct: f64,
    pub delta_tp_pct: f64,
    pub within_3pct: bool,
}

/// `POST /api/jumeau/calibrate` — réponse.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalibrateJumeauResponse {
    pub time_s: Vec<f64>,
    pub measured_eta: Vec<f64>,
    pub reconstructed_eta: Vec<f64>,
    pub simulated_eta: Vec<f64>,
    pub residuals: CalibrationResidualsDto,
    pub calibrated_kr: f64,
    pub mansard_funke: MansardFunkeResponse,
    pub provenance: ProvenanceRef,
}

/// Erreur JSON 501 pour endpoints planifiés en M2.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotImplementedResponse {
    pub error: String,
    pub milestone: String,
    pub message: String,
}

/// Erreur JSON générique (`400`, `403`, `404`, `405`, `500`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ErrorResponse {
    pub error: String,
    pub message: String,
}

// =========================================================================
// WAVE 2B-2 — Contrats Option A V2 (`study`, `clash`, `basin`, `datasets`)
// Zéro `0.0` silencieux (`Option<f64>`), conversion explicite `beta_deg -> rad`.
// =========================================================================

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProbeRoleDto {
    LargeReference,
    IncidentReflechi,
    PiedOuvrage,
    Oblique2d,
    Libre,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SensorPlanPresetDto {
    RampeCanal1d,
    ReseauOblique2d,
    ProfilMusoir,
    MixteCaisson,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ProbeTypeDto {
    SondeResistive {
        id: String,
        x_m: f64,
        y_m: f64,
        #[serde(default)]
        role: Option<ProbeRoleDto>,
    },
    CapteurPressionWall {
        id: String,
        x_m: f64,
        z_m: f64,
    },
    BacFranchissement {
        id: String,
        x_m: f64,
        y_m: f64,
        largeur_m: f64,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BasinEnclosureMetaDto {
    pub id: String,
    pub label: String,
    pub provenance: ProvenanceMarker,
    pub longueur_m: f64,
    pub largeur_m: f64,
    pub profondeur_m: f64,
    pub scale_denominator: f64,
    pub parois: WallType,
    pub directionnel: bool,
    pub obliquite_min_deg: f64,
    pub obliquite_max_deg: f64,
    pub x_utile_max_m: f64,
    pub demi_largeur_utile_m: f64,
    pub x_absorbeur_debut_m: f64,
    pub largeur_amortisseur_lateral_m: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SensorPlanPresetMetaDto {
    pub id: SensorPlanPresetDto,
    pub label: String,
    pub sensors: Vec<ProbeTypeDto>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum BasinEnclosureRequestDto {
    LemN01Musoir,
    LemN02,
    LemCanal2dHydra {
        #[serde(default)]
        echelle: Option<f64>,
    },
    LemBassin3d26x19 {
        #[serde(default)]
        echelle: Option<f64>,
    },
    LemBassin3d34x19 {
        #[serde(default)]
        echelle: Option<f64>,
    },
    LemCanal2d {
        longueur_m: f64,
        largeur_m: f64,
        profondeur_m: f64,
        echelle: f64,
    },
    CustomBasin {
        longueur_m: f64,
        largeur_m: f64,
        profondeur_m: f64,
        echelle: f64,
        parois: WallType,
        obliquite_max_deg: f64,
        longueur_absorbeur_m: f64,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ArmorBlockTypeDto {
    Antifer,
    CubeDeuxCouches,
    Tetrapode,
    Dolos,
    Accropode,
    CubeUneCouche,
    CoreLocOuXbloc,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConcreteZoneDto {
    TroncDeferlant,
    TroncNonDeferlant,
    MusoirDeferlant,
    MusoirNonDeferlant,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConcreteEurotopRevetementDto {
    Antifer,
    CubesUneCouche,
    CubesDeuxCouches,
    AccropodeI,
    MonocoucheImbriqueAvance,
    Tetrapodes,
    Dolos,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PileShapeDto {
    Circulaire,
    Carre90,
    Carre45,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeirCrestShapeDto {
    CreteEpaisseArrondie,
    CreteEpaisseArrondieParementIncline,
    CreteEpaisseAreteVive,
    EvacuateurTerre,
    OgeeChargeDeProjet,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum StudyStructureDto {
    TalusEnrochement {
        nom: String,
        cot_alpha: f64,
        #[serde(default)]
        dn50_m: Option<f64>,
        #[serde(default)]
        delta: Option<f64>,
        #[serde(default)]
        permeabilite: Option<f64>,
        #[serde(default)]
        n_vagues: Option<f64>,
        #[serde(default)]
        sd_admissible: Option<f64>,
        #[serde(default)]
        rc_m: Option<f64>,
        #[serde(default)]
        revetement: Option<String>,
    },
    TalusBlocsBeton {
        nom: String,
        cot_alpha: f64,
        #[serde(default)]
        dn_m: Option<f64>,
        rho_beton: f64,
        bloc: ArmorBlockTypeDto,
        zone: ConcreteZoneDto,
        nod_admissible: f64,
        #[serde(default)]
        n_vagues: Option<usize>,
        #[serde(default)]
        rc_m: Option<f64>,
        revetement_eurotop: ConcreteEurotopRevetementDto,
    },
    CaissonComposite {
        nom: String,
        d_berme_m: f64,
        h_prime_m: f64,
        h_c_m: f64,
        largeur_b_m: f64,
        largeur_berme_bm_m: f64,
        #[serde(default)]
        w_eff_kn_par_m: Option<f64>,
        mu_frottement: f64,
        regle_moins_15_deg: bool,
        rho_roche_berme: f64,
        #[serde(default)]
        reflexion_clapotis: Option<f64>,
        #[serde(default)]
        d50_sediment_m: Option<f64>,
    },
    Pieu {
        nom: String,
        forme: PileShapeDto,
        diametre_m: f64,
        rugosite_m: f64,
        z_evaluation_m: f64,
    },
    ConduiteSousMarine {
        nom: String,
        diametre_m: f64,
        enfouissement_initial_m: f64,
        #[serde(default)]
        d50_sediment_m: Option<f64>,
    },
    BarrageDeversoir {
        nom: String,
        largeur_m: f64,
        #[serde(default)]
        hauteur_crete_p_m: Option<f64>,
        charge_h0_m: f64,
        forme: WeirCrestShapeDto,
        #[serde(default)]
        coeff_c_impose: Option<f64>,
    },
    SabletteFond {
        nom: String,
        d50_sediment_m: f64,
        rho_sediment: f64,
        reflexion_r: f64,
    },
    PortAgitation {
        nom: String,
    },
    NavireTenue6Dof {
        nom: String,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct BathymetrieLargePiedDto {
    pub d_large_m: f64,
    pub d_toe_m: f64,
    #[serde(default)]
    pub pente_avant_plage_tan: Option<f64>,
    #[serde(default)]
    pub k_d: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SeaStateV2Dto {
    #[serde(default)]
    pub hm0_m: Option<f64>,
    #[serde(default)]
    pub tp_s: Option<f64>,
    #[serde(default)]
    pub tm_minus_1_0_s: Option<f64>,
    #[serde(default)]
    pub tm_s: Option<f64>,
    #[serde(default)]
    pub beta_deg: Option<f64>,
    #[serde(default)]
    pub profondeur_toe_m: Option<f64>,
    #[serde(default)]
    pub hm0_ic95: Option<[f64; 2]>,
    pub est_au_large: bool,
    #[serde(default)]
    pub bathymetrie_transfert: Option<BathymetrieLargePiedDto>,
    pub provenance_houle: ProvenanceMarker,
    #[serde(default)]
    pub source_houle: Option<String>,
}

/// `POST /api/study/evaluate` — requête.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StudyEvaluateRequest {
    pub id: String,
    pub titre: String,
    pub structure: StudyStructureDto,
    pub etat_mer: SeaStateV2Dto,
    #[serde(default)]
    pub q_admissible_l_s_m: Option<f64>,
    #[serde(default)]
    pub sf_caisson_min: Option<f64>,
    #[serde(default)]
    pub duree_affouillement_s: Option<f64>,
    #[serde(default)]
    pub niveau_surete: Option<SafetyLevel>,
    #[serde(default)]
    pub include_clash_analogues: Option<bool>,
    #[serde(default)]
    pub clash_query: Option<ClashAnaloguesRequest>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlageDto {
    pub min: f64,
    pub max: f64,
    pub niveau_confiance: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PropagationPiedDto {
    pub l_0_m: f64,
    pub l_toe_m: f64,
    pub beta_toe_deg: f64,
    pub k_r: f64,
    pub k_s_lin_large: f64,
    pub k_s_lin_toe: f64,
    pub k_s_shuto: f64,
    pub h_0_m: f64,
    pub h_0_prime_m: f64,
    pub h_1_3_toe_m: f64,
    pub h_max_toe_m: f64,
    pub h_b_goda_2010_m: f64,
    pub t_m_minus_1_0_s: f64,
    pub q_b: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeanDiagnosticDto {
    pub ursell: f64,
    pub l_lin_m: f64,
    pub ratio_l_d: f64,
    pub seuil_fenton_mckee: f64,
    pub avis_non_lineaire: bool,
    pub bascule_non_lineaire_obligatoire: bool,
    pub theorie_recommandee: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IndicateursCaissonV2Dto {
    pub p1_kpa: f64,
    pub alpha_2: f64,
    pub alpha_i: f64,
    pub p_total_kn_par_m: f64,
    pub u_total_kn_par_m: f64,
    pub sf_glissement: Option<f64>,
    pub sf_renversement: Option<f64>,
    pub berme_ns: Option<f64>,
    pub berme_dn50_m: Option<f64>,
    pub berme_m50_t: Option<f64>,
    pub gamma_beta_vertical: f64,
    pub clapotis_shields_pied_ratio: Option<f64>,
    pub clapotis_shields_noeud_ratio: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IndicateursAffouillementV2Dto {
    pub kc: f64,
    pub s_m_m: Option<f64>,
    pub ratio_shields: Option<f64>,
    pub echelle_temps_s: Option<f64>,
    pub en_mouvement: Option<bool>,
}

/// `POST /api/study/evaluate` — réponse structurée.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudyEvaluateResponse {
    pub id: String,
    pub titre: String,
    pub domaine: String,
    pub capacite_status: String,
    pub modules: Vec<String>,
    pub est_presentable: bool,
    pub verdict: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plage: Option<PlageDto>,
    pub biais: Vec<String>,
    pub manques: Vec<String>,
    pub entrees_non_verifiees: Vec<String>,
    pub provenances: Vec<ProvenanceRef>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message_indisponibilite: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub surverse: Option<EngineeringResultDto>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub grandeur_principale: Option<EngineeringResultDto>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub propagation: Option<PropagationPiedDto>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dean: Option<DeanDiagnosticDto>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub caisson: Option<IndicateursCaissonV2Dto>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub affouillement: Option<IndicateursAffouillementV2Dto>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clash: Option<ClashAnaloguesResponse>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExportFormatDto {
    Txt,
    Json,
}

/// `POST /api/study/export` — requête.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StudyExportRequest {
    pub titre: String,
    pub horodatage: String,
    pub evaluation: StudyEvaluateRequest,
    #[serde(default)]
    pub format: Option<ExportFormatDto>,
    #[serde(default)]
    pub allow_non_verifie_draft: Option<bool>,
}

/// `POST /api/study/export` — réponse en cas de succès (`200 OK`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudyExportResponse {
    pub nom_fichier: String,
    pub statut_domaine: String,
    pub est_presentable: bool,
    pub bloque_par_r04: bool,
    pub est_brouillon_nv: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub raison_blocage_r04: Option<String>,
    pub entrees_non_verifiees: Vec<String>,
    pub manques: Vec<String>,
    pub verdict_global: String,
    pub format: ExportFormatDto,
    pub contenu_texte: String,
    pub indicateurs: BTreeMap<String, String>,
    pub evaluation: StudyEvaluateResponse,
}

/// `POST /api/study/export` — refus dur R-04 (`403 Forbidden`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudyExportBlockedResponse {
    pub error: String,
    pub message: String,
    pub bloque_par_r04: bool,
    pub est_presentable: bool,
    pub entrees_non_verifiees: Vec<String>,
    pub manques: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClashKernelModeDto {
    Gaussien,
    InverseCarre,
    Uniforme,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClashPoolModeDto {
    WfFiableSeulement,
    ToutCorpus,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClashEnvelopeStatusDto {
    InDomain,
    Marginal,
    Extrapolated,
    OutOfDomain,
}

/// `POST /api/clash/analogues` — requête 15 descripteurs.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClashAnaloguesRequest {
    pub hm0_toe_m: f64,
    pub tm_m1_0_toe_s: f64,
    pub beta_deg: f64,
    pub h_m: f64,
    pub ht_m: f64,
    pub bt_m: f64,
    pub hb_m: f64,
    pub b_berm_m: f64,
    pub rc_m: f64,
    pub ac_m: f64,
    pub gc_m: f64,
    pub cotad: f64,
    pub cotaincl: f64,
    pub gf: f64,
    #[serde(default)]
    pub k: Option<usize>,
    #[serde(default)]
    pub kernel: Option<ClashKernelModeDto>,
    #[serde(default)]
    pub pool: Option<ClashPoolModeDto>,
    #[serde(default)]
    pub exclude_reference_id: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClashAnalogueMatchDto {
    pub id: usize,
    pub test_name: String,
    pub reference_id: i32,
    pub reference_citation: Option<String>,
    pub wf_pool_eligible: bool,
    pub distance: f64,
    pub poids_noyau: f64,
    pub log10_q_star: f64,
    pub q_obs_m3_s_m: f64,
    pub q_reechelle_m3_s_m: f64,
}

/// `POST /api/clash/analogues` — réponse avec blocage `OutOfDomain`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClashAnaloguesResponse {
    pub corpus_rows: usize,
    pub wf_pool_rows: usize,
    pub k: usize,
    pub kernel: ClashKernelModeDto,
    pub pool: ClashPoolModeDto,
    pub envelope: ClashEnvelopeStatusDto,
    pub est_presentable: bool,
    pub q_median_m3_s_m: Option<f64>,
    pub quantiles_q_m3_s_m: Option<[f64; 5]>,
    pub quantiles_log10_q_star: [f64; 5],
    pub d_min: f64,
    pub d_mean: f64,
    pub bandwidth: f64,
    pub analogues: Vec<ClashAnalogueMatchDto>,
    pub provenance: ProvenanceRef,
    pub diagnostic: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuasiSingularPairDto {
    pub index_i: usize,
    pub index_j: usize,
    pub min_sin2_kx_dx: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProbeOutOfBoundsDto {
    pub id: String,
    pub x_m: f64,
    pub y_m: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LimitesBatteursDto {
    pub x_batteur_m: f64,
    pub obliquite_min_deg: f64,
    pub obliquite_max_deg: f64,
    pub x_utile_max_m: f64,
    pub demi_largeur_utile_m: f64,
    pub directionnel: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ZonesAmortissementDto {
    pub x_absorbeur_debut_m: f64,
    pub longueur_absorbeur_m: f64,
    pub largeur_amortisseur_lateral_m: f64,
    pub kr_nominal_absorbeur: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProbeConditioningDto {
    pub nb_sondes: usize,
    pub beta_deg: f64,
    pub det_norm_min: f64,
    pub det_norm_moy: f64,
    pub frequences_testees_hz: Vec<f64>,
    pub frequences_singulieres_hz: Vec<f64>,
    pub paires_quasi_singulieres: Vec<QuasiSingularPairDto>,
    pub est_exploitable: bool,
    pub sans_singularite: bool,
}

/// `POST /api/basin/probes/check` — requête.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProbeCheckRequest {
    #[serde(default)]
    pub enclosure: Option<BasinEnclosureRequestDto>,
    #[serde(default)]
    pub probes: Option<Vec<ProbeTypeDto>>,
    #[serde(default)]
    pub preset: Option<SensorPlanPresetDto>,
    #[serde(default)]
    pub x_ouvrage_m: Option<f64>,
    #[serde(default)]
    pub water_depth_m: Option<f64>,
    pub f_min_hz: f64,
    pub f_max_hz: f64,
    pub beta_deg: f64,
    #[serde(default)]
    pub n_freq: Option<usize>,
}

/// `POST /api/basin/probes/check` — réponse.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProbeCheckResponse {
    pub conditioning: ProbeConditioningDto,
    pub hors_veine_utile: Vec<ProbeOutOfBoundsDto>,
    pub sensors: Vec<ProbeTypeDto>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub enclosure_provenance: Option<ProvenanceMarker>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub limites_batteurs: Option<LimitesBatteursDto>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub zones_amortissement: Option<ZonesAmortissementDto>,
    pub provenance: ProvenanceRef,
}

/// `POST /api/jumeau/separate` — requête générale `3..N` sondes 1D/2D + obliquité β.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SeparateV2Request {
    #[serde(default)]
    pub enclosure: Option<BasinEnclosureRequestDto>,
    #[serde(default)]
    pub probes: Option<Vec<ProbeTypeDto>>,
    #[serde(default)]
    pub probes_x_m: Option<Vec<f64>>,
    #[serde(default)]
    pub probes_y_m: Option<Vec<f64>>,
    #[serde(default)]
    pub preset: Option<SensorPlanPresetDto>,
    #[serde(default)]
    pub x_ouvrage_m: Option<f64>,
    pub eta_series: Vec<Vec<f64>>,
    pub dt_s: f64,
    pub water_depth_m: f64,
    pub beta_deg: f64,
    #[serde(default)]
    pub f_min_hz: Option<f64>,
    #[serde(default)]
    pub f_max_hz: Option<f64>,
}

/// `POST /api/jumeau/separate` — réponse.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SeparateV2Response {
    pub freqs_hz: Vec<f64>,
    pub s_inc: Vec<f64>,
    pub s_ref: Vec<f64>,
    pub kr_f: Vec<f64>,
    pub kr_global: f64,
    pub singular_masked_bins: Vec<usize>,
    pub hm0_inc_m: f64,
    pub hm0_ref_m: f64,
    pub nb_sondes: usize,
    pub beta_deg: f64,
    pub conditioning: ProbeConditioningDto,
    pub provenance: ProvenanceRef,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopernicusReturnLevelV2Dto {
    pub return_period_years: u32,
    pub hs_m: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ci95_m: Option<[f64; 2]>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopernicusSiteV2Dto {
    pub id: String,
    pub label: String,
    pub status: String,
    pub provenance_tag: String,
    pub provenance: ProvenanceRef,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub dist_km: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub t0: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub t1: Option<String>,
    pub n_years: Option<f64>,
    pub n_valid_records: Option<u64>,
    pub n_sea_points: Option<usize>,
    pub n_land_points: Option<usize>,
    pub threshold_p97_5_m: Option<f64>,
    pub n_peaks: Option<u64>,
    pub xi: Option<f64>,
    pub sigma: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hs_max_m: Option<f64>,
    pub vtm02_available: bool,
    pub vtm02_mean_s: Option<f64>,
    pub vtm10_available: bool,
    pub vtm10_mean_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dm_mean_deg: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rho_hs_tp: Option<f64>,
    pub legacy_tp_power_law_r2: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tp_power_law_deprecation_note: Option<String>,
    pub return_levels: Vec<CopernicusReturnLevelV2Dto>,
    pub tp_conditional_by_hs: Vec<serde_json::Value>,
    pub joint_sector_stats: Vec<serde_json::Value>,
}

/// `GET /api/datasets/copernicus` — réponse unifiée V2 (6 sites algériens + Larhat promu `[F]/[C]`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopernicusDatasetsV2Response {
    pub schema_version: String,
    pub dataset_id: String,
    pub dataset_product: String,
    pub available_variables: Vec<String>,
    pub missing_variables: Vec<String>,
    pub sites: Vec<CopernicusSiteV2Dto>,
    pub larhat_extremes_reconciliation: serde_json::Value,
    pub provenance: ProvenanceRef,
}
