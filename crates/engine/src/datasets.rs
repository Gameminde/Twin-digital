//! Chargeurs `OnceLock` sans copie superflue pour les jeux de données V2 audités :
//! - `data/clash/clash_analogues_v2.json` (`8,864` essais, 73 citations + 85 `null`) ;
//! - `data/houle/sites_v2_joint.json` + `data/houle/larhat_extremes_v2.json` (6 sites côtiers algériens).

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use lem_domain::clash_analogues::EnregistrementClash;
use serde::Deserialize;

use crate::dto::{
    CopernicusDatasetsV2Response, CopernicusReturnLevelV2Dto, CopernicusSiteV2Dto, ProvenanceMarker,
    ProvenanceRef,
};

/// Corpus CLASH pré-chargé en mémoire (`OnceLock` pour le dépôt canonique).
#[derive(Debug, Clone)]
pub struct ClashCorpusData {
    pub schema_version: String,
    pub provenance: String,
    pub n_rows: usize,
    pub n_wf_pool: usize,
    pub records: Vec<EnregistrementClash>,
}

#[derive(Debug, Deserialize)]
struct ClashFileRaw {
    schema_version: String,
    provenance: String,
    n_rows: usize,
    n_wf_pool: usize,
    records: Vec<ClashRecordRaw>,
}

#[derive(Debug, Deserialize)]
struct ClashRecordRaw {
    id: usize,
    test_name: String,
    reference_id: i32,
    reference_citation: Option<String>,
    hm0_toe_m: f64,
    tm_m1_0_toe_s: f64,
    beta_deg: f64,
    h_m: f64,
    ht_m: f64,
    bt_m: f64,
    hb_m: f64,
    b_berm_m: f64,
    rc_m: f64,
    ac_m: f64,
    gc_m: f64,
    cotad: f64,
    cotaincl: f64,
    gf: f64,
    wf_pool_eligible: bool,
    q_obs_m3_s_m: f64,
    log10_q_star: f64,
}

impl From<ClashRecordRaw> for EnregistrementClash {
    fn from(r: ClashRecordRaw) -> Self {
        Self {
            id: r.id,
            test_name: r.test_name,
            reference_id: r.reference_id,
            reference_citation: r.reference_citation,
            hm0_toe_m: r.hm0_toe_m,
            tm_m1_0_toe_s: r.tm_m1_0_toe_s,
            beta_deg: r.beta_deg,
            h_m: r.h_m,
            ht_m: r.ht_m,
            bt_m: r.bt_m,
            hb_m: r.hb_m,
            b_berm_m: r.b_berm_m,
            rc_m: r.rc_m,
            ac_m: r.ac_m,
            gc_m: r.gc_m,
            cotad: r.cotad,
            cotaincl: r.cotaincl,
            gf: r.gf,
            wf_pool_eligible: r.wf_pool_eligible,
            q_obs_m3_s_m: r.q_obs_m3_s_m,
            log10_q_star: r.log10_q_star,
        }
    }
}

