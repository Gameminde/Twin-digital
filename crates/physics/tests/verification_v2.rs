//! Tests de vérification intégrée Wave 2A (`SPEC_PHYSIQUE_V2.md` & `AUDIT_GATES.md` `AG-01..AG-08`).

use lem_physics::affouillement::*;
use lem_physics::bassin::*;
use lem_physics::caisson::*;
use lem_physics::dean::*;
use lem_physics::eurotop::*;
use lem_physics::houle::{longueur_onde, resoudre_k};
use lem_physics::morison::*;
use lem_physics::propagation::*;
use lem_physics::spectre::*;
use lem_physics::stabilite::*;
use std::path::Path;

#[test]
fn ag01_eurotop_v2_obliquite_diffraction_et_impulsif() {
    assert!((gamma_beta_run_up_verifie(0.0).unwrap() - 1.0000).abs() < 1e-12);
    assert!((gamma_beta_run_up_verifie(20.0).unwrap() - 0.9560).abs() < 1e-12);
    assert!((gamma_beta_run_up_verifie(45.0).unwrap() - 0.9010).abs() < 1e-12);
    assert!((gamma_beta_run_up_verifie(60.0).unwrap() - 0.8680).abs() < 1e-12);
    assert!((gamma_beta_run_up_verifie(95.0).unwrap() - 0.8240).abs() < 1e-12);

    assert!((gamma_beta_lisse_verifie(20.0).unwrap() - 0.9340).abs() < 1e-12);
    assert!((gamma_beta_lisse_verifie(45.0).unwrap() - 0.8515).abs() < 1e-12);
    assert!((gamma_beta_lisse_verifie(95.0).unwrap() - 0.7360).abs() < 1e-12);

    assert!((gamma_beta_swell(20.0).unwrap() - 0.9698).abs() < 1e-4);
    assert!((gamma_beta_swell(45.0).unwrap() - 0.6710).abs() < 1e-4);
    assert!((gamma_beta_swell(60.0).unwrap() - 0.6000).abs() < 1e-12);

    // Eq (6.9) carapace / blocs béton : 1 - 0.0063 |beta|
    assert!((gamma_beta_enrochement(0.0).unwrap() - 1.0000).abs() < 1e-12);
    assert!((gamma_beta_enrochement(20.0).unwrap() - 0.8740).abs() < 1e-12);
    assert!((gamma_beta_enrochement(45.0).unwrap() - 0.7165).abs() < 1e-12);
    assert!((gamma_beta_enrochement(60.0).unwrap() - 0.6220).abs() < 1e-12);
    assert!((gamma_beta_enrochement(95.0).unwrap() - 0.4960).abs() < 1e-12);

    // Eq (7.17) mur vertical non-impulsif : 0.7200 dès 45°
    assert!((gamma_beta_mur_vertical_verifie(20.0).unwrap() - 0.8760).abs() < 1e-12);
    assert!((gamma_beta_mur_vertical_verifie(45.0).unwrap() - 0.7200).abs() < 1e-12);
    assert!((gamma_beta_mur_vertical_verifie(60.0).unwrap() - 0.7200).abs() < 1e-12);

    // Eq (5.31) diffraction grand angle 80..110°
    let (h95, t95, f95) = diffraction_grand_angle_eq_5_31(4.0, 10.0, 95.0).unwrap();
    assert!((f95 - 0.5).abs() < 1e-12);
    assert!((h95 - 2.0).abs() < 1e-12);
    assert!((t95 - 10.0 * 0.5_f64.sqrt()).abs() < 1e-12);
    let (h120, _, f120) = diffraction_grand_angle_eq_5_31(4.0, 10.0, 120.0).unwrap();
    assert_eq!(f120, 0.0);
    assert_eq!(h120, 0.0);

    // Eqs (7.18)-(7.19) mur vertical impulsif avec max{...}
    let k15 = facteur_impulsif_k15(10.0, 3.5, 9.0, 4.0).unwrap();
    let k30 = facteur_impulsif_k30(10.0, 3.5, 9.0, 4.0).unwrap();
    assert!((k15 - 0.737018).abs() < 1e-5, "k15={k15}");
    assert!((k30 - 0.567954).abs() < 1e-5, "k30={k30}");
    let k720_30 = facteur_impulsif_design_eq_7_20(10.0, 3.5, 9.0, 4.0, 30.0).unwrap();
    assert!((k720_30 - k15).abs() < 1e-12);

    // Table 6.2 Antifer gf = 0.50 & surverse V2
    assert!((TypeRevetementBeton::Antifer.gamma_f() - 0.50).abs() < 1e-12);
    let talus = Talus {
        hm0: 4.0,
        tm_minus_1_0: 9.0,
        tan_alpha: 0.5,
        rc: 5.0,
        revetement: Revetement::Cubes,
        gamma_b: 1.0,
        gamma_beta: 1.0,
    };
    let q_0 = surverse_moyenne_v2(&talus, 0.0, true, NiveauSurete::Moyenne).unwrap();
    let q_45 = surverse_moyenne_v2(&talus, 45.0, true, NiveauSurete::Moyenne).unwrap();
    let q_95 = surverse_moyenne_v2(&talus, 95.0, true, NiveauSurete::Moyenne).unwrap();
    let q_115 = surverse_moyenne_v2(&talus, 115.0, true, NiveauSurete::Moyenne).unwrap();
    assert!(q_45 < q_0 && q_95 < q_45 && q_115 == 0.0);
}

