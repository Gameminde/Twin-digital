//! Routeur HTTP et logique métier de `lem-engine`.

use std::collections::BTreeMap;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use lem_domain::calcul::{
    CasEtudeV2, EntreesTalus, ProvenanceEntrees, ReponseCalcul, Verdict, calculer_depassement,
    calculer_stabilite, evaluer_cas_etude_v2,
};
use lem_domain::cas::CapaciteDomaineV2;
use lem_domain::clash_analogues::{
    EnvelopeStatus, ModeNoyauClash, PoolAnaloguesClash, RequeteClash, rechercher_analogues_clash,
};
use lem_domain::donnees::Extremes;
use lem_domain::export::construire_dossier_etude_v2;
use lem_domain::site::{BathymetrieLargePied, EtatMerV2};
use lem_domain::structure::StructureV2;
use lem_physics::affouillement::FormePieu;
use lem_physics::barrage::FormeCrete;
use lem_physics::eurotop::{NiveauSurete, Revetement, TypeRevetementBeton};
use lem_physics::stabilite::{TypeBlocBeton, ZoneStabiliteBloc};
use lem_scene::bassin::EnceinteBassin;
use lem_scene::essais::ESSAIS;
use lem_scene::houle::{ChampHoule, NB_COMPOSANTES};
use lem_scene::jumeau::{
    BilanSimilitude, PlanCapteurs, PresetPlanCapteurs, RoleSonde, TypeCapteur, calibrer_jumeau,
    separer_mansard_funke, separer_spectre_plan_capteurs, verifier_conditionnement_sondes,
};
use lem_scene::ouvrage::CotesOuvrage;
use lem_scene::{Bassin, Parois};
use serde::Serialize;

use crate::datasets::{charger_clash_corpus, charger_copernicus_v2};
use crate::dto::{
    AlgerianSiteDto, AlgerianSiteReturnLevelDto, ArmorBlockTypeDto, BasinEnclosureMetaDto,
    BasinEnclosureRequestDto, BilanSimilitudeDto, CalibrateJumeauRequest,
    CalibrateJumeauResponse, CalibrationResidualsDto, CatalogResponse, ClashAnalogueMatchDto,
    ClashAnaloguesRequest, ClashAnaloguesResponse, ClashEnvelopeStatusDto, ClashKernelModeDto,
    ClashPoolModeDto, ConcreteEurotopRevetementDto, ConcreteZoneDto, DeanDiagnosticDto,
    DjenDjenEssaiDto, EngineeringCalculationOutcome, EngineeringResultDto, ErrorResponse,
    ExportFormatDto, FroudeEvaluateRequest, FroudeEvaluateResponse, HealthResponse,
    IndicateursAffouillementV2Dto, IndicateursCaissonV2Dto, IngestParseRequest,
    LimitesBatteursDto, MansardFunkeRequest, MansardFunkeResponse, PileShapeDto, PlageDto,
    ProbeCheckRequest, ProbeCheckResponse, ProbeConditioningDto, ProbeOutOfBoundsDto,
    ProbeRoleDto, ProbeTypeDto, PropagationPiedDto, ProvenanceMarker, ProvenanceRef,
    QuasiSingularPairDto, SafetyLevel, ScaleAlertDto, ScaleAlertFlags, SeaStateV2Dto,
    SensorPlanPresetDto, SensorPlanPresetMetaDto, SeparateV2Request, SeparateV2Response,
    StudyEvaluateRequest, StudyEvaluateResponse, StudyExportBlockedResponse, StudyExportRequest,
    StudyExportResponse, StudyStructureDto, WallType, WaveSpectrumComponentDto,
    WaveSpectrumRequest, WaveSpectrumResponse, WeirCrestShapeDto, ZonesAmortissementDto,
};
use crate::ingest::{IngestError, parse_ingest_request};
use crate::ws::EngineRuntime;

pub struct HttpReply {
    pub status: u16,
    pub reason: &'static str,
    pub content_type: &'static str,
    pub body: String,
    pub body_bytes: Option<Vec<u8>>,
}

impl HttpReply {
    pub fn json<T: Serialize>(status: u16, reason: &'static str, payload: &T) -> Self {
        let body = serde_json::to_string(payload).unwrap_or_else(|e| {
            format!(r#"{{"error":"serialization_error","message":{:?}}}"#, e.to_string())
        });
        Self {
            status,
            reason,
            content_type: "application/json; charset=utf-8",
            body,
            body_bytes: None,
        }
    }

    pub fn binary(status: u16, reason: &'static str, payload_bytes: Vec<u8>) -> Self {
        Self {
            status,
            reason,
            content_type: "application/octet-stream",
            body: String::new(),
            body_bytes: Some(payload_bytes),
        }
    }

    pub fn bad_request(message: impl Into<String>) -> Self {
        Self::json(
            400,
            "Bad Request",
            &ErrorResponse {
                error: "bad_request".to_string(),
                message: message.into(),
            },
        )
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::json(
            403,
            "Forbidden",
            &ErrorResponse {
                error: "forbidden".to_string(),
                message: message.into(),
            },
        )
    }

    pub fn payload_too_large(message: impl Into<String>) -> Self {
        Self::json(
            413,
            "Payload Too Large",
            &ErrorResponse {
                error: "payload_too_large".to_string(),
                message: message.into(),
            },
        )
    }

    pub fn not_found(path: &str) -> Self {
        Self::json(
            404,
            "Not Found",
            &ErrorResponse {
                error: "not_found".to_string(),
                message: format!("Route inconnue : {path}"),
            },
        )
    }

    pub fn method_not_allowed(method: &str, path: &str) -> Self {
        Self::json(
            405,
            "Method Not Allowed",
            &ErrorResponse {
                error: "method_not_allowed".to_string(),
                message: format!("Méthode {method} non autorisée sur {path}"),
            },
        )
    }
}

/// Dispatche une requête HTTP en mode sans état (tests & appels directs).
pub fn dispatch_http(method: &str, path: &str, body: &[u8], data_dir: &Path) -> HttpReply {
    dispatch_http_with_runtime(method, path, body, data_dir, None)
}

/// Dispatche une requête HTTP avec accès optionnel au runtime partagé (WS `waveFrame` & `calibrationProgress`).
pub fn dispatch_http_with_runtime(
    method: &str,
    path: &str,
    body: &[u8],
    data_dir: &Path,
    runtime: Option<&EngineRuntime>,
) -> HttpReply {
    let clean_path = path.split('?').next().unwrap_or(path);
    match (method, clean_path) {
        (_, path) if path.starts_with("/api/spatial-studies/") => {
            crate::spatial_studies::dispatch(method, path, body)
        }
        ("GET", "/api/health") => handle_health(),
        ("GET", "/api/catalog") => handle_catalog(data_dir),
        ("GET", "/api/datasets/copernicus") => handle_datasets_copernicus(data_dir),
        ("POST", "/api/froude/evaluate") => handle_froude_evaluate(body),
        ("POST", "/api/wave/spectrum") => handle_wave_spectrum(body, runtime),
        ("POST", "/api/jumeau/mansard-funke") => handle_mansard_funke(body),
        ("POST", "/api/jumeau/separate") => handle_separate_v2(body),
        ("POST", "/api/jumeau/calibrate") => handle_calibrate(body, data_dir, runtime),
        ("POST", "/api/basin/probes/check") => handle_probes_check(body),
        ("POST", "/api/study/evaluate") => handle_study_evaluate(body, data_dir),
        ("POST", "/api/study/export") => handle_study_export(body, data_dir),
        ("POST", "/api/clash/analogues") => handle_clash_analogues(body, data_dir),
        ("POST", "/api/ingest/parse") => handle_ingest_parse(body, data_dir),
        ("POST", "/api/metocean/analyze") => crate::routes_v3::handle_metocean_analyze(body, data_dir),
        ("POST", "/api/site/terrain") => crate::terrain::inspecter(body),
        ("POST", "/api/atelier/site") => crate::atelier::prepare_atelier_site(body),
        ("POST", "/api/site/context") => crate::site_context::prepare_site(body),
        ("POST", "/api/bathymetry/propagate") => crate::routes_v3::handle_bathymetry_propagate(body),
        ("POST", "/api/structure/multilayer") => crate::routes_v3::handle_structure_multilayer(body, data_dir),
        ("POST", "/api/solver/nlsw1d") => crate::routes_v3::handle_solver_nlsw1d(body),
        ("POST", "/api/port/evaluate") => crate::routes_v3::handle_port_evaluate(body),
        ("POST", "/api/solver/domain2d") => crate::routes_v3::handle_solver_domain2d(body),
        ("POST", "/api/solver/domain2d/binary") => crate::routes_v3::handle_solver_domain2d_binary(body),
        ("POST", "/api/solver/flatbed-20probes") => crate::routes_v3::handle_solver_flatbed_20probes(body),
        ("POST", "/api/export/olaflow-case") => crate::routes_v3::handle_export_olaflow_case(body),
        (
            _,
            "/api/health"
            | "/api/catalog"
            | "/api/datasets/copernicus"
            | "/api/froude/evaluate"
            | "/api/wave/spectrum"
            | "/api/jumeau/mansard-funke"
            | "/api/jumeau/separate"
            | "/api/jumeau/calibrate"
            | "/api/basin/probes/check"
            | "/api/study/evaluate"
            | "/api/study/export"
            | "/api/clash/analogues"
            | "/api/ingest/parse"
            | "/api/metocean/analyze"
            | "/api/site/terrain"
            | "/api/atelier/site"
            | "/api/site/context"
            | "/api/bathymetry/propagate"
            | "/api/structure/multilayer"
            | "/api/solver/nlsw1d"
            | "/api/port/evaluate"
            | "/api/solver/domain2d"
            | "/api/solver/domain2d/binary"
            | "/api/solver/flatbed-20probes"
            | "/api/export/olaflow-case",
        ) => HttpReply::method_not_allowed(method, clean_path),
        _ => HttpReply::not_found(clean_path),
    }
}

fn now_timestamp_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn handle_health() -> HttpReply {
    HttpReply::json(
        200,
        "OK",
        &HealthResponse {
            status: "ok".to_string(),
            service: "lem-engine".to_string(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            capabilities: vec![
                "catalog".to_string(),
                "froude".to_string(),
                "wave-spectrum".to_string(),
                "mansard-funke".to_string(),
                "calibrate".to_string(),
                "ingest".to_string(),
                "ws".to_string(),
                "study-v2".to_string(),
                "probes-check".to_string(),
                "separate-v2".to_string(),
                "datasets-copernicus".to_string(),
                "clash-analogues".to_string(),
                "metocean-pot-gpd".to_string(),
                "bathymetry-1d".to_string(),
                "structure-multilayer".to_string(),
                "solver-nlsw-1d".to_string(),
                "solver-domain-2dh".to_string(),
                "solver-domain-2dh-binary".to_string(),
                "solver-flatbed-20probes".to_string(),
                "export-olaflow-case".to_string(),
            ],
            timestamp_ms: now_timestamp_ms(),
        },
    )
}

fn has_netcdf_for_site(tmp_dir: &Path, site_id: &str) -> bool {
    let Ok(entries) = std::fs::read_dir(tmp_dir) else {
        return false;
    };
    let prefix = format!("{site_id}_");
    entries.flatten().any(|entry| {
        let name = entry.file_name();
        let s = name.to_string_lossy();
        s.starts_with(&prefix) && s.ends_with(".nc")
    })
}

fn handle_catalog(data_dir: &Path) -> HttpReply {
    let djen_djen_essais: Vec<DjenDjenEssaiDto> = ESSAIS
        .iter()
        .map(|e| DjenDjenEssaiDto {
            code: e.code.to_string(),
            periode_retour_ans: e.periode_retour_ans,
            niveau_m: e.niveau_m,
            hs_m: e.hs_m,
            tp_s: e.tp_s,
            direction_deg: e.direction_deg,
            duree_min: e.duree_min,
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::Livre,
                source: "MODIMAR Tableau 4.1 (houles réfractées N340°, non mesurées LEM)"
                    .to_string(),
                presentable: true,
            },
        })
        .collect();

    let extremes_path = data_dir.join("extremes_results.json");
    let extremes = match Extremes::charger(&extremes_path) {
        Ok(ext) => ext,
        Err(err) => {
            return HttpReply::json(
                500,
                "Internal Server Error",
                &ErrorResponse {
                    error: "catalog_load_error".to_string(),
                    message: format!(
                        "Impossible de charger {} : {err}",
                        extremes_path.display()
                    ),
                },
            );
        }
    };

    let tmp_dir = data_dir.join("tmp");
    let mut sites: Vec<AlgerianSiteDto> = extremes
        .sites()
        .map(|s| {
            let return_levels = s
                .hs
                .iter()
                .map(|(&tr, &hs_m)| AlgerianSiteReturnLevelDto {
                    return_period_years: tr,
                    hs_m,
                    ci95_m: s.hs_ic95.get(&tr).map(|&(bas, haut)| [bas, haut]),
                    tp_power_law_s: s.tp.get(&tr).copied(),
                })
                .collect();
            let has_nc = has_netcdf_for_site(&tmp_dir, &s.id);
            AlgerianSiteDto {
                id: s.id.clone(),
                label: s.label.clone(),
                lat: Some(s.point.1),
                lon: Some(s.point.0),
                distance_cote_km: Some(s.distance_cote_km),
                t0: Some(s.t0.clone()),
                t1: Some(s.t1.clone()),
                n_years: Some(s.annees),
                n_peaks: Some(s.n_pics),
                threshold_m: Some(s.seuil),
                xi: s.xi,
                sigma: s.sigma,
                bootstrap_converged: s.bootstrap_converge,
                correlation_tp_r: s.correlation_tp,
                hs_max_m: Some(s.hs_max),
                has_netcdf: has_nc,
                return_levels,
                provenance: ProvenanceRef {
                    niveau: ProvenanceMarker::Fichier,
                    source: format!(
                        "data/houle/extremes_results.json ({}, POT {:.2} ans, {} pics)",
                        s.id, s.annees, s.n_pics
                    ),
                    presentable: true,
                },
            }
        })
        .collect();

    if has_netcdf_for_site(&tmp_dir, "larhat") {
        sites.push(AlgerianSiteDto {
            id: "larhat".to_string(),
            label: "Larhat".to_string(),
            lat: None,
            lon: None,
            distance_cote_km: None,
            t0: None,
            t1: None,
            n_years: None,
            n_peaks: None,
            threshold_m: None,
            xi: None,
            sigma: None,
            bootstrap_converged: None,
            correlation_tp_r: None,
            hs_max_m: None,
            has_netcdf: true,
            return_levels: Vec::new(),
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::NonVerifie,
                source: "data/houle/tmp/larhat_*.nc ([F] NetCDF brut présent ; statistiques POT [NV] absentes de extremes_results.json)".to_string(),
                presentable: false,
            },
        });
    }

