use super::*;
use crate::terrain::Terrain;

fn fond_plat(hm0: f64) -> ConfigDomaineSpatial2D {
    ConfigDomaineSpatial2D {
        terrain: Some(Terrain::grille(2, 2, 252., 315., vec![-10.; 4]).unwrap()),
        type_projet: TypeProjetHydraulique::LittoralPlage,
        largeur_domaine_x_m: 252.,
        longueur_domaine_z_m: 315.,
        profondeur_large_m: 10.,
        cote_rivage_m: 4.,
        profondeur_bassin_port_m: 8.,
        hm0_large_m: hm0,
        tp_s: 8.,
        dir_houle_deg: 0.,
        niveau_eau_zh_m: 0.,
        resolution_grille: 64,
        nb_pas_temps: 160,
        ouvrages: vec![],
        navire: None,
    }
}

fn repos(_: f64, _: f64, _: f64) -> [f64; 3] {
    [0.; 3]
}

#[test]
fn seuil_du_generateur_apres_correction_de_profondeur() {
    let mut cfg = fond_plat(0.00101);
    cfg.terrain = Some(Terrain::grille(2, 2, 252., 315., vec![-100.; 4]).unwrap());
    assert!(BancCeleris::preparer(cfg, false, repos).is_err());
}

#[test]
fn niveau_decale_uniforme_sans_courant_de_paroi() {
    for e in [0.5, -9.8] {
        let mut banc = BancCeleris::preparer(fond_plat(0.), true, |_, _, _| [e, 0., 0.]).unwrap();
        for _ in 0..4 {
            let b = banc.avancer_banc(1).unwrap();
            assert_eq!(b.energie_max_j, b.energie_initiale_j);
            assert_eq!(b.max_defaut_brut_m3, 0.);
            let s = banc.session();
            for (axe, debit) in [("X", &s.px), ("Z", &s.pz)] {
                let max = debit.iter().map(|v| v.abs()).fold(0_f32, f32::max);
                assert!(max < 1e-8, "{axe} : débit maximal {max:e} pour eta = {e}");
            }
        }
    }
}

#[test]
fn correction_en_bord_de_cuve_sans_prelevement_fantome() {
    // Cas construit pour isoler le limiteur. Les termes précédents s'annulent
    // globalement, mais AB2 force une colonne du coin à passer sous zéro.
    for (niveau, e, rhs, pic) in [
        (-9.5, -0.3, 2., false),
        (0., -9.8, 5., false),
        (0., -9.8, 5., true),
    ] {
        let mut cfg = fond_plat(0.);
        cfg.niveau_eau_zh_m = niveau;
        let mut banc = BancCeleris::preparer(cfg, true, |_, _, _| [e, 0., 0.]).unwrap();
        let s = &mut banc.session;
        let coin = s.nx + 1;
        s.ab_streak = 1;
        s.rhs_eta_nm1[coin] = rhs;
        s.rhs_eta_nm1[coin + 1] = -rhs;
        let b = banc.avancer_banc(1).unwrap();
        assert_eq!(b.corrections_rive, 1);
        assert!(b.redistribution_m3.abs() < 0.0001, "{b:?}");
        assert_eq!(banc.session.eta_rel[coin - 1], 0.);
        assert_eq!(banc.session.eta_rel[1], 0.);
        assert_eq!(b.sous_pas, 1);
        if pic {
            // Déclencher la garde CFL loin du coin, sans changer le stock.
            // Une surface uniforme ne doit pas créer ce pic à la paroi.
            let s = &mut banc.session;
            let i = (s.nz / 2) * s.nx + s.nx / 2;
            let h = s.h0_repos[i] + s.eta_rel[i];
            s.pz[i] = h * 1.25 * super::super::CFL_SAFE_2D * s.dx_m.min(s.dz_m) as f32 / s.dt_s;
        }
        let b = banc.avancer_banc(1).unwrap();
        if pic {
            // La subdivision CFL relance AB1 : aucun terme d'historique.
            assert_eq!(banc.session.dernier_facteur_subdivision_cfl(), 2);
            assert_eq!(b.sous_pas, 3);
            assert_eq!(b.historique_efface_m3, 0.);
        } else {
            assert_eq!(b.sous_pas, 2);
            let attendu =
                -5. / 12. * f64::from(rhs) * banc.suivi.aire * f64::from(banc.session.dt_s);
            assert!((b.historique_efface_m3 - attendu).abs() < 1e-6, "{b:?}");
            assert!(b.max_defaut_brut_m3 > 1.);
            assert!(b.max_residu_m3 < 0.001, "{b:?}");
        }
    }
}