#[derive(Debug, Deserialize)]
struct SelectedPointRaw {
    lat: Option<f64>,
    lon: Option<f64>,
    dist_km: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct PotExtremesRaw {
    threshold_p97_5_m: Option<f64>,
    n_peaks: Option<u64>,
    xi: Option<f64>,
    sigma: Option<f64>,
    return_levels_m: BTreeMap<String, f64>,
    #[serde(default)]
    ic95_bootstrap: Option<BTreeMap<String, [f64; 2]>>,
}

#[derive(Debug, Deserialize)]
struct SiteV2JointRaw {
    site_id: String,
    label: String,
    status: String,
    provenance: String,
    #[serde(default)]
    selected_point: Option<SelectedPointRaw>,
    #[serde(default)]
    vtm02_available: Option<bool>,
    #[serde(default)]
    vtm02_s: Option<f64>,
    #[serde(default)]
    vtm10_available: Option<bool>,
    #[serde(default)]
    vtm10_s: Option<f64>,
    #[serde(default)]
    n_valid_records: Option<u64>,
    #[serde(default)]
    n_nominal_hours: Option<u64>,
    #[serde(default)]
    n_sea_points: Option<usize>,
    #[serde(default)]
    n_land_points: Option<usize>,
    #[serde(default)]
    pot_extremes: Option<PotExtremesRaw>,
    #[serde(default)]
    tp_conditional_by_hs: Vec<serde_json::Value>,
    #[serde(default)]
    joint_sector_stats: Vec<serde_json::Value>,
    #[serde(default)]
    legacy_tp_power_law_r2: Option<f64>,
    #[serde(default)]
    tp_power_law_deprecation_note: Option<String>,
}

#[derive(Debug, Deserialize)]
struct SitesV2JointFileRaw {
    schema_version: String,
    dataset_id: String,
    dataset_product: String,
    available_variables: Vec<String>,
    missing_variables: Vec<String>,
    sites: BTreeMap<String, SiteV2JointRaw>,
    larhat_extremes_reconciliation: serde_json::Value,
}

#[derive(Debug, Deserialize)]
struct LarhatExtremesFileRaw {
    larhat: LarhatExtremesDetailRaw,
}

#[derive(Debug, Deserialize)]
struct LarhatPointRaw {
    lat: Option<f64>,
    lon: Option<f64>,
    dist_km: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct LarhatExtremesDetailRaw {
    label: String,
    #[serde(default)]
    point: Option<LarhatPointRaw>,
    #[serde(default)]
    n_sea: Option<usize>,
    #[serde(default)]
    n_land: Option<usize>,
    #[serde(default)]
    n_records: Option<u64>,
    #[serde(default)]
    n_years: Option<f64>,
    #[serde(default)]
    t0: Option<String>,
    #[serde(default)]
    t1: Option<String>,
    #[serde(default)]
    hs_max: Option<f64>,
    #[serde(default)]
    vtm02_mean: Option<f64>,
    #[serde(default)]
    vtm10_mean: Option<f64>,
    #[serde(default)]
    dm_mean: Option<f64>,
    #[serde(default)]
    threshold: Option<f64>,
    #[serde(default)]
    n_peaks: Option<u64>,
    #[serde(default)]
    xi: Option<f64>,
    #[serde(default)]
    sigma: Option<f64>,
    #[serde(default)]
    return_levels: BTreeMap<String, f64>,
    #[serde(default)]
    ci95: BTreeMap<String, [f64; 2]>,
    #[serde(default)]
    rho_hs_tp: Option<f64>,
}

static DEFAULT_CLASH_CORPUS: OnceLock<Result<ClashCorpusData, String>> = OnceLock::new();
static DEFAULT_COPERNICUS_V2: OnceLock<Result<CopernicusDatasetsV2Response, String>> = OnceLock::new();

fn canonical_manifest_clash_path() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../data/clash/clash_analogues_v2.json")
}

fn canonical_manifest_houle_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../data/houle")
}

fn same_canonical_path(a: &Path, b: &Path) -> bool {
    match (std::fs::canonicalize(a), std::fs::canonicalize(b)) {
        (Ok(ca), Ok(cb)) => ca == cb,
        _ => false,
    }
}

fn load_clash_from_path(path: &Path) -> Result<ClashCorpusData, String> {
    let raw_bytes = std::fs::read(path)
        .map_err(|e| format!("Impossible de lire {} : {e}", path.display()))?;
    let parsed: ClashFileRaw = serde_json::from_slice(&raw_bytes)
        .map_err(|e| format!("JSON CLASH V2 invalide ({}) : {e}", path.display()))?;
    Ok(ClashCorpusData {
        schema_version: parsed.schema_version,
        provenance: parsed.provenance,
        n_rows: parsed.n_rows,
        n_wf_pool: parsed.n_wf_pool,
        records: parsed.records.into_iter().map(EnregistrementClash::from).collect(),
    })
}

