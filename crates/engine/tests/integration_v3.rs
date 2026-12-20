//! Tests d'intégration V3 de `lem-engine` :
//! - Enceintes officielles LEM Hydra dans `GET /api/catalog` ;
//! - `POST /api/metocean/analyze` (`table_csv`, `timeseries_csv`, `local_netcdf`) ;
//! - `POST /api/bathymetry/propagate` (profil multi-segments Djen Djen) ;
//! - `POST /api/structure/multilayer` (coupe multicouche + pré-dimensionnement + CLASH + Froude) ;
//! - `POST /api/solver/nlsw1d` (simulation temporelle Volumes Finis + trames d'animation).

use std::path::PathBuf;

use lem_engine::routes::dispatch_http;

fn data_houle_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("data")
        .join("houle")
}

#[test]
fn catalog_expose_les_vraies_enceintes_lem_hydra() {
    let reply = dispatch_http("GET", "/api/catalog", b"", &data_houle_dir());
    assert_eq!(reply.status, 200, "{}", reply.body);
    let json: serde_json::Value = serde_json::from_str(&reply.body).unwrap();
    let encs = json["enclosures"].as_array().expect("enclosures array");
    let find = |id: &str| encs.iter().find(|e| e["id"] == id);

    let canal = find("lem_canal2d_hydra").expect("lem_canal2d_hydra présent");
    assert_eq!(canal["longueur_m"], 40.0);
    assert_eq!(canal["largeur_m"], 0.60);
    assert_eq!(canal["provenance"], "[L]");

    let b26 = find("lem_bassin3d_26x19").expect("lem_bassin3d_26x19 présent");
    assert_eq!(b26["longueur_m"], 26.0);
    assert_eq!(b26["largeur_m"], 19.0);
    assert_eq!(b26["provenance"], "[L]");

    let b34 = find("lem_bassin3d_34x19").expect("lem_bassin3d_34x19 présent");
    assert_eq!(b34["longueur_m"], 34.0);
    assert_eq!(b34["largeur_m"], 19.0);
    assert_eq!(b34["provenance"], "[L]");
}

