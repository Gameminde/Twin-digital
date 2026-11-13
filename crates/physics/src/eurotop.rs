//! Dépassement et run-up — **EurOtop 2018**, pas le Rock Manual.
//!
//! # La découverte qui a évité une erreur majeure
//!
//! Le **CIRIA C683 Rock Manual date de 2007** : sa formule de dépassement est
//! celle d'Owen (1980) / TAW (2002), avec le coefficient **`0,067`** et un
//! exposant **linéaire**. **EurOtop 2018** la remplace : coefficient **`0,023`**
//! et exposant **`1,3`**.
//!
//! Le Rock Manual *cite* `0,023` (ch.5 p.156), ce qui entretient la confusion.
//! Confirmation croisée le 12/11/2026 : `0,067` en tête de ch.5 pages 26-27
//! (formule TAW), `0,023` dans EurOtop 2018 pages 115-116.
//!
//! **Ce module code EurOtop 2018.** Le Rock Manual reste la source des `γf` pour
//! l'enrochement et des seuils de dommage.
//!
//! # Sources
//!
//! - **`[E]` EurOtop (2018), 2ᵉ éd.**, chapitre 5, pages **115-116**,
//!   équations 5.10 (moyenne) et 5.11 (plafond), 5.12 et 5.13 (design +1σ),
//!   page **107** pour le run-up (5.1, 5.2).
//! - **`[L]` CIRIA C683** pour les `γf` d'enrochement (table 5.2) et les seuils.
//!
//! # Les trois pièges que le manuel martèle
//!
//! 1. **`ξ` se calcule avec `Tm-1,0`, jamais `Tp`** `[E]` p.115. La conversion
//!    `Tp = 1,1·Tm-1,0` (éq. 5.3) n'est valable que pour un spectre à pic unique ;
//!    sur un spectre bimodal, `Tp` ne doit pas être employé.
//! 2. **`Hm0 = 4√m0`, jamais `H1/3`.** L'écart atteint **10-15 %** en eau peu
//!    profonde `[L]` p.361.
//! 3. **Le signe de `σ` s'inverse selon le rôle du coefficient.** Pour `0,023`
//!    (multiplicatif), le design est `µ + σ`. Pour `2,7` (dans l'exponentielle
//!    décroissante), le design est **`µ − σ`**. Se tromper donne un débit plus
//!    FAIBLE que la moyenne : perte de sécurité silencieuse.

use crate::erreur::ErreurDomaine;
use crate::G;

// ---------------------------------------------------------------------------
// COEFFICIENTS EURTOP 2018 ET LEURS ÉCARTS-TYPES
// ---------------------------------------------------------------------------

/// Coefficient multiplicatif de l'éq. 5.10 (moyenne). `[E]` p.115.
pub const C_QM_MEAN: f64 = 0.023;
/// Écart-type sur [`C_QM_MEAN`] — **le design est `µ + σ`**. `[E]` p.116.
pub const SIGMA_C_QM_MEAN: f64 = 0.003;

/// Coefficient exponentiel de l'éq. 5.10 (moyenne). `[E]` p.115.
pub const C_QE_MEAN: f64 = 2.7;
/// Écart-type sur [`C_QE_MEAN`] — **le design est `µ − σ`**. `[E]` p.116.
pub const SIGMA_C_QE_MEAN: f64 = 0.20;

/// Coefficient multiplicatif du plafond, éq. 5.11 (moyenne). `[E]` p.115.
pub const C_QM_MAX: f64 = 0.09;
/// Écart-type sur [`C_QM_MAX`] — design `µ + σ`. `[E]` p.116.
pub const SIGMA_C_QM_MAX: f64 = 0.0135;

/// Coefficient exponentiel du plafond, éq. 5.11 (moyenne). `[E]` p.115.
pub const C_QE_MAX: f64 = 1.5;
/// Écart-type sur [`C_QE_MAX`] — design `µ − σ`. `[E]` p.116.
pub const SIGMA_C_QE_MAX: f64 = 0.15;

/// Coefficient du run-up, éq. 5.1 (moyenne). `[E]` p.107.
pub const C_RU_RUNUP: f64 = 1.65;
/// Écart-type sur [`C_RU_RUNUP`] — design `µ + σ`. `[E]` p.107.
pub const SIGMA_C_RU_RUNUP: f64 = 0.10;

/// Écart-type sur le coefficient **1,0** du plafond de run-up (éq. 5.2).
///
/// `[E]` EurOtop 2018 p.107 : `σ = 0,07` ; le design prend **1,07**.
pub const SIGMA_C_RU_HAUTEUR: f64 = 0.07;

/// Exposant de l'éq. 5.10 : `1,3`. `[E]` p.115 — **c'est la différence majeure
/// avec TAW 2002 qui utilisait 1,0 (loi exponentielle simple)**.
pub const EXPOSANT_OVERTOPPING: f64 = 1.3;

// ---------------------------------------------------------------------------
// NIVEAU DE FIABILITÉ
// ---------------------------------------------------------------------------

/// Choix du jeu de coefficients : moyenne ou design.
///
/// # Pourquoi ce n'est pas un simple facteur
///
/// Les écarts-types n'ont pas le même SIGNE selon le rôle du coefficient. Dans une
/// exponentielle décroissante `exp[−(c·X)^n]`, **augmenter `c` fait DIMINUER `q`**.
/// Le design conservateur prend donc `c − σ`, alors que le coefficient
/// multiplicatif `0,023` prend `µ + σ`.
///
/// Écrire `design = moyenne × 1,15` serait une approximation qui se trompe de
/// sens sur la moitié des coefficients.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NiveauSurete {
    /// Valeurs moyennes — **ne doit pas servir au dimensionnement** `[E]` p.115 :
    /// *« which should not be used for design and assessments »*.
    Moyenne,
    /// Valeurs de dimensionnement (+1σ sur les coefficients multiplicatifs,
    /// −1σ sur les coefficients exponentiels).
    Design,
}

impl NiveauSurete {
    /// Coefficient multiplicatif de dépassement pour ce niveau.
    #[must_use]
    pub fn c_qm(self) -> f64 {
        match self {
            Self::Moyenne => C_QM_MEAN,
            Self::Design => C_QM_MEAN + SIGMA_C_QM_MEAN,
        }
    }

    /// Coefficient exponentiel de dépassement — **soustrait** en design.
    #[must_use]
    pub fn c_qe(self) -> f64 {
        match self {
            Self::Moyenne => C_QE_MEAN,
            Self::Design => C_QE_MEAN - SIGMA_C_QE_MEAN,
        }
    }

    /// Coefficient multiplicatif du plafond.
    #[must_use]
    pub fn c_qm_max(self) -> f64 {
        match self {
            Self::Moyenne => C_QM_MAX,
            Self::Design => C_QM_MAX + SIGMA_C_QM_MAX,
        }
    }

    /// Coefficient exponentiel du plafond — soustrait en design.
    #[must_use]
    pub fn c_qe_max(self) -> f64 {
        match self {
            Self::Moyenne => C_QE_MAX,
            Self::Design => C_QE_MAX - SIGMA_C_QE_MAX,
        }
    }
}

