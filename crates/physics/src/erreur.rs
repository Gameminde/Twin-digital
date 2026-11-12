//! Les deux types qui gouvernent l'honnêteté du crate : la provenance d'une
//! formule, et le refus de calculer hors domaine.
//!
//! # Pourquoi ces types existent
//!
//! Le projet a une règle non négociable (`docs/PROJET.md` §8) : **aucun chiffre
//! fabriqué**. Un chiffre est fabriqué de deux façons :
//!
//! 1. il vient d'une formule dont on ne sait pas d'où elle sort ;
//! 2. il vient d'une formule appliquée **hors de son domaine de validité**.
//!
//! Le premier cas est traité par [`Provenance`], le second par [`ErreurDomaine`].

use core::fmt;

/// D'où vient une formule, et à quel point on y croit.
///
/// Convention identique à `docs/REFERENCE.md`. Un résultat qui ne porte pas sa
/// provenance n'est pas un résultat, c'est une affirmation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Provenance {
    /// Vérifié en ligne, URL citée.
    Verifie,
    /// Lu dans un ouvrage, page citée.
    Livre,
    /// Calculé par du code du dépôt, avec le test qui le prouve.
    Calcule,
    /// **Lu dans un fichier de données versionné du dépôt.**
    ///
    /// ⚠️⚠️ **Constat D-10 de l'audit de données du 12/11/2026.**
    ///
    /// `[C]` signifie « reproduit par du code du dépôt, **avec le test qui le
    /// prouve** » (`docs/REFERENCE.md:12`). Or `Hm0 = 6,269 m` est lu dans
    /// `data/houle/extremes_results.json` — la valeur **est** dans le fichier,
    /// mais le calcul qui l'a produite (ajustement GPD, bootstrap 2000) **n'est
    /// pas dans le dépôt**. `donnees.rs` l'écrit lui-même : *« Il ne calcule
    /// rien. Il lit un fichier produit par un autre outil. »*
    ///
    /// Marquer ça `[C]` est faux. Le marquer `[NV]` serait trop faible : la
    /// valeur est traçable, versionnée, et l'IC est fourni. D'où cette cinquième
    /// marque — **plus honnête que `[C]`, plus forte que `[NV]`**.
    ///
    /// Réservée aux champs de `data/`. Garder `[C]` pour ce que le dépôt
    /// recalcule réellement.
    Fichier,
    /// Non vérifié : hypothèse, pratique courante, ou mémoire.
    ///
    /// **Ne peut jamais être présenté comme un résultat.**
    NonVerifie,
}

impl Provenance {
    /// Le marqueur textuel utilisé dans toute la documentation.
    pub const fn marqueur(self) -> &'static str {
        match self {
            Self::Verifie => "[V]",
            Self::Livre => "[L]",
            Self::Calcule => "[C]",
            Self::Fichier => "[F]",
            Self::NonVerifie => "[NV]",
        }
    }

    /// Cette provenance autorise-t-elle à présenter la valeur comme un résultat ?
    ///
    /// Seul `[NV]` est exclu. C'est la règle `R-04` de `docs/PROJET.md`.
    pub const fn est_presentable(self) -> bool {
        !matches!(self, Self::NonVerifie)
    }
}

impl fmt::Display for Provenance {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.marqueur())
    }
}

/// Une formule appliquée hors de son domaine de validité.
///
/// # Pourquoi une erreur et pas une `Option`
///
/// Une `Option::None` se propage sans que personne ne lise pourquoi. Ici,
/// l'erreur **nomme** la formule, la grandeur sortie du domaine et la valeur
/// fautive : c'est ce qu'un ingénieur doit voir pour corriger son entrée.
#[derive(Debug, Clone, PartialEq)]
pub struct ErreurDomaine {
    /// Identifiant de la formule, p. ex. `"houle.dispersion"`.
    pub modele: &'static str,
    /// La grandeur qui sort du domaine, p. ex. `"kd"` ou `"profondeur"`.
    pub grandeur: &'static str,
    /// Valeur fautive.
    pub valeur: f64,
    /// Bornes de validité de la formule, fermées.
    pub domaine: (f64, f64),
    /// Une phrase qui explique **pourquoi** la borne existe.
    pub raison: &'static str,
}

impl ErreurDomaine {
    /// Construit une erreur en nommant la formule, la grandeur et sa borne.
    pub fn new(
        modele: &'static str,
        grandeur: &'static str,
        valeur: f64,
        domaine: (f64, f64),
        raison: &'static str,
    ) -> Self {
        Self { modele, grandeur, valeur, domaine, raison }
    }
}

impl fmt::Display for ErreurDomaine {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "{} : {} = {:.6e} hors du domaine [{:.6e} ; {:.6e}] — {}",
            self.modele, self.grandeur, self.valeur, self.domaine.0, self.domaine.1, self.raison
        )
    }
}

impl std::error::Error for ErreurDomaine {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_non_verifie_n_est_jamais_presentable() {
        assert!(!Provenance::NonVerifie.est_presentable());
        assert!(Provenance::Verifie.est_presentable());
        assert!(Provenance::Livre.est_presentable());
        assert!(Provenance::Calcule.est_presentable());
        // ⚠️ D-10 : `[F]` est présentable. La valeur est dans un fichier
        // versionné, traçable, avec son IC — ce n'est pas une hypothèse.
        assert!(Provenance::Fichier.est_presentable());
    }

    #[test]
    fn les_marqueurs_sont_ceux_de_la_documentation() {
        assert_eq!(Provenance::Verifie.marqueur(), "[V]");
        assert_eq!(Provenance::Livre.marqueur(), "[L]");
        assert_eq!(Provenance::Calcule.marqueur(), "[C]");
        assert_eq!(Provenance::Fichier.marqueur(), "[F]");
        assert_eq!(Provenance::NonVerifie.marqueur(), "[NV]");
        // Et la cinquième marque est distincte des quatre autres.
        let marques: Vec<&str> = [
            Provenance::Verifie,
            Provenance::Livre,
            Provenance::Calcule,
            Provenance::Fichier,
            Provenance::NonVerifie,
        ]
        .iter()
        .map(|p| p.marqueur())
        .collect();
        let mut uniques = marques.clone();
        uniques.sort_unstable();
        uniques.dedup();
        assert_eq!(uniques.len(), 5, "cinq marques doivent être distinctes");
        assert_eq!(Provenance::NonVerifie.marqueur(), "[NV]");
    }

    #[test]
    fn l_erreur_nomme_la_formule_et_la_borne() {
        let e = ErreurDomaine::new("houle.dispersion", "profondeur", -1.0, (0.0, f64::INFINITY), "une profondeur est positive");
        let texte = e.to_string();
        assert!(texte.contains("houle.dispersion"));
        assert!(texte.contains("profondeur"));
        assert!(texte.contains("une profondeur est positive"));
    }
}