    let provenance_notes = vec![
        ProvenanceRef {
            niveau: ProvenanceMarker::Livre,
            source: "Djen Djen A-0..A-8 : MODIMAR Tableau 4.1 (houles réfractées N340°, 46 min modèle)".to_string(),
            presentable: true,
        },
        ProvenanceRef {
            niveau: ProvenanceMarker::Fichier,
            source: "Sites algériens (Hs, IC95, POT GPD) : data/houle/extremes_results.json".to_string(),
            presentable: true,
        },
        ProvenanceRef {
            niveau: ProvenanceMarker::Calcule,
            source: "tp_power_law_s : régression loi de puissance Tp = a·Hs^b (r² ≈ 0.19..0.24, non mesurée)".to_string(),
            presentable: true,
        },
        ProvenanceRef {
            niveau: ProvenanceMarker::NonVerifie,
            source: "larhat : fichiers NetCDF bruts [F] détectés, aucune statistique POT calculée dans extremes_results.json".to_string(),
            presentable: false,
        },
    ];

    HttpReply::json(
        200,
        "OK",
        &CatalogResponse {
            djen_djen_essais,
            sites,
            provenance_notes,
            enclosures: Some(build_catalog_enclosures()),
            sensor_plan_presets: Some(build_catalog_presets()),
        },
    )
}

fn check_positive_finite(name: &str, value: f64) -> Result<f64, String> {
    if value.is_finite() && value > 0.0 {
        Ok(value)
    } else {
        Err(format!("{name} doit être fini et > 0 (reçu {value})"))
    }
}

fn check_opt_finite(name: &str, value: Option<f64>) -> Result<(), String> {
    if let Some(v) = value {
        if !v.is_finite() {
            return Err(format!("{name} doit être fini (reçu {v})"));
        }
    }
    Ok(())
}

fn parse_revetement(raw: &str) -> Result<Revetement, String> {
    match raw {
        "Lisse" => Ok(Revetement::Lisse),
        "RochesUneCoucheImperm" => Ok(Revetement::RochesUneCoucheImperm),
        "RochesUneCouchePerm" => Ok(Revetement::RochesUneCouchePerm),
        "RochesDeuxCouchesImperm" | "EnrochementDeuxCouches" => {
            Ok(Revetement::RochesDeuxCouchesImperm)
        }
        "RochesDeuxCouchesPerm" => Ok(Revetement::RochesDeuxCouchesPerm),
        "Cubes" | "CubesRainures" => Ok(Revetement::Cubes),
        "Tetrapodes" => Ok(Revetement::Tetrapodes),
        "Dolos" => Ok(Revetement::Dolos),
        "Accropode" => Ok(Revetement::Accropode),
        _ => Err(format!("Revêtement inconnu : {raw}")),
    }
}

fn map_provenance_entrees(map: Option<&BTreeMap<String, ProvenanceMarker>>) -> ProvenanceEntrees {
    let mut out = ProvenanceEntrees::default();
    let Some(entries) = map else {
        return out;
    };
    for (k, v) in entries {
        let lvl = Some(v.to_niveau());
        match k.as_str() {
            "hm0" | "hm0_reel_m" => out.hm0 = lvl,
            "tm_minus_1_0" | "tm_minus_1_0_reel_s" => out.tm_minus_1_0 = lvl,
            "cot_alpha" => out.cot_alpha = lvl,
            "rc" | "revanche_m" => out.rc = lvl,
            "dn50" | "dn50_m" => out.dn50 = lvl,
            "delta" => out.delta = lvl,
            "n_vagues" => out.n_vagues = lvl,
            "sd" | "sd_admissible" => out.sd = lvl,
            "permeabilite" => out.permeabilite = lvl,
            "tm" | "tm_reel_s" => out.tm = lvl,
            "q_admissible_l" | "q_admissible_l_s_m" => out.q_admissible_l = lvl,
            _ => {}
        }
    }
    out
}

fn resultat_to_dto(r: &lem_domain::Resultat<'_>, verdict: String) -> EngineeringResultDto {
    let plage = r.plage();
    let prov = r.provenance();
    EngineeringResultDto {
        valeur: r.valeur(),
        unite: r.unite().to_string(),
        plage_min: plage.min,
        plage_max: plage.max,
        niveau_confiance: plage.niveau,
        verdict,
        presentable: r.est_presentable(),
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::from_niveau(prov.niveau),
            source: prov.source.to_string(),
            presentable: prov.est_presentable(),
        },
        biais: r.biais().iter().map(|b| format!("{b:?}")).collect(),
        manques: r.manques().to_vec(),
    }
}

fn map_reponse_calcul(resp: ReponseCalcul<'_>) -> EngineeringCalculationOutcome {
    let verdict = match resp.verdict {
        Verdict::Tient => "TIENT",
        Verdict::NeTientPas => "NE TIENT PAS",
        Verdict::SansSeuil => "SANS_SEUIL",
    }
    .to_string();

    EngineeringCalculationOutcome::Computed {
        result: resultat_to_dto(&resp.resultat, verdict),
        manques: Vec::new(),
    }
}

