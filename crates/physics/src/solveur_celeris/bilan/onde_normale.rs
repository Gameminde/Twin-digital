//! [C] P01.2c/d : éprouvettes à protocole fixe.
//! Une raie normale du générateur sur fond plat. Ne fournit pas de Kr de site.
//! Les modifications du profil et des bords ne concernent que la session du banc.
use super::super::ComposanteWks;
use super::{
    BancCeleris, BilanCeleris, ConfigDomaineSpatial2D, ErreurDomaine, TypeProjetHydraulique, erreur,
};
use crate::bassin::{Complexe, decomposition_multi_sondes};
use crate::houle::{celerite_groupe, celerite_phase, longueur_onde, resoudre_k};
use crate::terrain::Terrain;
use std::f64::consts::{PI, TAU};

pub mod absorption;
pub mod frontieres;

pub const PERIODE_S: f64 = 8.;
pub const PROFONDEUR_M: f64 = 10.;
pub const AMPLITUDE_M: f64 = 0.01;
const LARGEUR: f64 = 320.;
const DS: f64 = LARGEUR / 72.;
pub const SOURCE_M: f64 = 13. * DS;
// Distances depuis la limite -Z ; les deux réseaux sont translatés de 80 m.
pub const SONDES_M: [f64; 8] = [
    24. * DS,
    27. * DS,
    31. * DS,
    35. * DS,
    42. * DS,
    45. * DS,
    49. * DS,
    53. * DS,
];
pub const LIGNES_X_M: [f64; 3] = [0., -8. * DS, 8. * DS];
const PERIODES_AVANT: usize = 12;
const PERIODES_BLOC: usize = 6;

// Seuils internes de diagnostic fixés avant l'essai, pas des normes de projet.
const DET_MIN: f64 = 0.2;
const MAX_ECART_REL: f64 = 0.05;
const PLANCHER_M: f64 = AMPLITUDE_M * 1e-4;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CasNormal {
    Prototype,
    SansLaterales,
    PhaseFixe,
    SansEpongeAval,
    AvalEloigne,
    DemiPas,
    MailleIntermediaire,
    MailleFine,
    PhaseFixe109,
    SansEpongeAval109,
    EpongeDouble109,
    Absorption(absorption::CasAbsorption),
}

impl CasNormal {
    pub const TOUS: [Self; 11] = [
        Self::Prototype,
        Self::SansLaterales,
        Self::PhaseFixe,
        Self::SansEpongeAval,
        Self::AvalEloigne,
        Self::DemiPas,
        Self::MailleIntermediaire,
        Self::MailleFine,
        Self::PhaseFixe109,
        Self::SansEpongeAval109,
        Self::EpongeDouble109,
    ];

    /// Famille de l'essai. Pour une clé de fichier unique, utiliser identifiant().
    pub fn nom(self) -> &'static str {
        match self {
            Self::Prototype => "source_mobile",
            Self::SansLaterales => "sans_laterales",
            Self::PhaseFixe => "phase_fixe",
            Self::SansEpongeAval => "sans_eponge_aval",
            Self::AvalEloigne => "aval_400m",
            Self::DemiPas => "demi_pas",
            Self::MailleIntermediaire => "grille_109",
            Self::MailleFine => "grille_145",
            Self::PhaseFixe109 => "phase_fixe_109",
            Self::SansEpongeAval109 => "sans_eponge_aval_109",
            Self::EpongeDouble109 => "eponge_double_109",
            Self::Absorption(_) => "absorption",
        }
    }

    fn longueur(self) -> f64 {
        if self == Self::AvalEloigne {
            400.
        } else {
            LARGEUR
        }
    }
    fn resolution(self) -> usize {
        match self {
            Self::MailleIntermediaire
            | Self::PhaseFixe109
            | Self::SansEpongeAval109
            | Self::EpongeDouble109 => 109,
            Self::MailleFine => 145,
            _ => 73,
        }
    }

    fn pas_par_periode(self) -> usize {
        if self == Self::DemiPas || self.resolution() > 73 {
            256
        } else {
            128
        }
    }

    fn protocole(self, k: f64) -> PlanCanal {
        if let Self::Absorption(cas) = self {
            return cas.plan_canal(k);
        }
        PlanCanal {
            periode: PERIODE_S,
            pas_par_periode: self.pas_par_periode(),
            periodes_avant: PERIODES_AVANT,
            nx: self.resolution(),
            largeur: LARGEUR,
            longueur: self.longueur(),
            origine: 0.,
            source: SOURCE_M,
            amont: 10. * DS,
            aval: match self {
                Self::SansEpongeAval | Self::SansEpongeAval109 => 0.,
                Self::EpongeDouble109 => 16. * DS,
                _ => 8. * DS,
            },
            lignes: LIGNES_X_M,
            sondes: SONDES_M,
            troncon: [80., 240.],
            phase_fixe: matches!(self, Self::PhaseFixe | Self::PhaseFixe109),
            laterales: self == Self::Prototype,
        }
    }
}