#[test]
fn metocean_analyze_table_csv_et_timeseries_pot_gpd() {
    // 1. Mode table_csv
    let req_table = serde_json::json!({
        "mode": "table_csv",
        "filename": "tempetes_djendjen.csv",
        "content_text": "code;TR;Hs;Tp;Dir;ZH\nA-2;10;7,6;14,2;340;0,40\nA-6;100;9,6;14,2;340;0,87\n"
    });
    let r1 = dispatch_http(
        "POST",
        "/api/metocean/analyze",
        req_table.to_string().as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(r1.status, 200, "{}", r1.body);
    let j1: serde_json::Value = serde_json::from_str(&r1.body).unwrap();
    assert_eq!(j1["mode_effectif"], "table_csv");
    let cas = j1["cas_tempetes"].as_array().unwrap();
    assert_eq!(cas.len(), 2);
    assert_eq!(cas[1]["code"], "A-6");
    assert!((cas[1]["hm0_m"].as_f64().unwrap() - 9.6).abs() < 1e-9);
    assert!(cas[1]["tm_minus_1_0_s"].as_f64().unwrap() > 10.0);

    // 2. Mode timeseries_csv : série synthétique multi-annuelle (5 ans horaires avec 35 tempêtes)
    let mut csv = String::from("heure,hs,tp,dir\n");
    for h in 0..(5 * 365 * 24) {
        let storm_slot = h % (50 * 24);
        let hs = if storm_slot < 12 {
            let idx = (h / (50 * 24)) as f64;
            2.2 + 0.15 * (idx % 10.0) + 1.4 * (1.0 - ((storm_slot as f64 - 6.0) / 6.0).abs())
        } else {
            0.8 + 0.3 * ((h as f64) * 0.01).sin().abs()
        };
        let tp = 6.0 + 1.2 * hs;
        let dir = 335.0 + ((h % 30) as f64);
        csv.push_str(&format!("{h},{hs:.3},{tp:.2},{dir:.1}\n"));
    }
    let req_ts = serde_json::json!({
        "mode": "timeseries_csv",
        "filename": "bouee_alger.csv",
        "content_text": csv,
        "seuil_quantile": 0.975,
        "delai_independance_h": 48.0
    });
    let r2 = dispatch_http(
        "POST",
        "/api/metocean/analyze",
        req_ts.to_string().as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(r2.status, 200, "{}", r2.body);
    let j2: serde_json::Value = serde_json::from_str(&r2.body).unwrap();
    assert_eq!(j2["mode_effectif"], "pot_gpd");
    assert_eq!(j2["analyse"]["rose_houles"].as_array().unwrap().len(), 16);
    assert!(!j2["cas_tempetes"].as_array().unwrap().is_empty());

    // 3. Mode local_netcdf sur bouismail_2024_01.nc (s'il existe sur disque)
    if data_houle_dir().join("bouismail_2024_01.nc").is_file() {
        let req_nc = serde_json::json!({
            "mode": "local_netcdf",
            "local_site_id": "bouismail_2024_01",
            "delai_independance_h": 24.0
        });
        let r3 = dispatch_http(
            "POST",
            "/api/metocean/analyze",
            req_nc.to_string().as_bytes(),
            &data_houle_dir(),
        );
        assert_eq!(r3.status, 200, "bouismail_2024_01.nc failed: {}", r3.body);
        let j3: serde_json::Value = serde_json::from_str(&r3.body).unwrap();
        assert!(j3["analyse"]["n_valides"].as_u64().unwrap() >= 100);
    }
}

#[test]
fn bathymetry_multilayer_et_solveur_nlsw1d_chaine_djen_djen() {
    // 1. Propagation 1D multi-segments
    let req_bathy = serde_json::json!({
        "hm0_large_m": 9.6,
        "tp_s": 14.2,
        "tm_minus_1_0_s": 12.9,
        "azimut_houle_deg": 340.0,
        "azimut_normale_ouvrage_deg": 0.0,
        "niveau_zh_m": 0.87,
        "k_diffraction": 1.0,
        "points": [
            { "x_m": 0.0, "z_fond_zh_m": -45.0 },
            { "x_m": 900.0, "z_fond_zh_m": -22.0 },
            { "x_m": 1500.0, "z_fond_zh_m": -13.0 }
        ]
    });
    let rb = dispatch_http(
        "POST",
        "/api/bathymetry/propagate",
        req_bathy.to_string().as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(rb.status, 200, "{}", rb.body);
    let jb: serde_json::Value = serde_json::from_str(&rb.body).unwrap();
    let hm0_pied = jb["hm0_pied_m"].as_f64().unwrap();
    let d_pied = jb["d_pied_m"].as_f64().unwrap();
    let beta_pied = jb["beta_pied_deg"].as_f64().unwrap();
    assert!((d_pied - 13.87).abs() < 1e-6);
    assert!(hm0_pied > 5.0 && hm0_pied < 11.0);

    // 2. Coupe multicouche Djen Djen + pré-dimensionnement filtre/butée + CLASH
    let req_multi = serde_json::json!({
        "spec": null,
        "predimensionner_filtre_butee": true,
        "include_clash_analogues": true,
        "sollicitation": {
            "hm0_pied_m": hm0_pied,
            "tp_s": 14.2,
            "tm_minus_1_0_s": 12.9,
            "tm_s": 11.1,
            "beta_deg": beta_pied,
            "n_vagues": 3000,
            "q_admissible_l_s_m": 10.0,
            "niveau_surete": "Design",
            "echelle_modele_denom": 60.0,
            "rho_eau_bassin_kg_m3": 1000.0
        }
    });
    let rm = dispatch_http(
        "POST",
        "/api/structure/multilayer",
        req_multi.to_string().as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(rm.status, 200, "{}", rm.body);
    let jm: serde_json::Value = serde_json::from_str(&rm.body).unwrap();
    assert_eq!(jm["evaluation"]["polygones"].as_array().unwrap().len(), 6);
    assert!(jm["evaluation"]["maquette"]["masse_carapace_modele_g"].as_f64().unwrap() > 60.0);
    assert!(jm["clash"].is_object());

    // 3. Solveur temporel NLSW 1D
    let req_nlsw = serde_json::json!({
        "profondeur_pied_m": d_pied,
        "niveau_zh_m": 0.87,
        "pente_avant_plage_tan": 0.015,
        "cot_alpha_ouvrage": 3.0,
        "revanche_rc_m": 7.0,
        "largeur_crete_m": 6.0,
        "hm0_m": hm0_pied,
        "tp_s": 14.2,
        "gamma_f_rugosite": 0.50,
        "dn50_carapace_m": 2.0,
        "regime": "jonswap",
        "duree_en_tp": 12.0,
        "n_cells": 180,
        "n_frames": 45
    });
    let rn = dispatch_http(
        "POST",
        "/api/solver/nlsw1d",
        req_nlsw.to_string().as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(rn.status, 200, "{}", rn.body);
    let jn: serde_json::Value = serde_json::from_str(&rn.body).unwrap();
    assert!(jn["erreur_masse_relative"].as_f64().unwrap() < 1e-6);
    assert!(jn["ru_max_m"].as_f64().unwrap() > 0.5);
    assert!(!jn["frames"].as_array().unwrap().is_empty());
}

#[test]
fn solver_domain2d_json_et_binaire_lem2_aligne_4_octets() {
    let payload = serde_json::json!({
        "type_projet": "port_maritime",
        "largeur_domaine_x_m": 800.0,
        "longueur_domaine_z_m": 720.0,
        "profondeur_large_m": 30.0,
        "cote_rivage_m": 3.5,
        "profondeur_bassin_port_m": 16.5,
        "hm0_large_m": 4.2,
        "tp_s": 11.5,
        "dir_houle_deg": 12.0,
        "niveau_eau_zh_m": 0.4,
        "resolution_grille": 72,
        "nb_pas_temps": 140,
        "ouvrages": [
            {
                "id": "digue-principale",
                "label": "Digue à talus Antifer",
                "famille": "digue_talus",
                "cx_m": -40.0,
                "cz_m": -85.0,
                "longueur_m": 380.0,
                "largeur_m": 14.0,
                "angle_deg": 8.0,
                "cote_crete_m": 7.5,
                "cot_alpha": 2.0,
                "dn50_m": 2.2,
                "kd_hudson": 7.0,
                "porosite": 0.40
            },
            {
                "id": "quai-jarlan-nord",
                "label": "Quai Jarlan Poste 1",
                "famille": "quai_jarlan",
                "cx_m": -30.0,
                "cz_m": 145.0,
                "longueur_m": 260.0,
                "largeur_m": 18.0,
                "angle_deg": 0.0,
                "cote_crete_m": 4.5,
                "porosite": 0.30,
                "souille_dragage_m": 17.5
            }
        ],
        "navire": {
            "classe": "methanier_295m",
            "quai_id": "quai-jarlan-nord",
            "amarrage_mou_pct": 1.5,
            "nb_aussieres": 14
        }
    });
    let raw_req = payload.to_string();

    // 1. Appel binaire zéro-copie LEM2
    let r_bin = dispatch_http(
        "POST",
        "/api/solver/domain2d/binary",
        raw_req.as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(r_bin.status, 200);
    assert_eq!(r_bin.content_type, "application/octet-stream");
    let pkt = r_bin.body_bytes.as_ref().expect("paquet binaire présent");
    assert!(pkt.len() > 64);

    let magic = u32::from_le_bytes(pkt[0..4].try_into().unwrap());
    let header_len = u32::from_le_bytes(pkt[4..8].try_into().unwrap()) as usize;
    let nx = u32::from_le_bytes(pkt[8..12].try_into().unwrap()) as usize;
    let nz = u32::from_le_bytes(pkt[12..16].try_into().unwrap()) as usize;

    assert_eq!(magic, 0x324D_454C);
    assert_eq!(header_len % 4, 0, "entête JSON aligné sur 4 octets pour Float32Array");
    assert_eq!(16 + header_len + nx * nz * 4 * 5, pkt.len());

    let header_json: serde_json::Value = serde_json::from_slice(&pkt[16..16 + header_len]).unwrap();
    assert_eq!(header_json["bilans_ouvrages"].as_array().unwrap().len(), 2);
    assert!(header_json["bilan_navire"]["pied_pilote_ok"].as_bool().unwrap());

    // 2. Appel littoral sans navire (1,0 m – 1,3 m)
    let payload_lit = serde_json::json!({
        "type_projet": "littoral_plage",
        "largeur_domaine_x_m": 260.0,
        "longueur_domaine_z_m": 240.0,
        "profondeur_large_m": 8.0,
        "cote_rivage_m": 2.5,
        "hm0_large_m": 1.6,
        "tp_s": 7.5,
        "resolution_grille": 68,
        "nb_pas_temps": 120,
        "ouvrages": [
            {
                "id": "epi-plage-1",
                "label": "Épi Sablette",
                "famille": "epi_brise_lames",
                "cx_m": 0.0,
                "cz_m": 58.0,
                "longueur_m": 45.0,
                "largeur_m": 5.0,
                "angle_deg": 75.0,
                "cote_crete_m": 2.0
            }
        ]
    });
    let r_json = dispatch_http(
        "POST",
        "/api/solver/domain2d",
        payload_lit.to_string().as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(r_json.status, 200, "{}", r_json.body);
    let jj: serde_json::Value = serde_json::from_str(&r_json.body).unwrap();
    assert!(jj["bilan_navire"].is_null());
    assert_eq!(jj["bilans_ouvrages"].as_array().unwrap().len(), 1);

    // 3. Appel temps réel Celeris binaire zéro-copie LEM3 (6 grilles f32 + jauges + Cummins 6-DOF + polyligne)
    let payload_lem3_init = serde_json::json!({
        "type_projet": "port_maritime",
        "largeur_domaine_x_m": 880.0,
        "longueur_domaine_z_m": 740.0,
        "profondeur_large_m": 28.0,
        "cote_rivage_m": 3.5,
        "profondeur_bassin_port_m": 16.5,
        "hm0_large_m": 4.5,
        "tp_s": 10.5,
        "dir_houle_deg": 12.0,
        "niveau_eau_zh_m": 0.4,
        "resolution_grille": 72,
        "nb_pas_temps": 60,
        "celeris_session_id": "test-celeris-v4-session",
        "celeris_step_only": false,
        "jauges": [
            { "id": 1, "x_m": -40.0, "z_m": -180.0 },
            { "id": 2, "x_m": -25.0, "z_m": 95.0 }
        ],
        "ouvrages": [
            {
                "id": "digue-courbe-1",
                "label": "Digue Curviligne Ouest",
                "famille": "digue_talus",
                "cx_m": -40.0,
                "cz_m": -80.0,
                "longueur_m": 360.0,
                "largeur_m": 14.0,
                "angle_deg": 10.0,
                "cote_crete_m": 7.2,
                "cot_alpha": 2.0,
                "dn50_m": 2.1,
                "porosite": 0.40,
                "sommets_xz": [[-220.0, 20.0], [-90.0, -75.0], [115.0, -95.0]],
                "rayon_conge_m": 24.0
            },
            {
                "id": "quai-jarlan-1",
                "label": "Quai Jarlan Poste Méthanier",
                "famille": "quai_jarlan",
                "cx_m": -25.0,
                "cz_m": 140.0,
                "longueur_m": 260.0,
                "largeur_m": 18.0,
                "angle_deg": 0.0,
                "cote_crete_m": 4.5,
                "porosite": 0.30,
                "souille_dragage_m": 17.5
            }
        ],
        "navire": {
            "classe": "methanier_295m",
            "quai_id": "quai-jarlan-1",
            "amarrage_mou_pct": 1.5,
            "nb_aussieres": 14
        }
    });

    let r_lem3_init = dispatch_http(
        "POST",
        "/api/solver/domain2d/binary",
        payload_lem3_init.to_string().as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(r_lem3_init.status, 200);
    let pkt3 = r_lem3_init.body_bytes.as_ref().expect("paquet binaire LEM3 présent");
    let magic3 = u32::from_le_bytes(pkt3[0..4].try_into().unwrap());
    let hlen3 = u32::from_le_bytes(pkt3[4..8].try_into().unwrap()) as usize;
    let nx3 = u32::from_le_bytes(pkt3[8..12].try_into().unwrap()) as usize;
    let nz3 = u32::from_le_bytes(pkt3[12..16].try_into().unwrap()) as usize;

    assert_eq!(magic3, 0x334D_454C, "Magic LEM3 attendu pour session Celeris temps réel");
    assert_eq!(hlen3 % 4, 0);
    assert_eq!(
        16 + hlen3 + nx3 * nz3 * 4 * 7,
        pkt3.len(),
        "LEM3 doit transporter 7 grilles Float32 (zb, Hs, eta, ux, uz, ecume, eta_seiche)"
    );

    let hdr3_init: serde_json::Value = serde_json::from_slice(&pkt3[16..16 + hlen3]).unwrap();
    let t0 = hdr3_init["temps_final_s"].as_f64().unwrap();
    assert!(t0 > 0.0);
    assert_eq!(hdr3_init["mesures_jauges"].as_array().unwrap().len(), 2);
    assert!(hdr3_init["mesures_jauges"][0]["hm0_m"].is_number());
    assert!(hdr3_init["mesures_jauges"][0]["energie_j_m2"].is_number());
    assert_eq!(hdr3_init["bilan_navire"]["mbl_kn"].as_f64(), Some(1350.0));
    assert_eq!(hdr3_init["pose_navire_6dof"].as_array().unwrap().len(), 8);

    // Pas rapide temps réel incrémental (`celeris_step_only: true`)
    // Two initializations with the same client label must still isolate both windows.
    let second = dispatch_http(
        "POST", "/api/solver/domain2d/binary",
        payload_lem3_init.to_string().as_bytes(), &data_houle_dir(),
    );
    let read_header = |pkt: &[u8]| {
        let len = u32::from_le_bytes(pkt[4..8].try_into().unwrap()) as usize;
        serde_json::from_slice::<serde_json::Value>(&pkt[16..16 + len]).unwrap()
    };
    let other = read_header(second.body_bytes.as_ref().unwrap());
    assert_ne!(hdr3_init["celeris_session_id"], other["celeris_session_id"]);
    let payload_lem3_step = serde_json::json!({
        "celeris_session_id": hdr3_init["celeris_session_id"],
        "celeris_frame": 0,
        "temps_final_s": t0,
        "celeris_step_only": true,
        "celeris_substeps": 6
    });
    let r_lem3_step = dispatch_http(
        "POST",
        "/api/solver/domain2d/binary",
        payload_lem3_step.to_string().as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(r_lem3_step.status, 200);
    let pkt3_step = r_lem3_step.body_bytes.as_ref().unwrap();
    let hlen3_step = u32::from_le_bytes(pkt3_step[4..8].try_into().unwrap()) as usize;
    assert_eq!(16 + hlen3_step + nx3 * nz3 * 4 * 7, pkt3_step.len());
    let hdr3_step: serde_json::Value = serde_json::from_slice(&pkt3_step[16..16 + hlen3_step]).unwrap();
    let t1 = hdr3_step["temps_final_s"].as_f64().unwrap();
    assert!(t1 > t0, "L'avance incrémentale Celeris doit faire progresser le temps physique ({t1} > {t0})");
    let post = |request: &serde_json::Value| dispatch_http(
        "POST", "/api/solver/domain2d/binary", request.to_string().as_bytes(), &data_houle_dir(),
    );
    let mut other_step = payload_lem3_step.clone();
    other_step["celeris_session_id"] = other["celeris_session_id"].clone();
    other_step["temps_final_s"] = (t0 + 1.0).into();
    assert_eq!(post(&other_step).status, 409);
    other_step["temps_final_s"] = other["temps_final_s"].clone();
    let advanced = post(&other_step);
    assert_eq!(advanced.status, 200);
    assert_eq!(read_header(advanced.body_bytes.as_ref().unwrap())["celeris_frame"], 1);
    other_step["ouvrages"] = serde_json::json!([]);
    assert_eq!(post(&other_step).status, 400);
}

#[test]
fn solver_flatbed_20probes_et_export_olaflow_case_integration_v4() {
    // 1. T6-API : POST /api/solver/flatbed-20probes (conservation spectrale 20 sondes sans réflexion)
    let r_bench = dispatch_http("POST", "/api/solver/flatbed-20probes", b"{}", &data_houle_dir());
    assert_eq!(r_bench.status, 200, "{}", r_bench.body);
    let jb: serde_json::Value = serde_json::from_str(&r_bench.body).unwrap();
    let sondes = jb["sondes"].as_array().unwrap();
    assert_eq!(sondes.len(), 20);
    assert_eq!(sondes[0]["label"], "G01");
    assert_eq!(sondes[19]["label"], "G20");
    assert!(jb["en_bonne_position"].as_bool().unwrap());
    assert!(jb["dispersion_inter_sondes_hm0_pct"].as_f64().unwrap() <= 1.2);
    assert!(jb["derive_energie_g1_gn_pct"].as_f64().unwrap().abs() <= 2.0);
    assert!(jb["coeff_reflexion_kr"].as_f64().unwrap() <= 0.025);

    // 2. T7-API : POST /api/export/olaflow-case (bundle complet OpenFOAM / olaFlow)
    let req_ola = serde_json::json!({
        "project_name": "Digue Djen Djen VOF",
        "hm0_large_m": 7.6,
        "tp_s": 14.2,
        "dir_houle_deg": 10.0,
        "profondeur_large_m": 28.0,
        "niveau_eau_zh_m": 0.40,
        "largeur_domaine_x_m": 240.0,
        "longueur_domaine_z_m": 720.0,
        "dn50_carapace_m": 2.40,
        "porosite_carapace": 0.40,
        "cot_alpha": 2.0,
        "cote_crete_m": 9.5
    });
    let r_ola = dispatch_http(
        "POST",
        "/api/export/olaflow-case",
        req_ola.to_string().as_bytes(),
        &data_houle_dir(),
    );
    assert_eq!(r_ola.status, 200, "{}", r_ola.body);
    let jo: serde_json::Value = serde_json::from_str(&r_ola.body).unwrap();
    assert_eq!(jo["project_slug"], "digue-djen-djen-vof");
    let files = jo["files"].as_array().unwrap();
    let paths: Vec<&str> = files.iter().filter_map(|f| f["relative_path"].as_str()).collect();
    for expected in [
        "system/controlDict",
        "system/fvSchemes",
        "system/fvSolution",
        "system/blockMeshDict",
        "system/snappyHexMeshDict",
        "constant/porosityDict",
        "constant/waveDict",
    ] {
        assert!(paths.contains(&expected), "manquant: {expected}");
    }
}