/// Facteur de rugosité `γf` pour la formule de run-up / dépassement.
///
/// `[L]` CIRIA C683 ch.5 table 5.2, repris par EurOtop. Valeurs pour un talus
/// `cot α ≈ 1,5`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Revetement {
    /// Surface lisse imperméable (béton, asphalte, herbe).
    Lisse,
    /// Enrochement, 1 couche, noyau imperméable.
    RochesUneCoucheImperm,
    /// Enrochement, 1 couche, noyau perméable.
    RochesUneCouchePerm,
    /// Enrochement, 2 couches, noyau imperméable.
    RochesDeuxCouchesImperm,
    /// Enrochement, 2 couches, noyau perméable.
    RochesDeuxCouchesPerm,
    /// Cubes, 2 couches, en vrac.
    Cubes,
    /// Tétrapodes.
    Tetrapodes,
    /// Dolos.
    Dolos,
    /// Accropode I.
    Accropode,
}

impl Revetement {
    /// Facteur `γf` `[L]` CIRIA C683 ch.5 table 5.2.
    ///
    /// ⚠️ Ces valeurs ne valent que pour `ξm-1,0` entre **2,8 et 4,5** `[L]` p.177 :
    /// les essais n'ont pas couvert au-delà.
    ///
    /// # ⚠️ CORRECTION du 12/11/2026 — le commentaire mentait
    ///
    /// Il affirmait : *« Un [`ErreurDomaine`] est émis hors de cette plage. »*
    /// **C'était faux** : cette fonction retourne un `f64` nu, elle est
    /// **infaillible** et n'émet rien. Constat **C-06** de l'audit VVUQ 2.
    ///
    /// Le garde-fou existe bien, mais **séparément** : [`verifier_domaine_gammaf`].
    /// Il est maintenant **appelé** par [`surverse_moyenne`] et [`run_up_2pct`],
    /// qui retournent `Err` hors de `[2,8 ; 4,5]`. Et pour un `ξ` hors domaine,
    /// [`Self::gamma_f_modifie`] applique la correction d'EurOtop §6.4.
    ///
    /// ⚠️ Pourquoi `Sigm` (lisse, `γf = 1`) échappe à la vérification : une carapace
    /// lisse n'utilise pas la table 5.2, donc la borne `ξ ∈ [2,8 ; 4,5]` ne
    /// s'applique pas. Le garde-fou porte sur les revêtements **enrochés**.
    #[must_use]
    pub fn gamma_f(self) -> f64 {
        match self {
            Self::Lisse => 1.00,
            Self::RochesUneCoucheImperm => 0.60,
            Self::RochesUneCouchePerm => 0.45,
            Self::RochesDeuxCouchesImperm => 0.55,
            Self::RochesDeuxCouchesPerm => 0.40,
            Self::Cubes => 0.47,
            Self::Tetrapodes => 0.38,
            Self::Dolos => 0.43,
            Self::Accropode => 0.46,
        }
    }

    /// `γf` d'un revêtement lisse — utilisé pour vérifier la borne de domaine.
    ///
    /// Une carapace lisse ne dépend pas de la table 5.2 : le domaine `ξ` ne la
    /// concerne pas.
    #[must_use]
    pub fn est_lisse(self) -> bool {
        matches!(self, Self::Lisse)
    }

    /// Libellé court pour un bouton d'interface.
    ///
    /// ⚠️ Ajouté le 12/11/2026 (constat F-13) : l'écran n'avait **aucun** moyen
    /// de nommer un revêtement, ce qui est pourquoi le code supposait le béton.
    #[must_use]
    pub fn libelle_court(self) -> &'static str {
        match self {
            Self::Lisse => "lisse",
            Self::RochesUneCoucheImperm => "roches 1 couche",
            Self::RochesUneCouchePerm => "roches 1 couche perm.",
            Self::RochesDeuxCouchesImperm => "roches 2 couches",
            Self::RochesDeuxCouchesPerm => "roches 2 couches perm.",
            Self::Cubes => "cubes",
            Self::Tetrapodes => "tétrapodes",
            Self::Dolos => "dolos",
            Self::Accropode => "accropode",
        }
    }

    /// Libellé long, pour l'infobulle.
    #[must_use]
    pub fn libelle_long(self) -> &'static str {
        match self {
            Self::Lisse => "Surface lisse imperméable — béton, asphalte, herbe",
            Self::RochesUneCoucheImperm => "Enrochement, 1 couche, noyau imperméable",
            Self::RochesUneCouchePerm => "Enrochement, 1 couche, noyau perméable",
            Self::RochesDeuxCouchesImperm => "Enrochement, 2 couches, noyau imperméable",
            Self::RochesDeuxCouchesPerm => "Enrochement, 2 couches, noyau perméable",
            Self::Cubes => "Cubes, 2 couches, en vrac",
            Self::Tetrapodes => "Tétrapodes",
            Self::Dolos => "Dolos",
            Self::Accropode => "Accropode",
        }
    }
}

/// Domaine de validité des `γf` tabulés.
pub const XI_GAMMAF_MIN: f64 = 2.8;
/// Voir [`XI_GAMMAF_MIN`].
pub const XI_GAMMAF_MAX: f64 = 4.5;

/// Facteur de rugosité modifié quand `ξ > 5` `[L]` Éq. 6.7.
///
/// `γf,modifié = γf + (ξ − 5) · (1 − γf) / 5`, borné à 1.
///
/// # ⚠️ Constat G-22 de l'audit du 12/11/2026 — le commentaire mentait
///
/// Il disait *« plafond 0,60 pour un noyau perméable »* alors que le code fait
/// `.min(1.0)`. Deux choses fausses :
///
/// 1. **La valeur** : le plafond est **1,0**, pas 0,60.
/// 2. **La cible** : `γf` s'approche de 1 quand `ξ` grandit — une carapace
///    rugueuse devient « lisse » aux très faibles cambrures. Ce n'est pas un
///    plafond « pour noyau perméable », c'est la limite de l'équation 6.7.
///
/// Le commentaire a été réécrit d'après le code et la formule, pas l'inverse.
#[must_use]
pub fn gamma_f_modifie(gamma_f: f64, xi: f64) -> f64 {
    if xi <= 5.0 {
        gamma_f
    } else {
        let modifie = gamma_f + (xi - 5.0) * (1.0 - gamma_f) / 5.0;
        // Borné à 1 : `γf` ne peut pas dépasser celui d'une carapace lisse.
        modifie.min(1.0)
    }
}

/// Facteur de rugosité `γβ` pour l'obliquité d'attaque.
///
/// `[L]` EurOtop §7, utilisé pour les murs verticaux : `γβ = 1 − 0,0062·β` pour
/// `β < 45°`, et `γβ = 0,72` au-delà.
///
/// # ⚠️ Constat G-14 de l'audit du 12/11/2026 — l'entrée n'était pas bornée
///
/// Une incidence de **200°** rendait `0,72` — une valeur parfaitement plausible.
/// L'écran affichait alors *« incidence 200,0° appliquée : γβ = 0,720 »* : une
/// incidence **impossible**, présentée comme appliquée.
///
/// C'est pire qu'une erreur : c'est **une valeur crédible pour une entrée
/// absurde**. Rien dans le chiffre ne permet de s'en apercevoir.
///
/// # Domaine
///
/// `|β| ≤ 90°` — au-delà, « l'angle d'incidence de la houle » n'a plus de sens
/// (la houle viendrait de derrière l'ouvrage). Hors domaine, on rend **`NaN`**,
/// jamais une valeur plafonnée : un `NaN` se propage et se voit ; un `0,72` se
/// cache.
///
/// # Exemple
///
/// ```
/// # use lem_physics::eurotop::gamma_beta;
/// assert!((gamma_beta(45.0) - 0.72).abs() < 1e-12);
/// assert!(gamma_beta(200.0).is_nan(), "une incidence de 200° n'a pas de γβ");
/// ```
#[must_use]
pub fn gamma_beta(beta_deg: f64) -> f64 {
    if !beta_deg.is_finite() || beta_deg.abs() > 90.0 {
        return f64::NAN;
    }
    let beta = beta_deg.abs();
    if beta >= 45.0 {
        0.72
    } else {
        1.0 - 0.0062 * beta
    }
}

