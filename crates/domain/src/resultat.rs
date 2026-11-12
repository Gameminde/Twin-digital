//! Le résultat d'un cas — **le type le plus important du domaine**.
//!
//! # La règle que ce type rend impossible à violer
//!
//! `docs/SPEC_DOMAINE.md` §2.6 : une réponse d'ingénierie ne peut pas être un
//! nombre nu. Elle porte **cinq choses** :
//!
//! | Élément | Pourquoi |
//! | --- | --- |
//! | `valeur` | la réponse |
//! | `plage` | un chiffre sans incertitude est une affirmation, pas un résultat |
//! | `provenance` | d'où vient la formule ou la donnée |
//! | `biais` | les biais connus du bassin |
//! | `manques` | ce qui empêcherait de répondre mieux |
//!
//! # Les trois façons de violer « aucun chiffre fabriqué », bloquées par le type
//!
//! 1. **Une valeur `[NV]` présentée comme un résultat.** [`Resultat::new`] refuse
//!    la provenance non vérifiée : il faut passer par [`Resultat::non_verifie`],
//!    qui l'expose explicitement.
//! 2. **Une incertitude absente.** `plage` n'est pas `Option` : impossible de
//!    l'oublier.
//! 3. **Une valeur infinie ou NaN.** Refusée à la construction.

use crate::biais::BiaisConnu;
use crate::provenance::{Niveau, Provenance};
use core::fmt;

/// Une plage d'incertitude, avec son niveau de confiance.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Plage {
    /// Borne basse.
    pub min: f64,
    /// Borne haute.
    pub max: f64,
    /// Niveau de confiance (p. ex. `0.90` pour 90 %).
    pub niveau: f64,
    /// D'où vient la borne **basse**.
    ///
    /// ⚠️ **Constat G-04 de l'audit du 12/11/2026.** Avant ce champ, l'écran et
    /// le rapport **déduisaient** l'origine d'une borne de sa POSITION relative
    /// à la valeur :
    ///
    /// ```text
    /// if (valeur - min).abs() < (valeur - max).abs() { max est le « cas de design » }
    /// ```
    ///
    /// C'était exact tant que la plage ne contenait que deux évaluations
    /// d'EurOtop (moyenne et design). **Faux depuis l'UQ** : la plage est
    /// l'enveloppe de quatre évaluations (`q_moyenne`, `q_design`,
    /// `q(hm0_bas)`, `q(hm0_haut)`), et la borne haute peut très bien être
    /// `q(hm0_bas)` — une évaluation **moyenne**.
    ///
    /// Le rapport imprimait alors « autre bord : X (cas de design) » sur un
    /// chiffre qui ne l'était pas.
    ///
    /// La position ne dit plus rien : seule l'origine le dit.
    pub origine_min: OrigineBorne,
    /// D'où vient la borne **haute**. Voir [`Plage::origine_min`].
    pub origine_max: OrigineBorne,
}

/// D'où vient une borne de [`Plage`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrigineBorne {
    /// Origin **inconnue**.
    ///
    /// ⚠️ **Constat V-04 de l'audit de vérification du 12/11/2026.**
    ///
    /// `Plage::new` posait `CasMoyen` / `CasDesign` **sans rien savoir**. Sa
    /// propre documentation disait que ce défaut est « faux dès qu'on ne sait
    /// pas » — et `calculer_stabilite` ne savait pas : il construisait sa borne
    /// basse en multipliant `Hs` par `c_s_design/C_S`, ce qui n'est **aucune**
    /// évaluation d'EurOtop ni de Van der Meer.
    ///
    /// Le rapport imprimait alors `autre bord : 5.9265 m (cas moyen)` sur un
    /// chiffre qui n'était ni moyen ni de design.
    ///
    /// Un type qui **avoue** son ignorance vaut mieux qu'un type qui devine.
    Inconnue,
    /// Évaluation au niveau de sûreté **moyen** (coefficients nominaux).
    CasMoyen,
    /// Évaluation au niveau de sûreté **de design** (+1σ sur `C_qm`).
    CasDesign,
    /// Évaluation à la borne **basse** de l'IC95 sur `Hm0`.
    DonneeBasse,
    /// Évaluation à la borne **haute** de l'IC95 sur `Hm0`.
    DonneeHaute,
}

