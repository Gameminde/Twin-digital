use super::*;

const PAS: Discretisation = Discretisation {
    profondeur_m: 10.,
    dx_m: 2.,
    dz_m: 1.5,
    dt_s: 1. / 32.,
};

#[test]
fn phase_imposee_controle_independant_et_echange_des_axes() {
    let p = preparer_mode_p01(PAS, 6., 30., 300.).unwrap();
    let permute = Discretisation {
        dx_m: PAS.dz_m,
        dz_m: PAS.dx_m,
        ..PAS
    };
    let r = preparer_mode_p01(permute, 6., 60., 300.).unwrap();
    assert!((p.k_airy_rad_m - 0.129833159).abs() < 1e-9);
    assert!((p.k_complet_rad_m - r.k_complet_rad_m).abs() < 1e-14);
    assert!(
        (p.ecart_total_deg - p.ecart_modele_deg - p.ecart_espace_deg - p.ecart_temps_deg).abs()
            < 1e-11
    );
    let k = p.k_complet_rad_m;
    let l = derivee(k * 0.5, 2.).powi(2) + derivee(k * 3_f64.sqrt() / 2., 1.5).powi(2);
    assert!((frequence(l) - TAU / 6.).abs() < 1e-13);
    assert!(p.ecart_modele_deg < 0. && p.ecart_espace_deg > 0. && p.ecart_temps_deg > 0.);
}

#[test]
fn nyquist_profondeur_et_donnees_invalides() {
    for (g, t, theta) in [
        (PAS, 2., 0.),
        (PAS, 6., f64::NAN),
        (Discretisation { dt_s: 3., ..PAS }, 6., 0.),
        (Discretisation { dx_m: 25., ..PAS }, 6., 90.),
        (Discretisation { dz_m: 0., ..PAS }, 6., 90.),
    ] {
        assert!(preparer_mode_p01(g, t, theta, 300.).is_err());
    }
    assert!(CuveDispersiveP01::sans_debit_initial(PAS, 4, 4, &[0.; 15], 1025.).is_err());
    assert!(CuveDispersiveP01::sans_debit_initial(PAS, 4, 4, &[-10.; 16], 1025.).is_err());
}

// Écriture trigonométrique des poids 9/8 et -1/24, sans appel au symbole Rust.
fn derivee(k: f64, h: f64) -> f64 {
    let a = k * h / 2.;
    2. * (9. * a.sin() / 8. - (3. * a).sin() / 24.) / h
}

fn frequence(l: f64) -> f64 {
    let pulsation = (98.0665 * l * (1. + 100. * l / 15.) / (1. + 40. * l)).sqrt();
    64. * (pulsation / 64.).atan()
}

#[test]
fn guide_mode_zero_et_vitesse_normale_a_indice_fixe() {
    for loi in [LoiDispersion::Ms92, LoiDispersion::Pade22] {
        let normal = loi.propagation(PAS, 6., 0., 384.).unwrap();
        let guide = mode_transversal_p01(loi, PAS, 128, 0, 6.).unwrap();
        for (branche, onde) in [(guide.airy, normal.airy), (guide.grille, normal.complet)] {
            let BrancheP01::Propagative {
                kz_rad_m,
                groupe_z_m_s,
            } = branche
            else {
                panic!()
            };
            assert!((kz_rad_m - onde.k_rad_m).abs() < 1e-13);
            assert!((groupe_z_m_s - onde.groupe_axial_m_s).abs() < 1e-12);
        }
        let guide = mode_transversal_p01(loi, PAS, 128, 10, 6.).unwrap();
        assert!(guide.propagation_commune());
        for (branche, physique) in [(guide.airy, true), (guide.grille, false)] {
            let BrancheP01::Propagative {
                kz_rad_m: z,
                groupe_z_m_s: cg,
            } = branche
            else {
                panic!()
            };
            let pulsation = |q: f64| {
                let x = 10. * PI / 256.;
                if physique {
                    let k = x.hypot(q);
                    return (G * k * (10. * k).tanh()).sqrt();
                }
                let l = derivee(x, 2.).powi(2) + derivee(q, 1.5).powi(2);
                if loi == LoiDispersion::Ms92 {
                    return frequence(l);
                }
                let y = l * 100.;
                let r = (945. + 105. * y + y * y) / (945. + 420. * y + 15. * y * y);
                64. * ((98.0665 * l * r).sqrt() / 64.).atan()
            };
            assert!((pulsation(z) - TAU / 6.).abs() < 1e-11);
            let vitesse = (pulsation(z + 1e-6) - pulsation(z - 1e-6)) / 2e-6;
            assert!((cg - vitesse).abs() < 1e-8);
        }
    }
}

