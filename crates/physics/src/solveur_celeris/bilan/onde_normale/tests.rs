use super::*;

#[test]
fn coupe_rejet_transverse() {
    let k = resoudre_k(8., 10.).unwrap();
    let mut banc = monter_banc(&CasNormal::SansLaterales.protocole(k), k).unwrap();
    let mut profils = vec![];
    enregistrer_coupe(&banc, &mut profils).unwrap();
    assert_eq!(profils.len(), 71);
    let nx = banc.session.nx;
    banc.session.eta_rel[2 * nx - 2] = 1e-9;
    assert!(enregistrer_coupe(&banc, &mut profils).is_err());
}

#[test]
fn matrice_faces_et_interpolation_invariantes() {
    let mut ids = std::collections::HashSet::new();
    for cas in absorption::matrice_absorption() {
        let nom = cas.identifiant();
        assert!(ids.insert(nom.clone()));
        let k = resoudre_k(cas.periode as f64, PROFONDEUR_M).unwrap();
        let plan = cas.plan_canal(k);
        let mut banc = monter_banc(&plan, k).unwrap();
        let stock = banc.bilan().unwrap().volume_initial_m3;
        assert!((stock - 983040.).abs() < 1e-7, "{nom} : {stock}");
        let s = &mut banc.session;
        assert!((s.dx_m - s.dz_m).abs() < 1e-10);
        assert!((s.x_min_m + 0.5 * s.dx_m + 128.).abs() < 1e-10);
        assert!((s.z_min_m + 0.5 * s.dz_m + 192.).abs() < 1e-10);
        assert_eq!(plan.periode * plan.periodes_avant as f64, 120.);
        assert_eq!(
            s.dt_s,
            if nom.ends_with("_dt2") {
                1. / 64.
            } else {
                1. / 32.
            }
        );
        let mut centre = 0.;
        let mut masse = 0.;
        for iz in 1..s.nz - 1 {
            let d = iz as f64 * s.dz_m - plan.origine;
            let g = f64::from(s.source_gauss_z[iz]);
            centre += d * g;
            masse += g;
            let ligne = iz * s.nx;
            let amorti = d < 56. - 1e-9 || d > 384. - plan.aval + 1e-9;
            assert_eq!(s.sponge_lin[ligne + 1] > 0., amorti, "{nom} à {d}");
            assert_eq!(s.sponge_visc[ligne + 1] > 0., amorti);
            if g > 0. {
                assert!(!amorti && d < plan.troncon[0]);
            }
            if (plan.troncon[0]..=plan.troncon[1]).contains(&d) {
                assert!(!amorti);
            }
            for ix in 1..s.nx - 1 {
                let x = s.x_min_m + ix as f64 * s.dx_m;
                s.eta_rel[ligne + ix] = (x + d + 0.01 * x * d) as f32;
            }
        }
        let attendu = if nom.ends_with("_noeud") {
            80. + 0.5 * s.dz_m
        } else {
            80.
        };
        assert!((centre / masse - attendu).abs() < 1e-6, "{nom}");
        let ech = echantillonner(&banc, &plan);
        for (i, x) in [0., -32., 32.].iter().enumerate() {
            for (j, d) in [128., 144., 160., 184., 208., 224., 240., 264.]
                .iter()
                .enumerate()
            {
                assert!(
                    (ech.eta_m[i][j] - (x + d + 0.01 * x * d)).abs() < 3e-5,
                    "{nom}"
                );
            }
        }
    }
    assert_eq!(ids.len(), 33);
}

#[test]
fn spectre_harmonique_trois_periodes() {
    for periode in [6., 8., 10.] {
        let k = resoudre_k(periode, PROFONDEUR_M).unwrap();
        for hz in [32, 64] {
            let dt = 1. / hz as f64;
            let serie: Vec<_> = (0..6 * periode as usize * hz)
                .map(|i| {
                    let temps_s = 120. + i as f64 * dt;
                    let phase = TAU * temps_s / periode;
                    let axe = absorption::DISTANCES_M.map(|d| {
                        0.01 * (phase - k * d).cos() + 0.0025 * (phase + k * d + 0.83).cos() + 0.07
                    });
                    EchantillonNormal {
                        temps_s,
                        eta_m: [axe; 3],
                    }
                })
                .collect();
            let h = projeter(&serie, dt, 120., periode).unwrap();
            for i in [0, 4] {
                let (reseau, _) =
                    ajuster_reseau(&absorption::DISTANCES_M[i..i + 4], i, &h, &h, k).unwrap();
                assert!((reseau.kr_apparent.unwrap() - 0.25).abs() < 1e-12);
                assert!(reseau.determinant_normalise > 0.93);
                assert!(reseau.residu_relatif < 1e-12);
            }
            assert!(projeter(&serie, dt, 120., periode + 1.).is_err());
        }
    }
}