impl OrigineBorne {
    /// Libellé à afficher, en français.
    #[must_use]
    pub fn libelle(self) -> &'static str {
        match self {
            Self::Inconnue => "origine non tracée",
            Self::CasMoyen => "cas moyen",
            Self::CasDesign => "cas de design",
            Self::DonneeBasse => "Hm0 bas de son IC95",
            Self::DonneeHaute => "Hm0 haut de son IC95",
        }
    }
}

impl Plage {
    /// Construit une plage **sans origine connue**.
    ///
    /// Les deux bornes sont marquées [`OrigineBorne::Inconnue`] : on ne prétend
    /// rien. C'est ce que doit faire tout constructeur qui ne reçoit pas
    /// l'origine des bornes.
    ///
    /// ⚠️ Avant le 12/11/2026 (constat V-04), ce constructeur posait
    /// `CasMoyen` / `CasDesign` **sans rien savoir** — exact tant que la plage
    /// venait d'EurOtop, faux partout ailleurs.
    ///
    /// # Erreurs
    ///
    /// `min > max`, borne non finie, niveau hors de `]0 ; 1[`.
    pub fn new(min: f64, max: f64, niveau: f64) -> Result<Self, ErreurDeResultat> {
        Self::avec_origines(min, max, niveau, OrigineBorne::Inconnue, OrigineBorne::Inconnue)
    }

    /// Construit une plage **avec l'origine de chaque borne**.
    ///
    /// C'est le constructeur à employer quand on sait d'où viennent les bornes —
    /// c'est-à-dire toujours, dans `calcul::calculer_depassement`.
    ///
    /// # Erreurs
    ///
    /// `min > max`, borne non finie, niveau hors de `]0 ; 1[`.
    pub fn avec_origines(
        min: f64,
        max: f64,
        niveau: f64,
        origine_min: OrigineBorne,
        origine_max: OrigineBorne,
    ) -> Result<Self, ErreurDeResultat> {
        if !(min.is_finite() && max.is_finite()) {
            return Err(ErreurDeResultat::NonFini);
        }
        if min > max {
            return Err(ErreurDeResultat::PlageInversee { min, max });
        }
        if !(niveau.is_finite() && niveau > 0.0 && niveau < 1.0) {
            return Err(ErreurDeResultat::NiveauInvalide(niveau));
        }
        Ok(Self {
            min,
            max,
            niveau,
            origine_min,
            origine_max,
        })
    }

    /// Plage nulle — une valeur exacte. À n'employer que pour une identité
    /// mathématique, jamais pour un modèle physique.
    ///
    /// # Erreurs
    ///
    /// Jamais, pour une valeur finie ; propage [`ErreurDeResultat`] sinon.
    pub fn exacte(valeur: f64) -> Result<Self, ErreurDeResultat> {
        Self::new(valeur, valeur, 0.5)
    }

    /// Amplitude de la plage.
    #[must_use]
    pub fn amplitude(&self) -> f64 {
        self.max - self.min
    }
}

impl fmt::Display for Plage {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "[{:.4} ; {:.4}] à {:.0} %",
            self.min,
            self.max,
            self.niveau * 100.0
        )
    }
}

