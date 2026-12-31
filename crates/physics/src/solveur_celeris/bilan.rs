//! [C] P01.2a : instrumenter la continuité du solveur effectivement exécuté.
//! Eau libre sans ouvrage, barrage ni navire. Voir docs/BILAN_CELERIS.md.
//! Une énergie hydrostatique est observée, pas l'énergie du modèle dispersif.

use super::{
    ConfigDomaineSpatial2D, ErreurDomaine, G, RHO_EAU_MER_F32, SessionCelerisTempsReel,
    TypeProjetHydraulique,
};

const RHO: f64 = RHO_EAU_MER_F32 as f64;

pub mod direction;
pub mod onde_normale;

/// Cumuls depuis t=0. Sorties positives aux frontières, apports positifs ailleurs.
/// Les termes d'énergie sont des diagnostics d'opérateurs, pas un bilan fermé.
#[derive(Debug, Clone, Copy, Default)]
pub struct BilanCeleris {
    pub temps_s: f64,
    pub sous_pas: u64,
    pub volume_initial_m3: f64,
    pub volume_m3: f64,
    pub sortie_sud_m3: f64,
    pub sortie_nord_m3: f64,
    pub generateur_m3: f64,
    pub eponge_m3: f64,
    pub historique_efface_m3: f64,
    pub redistribution_m3: f64,
    pub ecretage_m3: f64,
    pub corrections_rive: u64,
    pub ecretages_surface: u64,
    pub max_defaut_brut_m3: f64,
    pub max_residu_m3: f64,
    pub potentielle_j: f64,
    pub cinetique_j: f64,
    pub energie_initiale_j: f64,
    pub energie_max_j: f64,
    pub perte_frottement_j: f64,
    pub perte_eponge_potentielle_j: f64,
    pub perte_eponge_cinetique_j: f64,
}

impl BilanCeleris {
    /// Écart de volume après flux de bord, génération et amortissement explicite.
    pub fn defaut_brut_m3(&self) -> f64 {
        self.volume_m3 - self.volume_initial_m3 + self.sortie_sud_m3 + self.sortie_nord_m3
            - self.generateur_m3
            - self.eponge_m3
    }

    /// Écart après comptage des interventions numériques, arrondis inclus.
    pub fn residu_m3(&self) -> f64 {
        self.defaut_brut_m3()
            - self.historique_efface_m3
            - self.redistribution_m3
            - self.ecretage_m3
    }

    pub fn energie_hydrostatique_j(&self) -> f64 {
        self.potentielle_j + self.cinetique_j
    }

    /// Inclut notamment travail de la source, flux de bord, dispersion et diffusion.
    /// Ne pas l'interpréter comme une erreur de conservation d'énergie.
    pub fn variation_non_attribuee_j(&self) -> f64 {
        self.energie_hydrostatique_j() - self.energie_initiale_j
            + self.perte_frottement_j
            + self.perte_eponge_potentielle_j
            + self.perte_eponge_cinetique_j
    }
}

/// Garde le contrôle de la session : pas d'écriture des champs entre deux observations.
pub struct BancCeleris {
    session: SessionCelerisTempsReel,
    suivi: Suivi,
}

fn erreur(grandeur: &'static str, valeur: f64, raison: &'static str) -> ErreurDomaine {
    ErreurDomaine::new("bilan_celeris", grandeur, valeur, (0., 0.), raison)
}

