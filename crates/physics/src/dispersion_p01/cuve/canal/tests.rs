use super::*;
use crate::dispersion_p01::{Discretisation, LoiDispersion};

const LOIS: [LoiDispersion; 2] = [LoiDispersion::Ms92, LoiDispersion::Pade22];
const NX: usize = 5;
const NZ: usize = 9;
const PAS: Discretisation = Discretisation {
    profondeur_m: 5.,
    dx_m: 2.,
    dz_m: 1.5,
    dt_s: 1. / 32.,
};
const RHO: f64 = 1025.;
const LARGEUR: f64 = NX as f64 * PAS.dx_m;
const MUR: BordP01 = BordP01::Mur;
const CHARGE: BordP01 = BordP01::Charge { admittance_m_s: 7. };

fn cuve(loi: LoiDispersion, eta: &[f64]) -> CuveDispersiveP01 {
    CuveDispersiveP01::selon_loi(loi, PAS, NX, NZ, eta, None, RHO).unwrap()
}

fn verifier(p: PasCanalP01) {
    assert!(p.residu_volume_m3.abs() < 1e-12, "{p:?}");
    assert!(p.residu_energie_j.abs() < 1e-9, "{p:?}");
    for bord in [p.amont, p.aval] {
        assert!(bord.residu_travail_j.abs() < 1e-9, "{p:?}");
        assert!(bord.defaut_loi_m2_s.abs() < 1e-11, "{p:?}");
    }
}

#[test]
fn port_reparti_residu_gain_et_emprise_sans_troncature() {
    for (h, attendu) in [(2., 0.006441381), (1., 0.001700208), (0.5, 0.000431193)] {
        let nz = (376. / h) as usize;
        let grille = Discretisation {
            profondeur_m: 10.,
            dz_m: h,
            dx_m: 64.,
            ..PAS
        };
        let c =
            CuveDispersiveP01::sans_debit_initial(grille, 4, nz, &vec![0.; 4 * nz], RHO).unwrap();
        let canal = CanalRepartiP01::nouveau(c, false).unwrap();
        let p = canal.poids_amont();
        assert_eq!(p.len(), nz);
        assert!((p.iter().sum::<f64>() - 1.).abs() < 1e-12);
        let commande = canal.commande_normale(8.).unwrap();
        assert!((commande.retour_amplitude - attendu).abs() < 1e-9);
        if h == 2. {
            assert!((p[4..].iter().sum::<f64>() - 0.20195373877556).abs() < 1e-12);
            assert!((commande.gain_re_m_s - 16.87449591047).abs() < 1e-9);
            assert!((commande.gain_im_m_s + 2.69129814635).abs() < 1e-9);
        }
        assert!(canal.commande_normale(2.).is_err());
    }
    let c = cuve(LoiDispersion::Pade22, &[0.; NX * NZ]);
    assert!(CanalRepartiP01::nouveau(c, false).is_err());
}

#[test]
fn port_reparti_superposition_deux_raies_une_memoire() {
    let creer =
        || CanalRepartiP01::nouveau(cuve(LoiDispersion::Ms92, &[0.; NX * NZ]), false).unwrap();
    let (mut a, mut b, mut somme) = (creer(), creer(), creer());
    let six = somme.commande_normale(6.).unwrap();
    let huit = somme.commande_normale(8.).unwrap();
    for i in 0..768 {
        let t = (i as f64 + 0.5) * PAS.dt_s;
        let f = six.commande_m2_s(t, 0.002);
        let g = huit.commande_m2_s(t + 0.4, 0.003);
        let pa = a.avancer(f).unwrap();
        let pb = b.avancer(g).unwrap();
        let p = somme.avancer(f + g).unwrap();
        verifier(p);
        for (total, x, y) in [(p.amont, pa.amont, pb.amont), (p.aval, pa.aval, pb.aval)] {
            assert!(
                (total.debit_sortant_m2_s - x.debit_sortant_m2_s - y.debit_sortant_m2_s).abs()
                    < 1e-10
            );
            assert!((total.effort_final_m - x.effort_final_m - y.effort_final_m).abs() < 1e-11);
        }
        for ((total, x), y) in somme
            .cuve()
            .eta_m()
            .iter()
            .zip(a.cuve().eta_m())
            .zip(b.cuve().eta_m())
        {
            assert!((total - x - y).abs() < 1e-11);
        }
    }
}

