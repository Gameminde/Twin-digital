//! Benchmarks internationaux de Vérification & Validation (ASME V&V 10 — Niveau 2/3)
//! pour le solveur hydrodynamique dispersif **Celeris / Madsen & Sørensen (1992)** :
//!
//! 1. **Q10 — Beji & Battjes (1993 / 1994)** : Propagation non-linéaire d'une houle monochromatique
//!    ($T = 2,0\text{ s}$, $H_0 = 0,020\text{ m}$) au-dessus d'une barre trapézoïdale immergée
//!    ($d_0 = 0,40\text{ m} \to d_{\text{crête}} = 0,10\text{ m}$, talus amont $1:20$, crête $2,0\text{ m}$,
//!    talus aval $1:10$), vérifiant l'enrichissement non-linéaire de l'harmonique lié $2f$ sur la crête
//!    puis sa libération dispersive en aval de la barre (`WG1..WG7`).
//!    - Sources primaires : `[V: Beji & Battjes 1993, Coastal Engineering 19, 151–162 ; Beji & Battjes 1994, Coastal Engineering 23, 1–16]`.
//!
//! 2. **Q11 — Berkhoff, Booy & Radder (1982)** : Focalisation 2DH par réfraction–diffraction combinées
//!    au-dessus d'un haut-fond elliptique posé sur une pente plane $1:50$ tournée de $20^\circ$
//!    ($d_0 = 0,45\text{ m}$, $d_{\min} \approx 0,134\text{ m}$, $T = 1,0\text{ s}$, $a_0 = 0,0232\text{ m}$),
//!    vérifiant la caustique d'amplification derrière le centre du haut-fond ($x \in [3, 6]\text{ m}$)
//!    encadrée par les deux sillons latéraux d'interférence destructive.
//!    - Sources primaires : `[V: Berkhoff, Booy & Radder 1982, Coastal Engineering 6, 255–279 ; Lannes & Marche 2015 §4.7]`.

use std::f64::consts::PI;

use lem_physics::solveur_celeris::{
    ConfigBassin2DMs92, ConfigCanal1DMs92, simuler_bassin_2d_ms92_bathymetrie,
    simuler_canal_1d_ms92_non_lineaire,
};
use lem_physics::G;

const RHO_EAU_DOUCE_BASSIN: f64 = 1000.0;

/// Extrait l'amplitude complexe $|A_m|$ (`m`) de l'harmonique $m \cdot f_1$ sur une fenêtre comportant
/// un nombre entier exact de périodes fondamentales (zéro fuite spectrale).
fn amplitude_harmonique_fourier(serie: &[f64], temps_s: &[f64], omega_1: f64, ordre_m: usize) -> f64 {
    assert_eq!(serie.len(), temps_s.len());
    let n = serie.len().max(1) as f64;
    let om = (ordre_m as f64) * omega_1;
    let mut c_acc = 0.0_f64;
    let mut s_acc = 0.0_f64;
    for (&eta, &t) in serie.iter().zip(temps_s.iter()) {
        let (sw, cw) = (om * t).sin_cos();
        c_acc += eta * cw;
        s_acc += eta * sw;
    }
    (2.0 / n) * c_acc.hypot(s_acc)
}