impl BancCeleris {
    /// Sans préremplissage spectral. État initial (eta relative en m, px, pz en m²/s)
    /// en fonction de (x, z, profondeur calme) en m sur les cellules physiques.
    pub fn preparer(
        cfg: ConfigDomaineSpatial2D,
        fermee: bool,
        etat: impl Fn(f64, f64, f64) -> [f64; 3],
    ) -> Result<Self, ErreurDomaine> {
        if !cfg.ouvrages.is_empty()
            || cfg.navire.is_some()
            || cfg.type_projet == TypeProjetHydraulique::BarrageHydraulique
        {
            return Err(erreur(
                "couplage",
                1.,
                "bilan réservé à l'eau libre sans couplage",
            ));
        }
        if (fermee && cfg.hm0_large_m != 0.) || (cfg.hm0_large_m > 0. && cfg.hm0_large_m <= 1e-3) {
            return Err(erreur(
                "generateur_inactif_m",
                cfg.hm0_large_m,
                "Hm0 nul en cuve fermée ; en ouvert, Hm0 nul ou strictement supérieur à 1 mm",
            ));
        }
        if ![
            cfg.niveau_eau_zh_m,
            cfg.dir_houle_deg,
            cfg.cote_rivage_m,
            cfg.profondeur_bassin_port_m,
        ]
        .iter()
        .all(|x| (*x as f32).is_finite())
        {
            return Err(erreur(
                "parametres_invalides",
                1.,
                "géométrie et direction finies requises",
            ));
        }
        let mut session = SessionCelerisTempsReel::initialiser(cfg, false)?;
        if session.cfg.hm0_large_m > 0. && session.composantes_wks.is_empty() {
            return Err(erreur(
                "generateur_inactif_m",
                session.cfg.hm0_large_m,
                "aucune composante active après correction de profondeur",
            ));
        }
        session.configurer_cuve_fermee(fermee);
        for iz in 1..session.nz - 1 {
            for ix in 1..session.nx - 1 {
                let i = iz * session.nx + ix;
                let x = session.x_min_m + ix as f64 * session.dx_m;
                let z = session.z_min_m + iz as f64 * session.dz_m;
                let h0 = session.h0_repos[i];
                let [e, px, pz] = etat(x, z, h0.into()).map(|v| v as f32);
                session.eta_rel[i] = e;
                session.px[i] = px;
                session.pz[i] = pz;
            }
        }
        let mut suivi = Suivi::nouveau(&session);
        suivi.observer(&session);
        suivi.verifier()?;
        Ok(Self { session, suivi })
    }

    pub fn session(&self) -> &SessionCelerisTempsReel {
        &self.session
    }

    pub fn bilan(&self) -> Result<BilanCeleris, ErreurDomaine> {
        self.suivi.verifier()?;
        Ok(self.suivi.bilan)
    }

    /// Exécute le nombre demandé de pas nominaux (1 à 400), sans construire de trame.
    pub fn avancer_banc(&mut self, pas: usize) -> Result<BilanCeleris, ErreurDomaine> {
        if !(1..=400).contains(&pas) {
            return Err(ErreurDomaine::new(
                "bilan_celeris",
                "pas",
                pas as f64,
                (1., 400.),
                "lot de 1 à 400 pas nominaux",
            ));
        }
        self.suivi.verifier()?;
        self.session.integrer_pas(pas, Some(&mut self.suivi));
        self.bilan()
    }
}

#[derive(Default, Clone, Copy)]
pub(super) struct Ligne {
    pub sud: f64,
    pub nord: f64,
    pub source: f64,
}

#[derive(Default, Clone, Copy)]
struct Debit {
    sud: f64,
    nord: f64,
    source: f64,
    efface: f64,
}

pub(super) struct Suivi {
    bilan: BilanCeleris,
    lignes: Vec<Ligne>,
    precedent: [Debit; 2],
    nx: usize,
    aire: f64,
    erreur_pas: Option<u64>,
}

fn norme2([x, z]: [f32; 2]) -> f64 {
    f64::from(x).powi(2) + f64::from(z).powi(2)
}

impl Suivi {
    fn nouveau(s: &SessionCelerisTempsReel) -> Self {
        Self {
            bilan: BilanCeleris::default(),
            lignes: vec![Ligne::default(); s.nz],
            precedent: [Debit::default(); 2],
            nx: s.nx,
            aire: s.dx_m * s.dz_m,
            erreur_pas: None,
        }
    }

    fn verifier(&self) -> Result<(), ErreurDomaine> {
        if let Some(pas) = self.erreur_pas {
            return Err(erreur(
                "indice_etat_invalide_base_1",
                (pas + 1) as f64,
                "état non fini, profondeur négative ou débit sur cellule sèche ; état initial = 1",
            ));
        }
        Ok(())
    }

    fn interieur(&self, i: usize) -> bool {
        (1..self.nx - 1).contains(&(i % self.nx))
            && (1..self.lignes.len() - 1).contains(&(i / self.nx))
    }

    pub(super) fn lignes_mut(&mut self) -> &mut [Ligne] {
        self.lignes.fill(Ligne::default());
        &mut self.lignes
    }

    pub(super) fn integrer_flux(&mut self, s: &SessionCelerisTempsReel, dt: f32, poids: [f32; 3]) {
        // Réduction par ligne en ordre déterministe, indépendante du nombre de threads.
        let mut d = Debit::default();
        for l in &self.lignes {
            d.sud += l.sud * s.dx_m;
            d.nord += l.nord * s.dx_m;
            d.source += l.source * self.aire;
        }
        let [p1, p2] = self.precedent;
        for (q, w) in [d, p1, p2].into_iter().zip(poids) {
            let duree = f64::from(w) * f64::from(dt);
            self.bilan.sortie_sud_m3 += q.sud * duree;
            self.bilan.sortie_nord_m3 += q.nord * duree;
            self.bilan.generateur_m3 += q.source * duree;
            self.bilan.historique_efface_m3 += q.efface * duree;
        }
        self.precedent = [d, p1];
    }