struct PlanCanal {
    periode: f64,
    pas_par_periode: usize,
    periodes_avant: usize,
    nx: usize,
    largeur: f64,
    longueur: f64,
    /// Distance entre le nœud fantôme amont et l'origine des mesures.
    origine: f64,
    source: f64,
    amont: f64,
    aval: f64,
    lignes: [f64; 3],
    sondes: [f64; 8],
    troncon: [f64; 2],
    phase_fixe: bool,
    laterales: bool,
}

#[derive(Debug)]
pub struct EchantillonNormal {
    pub temps_s: f64,
    /// Lignes X puis distances longitudinales depuis -Z.
    pub eta_m: [[f64; 8]; 3],
}

#[derive(Debug)]
pub struct ReseauNormal {
    pub amplitude_incidente_m: f64,
    pub amplitude_retour_m: f64,
    pub determinant_normalise: f64,
    pub residu_relatif: f64,
    pub ecart_transverse: f64,
    pub ecart_interfenetres: f64,
    pub kr_apparent: Option<f64>,
    pub refus: Vec<&'static str>,
}

#[derive(Debug)]
pub struct EssaiNormal {
    pub cas: CasNormal,
    pub periode_s: f64,
    pub source_m: f64,
    pub origine_m: f64,
    pub eponge_aval_m: f64,
    pub dx_m: f64,
    pub dz_m: f64,
    pub longueur_m: f64,
    pub pas_s: f64,
    pub k_airy_rad_m: f64,
    pub source_amplitude_m_s: f64,
    pub reseaux: [ReseauNormal; 2],
    /// Non interprétable si l'un des deux réseaux ne résout pas les ondes.
    pub avance_phase_deg: Option<f64>,
    pub bilan: BilanCeleris,
    pub signaux: Vec<EchantillonNormal>,
    pub profil: ProfilAxe,
}

/// Amplitude complexe de la surface libre à chaque maille de l'axe sur le dernier bloc.
/// Les indices 0 et nz-1 (fantômes) ne sont jamais exportés.
#[derive(Debug)]
pub struct ProfilAxe {
    pub eta_m: Vec<Complexe>,
    pub pic_court_mailles: f64,
    pub amplitude_courte_m: f64,
}