/// **Q10 — Benchmark International Beji & Battjes (1993 / 1994)** :
/// Enrichissement énergétique de l'harmonique `2f` sur et derrière la barre trapézoïdale immergée.
#[test]
fn vv_beji_battjes_1993_barre_trapezoidale_generation_et_liberation_harmoniques_2f() {
    // Géométrie expérimentale exacte du canal de Delft (Beji & Battjes 1993 Fig. 1 & FORTRAN 1994) :
    // - [0,0 ; 6,0 m]   : fond plat d0 = 0,40 m
    // - [6,0 ; 12,0 m]  : rampe montante 1:20 -> d(x) = 0,40 - 0,05 * (x - 6,0)
    // - [12,0 ; 14,0 m] : crête horizontale immergée d_c = 0,10 m
    // - [14,0 ; 17,0 m] : rampe descendante 1:10 -> d(x) = 0,10 + 0,10 * (x - 14,0)
    // - [17,0 ; 30,0 m] : palier aval constant d0 = 0,40 m + zone d'absorption non réfléchissante
    let dx = 0.025_f64;
    let l_canal = 30.0_f64;
    let nx = (l_canal / dx).round() as usize + 1;
    let mut profondeur_d_m = Vec::with_capacity(nx);
    for i in 0..nx {
        let x = i as f64 * dx;
        let d = if x <= 6.0 {
            0.40
        } else if x <= 12.0 {
            0.40 - 0.05 * (x - 6.0)
        } else if x <= 14.0 {
            0.10
        } else if x <= 17.0 {
            0.10 + 0.10 * (x - 14.0)
        } else {
            0.40
        };
        profondeur_d_m.push(d);
    }

    // Les 7 sondes expérimentales de Beji & Battjes (1994, cas SL : T = 2,0 s, H0 = 0,020 m)
    let sondes_x_m = vec![5.7, 10.5, 12.5, 13.5, 14.5, 15.7, 17.3];
    let periode_t_s = 2.0_f64;
    let hauteur_incidente_h0_m = 0.020_f64;

    let cfg = ConfigCanal1DMs92 {
        dx_m: dx,
        periode_t_s,
        hauteur_incidente_h0_m,
        nb_periodes_warmup: 15,
        nb_periodes_analyse: 5,
        profondeur_d_m,
        abscisses_sondes_m: sondes_x_m.clone(),
        longueur_relaxation_amont_m: 4.2,
        longueur_absorption_aval_m: 7.5,
    };

    let res = simuler_canal_1d_ms92_non_lineaire(&cfg)
        .expect("la simulation 1D MS92 de Beji & Battjes (1993) doit converger sans erreur");

    let omega_1 = 2.0 * PI / periode_t_s;
    let mut energies_1f = Vec::with_capacity(sondes_x_m.len());
    let mut energies_2f = Vec::with_capacity(sondes_x_m.len());
    let mut fractions_2f = Vec::with_capacity(sondes_x_m.len());
    let mut amps_1f = Vec::with_capacity(sondes_x_m.len());
    let mut amps_2f = Vec::with_capacity(sondes_x_m.len());

    println!("\n=== V&V BEJI & BATTJES (1993) — BARRE TRAPÉZOÏDALE SUBMERGÉE (T=2.0s, H0=0.020m) ===");
    for (g, &xg) in sondes_x_m.iter().enumerate() {
        let a1 = amplitude_harmonique_fourier(&res.series_sondes_m[g], &res.temps_analyse_s, omega_1, 1);
        let a2 = amplitude_harmonique_fourier(&res.series_sondes_m[g], &res.temps_analyse_s, omega_1, 2);
        let a3 = amplitude_harmonique_fourier(&res.series_sondes_m[g], &res.temps_analyse_s, omega_1, 3);
        let e1 = 0.5 * RHO_EAU_DOUCE_BASSIN * G * a1 * a1;
        let e2 = 0.5 * RHO_EAU_DOUCE_BASSIN * G * a2 * a2;
        let e3 = 0.5 * RHO_EAU_DOUCE_BASSIN * G * a3 * a3;
        let e_tot = (e1 + e2 + e3).max(1e-12);
        let frac2 = e2 / e_tot;

        println!(
            "  WG{} (x={:4.1} m) : A1={:6.4} m | A2={:6.4} m | A3={:6.4} m | E_2f/E_tot = {:5.1} %",
            g + 1,
            xg,
            a1,
            a2,
            a3,
            frac2 * 100.0
        );

        amps_1f.push(a1);
        amps_2f.push(a2);
        energies_1f.push(e1);
        energies_2f.push(e2);
        fractions_2f.push(frac2);
    }

    // 1. Sonde incidente WG1 (x = 5,7 m, pied amont) : onde monochromatique quasi pure autour de H0 = 20 mm
    let h_wg1 = 2.0 * amps_1f[0];
    assert!(
        (0.016..=0.024).contains(&h_wg1),
        "WG1 (x=5.7 m) doit restituer la hauteur fondamentale incidente H0≈0.020 m (obtenu {h_wg1:.4} m)"
    );
    assert!(
        fractions_2f[0] < 0.04,
        "Au pied amont WG1, l'énergie harmonique 2f doit être négligeable (< 4 %, obtenu {:.2} %)",
        fractions_2f[0] * 100.0
    );

    // 2. Sur la crête peu profonde d=0,10 m (WG3 x=12,5 m & WG4 x=13,5 m) : fort transfert non-linéaire vers 2f !
    let e2_crete_max = energies_2f[2].max(energies_2f[3]);
    let frac2_crete_max = fractions_2f[2].max(fractions_2f[3]);
    assert!(
        e2_crete_max > 8.0 * energies_2f[0] && frac2_crete_max > 0.12,
        "Sur la crête de la barre (WG3/WG4), l'énergie 2f doit s'enrichir massivement (>8x WG1 et >12% du spectre, obtenu ratio={:.1}x, part={:.1}%)",
        e2_crete_max / energies_2f[0].max(1e-12),
        frac2_crete_max * 100.0
    );

    // 3. En aval de la barre par d=0,40 m (WG6 x=15,7 m & WG7 x=17,3 m) : libération des harmoniques libres 2f !
    let frac2_aval = fractions_2f[5].max(fractions_2f[6]);
    assert!(
        energies_2f[6] > 5.0 * energies_2f[0] && frac2_aval > 0.10,
        "Derrière la barre (WG6/WG7), l'harmonique 2f libéré doit persister fortement (>5x WG1 et >10% d'énergie, obtenu {:.1}%)",
        frac2_aval * 100.0
    );
    assert!(energies_1f[0] > 0.0);
}

