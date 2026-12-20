//! Tests de Vérification & Validation (V&V — ASME V&V 10) du solveur temporel NLSW 1D :
//! 1. Équilibre exact du lac au repos (Audusse 2004 *well-balanced*) sur fond accidenté + digue émergée ;
//! 2. Conservation exacte de la masse en cuve fermée avec front sec/mouillé (*wetting & drying*) ;
//! 3. Benchmark analytique de *run-up* d'onde solitaire non déferlante de **Synolakis (1987)** ;
//! 4. Monotonie physique du franchissement (`Rc`, `Hm0`) et de la traînée poreuse (`γf`).

use lem_physics::solveur_nlsw::{
    ConfigSolveurNlsw1D, RegimeHouleNlsw, avancer_pas_ssp_rk2, pas_de_temps_cfl, simuler_nlsw_1d,
};
use lem_physics::G;

#[test]
fn lac_au_repos_exact_sur_digue_emergee() {
    let n = 180usize;
    let dx = 1.0_f64;
    let mut zb = vec![0.0; n];
    for (i, z) in zb.iter_mut().enumerate() {
        let x = (i as f64 + 0.5) * dx;
        *z = if x < 80.0 {
            -10.0 + 1.5 * (x * 0.08).sin() // fond ondulé sous-marin
        } else if x < 120.0 {
            -10.0 + (x - 80.0) * 0.4 // talus traversant la ligne d'eau z = 0 jusqu'à +6 m
        } else if x < 130.0 {
            6.0 // crête émergée
        } else {
            6.0 - (x - 130.0) * 0.25
        };
    }

    let mut h: Vec<f64> = zb
        .iter()
        .enumerate()
        .map(|(i, &z)| if i < 120 && z < 0.0 { -z } else { 0.0 })
        .collect();
    let mut q = vec![0.0; n];
    let zeros = vec![0.0; n];

    for _ in 0..500 {
        let dt = pas_de_temps_cfl(&h, &q, dx, 0.40);
        avancer_pas_ssp_rk2(&mut h, &mut q, &zb, dx, dt, true, true, &zeros, &zeros, &zeros);
    }

    let mut max_err_eta = 0.0_f64;
    let mut max_err_q = 0.0_f64;
    for i in 0..n {
        if h[i] > 0.0 {
            let err_eta = (zb[i] + h[i]).abs();
            if err_eta > max_err_eta {
                max_err_eta = err_eta;
            }
        }
        if q[i].abs() > max_err_q {
            max_err_q = q[i].abs();
        }
    }

    assert!(
        max_err_eta < 1e-12,
        "Lac au repos violé : max |eta| = {max_err_eta:.3e}"
    );
    assert!(
        max_err_q < 1e-12,
        "Lac au repos violé : max |q| = {max_err_q:.3e}"
    );
}

#[test]
fn conservation_masse_cuve_fermee_avec_runup() {
    let n = 160usize;
    let dx = 0.5_f64;
    let mut zb = vec![0.0; n];
    for (i, z) in zb.iter_mut().enumerate() {
        let x = (i as f64 + 0.5) * dx;
        *z = if x < 50.0 { -4.0 } else { -4.0 + (x - 50.0) * 0.25 };
    }
    let mut h = vec![0.0; n];
    let mut q = vec![0.0; n];
    for i in 0..n {
        let x = (i as f64 + 0.5) * dx;
        let bump = 0.65 * (-((x - 25.0) / 5.0).powi(2)).exp();
        let eta = bump;
        if eta > zb[i] {
            h[i] = eta - zb[i];
        }
    }
    let masse_init: f64 = h.iter().sum::<f64>() * dx;
    let cf = vec![0.002; n];
    let zeros = vec![0.0; n];

    for _ in 0..800 {
        let dt = pas_de_temps_cfl(&h, &q, dx, 0.40);
        avancer_pas_ssp_rk2(&mut h, &mut q, &zb, dx, dt, true, true, &cf, &zeros, &zeros);
    }

    let masse_fin: f64 = h.iter().sum::<f64>() * dx;
    let err_rel = (masse_fin - masse_init).abs() / masse_init;
    assert!(
        err_rel < 1e-11,
        "Conservation de la masse violée : err_rel = {err_rel:.3e}"
    );
}