/// Erreurs de construction d'un [`Resultat`].
///
/// Pas de `Copy` : la variante [`Self::ProvenanceNonVerifiee`] porte la source en
/// `String`, pour que le message d'erreur puisse la citer.
#[derive(Debug, Clone, PartialEq)]
pub enum ErreurDeResultat {
    /// La valeur est `NaN` ou infinie — ce n'est pas un résultat.
    NonFini,
    /// `min > max`.
    PlageInversee {
        /// Borne basse fournie.
        min: f64,
        /// Borne haute fournie.
        max: f64,
    },
    /// Le niveau de confiance est hors de `]0 ; 1[`.
    NiveauInvalide(f64),
    /// Tentative de construire un résultat avec une provenance non vérifiée.
    ProvenanceNonVerifiee {
        /// La source fournie.
        source: String,
    },
}

impl fmt::Display for ErreurDeResultat {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NonFini => f.write_str("une valeur non finie n'est pas un résultat"),
            Self::PlageInversee { min, max } => {
                write!(f, "plage inversée : min = {min} > max = {max}")
            }
            Self::NiveauInvalide(n) => {
                write!(f, "niveau de confiance {n} hors de ]0 ; 1[")
            }
            Self::ProvenanceNonVerifiee { source } => write!(
                f,
                "provenance [NV] ({source}) : une valeur non vérifiée ne peut pas être \
                 présentée comme un résultat. Utiliser Resultat::non_verifie() pour \
                 l'exposer explicitement comme telle."
            ),
        }
    }
}

impl std::error::Error for ErreurDeResultat {}

/// La réponse d'un cas d'étude.
#[derive(Debug, Clone, PartialEq)]
pub struct Resultat<'a> {
    /// La valeur.
    valeur: f64,
    /// Le symbole de l'unité.
    unite: &'a str,
    /// La plage d'incertitude — **jamais optionnelle**.
    plage: Plage,
    /// D'où vient le chiffre.
    provenance: Provenance<'a>,
    /// Les biais connus affichés avec le chiffre.
    biais: Vec<BiaisConnu>,
    /// Ce qui manque pour répondre mieux.
    manques: Vec<String>,
}

impl<'a> Resultat<'a> {
    /// Construit un résultat **vérifié**.
    ///
    /// # Erreurs
    ///
    /// - `valeur` non finie ;
    /// - `provenance` de niveau [`Niveau::NonVerifie`](lem_physics::Provenance::NonVerifie).
    pub fn new(
        valeur: f64,
        unite: &'a str,
        plage: Plage,
        provenance: Provenance<'a>,
    ) -> Result<Self, ErreurDeResultat> {
        if !valeur.is_finite() {
            return Err(ErreurDeResultat::NonFini);
        }
        if !provenance.est_presentable() {
            return Err(ErreurDeResultat::ProvenanceNonVerifiee {
                source: provenance.source.to_string(),
            });
        }
        Ok(Self {
            valeur,
            unite,
            plage,
            provenance,
            biais: Vec::new(),
            manques: Vec::new(),
        })
    }

    /// Construit un résultat **explicitement non vérifié**.
    ///
    /// L'interface qui affiche ce résultat doit le **distinguer visuellement** —
    /// c'est la règle `R-04` de `docs/PROJET.md`.
    ///
    /// # ⚠️ La provenance est FORCÉE à `[NV]` — constat D-01
    ///
    /// Une version précédente **recopiait la provenance reçue telle quelle**. Un
    /// appelant qui passait `Provenance::livre("EurOtop 2018 p.115-116")` — la
    /// formule, qui est bien `[L]` — obtenait un résultat marqué `[L]` alors
    /// qu'il venait d'appeler `non_verifie`. Le constructeur **ne faisait pas ce
    /// que son nom dit**, et `est_presentable()` répondait `true`.
    ///
    /// C'est pourquoi `Resultat::non_verifie` n'avait jamais eu d'appelant utile :
    /// l'utiliser ne marquait rien.
    ///
    /// Désormais le **niveau** est forcé à [`Niveau::NonVerifie`], tandis que la
    /// **source** est conservée : l'ingénieur doit lire *pourquoi* la formule
    /// serait valable ET *que* ses entrées ne le sont pas.
    pub fn non_verifie(
        valeur: f64,
        unite: &'a str,
        plage: Plage,
        mut provenance: Provenance<'a>,
    ) -> Result<Self, ErreurDeResultat> {
        provenance.niveau = Niveau::NonVerifie;
        if !valeur.is_finite() {
            return Err(ErreurDeResultat::NonFini);
        }
        Ok(Self {
            valeur,
            unite,
            plage,
            provenance,
            biais: Vec::new(),
            manques: Vec::new(),
        })
    }