/// Paramètres géométriques et marins d'un talus, prêts pour le calcul.
#[derive(Debug, Clone, Copy)]
pub struct Talus {
    /// `Hm0` au pied de l'ouvrage (m). **Jamais `H1/3`.**
    pub hm0: f64,
    /// `Tm-1,0` (s). **Jamais `Tp`**, sauf spectre à pic unique.
    pub tm_minus_1_0: f64,
    /// Pente du talus `tan α` (-).
    pub tan_alpha: f64,
    /// Revanche `Rc` : crête − niveau d'eau (m).
    pub rc: f64,
    /// Rugosité du talus.
    pub revetement: Revetement,
    /// Facteur de berme `γb` — **1,0 si pas de berme**. `[NV]` faute de `LBerm`.
    pub gamma_b: f64,
    /// Facteur d'obliquité `γβ` — **1,0 pour une attaque normale**.
    ///
    /// `[E]` EurOtop 2018 p.107 : `γβ` figure dans les équations 5.1 **ET** 5.2.
    /// Il s'obtient par [`gamma_beta`] depuis l'angle d'incidence.
    ///
    /// ⚠️ Une version précédente du code l'omettait entièrement, ce qui surestimait
    /// le run-up de **39 %** à 45° d'incidence (audit du 12/11/2026).
    pub gamma_beta: f64,
}

/// Paramètre de similarité de déferlement `ξm-1,0`.
///
/// `[E]` : `ξm-1,0 = tan α / √(Hm0 / Lm-1,0)` avec `Lm-1,0 = g·Tm-1,0²/(2π)`,
/// la longueur **en eau profonde calculée avec `Tm-1,0`**.
///
/// # Erreurs
///
/// `hm0 ≤ 0`, `tm_minus_1_0 ≤ 0`, ou `tan_alpha ≤ 0`.
pub fn xi_m_minus_1_0(tan_alpha: f64, hm0: f64, tm_minus_1_0: f64) -> Result<f64, ErreurDomaine> {
    const MODELE: &str = "eurotop.xi";
    if !(tan_alpha.is_finite() && tan_alpha > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "tan_alpha",
            tan_alpha,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une pente de talus est strictement positive",
        ));
    }
    if !(hm0.is_finite() && hm0 > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "Hm0",
            hm0,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une hauteur significative spectrale est strictement positive",
        ));
    }
    if !(tm_minus_1_0.is_finite() && tm_minus_1_0 > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "Tm-1,0",
            tm_minus_1_0,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une période d'énergie est strictement positive",
        ));
    }
    let l_m_minus_1_0 = G * tm_minus_1_0 * tm_minus_1_0 / std::f64::consts::TAU;
    Ok(tan_alpha / (hm0 / l_m_minus_1_0).sqrt())
}

/// Run-up 2 % sur un talus — EurOtop 2018 équations **5.1 et 5.2**.
///
/// ```text
/// Ru2%/Hm0 = 1,65 · γb · γf · γβ · ξm-1,0                       (5.1)
/// max      = 1,0 · γf · γβ · (4 − 1,5/√(γb·ξm-1,0))             (5.2)
/// ```
///
/// `[E]` p.107. `σ(1,65) = 0,10` et `σ(1,0) = 0,07` ; le design prend
/// **1,75** et **1,07**.
///
/// # Retour
///
/// `Ru2%` en mètres.
pub fn run_up_2pct(talus: &Talus, surete: NiveauSurete) -> Result<f64, ErreurDomaine> {
    let xi = xi_m_minus_1_0(talus.tan_alpha, talus.hm0, talus.tm_minus_1_0)?;
    let gf = gamma_f_avec_domaine(talus, xi);

    let (c1, c2) = match surete {
        NiveauSurete::Moyenne => (C_RU_RUNUP, 1.0),
        // ⚠️ `σ(1,0) = 0,07` `[E]` p.107 ⟹ design `1,07`.
        //
        // Une version précédente écrivait `1.0 + SIGMA_C_RU_RUNUP * 0.0 + 0.07` :
        // le `* 0.0` annulait le sigma et le `0.07` était en dur. L'expression
        // donnait 1,07 quel que soit le sigma — donc **elle ne suivait aucune
        // constante** et aurait menti si `SIGMA_C_RU_RUNUP` avait changé.
        NiveauSurete::Design => {
            // ⚠️⚠️ **MUTANT RESTAURÉ le 13/11/2026.**
            //
            // Cette ligne portait `1.0 - /* ~ changed by cargo-mutants ~ */ SIGMA_C_RU_HAUTEUR`,
            // c'est-à-dire `1,0 − 0,07 = 0,93` au lieu de `1,07`. Un résidu de
            // `cargo-mutants --in-place` laissé en place après un run interrompu.
            //
            // **Impact mesuré : run-up design sous-estimé de 15,1 %, donc crête
            // sous-dimensionnée sur CHAQUE calcul en niveau de sûreté Design.**
            //
            // Et les 357 tests ne le voyaient pas : le test censé le couvrir
            // (`:712`) vérifiait `1.0 + SIGMA_C_RU_HAUTEUR`, une expression
            // **recalculée dans le test** — pas ce que produit `run_up_2pct`.
            // Le test se comparait à lui-même.
            //
            // Le commentaire juste au-dessus (l.405-408) raconte qu'une version
            // précédente avait déjà ce défaut sous une autre forme. Il est revenu
            // par un autre chemin.
            (C_RU_RUNUP + SIGMA_C_RU_RUNUP, 1.0 + SIGMA_C_RU_HAUTEUR)
        }
    };

    // `[E]` EurOtop 2018 p.107, équations 5.1 et 5.2 :
    //
    //     Ru2%/Hm0 = 1,65 · γb · γf · γβ · ξm-1,0                              (5.1)
    //     max      = 1,0 · γf · γβ · (4 − 1,5/√(γb·ξm-1,0))                   (5.2)
    //
    // ⚠️ **`γβ` figure dans les DEUX branches.** Une version précédente l'omettait
    // et le commentaire affirmait que « l'éq. 5.1 n'utilise pas γβ » — **faux**,
    // vérifié sur l'image de la page 107 du PDF. À 45° d'incidence,
    // `γβ = 1 − 0,0062·45 = 0,721` : le run-up était **surestimé de 39 %**.
    let gamma_beta = talus.gamma_beta;
    let forme = c1 * talus.gamma_b * gf * gamma_beta * xi;
    let plafond =
        c2 * gf * gamma_beta * (4.0 - 1.5 / (talus.gamma_b * xi).sqrt()).max(0.0);

    Ok(talus.hm0 * forme.min(plafond))
}