fn analyser_profil(
    eta_m: Vec<Complexe>,
    dz: f64,
    k: f64,
    plan: &PlanCanal,
) -> Result<ProfilAxe, ErreurDomaine> {
    // Même tronçon intérieur sur les trois grilles, hors source et éponges.
    let [debut, fin] = plan.troncon;
    let mut z = Vec::new();
    let mut axe = Vec::new();
    for (i, &v) in eta_m.iter().enumerate() {
        let d = (i + 1) as f64 * dz - plan.origine;
        if (debut - 1e-9..=fin + 1e-9).contains(&d) {
            z.push(d);
            axe.push(v);
        }
    }
    let fit = decomposition_multi_sondes(&z, &axe, None, k)?;
    let mut somme = 0.;
    let mut residus = Vec::new();
    for (&d, &v) in z.iter().zip(&axe) {
        let plan = fit
            .a_incident
            .mul(Complexe::from_polar(1., -k * d))
            .add(fit.a_reflechi.mul(Complexe::from_polar(1., k * d)));
        let poids = 0.5 - 0.5 * (TAU * (d - debut) / (fin - debut)).cos();
        somme += poids;
        residus.push(v.sub(plan).mul(Complexe::new(poids, 0.)));
    }
    // Projection complexe sur les deux sens : la maille n'impose pas le sens
    // de propagation de l'énergie. Aucun facteur deux pour un signal complexe.
    let mut amplitude_courte_m = 0.;
    let mut pic_court_mailles = 0.;
    for i in 0..=256 {
        let f = 0.25 + 0.25 * (i as f64 / 256.);
        for sens in [-1., 1.] {
            let q = sens * TAU * f / dz;
            let p = z
                .iter()
                .zip(&residus)
                .fold(Complexe::new(0., 0.), |s, (&d, &v)| {
                    s.add(v.mul(Complexe::from_polar(1., q * d)))
                });
            let amplitude = p.module() / somme;
            if amplitude > amplitude_courte_m {
                amplitude_courte_m = amplitude;
                pic_court_mailles = 1. / f;
            }
        }
    }
    Ok(ProfilAxe {
        eta_m,
        pic_court_mailles,
        amplitude_courte_m,
    })
}

fn monter_banc(plan: &PlanCanal, k: f64) -> Result<BancCeleris, ErreurDomaine> {
    let l = plan.longueur;
    let cfg = ConfigDomaineSpatial2D {
        terrain: Some(
            Terrain::grille(2, 2, plan.largeur, l, vec![-PROFONDEUR_M; 4])
                .map_err(|raison| erreur("terrain", 1., raison))?,
        ),
        type_projet: TypeProjetHydraulique::LittoralPlage,
        largeur_domaine_x_m: plan.largeur,
        longueur_domaine_z_m: l,
        profondeur_large_m: PROFONDEUR_M,
        cote_rivage_m: 0.,
        profondeur_bassin_port_m: PROFONDEUR_M,
        hm0_large_m: 0.,
        tp_s: plan.periode,
        dir_houle_deg: 0.,
        niveau_eau_zh_m: 0.,
        resolution_grille: plan.nx,
        nb_pas_temps: (plan.periodes_avant + 2 * PERIODES_BLOC) * plan.pas_par_periode,
        ouvrages: vec![],
        navire: None,
    };
    let mut banc = BancCeleris::preparer(cfg, false, |_, _, _| [0.; 3])?;
    let s = &mut banc.session;
    if plan.origine > 0. {
        let x = (s.nx - 2) as f64 * s.dx_m;
        let z = (s.nz - 2) as f64 * s.dz_m;
        if (x - absorption::LARGEUR_M).abs() > 1e-9
            || (z - (l - 2. * plan.origine)).abs() > 1e-9
            || (s.dz_m - 2. * plan.origine).abs() > 1e-9
        {
            return Err(erreur("emprise", z, "faces physiques du canal déplacées"));
        }
    }
    let pas = (plan.periode / plan.pas_par_periode as f64) as f32;
    if pas > s.dt_s {
        return Err(erreur(
            "pas_trop_long",
            1.,
            "pas supérieur au pas nominal CFL",
        ));
    }
    s.dt_s = pas;
    let omega = TAU / plan.periode;
    let beta = 80. / (0.55 * longueur_onde(k)).powi(2);
    let cg = celerite_groupe(celerite_phase(k, plan.periode), k, PROFONDEUR_M);
    let integrale = (PI / beta).sqrt() * (-k * k / (4. * beta)).exp();
    // Même phase nulle au centre de la ligne, quelle que soit la longueur du canal.
    let kz = if plan.phase_fixe { 0. } else { k };
    s.composantes_wks.push(ComposanteWks {
        omega: omega as f32,
        kx: 0.,
        kz: kz as f32,
        phase0: (-kz * (s.z_min_m + plan.origine + plan.source)) as f32,
        amp_source_d: (2. * AMPLITUDE_M * cg / integrale) as f32,
    });
    // Les positions et largeurs restent en mètres, même pour la grille à 109 nœuds
    // où la source tombe à mi-maille. Les côtés X restent imperméables.
    for iz in 0..s.nz {
        let d = iz as f64 * s.dz_m - plan.origine;
        let g = (-beta * (d - plan.source).powi(2)).exp();
        s.source_gauss_z[iz] = if g > 1e-4 { g as f32 } else { 0. };
        if plan.laterales {
            continue;
        }
        let amont = d / plan.amont;
        let aval = if plan.aval == 0. {
            1.
        } else {
            (l - 2. * plan.origine - d) / plan.aval
        };
        let xi = 1. - amont.min(aval).clamp(0., 1.);
        let shape = ((30_f64.powf(xi * xi) - 1.) / 29.) as f32;
        let ligne = iz * s.nx..(iz + 1) * s.nx;
        s.sponge_lin[ligne.clone()].fill(2.8 * omega as f32 * shape);
        s.sponge_visc[ligne].fill(0.85 * shape);
    }
    Ok(banc)
}

