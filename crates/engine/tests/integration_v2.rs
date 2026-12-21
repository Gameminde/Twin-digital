use std::path::PathBuf;

use lem_engine::dto::{
    CatalogResponse, ClashAnaloguesResponse, ClashEnvelopeStatusDto, CopernicusDatasetsV2Response,
    ProbeCheckResponse, ProvenanceMarker, SeparateV2Response, StudyEvaluateResponse,
    StudyExportBlockedResponse, StudyExportResponse, WaveSpectrumResponse,
};
use lem_engine::routes::dispatch_http;
use lem_engine::server::{EngineConfig, serve};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};

fn data_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../data/houle")
}

#[test]
fn catalog_and_datasets_copernicus_promote_larhat_while_preserving_v1() {
    // V1 /api/catalog reste intact pour compatibilité descendante et ajoute enclosures/presets
    let cat_rep = dispatch_http("GET", "/api/catalog", b"", &data_dir());
    assert_eq!(cat_rep.status, 200, "body={}", cat_rep.body);
    let cat: CatalogResponse = serde_json::from_str(&cat_rep.body).unwrap();
    let encs = cat.enclosures.expect("catalog enclosures V2");
    assert_eq!(encs.len(), 7);
    assert!(encs.iter().any(|e| e.id == "lem_n01_musoir" && (e.longueur_m - 36.3).abs() < 1e-9));
    let presets = cat.sensor_plan_presets.expect("catalog sensor presets V2");
    assert_eq!(presets.len(), 4);
    let larhat_v1 = cat.sites.iter().find(|s| s.id == "larhat").unwrap();
    assert_eq!(larhat_v1.provenance.niveau, ProvenanceMarker::NonVerifie);

    // V2 GET /api/datasets/copernicus expose les 6 sites avec Larhat promu [C]/[F]
    let cop_rep = dispatch_http("GET", "/api/datasets/copernicus", b"", &data_dir());
    assert_eq!(cop_rep.status, 200, "body={}", cop_rep.body);
    let cop: CopernicusDatasetsV2Response = serde_json::from_str(&cop_rep.body).unwrap();
    assert_eq!(cop.sites.len(), 6);
    for req_id in ["bouismail", "alger", "arzew", "djendjen", "larhat", "benihaoua"] {
        assert!(cop.sites.iter().any(|s| s.id == req_id), "site manquant: {req_id}");
    }

    let larhat = cop.sites.iter().find(|s| s.id == "larhat").unwrap();
    assert_eq!(larhat.status, "ValidComputed");
    assert!(larhat.provenance.presentable);
    assert_ne!(larhat.provenance.niveau, ProvenanceMarker::NonVerifie);
    let rl100 = larhat
        .return_levels
        .iter()
        .find(|r| r.return_period_years == 100)
        .expect("Hs100 Larhat");
    assert!((rl100.hs_m - 5.896830958122768).abs() < 1e-4, "Hs100={}", rl100.hs_m);
    assert!(rl100.ci95_m.is_some());
    assert!(larhat.vtm02_available && larhat.vtm02_mean_s.unwrap() > 3.0);
    assert!(larhat.vtm10_available && larhat.vtm10_mean_s.unwrap() > 4.0);
    assert!(!larhat.tp_conditional_by_hs.is_empty());
    assert!(!larhat.joint_sector_stats.is_empty());

    // Dossier personnalisé inexistant -> erreur explicite 500 sans fallback silencieux
    let missing = dispatch_http(
        "GET",
        "/api/datasets/copernicus",
        b"",
        std::path::Path::new("dossier_inexistant_v2"),
    );
    assert_eq!(missing.status, 500);
}