/// **Q11 — Benchmark International Berkhoff, Booy & Radder (1982)** :
/// Focalisation 2DH par réfraction–diffraction derrière le haut-fond elliptique sur pente $1:50$ tournée de $20^\circ$.
#[test]
fn vv_berkhoff_booy_radder_1982_haut_fond_elliptique_focalisation_2d() {
    // Géométrie exacte de Berkhoff, Booy & Radder (1982) / Lannes & Marche (2015) / Basilisk `shoal.c` :
    // Domaine x ∈ [-10,0 ; +12,0 m], y ∈ [-9,0 ; +9,0 m], onde incidente T = 1,0 s selon +X
    let x_min = -10.0_f64;
    let x_max = 12.0_f64;
    let y_min = -9.0_f64;
    let y_max = 9.0_f64;
    let dx = 0.125_f64;
    let dy = 0.125_f64;
    let nx = ((x_max - x_min) / dx).round() as usize + 1; // 177
    let ny = ((y_max - y_min) / dy).round() as usize + 1; // 145

    let alpha = 20.0_f64.to_radians();
    let (sin_a, cos_a) = alpha.sin_cos();
    let h0_deep = 0.45_f64;

    let mut profondeur_d_m = vec![h0_deep; nx * ny];
    for iy in 0..ny {
        let y = y_min + iy as f64 * dy;
        for ix in 0..nx {
            let x = x_min + ix as f64 * dx;
            let xr = x * cos_a - y * sin_a;
            let yr = x * sin_a + y * cos_a;

            let z_slope = if xr >= -5.82 { (xr + 5.82) / 50.0 } else { 0.0 };
            let ell_mask = (xr / 3.0).powi(2) + (yr / 4.0).powi(2);
            let z_shoal = if ell_mask <= 1.0 {
                let rad = (1.0 - (xr / 3.75).powi(2) - (yr / 5.0).powi(2)).max(0.0);
                -0.30 + 0.50 * rad.sqrt()
            } else {
                0.0
            };
            let d_loc = (h0_deep - z_slope - z_shoal).max(0.06);
            profondeur_d_m[iy * nx + ix] = d_loc;
        }
    }

    // Vérification géométrique au centre exact du haut-fond (0, 0) : d(0,0) = 0.45 - 5.82/50 - 0.20 = 0.1336 m
    let ix_0 = ((-x_min) / dx).round() as usize;
    let iy_0 = ((-y_min) / dy).round() as usize;
    let d_centre = profondeur_d_m[iy_0 * nx + ix_0];
    assert!(
        (d_centre - 0.1336).abs() < 2e-3,
        "Profondeur au sommet du haut-fond elliptique attendue ≈ 0.1336 m, obtenu {d_centre:.4} m"
    );

    let cfg = ConfigBassin2DMs92 {
        nx,
        ny,
        x_min_m: x_min,
        y_min_m: y_min,
        dx_m: dx,
        dy_m: dy,
        periode_t_s: 1.0,
        amplitude_incidente_a0_m: 0.0232,
        nb_periodes_warmup: 30,
        nb_periodes_analyse: 5,
        longueur_relaxation_amont_m: 2.8,
        longueur_absorption_aval_m: 3.4,
        profondeur_d_m,
    };

    let out = simuler_bassin_2d_ms92_bathymetrie(&cfg)
        .expect("la simulation 2DH MS92 de Berkhoff et al. (1982) doit converger sans erreur");

    // Normalisation rigoureuse par la hauteur incidente effective mesurée en amont du talus (`x = -6.5 m`)
    let ix_inc = ((-6.5 - x_min) / dx).round() as usize;
    let mut h_offshore: Vec<f64> = (-4..=4)
        .map(|ky| {
            let y_g = ky as f64 * 0.75;
            let iy = ((y_g - y_min) / dy).round() as usize;
            out.h_harmonique_m[iy * nx + ix_inc]
        })
        .collect();
    h_offshore.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let h_inc = h_offshore[h_offshore.len() / 2];
    assert!(
        (0.036..=0.056).contains(&h_inc),
        "Hauteur incidente délivrée devant le talus attendue proche de 2*a0=0.0464 m, obtenu {h_inc:.4} m"
    );

    // Analyse de la Section transversale 3 (`x = 5.0 m`, zone de focalisation maximale derrière le haut-fond)
    let ix_sec3 = ((5.0 - x_min) / dx).round() as usize;
    let mut kd_focus_max = 0.0_f64;
    let mut y_focus_max = 0.0_f64;
    let mut kd_flanc_neg_min = f64::INFINITY;
    let mut kd_flanc_pos_min = f64::INFINITY;

    for iy in 0..ny {
        let y = y_min + iy as f64 * dy;
        let kd = out.h_harmonique_m[iy * nx + ix_sec3] / h_inc;
        if y.abs() <= 2.0 && kd > kd_focus_max {
            kd_focus_max = kd;
            y_focus_max = y;
        }
        if (-4.5..=-1.0).contains(&y) && kd < kd_flanc_neg_min {
            kd_flanc_neg_min = kd;
        }
        if (1.0..=4.5).contains(&y) && kd < kd_flanc_pos_min {
            kd_flanc_pos_min = kd;
        }
    }

    // Recherche du pic global le long du faisceau focal (`x ∈ [3.0, 7.0] m`, `|y| <= 2.2 m`)
    let mut kd_beam_peak = 0.0_f64;
    for ix in ((3.0 - x_min) / dx).round() as usize..=((7.0 - x_min) / dx).round() as usize {
        for iy in ((-2.2 - y_min) / dy).round() as usize..=((2.2 - y_min) / dy).round() as usize {
            let kd = out.h_harmonique_m[iy * nx + ix] / h_inc;
            if kd > kd_beam_peak {
                kd_beam_peak = kd;
            }
        }
    }

    println!("\n=== V&V BERKHOFF, BOOY & RADDER (1982) — HAUT-FOND ELLIPTIQUE 2D (T=1.0s, a0=23.2mm) ===");
    println!(
        "  H_inc amont = {:.4} m | Section 3 (x=5.0m) : H/H0_max = {:.3} (à y={:+.2}m) | Flancs min = ({:.3}, {:.3}) | Pic faisceau [3..7m] = {:.3}",
        h_inc, kd_focus_max, y_focus_max, kd_flanc_neg_min, kd_flanc_pos_min, kd_beam_peak
    );

    assert!(
        kd_focus_max >= 1.45 && kd_beam_peak >= 1.55 && kd_beam_peak <= 2.85,
        "Focalisation réfraction-diffraction attendue derrière le haut-fond elliptique (H/H0 >= 1.55, obtenu sec3={kd_focus_max:.3}, faisceau={kd_beam_peak:.3})"
    );
    assert!(
        kd_flanc_neg_min < 0.90 && kd_flanc_pos_min < 0.90,
        "Les deux sillons latéraux d'interférence destructive doivent encadrer le faisceau focal (H/H0 < 0.90, obtenu {:.3} et {:.3})",
        kd_flanc_neg_min,
        kd_flanc_pos_min
    );
}

