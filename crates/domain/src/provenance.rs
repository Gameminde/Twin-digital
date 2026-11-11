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

impl<'a> Provenance<'a> {
    /// Construit une provenance.
    ///
    /// # Panique
    ///
    /// Si `source` est vide. Une provenance sans source n'en est pas une : la
    /// laisser passer rendrait le champ décoratif.
    #[must_use]
    pub fn new(niveau: Niveau, source: &'a str) -> Self {
        assert!(
            !source.trim().is_empty(),
            "une provenance sans source n'est pas une provenance"
        );
        Self { niveau, source }
    }

    /// Depuis un ouvrage, avec sa page.
    #[must_use]
    pub fn livre(source: &'a str) -> Self {
        Self::new(Niveau::Livre, source)
    }

    /// Depuis une source vérifiée en ligne.
    #[must_use]
    pub fn verifiee(source: &'a str) -> Self {
        Self::new(Niveau::Verifie, source)
    }

    /// Depuis un calcul du dépôt, avec le test qui le prouve.
    #[must_use]
    pub fn calculee(source: &'a str) -> Self {
        Self::new(Niveau::Calcule, source)
    }

    /// Non vérifiée — **ne peut jamais être présentée comme un résultat**.
    #[must_use]
    pub fn non_verifiee(source: &'a str) -> Self {
        Self::new(Niveau::NonVerifie, source)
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

    #[test]
    fn une_source_vide_est_refusee() {
        let resultat = std::panic::catch_unwind(|| Provenance::livre("   "));
        assert!(resultat.is_err(), "une source vide doit faire échouer la construction");
    }

    #[test]
    fn le_marqueur_suit_le_niveau() {
        let p = Provenance::livre("CIRIA C683 ch.5 p.564");
        assert_eq!(p.niveau.marqueur(), "[L]");
        assert!(p.est_presentable());

        let nv = Provenance::non_verifiee("supposé");
        assert!(!nv.est_presentable());
    }
}