#[test]
fn profil_axial_separe_la_raie_courte_des_ondes_longues() {
    let k = resoudre_k(PERIODE_S, PROFONDEUR_M).unwrap();
    for sens in [-1., 1.] {
        for a in [0., 0.002] {
            let axe = (1..72)
                .map(|i| {
                    let z = i as f64 * DS;
                    Complexe::from_polar(0.01, -k * z + 0.87)
                        .add(Complexe::from_polar(0.0025, k * z - 0.1))
                        .add(Complexe::from_polar(a, sens * TAU * 0.375 * i as f64))
                })
                .collect();
            let p = analyser_profil(axe, DS, k, &CasNormal::SansLaterales.protocole(k)).unwrap();
            if a == 0. {
                assert!(p.amplitude_courte_m < 1e-14);
            } else {
                assert!((p.pic_court_mailles - 8. / 3.).abs() < 0.01);
                assert!((p.amplitude_courte_m - a).abs() < 1e-6);
            }
        }
    }
}

#[test]
fn onde_plane_sans_absorption_laterale_reste_uniforme_en_largeur() {
    let k = resoudre_k(PERIODE_S, PROFONDEUR_M).unwrap();
    let mut banc = monter_banc(&CasNormal::SansLaterales.protocole(k), k).unwrap();
    banc.avancer_banc(128).unwrap();
    let s = banc.session();
    assert!(s.eta_rel.iter().any(|v| v.abs() > 1e-4));
    for champ in [&s.eta_rel, &s.pz, &s.px] {
        let mut ecart = 0_f32;
        for ligne in champ.chunks_exact(s.nx).skip(1).take(s.nz - 2) {
            for &v in &ligne[1..s.nx - 1] {
                ecart = ecart.max((v - ligne[s.nx / 2]).abs());
            }
        }
        assert!(
            ecart < 1e-8,
            "écart absolu entre axe et colonne : {ecart:e}"
        );
    }
    assert!(s.px.iter().all(|p| p.abs() < 1e-8));
}

fn ondes(incident: f64, retour: f64, dt: f64) -> Vec<EchantillonNormal> {
    let k = resoudre_k(PERIODE_S, PROFONDEUR_M).unwrap();
    (0..(PERIODES_BLOC as f64 * PERIODE_S / dt) as usize)
        .map(|i| {
            let t = 96. + i as f64 * dt;
            let wt = TAU * t / PERIODE_S;
            let v = SONDES_M.map(|z| {
                0.07 + incident * (wt - k * z + 0.36).cos()
                    + retour * (wt + k * z - 0.81).cos()
                    + 0.005 * (2. * wt - 2. * k * z).sin()
            });
            EchantillonNormal {
                temps_s: t,
                eta_m: [v; 3],
            }
        })
        .collect()
}

#[test]
fn separation_complexe_et_phase_sur_les_deux_reseaux() {
    let k = resoudre_k(PERIODE_S, PROFONDEUR_M).unwrap();
    for dt in [0.0625, 0.03125] {
        for ar in [0., 0.003, 0.01] {
            let z = projeter(&ondes(0.01, ar, dt), dt, 96., PERIODE_S).unwrap();
            for i in [0, 4] {
                let (r, a) = ajuster_reseau(&SONDES_M[i..i + 4], i, &z, &z, k).unwrap();
                assert!(r.refus.is_empty());
                let attendu = Complexe::from_polar(0.01, 0.36 - k * SONDES_M[i]);
                assert!(a.sub(attendu).module() < 1e-13);
                assert!((r.amplitude_retour_m - ar).abs() < 1e-13);
                assert!((r.kr_apparent.unwrap() - ar / 0.01).abs() < 1e-12);
                assert!(r.residu_relatif < 1e-12);
            }
        }
    }
}