fn echantillonner(banc: &BancCeleris, plan: &PlanCanal) -> EchantillonNormal {
    let s = banc.session();
    let eta_m = plan.lignes.map(|x| {
        let u = (x - s.x_min_m) / s.dx_m;
        // Une position nodale du témoin ne doit pas prendre de poids sur
        // la colonne voisine à cause de l'arrondi de la division.
        let u = if (u - u.round()).abs() < 1e-12 {
            u.round()
        } else {
            u
        };
        let ix = u.floor() as usize;
        plan.sondes.map(|d| {
            let z = (d + plan.origine) / s.dz_m;
            let i = z.floor() as usize;
            let ligne = |j: usize| {
                let a = f64::from(s.eta_rel[j * s.nx + ix]);
                let b = f64::from(s.eta_rel[j * s.nx + ix + 1]);
                a + (u - ix as f64) * (b - a)
            };
            let a = ligne(i);
            let b = ligne(i + 1);
            a + (z - i as f64) * (b - a)
        })
    });
    EchantillonNormal {
        temps_s: s.temps_s,
        eta_m,
    }
}

type Harmoniques = [[Complexe; 8]; 3];
fn projeter(
    bloc: &[EchantillonNormal],
    dt: f64,
    debut: f64,
    periode: f64,
) -> Result<Harmoniques, ErreurDomaine> {
    if bloc.is_empty()
        || !periode.is_finite()
        || (bloc.len() as f64 * dt - PERIODES_BLOC as f64 * periode).abs() > 1e-9
        || !dt.is_finite()
        || dt <= 0.
        || dt >= 0.5 * periode
        || !debut.is_finite()
    {
        return Err(erreur("fenetre", 1., "six périodes uniformes nécessaires"));
    }
    let mut z = [[Complexe::new(0., 0.); 8]; 3];
    for (i, e) in bloc.iter().enumerate() {
        if !e.temps_s.is_finite()
            || (e.temps_s - debut - i as f64 * dt).abs() > 1e-9
            || !e.eta_m.iter().flatten().all(|v| v.is_finite())
        {
            return Err(erreur("sondes", 1., "séries non finies ou désynchronisées"));
        }
        let angle = -TAU * e.temps_s / periode;
        for (ligne, mesures) in z.iter_mut().zip(&e.eta_m) {
            for (p, v) in ligne.iter_mut().zip(mesures) {
                *p = p.add(Complexe::from_polar(2. * v / bloc.len() as f64, angle));
            }
        }
    }
    Ok(z)
}