/// Charge paresseusement le corpus CLASH V2 (`8,864` essais).
/// Utilise `OnceLock` pour le fichier canonique du dépôt afin d'éviter toute relecture disque.
pub fn charger_clash_corpus(data_dir: &Path) -> Result<ClashCorpusData, String> {
    let candidate_sibling = data_dir.parent().map(|p| p.join("clash/clash_analogues_v2.json"));
    let canonical = canonical_manifest_clash_path();

    if let Some(ref custom) = candidate_sibling
        && custom.is_file()
        && !same_canonical_path(custom, &canonical)
    {
        return load_clash_from_path(custom);
    }

    DEFAULT_CLASH_CORPUS
        .get_or_init(|| {
            let cwd_fallback = Path::new("data/clash/clash_analogues_v2.json");
            let chosen = if let Some(ref sib) = candidate_sibling
                && sib.is_file()
            {
                sib.as_path()
            } else if cwd_fallback.is_file() {
                cwd_fallback
            } else {
                canonical.as_path()
            };
            load_clash_from_path(chosen)
        })
        .clone()
}

fn parse_return_levels(
    levels: &BTreeMap<String, f64>,
    ci95: Option<&BTreeMap<String, [f64; 2]>>,
) -> Vec<CopernicusReturnLevelV2Dto> {
    let mut rows: Vec<CopernicusReturnLevelV2Dto> = levels
        .iter()
        .filter_map(|(k, &hs_m)| {
            let tr: u32 = k.parse().ok()?;
            let ci95_m = ci95.and_then(|map| map.get(k).copied());
            Some(CopernicusReturnLevelV2Dto {
                return_period_years: tr,
                hs_m,
                ci95_m,
            })
        })
        .collect();
    rows.sort_by_key(|r| r.return_period_years);
    rows
}