    /// Ajoute les trois biais systématiques du bassin.
    ///
    /// À appeler sur **tout** résultat issu d'un modèle réduit : les omettre est
    /// un mensonge par omission (`docs/REFERENCE.md` Partie II).
    ///
    /// ⚠️ **Constat G-05 de l'audit du 12/11/2026.** Cette fonction posait
    /// `systematiques()`, qui mélangeait les biais du **bassin** et le biais de
    /// la **formule EurOtop**. Un résultat Van der Meer (stabilité) recevait
    /// donc « la plage ne couvre que les coefficients EurOtop » — faux deux
    /// fois : la stabilité n'utilise pas EurOtop, et sa plage n'a pas été
    /// mesurée.
    ///
    /// Elle ne pose plus que [`BiaisConnu::du_bassin`]. Le biais de la formule
    /// EurOtop se pose **explicitement**, dans `calculer_depassement`.
    #[must_use]
    pub fn avec_biais_bassin(mut self) -> Self {
        for b in BiaisConnu::du_bassin() {
            if !self.biais.contains(b) {
                self.biais.push(*b);
            }
        }
        self
    }

    /// Ajoute un biais spécifique (p. ex. [`BiaisConnu::SeuilsDommageVariables`]).
    #[must_use]
    pub fn avec_biais(mut self, biais: BiaisConnu) -> Self {
        if !self.biais.contains(&biais) {
            self.biais.push(biais);
        }
        self
    }

    /// Nomme ce qui manque pour répondre mieux.
    #[must_use]
    pub fn avec_manque(mut self, manque: impl Into<String>) -> Self {
        self.manques.push(manque.into());
        self
    }

    /// La valeur.
    #[must_use]
    pub fn valeur(&self) -> f64 {
        self.valeur
    }

    /// L'unité.
    #[must_use]
    pub fn unite(&self) -> &'a str {
        self.unite
    }

    /// La plage.
    #[must_use]
    pub fn plage(&self) -> Plage {
        self.plage
    }

    /// La provenance.
    #[must_use]
    pub fn provenance(&self) -> &Provenance<'a> {
        &self.provenance
    }

    /// Les biais connus.
    #[must_use]
    pub fn biais(&self) -> &[BiaisConnu] {
        &self.biais
    }

    /// Ce qui manque.
    #[must_use]
    pub fn manques(&self) -> &[String] {
        &self.manques
    }

    /// Ce résultat peut-il être présenté comme acquis ?
    #[must_use]
    pub fn est_presentable(&self) -> bool {
        self.provenance.est_presentable()
    }

    /// La valeur tombe-t-elle dans sa propre plage d'incertitude ?
    ///
    /// Un résultat dont la valeur sort de sa plage est **incohérent** : c'est un
    /// signe que la plage a été calculée sur autre chose que la valeur.
    #[must_use]
    pub fn incoherence_interne(&self) -> bool {
        self.valeur < self.plage.min || self.valeur > self.plage.max
    }
}