#[test]
fn port_reparti_travail_stockage_et_refus_atomique() {
    let eta: Vec<_> = (0..NX * NZ).map(|i| 0.001 * (i as f64).sin()).collect();
    for mur in [false, true] {
        let creer = || CanalRepartiP01::nouveau(cuve(LoiDispersion::Ms92, &eta), mur).unwrap();
        let mut canal = creer();
        let mut temoin = creer();
        let mut stock = [0.; 2];
        for i in 0..32 {
            let f = if i < 6 { 0.008 } else { 0. };
            if i == 7 {
                assert!(canal.avancer(f64::NAN).is_err());
                assert_eq!(canal.cuve().bilan().temps_s, 7. * PAS.dt_s);
            }
            let pas = canal.avancer(f).unwrap();
            temoin.avancer(f).unwrap();
            assert_eq!(canal.cuve().eta_m(), temoin.cuve().eta_m());
            verifier(pas);
            if mur {
                assert_eq!(pas.aval.debit_sortant_m2_s, 0.);
            }
            for (j, bord) in [pas.amont, pas.aval].iter().enumerate() {
                stock[j] += bord.variation_stock_j;
                let energie = 0.5
                    * RHO
                    * G
                    * LARGEUR
                    * (G * PAS.profondeur_m).sqrt()
                    * canal.relaxation_s()
                    * bord.effort_final_m.powi(2);
                assert!((stock[j] - energie).abs() < 1e-12);
                assert!(bord.energie_absorbee_j >= 0.);
            }
        }
    }
}

#[test]
fn accord_normal_vs_reponse_harmonique_independante_et_stockage() {
    let grille = Discretisation {
        profondeur_m: 10.,
        dx_m: 64.,
        dz_m: 2.,
        dt_s: 1. / 32.,
    };
    let cuve = CuveDispersiveP01::sans_debit_initial(grille, 4, 192, &[0.; 768], RHO).unwrap();
    let mut canal = CanalP01::nouveau(cuve).unwrap();
    let a = canal.accord_normal(6.).unwrap();
    assert!((a.admittance_m_s - 2.307404099).abs() < 1e-8);
    assert!((a.capacite_m - 2.44862423).abs() < 1e-8);
    let p = canal
        .avancer(
            a.bord(1e-8),
            BordP01::Charge {
                admittance_m_s: (G * 10.).sqrt(),
            },
            None,
        )
        .unwrap();
    verifier(p);
    assert!(p.amont.variation_stock_j > 0.);
    assert!(p.aval.energie_absorbee_j >= 0.);
    assert!(canal.accord_normal(2.).is_err());
}

#[test]
fn retour_normal_au_mur_hors_accord_et_independant_de_la_commande() {
    let grille = Discretisation {
        profondeur_m: 10.,
        dz_m: 2.,
        dx_m: 64.,
        ..PAS
    };
    let cuve = CuveDispersiveP01::sans_debit_initial(grille, 4, 192, &[0.; 768], RHO).unwrap();
    let canal = CanalP01::nouveau(cuve).unwrap();
    let charge = canal.accord_normal(6.).unwrap();
    assert_eq!(
        canal.retour_normal(6., charge.bord(0.)).unwrap().module(),
        0.
    );
    let r = canal.retour_normal(8., charge.bord(0.)).unwrap();
    // Deux entrées indépendantes de la cuve finie, voir check_echanges_p01.py.
    assert!((r.re - 0.2879461533).abs() < 1e-9);
    assert!((r.im + 0.0952822120).abs() < 1e-9);
    assert_eq!(r, canal.retour_normal(8., charge.bord(-0.1)).unwrap());
    for bord in [MUR, BordP01::DebitSortant { debit_m2_s: 0.1 }] {
        let r = canal.retour_normal(8., bord).unwrap();
        assert_eq!((r.re, r.im), (1., 0.));
    }
    assert!(canal.retour_normal(2., MUR).is_err());
    assert!(canal.retour_normal(8., charge.bord(f64::NAN)).is_err());
    assert!(
        canal
            .retour_normal(
                8.,
                BordP01::Charge {
                    admittance_m_s: -1.
                }
            )
            .is_err()
    );
}

#[test]
fn memoire_continue_et_pas_refuse_sans_modification_du_stock() {
    let mut canal = CanalP01::nouveau(cuve(LoiDispersion::Ms92, &[0.; NX * NZ])).unwrap();
    let accord = canal.accord_normal(6.).unwrap();
    let a = canal.avancer(accord.bord(0.01), MUR, None).unwrap();
    assert!(canal.avancer(MUR, MUR, None).is_err());
    assert!(canal.avancer(accord.bord(f64::NAN), MUR, None).is_err());
    let b = canal.avancer(accord.bord(0.), MUR, None).unwrap();
    assert_eq!(b.etat.temps_s, 2. * PAS.dt_s);
    let stock = 0.5 * RHO * G * LARGEUR * accord.capacite_m * b.amont.effort_final_m.powi(2);
    assert!((a.amont.variation_stock_j + b.amont.variation_stock_j - stock).abs() < 1e-13);
    verifier(b);
}

#[test]
fn sans_echanges_champs_identiques_au_chemin_ferme() {
    let eta: Vec<_> = (0..NX * NZ)
        .map(|i| 0.01 * (0.12 * i as f64).cos())
        .collect();
    for loi in LOIS {
        let mut temoin = cuve(loi, &eta);
        let mut canal = CanalP01::nouveau(cuve(loi, &eta)).unwrap();
        temoin.avancer_un_pas().unwrap();
        let p = canal.avancer(MUR, MUR, None).unwrap();
        verifier(p);
        assert_eq!(canal.cuve().eta_m(), temoin.eta_m());
        assert_eq!(canal.cuve().debits_m2_s(), temoin.debits_m2_s());
        assert_eq!(p.etat.energie_j, temoin.bilan().energie_j);
    }
}

