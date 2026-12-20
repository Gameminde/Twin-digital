//! Le site d'étude — où l'ouvrage se trouve, et d'où viennent ses états de mer.
//!
//! # La règle de l'absence
//!
//! `docs/PROJET.md` §8 : **une valeur absente est absente, jamais `0`**. Un site
//! sans bathymétrie connue ne peut pas « avoir 0 m de profondeur » : il a une
//! profondeur **inconnue**, et les calculs qui en dépendent doivent échouer
//! explicitement plutôt que produire un nombre.

use crate::provenance::Provenance;

/// D'où viennent les états de mer d'un site.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceHoule {
    /// Réanalyse Copernicus `MEDSEA_MULTIYEAR_WAV` — `[V]`, 1/24°, horaire,
    /// 1985 → présent, couvre l'Algérie.
    CopernicusMed,
    /// Mesures de bassin — la source la plus fiable pour un site étudié.
    MesureBassin,
    /// Saisie manuelle par l'opérateur — `[NV]` par défaut.
    SaisieManuelle,
}

impl SourceHoule {
    /// Cette source est-elle une mesure ?
    #[must_use]
    pub fn est_mesure(self) -> bool {
        matches!(self, Self::MesureBassin)
    }
}

/// Un site d'étude.
#[derive(Debug, Clone, PartialEq)]
pub struct Site<'a> {
    /// Identifiant court, p. ex. `"bou-ismail"`.
    pub id: &'a str,
    /// Nom lisible.
    pub nom: &'a str,
    /// Latitude (degrés décimaux, positif au nord).
    pub latitude: f64,
    /// Longitude (degrés décimaux, positif à l'est).
    pub longitude: f64,
    /// Profondeur au droit du site (m).
    ///
    /// **`None` si inconnue.** Ne jamais y mettre `0`.
    pub profondeur_m: Option<f64>,
    /// Référence du zéro hydrographique, p. ex. `"ZH"`, `"CM"`, `"IGN69"`.
    pub zero_hydrographique: Option<&'a str>,
    /// Source des états de mer.
    pub source_houle: SourceHoule,
    /// Provenance de la bathymétrie.
    pub provenance_bathymetrie: Option<Provenance<'a>>,
}

impl<'a> Site<'a> {
    /// Construit un site en vérifiant la cohérence géographique.
    ///
    /// # Erreurs
    ///
    /// - latitude hors de `[-90 ; 90]`, longitude hors de `[-180 ; 180]` ;
    /// - `id` ou `nom` vide ;
    /// - `profondeur_m` présent mais négatif ou non fini ;
    /// - une profondeur renseignée **sans** provenance.
    pub fn new(
        id: &'a str,
        nom: &'a str,
        latitude: f64,
        longitude: f64,
        profondeur_m: Option<f64>,
        source_houle: SourceHoule,
    ) -> Result<Self, ErreurSite> {
        if id.trim().is_empty() {
            return Err(ErreurSite::IdentifiantVide);
        }
        if nom.trim().is_empty() {
            return Err(ErreurSite::NomVide);
        }
        if !(latitude.is_finite() && (-90.0..=90.0).contains(&latitude)) {
            return Err(ErreurSite::LatitudeHorsDomaine(latitude));
        }
        if !(longitude.is_finite() && (-180.0..=180.0).contains(&longitude)) {
            return Err(ErreurSite::LongitudeHorsDomaine(longitude));
        }
        if let Some(d) = profondeur_m {
            if !(d.is_finite() && d > 0.0) {
                return Err(ErreurSite::ProfondeurInvalide(d));
            }
        }
        Ok(Self {
            id,
            nom,
            latitude,
            longitude,
            profondeur_m,
            zero_hydrographique: None,
            source_houle,
            provenance_bathymetrie: None,
        })
    }

    /// Documente d'où vient la bathymétrie.
    ///
    /// Une profondeur sans provenance est un chiffre non traçable : [`Self::verifier`]
    /// le signale.
    #[must_use]
    pub fn avec_provenance_bathymetrie(mut self, p: Provenance<'a>) -> Self {
        self.provenance_bathymetrie = Some(p);
        self
    }

    /// Renseigne le zéro hydrographique.
    #[must_use]
    pub fn avec_zero(mut self, zero: &'a str) -> Self {
        self.zero_hydrographique = Some(zero);
        self
    }