#[test]
fn volume_et_energies_sur_colonne_uniforme_sans_fantomes() {
    let mut banc = BancCeleris::preparer(fond_plat(0.), true, |_, _, _| [0.5, 3., 4.]).unwrap();
    let s = &mut banc.session;
    assert_eq!((s.nx, s.nz), (64, 80));
    let aire = 62. * 78. * 4. * 315. / 79.;
    let b = banc.suivi.bilan;
    assert!((b.volume_initial_m3 - 10.5 * aire).abs() < 1e-8);
    assert!((b.potentielle_j - 1025. * G * 0.125 * aire).abs() < 1e-6);
    assert!((b.cinetique_j - 1025. * 25. / 21. * aire).abs() < 1e-4);
    s.eta_rel[..s.nx].fill(100.);
    assert!((s.volume_eau_total_m3() - b.volume_initial_m3).abs() < 1e-6);
}

#[test]
fn lac_au_repos_et_cout_energetique_du_mouillage() {
    let mut cfg = fond_plat(0.);
    cfg.terrain = None;
    let mut banc = BancCeleris::preparer(cfg.clone(), true, repos).unwrap();
    let b = banc.avancer_banc(40).unwrap();
    assert_eq!(b.energie_max_j, 0.);
    assert_eq!(b.max_defaut_brut_m3, 0.);
    assert_eq!(b.max_residu_m3, 0.);
    assert_eq!(b.corrections_rive, 0);
    let mouille = BancCeleris::preparer(
        cfg,
        true,
        |_, _, h| if h == 0. { [0.25, 0., 0.] } else { [0.; 3] },
    )
    .unwrap();
    let s = mouille.session();
    let mut ep = 0.;
    for iz in 1..s.nz - 1 {
        for ix in 1..s.nx - 1 {
            let z = f64::from(s.zb[iz * s.nx + ix]);
            if z >= 0. {
                ep += 0.25 * (z + 0.125);
            }
        }
    }
    assert!(ep > 0.);
    assert!((mouille.bilan().unwrap().potentielle_j - ep * s.dx_m * s.dz_m * RHO * G).abs() < 1e-5);
}

#[test]
fn debit_uniforme_flux_opposes_au_premier_pas() {
    let mut banc = BancCeleris::preparer(fond_plat(0.), false, |_, _, _| [0., 0., 1.]).unwrap();
    let b = banc.avancer_banc(1).unwrap();
    // Aux deux bords q fantôme=0, q intérieur=1. Pas de pente.
    let attendu = 0.5 * 62. * 4. * b.temps_s;
    assert!((b.sortie_sud_m3 + attendu).abs() < 1e-10);
    assert!((b.sortie_nord_m3 - attendu).abs() < 1e-10);
    assert!(b.max_residu_m3 < 1e-6);
    assert!(b.perte_eponge_cinetique_j > 0. && b.perte_frottement_j > 0.);
    assert_eq!(b.generateur_m3, 0.);
}

#[test]
fn generateur_part_de_zero_et_instrumentation_ne_modifie_pas_la_solution() {
    let mut cfg = fond_plat(0.2);
    // Plus de 20 000 cellules : chemin découpé en tranches parallèles.
    cfg.resolution_grille = 144;
    let mut banc = BancCeleris::preparer(cfg.clone(), false, repos).unwrap();
    let mut temoin = SessionCelerisTempsReel::initialiser(cfg.clone(), false).unwrap();
    let amorce = SessionCelerisTempsReel::nouvelle(cfg).unwrap();
    assert!(amorce.eta_rel.iter().any(|&v| v != 0.));
    assert_eq!(banc.bilan().unwrap().energie_initiale_j, 0.);
    assert!(banc.session().ema_eta2.iter().all(|&v| v == 0.));
    assert_eq!(banc.avancer_banc(1).unwrap().energie_hydrostatique_j(), 0.);
    let b = banc.avancer_banc(23).unwrap();
    temoin.avancer(24);
    let s = banc.session();
    assert_eq!(s.temps_s, temoin.temps_s);
    assert_eq!(s.eta_rel, temoin.eta_rel);
    assert_eq!(s.px, temoin.px);
    assert_eq!(s.pz, temoin.pz);
    assert_eq!(s.ema_eta2, temoin.ema_eta2);
    assert_eq!(s.foam_f, temoin.foam_f);
    assert!(b.generateur_m3.abs() > 1e-5 && b.energie_hydrostatique_j() > 0.);
    assert!(b.max_residu_m3 < 1e-5, "{b:?}");
}

