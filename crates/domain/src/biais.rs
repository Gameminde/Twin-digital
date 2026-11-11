//! Les biais connus du bassin modèle réduit — affichés avec chaque résultat.
//!
//! # Pourquoi ce module existe
//!
//! `docs/REFERENCE.md` Partie II établit **trois biais directionnels** du modèle
//! réduit. Ce ne sont pas des imprécisions résiduelles : ce sont des erreurs
//! **systématiques**, dont on connaît le sens.
//!
//! Un résultat qui ne les porte pas ment par omission.

use core::fmt;

/// Un biais connu, avec son sens et sa source.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BiaisConnu {
    /// Le bassin est **optimiste** sur la rupture du béton.
    ///
    /// `[V]` Coastal Wiki : *« the model structure will be λ too stiff which lead
    /// to erroneous resistance obtained in the model »*. `[V]` BS 6349-7 :
    /// *« breakage does not occur under similar wave conditions in the model »*.
    ///
    /// **Sens : le bassin surestime la résistance.**
    ResistanceBetonOptimiste,

    /// Le bassin **sous-estime** le dépassement des ouvrages rugueux.
    ///
    /// `[L]` EurOtop 2018 §6.3.6 : le facteur de correction d'échelle `fq` va
    /// **jusqu'à 31** pour Ostia (enrochement 1:4). Le manuel écrit :
    /// *« during physical scale model testing… the wave overtopping measurements
    /// may show zero overtopping, where in reality there might be overtopping »*.
    ///
    /// **Sens : le bassin mesure moins de dépassement que le réel.**
    DepassementRugueuxSousEstime,

    /// Froude ne met pas l'aération à l'échelle.
    ///
    /// `[L]` EurOtop §4.9.1 : les pressions d'impact ont des effets d'échelle
    /// importants, *« particularly when the water entrains much air »*.
    ///
    /// **Sens : le bassin surestime les pressions crête d'impact.**
    PressionImpactSurEstimee,

    /// Les seuils de ruine `Sd` se contredisent selon le référentiel.
    ///
    /// À `cot α = 1,5`, la « ruine » vaut **12** selon Vidal et **8** selon le
    /// Rock Manual. Le résultat doit dire **quel** référentiel il emploie.
    SeuilsDommageVariables,
}

impl BiaisConnu {
    /// Description lisible, avec la source.
    #[must_use]
    pub fn description(self) -> &'static str {
        match self {
            Self::ResistanceBetonOptimiste => {
                "Le modèle réduit est trop raide en résistance : il est OPTIMISTE sur \
                 la rupture du béton [V] Coastal Wiki, BS 6349-7"
            }
            Self::DepassementRugueuxSousEstime => {
                "Le dépassement d'un ouvrage rugueux est SOUS-ESTIMÉ par le bassin \
                 (facteur d'échelle jusqu'à 31) [L] EurOtop 2018 §6.3.6"
            }
            Self::PressionImpactSurEstimee => {
                "Les pressions crête d'impact sont SURESTIMÉES, Froude ne mettant pas \
                 l'aération à l'échelle [L] EurOtop §4.9.1"
            }
            Self::SeuilsDommageVariables => {
                "Le seuil de ruine Sd dépend du référentiel (12 selon Vidal, 8 selon \
                 le Rock Manual à cot a = 1,5) — le résultat doit nommer le sien"
            }
        }
    }

    /// Les trois biais **systématiques** du bassin, toujours présents.
    #[must_use]
    pub fn systematiques() -> &'static [Self] {
        &[
            Self::ResistanceBetonOptimiste,
            Self::DepassementRugueuxSousEstime,
            Self::PressionImpactSurEstimee,
        ]
    }
}

impl fmt::Display for BiaisConnu {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.description())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn les_trois_biais_systematiques_sont_presents() {
        let b = BiaisConnu::systematiques();
        assert_eq!(b.len(), 3);
        assert!(b.contains(&BiaisConnu::ResistanceBetonOptimiste));
        assert!(b.contains(&BiaisConnu::DepassementRugueuxSousEstime));
        assert!(b.contains(&BiaisConnu::PressionImpactSurEstimee));
    }

    #[test]
    fn chaque_biais_porte_sa_source() {
        for b in BiaisConnu::systematiques() {
            let d = b.description();
            assert!(
                d.contains("[V]") || d.contains("[L]"),
                "le biais {b:?} doit porter son marqueur de provenance : {d}"
            );
        }
    }
}