#[test]
fn ag01_chaine_integree_djen_djen_large_pied_spectre_stabilite_affouillement() {
    // Pipeline complet Wave 2 : Large -> Pied -> Spectre TMA/2D -> Carapace Antifer -> Berme oblique -> Clapotis/Shields -> Pieux Morison
    let tr = transferer_large_vers_pied(6.20, 12.0, 50.0, 30.0, 9.0, 1.0 / 30.0, 1.0).unwrap();
    assert!((tr.h_1_3_toe - 6.162692).abs() < 2e-3);
    assert!((tr.cwd.h_tr - 4.890).abs() < 1e-4);

    // Spectre TMA + directionnel au pied
    let tma = SpectreTma::nouveau(tr.h_1_3_toe, 1.0 / 12.0, 3.3, 9.0).unwrap();
    assert!((tma.hm0_recalcule() - tr.h_1_3_toe).abs() / tr.h_1_3_toe < 1e-4);
    let j = Spectre::jonswap(tr.h_1_3_toe, 1.0 / 12.0, 3.3).unwrap();
    let dir = SpectreDirectionnel::nouveau(j, 0.0, ModeleExposantDirectionnel::Constant(25.0)).unwrap();
    let m0_ref = tr.h_1_3_toe.powi(2) / 16.0;
    assert!((dir.integrale_m0_2d().unwrap() - m0_ref).abs() / m0_ref < 1e-4);

    // Djen Djen carapace Antifer (Hudson 1:2 Table 5.34) vs Cubes 2L (Eq 5.152) vs Accropode (Table 5.35)
    let ant = hudson_blocs_beton(6.5, 2.0, TypeBlocBeton::Antifer, ZoneStabiliteBloc::TroncNonDeferlant, 2400.0, 1025.0).unwrap();
    let cub = vdm_cubes_deux_couches(6.5, 10.5, 0.5, 3000, 2400.0, 1025.0).unwrap();
    let acc = monocouche_table_5_35(6.5, TypeBlocBeton::Accropode, ZoneStabiliteBloc::TroncDeferlant, 2400.0, 1025.0).unwrap();
    assert!((ant.masse_kg / 1000.0 - 17.065).abs() < 0.05);
    assert!((cub.masse_kg / 1000.0 - 32.850).abs() < 0.05);
    assert!((acc.masse_kg / 1000.0 - 17.474).abs() < 0.05);

    // Berme oblique & Clapotis -> Shields -> temps DTU
    let clap = ClapotisPartielOblique::nouveau(4.0, 10.0, 13.0, 0.80, 0.0, 25.0).unwrap();
    let v_noeud = clap.vitesses_fond(clap.distance_premier_noeud());
    let sh = cisaillement_swart_fond(
        v_noeud.u_bed_abs,
        10.0,
        0.0002,
        RHO_QUARTZ,
        lem_physics::affouillement::RHO_EAU_MER,
        lem_physics::affouillement::NU_EAU_MER,
    )
    .unwrap();
    assert!((sh.ratio_shields - 107.95).abs() < 0.2);

    // Pieu haut-Re Morison & Dean non-linéaire
    let mor = force_morison_haut_reynolds(2.5, 8.0, 12.0, 20.0, -5.0, 1025.0, NU_EAU_MER_SARPKAYA).unwrap();
    assert!((mor.f_quad_enveloppe - 12_638.39).abs() < 2.0);
    let dean = SolutionDean::resoudre(4.5, 10.0, 10.0, 16).unwrap();
    assert!(dean.residu_normalise < 1e-10);
}