#[test]
fn fermeture_reversible_et_ab_reinitialise() {
    let mut a = SessionCelerisTempsReel::nouvelle(fond_plat(0.)).unwrap();
    let mut b = SessionCelerisTempsReel::nouvelle(fond_plat(0.)).unwrap();
    a.configurer_cuve_fermee(true);
    a.configurer_cuve_fermee(false);
    a.pz.fill(1.);
    b.pz.fill(1.);
    a.avancer(6);
    b.avancer(6);
    assert_eq!(a.pz, b.pz);
    assert_eq!(a.eta_rel, b.eta_rel);
    a.configurer_cuve_fermee(true);
    assert_eq!(a.ab_streak, 0);
    a.avancer(2);
    assert_eq!(a.ab_streak, 2);
    a.configurer_cuve_fermee(false);
    assert_eq!(a.ab_streak, 0);
}

#[test]
fn ecretage_non_masque_par_la_fermeture_du_bilan() {
    let mut banc = BancCeleris::preparer(fond_plat(0.), true, |_, _, _| [19., 0., 0.]).unwrap();
    let b = banc.avancer_banc(1).unwrap();
    assert_eq!(b.ecretages_surface, 62 * 78);
    assert!(b.defaut_brut_m3() < -70000.);
    assert!((b.defaut_brut_m3() - b.ecretage_m3).abs() < 1e-6);
    assert!(b.max_residu_m3 < 1e-6);
}

#[test]
fn derive_mesuree_sur_une_impulsion_fermee() {
    let mut banc = BancCeleris::preparer(fond_plat(0.), true, |x, z, _| {
        [0.02 * (-(z * z + x * x) / (2. * 30. * 30.)).exp(), 0., 0.]
    })
    .unwrap();
    let b = banc.avancer_banc(100).unwrap();
    assert!(b.energie_initiale_j > 0. && b.cinetique_j > 0.);
    assert!(b.energie_max_j < 1.05 * b.energie_initiale_j, "{b:?}");
    assert!(b.max_defaut_brut_m3 < 0.0001, "{b:?}");
    assert_eq!(b.max_defaut_brut_m3, b.max_residu_m3);
    assert_eq!(b.eponge_m3, 0.);
    assert_eq!(b.sortie_sud_m3, 0.);
    assert_eq!(b.sortie_nord_m3, 0.);
    assert_eq!(b.perte_eponge_cinetique_j, 0.);
    assert_eq!(b.perte_eponge_potentielle_j, 0.);
}

#[test]
fn rejet_hors_domaine_et_des_lots_ambigus() {
    let mut cfg = fond_plat(0.1);
    assert!(BancCeleris::preparer(cfg.clone(), true, repos).is_err());
    assert!(BancCeleris::preparer(cfg.clone(), false, |_, _, _| [f64::NAN, 0., 0.]).is_err());
    assert!(BancCeleris::preparer(cfg.clone(), false, |_, _, _| [-11., 0., 0.]).is_err());
    assert!(BancCeleris::preparer(cfg.clone(), false, |_, _, _| [-10., 0., 1.]).is_err());
    cfg.type_projet = TypeProjetHydraulique::BarrageHydraulique;
    assert!(BancCeleris::preparer(cfg, false, repos).is_err());
    let mut banc = BancCeleris::preparer(fond_plat(0.), true, repos).unwrap();
    assert!(banc.avancer_banc(0).is_err());
    assert!(banc.avancer_banc(401).is_err());
    assert_eq!(banc.session().pas_effectues, 0);
}
