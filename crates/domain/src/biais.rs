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

    /// **La plage affichée ne couvre que l'incertitude des coefficients.**
    ///
    /// `[C]` **Mesuré le 12/11/2026** par le banc `validation_clash`
    /// (`cargo run -p lem-domain --example validation_clash`) sur **6 057 essais**
    /// de `data/clash/clash_clean.csv`, contre `eurotop::surverse_moyenne` :
    ///
    /// | Grandeur | Valeur |
    /// | --- | --- |
    /// | biais `log10(q_pred/q_mesure)` | **−0,021** (×0,95) |
    /// | dispersion (écart-type) | **1,232 décades** |
    /// | essais dans un facteur 10 | **67,8 %** |
    ///
    /// **La littérature annonce `0,52` décade** (Pullen et al. 2018, Table 1).
    /// On mesure **2,4× plus**, et seulement 67,8 % dans un facteur 10 contre 90 %
    /// attendus.
    ///
    /// # Pourquoi ce biais existe, et ce qu'il signifie exactement
    ///
    /// La plage rendue par [`crate::calcul::calculer_depassement`] est
    /// `[q_moyenne ; q_design]`, calculée depuis **l'écart-type des coefficients**
    /// EurOtop (`σ_C_qm = 0,003`, `σ_C_qe = 0,20`, `[E]` p.115-116).
    ///
    /// C'est une incertitude **paramétrique**. Elle ne contient **pas** la
    /// variabilité **inter-installations** : sur les 6 057 essais, le biais moyen
    /// par référence va de **−2,53** à **+1,04** décades (facteur 340 dans un sens,
    /// 10 dans l'autre).
    ///
    /// > **Conséquence : la plage affichée peut sembler serrée alors que le chiffre
    /// > réel peut être à une décade de là.**
    ///
    /// # Ce que ce biais NE fait PAS
    ///
    /// Il **n'élargit pas** la plage. Élargir de `0,52` à `1,23` décade serait
    /// remplacer un chiffre sourcé par un autre chiffre — et il ne serait pas plus
    /// juste, puisque la dispersion dépend du type d'ouvrage.
    ///
    /// Il **dit** que la plage est partielle. C'est la seule chose honnête à faire
    /// sans stratification par type de structure (travail qui reste à faire).
    ///
    /// ⚠️ Le biais global étant **nul** (×0,95), ce biais ne signale **aucun
    /// décalage** : le chiffre est juste en moyenne, c'est son **intervalle** qui
    /// est trop optimiste.
    PlageNeCouvrePasLaVariabiliteInterOuvrages,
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
            Self::PlageNeCouvrePasLaVariabiliteInterOuvrages => {
                "La plage affichée ne couvre que l'incertitude des COEFFICIENTS EurOtop. \
                 Mesuré sur 6 057 essais CLASH : dispersion 1,23 décade contre 0,52 \
                 publiée (2,4x), et 67,8 % seulement dans un facteur 10. Le chiffre \
                 est juste EN MOYENNE (biais x0,95) — c'est son INTERVALLE qui est \
                 trop optimiste [C] validation_clash, docs/audits/BANC_CLASH.md"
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
            Self::PlageNeCouvrePasLaVariabiliteInterOuvrages,
        ]
    }

    /// Les biais du **bassin réduit** — ils ne valent que pour un essai en modèle.
    ///
    /// ⚠️ **Constat G-05 de l'audit du 12/11/2026.** `systematiques()` mélangeait
    /// deux natures de biais, et `avec_biais_bassin()` les posait tous :
    ///
    /// 1. ces trois-ci parlent du **modèle réduit** (Coastal Wiki, BS 6349-7,
    ///    EurOtop §4.9.1 sur l'aération) ;
    /// 2. `PlageNeCouvrePasLaVariabiliteInterOuvrages` parle de la **formule
    ///    EurOtop** de dépassement, mesurée sur 6 057 essais CLASH.
    ///
    /// Poser le second sur un résultat **Van der Meer** (stabilité) est faux
    /// deux fois : la stabilité n'utilise pas EurOtop, et sa plage n'a pas été
    /// mesurée. Le biais citait une source qui ne concerne pas le calcul.
    #[must_use]
    pub fn du_bassin() -> &'static [Self] {
        &[
            Self::ResistanceBetonOptimiste,
            Self::DepassementRugueuxSousEstime,
            Self::PressionImpactSurEstimee,
        ]
    }

    /// Les biais propres à la **formule de dépassement EurOtop**.
    ///
    /// À poser UNIQUEMENT sur un résultat de `eurotop::surverse_moyenne`, jamais
    /// sur Van der Meer, Hudson ou Morison.
    #[must_use]
    pub fn de_la_formule_eurotop() -> &'static [Self] {
        &[Self::PlageNeCouvrePasLaVariabiliteInterOuvrages]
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
    fn les_biais_systematiques_sont_presents() {
        let b = BiaisConnu::systematiques();
        // Trois biais du BASSIN RÉDUIT (sources externe : Coastal Wiki, BS 6349-7,
        // EurOtop §4.9.1) + un biais de PLAGE, mesuré sur 6 057 essais CLASH
        // (round 52). Ce dernier n'est pas propre au bassin : il vaut aussi en
        // nature. Il est listé ici parce que c'est le seul registre des biais.
        assert_eq!(b.len(), 4, "3 biais de bassin + 1 biais de plage");
        assert!(b.contains(&BiaisConnu::ResistanceBetonOptimiste));
        assert!(b.contains(&BiaisConnu::DepassementRugueuxSousEstime));
        assert!(b.contains(&BiaisConnu::PressionImpactSurEstimee));
        assert!(b.contains(&BiaisConnu::PlageNeCouvrePasLaVariabiliteInterOuvrages));
    }

    /// **Le biais de plage porte ses CHIFFRES mesurés**, pas une affirmation vague.
    ///
    /// Un biais qui dit « la plage est incertaine » sans ordre de grandeur
    /// n'informe personne. Celui-ci doit citer la dispersion mesurée ET la valeur
    /// publiée, pour que l'utilisateur voie l'écart.
    #[test]
    fn le_biais_de_plage_porte_ses_chiffres() {
        let d = BiaisConnu::PlageNeCouvrePasLaVariabiliteInterOuvrages.description();
        for attendu in ["6 057", "1,23", "0,52", "67,8", "0,95"] {
            assert!(
                d.contains(attendu),
                "le biais de plage doit citer « {attendu} » : {d}"
            );
        }
        assert!(
            d.contains("[C]"),
            "ce biais est CALCULÉ, il doit porter [C] et non [V] ou [L] : {d}"
        );
    }

    #[test]
    fn chaque_biais_porte_sa_source() {
        for b in BiaisConnu::systematiques() {
            let d = b.description();
            assert!(
                d.contains("[V]") || d.contains("[L]") || d.contains("[C]"),
                "le biais {b:?} doit porter son marqueur de provenance : {d}"
            );
        }
    }
}