fn handle_froude_evaluate(body: &[u8]) -> HttpReply {
    let req: FroudeEvaluateRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };

    if let Err(msg) = check_positive_finite("scale_denominator", req.scale_denominator)
        .and_then(|_| check_positive_finite("basin_length_m", req.basin_length_m))
        .and_then(|_| check_positive_finite("basin_width_m", req.basin_width_m))
        .and_then(|_| check_positive_finite("water_depth_modele_m", req.water_depth_modele_m))
        .and_then(|_| check_positive_finite("hm0_reel_m", req.hm0_reel_m))
        .and_then(|_| check_positive_finite("tp_reel_s", req.tp_reel_s))
        .and_then(|_| {
            check_opt_finite("niveau_eau_reel_m", req.niveau_eau_reel_m)?;
            check_opt_finite("tm_minus_1_0_reel_s", req.tm_minus_1_0_reel_s)?;
            check_opt_finite("tm_reel_s", req.tm_reel_s)?;
            check_opt_finite("cot_alpha", req.cot_alpha)?;
            check_opt_finite("revanche_m", req.revanche_m)?;
            check_opt_finite("dn50_m", req.dn50_m)?;
            check_opt_finite("delta", req.delta)?;
            check_opt_finite("n_vagues", req.n_vagues)?;
            check_opt_finite("sd_admissible", req.sd_admissible)?;
            check_opt_finite("permeabilite", req.permeabilite)?;
            check_opt_finite("q_admissible_l_s_m", req.q_admissible_l_s_m)?;
            check_opt_finite("incidence_deg", req.incidence_deg)?;
            Ok(())
        })
    {
        return HttpReply::bad_request(msg);
    }

    let revetement = match req.revetement.as_deref() {
        Some(raw) => match parse_revetement(raw) {
            Ok(rev) => Some(rev),
            Err(msg) => return HttpReply::bad_request(msg),
        },
        None => None,
    };

    let base_bassin = Bassin {
        longueur_m: req.basin_length_m,
        largeur_m: req.basin_width_m,
        profondeur_m: req.water_depth_modele_m,
        echelle: req.scale_denominator,
        parois: req.parois.map(Parois::from).unwrap_or(Parois::Reflechissantes),
    };

    // Refuser explicitement une profondeur effective nulle ou négative après niveau ZH
    // plutôt que de laisser `avec_niveau_eau` la ramener silencieusement à 1e-6 m.
    let niveau_eau = req.niveau_eau_reel_m.unwrap_or(0.0);
    let effective_depth = req.water_depth_modele_m + niveau_eau * base_bassin.lambda();
    if !(effective_depth.is_finite() && effective_depth > 0.0) {
        return HttpReply::bad_request(format!(
            "Profondeur effective modèle <= 0 ({effective_depth:.4} m) avec niveau_eau_reel_m = {niveau_eau}"
        ));
    }

    let bassin = base_bassin.avec_niveau_eau(niveau_eau);

    let mut cotes = CotesOuvrage::default();
    if let Some(cube_m) = req.cube_m {
        if let Err(msg) = check_positive_finite("cube_m", cube_m) {
            return HttpReply::bad_request(msg);
        }
        cotes.cube_m = cube_m;
    }

    let eval = BilanSimilitude::evaluer(&bassin, &cotes, req.hm0_reel_m, req.tp_reel_s);
    let flags = ScaleAlertFlags {
        re_bloc_low: eval.reynolds_bloc < 3.0e4,
        bd_low: eval.nb_blocs_largeur < 25.0,
        wave_breaking: eval.rapport_h_sur_d >= 0.78,
        surface_tension: eval.tp_modele_s < 0.35 || eval.hm0_modele_m < 0.02,
    };

    let bilan = BilanSimilitudeDto {
        lambda: eval.lambda,
        lambda_t: eval.lambda.sqrt(),
        facteur_debit: eval.facteur_debit,
        facteur_masse: eval.facteur_masse,
        hm0_modele_m: eval.hm0_modele_m,
        tp_modele_s: eval.tp_modele_s,
        rapport_h_sur_d: eval.rapport_h_sur_d,
        nb_blocs_largeur: eval.nb_blocs_largeur,
        reynolds_bloc: eval.reynolds_bloc,
        alertes: eval
            .alertes
            .into_iter()
            .map(|a| ScaleAlertDto {
                critere: a.critere.to_string(),
                detail: a.detail,
                critique: a.critique,
            })
            .collect(),
        flags,
    };

    let entrees = EntreesTalus {
        hm0: Some(req.hm0_reel_m),
        tm_minus_1_0: req.tm_minus_1_0_reel_s,
        cot_alpha: req.cot_alpha,
        rc: req.revanche_m,
        dn50: req.dn50_m,
        delta: req.delta,
        n_vagues: req.n_vagues,
        sd: req.sd_admissible,
        permeabilite: req.permeabilite,
        q_admissible_l: req.q_admissible_l_s_m,
        incidence_rad: req.incidence_deg.map(f64::to_radians),
        profondeur_m: Some(bassin.profondeur_prototype()),
        hm0_ic95: req.hm0_ic95_reel_m.map(|[bas, haut]| (bas, haut)),
        revetement,
        tm: req.tm_reel_s,
        provenance_entrees: map_provenance_entrees(req.provenance_entrees.as_ref()),
    };

    let surete = match req.niveau_surete {
        Some(SafetyLevel::Moyenne) => NiveauSurete::Moyenne,
        Some(SafetyLevel::Design) | None => NiveauSurete::Design,
    };

    let eurotop = match calculer_depassement(&entrees, surete) {
        Ok(resp) => map_reponse_calcul(resp),
        Err(imp) => EngineeringCalculationOutcome::Incomplete {
            manques: imp.manques,
        },
    };

    let van_der_meer = match calculer_stabilite(&entrees) {
        Ok(resp) => map_reponse_calcul(resp),
        Err(imp) => EngineeringCalculationOutcome::Incomplete {
            manques: imp.manques,
        },
    };

    let mut traceability = vec![ProvenanceRef {
        niveau: ProvenanceMarker::Calcule,
        source: "lem_scene::jumeau::BilanSimilitude (similitude de Froude λ_L, λ_t = √λ_L, λ_q = λ_L^1.5, λ_M = λ_L^3)"
            .to_string(),
        presentable: true,
    }];
    if let EngineeringCalculationOutcome::Computed { ref result, .. } = eurotop {
        traceability.push(result.provenance.clone());
    }
    if let EngineeringCalculationOutcome::Computed { ref result, .. } = van_der_meer {
        traceability.push(result.provenance.clone());
    }

    HttpReply::json(
        200,
        "OK",
        &FroudeEvaluateResponse {
            bilan,
            flags,
            eurotop,
            van_der_meer,
            traceability,
        },
    )
}

fn handle_wave_spectrum(body: &[u8], runtime: Option<&EngineRuntime>) -> HttpReply {
    let req: WaveSpectrumRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };

    if let Err(msg) = check_positive_finite("scale_denominator", req.scale_denominator)
        .and_then(|_| check_positive_finite("water_depth_modele_m", req.water_depth_modele_m))
        .and_then(|_| check_positive_finite("basin_length_m", req.basin_length_m))
        .and_then(|_| check_positive_finite("basin_width_m", req.basin_width_m))
        .and_then(|_| check_positive_finite("hm0_reel_m", req.hm0_reel_m))
        .and_then(|_| check_positive_finite("tp_reel_s", req.tp_reel_s))
    {
        return HttpReply::bad_request(msg);
    }

    let gamma = req.gamma.unwrap_or(3.3);
    if !gamma.is_finite() || !(1.0..=7.0).contains(&gamma) {
        return HttpReply::bad_request(format!(
            "gamma doit être fini et compris dans [1.0 ; 7.0] (reçu {gamma})"
        ));
    }

    if let Err(msg) = check_opt_finite("beta_deg", req.beta_deg)
        .and_then(|_| check_opt_finite("direction_deg", req.direction_deg))
    {
        return HttpReply::bad_request(msg);
    }
    if let Some(b) = req.beta_deg
        && b.abs() >= 90.0
    {
        return HttpReply::bad_request(format!(
            "beta_deg doit vérifier |beta_deg| < 90° (reçu {b})"
        ));
    }
    let direction_deg = req.beta_deg.or(req.direction_deg).unwrap_or(0.0);

    let nb_composantes = req.nb_composantes.unwrap_or(NB_COMPOSANTES);
    if !(1..=256).contains(&nb_composantes) {
        return HttpReply::bad_request("nb_composantes doit être compris entre 1 et 256");
    }

    let requested_kr = req.kr.unwrap_or(0.95);
    if !requested_kr.is_finite() || !(0.0..=1.0).contains(&requested_kr) {
        return HttpReply::bad_request("kr doit être compris dans [0.0 ; 1.0]");
    }

    let bassin = Bassin {
        longueur_m: req.basin_length_m,
        largeur_m: req.basin_width_m,
        profondeur_m: req.water_depth_modele_m,
        echelle: req.scale_denominator,
        parois: Parois::from(req.parois),
    };

    let champ = match ChampHoule::construire_avec_options(
        &bassin,
        req.hm0_reel_m,
        req.tp_reel_s,
        gamma,
        direction_deg,
        nb_composantes,
        requested_kr,
    ) {
        Ok(c) => c,
        Err(err) => return HttpReply::bad_request(err),
    };

    let (hm0_modele_m, tp_modele_s) = bassin.houle_modele(req.hm0_reel_m, req.tp_reel_s);
    let longueur_onde_pic_modele_m = match bassin.longueur_onde(tp_modele_s) {
        Ok(l) => l,
        Err(err) => return HttpReply::bad_request(err.to_string()),
    };

    let effective_kr = match req.parois {
        WallType::Reflechissantes => champ.coefficient_reflexion,
        WallType::Absorbantes => 0.0,
    };

    let composantes = champ
        .composantes
        .iter()
        .map(|c| WaveSpectrumComponentDto {
            amplitude: c.amplitude,
            k: c.k,
            omega: c.omega,
            theta: c.theta,
            phase: c.phase,
            cx: c.cx,
            cy: c.cy,
        })
        .collect();

    let hm0_reconstitue_m = champ.hm0_reconstitue();
    let prof_m = champ.profondeur;
    let long_m = champ.longueur;
    let larg_m = champ.largeur;
    let parois_dto = WallType::from(champ.parois);

    if let Some(rt) = runtime {
        rt.set_active_wave(champ);
    }

    HttpReply::json(
        200,
        "OK",
        &WaveSpectrumResponse {
            composantes,
            kr: effective_kr,
            hm0_modele_m,
            tp_modele_s,
            hm0_reconstitue_m,
            longueur_onde_pic_modele_m,
            profondeur_modele_m: prof_m,
            longueur_modele_m: long_m,
            largeur_modele_m: larg_m,
            parois: parois_dto,
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::Calcule,
                source: "lem_scene::ChampHoule (JONSWAP + dispersion ω²=g·k·tanh(kd))".to_string(),
                presentable: true,
            },
        },
    )
}

fn map_mansard_funke_dto(res: lem_scene::jumeau::SeparationMansardFunke) -> MansardFunkeResponse {
    MansardFunkeResponse {
        freqs_hz: res.freqs_hz,
        s_inc: res.s_inc,
        s_ref: res.s_ref,
        kr_f: res.kr_f,
        kr_global: res.kr_global,
        singular_masked_bins: res.singular_masked_bins,
        hm0_inc_m: res.hm0_inc_m,
        hm0_ref_m: res.hm0_ref_m,
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Calcule,
            source: "lem_scene::jumeau::separer_mansard_funke (Mansard & Funke 1980, moindres carrés FFT 3+ sondes)".to_string(),
            presentable: true,
        },
    }
}

fn handle_mansard_funke(body: &[u8]) -> HttpReply {
    let req: MansardFunkeRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };
    if let Err(msg) = check_opt_finite("f_min_hz", req.f_min_hz)
        .and_then(|_| check_opt_finite("f_max_hz", req.f_max_hz))
    {
        return HttpReply::bad_request(msg);
    }

    match separer_mansard_funke(
        &req.probes_x_m,
        req.dt_s,
        &req.eta_series,
        req.water_depth_m,
        req.f_min_hz,
        req.f_max_hz,
    ) {
        Ok(res) => HttpReply::json(200, "OK", &map_mansard_funke_dto(res)),
        Err(err) => HttpReply::bad_request(err),
    }
}