#[test]
fn benchmark_synolakis_1987_onde_solitaire_non_deferlante() {
    // Cas canonique de Synolakis (1987, J. Fluid Mech. 185, p.523) :
    // Plage plane sans frottement cot(alpha) = 19.85, d0 = 1.0 m, H/d0 = 0.0185
    // Loi analytique exacte : Ru / d0 = 2.831 * sqrt(cot(alpha)) * (H/d0)^(5/4) ≈ 0.08679
    let d0 = 1.0_f64;
    let h_wave = 0.0185_f64 * d0;
    let cot_alpha = 19.85_f64;
    let ru_analytique = 2.831 * cot_alpha.sqrt() * (h_wave / d0).powf(1.25) * d0;

    let x_toe = 45.0_f64;
    let x_shore = x_toe + cot_alpha * d0; // 64.85 m
    let l_dom = x_shore + 10.0;
    let n = 450usize;
    let dx = l_dom / n as f64;

    let mut zb = vec![0.0; n];
    for (i, z) in zb.iter_mut().enumerate() {
        let x = (i as f64 + 0.5) * dx;
        *z = if x <= x_toe {
            -d0
        } else {
            -d0 + (x - x_toe) / cot_alpha
        };
    }

    let x0 = 22.0_f64;
    let gamma_s = (3.0 * h_wave / (4.0 * d0.powi(3))).sqrt();
    let c_s = (G * (d0 + h_wave)).sqrt();
    let mut h = vec![0.0; n];
    let mut q = vec![0.0; n];
    for i in 0..n {
        let x = (i as f64 + 0.5) * dx;
        if x < x_shore {
            let sech = 1.0 / (gamma_s * (x - x0)).cosh();
            let eta = h_wave * sech * sech;
            let hi = (eta - zb[i]).max(0.0);
            let ui = if x < x_toe { c_s * eta / (d0 + eta) } else { 0.0 };
            h[i] = hi;
            q[i] = hi * ui;
        }
    }

    let zeros = vec![0.0; n];
    let mut t = 0.0_f64;
    let t_end = 26.0_f64;
    let mut ru_max_num = 0.0_f64;

    while t < t_end {
        let dt = pas_de_temps_cfl(&h, &q, dx, 0.40);
        avancer_pas_ssp_rk2(&mut h, &mut q, &zb, dx, dt, false, true, &zeros, &zeros, &zeros);
        t += dt;
        for i in (0..n).rev() {
            if h[i] > 1e-4 {
                let z_run = zb[i] + h[i];
                if z_run > ru_max_num {
                    ru_max_num = z_run;
                }
                break;
            }
        }
    }

    let err_rel = (ru_max_num - ru_analytique).abs() / ru_analytique;
    assert!(
        err_rel < 0.12,
        "Synolakis 1987 : Ru_num={ru_max_num:.5} vs Ru_theo={ru_analytique:.5} (écart {:.1}%)",
        err_rel * 100.0
    );
}