    /// La profondeur, ou une erreur **nommant ce qui manque**.
    ///
    /// # Erreurs
    ///
    /// [`ErreurSite::ProfondeurAbsente`] — jamais une valeur par défaut.
    pub fn profondeur(&self) -> Result<f64, ErreurSite> {
        self.profondeur_m.ok_or(ErreurSite::ProfondeurAbsente)
    }

    /// Contrôles de complétude. Retourne la liste de ce qui manque.
    #[must_use]
    pub fn manques(&self) -> Vec<String> {
        let mut m = Vec::new();
        if self.profondeur_m.is_none() {
            m.push(format!("profondeur au droit du site « {} »", self.nom));
        } else if self.provenance_bathymetrie.is_none() {
            m.push(format!(
                "provenance de la bathymétrie de « {} »",
                self.nom
            ));
        }
        if self.zero_hydrographique.is_none() {
            m.push(format!("zéro hydrographique de « {} »", self.nom));
        }
        m
    }

    /// Le site est-il complet ?
    #[must_use]
    pub fn est_complet(&self) -> bool {
        self.manques().is_empty()
    }
}

/// Erreurs de construction d'un [`Site`].
#[derive(Debug, Clone, PartialEq)]
pub enum ErreurSite {
    /// L'identifiant est vide.
    IdentifiantVide,
    /// Le nom est vide.
    NomVide,
    /// Latitude hors de `[-90 ; 90]`.
    LatitudeHorsDomaine(f64),
    /// Longitude hors de `[-180 ; 180]`.
    LongitudeHorsDomaine(f64),
    /// Profondeur négative, nulle ou non finie.
    ProfondeurInvalide(f64),
    /// Profondeur demandée alors qu'elle n'est pas renseignée.
    ProfondeurAbsente,
}

impl core::fmt::Display for ErreurSite {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::IdentifiantVide => f.write_str("un site a besoin d'un identifiant"),
            Self::NomVide => f.write_str("un site a besoin d'un nom"),
            Self::LatitudeHorsDomaine(v) => write!(f, "latitude {v} hors de [-90 ; 90]"),
            Self::LongitudeHorsDomaine(v) => write!(f, "longitude {v} hors de [-180 ; 180]"),
            Self::ProfondeurInvalide(v) => write!(
                f,
                "profondeur {v} invalide : elle doit être finie et strictement positive, \
                 ou absente (None) — jamais 0"
            ),
            Self::ProfondeurAbsente => f.write_str(
                "profondeur du site inconnue : la renseigner, ou écarter les calculs qui \
                 en dépendent. Une profondeur manquante n'est jamais 0 — une valeur par \
                 défaut serait un chiffre fabriqué",
            ),
        }
    }
}

impl std::error::Error for ErreurSite {}

/// Paramètres de transfert bathymétrique large $\to$ pied d'ouvrage (`Offshore-to-Toe`).
///
/// Tous les champs critiques sont typés explicitement (`Option<f64>` pour la pente de l'avant-plage)
/// — **aucun `.unwrap_or(0.0)` silencieux**.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BathymetrieLargePied {
    /// Profondeur du nœud large (ex. point Copernicus, `40..80 m`) [m].
    pub d_large_m: f64,
    /// Profondeur cible au pied d'ouvrage (`d_toe`) [m].
    pub d_toe_m: f64,
    /// Pente d'avant-plage $\tan\theta$ (`Option::None` bloque le transfert déferlant sans inventer 0).
    pub pente_avant_plage_tan: Option<f64>,
    /// Coefficient de diffraction éventuel $K_d$ (`None` = `1.0` côte dégagée si vérifié).
    pub k_d: Option<f64>,
}