fn handle_ingest_parse(body: &[u8], data_dir: &Path) -> HttpReply {
    let req: IngestParseRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };
    match parse_ingest_request(&req, data_dir) {
        Ok(resp) => HttpReply::json(200, "OK", &resp),
        Err(IngestError::BadRequest(msg)) => HttpReply::bad_request(msg),
        Err(IngestError::Forbidden(msg)) => HttpReply::forbidden(msg),
        Err(IngestError::NotFound(msg)) => HttpReply::json(
            404,
            "Not Found",
            &ErrorResponse {
                error: "not_found".to_string(),
                message: msg,
            },
        ),
    }
}

fn handle_calibrate(body: &[u8], data_dir: &Path, runtime: Option<&EngineRuntime>) -> HttpReply {
    let req: CalibrateJumeauRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };

    if req.probes_x_m.len() < 3 {
        return HttpReply::bad_request(
            "La calibration phase-résolue requiert >= 3 positions de sondes (probes_x_m)",
        );
    }
    if let Err(msg) = check_positive_finite("water_depth_m", req.water_depth_m)
        .and_then(|_| check_positive_finite("target_hs_m", req.target_hs_m))
        .and_then(|_| check_positive_finite("target_tp_s", req.target_tp_s))
        .and_then(|_| check_opt_finite("dt_s", req.dt_s))
        .and_then(|_| check_opt_finite("gamma", req.gamma))
        .and_then(|_| check_opt_finite("initial_kr", req.initial_kr))
        .and_then(|_| check_opt_finite("f_min_hz", req.f_min_hz))
        .and_then(|_| check_opt_finite("f_max_hz", req.f_max_hz))
    {
        return HttpReply::bad_request(msg);
    }

    let gamma = req.gamma.unwrap_or(3.3);
    if !(1.0..=7.0).contains(&gamma) {
        return HttpReply::bad_request(format!("gamma hors domaine [1.0 ; 7.0] : {gamma}"));
    }

    if let Some(rt) = runtime {
        rt.emit_calibration_progress("ingesting", 15.0);
    }

    let (dt_s, eta_series): (f64, Vec<Vec<f64>>) = if let Some(ref parsed) = req.parsed {
        let dt = req.dt_s.unwrap_or(parsed.dt_s);
        let series: Vec<Vec<f64>> = parsed.probes.iter().map(|p| p.values_m.clone()).collect();
        (dt, series)
    } else if let Some(ref direct_series) = req.eta_series {
        let Some(dt) = req.dt_s else {
            return HttpReply::bad_request(
                "dt_s requis lorsque eta_series est fourni directement",
            );
        };
        (dt, direct_series.clone())
    } else if let Some(ref raw_payload) = req.raw_payload {
        if raw_payload.trim().is_empty() {
            return HttpReply::bad_request("raw_payload ne doit pas être vide");
        }
        let ingest_req = IngestParseRequest {
            filename: None,
            format: req.format,
            unit: req.unit,
            payload: Some(serde_json::Value::String(raw_payload.clone())),
            path: None,
            encoding: None,
            probes_x_m: Some(req.probes_x_m.clone()),
            dt_s: req.dt_s,
        };
        let parsed = match parse_ingest_request(&ingest_req, data_dir) {
            Ok(p) => p,
            Err(IngestError::BadRequest(msg)) => return HttpReply::bad_request(msg),
            Err(IngestError::Forbidden(msg)) => return HttpReply::forbidden(msg),
            Err(IngestError::NotFound(msg)) => {
                return HttpReply::json(
                    404,
                    "Not Found",
                    &ErrorResponse {
                        error: "not_found".to_string(),
                        message: msg,
                    },
                );
            }
        };
        let dt = req.dt_s.unwrap_or(parsed.dt_s);
        let series: Vec<Vec<f64>> = parsed.probes.iter().map(|p| p.values_m.clone()).collect();
        (dt, series)
    } else {
        return HttpReply::bad_request(
            "Calibration requiert parsed, eta_series ou raw_payload",
        );
    };

    if eta_series.len() != req.probes_x_m.len() {
        return HttpReply::bad_request(format!(
            "Nombre de sondes dans probes_x_m ({}) différent des séries mesurées ({})",
            req.probes_x_m.len(),
            eta_series.len()
        ));
    }

    if let Some(rt) = runtime {
        rt.emit_calibration_progress("mansard_funke", 45.0);
    }

    let cal = match calibrer_jumeau(
        &req.probes_x_m,
        dt_s,
        &eta_series,
        req.water_depth_m,
        req.target_hs_m,
        req.target_tp_s,
        gamma,
        req.f_min_hz,
        req.f_max_hz,
    ) {
        Ok(c) => c,
        Err(err) => return HttpReply::bad_request(err),
    };

    if let Some(rt) = runtime {
        rt.emit_calibration_progress("phase_reconstruction", 80.0);
        rt.update_calibrated_kr(cal.calibrated_kr);
        rt.emit_calibration_progress("completed", 100.0);
    }

    let source = match req.case_code.as_deref() {
        Some(code) if !code.trim().is_empty() => format!(
            "lem_scene::jumeau::calibrer_jumeau (cas {code}, Mansard-Funke + reconstruction phase-résolue Phase A ±3%)"
        ),
        _ => "lem_scene::jumeau::calibrer_jumeau (Mansard-Funke + reconstruction phase-résolue Phase A ±3%)".to_string(),
    };

    HttpReply::json(
        200,
        "OK",
        &CalibrateJumeauResponse {
            time_s: cal.time_s,
            measured_eta: cal.measured_eta,
            reconstructed_eta: cal.reconstructed_eta,
            simulated_eta: cal.simulated_eta,
            residuals: CalibrationResidualsDto {
                rmse_m: cal.residuals.rmse_m,
                delta_hm0_pct: cal.residuals.delta_hm0_pct,
                delta_tp_pct: cal.residuals.delta_tp_pct,
                within_3pct: cal.residuals.within_3pct,
            },
            calibrated_kr: cal.calibrated_kr,
            mansard_funke: map_mansard_funke_dto(cal.mansard_funke),
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::Calcule,
                source,
                presentable: true,
            },
        },
    )
}

// =========================================================================
// WAVE 2B-2 — Endpoints Option A V2 (`study`, `clash`, `probes`, `copernicus`)
// =========================================================================

fn enclosure_meta_from(id: &str, enc: EnceinteBassin) -> Option<BasinEnclosureMetaDto> {
    let b = enc.to_bassin().ok()?;
    let lim = enc.limites_batteurs().ok()?;
    let amort = enc.zones_amortissement().ok()?;
    let prov = if enc.provenance() == "[L]" {
        ProvenanceMarker::Livre
    } else {
        ProvenanceMarker::NonVerifie
    };
    Some(BasinEnclosureMetaDto {
        id: id.to_string(),
        label: enc.libelle().to_string(),
        provenance: prov,
        longueur_m: b.longueur_m,
        largeur_m: b.largeur_m,
        profondeur_m: b.profondeur_m,
        scale_denominator: (1.0 / b.lambda()).round(),
        parois: WallType::from(b.parois),
        directionnel: lim.directionnel,
        obliquite_min_deg: lim.obliquite_min_deg,
        obliquite_max_deg: lim.obliquite_max_deg,
        x_utile_max_m: lim.x_utile_max_m,
        demi_largeur_utile_m: lim.demi_largeur_utile_m,
        x_absorbeur_debut_m: amort.x_absorbeur_debut_m,
        largeur_amortisseur_lateral_m: amort.largeur_amortisseur_lateral_m,
    })
}

fn build_catalog_enclosures() -> Vec<BasinEnclosureMetaDto> {
    let items = [
        ("lem_canal2d_hydra", EnceinteBassin::LemCanal2DHydra { echelle: 1.0 / 40.0 }),
        ("lem_bassin3d_26x19", EnceinteBassin::LemBassin3D26x19 { echelle: 1.0 / 60.0 }),
        ("lem_bassin3d_34x19", EnceinteBassin::LemBassin3D34x19 { echelle: 1.0 / 60.0 }),
        ("lem_n01_musoir", EnceinteBassin::LemN01Musoir),
        ("lem_n02", EnceinteBassin::LemN02),
        ("lem_canal_2d", EnceinteBassin::canal_2d_nominal()),
        (
            "custom_basin",
            EnceinteBassin::CustomBasin {
                bassin: Bassin::default(),
                obliquite_max_deg: 45.0,
                longueur_absorbeur_m: 3.5,
            },
        ),
    ];
    items
        .into_iter()
        .filter_map(|(id, enc)| enclosure_meta_from(id, enc))
        .collect()
}

fn map_role_from_scene(r: RoleSonde) -> ProbeRoleDto {
    match r {
        RoleSonde::LargeReference => ProbeRoleDto::LargeReference,
        RoleSonde::IncidentReflechi => ProbeRoleDto::IncidentReflechi,
        RoleSonde::PiedOuvrage => ProbeRoleDto::PiedOuvrage,
        RoleSonde::Oblique2D => ProbeRoleDto::Oblique2d,
        RoleSonde::Libre => ProbeRoleDto::Libre,
    }
}

fn map_role_to_scene(r: ProbeRoleDto) -> RoleSonde {
    match r {
        ProbeRoleDto::LargeReference => RoleSonde::LargeReference,
        ProbeRoleDto::IncidentReflechi => RoleSonde::IncidentReflechi,
        ProbeRoleDto::PiedOuvrage => RoleSonde::PiedOuvrage,
        ProbeRoleDto::Oblique2d => RoleSonde::Oblique2D,
        ProbeRoleDto::Libre => RoleSonde::Libre,
    }
}

fn map_type_capteur_to_dto(c: &TypeCapteur) -> ProbeTypeDto {
    match c {
        TypeCapteur::SondeResistive { id, x_m, y_m, role } => ProbeTypeDto::SondeResistive {
            id: id.clone(),
            x_m: *x_m,
            y_m: *y_m,
            role: Some(map_role_from_scene(*role)),
        },
        TypeCapteur::CapteurPressionWall { id, x_m, z_m } => ProbeTypeDto::CapteurPressionWall {
            id: id.clone(),
            x_m: *x_m,
            z_m: *z_m,
        },
        TypeCapteur::BacFranchissement {
            id,
            x_m,
            y_m,
            largeur_m,
        } => ProbeTypeDto::BacFranchissement {
            id: id.clone(),
            x_m: *x_m,
            y_m: *y_m,
            largeur_m: *largeur_m,
        },
    }
}

fn map_dto_to_type_capteur(dto: &ProbeTypeDto) -> TypeCapteur {
    match dto {
        ProbeTypeDto::SondeResistive { id, x_m, y_m, role } => TypeCapteur::SondeResistive {
            id: id.clone(),
            x_m: *x_m,
            y_m: *y_m,
            role: role.map_or(RoleSonde::Libre, map_role_to_scene),
        },
        ProbeTypeDto::CapteurPressionWall { id, x_m, z_m } => TypeCapteur::CapteurPressionWall {
            id: id.clone(),
            x_m: *x_m,
            z_m: *z_m,
        },
        ProbeTypeDto::BacFranchissement {
            id,
            x_m,
            y_m,
            largeur_m,
        } => TypeCapteur::BacFranchissement {
            id: id.clone(),
            x_m: *x_m,
            y_m: *y_m,
            largeur_m: *largeur_m,
        },
    }
}

