use std::path::PathBuf;

use lem_engine::dto::{
    CatalogResponse, EngineeringCalculationOutcome, ErrorResponse, FroudeEvaluateResponse,
    HealthResponse, ProvenanceMarker, WaveSpectrumResponse,
};
use lem_engine::routes::dispatch_http;
use lem_engine::server::{EngineConfig, serve};
use lem_engine::ws::compute_accept_key;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};

fn data_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../data/houle")
}

#[test]
fn health_returns_capabilities() {
    let reply = dispatch_http("GET", "/api/health", b"", &data_dir());
    assert_eq!(reply.status, 200);
    let parsed: HealthResponse = serde_json::from_str(&reply.body).expect("health json");
    assert_eq!(parsed.status, "ok");
    assert_eq!(parsed.service, "lem-engine");
    assert!(parsed.capabilities.contains(&"catalog".to_string()));
    assert!(parsed.capabilities.contains(&"froude".to_string()));
    assert!(parsed.capabilities.contains(&"wave-spectrum".to_string()));
    assert!(parsed.capabilities.contains(&"ws".to_string()));
}

#[test]
fn catalog_exposes_a0_to_a8_and_algerian_sites_including_larhat_metadata() {
    let reply = dispatch_http("GET", "/api/catalog", b"", &data_dir());
    assert_eq!(reply.status, 200, "body={}", reply.body);
    let parsed: CatalogResponse = serde_json::from_str(&reply.body).expect("catalog json");

    let codes: Vec<&str> = parsed
        .djen_djen_essais
        .iter()
        .map(|e| e.code.as_str())
        .collect();
    assert_eq!(
        codes,
        vec!["A-0", "A-1", "A-2", "A-3", "A-4", "A-5", "A-6", "A-7", "A-8"]
    );

    let site_ids: Vec<&str> = parsed.sites.iter().map(|s| s.id.as_str()).collect();
    for required in ["bouismail", "alger", "arzew", "djendjen", "benihaoua"] {
        assert!(site_ids.contains(&required), "missing site {required}");
    }

    let bouismail = parsed
        .sites
        .iter()
        .find(|s| s.id == "bouismail")
        .expect("bouismail");
    assert_eq!(bouismail.provenance.niveau, ProvenanceMarker::Fichier);
    assert!(bouismail.provenance.presentable);
    assert!(!bouismail.return_levels.is_empty());

    let larhat = parsed.sites.iter().find(|s| s.id == "larhat").expect("larhat");
    assert!(larhat.has_netcdf);
    assert!(larhat.return_levels.is_empty());
    assert_eq!(larhat.provenance.niveau, ProvenanceMarker::NonVerifie);
    assert!(!larhat.provenance.presentable);
}

