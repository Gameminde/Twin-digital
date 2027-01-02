//! P01.2 : limite linéaire 2DH à fond plat, sans courant ni pertes.
//! Équations, hypothèses et références : docs/OPERATEUR_P01.md.
//! Ni solveur de site ni prédiction de la réflexion d'un ouvrage.

use crate::{ErreurDomaine, G, Provenance, houle::resoudre_k};
use std::f64::consts::{PI, TAU};

mod cuve;
mod propagation;
#[cfg(test)]
mod tests;
mod transversal;
pub use cuve::{
    AccordP01, BilanCuve, BordP01, CanalModalP01, CanalP01, CanalRayonnantP01, CanalRepartiP01,
    CommandeRepartieP01, CuveDispersiveP01, EchangeBordP01, PasCanalP01,
};
pub use propagation::{LoiDispersion, OndeP01, PropagationP01};
pub use transversal::{BrancheP01, ModeTransversalP01, mode_transversal_p01};

pub const MODELE: &str = "lem.p01.ms92.lineaire.faces4.milieu.v1";
pub const PROVENANCE: Provenance = Provenance::NonVerifie;
const B: f64 = 1. / 15.;
const C: f64 = B + 1. / 3.;
const CORRECTION: f64 = 1. / 24.;

fn positif(nom: &'static str, x: f64) -> Result<(), ErreurDomaine> {
    if x.is_finite() && x >= f64::MIN_POSITIVE {
        return Ok(());
    }
    Err(ErreurDomaine::new(
        MODELE,
        nom,
        x,
        (f64::MIN_POSITIVE, f64::MAX),
        "valeur finie strictement positive requise",
    ))
}

/// Grille orthogonale uniforme, X et Z horizontaux (m).
#[derive(Clone, Copy, Debug)]
pub struct Discretisation {
    pub profondeur_m: f64,
    pub dx_m: f64,
    pub dz_m: f64,
    pub dt_s: f64,
}

impl Discretisation {
    fn verifier(self) -> Result<(), ErreurDomaine> {
        positif("profondeur_m", self.profondeur_m)?;
        positif("dx_m", self.dx_m)?;
        positif("dz_m", self.dz_m)?;
        positif("dt_s", self.dt_s)
    }
}

/// Nombre d'onde à fréquence **imposée**. Écarts spatiaux non repliés,
/// positifs si davantage de cycles sont accumulés sur la même distance.
#[derive(Debug)]
pub struct PhaseP01 {
    pub k_airy_rad_m: f64,
    pub k_ms92_rad_m: f64,
    pub k_espace_rad_m: f64,
    pub k_complet_rad_m: f64,
    pub ecart_modele_deg: f64,
    pub ecart_espace_deg: f64,
    pub ecart_temps_deg: f64,
    pub ecart_total_deg: f64,
}

// Symbole du gradient aux faces : différence à demi-maille, corrigée
// par le laplacien positif de la même direction (ordre quatre).
fn symbole_face(k: f64, pas: f64) -> f64 {
    let s = 2. * (0.5 * k * pas).sin();
    (s / pas) * (1. + CORRECTION * s * s)
}

// Racine positive de B y² + (1 - C r)y - r = 0, y=(kd)², r=ω²d/g.
// Le calcul de k directement évite une soustraction de racines proches.
fn k_modele(omega: f64, d: f64) -> Result<f64, ErreurDomaine> {
    let r = omega * omega * d / G;
    let a = 1. - C * r;
    let b = a.hypot(2. * (B * r).sqrt());
    let y = if a >= 0. {
        2. * r / (a + b)
    } else {
        (b - a) / (2. * B)
    };
    let k = y.sqrt() / d;
    positif("k_ms92_rad_m", k)?;
    Ok(k)
}

/// Sur la branche monotone avant le premier Nyquist directionnel.
/// La direction de propagation est mesurée de +Z vers +X, en degrés.
pub fn preparer_mode_p01(
    grille: Discretisation,
    periode_s: f64,
    direction_deg: f64,
    trajet_m: f64,
) -> Result<PhaseP01, ErreurDomaine> {
    let p = LoiDispersion::Ms92.propagation(grille, periode_s, direction_deg, trajet_m)?;
    let ecart = |a: OndeP01, b: OndeP01| ((a.k_rad_m - b.k_rad_m) * trajet_m).to_degrees();
    Ok(PhaseP01 {
        k_airy_rad_m: p.airy.k_rad_m,
        k_ms92_rad_m: p.continu.k_rad_m,
        k_espace_rad_m: p.espace.k_rad_m,
        k_complet_rad_m: p.complet.k_rad_m,
        ecart_modele_deg: ecart(p.continu, p.airy),
        ecart_espace_deg: ecart(p.espace, p.continu),
        ecart_temps_deg: ecart(p.complet, p.espace),
        ecart_total_deg: ecart(p.complet, p.airy),
    })
}