fn map_preset_to_scene(p: SensorPlanPresetDto) -> PresetPlanCapteurs {
    match p {
        SensorPlanPresetDto::RampeCanal1d => PresetPlanCapteurs::RampeCanal1D,
        SensorPlanPresetDto::ReseauOblique2d => PresetPlanCapteurs::ReseauOblique2D,
        SensorPlanPresetDto::ProfilMusoir => PresetPlanCapteurs::ProfilMusoir,
        SensorPlanPresetDto::MixteCaisson => PresetPlanCapteurs::MixteCaisson,
    }
}

fn build_catalog_presets() -> Vec<SensorPlanPresetMetaDto> {
    let b = Bassin::default();
    let presets = [
        SensorPlanPresetDto::RampeCanal1d,
        SensorPlanPresetDto::ReseauOblique2d,
        SensorPlanPresetDto::ProfilMusoir,
        SensorPlanPresetDto::MixteCaisson,
    ];
    presets
        .into_iter()
        .filter_map(|p| {
            let plan = PlanCapteurs::preset(map_preset_to_scene(p), &b, 25.0).ok()?;
            Some(SensorPlanPresetMetaDto {
                id: p,
                label: plan.nom,
                sensors: plan.capteurs.iter().map(map_type_capteur_to_dto).collect(),
            })
        })
        .collect()
}

fn build_enclosure_from_dto(dto: &BasinEnclosureRequestDto) -> Result<EnceinteBassin, HttpReply> {
    let enc = match dto {
        BasinEnclosureRequestDto::LemN01Musoir => EnceinteBassin::LemN01Musoir,
        BasinEnclosureRequestDto::LemN02 => EnceinteBassin::LemN02,
        BasinEnclosureRequestDto::LemCanal2dHydra { echelle } => EnceinteBassin::LemCanal2DHydra {
            echelle: echelle.unwrap_or(1.0 / 40.0),
        },
        BasinEnclosureRequestDto::LemBassin3d26x19 { echelle } => EnceinteBassin::LemBassin3D26x19 {
            echelle: echelle.unwrap_or(1.0 / 60.0),
        },
        BasinEnclosureRequestDto::LemBassin3d34x19 { echelle } => EnceinteBassin::LemBassin3D34x19 {
            echelle: echelle.unwrap_or(1.0 / 60.0),
        },
        BasinEnclosureRequestDto::LemCanal2d {
            longueur_m,
            largeur_m,
            profondeur_m,
            echelle,
        } => EnceinteBassin::LemCanal2D {
            longueur_m: *longueur_m,
            largeur_m: *largeur_m,
            profondeur_m: *profondeur_m,
            echelle: *echelle,
        },
        BasinEnclosureRequestDto::CustomBasin {
            longueur_m,
            largeur_m,
            profondeur_m,
            echelle,
            parois,
            obliquite_max_deg,
            longueur_absorbeur_m,
        } => EnceinteBassin::CustomBasin {
            bassin: Bassin {
                longueur_m: *longueur_m,
                largeur_m: *largeur_m,
                profondeur_m: *profondeur_m,
                echelle: *echelle,
                parois: Parois::from(*parois),
            },
            obliquite_max_deg: *obliquite_max_deg,
            longueur_absorbeur_m: *longueur_absorbeur_m,
        },
    };
    enc.to_bassin()
        .and_then(|_| enc.limites_batteurs())
        .and_then(|_| enc.zones_amortissement())
        .map_err(|e| HttpReply::bad_request(e.to_string()))?;
    Ok(enc)
}

fn map_conditioning_dto(
    c: &lem_scene::jumeau::BilanConditionnementSondes,
) -> ProbeConditioningDto {
    ProbeConditioningDto {
        nb_sondes: c.nb_sondes,
        beta_deg: c.beta_deg,
        det_norm_min: c.det_norm_min,
        det_norm_moy: c.det_norm_moy,
        frequences_testees_hz: c.frequences_testees_hz.clone(),
        frequences_singulieres_hz: c.frequences_singulieres_hz.clone(),
        paires_quasi_singulieres: c
            .paires_quasi_singulieres
            .iter()
            .map(|&(index_i, index_j, min_sin2_kx_dx)| QuasiSingularPairDto {
                index_i,
                index_j,
                min_sin2_kx_dx,
            })
            .collect(),
        est_exploitable: c.est_exploitable,
        sans_singularite: c.sans_singularite,
    }
}

fn handle_probes_check(body: &[u8]) -> HttpReply {
    let req: ProbeCheckRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };
    if let Err(msg) = check_positive_finite("f_min_hz", req.f_min_hz)
        .and_then(|_| check_positive_finite("f_max_hz", req.f_max_hz))
        .and_then(|_| check_opt_finite("water_depth_m", req.water_depth_m))
        .and_then(|_| check_opt_finite("x_ouvrage_m", req.x_ouvrage_m))
    {
        return HttpReply::bad_request(msg);
    }
    if !req.beta_deg.is_finite() || req.beta_deg.abs() >= 90.0 {
        return HttpReply::bad_request(format!(
            "beta_deg doit être fini et vérifier |beta_deg| < 90° (reçu {})",
            req.beta_deg
        ));
    }

    let enc = match req.enclosure {
        Some(ref e_dto) => match build_enclosure_from_dto(e_dto) {
            Ok(e) => {
                if let Err(err) = e.verifier_angle_attaque(req.beta_deg) {
                    return HttpReply::bad_request(err.to_string());
                }
                Some(e)
            }
            Err(reply) => return reply,
        },
        None => None,
    };

    let depth_m = match req.water_depth_m {
        Some(d) => match check_positive_finite("water_depth_m", d) {
            Ok(v) => v,
            Err(msg) => return HttpReply::bad_request(msg),
        },
        None => match enc.and_then(|e| e.to_bassin().ok()) {
            Some(b) => b.profondeur_modele(),
            None => {
                return HttpReply::bad_request(
                    "water_depth_m ou enclosure requis pour vérifier le conditionnement k·Δx",
                );
            }
        },
    };

    let plan = if let Some(ref probes) = req.probes {
        let capteurs: Vec<TypeCapteur> = probes.iter().map(map_dto_to_type_capteur).collect();
        match PlanCapteurs::nouveau("Plan utilisateur", capteurs) {
            Ok(p) => p,
            Err(err) => return HttpReply::bad_request(err.to_string()),
        }
    } else if let Some(preset) = req.preset {
        let Some(e) = enc else {
            return HttpReply::bad_request(
                "enclosure requise lorsqu'un preset de capteurs est demandé sans liste probes",
            );
        };
        let b = match e.to_bassin() {
            Ok(b) => b,
            Err(err) => return HttpReply::bad_request(err.to_string()),
        };
        let x_ouv = req.x_ouvrage_m.unwrap_or(0.72 * b.longueur_m);
        match PlanCapteurs::preset(map_preset_to_scene(preset), &b, x_ouv) {
            Ok(p) => p,
            Err(err) => return HttpReply::bad_request(err.to_string()),
        }
    } else {
        return HttpReply::bad_request("probes ou preset requis");
    };

    let n_freq = req.n_freq.unwrap_or(32).max(1);
    let cond = match verifier_conditionnement_sondes(
        &plan,
        depth_m,
        req.f_min_hz,
        req.f_max_hz,
        req.beta_deg,
        n_freq,
    ) {
        Ok(c) => c,
        Err(err) => return HttpReply::bad_request(err.to_string()),
    };

    let mut hors_veine_utile = Vec::new();
    if let Some(e) = enc {
        for (id, x_m, y_m, _) in plan.sondes_resistives() {
            match e.contient_point_utile(x_m, y_m) {
                Ok(true) => {}
                Ok(false) => hors_veine_utile.push(ProbeOutOfBoundsDto {
                    id: id.to_string(),
                    x_m,
                    y_m,
                }),
                Err(err) => return HttpReply::bad_request(err.to_string()),
            }
        }
    }

    let sensors: Vec<ProbeTypeDto> = plan.capteurs.iter().map(map_type_capteur_to_dto).collect();
    let enclosure_provenance = enc.map(|e| {
        if e.provenance() == "[L]" {
            ProvenanceMarker::Livre
        } else {
            ProvenanceMarker::NonVerifie
        }
    });
    let limites_batteurs = enc.and_then(|e| e.limites_batteurs().ok()).map(|l| {
        LimitesBatteursDto {
            x_batteur_m: l.x_batteur_m,
            obliquite_min_deg: l.obliquite_min_deg,
            obliquite_max_deg: l.obliquite_max_deg,
            x_utile_max_m: l.x_utile_max_m,
            demi_largeur_utile_m: l.demi_largeur_utile_m,
            directionnel: l.directionnel,
        }
    });
    let zones_amortissement = enc.and_then(|e| e.zones_amortissement().ok()).map(|z| {
        ZonesAmortissementDto {
            x_absorbeur_debut_m: z.x_absorbeur_debut_m,
            longueur_absorbeur_m: z.longueur_absorbeur_m,
            largeur_amortisseur_lateral_m: z.largeur_amortisseur_lateral_m,
            kr_nominal_absorbeur: z.kr_nominal_absorbeur,
        }
    });

    HttpReply::json(
        200,
        "OK",
        &ProbeCheckResponse {
            conditioning: map_conditioning_dto(&cond),
            hors_veine_utile,
            sensors,
            enclosure_provenance,
            limites_batteurs,
            zones_amortissement,
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::Calcule,
                source: "lem_scene::jumeau::verifier_conditionnement_sondes (Zelt & Skjelbreia 1992, det(M)/N²)".to_string(),
                presentable: true,
            },
        },
    )
}