fn ajuster_reseau(
    positions: &[f64],
    debut: usize,
    a: &Harmoniques,
    b: &Harmoniques,
    k: f64,
) -> Result<(ReseauNormal, Complexe), ErreurDomaine> {
    let local: Vec<_> = positions.iter().map(|z| z - positions[0]).collect();
    let plage = debut..debut + positions.len();
    let axe = &b[0][plage.clone()];
    let fit = decomposition_multi_sondes(&local, axe, None, k)?;
    let ai = fit.a_incident.module();
    let ar = fit.a_reflechi.module();
    let denom = axe
        .iter()
        .map(|z| z.norme2())
        .sum::<f64>()
        .max(PLANCHER_M.powi(2));
    let residu_relatif = (local
        .iter()
        .zip(axe)
        .map(|(z, m)| {
            let onde = fit
                .a_incident
                .mul(Complexe::from_polar(1., -k * z))
                .add(fit.a_reflechi.mul(Complexe::from_polar(1., k * z)));
            m.sub(onde).norme2()
        })
        .sum::<f64>()
        / denom)
        .sqrt();
    let ecart = |v: &[Complexe]| {
        (axe.iter()
            .zip(v)
            .map(|(u, w)| u.sub(*w).norme2())
            .sum::<f64>()
            / denom)
            .sqrt()
    };
    let ecart_interfenetres = ecart(&a[0][plage.clone()]);
    let ecart_transverse = ecart(&b[1][plage.clone()]).max(ecart(&b[2][plage]));
    let mut refus = Vec::new();
    if ai < PLANCHER_M {
        refus.push("incident_faible");
    }
    if fit.det_normalise < DET_MIN {
        refus.push("geometrie");
    }
    if residu_relatif > MAX_ECART_REL {
        refus.push("ajustement");
    }
    if ecart_transverse > MAX_ECART_REL {
        refus.push("transverse");
    }
    if ecart_interfenetres > MAX_ECART_REL {
        refus.push("transitoire");
    }
    if ![
        ai,
        ar,
        fit.det_normalise,
        residu_relatif,
        ecart_transverse,
        ecart_interfenetres,
    ]
    .iter()
    .all(|v| v.is_finite())
    {
        return Err(erreur("projection", 1., "décomposition non finie"));
    }
    Ok((
        ReseauNormal {
            amplitude_incidente_m: ai,
            amplitude_retour_m: ar,
            determinant_normalise: fit.det_normalise,
            residu_relatif,
            ecart_transverse,
            ecart_interfenetres,
            kr_apparent: refus.is_empty().then_some(fit.coefficient_reflexion),
            refus,
        },
        fit.a_incident,
    ))
}

/// Rejoue un cas P01.2c ou P01.2d ; aucun effet sur les sessions de production.
pub fn qualifier_onde_normale(cas: CasNormal) -> Result<EssaiNormal, ErreurDomaine> {
    calculer_canal(cas, None)
}

/// Série témoin pour le lecteur de l'atelier : huit secondes à 16 Hz, en fin de second bloc.
/// Uniquement sur le banc plan, après contrôle de l'uniformité de chaque ligne.
pub fn relecture_absorption(
    cas: absorption::CasAbsorption,
) -> Result<(EssaiNormal, Vec<f32>), ErreurDomaine> {
    if !["t8_x96_e0", "t8_x96_e1", "t8_x96_e2"].contains(&cas.identifiant().as_str()) {
        return Err(erreur(
            "cas",
            0.,
            "hors des trois témoins de relecture à 8 s",
        ));
    }
    let mut coupes = Vec::with_capacity(128 * 144);
    let e = calculer_canal(CasNormal::Absorption(cas), Some(&mut coupes))?;
    if coupes.len() != 128 * 144 {
        return Err(erreur("relecture", coupes.len() as f64, "série incomplète"));
    }
    Ok((e, coupes))
}

fn enregistrer_coupe(banc: &BancCeleris, coupes: &mut Vec<f32>) -> Result<(), ErreurDomaine> {
    let s = banc.session();
    for ligne in s.eta_rel.chunks_exact(s.nx).skip(1).take(s.nz - 2) {
        let eta = ligne[1];
        if !eta.is_finite()
            || ligne[1..s.nx - 1]
                .iter()
                .any(|v| v.to_bits() != eta.to_bits())
        {
            return Err(erreur(
                "transverse",
                s.temps_s,
                "surface non uniforme : compression axiale interdite",
            ));
        }
        coupes.push(eta);
    }
    Ok(())
}

