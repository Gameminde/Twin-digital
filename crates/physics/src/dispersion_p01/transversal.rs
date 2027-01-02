//! Guide rectangulaire à murs latéraux rigides. À période et indice
//! transversal fixés, seul le nombre d'onde longitudinal est à inverser.
//! Aucune condition de bord oblique n'est appliquée par ce diagnostic.

use super::{
    Discretisation, ErreurDomaine, G, LoiDispersion, PI, TAU, positif, resoudre_k, symbole_face,
};

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum BrancheP01 {
    /// Branche sortante vers +Z, dérivée à kx constant.
    Propagative { kz_rad_m: f64, groupe_z_m_s: f64 },
    /// Coupure à la précision numérique : aucun flux progressif normal.
    Rasante,
    /// Pas de racine réelle sur la branche de gravité. Ne donne pas
    /// l'exposant d'atténuation discret ni les racines du stencil étendu.
    Evanescente,
    /// Hors de la base transversale ou au-delà de Nyquist en Z.
    NonResolue,
}

#[derive(Debug, Clone, Copy)]
pub struct ModeTransversalP01 {
    pub kx_rad_m: f64,
    pub airy: BrancheP01,
    pub grille: BrancheP01,
}

impl ModeTransversalP01 {
    /// Rejette notamment les modes qui ne se propagent que sur la grille.
    /// Ne préjuge pas de la précision de phase ni de celle de l'absorbeur.
    pub fn propagation_commune(&self) -> bool {
        matches!(self.airy, BrancheP01::Propagative { .. })
            && matches!(self.grille, BrancheP01::Propagative { .. })
    }
}

/// cos(m π x / B) sur B = nx Δx. Le mode 0 est le seul mode uniforme.
/// Un indice hors grille garde sa référence physique, sans repliement.
pub fn mode_transversal_p01(
    loi: LoiDispersion,
    grille: Discretisation,
    nx: usize,
    m: usize,
    periode_s: f64,
) -> Result<ModeTransversalP01, ErreurDomaine> {
    grille.verifier().map_err(|e| loi.attribuer(e))?;
    positif("periode_s", periode_s).map_err(|e| loi.attribuer(e))?;
    if nx < 4 {
        return Err(ErreurDomaine::new(
            loi.identifiant(),
            "nx",
            nx as f64,
            (4., usize::MAX as f64),
            "la cuve requiert quatre colonnes au minimum",
        ));
    }
    let largeur = nx as f64 * grille.dx_m;
    positif("largeur_m", largeur).map_err(|e| loi.attribuer(e))?;
    let kx = PI * m as f64 / largeur;
    if m != 0 {
        positif("kx_rad_m", kx).map_err(|e| loi.attribuer(e))?;
    }
    let omega = TAU / periode_s;
    let angle = omega * grille.dt_s;
    if !(angle > 0. && angle < PI) {
        return Err(ErreurDomaine::new(
            loi.identifiant(),
            "omega_dt",
            angle,
            (0., PI),
            "fréquence hors branche temporelle",
        ));
    }
    let d = grille.profondeur_m;
    let k = resoudre_k(periode_s, d)?;
    let residu = (G * k * (k * d).tanh() / omega.powi(2) - 1.).abs();
    if !residu.is_finite() || residu > 1e-10 {
        return Err(ErreurDomaine::new(
            loi.identifiant(),
            "residu_airy",
            residu,
            (0., 1e-10),
            "référence de coupure insuffisamment précise",
        ));
    }
    if !(k * d > 0. && k * d < 3.) {
        return Err(ErreurDomaine::new(
            loi.identifiant(),
            "kd_airy",
            k * d,
            (0., 3.),
            "hors du domaine de travail kd < 3",
        ));
    }
    let airy = classer(k, kx, residu + 64. * f64::EPSILON, |kz| {
        let cg = crate::houle::celerite_groupe(omega / k, k, d);
        branche_sortante(loi, kz, cg * (kz / k))
    })?;
    let mut resultat = ModeTransversalP01 {
        kx_rad_m: kx,
        airy,
        grille: BrancheP01::NonResolue,
    };
    let dz = grille.dz_m;
    let nyquist = PI / dz;
    if m >= nx
        || matches!(airy,
        BrancheP01::Propagative { kz_rad_m, .. } if kz_rad_m >= nyquist)
    {
        return Ok(resultat);
    }

    let w = 2. * (angle / 2.).tan() / grille.dt_s;
    let cible = loi.nombre_onde(w, d).map_err(|e| loi.attribuer(e))?;
    let sx = symbole_face(kx, grille.dx_m);
    resultat.grille = classer(cible, sx, 64. * f64::EPSILON, |sz| {
        if sz >= (7. / 3.) / dz {
            return Ok(BrancheP01::NonResolue);
        }
        // Le symbole est monotone sur [0, π/Δz] et ≥ 2 kz / π.
        let mut haut = nyquist.min(0.5 * PI * sz);
        let mut bas = 0.;
        for _ in 0..60 {
            let milieu = 0.5 * (haut + bas);
            if symbole_face(milieu, dz) < sz {
                bas = milieu;
            } else {
                haut = milieu;
            }
        }
        let norme = kx.hypot(haut);
        let groupe = loi.groupe(grille, [kx / norme, haut / norme], norme, true, true);
        branche_sortante(loi, haut, groupe[1])
    })?;
    Ok(resultat)
}

fn classer(
    radial: f64,
    transverse: f64,
    tolerance: f64,
    propager: impl FnOnce(f64) -> Result<BrancheP01, ErreurDomaine>,
) -> Result<BrancheP01, ErreurDomaine> {
    let ecart = radial - transverse;
    if ecart.abs() <= tolerance * radial {
        Ok(BrancheP01::Rasante)
    } else if ecart < 0. {
        Ok(BrancheP01::Evanescente)
    } else {
        propager(ecart.sqrt() * (radial + transverse).sqrt())
    }
}

fn branche_sortante(
    loi: LoiDispersion,
    kz_rad_m: f64,
    groupe_z_m_s: f64,
) -> Result<BrancheP01, ErreurDomaine> {
    positif("kz_rad_m", kz_rad_m).map_err(|e| loi.attribuer(e))?;
    positif("groupe_z_m_s", groupe_z_m_s).map_err(|e| loi.attribuer(e))?;
    Ok(BrancheP01::Propagative {
        kz_rad_m,
        groupe_z_m_s,
    })
}
