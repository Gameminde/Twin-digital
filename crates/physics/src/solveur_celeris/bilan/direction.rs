//! P01.2e : lecture du forçage et essais sur sous-ensembles, avant le premier pas.
use super::{BancCeleris, ErreurDomaine, erreur};
use crate::bassin::{Complexe, decomposition_multi_sondes};

pub mod axial;

#[derive(Clone, Copy)]
pub struct SourceBanc {
    pub liee: bool,
    pub omega: f64,
    pub kx: f64,
    pub kz: f64,
    pub phase_rad: f64,
    pub debit_m_s: f64,
}

pub fn parametres_source(banc: &BancCeleris) -> Vec<SourceBanc> {
    let s = banc.session();
    s.composantes_wks
        .iter()
        .map(|v| (false, v))
        .chain(s.composantes_wks_ig.iter().map(|v| (true, v)))
        .map(|(liee, v)| SourceBanc {
            liee,
            omega: v.omega.into(),
            kx: v.kx.into(),
            kz: v.kz.into(),
            phase_rad: v.phase0.into(),
            debit_m_s: v.amp_source_d.into(),
        })
        .collect()
}

/// Consomme le banc vierge pour interdire une modification en cours de mesure.
/// None garde les quinze raies libres. Aucun réétalonnage du gain.
pub fn filtrer_sources(
    mut banc: BancCeleris,
    seule: Option<usize>,
) -> Result<BancCeleris, ErreurDomaine> {
    let s = &mut banc.session;
    if s.temps_s != 0. || s.composantes_wks.len() != 15 || s.composantes_wks_ig.is_empty() {
        return Err(erreur(
            "source",
            s.temps_s,
            "banc initial à quinze raies avec termes liés requis",
        ));
    }
    if let Some(i) = seule {
        let c = *s
            .composantes_wks
            .get(i)
            .ok_or_else(|| erreur("indice", i as f64, "raie absente"))?;
        s.composantes_wks = vec![c];
    }
    s.composantes_wks_ig.clear();
    Ok(banc)
}

/// P01.2f : garder le profil longitudinal exact, y compris dans les coins.
/// Réservé à la géométrie de référence avant tout pas de calcul.
pub fn retirer_amortissement_x(mut banc: BancCeleris) -> Result<BancCeleris, ErreurDomaine> {
    let s = &mut banc.session;
    if s.temps_s != 0.
        || (s.nx, s.nz) != (73, 73)
        || s.composantes_wks.len() != 1
        || !s.composantes_wks_ig.is_empty()
        || s.h0_repos.iter().any(|&h| h != 10.)
        || (s.dx_m - 320. / 72.).abs() > 1e-12
        || (s.dz_m - s.dx_m).abs() > 1e-12
    {
        return Err(erreur(
            "banc",
            s.temps_s,
            "raie isolée du témoin P01.2e au repos requise",
        ));
    }
    for champ in [&mut s.sponge_lin, &mut s.sponge_visc] {
        for ligne in champ.chunks_exact_mut(s.nx) {
            let axe = ligne[s.nx / 2];
            ligne.fill(axe);
        }
    }
    Ok(banc)
}

#[derive(Debug)]
pub struct OndeSeparee {
    pub determinant: f64,
    pub residu: f64,
    pub prediction: f64,
    pub derive: f64,
    pub refus: Vec<&'static str>,
    /// Amplitudes complexes à l'origine, uniquement si toutes les épreuves passent.
    pub amplitudes: Option<[Complexe; 2]>,
}

fn mesurer_ecarts(reference: &[Complexe], comparaison: &[Complexe]) -> f64 {
    let den = reference.iter().map(|v| v.norme2()).sum::<f64>().max(1e-12);
    (reference
        .iter()
        .zip(comparaison)
        .map(|(a, b)| a.sub(*b).norme2())
        .sum::<f64>()
        / den)
        .sqrt()
}

/// Deux ondes planes sous l'hypothèse d'un retour spéculaire sur un bord Z.
/// kx est imposé, pas estimé. Les derniers points sont exclus de l'ajustement.
pub fn diagnostic_oblique(
    points: &[[f64; 2]],
    n_fit: usize,
    precedent: &[Complexe],
    actuel: &[Complexe],
    kx: f64,
    kz: f64,
) -> Result<OndeSeparee, ErreurDomaine> {
    if n_fit < 3
        || n_fit >= points.len()
        || precedent.len() != points.len()
        || actuel.len() != points.len()
        || !kx.is_finite()
        || !kz.is_finite()
        || kz <= 0.
        || !points.iter().flatten().all(|v| v.is_finite())
        || !precedent
            .iter()
            .chain(actuel)
            .all(|c| c.norme2().is_finite())
        || points
            .iter()
            .enumerate()
            .any(|(i, p)| points[..i].contains(p))
    {
        return Err(erreur(
            "reseau",
            n_fit as f64,
            "points distincts, deux cycles finis et contrôle réservé requis",
        ));
    }
    // Projection temporelle en exp(-i omega t) : enlever exp(-i kx x)
    // ramène le problème à la décomposition hermitienne suivant Z.
    let mut z = Vec::with_capacity(n_fit);
    let mut axe = Vec::with_capacity(n_fit);
    for ([x, d], c) in points.iter().zip(actuel).take(n_fit) {
        z.push(*d);
        axe.push(c.mul(Complexe::from_polar(1., kx * x)));
    }
    let fit = decomposition_multi_sondes(&z, &axe, None, kz)?;
    let a = fit.a_incident;
    let b = fit.a_reflechi;
    let prediction: Vec<_> = points
        .iter()
        .map(|[x, d]| {
            a.mul(Complexe::from_polar(1., -kx * x - kz * d))
                .add(b.mul(Complexe::from_polar(1., -kx * x + kz * d)))
        })
        .collect();
    let residu = mesurer_ecarts(&actuel[..n_fit], &prediction[..n_fit]);
    let prediction = mesurer_ecarts(&actuel[n_fit..], &prediction[n_fit..]);
    let derive = mesurer_ecarts(actuel, precedent);
    if ![
        fit.det_normalise,
        residu,
        prediction,
        derive,
        a.module(),
        b.module(),
    ]
    .iter()
    .all(|v| v.is_finite())
    {
        return Err(erreur("projection", kz, "diagnostic non fini"));
    }
    let mut refus = Vec::new();
    if fit.det_normalise < 0.2 {
        refus.push("geometrie");
    }
    if a.module() < 1e-6 {
        refus.push("incident_faible");
    }
    if residu > 0.05 {
        refus.push("ajustement");
    }
    if prediction > 0.05 {
        refus.push("prediction");
    }
    if derive > 0.05 {
        refus.push("transitoire");
    }
    Ok(OndeSeparee {
        determinant: fit.det_normalise,
        residu,
        prediction,
        derive,
        amplitudes: refus.is_empty().then_some([a, b]),
        refus,
    })
}