fn calculer_canal(
    cas: CasNormal,
    mut coupes: Option<&mut Vec<f32>>,
) -> Result<EssaiNormal, ErreurDomaine> {
    let periode = match cas {
        CasNormal::Absorption(a) => a.periode as f64,
        _ => PERIODE_S,
    };
    let k = resoudre_k(periode, PROFONDEUR_M)?;
    let plan = cas.protocole(k);
    let mut banc = monter_banc(&plan, k)?;
    let n = plan.pas_par_periode;
    let dt = f64::from(banc.session.dt_s);
    let avant = n * plan.periodes_avant;
    let mut restant = avant;
    while restant > 0 {
        let lot = restant.min(400);
        banc.avancer_banc(lot)?;
        restant -= lot;
    }
    let m = n * PERIODES_BLOC;
    let mut signaux = Vec::with_capacity(2 * m);
    let mut axe = vec![Complexe::new(0., 0.); banc.session.nz - 2];
    for instant in 0..2 * m {
        if let Some(c) = coupes.as_deref_mut() {
            if instant >= 2 * m - n && instant % 2 == 0 {
                enregistrer_coupe(&banc, c)?;
            }
        }
        if instant >= m {
            let s = &banc.session;
            let poids = Complexe::from_polar(2. / m as f64, -TAU * s.temps_s / periode);
            for (i, p) in axe.iter_mut().enumerate() {
                let ligne = (i + 1) * s.nx;
                // Grille paire : l'axe est entre les deux colonnes centrales.
                let gauche = f64::from(s.eta_rel[ligne + (s.nx - 1) / 2]);
                let droite = f64::from(s.eta_rel[ligne + s.nx / 2]);
                let eta = (gauche + droite) * 0.5;
                *p = p.add(poids.mul(Complexe::new(eta, 0.)));
            }
        }
        signaux.push(echantillonner(&banc, &plan));
        banc.avancer_banc(1)?;
    }
    let bilan = banc.bilan()?;
    if bilan.sous_pas != (avant + 2 * m) as u64
        || bilan.max_defaut_brut_m3 > 0.01
        || bilan.ecretages_surface != 0
        || bilan.corrections_rive != 0
    {
        return Err(erreur(
            "integrite",
            1.,
            "subdivision, bilan de masse ou correction hors protocole",
        ));
    }
    let a = projeter(
        &signaux[..m],
        dt,
        plan.periodes_avant as f64 * periode,
        periode,
    )?;
    let b = projeter(
        &signaux[m..],
        dt,
        (plan.periodes_avant + PERIODES_BLOC) as f64 * periode,
        periode,
    )?;
    let (amont, u) = ajuster_reseau(&plan.sondes[..4], 0, &a, &b, k)?;
    let (aval, v) = ajuster_reseau(&plan.sondes[4..], 4, &a, &b, k)?;
    let avance_phase_deg = (amont.refus.is_empty() && aval.refus.is_empty()).then(|| {
        let phase = v.mul(u.conj()).mul(Complexe::from_polar(
            1.,
            k * (plan.sondes[4] - plan.sondes[0]),
        ));
        phase.im.atan2(phase.re).to_degrees()
    });
    let s = &banc.session;
    Ok(EssaiNormal {
        cas,
        periode_s: periode,
        source_m: plan.source,
        origine_m: plan.origine,
        eponge_aval_m: plan.aval,
        dx_m: s.dx_m,
        dz_m: s.dz_m,
        longueur_m: plan.longueur - 2. * plan.origine,
        pas_s: dt,
        k_airy_rad_m: k,
        source_amplitude_m_s: f64::from(s.composantes_wks[0].amp_source_d),
        reseaux: [amont, aval],
        avance_phase_deg,
        bilan,
        signaux,
        profil: analyser_profil(axe, s.dz_m, k, &plan)?,
    })
}

#[cfg(test)]
mod tests;