fn payload_antifer_large(pente: Option<f64>, beta_deg: Option<f64>, prov: &str) -> serde_json::Value {
    serde_json::json!({
        "id": "djen-v2",
        "titre": "Digue Antifer Djen Djen",
        "structure": {
            "kind": "talus_blocs_beton",
            "nom": "Carapace Antifer",
            "cot_alpha": 2.0,
            "dn_m": 2.0,
            "rho_beton": 2400.0,
            "bloc": "antifer",
            "zone": "tronc_non_deferlant",
            "nod_admissible": 0.5,
            "n_vagues": 3000,
            "rc_m": 3.5,
            "revetement_eurotop": "antifer"
        },
        "etat_mer": {
            "hm0_m": 6.8,
            "tp_s": 12.0,
            "tm_s": 10.5,
            "beta_deg": beta_deg,
            "est_au_large": true,
            "bathymetrie_transfert": {
                "d_large_m": 50.0,
                "d_toe_m": 15.0,
                "pente_avant_plage_tan": pente,
                "k_d": 1.0
            },
            "provenance_houle": prov,
            "source_houle": "Copernicus Djen Djen"
        },
        "q_admissible_l_s_m": 50.0,
        "niveau_surete": "Design"
    })
}

#[test]
fn study_evaluate_v2_ag01_ag04_symetrie_et_domaines() {
    // AG-04 : pente null -> 400 Bad Request (aucun 0.0 fabriqué)
    let r_no_slope = dispatch_http(
        "POST",
        "/api/study/evaluate",
        payload_antifer_large(None, Some(25.0), "[F]").to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_no_slope.status, 400, "body={}", r_no_slope.body);

    // AG-04 : beta_deg null au large -> 400 Bad Request
    let r_no_beta = dispatch_http(
        "POST",
        "/api/study/evaluate",
        payload_antifer_large(Some(0.02), None, "[F]").to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_no_beta.status, 400, "body={}", r_no_beta.body);

    // Transfert large -> pied complet + symétrie ±beta (AG-02)
    let r_pos = dispatch_http(
        "POST",
        "/api/study/evaluate",
        payload_antifer_large(Some(0.02), Some(25.0), "[F]").to_string().as_bytes(),
        &data_dir(),
    );
    let r_neg = dispatch_http(
        "POST",
        "/api/study/evaluate",
        payload_antifer_large(Some(0.02), Some(-25.0), "[F]").to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_pos.status, 200, "body={}", r_pos.body);
    assert_eq!(r_neg.status, 200, "body={}", r_neg.body);
    let ep: StudyEvaluateResponse = serde_json::from_str(&r_pos.body).unwrap();
    let en: StudyEvaluateResponse = serde_json::from_str(&r_neg.body).unwrap();
    assert!(ep.est_presentable);
    assert_eq!(ep.capacite_status, "calculable");
    let tr = ep.propagation.as_ref().expect("transfert pied");
    assert!(tr.beta_toe_deg.abs() < 25.0);
    assert!((ep.surverse.as_ref().unwrap().valeur - en.surverse.as_ref().unwrap().valeur).abs() < 1e-10);
    assert!(ep.dean.is_some());

    // Caisson composite Goda-Takahashi + Tanimoto + Clapotis Shields
    let cai_payload = serde_json::json!({
        "id": "cai-djen",
        "titre": "Caisson Djen Djen",
        "structure": {
            "kind": "caisson_composite",
            "nom": "Caisson -13m",
            "d_berme_m": 13.0,
            "h_prime_m": 15.0,
            "h_c_m": 6.0,
            "largeur_b_m": 22.0,
            "largeur_berme_bm_m": 10.0,
            "w_eff_kn_par_m": 4500.0,
            "mu_frottement": 0.60,
            "regle_moins_15_deg": true,
            "rho_roche_berme": 2650.0,
            "reflexion_clapotis": 0.90,
            "d50_sediment_m": 0.0002
        },
        "etat_mer": {
            "hm0_m": 5.2,
            "tp_s": 11.0,
            "tm_minus_1_0_s": 10.0,
            "beta_deg": 30.0,
            "profondeur_toe_m": 18.0,
            "est_au_large": false,
            "bathymetrie_transfert": {
                "d_large_m": 50.0,
                "d_toe_m": 18.0,
                "pente_avant_plage_tan": 0.02
            },
            "provenance_houle": "[L]"
        },
        "sf_caisson_min": 1.2
    });
    let r_cai = dispatch_http(
        "POST",
        "/api/study/evaluate",
        cai_payload.to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_cai.status, 200, "body={}", r_cai.body);
    let cai_resp: StudyEvaluateResponse = serde_json::from_str(&r_cai.body).unwrap();
    let ind_c = cai_resp.caisson.expect("indicateurs caisson");
    assert!(ind_c.p1_kpa > 0.0 && ind_c.berme_m50_t.unwrap() > 0.3);
    assert!(ind_c.clapotis_shields_noeud_ratio.unwrap() > 10.0);

    // Barrage déversoir + Port hors périmètre ([NV] honnête)
    let port_payload = serde_json::json!({
        "id": "port-nv",
        "titre": "Agitation bassin",
        "structure": { "kind": "port_agitation", "nom": "Port El Marssa" },
        "etat_mer": {
            "hm0_m": 3.0,
            "tp_s": 9.0,
            "est_au_large": false,
            "provenance_houle": "[L]"
        }
    });
    let r_port = dispatch_http(
        "POST",
        "/api/study/evaluate",
        port_payload.to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_port.status, 200, "body={}", r_port.body);
    let port_resp: StudyEvaluateResponse = serde_json::from_str(&r_port.body).unwrap();
    assert!(!port_resp.est_presentable);
    assert_eq!(port_resp.capacite_status, "estimation_non_disponible");
    assert!(port_resp.message_indisponibilite.is_some());

    // Pieu, BarrageDéversoir, SabletteFond & NavireTenue6Dof via /api/study/evaluate
    let pieu_rep = dispatch_http(
        "POST",
        "/api/study/evaluate",
        serde_json::json!({
            "id": "pieu-v2",
            "titre": "Duc d'albe",
            "structure": {
                "kind": "pieu",
                "nom": "Pieu circulaire",
                "forme": "circulaire",
                "diametre_m": 2.5,
                "rugosite_m": 0.005,
                "z_evaluation_m": -5.0
            },
            "etat_mer": {
                "hm0_m": 8.0,
                "tp_s": 12.0,
                "beta_deg": 0.0,
                "profondeur_toe_m": 20.0,
                "est_au_large": false,
                "provenance_houle": "[L]"
            }
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(pieu_rep.status, 200, "body={}", pieu_rep.body);
    let p_dto: StudyEvaluateResponse = serde_json::from_str(&pieu_rep.body).unwrap();
    assert!(p_dto.est_presentable && p_dto.affouillement.unwrap().s_m_m.unwrap() > 0.0);

    let bar_rep = dispatch_http(
        "POST",
        "/api/study/evaluate",
        serde_json::json!({
            "id": "bar-v2",
            "titre": "Déversoir",
            "structure": {
                "kind": "barrage_deversoir",
                "nom": "Seuil Ogee",
                "largeur_m": 15.0,
                "hauteur_crete_p_m": 8.0,
                "charge_h0_m": 2.0,
                "forme": "ogee_charge_de_projet"
            },
            "etat_mer": {
                "est_au_large": false,
                "provenance_houle": "[L]"
            },
            "q_admissible_l_s_m": 200000.0
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(bar_rep.status, 200, "body={}", bar_rep.body);
    let bar_dto: StudyEvaluateResponse = serde_json::from_str(&bar_rep.body).unwrap();
    assert!(bar_dto.est_presentable && bar_dto.verdict == "TIENT");

    let nav_rep = dispatch_http(
        "POST",
        "/api/study/evaluate",
        serde_json::json!({
            "id": "nav-v2",
            "titre": "Navire 6-DOF",
            "structure": { "kind": "navire_tenue6_dof", "nom": "Porte-conteneurs" },
            "etat_mer": {
                "hm0_m": 2.5,
                "tp_s": 8.0,
                "est_au_large": false,
                "provenance_houle": "[L]"
            }
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(nav_rep.status, 200, "body={}", nav_rep.body);
    let nav_dto: StudyEvaluateResponse = serde_json::from_str(&nav_rep.body).unwrap();
    assert!(!nav_dto.est_presentable && nav_dto.capacite_status == "estimation_non_disponible");
}

#[test]
fn spatial_receipt_rejected_as_section_export() {
    let revision = serde_json::json!({
        "etude_id": "edca5170-3cdc-47de-a2f2-338902d3edf9",
        "numero": 1, "sha256": "a".repeat(64)
    });
    for nested in [false, true] {
        let mut request = serde_json::json!({
            "titre": "Djen Djen",
            "horodatage": "2026-11-28T03:00:00",
            "evaluation": payload_antifer_large(Some(0.02), Some(20.0), "[L]"),
            "format": "json"
        });
        if nested {
            request["evaluation"]["revision"] = revision.clone();
        } else {
            request["revision"] = revision.clone();
        }
        let response = dispatch_http(
            "POST", "/api/study/export", &serde_json::to_vec(&request).unwrap(), &data_dir(),
        );
        assert_eq!(response.status, 400, "body={}", response.body);
    }
}

#[test]
fn study_export_v2_enforces_r04_lock_and_draft_watermark() {
    let valid_eval = payload_antifer_large(Some(0.02), Some(20.0), "[L]");
    let exp_ok = dispatch_http(
        "POST",
        "/api/study/export",
        serde_json::json!({
            "titre": "Djen Djen Valide",
            "horodatage": "2026-11-28T03:00:00",
            "evaluation": valid_eval,
            "format": "json"
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(exp_ok.status, 200, "body={}", exp_ok.body);
    let r_ok: StudyExportResponse = serde_json::from_str(&exp_ok.body).unwrap();
    assert!(r_ok.est_presentable && !r_ok.bloque_par_r04 && !r_ok.est_brouillon_nv);
    assert!(r_ok.nom_fichier.ends_with(".json"));

    // Entrée [NV] -> R-04 bloque en 403 Forbidden
    let nv_eval = payload_antifer_large(Some(0.02), Some(20.0), "[NV]");
    let exp_blk = dispatch_http(
        "POST",
        "/api/study/export",
        serde_json::json!({
            "titre": "Djen Djen NV",
            "horodatage": "2026-11-28T03:00:01",
            "evaluation": nv_eval
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(exp_blk.status, 403, "body={}", exp_blk.body);
    let blk: StudyExportBlockedResponse = serde_json::from_str(&exp_blk.body).unwrap();
    assert_eq!(blk.error, "r04_blocked");
    assert!(blk.bloque_par_r04);

    // Avec allow_non_verifie_draft: true -> 200 OK avec mention explicite BROUILLON NON CERTIFIÉ [NV]
    let exp_draft = dispatch_http(
        "POST",
        "/api/study/export",
        serde_json::json!({
            "titre": "Djen Djen Brouillon",
            "horodatage": "2026-11-28T03:00:02",
            "evaluation": nv_eval,
            "allow_non_verifie_draft": true
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(exp_draft.status, 200, "body={}", exp_draft.body);
    let draft: StudyExportResponse = serde_json::from_str(&exp_draft.body).unwrap();
    assert!(draft.est_brouillon_nv && draft.bloque_par_r04);
    assert!(draft.contenu_texte.contains("BROUILLON NON CERTIFIÉ [NV]"));

    // Même avec entrées [L] valides, CLASH OutOfDomain déclenche le verrou dur R-04 (403)
    let mut ood_eval = payload_antifer_large(Some(0.02), Some(20.0), "[L]");
    ood_eval["clash_query"] = serde_json::json!({
        "hm0_toe_m": 9.0,
        "tm_m1_0_toe_s": 1.6,
        "beta_deg": 85.0,
        "h_m": 0.25,
        "ht_m": 0.25,
        "bt_m": 0.0,
        "hb_m": 0.0,
        "b_berm_m": 0.0,
        "rc_m": -5.0,
        "ac_m": -5.0,
        "gc_m": 0.0,
        "cotad": 20.0,
        "cotaincl": 20.0,
        "gf": 0.50,
        "k": 10
    });
    let exp_ood = dispatch_http(
        "POST",
        "/api/study/export",
        serde_json::json!({
            "titre": "Djen Djen CLASH OOD",
            "horodatage": "2026-11-28T03:00:03",
            "evaluation": ood_eval
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(exp_ood.status, 403, "body={}", exp_ood.body);
    let blk_ood: StudyExportBlockedResponse = serde_json::from_str(&exp_ood.body).unwrap();
    assert!(blk_ood.bloque_par_r04);
}

#[test]
fn clash_analogues_endpoint_8864_and_out_of_domain_gate() {
    let mk_query = |beta_deg: f64, hm0: f64, cotad: f64, rc: f64| {
        serde_json::json!({
            "hm0_toe_m": hm0,
            "tm_m1_0_toe_s": 1.6,
            "beta_deg": beta_deg,
            "h_m": 0.25,
            "ht_m": 0.25,
            "bt_m": 0.0,
            "hb_m": 0.0,
            "b_berm_m": 0.0,
            "rc_m": rc,
            "ac_m": rc,
            "gc_m": 0.0,
            "cotad": cotad,
            "cotaincl": cotad,
            "gf": 0.50,
            "k": 10
        })
    };

    // Requête réaliste en domaine + symétrie ±beta (AG-02)
    let r_pos = dispatch_http(
        "POST",
        "/api/clash/analogues",
        mk_query(20.0, 0.10, 2.0, 0.12).to_string().as_bytes(),
        &data_dir(),
    );
    let r_neg = dispatch_http(
        "POST",
        "/api/clash/analogues",
        mk_query(-20.0, 0.10, 2.0, 0.12).to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_pos.status, 200, "body={}", r_pos.body);
    assert_eq!(r_neg.status, 200, "body={}", r_neg.body);
    let c_pos: ClashAnaloguesResponse = serde_json::from_str(&r_pos.body).unwrap();
    let c_neg: ClashAnaloguesResponse = serde_json::from_str(&r_neg.body).unwrap();
    assert_eq!(c_pos.corpus_rows, 8864);
    assert_eq!(c_pos.wf_pool_rows, 8195);
    assert_eq!(c_pos.analogues.len(), 10);
    assert!(c_pos.est_presentable && c_pos.q_median_m3_s_m.is_some());
    assert!((c_pos.d_mean - c_neg.d_mean).abs() < 1e-12);

    // Outlier extrême -> OutOfDomain bloque q_median et marque [NV]
    let r_ood = dispatch_http(
        "POST",
        "/api/clash/analogues",
        mk_query(85.0, 9.0, 20.0, -5.0).to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_ood.status, 200, "body={}", r_ood.body);
    let ood: ClashAnaloguesResponse = serde_json::from_str(&r_ood.body).unwrap();
    assert_eq!(ood.envelope, ClashEnvelopeStatusDto::OutOfDomain);
    assert!(!ood.est_presentable);
    assert!(ood.q_median_m3_s_m.is_none());
    assert_eq!(ood.provenance.niveau, ProvenanceMarker::NonVerifie);

    // |beta| > 90° -> 400 Bad Request
    let r_bad = dispatch_http(
        "POST",
        "/api/clash/analogues",
        mk_query(95.0, 0.10, 2.0, 0.12).to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_bad.status, 400);
}

#[test]
fn probes_check_and_separate_v2_oblique_5_probes_and_singularity_rejection() {
    // Canal 2D refuse beta != 0 (400 Bad Request)
    let bad_canal = serde_json::json!({
        "enclosure": {
            "kind": "lem_canal2d",
            "longueur_m": 30.0,
            "largeur_m": 1.5,
            "profondeur_m": 1.0,
            "echelle": 30.0
        },
        "preset": "rampe_canal1d",
        "f_min_hz": 0.4,
        "f_max_hz": 1.2,
        "beta_deg": 15.0
    });
    assert_eq!(
        dispatch_http(
            "POST",
            "/api/basin/probes/check",
            bad_canal.to_string().as_bytes(),
            &data_dir(),
        )
        .status,
        400
    );

    // LemN01Musoir + ReseauOblique2d (5 sondes) à beta = 20° -> Ok & exploitable
    let ok_chk = dispatch_http(
        "POST",
        "/api/basin/probes/check",
        serde_json::json!({
            "enclosure": { "kind": "lem_n01_musoir" },
            "preset": "reseau_oblique2d",
            "x_ouvrage_m": 24.0,
            "f_min_hz": 0.4,
            "f_max_hz": 1.2,
            "beta_deg": 20.0
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(ok_chk.status, 200, "body={}", ok_chk.body);
    let chk: ProbeCheckResponse = serde_json::from_str(&ok_chk.body).unwrap();
    assert_eq!(chk.conditioning.nb_sondes, 5);
    assert!(chk.conditioning.est_exploitable && chk.hors_veine_utile.is_empty());

    // Construction champ oblique 20° sur 5 sondes 2D (x, y) pour /api/jumeau/separate
    let depth = 1.0_f64;
    let beta_deg = 20.0_f64;
    let br = beta_deg.to_radians();
    let xs = [10.0_f64, 10.31, 10.77, 11.19, 11.73];
    let ys = [-2.0_f64, 0.0, 1.8, -0.9, 2.2];
    let dt = 0.05_f64;
    let n = 512usize;
    let kr_true = 0.55_f64;
    let freqs: Vec<f64> = (0..12).map(|j| 0.45 + 0.05 * (j as f64)).collect();
    let ks: Vec<f64> = freqs
        .iter()
        .map(|&f| lem_physics::houle::resoudre_k(1.0 / f, depth).unwrap())
        .collect();
    let series: Vec<Vec<f64>> = xs
        .iter()
        .zip(ys.iter())
        .map(|(&x, &y)| {
            (0..n)
                .map(|ti| {
                    let t = (ti as f64) * dt;
                    freqs
                        .iter()
                        .zip(ks.iter())
                        .enumerate()
                        .map(|(j, (&f, &k))| {
                            let om = std::f64::consts::TAU * f;
                            let kx = k * br.cos();
                            let ky = k * br.sin();
                            let phi = (j as f64) * 1.1;
                            let a = 0.015;
                            a * (kx * x + ky * y - om * t + phi).cos()
                                + kr_true * a * (-kx * x + ky * y - om * t + phi + 0.3).cos()
                        })
                        .sum::<f64>()
                })
                .collect()
        })
        .collect();

    let sep_rep = dispatch_http(
        "POST",
        "/api/jumeau/separate",
        serde_json::json!({
            "enclosure": { "kind": "lem_n01_musoir" },
            "probes_x_m": xs,
            "probes_y_m": ys,
            "eta_series": series,
            "dt_s": dt,
            "water_depth_m": depth,
            "beta_deg": beta_deg,
            "f_min_hz": 0.40,
            "f_max_hz": 1.10
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(sep_rep.status, 200, "body={}", sep_rep.body);
    let sep: SeparateV2Response = serde_json::from_str(&sep_rep.body).unwrap();
    assert_eq!(sep.nb_sondes, 5);
    assert!((sep.kr_global - kr_true).abs() < 0.08, "kr_global={}", sep.kr_global);

    // Sondes espacées exactement à k*dx = pi sur bande étroite -> singulier -> 400 Bad Request
    let l_1hz = std::f64::consts::TAU / lem_physics::houle::resoudre_k(1.0, depth).unwrap();
    let bad_xs = vec![10.0, 10.0 + 0.5 * l_1hz, 10.0 + l_1hz];
    let dummy_series = vec![vec![0.01; 128]; 3];
    let r_sing = dispatch_http(
        "POST",
        "/api/jumeau/separate",
        serde_json::json!({
            "probes_x_m": bad_xs,
            "eta_series": dummy_series,
            "dt_s": dt,
            "water_depth_m": depth,
            "beta_deg": 0.0,
            "f_min_hz": 0.999,
            "f_max_hz": 1.001
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_sing.status, 400, "body={}", r_sing.body);

    // WaveSpectrumRequest accepte beta_deg et rejette beta >= 90°
    let ws_ok = dispatch_http(
        "POST",
        "/api/wave/spectrum",
        serde_json::json!({
            "scale_denominator": 60.0,
            "water_depth_modele_m": 1.0,
            "basin_length_m": 36.3,
            "basin_width_m": 26.0,
            "parois": "Absorbantes",
            "hm0_reel_m": 6.0,
            "tp_reel_s": 11.0,
            "beta_deg": 20.0
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(ws_ok.status, 200);
    let ws_parsed: WaveSpectrumResponse = serde_json::from_str(&ws_ok.body).unwrap();
    assert!(!ws_parsed.composantes.is_empty());
}

#[test]
fn ws_oblique_2d_probes_show_transverse_phase_lag() {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();

    rt.block_on(async {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let cfg = EngineConfig {
            data_dir: data_dir(),
            allowed_origins: Vec::new(),
        };
        let server_task = tokio::spawn(async move {
            let _ = serve(listener, cfg).await;
        });

        let stream = TcpStream::connect(addr).await.unwrap();
        let mut reader = BufReader::new(stream);
        reader
            .get_mut()
            .write_all(
                b"GET /ws HTTP/1.1\r\nHost: localhost\r\nOrigin: http://127.0.0.1:5173\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
            )
            .await
            .unwrap();
        let mut head = String::new();
        loop {
            let mut line = String::new();
            reader.read_line(&mut line).await.unwrap();
            head.push_str(&line);
            if line == "\r\n" || line.is_empty() {
                break;
            }
        }
        assert!(head.starts_with("HTTP/1.1 101 Switching Protocols"));

        // Consume hello
        let mut hdr = [0u8; 2];
        reader.read_exact(&mut hdr).await.unwrap();
        let len_code = hdr[1] & 0x7F;
        let plen: usize = if len_code == 126 {
            let mut ext = [0u8; 2];
            reader.read_exact(&mut ext).await.unwrap();
            u16::from_be_bytes(ext) as usize
        } else {
            len_code as usize
        };
        let mut hbuf = vec![0u8; plen];
        reader.read_exact(&mut hbuf).await.unwrap();

        let sub = br#"{"type":"subscribeWave","interval_ms":50,"beta_deg":25.0,"probes_xy_m":[[12.0,-3.0],[12.0,0.0],[12.0,3.0]]}"#;
        let mask = [0x12u8, 0x34, 0x56, 0x78];
        let mut frame = vec![0x81u8, 0x80 | (sub.len() as u8)];
        frame.extend_from_slice(&mask);
        for (i, &b) in sub.iter().enumerate() {
            frame.push(b ^ mask[i % 4]);
        }
        reader.get_mut().write_all(&frame).await.unwrap();
        reader.get_mut().flush().await.unwrap();

        let msg: serde_json::Value = tokio::time::timeout(std::time::Duration::from_secs(3), async {
            loop {
                let mut h = [0u8; 2];
                reader.read_exact(&mut h).await.unwrap();
                let lc = h[1] & 0x7F;
                let l = if lc == 126 {
                    let mut ext = [0u8; 2];
                    reader.read_exact(&mut ext).await.unwrap();
                    u16::from_be_bytes(ext) as usize
                } else {
                    lc as usize
                };
                let mut buf = vec![0u8; l];
                reader.read_exact(&mut buf).await.unwrap();
                let v: serde_json::Value = serde_json::from_slice(&buf).unwrap();
                if v["type"] == "waveFrame" {
                    return v;
                }
            }
        })
        .await
        .unwrap();

        let etas = msg["probes_eta_m"].as_array().unwrap();
        assert_eq!(etas.len(), 3);
        let y_neg = etas[0].as_f64().unwrap();
        let y_mid = etas[1].as_f64().unwrap();
        let y_pos = etas[2].as_f64().unwrap();
        assert!(
            (y_neg - y_mid).abs() > 1e-6 || (y_pos - y_mid).abs() > 1e-6,
            "déphasage transversal k_y*y attendu à beta=25°: [{y_neg}, {y_mid}, {y_pos}]"
        );
        server_task.abort();
    });
}
