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
fn mode_oblique_un_pas_cotes_debits_energie_et_parois() {
    let (nx, nz) = (24, 32);
    let kx = 2. * PI / 48.;
    let kz = 3. * PI / 48.;
    let sx = derivee(kx, 2.);
    let sz = derivee(kz, 1.5);
    let l = sx * sx + sz * sz;
    let angle = frequence(l) * PAS.dt_s;
    let eta: Vec<_> = (0..nx * nz)
        .map(|i| {
            let x = (i % nx) as f64 + 0.5;
            let z = (i / nx) as f64 + 0.5;
            0.01 * (kx * 2. * x).cos() * (kz * 1.5 * z).cos()
        })
        .collect();
    let mut c = CuveDispersiveP01::sans_debit_initial(PAS, nx, nz, &eta, 1025.).unwrap();
    let e0 = c.bilan().energie_j;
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