#[test]
fn guide_coupure_physique_et_numerique_sans_faux_flux() {
    use BrancheP01::*;
    let x = 10. * PI / 256.;
    let t_air = TAU / (G * x * (10. * x).tanh()).sqrt();
    let t_num = TAU / frequence(derivee(x, 2.).powi(2));
    let mode = |t| mode_transversal_p01(LoiDispersion::Ms92, PAS, 128, 10, t).unwrap();
    for (t, physique) in [(t_air, true), (t_num, false)] {
        let branche = |p| {
            if physique {
                mode(p).airy
            } else {
                mode(p).grille
            }
        };
        assert!(matches!(branche(t * (1. - 1e-7)), Propagative { .. }));
        assert_eq!(branche(t), Rasante);
        assert!(!mode(t).propagation_commune());
        assert_eq!(branche(t * (1. + 1e-7)), Evanescente);
    }
    // Une bande étroite existe où MS92 coupe une onde physique.
    let milieu = mode((t_air + t_num) / 2.);
    assert!(matches!(milieu.airy, Propagative { .. }));
    assert_eq!(milieu.grille, Evanescente);
    assert!(!milieu.propagation_commune());
}

#[test]
fn guide_refuse_modes_artificiels_et_sous_echantillonnage() {
    use BrancheP01::*;
    let guide = |nx, m, t| {
        let g = Discretisation {
            dx_m: 256. / nx as f64,
            dz_m: 2.,
            ..PAS
        };
        mode_transversal_p01(LoiDispersion::Ms92, g, nx, m, t).unwrap()
    };
    for (nx, m, t, cible) in [(32, 14, 5., 0.660125327), (16, 11, 6., 1.577298598)] {
        let faux = guide(nx, m, t);
        assert_eq!(faux.airy, Evanescente);
        let Propagative { groupe_z_m_s, .. } = faux.grille else {
            panic!()
        };
        assert!((groupe_z_m_s - cible).abs() < 1e-8);
        assert!(!faux.propagation_commune());
        assert_eq!(guide(128, m, t).grille, Evanescente);
    }
    let absent = guide(4, 4, 8.);
    assert!(matches!(absent.airy, Propagative { .. }));
    assert_eq!(absent.grille, NonResolue);
    for dz_m in [20., 30.] {
        let g = Discretisation { dz_m, ..PAS };
        let r = mode_transversal_p01(LoiDispersion::Ms92, g, 128, 0, 6.).unwrap();
        assert_eq!(r.grille, NonResolue);
    }
    for (nx, t) in [(3, 6.), (4, f64::NAN), (4, 2. * PAS.dt_s), (4, 2.)] {
        assert!(mode_transversal_p01(LoiDispersion::Pade22, PAS, nx, 0, t).is_err());
    }
}

#[test]
fn guide_mode_artificiel_confirme_en_temps_et_invisible_au_port_moyen() {
    let g = Discretisation {
        dx_m: 8.,
        dz_m: 2.,
        ..PAS
    };
    let (nx, nz) = (32, 64);
    let kx = 14. * PI / 256.;
    let kz = PI / 128.;
    let w = frequence(derivee(kx, 8.).powi(2) + derivee(kz, 2.).powi(2));
    let mode = mode_transversal_p01(LoiDispersion::Ms92, g, nx, 14, TAU / w).unwrap();
    assert_eq!(mode.airy, BrancheP01::Evanescente);
    let BrancheP01::Propagative { kz_rad_m, .. } = mode.grille else {
        panic!()
    };
    assert!((kz_rad_m - kz).abs() < 1e-12);
    let eta: Vec<_> = (0..nx * nz)
        .map(|i| {
            let x = (i % nx) as f64 + 0.5;
            let z = (i / nx) as f64 + 0.5;
            0.01 * (kx * 8. * x).cos() * (kz * 2. * z).cos()
        })
        .collect();
    let cuve = CuveDispersiveP01::sans_debit_initial(g, nx, nz, &eta, 1025.).unwrap();
    let e0 = cuve.bilan().energie_j;
    let mut canal = CanalRepartiP01::nouveau(cuve, false).unwrap();
    // Les deux extrémités absorbent la moyenne, nulle pour ce mode.
    for n in 1..=32 {
        let pas = canal.avancer(0.).unwrap();
        for bord in [pas.amont, pas.aval] {
            assert!(bord.debit_sortant_m2_s.abs() < 1e-12);
            assert!(bord.energie_absorbee_j.abs() < 1e-14);
        }
        let facteur = (n as f64 * g.dt_s * w).cos();
        assert!((pas.etat.energie_j / e0 - 1.).abs() < 1e-9);
        for (valeur, initiale) in canal.cuve().eta_m().iter().zip(&eta) {
            assert!((valeur - facteur * initiale).abs() < 1e-11);
        }
    }
}