#[test]
fn rejet_des_faux_coefficients() {
    let k = resoudre_k(PERIODE_S, PROFONDEUR_M).unwrap();
    let z = projeter(&ondes(0.01, 0.003, 0.0625), 0.0625, 96., PERIODE_S).unwrap();
    let verifier = |a: &Harmoniques, b: &Harmoniques, motif| {
        let (r, _) = ajuster_reseau(&SONDES_M[..4], 0, a, b, k).unwrap();
        assert!(r.refus.contains(&motif), "{r:?}");
        assert_eq!(r.kr_apparent, None);
    };
    let nul = [[Complexe::new(0., 0.); 8]; 3];
    verifier(&nul, &nul, "incident_faible");
    verifier(&nul, &z, "transitoire");
    let mut t = z;
    t[2][0].re += 0.005;
    verifier(&z, &t, "transverse");
    let mut p = z;
    for l in &mut p {
        l[2].im += 0.01;
    }
    verifier(&p, &p, "ajustement");
    assert!(ajuster_reseau(&[0., PI / k, TAU / k], 0, &z, &z, k).is_err());
    let (mauvais, _) = ajuster_reseau(&[0., 1., 2., 3.], 0, &z, &z, k).unwrap();
    assert!(mauvais.refus.contains(&"geometrie"));
    assert_eq!(mauvais.kr_apparent, None);
}

#[test]
fn fenetres_tronquees_et_horloges_invalides() {
    let mut serie = ondes(0.01, 0.001, 0.0625);
    assert!(projeter(&serie[1..], 0.0625, 96., PERIODE_S).is_err());
    assert!(projeter(&serie, 0.0625, 96.125, PERIODE_S).is_err());
    serie[3].temps_s = serie[2].temps_s;
    assert!(projeter(&serie, 0.0625, 96., PERIODE_S).is_err());
    serie[3].temps_s = 96. + 3. * 0.0625;
    serie[12].eta_m[2][7] = f64::NAN;
    assert!(projeter(&serie, 0.0625, 96., PERIODE_S).is_err());
}

#[test]
fn grilles_sources_et_sondes_dans_le_meme_repere() {
    let k = resoudre_k(PERIODE_S, PROFONDEUR_M).unwrap();
    for cas in CasNormal::TOUS {
        let plan = cas.protocole(k);
        let mut banc = monter_banc(&plan, k).unwrap();
        let s = &mut banc.session;
        assert_eq!(s.composantes_wks.len(), 1);
        assert!(s.composantes_wks_ig.is_empty());
        assert!(s.eta_rel.iter().all(|&v| v == 0.));
        assert_eq!(
            s.composantes_wks[0].kz == 0.,
            matches!(cas, CasNormal::PhaseFixe | CasNormal::PhaseFixe109)
        );
        assert_eq!(
            s.sponge_lin[s.nx * (s.nz - 1) + s.nx / 2] == 0.,
            matches!(
                cas,
                CasNormal::SansEpongeAval | CasNormal::SansEpongeAval109
            )
        );
        assert_eq!(
            s.sponge_lin[s.nx * (s.nz / 2)] > 0.,
            cas == CasNormal::Prototype
        );
        let barycentre = s
            .source_gauss_z
            .iter()
            .enumerate()
            .map(|(j, &g)| j as f64 * s.dz_m * f64::from(g))
            .sum::<f64>()
            / s.source_gauss_z.iter().map(|&g| f64::from(g)).sum::<f64>();
        assert!((barycentre - SOURCE_M).abs() < 1e-6);
        for iz in 0..s.nz {
            for ix in 0..s.nx {
                s.eta_rel[iz * s.nx + ix] =
                    (s.x_min_m + ix as f64 * s.dx_m + iz as f64 * s.dz_m) as f32;
            }
        }
        let ech = echantillonner(&banc, &plan);
        for (i, x) in LIGNES_X_M.iter().enumerate() {
            for (j, d) in SONDES_M.iter().enumerate() {
                assert!((ech.eta_m[i][j] - (x + d)).abs() < 2e-5);
            }
        }
    }
}