fn handle_separate_v2(body: &[u8]) -> HttpReply {
    let req: SeparateV2Request = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };
    if let Err(msg) = check_positive_finite("dt_s", req.dt_s)
        .and_then(|_| check_positive_finite("water_depth_m", req.water_depth_m))
        .and_then(|_| check_opt_finite("f_min_hz", req.f_min_hz))
        .and_then(|_| check_opt_finite("f_max_hz", req.f_max_hz))
        .and_then(|_| check_opt_finite("x_ouvrage_m", req.x_ouvrage_m))
    {
        return HttpReply::bad_request(msg);
    }
    if !req.beta_deg.is_finite() || req.beta_deg.abs() >= 90.0 {
        return HttpReply::bad_request(format!(
            "beta_deg doit être fini et |beta_deg| < 90° (reçu {})",
            req.beta_deg
        ));
    }

    let enc = match req.enclosure {
        Some(ref e_dto) => match build_enclosure_from_dto(e_dto) {
            Ok(e) => {
                if let Err(err) = e.verifier_angle_attaque(req.beta_deg) {
                    return HttpReply::bad_request(err.to_string());
                }
                Some(e)
            }
            Err(reply) => return reply,
        },
        None => None,
    };

    let plan = if let Some(ref probes) = req.probes {
        let capteurs: Vec<TypeCapteur> = probes.iter().map(map_dto_to_type_capteur).collect();
        match PlanCapteurs::nouveau("Plan séparation V2", capteurs) {
            Ok(p) => p,
            Err(err) => return HttpReply::bad_request(err.to_string()),
        }
    } else if let Some(ref xs) = req.probes_x_m {
        if let Some(ref ys) = req.probes_y_m {
            if ys.len() != xs.len() {
                return HttpReply::bad_request(format!(
                    "probes_x_m ({}) et probes_y_m ({}) doivent avoir la même longueur",
                    xs.len(),
                    ys.len()
                ));
            }
            let capteurs = xs
                .iter()
                .zip(ys.iter())
                .enumerate()
                .map(|(i, (&x_m, &y_m))| TypeCapteur::SondeResistive {
                    id: format!("S{}", i + 1),
                    x_m,
                    y_m,
                    role: RoleSonde::Oblique2D,
                })
                .collect();
            match PlanCapteurs::nouveau("Réseau 2D", capteurs) {
                Ok(p) => p,
                Err(err) => return HttpReply::bad_request(err.to_string()),
            }
        } else {
            match PlanCapteurs::depuis_sondes_1d("Rampe 1D", xs) {
                Ok(p) => p,
                Err(err) => return HttpReply::bad_request(err.to_string()),
            }
        }
    } else if let Some(preset) = req.preset {
        let Some(e) = enc else {
            return HttpReply::bad_request(
                "enclosure requise avec preset sur /api/jumeau/separate",
            );
        };
        let b = match e.to_bassin() {
            Ok(b) => b,
            Err(err) => return HttpReply::bad_request(err.to_string()),
        };
        let x_ouv = req.x_ouvrage_m.unwrap_or(0.72 * b.longueur_m);
        match PlanCapteurs::preset(map_preset_to_scene(preset), &b, x_ouv) {
            Ok(p) => p,
            Err(err) => return HttpReply::bad_request(err.to_string()),
        }
    } else {
        return HttpReply::bad_request("probes, probes_x_m ou preset requis");
    };

    let nb_sondes = plan.nb_sondes_resistives();
    if req.eta_series.len() != nb_sondes || nb_sondes < 3 {
        return HttpReply::bad_request(format!(
            "séparation requiert N >= 3 sondes résistives ({nb_sondes}) et autant de séries ({})",
            req.eta_series.len()
        ));
    }
    let n_samp = req.eta_series[0].len();
    if n_samp < 16 {
        return HttpReply::bad_request("au moins 16 échantillons requis dans eta_series");
    }
    let nyquist = 0.5 / req.dt_s;
    let f_min = req.f_min_hz.unwrap_or(0.05).max(1.0 / ((n_samp as f64) * req.dt_s));
    let f_max = req
        .f_max_hz
        .unwrap_or((nyquist * 0.9).min(5.0))
        .min(nyquist * 0.999);

    let cond = match verifier_conditionnement_sondes(
        &plan,
        req.water_depth_m,
        f_min,
        f_max,
        req.beta_deg,
        16,
    ) {
        Ok(c) => c,
        Err(err) => return HttpReply::bad_request(err.to_string()),
    };

    match separer_spectre_plan_capteurs(
        &plan,
        req.dt_s,
        &req.eta_series,
        req.water_depth_m,
        req.beta_deg,
        req.f_min_hz,
        req.f_max_hz,
    ) {
        Ok(sep) => HttpReply::json(
            200,
            "OK",
            &SeparateV2Response {
                freqs_hz: sep.freqs_hz,
                s_inc: sep.s_inc,
                s_ref: sep.s_ref,
                kr_f: sep.kr_f,
                kr_global: sep.kr_global,
                singular_masked_bins: sep.singular_masked_bins,
                hm0_inc_m: sep.hm0_inc_m,
                hm0_ref_m: sep.hm0_ref_m,
                nb_sondes,
                beta_deg: req.beta_deg,
                conditioning: map_conditioning_dto(&cond),
                provenance: ProvenanceRef {
                    niveau: ProvenanceMarker::Calcule,
                    source: "lem_scene::jumeau::separer_spectre_plan_capteurs (Zelt & Skjelbreia 1992 2D oblique)"
                        .to_string(),
                    presentable: true,
                },
            },
        ),
        Err(err) => HttpReply::bad_request(err.to_string()),
    }
}

fn handle_datasets_copernicus(data_dir: &Path) -> HttpReply {
    match charger_copernicus_v2(data_dir) {
        Ok(resp) => HttpReply::json(200, "OK", &resp),
        Err(msg) => HttpReply::json(
            500,
            "Internal Server Error",
            &ErrorResponse {
                error: "copernicus_v2_load_error".to_string(),
                message: msg,
            },
        ),
    }
}

fn evaluate_clash_request(
    req: &ClashAnaloguesRequest,
    data_dir: &Path,
) -> Result<ClashAnaloguesResponse, HttpReply> {
    let corpus = charger_clash_corpus(data_dir).map_err(|msg| {
        HttpReply::json(
            500,
            "Internal Server Error",
            &ErrorResponse {
                error: "clash_corpus_load_error".to_string(),
                message: msg,
            },
        )
    })?;

    let k = req.k.unwrap_or(10);
    let kernel_dto = req.kernel.unwrap_or(ClashKernelModeDto::Gaussien);
    let pool_dto = req.pool.unwrap_or(ClashPoolModeDto::WfFiableSeulement);

    let kernel = match kernel_dto {
        ClashKernelModeDto::Gaussien => ModeNoyauClash::Gaussien,
        ClashKernelModeDto::InverseCarre => ModeNoyauClash::InverseCarre,
        ClashKernelModeDto::Uniforme => ModeNoyauClash::Uniforme,
    };
    let pool = match pool_dto {
        ClashPoolModeDto::WfFiableSeulement => PoolAnaloguesClash::WfFiableSeulement,
        ClashPoolModeDto::ToutCorpus => PoolAnaloguesClash::ToutCorpus,
    };

    let query = RequeteClash {
        hm0_toe_m: req.hm0_toe_m,
        tm_m1_0_toe_s: req.tm_m1_0_toe_s,
        beta_deg: req.beta_deg,
        h_m: req.h_m,
        ht_m: req.ht_m,
        bt_m: req.bt_m,
        hb_m: req.hb_m,
        b_berm_m: req.b_berm_m,
        rc_m: req.rc_m,
        ac_m: req.ac_m,
        gc_m: req.gc_m,
        cotad: req.cotad,
        cotaincl: req.cotaincl,
        gf: req.gf,
        exclude_reference_id: req.exclude_reference_id,
    };

    let res = rechercher_analogues_clash(&corpus.records, &query, k, kernel, pool)
        .map_err(|e| HttpReply::bad_request(e.to_string()))?;

    let envelope = match res.envelope {
        EnvelopeStatus::InDomain => ClashEnvelopeStatusDto::InDomain,
        EnvelopeStatus::Marginal => ClashEnvelopeStatusDto::Marginal,
        EnvelopeStatus::Extrapolated => ClashEnvelopeStatusDto::Extrapolated,
        EnvelopeStatus::OutOfDomain => ClashEnvelopeStatusDto::OutOfDomain,
    };

    Ok(ClashAnaloguesResponse {
        corpus_rows: corpus.n_rows,
        wf_pool_rows: corpus.n_wf_pool,
        k,
        kernel: kernel_dto,
        pool: pool_dto,
        envelope,
        est_presentable: res.est_presentable,
        q_median_m3_s_m: res.q_median_m3_s_m,
        quantiles_q_m3_s_m: res.quantiles_q_m3_s_m,
        quantiles_log10_q_star: res.quantiles_log10_q_star,
        d_min: res.d_min,
        d_mean: res.d_mean,
        bandwidth: res.bandwidth,
        analogues: res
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
            niveau: ProvenanceMarker::from_niveau(res.provenance.niveau),
            source: res.provenance.source.to_string(),
            presentable: res.provenance.est_presentable(),
        },
        diagnostic: res.diagnostic.to_string(),
    })
}

fn handle_clash_analogues(body: &[u8], data_dir: &Path) -> HttpReply {
    let req: ClashAnaloguesRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };
    match evaluate_clash_request(&req, data_dir) {
        Ok(resp) => HttpReply::json(200, "OK", &resp),
        Err(reply) => reply,
    }
}

fn map_armor_block(dto: ArmorBlockTypeDto) -> TypeBlocBeton {
    match dto {
        ArmorBlockTypeDto::Antifer => TypeBlocBeton::Antifer,
        ArmorBlockTypeDto::CubeDeuxCouches => TypeBlocBeton::CubeDeuxCouches,
        ArmorBlockTypeDto::Tetrapode => TypeBlocBeton::Tetrapode,
        ArmorBlockTypeDto::Dolos => TypeBlocBeton::Dolos,
        ArmorBlockTypeDto::Accropode => TypeBlocBeton::Accropode,
        ArmorBlockTypeDto::CubeUneCouche => TypeBlocBeton::CubeUneCouche,
        ArmorBlockTypeDto::CoreLocOuXbloc => TypeBlocBeton::CoreLocOuXbloc,
    }
}

fn map_concrete_zone(dto: ConcreteZoneDto) -> ZoneStabiliteBloc {
    match dto {
        ConcreteZoneDto::TroncDeferlant => ZoneStabiliteBloc::TroncDeferlant,
        ConcreteZoneDto::TroncNonDeferlant => ZoneStabiliteBloc::TroncNonDeferlant,
        ConcreteZoneDto::MusoirDeferlant => ZoneStabiliteBloc::MusoirDeferlant,
        ConcreteZoneDto::MusoirNonDeferlant => ZoneStabiliteBloc::MusoirNonDeferlant,
    }
}

