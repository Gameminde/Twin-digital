//! La structure étudiée — géométrie et matériaux, **sans physique**.
//!
//! Ce module décrit *ce qu'est* l'ouvrage. Il ne calcule rien : les formules sont
//! dans `lem_physics`. Cette séparation est la règle d'or de
//! `docs/SPEC_DOMAINE.md` §3.2.
//!
//! # ⚠️ Correction du 12/11/2026 — un mauvais emploi de type
//!
//! Une version précédente renvoyait [`crate::site::ErreurSite::ProfondeurInvalide`]
//! pour **toute** cote invalide, y compris une cotangente de pente ou un diamètre
//! de pieu. Conséquence : un ingénieur qui saisissait une pente à `−0,5` lisait
//! *« profondeur -0.5 invalide »* et cherchait un bug de bathymétrie qui n'existait
//! pas.
//!
//! [`ErreurStructure`] nomme maintenant **la cote fautive et sa nature**.

use core::fmt;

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
    /// [`ErreurStructure`] — **nomme la cote fautive**, pas la structure entière.
    pub fn verifier(&self) -> Result<(), ErreurStructure> {
        if self.nom().trim().is_empty() {
            return Err(ErreurStructure::NomVide);
        }

        /// Garde-fou : la cote doit être un nombre fini, strictement positif ou
        /// positif ou nul selon le cas.
        fn exiger(
            cote: &'static str,
            valeur: f64,
            strictement_positif: bool,
        ) -> Result<(), ErreurStructure> {
            let conforme = valeur.is_finite()
                && if strictement_positif {
                    valeur > 0.0
                } else {
                    valeur >= 0.0
                };
            if conforme {
                Ok(())
            } else {
                Err(ErreurStructure::CoteInvalide {
                    cote,
                    valeur,
                    strictement_positif,
                })
            }
        }

        match self {
            Self::Talus {
                cot_alpha,
                dn50_m,
                delta,
                rc_m,
                ..
            } => {
                exiger("cotangente de pente cot α", *cot_alpha, true)?;
                if let Some(v) = dn50_m {
                    exiger("diamètre nominal Dn50", *v, true)?;
                }
                if let Some(v) = delta {
                    exiger("densité relative Δ", *v, true)?;
                }
                if let Some(v) = rc_m {
                    exiger("revanche Rc", *v, false)?;
                }
                Ok(())
            }
            Self::Mur { rc_m, d_m, .. } => {
                exiger("revanche Rc", *rc_m, false)?;
                if let Some(v) = d_m {
                    exiger("tirant d'eau d", *v, true)?;
                }
                Ok(())
            }
            Self::Cylindre {
                diametre_m,
                rugosite_m,
                ..
            } => {
                exiger("diamètre D", *diametre_m, true)?;
                exiger("rugosité k", *rugosite_m, false)?;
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

/// Erreurs de description d'une structure.
///
/// ⚠️ **Ce type existe** parce qu'une version précédente réutilisait
/// [`crate::site::ErreurSite`], ce qui faisait lire *« profondeur invalide »* à qui
/// saisissait une pente fausse.
#[derive(Debug, Clone, PartialEq)]
pub enum ErreurStructure {
    /// Le nom est vide.
    NomVide,
    /// Une cote est invalide — **laquelle** est nommée.
    CoteInvalide {
        /// Le nom de la cote, p. ex. `"cotangente de pente cot α"`.
        cote: &'static str,
        /// La valeur fournie.
        valeur: f64,
        /// La cote doit-elle être strictement positive ?
        strictement_positif: bool,
    },
}

impl fmt::Display for ErreurStructure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NomVide => f.write_str("une structure a besoin d'un nom"),
            Self::CoteInvalide {
                cote,
                valeur,
                strictement_positif,
            } => {
                let exigence = if *strictement_positif {
                    "strictement positive"
                } else {
                    "positive ou nulle"
                };
                write!(
                    f,
                    "cote « {cote} » invalide : {valeur} — elle doit être finie et {exigence}"
                )
            }
        }
    }
}

impl std::error::Error for ErreurStructure {}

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

    /// **Le défaut corrigé** : une pente invalide doit nommer la **pente**, pas
    /// une profondeur de site.
    #[test]
    fn une_pente_invalide_nomme_la_pente() {
        let s = Structure::Talus {
            nom: "Digue",
            cot_alpha: -0.5,
            dn50_m: None,
            delta: None,
            rc_m: None,
        };
        let e = s.verifier().unwrap_err();
        match &e {
            ErreurStructure::CoteInvalide { cote, valeur, .. } => {
                assert!(cote.contains("cot α"), "cote nommée : {cote}");
                assert!((valeur + 0.5).abs() < 1e-12);
            }
            autre => panic!("erreur inattendue : {autre:?}"),
        }
        let msg = e.to_string();
        assert!(msg.contains("pente"), "le message doit parler de pente : {msg}");
        assert!(
            !msg.contains("profondeur"),
            "le message ne doit PAS parler de profondeur de site : {msg}"
        );
    }

    #[test]
    fn une_cote_nulle_est_refusee() {
        let s = Structure::Cylindre {
            nom: "Duc",
            diametre_m: 0.0,
            rugosite_m: 0.0,
        };
        let e = s.verifier().unwrap_err();
        assert!(matches!(e, ErreurStructure::CoteInvalide { .. }));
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
        assert_eq!(s.verifier().unwrap_err(), ErreurStructure::NomVide);
    }
}
