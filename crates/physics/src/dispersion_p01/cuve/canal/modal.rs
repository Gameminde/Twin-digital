//! Un cosinus transversal non uniforme, deux débits prescrits, sans charge.
//! Le volume net est nul, contrairement au travail. Voir docs/PORT_MODAL_P01.md.

use super::{
    BordP01, CuveDispersiveP01, Entree, ErreurDomaine, Fermeture, PI, PasCanalP01, Profil,
    Projection,
};

/// Banc de couplage, pas un générateur calibré ni un absorbeur oblique.
pub struct CanalModalP01 {
    cuve: CuveDispersiveP01,
    projection: Projection,
}

impl CanalModalP01 {
    /// Profil cos(m π x / B) aux centres des colonnes, 1 ≤ m < nx.
    /// Pour un essai à fréquence imposée, vérifier aussi la coupure avec
    /// `mode_transversal_p01`. Un débit peut agir même sans onde progressive.
    pub fn nouveau(cuve: CuveDispersiveP01, m: usize) -> Result<Self, ErreurDomaine> {
        let nx = cuve.grille.nx;
        if m == 0 || m >= nx {
            return Err(ErreurDomaine::new(
                cuve.loi().identifiant(),
                "mode_transversal",
                m as f64,
                (1., (nx - 1) as f64),
                "cosinus non uniforme résolu requis ; utiliser CanalP01 pour le mode zéro",
            ));
        }
        let angle = PI * m as f64 / nx as f64;
        let phi = (0..nx).map(|i| (angle * (i as f64 + 0.5)).cos()).collect();
        Ok(Self {
            cuve,
            projection: Projection {
                poids: vec![1.],
                profil: Profil::Cosinus(phi),
                reponse: None,
            },
        })
    }

    pub fn cuve(&self) -> &CuveDispersiveP01 {
        &self.cuve
    }

    /// Amplitudes signées en m²/s au milieu du pas. À chaque extrémité
    /// le débit local est positif vers l'extérieur là où q φ est positif.
    pub fn avancer(
        &mut self,
        amont_m2_s: f64,
        aval_m2_s: f64,
    ) -> Result<PasCanalP01, ErreurDomaine> {
        let entree = Entree {
            memoire: [0.; 2],
            trace: &self.projection,
            bords: [amont_m2_s, aval_m2_s]
                .map(|debit_m2_s| Fermeture::Ponctuelle(BordP01::DebitSortant { debit_m2_s })),
            source: None,
        };
        let (_, bilan) = self
            .cuve
            .pas_implicite(Some(entree))
            .map_err(|e| self.cuve.loi().attribuer(e))?;
        Ok(bilan.expect("un pas avec échanges publie le bilan associé"))
    }
}