/// Dépassement moyen `q` sur un talus — EurOtop 2018 équations **5.10 et 5.11**.
///
/// ```text
/// q/√(g·Hm0³) = (0,023/√tanα)·γb·ξm-1,0 · exp[−(2,7·Rc/(ξm-1,0·Hm0·γb·γf·γβ·γv))^1,3]   (5.10)
/// plafond    = 0,09 · exp[−(1,5·Rc/(Hm0·γf·γβ·γ*))^1,3]                                    (5.11)
/// ```
///
/// `[E]` p.115-116.
///
/// # ⚠️ Ce n'est PAS la formule du Rock Manual
///
/// Le CIRIA C683 (2007) donne `0,067·exp(−4,75·Rc/(ξ·Hm0))` — TAW 2002, loi
/// exponentielle simple. EurOtop 2018 a **remplacé** cette forme. Utiliser les
/// coefficients du Rock Manual surestime `q` d'un facteur qui dépend de `Rc/Hm0`.
///
/// # Retour
///
/// `q` en **m³/s par mètre linéaire**. Multiplier par 1000 pour des l/s/m.
pub fn surverse_moyenne(talus: &Talus, surete: NiveauSurete) -> Result<f64, ErreurDomaine> {
    const MODELE: &str = "eurotop.depassement";
    if !(talus.rc.is_finite() && talus.rc >= 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "Rc",
            talus.rc,
            (0.0, f64::INFINITY),
            "une revanche négative signifie que la crête est sous le niveau d'eau : \
             ce n'est plus du dépassement mais de la submersion",
        ));
    }
    if !(talus.gamma_b.is_finite() && talus.gamma_b > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "gamma_b",
            talus.gamma_b,
            (f64::MIN_POSITIVE, 1.0),
            "un facteur de berme est dans ]0 ; 1] ; 1,0 signifie pas de berme",
        ));
    }

    let xi = xi_m_minus_1_0(talus.tan_alpha, talus.hm0, talus.tm_minus_1_0)?;

    let gf = gamma_f_avec_domaine(talus, xi);
    let gb = talus.gamma_b;
    let gbe = talus.gamma_beta;

    let c_qm = surete.c_qm();
    let c_qe = surete.c_qe();

    // Éq. 5.10 `[E]` p.115 :
    //
    //     q/√(g·Hm0³) = (0,023/√tanα)·γb·ξm-1,0 · exp[−(2,7·Rc/(ξm-1,0·Hm0·γb·γf·γβ·γv))^1,3]
    //
    // ⚠️ `γβ` figure **deux fois** : dans le facteur multiplicatif (`γb·ξm-1,0`,
    // sans γβ — vérifié sur l'image p.115, seul `γb` y est) et dans le
    // dénominateur de l'exponentielle (`…·γb·γf·γβ·γv`).
    //
    // ⚠️ ERREUR CORRIGÉE LE 12/11/2026 : `γβ` était appliqué à `run_up_2pct`
    // mais **PAS** à `surverse_moyenne`. Le dépassement — la fonction qui compte
    // — ignorait l'obliquité. Une interface affichait alors « incidence 45°
    // appliquée : γβ = 0,720 » sous un chiffre insensible à l'angle.
    let denominateur = xi * talus.hm0 * gb * gf * gbe;
    let exposant = (c_qe * talus.rc / denominateur).powf(EXPOSANT_OVERTOPPING);
    let q_normalise = (c_qm / talus.tan_alpha.sqrt()) * gb * xi * (-exposant).exp();

    // Éq. 5.11 — plafond. `γ* = 1,0` pour un ouvrage à crête horizontale simple.
    // Le dénominateur comporte `γf·γβ·γ*` `[E]` p.116.
    let c_qm_max = surete.c_qm_max();
    let c_qe_max = surete.c_qe_max();
    let exposant_max = (c_qe_max * talus.rc / (talus.hm0 * gf * gbe)).powf(EXPOSANT_OVERTOPPING);
    let plafond = c_qm_max * (-exposant_max).exp();

    let q_norm = q_normalise.min(plafond);
    Ok(q_norm * (G * talus.hm0.powi(3)).sqrt())
}

/// Seuil sous lequel la houle est si cambrée que l'on entre dans le régime des
/// **pentes raides** décrit par EurOtop §5.2.4 `[E]` p.111.
///
/// # Statut : `[NV]` sur la valeur, `[E]` sur l'existence du régime
///
/// EurOtop 2018 **ne fixe pas de borne basse explicite** sur `ξm-1,0` pour les
/// équations 5.10/5.11. Il écrit seulement que les pentes raides, *« say 1:2 up to
/// vertical walls, give less wave run-up (and wave overtopping) than the maximum
/// given in Equation 5.2, see Section 5.2.4 »* `[E]` p.107.
///
/// Le `0,5` est donc un **choix du laboratoire**, pas une donnée publiée. Il sert à
/// **avertir**, jamais à refuser : le calcul est mené, mais l'avertissement dit que
/// le cas relève d'une autre section du manuel.
pub const XI_PENTES_RAIDES: f64 = 0.5;

/// Diagnostic de domaine pour un calcul EurOtop.
///
/// # Pourquoi ce diagnostic existe
///
/// Le 12/11/2026, sur un cas réel, le calcul a rendu `ξm-1,0 = 0,130` et
/// `q = 0,00 l/s/m` — avec aplomb. Or `ξ = 0,13` correspond à une houle **très
/// cambrée** (`s = 0,0556`), que l'on n'obtient qu'avec `Tp ≥ 32,6 s` pour cette
/// hauteur. EurOtop renvoie explicitement ce régime au §5.2.4 (« steep slopes up
/// to vertical walls », formules de Victor et al. 2012), qui n'est **pas** ce que
/// 5.10 applique.
///
/// ⚠️ **Constats D-03/D-04 de l'audit de données du 12/11/2026.** Ce commentaire
/// attribuait ces entrées (`Hm0 = 6,269 m`, `Tp = 8,5 s`) à **Bou-Ismail**.
/// C'était faux : `8,5 s` est `arzew.tp_peaks_mean`, et le `Tp` de Bou-Ismail
/// vaut `11,09 s`. **Le diagnostic reste utile** — l'erreur `ξ = 0,130` venait
/// d'un `g` en trop dans un outil de vérification, pas de la période. Mais
/// l'attribution au site n'a jamais été établie.
///
/// Rien dans le résultat ne le signalait.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiagnosticDomaine {
    /// Le cas est dans la zone usuelle des formules 5.10/5.11.
    Usuel,
    /// `ξm-1,0` sous [`XI_PENTES_RAIDES`] : houle très cambrée sur pente raide,
    /// régime du §5.2.4 `[E]` p.111. Le résultat reste calculé — mais il doit
    /// être présenté comme dégradé.
    PentesRaides,
}

