//! Routes V3 de `lem-engine` :
//! - `POST /api/metocean/analyze` (table CSV d'états de mer traités OU série temporelle CSV/NetCDF -> Rose + POT/GPD) ;
//! - `POST /api/bathymetry/propagate` (propagation pas-à-pas sur profil bathymétrique 1D multi-segments) ;
//! - `POST /api/structure/multilayer` (conception & vérification coupe multicouche + CLASH fidèle + fiche maquette Froude) ;
//! - `POST /api/solver/nlsw1d` (solveur numérique temporel Volumes Finis NLSW 1D : déferlement, run-up, franchissement).

use std::path::Path;

use base64::Engine as _;
use lem_domain::clash_analogues::{
    ModeNoyauClash, PoolAnaloguesClash, RequeteClash, rechercher_analogues_clash,
};
use lem_domain::coupe_ouvrage::{
    ButeePied, CouronnementCrete, MateriauCarapace, NoyauTvc, SollicitationPiedCoupe,
    SousCoucheFiltre, SpecCoupeDigueMulticouche, coupe_djen_djen_reference,
    evaluer_coupe_multicouche, predimensionner_sous_couche_et_butee,
};
use lem_domain::metocean::{
    estimer_periodes_jonswap, parser_serie_temporelle_csv, parser_table_etats_mer_csv,
};
use lem_physics::eurotop::{NiveauSurete, Revetement, TypeRevetementBeton};
use lem_physics::extremes::{
    EchantillonHouleHoraire, ParametresPotGpd, analyser_serie_metocean,
};
use lem_physics::propagation::{
    EntreesProfilBathymetrique1D, PointBathymetrique1D, propager_sur_profil_1d,
};
use lem_physics::solveur_nlsw::{ConfigSolveurNlsw1D, RegimeHouleNlsw, simuler_nlsw_1d};
use lem_physics::stabilite::{TypeBlocBeton, ZoneStabiliteBloc};
use serde::{Deserialize, Serialize};

use crate::datasets::charger_clash_corpus;
use crate::dto::{
    ArmorBlockTypeDto, ClashAnalogueMatchDto, ClashAnaloguesResponse, ClashEnvelopeStatusDto,
    ClashKernelModeDto, ClashPoolModeDto, ConcreteEurotopRevetementDto, ConcreteZoneDto,
    ProvenanceMarker, ProvenanceRef, SafetyLevel,
};
use crate::netcdf::parse_netcdf_bytes;
use crate::routes::HttpReply;

