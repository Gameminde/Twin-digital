//! Couplage de deux débits aux extrémités Z d'une cuve.
//! L'intérieur reste celui de la cuve. Les débits des ports sont distincts
//! des faces internes. Dérivation et limites : docs/ECHANGES_P01.md.
use super::{BilanCuve, CuveDispersiveP01, ErreurDomaine, G, Grille, erreur};
use crate::dispersion_p01::symbole_face;
use std::f64::consts::PI;

mod accord;
mod modal;
mod rayonnement;
mod reparti;
#[cfg(test)]
mod tests;
pub use accord::AccordP01;
pub use modal::CanalModalP01;
pub use rayonnement::CanalRayonnantP01;
pub use reparti::{CanalRepartiP01, CommandeRepartieP01};

#[derive(Clone, Copy, Debug)]
pub enum BordP01 {
    Mur,
    /// Positif vers l'extérieur, négatif pour alimenter le canal.
    DebitSortant {
        debit_m2_s: f64,
    },
    /// Charge passive appliquée à la seule moyenne transverse de Nη.
    /// Ce n'est pas une garantie de transparence spectrale.
    Charge {
        admittance_m_s: f64,
    },
    /// q = Y e + C de/dt - injection. La mémoire appartient au canal.
    Memoire {
        admittance_m_s: f64,
        capacite_m: f64,
        injection_m2_s: f64,
    },
}