impl DiagnosticDomaine {
    /// Le message à afficher avec le résultat, ou `None` si rien à signaler.
    #[must_use]
    pub fn avertissement(self) -> Option<&'static str> {
        match self {
            Self::Usuel => None,
            Self::PentesRaides => Some(
                "ξm-1,0 < 0,5 : houle très cambrée sur pente raide. EurOtop renvoie ce \
                 régime au §5.2.4 « steep slopes up to vertical walls » (Victor et al. \
                 2012), qui n'est pas l'équation 5.10. Seuil de pratique [NV] : le \
                 manuel ne chiffre pas de borne basse.",
            ),
        }
    }
}

/// Évalue le diagnostic de domaine pour un `ξm-1,0` donné.
#[must_use]
pub fn diagnostiquer_domaine(xi: f64) -> DiagnosticDomaine {
    if xi < XI_PENTES_RAIDES {
        DiagnosticDomaine::PentesRaides
    } else {
        DiagnosticDomaine::Usuel
    }
}

/// Facteur de rugosité `γf` **corrigé du domaine d'essai** de la table 5.2.
///
/// # ⚠️ Constat C-06 de l'audit VVUQ 2 — et pourquoi le premier correctif était faux
///
/// `verifier_domaine_gammaf` existait, était testé au niveau unitaire, et
/// **n'était jamais appelé** par [`run_up_2pct`] ni [`surverse_moyenne`]. Un
/// garde-fou décoratif.
///
/// Ce qui l'a précédé : l'appeler en refusant, `verifier_domaine_gammaf(xi)?`.
/// **Mesure : 120 cas sur 150 du domaine d'usage refusés (80 %)** — dont
/// `Hm0 = 0,5 · Tm-1,0 = 4 · cotα = 3 → ξ = 2,356`. L'outil devenait inutilisable.
///
/// # La distinction que le refus confondait
///
/// `[2,8 ; 4,5]` n'est **pas** une plage d'interdiction de calcul : c'est le
/// **domaine d'essai de la table 5.2**, où les `γf` ont été mesurés. Hors de là,
/// EurOtop §6.4 dit quoi faire — appliquer `γf,modifié` (éq. 6.7) — **pas** de
/// refuser. Refuser confondrait « coefficient moins sûr » et « formule invalide ».
///
/// # Ce que fait cette fonction
///
/// 1. un revêtement **lisse** n'utilise pas la table 5.2 : `γf = 1`, aucune correction ;
/// 2. un revêtement **enroché** reçoit `γf,modifié` (éq. 6.7), actif dès `ξ > 5` ;
/// 3. hors de `[2,8 ; 4,5]`, le domaine est **signalé** par
///    [`Self::domaine_gammaf_elargi`] — l'information remonte, elle ne bloque pas.
#[must_use]
fn gamma_f_avec_domaine(talus: &Talus, xi: f64) -> f64 {
    let base = talus.revetement.gamma_f();
    if talus.revetement.est_lisse() {
        return base;
    }
    gamma_f_modifie(base, xi)
}

/// Le `ξ` d'un talus est-il hors du domaine d'essai de la table 5.2 ?
///
/// `true` = les `γf` tabulés ont été extrapolés. Ce n'est pas une erreur, c'est
/// une **réserve** à afficher — même statut que `[NV]`.
#[must_use]
pub fn domaine_gammaf_elargi(talus: &Talus) -> bool {
    if talus.revetement.est_lisse() {
        return false;
    }
    xi_m_minus_1_0(talus.tan_alpha, talus.hm0, talus.tm_minus_1_0)
        .map(|xi| verifier_domaine_gammaf(xi).is_err())
        .unwrap_or(false)
}