#[test]
fn vitesse_du_paquet_par_difference_de_deux_frequences_voisines() {
    let (x, z) = 33_f64.to_radians().sin_cos();
    for loi in [LoiDispersion::Ms92, LoiDispersion::Pade22] {
        let p = loi.propagation(PAS, 5., 33., 300.).unwrap();
        for (etape, onde) in [p.airy, p.continu, p.espace, p.complet]
            .into_iter()
            .enumerate()
        {
            let omega = |kx: f64, kz: f64| {
                if etape == 0 {
                    let k = kx.hypot(kz);
                    return (9.80665 * k * (10. * k).tanh()).sqrt();
                }
                let l = if etape == 1 {
                    kx * kx + kz * kz
                } else {
                    derivee(kx, 2.).powi(2) + derivee(kz, 1.5).powi(2)
                };
                let y = 100. * l;
                let rapport = match loi {
                    LoiDispersion::Ms92 => (15. + y) / (15. + 6. * y),
                    LoiDispersion::Pade22 => {
                        (945. + 105. * y + y * y) / (945. + 420. * y + 15. * y * y)
                    }
                };
                let w = (98.0665 * l * rapport).sqrt();
                if etape == 3 {
                    64. * (w / 64.).atan()
                } else {
                    w
                }
            };
            let (kx, kz) = (x * onde.k_rad_m, z * onde.k_rad_m);
            assert!((omega(kx, kz) - TAU / 5.).abs() < 1e-11);
            let h = 1e-6;
            let gx = (omega(kx + h, kz) - omega(kx - h, kz)) / (2. * h);
            let gz = (omega(kx, kz + h) - omega(kx, kz - h)) / (2. * h);
            assert!((onde.groupe_xz_m_s[0] - gx).abs() < 1e-8);
            assert!((onde.groupe_xz_m_s[1] - gz).abs() < 1e-8);
            assert!((onde.temps_groupe_s - 300. / (x * gx + z * gz)).abs() < 1e-7);
            assert!(
                (onde.derive_transverse_m - onde.temps_groupe_s * (z * gx - x * gz)).abs() < 1e-7
            );
        }
    }
}

#[test]
fn cinq_secondes_distinguer_erreur_physique_et_grille() {
    let grille = Discretisation { dz_m: 2., ..PAS };
    let ref_ms = LoiDispersion::Ms92
        .propagation(grille, 5., 0., 300.)
        .unwrap();
    let p = LoiDispersion::Pade22
        .propagation(grille, 5., 0., 300.)
        .unwrap();
    let ecart = |onde: OndeP01| ((onde.k_rad_m - p.airy.k_rad_m) * 300.).to_degrees();
    assert!((p.airy.groupe_axial_m_s - 4.46905).abs() < 1e-5);
    assert!(ecart(ref_ms.continu) < -13.);
    assert!((ref_ms.continu.temps_groupe_s - p.airy.temps_groupe_s) < -1.7);
    assert!(ecart(p.continu).abs() < 0.02);
    assert!((p.continu.temps_groupe_s - p.airy.temps_groupe_s).abs() < 0.004);
    assert!(ecart(p.complet).abs() < 1.);
    assert!((p.complet.temps_groupe_s - p.airy.temps_groupe_s).abs() < 0.06);
    let refus = LoiDispersion::Pade22
        .propagation(grille, 3., 0., 300.)
        .unwrap_err();
    assert_eq!(refus.modele, LoiDispersion::Pade22.identifiant());
    assert_eq!(refus.grandeur, "kd_airy");
}