fn calculer_propagation(
    loi: LoiDispersion,
    grille: Discretisation,
    periode_s: f64,
    direction_deg: f64,
    trajet_m: f64,
) -> Result<PropagationP01, ErreurDomaine> {
    grille.verifier()?;
    positif("periode_s", periode_s)?;
    positif("trajet_m", trajet_m)?;
    if !direction_deg.is_finite() {
        return Err(ErreurDomaine::new(
            MODELE,
            "direction_deg",
            direction_deg,
            (-f64::MAX, f64::MAX),
            "direction de propagation non finie",
        ));
    }
    let d = grille.profondeur_m;
    let omega = TAU / periode_s;
    let theta = omega * grille.dt_s;
    if !(theta > 0. && theta < PI) {
        return Err(ErreurDomaine::new(
            MODELE,
            "omega_dt",
            theta,
            (0., PI),
            "la fréquence doit être strictement sous Nyquist temporel",
        ));
    }
    let k_air = resoudre_k(periode_s, d)?;
    let kd = k_air * d;
    let residu = (G * k_air * kd.tanh() / omega.powi(2) - 1.).abs();
    if !residu.is_finite() || residu > 1e-10 {
        return Err(ErreurDomaine::new(
            MODELE,
            "residu_airy",
            residu,
            (0., 1e-10),
            "référence de phase insuffisamment précise",
        ));
    }
    // Limite de la formulation de référence, pas un certificat de précision.
    if !(kd > 0. && kd < 3.) {
        return Err(ErreurDomaine::new(
            MODELE,
            "kd_airy",
            kd,
            (0., 3.),
            "limite de travail kd < 3 ; changer de modèle, pas de profondeur",
        ));
    }
    let (x, z) = direction_deg.rem_euclid(360.).to_radians().sin_cos();
    let limite = PI / (x.abs() * grille.dx_m).max(z.abs() * grille.dz_m);
    let effectif =
        |k: f64| symbole_face(k * x, grille.dx_m).hypot(symbole_face(k * z, grille.dz_m));
    let inverser = |cible: f64| -> Result<f64, ErreurDomaine> {
        // Pour k_i Δ_i ≤ π, le symbole est croissant et ≥ 2 k_i / π en module.
        let mut hi = limite.min(0.5 * PI * cible);
        let mut lo = 0.;
        let borne = effectif(hi);
        if k_air >= limite || !borne.is_finite() || borne <= cible {
            return Err(ErreurDomaine::new(
                MODELE,
                "k_effectif_rad_m",
                cible,
                (0., borne),
                "onde non résolue avant Nyquist spatial",
            ));
        }
        for _ in 0..60 {
            let k = lo + 0.5 * (hi - lo);
            if effectif(k) < cible {
                lo = k;
            } else {
                hi = k;
            }
        }
        Ok(hi)
    };
    let k = loi.nombre_onde(omega, d)?;
    let k_xz = inverser(k)?;
    let omega_mid = 2. * (theta * 0.5).tan() / grille.dt_s;
    let k_num = inverser(loi.nombre_onde(omega_mid, d)?)?;
    positif("phase_deg", (k_num.max(k_air) * trajet_m).to_degrees())?;
    let cg = crate::houle::celerite_groupe(omega / k_air, k_air, d);
    let rayon = [x, z];
    let onde = |k, groupe| OndeP01::nouvelle(k, omega, rayon, groupe, trajet_m);
    let vitesse = |k, espace, temps| loi.groupe(grille, rayon, k, espace, temps);
    Ok(PropagationP01 {
        airy: onde(k_air, [x * cg, z * cg])?,
        continu: onde(k, vitesse(k, false, false))?,
        espace: onde(k_xz, vitesse(k_xz, true, false))?,
        complet: onde(k_num, vitesse(k_num, true, true))?,
    })
}
