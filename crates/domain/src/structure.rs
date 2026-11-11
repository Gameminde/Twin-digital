//! La structure étudiée — géométrie et matériaux, **sans physique**.
//!
//! Ce module décrit *ce qu'est* l'ouvrage. Il ne calcule rien : les formules sont
//! dans `lem_physics`. Cette séparation est la règle d'or de
//! `docs/SPEC_DOMAINE.md` §3.2.

use crate::site::ErreurSite;

/// Une structure côtière, décrite par ses cotes.
#[derive(Debug, Clone, PartialEq)]
pub enum Structure<'a> {
    /// Un talus (digue, brise-lames en enrochement).
    Talus {
        /// Nom lisible.
        nom: &'a str,
        /// Cotangente de la pente du talus `cot α` (-). `1,5` = pente 1:1,5.
        cot_alpha: f64,
        /// Diamètre nominal médian `Dn50` (m).
        dn50_m: Option<f64>,
        /// Densité relative du matériau `Δ = ρr/ρe − 1` (-).
        ///
        /// ⚠️ **Aucune valeur par défaut.** Le Rock Manual dit 1,65 pour la roche,
        /// Wikipédia 1,58 pour le granit : la divergence doit être tranchée par une
        /// **mesure** sur les agrégats locaux.
        delta: Option<f64>,
        /// Revanche `Rc` : crête − niveau d'eau (m).
        rc_m: Option<f64>,
    },
    /// Un mur vertical ou un caisson.
    Mur {
        /// Nom lisible.
        nom: &'a str,
        /// Hauteur de crête au-dessus du niveau d'eau `Rc` (m).
        rc_m: f64,
        /// Tirant d'eau au-dessus de la butée `d` (m), `None` si pas de butée.
        d_m: Option<f64>,
    },
    /// Un élément cylindrique (duc-d'albe, pieu).
    Cylindre {
        /// Nom lisible.
        nom: &'a str,
        /// Diamètre `D` (m).
        diametre_m: f64,
        /// Rugosité absolue `k` (m) ; `0` si lisse.
        rugosite_m: f64,
    },
}

impl<'a> Structure<'a> {
    /// Le nom de la structure.
    #[must_use]
    pub fn nom(&self) -> &'a str {
        match self {
            Self::Talus { nom, .. } | Self::Mur { nom, .. } | Self::Cylindre { nom, .. } => nom,
        }
    }

    /// Vérifie que toutes les cotes renseignées sont physiquement valides.
    ///
    /// # Erreurs
    ///
    /// Cote nulle, négative ou non finie ; nom vide.
    pub fn verifier(&self) -> Result<(), ErreurSite> {
        if self.nom().trim().is_empty() {
            return Err(ErreurSite::NomVide);
        }
        let positif = |v: f64| v.is_finite() && v > 0.0;

        match self {
            Self::Talus {
                cot_alpha,
                dn50_m,
                delta,
                rc_m,
                ..
            } => {
                if !positif(*cot_alpha) {
                    return Err(ErreurSite::ProfondeurInvalide(*cot_alpha));
                }
                for opt in [dn50_m, delta] {
                    if let Some(v) = opt {
                        if !positif(*v) {
                            return Err(ErreurSite::ProfondeurInvalide(*v));
                        }
                    }
                }
                if let Some(v) = rc_m {
                    if !(v.is_finite() && *v >= 0.0) {
                        return Err(ErreurSite::ProfondeurInvalide(*v));
                    }
                }
                Ok(())
            }
            Self::Mur { rc_m, d_m, .. } => {
                if !(rc_m.is_finite() && *rc_m >= 0.0) {
                    return Err(ErreurSite::ProfondeurInvalide(*rc_m));
                }
                if let Some(v) = d_m {
                    if !positif(*v) {
                        return Err(ErreurSite::ProfondeurInvalide(*v));
                    }
                }
                Ok(())
            }
            Self::Cylindre {
                diametre_m,
                rugosite_m,
                ..
            } => {
                if !positif(*diametre_m) {
                    return Err(ErreurSite::ProfondeurInvalide(*diametre_m));
                }
                if !(rugosite_m.is_finite() && *rugosite_m >= 0.0) {
                    return Err(ErreurSite::ProfondeurInvalide(*rugosite_m));
                }
                Ok(())
            }
        }
    }

    /// Ce qui manque pour que la structure soit entièrement décrite.
    ///
    /// Un `Talus` sans `delta` ne peut pas être dimensionné : c'est un **manque**,
    /// pas une erreur.
    #[must_use]
    pub fn manques(&self) -> Vec<String> {
        let mut m = Vec::new();
        if let Self::Talus {
            dn50_m,
            delta,
            rc_m,
            nom,
            ..
        } = self
        {
            if dn50_m.is_none() {
                m.push(format!("Dn50 de « {nom} »"));
            }
            if delta.is_none() {
                m.push(format!(
                    "densité relative Δ de « {nom} » — à MESURER sur les agrégats locaux \
                     (le Rock Manual et Wikipédia divergent : 1,65 vs 1,58)"
                ));
            }
            if rc_m.is_none() {
                m.push(format!("revanche Rc de « {nom} »"));
            }
        }
        m
    }

    /// La structure est-elle entièrement décrite ?
    #[must_use]
    pub fn est_complete(&self) -> bool {
        self.manques().is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_talus_sans_delta_est_incomplet_et_le_dit() {
        let s = Structure::Talus {
            nom: "Digue Bou-Ismail",
            cot_alpha: 1.5,
            dn50_m: Some(1.0),
            delta: None,
            rc_m: Some(3.0),
        };
        assert!(s.verifier().is_ok());
        assert!(!s.est_complete());

        let m = s.manques();
        assert!(m.iter().any(|x| x.contains("MESURER")), "manques : {m:?}");
        assert!(m.iter().any(|x| x.contains("1,65 vs 1,58")));
    }

    #[test]
    fn un_talus_complet_est_complet() {
        let s = Structure::Talus {
            nom: "Digue",
            cot_alpha: 2.0,
            dn50_m: Some(1.2),
            delta: Some(1.65),
            rc_m: Some(3.5),
        };
        assert!(s.verifier().is_ok());
        assert!(s.est_complete(), "manques : {:?}", s.manques());
    }

    #[test]
    fn une_cote_nulle_est_refusee() {
        let s = Structure::Cylindre {
            nom: "Duc",
            diametre_m: 0.0,
            rugosite_m: 0.0,
        };
        assert!(s.verifier().is_err());
    }

    #[test]
    fn un_cylindre_lisse_est_valide() {
        let s = Structure::Cylindre {
            nom: "Duc-d'albe",
            diametre_m: 1.2,
            rugosite_m: 0.0,
        };
        assert!(s.verifier().is_ok());
        assert!(s.est_complete());
    }

    #[test]
    fn un_nom_vide_est_refuse() {
        let s = Structure::Mur {
            nom: "  ",
            rc_m: 2.0,
            d_m: None,
        };
        assert!(s.verifier().is_err());
    }
}