// =========================================================================
// 1. METOCEAN ANALYZE (`POST /api/metocean/analyze`)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
pub struct MetoceanAnalyzeRequest {
    /// `"table_csv"` | `"timeseries_csv"` | `"netcdf_upload"` | `"local_netcdf"`
    pub mode: String,
    #[serde(default)]
    pub filename: Option<String>,
    #[serde(default)]
    pub content_text: Option<String>,
    #[serde(default)]
    pub content_base64: Option<String>,
    /// Identifiant local dans `data/houle/` (ex. `"bouismail_2024_01"` ou `"bouismail"`).
    #[serde(default)]
    pub local_site_id: Option<String>,
    #[serde(default)]
    pub seuil_quantile: Option<f64>,
    #[serde(default)]
    pub seuil_fixe_m: Option<f64>,
    #[serde(default)]
    pub delai_independance_h: Option<f64>,
    #[serde(default)]
    pub secteur_min_deg: Option<f64>,
    #[serde(default)]
    pub secteur_max_deg: Option<f64>,
    #[serde(default)]
    pub dt_defaut_s: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CasTempeteImporteDto {
    pub code: String,
    pub periode_retour_ans: Option<u32>,
    pub hm0_m: f64,
    pub ic95_m: Option<[f64; 2]>,
    pub tp_s: f64,
    pub tm_minus_1_0_s: Option<f64>,
    pub tm_s: Option<f64>,
    pub periodes_estimees_jonswap: bool,
    pub direction_deg: Option<f64>,
    pub niveau_zh_m: f64,
    pub duree_min: Option<f64>,
    pub provenance: ProvenanceRef,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecteurRoseHouleDto {
    pub index: usize,
    pub label: String,
    pub azimut_centre_deg: f64,
    pub count: usize,
    pub frequence_pct: f64,
    pub hm0_moyen_m: f64,
    pub hm0_max_m: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrancheConditionnelleTpDto {
    pub hs_min_m: f64,
    pub hs_max_m: f64,
    pub count: usize,
    pub hs_moyen_m: f64,
    pub tp_p10_s: Option<f64>,
    pub tp_p50_s: Option<f64>,
    pub tp_p90_s: Option<f64>,
    pub ratio_tm10_tp: Option<f64>,
    pub ratio_tm02_tp: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AjustementGpdDto {
    pub seuil_u_m: f64,
    pub xi: f64,
    pub sigma: f64,
    pub n_pics: usize,
    pub lambda_annuel: f64,
    pub methode: String,
    pub log_vraisemblance: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NiveauRetourPotDto {
    pub periode_retour_ans: u32,
    pub hm0_m: f64,
    pub ic95_m: Option<[f64; 2]>,
    pub tp_cond_p10_s: Option<f64>,
    pub tp_cond_p50_s: Option<f64>,
    pub tp_cond_p90_s: Option<f64>,
    pub tm10_estime_s: Option<f64>,
    pub tm02_estime_s: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnalyseMetoceanPotDto {
    pub n_total: usize,
    pub n_valides: usize,
    pub n_apres_filtre_secteur: usize,
    pub duree_annees: f64,
    pub hm0_moyen_m: f64,
    pub hm0_max_m: f64,
    pub hm0_max_dir_deg: Option<f64>,
    pub rose_houles: Vec<SecteurRoseHouleDto>,
    pub tranches_tp: Vec<TrancheConditionnelleTpDto>,
    pub gpd: AjustementGpdDto,
    pub bootstrap_converged: bool,
    pub niveaux_retour: Vec<NiveauRetourPotDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MetoceanAnalyzeResponse {
    pub mode_effectif: String,
    pub source: String,
    pub provenance: ProvenanceRef,
    pub cas_tempetes: Vec<CasTempeteImporteDto>,
    pub analyse: Option<AnalyseMetoceanPotDto>,
    pub notes: Vec<String>,
}

fn extraire_echantillons_netcdf(bytes: &[u8]) -> Result<(Vec<EchantillonHouleHoraire>, Vec<String>), String> {
    let ds = parse_netcdf_bytes(bytes)?;
    let mut notes = vec![format!(
        "NetCDF décodé ({}, {} variables).",
        ds.format_variant,
        ds.variables.len()
    )];

    let find_var = |aliases: &[&str]| {
        aliases.iter().find_map(|a| {
            ds.variables
                .iter()
                .find(|(k, _)| k.eq_ignore_ascii_case(a))
                .map(|(_, v)| v)
        })
    };

    let Some(v_hm0) = find_var(&["VHM0", "vhm0", "swh", "hs", "hm0"]) else {
        return Err(format!(
            "Variable hauteur significative (VHM0/hs/swh) absente du NetCDF. Variables trouvées : {:?}",
            ds.variables.keys().collect::<Vec<_>>()
        ));
    };

    let v_time = find_var(&["time", "timestamp", "t"]);
    let v_tp = find_var(&["VTPK", "vtpk", "tp"]);
    let v_tm10 = find_var(&["VTM10", "vtm10", "tm10"]);
    let v_tm02 = find_var(&["VTM02", "vtm02", "tm02"]);
    let v_dir = find_var(&["VMDR", "vmdr", "mwd", "dir", "direction"]);

    // Si la grille est 3D (time, lat, lon), sélectionner le premier point mer valide
    let n_time = v_hm0.dims.first().copied().unwrap_or(v_hm0.values.len());
    let spatial_stride = if v_hm0.dims.len() >= 2 {
        v_hm0.dims[1..].iter().product::<usize>().max(1)
    } else {
        1
    };

    let mut chosen_cell = 0usize;
    if spatial_stride > 1 {
        let mut best_valid = 0usize;
        for cell in 0..spatial_stride {
            let mut cnt = 0usize;
            for t in 0..n_time.min(500) {
                if let Some(&v) = v_hm0.values.get(t * spatial_stride + cell)
                    && v.is_finite()
                    && v >= 0.0
                    && v < 40.0
                {
                    cnt += 1;
                }
            }
            if cnt > best_valid {
                best_valid = cnt;
                chosen_cell = cell;
            }
        }
        notes.push(format!(
            "Grille spatiale {spatial_stride} cellules : point mer #{chosen_cell} sélectionné ({best_valid} pas valides sur aperçu)."
        ));
    }

    let time_is_hours = v_time
        .and_then(|v| v.units.as_deref())
        .is_some_and(|u| u.to_ascii_lowercase().starts_with("hour"));
    let time_is_days = v_time
        .and_then(|v| v.units.as_deref())
        .is_some_and(|u| u.to_ascii_lowercase().starts_with("day"));

    let mut out = Vec::with_capacity(n_time);
    for t in 0..n_time {
        let idx = t * spatial_stride + chosen_cell;
        let Some(&hm0) = v_hm0.values.get(idx) else {
            continue;
        };
        if !hm0.is_finite() || hm0 < 0.0 || hm0 > 40.0 {
            continue;
        }
        let ts = v_time
            .and_then(|v| v.values.get(t).copied())
            .filter(|v| v.is_finite())
            .map(|raw| {
                if time_is_hours {
                    raw * 3600.0
                } else if time_is_days {
                    raw * 86_400.0
                } else {
                    raw
                }
            })
            .unwrap_or_else(|| t as f64 * 3600.0);

        let get_opt = |var: Option<&crate::netcdf::NetcdfVariable>, max_val: f64| -> Option<f64> {
            let v = var?;
            let val = if v.values.len() == n_time {
                v.values.get(t).copied()
            } else {
                v.values.get(idx).copied()
            }?;
            (val.is_finite() && val > 0.0 && val <= max_val).then_some(val)
        };
        let dir_deg = v_dir.and_then(|v| {
            let val = if v.values.len() == n_time {
                v.values.get(t).copied()
            } else {
                v.values.get(idx).copied()
            }?;
            (val.is_finite() && (-360.0..=720.0).contains(&val)).then_some(val.rem_euclid(360.0))
        });

        out.push(EchantillonHouleHoraire {
            timestamp_s: ts,
            hm0_m: hm0,
            tp_s: get_opt(v_tp, 40.0),
            tm10_s: get_opt(v_tm10, 40.0),
            tm02_s: get_opt(v_tm02, 40.0),
            dir_deg,
        });
    }

    if out.len() < 10 {
        return Err("Moins de 10 pas temporels valides extraits du fichier NetCDF.".to_string());
    }
    Ok((out, notes))
}

fn resoudre_fichiers_netcdf_locaux(data_dir: &Path, site_id: &str) -> Result<Vec<std::path::PathBuf>, String> {
    let clean: String = site_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if clean.is_empty() {
        return Err("local_site_id invalide.".to_string());
    }
    let direct = data_dir.join(format!("{clean}.nc"));
    if direct.is_file() {
        return Ok(vec![direct]);
    }
    let mut found = Vec::new();
    for subdir in ["tmp_v2", "tmp"] {
        let dir = data_dir.join(subdir);
        if let Ok(entries) = std::fs::read_dir(&dir) {
            let prefix = format!("{clean}_");
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file()
                    && let Some(name) = p.file_name().and_then(|n| n.to_str())
                    && name.starts_with(&prefix)
                    && name.ends_with(".nc")
                {
                    found.push(p);
                }
            }
        }
        if !found.is_empty() {
            break;
        }
    }
    found.sort();
    if found.is_empty() {
        let fallback = data_dir.join("bouismail_2024_01.nc");
        if clean.starts_with("bouismail") && fallback.is_file() {
            return Ok(vec![fallback]);
        }
        return Err(format!(
            "Aucun fichier NetCDF local trouvé pour « {clean} » dans {}.",
            data_dir.display()
        ));
    }
    Ok(found)
}

pub fn handle_metocean_analyze(body: &[u8], data_dir: &Path) -> HttpReply {
    let req: MetoceanAnalyzeRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };

    let decode_utf8 = || -> Result<String, HttpReply> {
        if let Some(txt) = &req.content_text {
            return Ok(txt.clone());
        }
        if let Some(b64) = &req.content_base64 {
            let raw = base64::engine::general_purpose::STANDARD
                .decode(b64.trim())
                .map_err(|e| HttpReply::bad_request(format!("Base64 invalide : {e}")))?;
            return String::from_utf8(raw)
                .map_err(|e| HttpReply::bad_request(format!("CSV non UTF-8 : {e}")));
        }
        Err(HttpReply::bad_request("Fournir content_text ou content_base64."))
    };

    let source_name = req
        .filename
        .clone()
        .or_else(|| req.local_site_id.clone())
        .unwrap_or_else(|| "offshore_import".to_string());

    if req.mode == "table_csv" {
        let csv_text = match decode_utf8() {
            Ok(s) => s,
            Err(r) => return r,
        };
        let cas = match parser_table_etats_mer_csv(&csv_text, &source_name) {
            Ok(c) => c,
            Err(e) => return HttpReply::bad_request(e.to_string()),
        };
        let mut notes = Vec::new();
        let mut any_jonswap = false;
        let dto_cas: Vec<CasTempeteImporteDto> = cas
            .into_iter()
            .map(|c| {
                let mut est = false;
                let (tm10, tm02) = match (c.tm_minus_1_0_s, c.tm_s) {
                    (Some(a), Some(b)) => (Some(a), Some(b)),
                    (a, b) => {
                        est = true;
                        any_jonswap = true;
                        let j = estimer_periodes_jonswap(c.tp_s);
                        (
                            a.or_else(|| j.map(|x| x.tm_minus_1_0_s)),
                            b.or_else(|| j.map(|x| x.tm_s)),
                        )
                    }
                };
                CasTempeteImporteDto {
                    code: c.code,
                    periode_retour_ans: c.periode_retour_ans,
                    hm0_m: c.hm0_m,
                    ic95_m: None,
                    tp_s: c.tp_s,
                    tm_minus_1_0_s: tm10,
                    tm_s: tm02,
                    periodes_estimees_jonswap: est,
                    direction_deg: c.direction_deg,
                    niveau_zh_m: c.niveau_zh_m,
                    duree_min: c.duree_min,
                    provenance: ProvenanceRef {
                        niveau: ProvenanceMarker::from_niveau(c.niveau_provenance),
                        source: c.source,
                        presentable: true,
                    },
                }
            })
            .collect();
        if any_jonswap {
            notes.push(
                "[C] Tm-1,0 et/ou Tm absents de la table CSV : estimation JONSWAP γ=3,3 (Tp/1,10 et Tp/1,28) proposée explicitement."
                    .to_string(),
            );
        }
        return HttpReply::json(
            200,
            "OK",
            &MetoceanAnalyzeResponse {
                mode_effectif: "table_csv".to_string(),
                source: source_name.clone(),
                provenance: ProvenanceRef {
                    niveau: ProvenanceMarker::Fichier,
                    source: format!("Table offshore traitée : {source_name}"),
                    presentable: true,
                },
                cas_tempetes: dto_cas,
                analyse: None,
                notes,
            },
        );
    }

    let mut notes = Vec::new();
    let echantillons: Vec<EchantillonHouleHoraire> = match req.mode.as_str() {
        "timeseries_csv" => {
            let csv_text = match decode_utf8() {
                Ok(s) => s,
                Err(r) => return r,
            };
            match parser_serie_temporelle_csv(&csv_text, req.dt_defaut_s.unwrap_or(3600.0)) {
                Ok(v) => v,
                Err(e) => return HttpReply::bad_request(e.to_string()),
            }
        }
        "netcdf_upload" => {
            let Some(b64) = &req.content_base64 else {
                return HttpReply::bad_request("content_base64 requis pour mode netcdf_upload.");
            };
            let raw = match base64::engine::general_purpose::STANDARD.decode(b64.trim()) {
                Ok(b) => b,
                Err(e) => return HttpReply::bad_request(format!("Base64 invalide : {e}")),
            };
            match extraire_echantillons_netcdf(&raw) {
                Ok((v, mut n)) => {
                    notes.append(&mut n);
                    v
                }
                Err(e) => return HttpReply::bad_request(e),
            }
        }
        "local_netcdf" => {
            let Some(site_id) = &req.local_site_id else {
                return HttpReply::bad_request("local_site_id requis pour mode local_netcdf.");
            };
            let paths = match resoudre_fichiers_netcdf_locaux(data_dir, site_id) {
                Ok(p) => p,
                Err(e) => return HttpReply::bad_request(e),
            };
            let mut all_samples = Vec::new();
            let mut parse_errors = Vec::new();
            for p in &paths {
                match std::fs::read(p) {
                    Ok(bytes) => match extraire_echantillons_netcdf(&bytes) {
                        Ok((mut s, mut n)) => {
                            all_samples.append(&mut s);
                            notes.append(&mut n);
                        }
                        Err(err) => {
                            parse_errors.push(format!("{}: {err}", p.display()));
                        }
                    },
                    Err(err) => parse_errors.push(format!("{}: {err}", p.display())),
                }
            }
            if all_samples.len() < 10 {
                return HttpReply::bad_request(format!(
                    "Impossible d'extraire une série NetCDF exploitable pour « {site_id} » ({})",
                    parse_errors.join(" ; ")
                ));
            }
            all_samples
        }
        other => {
            return HttpReply::bad_request(format!(
                "Mode metocean inconnu « {other} » (attendu : table_csv, timeseries_csv, netcdf_upload, local_netcdf)."
            ));
        }
    };

    let params = ParametresPotGpd {
        seuil_quantile: req.seuil_quantile.unwrap_or(0.975),
        seuil_fixe_m: req.seuil_fixe_m,
        delai_independance_h: req.delai_independance_h.unwrap_or(48.0),
        secteur_min_deg: req.secteur_min_deg,
        secteur_max_deg: req.secteur_max_deg,
        n_bootstrap: 160,
    };

    let res = match analyser_serie_metocean(&echantillons, &params) {
        Ok(r) => r,
        Err(e) => return HttpReply::bad_request(e.to_string()),
    };

    let dir_dominante = res.hm0_max_dir_deg.or_else(|| {
        res.rose_houles
            .iter()
            .max_by(|a, b| a.count.cmp(&b.count))
            .filter(|s| s.count > 0)
            .map(|s| s.azimut_centre_deg)
    });

    let cas_tempetes: Vec<CasTempeteImporteDto> = res
        .niveaux_retour
        .iter()
        .map(|rl| {
            let tp = rl.tp_cond_p50_s.unwrap_or(10.0);
            let tm10 = rl.tm10_estime_s.unwrap_or(tp / 1.10);
            let tm02 = rl.tm02_estime_s.unwrap_or(tp / 1.28);
            CasTempeteImporteDto {
                code: format!("POT-TR{}a", rl.periode_retour_ans),
                periode_retour_ans: Some(rl.periode_retour_ans),
                hm0_m: rl.hm0_m,
                ic95_m: rl.ic95_m,
                tp_s: tp,
                tm_minus_1_0_s: Some(tm10),
                tm_s: Some(tm02),
                periodes_estimees_jonswap: rl.tp_cond_p50_s.is_none(),
                direction_deg: dir_dominante,
                niveau_zh_m: 0.0,
                duree_min: None,
                provenance: ProvenanceRef {
                    niveau: ProvenanceMarker::Calcule,
                    source: format!(
                        "{source_name} — POT/GPD {} ({:.2} ans, {} pics > {:.2} m, ξ={:+.3})",
                        res.gpd.methode, res.duree_annees, res.gpd.n_pics, res.gpd.seuil_u_m, res.gpd.xi
                    ),
                    presentable: true,
                },
            }
        })
        .collect();

    let analyse = AnalyseMetoceanPotDto {
        n_total: res.n_total,
        n_valides: res.n_valides,
        n_apres_filtre_secteur: res.n_apres_filtre_secteur,
        duree_annees: res.duree_annees,
        hm0_moyen_m: res.hm0_moyen_m,
        hm0_max_m: res.hm0_max_m,
        hm0_max_dir_deg: res.hm0_max_dir_deg,
        rose_houles: res
            .rose_houles
            .into_iter()
            .map(|s| SecteurRoseHouleDto {
                index: s.index,
                label: s.label.to_string(),
                azimut_centre_deg: s.azimut_centre_deg,
                count: s.count,
                frequence_pct: s.frequence_pct,
                hm0_moyen_m: s.hm0_moyen_m,
                hm0_max_m: s.hm0_max_m,
            })
            .collect(),
        tranches_tp: res
            .tranches_tp
            .into_iter()
            .map(|t| TrancheConditionnelleTpDto {
                hs_min_m: t.hs_min_m,
                hs_max_m: t.hs_max_m,
                count: t.count,
                hs_moyen_m: t.hs_moyen_m,
                tp_p10_s: t.tp_p10_s,
                tp_p50_s: t.tp_p50_s,
                tp_p90_s: t.tp_p90_s,
                ratio_tm10_tp: t.ratio_tm10_tp,
                ratio_tm02_tp: t.ratio_tm02_tp,
            })
            .collect(),
        gpd: AjustementGpdDto {
            seuil_u_m: res.gpd.seuil_u_m,
            xi: res.gpd.xi,
            sigma: res.gpd.sigma,
            n_pics: res.gpd.n_pics,
            lambda_annuel: res.gpd.lambda_annuel,
            methode: res.gpd.methode.to_string(),
            log_vraisemblance: res.gpd.log_vraisemblance,
        },
        bootstrap_converged: res.bootstrap_converged,
        niveaux_retour: res
            .niveaux_retour
            .into_iter()
            .map(|r| NiveauRetourPotDto {
                periode_retour_ans: r.periode_retour_ans,
                hm0_m: r.hm0_m,
                ic95_m: r.ic95_m,
                tp_cond_p10_s: r.tp_cond_p10_s,
                tp_cond_p50_s: r.tp_cond_p50_s,
                tp_cond_p90_s: r.tp_cond_p90_s,
                tm10_estime_s: r.tm10_estime_s,
                tm02_estime_s: r.tm02_estime_s,
            })
            .collect(),
    };

    HttpReply::json(
        200,
        "OK",
        &MetoceanAnalyzeResponse {
            mode_effectif: "pot_gpd".to_string(),
            source: source_name.clone(),
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::Calcule,
                source: format!("Analyse POT/GPD sur {source_name} (Coles 2001 / Goda 2010)"),
                presentable: true,
            },
            cas_tempetes,
            analyse: Some(analyse),
            notes,
        },
    )
}

// =========================================================================
// 2. BATHYMETRY PROPAGATE (`POST /api/bathymetry/propagate`)
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BathymetryPointDto {
    pub x_m: f64,
    pub z_fond_zh_m: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct BathymetryPropagateRequest {
    pub hm0_large_m: f64,
    pub tp_s: f64,
    #[serde(default)]
    pub tm_minus_1_0_s: Option<f64>,
    pub azimut_houle_deg: f64,
    pub azimut_normale_ouvrage_deg: f64,
    pub niveau_zh_m: f64,
    #[serde(default)]
    pub k_diffraction: Option<f64>,
    pub points: Vec<BathymetryPointDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BathymetryStationDto {
    pub x_m: f64,
    pub z_fond_zh_m: f64,
    pub d_m: f64,
    pub pente_locale_tan: f64,
    pub hm0_m: f64,
    pub h_max_m: f64,
    pub beta_deg: f64,
    pub longueur_onde_m: f64,
    pub ks: f64,
    pub kr: f64,
    pub ursell: f64,
    pub est_deferle: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BathymetryPropagateResponse {
    pub beta_large_deg: f64,
    pub d_large_m: f64,
    pub d_pied_m: f64,
    pub hm0_pied_m: f64,
    pub h_max_pied_m: f64,
    pub beta_pied_deg: f64,
    pub tm_minus_1_0_s: f64,
    pub pente_locale_pied_tan: f64,
    pub nb_stations_deferlantes: usize,
    pub stations: Vec<BathymetryStationDto>,
    pub provenance: ProvenanceRef,
}

pub fn handle_bathymetry_propagate(body: &[u8]) -> HttpReply {
    let req: BathymetryPropagateRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };
    let entrees = EntreesProfilBathymetrique1D {
        hm0_large_m: req.hm0_large_m,
        tp_s: req.tp_s,
        tm_minus_1_0_s: req.tm_minus_1_0_s,
        azimut_houle_deg: req.azimut_houle_deg,
        azimut_normale_ouvrage_deg: req.azimut_normale_ouvrage_deg,
        niveau_zh_m: req.niveau_zh_m,
        k_diffraction: req.k_diffraction.unwrap_or(1.0),
        points: req
            .points
            .into_iter()
            .map(|p| PointBathymetrique1D {
                x_m: p.x_m,
                z_fond_zh_m: p.z_fond_zh_m,
            })
            .collect(),
    };
    let res = match propager_sur_profil_1d(&entrees) {
        Ok(r) => r,
        Err(e) => return HttpReply::bad_request(e.to_string()),
    };

    HttpReply::json(
        200,
        "OK",
        &BathymetryPropagateResponse {
            beta_large_deg: res.beta_large_deg,
            d_large_m: res.d_large_m,
            d_pied_m: res.d_pied_m,
            hm0_pied_m: res.hm0_pied_m,
            h_max_pied_m: res.h_max_pied_m,
            beta_pied_deg: res.beta_pied_deg,
            tm_minus_1_0_s: res.tm_minus_1_0_s,
            pente_locale_pied_tan: res.pente_locale_pied_tan,
            nb_stations_deferlantes: res.nb_stations_deferlantes,
            stations: res
                .stations
                .into_iter()
                .map(|s| BathymetryStationDto {
                    x_m: s.x_m,
                    z_fond_zh_m: s.z_fond_zh_m,
                    d_m: s.d_m,
                    pente_locale_tan: s.pente_locale_tan,
                    hm0_m: s.hm0_m,
                    h_max_m: s.h_max_m,
                    beta_deg: s.beta_deg,
                    longueur_onde_m: s.longueur_onde_m,
                    ks: s.ks,
                    kr: s.kr,
                    ursell: s.ursell,
                    est_deferle: s.est_deferle,
                })
                .collect(),
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::Calcule,
                source: "Propagation 1D multi-segments (Snell + Shoaling + Déferlement Goda 2010)"
                    .to_string(),
                presentable: true,
            },
        },
    )
}

// =========================================================================
// 3. MULTILAYER STRUCTURE (`POST /api/structure/multilayer`)
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum MateriauCarapaceDto {
    Enrochement {
        rho_roche_kg_m3: f64,
        dn50_m: f64,
        permeabilite_p: f64,
        sd_admissible: f64,
        #[serde(default)]
        revetement_eurotop: Option<String>,
    },
    BlocBeton {
        bloc: ArmorBlockTypeDto,
        zone: ConcreteZoneDto,
        rho_beton_kg_m3: f64,
        dn_m: f64,
        nod_admissible: f64,
        revetement_eurotop: ConcreteEurotopRevetementDto,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpecCoupeDigueMulticoucheDto {
    pub nom: String,
    pub cote_fond_pied_zh_m: f64,
    pub niveau_eau_zh_m: f64,
    pub rho_eau_mer_kg_m3: f64,
    pub cot_alpha_ext: f64,
    pub nb_couches_carapace: u32,
    pub berme_largeur_b_m: f64,
    pub berme_profondeur_hb_m: f64,
    pub carapace: MateriauCarapaceDto,
    pub sous_couche_dn50_m: f64,
    pub sous_couche_rho_kg_m3: f64,
    pub sous_couche_nb_couches: u32,
    pub noyau_dn50_m: f64,
    pub noyau_rho_kg_m3: f64,
    pub noyau_porosite_nv: f64,
    pub butee_largeur_bt_m: f64,
    pub butee_epaisseur_m: f64,
    pub butee_dn50_m: f64,
    pub butee_rho_kg_m3: f64,
    pub butee_nod_admissible: f64,
    pub revanche_carapace_ac_m: f64,
    pub revanche_mur_rc_m: f64,
    pub largeur_crete_gc_m: f64,
    pub largeur_mur_m: f64,
    pub rho_beton_mur_kg_m3: f64,
    pub cot_alpha_int: f64,
    pub dn50_int_m: f64,
    pub rho_roche_int_kg_m3: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SollicitationPiedCoupeDto {
    pub hm0_pied_m: f64,
    pub tp_s: f64,
    pub tm_minus_1_0_s: f64,
    pub tm_s: f64,
    pub beta_deg: f64,
    pub n_vagues: usize,
    pub q_admissible_l_s_m: Option<f64>,
    pub niveau_surete: SafetyLevel,
    pub echelle_modele_denom: f64,
    #[serde(default)]
    pub rho_eau_bassin_kg_m3: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MultilayerStructureRequest {
    #[serde(default)]
    pub spec: Option<SpecCoupeDigueMulticoucheDto>,
    pub sollicitation: SollicitationPiedCoupeDto,
    #[serde(default)]
    pub predimensionner_filtre_butee: Option<bool>,
    #[serde(default)]
    pub include_clash_analogues: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolygoneCouche2DDto {
    pub id: String,
    pub label: String,
    pub points_xz_m: Vec<[f64; 2]>,
    pub epaisseur_normale_m: f64,
    pub aire_m2_par_ml: f64,
    pub tonnage_apparent_t_par_ml: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerificationFiltreDto {
    pub ratio_masse_carapace_filtre: f64,
    pub ratio_dn_carapace_filtre: f64,
    pub conforme: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerificationButeePiedDto {
    pub ht_m: f64,
    pub hm_m: f64,
    pub ratio_ht_sur_h: f64,
    pub ns_capacite: Option<f64>,
    pub dn50_requis_m: Option<f64>,
    pub masse_requise_t: Option<f64>,
    pub ratio_bt_sur_dn: f64,
    pub tient: Option<bool>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FicheMaquetteFroudeDto {
    pub echelle_denom: f64,
    pub rho_eau_mer_kg_m3: f64,
    pub rho_eau_bassin_kg_m3: f64,
    pub delta_proto: f64,
    pub delta_modele: f64,
    pub facteur_correction_masse_densite: f64,
    pub dn_carapace_modele_cm: f64,
    pub masse_carapace_proto_t: f64,
    pub masse_carapace_modele_g: f64,
    pub masse_sous_couche_modele_g: f64,
    pub masse_butee_modele_g: f64,
    pub hauteur_totale_modele_cm: f64,
    pub emprise_base_modele_cm: f64,
    pub revanche_rc_modele_cm: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EvaluationCoupeMulticoucheDto {
    pub profondeur_pied_m: f64,
    pub hauteur_totale_m: f64,
    pub emprise_base_m: f64,
    pub epaisseur_carapace_m: f64,
    pub epaisseur_sous_couche_m: f64,
    pub masse_carapace_unitaire_t: f64,
    pub dn_carapace_requis_m: Option<f64>,
    pub masse_carapace_requise_t: Option<f64>,
    pub carapace_tient: Option<bool>,
    pub carapace_message: String,
    pub filtre: VerificationFiltreDto,
    pub butee: VerificationButeePiedDto,
    pub q_eurotop_moyen_l_s_m: Option<f64>,
    pub q_eurotop_design_l_s_m: Option<f64>,
    pub ru_2pct_eurotop_m: Option<f64>,
    pub franchissement_tient: Option<bool>,
    pub franchissement_message: String,
    pub gamma_f: f64,
    pub gamma_b: f64,
    pub verdict_global: String,
    pub polygones: Vec<PolygoneCouche2DDto>,
    pub maquette: FicheMaquetteFroudeDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MultilayerStructureResponse {
    pub spec_effective: SpecCoupeDigueMulticoucheDto,
    pub evaluation: EvaluationCoupeMulticoucheDto,
    pub clash: Option<ClashAnaloguesResponse>,
    pub provenance: ProvenanceRef,
}

fn map_armor_block(b: ArmorBlockTypeDto) -> TypeBlocBeton {
    match b {
        ArmorBlockTypeDto::CubeDeuxCouches => TypeBlocBeton::CubeDeuxCouches,
        ArmorBlockTypeDto::CubeUneCouche => TypeBlocBeton::CubeUneCouche,
        ArmorBlockTypeDto::Antifer => TypeBlocBeton::Antifer,
        ArmorBlockTypeDto::Tetrapode => TypeBlocBeton::Tetrapode,
        ArmorBlockTypeDto::Dolos => TypeBlocBeton::Dolos,
        ArmorBlockTypeDto::Accropode => TypeBlocBeton::Accropode,
        ArmorBlockTypeDto::CoreLocOuXbloc => TypeBlocBeton::CoreLocOuXbloc,
    }
}

fn map_armor_block_rev(b: TypeBlocBeton) -> ArmorBlockTypeDto {
    match b {
        TypeBlocBeton::CubeDeuxCouches => ArmorBlockTypeDto::CubeDeuxCouches,
        TypeBlocBeton::CubeUneCouche => ArmorBlockTypeDto::CubeUneCouche,
        TypeBlocBeton::Antifer => ArmorBlockTypeDto::Antifer,
        TypeBlocBeton::Tetrapode => ArmorBlockTypeDto::Tetrapode,
        TypeBlocBeton::Dolos => ArmorBlockTypeDto::Dolos,
        TypeBlocBeton::Accropode => ArmorBlockTypeDto::Accropode,
        TypeBlocBeton::CoreLocOuXbloc => ArmorBlockTypeDto::CoreLocOuXbloc,
    }
}

fn map_zone(z: ConcreteZoneDto) -> ZoneStabiliteBloc {
    match z {
        ConcreteZoneDto::TroncDeferlant => ZoneStabiliteBloc::TroncDeferlant,
        ConcreteZoneDto::TroncNonDeferlant => ZoneStabiliteBloc::TroncNonDeferlant,
        ConcreteZoneDto::MusoirDeferlant => ZoneStabiliteBloc::MusoirDeferlant,
        ConcreteZoneDto::MusoirNonDeferlant => ZoneStabiliteBloc::MusoirNonDeferlant,
    }
}

fn map_zone_rev(z: ZoneStabiliteBloc) -> ConcreteZoneDto {
    match z {
        ZoneStabiliteBloc::TroncDeferlant => ConcreteZoneDto::TroncDeferlant,
        ZoneStabiliteBloc::TroncNonDeferlant => ConcreteZoneDto::TroncNonDeferlant,
        ZoneStabiliteBloc::MusoirDeferlant => ConcreteZoneDto::MusoirDeferlant,
        ZoneStabiliteBloc::MusoirNonDeferlant => ConcreteZoneDto::MusoirNonDeferlant,
    }
}

fn map_rev_beton(r: ConcreteEurotopRevetementDto) -> TypeRevetementBeton {
    match r {
        ConcreteEurotopRevetementDto::Antifer => TypeRevetementBeton::Antifer,
        ConcreteEurotopRevetementDto::CubesUneCouche => TypeRevetementBeton::CubesUneCouche,
        ConcreteEurotopRevetementDto::CubesDeuxCouches => TypeRevetementBeton::CubesDeuxCouches,
        ConcreteEurotopRevetementDto::AccropodeI => TypeRevetementBeton::AccropodeI,
        ConcreteEurotopRevetementDto::MonocoucheImbriqueAvance => {
            TypeRevetementBeton::MonocoucheImbriqueAvance
        }
        ConcreteEurotopRevetementDto::Tetrapodes => TypeRevetementBeton::Tetrapodes,
        ConcreteEurotopRevetementDto::Dolos => TypeRevetementBeton::Dolos,
    }
}

fn map_rev_beton_rev(r: TypeRevetementBeton) -> ConcreteEurotopRevetementDto {
    match r {
        TypeRevetementBeton::Antifer => ConcreteEurotopRevetementDto::Antifer,
        TypeRevetementBeton::CubesUneCouche => ConcreteEurotopRevetementDto::CubesUneCouche,
        TypeRevetementBeton::CubesDeuxCouches => ConcreteEurotopRevetementDto::CubesDeuxCouches,
        TypeRevetementBeton::AccropodeI => ConcreteEurotopRevetementDto::AccropodeI,
        TypeRevetementBeton::MonocoucheImbriqueAvance => {
            ConcreteEurotopRevetementDto::MonocoucheImbriqueAvance
        }
        TypeRevetementBeton::Tetrapodes => ConcreteEurotopRevetementDto::Tetrapodes,
        TypeRevetementBeton::Dolos => ConcreteEurotopRevetementDto::Dolos,
    }
}

fn parse_rev_enrochement(raw: Option<&str>) -> Revetement {
    match raw.unwrap_or("RochesDeuxCouchesPerm") {
        "Lisse" => Revetement::Lisse,
        "RochesUneCoucheImperm" => Revetement::RochesUneCoucheImperm,
        "RochesUneCouchePerm" => Revetement::RochesUneCouchePerm,
        "RochesDeuxCouchesImperm" | "EnrochementDeuxCouches" => Revetement::RochesDeuxCouchesImperm,
        _ => Revetement::RochesDeuxCouchesPerm,
    }
}

fn dto_to_spec(d: SpecCoupeDigueMulticoucheDto) -> SpecCoupeDigueMulticouche {
    let carapace = match d.carapace {
        MateriauCarapaceDto::Enrochement {
            rho_roche_kg_m3,
            dn50_m,
            permeabilite_p,
            sd_admissible,
            revetement_eurotop,
        } => MateriauCarapace::Enrochement {
            rho_roche_kg_m3,
            dn50_m,
            permeabilite_p,
            sd_admissible,
            revetement_eurotop: parse_rev_enrochement(revetement_eurotop.as_deref()),
        },
        MateriauCarapaceDto::BlocBeton {
            bloc,
            zone,
            rho_beton_kg_m3,
            dn_m,
            nod_admissible,
            revetement_eurotop,
        } => MateriauCarapace::BlocBeton {
            bloc: map_armor_block(bloc),
            zone: map_zone(zone),
            rho_beton_kg_m3,
            dn_m,
            nod_admissible,
            revetement_eurotop: map_rev_beton(revetement_eurotop),
        },
    };
    SpecCoupeDigueMulticouche {
        nom: d.nom,
        cote_fond_pied_zh_m: d.cote_fond_pied_zh_m,
        niveau_eau_zh_m: d.niveau_eau_zh_m,
        rho_eau_mer_kg_m3: d.rho_eau_mer_kg_m3,
        cot_alpha_ext: d.cot_alpha_ext,
        nb_couches_carapace: d.nb_couches_carapace,
        berme_largeur_b_m: d.berme_largeur_b_m,
        berme_profondeur_hb_m: d.berme_profondeur_hb_m,
        carapace,
        sous_couche: SousCoucheFiltre {
            dn50_m: d.sous_couche_dn50_m,
            rho_roche_kg_m3: d.sous_couche_rho_kg_m3,
            nb_couches: d.sous_couche_nb_couches,
        },
        noyau: NoyauTvc {
            dn50_m: d.noyau_dn50_m,
            rho_roche_kg_m3: d.noyau_rho_kg_m3,
            porosite_nv: d.noyau_porosite_nv,
        },
        butee: ButeePied {
            largeur_bt_m: d.butee_largeur_bt_m,
            epaisseur_m: d.butee_epaisseur_m,
            dn50_toe_m: d.butee_dn50_m,
            rho_roche_kg_m3: d.butee_rho_kg_m3,
            nod_toe_admissible: d.butee_nod_admissible,
        },
        couronnement: CouronnementCrete {
            revanche_carapace_ac_m: d.revanche_carapace_ac_m,
            revanche_mur_rc_m: d.revanche_mur_rc_m,
            largeur_crete_gc_m: d.largeur_crete_gc_m,
            largeur_mur_m: d.largeur_mur_m,
            rho_beton_kg_m3: d.rho_beton_mur_kg_m3,
        },
        cot_alpha_int: d.cot_alpha_int,
        dn50_int_m: d.dn50_int_m,
        rho_roche_int_kg_m3: d.rho_roche_int_kg_m3,
    }
}

fn spec_to_dto(s: &SpecCoupeDigueMulticouche) -> SpecCoupeDigueMulticoucheDto {
    let carapace = match s.carapace {
        MateriauCarapace::Enrochement {
            rho_roche_kg_m3,
            dn50_m,
            permeabilite_p,
            sd_admissible,
            revetement_eurotop,
        } => MateriauCarapaceDto::Enrochement {
            rho_roche_kg_m3,
            dn50_m,
            permeabilite_p,
            sd_admissible,
            revetement_eurotop: Some(format!("{revetement_eurotop:?}")),
        },
        MateriauCarapace::BlocBeton {
            bloc,
            zone,
            rho_beton_kg_m3,
            dn_m,
            nod_admissible,
            revetement_eurotop,
        } => MateriauCarapaceDto::BlocBeton {
            bloc: map_armor_block_rev(bloc),
            zone: map_zone_rev(zone),
            rho_beton_kg_m3,
            dn_m,
            nod_admissible,
            revetement_eurotop: map_rev_beton_rev(revetement_eurotop),
        },
    };
    SpecCoupeDigueMulticoucheDto {
        nom: s.nom.clone(),
        cote_fond_pied_zh_m: s.cote_fond_pied_zh_m,
        niveau_eau_zh_m: s.niveau_eau_zh_m,
        rho_eau_mer_kg_m3: s.rho_eau_mer_kg_m3,
        cot_alpha_ext: s.cot_alpha_ext,
        nb_couches_carapace: s.nb_couches_carapace,
        berme_largeur_b_m: s.berme_largeur_b_m,
        berme_profondeur_hb_m: s.berme_profondeur_hb_m,
        carapace,
        sous_couche_dn50_m: s.sous_couche.dn50_m,
        sous_couche_rho_kg_m3: s.sous_couche.rho_roche_kg_m3,
        sous_couche_nb_couches: s.sous_couche.nb_couches,
        noyau_dn50_m: s.noyau.dn50_m,
        noyau_rho_kg_m3: s.noyau.rho_roche_kg_m3,
        noyau_porosite_nv: s.noyau.porosite_nv,
        butee_largeur_bt_m: s.butee.largeur_bt_m,
        butee_epaisseur_m: s.butee.epaisseur_m,
        butee_dn50_m: s.butee.dn50_toe_m,
        butee_rho_kg_m3: s.butee.rho_roche_kg_m3,
        butee_nod_admissible: s.butee.nod_toe_admissible,
        revanche_carapace_ac_m: s.couronnement.revanche_carapace_ac_m,
        revanche_mur_rc_m: s.couronnement.revanche_mur_rc_m,
        largeur_crete_gc_m: s.couronnement.largeur_crete_gc_m,
        largeur_mur_m: s.couronnement.largeur_mur_m,
        rho_beton_mur_kg_m3: s.couronnement.rho_beton_kg_m3,
        cot_alpha_int: s.cot_alpha_int,
        dn50_int_m: s.dn50_int_m,
        rho_roche_int_kg_m3: s.rho_roche_int_kg_m3,
    }
}

pub fn handle_structure_multilayer(body: &[u8], data_dir: &Path) -> HttpReply {
    let req: MultilayerStructureRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };

    let mut spec = match req.spec {
        Some(dto) => dto_to_spec(dto),
        None => coupe_djen_djen_reference(),
    };
    if req.predimensionner_filtre_butee == Some(true) {
        let (sc, bt) = predimensionner_sous_couche_et_butee(&spec, req.sollicitation.hm0_pied_m);
        spec.sous_couche = sc;
        spec.butee = bt;
    }

    let soll = SollicitationPiedCoupe {
        hm0_pied_m: req.sollicitation.hm0_pied_m,
        tp_s: req.sollicitation.tp_s,
        tm_minus_1_0_s: req.sollicitation.tm_minus_1_0_s,
        tm_s: req.sollicitation.tm_s,
        beta_deg: req.sollicitation.beta_deg,
        n_vagues: req.sollicitation.n_vagues,
        q_admissible_l_s_m: req.sollicitation.q_admissible_l_s_m,
        niveau_surete: match req.sollicitation.niveau_surete {
            SafetyLevel::Moyenne => NiveauSurete::Moyenne,
            SafetyLevel::Design => NiveauSurete::Design,
        },
        echelle_modele_denom: req.sollicitation.echelle_modele_denom,
        rho_eau_bassin_kg_m3: req.sollicitation.rho_eau_bassin_kg_m3.unwrap_or(1000.0),
    };

    let ev = match evaluer_coupe_multicouche(&spec, &soll) {
        Ok(e) => e,
        Err(msg) => return HttpReply::bad_request(msg),
    };

    // Analogues CLASH avec TOUTES les vraies cotes de la coupe multicouche (ac_m, rc_m, gc_m, bt_m, ht_m, hb_m, b_berm_m)
    let clash = if req.include_clash_analogues.unwrap_or(true) {
        charger_clash_corpus(data_dir).ok().and_then(|corpus| {
            let requete = RequeteClash {
                hm0_toe_m: soll.hm0_pied_m,
                tm_m1_0_toe_s: soll.tm_minus_1_0_s,
                beta_deg: soll.beta_deg,
                h_m: ev.profondeur_pied_m,
                ht_m: ev.butee.ht_m,
                bt_m: spec.butee.largeur_bt_m,
                hb_m: spec.berme_profondeur_hb_m,
                b_berm_m: spec.berme_largeur_b_m,
                rc_m: spec.couronnement.revanche_mur_rc_m,
                ac_m: spec.couronnement.revanche_carapace_ac_m,
                gc_m: spec.couronnement.largeur_crete_gc_m,
                cotad: spec.cot_alpha_ext,
                cotaincl: spec.cot_alpha_ext,
                gf: ev.gamma_f,
                exclude_reference_id: None,
            };
            rechercher_analogues_clash(
                &corpus.records,
                &requete,
                10,
                ModeNoyauClash::Gaussien,
                PoolAnaloguesClash::WfFiableSeulement,
            )
            .ok()
            .map(|r| ClashAnaloguesResponse {
                corpus_rows: corpus.n_rows,
                wf_pool_rows: corpus.n_wf_pool,
                k: r.analogues.len(),
                kernel: ClashKernelModeDto::Gaussien,
                pool: ClashPoolModeDto::WfFiableSeulement,
                envelope: match r.envelope {
                    lem_domain::clash_analogues::EnvelopeStatus::InDomain => {
                        ClashEnvelopeStatusDto::InDomain
                    }
                    lem_domain::clash_analogues::EnvelopeStatus::Marginal => {
                        ClashEnvelopeStatusDto::Marginal
                    }
                    lem_domain::clash_analogues::EnvelopeStatus::Extrapolated => {
                        ClashEnvelopeStatusDto::Extrapolated
                    }
                    lem_domain::clash_analogues::EnvelopeStatus::OutOfDomain => {
                        ClashEnvelopeStatusDto::OutOfDomain
                    }
                },
                est_presentable: r.est_presentable,
                q_median_m3_s_m: r.q_median_m3_s_m,
                quantiles_q_m3_s_m: r.quantiles_q_m3_s_m,
                quantiles_log10_q_star: r.quantiles_log10_q_star,
                d_min: r.d_min,
                d_mean: r.d_mean,
                bandwidth: r.bandwidth,
                analogues: r
                    .analogues
                    .into_iter()
                    .map(|a| ClashAnalogueMatchDto {
                        id: a.id,
                        test_name: a.test_name,
                        reference_id: a.reference_id,
                        reference_citation: a.reference_citation,
                        wf_pool_eligible: a.wf_pool_eligible,
                        distance: a.distance,
                        poids_noyau: a.poids_noyau,
                        log10_q_star: a.log10_q_star,
                        q_obs_m3_s_m: a.q_obs_m3_s_m,
                        q_reechelle_m3_s_m: a.q_reechelle_m3_s_m,
                    })
                    .collect(),
                provenance: ProvenanceRef {
                    niveau: if r.est_presentable {
                        ProvenanceMarker::Fichier
                    } else {
                        ProvenanceMarker::NonVerifie
                    },
                    source: corpus.provenance.clone(),
                    presentable: r.est_presentable,
                },
                diagnostic: r.diagnostic.to_string(),
            })
        })
    } else {
        None
    };

    HttpReply::json(
        200,
        "OK",
        &MultilayerStructureResponse {
            spec_effective: spec_to_dto(&spec),
            evaluation: EvaluationCoupeMulticoucheDto {
                profondeur_pied_m: ev.profondeur_pied_m,
                hauteur_totale_m: ev.hauteur_totale_m,
                emprise_base_m: ev.emprise_base_m,
                epaisseur_carapace_m: ev.epaisseur_carapace_m,
                epaisseur_sous_couche_m: ev.epaisseur_sous_couche_m,
                masse_carapace_unitaire_t: ev.masse_carapace_unitaire_t,
                dn_carapace_requis_m: ev.dn_carapace_requis_m,
                masse_carapace_requise_t: ev.masse_carapace_requise_t,
                carapace_tient: ev.carapace_tient,
                carapace_message: ev.carapace_message,
                filtre: VerificationFiltreDto {
                    ratio_masse_carapace_filtre: ev.filtre.ratio_masse_carapace_filtre,
                    ratio_dn_carapace_filtre: ev.filtre.ratio_dn_carapace_filtre,
                    conforme: ev.filtre.conforme,
                    detail: ev.filtre.detail,
                },
                butee: VerificationButeePiedDto {
                    ht_m: ev.butee.ht_m,
                    hm_m: ev.butee.hm_m,
                    ratio_ht_sur_h: ev.butee.ratio_ht_sur_h,
                    ns_capacite: ev.butee.ns_capacite,
                    dn50_requis_m: ev.butee.dn50_requis_m,
                    masse_requise_t: ev.butee.masse_requise_t,
                    ratio_bt_sur_dn: ev.butee.ratio_bt_sur_dn,
                    tient: ev.butee.tient,
                    message: ev.butee.message,
                },
                q_eurotop_moyen_l_s_m: ev.q_eurotop_moyen_l_s_m,
                q_eurotop_design_l_s_m: ev.q_eurotop_design_l_s_m,
                ru_2pct_eurotop_m: ev.ru_2pct_eurotop_m,
                franchissement_tient: ev.franchissement_tient,
                franchissement_message: ev.franchissement_message,
                gamma_f: ev.gamma_f,
                gamma_b: ev.gamma_b,
                verdict_global: ev.verdict_global.to_string(),
                polygones: ev
                    .polygones
                    .into_iter()
                    .map(|p| PolygoneCouche2DDto {
                        id: p.id.to_string(),
                        label: p.label.to_string(),
                        points_xz_m: p.points_xz_m,
                        epaisseur_normale_m: p.epaisseur_normale_m,
                        aire_m2_par_ml: p.aire_m2_par_ml,
                        tonnage_apparent_t_par_ml: p.tonnage_apparent_t_par_ml,
                    })
                    .collect(),
                maquette: FicheMaquetteFroudeDto {
                    echelle_denom: ev.maquette.echelle_denom,
                    rho_eau_mer_kg_m3: ev.maquette.rho_eau_mer_kg_m3,
                    rho_eau_bassin_kg_m3: ev.maquette.rho_eau_bassin_kg_m3,
                    delta_proto: ev.maquette.delta_proto,
                    delta_modele: ev.maquette.delta_modele,
                    facteur_correction_masse_densite: ev.maquette.facteur_correction_masse_densite,
                    dn_carapace_modele_cm: ev.maquette.dn_carapace_modele_cm,
                    masse_carapace_proto_t: ev.maquette.masse_carapace_proto_t,
                    masse_carapace_modele_g: ev.maquette.masse_carapace_modele_g,
                    masse_sous_couche_modele_g: ev.maquette.masse_sous_couche_modele_g,
                    masse_butee_modele_g: ev.maquette.masse_butee_modele_g,
                    hauteur_totale_modele_cm: ev.maquette.hauteur_totale_modele_cm,
                    emprise_base_modele_cm: ev.maquette.emprise_base_modele_cm,
                    revanche_rc_modele_cm: ev.maquette.revanche_rc_modele_cm,
                },
            },
            clash,
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::Livre,
                source: "CIRIA C683 (Rock Manual ch.5 §5.2/§5.4 Éq.5.188) + EurOtop 2018 + Froude"
                    .to_string(),
                presentable: true,
            },
        },
    )
}

// =========================================================================
// 4. SOLVER NLSW 1D (`POST /api/solver/nlsw1d`)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
pub struct SolverNlsw1dRequest {
    pub profondeur_pied_m: f64,
    #[serde(default)]
    pub niveau_zh_m: Option<f64>,
    #[serde(default)]
    pub pente_avant_plage_tan: Option<f64>,
    pub cot_alpha_ouvrage: f64,
    pub revanche_rc_m: f64,
    #[serde(default)]
    pub largeur_crete_m: Option<f64>,
    pub hm0_m: f64,
    pub tp_s: f64,
    #[serde(default)]
    pub gamma_jonswap: Option<f64>,
    #[serde(default)]
    pub gamma_f_rugosite: Option<f64>,
    #[serde(default)]
    pub dn50_carapace_m: Option<f64>,
    #[serde(default)]
    pub coeff_frottement_fond: Option<f64>,
    /// `"jonswap"` | `"reguliere"`
    #[serde(default)]
    pub regime: Option<String>,
    #[serde(default)]
    pub duree_en_tp: Option<f64>,
    #[serde(default)]
    pub n_cells: Option<usize>,
    #[serde(default)]
    pub n_frames: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrameNlsw1dDto {
    pub t_s: f64,
    pub eta_zh_m: Vec<f64>,
    pub h_m: Vec<f64>,
    pub u_m_s: Vec<f64>,
    pub x_front_runup_m: f64,
    pub runup_m: f64,
    pub q_crete_l_s_m: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolverNlsw1dResponse {
    pub duree_simulee_s: f64,
    pub duree_analyse_s: f64,
    pub nb_pas_temps: usize,
    pub dx_m: f64,
    pub x_pied_ouvrage_m: f64,
    pub x_crete_debut_m: f64,
    pub x_crete_fin_m: f64,
    pub erreur_masse_relative: f64,
    pub ru_max_m: f64,
    pub ru_2pct_m: f64,
    pub q_moyen_l_s_m: f64,
    pub v_max_par_vague_l_m: f64,
    pub nb_vagues_incidentes: usize,
    pub nb_vagues_franchissantes: usize,
    pub kr_estime: f64,
    pub hm0_pied_simule_m: f64,
    pub x_m: Vec<f64>,
    pub z_fond_zh_m: Vec<f64>,
    pub eta_max_zh_m: Vec<f64>,
    pub eta_min_zh_m: Vec<f64>,
    pub hm0_local_m: Vec<f64>,
    pub t_serie_s: Vec<f64>,
    pub runup_serie_m: Vec<f64>,
    pub q_crete_serie_l_s_m: Vec<f64>,
    pub eta_pied_serie_m: Vec<f64>,
    pub frames: Vec<TrameNlsw1dDto>,
    pub provenance: ProvenanceRef,
}

pub fn handle_solver_nlsw1d(body: &[u8]) -> HttpReply {
    let req: SolverNlsw1dRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };
    let regime = match req.regime.as_deref().unwrap_or("jonswap") {
        "reguliere" => RegimeHouleNlsw::Reguliere,
        "jonswap" => RegimeHouleNlsw::JonswapIrreguliere,
        other => {
            return HttpReply::bad_request(format!(
                "Régime NLSW inconnu « {other} » (attendu : jonswap ou reguliere)."
            ));
        }
    };

    let cfg = ConfigSolveurNlsw1D {
        profondeur_pied_m: req.profondeur_pied_m,
        niveau_zh_m: req.niveau_zh_m.unwrap_or(0.0),
        pente_avant_plage_tan: req.pente_avant_plage_tan.unwrap_or(0.015),
        cot_alpha_ouvrage: req.cot_alpha_ouvrage,
        revanche_rc_m: req.revanche_rc_m,
        largeur_crete_m: req.largeur_crete_m.unwrap_or(5.0),
        hm0_m: req.hm0_m,
        tp_s: req.tp_s,
        gamma_jonswap: req.gamma_jonswap.unwrap_or(3.3),
        gamma_f_rugosite: req.gamma_f_rugosite.unwrap_or(0.50),
        dn50_carapace_m: req.dn50_carapace_m.unwrap_or(1.5),
        coeff_frottement_fond: req.coeff_frottement_fond.unwrap_or(0.0025),
        regime,
        duree_en_tp: req.duree_en_tp.unwrap_or(20.0),
        n_cells: req.n_cells.unwrap_or(220),
        n_frames: req.n_frames.unwrap_or(80),
    };

    let res = match simuler_nlsw_1d(&cfg) {
        Ok(r) => r,
        Err(e) => return HttpReply::bad_request(e.to_string()),
    };

    HttpReply::json(
        200,
        "OK",
        &SolverNlsw1dResponse {
            duree_simulee_s: res.duree_simulee_s,
            duree_analyse_s: res.duree_analyse_s,
            nb_pas_temps: res.nb_pas_temps,
            dx_m: res.dx_m,
            x_pied_ouvrage_m: res.x_pied_ouvrage_m,
            x_crete_debut_m: res.x_crete_debut_m,
            x_crete_fin_m: res.x_crete_fin_m,
            erreur_masse_relative: res.erreur_masse_relative,
            ru_max_m: res.ru_max_m,
            ru_2pct_m: res.ru_2pct_m,
            q_moyen_l_s_m: res.q_moyen_l_s_m,
            v_max_par_vague_l_m: res.v_max_par_vague_l_m,
            nb_vagues_incidentes: res.nb_vagues_incidentes,
            nb_vagues_franchissantes: res.nb_vagues_franchissantes,
            kr_estime: res.kr_estime,
            hm0_pied_simule_m: res.hm0_pied_simule_m,
            x_m: res.x_m,
            z_fond_zh_m: res.z_fond_zh_m,
            eta_max_zh_m: res.eta_max_zh_m,
            eta_min_zh_m: res.eta_min_zh_m,
            hm0_local_m: res.hm0_local_m,
            t_serie_s: res.t_serie_s,
            runup_serie_m: res.runup_serie_m,
            q_crete_serie_l_s_m: res.q_crete_serie_l_s_m,
            eta_pied_serie_m: res.eta_pied_serie_m,
            frames: res
                .frames
                .into_iter()
                .map(|f| TrameNlsw1dDto {
                    t_s: f.t_s,
                    eta_zh_m: f.eta_zh_m,
                    h_m: f.h_m,
                    u_m_s: f.u_m_s,
                    x_front_runup_m: f.x_front_runup_m,
                    runup_m: f.runup_m,
                    q_crete_l_s_m: f.q_crete_l_s_m,
                })
                .collect(),
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::Calcule,
                source: "Solveur Volumes Finis NLSW 1D (MUSCL-HLL + Audusse 2004 + Van Gent 1995)"
                    .to_string(),
                presentable: true,
            },
        },
    )
}

// =========================================================================
// 5. UNIFIED 1:1 PORT, QUAYS & MOORED SHIP (`POST /api/port/evaluate`)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
pub struct PortEvaluateRequestDto {
    pub hm0_large_m: f64,
    pub tp_s: f64,
    pub dir_houle_deg: f64,
    pub niveau_zh_m: f64,
    pub profondeur_bassin_m: f64,
    pub digue_architecture: String,
    pub digue_angle_deg: f64,
    pub digue_longueur_m: f64,
    pub digue_rc_m: f64,
    pub digue_dn_m: f64,
    pub digue_cot_alpha: f64,
    pub digue_kd: f64,
    pub largeur_passe_m: f64,
    pub quai_nord_arch: String,
    pub quai_nord_longueur_m: f64,
    pub quai_nord_cote_m: f64,
    pub quai_est_arch: String,
    pub fond_darse_arch: String,
    pub navire_classe: String,
    pub amarrage_mou_pct: f64,
    pub nb_aussieres: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct BilanDigueDto {
    pub hm0_pied_m: f64,
    pub longueur_onde_pied_m: f64,
    pub kr_digue: f64,
    pub kt_transmission: f64,
    pub q_surverse_l_s_m: f64,
    pub dn_requis_m: f64,
    pub utilisation_stabilite: f64,
    pub verdict: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct BilanQuaiDto {
    pub id: String,
    pub label: String,
    pub architecture: String,
    pub kr_effectif: f64,
    pub kd_diffraction: f64,
    pub hs_devant_quai_m: f64,
    pub hs_onde_longue_m: f64,
    pub energie_absorbee_pct: f64,
    pub statut_calme: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct BilanNavireDto {
    pub classe: String,
    pub hs_poste_m: f64,
    pub hs_adm_pianc_m: f64,
    pub roulis_max_deg: f64,
    pub tangage_max_deg: f64,
    pub pilonnement_max_m: f64,
    pub cavalement_max_m: f64,
    pub embardee_max_m: f64,
    pub lacet_max_deg: f64,
    pub tension_max_kn: f64,
    pub tension_mbl_pct: f64,
    pub compression_defense_kn: f64,
    pub verdict_tenue: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct GrilleAgitationDto {
    pub nx: usize,
    pub nz: usize,
    pub x_min_m: f64,
    pub x_max_m: f64,
    pub z_min_m: f64,
    pub z_max_m: f64,
    pub hs_m: Vec<f32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PortEvaluateResponseDto {
    pub digue: BilanDigueDto,
    pub quai_nord: BilanQuaiDto,
    pub quai_est: BilanQuaiDto,
    pub fond_darse: BilanQuaiDto,
    pub facteur_reverberation_bassin: f64,
    pub navire: BilanNavireDto,
    pub grille_agitation: GrilleAgitationDto,
    pub provenance: ProvenanceRef,
}

fn parse_arch_quai(raw: &str) -> Result<lem_physics::port_agitation::ArchitectureQuai, String> {
    use lem_physics::port_agitation::ArchitectureQuai;
    match raw {
        "jarlan_perfore" => Ok(ArchitectureQuai::JarlanPerfore),
        "pieux_talus" => Ok(ArchitectureQuai::PieuxTalus),
        "poids_plein" => Ok(ArchitectureQuai::PoidsPlein),
        "plage_absorbante" => Ok(ArchitectureQuai::PlageAbsorbante),
        other => Err(format!("ArchitectureQuai inconnue : {other}")),
    }
}

fn format_arch_quai(a: lem_physics::port_agitation::ArchitectureQuai) -> String {
    use lem_physics::port_agitation::ArchitectureQuai;
    match a {
        ArchitectureQuai::JarlanPerfore => "jarlan_perfore",
        ArchitectureQuai::PieuxTalus => "pieux_talus",
        ArchitectureQuai::PoidsPlein => "poids_plein",
        ArchitectureQuai::PlageAbsorbante => "plage_absorbante",
    }
    .to_string()
}

pub fn handle_port_evaluate(body: &[u8]) -> HttpReply {
    use lem_physics::port_agitation::{
        ArchitectureDigue, ClasseNavirePortuaire, EntreesPortUnifie1_1, evaluer_port_unifie_1_1,
    };

    let req: PortEvaluateRequestDto = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };

    let digue_architecture = match req.digue_architecture.as_str() {
        "talus_multicouche" => ArchitectureDigue::TalusMulticouche,
        "caisson_mixte" => ArchitectureDigue::CaissonMixte,
        other => return HttpReply::bad_request(format!("digue_architecture inconnue : {other}")),
    };
    let quai_nord_arch = match parse_arch_quai(&req.quai_nord_arch) {
        Ok(v) => v,
        Err(msg) => return HttpReply::bad_request(msg),
    };
    let quai_est_arch = match parse_arch_quai(&req.quai_est_arch) {
        Ok(v) => v,
        Err(msg) => return HttpReply::bad_request(msg),
    };
    let fond_darse_arch = match parse_arch_quai(&req.fond_darse_arch) {
        Ok(v) => v,
        Err(msg) => return HttpReply::bad_request(msg),
    };
    let navire_classe = match req.navire_classe.as_str() {
        "porte_conteneurs_400m" => ClasseNavirePortuaire::PorteConteneurs400m,
        "methanier_295m" => ClasseNavirePortuaire::Methanier295m,
        "vraquier_225m" => ClasseNavirePortuaire::Vraquier225m,
        "roro_190m" => ClasseNavirePortuaire::RoRo190m,
        other => return HttpReply::bad_request(format!("navire_classe inconnue : {other}")),
    };

    let entrees = EntreesPortUnifie1_1 {
        hm0_large_m: req.hm0_large_m,
        tp_s: req.tp_s,
        dir_houle_deg: req.dir_houle_deg,
        niveau_zh_m: req.niveau_zh_m,
        profondeur_bassin_m: req.profondeur_bassin_m,
        digue_architecture,
        digue_angle_deg: req.digue_angle_deg,
        digue_longueur_m: req.digue_longueur_m,
        digue_rc_m: req.digue_rc_m,
        digue_dn_m: req.digue_dn_m,
        digue_cot_alpha: req.digue_cot_alpha,
        digue_kd: req.digue_kd,
        largeur_passe_m: req.largeur_passe_m,
        quai_nord_arch,
        quai_nord_longueur_m: req.quai_nord_longueur_m,
        quai_nord_cote_m: req.quai_nord_cote_m,
        quai_est_arch,
        fond_darse_arch,
        navire_classe,
        amarrage_mou_pct: req.amarrage_mou_pct,
        nb_aussieres: req.nb_aussieres,
    };

    match evaluer_port_unifie_1_1(&entrees) {
        Ok(res) => {
            let map_q = |q: lem_physics::port_agitation::BilanQuai1_1| BilanQuaiDto {
                id: q.id,
                label: q.label,
                architecture: format_arch_quai(q.architecture),
                kr_effectif: q.kr_effectif,
                kd_diffraction: q.kd_diffraction,
                hs_devant_quai_m: q.hs_devant_quai_m,
                hs_onde_longue_m: q.hs_onde_longue_m,
                energie_absorbee_pct: q.energie_absorbee_pct,
                statut_calme: q.statut_calme,
            };
            HttpReply::json(
                200,
                "OK",
                &PortEvaluateResponseDto {
                    digue: BilanDigueDto {
                        hm0_pied_m: res.digue.hm0_pied_m,
                        longueur_onde_pied_m: res.digue.longueur_onde_pied_m,
                        kr_digue: res.digue.kr_digue,
                        kt_transmission: res.digue.kt_transmission,
                        q_surverse_l_s_m: res.digue.q_surverse_l_s_m,
                        dn_requis_m: res.digue.dn_requis_m,
                        utilisation_stabilite: res.digue.utilisation_stabilite,
                        verdict: res.digue.verdict,
                    },
                    quai_nord: map_q(res.quai_nord),
                    quai_est: map_q(res.quai_est),
                    fond_darse: map_q(res.fond_darse),
                    facteur_reverberation_bassin: res.facteur_reverberation_bassin,
                    navire: BilanNavireDto {
                        classe: req.navire_classe,
                        hs_poste_m: res.navire.hs_poste_m,
                        hs_adm_pianc_m: res.navire.hs_adm_pianc_m,
                        roulis_max_deg: res.navire.roulis_max_deg,
                        tangage_max_deg: res.navire.tangage_max_deg,
                        pilonnement_max_m: res.navire.pilonnement_max_m,
                        cavalement_max_m: res.navire.cavalement_max_m,
                        embardee_max_m: res.navire.embardee_max_m,
                        lacet_max_deg: res.navire.lacet_max_deg,
                        tension_max_kn: res.navire.tension_max_kn,
                        tension_mbl_pct: res.navire.tension_mbl_pct,
                        compression_defense_kn: res.navire.compression_defense_kn,
                        verdict_tenue: res.navire.verdict_tenue,
                    },
                    grille_agitation: GrilleAgitationDto {
                        nx: res.grille_agitation.nx,
                        nz: res.grille_agitation.nz,
                        x_min_m: res.grille_agitation.x_min_m,
                        x_max_m: res.grille_agitation.x_max_m,
                        z_min_m: res.grille_agitation.z_min_m,
                        z_max_m: res.grille_agitation.z_max_m,
                        hs_m: res.grille_agitation.hs_m,
                    },
                    provenance: ProvenanceRef {
                        niveau: ProvenanceMarker::Livre,
                        source: res.provenance.to_string(),
                        presentable: true,
                    },
                },
            )
        }
        Err(err) => HttpReply::bad_request(err.to_string()),
    }
}

// =========================================================================
// 6. SOLVEUR SPATIAL 2DH MULTI-OUVRAGES (`POST /api/solver/domain2d` + `/binary`)
// =========================================================================

pub const LEM2_BINARY_MAGIC: u32 = 0x324D_454C; // "LEM2" en little-endian (5 grilles f32)
pub const LEM3_BINARY_MAGIC: u32 = 0x334D_454C; // "LEM3" en little-endian (7 grilles Celeris temps réel : zb, Hs, η, ux, uz, écume, η_seiche)

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Domain2DJaugeDto {
    pub id: u32,
    pub x_m: f64,
    pub z_m: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Domain2DJaugeMesureDto {
    pub id: u32,
    pub eta_zh_m: f32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hm0_m: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub energie_j_m2: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Domain2DOuvrageDto {
    pub id: String,
    pub label: String,
    pub famille: String,
    pub cx_m: f64,
    pub cz_m: f64,
    pub longueur_m: f64,
    pub largeur_m: f64,
    pub angle_deg: f64,
    pub cote_crete_m: f64,
    #[serde(default = "d2d_default_cot_alpha")]
    pub cot_alpha: f64,
    #[serde(default = "d2d_default_dn50")]
    pub dn50_m: f64,
    #[serde(default = "d2d_default_kd")]
    pub kd_hudson: f64,
    #[serde(default = "d2d_default_porosite")]
    pub porosite: f64,
    #[serde(default)]
    pub souille_dragage_m: Option<f64>,
    #[serde(default)]
    pub sommets_xz: Vec<[f64; 2]>,
    #[serde(default)]
    pub rayon_conge_m: f64,
}

fn d2d_default_cot_alpha() -> f64 { 2.0 }
fn d2d_default_dn50() -> f64 { 1.8 }
fn d2d_default_kd() -> f64 { 7.0 }
fn d2d_default_porosite() -> f64 { 0.35 }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Domain2DNavireRequestDto {
    pub classe: String,
    pub quai_id: String,
    #[serde(default = "d2d_default_mou")]
    pub amarrage_mou_pct: f64,
    #[serde(default = "d2d_default_aussieres")]
    pub nb_aussieres: u32,
}

fn d2d_default_mou() -> f64 { 1.5 }
fn d2d_default_aussieres() -> u32 { 12 }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Domain2DSimulateRequestDto {
    #[serde(default)]
    pub terrain: Option<crate::terrain::SourceTerrain>,
    #[serde(default = "d2d_default_type_projet")]
    pub type_projet: String,
    #[serde(default = "d2d_default_domaine_x")]
    pub largeur_domaine_x_m: f64,
    #[serde(default = "d2d_default_domaine_z")]
    pub longueur_domaine_z_m: f64,
    #[serde(default = "d2d_default_prof_large")]
    pub profondeur_large_m: f64,
    #[serde(default = "d2d_default_cote_rivage")]
    pub cote_rivage_m: f64,
    #[serde(default = "d2d_default_prof_port")]
    pub profondeur_bassin_port_m: f64,
    pub hm0_large_m: f64,
    pub tp_s: f64,
    #[serde(default)]
    pub dir_houle_deg: f64,
    #[serde(default)]
    pub niveau_eau_zh_m: f64,
    #[serde(default = "d2d_default_res_grille")]
    pub resolution_grille: usize,
    #[serde(default = "d2d_default_pas_temps")]
    pub nb_pas_temps: usize,
    #[serde(default)]
    pub ouvrages: Vec<Domain2DOuvrageDto>,
    #[serde(default)]
    pub navire: Option<Domain2DNavireRequestDto>,
    #[serde(default)]
    pub celeris_session_id: Option<String>,
    #[serde(default)]
    pub celeris_step_only: Option<bool>,
    #[serde(default)]
    pub celeris_substeps: Option<usize>,
    #[serde(default)]
    pub jauges: Vec<Domain2DJaugeDto>,
}

fn d2d_default_type_projet() -> String { "port_maritime".to_string() }
fn d2d_default_domaine_x() -> f64 { 900.0 }
fn d2d_default_domaine_z() -> f64 { 760.0 }
fn d2d_default_prof_large() -> f64 { 30.0 }
fn d2d_default_cote_rivage() -> f64 { 3.5 }
fn d2d_default_prof_port() -> f64 { 16.5 }
fn d2d_default_res_grille() -> usize { 96 }
fn d2d_default_pas_temps() -> usize { 180 }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Domain2DOuvrageBilanDto {
    pub id: String,
    pub label: String,
    pub famille: String,
    pub profondeur_debut_m: f64,
    pub profondeur_fin_m: f64,
    pub profondeur_moyenne_m: f64,
    pub emprise_fond_max_m: f64,
    pub volume_estime_m3: f64,
    pub hs_incidente_m: f64,
    pub hs_abritee_m: f64,
    pub kr_effectif: f64,
    pub energie_dissipee_pct: f64,
    pub force_max_kn_par_m: f64,
    pub q_franchissement_l_s_m: f64,
    pub dn50_requis_m: f64,
    pub sf_glissement: f64,
    pub sf_renversement: f64,
    pub affouillement_pied_m: f64,
    pub taux_utilisation: f64,
    pub verdict: String,
    pub alerte_physique: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Domain2DNavireBilanDto {
    pub quai_id: String,
    pub classe: String,
    pub profondeur_poste_m: f64,
    pub tirant_eau_m: f64,
    pub pied_pilote_ok: bool,
    pub hs_poste_m: f64,
    pub hs_adm_pianc_m: f64,
    pub roulis_max_deg: f64,
    pub tangage_max_deg: f64,
    pub pilonnement_max_m: f64,
    pub cavalement_max_m: f64,
    pub embardee_max_m: f64,
    pub lacet_max_deg: f64,
    pub tension_max_kn: f64,
    pub tension_mbl_pct: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mbl_kn: Option<f64>,
    pub compression_defense_kn: f64,
    pub verdict: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Domain2DHeaderDto {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub revision: Option<crate::spatial_studies::RevisionRef>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub terrain: Option<crate::terrain::ReferenceTerrain>,
    pub nx: usize,
    pub nz: usize,
    pub x_min_m: f64,
    pub x_max_m: f64,
    pub z_min_m: f64,
    pub z_max_m: f64,
    pub dx_m: f64,
    pub dz_m: f64,
    pub temps_final_s: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub celeris_session_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub celeris_frame: Option<u64>,
    pub bilans_ouvrages: Vec<Domain2DOuvrageBilanDto>,
    pub bilan_navire: Option<Domain2DNavireBilanDto>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub mesures_jauges: Vec<Domain2DJaugeMesureDto>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pose_navire_6dof: Option<[f64; 8]>,
    pub provenance: ProvenanceRef,
}

#[derive(Debug, Clone, Serialize)]
pub struct Domain2DSimulateResponseDto {
    #[serde(flatten)]
    pub header: Domain2DHeaderDto,
    pub zb_fond_m: Vec<f32>,
    pub hs_champ_m: Vec<f32>,
    pub eta_inst_m: Vec<f32>,
    pub vitesse_m_s: Vec<f32>,
    pub deferlement_masque: Vec<f32>,
}

fn parse_classe_navire(raw: &str) -> Result<lem_physics::port_agitation::ClasseNavirePortuaire, String> {
    use lem_physics::port_agitation::ClasseNavirePortuaire;
    match raw {
        "porte_conteneurs_400m" => Ok(ClasseNavirePortuaire::PorteConteneurs400m),
        "methanier_295m" => Ok(ClasseNavirePortuaire::Methanier295m),
        "vraquier_225m" => Ok(ClasseNavirePortuaire::Vraquier225m),
        "roro_190m" => Ok(ClasseNavirePortuaire::RoRo190m),
        other => Err(format!("ClasseNavirePortuaire inconnue : {other}")),
    }
}

fn format_classe_navire(c: lem_physics::port_agitation::ClasseNavirePortuaire) -> String {
    use lem_physics::port_agitation::ClasseNavirePortuaire;
    match c {
        ClasseNavirePortuaire::PorteConteneurs400m => "porte_conteneurs_400m",
        ClasseNavirePortuaire::Methanier295m => "methanier_295m",
        ClasseNavirePortuaire::Vraquier225m => "vraquier_225m",
        ClasseNavirePortuaire::RoRo190m => "roro_190m",
    }
    .to_string()
}

fn executer_domaine_2d(
    body: &[u8],
) -> Result<(Domain2DHeaderDto, lem_physics::solveur_2d::SortieDomaineSpatial2D), HttpReply> {
    use lem_physics::solveur_2d::{
        ConfigDomaineSpatial2D, FamilleOuvrage2D, NavireAmarreSpatial2D, OuvrageSpatial2D,
        TypeProjetHydraulique, simuler_domaine_spatial_2d,
    };

    let req: Domain2DSimulateRequestDto = serde_json::from_slice(body)
        .map_err(|e| HttpReply::bad_request(format!("JSON invalide : {e}")))?;
    if req.terrain.is_some() {
        return Err(HttpReply::bad_request("Un levé nécessite une session binaire LEM3."));
    }

    let type_projet = match req.type_projet.as_str() {
        "port_maritime" => TypeProjetHydraulique::PortMaritime,
        "littoral_plage" => TypeProjetHydraulique::LittoralPlage,
        "station_dessalement" => TypeProjetHydraulique::StationDessalement,
        "barrage_hydraulique" => TypeProjetHydraulique::BarrageHydraulique,
        other => return Err(HttpReply::bad_request(format!("type_projet inconnu : {other}"))),
    };

    let mut ouvrages = Vec::with_capacity(req.ouvrages.len());
    for o in req.ouvrages {
        let famille = FamilleOuvrage2D::from_code(&o.famille).map_err(HttpReply::bad_request)?;
        ouvrages.push(OuvrageSpatial2D {
            id: o.id,
            label: o.label,
            famille,
            cx_m: o.cx_m,
            cz_m: o.cz_m,
            longueur_m: o.longueur_m,
            largeur_m: o.largeur_m,
            angle_deg: o.angle_deg,
            cote_crete_m: o.cote_crete_m,
            cot_alpha: o.cot_alpha,
            dn50_m: o.dn50_m,
            kd_hudson: o.kd_hudson,
            porosite: o.porosite,
            souille_dragage_m: o.souille_dragage_m,
            sommets_xz: o.sommets_xz,
            rayon_conge_m: o.rayon_conge_m,
        });
    }

    let navire = match req.navire {
        Some(n) => {
            let classe = parse_classe_navire(&n.classe).map_err(HttpReply::bad_request)?;
            Some(NavireAmarreSpatial2D {
                classe,
                quai_id: n.quai_id,
                amarrage_mou_pct: n.amarrage_mou_pct,
                nb_aussieres: n.nb_aussieres,
            })
        }
        None => None,
    };

    let cfg = ConfigDomaineSpatial2D {
        terrain: None,
        type_projet,
        largeur_domaine_x_m: req.largeur_domaine_x_m,
        longueur_domaine_z_m: req.longueur_domaine_z_m,
        profondeur_large_m: req.profondeur_large_m,
        cote_rivage_m: req.cote_rivage_m,
        profondeur_bassin_port_m: req.profondeur_bassin_port_m,
        hm0_large_m: req.hm0_large_m,
        tp_s: req.tp_s,
        dir_houle_deg: req.dir_houle_deg,
        niveau_eau_zh_m: req.niveau_eau_zh_m,
        resolution_grille: req.resolution_grille,
        nb_pas_temps: req.nb_pas_temps,
        ouvrages,
        navire,
    };

    let out = simuler_domaine_spatial_2d(&cfg)
        .map_err(|e| HttpReply::bad_request(e.to_string()))?;

    let bilans_ouvrages = out
        .bilans_ouvrages
        .iter()
        .map(|b| Domain2DOuvrageBilanDto {
            id: b.id.clone(),
            label: b.label.clone(),
            famille: b.famille.code_str().to_string(),
            profondeur_debut_m: b.profondeur_debut_m,
            profondeur_fin_m: b.profondeur_fin_m,
            profondeur_moyenne_m: b.profondeur_moyenne_m,
            emprise_fond_max_m: b.emprise_fond_max_m,
            volume_estime_m3: b.volume_estime_m3,
            hs_incidente_m: b.hs_incidente_m,
            hs_abritee_m: b.hs_abritee_m,
            kr_effectif: b.kr_effectif,
            energie_dissipee_pct: b.energie_dissipee_pct,
            force_max_kn_par_m: b.force_max_kn_par_m,
            q_franchissement_l_s_m: b.q_franchissement_l_s_m,
            dn50_requis_m: b.dn50_requis_m,
            sf_glissement: b.sf_glissement,
            sf_renversement: b.sf_renversement,
            affouillement_pied_m: b.affouillement_pied_m,
            taux_utilisation: b.taux_utilisation,
            verdict: b.verdict.clone(),
            alerte_physique: b.alerte_physique.clone(),
        })
        .collect();

    let bilan_navire = out.bilan_navire.as_ref().map(|n| Domain2DNavireBilanDto {
        quai_id: n.quai_id.clone(),
        classe: format_classe_navire(n.classe),
        profondeur_poste_m: n.profondeur_poste_m,
        tirant_eau_m: n.tirant_eau_m,
        pied_pilote_ok: n.pied_pilote_ok,
        hs_poste_m: n.hs_poste_m,
        hs_adm_pianc_m: n.hs_adm_pianc_m,
        roulis_max_deg: n.roulis_max_deg,
        tangage_max_deg: n.tangage_max_deg,
        pilonnement_max_m: n.pilonnement_max_m,
        cavalement_max_m: n.cavalement_max_m,
        embardee_max_m: n.embardee_max_m,
        lacet_max_deg: n.lacet_max_deg,
        tension_max_kn: n.tension_max_kn,
        tension_mbl_pct: n.tension_mbl_pct,
        mbl_kn: Some(n.classe.caracteristiques().6),
        compression_defense_kn: n.compression_defense_kn,
        verdict: n.verdict.clone(),
    });

    let header = Domain2DHeaderDto {
        revision: None,
        terrain: None,
        nx: out.nx,
        nz: out.nz,
        x_min_m: out.x_min_m,
        x_max_m: out.x_max_m,
        z_min_m: out.z_min_m,
        z_max_m: out.z_max_m,
        dx_m: out.dx_m,
        dz_m: out.dz_m,
        temps_final_s: out.temps_final_s,
        celeris_session_id: None,
        celeris_frame: None,
        bilans_ouvrages,
        bilan_navire,
        mesures_jauges: Vec::new(),
        pose_navire_6dof: None,
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Calcule,
            source: out.provenance.to_string(),
            presentable: true,
        },
    };

    Ok((header, out))
}

pub fn handle_solver_domain2d(body: &[u8]) -> HttpReply {
    match executer_domaine_2d(body) {
        Ok((header, out)) => HttpReply::json(
            200,
            "OK",
            &Domain2DSimulateResponseDto {
                header,
                zb_fond_m: out.zb_fond_m,
                hs_champ_m: out.hs_champ_m,
                eta_inst_m: out.eta_inst_m,
                vitesse_m_s: out.vitesse_m_s,
                deferlement_masque: out.deferlement_masque,
            },
        ),
        Err(reply) => reply,
    }
}

struct CachedCelerisSession {
    last_used: std::time::Instant,
    session: lem_physics::solveur_celeris::SessionCelerisTempsReel,
    base_header: Domain2DHeaderDto,
}

type CelerisCache = std::sync::Mutex<std::collections::VecDeque<CachedCelerisSession>>;

// Multi-request tests must not evict one another from the two-session cache.
#[cfg(test)]
pub(crate) static SESSION_TEST: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn get_celeris_cache() -> &'static CelerisCache {
    static CACHE: std::sync::OnceLock<CelerisCache> = std::sync::OnceLock::new();
    CACHE.get_or_init(Default::default)
}

fn new_celeris_id() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    format!("lem3-{}-{}-{}", std::process::id(), now.as_nanos(), SEQ.fetch_add(1, Ordering::Relaxed))
}

// The server-issued ID identifies an immutable configuration, including the gauges.
// A step can advance it, never supply replacement geometry or reinitialize it.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CelerisStep {
    #[serde(default)]
    revision: Option<crate::spatial_studies::RevisionRef>,
    celeris_step_only: bool,
    celeris_session_id: String,
    celeris_frame: u64,
    temps_final_s: f64,
    celeris_substeps: Option<usize>,
}

fn celeris_conflict(message: &str) -> HttpReply {
    HttpReply::json(409, "Conflict", &serde_json::json!({
        "error": "celeris_conflict", "message": message
    }))
}

fn advance_celeris(step: CelerisStep) -> HttpReply {
    let Ok(mut cache) = get_celeris_cache().lock() else {
        return celeris_conflict("Cache Celeris indisponible.");
    };
    let Some(cached) = cache.iter_mut().find(|entry|
        entry.base_header.celeris_session_id.as_ref() == Some(&step.celeris_session_id)
    ) else {
        return celeris_conflict("Session Celeris inconnue. Relancer la simulation.");
    };
    let header = &mut cached.base_header;
    if step.revision != header.revision
        || !step.celeris_step_only || cached.last_used.elapsed().as_secs() >= 300
        || header.celeris_frame != Some(step.celeris_frame)
        || (header.temps_final_s - step.temps_final_s).abs() > 1e-9
    {
        return celeris_conflict("Session expirée ou trame périmée. Relancer la simulation.");
    }
    let trame = cached.session.avancer(step.celeris_substeps.unwrap_or(4).clamp(1, 64));
    cached.last_used = std::time::Instant::now();
    header.celeris_frame = Some(step.celeris_frame + 1);
    header.temps_final_s = trame.temps_s;
    header.pose_navire_6dof = trame.pose_navire_6dof;
    header.mesures_jauges = construire_mesures_jauges_celeris(&trame);
    match empaqueter_binaire_aligne(
        LEM3_BINARY_MAGIC, header, trame.nx, trame.nz,
        &[&trame.zb_eff_m, &trame.hs_glissant_m, &trame.eta_zh_m, &trame.u_x_m_s,
          &trame.u_z_m_s, &trame.ecume_intensite, &trame.eta_seiche_m],
    ) {
        Ok(pkt) => HttpReply::binary(200, "OK", pkt),
        Err(r) => r,
    }
}

pub(crate) fn current_spatial_result(
    revision: &crate::spatial_studies::RevisionRef,
    session: &str,
    frame: u64,
    time_s: f64,
) -> bool {
    get_celeris_cache().lock().is_ok_and(|cache| cache.iter().any(|entry| {
        let header = &entry.base_header;
        entry.last_used.elapsed().as_secs() < 300
            && header.revision.as_ref() == Some(revision)
            && header.celeris_session_id.as_deref() == Some(session)
            && header.celeris_frame == Some(frame)
            && (header.temps_final_s - time_s).abs() <= 1e-9
    }))
}

fn empaqueter_binaire_aligne(magic: u32, header: &Domain2DHeaderDto, nx: usize, nz: usize, slices: &[&[f32]]) -> Result<Vec<u8>, HttpReply> {
    let mut header_bytes = serde_json::to_vec(header)
        .map_err(|e| HttpReply::bad_request(format!("Erreur sérialisation entête : {e}")))?;
    while header_bytes.len() % 4 != 0 {
        header_bytes.push(b' ');
    }
    let floats_bytes = nx * nz * 4 * slices.len();
    let mut packet = Vec::with_capacity(16 + header_bytes.len() + floats_bytes);
    packet.extend_from_slice(&magic.to_le_bytes());
    packet.extend_from_slice(&(header_bytes.len() as u32).to_le_bytes());
    packet.extend_from_slice(&(nx as u32).to_le_bytes());
    packet.extend_from_slice(&(nz as u32).to_le_bytes());
    packet.extend_from_slice(&header_bytes);
    for slice in slices {
        for &val in *slice {
            packet.extend_from_slice(&val.to_le_bytes());
        }
    }
    Ok(packet)
}

fn construire_mesures_jauges_celeris(
    trame: &lem_physics::solveur_celeris::TrameTempsReelCeleris,
) -> Vec<Domain2DJaugeMesureDto> {
    trame
        .mesures_jauges
        .iter()
        .enumerate()
        .map(|(idx, &(id, eta_zh_m))| {
            let spec = trame
                .jauges_spectrales
                .get(idx)
                .copied()
                .filter(|&(gid, _, _)| gid == id)
                .or_else(|| {
                    trame
                        .jauges_spectrales
                        .iter()
                        .copied()
                        .find(|&(gid, _, _)| gid == id)
                });
            Domain2DJaugeMesureDto {
                id,
                eta_zh_m,
                hm0_m: spec.map(|(_, hm0, _)| hm0),
                energie_j_m2: spec.map(|(_, _, e)| e),
            }
        })
        .collect()
}

pub(crate) fn handle_celeris_streaming_binary(
    req: Domain2DSimulateRequestDto,
    revision: Option<crate::spatial_studies::RevisionRef>,
) -> HttpReply {
    use lem_physics::solveur_2d::{
        ConfigDomaineSpatial2D, FamilleOuvrage2D, NavireAmarreSpatial2D, OuvrageSpatial2D,
        TypeProjetHydraulique, evaluer_bilans_sur_champs_2d,
    };
    use lem_physics::solveur_celeris::{JaugeHoule2D, SessionCelerisTempsReel};

    let jauges_phys: Vec<JaugeHoule2D> = req
        .jauges
        .iter()
        .map(|j| JaugeHoule2D {
            id: j.id,
            x_m: j.x_m,
            z_m: j.z_m,
        })
        .collect();

    // Initialisation ou reconfiguration complète de la session Celeris temps réel
    let type_projet = match req.type_projet.as_str() {
        "port_maritime" => TypeProjetHydraulique::PortMaritime,
        "littoral_plage" => TypeProjetHydraulique::LittoralPlage,
        "station_dessalement" => TypeProjetHydraulique::StationDessalement,
        "barrage_hydraulique" => TypeProjetHydraulique::BarrageHydraulique,
        other => return HttpReply::bad_request(format!("type_projet inconnu : {other}")),
    };

    let mut ouvrages = Vec::with_capacity(req.ouvrages.len());
    for o in req.ouvrages {
        let famille = match FamilleOuvrage2D::from_code(&o.famille) {
            Ok(f) => f,
            Err(e) => return HttpReply::bad_request(e),
        };
        ouvrages.push(OuvrageSpatial2D {
            id: o.id,
            label: o.label,
            famille,
            cx_m: o.cx_m,
            cz_m: o.cz_m,
            longueur_m: o.longueur_m,
            largeur_m: o.largeur_m,
            angle_deg: o.angle_deg,
            cote_crete_m: o.cote_crete_m,
            cot_alpha: o.cot_alpha,
            dn50_m: o.dn50_m,
            kd_hudson: o.kd_hudson,
            porosite: o.porosite,
            souille_dragage_m: o.souille_dragage_m,
            sommets_xz: o.sommets_xz,
            rayon_conge_m: o.rayon_conge_m,
        });
    }

    let navire = match req.navire {
        Some(n) => match parse_classe_navire(&n.classe) {
            Ok(classe) => Some(NavireAmarreSpatial2D {
                classe,
                quai_id: n.quai_id,
                amarrage_mou_pct: n.amarrage_mou_pct,
                nb_aussieres: n.nb_aussieres,
            }),
            Err(e) => return HttpReply::bad_request(e),
        },
        None => None,
    };

    let (reference, terrain) = match req.terrain {
        Some(source) => match source.lire() {
            Ok((r, t)) => {
                if (r.largeur_m - req.largeur_domaine_x_m).abs() > 1e-8
                    || (r.longueur_m - req.longueur_domaine_z_m).abs() > 1e-8 {
                    return HttpReply::bad_request("Le domaine ne correspond pas aux dimensions du levé.");
                }
                (Some(r), Some(t))
            }
            Err(e) => return HttpReply::bad_request(e),
        },
        None => (None, None),
    };
    let cfg = ConfigDomaineSpatial2D {
        terrain,
        type_projet,
        largeur_domaine_x_m: req.largeur_domaine_x_m,
        longueur_domaine_z_m: req.longueur_domaine_z_m,
        profondeur_large_m: req.profondeur_large_m,
        cote_rivage_m: req.cote_rivage_m,
        profondeur_bassin_port_m: req.profondeur_bassin_port_m,
        hm0_large_m: req.hm0_large_m,
        tp_s: req.tp_s,
        dir_houle_deg: req.dir_houle_deg,
        niveau_eau_zh_m: req.niveau_eau_zh_m,
        resolution_grille: req.resolution_grille,
        nb_pas_temps: req.nb_pas_temps,
        ouvrages,
        navire,
    };

    let mut session = match SessionCelerisTempsReel::nouvelle(cfg.clone()) {
        Ok(s) => s,
        Err(e) => return HttpReply::bad_request(e.to_string()),
    };
    session.definir_jauges(jauges_phys);

    let warmup_steps = req.nb_pas_temps.clamp(45, 220);
    let trame = session.avancer(warmup_steps);

    let vit_mag: Vec<f32> = trame
        .u_x_m_s
        .iter()
        .zip(trame.u_z_m_s.iter())
        .map(|(&ux, &uz)| ux.hypot(uz))
        .collect();

    // L'état initial sans excitation n'est pas une épreuve de stabilité.
    let (bilans_phys, nav_phys) = if cfg.terrain.is_some() && cfg.hm0_large_m == 0.0 {
        (Vec::new(), None)
    } else {
        evaluer_bilans_sur_champs_2d(
            &cfg, trame.nx, trame.nz,
            session.x_min_m, session.z_min_m, session.dx_m, session.dz_m,
            &trame.hs_glissant_m, &vit_mag,
        )
    };

    let bilans_ouvrages = bilans_phys
        .iter()
        .map(|b| Domain2DOuvrageBilanDto {
            id: b.id.clone(),
            label: b.label.clone(),
            famille: b.famille.code_str().to_string(),
            profondeur_debut_m: b.profondeur_debut_m,
            profondeur_fin_m: b.profondeur_fin_m,
            profondeur_moyenne_m: b.profondeur_moyenne_m,
            emprise_fond_max_m: b.emprise_fond_max_m,
            volume_estime_m3: b.volume_estime_m3,
            hs_incidente_m: b.hs_incidente_m,
            hs_abritee_m: b.hs_abritee_m,
            kr_effectif: b.kr_effectif,
            energie_dissipee_pct: b.energie_dissipee_pct,
            force_max_kn_par_m: b.force_max_kn_par_m,
            q_franchissement_l_s_m: b.q_franchissement_l_s_m,
            dn50_requis_m: b.dn50_requis_m,
            sf_glissement: b.sf_glissement,
            sf_renversement: b.sf_renversement,
            affouillement_pied_m: b.affouillement_pied_m,
            taux_utilisation: b.taux_utilisation,
            verdict: b.verdict.clone(),
            alerte_physique: b.alerte_physique.clone(),
        })
        .collect();

    let bilan_navire = nav_phys.as_ref().map(|n| Domain2DNavireBilanDto {
        quai_id: n.quai_id.clone(),
        classe: format_classe_navire(n.classe),
        profondeur_poste_m: n.profondeur_poste_m,
        tirant_eau_m: n.tirant_eau_m,
        pied_pilote_ok: n.pied_pilote_ok,
        hs_poste_m: n.hs_poste_m,
        hs_adm_pianc_m: n.hs_adm_pianc_m,
        roulis_max_deg: n.roulis_max_deg,
        tangage_max_deg: n.tangage_max_deg,
        pilonnement_max_m: n.pilonnement_max_m,
        cavalement_max_m: n.cavalement_max_m,
        embardee_max_m: n.embardee_max_m,
        lacet_max_deg: n.lacet_max_deg,
        tension_max_kn: n.tension_max_kn,
        tension_mbl_pct: n.tension_mbl_pct,
        mbl_kn: Some(n.classe.caracteristiques().6),
        compression_defense_kn: n.compression_defense_kn,
        verdict: n.verdict.clone(),
    });

    let header = Domain2DHeaderDto {
        revision,
        terrain: reference,
        nx: trame.nx,
        nz: trame.nz,
        x_min_m: session.x_min_m,
        x_max_m: session.x_max_m,
        z_min_m: session.z_min_m,
        z_max_m: session.z_max_m,
        dx_m: session.dx_m,
        dz_m: session.dz_m,
        temps_final_s: trame.temps_s,
        celeris_session_id: Some(new_celeris_id()),
        celeris_frame: Some(0),
        bilans_ouvrages,
        bilan_navire,
        mesures_jauges: construire_mesures_jauges_celeris(&trame),
        pose_navire_6dof: trame.pose_navire_6dof,
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Calcule,
            source: "[C] LEM3 exploratoire : champs et pose à la trame courante ; bilans indicatifs de la trame initiale, non validés pour le dimensionnement.".to_string(),
            presentable: false,
        },
    };

    let reply = match empaqueter_binaire_aligne(
        LEM3_BINARY_MAGIC,
        &header,
        trame.nx,
        trame.nz,
        &[
            &trame.zb_eff_m,
            &trame.hs_glissant_m,
            &trame.eta_zh_m,
            &trame.u_x_m_s,
            &trame.u_z_m_s,
            &trame.ecume_intensite,
            &trame.eta_seiche_m,
        ],
    ) {
        Ok(pkt) => HttpReply::binary(200, "OK", pkt),
        Err(r) => return r,
    };

    let Ok(mut cache) = get_celeris_cache().lock() else {
        return celeris_conflict("Cache Celeris indisponible.");
    };
    // Bound memory on laboratory PCs; an evicted window gets a conflict, not another domain.
    if cache.len() >= 2
        && let Some((oldest, _)) = cache.iter().enumerate().min_by_key(|(_, c)| c.last_used)
    {
        cache.remove(oldest);
    }
    cache.push_back(CachedCelerisSession {
        last_used: std::time::Instant::now(),
        session,
        base_header: header,
    });

    reply
}

pub fn handle_solver_domain2d_binary(body: &[u8]) -> HttpReply {
    if let Ok(req) = serde_json::from_slice::<Domain2DSimulateRequestDto>(body) {
        if req.celeris_step_only == Some(true) {
            return HttpReply::bad_request("Un pas Celeris ne doit pas modifier le domaine.");
        }
        if req.celeris_session_id.as_deref().is_some_and(|id| !id.trim().is_empty()) {
            return handle_celeris_streaming_binary(req, None);
        }
    } else if let Ok(step) = serde_json::from_slice::<CelerisStep>(body) {
        return advance_celeris(step);
    }

    let (header, out) = match executer_domaine_2d(body) {
        Ok(pair) => pair,
        Err(reply) => return reply,
    };

    match empaqueter_binaire_aligne(
        LEM2_BINARY_MAGIC,
        &header,
        out.nx,
        out.nz,
        &[
            &out.zb_fond_m,
            &out.hs_champ_m,
            &out.eta_inst_m,
            &out.vitesse_m_s,
            &out.deferlement_masque,
        ],
    ) {
        Ok(pkt) => HttpReply::binary(200, "OK", pkt),
        Err(r) => r,
    }
}

// =========================================================================
// 7. BANC ÉTALON 20 SONDES FOND PLAT SANS RÉFLEXION (`POST /api/solver/flatbed-20probes`)
// =========================================================================

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Flatbed20ProbesRequestDto {
    #[serde(default, alias = "profondeurD0M")]
    pub profondeur_d0_m: Option<f64>,
    #[serde(default, alias = "hm0CibleM")]
    pub hm0_cible_m: Option<f64>,
    #[serde(default, alias = "tpS")]
    pub tp_s: Option<f64>,
    #[serde(default, alias = "gammaJonswap")]
    pub gamma_jonswap: Option<f64>,
    #[serde(default, alias = "nbSondes")]
    pub nb_sondes: Option<usize>,
    #[serde(default, alias = "espacementSondesM")]
    pub espacement_sondes_m: Option<f64>,
    #[serde(default, alias = "dureeAnalyseEnTp")]
    pub duree_analyse_en_tp: Option<f64>,
    #[serde(default, alias = "modeDiffusifLaxTemoin")]
    pub mode_diffusif_lax_temoin: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FlatbedProbeSampleDto {
    pub id: usize,
    pub label: String,
    pub abscisse_x_m: f64,
    pub distance_en_lp: f64,
    pub m0_m2: f64,
    pub hm0_mesure_m: f64,
    pub energie_j_m2: f64,
    pub ecart_hm0_pct: f64,
    pub ecart_energie_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Flatbed20ProbesResponseDto {
    pub profondeur_d0_m: f64,
    pub tp_s: f64,
    pub gamma_jonswap: f64,
    pub longueur_onde_pic_m: f64,
    pub dx_m: f64,
    pub dt_s: f64,
    pub nb_pas_temps: usize,
    pub hm0_cible_m: f64,
    pub energie_cible_j_m2: f64,
    pub hm0_moyen_m: f64,
    pub energie_moyenne_j_m2: f64,
    pub dispersion_inter_sondes_hm0_pct: f64,
    pub derive_energie_g1_gn_pct: f64,
    pub coeff_reflexion_kr: f64,
    pub en_bonne_position: bool,
    pub sondes: Vec<FlatbedProbeSampleDto>,
    pub provenance: ProvenanceRef,
}

pub fn handle_solver_flatbed_20probes(body: &[u8]) -> HttpReply {
    use lem_physics::houle::resoudre_k;
    use lem_physics::solveur_celeris::{
        ConfigBancFondPlatSansReflexion, simuler_banc_etalon_fond_plat_sans_reflexion,
    };

    let req: Flatbed20ProbesRequestDto = if body.iter().all(|b| b.is_ascii_whitespace()) {
        Flatbed20ProbesRequestDto::default()
    } else {
        match serde_json::from_slice(body) {
            Ok(r) => r,
            Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
        }
    };

    let defaults = ConfigBancFondPlatSansReflexion::default();
    let profondeur_d0_m = req.profondeur_d0_m.unwrap_or(defaults.profondeur_d0_m);
    let hm0_cible_m = req.hm0_cible_m.unwrap_or(defaults.hm0_cible_m);
    let tp_s = req.tp_s.unwrap_or(defaults.tp_s);

    let gamma_jonswap = match req.gamma_jonswap {
        Some(g) if !g.is_finite() || !(1.0..=7.0).contains(&g) => {
            return HttpReply::bad_request(format!(
                "gamma_jonswap hors domaine physique [1.0 ; 7.0] : {g}"
            ));
        }
        Some(g) => g,
        None => defaults.gamma_jonswap,
    };

    let nb_sondes = match req.nb_sondes {
        Some(n) if !(5..=32).contains(&n) => {
            return HttpReply::bad_request(format!(
                "nb_sondes hors domaine [5 ; 32] : {n}"
            ));
        }
        Some(n) => n,
        None => defaults.nb_sondes,
    };

    let duree_analyse_en_tp = match req.duree_analyse_en_tp {
        Some(d) if !d.is_finite() || !(12.0..=80.0).contains(&d) => {
            return HttpReply::bad_request(format!(
                "duree_analyse_en_tp hors domaine [12.0 ; 80.0] : {d}"
            ));
        }
        Some(d) => d,
        None => defaults.duree_analyse_en_tp,
    };

    let espacement_sondes_m = match req.espacement_sondes_m {
        Some(dx_s) if !dx_s.is_finite() || !(2.0..=80.0).contains(&dx_s) => {
            return HttpReply::bad_request(format!(
                "espacement_sondes_m hors domaine [2.0 ; 80.0] m : {dx_s}"
            ));
        }
        Some(dx_s) => dx_s,
        None => {
            if (profondeur_d0_m - defaults.profondeur_d0_m).abs() < 1e-6
                && (tp_s - defaults.tp_s).abs() < 1e-6
                && nb_sondes == defaults.nb_sondes
            {
                defaults.espacement_sondes_m
            } else if let Ok(k_pic) = resoudre_k(tp_s, profondeur_d0_m) {
                let l_pic = 2.0 * std::f64::consts::PI / k_pic;
                let auto_dx = 3.0 * l_pic / (nb_sondes.saturating_sub(1).max(1) as f64);
                auto_dx.clamp(2.0, 80.0)
            } else {
                defaults.espacement_sondes_m
            }
        }
    };

    let cfg = ConfigBancFondPlatSansReflexion {
        profondeur_d0_m,
        hm0_cible_m,
        tp_s,
        gamma_jonswap,
        nb_sondes,
        espacement_sondes_m,
        duree_analyse_en_tp,
        mode_diffusif_lax_temoin: req.mode_diffusif_lax_temoin.unwrap_or(false),
    };

    match simuler_banc_etalon_fond_plat_sans_reflexion(&cfg) {
        Ok(bilan) => {
            let sondes = bilan
                .sondes
                .into_iter()
                .map(|s| FlatbedProbeSampleDto {
                    id: s.id,
                    label: format!("G{:02}", s.id),
                    abscisse_x_m: s.abscisse_x_m,
                    distance_en_lp: s.distance_en_lp,
                    m0_m2: s.m0_m2,
                    hm0_mesure_m: s.hm0_mesure_m,
                    energie_j_m2: s.energie_j_m2,
                    ecart_hm0_pct: s.ecart_hm0_pct,
                    ecart_energie_pct: s.ecart_energie_pct,
                })
                .collect();

            HttpReply::json(
                200,
                "OK",
                &Flatbed20ProbesResponseDto {
                    profondeur_d0_m,
                    tp_s,
                    gamma_jonswap,
                    longueur_onde_pic_m: bilan.longueur_onde_pic_m,
                    dx_m: bilan.dx_m,
                    dt_s: bilan.dt_s,
                    nb_pas_temps: bilan.nb_pas_temps,
                    hm0_cible_m: bilan.hm0_cible_m,
                    energie_cible_j_m2: bilan.energie_cible_j_m2,
                    hm0_moyen_m: bilan.hm0_moyen_m,
                    energie_moyenne_j_m2: bilan.energie_moyenne_j_m2,
                    dispersion_inter_sondes_hm0_pct: bilan.dispersion_inter_sondes_hm0_pct,
                    derive_energie_g1_gn_pct: bilan.derive_energie_g1_gn_pct,
                    coeff_reflexion_kr: bilan.coeff_reflexion_kr,
                    en_bonne_position: bilan.en_bonne_position,
                    sondes,
                    provenance: ProvenanceRef {
                        niveau: ProvenanceMarker::Calcule,
                        source: "[C]+[L] Banc étalon numérique 20 sondes fond plat sans réflexion — Madsen & Sørensen (1992) Padé [2/2] + AB3 + relaxation Jacobsen (2012) + absorption Sommerfeld-Higuera (olaFlow)".to_string(),
                        presentable: bilan.en_bonne_position,
                    },
                },
            )
        }
        Err(err) => HttpReply::bad_request(err.to_string()),
    }
}

// =========================================================================
// 8. GÉNÉRATEUR DE CAS CFD 3D VOF OPENFOAM / `olaFlow` (`POST /api/export/olaflow-case`)
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
pub struct OlaFlowCaseExportRequestDto {
    #[serde(default, alias = "projectName")]
    pub project_name: Option<String>,
    #[serde(alias = "hm0LargeM")]
    pub hm0_large_m: f64,
    #[serde(alias = "tpS")]
    pub tp_s: f64,
    #[serde(default, alias = "dirHouleDeg")]
    pub dir_houle_deg: f64,
    #[serde(default, alias = "gammaJonswap")]
    pub gamma_jonswap: Option<f64>,
    #[serde(alias = "profondeurLargeM")]
    pub profondeur_large_m: f64,
    #[serde(default, alias = "niveauEauZhM")]
    pub niveau_eau_zh_m: f64,
    #[serde(default, alias = "largeurDomaineXM")]
    pub largeur_domaine_x_m: Option<f64>,
    #[serde(default, alias = "longueurDomaineZM")]
    pub longueur_domaine_z_m: Option<f64>,
    #[serde(default, alias = "xMinM")]
    pub x_min_m: Option<f64>,
    #[serde(default, alias = "xMaxM")]
    pub x_max_m: Option<f64>,
    #[serde(default, alias = "yMinM")]
    pub y_min_m: Option<f64>,
    #[serde(default, alias = "yMaxM")]
    pub y_max_m: Option<f64>,
    #[serde(default, alias = "zMinM")]
    pub z_min_m: Option<f64>,
    #[serde(default, alias = "zMaxM")]
    pub z_max_m: Option<f64>,
    #[serde(alias = "dn50CarapaceM")]
    pub dn50_carapace_m: f64,
    #[serde(alias = "porositeCarapace")]
    pub porosite_carapace: f64,
    #[serde(alias = "cotAlpha")]
    pub cot_alpha: f64,
    #[serde(alias = "coteCreteM")]
    pub cote_crete_m: f64,
    #[serde(default, alias = "dn50FiltreM")]
    pub dn50_filtre_m: Option<f64>,
    #[serde(default, alias = "porositeFiltre")]
    pub porosite_filtre: Option<f64>,
    #[serde(default, alias = "dn50NoyauM")]
    pub dn50_noyau_m: Option<f64>,
    #[serde(default, alias = "porositeNoyau")]
    pub porosite_noyau: Option<f64>,
    #[serde(default, alias = "dureeSimulationS")]
    pub duree_simulation_s: Option<f64>,
    #[serde(default, alias = "stlOuvrageNom")]
    pub stl_ouvrage_nom: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OlaFlowGeneratedFileDto {
    pub relative_path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OlaFlowCaseExportResponseDto {
    pub project_slug: String,
    pub readme_instructions: String,
    pub files: Vec<OlaFlowGeneratedFileDto>,
    pub provenance: ProvenanceRef,
}

fn foam_header(class_name: &str, location: &str, object: &str) -> String {
    format!(
        "/*--------------------------------*- C++ -*----------------------------------*\\\n\
| =========                 |                                                 |\n\
| \\\\      /  F ield         | OpenFOAM: The Open Source CFD Toolbox           |\n\
|  \\\\    /   O peration     | Solver:   olaFlow (VARANS VOF + Active GenAbs)  |\n\
|   \\\\  /    A nd           | Generator: LEM Maritime Studio 1:1              |\n\
|    \\\\/     M anipulation  |                                                 |\n\
\\*---------------------------------------------------------------------------*/\n\
FoamFile\n\
{{\n\
    version     2.0;\n\
    format      ascii;\n\
    class       {class_name};\n\
    location    \"{location}\";\n\
    object      {object};\n\
}}\n\
// * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * //\n\n"
    )
}

fn slugify_project_name(raw: Option<&str>) -> String {
    let base = raw.unwrap_or("lem-olaflow-case").trim();
    let mut slug = String::with_capacity(base.len().max(16));
    let mut prev_dash = false;
    for ch in base.chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if !prev_dash && !slug.is_empty() {
            slug.push('-');
            prev_dash = true;
        }
    }
    while slug.ends_with('-') {
        slug.pop();
    }
    if slug.is_empty() {
        "lem-olaflow-case".to_string()
    } else {
        slug
    }
}

pub fn handle_export_olaflow_case(body: &[u8]) -> HttpReply {
    use std::f64::consts::PI;

    use lem_physics::houle::resoudre_k;
    use lem_physics::spectre::Spectre;

    let req: OlaFlowCaseExportRequestDto = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };

    // Validation stricte AG-03 / AG-04 (aucun .clamp() silencieux sur des bornes invalides)
    if !req.hm0_large_m.is_finite() || !(0.05..=25.0).contains(&req.hm0_large_m) {
        return HttpReply::bad_request(format!(
            "hm0_large_m hors domaine physique [0.05 ; 25.0] m : {}",
            req.hm0_large_m
        ));
    }
    if !req.tp_s.is_finite() || !(1.5..=30.0).contains(&req.tp_s) {
        return HttpReply::bad_request(format!(
            "tp_s hors domaine physique [1.5 ; 30.0] s : {}",
            req.tp_s
        ));
    }
    if !req.dir_houle_deg.is_finite() || !(-360.0..=360.0).contains(&req.dir_houle_deg) {
        return HttpReply::bad_request(format!(
            "dir_houle_deg hors domaine [-360 ; 360] deg : {}",
            req.dir_houle_deg
        ));
    }
    let gamma = match req.gamma_jonswap {
        Some(g) if !g.is_finite() || !(1.0..=7.0).contains(&g) => {
            return HttpReply::bad_request(format!(
                "gamma_jonswap hors domaine [1.0 ; 7.0] : {g}"
            ));
        }
        Some(g) => g,
        None => 3.3,
    };
    if !req.profondeur_large_m.is_finite() || !(0.5..=200.0).contains(&req.profondeur_large_m) {
        return HttpReply::bad_request(format!(
            "profondeur_large_m hors domaine [0.5 ; 200.0] m : {}",
            req.profondeur_large_m
        ));
    }
    if !req.niveau_eau_zh_m.is_finite() || !(-15.0..=25.0).contains(&req.niveau_eau_zh_m) {
        return HttpReply::bad_request(format!(
            "niveau_eau_zh_m hors domaine [-15.0 ; 25.0] m ZH : {}",
            req.niveau_eau_zh_m
        ));
    }
    let water_depth_m = req.profondeur_large_m + req.niveau_eau_zh_m;
    if water_depth_m <= 0.5 {
        return HttpReply::bad_request(format!(
            "Profondeur d'eau effective (profondeur_large_m + niveau_eau_zh_m = {water_depth_m:.3} m) <= 0.5 m"
        ));
    }
    if !req.dn50_carapace_m.is_finite() || !(0.01..=10.0).contains(&req.dn50_carapace_m) {
        return HttpReply::bad_request(format!(
            "dn50_carapace_m hors domaine [0.01 ; 10.0] m : {}",
            req.dn50_carapace_m
        ));
    }
    if !req.porosite_carapace.is_finite() || !(0.05..=0.80).contains(&req.porosite_carapace) {
        return HttpReply::bad_request(format!(
            "porosite_carapace hors domaine [0.05 ; 0.80] : {}",
            req.porosite_carapace
        ));
    }
    if !req.cot_alpha.is_finite() || !(0.2..=20.0).contains(&req.cot_alpha) {
        return HttpReply::bad_request(format!(
            "cot_alpha hors domaine [0.2 ; 20.0] : {}",
            req.cot_alpha
        ));
    }
    if !req.cote_crete_m.is_finite() || !(-20.0..=50.0).contains(&req.cote_crete_m) {
        return HttpReply::bad_request(format!(
            "cote_crete_m hors domaine [-20.0 ; 50.0] m ZH : {}",
            req.cote_crete_m
        ));
    }

    let d50_filtre_m = match req.dn50_filtre_m {
        Some(v) if !v.is_finite() || !(0.002..=5.0).contains(&v) => {
            return HttpReply::bad_request(format!("dn50_filtre_m invalide : {v}"));
        }
        Some(v) => v,
        None => req.dn50_carapace_m / 2.25,
    };
    let por_filtre = match req.porosite_filtre {
        Some(v) if !v.is_finite() || !(0.05..=0.80).contains(&v) => {
            return HttpReply::bad_request(format!("porosite_filtre invalide : {v}"));
        }
        Some(v) => v,
        None => (req.porosite_carapace * 0.90).max(0.25),
    };
    let d50_noyau_m = match req.dn50_noyau_m {
        Some(v) if !v.is_finite() || !(0.001..=2.0).contains(&v) => {
            return HttpReply::bad_request(format!("dn50_noyau_m invalide : {v}"));
        }
        Some(v) => v,
        None => (d50_filtre_m / 3.0).max(0.05),
    };
    let por_noyau = match req.porosite_noyau {
        Some(v) if !v.is_finite() || !(0.05..=0.80).contains(&v) => {
            return HttpReply::bad_request(format!("porosite_noyau invalide : {v}"));
        }
        Some(v) => v,
        None => 0.32,
    };

    let k_pic = match resoudre_k(req.tp_s, water_depth_m) {
        Ok(k) => k,
        Err(e) => return HttpReply::bad_request(e.to_string()),
    };
    let l_pic = 2.0 * PI / k_pic;

    // Bornes du domaine OpenFOAM (convention olaFlow : +X propagation houle depuis inlet X_min, +Y transversal, +Z vertical gravité -g)
    let default_len_x = req
        .longueur_domaine_z_m
        .unwrap_or_else(|| (4.5 * l_pic).max(180.0));
    if !default_len_x.is_finite() || default_len_x <= 5.0 {
        return HttpReply::bad_request(format!("longueur_domaine_z_m invalide : {default_len_x}"));
    }
    let default_width_y = req
        .largeur_domaine_x_m
        .unwrap_or_else(|| (1.5 * l_pic).max(40.0));
    if !default_width_y.is_finite() || default_width_y <= 0.2 {
        return HttpReply::bad_request(format!("largeur_domaine_x_m invalide : {default_width_y}"));
    }

    let x_min = req.x_min_m.unwrap_or(0.0);
    let x_max = req.x_max_m.unwrap_or(x_min + default_len_x);
    let y_min = req.y_min_m.unwrap_or(-0.5 * default_width_y);
    let y_max = req.y_max_m.unwrap_or(0.5 * default_width_y);
    if !x_min.is_finite() || !x_max.is_finite() || x_max <= x_min + 2.0 {
        return HttpReply::bad_request(format!(
            "Bornes X invalides : x_min_m={x_min}, x_max_m={x_max}"
        ));
    }
    if !y_min.is_finite() || !y_max.is_finite() || y_max <= y_min + 0.1 {
        return HttpReply::bad_request(format!(
            "Bornes Y invalides : y_min_m={y_min}, y_max_m={y_max}"
        ));
    }

    let rc_revanche_m = req.cote_crete_m - req.niveau_eau_zh_m;
    let z_crest_above_bed = (water_depth_m + rc_revanche_m).max(water_depth_m * 0.5);
    let z_min = req.z_min_m.unwrap_or(0.0);
    let z_max_default = z_min
        + water_depth_m
        + rc_revanche_m.max(0.0)
        + (2.0 * req.hm0_large_m).max(4.0);
    let z_max = req.z_max_m.unwrap_or(z_max_default);
    if !z_min.is_finite() || !z_max.is_finite() || z_max <= z_min + water_depth_m + 0.5 {
        return HttpReply::bad_request(format!(
            "Bornes Z invalides pour couvrir la colonne d'eau ({water_depth_m:.2} m) : z_min_m={z_min}, z_max_m={z_max}"
        ));
    }

    let end_time_s = match req.duree_simulation_s {
        Some(t) if !t.is_finite() || !(5.0..=7200.0).contains(&t) => {
            return HttpReply::bad_request(format!("duree_simulation_s invalide : {t}"));
        }
        Some(t) => t,
        None => (25.0 * req.tp_s).clamp(120.0, 900.0),
    };

    let slug = slugify_project_name(req.project_name.as_deref());
    let stl_name = req
        .stl_ouvrage_nom
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("ouvrage_digue.stl");

    // Maillage de base résolvant L_p / 50 en X et Hm0 / 10 en Z
    let lx = x_max - x_min;
    let ly = y_max - y_min;
    let lz = z_max - z_min;
    let dx_target = (l_pic / 50.0).clamp(0.4, 3.0);
    let dz_target = (req.hm0_large_m / 10.0).clamp(0.15, 1.2);
    let nx_cells = ((lx / dx_target).ceil() as usize).clamp(40, 1200);
    let ny_cells = ((ly / (dx_target * 1.5)).ceil() as usize).clamp(1, 400);
    let nz_cells = ((lz / dz_target).ceil() as usize).clamp(24, 320);
    let n_paddles = if ny_cells >= 10 { (ny_cells / 5).clamp(1, 32) } else { 1 };

    // Spectre irrégulier JONSWAP à 36 composantes pour `constant/waveDict` (`olaFlow` `irregular`)
    let n_comp = 36usize;
    let fp = 1.0 / req.tp_s;
    let spectre = match Spectre::jonswap(req.hm0_large_m, fp, gamma) {
        Ok(s) => s,
        Err(e) => return HttpReply::bad_request(e.to_string()),
    };
    let f_min = 0.55 * fp;
    let f_max = 2.00 * fp;
    let df = (f_max - f_min) / n_comp as f64;
    let mut raw_bins = Vec::with_capacity(n_comp);
    let mut sum_m0 = 0.0;
    for j in 0..n_comp {
        let f = f_min + (j as f64 + 0.5) * df;
        let s = spectre.densite(f).max(0.0);
        sum_m0 += s * df;
        raw_bins.push((f, s));
    }
    let m0_cible = (req.hm0_large_m * 0.25).powi(2);
    let norm_scale = if sum_m0 > 0.0 { m0_cible / sum_m0 } else { 1.0 };

    let mut rng_state: u64 = 0x4F4C_4146_4C4F_5733;
    let mut wave_heights = Vec::with_capacity(n_comp);
    let mut wave_periods = Vec::with_capacity(n_comp);
    let mut wave_lengths = Vec::with_capacity(n_comp);
    let mut wave_phases = Vec::with_capacity(n_comp);
    let mut wave_dirs = Vec::with_capacity(n_comp);
    let mut time_lags = Vec::with_capacity(n_comp);

    for (f, s) in raw_bins {
        rng_state ^= rng_state << 13;
        rng_state ^= rng_state >> 7;
        rng_state ^= rng_state << 17;
        let phase = ((rng_state as f64) / (u64::MAX as f64)) * 2.0 * PI;
        let amp = (2.0 * s * norm_scale * df).sqrt();
        let h_i = 2.0 * amp;
        let t_i = 1.0 / f;
        let k_i = resoudre_k(t_i, water_depth_m).unwrap_or(k_pic);
        let l_i = 2.0 * PI / k_i;
        wave_heights.push(format!("{h_i:.5}"));
        wave_periods.push(format!("{t_i:.4}"));
        wave_lengths.push(format!("{l_i:.4}"));
        wave_phases.push(format!("{phase:.5}"));
        wave_dirs.push(format!("{:.2}", req.dir_houle_deg));
        time_lags.push("0.0".to_string());
    }

    // Nombre de Keulegan-Carpenter estimé sur la carapace pour Van Gent (1995) / Jensen et al. (2014)
    let kh = (k_pic * water_depth_m).clamp(0.05, 10.0);
    let u_orb_max = (PI * req.hm0_large_m) / (req.tp_s * kh.sinh());
    let kc_carapace = ((u_orb_max * req.tp_s) / (req.porosite_carapace * req.dn50_carapace_m)).max(1.0);

    // Géométrie longitudinale de référence du massif poreux dans le canal CFD
    let x_struct_toe = x_min + (0.58 * lx).max(1.5 * l_pic).min(0.75 * lx);
    let slope_run = req.cot_alpha * z_crest_above_bed;
    let crest_width_m = (3.0 * req.dn50_carapace_m).max(4.0);
    let x_struct_crest_start = (x_struct_toe + slope_run).min(x_max - 4.0);
    let x_struct_crest_end = (x_struct_crest_start + crest_width_m).min(x_max - 2.0);
    let t_armour = 2.0 * req.dn50_carapace_m;
    let t_filter = 2.0 * d50_filtre_m;

    let write_interval = (req.tp_s * 0.5).clamp(0.5, 5.0);
    let t_smooth = 2.0 * req.tp_s;

    // 1. system/controlDict
    let control_dict = format!(
        "{}\
application     olaFlow;\n\n\
libs\n\
(\n\
    \"libwaveGeneration.so\"\n\
    \"libwaveAbsorption.so\"\n\
);\n\n\
startFrom       startTime;\n\
startTime       0;\n\
stopAt          endTime;\n\
endTime         {end_time_s:.2};\n\
deltaT          0.01;\n\
writeControl    adjustableRunTime;\n\
writeInterval   {write_interval:.2};\n\
purgeWrite      0;\n\
writeFormat     binary;\n\
writePrecision  6;\n\
writeCompression off;\n\
timeFormat      general;\n\
timePrecision   6;\n\
runTimeModifiable yes;\n\
adjustTimeStep  yes;\n\
maxCo           0.45;\n\
maxAlphaCo      0.45;\n\
maxDeltaT       0.25;\n\n\
functions\n\
{{\n\
    waveGauges\n\
    {{\n\
        type            probes;\n\
        libs            (\"libsampling.so\");\n\
        writeControl    timeStep;\n\
        writeInterval   2;\n\
        fields          (alpha.water p_rgh U);\n\
        probeLocations\n\
        (\n\
            ({:.2} {:.2} {:.2})\n\
            ({:.2} {:.2} {:.2})\n\
            ({:.2} {:.2} {:.2})\n\
        );\n\
    }}\n\
}}\n\n\
// ************************************************************************* //\n",
        foam_header("dictionary", "system", "controlDict"),
        x_min + 0.25 * lx,
        0.5 * (y_min + y_max),
        z_min + 0.5 * water_depth_m,
        x_struct_toe - 0.35 * l_pic.min(0.4 * lx),
        0.5 * (y_min + y_max),
        z_min + 0.5 * water_depth_m,
        x_struct_toe - 0.15 * l_pic.min(0.2 * lx),
        0.5 * (y_min + y_max),
        z_min + 0.5 * water_depth_m,
    );

    // 2. system/fvSchemes
    let fv_schemes = format!(
        "{}\
ddtSchemes\n\
{{\n\
    default         Euler;\n\
}}\n\n\
gradSchemes\n\
{{\n\
    default         Gauss linear;\n\
}}\n\n\
divSchemes\n\
{{\n\
    div(rhoPhi,U)    Gauss limitedLinearV 1;\n\
    div(U,alpha)     Gauss vanLeer;\n\
    div(phirb,alpha) Gauss interfaceCompression;\n\
    div(phi,alpha)   Gauss vanLeer;\n\
    div((muEff*dev(T(grad(U))))) Gauss linear;\n\
    div(((rho*nuEff)*dev2(T(grad(U))))) Gauss linear;\n\
}}\n\n\
laplacianSchemes\n\
{{\n\
    default         Gauss linear corrected;\n\
}}\n\n\
interpolationSchemes\n\
{{\n\
    default         linear;\n\
}}\n\n\
snGradSchemes\n\
{{\n\
    default         corrected;\n\
}}\n\n\
// ************************************************************************* //\n",
        foam_header("dictionary", "system", "fvSchemes")
    );

    // 3. system/fvSolution
    let fv_solution = format!(
        "{}\
solvers\n\
{{\n\
    \"alpha.water.*\"\n\
    {{\n\
        nAlphaCorr      2;\n\
        nAlphaSubCycles 3;\n\
        alphaOuterCorrectors yes;\n\
        cAlpha          1;\n\
        MULESCorr       yes;\n\
        nLimiterIter    5;\n\
        solver          smoothSolver;\n\
        smoother        symGaussSeidel;\n\
        tolerance       1e-8;\n\
        relTol          0;\n\
    }}\n\n\
    \"pcorr.*\"\n\
    {{\n\
        solver          PCG;\n\
        preconditioner  DIC;\n\
        tolerance       1e-5;\n\
        relTol          0;\n\
    }}\n\n\
    p_rgh\n\
    {{\n\
        solver          PCG;\n\
        preconditioner  DIC;\n\
        tolerance       1e-7;\n\
        relTol          0.05;\n\
    }}\n\n\
    p_rghFinal\n\
    {{\n\
        $p_rgh;\n\
        relTol          0;\n\
    }}\n\n\
    U\n\
    {{\n\
        solver          smoothSolver;\n\
        smoother        symGaussSeidel;\n\
        tolerance       1e-6;\n\
        relTol          0;\n\
    }}\n\
}}\n\n\
PIMPLE\n\
{{\n\
    momentumPredictor   no;\n\
    nOuterCorrectors    1;\n\
    nCorrectors         3;\n\
    nNonOrthogonalCorrectors 1;\n\
}}\n\n\
relaxationFactors\n\
{{\n\
    equations\n\
    {{\n\
        \".*\" 1;\n\
    }}\n\
}}\n\n\
// ************************************************************************* //\n",
        foam_header("dictionary", "system", "fvSolution")
    );

    // 4. system/blockMeshDict
    let block_mesh_dict = format!(
        "{}\
// Convention olaFlow : X = propagation houle [{x_min:.2} .. {x_max:.2}] m,\n\
// Y = axe transversal [{y_min:.2} .. {y_max:.2}] m, Z = vertical [{z_min:.2} .. {z_max:.2}] m (SWL = {:.3} m).\n\
scale   1.0;\n\n\
vertices\n\
(\n\
    ({x_min:.4} {y_min:.4} {z_min:.4}) // 0\n\
    ({x_max:.4} {y_min:.4} {z_min:.4}) // 1\n\
    ({x_max:.4} {y_max:.4} {z_min:.4}) // 2\n\
    ({x_min:.4} {y_max:.4} {z_min:.4}) // 3\n\
    ({x_min:.4} {y_min:.4} {z_max:.4}) // 4\n\
    ({x_max:.4} {y_min:.4} {z_max:.4}) // 5\n\
    ({x_max:.4} {y_max:.4} {z_max:.4}) // 6\n\
    ({x_min:.4} {y_max:.4} {z_max:.4}) // 7\n\
);\n\n\
blocks\n\
(\n\
    hex (0 1 2 3 4 5 6 7) ({nx_cells} {ny_cells} {nz_cells}) simpleGrading (1 1 1)\n\
);\n\n\
edges\n\
(\n\
);\n\n\
boundary\n\
(\n\
    inlet\n\
    {{\n\
        type patch;\n\
        faces\n\
        (\n\
            (0 4 7 3)\n\
        );\n\
    }}\n\
    outlet\n\
    {{\n\
        type patch;\n\
        faces\n\
        (\n\
            (1 2 6 5)\n\
        );\n\
    }}\n\
    bottom\n\
    {{\n\
        type wall;\n\
        faces\n\
        (\n\
            (0 1 2 3)\n\
        );\n\
    }}\n\
    atmosphere\n\
    {{\n\
        type patch;\n\
        faces\n\
        (\n\
            (4 5 6 7)\n\
        );\n\
    }}\n\
    lateralSides\n\
    {{\n\
        type wall;\n\
        faces\n\
        (\n\
            (0 1 5 4)\n\
            (3 7 6 2)\n\
        );\n\
    }}\n\
);\n\n\
mergePatchPairs\n\
(\n\
);\n\n\
// ************************************************************************* //\n",
        foam_header("dictionary", "system", "blockMeshDict"),
        z_min + water_depth_m,
    );

    // 5. system/snappyHexMeshDict
    let z_swl_abs = z_min + water_depth_m;
    let z_band_low = (z_swl_abs - 1.5 * req.hm0_large_m).max(z_min);
    let z_band_high = (z_swl_abs + 1.8 * req.hm0_large_m).min(z_max);
    let z_crest_abs = (z_min + z_crest_above_bed).min(z_max - 0.2);
    let loc_in_mesh_x = x_min + 0.15 * lx;
    let loc_in_mesh_y = 0.5 * (y_min + y_max);
    let loc_in_mesh_z = z_min + 0.5 * water_depth_m;

    let snappy_hex_mesh_dict = format!(
        "{}\
castellatedMesh true;\n\
snap            true;\n\
addLayers       false;\n\n\
geometry\n\
{{\n\
    {stl_name}\n\
    {{\n\
        type triSurfaceMesh;\n\
        name breakWaterCrown;\n\
    }}\n\
    freeSurfaceRefinementBox\n\
    {{\n\
        type searchableBox;\n\
        min  ({x_min:.3} {y_min:.3} {z_band_low:.3});\n\
        max  ({x_max:.3} {y_max:.3} {z_band_high:.3});\n\
    }}\n\
    armourSlopeRefinementBox\n\
    {{\n\
        type searchableBox;\n\
        min  ({x_struct_toe:.3} {y_min:.3} {z_min:.3});\n\
        max  ({x_struct_crest_end:.3} {y_max:.3} {z_crest_abs:.3});\n\
    }}\n\
}}\n\n\
castellatedMeshControls\n\
{{\n\
    maxLocalCells       500000;\n\
    maxGlobalCells      4000000;\n\
    minRefinementCells  10;\n\
    maxLoadUnbalance    0.10;\n\
    nCellsBetweenLevels 3;\n\
    features            ();\n\
    refinementSurfaces\n\
    {{\n\
        breakWaterCrown\n\
        {{\n\
            level (2 3);\n\
            patchInfo {{ type wall; }}\n\
        }}\n\
    }}\n\
    resolveFeatureAngle 30;\n\
    refinementRegions\n\
    {{\n\
        freeSurfaceRefinementBox\n\
        {{\n\
            mode   inside;\n\
            levels ((1E15 1));\n\
        }}\n\
        armourSlopeRefinementBox\n\
        {{\n\
            mode   inside;\n\
            levels ((1E15 2));\n\
        }}\n\
    }}\n\
    locationInMesh ({loc_in_mesh_x:.3} {loc_in_mesh_y:.3} {loc_in_mesh_z:.3});\n\
    allowFreeStandingZoneFaces true;\n\
}}\n\n\
snapControls\n\
{{\n\
    nSmoothPatch    3;\n\
    tolerance       2.0;\n\
    nSolveIter      30;\n\
    nRelaxIter      5;\n\
}}\n\n\
addLayersControls\n\
{{\n\
    relativeSizes   true;\n\
    layers          {{}}\n\
    expansionRatio  1.2;\n\
    finalLayerThickness 0.3;\n\
    minThickness    0.1;\n\
    nGrow           0;\n\
    featureAngle    60;\n\
    nRelaxIter      3;\n\
    nSmoothSurfaceNormals 1;\n\
    nSmoothNormals  3;\n\
    nSmoothThickness 10;\n\
    maxFaceThicknessRatio 0.5;\n\
    maxThicknessToMedialRatio 0.3;\n\
    minMedialAxisAngle 90;\n\
    nBufferCellsNoExtrude 0;\n\
    nLayerIter      50;\n\
}}\n\n\
meshQualityControls\n\
{{\n\
    maxNonOrtho     65;\n\
    maxBoundarySkewness 20;\n\
    maxInternalSkewness 4;\n\
    maxConcave      80;\n\
    minVol          1e-13;\n\
    minTetQuality   1e-15;\n\
    minArea         -1;\n\
    minTwist        0.02;\n\
    minDeterminant  0.001;\n\
    minFaceWeight   0.05;\n\
    minVolRatio     0.01;\n\
    minTriangleTwist -1;\n\
    nSmoothScale    4;\n\
    errorReduction  0.75;\n\
}}\n\n\
mergeTolerance 1e-6;\n\n\
// ************************************************************************* //\n",
        foam_header("dictionary", "system", "snappyHexMeshDict")
    );

    // 6. constant/porosityDict (Van Gent 1995 / Jensen et al. 2014 : a = 1000, b = 1.0, c = 0.34)
    let porosity_dict = format!(
        "{}\
// Loi de fermeture poreuse VARANS Darcy-Forchheimer étendue (Van Gent 1995 ; Jensen et al. 2014, Coastal Eng. 84:56-72)\n\
// Index porosityIndex : 0 = fluide libre (clear water), 1 = carapace (cot alpha = {:.2}, cote crête = {:.2} m ZH),\n\
//                       2 = sous-couche filtre, 3 = noyau tout-venant de carrière (TVC).\n\
a               4(0.0 1000.0 1000.0 1000.0);\n\
b               4(0.0 1.0 1.0 1.0);\n\
c               4(0.0 0.34 0.34 0.34);\n\n\
D50             4(1.0 {:.4} {:.4} {:.4});\n\
porosity        4(1.0 {:.4} {:.4} {:.4});\n\n\
useTransient    true;\n\
KC              {kc_carapace:.3};\n\n\
// ************************************************************************* //\n",
        foam_header("dictionary", "constant", "porosityDict"),
        req.cot_alpha,
        req.cote_crete_m,
        req.dn50_carapace_m,
        d50_filtre_m,
        d50_noyau_m,
        req.porosite_carapace,
        por_filtre,
        por_noyau,
    );

    // 7. constant/waveDict (JONSWAP Hm0, Tp, gamma = 3.3 + absorption active Higuera 2DWaveAbsorptionVelocity)
    let wave_dict = format!(
        "{}\
// Génération irrégulière JONSWAP + absorption active de Higuera et al. (2013, Coastal Eng. 71:102-118)\n\
// Patch amont `inlet` : waveAlpha / waveVelocity (genAbs true)\n\
// Patch aval  `outlet`: Higuera 2DWaveAbsorptionVelocity (libwaveAbsorption.so)\n\
waveType        irregular;\n\
waveTheory      JONSWAP;\n\
spectrum        JONSWAP;\n\
Hm0             {:.4};\n\
Tp              {:.4};\n\
gamma           {gamma:.2};\n\
waterDepth      {water_depth_m:.4};\n\
waveDir         {:.2};\n\
genAbs          true;\n\
outletAbsorptionBC 2DWaveAbsorptionVelocity;\n\
absDir          400.0;\n\
nPaddles        {n_paddles};\n\
tSmooth         {t_smooth:.2};\n\
tuningFactor    1.0;\n\
secondOrder     true;\n\
nComp           {n_comp};\n\n\
waveHeights\n\
nonuniform List<scalar>\n\
{n_comp}\n\
(\n\
    {}\n\
);\n\n\
wavePeriods\n\
nonuniform List<scalar>\n\
{n_comp}\n\
(\n\
    {}\n\
);\n\n\
waveLengths\n\
nonuniform List<scalar>\n\
{n_comp}\n\
(\n\
    {}\n\
);\n\n\
wavePhases\n\
nonuniform List<scalar>\n\
{n_comp}\n\
(\n\
    {}\n\
);\n\n\
waveDirs\n\
nonuniform List<scalar>\n\
{n_comp}\n\
(\n\
    {}\n\
);\n\n\
timeLags\n\
nonuniform List<scalar>\n\
{n_comp}\n\
(\n\
    {}\n\
);\n\n\
activeAbsorptionOutlet\n\
{{\n\
    patch           outlet;\n\
    type            2DWaveAbsorptionVelocity;\n\
    nPaddles        {n_paddles};\n\
    nEdgeMin        0;\n\
    nEdgeMax        0;\n\
    absorptionDir   400.0;\n\
}}\n\n\
// ************************************************************************* //\n",
        foam_header("dictionary", "constant", "waveDict"),
        req.hm0_large_m,
        req.tp_s,
        req.dir_houle_deg,
        wave_heights.join("\n    "),
        wave_periods.join("\n    "),
        wave_lengths.join("\n    "),
        wave_phases.join("\n    "),
        wave_dirs.join("\n    "),
        time_lags.join("\n    "),
    );

    // 8. 0.orig/U (inlet waveVelocity + outlet 2DWaveAbsorptionVelocity de Higuera)
    let u_field = format!(
        "{}\
dimensions      [0 1 -1 0 0 0 0];\n\n\
internalField   uniform (0 0 0);\n\n\
boundaryField\n\
{{\n\
    inlet\n\
    {{\n\
        type            waveVelocity;\n\
        waveDictName    waveDict;\n\
        value           uniform (0 0 0);\n\
    }}\n\
    outlet\n\
    {{\n\
        type            2DWaveAbsorptionVelocity;\n\
        nPaddles        {n_paddles};\n\
        nEdgeMin        0;\n\
        nEdgeMax        0;\n\
        absorptionDir   400;\n\
        value           uniform (0 0 0);\n\
    }}\n\
    bottom\n\
    {{\n\
        type            noSlip;\n\
    }}\n\
    lateralSides\n\
    {{\n\
        type            slip;\n\
    }}\n\
    atmosphere\n\
    {{\n\
        type            pressureInletOutletVelocity;\n\
        value           uniform (0 0 0);\n\
    }}\n\
    \"breakWater.*\"\n\
    {{\n\
        type            noSlip;\n\
    }}\n\
}}\n\n\
// ************************************************************************* //\n",
        foam_header("volVectorField", "0", "U")
    );

    // 9. 0.orig/alpha.water
    let alpha_field = format!(
        "{}\
dimensions      [0 0 0 0 0 0 0];\n\n\
internalField   uniform 0;\n\n\
boundaryField\n\
{{\n\
    inlet\n\
    {{\n\
        type            waveAlpha;\n\
        waveDictName    waveDict;\n\
        value           uniform 0;\n\
    }}\n\
    outlet\n\
    {{\n\
        type            zeroGradient;\n\
    }}\n\
    bottom\n\
    {{\n\
        type            zeroGradient;\n\
    }}\n\
    lateralSides\n\
    {{\n\
        type            zeroGradient;\n\
    }}\n\
    atmosphere\n\
    {{\n\
        type            inletOutlet;\n\
        inletValue      uniform 0;\n\
        value           uniform 0;\n\
    }}\n\
    \"breakWater.*\"\n\
    {{\n\
        type            zeroGradient;\n\
    }}\n\
}}\n\n\
// ************************************************************************* //\n",
        foam_header("volScalarField", "0", "alpha.water")
    );

    // 10. system/setFieldsDict (initialisation plan d'eau SWL + zones poreuses multicouches 1, 2, 3)
    let x_filt_toe = (x_struct_toe + t_armour).min(x_struct_crest_end);
    let x_core_toe = (x_filt_toe + t_filter).min(x_struct_crest_end);
    let z_filt_top = (z_crest_abs - t_armour).max(z_min + 0.2);
    let z_core_top = (z_filt_top - t_filter).max(z_min + 0.1);

    let set_fields_dict = format!(
        "{}\
defaultFieldValues\n\
(\n\
    volScalarFieldValue alpha.water 0\n\
    volScalarFieldValue porosityIndex 0\n\
);\n\n\
regions\n\
(\n\
    boxToCell\n\
    {{\n\
        box ({x_min:.3} {y_min:.3} {z_min:.3}) ({x_max:.3} {y_max:.3} {z_swl_abs:.3});\n\
        fieldValues ( volScalarFieldValue alpha.water 1 );\n\
    }}\n\
    boxToCell\n\
    {{\n\
        box ({x_struct_toe:.3} {y_min:.3} {z_min:.3}) ({x_struct_crest_end:.3} {y_max:.3} {z_crest_abs:.3});\n\
        fieldValues ( volScalarFieldValue porosityIndex 1 );\n\
    }}\n\
    boxToCell\n\
    {{\n\
        box ({x_filt_toe:.3} {y_min:.3} {z_min:.3}) ({x_struct_crest_end:.3} {y_max:.3} {z_filt_top:.3});\n\
        fieldValues ( volScalarFieldValue porosityIndex 2 );\n\
    }}\n\
    boxToCell\n\
    {{\n\
        box ({x_core_toe:.3} {y_min:.3} {z_min:.3}) ({x_struct_crest_end:.3} {y_max:.3} {z_core_top:.3});\n\
        fieldValues ( volScalarFieldValue porosityIndex 3 );\n\
    }}\n\
);\n\n\
// ************************************************************************* //\n",
        foam_header("dictionary", "system", "setFieldsDict")
    );

    let readme_instructions = format!(
        "# Cas CFD 3D VOF OpenFOAM / olaFlow — `{slug}`\n\n\
## Paramètres physiques exportés (SI 1:1)\n\
- **Houle JONSWAP** : `Hm0 = {:.2} m`, `Tp = {:.2} s`, `gamma = {gamma:.2}`, `dir = {:.1}°` (`Lp = {l_pic:.1} m`)\n\
- **Colonne d'eau** : `d_large = {:.2} m`, `niveau ZH = {:+.2} m` -> `waterDepth = {water_depth_m:.2} m`\n\
- **Ouvrage multicouche VARANS** : `Dn50 carapace = {:.3} m`, `porosité = {:.3}`, `cot(alpha) = {:.2}`, `cote crête = {:+.2} m ZH`\n\
- **Fermeture poreuse Van Gent (1995) / Jensen et al. (2014)** : `a = 1000`, `b = 1.0`, `c = 0.34`, `KC ≈ {kc_carapace:.1}`\n\
- **Absorption active aval** : Higuera et al. (2013) `2DWaveAbsorptionVelocity` (`{n_paddles}` batteurs virtuels)\n\n\
## Exécution OpenFOAM + olaFlow\n\
```bash\n\
cp -r 0.orig 0\n\
blockMesh\n\
# Optionnel si `{stl_name}` est placé dans `constant/triSurface/` :\n\
# snappyHexMesh -overwrite\n\
setFields\n\
olaFlow\n\
```\n",
        req.hm0_large_m,
        req.tp_s,
        req.dir_houle_deg,
        req.profondeur_large_m,
        req.niveau_eau_zh_m,
        req.dn50_carapace_m,
        req.porosite_carapace,
        req.cot_alpha,
        req.cote_crete_m,
    );

    let files = vec![
        OlaFlowGeneratedFileDto {
            relative_path: "system/controlDict".to_string(),
            content: control_dict,
        },
        OlaFlowGeneratedFileDto {
            relative_path: "system/fvSchemes".to_string(),
            content: fv_schemes,
        },
        OlaFlowGeneratedFileDto {
            relative_path: "system/fvSolution".to_string(),
            content: fv_solution,
        },
        OlaFlowGeneratedFileDto {
            relative_path: "system/blockMeshDict".to_string(),
            content: block_mesh_dict,
        },
        OlaFlowGeneratedFileDto {
            relative_path: "system/snappyHexMeshDict".to_string(),
            content: snappy_hex_mesh_dict,
        },
        OlaFlowGeneratedFileDto {
            relative_path: "constant/porosityDict".to_string(),
            content: porosity_dict,
        },
        OlaFlowGeneratedFileDto {
            relative_path: "constant/waveDict".to_string(),
            content: wave_dict,
        },
        OlaFlowGeneratedFileDto {
            relative_path: "system/setFieldsDict".to_string(),
            content: set_fields_dict,
        },
        OlaFlowGeneratedFileDto {
            relative_path: "0.orig/U".to_string(),
            content: u_field,
        },
        OlaFlowGeneratedFileDto {
            relative_path: "0.orig/alpha.water".to_string(),
            content: alpha_field,
        },
    ];

    HttpReply::json(
        200,
        "OK",
        &OlaFlowCaseExportResponseDto {
            project_slug: slug,
            readme_instructions,
            files,
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::Livre,
                source: "[L] Higuera et al. (2013, Coastal Eng. 71:102-118, olaFlow) + Jensen et al. (2014, Coastal Eng. 84:56-72) + Van Gent (1995)".to_string(),
                presentable: true,
            },
        },
    )
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use crate::routes::dispatch_http;

    #[test]
    fn flatbed_20probes_route_conserve_spectre_et_rejette_hors_domaine() {
        let dummy_dir = Path::new(".");

        // 1. Appel nominal (20 sondes, fond plat sans réflexion)
        let r_ok = dispatch_http("POST", "/api/solver/flatbed-20probes", b"{}", dummy_dir);
        assert_eq!(r_ok.status, 200, "{}", r_ok.body);
        let json: serde_json::Value = serde_json::from_str(&r_ok.body).unwrap();
        assert_eq!(json["sondes"].as_array().unwrap().len(), 20);
        assert_eq!(json["sondes"][0]["label"], "G01");
        assert_eq!(json["sondes"][19]["label"], "G20");
        assert!(json["en_bonne_position"].as_bool().unwrap());
        assert!(json["energie_cible_j_m2"].as_f64().unwrap() > 1000.0);

        // 2. Alias camelCase + 8 sondes rapides
        let req_camel = serde_json::json!({
            "profondeurD0M": 14.0,
            "hm0CibleM": 1.8,
            "tpS": 8.5,
            "nbSondes": 8,
            "dureeAnalyseEnTp": 16.0
        });
        let r_camel = dispatch_http(
            "POST",
            "/api/solver/flatbed-20probes",
            req_camel.to_string().as_bytes(),
            dummy_dir,
        );
        assert_eq!(r_camel.status, 200, "{}", r_camel.body);
        let j_camel: serde_json::Value = serde_json::from_str(&r_camel.body).unwrap();
        assert_eq!(j_camel["sondes"].as_array().unwrap().len(), 8);

        // 3. Gardes AG-03 : rejet explicite des entrées hors domaine (zéro clamp silencieux)
        for bad in [
            serde_json::json!({ "profondeur_d0_m": 0.0 }),
            serde_json::json!({ "hm0_cible_m": -1.0 }),
            serde_json::json!({ "nb_sondes": 2 }),
            serde_json::json!({ "gamma_jonswap": 12.0 }),
            serde_json::json!({ "espacement_sondes_m": 0.2 }),
        ] {
            let r_bad = dispatch_http(
                "POST",
                "/api/solver/flatbed-20probes",
                bad.to_string().as_bytes(),
                dummy_dir,
            );
            assert_eq!(r_bad.status, 400, "attendu 400 sur {bad}: {}", r_bad.body);
        }

        // 4. Méthode HTTP incorrecte -> 405
        let r_405 = dispatch_http("GET", "/api/solver/flatbed-20probes", b"", dummy_dir);
        assert_eq!(r_405.status, 405);
    }

    #[test]
    fn export_olaflow_case_genere_dictionnaires_complets_van_gent_et_jonswap_higuera() {
        let dummy_dir = Path::new(".");
        let req = serde_json::json!({
            "project_name": "Port de Djen Djen — Digue Ouest",
            "hm0_large_m": 6.8,
            "tp_s": 12.5,
            "dir_houle_deg": 15.0,
            "profondeur_large_m": 25.0,
            "niveau_eau_zh_m": 0.65,
            "largeur_domaine_x_m": 180.0,
            "longueur_domaine_z_m": 620.0,
            "dn50_carapace_m": 2.25,
            "porosite_carapace": 0.42,
            "cot_alpha": 2.0,
            "cote_crete_m": 9.2
        });

        let reply = dispatch_http(
            "POST",
            "/api/export/olaflow-case",
            req.to_string().as_bytes(),
            dummy_dir,
        );
        assert_eq!(reply.status, 200, "{}", reply.body);
        let resp: super::OlaFlowCaseExportResponseDto = serde_json::from_str(&reply.body).unwrap();
        assert_eq!(resp.project_slug, "port-de-djen-djen-digue-ouest");
        assert!(resp.readme_instructions.contains("olaFlow"));

        let find_file = |p: &str| {
            resp.files
                .iter()
                .find(|f| f.relative_path == p)
                .map(|f| f.content.as_str())
        };

        for required in [
            "system/controlDict",
            "system/fvSchemes",
            "system/fvSolution",
            "system/blockMeshDict",
            "system/snappyHexMeshDict",
            "constant/porosityDict",
            "constant/waveDict",
        ] {
            assert!(
                find_file(required).is_some(),
                "fichier OpenFOAM requis manquant : {required}"
            );
        }

        let ctrl = find_file("system/controlDict").unwrap();
        assert!(ctrl.contains("application     olaFlow;"));
        assert!(ctrl.contains("\"libwaveGeneration.so\""));
        assert!(ctrl.contains("\"libwaveAbsorption.so\""));

        let por = find_file("constant/porosityDict").unwrap();
        assert!(por.contains("1000.0"));
        assert!(por.contains("1.0"));
        assert!(por.contains("0.34"));
        assert!(por.contains("2.2500"));
        assert!(por.contains("0.4200"));

        let wave = find_file("constant/waveDict").unwrap();
        assert!(wave.contains("JONSWAP"));
        assert!(wave.contains("Hm0             6.8000;"));
        assert!(wave.contains("Tp              12.5000;"));
        assert!(wave.contains("gamma           3.30;"));
        assert!(wave.contains("2DWaveAbsorptionVelocity"));
        assert!(wave.contains("waveHeights"));

        // Rejet AG-03 / AG-04 sur porosité ou hauteur nulle / négative
        for bad in [
            serde_json::json!({
                "hm0_large_m": 0.0,
                "tp_s": 10.0,
                "profondeur_large_m": 20.0,
                "dn50_carapace_m": 1.8,
                "porosite_carapace": 0.4,
                "cot_alpha": 2.0,
                "cote_crete_m": 6.0
            }),
            serde_json::json!({
                "hm0_large_m": 4.0,
                "tp_s": 10.0,
                "profondeur_large_m": 20.0,
                "dn50_carapace_m": 1.8,
                "porosite_carapace": 0.0,
                "cot_alpha": 2.0,
                "cote_crete_m": 6.0
            }),
        ] {
            let r_bad = dispatch_http(
                "POST",
                "/api/export/olaflow-case",
                bad.to_string().as_bytes(),
                dummy_dir,
            );
            assert_eq!(r_bad.status, 400);
        }
    }

    #[test]
    fn celeris_lem3_expose_mbl_kn_navire_et_jauges() {
        let _guard = super::SESSION_TEST.lock().unwrap();
        let dummy_dir = Path::new(".");
        let req = serde_json::json!({
            "type_projet": "port_maritime",
            "largeur_domaine_x_m": 720.0,
            "longueur_domaine_z_m": 680.0,
            "profondeur_large_m": 24.0,
            "cote_rivage_m": 3.0,
            "profondeur_bassin_port_m": 16.0,
            "hm0_large_m": 3.2,
            "tp_s": 10.0,
            "dir_houle_deg": 0.0,
            "niveau_eau_zh_m": 0.0,
            "resolution_grille": 64,
            "nb_pas_temps": 50,
            "celeris_session_id": "unit-lem3-mbl",
            "jauges": [{ "id": 1, "x_m": 0.0, "z_m": -120.0 }],
            "ouvrages": [{
                "id": "quai-1",
                "label": "Quai Jarlan",
                "famille": "quai_jarlan",
                "cx_m": 0.0,
                "cz_m": 120.0,
                "longueur_m": 240.0,
                "largeur_m": 18.0,
                "angle_deg": 0.0,
                "cote_crete_m": 4.5,
                "porosite": 0.30
            }],
            "navire": {
                "classe": "methanier_295m",
                "quai_id": "quai-1",
                "amarrage_mou_pct": 1.5,
                "nb_aussieres": 12
            }
        });
        let r = dispatch_http(
            "POST",
            "/api/solver/domain2d/binary",
            req.to_string().as_bytes(),
            dummy_dir,
        );
        assert_eq!(r.status, 200);
        let pkt = r.body_bytes.expect("LEM3 binary packet");
        let magic = u32::from_le_bytes(pkt[0..4].try_into().unwrap());
        let hdr_len = u32::from_le_bytes(pkt[4..8].try_into().unwrap()) as usize;
        let nx = u32::from_le_bytes(pkt[8..12].try_into().unwrap()) as usize;
        let nz = u32::from_le_bytes(pkt[12..16].try_into().unwrap()) as usize;
        assert_eq!(magic, super::LEM3_BINARY_MAGIC);
        assert_eq!(
            16 + hdr_len + nx * nz * 4 * 7,
            pkt.len(),
            "LEM3 doit empaqueter les 7 plans Float32 incluant eta_seiche_m"
        );
        let hdr: serde_json::Value = serde_json::from_slice(&pkt[16..16 + hdr_len]).unwrap();
        assert_eq!(hdr["bilan_navire"]["mbl_kn"].as_f64(), Some(1350.0));
        assert_eq!(hdr["mesures_jauges"].as_array().unwrap().len(), 1);
        assert_eq!(hdr["provenance"]["presentable"], false);
        assert!(hdr["mesures_jauges"][0]["hm0_m"].is_number());
        assert!(hdr["mesures_jauges"][0]["energie_j_m2"].is_number());
        assert!(hdr["pose_navire_6dof"].is_array());

        // Avance step_only sur la session mise en cache
        let req_step = serde_json::json!({
            "celeris_session_id": hdr["celeris_session_id"],
            "celeris_frame": hdr["celeris_frame"],
            "temps_final_s": hdr["temps_final_s"],
            "celeris_step_only": true,
            "celeris_substeps": 4
        });
        let r_step = dispatch_http(
            "POST",
            "/api/solver/domain2d/binary",
            req_step.to_string().as_bytes(),
            dummy_dir,
        );
        assert_eq!(r_step.status, 200);
        let pkt_step = r_step.body_bytes.expect("LEM3 step binary packet");
        let hdr_len_step = u32::from_le_bytes(pkt_step[4..8].try_into().unwrap()) as usize;
        assert_eq!(16 + hdr_len_step + nx * nz * 4 * 7, pkt_step.len());
        let hdr_step: serde_json::Value =
            serde_json::from_slice(&pkt_step[16..16 + hdr_len_step]).unwrap();
        assert!(hdr_step["mesures_jauges"][0]["energie_j_m2"].is_number());
        assert_eq!(hdr_step["celeris_frame"], 1);
        let post = |payload: &serde_json::Value| dispatch_http(
            "POST", "/api/solver/domain2d/binary", payload.to_string().as_bytes(), dummy_dir,
        );
        assert_eq!(post(&req_step).status, 409, "rejeu de trame");
        let mut unknown = req_step.clone();
        unknown["celeris_session_id"] = "inconnue".into();
        assert_eq!(post(&unknown).status, 409);
        let mut invalid = req.clone();
        invalid["navire"]["quai_id"] = "absent".into();
        assert_eq!(post(&invalid).status, 400);
        invalid["navire"]["quai_id"] = "quai-1".into();
        invalid["ouvrages"][0]["famille"] = "digue_talus".into();
        assert_eq!(post(&invalid).status, 400);
        invalid.as_object_mut().unwrap().remove("celeris_session_id");
        assert_eq!(post(&invalid).status, 400, "LEM2 doit aussi refuser une digue");
    }
}