/// **AG-03 — Tests négatifs obligatoires sur les bornes physiques des solveurs V&V MS92**.
#[test]
fn vv_gardes_domaine_ag03_solveurs_ms92() {
    let bad_1d = ConfigCanal1DMs92 {
        dx_m: -0.05,
        periode_t_s: 2.0,
        hauteur_incidente_h0_m: 0.02,
        nb_periodes_warmup: 2,
        nb_periodes_analyse: 1,
        profondeur_d_m: vec![0.40; 64],
        abscisses_sondes_m: vec![1.0],
        longueur_relaxation_amont_m: 1.0,
        longueur_absorption_aval_m: 1.0,
    };
    assert!(simuler_canal_1d_ms92_non_lineaire(&bad_1d).is_err());

    let bad_2d = ConfigBassin2DMs92 {
        nx: 32,
        ny: 32,
        x_min_m: 0.0,
        y_min_m: 0.0,
        dx_m: 0.2,
        dy_m: 0.2,
        periode_t_s: 0.0, // invalide
        amplitude_incidente_a0_m: 0.02,
        nb_periodes_warmup: 2,
        nb_periodes_analyse: 1,
        longueur_relaxation_amont_m: 1.0,
        longueur_absorption_aval_m: 1.0,
        profondeur_d_m: vec![0.45; 32 * 32],
    };
    assert!(simuler_bassin_2d_ms92_bathymetrie(&bad_2d).is_err());
}