impl BordP01 {
    fn parametres(self, dt: f64, e: f64) -> Result<(f64, f64), ErreurDomaine> {
        match self {
            Self::Mur => Ok((0., 0.)),
            Self::DebitSortant { debit_m2_s: q } if q.is_finite() => Ok((q, 0.)),
            Self::DebitSortant { debit_m2_s: q } => {
                Err(erreur("debit_sortant_m2_s", q, "débit de bord non fini"))
            }
            Self::Charge { admittance_m_s: y } if y.is_finite() && y >= 0. => Ok((0., y)),
            Self::Charge { admittance_m_s: y } => Err(ErreurDomaine::new(
                super::MODELE,
                "admittance_m_s",
                y,
                (0., f64::MAX),
                "charge passive finie et non négative requise",
            )),
            Self::Memoire {
                admittance_m_s: y,
                capacite_m: c,
                injection_m2_s: f,
            } => {
                let r = 2. * c / dt;
                let impose = -f - r * e;
                if !(y >= 0. && c >= 0. && (y + r).is_finite() && impose.is_finite()) {
                    return Err(erreur("memoire_bord", impose, "charge ou mémoire invalide"));
                }
                Ok((impose, y + r))
            }
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct EchangeBordP01 {
    /// Coefficient de Nη au point milieu (moyenne pour le mode uniforme).
    pub effort_m: f64,
    /// Coefficient du débit sortant, à multiplier par le profil transversal.
    pub debit_sortant_m2_s: f64,
    /// Intégrale sur toute la largeur, nulle pour un cosinus non uniforme.
    pub volume_sortant_m3: f64,
    /// Travail algébrique exporté pendant ce pas, dans la métrique du modèle.
    pub energie_sortante_j: f64,
    /// Débit appliqué moins celui recalculé sur les champs après résolution.
    pub defaut_loi_m2_s: f64,
    /// État de stockage après le pas, pour audit de la charge à mémoire.
    /// État filtré u pour une relaxation ; zéro si la mémoire est une convolution.
    pub effort_final_m: f64,
    pub variation_stock_j: f64,
    pub energie_absorbee_j: f64,
    pub travail_commande_j: f64,
    /// Écart signé entre travail sur les champs et loi du port (non écrêté).
    pub residu_travail_j: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct PasCanalP01 {
    pub etat: BilanCuve,
    pub amont: EchangeBordP01,
    pub aval: EchangeBordP01,
    pub volume_source_m3: f64,
    pub travail_source_j: f64,
    pub residu_volume_m3: f64,
    pub residu_energie_j: f64,
}

/// Canal rectangulaire. La réponse temporelle de bord est préparée une fois
/// pour cette grille et cette loi ; aucun recalage sur les mesures.
pub struct CanalP01 {
    cuve: CuveDispersiveP01,
    trace: Projection,
    capacites: Option<[f64; 2]>,
    memoire: [f64; 2],
}

impl CanalP01 {
    pub fn nouveau(cuve: CuveDispersiveP01) -> Result<Self, ErreurDomaine> {
        let grille = cuve.grille;
        let trace = trace_amont(grille, None).map_err(|e| grille.loi.attribuer(e))?;
        Ok(Self {
            cuve,
            trace,
            capacites: None,
            memoire: [0.; 2],
        })
    }

    pub fn cuve(&self) -> &CuveDispersiveP01 {
        &self.cuve
    }

    /// Entrées évaluées au milieu du pas. Source positive vers l'eau, au
    /// centre des cellules, index z * nx + x. Aucun changement en cas de refus.
    pub fn avancer(
        &mut self,
        amont: BordP01,
        aval: BordP01,
        source_m_s: Option<&[f64]>,
    ) -> Result<PasCanalP01, ErreurDomaine> {
        let capacites = [amont, aval].map(|bord| match bord {
            BordP01::Memoire { capacite_m, .. } => capacite_m,
            _ => 0.,
        });
        if self.capacites.is_some_and(|v| v != capacites) {
            return Err(self.cuve.loi().attribuer(erreur(
                "capacite_m",
                capacites[0],
                "changer le stockage de bord exige un nouveau canal",
            )));
        }
        let entree = Entree {
            memoire: self.memoire,
            trace: &self.trace,
            bords: [amont, aval].map(Fermeture::Ponctuelle),
            source: source_m_s,
        };
        let (_, bilan) = self
            .cuve
            .pas_implicite(Some(entree))
            .map_err(|e| self.cuve.loi().attribuer(e))?;
        let bilan = bilan.expect("un pas avec échanges publie le bilan associé");
        self.capacites = Some(capacites);
        self.memoire = [bilan.amont.effort_final_m, bilan.aval.effort_final_m];
        Ok(bilan)
    }
}

// Les deux ports sont symétriques en Z et partagent le même profil en X.
struct Projection {
    poids: Vec<f64>, // p, de la première rangée vers l'intérieur
    profil: Profil,
    reponse: Option<ReponseBords>,
}

struct ReponseBords {
    trace: Vec<f64>,    // H p, H = ND/(D+rLN)
    couplage: [f64; 2], // pᵀ H p et pᵀ H p_miroir
}

enum Profil {
    Uniforme,
    Cosinus(Vec<f64>),
}

impl Profil {
    fn coefficient(&self, ligne: &[f64]) -> f64 {
        match self {
            Self::Uniforme => ligne.iter().sum::<f64>() / ligne.len() as f64,
            Self::Cosinus(phi) => 2. * super::produit(ligne, phi) / ligne.len() as f64,
        }
    }
}

fn trace_amont(g: Grille, filtre: Option<&[f64]>) -> Result<Projection, ErreurDomaine> {
    trace_guide(g, filtre, 0)
}

fn trace_guide(
    g: Grille,
    filtre: Option<&[f64]>,
    indice: usize,
) -> Result<Projection, ErreurDomaine> {
    let c = g.loi.coefficients();
    let d = g.pas.profondeur_m;
    let r = (0.5 * g.pas.dt_s).powi(2) * G * d;
    let h = g.pas.dz_m;
    let angle_x = PI * indice as f64 / g.nx as f64;
    let lx = symbole_face(angle_x / g.pas.dx_m, g.pas.dx_m).powi(2);
    let profil = if indice == 0 {
        Profil::Uniforme
    } else {
        Profil::Cosinus(
            (0..g.nx)
                .map(|i| (angle_x * (i as f64 + 0.5)).cos())
                .collect(),
        )
    };
    let mut trace = vec![0.; g.nz];
    let mut depot = if filtre.is_some() {
        vec![0.; g.nz]
    } else {
        vec![1.]
    };
    for m in 0..g.nz {
        let angle = PI * m as f64 / g.nz as f64;
        let l = lx + symbole_face(angle / h, h).powi(2);
        let y = d * d * l;
        let n = 1. + y * (c.n1 + c.n2 * y);
        let den = 1. + y * (c.d1 + c.d2 * y);
        let valeur = n / (1. + r * l * n / den);
        super::positif("reponse_modale", valeur)?;
        let facteur = filtre.map_or(1., |f| f[m]);
        let norme = if m == 0 { 1. } else { 2. };
        let poids = norme * valeur * (angle / 2.).cos() / g.nz as f64 * facteur;
        let depot_modal = norme * (angle / 2.).cos() * facteur / g.nz as f64;
        for (z, v) in trace.iter_mut().enumerate() {
            let mode = (angle * (z as f64 + 0.5)).cos();
            *v += poids * mode;
            if filtre.is_some() {
                depot[z] += depot_modal * mode;
            }
        }
    }
    let direct: f64 = depot.iter().zip(&trace).map(|(a, b)| a * b).sum();
    let croise: f64 = depot
        .iter()
        .zip(trace.iter().rev())
        .map(|(a, b)| a * b)
        .sum();
    if !trace.iter().chain(&depot).all(|v| v.is_finite())
        || (depot.iter().sum::<f64>() - filtre.map_or(1., |f| f[0])).abs() > 1e-10
        || !direct.is_finite()
        || !croise.is_finite()
        || direct <= croise.abs()
    {
        return Err(erreur(
            "trace_bord",
            trace[0],
            "réponse de bord non représentable ou non positive",
        ));
    }
    Ok(Projection {
        poids: depot,
        profil,
        reponse: Some(ReponseBords {
            trace,
            couplage: [direct, croise],
        }),
    })
}

#[derive(Clone, Copy)]
enum Fermeture {
    Ponctuelle(BordP01),
    Relaxation {
        c0: f64,
        tau: f64,
        injection: f64,
    },
    Convolution {
        direct: f64,
        passe: f64,
        injection: f64,
        stock_j: f64,
    },
}

impl Fermeture {
    fn loi_milieu(self, dt: f64, initial: f64) -> Result<(f64, f64), ErreurDomaine> {
        match self {
            Self::Ponctuelle(bord) => bord.parametres(dt, initial),
            Self::Convolution {
                direct,
                passe,
                injection,
                ..
            } => {
                let impose = passe - injection;
                if !impose.is_finite() {
                    return Err(erreur(
                        "commande_m2_s",
                        impose,
                        "commande ou historique non fini",
                    ));
                }
                Ok((impose, direct))
            }
            Self::Relaxation { c0, tau, injection } => {
                let part = dt / (dt + 2. * tau);
                let impose = c0 * (1. - part) * initial - injection;
                if !impose.is_finite() {
                    return Err(erreur(
                        "commande_m2_s",
                        injection,
                        "commande non représentable",
                    ));
                }
                Ok((impose, c0 * part))
            }
        }
    }
}

pub(super) struct Entree<'a> {
    memoire: [f64; 2],
    trace: &'a Projection,
    bords: [Fermeture; 2],
    source: Option<&'a [f64]>,
}

impl Entree<'_> {
    fn source_dans(&self, eta: &mut [f64], dt: f64) {
        if let Some(s) = self.source {
            for (v, &taux) in eta.iter_mut().zip(s) {
                *v += dt * taux;
            }
        }
    }

    fn flux_dans(&self, g: Grille, q: [f64; 2], eta: &mut [f64], dt: f64) {
        for (j, &poids) in self.trace.poids.iter().enumerate() {
            for (z, flux) in [(j, q[0]), (g.nz - 1 - j, q[1])] {
                let variation = dt * flux / g.pas.dz_m * poids;
                let ligne = &mut eta[z * g.nx..(z + 1) * g.nx];
                match &self.trace.profil {
                    Profil::Uniforme => {
                        for v in ligne {
                            *v -= variation;
                        }
                    }
                    Profil::Cosinus(phi) => {
                        for (v, &p) in ligne.iter_mut().zip(phi) {
                            *v -= variation * p;
                        }
                    }
                }
            }
        }
    }

    pub(super) fn demi_pas(&self, g: Grille, libre: &mut [f64]) -> Result<[f64; 2], ErreurDomaine> {
        let (qa, ya) = self.bords[0].loi_milieu(g.pas.dt_s, self.memoire[0])?;
        let (qb, yb) = self.bords[1].loi_milieu(g.pas.dt_s, self.memoire[1])?;
        if let Some(s) = self.source {
            if s.len() != libre.len() {
                return Err(erreur(
                    "taille_source",
                    s.len() as f64,
                    "prévoir nx × nz taux de source",
                ));
            }
            if let Some(&x) = s.iter().find(|v| !v.is_finite()) {
                return Err(erreur("source_m_s", x, "source non finie"));
            }
        }
        let a = 0.5 * g.pas.dt_s;
        self.source_dans(libre, a);
        let q = if ya == 0. && yb == 0. {
            [qa, qb]
        } else {
            let Some(ReponseBords { trace, couplage }) = &self.trace.reponse else {
                return Err(erreur(
                    "charge_modale",
                    ya.max(yb),
                    "débits imposés uniquement",
                ));
            };
            let mut ea = 0.;
            let mut eb = 0.;
            for (z, ligne) in libre.chunks_exact(g.nx).enumerate() {
                let amplitude = self.trace.profil.coefficient(ligne);
                ea += trace[z] * amplitude;
                eb += trace[g.nz - 1 - z] * amplitude;
            }
            let [u, v] = couplage.map(|x| a / g.pas.dz_m * x);
            // q = q_imposé + Y(e_libre - H_bord q). Normaliser chaque
            // ligne pour conserver les entrées imposées même à forte charge.
            let da = 1. + ya * u;
            let db = 1. + yb * u;
            super::positif("diagonale_amont", da)?;
            super::positif("diagonale_aval", db)?;
            let ra = (qa + ya * ea) / da;
            let rb = (qb + yb * eb) / db;
            let ab = ya * v / da;
            let ba = yb * v / db;
            let det = 1. - ab * ba;
            super::positif("det_bords", det)?;
            [(ra - ab * rb) / det, (rb - ba * ra) / det]
        };
        for flux in q {
            if !flux.is_finite() {
                return Err(erreur(
                    "debit_sortant_m2_s",
                    flux,
                    "réponse non représentable",
                ));
            }
        }
        self.flux_dans(g, q, libre, a);
        Ok(q)
    }

    pub(super) fn appliquer(&self, g: Grille, q: [f64; 2], eta: &mut [f64]) {
        self.source_dans(eta, g.pas.dt_s);
        self.flux_dans(g, q, eta, g.pas.dt_s);
    }

    pub(super) fn mesurer_echanges(
        &self,
        cuve: &mut CuveDispersiveP01,
        flux: [f64; 2],
        etat: BilanCuve,
    ) -> Result<PasCanalP01, ErreurDomaine> {
        let g = cuve.grille;
        let c = g.loi.coefficients();
        let d = g.pas.profondeur_m;
        let dt = g.pas.dt_s;
        let rho_g = cuve.masse_volumique_kg_m3 * G;
        let w = &mut cuve.travail;
        // Reconstituer Nη au milieu à partir des deux champs réels, sans
        // réutiliser l'effort de commande ni déduire le travail de ΔE.
        for ((v, &a), &b) in w.second.iter_mut().zip(&cuve.eta).zip(&cuve.eta_suivante) {
            *v = 0.5 * (a + b);
        }
        g.laplacien_positif(&w.second, &mut w.lap, &mut w.gradient);
        if c.n2 != 0. {
            g.laplacien_positif(&w.lap, &mut w.image, &mut w.gradient);
        }
        for (i, v) in w.second.iter_mut().enumerate() {
            *v += c.n1 * d * d * w.lap[i];
            if c.n2 != 0. {
                *v += c.n2 * d.powi(4) * w.image[i];
            }
        }
        let bord = |index: usize| -> Result<EchangeBordP01, ErreurDomaine> {
            let effort_m: f64 = self
                .trace
                .poids
                .iter()
                .enumerate()
                .map(|(j, poids)| {
                    let z = if index == 0 { j } else { g.nz - 1 - j };
                    let ligne = &w.second[z * g.nx..(z + 1) * g.nx];
                    poids * self.trace.profil.coefficient(ligne)
                })
                .sum();
            let q = flux[index];
            let effort_initial_m = self.memoire[index];
            let (impose, y) = self.bords[index].loi_milieu(dt, effort_initial_m)?;
            let defaut = q - (impose + y * effort_m);
            // Volume : intégrale de φ. Travail : intégrale de φ².
            let largeur = g.pas.dx_m * g.nx as f64;
            let (volume, norme) = match self.trace.profil {
                Profil::Uniforme => (dt * g.pas.dx_m * g.nx as f64 * q, largeur),
                Profil::Cosinus(_) => (0., largeur / 2.),
            };
            let facteur = norme * rho_g;
            let energie = match self.trace.profil {
                Profil::Uniforme => volume * rho_g * effort_m,
                Profil::Cosinus(_) => dt * facteur * q * effort_m,
            };
            if ![effort_m, defaut, volume, energie]
                .iter()
                .all(|v| v.is_finite())
            {
                return Err(erreur(
                    "echange_bord",
                    energie,
                    "bilan de bord non représentable",
                ));
            }
            let (effort_final_m, variation_stock_j, energie_absorbee_j, travail_commande_j) =
                match self.bords[index] {
                    Fermeture::Convolution {
                        passe,
                        injection,
                        stock_j,
                        ..
                    } => {
                        // La mémoire extérieure peut restituer du travail, mais pas
                        // plus que son stock. Vérifier avant de publier la cuve.
                        let variation = dt * facteur * effort_m * (passe + y * effort_m);
                        let total = stock_j + variation;
                        if !total.is_finite() || total < -1e-7 {
                            return Err(erreur("stock_exterieur_j", total, "mémoire non passive"));
                        }
                        (0., variation, 0., dt * facteur * injection * effort_m)
                    }
                    Fermeture::Relaxation { c0, tau, injection } => {
                        let milieu =
                            effort_initial_m + dt / (dt + 2. * tau) * (effort_m - effort_initial_m);
                        let fin = 2. * milieu - effort_initial_m;
                        let stock =
                            0.5 * facteur * c0 * tau * (fin.powi(2) - effort_initial_m.powi(2));
                        (
                            fin,
                            stock,
                            dt * facteur * c0 * milieu.powi(2),
                            dt * facteur * injection * effort_m,
                        )
                    }
                    Fermeture::Ponctuelle(BordP01::Memoire {
                        admittance_m_s,
                        capacite_m,
                        injection_m2_s,
                    }) => {
                        let fin = 2. * effort_m - effort_initial_m;
                        let stock =
                            0.5 * facteur * capacite_m * (fin.powi(2) - effort_initial_m.powi(2));
                        (
                            fin,
                            stock,
                            dt * facteur * admittance_m_s * effort_m.powi(2),
                            dt * facteur * injection_m2_s * effort_m,
                        )
                    }
                    Fermeture::Ponctuelle(BordP01::Charge { .. }) => {
                        (0., 0., dt * facteur * y * effort_m.powi(2), 0.)
                    }
                    Fermeture::Ponctuelle(BordP01::DebitSortant { .. } | BordP01::Mur) => {
                        (0., 0., 0., -energie)
                    }
                };
            if ![
                effort_final_m,
                variation_stock_j,
                energie_absorbee_j,
                travail_commande_j,
            ]
            .iter()
            .all(|v| v.is_finite())
            {
                return Err(erreur(
                    "stock_bord",
                    variation_stock_j,
                    "travail ou mémoire non représentable",
                ));
            }
            let residu_travail_j =
                energie + travail_commande_j - energie_absorbee_j - variation_stock_j;
            let tol = 1e-10 * (1. + q.abs() + impose.abs());
            if defaut.abs() > tol {
                return Err(erreur(
                    "defaut_loi_m2_s",
                    defaut,
                    "loi de bord non satisfaite",
                ));
            }
            // Toute injection non expliquée par le défaut de débit et
            // l'arrondi des termes de travail reste un motif de refus.
            let arrondi = 32.
                * f64::EPSILON
                * (energie.abs()
                    + travail_commande_j.abs()
                    + energie_absorbee_j
                    + variation_stock_j.abs());
            if !residu_travail_j.is_finite()
                || residu_travail_j.abs() > dt * facteur * effort_m.abs() * tol + arrondi
            {
                return Err(erreur(
                    "residu_travail_j",
                    residu_travail_j,
                    "travail de bord incohérent",
                ));
            }
            Ok(EchangeBordP01 {
                residu_travail_j,
                effort_m,
                debit_sortant_m2_s: q,
                volume_sortant_m3: volume,
                energie_sortante_j: energie,
                defaut_loi_m2_s: defaut,
                effort_final_m,
                variation_stock_j,
                energie_absorbee_j,
                travail_commande_j,
            })
        };
        let amont = bord(0)?;
        let aval = bord(1)?;
        let (volume_source_m3, travail_source_j) = if let Some(s) = self.source {
            let facteur = dt * g.pas.dx_m * g.pas.dz_m;
            (
                facteur * s.iter().sum::<f64>(),
                facteur * rho_g * super::produit(s, &w.second),
            )
        } else {
            (0., 0.)
        };
        let residu_volume_m3 = etat.anomalie_volume_m3 - cuve.bilan.anomalie_volume_m3
            + amont.volume_sortant_m3
            + aval.volume_sortant_m3
            - volume_source_m3;
        let residu_energie_j = etat.energie_j - cuve.bilan.energie_j
            + amont.energie_sortante_j
            + aval.energie_sortante_j
            - travail_source_j;
        if !residu_volume_m3.is_finite() || !residu_energie_j.is_finite() {
            return Err(erreur(
                "bilan_canal",
                residu_energie_j,
                "bilan global non représentable",
            ));
        }
        Ok(PasCanalP01 {
            etat,
            amont,
            aval,
            volume_source_m3,
            travail_source_j,
            residu_volume_m3,
            residu_energie_j,
        })
    }
}
