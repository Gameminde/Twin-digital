//! P01.0 : propagation MS92 à faible amplitude, canal horizontal, sans courant.
//! Cas fixe (T = 8 s, h = 10 m), pas une validation de site ou du solveur 2D.
//! Référence : dispersion linéaire d'Airy (houle::resoudre_k) ; séparation
//! Zelt & Skjelbreia (1992), DOI 10.1061/9780872629332.058 (bassin).
//! La projection de Fourier porte sur un nombre entier de périodes complètes.

use crate::bassin::{Complexe, decomposition_multi_sondes};
use crate::houle::resoudre_k;
use crate::solveur_celeris::{
    ConfigCanal1DMs92, SortieCanal1DMs92, simuler_canal_1d_ms92_non_lineaire,
};
use crate::{ErreurDomaine, Provenance};
use std::f64::consts::TAU;

pub const MODELE: &str = "qualification.p01.canal_ms92.v1";
pub const PROVENANCE: Provenance = Provenance::Calcule;
pub const PERIODE_S: f64 = 8.0;
pub const PROFONDEUR_M: f64 = 10.0;
pub const HAUTEUR_M: f64 = 0.02;
pub const MAILLES_M: [f64; 3] = [2.0, 1.0, 0.5];
// Nœuds communs aux trois grilles, hors génération [0,96[ et absorption ]320,480].
pub const SONDES_M: [f64; 8] = [128., 140., 158., 178., 224., 236., 254., 274.];
const PERIODES_ANALYSE: usize = 6;

#[derive(Debug)]
pub struct MesureReseau {
    pub amplitude_incidente_m: f64,
    pub erreur_amplitude_pct: f64,
    /// Inclut le défaut d'ajustement entre dispersion numérique et k d'Airy.
    pub reflexion_apparente_pct: f64,
    pub determinant_normalise: f64,
}

#[derive(Debug)]
pub struct EssaiCanal {
    pub dx_m: f64,
    pub k_airy_rad_m: f64,
    pub amont: MesureReseau,
    pub aval: MesureReseau,
    /// Phase incidente aval moins amont, corrigée du trajet théorique.
    /// Valeur principale en degrés, positive en avance, modulo un cycle.
    pub avance_phase_deg: f64,
    pub signaux: SortieCanal1DMs92,
}

fn phaseur(eta: &[f64], temps: &[f64]) -> Complexe {
    // eta = Re(A exp(+i omega t)) : la projection utilise le signe opposé.
    let mut z = Complexe::new(0.0, 0.0);
    for (&v, &t) in eta.iter().zip(temps) {
        z = z.add(Complexe::from_polar(v, -TAU * t / PERIODE_S));
    }
    z.div_real(0.5 * eta.len() as f64)
}

fn reseau(x: &[f64], z: &[Complexe], k: f64) -> Result<(MesureReseau, Complexe), ErreurDomaine> {
    // Une origine locale par réseau préserve le déphasage lors de la séparation.
    let local: Vec<_> = x.iter().map(|xi| xi - x[0]).collect();
    let fit = decomposition_multi_sondes(&local, z, None, k)?;
    let a = fit.a_incident.module();
    if !a.is_finite() || a < HAUTEUR_M * 1e-8 {
        return Err(ErreurDomaine::new(
            MODELE,
            "amplitude_incidente_m",
            a,
            (HAUTEUR_M * 1e-8, f64::INFINITY),
            "signal incident trop faible pour définir une phase",
        ));
    }
    Ok((
        MesureReseau {
            amplitude_incidente_m: a,
            erreur_amplitude_pct: 100.0 * (2.0 * a / HAUTEUR_M - 1.0),
            reflexion_apparente_pct: 100.0 * fit.coefficient_reflexion,
            determinant_normalise: fit.det_normalise,
        },
        fit.a_incident,
    ))
}

fn analyser(dx_m: f64, signaux: SortieCanal1DMs92) -> Result<EssaiCanal, ErreurDomaine> {
    let n = signaux.nb_pas_par_periode;
    let temps = &signaux.temps_analyse_s;
    let series = &signaux.series_sondes_m;
    if n < 3
        || temps.len() != n * PERIODES_ANALYSE
        || series.len() != SONDES_M.len()
        || series.iter().any(|s| s.len() != temps.len())
        || !signaux.dt_s.is_finite()
        || (signaux.dt_s * n as f64 - PERIODE_S).abs() > 1e-10
        || temps
            .windows(2)
            .any(|w| !w[0].is_finite() || (w[1] - w[0] - signaux.dt_s).abs() > 1e-10)
    {
        return Err(ErreurDomaine::new(
            MODELE,
            "fenetre_complete",
            0.0,
            (1.0, 1.0),
            "huit séries synchrones et uniformes de six périodes sont requises",
        ));
    }
    let k = resoudre_k(PERIODE_S, PROFONDEUR_M)?;
    let z: Vec<_> = series.iter().map(|s| phaseur(s, temps)).collect();
    let (amont, a) = reseau(&SONDES_M[..4], &z[..4], k)?;
    let (aval, b) = reseau(&SONDES_M[4..], &z[4..], k)?;
    let ratio = b
        .mul(a.conj())
        .mul(Complexe::from_polar(1.0, k * (SONDES_M[4] - SONDES_M[0])));
    let avance_phase_deg = ratio.im.atan2(ratio.re).to_degrees();
    Ok(EssaiCanal {
        dx_m,
        k_airy_rad_m: k,
        amont,
        aval,
        avance_phase_deg,
        signaux,
    })
}

