//! Frontière répartie MS92, mode uniforme en X. Voir docs/PORT_REPARTI_P01.md.
use super::{
    BordP01, CuveDispersiveP01, Entree, ErreurDomaine, Fermeture, G, Grille, PI, PasCanalP01,
    Projection, erreur, symbole_face, trace_amont,
};
use crate::dispersion_p01::{LoiDispersion, positif};

/// La commande dépend de la raie, mais ni les poids spatiaux ni la relaxation.
#[derive(Debug, Clone, Copy)]
pub struct CommandeRepartieP01 {
    pub periode_s: f64,
    pub gain_re_m_s: f64,
    pub gain_im_m_s: f64,
    /// Prévision à la face ouverte en régime harmonique, hors champ proche.
    pub retour_amplitude: f64,
}

impl CommandeRepartieP01 {
    pub fn commande_m2_s(self, temps_milieu_s: f64, amplitude_m: f64) -> f64 {
        let (s, c) = (2. * PI * temps_milieu_s / self.periode_s).sin_cos();
        amplitude_m * (self.gain_re_m_s * c - self.gain_im_m_s * s)
    }
}

/// Sans troncature des poids. Ne représente ni un ouvrage ni une plage physique.
pub struct CanalRepartiP01 {
    cuve: CuveDispersiveP01,
    projection: Projection,
    memoire: [f64; 2],
    c0: f64,
    tau: f64,
    mur_aval: bool,
}

// P(k) cos(kh/2) et vitesse de groupe avant intégration temporelle.
fn mode(g: Grille, k: f64, tau: f64) -> Result<(f64, f64), ErreurDomaine> {
    let d = g.pas.profondeur_m;
    let face = symbole_face(k, g.pas.dz_m);
    let y = (face * d).powi(2);
    let c = g.loi.coefficients();
    let n = 1. + c.n1 * y;
    let nu = face * (G * d * n / (1. + c.d1 * y)).sqrt();
    let vitesse = g.loi.groupe(g.pas, [0., 1.], k, true, false)[1];
    let densite = (1. - (nu * tau).powi(2)).sqrt();
    let poids = (vitesse * densite / ((G * d).sqrt() * n)).sqrt();
    positif("poids_modal", poids)?;
    Ok((poids, vitesse))
}

impl CanalRepartiP01 {
    /// Charge amont et aval identiques sauf si l'aval est un miroir parfait.
    /// L'état des relaxations est initialement nul.
    pub fn nouveau(cuve: CuveDispersiveP01, mur_aval: bool) -> Result<Self, ErreurDomaine> {
        let g = cuve.grille;
        if g.loi != LoiDispersion::Ms92 {
            return Err(g
                .loi
                .attribuer(erreur("loi", 0., "port réparti limité à MS92")));
        }
        let h = g.pas.dz_m;
        let d = g.pas.profondeur_m;
        let c0 = (G * d).sqrt();
        let c = g.loi.coefficients();
        let limite = symbole_face(PI / h, h);
        let y = (limite * d).powi(2);
        let tau = ((1. + c.d1 * y) / (1. + c.n1 * y)).sqrt() / (c0 * limite);
        positif("relaxation_s", tau)?;
        positif("denominateur_s", g.pas.dt_s + 2. * tau)?;
        let mut filtre = Vec::with_capacity(g.nz);
        filtre.push(1.);
        for m in 1..g.nz {
            let angle = PI * m as f64 / g.nz as f64;
            filtre.push(mode(g, angle / h, tau)?.0 / (angle / 2.).cos());
        }
        let projection = trace_amont(g, Some(&filtre))?;
        Ok(Self {
            cuve,
            projection,
            memoire: [0.; 2],
            c0,
            tau,
            mur_aval,
        })
    }

    pub fn cuve(&self) -> &CuveDispersiveP01 {
        &self.cuve
    }

    pub fn poids_amont(&self) -> &[f64] {
        &self.projection.poids
    }

    pub fn relaxation_s(&self) -> f64 {
        self.tau
    }

    pub fn commande_normale(&self, periode_s: f64) -> Result<CommandeRepartieP01, ErreurDomaine> {
        let g = self.cuve.grille;
        let k = g
            .loi
            .propagation(g.pas, periode_s, 0., g.pas.dz_m)?
            .complet
            .k_rad_m;
        let (p, v) = mode(g, k, self.tau)?;
        let theta = PI * g.pas.dt_s / periode_s;
        let x = 2. * theta.tan() / g.pas.dt_s * self.tau;
        let a = (1. - x * x).sqrt();
        positif("densite_modale", a)?;
        // α = P cos(kh/2)/v ; (1+YZ) = (1+a)/(1+ix).
        let gain = theta.cos() * v / p * (1. + a) / (1. + x * x);
        positif("gain_direct_m_s", gain)?;
        Ok(CommandeRepartieP01 {
            periode_s,
            gain_re_m_s: gain,
            gain_im_m_s: -x * gain,
            retour_amplitude: (x / (1. + a)).powi(2),
        })
    }

    /// Débit de commande amont par unité de largeur, évalué au milieu du pas.
    pub fn avancer(&mut self, injection_m2_s: f64) -> Result<PasCanalP01, ErreurDomaine> {
        let charge = |injection| Fermeture::Relaxation {
            c0: self.c0,
            tau: self.tau,
            injection,
        };
        let aval = if self.mur_aval {
            Fermeture::Ponctuelle(BordP01::Mur)
        } else {
            charge(0.)
        };
        let entree = Entree {
            memoire: self.memoire,
            trace: &self.projection,
            bords: [charge(injection_m2_s), aval],
            source: None,
        };
        let (_, bilan) = self.cuve.pas_implicite(Some(entree))?;
        let bilan = bilan.expect("un pas avec échanges publie le bilan associé");
        self.memoire = [bilan.amont.effort_final_m, bilan.aval.effort_final_m];
        Ok(bilan)
    }
}