#[test]
fn mode_oblique_un_pas_cotes_debits_energie_et_parois() {
    verifier_pas_oblique(LoiDispersion::Ms92);
}

#[test]
fn mode_oblique_pade22_un_pas_cotes_debits_energie_et_parois() {
    verifier_pas_oblique(LoiDispersion::Pade22);
}

fn verifier_pas_oblique(loi: LoiDispersion) {
    let (nx, nz) = (24, 32);
    let kx = 2. * PI / 48.;
    let kz = 3. * PI / 48.;
    let sx = derivee(kx, 2.);
    let sz = derivee(kz, 1.5);
    let l = sx * sx + sz * sz;
    let y = 100. * l;
    let (n, den) = match loi {
        LoiDispersion::Ms92 => (1. + y / 15., 1. + 0.4 * y),
        LoiDispersion::Pade22 => (
            (945. + 105. * y + y * y) / 945.,
            (63. + 28. * y + y * y) / 63.,
        ),
    };
    let angle = 2. * ((98.0665 * l * n / den).sqrt() * PAS.dt_s / 2.).atan();
    let eta: Vec<_> = (0..nx * nz)
        .map(|i| {
            let x = (i % nx) as f64 + 0.5;
            let z = (i / nx) as f64 + 0.5;
            0.01 * (kx * 2. * x).cos() * (kz * 1.5 * z).cos()
        })
        .collect();
    let mut c = CuveDispersiveP01::selon_loi(loi, PAS, nx, nz, &eta, None, 1025.).unwrap();
    let e0 = c.bilan().energie_j;
    let attendu = 1025. * 9.80665 * 48. * 48. * 0.01_f64.powi(2) * n / 8.;
    assert!((e0 / attendu - 1.).abs() < 1e-12);
    let b = c.avancer_un_pas().unwrap();
    assert!(b.residu_relatif <= 1e-11 && b.iterations > 0);
    assert!(b.anomalie_volume_m3.abs() < 1e-11);
    assert!((b.energie_j / e0 - 1.).abs() < 1e-11);
    // Débit à la face déduit de la continuité au point milieu.
    let q = 0.02 * (1. - angle.cos()) / (PAS.dt_s * l);
    for (i, &e) in eta.iter().enumerate() {
        let x = (i % nx) as f64;
        let z = (i / nx) as f64;
        let [u, v] = c.debits_m2_s()[i];
        let p = q * sx * (kx * 2. * (x + 1.)).sin() * (kz * 1.5 * (z + 0.5)).cos();
        let r = q * sz * (kx * 2. * (x + 0.5)).cos() * (kz * 1.5 * (z + 1.)).sin();
        assert!((u - p).abs() < 1e-11 && (v - r).abs() < 1e-11);
        assert!((c.eta_m()[i] - e * angle.cos()).abs() < 1e-12);
        if i % nx == nx - 1 {
            assert_eq!(u, 0.);
        }
        if i / nx == nz - 1 {
            assert_eq!(v, 0.);
        }
    }
}

#[test]
fn niveau_constant_et_non_convergence_sans_publication_partielle() {
    for niveau in [0., 0.002] {
        let mut c = CuveDispersiveP01::sans_debit_initial(PAS, 7, 5, &[niveau; 35], 1025.).unwrap();
        c.avancer_un_pas().unwrap();
        assert_eq!(c.eta_m(), &[niveau; 35]);
        assert_eq!(c.debits_m2_s(), &[[0.; 2]; 35]);
    }
    let pas = Discretisation { dt_s: 1e200, ..PAS };
    let mut eta = [0.; 35];
    eta[17] = 0.001;
    let mut c = CuveDispersiveP01::sans_debit_initial(pas, 7, 5, &eta, 1025.).unwrap();
    assert!(c.avancer_un_pas().is_err());
    assert_eq!(c.bilan().temps_s, 0.);
    assert_eq!(c.eta_m(), &eta);
    assert_eq!(c.debits_m2_s(), &[[0.; 2]; 35]);
}