/// Exécute une des trois grilles P01.0. Le canal impose son pas de temps :
/// c'est un raffinement couplé, pas une mesure d'ordre spatial pur.
pub fn qualifier_canal_p01(dx_m: f64) -> Result<EssaiCanal, ErreurDomaine> {
    if !MAILLES_M.contains(&dx_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "dx_m",
            dx_m,
            (0.5, 2.0),
            "grilles P01.0 : 2 m, 1 m ou 0,5 m uniquement",
        ));
    }
    let signaux = simuler_canal_1d_ms92_non_lineaire(&ConfigCanal1DMs92 {
        dx_m,
        periode_t_s: PERIODE_S,
        hauteur_incidente_h0_m: HAUTEUR_M,
        nb_periodes_warmup: 18,
        nb_periodes_analyse: PERIODES_ANALYSE,
        profondeur_d_m: vec![PROFONDEUR_M; (480.0 / dx_m) as usize + 1],
        abscisses_sondes_m: SONDES_M.to_vec(),
        longueur_relaxation_amont_m: 96.0,
        longueur_absorption_aval_m: 160.0,
    })?;
    analyser(dx_m, signaux)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn synthetique() -> SortieCanal1DMs92 {
        let n = 64;
        let dt_s = PERIODE_S / n as f64;
        let temps: Vec<_> = (1..=n * PERIODES_ANALYSE)
            .map(|i| i as f64 * dt_s)
            .collect();
        let k = resoudre_k(PERIODE_S, PROFONDEUR_M).unwrap();
        let series = SONDES_M
            .iter()
            .map(|&x| {
                let avance = if x >= SONDES_M[4] {
                    5.0_f64.to_radians()
                } else {
                    0.0
                };
                temps
                    .iter()
                    .map(|&t| {
                        let wt = TAU * t / PERIODE_S;
                        0.04 + 0.01 * (wt - k * x + avance).cos()
                            + 0.003 * (wt + k * x + 0.7).cos()
                            + 0.002 * (2.0 * wt).sin()
                    })
                    .collect()
            })
            .collect();
        SortieCanal1DMs92 {
            dt_s,
            nb_pas_par_periode: n,
            temps_analyse_s: temps,
            series_sondes_m: series,
        }
    }

    #[test]
    fn retrouve_phase_signee_et_reflexion_avec_offset_et_harmonique() {
        let e = analyser(1.0, synthetique()).unwrap();
        assert!((e.avance_phase_deg - 5.0).abs() < 1e-9);
        for r in [e.amont, e.aval] {
            assert!((r.reflexion_apparente_pct - 30.0).abs() < 1e-9);
            assert!(r.erreur_amplitude_pct.abs() < 1e-9);
        }
    }

    #[test]
    fn refuse_grille_inconnue_trous_signal_nul_et_valeurs_non_finies() {
        assert!(qualifier_canal_p01(0.75).is_err());
        let mut s = synthetique();
        s.temps_analyse_s[8] += 0.01;
        assert!(analyser(1.0, s).is_err());
        let mut s = synthetique();
        s.series_sondes_m[0].pop();
        assert!(analyser(1.0, s).is_err());
        let mut s = synthetique();
        s.series_sondes_m[3][7] = f64::NAN;
        assert!(analyser(1.0, s).is_err());
        let mut s = synthetique();
        for serie in &mut s.series_sondes_m {
            serie.fill(0.0);
        }
        assert!(analyser(1.0, s).is_err());
    }

    #[test]
    fn propagation_fond_plat_trois_grilles() {
        let [grossiere, moyenne, fine] = MAILLES_M.map(|dx| qualifier_canal_p01(dx).unwrap());
        assert!((TAU / fine.k_airy_rad_m - 70.8834).abs() < 0.0001);
        assert!(grossiere.avance_phase_deg.abs() > moyenne.avance_phase_deg.abs());
        assert!(moyenne.avance_phase_deg.abs() > fine.avance_phase_deg.abs());
        assert!(fine.avance_phase_deg.abs() < 2.0);
        for r in [fine.amont, fine.aval] {
            assert!(r.erreur_amplitude_pct.abs() < 2.0);
            assert!(r.reflexion_apparente_pct < 2.0);
        }
    }
}
