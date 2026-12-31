//! P01.2g : essais normaux à source fixe. Aucun réglage de la session de production.
use super::{BancCeleris, ErreurDomaine, erreur, filtrer_sources, retirer_amortissement_x};
use crate::houle::resoudre_k;
use crate::terrain::Terrain;
use std::f64::consts::TAU;

#[derive(Clone, Copy)]
pub enum CasAxial {
    Temoin,
    DemiPas,
    Intermediaire,
    Fin,
    BordsEloignes,
    Extension,
    EpongesLarges,
    SourceLarge,
}

const DZ: f64 = 320. / 72.;
const FACE: f64 = 35.5 * DZ;
const CENTRE: f64 = -23. * DZ;

/// La référence doit rester celle de sans_16, y compris le gain et l'origine de phase.
pub fn preparer_axial(reference: BancCeleris, cas: CasAxial) -> Result<BancCeleris, ErreurDomaine> {
    let mut banc = retirer_amortissement_x(filtrer_sources(reference, Some(6))?)?;
    let s = &mut banc.session;
    let c = s.composantes_wks[0];
    if s.cfg.tp_s != 8.
        || s.cfg.hm0_large_m != 0.2
        || c.kx != 0.
        || c.kz <= 0.
        || s.source_gauss_z[13] != 1.
        || s.eta_rel.iter().any(|&e| e != 0.)
        || s.px.iter().chain(&s.pz).any(|&q| q != 0.)
    {
        return Err(erreur(
            "source",
            c.kz.into(),
            "témoin P01.2f au repos requis",
        ));
    }
    let (n, extension) = match cas {
        CasAxial::Temoin => return Ok(banc),
        CasAxial::DemiPas => {
            s.dt_s *= 0.5;
            return Ok(banc);
        }
        CasAxial::Intermediaire => (107, 0.),
        CasAxial::Fin => (139, 0.),
        CasAxial::BordsEloignes | CasAxial::SourceLarge => (71, 12. * DZ),
        CasAxial::Extension | CasAxial::EpongesLarges => (107, 18. * 2. * FACE / 107.),
    };
    // Une demi-maille de chaque côté entre face physique et centre fantôme.
    let pas = 2. * FACE / n as f64;
    let largeur = 2. * FACE + pas;
    let longueur = largeur + 2. * extension;
    let mut cfg = s.cfg.clone();
    cfg.largeur_domaine_x_m = largeur;
    cfg.longueur_domaine_z_m = longueur;
    cfg.resolution_grille = n + 2;
    cfg.terrain = Some(
        Terrain::grille(2, 2, largeur, longueur, vec![-10.; 4])
            .map_err(|e| erreur("fond", longueur, e))?,
    );
    let mut nouveau = BancCeleris::preparer(cfg, false, |_, _, _| [0.; 3])?;
    let v = &mut nouveau.session;
    let dt = s.dt_s * 0.5;
    if dt > v.dt_s
        || (v.dx_m - pas).abs() > 1e-10
        || (v.dz_m - pas).abs() > 1e-10
        || (v.z_max_m - 0.5 * pas - FACE - extension).abs() > 1e-10
        || v.h0_repos.iter().any(|&h| h != 10.)
    {
        return Err(erreur(
            "grille",
            pas,
            "pas ou faces du banc axial incompatibles",
        ));
    }
    v.dt_s = dt;
    v.composantes_wks = vec![c];
    v.composantes_wks_ig.clear();
    let source_large = matches!(cas, CasAxial::SourceLarge);
    let facteur = if source_large { 2. } else { 1. };
    let beta = 80. / (facteur * 0.55 * TAU / resoudre_k(8., 10.)?).powi(2);
    let ajout = if matches!(cas, CasAxial::EpongesLarges) {
        extension
    } else {
        0.
    };
    for iz in 0..v.nz {
        let z = v.z_min_m + iz as f64 * pas;
        let g = (-beta * (z - (CENTRE as f32) as f64).powi(2)).exp();
        v.source_gauss_z[iz] = if g > 1e-4 { g as f32 } else { 0. };
        // Évaluer le profil d'origine en mètres, pas en nombre de mailles.
        let a = (160. + extension + z) / (10. * DZ + ajout);
        let b = (160. + extension - z) / (8. * DZ + ajout);
        let xi = 1. - a.min(b).clamp(0., 1.);
        let forme = ((30_f64.powf(xi * xi) - 1.) / 29.) as f32;
        let ligne = iz * v.nx..(iz + 1) * v.nx;
        v.sponge_lin[ligne.clone()].fill(2.8 * (TAU / 8.) as f32 * forme);
        v.sponge_visc[ligne].fill(0.85 * forme);
    }
    if source_large {
        // Conserver la projection de la source sur +k, pas la hauteur obtenue.
        // Le facteur exp(i kz z) du générateur s'annule dans cette projection.
        let somme = |g: &[f32]| g.iter().map(|&x| f64::from(x)).sum::<f64>();
        let rapport = somme(&s.source_gauss_z) / somme(&v.source_gauss_z);
        for g in &mut v.source_gauss_z {
            *g = (f64::from(*g) * rapport) as f32;
        }
    }
    Ok(nouveau)
}

/// Profil appliqué : cote du centre, enveloppe, amortissement linéaire et diffusif.
pub fn geometrie_axiale(banc: &BancCeleris) -> Vec<[f64; 4]> {
    let s = banc.session();
    (1..s.nz - 1)
        .map(|j| {
            let i = j * s.nx + s.nx / 2;
            [
                s.z_min_m + j as f64 * s.dz_m,
                s.source_gauss_z[j].into(),
                s.sponge_lin[i].into(),
                s.sponge_visc[i].into(),
            ]
        })
        .collect()
}