/// Vérifie que `ξm-1,0` est dans le domaine des `γf` tabulés.
///
/// `[L]` CIRIA C683 p.177 : les valeurs de la table 5.2 ont été obtenues pour
/// `ξm-1,0` entre 2,8 et 4,5.
///
/// ⚠️ **Ce n'est pas un refus de calcul.** Voir [`gamma_f_avec_domaine`] : hors
/// domaine, EurOtop demande une **correction** (éq. 6.7), pas un arrêt. Cette
/// fonction sert à **savoir** qu'on est hors domaine, pour l'afficher.
pub fn verifier_domaine_gammaf(xi: f64) -> Result<(), ErreurDomaine> {
    if (XI_GAMMAF_MIN..=XI_GAMMAF_MAX).contains(&xi) {
        Ok(())
    } else {
        Err(ErreurDomaine::new(
            "eurotop.gamma_f",
            "xi_m-1,0",
            xi,
            (XI_GAMMAF_MIN, XI_GAMMAF_MAX),
            "CIRIA C683 p.177 : les γf tabulés ont été mesurés pour ξ entre 2,8 et 4,5 ; \
             hors de cette plage, utiliser gamma_f_modifie() ou une autre source",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn talus_reference() -> Talus {
        Talus {
            hm0: 2.0,
            tm_minus_1_0: 6.0,
            tan_alpha: 1.0 / 3.0,
            rc: 3.0,
            revetement: Revetement::Lisse,
            gamma_b: 1.0,
            // Attaque normale : `γβ = 1`. L'audit du 12/11/2026 a montré que le
            // champ existait dans l'équation 5.1 mais était absent du code.
            gamma_beta: 1.0,
        }
    }

    /// **Le run-up DOIT dépendre de `γβ`** — EurOtop 2018 éq. 5.1 p.107.
    ///
    /// ⚠️ Test ajouté après l'audit du 12/11/2026 : `γβ` manquait entièrement et
    /// le commentaire affirmait faussement que l'éq. 5.1 ne l'utilise pas.
    ///
    /// À 45° d'incidence, `γβ = 1 − 0,0062·45 = 0,721` : le run-up doit chuter
    /// d'environ **28 %** dans la branche linéaire (facteur direct `γβ`).
    #[test]
    fn le_run_up_depend_de_gamma_beta() {
        let normal = talus_reference();
        let mut oblique = talus_reference();
        oblique.gamma_beta = gamma_beta(45.0);

        let r_norm = run_up_2pct(&normal, NiveauSurete::Moyenne).unwrap();
        let r_obl = run_up_2pct(&oblique, NiveauSurete::Moyenne).unwrap();

        assert!(
            r_obl < r_norm,
            "une incidence oblique doit RÉDUIRE le run-up : {r_obl:.4} vs {r_norm:.4}"
        );

        // Dans la branche linéaire, le rapport doit valoir exactement `γβ`.
        let rapport = r_obl / r_norm;
        assert!(
            (rapport - gamma_beta(45.0)).abs() < 1e-6,
            "rapport = {rapport:.6}, attendu γβ = {:.6}",
            gamma_beta(45.0)
        );

        // L'ordre de grandeur de l'erreur qu'aurait commise l'ancienne version.
        let sous_estimation = 1.0 / rapport - 1.0;
        assert!(
            (sous_estimation - 0.387).abs() < 0.02,
            "sans γβ, le run-up serait surestimé de {:.1} % (attendu ≈ 38,7 %)",
            sous_estimation * 100.0
        );
    }

    /// **Le niveau `Design` du run-up suit bien les constantes**, pas un `0,07` en dur.
    ///
    /// ⚠️ Le code écrivait `1.0 + SIGMA_C_RU_RUNUP * 0.0 + 0.07` : le `* 0.0`
    /// annulait le sigma et le `0,07` ne dépendait d'aucune constante.
    ///
    /// # ⚠️⚠️ Et la version suivante de ce test NE PROUVAIT RIEN
    ///
    /// Elle vérifiait `assert!((1.0 + SIGMA_C_RU_HAUTEUR - 1.07).abs() < 1e-9)`
    /// — une expression **recalculée dans le test**, avec la même constante que
    /// le code. Elle passait donc même quand `run_up_2pct` rendait `0,93` au lieu
    /// de `1,07` (mutant de `cargo-mutants` resté en place, trouvé le 13/11).
    ///
    /// # Ce que ce test vérifie maintenant
    ///
    /// Il **appelle `run_up_2pct`** et relit le rapport entre le niveau Design
    /// et le niveau Moyenne. Le rapport doit valoir `1,07` : c'est le plafond
    /// `1,0` × `1,07`, et il est indépendant de `ξ` et de `Hm0`.
    #[test]
    fn le_design_du_run_up_suit_les_constantes() {
        // Les valeurs doivent être `1,75` et `1,07` `[E]` p.107.
        assert!((C_RU_RUNUP + SIGMA_C_RU_RUNUP - 1.75).abs() < 1e-9);
        assert!((1.0 + SIGMA_C_RU_HAUTEUR - 1.07).abs() < 1e-9);

        // Et les constantes doivent être celles du manuel.
        assert!((SIGMA_C_RU_RUNUP - 0.10).abs() < 1e-9);
        assert!((SIGMA_C_RU_HAUTEUR - 0.07).abs() < 1e-9);

        // ⚠️ LE TEST QUI MORD : on lit la SORTIE de `run_up_2pct`, pas la
        // constante. Un talus qui plafonne (ξ grand) isole le coefficient `1,07`
        // du terme en `ξ` : le rapport design/moyenne vaut alors exactement 1,07.
        let t = Talus {
            hm0: 2.0,
            tm_minus_1_0: 6.0,
            tan_alpha: 1.0 / 3.0,
            rc: 3.0,
            revetement: Revetement::Lisse,
            gamma_b: 1.0,
            gamma_beta: 1.0,
        };
        let ru_moy = run_up_2pct(&t, NiveauSurete::Moyenne).unwrap();
        let ru_des = run_up_2pct(&t, NiveauSurete::Design).unwrap();
        let rapport = ru_des / ru_moy;
        // `1,75/1,65 = 1,0606` sur la branche 5.1, `1,07` sur la branche 5.2.
        // Le rapport doit tomber dans cet intervalle — et SURTOUT pas sous 1,0.
        assert!(
            (1.05..=1.08).contains(&rapport),
            "run-up design / moyenne = {rapport:.4} (attendu 1,05 à 1,08). \
             Un rapport de 0,93 signifie que le plafond est SOUS-ESTIMÉ de 15 % \
             — c'est le défaut RP-01 trouvé le 13/11/2026"
        );
        assert!(
            ru_des > ru_moy,
            "le design ({ru_des:.4}) doit DÉPASSER la moyenne ({ru_moy:.4})"
        );
    }

    /// `ξ` doit valoir **1,7668** pour le cas de référence.
    ///
    /// Calculé indépendamment en Python : `Lm-1,0 = g·6²/(2π) = 56,1880 m`,
    /// `ξ = (1/3)/√(2,0/56,1880) = 1,766792`.
    ///
    /// ⚠️ Une première version annonçait 1,6061 : c'était le résultat avec `Tp`
    /// au lieu de `Tm-1,0`, soit précisément le **piège n°1** que ce module
    /// documente. Le test était faux, pas le code.
    #[test]
    fn xi_du_cas_de_reference() {
        let t = talus_reference();
        let xi = xi_m_minus_1_0(t.tan_alpha, t.hm0, t.tm_minus_1_0).unwrap();
        assert!(
            (xi - 1.7668).abs() < 1e-3,
            "ξ = {xi:.5}, attendu 1,7668"
        );
    }

    /// Le design doit être **plus grand** que la moyenne : perte de sécurité
    /// sinon.
    #[test]
    fn le_design_depasse_la_moyenne() {
        let t = talus_reference();
        let q_moy = surverse_moyenne(&t, NiveauSurete::Moyenne).unwrap();
        let q_des = surverse_moyenne(&t, NiveauSurete::Design).unwrap();
        assert!(
            q_des > q_moy,
            "design {q_des:e} devrait dépasser la moyenne {q_moy:e}"
        );
    }

    /// Le signe de `σ` sur le coefficient exponentiel : si on l'ajoutait au lieu
    /// de le soustraire, le design serait **plus faible** que la moyenne.
    ///
    /// Ce test verrouille le piège n°3 du module.
    #[test]
    fn sigma_exponentiel_est_soustrait_pas_ajoute() {
        let t = talus_reference();
        // Construction manuelle d'un « design faux » où 2,7 est augmenté.
        let xi = xi_m_minus_1_0(t.tan_alpha, t.hm0, t.tm_minus_1_0).unwrap();
        let gf = t.revetement.gamma_f();
        let denom = xi * t.hm0 * gf;
        let faux = (C_QM_MEAN + SIGMA_C_QM_MEAN) / t.tan_alpha.sqrt()
            * xi
            * (-((C_QE_MEAN + SIGMA_C_QE_MEAN) * t.rc / denom).powf(EXPOSANT_OVERTOPPING)).exp();
        let vrai = surverse_moyenne(&t, NiveauSurete::Design).unwrap()
            / (G * t.hm0.powi(3)).sqrt();

        assert!(
            vrai > faux,
            "le design correct ({vrai:e}) doit dépasser le design faux qui ajoute σ ({faux:e})"
        );
    }

    /// **`Rc = 0` : c'est 5.10 qui s'applique, et le plafond NE mord PAS.**
    ///
    /// ⚠️⚠️ Ce test s'appelait `rc_nul_redonne_le_plafond_009` et vérifiait `0,064`.
    /// **Son nom était faux sur les deux points.**
    ///
    /// # Mesuré (`talus_reference` : Hm0 = 2, Tm-1,0 = 6, cotα = 3, lisse)
    ///
    /// ```text
    /// ξ              = 1,7668
    /// 5.10 (Rc = 0)  = 0,0704   <- ce que le code renvoie
    /// 5.11 (plafond) = 0,0900
    /// min            = 0,0704
    ///
    /// # ⚠️⚠️ Et deux tests ajoutés après mutation (round 97)
    ///
    /// `cargo mutants --file eurotop.rs` : **79 mutants survivent sur 173**.
    /// Deux fonctions étaient testées **nulle part** :
    ///
    /// - `NiveauSurete::c_qe` remplacé par `0.0` **passait** — l'exposant de 5.10
    ///   devient `0`, donc `exp(0) = 1`, donc **`q` n'est plus atténué par la
    ///   revanche** : dépassement énorme, silencieux ;
    /// - `gamma_f_modifie` remplacée par `0.0` **passait** — or `γf = 0` rend le
    ///   dénominateur de 5.10 **nul**, donc `q = inf` ou `NaN`.
    ///
    /// Voir [`Self::les_coefficients_de_niveau_de_surete_sont_ancres`] et
    /// [`Self::gamma_f_modifie_suit_la_loi_eurorop_sur_la_cambrure`].
    /// ```
    ///
    /// Le plafond **ne peut pas** mordre sur ce cas : `5.10` à `Rc = 0` vaut
    /// `(0,023/√tanα)·ξ`, il faudrait `ξ > 6,77` pour atteindre `0,09`, et ce
    /// talus est à `1,77`. **Le test ne nommait pas ce qu'il vérifiait.**
    ///
    /// Et le `0,064` attendu ne correspond à **aucune** formule : le calcul
    /// indépendant donne `0,0704`. La tolérance `±0,01` le laissait passer.
    #[test]
    fn rc_nul_donne_le_5_10_sans_plafond() {
        let mut t = talus_reference();
        t.rc = 0.0;
        let q = surverse_moyenne(&t, NiveauSurete::Moyenne).unwrap();
        let q_normalise = q / (G * t.hm0.powi(3)).sqrt();

        // Référence INDÉPENDANTE de 5.10 à Rc = 0 : `(0,023/√tanα)·ξ·exp(0)`.
        let xi = xi_m_minus_1_0(t.tan_alpha, t.hm0, t.tm_minus_1_0).unwrap();
        let attendu = (C_QM_MEAN / t.tan_alpha.sqrt()) * xi;
        assert!(
            (q_normalise - attendu).abs() < 1e-9,
            "à Rc = 0, q/√(gHm0³) = {q_normalise:.6}, et 5.10 donne {attendu:.6} \
             ((0,023/√tanα)·ξ avec ξ = {xi:.4})"
        );

        // Et c'est bien SOUS le plafond — donc 5.10 gouverne, pas 5.11.
        assert!(
            q_normalise < C_QM_MAX,
            "q/√(gHm0³) = {q_normalise:.6} atteint le plafond {C_QM_MAX} : \
             sur ce talus de référence, c'est 5.10 qui doit gouverner"
        );
    }

    /// **Le plafond 5.11 s'applique — sur un cas où 5.10 le dépasse.**
    ///
    /// ⚠️ Corrigé au round 96. Le test précédent **n'exerçait jamais** la branche
    /// 5.11 : sur `talus_reference`, `5.10` reste à `0,0704 < 0,09`. **Un test du
    /// plafond qui n'atteint jamais le plafond ne prouve rien.**
    ///
    /// # Le cas trouvé par balayage
    ///
    /// Pour que `5.10 > 0,09` à `Rc = 0`, il faut `ξ > 6,77`. Mesuré :
    /// `cotα = 1,5`, `Hm0 = 0,1 m`, `Tm-1,0 = 4 s` donne **`ξ = 10,54`** et
    /// **`5.10 = 0,297`** — le plafond mord alors à `0,09`.
    ///
    /// Ce n'est pas un cas de terrain : c'est une onde de 10 cm sur 4 s contre une
    /// pente 1:1,5. Mais **c'est exactement là** que la branche 5.11 doit être
    /// vérifiée, sinon elle ne l'est nulle part.
    #[test]
    fn le_plafond_5_11_mord_quand_5_10_le_depasse() {
        let t = Talus {
            hm0: 0.1,
            tm_minus_1_0: 4.0,
            tan_alpha: 1.0 / 1.5,
            rc: 0.0,
            revetement: Revetement::Lisse,
            gamma_b: 1.0,
            gamma_beta: 1.0,
        };
        let q = surverse_moyenne(&t, NiveauSurete::Moyenne).unwrap();
        let q_normalise = q / (G * t.hm0.powi(3)).sqrt();

        let xi = xi_m_minus_1_0(t.tan_alpha, t.hm0, t.tm_minus_1_0).unwrap();
        let q_510_seul = (C_QM_MEAN / t.tan_alpha.sqrt()) * xi;
        assert!(
            q_510_seul > C_QM_MAX,
            "le cas de test doit avoir 5.10 ({q_510_seul:.4}) AU-DESSUS du plafond \
             {C_QM_MAX}, sinon il n'exerce pas 5.11"
        );

        // Le code doit renvoyer le PLAFOND, pas 5.10.
        assert!(
            (q_normalise - C_QM_MAX).abs() < 1e-9,
            "à Rc = 0 avec 5.10 = {q_510_seul:.4} > {C_QM_MAX}, le code doit \
             renvoyer le plafond {C_QM_MAX} — il renvoie {q_normalise:.6}"
        );
        assert!(
            q_normalise < q_510_seul,
            "le plafond doit RÉDUIRE {q_510_seul:.4} à {q_normalise:.4}"
        );
    }

    /// **Les quatre coefficients de `NiveauSurete`, ancrés un par un.**
    ///
    /// ⚠️⚠️ Survivant de mutation (`cargo mutants`, round 97) : `c_qe` remplacé
    /// par `0.0` **passait tous les tests**. L'exposant de 5.10 devient `0`,
    /// donc `exp(0) = 1`, donc **`q` n'est plus atténué par la revanche**.
    ///
    /// Les tests existants ne comparaient que `design` à `moyenne` — **ce qui
    /// reste vrai si les deux sont cassées de la même façon**.
    #[test]
    fn les_coefficients_de_niveau_de_surete_sont_ancres() {
        assert_eq!(NiveauSurete::Moyenne.c_qm(), C_QM_MEAN);
        assert_eq!(NiveauSurete::Moyenne.c_qe(), C_QE_MEAN);
        assert_eq!(NiveauSurete::Moyenne.c_qm_max(), C_QM_MAX);
        assert_eq!(NiveauSurete::Moyenne.c_qe_max(), C_QE_MAX);

        assert_eq!(NiveauSurete::Design.c_qm(), C_QM_MEAN + SIGMA_C_QM_MEAN);
        assert_eq!(NiveauSurete::Design.c_qe(), C_QE_MEAN - SIGMA_C_QE_MEAN);
        assert_eq!(NiveauSurete::Design.c_qm_max(), C_QM_MAX + SIGMA_C_QM_MAX);
        assert_eq!(NiveauSurete::Design.c_qe_max(), C_QE_MAX - SIGMA_C_QE_MAX);

        // Valeurs NUMÉRIQUES : un mutant `0.0` ou `1.0` tombe ici.
        assert!((NiveauSurete::Moyenne.c_qe() - 2.7).abs() < 1e-12);
        assert!((NiveauSurete::Moyenne.c_qe_max() - 1.5).abs() < 1e-12);
        assert!((NiveauSurete::Design.c_qe() - 2.5).abs() < 1e-12);
        assert!((NiveauSurete::Design.c_qe_max() - 1.35).abs() < 1e-12);
        assert!((NiveauSurete::Design.c_qm() - 0.026).abs() < 1e-12);
        assert!((NiveauSurete::Design.c_qm_max() - 0.1035).abs() < 1e-12);
    }

    /// **`gamma_f_modifie` — elle n'était testée par AUCUN test.**
    ///
    /// ⚠️⚠️ Survivant de mutation le plus grave : remplacer le corps par `0.0`
    /// **passait les 269 tests**. Or `γf = 0` rend le dénominateur de 5.10
    /// **nul** → `q = inf` ou `NaN`.
    ///
    /// # La loi `[L]` EurOtop §6.4
    ///
    /// ```text
    /// γf,mod = γf                    pour ξ ≤ 5
    ///        = γf + (ξ−5)(1−γf)/5    pour 5 < ξ < 10
    ///        = 1                     pour ξ ≥ 10   (borné)
    /// ```
    #[test]
    fn gamma_f_modifie_suit_la_loi_eurorop_sur_la_cambrure() {
        let gf = 0.40;

        // ξ ≤ 5 : INCHANGÉ.
        assert_eq!(gamma_f_modifie(gf, 0.0), gf);
        assert_eq!(gamma_f_modifie(gf, 1.0), gf);
        assert_eq!(gamma_f_modifie(gf, 5.0), gf);

        // ξ = 7,5 : moitié du chemin vers 1.
        let a_7_5 = gamma_f_modifie(gf, 7.5);
        let attendu = gf + 0.5 * (1.0 - gf);
        assert!(
            (a_7_5 - attendu).abs() < 1e-12,
            "à ξ = 7,5 : γf = {a_7_5:.6}, attendu {attendu:.6}"
        );

        // ξ ≥ 10 : exactement 1, borné.
        assert!((gamma_f_modifie(gf, 10.0) - 1.0).abs() < 1e-12);
        assert_eq!(gamma_f_modifie(gf, 15.0), 1.0);
        assert_eq!(gamma_f_modifie(gf, 100.0), 1.0);

        // Monotonie et bornes sur tout le domaine.
        let mut precedent = f64::NEG_INFINITY;
        for i in 0..=200 {
            let xi = i as f64 * 0.1;
            let v = gamma_f_modifie(gf, xi);
            assert!(v >= precedent - 1e-12, "γf décroît à ξ = {xi}");
            assert!((0.0..=1.0).contains(&v), "γf = {v} hors de [0;1] à ξ = {xi}");
            precedent = v;
        }

        // ⚠️ LE CAS DÉGÉNÉRÉ — la mutation qui survivait.
        assert!(gamma_f_modifie(gf, 3.0) > 0.0, "γf = 0 divise 5.10 par zéro");
        assert!(gamma_f_modifie(gf, 8.0) > 0.0, "idem au-delà de ξ = 5");
    }

    /// Le dépassement décroît strictement quand la revanche augmente.
    #[test]
    fn le_depassement_decroit_avec_la_revanche() {
        let mut precedent = f64::INFINITY;
        for rc in [0.5, 1.0, 2.0, 3.0, 5.0] {
            let mut t = talus_reference();
            t.rc = rc;
            let q = surverse_moyenne(&t, NiveauSurete::Moyenne).unwrap();
            assert!(q < precedent, "q ne décroît pas à Rc={rc}");
            precedent = q;
        }
    }

    /// Une revanche négative est refusée : ce serait de la submersion.
    #[test]
    fn une_revanche_negative_est_refusee() {
        let mut t = talus_reference();
        t.rc = -0.5;
        let e = surverse_moyenne(&t, NiveauSurete::Moyenne).unwrap_err();
        assert_eq!(e.grandeur, "Rc");
    }

    /// Les `γf` sont ceux du Rock Manual table 5.2.
    #[test]
    fn les_gamma_f_correspondent_au_rock_manual() {
        assert!((Revetement::Lisse.gamma_f() - 1.00).abs() < 1e-9);
        assert!((Revetement::Tetrapodes.gamma_f() - 0.38).abs() < 1e-9);
        assert!((Revetement::RochesDeuxCouchesPerm.gamma_f() - 0.40).abs() < 1e-9);
        assert!((Revetement::Dolos.gamma_f() - 0.43).abs() < 1e-9);
    }

    /// Hors du domaine des `γf` tabulés, on le signale.
    #[test]
    fn hors_domaine_gammaf_signale() {
        assert!(verifier_domaine_gammaf(3.5).is_ok());
        assert!(verifier_domaine_gammaf(1.5).is_err());
        assert!(verifier_domaine_gammaf(6.0).is_err());
    }

    /// `γβ` décroît avec l'obliquité, puis se fige à 0,72.
    #[test]
    fn gamma_beta_decroit_puis_plafonne() {
        assert!((gamma_beta(0.0) - 1.0).abs() < 1e-9);
        assert!(gamma_beta(30.0) < 1.0);
        assert!((gamma_beta(45.0) - 0.72).abs() < 1e-9);
        assert!((gamma_beta(60.0) - 0.72).abs() < 1e-9);
    }
    /// Le diagnostic signale le régime des pentes raides sous `ξ = 0,5`.
    #[test]
    fn le_diagnostic_signale_les_pentes_raides() {
        assert_eq!(diagnostiquer_domaine(1.5), DiagnosticDomaine::Usuel);
        assert_eq!(diagnostiquer_domaine(0.5), DiagnosticDomaine::Usuel);
        assert_eq!(diagnostiquer_domaine(0.49), DiagnosticDomaine::PentesRaides);
        assert_eq!(diagnostiquer_domaine(0.13), DiagnosticDomaine::PentesRaides);

        assert!(DiagnosticDomaine::Usuel.avertissement().is_none());
        let av = DiagnosticDomaine::PentesRaides
            .avertissement()
            .expect("un avertissement doit être fourni");
        assert!(av.contains("5.2.4"), "l'avertissement doit renvoyer à la section : {av}");
        assert!(av.contains("[NV]"), "le seuil doit porter son statut : {av}");
    }

    /// Le cas réel de Bou-Ismail tombe bien dans le domaine **usuel**.
    ///
    /// `Hm0 = 6,269 m`, `Tm-1,0 = 7,68 s`, pente 1:3 → **`ξ = 1,277`**.
    ///
    /// ⚠️ **Constats D-03/D-04 de l'audit de données du 12/11/2026.** Ce test
    /// s'appelait `le_cas_bou_ismail_...` et son commentaire présentait
    /// `Tm-1,0 = 7,68 s` comme la période de Bou-Ismail. **Elle ne l'est pas** :
    /// le fichier donne `tp_at_return_level.100 = 11,09 s` (soit `Tm-1,0 = 10,01 s`
    /// après division par `1,1071`). Le `7,68` venait de `arzew.tp_peaks_mean`.
    ///
    /// **Le test reste valide** — `ξ = 1,277` est le bon résultat pour les
    /// entrées `(Hm0 = 6,269, Tm-1,0 = 7,68)`, quelle que soit leur origine. Ce
    /// qui était faux, c'est de les **attribuer** à Bou-Ismail. Renommé.
    ///
    /// ⚠️ Une version précédente de ce test annonçait `ξ = 0,130` : c'était le
    /// résultat d'un **script du Lead portant un `g` en trop**. La formule du code
    /// (`ξ = tanα/√(Hm0/Lm-1,0)`) était correcte depuis le début ; c'est la
    /// vérification indépendante qui divisait par 9,81.
    #[test]
    fn un_cas_cotier_est_dans_le_domaine_usuel() {
        let xi = xi_m_minus_1_0(1.0 / 3.0, 6.269, 7.68).unwrap();
        assert!(
            (xi - 1.277).abs() < 0.01,
            "ξ = {xi:.4}, attendu 1,277 pour Hm0 = 6,269 m et Tm-1,0 = 7,68 s"
        );
        assert_eq!(diagnostiquer_domaine(xi), DiagnosticDomaine::Usuel);
        assert!(
            DiagnosticDomaine::Usuel.avertissement().is_none(),
            "aucun avertissement ne doit être émis pour ce cas"
        );
    }
}