#[test]
fn monotonie_physique_franchissement_et_rugosite() {
    let base = ConfigSolveurNlsw1D {
        profondeur_pied_m: 10.0,
        niveau_zh_m: 0.5,
        pente_avant_plage_tan: 0.015,
        cot_alpha_ouvrage: 2.0,
        revanche_rc_m: 3.0,
        largeur_crete_m: 4.0,
        hm0_m: 4.0,
        tp_s: 10.0,
        gamma_jonswap: 3.3,
        gamma_f_rugosite: 0.50,
        dn50_carapace_m: 1.4,
        coeff_frottement_fond: 0.0025,
        regime: RegimeHouleNlsw::Reguliere,
        duree_en_tp: 10.0,
        n_cells: 180,
        n_frames: 40,
    };

    // 1. Plus grande revanche Rc => franchissement strictement plus faible
    let r_rc_bas = simuler_nlsw_1d(&ConfigSolveurNlsw1D { revanche_rc_m: 1.5, ..base.clone() }).unwrap();
    let r_rc_haut = simuler_nlsw_1d(&ConfigSolveurNlsw1D { revanche_rc_m: 5.5, ..base.clone() }).unwrap();
    assert!(
        r_rc_bas.q_moyen_l_s_m > r_rc_haut.q_moyen_l_s_m,
        "q doit décroître avec Rc : Rc=1.5 -> {:.2} vs Rc=5.5 -> {:.2}",
        r_rc_bas.q_moyen_l_s_m,
        r_rc_haut.q_moyen_l_s_m
    );

    // 2. Plus forte houle Hm0 => run-up et franchissement plus élevés
    let r_h_faible = simuler_nlsw_1d(&ConfigSolveurNlsw1D { hm0_m: 2.0, revanche_rc_m: 2.0, ..base.clone() }).unwrap();
    let r_h_fort = simuler_nlsw_1d(&ConfigSolveurNlsw1D { hm0_m: 5.0, revanche_rc_m: 2.0, ..base.clone() }).unwrap();
    assert!(
        r_h_fort.q_moyen_l_s_m > r_h_faible.q_moyen_l_s_m,
        "q doit croître avec Hm0 : H=2 -> {:.2} vs H=5 -> {:.2}",
        r_h_faible.q_moyen_l_s_m,
        r_h_fort.q_moyen_l_s_m
    );

    // 3. Talus lisse (γf = 1.0) => run-up plus haut que talus poreux rugueux (γf = 0.45)
    let r_lisse = simuler_nlsw_1d(&ConfigSolveurNlsw1D {
        revanche_rc_m: 8.0,
        gamma_f_rugosite: 1.0,
        ..base.clone()
    })
    .unwrap();
    let r_poreux = simuler_nlsw_1d(&ConfigSolveurNlsw1D {
        revanche_rc_m: 8.0,
        gamma_f_rugosite: 0.45,
        ..base
    })
    .unwrap();
    assert!(
        r_lisse.ru_max_m > r_poreux.ru_max_m,
        "Talus lisse ({:.2} m) doit avoir un run-up supérieur au talus poreux ({:.2} m)",
        r_lisse.ru_max_m,
        r_poreux.ru_max_m
    );
    assert!(!r_lisse.frames.is_empty());
}

#[test]
fn digue_pied_profond_djen_djen_a6_franchit_puis_tient_apres_rehaussement() {
    // Cas réel Djen Djen A-6 (d_pied = 20 m, Hm0_pied = 8.9 m, Tp = 14.2 s, cot α = 1.5, Rc = 7.0 m) :
    // La dissipation poreuse confinée à la couche carapace (tp = 2 * Dn50) ne doit plus étouffer
    // artificiellement l'onde incidente dans les 20 m d'eau libre : q_moyen > q_adm = 5 L/s/m.
    let a6_initial = ConfigSolveurNlsw1D {
        profondeur_pied_m: 20.0,
        niveau_zh_m: 0.87,
        pente_avant_plage_tan: 0.02,
        cot_alpha_ouvrage: 1.5,
        revanche_rc_m: 7.0,
        largeur_crete_m: 6.0,
        hm0_m: 8.9,
        tp_s: 14.2,
        gamma_jonswap: 3.3,
        gamma_f_rugosite: 0.47,
        dn50_carapace_m: 2.2,
        coeff_frottement_fond: 0.0025,
        regime: RegimeHouleNlsw::JonswapIrreguliere,
        duree_en_tp: 18.0,
        n_cells: 210,
        n_frames: 72,
    };
    let res_fail = simuler_nlsw_1d(&a6_initial).unwrap();
    assert!(
        res_fail.hm0_pied_simule_m > 7.4,
        "Hm0 au pied trop amorti : {:.2} m pour 8.9 m incident",
        res_fail.hm0_pied_simule_m
    );
    assert!(
        res_fail.ru_2pct_m > 7.0,
        "Ru2% ({:.2} m) doit dépasser la crête Rc = 7.0 m sous tempête centennale A-6",
        res_fail.ru_2pct_m
    );
    assert!(
        res_fail.q_moyen_l_s_m > 5.0,
        "q_NLSW ({:.2} L/s/m) ne doit plus valoir 0 sur Djen Djen A-6 (seuil 5 L/s/m)",
        res_fail.q_moyen_l_s_m
    );

    // Après rehaussement de crête et adoucissement de pente (Rc = 16.5 m, cot α = 1.75, Dn = 4.0 m) :
    let res_reinforced = simuler_nlsw_1d(&ConfigSolveurNlsw1D {
        cot_alpha_ouvrage: 1.75,
        revanche_rc_m: 16.5,
        dn50_carapace_m: 4.0,
        ..a6_initial
    })
    .unwrap();
    assert!(
        res_reinforced.q_moyen_l_s_m < 5.0,
        "q_NLSW après renforcement ({:.2} L/s/m) doit repasser sous le seuil 5 L/s/m",
        res_reinforced.q_moyen_l_s_m
    );
}