fn map_concrete_revetement(dto: ConcreteEurotopRevetementDto) -> TypeRevetementBeton {
    match dto {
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

fn map_pile_shape(dto: PileShapeDto) -> FormePieu {
    match dto {
        PileShapeDto::Circulaire => FormePieu::Circulaire,
        PileShapeDto::Carre90 => FormePieu::Carre90,
        PileShapeDto::Carre45 => FormePieu::Carre45,
    }
}

fn map_weir_shape(dto: WeirCrestShapeDto) -> FormeCrete {
    match dto {
        WeirCrestShapeDto::CreteEpaisseArrondie => FormeCrete::CreteEpaisseArrondie,
        WeirCrestShapeDto::CreteEpaisseArrondieParementIncline => {
            FormeCrete::CreteEpaisseArrondieParementIncline
        }
        WeirCrestShapeDto::CreteEpaisseAreteVive => FormeCrete::CreteEpaisseArêteVive,
        WeirCrestShapeDto::EvacuateurTerre => FormeCrete::EvacuateurTerre,
        WeirCrestShapeDto::OgeeChargeDeProjet => FormeCrete::OgeeChargeDeProjet,
    }
}

fn map_structure_v2<'a>(dto: &'a StudyStructureDto) -> Result<StructureV2<'a>, HttpReply> {
    match dto {
        StudyStructureDto::TalusEnrochement {
            nom,
            cot_alpha,
            dn50_m,
            delta,
            permeabilite,
            n_vagues,
            sd_admissible,
            rc_m,
            revetement,
        } => {
            let rev = match revetement.as_deref() {
                Some(raw) => Some(parse_revetement(raw).map_err(HttpReply::bad_request)?),
                None => None,
            };
            Ok(StructureV2::TalusEnrochement {
                nom: nom.as_str(),
                cot_alpha: *cot_alpha,
                dn50_m: *dn50_m,
                delta: *delta,
                permeabilite: *permeabilite,
                n_vagues: *n_vagues,
                sd_admissible: *sd_admissible,
                rc_m: *rc_m,
                revetement: rev,
            })
        }
        StudyStructureDto::TalusBlocsBeton {
            nom,
            cot_alpha,
            dn_m,
            rho_beton,
            bloc,
            zone,
            nod_admissible,
            n_vagues,
            rc_m,
            revetement_eurotop,
        } => Ok(StructureV2::TalusBlocsBeton {
            nom: nom.as_str(),
            cot_alpha: *cot_alpha,
            dn_m: *dn_m,
            rho_beton: *rho_beton,
            bloc: map_armor_block(*bloc),
            zone: map_concrete_zone(*zone),
            nod_admissible: *nod_admissible,
            n_vagues: *n_vagues,
            rc_m: *rc_m,
            revetement_eurotop: map_concrete_revetement(*revetement_eurotop),
        }),
        StudyStructureDto::CaissonComposite {
            nom,
            d_berme_m,
            h_prime_m,
            h_c_m,
            largeur_b_m,
            largeur_berme_bm_m,
            w_eff_kn_par_m,
            mu_frottement,
            regle_moins_15_deg,
            rho_roche_berme,
            reflexion_clapotis,
            d50_sediment_m,
        } => Ok(StructureV2::CaissonComposite {
            nom: nom.as_str(),
            d_berme_m: *d_berme_m,
            h_prime_m: *h_prime_m,
            h_c_m: *h_c_m,
            largeur_b_m: *largeur_b_m,
            largeur_berme_bm_m: *largeur_berme_bm_m,
            w_eff_kn_par_m: *w_eff_kn_par_m,
            mu_frottement: *mu_frottement,
            regle_moins_15_deg: *regle_moins_15_deg,
            rho_roche_berme: *rho_roche_berme,
            reflexion_clapotis: *reflexion_clapotis,
            d50_sediment_m: *d50_sediment_m,
        }),
        StudyStructureDto::Pieu {
            nom,
            forme,
            diametre_m,
            rugosite_m,
            z_evaluation_m,
        } => Ok(StructureV2::Pieu {
            nom: nom.as_str(),
            forme: map_pile_shape(*forme),
            diametre_m: *diametre_m,
            rugosite_m: *rugosite_m,
            z_evaluation_m: *z_evaluation_m,
        }),
        StudyStructureDto::ConduiteSousMarine {
            nom,
            diametre_m,
            enfouissement_initial_m,
            d50_sediment_m,
        } => Ok(StructureV2::ConduiteSousMarine {
            nom: nom.as_str(),
            diametre_m: *diametre_m,
            enfouissement_initial_m: *enfouissement_initial_m,
            d50_sediment_m: *d50_sediment_m,
        }),
        StudyStructureDto::BarrageDeversoir {
            nom,
            largeur_m,
            hauteur_crete_p_m,
            charge_h0_m,
            forme,
            coeff_c_impose,
        } => Ok(StructureV2::BarrageDeversoir {
            nom: nom.as_str(),
            largeur_m: *largeur_m,
            hauteur_crete_p_m: *hauteur_crete_p_m,
            charge_h0_m: *charge_h0_m,
            forme: map_weir_shape(*forme),
            coeff_c_impose: *coeff_c_impose,
        }),
        StudyStructureDto::SabletteFond {
            nom,
            d50_sediment_m,
            rho_sediment,
            reflexion_r,
        } => Ok(StructureV2::SabletteFond {
            nom: nom.as_str(),
            d50_sediment_m: *d50_sediment_m,
            rho_sediment: *rho_sediment,
            reflexion_r: *reflexion_r,
        }),
        StudyStructureDto::PortAgitation { nom } => Ok(StructureV2::PortAgitation { nom: nom.as_str() }),
        StudyStructureDto::NavireTenue6Dof { nom } => {
            Ok(StructureV2::NavireTenue6Dof { nom: nom.as_str() })
        }
    }
}

fn validate_sea_state_v2(m: &SeaStateV2Dto) -> Result<(), HttpReply> {
    check_opt_finite("hm0_m", m.hm0_m)
        .and_then(|_| check_opt_finite("tp_s", m.tp_s))
        .and_then(|_| check_opt_finite("tm_minus_1_0_s", m.tm_minus_1_0_s))
        .and_then(|_| check_opt_finite("tm_s", m.tm_s))
        .and_then(|_| check_opt_finite("beta_deg", m.beta_deg))
        .and_then(|_| check_opt_finite("profondeur_toe_m", m.profondeur_toe_m))
        .map_err(HttpReply::bad_request)?;
    if let Some([a, b]) = m.hm0_ic95
        && (!a.is_finite() || !b.is_finite())
    {
        return Err(HttpReply::bad_request("hm0_ic95 doit être fini"));
    }
    if let Some(ref bathy) = m.bathymetrie_transfert {
        if !bathy.d_large_m.is_finite() || !bathy.d_toe_m.is_finite() {
            return Err(HttpReply::bad_request("bathymétrie d_large_m/d_toe_m doivent être finis"));
        }
        check_opt_finite("pente_avant_plage_tan", bathy.pente_avant_plage_tan)
            .and_then(|_| check_opt_finite("k_d", bathy.k_d))
            .map_err(HttpReply::bad_request)?;
    }
    Ok(())
}