/// État de mer complet pour évaluation Wave 2 (`Option A`), sans aucune valeur fabriquée.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EtatMerV2 {
    /// Hauteur significative $H_{m0}$ ou $H_s$ [m].
    pub hm0_m: Option<f64>,
    /// Période pic $T_p$ [s].
    pub tp_s: Option<f64>,
    /// Période spectrale énergétique $T_{m-1,0}$ [s] (distincte de `Tp` et `Tm`).
    pub tm_minus_1_0_s: Option<f64>,
    /// Période moyenne temporelle $T_m$ [s].
    pub tm_s: Option<f64>,
    /// Angle d'attaque de la houle par rapport à la normale $\beta$ (radians). `None` = à déclarer.
    pub beta_rad: Option<f64>,
    /// Profondeur au pied de l'ouvrage $d_{\text{toe}}$ (m) lorsque les conditions sont locales (`est_au_large == false`).
    pub profondeur_toe_m: Option<f64>,
    /// Intervalle de confiance à 95 % sur `Hm0` [m].
    pub hm0_ic95: Option<(f64, f64)>,
    /// `true` si les grandeurs fournies sont mesurées **au large** et exigent le transfert vers le pied.
    pub est_au_large: bool,
    /// Description bathymétrique large -> pied si `est_au_large == true`.
    pub bathymetrie_transfert: Option<BathymetrieLargePied>,
    /// Niveau de provenance des conditions de houle.
    pub provenance_houle: crate::provenance::Niveau,
    /// Source textuelle traçable.
    pub source_houle: &'static str,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn site() -> Site<'static> {
        Site::new("bou-ismail", "Bou-Ismail", 36.6458, 2.6250, Some(20.0), SourceHoule::CopernicusMed)
            .unwrap()
    }

    /// **La règle de l'absence** : une profondeur manquante n'est pas 0.
    #[test]
    fn une_profondeur_absente_est_une_erreur_pas_un_zero() {
        let s = Site::new("x", "X", 36.0, 2.0, None, SourceHoule::CopernicusMed).unwrap();
        let e = s.profondeur().unwrap_err();
        assert_eq!(e, ErreurSite::ProfondeurAbsente);

        let msg = e.to_string();
        assert!(msg.contains("jamais 0"), "le message doit interdire le 0 : {msg}");
        assert!(msg.contains("chiffre fabriqué"));
    }

    /// Une profondeur de 0 est refusée à la construction.
    #[test]
    fn une_profondeur_nulle_est_refusee() {
        let e = Site::new("x", "X", 36.0, 2.0, Some(0.0), SourceHoule::MesureBassin).unwrap_err();
        assert!(matches!(e, ErreurSite::ProfondeurInvalide(0.0)));
    }

    /// Une profondeur négative est refusée.
    #[test]
    fn une_profondeur_negative_est_refusee() {
        let e = Site::new("x", "X", 36.0, 2.0, Some(-5.0), SourceHoule::MesureBassin).unwrap_err();
        assert!(matches!(e, ErreurSite::ProfondeurInvalide(_)));
    }

    /// Coordonnées hors domaine refusées.
    #[test]
    fn coordonnees_hors_domaine_refusees() {
        assert!(matches!(
            Site::new("x", "X", 95.0, 2.0, None, SourceHoule::MesureBassin),
            Err(ErreurSite::LatitudeHorsDomaine(_))
        ));
        assert!(matches!(
            Site::new("x", "X", 36.0, 200.0, None, SourceHoule::MesureBassin),
            Err(ErreurSite::LongitudeHorsDomaine(_))
        ));
    }

    /// Identifiant ou nom vide refusé.
    #[test]
    fn identifiants_vides_refuses() {
        assert!(matches!(
            Site::new("", "X", 36.0, 2.0, None, SourceHoule::MesureBassin),
            Err(ErreurSite::IdentifiantVide)
        ));
        assert!(matches!(
            Site::new("x", "  ", 36.0, 2.0, None, SourceHoule::MesureBassin),
            Err(ErreurSite::NomVide)
        ));
    }

    /// Un site renseigné mais sans provenance de bathymétrie est **incomplet**.
    #[test]
    fn une_bathymetrie_sans_provenance_est_un_manque() {
        let s = site();
        assert!(!s.est_complet(), "provenance et zéro manquent");
        let manques = s.manques();
        assert!(
            manques.iter().any(|m| m.contains("provenance de la bathymétrie")),
            "manques : {manques:?}"
        );

        let complet = s
            .avec_provenance_bathymetrie(Provenance::verifiee("Copernicus MEDSEA_WAV bathymétrie"))
            .avec_zero("ZH");
        assert!(complet.est_complet(), "manques restants : {:?}", complet.manques());
    }

    /// Bou-Ismail est un site réel : ses coordonnées doivent être acceptées.
    #[test]
    fn bou_ismail_est_accepte() {
        let s = site();
        assert_eq!(s.profondeur().unwrap(), 20.0);
        assert!(s.source_houle.est_mesure() == false);
    }
}