#[test]
fn froude_control_case_and_incomplete_outcomes() {
    // Cas de contrôle 1:60 : (9.60 m, 14.20 s) -> (0.160 m, 1.833 s)
    let payload = serde_json::json!({
        "scale_denominator": 60.0,
        "basin_length_m": 36.3,
        "basin_width_m": 26.0,
        "water_depth_modele_m": 1.0,
        "parois": "Reflechissantes",
        "hm0_reel_m": 9.60,
        "tp_reel_s": 14.20
    });
    let reply = dispatch_http(
        "POST",
        "/api/froude/evaluate",
        payload.to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(reply.status, 200, "body={}", reply.body);
    let parsed: FroudeEvaluateResponse = serde_json::from_str(&reply.body).expect("froude json");
    assert!((parsed.bilan.hm0_modele_m - 0.160).abs() < 1e-3);
    assert!((parsed.bilan.tp_modele_s - 1.833).abs() < 1e-3);
    assert!(!parsed.flags.wave_breaking);
    assert!(!parsed.flags.surface_tension);
    assert!(!parsed.flags.bd_low);

    // Sans entrées explicites pour EurOtop / Van der Meer -> Incomplete avec manques réels
    match parsed.eurotop {
        EngineeringCalculationOutcome::Incomplete { manques } => {
            assert!(!manques.is_empty());
        }
        EngineeringCalculationOutcome::Computed { .. } => {
            panic!("EurOtop ne doit pas inventer des entrées manquantes");
        }
    }
    match parsed.van_der_meer {
        EngineeringCalculationOutcome::Incomplete { manques } => {
            assert!(!manques.is_empty());
        }
        EngineeringCalculationOutcome::Computed { .. } => {
            panic!("Van der Meer ne doit pas inventer des entrées manquantes");
        }
    }
}

#[test]
fn froude_with_full_inputs_and_scale_alert_flags() {
    let payload = serde_json::json!({
        "scale_denominator": 60.0,
        "basin_length_m": 36.3,
        "basin_width_m": 1.0,
        "water_depth_modele_m": 0.18,
        "hm0_reel_m": 9.60,
        "tp_reel_s": 14.20,
        "tm_minus_1_0_reel_s": 12.83,
        "tm_reel_s": 11.0,
        "cot_alpha": 3.0,
        "revanche_m": 6.0,
        "dn50_m": 2.0,
        "cube_m": 3.0,
        "delta": 1.4,
        "n_vagues": 3000.0,
        "sd_admissible": 2.0,
        "permeabilite": 0.4,
        "q_admissible_l_s_m": 10.0,
        "revetement": "Cubes",
        "provenance_entrees": {
            "rc": "[NV]"
        }
    });
    let reply = dispatch_http(
        "POST",
        "/api/froude/evaluate",
        payload.to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(reply.status, 200, "body={}", reply.body);
    let parsed: FroudeEvaluateResponse = serde_json::from_str(&reply.body).expect("froude json");

    // 0.16 / 0.18 = 0.888 >= 0.78 -> wave_breaking, 1.0 / (3/60) = 20 < 25 -> bd_low
    assert!(parsed.flags.wave_breaking);
    assert!(parsed.flags.bd_low);

    match parsed.eurotop {
        EngineeringCalculationOutcome::Computed { result, manques } => {
            assert!(manques.is_empty());
            assert!(result.valeur.is_finite() && result.valeur >= 0.0);
            // rc marqué [NV] -> résultat non présentable
            assert!(!result.presentable);
            assert_eq!(result.provenance.niveau, ProvenanceMarker::NonVerifie);
        }
        EngineeringCalculationOutcome::Incomplete { manques } => {
            panic!("EurOtop devait calculer : {manques:?}");
        }
    }

    match parsed.van_der_meer {
        EngineeringCalculationOutcome::Computed { result, .. } => {
            assert!(result.valeur.is_finite() && result.valeur > 0.0);
            assert!(result.presentable);
        }
        EngineeringCalculationOutcome::Incomplete { manques } => {
            panic!("Van der Meer devait calculer : {manques:?}");
        }
    }
}

#[test]
fn wave_spectrum_generates_configurable_jonswap_components() {
    let payload = serde_json::json!({
        "scale_denominator": 60.0,
        "water_depth_modele_m": 1.0,
        "basin_length_m": 36.3,
        "basin_width_m": 26.0,
        "parois": "Reflechissantes",
        "hm0_reel_m": 9.60,
        "tp_reel_s": 14.20,
        "gamma": 3.3,
        "direction_deg": 0.0,
        "kr": 0.85,
        "nb_composantes": 48
    });
    let reply = dispatch_http(
        "POST",
        "/api/wave/spectrum",
        payload.to_string().as_bytes(),
        &data_dir(),
    );
    assert_eq!(reply.status, 200, "body={}", reply.body);
    let parsed: WaveSpectrumResponse = serde_json::from_str(&reply.body).expect("spectrum json");
    assert_eq!(parsed.composantes.len(), 48);
    assert!((parsed.kr - 0.85).abs() < 1e-12);
    assert!((parsed.hm0_modele_m - 0.160).abs() < 1e-3);
    assert!((parsed.tp_modele_s - 1.833).abs() < 1e-3);
    assert!((parsed.hm0_reconstitue_m - parsed.hm0_modele_m).abs() / parsed.hm0_modele_m < 0.15);
    assert!(parsed.longueur_onde_pic_modele_m > 0.0);
}

fn synth_dispersive_wave_probes(
    probes_x_m: &[f64],
    dt_s: f64,
    n: usize,
    depth_m: f64,
    hm0_inc: f64,
    tp_s: f64,
    kr_true: f64,
    noise_amp: f64,
) -> Vec<Vec<f64>> {
    let f_peak = 1.0 / tp_s;
    let nf = 25usize;
    let freqs: Vec<f64> = (0..nf).map(|j| 0.31 + (j as f64) * 0.047).collect();
    let weights: Vec<f64> = freqs
        .iter()
        .map(|&f| {
            let sigma = if f <= f_peak { 0.07 } else { 0.09 };
            let r = (-((f / f_peak - 1.0).powi(2)) / (2.0 * sigma * sigma)).exp();
            (f.powi(-5) * (-1.25 * (f_peak / f).powi(4)).exp() * 3.3_f64.powf(r)).sqrt()
        })
        .collect();
    let w2_sum: f64 = weights.iter().map(|w| w * w).sum();
    let amp_scale = (2.0 * (hm0_inc / 4.0).powi(2) / w2_sum).sqrt();
    let wall_x = 34.8_f64;

    let k_vals: Vec<f64> = freqs
        .iter()
        .map(|&f| lem_physics::houle::resoudre_k(1.0 / f, depth_m).unwrap())
        .collect();
    let inc0: Vec<f64> = (0..n)
        .map(|ti| {
            let t = (ti as f64) * dt_s;
            freqs
                .iter()
                .enumerate()
                .map(|(j, &f)| {
                    let omega = std::f64::consts::TAU * f;
                    let amp = weights[j] * amp_scale;
                    let phi = (j as f64) * 1.73;
                    amp * (k_vals[j] * probes_x_m[0] - omega * t + phi).cos()
                })
                .sum::<f64>()
        })
        .collect();
    let mean0 = inc0.iter().sum::<f64>() / (n as f64);
    let var0 = inc0.iter().map(|&v| (v - mean0).powi(2)).sum::<f64>() / (n as f64);
    let norm = if var0 > 1e-18 {
        hm0_inc / (4.0 * var0.sqrt())
    } else {
        1.0
    };

    probes_x_m
        .iter()
        .enumerate()
        .map(|(p_idx, &x)| {
            (0..n)
                .map(|ti| {
                    let t = (ti as f64) * dt_s;
                    let mut eta = 0.0_f64;
                    for (j, &f) in freqs.iter().enumerate() {
                        let k = k_vals[j];
                        let omega = std::f64::consts::TAU * f;
                        let amp = weights[j] * amp_scale * norm;
                        let phi = (j as f64) * 1.73;
                        eta += amp * (k * x - omega * t + phi).cos();
                        eta += kr_true * amp * (k * (2.0 * wall_x - x) - omega * t + phi).cos();
                    }
                    if noise_amp > 0.0 {
                        let jitter = ((ti * 71 + p_idx * 193) as f64 * 0.618_033_9).sin();
                        eta += noise_amp * jitter;
                    }
                    eta
                })
                .collect()
        })
        .collect()
}

#[test]
fn m2_mansard_funke_recovers_synthetic_kr_hm0_and_masks_singularities() {
    let bad = dispatch_http("POST", "/api/jumeau/mansard-funke", b"{bad", &data_dir());
    assert_eq!(bad.status, 400);

    // < 3 sondes => 400
    let two_probes = serde_json::json!({
        "probes_x_m": [10.0, 10.3],
        "dt_s": 0.05,
        "eta_series": [vec![0.0; 32], vec![0.0; 32]],
        "water_depth_m": 1.0
    });
    assert_eq!(
        dispatch_http(
            "POST",
            "/api/jumeau/mansard-funke",
            two_probes.to_string().as_bytes(),
            &data_dir()
        )
        .status,
        400
    );

    let probes_3 = [10.0, 10.27, 10.71];
    let dt_s = 0.05;
    let n = 2048;
    let depth_m = 1.0;
    let hm0_target = 0.16;
    let tp_s = 1.80;

    for &kr_true in &[0.0, 0.25, 0.50, 0.85, 1.0] {
        let eta_series =
            synth_dispersive_wave_probes(&probes_3, dt_s, n, depth_m, hm0_target, tp_s, kr_true, 0.0);
        let req = serde_json::json!({
            "probes_x_m": probes_3,
            "dt_s": dt_s,
            "eta_series": eta_series,
            "water_depth_m": depth_m,
            "f_min_hz": 0.15,
            "f_max_hz": 2.5
        });
        let reply = dispatch_http(
            "POST",
            "/api/jumeau/mansard-funke",
            req.to_string().as_bytes(),
            &data_dir(),
        );
        assert_eq!(reply.status, 200, "Kr={kr_true} body={}", reply.body);
        let body: lem_engine::dto::MansardFunkeResponse =
            serde_json::from_str(&reply.body).unwrap();
        assert!(
            (body.kr_global - kr_true).abs() < 0.01,
            "Kr={kr_true}: estimé={}",
            body.kr_global
        );
        let hm0_err = (body.hm0_inc_m - hm0_target).abs() / hm0_target;
        assert!(
            hm0_err < 0.01,
            "Kr={kr_true}: hm0_inc_m={} vs {hm0_target}",
            body.hm0_inc_m
        );
        assert_eq!(body.provenance.niveau, ProvenanceMarker::Calcule);
        assert!(body.provenance.presentable);
    }

    // 5 sondes + réflexion mixte Kr = 0.40
    let probes_5 = [10.0, 10.17, 10.41, 10.73, 11.19];
    let series_5 = synth_dispersive_wave_probes(&probes_5, dt_s, n, depth_m, hm0_target, tp_s, 0.40, 0.0);
    let r5 = dispatch_http(
        "POST",
        "/api/jumeau/mansard-funke",
        serde_json::json!({
            "probes_x_m": probes_5,
            "dt_s": dt_s,
            "eta_series": series_5,
            "water_depth_m": depth_m,
            "f_min_hz": 0.15,
            "f_max_hz": 2.5
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(r5.status, 200);
    let b5: lem_engine::dto::MansardFunkeResponse = serde_json::from_str(&r5.body).unwrap();
    assert!((b5.kr_global - 0.40).abs() < 0.005);

    // Masquage des singularités k·Δx = nπ (espacement régulier 0.5 m)
    let singular_probes = [10.0, 10.5, 11.0];
    let s_sing =
        synth_dispersive_wave_probes(&singular_probes, dt_s, n, depth_m, hm0_target, tp_s, 0.35, 0.0);
    let r_sing = dispatch_http(
        "POST",
        "/api/jumeau/mansard-funke",
        serde_json::json!({
            "probes_x_m": singular_probes,
            "dt_s": dt_s,
            "eta_series": s_sing,
            "water_depth_m": depth_m,
            "f_min_hz": 0.2,
            "f_max_hz": 2.5
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_sing.status, 200);
    let b_sing: lem_engine::dto::MansardFunkeResponse = serde_json::from_str(&r_sing.body).unwrap();
    assert!(!b_sing.singular_masked_bins.is_empty());

    // Signal plat nul => pas de NaN
    let r_zero = dispatch_http(
        "POST",
        "/api/jumeau/mansard-funke",
        serde_json::json!({
            "probes_x_m": probes_3,
            "dt_s": dt_s,
            "eta_series": [vec![0.0; 64], vec![0.0; 64], vec![0.0; 64]],
            "water_depth_m": depth_m
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_zero.status, 200);
    let b_zero: lem_engine::dto::MansardFunkeResponse = serde_json::from_str(&r_zero.body).unwrap();
    assert_eq!(b_zero.kr_global, 0.0);
    assert_eq!(b_zero.hm0_inc_m, 0.0);
}

#[test]
fn m2_calibrate_evaluates_phase_a_and_accepts_csv_payload() {
    let probes = [10.0, 10.27, 10.71];
    let dt_s = 0.05;
    let n = 2048;
    let depth_m = 1.0;
    let hm0_target = 0.16;
    let tp_target = 1.80;

    let series = synth_dispersive_wave_probes(&probes, dt_s, n, depth_m, hm0_target, tp_target, 0.36, 0.0);
    let cal_ok = dispatch_http(
        "POST",
        "/api/jumeau/calibrate",
        serde_json::json!({
            "eta_series": series,
            "dt_s": dt_s,
            "probes_x_m": probes,
            "water_depth_m": depth_m,
            "target_hs_m": hm0_target,
            "target_tp_s": tp_target,
            "gamma": 3.3,
            "f_min_hz": 0.15,
            "f_max_hz": 2.5,
            "case_code": "A6"
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(cal_ok.status, 200, "body={}", cal_ok.body);
    let body_ok: lem_engine::dto::CalibrateJumeauResponse =
        serde_json::from_str(&cal_ok.body).unwrap();
    assert!(body_ok.residuals.within_3pct, "res={:?}", body_ok.residuals);
    assert!((body_ok.calibrated_kr - 0.36).abs() < 0.02);
    assert!(body_ok.provenance.source.contains("A6"));

    // Calibration depuis CSV point-virgule en centimètres
    let mut csv = String::from("t_s;s1_cm;s2_cm;s3_cm\n");
    for i in 0..n {
        csv.push_str(&format!(
            "{:.4};{:.4};{:.4};{:.4}\n",
            (i as f64) * dt_s,
            series[0][i] * 100.0,
            series[1][i] * 100.0,
            series[2][i] * 100.0
        ));
    }
    let cal_csv = dispatch_http(
        "POST",
        "/api/jumeau/calibrate",
        serde_json::json!({
            "raw_payload": csv,
            "format": "csv",
            "unit": "cm",
            "probes_x_m": probes,
            "water_depth_m": depth_m,
            "target_hs_m": hm0_target * 0.95,
            "target_tp_s": tp_target,
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(cal_csv.status, 200, "body={}", cal_csv.body);
    let body_csv: lem_engine::dto::CalibrateJumeauResponse =
        serde_json::from_str(&cal_csv.body).unwrap();
    assert!(!body_csv.residuals.within_3pct);
    assert!(body_csv.residuals.delta_hm0_pct > 3.0);

    // Série trop courte (< 16 points) => 400
    let short_cal = dispatch_http(
        "POST",
        "/api/jumeau/calibrate",
        serde_json::json!({
            "eta_series": [vec![0.0; 8], vec![0.0; 8], vec![0.0; 8]],
            "dt_s": dt_s,
            "probes_x_m": probes,
            "water_depth_m": depth_m,
            "target_hs_m": hm0_target,
            "target_tp_s": tp_target,
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(short_cal.status, 400);
}

#[test]
fn m2_ingest_parses_delimiters_ekinox_json_and_netcdf() {
    // CSV `;` en cm avec virgule décimale et commentaires
    let r_csv = dispatch_http(
        "POST",
        "/api/ingest/parse",
        serde_json::json!({
            "filename": "essai_a6.csv",
            "format": "csv",
            "unit": "cm",
            "payload": "# commentaire LEM\nt_s;S1_cm;S2_cm;S3_cm\n0,00;1,50;-0,50;0,25\n0,05;2,00;0,00;1,00\n0,10;1,00;0,50;0,75\n",
            "probes_x_m": [10.0, 10.27, 10.71]
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_csv.status, 200, "body={}", r_csv.body);
    let b_csv: lem_engine::dto::IngestParseResponse = serde_json::from_str(&r_csv.body).unwrap();
    assert_eq!(b_csv.detected_format, lem_engine::dto::DetectedIngestFormat::Csv);
    assert!((b_csv.dt_s - 0.05).abs() < 1e-9);
    assert_eq!(b_csv.sample_count, 3);
    assert!((b_csv.probes[0].values_m[0] - 0.015).abs() < 1e-9);
    assert_eq!(b_csv.probes[0].x_m, Some(10.0));
    assert_eq!(b_csv.provenance.niveau, ProvenanceMarker::Mesure);

    // CSV `,` en mm + TSV `\t` en m
    let r_mm = dispatch_http(
        "POST",
        "/api/ingest/parse",
        serde_json::json!({
            "format": "csv",
            "unit": "mm",
            "payload": "t_s,p1,p2,p3\n0.0,15.0,10.0,5.0\n0.1,25.0,15.0,10.0\n"
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_mm.status, 200);
    let b_mm: lem_engine::dto::IngestParseResponse = serde_json::from_str(&r_mm.body).unwrap();
    assert!((b_mm.probes[0].values_m[0] - 0.015).abs() < 1e-9);

    let r_tsv = dispatch_http(
        "POST",
        "/api/ingest/parse",
        serde_json::json!({
            "format": "tsv",
            "unit": "m",
            "payload": "t_s\tp1\tp2\tp3\n0.0\t0.02\t0.01\t-0.01\n0.05\t0.03\t0.02\t0.00\n"
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_tsv.status, 200);

    // Ekinox V4 entrelacé (EKF_EULER sans heaveM + SHIP_MOTION avec statut entre guillemets)
    let ekinox_v4 = "\
timestampUs,logType,status,rollDeg,pitchDeg,heaveM,surgeM,swayM
1000000,EKF_EULER,\"0x00000003 (SOLUTION_COMPUTED, ATTITUDE_VALID)\",0.12,-0.04,,,
1020000,SHIP_MOTION,\"0x00000001 (HEAVE_VALID, OUTPUT)\",,,0.042,0.011,-0.004
1060000,SHIP_MOTION,\"0x00000001 (HEAVE_VALID, OUTPUT)\",,,-0.018,0.005,0.002
1100000,SHIP_MOTION,\"0x00000001 (HEAVE_VALID, OUTPUT)\",,,0.025,-0.003,0.001
";
    let r_ek = dispatch_http(
        "POST",
        "/api/ingest/parse",
        serde_json::json!({
            "filename": "telemetry.csv",
            "format": "ekinox-csv",
            "payload": ekinox_v4
        })
        .to_string()
        .as_bytes(),
        &data_dir(),
    );
    assert_eq!(r_ek.status, 200, "body={}", r_ek.body);
    let b_ek: lem_engine::dto::IngestParseResponse = serde_json::from_str(&r_ek.body).unwrap();
    assert_eq!(b_ek.detected_format, lem_engine::dto::DetectedIngestFormat::Ekinox);
    assert_eq!(b_ek.sample_count, 3, "les lignes EKF_EULER sans heaveM ne doivent pas générer de 0.0");
    assert!((b_ek.probes[0].values_m[0] - 0.042).abs() < 1e-9);

    // JSON data/houle (extremes_results.json + bouismail_profiles.json) & NetCDF confinés
    for (rel_path, expected_fmt, expected_prov) in [
        (
            "extremes_results.json",
            lem_engine::dto::DetectedIngestFormat::Json,
            ProvenanceMarker::Fichier,
        ),
        (
            "bouismail_profiles.json",
            lem_engine::dto::DetectedIngestFormat::Json,
            ProvenanceMarker::Fichier,
        ),
        (
            "bouismail_2024_01.nc",
            lem_engine::dto::DetectedIngestFormat::Netcdf,
            ProvenanceMarker::Fichier,
        ),
        (
            "tmp/larhat_1985_1994.nc",
            lem_engine::dto::DetectedIngestFormat::Netcdf,
            ProvenanceMarker::NonVerifie,
        ),
    ] {
        let r = dispatch_http(
            "POST",
            "/api/ingest/parse",
            serde_json::json!({ "path": rel_path }).to_string().as_bytes(),
            &data_dir(),
        );
        assert_eq!(r.status, 200, "{rel_path}: {}", r.body);
        let parsed: lem_engine::dto::IngestParseResponse = serde_json::from_str(&r.body).unwrap();
        assert_eq!(parsed.detected_format, expected_fmt);
        assert_eq!(parsed.provenance.niveau, expected_prov);
        assert!(parsed.time_s.iter().all(|v| v.is_finite()));
        for p in &parsed.probes {
            assert!(p.values_m.iter().all(|v| v.is_finite()));
        }
        if rel_path.contains("larhat") {
            assert_eq!(parsed.metadata.get("masked_all"), Some(&serde_json::json!(true)));
            assert_eq!(parsed.sample_count, 0);
        } else if rel_path.contains("bouismail_2024_01.nc") {
            assert_eq!(parsed.metadata.get("masked_all"), Some(&serde_json::json!(false)));
            assert!(parsed.sample_count > 0);
        }
    }

    // Traversée de chemin refusée (403) + fichier absent (404) + garbage CSV (400) + dt_s négatif (400)
    assert_eq!(
        dispatch_http(
            "POST",
            "/api/ingest/parse",
            serde_json::json!({ "path": "../Cargo.toml" }).to_string().as_bytes(),
            &data_dir(),
        )
        .status,
        403
    );
    assert_eq!(
        dispatch_http(
            "POST",
            "/api/ingest/parse",
            serde_json::json!({ "path": "inexistant.nc" }).to_string().as_bytes(),
            &data_dir(),
        )
        .status,
        404
    );
    assert_eq!(
        dispatch_http(
            "POST",
            "/api/ingest/parse",
            serde_json::json!({ "format": "csv", "payload": "a;b\nfoo;bar\n" })
                .to_string()
                .as_bytes(),
            &data_dir(),
        )
        .status,
        400
    );
    assert_eq!(
        dispatch_http(
            "POST",
            "/api/ingest/parse",
            serde_json::json!({ "format": "csv", "dt_s": -0.05, "payload": "t;a\n0;1\n" })
                .to_string()
                .as_bytes(),
            &data_dir(),
        )
        .status,
        400
    );
}

#[test]
fn froude_rejects_negative_effective_depth_and_spectrum_validates_gamma() {
    let neg_depth = serde_json::json!({
        "scale_denominator": 60.0,
        "basin_length_m": 34.8,
        "basin_width_m": 25.0,
        "water_depth_modele_m": 0.50,
        "hm0_reel_m": 9.60,
        "tp_reel_s": 14.20,
        "niveau_eau_reel_m": -40.0
    });
    assert_eq!(
        dispatch_http(
            "POST",
            "/api/froude/evaluate",
            neg_depth.to_string().as_bytes(),
            &data_dir(),
        )
        .status,
        400
    );

    let bad_gamma = serde_json::json!({
        "scale_denominator": 60.0,
        "basin_length_m": 34.8,
        "basin_width_m": 25.0,
        "water_depth_modele_m": 0.90,
        "hm0_reel_m": 9.60,
        "tp_reel_s": 14.20,
        "gamma": 8.2
    });
    assert_eq!(
        dispatch_http(
            "POST",
            "/api/wave/spectrum",
            bad_gamma.to_string().as_bytes(),
            &data_dir(),
        )
        .status,
        400
    );
}

#[test]
fn tcp_http_cors_and_ws_handshake_and_origin_enforcement() {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("runtime");

    rt.block_on(async {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let addr = listener.local_addr().unwrap();
        let cfg = EngineConfig {
            data_dir: data_dir(),
            allowed_origins: Vec::new(),
        };
        let server_task = tokio::spawn(async move {
            let _ = serve(listener, cfg).await;
        });

        // 1. Disallowed OPTIONS preflight -> 403 without CORS grant
        {
            let mut s = TcpStream::connect(addr).await.unwrap();
            s.write_all(
                b"OPTIONS /api/health HTTP/1.1\r\nHost: localhost\r\nOrigin: https://evil.example\r\n\r\n",
            )
            .await
            .unwrap();
            let mut resp = String::new();
            s.read_to_string(&mut resp).await.unwrap();
            assert!(resp.starts_with("HTTP/1.1 403 Forbidden"), "resp={resp}");
            assert!(!resp.contains("Access-Control-Allow-Origin"));
            assert!(resp.contains("X-Content-Type-Options: nosniff"));
        }

        // 2. Allowed localhost GET /api/health -> echoes Origin
        {
            let mut s = TcpStream::connect(addr).await.unwrap();
            s.write_all(
                b"GET /api/health HTTP/1.1\r\nHost: localhost\r\nOrigin: http://localhost:5173\r\n\r\n",
            )
            .await
            .unwrap();
            let mut resp = String::new();
            s.read_to_string(&mut resp).await.unwrap();
            assert!(resp.starts_with("HTTP/1.1 200 OK"), "resp={resp}");
            assert!(resp.contains("Access-Control-Allow-Origin: http://localhost:5173\r\n"));
            assert!(resp.contains("Vary: Origin\r\n"));
        }

        // 3. Disallowed Origin on /ws -> 403 BEFORE upgrade
        {
            let mut s = TcpStream::connect(addr).await.unwrap();
            s.write_all(
                b"GET /ws HTTP/1.1\r\nHost: localhost\r\nOrigin: https://evil.example\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
            )
            .await
            .unwrap();
            let mut resp = String::new();
            s.read_to_string(&mut resp).await.unwrap();
            assert!(resp.starts_with("HTTP/1.1 403 Forbidden"), "resp={resp}");
            let body_start = resp.find("\r\n\r\n").unwrap() + 4;
            let err: ErrorResponse = serde_json::from_str(&resp[body_start..]).unwrap();
            assert_eq!(err.error, "origin_forbidden");
        }

        // 4. Allowed Origin on /ws -> 101 Switching Protocols + hello + ping->pong
        {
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
            assert!(head.starts_with("HTTP/1.1 101 Switching Protocols"), "head={head}");
            let expected_accept = compute_accept_key("dGhlIHNhbXBsZSBub25jZQ==");
            assert!(head.contains(&format!("Sec-WebSocket-Accept: {expected_accept}")));

            // Read unmasked server hello frame (RFC 6455, incluant longueurs étendues >= 126)
            let hello = read_ws_json_frame(&mut reader).await;
            assert_eq!(hello["type"], "hello");

            // Send masked client ping JSON frame: {"type":"ping"}
            send_masked_ws_frame(reader.get_mut(), true, 0x1, br#"{"type":"ping"}"#).await;

            let pong = read_ws_json_frame(&mut reader).await;
            assert_eq!(pong["type"], "pong");
        }

        server_task.abort();
    });
}

async fn read_ws_json_frame(reader: &mut BufReader<TcpStream>) -> serde_json::Value {
    let mut hdr = [0u8; 2];
    reader.read_exact(&mut hdr).await.unwrap();
    assert_eq!(hdr[0] & 0x0F, 0x1, "attendu frame texte WS, reçu {:02x}", hdr[0]);
    let len_code = hdr[1] & 0x7F;
    let len: usize = match len_code {
        0..=125 => len_code as usize,
        126 => {
            let mut ext = [0u8; 2];
            reader.read_exact(&mut ext).await.unwrap();
            u16::from_be_bytes(ext) as usize
        }
        _ => {
            let mut ext = [0u8; 8];
            reader.read_exact(&mut ext).await.unwrap();
            u64::from_be_bytes(ext) as usize
        }
    };
    let mut payload = vec![0u8; len];
    reader.read_exact(&mut payload).await.unwrap();
    serde_json::from_slice(&payload).unwrap()
}

async fn send_masked_ws_frame(stream: &mut TcpStream, fin: bool, opcode: u8, payload: &[u8]) {
    let mask = [0x12u8, 0x34, 0x56, 0x78];
    let b0 = (if fin { 0x80 } else { 0x00 }) | (opcode & 0x0F);
    let mut out = vec![b0];
    let len = payload.len();
    if len < 126 {
        out.push(0x80 | (len as u8));
    } else {
        out.push(0x80 | 126);
        out.extend_from_slice(&(len as u16).to_be_bytes());
    }
    out.extend_from_slice(&mask);
    for (i, &b) in payload.iter().enumerate() {
        out.push(b ^ mask[i % 4]);
    }
    stream.write_all(&out).await.unwrap();
    stream.flush().await.unwrap();
}

#[test]
fn ws_fragmented_frames_subscribe_wave_and_calibration_progress() {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("runtime");

    rt.block_on(async {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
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
        assert!(head.starts_with("HTTP/1.1 101 Switching Protocols"), "head={head}");

        let hello = read_ws_json_frame(&mut reader).await;
        assert_eq!(hello["type"], "hello");
        let caps = hello["capabilities"].as_array().unwrap();
        assert!(caps.iter().any(|v| v == "calibrate"));
        assert!(caps.iter().any(|v| v == "ingest"));

        // Envoi d'une requête subscribeWave sur deux trames WS fragmentées (!FIN opcode 0x1 + FIN opcode 0x0).
        let sub_json = br#"{"type":"subscribeWave","interval_ms":50,"probes_x_m":[10.0,15.0]}"#;
        let split = sub_json.len() / 2;
        send_masked_ws_frame(reader.get_mut(), false, 0x1, &sub_json[..split]).await;
        send_masked_ws_frame(reader.get_mut(), true, 0x0, &sub_json[split..]).await;

        let wave_msg = tokio::time::timeout(std::time::Duration::from_secs(3), async {
            loop {
                let msg = read_ws_json_frame(&mut reader).await;
                if msg["type"] == "waveFrame" {
                    return msg;
                }
            }
        })
        .await
        .expect("waveFrame timeout");
        assert_eq!(wave_msg["probes_eta_m"].as_array().unwrap().len(), 2);

        // Déclencher POST /api/jumeau/calibrate sur le même serveur pour observer calibrationProgress sur WS.
        let series = synth_dispersive_wave_probes(&[10.0, 10.27, 10.71], 0.05, 256, 1.0, 0.16, 1.80, 0.35, 0.0);
        let cal_body = serde_json::json!({
            "eta_series": series,
            "dt_s": 0.05,
            "probes_x_m": [10.0, 10.27, 10.71],
            "water_depth_m": 1.0,
            "target_hs_m": 0.16,
            "target_tp_s": 1.80
        })
        .to_string();
        let mut http_s = TcpStream::connect(addr).await.unwrap();
        let http_req = format!(
            "POST /api/jumeau/calibrate HTTP/1.1\r\nHost: localhost\r\nOrigin: http://localhost:5173\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
            cal_body.len(),
            cal_body
        );
        http_s.write_all(http_req.as_bytes()).await.unwrap();
        let mut http_resp = String::new();
        http_s.read_to_string(&mut http_resp).await.unwrap();
        assert!(http_resp.starts_with("HTTP/1.1 200 OK"), "resp={http_resp}");

        let completed = tokio::time::timeout(std::time::Duration::from_secs(3), async {
            let mut saw_completed = false;
            for _ in 0..32 {
                let msg = read_ws_json_frame(&mut reader).await;
                if msg["type"] == "calibrationProgress" && msg["stage"] == "completed" {
                    saw_completed = msg["progress_pct"].as_f64() == Some(100.0);
                    break;
                }
            }
            saw_completed
        })
        .await
        .expect("calibrationProgress timeout");
        assert!(completed);

        send_masked_ws_frame(reader.get_mut(), true, 0x1, br#"{"type":"unsubscribeWave"}"#).await;
        server_task.abort();
    });
}