#[test]
fn apport_uniforme_depuis_le_repos_travail_au_milieu_et_retrait() {
    let taux = 0.004;
    let aire = LARGEUR * NZ as f64 * PAS.dz_m;
    let h = taux * PAS.dt_s;
    let attendu = RHO * G * aire * h * h / 2.;
    for loi in LOIS {
        let mut canal = CanalP01::nouveau(cuve(loi, &[0.; NX * NZ])).unwrap();
        for signe in [1., -1.] {
            let p = canal
                .avancer(MUR, MUR, Some(&[signe * taux; NX * NZ]))
                .unwrap();
            verifier(p);
            assert!((p.volume_source_m3 - signe * aire * h).abs() < 1e-14);
            assert!((p.travail_source_j - signe * attendu).abs() < 1e-14);
            assert_eq!(p.aval.volume_sortant_m3, 0.);
            assert_eq!(p.amont.energie_sortante_j, 0.);
        }
        assert!(canal.cuve().bilan().energie_j < 1e-20);
    }
}

#[test]
fn debit_impose_entrant_equivaut_a_une_source_sur_la_premiere_ligne() {
    let debit = 0.025;
    for loi in LOIS {
        let mut port = CanalP01::nouveau(cuve(loi, &[0.; NX * NZ])).unwrap();
        let mut reference = CanalP01::nouveau(cuve(loi, &[0.; NX * NZ])).unwrap();
        let mut s = [0.; NX * NZ];
        s[..NX].fill(debit / PAS.dz_m);
        let p = port
            .avancer(BordP01::DebitSortant { debit_m2_s: -debit }, MUR, None)
            .unwrap();
        let r = reference.avancer(MUR, MUR, Some(&s)).unwrap();
        verifier(p);
        verifier(r);
        assert!((p.amont.volume_sortant_m3 + debit * LARGEUR * PAS.dt_s).abs() < 1e-15);
        assert!(p.amont.energie_sortante_j < 0.);
        assert!((p.amont.energie_sortante_j + r.travail_source_j).abs() < 1e-12);
        assert_eq!(port.cuve().eta_m(), reference.cuve().eta_m());
    }
}

#[test]
fn charges_passives_couplees_sortie_ou_entree_de_volume_sans_creation_energie() {
    for loi in LOIS {
        for h in [0.003, -0.003] {
            let mut canal = CanalP01::nouveau(cuve(loi, &[h; NX * NZ])).unwrap();
            let e0 = canal.cuve().bilan().energie_j;
            let p = canal.avancer(CHARGE, CHARGE, None).unwrap();
            verifier(p);
            assert!(p.etat.energie_j < e0);
            for bord in [p.amont, p.aval] {
                assert!(bord.volume_sortant_m3 * h > 0.);
                assert!(bord.energie_sortante_j > 0.);
                let perte = PAS.dt_s * RHO * G * LARGEUR * 7. * bord.effort_m.powi(2);
                assert!((bord.energie_sortante_j - perte).abs() < 1e-10);
            }
            assert!((p.amont.effort_m - p.aval.effort_m).abs() < 1e-14);
        }
    }
}

#[test]
fn source_non_uniforme_et_bords_distincts() {
    for loi in LOIS {
        let mut canal = CanalP01::nouveau(cuve(loi, &[0.; NX * NZ])).unwrap();
        let mut source = [0.; NX * NZ];
        source[6] = 0.002;
        source[24] = -0.002;
        let charge = BordP01::Charge {
            admittance_m_s: 0.7,
        };
        for _ in 0..8 {
            let p = canal.avancer(CHARGE, charge, Some(&source)).unwrap();
            verifier(p);
            assert_eq!(p.volume_source_m3, 0.);
            assert!(p.travail_source_j > 0.);
        }
    }
}

#[test]
fn refus_conserve_etat_et_identifiant_de_loi() {
    let loi = LoiDispersion::Pade22;
    let mut canal = CanalP01::nouveau(cuve(loi, &[0.; NX * NZ])).unwrap();
    for (bord, s) in [
        (
            BordP01::Charge {
                admittance_m_s: -1.,
            },
            None,
        ),
        (
            BordP01::DebitSortant {
                debit_m2_s: f64::NAN,
            },
            None,
        ),
        (MUR, Some(&[0.; 3][..])),
        (MUR, Some(&[f64::INFINITY; NX * NZ][..])),
        (MUR, Some(&[-200.; NX * NZ][..])),
    ] {
        let erreur = canal.avancer(CHARGE, bord, s).unwrap_err();
        assert_eq!(erreur.modele, loi.identifiant());
        assert_eq!(canal.cuve().bilan().temps_s, 0.);
        assert_eq!(canal.cuve().eta_m(), &[0.; NX * NZ]);
        assert_eq!(canal.cuve().debits_m2_s(), &[[0.; 2]; NX * NZ]);
    }
    verifier(canal.avancer(CHARGE, CHARGE, None).unwrap());
}