fn build_copernicus_from_dir(data_dir: &Path) -> Result<CopernicusDatasetsV2Response, String> {
    let joint_path = data_dir.join("sites_v2_joint.json");
    let joint_bytes = std::fs::read(&joint_path)
        .map_err(|e| format!("Jeu V2 introuvable ({}) : {e}", joint_path.display()))?;
    let joint: SitesV2JointFileRaw = serde_json::from_slice(&joint_bytes)
        .map_err(|e| format!("JSON sites_v2_joint.json invalide : {e}"))?;

    let larhat_path = data_dir.join("larhat_extremes_v2.json");
    let larhat_opt: Option<LarhatExtremesDetailRaw> = if larhat_path.is_file() {
        let l_bytes = std::fs::read(&larhat_path)
            .map_err(|e| format!("Lecture impossible ({}) : {e}", larhat_path.display()))?;
        let parsed: LarhatExtremesFileRaw = serde_json::from_slice(&l_bytes)
            .map_err(|e| format!("JSON larhat_extremes_v2.json invalide : {e}"))?;
        Some(parsed.larhat)
    } else {
        None
    };

    let mut sites: Vec<CopernicusSiteV2Dto> = Vec::with_capacity(joint.sites.len());
    for (key, s) in joint.sites {
        let is_larhat = key == "larhat";
        let lh = if is_larhat { larhat_opt.as_ref() } else { None };

        let return_levels = if let Some(l) = lh {
            if !l.return_levels.is_empty() {
                parse_return_levels(&l.return_levels, Some(&l.ci95))
            } else if let Some(ref pot) = s.pot_extremes {
                parse_return_levels(&pot.return_levels_m, pot.ic95_bootstrap.as_ref())
            } else {
                Vec::new()
            }
        } else if let Some(ref pot) = s.pot_extremes {
            parse_return_levels(&pot.return_levels_m, pot.ic95_bootstrap.as_ref())
        } else {
            Vec::new()
        };

        let presentable = s.status == "ValidComputed" || (is_larhat && !return_levels.is_empty());
        let marker = if is_larhat && presentable {
            ProvenanceMarker::Calcule
        } else if presentable {
            ProvenanceMarker::Fichier
        } else {
            ProvenanceMarker::NonVerifie
        };

        let lat = s
            .selected_point
            .as_ref()
            .and_then(|p| p.lat)
            .or_else(|| lh.and_then(|l| l.point.as_ref().and_then(|p| p.lat)));
        let lon = s
            .selected_point
            .as_ref()
            .and_then(|p| p.lon)
            .or_else(|| lh.and_then(|l| l.point.as_ref().and_then(|p| p.lon)));
        let dist_km = s
            .selected_point
            .as_ref()
            .and_then(|p| p.dist_km)
            .or_else(|| lh.and_then(|l| l.point.as_ref().and_then(|p| p.dist_km)));

        let vtm02_mean_s = s.vtm02_s.or_else(|| lh.and_then(|l| l.vtm02_mean));
        let vtm10_mean_s = s.vtm10_s.or_else(|| lh.and_then(|l| l.vtm10_mean));
        let vtm02_available = s.vtm02_available.unwrap_or(vtm02_mean_s.is_some());
        let vtm10_available = s.vtm10_available.unwrap_or(vtm10_mean_s.is_some());

        let n_years = lh
            .and_then(|l| l.n_years)
            .or_else(|| s.n_nominal_hours.map(|h| (h as f64) / 8766.0));

        sites.push(CopernicusSiteV2Dto {
            id: s.site_id,
            label: lh.map_or(s.label, |l| l.label.clone()),
            status: s.status,
            provenance_tag: s.provenance.clone(),
            provenance: ProvenanceRef {
                niveau: marker,
                source: if is_larhat {
                    "data/houle/sites_v2_joint.json + data/houle/larhat_extremes_v2.json ([F]/[C] réanalyse démasquée)".to_string()
                } else {
                    format!("data/houle/sites_v2_joint.json ({})", s.provenance)
                },
                presentable,
            },
            lat,
            lon,
            dist_km,
            t0: lh.and_then(|l| l.t0.clone()),
            t1: lh.and_then(|l| l.t1.clone()),
            n_years,
            n_valid_records: s.n_valid_records.or_else(|| lh.and_then(|l| l.n_records)),
            n_sea_points: s.n_sea_points.or_else(|| lh.and_then(|l| l.n_sea)),
            n_land_points: s.n_land_points.or_else(|| lh.and_then(|l| l.n_land)),
            threshold_p97_5_m: s
                .pot_extremes
                .as_ref()
                .and_then(|p| p.threshold_p97_5_m)
                .or_else(|| lh.and_then(|l| l.threshold)),
            n_peaks: s
                .pot_extremes
                .as_ref()
                .and_then(|p| p.n_peaks)
                .or_else(|| lh.and_then(|l| l.n_peaks)),
            xi: s
                .pot_extremes
                .as_ref()
                .and_then(|p| p.xi)
                .or_else(|| lh.and_then(|l| l.xi)),
            sigma: s
                .pot_extremes
                .as_ref()
                .and_then(|p| p.sigma)
                .or_else(|| lh.and_then(|l| l.sigma)),
            hs_max_m: lh.and_then(|l| l.hs_max),
            vtm02_available,
            vtm02_mean_s,
            vtm10_available,
            vtm10_mean_s,
            dm_mean_deg: lh.and_then(|l| l.dm_mean),
            rho_hs_tp: lh.and_then(|l| l.rho_hs_tp),
            legacy_tp_power_law_r2: s.legacy_tp_power_law_r2,
            tp_power_law_deprecation_note: s.tp_power_law_deprecation_note,
            return_levels,
            tp_conditional_by_hs: s.tp_conditional_by_hs,
            joint_sector_stats: s.joint_sector_stats,
        });
    }

    Ok(CopernicusDatasetsV2Response {
        schema_version: joint.schema_version,
        dataset_id: joint.dataset_id,
        dataset_product: joint.dataset_product,
        available_variables: joint.available_variables,
        missing_variables: joint.missing_variables,
        sites,
        larhat_extremes_reconciliation: joint.larhat_extremes_reconciliation,
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Fichier,
            source: "data/houle/sites_v2_joint.json + larhat_extremes_v2.json (Copernicus MEDSEA_MULTIYEAR_WAV 1985-2026)".to_string(),
            presentable: true,
        },
    })
}

/// Charge les jeux de données Copernicus V2 (`sites_v2_joint.json` + `larhat_extremes_v2.json`).
/// Cache `OnceLock` utilisé lorsque `data_dir` pointe vers `data/houle` du dépôt.
pub fn charger_copernicus_v2(data_dir: &Path) -> Result<CopernicusDatasetsV2Response, String> {
    let canonical_dir = canonical_manifest_houle_dir();
    if same_canonical_path(data_dir, &canonical_dir) || same_canonical_path(data_dir, Path::new("data/houle")) {
        return DEFAULT_COPERNICUS_V2
            .get_or_init(|| build_copernicus_from_dir(data_dir))
            .clone();
    }
    build_copernicus_from_dir(data_dir)
}
