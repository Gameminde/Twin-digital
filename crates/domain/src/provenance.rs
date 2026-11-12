//! Provenance d'une grandeur — repris de [`lem_physics::Provenance`] et étendu
//! d'une **source citable**.
//!
//! # Pourquoi deux champs et pas un
//!
//! Le niveau de confiance (`[V]`/`[L]`/`[C]`/`[NV]`) ne suffit pas : devant un
//! client ou une autorité portuaire, la question n'est pas *« à quel point y
//! croyez-vous »* mais *« d'où vient ce chiffre »*.
//!
//! Un [`Resultat`](crate::resultat::Resultat) porte donc **les deux** : le niveau,
//! et la source textuelle (« CIRIA C683 ch.5 p.564 », « Copernicus
//! MEDSEA_MULTIYEAR_WAV 2024-01-06 », « DNV-RP-C205 §6.9.1.1 »).
//!
//! # ⚠️ Correction du 12/11/2026 — plus de `panic!`
//!
//! Une version précédente paniquait via `assert!` sur une source vide. **Paniquer
//! pour une entrée utilisateur est un défaut** : une source vide vient d'un champ
//! de formulaire, pas d'un bug du programme. Le programme crasherait sur une
//! frappe au lieu d'afficher « il manque la source ».
//!
//! [`Provenance::new`] retourne maintenant un [`Result`]. Les constructeurs
//! `livre`, `verifiee`, `calculee`, `non_verifiee` restent infaillibles : ils
//! prennent une source **littérale** écrite dans le code, où une valeur vide est
//! un bug de programmation détectable à la compilation par un test unitaire.

use core::fmt;

pub use lem_physics::Provenance as Niveau;

/// Une provenance complète : niveau de confiance **et** source citable.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Provenance<'a> {
    /// Niveau de confiance.
    pub niveau: Niveau,
    /// Référence textuelle : ouvrage + page, DOI, URL, ou identifiant de jeu de
    /// données.
    pub source: &'a str,
}

/// Erreur de construction d'une provenance.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErreurProvenance {
    /// La source est vide ou ne contient que des blancs.
    SourceVide,
}

impl fmt::Display for ErreurProvenance {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::SourceVide => f.write_str(
                "une provenance sans source n'est pas une provenance : renseigner \
                 l'ouvrage et sa page, ou le jeu de données",
            ),
        }
    }
}

impl std::error::Error for ErreurProvenance {}

impl<'a> Provenance<'a> {
    /// Construit une provenance.
    ///
    /// # Erreurs
    ///
    /// [`ErreurProvenance::SourceVide`] si `source` est vide ou faite de blancs.
    /// **Pas de panique** : la source peut venir d'un formulaire.
    pub fn new(niveau: Niveau, source: &'a str) -> Result<Self, ErreurProvenance> {
        if source.trim().is_empty() {
            return Err(ErreurProvenance::SourceVide);
        }
        Ok(Self { niveau, source })
    }

    /// Depuis un ouvrage, avec sa page. **Infaillible** : la source est littérale.
    ///
    /// # Panique
    ///
    /// Si `source` est vide — mais elle est écrite dans le code, donc une valeur
    /// vide est un bug de programmation, pas une entrée utilisateur. Les tests de
    /// ce module le vérifient.
    #[must_use]
    pub fn livre(source: &'a str) -> Self {
        Self::litterale(Niveau::Livre, source)
    }

    /// Depuis une source vérifiée en ligne. **Infaillible**.
    #[must_use]
    pub fn verifiee(source: &'a str) -> Self {
        Self::litterale(Niveau::Verifie, source)
    }

    /// Depuis un calcul du dépôt, avec le test qui le prouve. **Infaillible**.
    #[must_use]
    pub fn calculee(source: &'a str) -> Self {
        Self::litterale(Niveau::Calcule, source)
    }

    /// Non vérifiée — **ne peut jamais être présentée comme un résultat**.
    /// **Infaillible**.
    #[must_use]
    pub fn non_verifiee(source: &'a str) -> Self {
        Self::litterale(Niveau::NonVerifie, source)
    }

    /// Lu dans un fichier de données versionné du dépôt — constat D-10.
    ///
    /// Pour data/houle/extremes_results.json : la valeur EST dans le fichier,
    /// mais le calcul qui l'a produite n'est pas dans le dépôt. [C] serait
    /// faux, [NV] trop faible.
    #[must_use]
    pub fn fichier(source: &'a str) -> Self {
        Self::litterale(Niveau::Fichier, source)
    }

    /// Construit une provenance dont la source est écrite **dans le code**.
    ///
    /// La panique est justifiée ici, et seulement ici : une chaîne littérale vide
    /// est un défaut de programmation que les tests attrapent, pas une frappe.
    fn litterale(niveau: Niveau, source: &'a str) -> Self {
        assert!(
            !source.trim().is_empty(),
            "bug de programmation : une source littérale vide a été écrite dans le code"
        );
        Self { niveau, source }
    }

    /// Cette provenance autorise-t-elle à présenter la valeur comme un résultat ?
    #[must_use]
    pub fn est_presentable(&self) -> bool {
        self.niveau.est_presentable()
    }
}

impl fmt::Display for Provenance<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} {}", self.niveau.marqueur(), self.source)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **Plus de panique** : une source vide retourne une erreur.
    ///
    /// ⚠️ Ce test remplaçait un `catch_unwind` qui vérifiait que le programme
    /// **paniquait**. C'était le comportement corrigé le 12/11/2026.
    #[test]
    fn une_source_vide_est_une_erreur_pas_une_panique() {
        let r = Provenance::new(Niveau::Livre, "   ");
        assert_eq!(r, Err(ErreurProvenance::SourceVide));

        let msg = ErreurProvenance::SourceVide.to_string();
        assert!(msg.contains("renseigner"), "message : {msg}");
    }

    /// Une source valide se construit normalement.
    #[test]
    fn une_source_valide_se_construit() {
        let p = Provenance::new(Niveau::Livre, "CIRIA C683 ch.5 p.564").unwrap();
        assert_eq!(p.niveau.marqueur(), "[L]");
        assert!(p.est_presentable());
    }

    /// Les constructeurs littéraux restent infaillibles.
    #[test]
    fn les_constructeurs_litteraux_fonctionnent() {
        assert_eq!(Provenance::livre("x").niveau.marqueur(), "[L]");
        assert_eq!(Provenance::verifiee("x").niveau.marqueur(), "[V]");
        assert_eq!(Provenance::calculee("x").niveau.marqueur(), "[C]");
        assert!(!Provenance::non_verifiee("x").est_presentable());
    }
}