fn execute_study_v2(
    req: &StudyEvaluateRequest,
    data_dir: &Path,
    export_meta: Option<(&str, &str)>,
) -> Result<(StudyEvaluateResponse, Option<lem_domain::export::DossierEtudeV2>), HttpReply> {
    if req.id.trim().is_empty() || req.titre.trim().is_empty() {
        return Err(HttpReply::bad_request("id et titre d'étude doivent être non vides"));
    }
    validate_sea_state_v2(&req.etat_mer)?;
    check_opt_finite("q_admissible_l_s_m", req.q_admissible_l_s_m)
        .and_then(|_| check_opt_finite("sf_caisson_min", req.sf_caisson_min))
        .and_then(|_| check_opt_finite("duree_affouillement_s", req.duree_affouillement_s))
        .map_err(HttpReply::bad_request)?;

    let clash_resp = if let Some(ref cq) = req.clash_query {
        Some(evaluate_clash_request(cq, data_dir)?)
    } else if req.include_clash_analogues == Some(true) {
        return Err(HttpReply::bad_request(
            "clash_query requis lorsque include_clash_analogues == true (aucune géométrie CLASH fabriquée)",
        ));
    } else {
        None
    };

    // Si clash_query présente des analogues, reconstruire le `ResultatAnaloguesClash` exact pour `export` uniquement quand export demandé
    let clash_domain_res = if export_meta.is_some()
        && let Some(ref cq) = req.clash_query
    {
        let corpus = charger_clash_corpus(data_dir).map_err(|msg| {
            HttpReply::json(
                500,
                "Internal Server Error",
                &ErrorResponse {
                    error: "clash_corpus_load_error".to_string(),
                    message: msg,
                },
            )
        })?;
        let k = cq.k.unwrap_or(10);
        let kernel = match cq.kernel.unwrap_or(ClashKernelModeDto::Gaussien) {
            ClashKernelModeDto::Gaussien => ModeNoyauClash::Gaussien,
            ClashKernelModeDto::InverseCarre => ModeNoyauClash::InverseCarre,
            ClashKernelModeDto::Uniforme => ModeNoyauClash::Uniforme,
        };
        let pool = match cq.pool.unwrap_or(ClashPoolModeDto::WfFiableSeulement) {
            ClashPoolModeDto::WfFiableSeulement => PoolAnaloguesClash::WfFiableSeulement,
            ClashPoolModeDto::ToutCorpus => PoolAnaloguesClash::ToutCorpus,
        };
        let query = RequeteClash {
            hm0_toe_m: cq.hm0_toe_m,
            tm_m1_0_toe_s: cq.tm_m1_0_toe_s,
            beta_deg: cq.beta_deg,
            h_m: cq.h_m,
            ht_m: cq.ht_m,
            bt_m: cq.bt_m,
            hb_m: cq.hb_m,
            b_berm_m: cq.b_berm_m,
            rc_m: cq.rc_m,
            ac_m: cq.ac_m,
            gc_m: cq.gc_m,
            cotad: cq.cotad,
            cotaincl: cq.cotaincl,
            gf: cq.gf,
            exclude_reference_id: cq.exclude_reference_id,
        };
        Some(
            rechercher_analogues_clash(&corpus.records, &query, k, kernel, pool)
                .map_err(|e| HttpReply::bad_request(e.to_string()))?,
        )
    } else {
        None
    };

    let structure = map_structure_v2(&req.structure)?;
    let surete = match req.niveau_surete {
        Some(SafetyLevel::Moyenne) => NiveauSurete::Moyenne,
        Some(SafetyLevel::Design) | None => NiveauSurete::Design,
    };

    // Conversion explicite degrés -> radians uniquement à la frontière DTO (AG-01)
    let beta_rad = req.etat_mer.beta_deg.map(f64::to_radians);
    let bathy_dom = req
        .etat_mer
        .bathymetrie_transfert
        .map(|b| BathymetrieLargePied {
            d_large_m: b.d_large_m,
            d_toe_m: b.d_toe_m,
            pente_avant_plage_tan: b.pente_avant_plage_tan,
            k_d: b.k_d,
        });

    let etat_mer = EtatMerV2 {
        hm0_m: req.etat_mer.hm0_m,
        tp_s: req.etat_mer.tp_s,
        tm_minus_1_0_s: req.etat_mer.tm_minus_1_0_s,
        tm_s: req.etat_mer.tm_s,
        beta_rad,
        profondeur_toe_m: req.etat_mer.profondeur_toe_m,
        hm0_ic95: req.etat_mer.hm0_ic95.map(|[a, b]| (a, b)),
        est_au_large: req.etat_mer.est_au_large,
        bathymetrie_transfert: bathy_dom,
        provenance_houle: req.etat_mer.provenance_houle.to_niveau(),
        source_houle: "API V2 /api/study/evaluate",
    };

    let cas = CasEtudeV2 {
        id: req.id.as_str(),
        titre: req.titre.as_str(),
        structure,
        etat_mer,
        q_admissible_l_s_m: req.q_admissible_l_s_m,
        sf_caisson_min: req.sf_caisson_min,
        duree_affouillement_s: req.duree_affouillement_s,
        surete,
    };

    let rep = evaluer_cas_etude_v2(&cas).map_err(|imp| HttpReply::bad_request(imp.to_string()))?;

    let dossier_opt = export_meta.map(|(titre_exp, horo)| {
        construire_dossier_etude_v2(titre_exp, &cas, &rep, clash_domain_res.as_ref(), horo)
    });

    let (capacite_status, modules) = match rep.capacite {
        CapaciteDomaineV2::Calculable { modules } => (
            "calculable".to_string(),
            modules.iter().map(|s| (*s).to_string()).collect(),
        ),
        CapaciteDomaineV2::EstimationNonDisponible { .. } => {
            ("estimation_non_disponible".to_string(), Vec::new())
        }
    };

    let verdict_str = rep.verdict.libelle().to_string();
    let surverse = rep
        .surverse_q_l_s_m
        .as_ref()
        .map(|r| resultat_to_dto(r, verdict_str.clone()));
    let grandeur_principale = rep
        .grandeur_principale
        .as_ref()
        .map(|r| resultat_to_dto(r, verdict_str.clone()));

    let mut entrees_non_verifiees: Vec<String> = rep
        .entrees_non_verifiees
        .iter()
        .map(|s| (*s).to_string())
        .collect();
    if let Some(ref c) = clash_resp
        && !c.est_presentable
    {
        entrees_non_verifiees.push(format!("CLASH {:?} [NV]", c.envelope));
    }

    let est_presentable = rep.est_presentable && clash_resp.as_ref().is_none_or(|c| c.est_presentable);

    let plage = rep
        .grandeur_principale
        .as_ref()
        .or(rep.surverse_q_l_s_m.as_ref())
        .map(|r| {
            let p = r.plage();
            PlageDto {
                min: p.min,
                max: p.max,
                niveau_confiance: p.niveau,
            }
        });

    let mut biais = Vec::new();
    let mut provenances = Vec::new();
    let mut manques = rep.manques.clone();

    if let Some(ref src) = req.etat_mer.source_houle
        && !src.trim().is_empty()
    {
        provenances.push(ProvenanceRef {
            niveau: req.etat_mer.provenance_houle,
            source: src.clone(),
            presentable: req.etat_mer.provenance_houle != ProvenanceMarker::NonVerifie,
        });
    }
    if rep.transfert_pied.is_some() {
        provenances.push(ProvenanceRef {
            niveau: ProvenanceMarker::Livre,
            source: "propagation::transferer_large_vers_pied (Snell + Shuto + Goda 2010 cs=11 + Battjes-Janssen)"
                .to_string(),
            presentable: true,
        });
    }
    if let Some(ref r) = surverse {
        biais.extend(r.biais.clone());
        manques.extend(r.manques.clone());
        provenances.push(r.provenance.clone());
    }
    if let Some(ref r) = grandeur_principale {
        for b in &r.biais {
            if !biais.contains(b) {
                biais.push(b.clone());
            }
        }
        manques.extend(r.manques.clone());
        provenances.push(r.provenance.clone());
    }
    if let Some(ref c) = clash_resp {
        provenances.push(c.provenance.clone());
    }
    if let Some(msg) = rep.message_indisponibilite {
        provenances.push(ProvenanceRef {
            niveau: ProvenanceMarker::NonVerifie,
            source: msg.to_string(),
            presentable: false,
        });
    }

    let propagation = rep.transfert_pied.map(|t| PropagationPiedDto {
        l_0_m: t.l_0,
        l_toe_m: t.l_toe,
        beta_toe_deg: t.beta_toe_deg,
        k_r: t.k_r,
        k_s_lin_large: t.k_s_lin_large,
        k_s_lin_toe: t.k_s_lin_toe,
        k_s_shuto: t.k_s_shuto,
        h_0_m: t.h_0,
        h_0_prime_m: t.h_0_prime,
        h_1_3_toe_m: t.h_1_3_toe,
        h_max_toe_m: t.h_max_toe,
        h_b_goda_2010_m: t.h_b_goda_2010,
        t_m_minus_1_0_s: t.t_m_minus_1_0,
        q_b: t.q_b,
    });

    let dean = rep.diagnostic_dean.map(|d| DeanDiagnosticDto {
        ursell: d.ursell,
        l_lin_m: d.l_lin,
        ratio_l_d: d.ratio_l_d,
        seuil_fenton_mckee: d.seuil_fenton_mckee,
        avis_non_lineaire: d.avis_non_lineaire,
        bascule_non_lineaire_obligatoire: d.bascule_non_lineaire_obligatoire,
        theorie_recommandee: format!("{:?}", d.theorie_recommandee),
    });

    let caisson = rep.indicateurs_caisson.map(|c| IndicateursCaissonV2Dto {
        p1_kpa: c.p1_kpa,
        alpha_2: c.alpha_2,
        alpha_i: c.alpha_i,
        p_total_kn_par_m: c.p_total_kn_par_m,
        u_total_kn_par_m: c.u_total_kn_par_m,
        sf_glissement: c.sf_glissement,
        sf_renversement: c.sf_renversement,
        berme_ns: c.berme_ns,
        berme_dn50_m: c.berme_dn50_m,
        berme_m50_t: c.berme_m50_t,
        gamma_beta_vertical: c.gamma_beta_vertical,
        clapotis_shields_pied_ratio: c.clapotis_shields_pied_ratio,
        clapotis_shields_noeud_ratio: c.clapotis_shields_noeud_ratio,
    });

    let affouillement = rep.affouillement.map(|a| IndicateursAffouillementV2Dto {
        kc: a.kc,
        s_m_m: a.s_m_m,
        ratio_shields: a.ratio_shields,
        echelle_temps_s: a.echelle_temps_s,
        en_mouvement: a.en_mouvement,
    });

    let eval_resp = StudyEvaluateResponse {
        id: req.id.clone(),
        titre: req.titre.clone(),
        domaine: format!("{:?}", rep.domaine),
        capacite_status,
        modules,
        est_presentable,
        verdict: verdict_str,
        plage,
        biais,
        manques,
        entrees_non_verifiees,
        provenances,
        message_indisponibilite: rep.message_indisponibilite.map(str::to_string),
        surverse,
        grandeur_principale,
        propagation,
        dean,
        caisson,
        affouillement,
        clash: clash_resp,
    };

    Ok((eval_resp, dossier_opt))
}

fn handle_study_evaluate(body: &[u8], data_dir: &Path) -> HttpReply {
    let req: StudyEvaluateRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };
    match execute_study_v2(&req, data_dir, None) {
        Ok((resp, _)) => HttpReply::json(200, "OK", &resp),
        Err(reply) => reply,
    }
}

fn handle_study_export(body: &[u8], data_dir: &Path) -> HttpReply {
    let req: StudyExportRequest = match serde_json::from_slice(body) {
        Ok(r) => r,
        Err(err) => return HttpReply::bad_request(format!("JSON invalide : {err}")),
    };
    if req.titre.trim().is_empty() || req.horodatage.trim().is_empty() {
        return HttpReply::bad_request("titre et horodatage requis pour /api/study/export");
    }

    let (eval_resp, dossier_opt) = match execute_study_v2(
        &req.evaluation,
        data_dir,
        Some((req.titre.as_str(), req.horodatage.as_str())),
    ) {
        Ok(pair) => pair,
        Err(reply) => return reply,
    };
    let dossier = dossier_opt.expect("dossier construit lorsque export_meta est Some");
    let allow_draft = req.allow_non_verifie_draft.unwrap_or(false);

    if dossier.bloque_par_r04 && !allow_draft {
        return HttpReply::json(
            403,
            "Forbidden",
            &StudyExportBlockedResponse {
                error: "r04_blocked".to_string(),
                message: dossier
                    .raison_blocage_r04
                    .unwrap_or_else(|| "Export bloqué par verrou dur R-04 [NV]".to_string()),
                bloque_par_r04: true,
                est_presentable: false,
                entrees_non_verifiees: dossier.entrees_non_verifiees,
                manques: dossier.manques,
            },
        );
    }

    let fmt = req.format.unwrap_or(ExportFormatDto::Txt);
    let est_brouillon_nv = dossier.bloque_par_r04;
    let indicateurs: BTreeMap<String, String> = dossier.indicateurs.into_iter().collect();

    let (nom_fichier, contenu_texte) = match fmt {
        ExportFormatDto::Txt => {
            let txt = if est_brouillon_nv {
                format!(
                    "⚠️ BROUILLON NON CERTIFIÉ [NV] — INTERDIT À L'USAGE OPPOSABLE (VERROU R-04 LEVÉ POUR RELECTURE)\n\n{}",
                    dossier.texte_lisible
                )
            } else {
                dossier.texte_lisible
            };
            (dossier.nom_fichier, txt)
        }
        ExportFormatDto::Json => {
            let nom = dossier
                .nom_fichier
                .strip_suffix(".txt")
                .map(|b| format!("{b}.json"))
                .unwrap_or_else(|| format!("{}.json", dossier.nom_fichier));
            let payload = serde_json::json!({
                "watermark": if est_brouillon_nv {
                    Some("BROUILLON NON CERTIFIE [NV] - INTERDIT A L'USAGE OPPOSABLE")
                } else {
                    None
                },
                "bloque_par_r04": dossier.bloque_par_r04,
                "est_presentable": dossier.est_presentable,
                "indicateurs": indicateurs,
                "evaluation": eval_resp,
            });
            let txt = serde_json::to_string_pretty(&payload).unwrap_or_default();
            (nom, txt)
        }
    };

    HttpReply::json(
        200,
        "OK",
        &StudyExportResponse {
            nom_fichier,
            statut_domaine: dossier.statut_domaine,
            est_presentable: dossier.est_presentable,
            bloque_par_r04: dossier.bloque_par_r04,
            est_brouillon_nv,
            raison_blocage_r04: dossier.raison_blocage_r04,
            entrees_non_verifiees: dossier.entrees_non_verifiees,
            manques: dossier.manques,
            verdict_global: dossier.verdict_global.to_string(),
            format: fmt,
            contenu_texte,
            indicateurs,
            evaluation: eval_resp,
        },
    )
}