#[test]
fn ag02_symetrie_signe_obliquite_transversale() {
    for beta in [12.5, 30.0, 52.0, 75.0] {
        assert!((gamma_beta_enrochement(beta).unwrap() - gamma_beta_enrochement(-beta).unwrap()).abs() < 1e-14);
        assert!((gamma_beta_lisse_verifie(beta).unwrap() - gamma_beta_lisse_verifie(-beta).unwrap()).abs() < 1e-14);
        assert!((gamma_beta_run_up_verifie(beta).unwrap() - gamma_beta_run_up_verifie(-beta).unwrap()).abs() < 1e-14);
        assert!((gamma_beta_swell(beta).unwrap() - gamma_beta_swell(-beta).unwrap()).abs() < 1e-14);
        assert!((gamma_beta_mur_vertical_verifie(beta).unwrap() - gamma_beta_mur_vertical_verifie(-beta).unwrap()).abs() < 1e-14);

        let sp = snell_refraction(11.0, 50.0, 12.0, beta).unwrap();
        let sn = snell_refraction(11.0, 50.0, 12.0, -beta).unwrap();
        assert!((sp.k_r - sn.k_r).abs() < 1e-14);

        let pc = ParamsCaissonGoda::standard(16.0, 11.0, 12.0, 4.0, 16.0, 6.0, 5.2, 11.0, 0.02, beta);
        let mut pcn = pc;
        pcn.beta_deg = -beta;
        assert!((goda_takahashi_caisson(&pc).unwrap().p_total_n_par_m - goda_takahashi_caisson(&pcn).unwrap().p_total_n_par_m).abs() < 1e-10);

        let tp = tanimoto_berme_oblique(5.2, 11.0, 16.0, 11.0, 6.0, beta, 2650.0, 1025.0, VarianteLongueurTanimoto::CiriaLpProfondeurPied, false).unwrap();
        let tn = tanimoto_berme_oblique(5.2, 11.0, 16.0, 11.0, 6.0, -beta, 2650.0, 1025.0, VarianteLongueurTanimoto::CiriaLpProfondeurPied, false).unwrap();
        assert!((tp.masse_m50_kg - tn.masse_m50_kg).abs() < 1e-10);
    }

    let talus = Talus {
        hm0: 3.5,
        tm_minus_1_0: 8.5,
        tan_alpha: 0.5,
        rc: 4.0,
        revetement: Revetement::RochesDeuxCouchesPerm,
        gamma_b: 1.0,
        gamma_beta: 1.0,
    };
    for beta in [15.0, 55.0, 95.0] {
        let qp = surverse_moyenne_v2(&talus, beta, true, NiveauSurete::Moyenne).unwrap();
        let qn = surverse_moyenne_v2(&talus, -beta, true, NiveauSurete::Moyenne).unwrap();
        assert!((qp - qn).abs() < 1e-15);
    }
}

#[test]
fn ag01_invariance_similitude_froude_transversale() {
    let lam = 4.0_f64;
    let ls = lam.sqrt();

    let p1 = transferer_large_vers_pied(2.0, 6.0, 15.0, 25.0, 3.0, 1.0 / 30.0, 1.0).unwrap();
    let p2 = transferer_large_vers_pied(2.0 * lam, 6.0 * ls, 15.0 * lam, 25.0, 3.0 * lam, 1.0 / 30.0, 1.0).unwrap();
    assert!((p1.k_r - p2.k_r).abs() < 1e-10);
    assert!((p2.h_1_3_toe / p1.h_1_3_toe - lam).abs() < 1e-6);

    let c1 = goda_takahashi_caisson(&ParamsCaissonGoda::standard(4.0, 2.75, 3.0, 1.0, 4.0, 1.5, 1.3, 5.5, 0.02, 20.0)).unwrap();
    let c2 = goda_takahashi_caisson(&ParamsCaissonGoda::standard(4.0 * lam, 2.75 * lam, 3.0 * lam, lam, 4.0 * lam, 1.5 * lam, 1.3 * lam, 5.5 * ls, 0.02, 20.0)).unwrap();
    assert!((c2.p_total_n_par_m / c1.p_total_n_par_m - lam * lam).abs() < 1e-6);
    assert!((c2.mp_nm_par_m / c1.mp_nm_par_m - lam.powi(3)).abs() < 1e-5);

    let x1 = affouillement_tronc_vertical_xie(1.0, 5.0, 3.25).unwrap();
    let x2 = affouillement_tronc_vertical_xie(lam, 5.0 * ls, 3.25 * lam).unwrap();
    assert!((x2 / x1 - lam).abs() < 1e-6);
}

#[test]
fn ag03_zero_silent_clamp_in_wave2_sources_et_domaines_negatifs() {
    let crates_src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    for mod_name in ["dean.rs", "propagation.rs", "bassin.rs", "caisson.rs", "affouillement.rs"] {
        let src = std::fs::read_to_string(crates_src.join(mod_name)).unwrap();
        assert!(
            !src.contains(".clamp("),
            "AG-03 violation : .clamp( trouvé dans {mod_name}"
        );
    }

    assert!(gamma_beta_enrochement(115.0).is_err());
    assert!(gamma_beta_enrochement(f64::NAN).is_err());
    assert!(gamma_beta_lisse_verifie(111.0).is_err());
    assert!(gamma_beta_run_up_verifie(111.0).is_err());
    assert!(gamma_beta_swell(85.0).is_err());
    assert!(gamma_beta_mur_vertical_verifie(81.0).is_err());
    assert!(diffraction_grand_angle_eq_5_31(4.0, 10.0, 185.0).is_err());
    assert!(facteur_impulsif_k15(10.0, 3.5, 9.0, 0.0).is_err());
    assert!(facteur_impulsif_k30(10.0, 3.5, 9.0, 20.0).is_err());
    assert!(facteur_impulsif_design_eq_7_20(10.0, 3.5, 9.0, 4.0, 85.0).is_err());

    let k = resoudre_k(10.0, 10.0).unwrap();
    let l_loc = longueur_onde(k);
    let h_miche = hauteur_max_miche(l_loc, 10.0).unwrap();
    assert!((h_miche - 7.760256).abs() < 1e-4);
}