impl fmt::Display for Resultat<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "{:.4} {} {} ({})",
            self.valeur, self.unite, self.plage, self.provenance
        )?;
        if !self.biais.is_empty() {
            write!(f, " — {} biais connu(s)", self.biais.len())?;
        }
        if !self.manques.is_empty() {
            write!(f, " — {} manque(s)", self.manques.len())?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use lem_physics::Provenance as Niveau;

    fn plage() -> Plage {
        Plage::new(4.0, 6.0, 0.90).unwrap()
    }

    fn prov() -> Provenance<'static> {
        Provenance::livre("CIRIA C683 ch.5 p.564")
    }

    /// **R-04** : un résultat `[NV]` ne peut pas passer par `new`.
    #[test]
    fn une_provenance_non_verifiee_est_refusee_par_new() {
        // `Provenance::new` retourne maintenant un `Result` (plus de panique) :
        // une source vide vient d'un formulaire, pas d'un bug.
        let nv = Provenance::new(Niveau::NonVerifie, "supposé").unwrap();
        let e = Resultat::new(5.0, "m", plage(), nv).unwrap_err();
        // Le message doit orienter vers le bon constructeur.
        // On l'obtient AVANT de déplacer `e` dans le `match`.
        let msg = e.to_string();
        match e {
            ErreurDeResultat::ProvenanceNonVerifiee { source } => {
                assert_eq!(source, "supposé");
            }
            autre => panic!("erreur inattendue : {autre:?}"),
        }
        assert!(msg.contains("non_verifie"), "message : {msg}");
    }

    /// Un résultat `[NV]` reste constructible **explicitement**.
    #[test]
    fn un_resultat_non_verifie_reste_constructible_et_se_voit() {
        let nv = Provenance::new(Niveau::NonVerifie, "supposé").unwrap();
        let r = Resultat::non_verifie(5.0, "m", plage(), nv).unwrap();
        assert!(!r.est_presentable());
        assert!(r.to_string().contains("[NV]"));
    }

    /// Une valeur NaN ou infinie est refusée.
    #[test]
    fn une_valeur_non_finie_est_refusee() {
        assert_eq!(
            Resultat::new(f64::NAN, "m", plage(), prov()).unwrap_err(),
            ErreurDeResultat::NonFini
        );
        assert_eq!(
            Resultat::new(f64::INFINITY, "m", plage(), prov()).unwrap_err(),
            ErreurDeResultat::NonFini
        );
    }

    /// Plage inversée et niveau invalide refusés.
    #[test]
    fn plage_invalide_refusee() {
        assert!(matches!(
            Plage::new(6.0, 4.0, 0.9),
            Err(ErreurDeResultat::PlageInversee { .. })
        ));
        assert!(matches!(
            Plage::new(4.0, 6.0, 1.5),
            Err(ErreurDeResultat::NiveauInvalide(_))
        ));
        assert!(matches!(
            Plage::new(4.0, 6.0, 0.0),
            Err(ErreurDeResultat::NiveauInvalide(_))
        ));
    }

    /// `avec_biais_bassin` pose les trois biais, sans doublon.
    #[test]
    fn les_trois_biais_sont_poses_sans_doublon() {
        let r = Resultat::new(5.0, "m", plage(), prov())
            .unwrap()
            .avec_biais_bassin()
            .avec_biais_bassin();
        // 3 depuis le round 61 (constat G-05) : `avec_biais_bassin()` ne pose plus
        // que les biais du BASSIN. Celui de la formule EurOtop est posé
        // séparément par `calculer_depassement`, où il est vrai — le poser ici
        // le ferait atterrir sur un résultat Van der Meer.
        //
        // Appeler `avec_biais_bassin()` deux fois ne doit PAS dupliquer.
        assert_eq!(r.biais().len(), 3);
        // Et chaque biais doit être unique.
        let mut vus: Vec<crate::biais::BiaisConnu> = Vec::new();
        for b in r.biais() {
            assert!(!vus.contains(b), "le biais {b:?} est présent deux fois");
            vus.push(*b);
        }
    }

    /// Les manques s'accumulent.
    #[test]
    fn les_manques_s_accumulent() {
        let r = Resultat::new(5.0, "m", plage(), prov())
            .unwrap()
            .avec_manque("bathymétrie du site")
            .avec_manque("tirant d'eau mesuré");
        assert_eq!(r.manques().len(), 2);
    }

    /// L'incohérence interne est détectée.
    #[test]
    fn une_valeur_hors_de_sa_plage_est_incoherente() {
        let r = Resultat::new(10.0, "m", plage(), prov()).unwrap();
        assert!(r.incoherence_interne(), "10 n'est pas dans [4 ; 6]");

        let sain = Resultat::new(5.0, "m", plage(), prov()).unwrap();
        assert!(!sain.incoherence_interne());
    }
    /// **G-04 — l'origine d'une borne ne se déduit PAS de sa position.**
    ///
    /// ⚠️ Constat bloquant de l'audit du 12/11/2026. Avant `OrigineBorne`,
    /// l'écran et le rapport faisaient :
    ///
    /// ```text
    /// if (valeur - min).abs() < (valeur - max).abs() { « max est le cas de design » }
    /// ```
    ///
    /// Exact tant que la plage ne contenait que deux évaluations d'EurOtop.
    /// **Faux depuis l'UQ** : la plage est l'enveloppe de quatre évaluations.
    ///
    /// Mesuré sur un cas réel (`Hm0 = 1,0`, `IC95 [0,3 ; 3,0]`) :
    ///
    /// ```text
    /// plage    [0,026585 ; 0,393638]
    /// origines  bas = Hm0 bas de son IC95 · haut = Hm0 haut de son IC95
    /// ancienne  « cas de design »        <- MENSONGE
    /// nouvelle  « Hm0 haut de son IC95 » <- vrai
    /// ```
    #[test]
    fn g04_l_origine_ne_se_deduit_pas_de_la_position() {
        // Deux plages de MÊME position relative de la valeur, mais d'origines
        // différentes : la position ne peut pas les distinguer.
        let a = Plage::avec_origines(
            1.0,
            3.0,
            0.68,
            OrigineBorne::CasMoyen,
            OrigineBorne::CasDesign,
        )
        .unwrap();
        let b = Plage::avec_origines(
            1.0,
            3.0,
            0.68,
            OrigineBorne::DonneeBasse,
            OrigineBorne::DonneeHaute,
        )
        .unwrap();

        // Même min, même max, même valeur → la position est identique.
        assert_eq!(a.min, b.min);
        assert_eq!(a.max, b.max);

        // Et pourtant les origines diffèrent.
        assert_ne!(a.origine_max, b.origine_max);
        assert_eq!(a.origine_max.libelle(), "cas de design");
        assert_eq!(b.origine_max.libelle(), "Hm0 haut de son IC95");
    }

    /// Les quatre origines ont des libellés distincts et non vides.
    #[test]
    fn chaque_origine_a_un_libelle() {
        let origines = [
            OrigineBorne::CasMoyen,
            OrigineBorne::CasDesign,
            OrigineBorne::DonneeBasse,
            OrigineBorne::DonneeHaute,
        ];
        let mut vus = Vec::new();
        for o in origines {
            let l = o.libelle();
            assert!(!l.is_empty(), "libellé vide pour {o:?}");
            assert!(!vus.contains(&l), "libellé « {l} » en double");
            vus.push(l);
        }
    }

    /// `Plage::new` reste utilisable : les origines sont alors « cas moyen » /
    /// « cas de design » — le défaut historique, documenté comme tel.
    #[test]
    fn plage_new_a_des_origines_par_defaut() {
        let p = Plage::new(1.0, 2.0, 0.68).unwrap();
        // ⚠️ V-04 : `Plage::new` ne SAIT pas d'où viennent les bornes, il l'avoue.
        // Avant le 12/11/2026 il posait `CasMoyen` / `CasDesign` sans rien savoir.
        assert_eq!(p.origine_min, OrigineBorne::Inconnue);
        assert_eq!(p.origine_max, OrigineBorne::Inconnue);
        assert_eq!(p.origine_min.libelle(), "origine non tracée");
    }
}