    pub(super) fn annuler_historique(&mut self, rhs1: f32, rhs2: f32) {
        self.bilan.corrections_rive += 1;
        // L'effacement local des RHS modifie les deux PAS SUIVANTS, pas le pas courant.
        self.precedent[0].efface -= self.aire * f64::from(rhs1);
        self.precedent[1].efface -= self.aire * f64::from(rhs2);
    }

    pub(super) fn redistribuer(&mut self, avant: f32, apres: f32) {
        self.bilan.redistribution_m3 += self.aire * (f64::from(apres) - f64::from(avant));
    }

    pub(super) fn ecreter(&mut self, avant: f32, apres: f32) {
        if avant != apres {
            self.bilan.ecretages_surface += 1;
            self.bilan.ecretage_m3 += self.aire * (f64::from(apres) - f64::from(avant));
        }
    }

    pub(super) fn amortir_surface(&mut self, i: usize, avant: f32, apres: f32) {
        if self.interieur(i) {
            let a = f64::from(avant);
            let b = f64::from(apres);
            self.bilan.eponge_m3 += self.aire * (b - a);
            self.bilan.perte_eponge_potentielle_j += 0.5 * RHO * G * self.aire * (a * a - b * b);
        }
    }

    pub(super) fn frottement(&mut self, i: usize, h: f32, avant: [f32; 2], apres: [f32; 2]) {
        if self.interieur(i) {
            self.bilan.perte_frottement_j +=
                0.5 * RHO * self.aire * (norme2(avant) - norme2(apres)) / f64::from(h);
        }
    }

    pub(super) fn amortir_debit(&mut self, i: usize, h: f32, avant: [f32; 2], apres: [f32; 2]) {
        if self.interieur(i) {
            self.bilan.perte_eponge_cinetique_j +=
                0.5 * RHO * self.aire * (norme2(avant) - norme2(apres)) / f64::from(h);
        }
    }

    pub(super) fn observer(&mut self, s: &SessionCelerisTempsReel) {
        let mut ep = 0.;
        let mut ec = 0.;
        let mut volume = 0.;
        let swl = f64::from(s.cfg.niveau_eau_zh_m as f32);
        for iz in 1..s.nz - 1 {
            for ix in 1..s.nx - 1 {
                let i = iz * s.nx + ix;
                let e = f64::from(s.eta_rel[i]);
                let h = f64::from(s.h0_repos[i]) + e;
                let q2 = norme2([s.px[i], s.pz[i]]);
                if !h.is_finite() || !q2.is_finite() || h < 0. || (h == 0. && q2 != 0.) {
                    self.erreur_pas.get_or_insert(s.pas_effectues);
                    return;
                }
                volume += h;
                // Énergie relative au repos. Sur une plage émergée, inclure le travail
                // de levage de la colonne au-dessus du plan d'eau de référence.
                ep += 0.5 * e * e + (f64::from(s.zb[i]) - swl).max(0.) * h;
                if h > 0. {
                    ec += 0.5 * q2 / h;
                }
            }
        }
        let b = &mut self.bilan;
        b.temps_s = s.temps_s;
        b.sous_pas = s.pas_effectues;
        b.volume_m3 = volume * self.aire;
        b.potentielle_j = RHO * G * self.aire * ep;
        b.cinetique_j = RHO * self.aire * ec;
        if b.sous_pas == 0 {
            b.volume_initial_m3 = b.volume_m3;
            b.energie_initiale_j = b.energie_hydrostatique_j();
        }
        if ![
            b.energie_hydrostatique_j(),
            b.variation_non_attribuee_j(),
            b.defaut_brut_m3(),
            b.residu_m3(),
        ]
        .iter()
        .all(|x| x.is_finite())
        {
            self.erreur_pas.get_or_insert(s.pas_effectues);
        }
        b.energie_max_j = b.energie_max_j.max(b.energie_hydrostatique_j());
        b.max_defaut_brut_m3 = b.max_defaut_brut_m3.max(b.defaut_brut_m3().abs());
        b.max_residu_m3 = b.max_residu_m3.max(b.residu_m3().abs());
    }
}

#[cfg(test)]
mod tests;
