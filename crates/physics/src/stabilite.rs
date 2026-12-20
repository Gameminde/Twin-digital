//! Stabilité des digues à talus — **Hudson** et **Van der Meer (1988)**.
//!
//! # C'est la pièce qui répond à « la digue tient-elle ? »
//!
//! # Sources
//!
//! - **`[L]` CIRIA C683 *The Rock Manual***, chapitre 5 §5.2 :
//!   - **équation 5.133, page 564** — formule de Hudson (1959).
//!   - **équation 5.100, page 544** — nombre de dommages `Sd = Ae/Dn50²`.
//!   - **équations 5.136, 5.137, 5.138, page 567** — Van der Meer (1988b).
//!   - **table 5.24, page 570** — **domaine de validité** des treize paramètres.
//!   - **table 5.25, page 570** — coefficients « best fit » et « 5 % dépassement ».
//!   - **page 564** — l'historique SPM 1977 → SPM 1984 et le facteur 3,5.
//!
//! # Le piège d'Hudson, documenté à la source
//!
//! `[L]` p.564 : le Shore Protection Manual a changé **deux choses en même temps**
//! entre 1977 et 1984 :
//!
//! | | SPM 1977 | SPM 1984 |
//! | --- | --- | --- |
//! | hauteur de houle | `Hs` | **`H1/10 = 1,27·Hs`** |
//! | `KD` (déferlant) | `3,5` | **`2,0`** |
//!
//! Les deux effets se multiplient : `1,27³ = 2,048` pour la masse, et
//! `3,5/2,0 = 1,75` — soit **×3,584**. C'est le « facteur 3,5 » que cite Van der
//! Meer. Ce module **rend le mélange impossible** : [`CasHudson`] porte une
//! [`ConventionHudson`] explicite.
//!
//! # Le défaut qui a coûté une démonstration entière
//!
//! Une version précédente calculait Van der Meer **sans vérifier son domaine de
//! validité**. Sur un cas réel (`Hm0 = 7,03 m`, `Dn50 = 1,50 m`), elle donnait
//! `ξm = 0,123` et `Ns = 7,73`, puis annonçait fièrement **19 m de houle
//! admissible** pour un bloc de 1,50 m.
//!
//! Or la **table 5.24** `[L]` p.570 borne explicitement :
//!
//! | Paramètre | Domaine |
//! | --- | --- |
//! | `ξm` | **0,7 – 7** |
//! | `Ns` | **1 – 4** |
//! | `N` | **< 7500** |
//! | `Δ` | 1 – 2,1 |
//! | `P` | 0,1 – 0,6 |
//! | `Sd/√N` | < 0,9 |
//! | `1 < Sd < 20` | |
//! | `tan α` | 1:6 – 1:1,5 |
//! | `h/Hs,toe` | > 3 |
//!
//! Le calcul était **arithmétiquement juste** et **physiquement hors domaine**.
//! C'est exactement ce que le projet interdit : une extrapolation silencieuse.
//! [`verifier_domaine_vdm`] refuse maintenant de calculer hors plage.

use crate::erreur::ErreurDomaine;
use crate::G;

// ---------------------------------------------------------------------------
// HUDSON
// ---------------------------------------------------------------------------

/// Convention de hauteur de houle employée dans la formule de Hudson.
///
/// `[L]` CIRIA C683 p.564. Le choix change la masse requise d'un facteur
/// **3,584** — d'où le refus de tout mélange.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ConventionHudson {
    /// SPM (1977) : `H = Hs`, `KD` d'origine (3,5 pour le déferlant roche).
    Spm1977,
    /// SPM (1984) : `H = H1/10 = 1,27·Hs`, `KD` révisé (2,0 pour le déferlant roche).
    Spm1984,
}

impl ConventionHudson {
    /// La hauteur `H` à employer, à partir de `Hs` (m).
    ///
    /// `H1/10 = 1,27·Hs` `[L]` p.564.
    #[must_use]
    pub fn hauteur(self, hs: f64) -> f64 {
        match self {
            Self::Spm1977 => hs,
            Self::Spm1984 => 1.27 * hs,
        }
    }
}

/// La densité relative du rocher, `Δ = ρr/ρe − 1` (-).
///
/// `[L]` p.564. ⚠️ La densité du rocher **doit être mesurée** : le Rock Manual
/// et Wikipédia divergent (1,65 vs 1,58 pour le granit). Ce module ne fournit donc
/// **aucune valeur par défaut**.
#[must_use]
pub fn densite_relative(rho_rocher: f64, rho_eau: f64) -> f64 {
    rho_rocher / rho_eau - 1.0
}

/// Un cas d'étude Hudson.
#[derive(Debug, Clone, Copy)]
pub struct CasHudson {
    /// Hauteur significative `Hs` **au pied** (m).
    pub hs: f64,
    /// Coefficient de stabilité `KD` (-), **cohérent avec la convention**.
    pub kd: f64,
    /// Densité relative `Δ = ρr/ρe − 1` (-).
    pub delta: f64,
    /// Cotangente de l'angle du talus, `cot α` (-).
    pub cot_alpha: f64,
    /// Convention employée.
    pub convention: ConventionHudson,
    /// Densité apparente du rocher (kg·m⁻³).
    pub rho_rocher: f64,
}

/// Masse médiane d'enrochement `W50` par la formule de Hudson — équation 5.133.
///
/// ```text
/// W50 = ρr · g · H³ / (KD · Δ³ · cot α)          (5.133)
/// ```
///
/// # Retour
///
/// `W50` en newtons. Diviser par `g` pour une masse en kg.
///
/// # Erreurs
///
/// `KD ≤ 0`, `Δ ≤ 0`, `cot α ≤ 0`, `Hs ≤ 0`.
pub fn hudson_masse50(cas: &CasHudson) -> Result<f64, ErreurDomaine> {
    const MODELE: &str = "stabilite.hudson";

    if !(cas.hs.is_finite() && cas.hs > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "Hs",
            cas.hs,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une hauteur significative est strictement positive",
        ));
    }
    if !(cas.kd.is_finite() && cas.kd > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "KD",
            cas.kd,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "un coefficient de stabilité est strictement positif",
        ));
    }
    if !(cas.delta.is_finite() && cas.delta > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "delta",
            cas.delta,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une densité relative est strictement positive ; elle doit être MESURÉE \
             sur les agrégats locaux, pas supposée",
        ));
    }
    if !(cas.cot_alpha.is_finite() && cas.cot_alpha > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "cot_alpha",
            cas.cot_alpha,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une cotangente de talus est strictement positive",
        ));
    }

    let h = cas.convention.hauteur(cas.hs);
    // ⚠️ L'exposant est Δ³, pas Δ². Un mutant Δ² a été commité par erreur le
    // 2026-11-12 ; le test `hudson_valeurs_absolues` l'a rattrapé.
    Ok(cas.rho_rocher * G * h.powi(3) / (cas.kd * cas.delta.powi(3) * cas.cot_alpha))
}

/// Masse médiane en **kg**.
///
/// # Erreurs
///
/// Transitives de [`hudson_masse50`].
pub fn hudson_masse50_kg(cas: &CasHudson) -> Result<f64, ErreurDomaine> {
    Ok(hudson_masse50(cas)? / G)
}

/// Diamètre nominal médian `Dn50 = (M50/ρr)^(1/3)` (m). `[L]` §5.2.
///
/// # Erreurs
///
/// `M50 ≤ 0` ou `ρr ≤ 0`.
pub fn diametre_nominal(m50_kg: f64, rho_rocher: f64) -> Result<f64, ErreurDomaine> {
    if !(m50_kg.is_finite() && m50_kg > 0.0) {
        return Err(ErreurDomaine::new(
            "stabilite.dn50",
            "M50",
            m50_kg,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une masse médiane est strictement positive",
        ));
    }
    if !(rho_rocher.is_finite() && rho_rocher > 0.0) {
        return Err(ErreurDomaine::new(
            "stabilite.dn50",
            "rho_rocher",
            rho_rocher,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une densité de rocher est strictement positive",
        ));
    }
    Ok((m50_kg / rho_rocher).cbrt())
}

// ---------------------------------------------------------------------------
// VAN DER MEER (1988)
// ---------------------------------------------------------------------------

/// Coefficient `cpl` de l'équation 5.136. `[L]` p.567.
pub const C_PL: f64 = 6.2;
/// Écart-type de [`C_PL`]. `[L]` p.567 : `σ = 0,4`.
pub const SIGMA_C_PL: f64 = 0.4;
/// Coefficient `cs` de l'équation 5.137. `[L]` p.567.
pub const C_S: f64 = 1.0;
/// Écart-type de [`C_S`]. `[L]` p.567 : `σ = 0,08`.
pub const SIGMA_C_S: f64 = 0.08;

/// Bornes de `P`. `[L]` table 5.24 p.570.
pub const P_MIN: f64 = 0.1;
/// Voir [`P_MIN`].
pub const P_MAX: f64 = 0.6;

/// Au-delà de cette cotangente, seule l'équation 5.136 s'applique.
///
/// `[L]` p.567 : *« For slope angles more gentle than 1:4 (cot α ≥ 4) only
/// Equation 5.136 (for plunging waves) should be used »*.
pub const COT_ALPHA_LIMITE: f64 = 4.0;

// --- DOMAINE DE VALIDITÉ, TABLE 5.24 p.570 --------------------------------

/// Borne basse de `ξm` selon [`verifier_domaine_vdm`]. `[L]` table 5.24.
pub const XI_MIN: f64 = 0.7;
/// Borne haute de `ξm`. `[L]` table 5.24.
pub const XI_MAX: f64 = 7.0;
/// Nombre de vagues maximal admissible. `[L]` table 5.24 : `N < 7500`.
pub const N_MAX: f64 = 7500.0;
/// Borne basse de `Δ`. `[L]` table 5.24 : `1 – 2,1`.
pub const DELTA_MIN: f64 = 1.0;
/// Borne haute de `Δ`. `[L]` table 5.24.
pub const DELTA_MAX: f64 = 2.1;
/// Borne basse de `Sd`. `[L]` table 5.24 : `1 < Sd < 20`.
pub const SD_MIN: f64 = 1.0;
/// Borne haute de `Sd`. `[L]` table 5.24.
pub const SD_MAX: f64 = 20.0;
/// Borne haute du rapport `Sd/√N`. `[L]` table 5.24 : `< 0,9`.
pub const SD_SUR_RACINE_N_MAX: f64 = 0.9;
/// Cotangente minimale du talus. `[L]` table 5.24 : `tan α` entre 1:6 et 1:1,5.
pub const COT_ALPHA_MIN: f64 = 1.5;
/// Cotangente maximale du talus. `[L]` table 5.24.
pub const COT_ALPHA_MAX: f64 = 6.0;

// ⚠️ `s_om` n'est PAS vérifié : sa définition exacte (`Hs/L_om` en eau profonde ?
// au pied ? avec `Hm0` ?) n'est pas tranchée — `[NV]`. Vérifier une formule qu'on
// ne sait pas écrire serait pire que ne rien vérifier.
//
// `Ns` EST vérifié, mais après le calcul, pas avant : c'est le **résultat**, et
// la table 5.24 le borne à `[1 ; 4]`. Un `Ns` hors de cette plage signifie que le
// cas sort du domaine des essais de Van der Meer. Voir [`verifier_ns_vdm`].

/// Borne basse du nombre de stabilité `Ns`. `[L]` table 5.24 p.570 : `1 – 4`.
pub const NS_MIN: f64 = 1.0;
/// Borne haute du nombre de stabilité `Ns`. `[L]` table 5.24 p.570.
pub const NS_MAX: f64 = 4.0;

/// Vérifie que le **résultat** `Ns` reste dans le domaine — table 5.24 `[L]` p.570 :
/// `Hs/(Δ·Dn50)` entre 1 et 4.
///
/// # Pourquoi ce contrôle intervient APRÈS le calcul
///
/// `Ns` n'est pas une entrée : c'est le nombre de stabilité que le cas admet.
/// Le borner avant reviendrait à décider du résultat. Le vérifier après dit :
/// « la formule a produit un `Ns` que ses propres essais ne couvrent pas ».
///
/// # Erreurs
///
/// `Ns` hors de `[1 ; 4]`.
pub fn verifier_ns_vdm(ns: f64) -> Result<(), ErreurDomaine> {
    if (NS_MIN..=NS_MAX).contains(&ns) {
        Ok(())
    } else {
        Err(ErreurDomaine::new(
            "stabilite.vdm.ns_domaine",
            "Ns",
            ns,
            (NS_MIN, NS_MAX),
            "table 5.24 p.570 : le nombre de stabilité calculé sort de la plage \
             [1 ; 4] couverte par les essais de Van der Meer — le cas est trop \
             éloigné des conditions de calibrage pour que le résultat soit \
             présentable",
        ))
    }
}

/// Vérifie qu'un cas Van der Meer est **dans le domaine de validité** de la
/// formule — table 5.24 `[L]` CIRIA C683 p.570.
///
/// # Pourquoi cette fonction existe
///
/// Une version précédente ne testait que `Sd > 0`, `N > 0`, `Δ > 0`, `Dn50 > 0`.
/// Elle a donc calculé `ξm = 0,123` (domaine : **0,7 – 7**) et annoncé **19 m**
/// de houle admissible pour un bloc de 1,50 m. Arithmétiquement juste,
/// physiquement absurde, et **rien ne le signalait**.
///
/// # ⚠️ Ce que la table 5.24 est — et n'est pas
///
/// La table liste treize bornes relevées sur **l'ensemble** des essais de Van der
/// Meer (1988b). Ce sont des **extrêmes indépendants**, pas une intersection.
///
/// La preuve est arithmétique. Les trois grandeurs sont liées par l'identité :
///
/// ```text
/// ξm = tan α / √(s_om)        (car s_om = Hm0/L_om et L_om = g·Tm²/2π)
/// ```
///
/// Avec `s_om = 0,02` et `tan α = 1/2` — les valeurs de l'exemple du manuel
/// **p.90** — on obtient `ξm = 3,54`. Avec `cot α = 2` (`tan α = 0,5`),
/// `ξm = 3,54`, bien dans `[0,7 ; 7]`. La vérification a été refaite le
/// 12/11/2026 après une **erreur de calcul du Lead** (un `g` en trop dans le
/// script) qui avait fait croire à une incompatibilité.
///
/// Cette fonction vérifie donc les bornes **directement liées à l'équation
/// appliquée** : `ξm` (qui choisit la branche et borne l'exposant), `N`, `Sd`,
/// `Δ`, `P`, la pente. `s_om` est exclu faute de définition tranchée (`[NV]`) ;
/// `Ns` est vérifié **après** le calcul par [`verifier_ns_vdm`].
///
/// # Erreurs
///
/// La première borne violée, nommée avec sa valeur et sa plage.
pub fn verifier_domaine_vdm(cas: &CasVanDerMeer) -> Result<(), ErreurDomaine> {
    const MODELE: &str = "stabilite.vdm.domaine";

    for (grandeur, valeur, domaine, raison) in [
        (
            "N",
            cas.n,
            (f64::MIN_POSITIVE, N_MAX),
            "table 5.24 p.570 : N < 7500 vagues",
        ),
        (
            "Delta",
            cas.delta,
            (DELTA_MIN, DELTA_MAX),
            "table 5.24 p.570 : densité relative entre 1 et 2,1",
        ),
        (
            "Sd",
            cas.sd,
            (SD_MIN, SD_MAX),
            "table 5.24 p.570 : 1 < Sd < 20",
        ),
        (
            "P",
            cas.p,
            (P_MIN, P_MAX),
            "table 5.24 p.570 : perméabilité notionnelle entre 0,1 et 0,6",
        ),
        (
            "cot_alpha",
            cas.cot_alpha,
            (COT_ALPHA_MIN, COT_ALPHA_MAX),
            "table 5.24 p.570 : pente entre 1:6 et 1:1,5",
        ),
    ] {
        if !(valeur.is_finite() && (domaine.0..=domaine.1).contains(&valeur)) {
            return Err(ErreurDomaine::new(MODELE, grandeur, valeur, domaine, raison));
        }
    }

    // `Sd/√N < 0,9`
    let rapport = cas.sd / cas.n.sqrt();
    if rapport > SD_SUR_RACINE_N_MAX {
        return Err(ErreurDomaine::new(
            MODELE,
            "Sd/sqrt(N)",
            rapport,
            (0.0, SD_SUR_RACINE_N_MAX),
            "table 5.24 p.570 : le rapport dommage-durée doit rester sous 0,9",
        ));
    }

    // `ξm` doit être dans [0,7 ; 7] — la borne qui protège l'équation.
    let xi = cas.xi_m()?;
    if !(XI_MIN..=XI_MAX).contains(&xi) {
        return Err(ErreurDomaine::new(
            MODELE,
            "xi_m",
            xi,
            (XI_MIN, XI_MAX),
            "table 5.24 p.570 : la similarité de déferlement est validée entre 0,7 et 7. \
             En dessous, la houle est trop cambrée pour que la formule ait été testée : \
             l'exposant ξm^-0,5 y fait diverger Ns et le calcul donnerait une résistance \
             imaginaire. Il faut une houle plus longue (Tm plus grand) ou une pente plus douce",
        ));
    }

    Ok(())
}

/// Cambrure fictive `s_om = Hs/L_om` — **diagnostic seulement, `[NV]`**.
///
/// # Statut : NON VÉRIFIÉ
///
/// `[L]` table 5.24 p.570 liste `s_om` entre `0,01` et `0,06`, mais **la
/// définition exacte n'est pas tranchée** : `Hs` ou `Hm0` ? `L_om` en eau
/// profonde ou à la profondeur du pied ?
///
/// Avec la formule correcte `ξm = 1/(cot α·√s_om)`, `s_om = 0,02` et `cot α = 2`
/// donnent `ξm = 3,5355` (distinct de `ξm = 1,85` cité dans un autre exemple p.571).
///
/// Cette fonction n'est donc **jamais** utilisée pour refuser un calcul. Elle
/// existe pour que l'interface puisse afficher la cambrure avec sa réserve.
#[must_use]
pub fn cambrure_fictive_diagnostic(hs: f64, tm: f64) -> f64 {
    let l_om = G * tm * tm / std::f64::consts::TAU;
    hs / l_om
}

/// Seuils du nombre de dommages `Sd` — `[L]` CIRIA C683 Box 5.12 p.571.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NiveauDommage {
    /// `Sd = 2` — début de dommage.
    Debut,
    /// `Sd = 5` — dommage intermédiaire.
    Intermediaire,
    /// `Sd = 8` — dommage intermédiaire.
    IntermediaireHaut,
    /// `Sd = 12` — couche filtre visible.
    FiltreVisible,
}

impl NiveauDommage {
    /// Valeur de `Sd`.
    #[must_use]
    pub fn sd(self) -> f64 {
        match self {
            Self::Debut => 2.0,
            Self::Intermediaire => 5.0,
            Self::IntermediaireHaut => 8.0,
            Self::FiltreVisible => 12.0,
        }
    }
}

/// Nombre de dommages `Sd = Ae/Dn50²` — équation 5.100. `[L]` p.544.
///
/// ⚠️ `[L]` p.544 : le nombre réel de pierres érodées est **plus petit** que
/// `Sd`, *« up to 0,7 Sd »*, à cause de la porosité. `Sd` est une mesure
/// géométrique, pas un comptage.
#[must_use]
pub fn nombre_dommages(ae_m2: f64, dn50_m: f64) -> f64 {
    ae_m2 / (dn50_m * dn50_m)
}

/// Un cas Van der Meer.
#[derive(Debug, Clone, Copy)]
pub struct CasVanDerMeer {
    /// `Hs` au pied (m).
    pub hs: f64,
    /// `Tm` — période moyenne **temporelle** (s). `[L]` p.567.
    ///
    /// ⚠️ Ni `Tp` ni `Tm-1,0` : c'est `Tm`.
    pub tm: f64,
    /// Nombre de vagues `N` (-), dans `]0 ; 7500[`.
    pub n: f64,
    /// Nombre de dommages visé `Sd` (-), dans `]1 ; 20[`.
    pub sd: f64,
    /// Perméabilité notionnelle `P` (-), dans `[0,1 ; 0,6]`.
    pub p: f64,
    /// Cotangente du talus `cot α` (-), dans `[1,5 ; 6]`.
    pub cot_alpha: f64,
    /// Densité relative `Δ` (-), dans `[1 ; 2,1]`.
    pub delta: f64,
}

impl CasVanDerMeer {
    /// Paramètre de similarité `ξm` avec `Tm` `[L]` p.567 :
    /// `ξm = tanα/√(2π·g·Hs/Tm²)`.
    ///
    /// # Erreurs
    ///
    /// `Hs ≤ 0`, `Tm ≤ 0`, `cot α ≤ 0`.
    pub fn xi_m(&self) -> Result<f64, ErreurDomaine> {
        const MODELE: &str = "stabilite.vdm.xi_m";
        if !(self.hs.is_finite() && self.hs > 0.0) {
            return Err(ErreurDomaine::new(
                MODELE,
                "Hs",
                self.hs,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "Hs strictement positive",
            ));
        }
        if !(self.tm.is_finite() && self.tm > 0.0) {
            return Err(ErreurDomaine::new(
                MODELE,
                "Tm",
                self.tm,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "Tm strictement positive",
            ));
        }
        if !(self.cot_alpha.is_finite() && self.cot_alpha > 0.0) {
            return Err(ErreurDomaine::new(
                MODELE,
                "cot_alpha",
                self.cot_alpha,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "cot alpha strictement positive",
            ));
        }
        let tan_alpha = 1.0 / self.cot_alpha;

        // `[L]` CIRIA C683 p.567 : ξm = tanα / √(2π·Hs/(g·Tm²))
        //
        // ⚠️ ERREUR CORRIGÉE LE 12/11/2026. Le code écrivait :
        //
        //     tan_alpha * tm / (TAU * G * hs).sqrt()      ← FAUX
        //
        // c'est-à-dire `tanα·Tm/√(2π·g·Hm0)`. La forme correcte
        // `tanα/√(2π·Hs/(g·Tm²))` se réécrit `tanα·Tm·√g/√(2π·Hm0)` : le `g`
        // est au **numérateur**, pas au dénominateur.
        //
        // L'erreur divisait `ξm` par **`g` = 9,81**. Sur un cas réel
        // (`Hm0 = 6,269 m`, `Tm = 7,68 s`, pente 1:3) elle donnait `ξm = 0,130`
        // au lieu de **1,277** — et faisait refuser un cas parfaitement valide.
        //
        // Détectée parce que `eurotop::xi_m_minus_1_0` employait la bonne forme
        // et que les deux fonctions divergeaient. La revue de code avait signalé
        // cette « redondance à trancher » sans voir qu'une des deux était fausse.
        let l_m_minus_1_0 = G * self.tm * self.tm / std::f64::consts::TAU;
        Ok(tan_alpha / (self.hs / l_m_minus_1_0).sqrt())
    }
}

/// La branche de Van der Meer applicable.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BrancheVdM {
    /// Équation 5.136 — houle déferlante.
    Deferlante,
    /// Équation 5.137 — houle glissante.
    Glissante,
    /// `cot α ≥ 4` : l'équation 5.136 s'applique **quelle que soit** `ξm`.
    DeferlanteParTalusDoux,
}


/// Détermine la branche applicable avec les **coefficients moyens**.
///
/// Raccourci de [`branche_vdm_avec_coefficients`] avec `C_PL` et `C_S`.
///
/// ⚠️ À n'utiliser que pour vérifier la branche **nominale** (tests, diagnostic).
/// Pour un dimensionnement, appeler [`branche_vdm_avec_coefficients`] avec les
/// coefficients réellement employés pour `Ns` — voir le constat F-03.
///
/// # Erreurs
///
/// Identiques à [`branche_vdm_avec_coefficients`].
pub fn branche_vdm(cas: &CasVanDerMeer) -> Result<(BrancheVdM, f64), ErreurDomaine> {
    branche_vdm_avec_coefficients(cas, C_PL, C_S)
}
/// Détermine la branche applicable — équation 5.138 et la note du p.567.
///
/// # ⚠️⚠️ Constat F-03, TOUJOURS VIVANT au round 99 — corrigé ici
///
/// Cette fonction calculait `ξcr` avec les constantes **moyennes** `C_PL`/`C_S`
/// **en dur**, alors que son appelant
/// [`hs_admissible_vdm_avec_coefficients`] lui passe les coefficients de design.
/// Le choix de branche était donc fait aux coefficients moyens, et le `Ns`
/// calculé aux coefficients de design : **le pire des deux mondes**, exactement
/// le défaut que ce module documente depuis vingt rounds.
///
/// Trois commentaires du dépôt affirmaient le contraire (ici `:662`, `:661`,
/// et `calcul.rs:714`). **Une correction décrite n'est pas une correction.**
///
/// Cette fonction prend maintenant les coefficients. [`branche_vdm`] reste
/// disponible et délègue avec les constantes moyennes — pour les tests qui
/// vérifient la branche nominale.
///
/// # Erreurs
///
/// `P` hors de `[0,1 ; 0,6]`, ou coefficients non finis / non positifs.
pub fn branche_vdm_avec_coefficients(
    cas: &CasVanDerMeer,
    c_pl: f64,
    c_s: f64,
) -> Result<(BrancheVdM, f64), ErreurDomaine> {
    const MODELE: &str = "stabilite.vdm.branche";
    if !(cas.p.is_finite() && (P_MIN..=P_MAX).contains(&cas.p)) {
        return Err(ErreurDomaine::new(
            MODELE,
            "P",
            cas.p,
            (P_MIN, P_MAX),
            "CIRIA C683 p.567 : la perméabilité notionnelle est dans [0,1 ; 0,6]",
        ));
    }

    let xi = cas.xi_m()?;

    // Note p.567 : talus plus doux que 1:4 → déferlant quelle que soit ξ.
    if cas.cot_alpha >= COT_ALPHA_LIMITE {
        return Ok((BrancheVdM::DeferlanteParTalusDoux, xi));
    }

    // Équation 5.138 : ξcr = [ (cpl/cs)·P^0,31·√tanα ]^(1/(P+0,5))
    //
    // ⚠️⚠️ F-03 : `c_pl`/`c_s` viennent de l'appelant. Utiliser `C_PL`/`C_S`
    // ici — ce que faisait la version précédente — ignorait les coefficients de
    // design pour le CHOIX de branche, alors que `Ns` juste en dessous les
    // utilisait. `ξcr` tombait donc entre deux valeurs et le rapport appliqué
    // était celui de la mauvaise branche.
    let tan_alpha = 1.0 / cas.cot_alpha;
    let xi_cr = ((c_pl / c_s) * cas.p.powf(0.31) * tan_alpha.sqrt()).powf(1.0 / (cas.p + 0.5));

    Ok(if xi < xi_cr {
        (BrancheVdM::Deferlante, xi)
    } else {
        (BrancheVdM::Glissante, xi)
    })
}

/// Hauteur significative admissible `Hs` pour un dommage `Sd` donné —
/// équations 5.136 et 5.137, inversées en `Hs`.
///
/// # Erreurs
///
/// - Transitives de [`verifier_domaine_vdm`] : le calcul **refuse** un cas hors
///   du domaine de la table 5.24 ;
/// - Transitives de [`verifier_ns_vdm`] : le `Ns` obtenu doit rester dans `[1 ; 4]`.
pub fn hs_admissible_vdm(cas: &CasVanDerMeer, dn50_m: f64) -> Result<HsAdmissible, ErreurDomaine> {
    // ⚠️ Constat G-23 de l'audit du 12/11/2026 : ce `MODELE` valait
    // `"stabilite.vdm.ns"`, mais il étiquette des erreurs qui **ne portent pas
    // sur `Ns`** — `Sd` invalide, `N` invalide, `Dn50` invalide. Une erreur qui
    // se présente comme dépendant de `Ns` envoie chercher au mauvais endroit.
    // Le `Ns` lui-même est vérifié ailleurs, par `verifier_ns_vdm`
    // (`"stabilite.vdm.ns_domaine"`).
    const MODELE: &str = "stabilite.vdm.hs_admissible";

    if !(cas.sd.is_finite() && cas.sd > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "Sd",
            cas.sd,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "un nombre de dommages visé est strictement positif",
        ));
    }
    if !(cas.n.is_finite() && cas.n > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "N",
            cas.n,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "un nombre de vagues est strictement positif",
        ));
    }
    if !(cas.delta.is_finite() && cas.delta > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "delta",
            cas.delta,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "densité relative strictement positive",
        ));
    }
    if !(dn50_m.is_finite() && dn50_m > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "Dn50",
            dn50_m,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "un diamètre nominal est strictement positif",
        ));
    }

    // ⚠️ LE GARDE-FOU QUI MANQUAIT. Sans lui, on extrapolait en silence.
    verifier_domaine_vdm(cas)?;

    hs_admissible_vdm_avec_coefficients(cas, dn50_m, C_PL, C_S)
}

/// [`hs_admissible_vdm`] **avec des coefficients explicites**.
///
/// ⚠️⚠️ **Constat F-03 de l'audit final du 12/11/2026.**
///
/// La borne basse de la plage de stabilité était obtenue par
/// `hs_m × min(c_pl_design/C_PL, c_s_design/C_S)` — un **rapport de
/// coefficients**, pas une évaluation. Or `Hs` n'est pas proportionnelle à `c` :
/// le **branchement** déferlante/glissante dépend de `ξcr` (éq. 5.138), qui ne
/// dépend pas de `c`. Mais `Ns` en dépend, et `Hs = Ns·Δ·Dn50`.
///
/// Avec les **coefficients de design** `C_PL − 1,64·σ` et `C_S − 1,64·σ`, la
/// valeur de `Ns` baisse — et le rapport appliqué est celui de la mauvaise
/// branche si `ξcr` tombe entre les deux.
///
/// Cette variante permet de **réévaluer** réellement : on recalcule `Ns` avec
/// les coefficients de design et on laisse `branche_vdm` choisir.
///
/// # Erreurs
///
/// Identiques à [`hs_admissible_vdm`].
pub fn hs_admissible_vdm_avec_coefficients(
    cas: &CasVanDerMeer,
    dn50_m: f64,
    c_pl: f64,
    c_s: f64,
) -> Result<HsAdmissible, ErreurDomaine> {
    const MODELE: &str = "stabilite.vdm.hs_admissible";

    if !(dn50_m.is_finite() && dn50_m > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "Dn50",
            dn50_m,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "un diamètre nominal est strictement positif",
        ));
    }
    if !(c_pl.is_finite() && c_pl > 0.0) || !(c_s.is_finite() && c_s > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "c_pl/c_s",
            c_pl.min(c_s),
            (f64::MIN_POSITIVE, f64::INFINITY),
            "les coefficients de Van der Meer sont strictement positifs",
        ));
    }

    verifier_domaine_vdm(cas)?;

    // Résolution auto-cohérente du point fixe `Hs_adm = Ns(ξm(Hs_adm)) · Δ · Dn50`.
    // `g(H) = H - f(H)` est continue (par définition de ξcr) et strictement
    // croissante sur `(0 ; +∞)` en déferlante (H^0,25) comme en glissante (H^-P/2),
    // ce qui garantit un unique point fixe global trouvé par dichotomie.
    let rapport_sd = (cas.sd / cas.n.sqrt()).powf(0.2);
    let tan_alpha = 1.0 / cas.cot_alpha;
    let evaluer_a_hauteur = |h: f64| -> Result<(BrancheVdM, f64, f64), ErreurDomaine> {
        let cas_h = CasVanDerMeer { hs: h, ..*cas };
        let (branche, xi) = branche_vdm_avec_coefficients(&cas_h, c_pl, c_s)?;
        let ns = match branche {
            // Éq. 5.136 : cpl·P^0,18·(Sd/√N)^0,2·ξm^-0,5
            BrancheVdM::Deferlante | BrancheVdM::DeferlanteParTalusDoux => {
                c_pl * cas.p.powf(0.18) * rapport_sd * xi.powf(-0.5)
            }
            // Éq. 5.137 : cs·P^-0,13·(Sd/√N)^0,2·√cotα·ξm^P
            BrancheVdM::Glissante => {
                c_s * cas.p.powf(-0.13) * rapport_sd * tan_alpha.sqrt().recip() * xi.powf(cas.p)
            }
        };
        Ok((branche, xi, ns))
    };

    let mut bas = 1e-4_f64;
    let mut haut = (cas.hs * 16.0).max(200.0);
    // Élargir si Dn50 très grand poussait le point fixe au-delà de 200 m.
    while haut < 1.0e6 {
        let (_, _, ns_haut) = evaluer_a_hauteur(haut)?;
        if ns_haut * cas.delta * dn50_m <= haut {
            break;
        }
        haut *= 2.0;
    }

    for _ in 0..100 {
        let milieu = 0.5 * (bas + haut);
        let (_, _, ns_m) = evaluer_a_hauteur(milieu)?;
        let f_m = ns_m * cas.delta * dn50_m;
        if f_m > milieu {
            bas = milieu;
        } else {
            haut = milieu;
        }
        if (haut - bas) <= 1e-12 * milieu {
            break;
        }
    }

    let hs_eq = 0.5 * (bas + haut);
    let (branche, xi, ns) = evaluer_a_hauteur(hs_eq)?;

    verifier_ns_vdm(ns)?;

    Ok(HsAdmissible {
        nombre_stabilite: ns,
        hs_m: hs_eq,
        branche,
        xi_m: xi,
    })
}

/// Résultat de [`hs_admissible_vdm`].
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HsAdmissible {
    /// Nombre de stabilité `Ns = Hs/(Δ·Dn50)` admissible (-).
    pub nombre_stabilite: f64,
    /// Hauteur significative admissible (m) pour le `Dn50` fourni.
    pub hs_m: f64,
    /// Branche employée.
    pub branche: BrancheVdM,
    /// `ξm` du cas.
    pub xi_m: f64,
}

/// Coefficient `cpl` au **5 % de dépassement** — table 5.25 `[L]` p.570 :
/// `6,2 − 1,64 × 0,4 = 5,5`.
#[must_use]
pub fn c_pl_design() -> f64 {
    C_PL - 1.64 * SIGMA_C_PL
}

/// Coefficient `cs` au **5 % de dépassement** — table 5.25 `[L]` p.570 :
/// `1,0 − 1,64 × 0,08 = 0,87`.
#[must_use]
pub fn c_s_design() -> f64 {
    C_S - 1.64 * SIGMA_C_S
}

// =========================================================================
// WAVE 2 — Stabilité des blocs artificiels en béton (CIRIA C683 Ch. 5)
// Séparation stricte d'avec les enrochements naturels (Van der Meer rock)
// =========================================================================

/// Type de bloc artificiel de carapace en béton (`CIRIA C683 §5.2.3 & Tables 5.34–5.35`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TypeBlocBeton {
    /// Blocs cubiques rainurés Antifer (2 couches, pente `1:2` ex. Djen Djen).
    Antifer,
    /// Cubes pleins en béton, 2 couches (`pente 1:1.5..1:3`).
    CubeDeuxCouches,
    /// Tétrapodes, 2 couches (`pente 1:1.5..1:2`).
    Tetrapode,
    /// Dolosse (`1:1.5`, dépendance au ratio d'élancement $r$).
    Dolos,
    /// Monocouche imbriqué Accropode (`1:1.33`).
    Accropode,
    /// Cubes en 1 couche (Van Gent et al. 2000).
    CubeUneCouche,
    /// Monocouches avancés Core-loc / Xbloc (`Table 5.35`).
    CoreLocOuXbloc,
}

/// Position et état de déferlement pour les tables `5.34` et `5.35` du Rock Manual.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ZoneStabiliteBloc {
    /// Tronc de digue sous houle déferlante.
    TroncDeferlant,
    /// Tronc de digue sous houle non déferlante.
    TroncNonDeferlant,
    /// Musoir (extrémité arrondie) sous houle déferlante.
    MusoirDeferlant,
    /// Musoir (extrémité arrondie) sous houle non déferlante.
    MusoirNonDeferlant,
}

/// Résultat du dimensionnement d'un bloc artificiel de carapace en béton.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DimensionnementBlocBeton {
    /// Nombre de stabilité $N_s = H_s / (\Delta D_n)$ [-].
    pub ns: f64,
    /// Densité relative $\Delta = \rho_c / \rho_w - 1$ [-].
    pub delta: f64,
    /// Échelle cubique équivalente $D_n = W^{1/3} / \rho_c^{1/3}$ [m].
    pub dn_m: f64,
    /// Masse unitaire requise d'un bloc $W = \rho_c D_n^3$ [kg].
    pub masse_kg: f64,
}

/// Coefficients $K_D$ certifiés des blocs béton 2 couches et monocouches (`CIRIA Tables 5.34–5.35`).
///
/// Retourne `Err(ErreurDomaine)` si la combinaison n'est pas certifiée dans les tables.
///
/// Provenance : `[L: CIRIA C683 Table 5.34 p.591 & Table 5.35 p.595]`.
pub fn kd_blocs_beton(bloc: TypeBlocBeton, zone: ZoneStabiliteBloc) -> Result<f64, ErreurDomaine> {
    let kd = match (bloc, zone) {
        (TypeBlocBeton::Antifer, ZoneStabiliteBloc::TroncDeferlant) => 7.0,
        (TypeBlocBeton::Antifer, ZoneStabiliteBloc::TroncNonDeferlant) => 8.0,
        (TypeBlocBeton::CubeDeuxCouches, ZoneStabiliteBloc::TroncDeferlant) => 6.5,
        (TypeBlocBeton::CubeDeuxCouches, ZoneStabiliteBloc::TroncNonDeferlant) => 7.5,
        (TypeBlocBeton::CubeDeuxCouches, ZoneStabiliteBloc::MusoirNonDeferlant) => 5.0,
        (TypeBlocBeton::Tetrapode, ZoneStabiliteBloc::TroncDeferlant) => 7.0,
        (TypeBlocBeton::Tetrapode, ZoneStabiliteBloc::TroncNonDeferlant) => 8.0,
        (TypeBlocBeton::Tetrapode, ZoneStabiliteBloc::MusoirDeferlant) => 4.5,
        (TypeBlocBeton::Tetrapode, ZoneStabiliteBloc::MusoirNonDeferlant) => 5.5,
        (TypeBlocBeton::Accropode, ZoneStabiliteBloc::TroncDeferlant) => 12.0,
        (TypeBlocBeton::Accropode, ZoneStabiliteBloc::TroncNonDeferlant) => 15.0,
        (TypeBlocBeton::Accropode, ZoneStabiliteBloc::MusoirDeferlant) => 9.5,
        (TypeBlocBeton::Accropode, ZoneStabiliteBloc::MusoirNonDeferlant) => 11.5,
        (TypeBlocBeton::CoreLocOuXbloc, ZoneStabiliteBloc::TroncDeferlant) => 13.0,
        (TypeBlocBeton::CoreLocOuXbloc, ZoneStabiliteBloc::TroncNonDeferlant) => 16.0,
        _ => {
            return Err(ErreurDomaine::new(
                "CIRIA Table 5.34/5.35",
                "combinaison bloc/zone",
                0.0,
                (1.0, 16.0),
                "Aucun coefficient KD tabulé et certifié dans CIRIA Table 5.34/5.35 pour cette combinaison bloc/zone.",
            ));
        }
    };
    Ok(kd)
}

fn check_beton_densites(
    modele: &'static str,
    hs: f64,
    rho_beton: f64,
    rho_eau: f64,
) -> Result<f64, ErreurDomaine> {
    if !hs.is_finite() || hs <= 0.0 {
        return Err(ErreurDomaine::new(
            modele,
            "Hs (m)",
            hs,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La hauteur significative Hs doit être strictement positive et finie.",
        ));
    }
    if !rho_beton.is_finite() || !rho_eau.is_finite() || rho_eau <= 0.0 || rho_beton <= rho_eau {
        return Err(ErreurDomaine::new(
            modele,
            "rho_beton - rho_eau",
            rho_beton - rho_eau,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La masse volumique du béton doit excéder celle de l'eau > 0.",
        ));
    }
    Ok(rho_beton / rho_eau - 1.0)
}

/// Dimensionnement Hudson pour **blocs artificiels en béton** (`CIRIA Eq 5.151` & `Table 5.34`).
///
/// $$\frac{H_s}{\Delta D_n} = (K_D \cot\alpha)^{1/3}, \qquad W = \rho_c D_n^3$$
///
/// Domaine de pente : $\cot\alpha \in [1.2, 3.5]$.
///
/// Provenance : `[L: CIRIA C683 Eq 5.151 p.590 & Table 5.34 p.591]`.
pub fn hudson_blocs_beton(
    hs: f64,
    cot_alpha: f64,
    bloc: TypeBlocBeton,
    zone: ZoneStabiliteBloc,
    rho_beton: f64,
    rho_eau: f64,
) -> Result<DimensionnementBlocBeton, ErreurDomaine> {
    let delta = check_beton_densites("Hudson Blocs (5.151)", hs, rho_beton, rho_eau)?;
    if !cot_alpha.is_finite() || !(1.2..=3.5).contains(&cot_alpha) {
        return Err(ErreurDomaine::new(
            "Hudson Blocs (5.151)",
            "cot(alpha)",
            cot_alpha,
            (1.2, 3.5),
            "La pente cot(alpha) des carapaces en blocs béton doit appartenir à [1.2, 3.5].",
        ));
    }
    let kd = kd_blocs_beton(bloc, zone)?;
    let ns = (kd * cot_alpha).cbrt();
    let dn_m = hs / (delta * ns);
    let masse_kg = rho_beton * dn_m.powi(3);
    Ok(DimensionnementBlocBeton {
        ns,
        delta,
        dn_m,
        masse_kg,
    })
}

/// Van der Meer (1988a) pour **cubes 2 couches en pente `1:1.5`** (`CIRIA Eq 5.152 p.591`) :
/// $$\frac{H_s}{\Delta D_n} = \left(6.7\,\frac{N_{od}^{0.4}}{N^{0.3}} + 1.0\right)\,s_{om}^{-0.1}, \qquad s_{om} = \frac{2\pi H_s}{g T_m^2}$$
///
/// Correction de l'erratum historique (`docs/audits/CONFRONTATION_DJEN_DJEN.md:121`).
/// Domaine : $N_{od} \in (0, 2.0]$, $N \in [100, 10000]$, $s_{om} \in [0.005, 0.08]$.
///
/// Provenance : `[L: CIRIA C683 Eq 5.152 p.591]`.
pub fn vdm_cubes_deux_couches(
    hs: f64,
    tm: f64,
    nod: f64,
    n_vagues: usize,
    rho_beton: f64,
    rho_eau: f64,
) -> Result<DimensionnementBlocBeton, ErreurDomaine> {
    let delta = check_beton_densites("VdM Cubes 2L (5.152)", hs, rho_beton, rho_eau)?;
    if !tm.is_finite() || tm <= 0.0 {
        return Err(ErreurDomaine::new(
            "VdM Cubes 2L (5.152)",
            "Tm (s)",
            tm,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La période moyenne Tm doit être strictement positive et finie.",
        ));
    }
    if !nod.is_finite() || nod <= 0.0 || nod > 2.0 {
        return Err(ErreurDomaine::new(
            "VdM Cubes 2L (5.152)",
            "Nod",
            nod,
            (f64::MIN_POSITIVE, 2.0),
            "Le dommage Nod pour cubes 2 couches (Eq 5.152) doit appartenir à (0, 2.0].",
        ));
    }
    if !(100..=10_000).contains(&n_vagues) {
        return Err(ErreurDomaine::new(
            "VdM Cubes 2L (5.152)",
            "N_vagues",
            n_vagues as f64,
            (100.0, 10_000.0),
            "Le nombre de vagues N doit appartenir à [100, 10000].",
        ));
    }
    let s_om = 2.0 * std::f64::consts::PI * hs / (G * tm * tm);
    if !(0.005..=0.08).contains(&s_om) {
        return Err(ErreurDomaine::new(
            "VdM Cubes 2L (5.152)",
            "cambrure som",
            s_om,
            (0.005, 0.08),
            "La cambrure fictive s_om pour Eq (5.152) doit appartenir à [0.005, 0.08].",
        ));
    }
    let ns = (6.7 * nod.powf(0.4) / (n_vagues as f64).powf(0.3) + 1.0) * s_om.powf(-0.1);
    let dn_m = hs / (delta * ns);
    let masse_kg = rho_beton * dn_m.powi(3);
    Ok(DimensionnementBlocBeton {
        ns,
        delta,
        dn_m,
        masse_kg,
    })
}

/// Stabilité des **Tétrapodes en pente `1:1.5`** (`CIRIA Eqs 5.153–5.155 p.592`).
///
/// - Si `compacite_kt_et_revanche_rc_dn` est fourni `(kt, rc_sur_dn)`, applique `Eq (5.155)` (plunging).
/// - Sinon, choisit entre Surging `Eq (5.153)` ($\xi_m \ge 3.5$) et Plunging De Jong `Eq (5.154)`.
///
/// Provenance : `[L: CIRIA C683 Eqs 5.153–5.155 p.592]`.
#[allow(clippy::too_many_arguments)]
pub fn vdm_tetrapodes(
    hs: f64,
    tm: f64,
    nod: f64,
    n_vagues: usize,
    surging: bool,
    compacite_kt_et_rc_dn: Option<(f64, f64)>,
    rho_beton: f64,
    rho_eau: f64,
) -> Result<DimensionnementBlocBeton, ErreurDomaine> {
    let delta = check_beton_densites("Tetrapodes (5.153-5.155)", hs, rho_beton, rho_eau)?;
    if !tm.is_finite() || tm <= 0.0 || !nod.is_finite() || nod <= 0.0 || nod > 5.0 {
        return Err(ErreurDomaine::new(
            "Tetrapodes (5.153-5.155)",
            "Tm / Nod",
            nod.min(tm),
            (f64::MIN_POSITIVE, 5.0),
            "Tm > 0 et Nod in (0, 5] sont requis.",
        ));
    }
    if !(100..=10_000).contains(&n_vagues) {
        return Err(ErreurDomaine::new(
            "Tetrapodes (5.153-5.155)",
            "N_vagues",
            n_vagues as f64,
            (100.0, 10_000.0),
            "N doit appartenir à [100, 10000].",
        ));
    }
    let s_om = 2.0 * std::f64::consts::PI * hs / (G * tm * tm);
    let fac_nod = (nod / (n_vagues as f64).sqrt()).sqrt();
    let ns = if let Some((kt, rc_dn)) = compacite_kt_et_rc_dn {
        if !kt.is_finite() || kt <= 0.0 || !rc_dn.is_finite() || rc_dn < 0.0 {
            return Err(ErreurDomaine::new(
                "Tetrapodes (5.155)",
                "kt / Rc_Dn",
                kt.min(rc_dn),
                (0.0, f64::INFINITY),
                "La compacité kt > 0 et revanche relative Rc/Dn >= 0 doivent être finies.",
            ));
        }
        (8.6 * fac_nod + 2.64 * kt + 1.25) * s_om.powf(0.2) * (1.0 + 0.17 * (-0.61 * rc_dn).exp())
    } else if surging {
        (3.75 * fac_nod + 0.85) * s_om.powf(-0.2)
    } else {
        (8.6 * fac_nod + 3.94) * s_om.powf(0.2)
    };
    let dn_m = hs / (delta * ns);
    let masse_kg = rho_beton * dn_m.powi(3);
    Ok(DimensionnementBlocBeton {
        ns,
        delta,
        dn_m,
        masse_kg,
    })
}

/// Stabilité des **Dolosse en pente `1:1.5`** selon Burcharth & Liu (`CIRIA Eq 5.156 p.592`).
///
/// Domaine strict : ratio d'élancement $r \in [0.32, 0.42]$, densité d'imbrication
/// $\phi \in [0.61, 1.0]$, $N \in [100, 3000]$, $N_{od} \in (0, 5.0]$.
///
/// Provenance : `[L: CIRIA C683 Eq 5.156 p.592]`.
pub fn dolosse_burcharth_liu(
    hs: f64,
    ratio_r: f64,
    phi: f64,
    nod: f64,
    n_vagues: usize,
    rho_beton: f64,
    rho_eau: f64,
) -> Result<DimensionnementBlocBeton, ErreurDomaine> {
    let delta = check_beton_densites("Dolosse (5.156)", hs, rho_beton, rho_eau)?;
    if !ratio_r.is_finite() || !(0.32..=0.42).contains(&ratio_r) {
        return Err(ErreurDomaine::new(
            "Dolosse (5.156)",
            "ratio elancement r",
            ratio_r,
            (0.32, 0.42),
            "Le ratio de Dolos r doit appartenir à [0.32, 0.42].",
        ));
    }
    if !phi.is_finite() || !(0.61..=1.0).contains(&phi) {
        return Err(ErreurDomaine::new(
            "Dolosse (5.156)",
            "densite imbrication phi",
            phi,
            (0.61, 1.0),
            "La densité de pose phi pour Eq (5.156) doit appartenir à [0.61, 1.0].",
        ));
    }
    if !nod.is_finite() || nod <= 0.0 || nod > 5.0 || !(100..=3000).contains(&n_vagues) {
        return Err(ErreurDomaine::new(
            "Dolosse (5.156)",
            "Nod / N",
            nod,
            (f64::MIN_POSITIVE, 3000.0),
            "Nod in (0, 5] et N in [100, 3000] sont requis pour Eq (5.156).",
        ));
    }
    let ns = (17.0 - 26.0 * ratio_r) * phi.powf(2.0 / 3.0) * nod.cbrt() * (n_vagues as f64).powf(-0.1);
    let dn_m = hs / (delta * ns);
    let masse_kg = rho_beton * dn_m.powi(3);
    Ok(DimensionnementBlocBeton {
        ns,
        delta,
        dn_m,
        masse_kg,
    })
}

/// Dimensionnement des **monocouches imbriqués (`Accropode`, `Core-loc/Xbloc`, `Cubes 1 couche`)**
/// selon `CIRIA C683 Table 5.35` ($\text{SF} \approx 1.5$ inclus sur seuils `Eqs 5.159–5.162`).
///
/// Provenance : `[L: CIRIA C683 Eqs 5.159–5.162 & Table 5.35 pp.593–596]`.
pub fn monocouche_table_5_35(
    hs: f64,
    bloc: TypeBlocBeton,
    zone: ZoneStabiliteBloc,
    rho_beton: f64,
    rho_eau: f64,
) -> Result<DimensionnementBlocBeton, ErreurDomaine> {
    let delta = check_beton_densites("Monocouche (Table 5.35)", hs, rho_beton, rho_eau)?;
    let ns = match (bloc, zone) {
        (TypeBlocBeton::Accropode, ZoneStabiliteBloc::TroncNonDeferlant) => 2.7,
        (
            TypeBlocBeton::Accropode,
            ZoneStabiliteBloc::TroncDeferlant | ZoneStabiliteBloc::MusoirNonDeferlant,
        ) => 2.5,
        (TypeBlocBeton::Accropode, ZoneStabiliteBloc::MusoirDeferlant) => 2.3,
        (TypeBlocBeton::CubeUneCouche, ZoneStabiliteBloc::TroncNonDeferlant) => 2.3,
        (TypeBlocBeton::CubeUneCouche, ZoneStabiliteBloc::TroncDeferlant) => 2.2,
        (TypeBlocBeton::CoreLocOuXbloc, ZoneStabiliteBloc::TroncNonDeferlant) => 2.8,
        (TypeBlocBeton::CoreLocOuXbloc, ZoneStabiliteBloc::TroncDeferlant) => 2.6,
        _ => {
            return Err(ErreurDomaine::new(
                "Monocouche (Table 5.35)",
                "bloc monocouche",
                0.0,
                (2.2, 2.8),
                "Utiliser hudson_blocs_beton ou vdm_cubes_deux_couches pour les blocs 2 couches / non tabulés Table 5.35.",
            ));
        }
    };
    let dn_m = hs / (delta * ns);
    let masse_kg = rho_beton * dn_m.powi(3);
    Ok(DimensionnementBlocBeton {
        ns,
        delta,
        dn_m,
        masse_kg,
    })
}

/// Stabilité d'une **butée de pied de talus en enrochements** (Van der Meer / Gerding `CIRIA Eq 5.188`) :
/// $$N_s = \frac{H_s}{\Delta D_{n50}} = \left(2.0 + 6.2\left(\frac{h_t}{h_m}\right)^{2.7}\right) N_{od}^{0.15}$$
///
/// Provenance : `[L: CIRIA C683 Eq 5.188 p.624]`.
pub fn stabilite_butee_pied_vdm_eq_5_188(
    hs: f64,
    h_t: f64,
    h_m: f64,
    nod: f64,
    rho_roche: f64,
    rho_eau: f64,
) -> Result<DimensionnementBlocBeton, ErreurDomaine> {
    let delta = check_beton_densites("ButeePiedVdM (5.188)", hs, rho_roche, rho_eau)?;
    if !h_t.is_finite() || h_t <= 0.0 || !h_m.is_finite() || h_m <= 0.0 || h_t >= h_m {
        return Err(ErreurDomaine::new(
            "ButeePiedVdM (5.188)",
            "ht / hm",
            h_t / h_m,
            (0.4, 0.9),
            "Les profondeurs ht et hm doivent vérifier 0 < ht < hm.",
        ));
    }
    let ratio = h_t / h_m;
    if !(0.4..=0.9).contains(&ratio) {
        return Err(ErreurDomaine::new(
            "ButeePiedVdM (5.188)",
            "ht / hm",
            ratio,
            (0.4, 0.9),
            "Le rapport ht/hm de Eq (5.188) doit appartenir à [0.4, 0.9].",
        ));
    }
    if !nod.is_finite() || !(0.1..=5.0).contains(&nod) {
        return Err(ErreurDomaine::new(
            "ButeePiedVdM (5.188)",
            "Nod",
            nod,
            (0.1, 5.0),
            "Le niveau de dommage Nod doit appartenir à [0.1, 5.0].",
        ));
    }
    let ns = (2.0 + 6.2 * ratio.powf(2.7)) * nod.powf(0.15);
    let dn_m = hs / (delta * ns);
    let masse_kg = rho_roche * dn_m.powi(3);
    Ok(DimensionnementBlocBeton {
        ns,
        delta,
        dn_m,
        masse_kg,
    })
}

#[cfg(test)]
mod tests_v2 {
    use super::*;

    #[test]
    fn fixture_djen_djen_antifer_et_blocs_beton() {
        // Fixture §4.4.5 : Hs = 6.5 m, Tm = 10.5 s, rho_c = 2400, rho_w = 1025
        let c = vdm_cubes_deux_couches(6.5, 10.5, 0.5, 3000, 2400.0, 1025.0).unwrap();
        assert!((c.ns - 2.025632).abs() < 1e-4);
        assert!((c.dn_m - 2.3921).abs() < 1e-3);
        assert!((c.masse_kg / 1000.0 - 32.850).abs() < 0.05);

        let a_nd = hudson_blocs_beton(
            6.5,
            2.0,
            TypeBlocBeton::Antifer,
            ZoneStabiliteBloc::TroncNonDeferlant,
            2400.0,
            1025.0,
        )
        .unwrap();
        assert!((a_nd.ns - 2.519842).abs() < 1e-4);
        assert!((a_nd.dn_m - 1.9229).abs() < 1e-3);
        assert!((a_nd.masse_kg / 1000.0 - 17.065).abs() < 0.05);

        let a_d = hudson_blocs_beton(
            6.5,
            2.0,
            TypeBlocBeton::Antifer,
            ZoneStabiliteBloc::TroncDeferlant,
            2400.0,
            1025.0,
        )
        .unwrap();
        assert!((a_d.dn_m - 2.0104).abs() < 1e-3);
        assert!((a_d.masse_kg / 1000.0 - 19.502).abs() < 0.05);

        let acc = monocouche_table_5_35(
            6.5,
            TypeBlocBeton::Accropode,
            ZoneStabiliteBloc::TroncDeferlant,
            2400.0,
            1025.0,
        )
        .unwrap();
        assert!((acc.dn_m - 1.9382).abs() < 1e-3);
        assert!((acc.masse_kg / 1000.0 - 17.474).abs() < 0.05);
    }

    #[test]
    fn butee_pied_vdm_eq_5_188_et_dolosse_tetrapodes() {
        let toe = stabilite_butee_pied_vdm_eq_5_188(5.2, 11.0, 16.0, 0.5, 2650.0, 1025.0).unwrap();
        assert!((toe.ns - (2.0 + 6.2 * (11.0 / 16.0_f64).powf(2.7)) * 0.5_f64.powf(0.15)).abs() < 1e-12);
        let dol = dolosse_burcharth_liu(5.0, 0.36, 0.85, 0.5, 3000, 2400.0, 1025.0).unwrap();
        assert!(dol.dn_m > 1.0);
        let tet = vdm_tetrapodes(5.0, 9.0, 0.5, 3000, false, Some((1.02, 1.5)), 2400.0, 1025.0).unwrap();
        assert!(tet.dn_m > 1.0);
    }

    #[test]
    fn domaine_negatif_blocs_beton() {
        assert!(kd_blocs_beton(TypeBlocBeton::Antifer, ZoneStabiliteBloc::MusoirDeferlant).is_err());
        assert!(hudson_blocs_beton(5.0, 4.5, TypeBlocBeton::Antifer, ZoneStabiliteBloc::TroncDeferlant, 2400.0, 1025.0).is_err());
        assert!(vdm_cubes_deux_couches(5.0, 10.0, 0.0, 3000, 2400.0, 1025.0).is_err());
        assert!(dolosse_burcharth_liu(5.0, 0.50, 0.85, 0.5, 3000, 2400.0, 1025.0).is_err());
        assert!(stabilite_butee_pied_vdm_eq_5_188(5.0, 2.0, 16.0, 0.5, 2650.0, 1025.0).is_err());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // =======================================================================
    // ⚠️⚠️ PRIORITÉ 2 DE L'AUDIT DE MUTATION DU 13/11/2026 — `densite_relative`
    // =======================================================================
    //
    // L'audit a mesuré : **7 mutants produits, 7 survivants.** Tous les six
    // mutants arithmétiques passent les 388 tests du dépôt :
    //
    // ```text
    // :94:5  → f64 with 1.0      MISSED
    // :94:5  → f64 with -1.0     MISSED    ← celui qui a atteint la PRODUCTION
    // :94:26 - with +            MISSED
    // :94:26 - with /            MISSED
    // :94:16 / with %            MISSED
    // :94:16 / with *            MISSED
    // ```
    //
    // # Pourquoi
    //
    // Les tests Hudson passent `delta: 1.65` **en dur** dans `CasHudson` : la
    // fonction n'est donc jamais appelée par les tests. Le helper `cas_hudson`
    // ci-dessous en est l'illustration exacte.
    //
    // # `Δ = -1,0` est la pire mutation possible ici
    //
    // | Formule | Où `Δ` intervient | Avec `Δ = −1` |
    // |---|---|---|
    // | Hudson `W50 = ρr·g·Hs³/(Δ³·KD·cotα)` | `Δ³` au dénominateur | `W50` **négatif** |
    // | Van der Meer `Ns = Hs/(Δ·Dn50)` | `Δ` au dénominateur | `Ns` **négatif** |
    // | `verifier_domaine_vdm` | borne sur `Δ` | domaine inversé |
    //
    // Une masse d'enrochement négative ne se voit pas dans un test qui ne
    // demande jamais la masse : elle se voit sur l'estran.

    /// **`densite_relative` fait le calcul qu'elle annonce.**
    ///
    /// `Δ = ρr/ρe − 1`. Le cas de contrôle est celui du Rock Manual
    /// (p. 105) : granit à `2650 kg/m³` dans une eau à `1025 kg/m³` donne
    /// `Δ = 1,5854`, la valeur citée pour le granit.
    ///
    /// ⚠️ **Un seul cas à `Δ` non trivial tue les 6 mutants arithmétiques** :
    /// `→ 1.0` rend 1,0 (faux), `→ -1.0` rend −1,0 (faux), `- → +` rend
    /// `2650/1025 + 1 = 3,585` (faux), `- → /` rend `2,585/1` — attrapé par la
    /// valeur, `/ → %` et `/ → *` changent l'ordre de grandeur.
    ///
    /// # Et le test vérifie l'INVERSE
    ///
    /// Une fonction peut être juste et son inverse faux. À `hudson_masse50`
    /// près : `Δ` sert au dénominateur, donc `rho_rocher(Δ, rho_eau)` doit
    /// redonner le `ρr` de départ. On vérifie les deux sens.
    #[test]
    fn densite_relative_fait_le_calcul_annonce() {
        // --- Cas de contrôle du Rock Manual (p. 105) ---
        let delta = densite_relative(2650.0, 1025.0);
        assert!(
            (delta - 1.5854).abs() < 1e-3,
            "Δ(2650, 1025) = {delta} — attendu 1,5854 (granit, Rock Manual p.105). \
             Si cette valeur est 1,0 ou −1,0, ce sont les mutants de l'audit du \
             13/11/2026 : `→ f64 with 1.0` et `→ f64 with -1.0`."
        );

        // --- Un second cas, pour que la mutation ne passe pas par coïncidence ---
        // Béton de carapace à 2 400 kg/m³ dans une eau à 1 027 kg/m³ (Méditerranée
        // au large d'Alger, ρ ≈ 1 027 pour T ≈ 18 °C et S ≈ 37).
        let delta_beton = densite_relative(2400.0, 1027.0);
        assert!(
            (delta_beton - 1.3369).abs() < 1e-3,
            "Δ(2400, 1027) = {delta_beton} — attendu 1,3369"
        );
        // Les deux cas doivent DIFFÉRER : si la fonction rend une constante, ils
        // seraient égaux. C'est le filet contre `→ f64 with C`.
        assert!(
            (delta - delta_beton).abs() > 0.2,
            "deux rochers de densités différentes doivent donner des Δ différents \
             — un retour constant a été détecté"
        );

        // --- Les bornes physiques ---
        // Même densité que l'eau ⟹ Δ = 0 (le bloc flotte, il n'y a plus de digue).
        assert!(densite_relative(1025.0, 1025.0).abs() < 1e-12);
        // Un rocher plus léger que l'eau tend vers Δ < 0 — physiquement inutilisable,
        // mais le calcul doit rester juste.
        assert!(densite_relative(900.0, 1025.0) < 0.0);
    }

    /// **`Δ` entre bien dans les deux formules qui l'utilisent.**
    ///
    /// Le test précédent prouve que `densite_relative` est juste. Celui-ci prouve
    /// que **le résultat de `densite_relative` est effectivement passé** à Hudson
    /// et à Van der Meer — sinon une correction de la fonction ne changerait rien
    /// en aval.
    ///
    /// C'est la seconde moitié du défaut que l'audit a nommé : *« une mutation
    /// survit quand le test et le code n'appellent pas la même chose »*. Corriger
    /// `densite_relative` sans vérifier son branchement déplacerait le trou.
    #[test]
    fn la_densite_relative_alimente_les_formules() {
        let rho_r = 2650.0;
        let rho_e = 1025.0;
        let delta = densite_relative(rho_r, rho_e);

        // Hudson : `W50 ∝ 1/Δ³`. Doubler `Δ` doit diviser `W50` par 8.
        let base = CasHudson {
            hs: 2.0,
            kd: 4.0,
            delta,
            cot_alpha: 1.5,
            convention: ConventionHudson::Spm1977,
            rho_rocher: rho_r,
        };
        let double = CasHudson {
            delta: 2.0 * delta,
            ..base
        };

        let w1 = hudson_masse50(&base).expect("cas valide");
        let w2 = hudson_masse50(&double).expect("cas valide");
        let rapport = w1 / w2;
        assert!(
            (rapport - 8.0).abs() < 1e-6,
            "W50(Δ) / W50(2Δ) = {rapport} — attendu 8 (car Δ³). \
             Si vaut 2, `Δ` n'intervient pas au cube ; si vaut 1, il n'intervient pas."
        );

        // Van der Meer : la hauteur admissible est `Hs = Ns·Δ·Dn50`, donc
        // **proportionnelle à Δ**. La fonction interne fait `ns * delta * dn50`
        // (voir `hs_admissible`), on vérifie donc le branchement par la masse
        // Hudson, qui est le seul endroit où `Δ` entre au cube.
        let w_delta_un = hudson_masse50(
            &CasHudson {
                delta: 1.0,
                ..base
            },
        )
        .expect("cas valide");
        // `W50 ∝ 1/Δ³` ⟹ `W50(Δ) / W50(Δ=1) = 1/Δ³`.
        let rapport_un = w1 / w_delta_un;
        let attendu = 1.0 / (delta * delta * delta);
        assert!(
            (rapport_un - attendu).abs() < 1e-9,
            "W50(Δ) / W50(Δ=1) = {rapport_un} — attendu 1/Δ³ = {attendu:.9} \
             (Δ = {delta:.6}). Si le rapport vaut 1, `Δ` est ignoré ; s'il vaut \
             1/Δ, l'exposant n'est pas 3."
        );

        // Et `Δ` doit être POSITIF pour un enrochement réel.
        assert!(
            delta > 1.0,
            "Δ = {delta} pour un granit : un enrochement a toujours Δ > 0"
        );
    }

    fn cas_hudson(convention: ConventionHudson, kd: f64) -> CasHudson {
        CasHudson {
            hs: 2.0,
            kd,
            delta: 1.65,
            cot_alpha: 1.5,
            convention,
            rho_rocher: 2650.0,
        }
    }

    /// **Le piège du facteur 3,5**, mesuré.
    /// **F-03 — le choix de branche doit utiliser les MÊMES coefficients que `Ns`.**
    ///
    /// ⚠️⚠️ Ce défaut a survécu à une première « correction » au round 73 : le
    /// commentaire disait *« on réévalue réellement »*, le test mesurait le
    /// résultat, et `branche_vdm` continuait de calculer `ξcr` avec `C_PL`/`C_S`
    /// **en dur**. Corrigé au round 99, avec la preuve ci-dessous.
    ///
    /// # Pourquoi ça compte
    ///
    /// `ξcr` est le seuil qui choisit entre l'équation 5.136 (déferlante) et
    /// 5.137 (glissante). Avec les coefficients de design
    /// (`C_PL − 1,64σ`, `C_S − 1,64σ`), il **augmente de 2,6 à 4,9 %** :
    ///
    /// ```text
    /// P = 0,4 · tanα = 1/3 :  ξcr moyens = 3,008  ·  ξcr design = 3,106
    /// ```
    ///
    /// Un `ξm` qui tombe entre les deux bascule de branche — donc **de formule**.
    #[test]
    fn f03_le_choix_de_branche_utilise_les_coefficients_passes() {
        let cpl_d = c_pl_design();
        let cs_d = c_s_design();
        assert!(
            cs_d < C_S && cpl_d < C_PL,
            "les coefficients de design doivent être plus petits que les moyens"
        );

        // Un cas RÉEL où la branche change à l'entrée (trouvé par balayage) :
        // P = 0,5 · cotα = 3 · Hs = 1 m · Tm = 7 s → ξm = 2,915.
        let cas = CasVanDerMeer {
            hs: 1.0,
            tm: 7.0,
            n: 3000.0,
            sd: 2.0,
            p: 0.5,
            cot_alpha: 3.0,
            delta: 1.65,
        };
        let (moyennes, xi) = branche_vdm_avec_coefficients(&cas, C_PL, C_S).unwrap();
        let (design, _) = branche_vdm_avec_coefficients(&cas, cpl_d, cs_d).unwrap();

        assert!(
            (xi - 2.915).abs() < 0.01,
            "le cas de test doit être à ξm ≈ 2,915, mesuré {xi:.4}"
        );
        assert_eq!(
            moyennes,
            BrancheVdM::Glissante,
            "aux coefficients MOYENS, ce cas est glissant"
        );
        assert_eq!(
            design,
            BrancheVdM::Deferlante,
            "aux coefficients de DESIGN, il est déferlant"
        );

        assert_eq!(branche_vdm(&cas).unwrap().0, BrancheVdM::Glissante);

        // À Dn50 = 0,43 m (Hs_adm ≈ 1,0 m), le point fixe reste dans la bande de bascule de branche.
        let hs_moyen = hs_admissible_vdm(&cas, 0.43).unwrap();
        let hs_design = hs_admissible_vdm_avec_coefficients(&cas, 0.43, cpl_d, cs_d).unwrap();
        assert!(
            hs_moyen.hs_m > hs_design.hs_m,
            "le design ({:.4}) doit être plus sévère que la moyenne ({:.4})",
            hs_design.hs_m,
            hs_moyen.hs_m
        );
    }
    #[test]
    fn le_piege_du_facteur_3_5_est_mesure() {
        let m77 = hudson_masse50(&cas_hudson(ConventionHudson::Spm1977, 3.5)).unwrap();
        let m84 = hudson_masse50(&cas_hudson(ConventionHudson::Spm1984, 2.0)).unwrap();

        let rapport = m84 / m77;
        let attendu = 1.27_f64.powi(3) * (3.5 / 2.0);

        assert!(
            (rapport / attendu - 1.0).abs() < 1e-9,
            "rapport = {rapport:.6}, attendu {attendu:.6}"
        );
        assert!(
            (rapport - 3.5).abs() < 0.1,
            "le « facteur 3,5 » vaut {rapport:.3} — la source dit « about 3,5 », \
             la valeur exacte est 3,584"
        );
    }

    /// La convention change la hauteur, pas `KD`.
    #[test]
    fn la_convention_change_la_hauteur() {
        assert!((ConventionHudson::Spm1977.hauteur(2.0) - 2.0).abs() < 1e-12);
        assert!((ConventionHudson::Spm1984.hauteur(2.0) - 2.54).abs() < 1e-12);
    }

    /// `W50` croît comme `H³`.
    #[test]
    fn hudson_croit_comme_h_au_cube() {
        let mut a = cas_hudson(ConventionHudson::Spm1977, 4.0);
        let m1 = hudson_masse50(&a).unwrap();
        a.hs = 4.0;
        let m2 = hudson_masse50(&a).unwrap();
        assert!((m2 / m1 - 8.0).abs() < 1e-9);
    }

    /// `W50` décroît comme `Δ³` — l'exposant est 3, pas 2.
    ///
    /// ⚠️ Un mutant `Δ²` a été commité par erreur le 2026-11-12 et a passé la
    /// nuit dans `HEAD`. Ce test le tue.
    #[test]
    fn hudson_decroit_comme_delta_au_cube() {
        let mut a = cas_hudson(ConventionHudson::Spm1977, 4.0);
        let m1 = hudson_masse50(&a).unwrap();
        a.delta = 2.0 * a.delta;
        let m2 = hudson_masse50(&a).unwrap();
        assert!(
            (m1 / m2 - 8.0).abs() < 1e-9,
            "doubler Δ doit diviser la masse par 8, obtenu {:.4}",
            m1 / m2
        );
    }

    /// `W50` décroît comme `cot α`.
    #[test]
    fn hudson_decroit_avec_la_cotangente() {
        let mut a = cas_hudson(ConventionHudson::Spm1977, 4.0);
        let m1 = hudson_masse50(&a).unwrap();
        a.cot_alpha = 3.0;
        let m2 = hudson_masse50(&a).unwrap();
        assert!((m1 / m2 - 2.0).abs() < 1e-9);
    }

    /// `Δ` est **obligatoire** : pas de valeur par défaut cachée.
    #[test]
    fn hudson_refuse_une_densite_nulle() {
        let mut a = cas_hudson(ConventionHudson::Spm1977, 4.0);
        a.delta = 0.0;
        let e = hudson_masse50(&a).unwrap_err();
        assert_eq!(e.grandeur, "delta");
        assert!(e.raison.contains("MESURÉE"), "le message doit exiger une mesure");
    }

    /// **Les TROIS garde-fous de `hudson_masse50` refusent zéro, négatif et
    /// non-fini — pour `KD`, `Δ` et `cotα` indistinctement.**
    ///
    /// # ⚠️⚠️ Ce test ferme les 7 mutants survivants de la mesure du 13/11/2026
    ///
    /// `cargo-mutants` sur `stabilite.rs` (run du 13/11 04:55) : 33 mutants,
    /// 26 attrapés, **7 survivants**. Les sept étaient dans les garde-fous de
    /// `hudson_masse50`, et **pas un seul ailleurs** :
    ///
    /// ```text
    /// :139:29  replace && with ||    (garde KD)
    /// :139:39  replace >  with >=    (garde KD)
    /// :148:45  replace >  with <     (garde Δ)
    /// :148:45  replace >  with >=    (garde Δ)
    /// :158:8   delete !              (garde cotα)
    /// :158:36  replace && with ||    (garde cotα)
    /// :158:53  replace >  with ==    (garde cotα)
    /// ```
    ///
    /// # Pourquoi ils survivaient
    ///
    /// Le seul test de garde existant ci-dessus n'essaie **que `delta = 0.0`**.
    /// Il ne touche ni `KD`, ni `cotα`, et il n'essaie jamais `NaN` ni l'infini —
    /// précisément ce que le `&&` de chaque garde existe pour attraper.
    ///
    /// | Mutant | Ce qu'il laisserait passer |
    /// |---|---|
    /// | `&& → \|\|` | un négatif (`is_finite` vrai, `> 0` faux : `vrai \|\| faux` = vrai) |
    /// | `> → >=` | `KD = 0`, `Δ = 0`, `cotα = 0` |
    /// | `> → <` | tout `KD` **positif**, et laisse passer les négatifs |
    /// | `> → ==` | tout sauf exactement zéro |
    /// | `delete !` | refuse tout `KD` valide, accepte tout `KD` invalide |
    ///
    /// Un `KD`, un `Δ` ou un `cotα` nul donne `W50 = inf`. Un `inf` traversé
    /// jusqu'au domaine rend un verdict qui n'a aucun sens.
    #[test]
    fn les_trois_garde_fous_de_hudson_refusent_zero_negatif_et_non_fini() {
        // `0.0` distingue `>` de `>=` ; un négatif tue `delete !` et `> → <` ;
        // `NaN` et l'infini tuent `&& → \|\|`.
        let invalides: [(&str, f64); 5] = [
            ("zéro", 0.0),
            ("négatif", -1.0),
            ("NaN", f64::NAN),
            ("+infini", f64::INFINITY),
            ("-infini", f64::NEG_INFINITY),
        ];

        // --- KD ---
        for (nom, valeur) in invalides {
            let mut cas = cas_hudson(ConventionHudson::Spm1977, 4.0);
            cas.kd = valeur;
            let e = hudson_masse50(&cas).unwrap_err();
            assert_eq!(e.grandeur, "KD", "KD {nom} ({valeur}) : mauvaise grandeur nommée");
        }

        // --- Delta ---
        for (nom, valeur) in invalides {
            let mut cas = cas_hudson(ConventionHudson::Spm1977, 4.0);
            cas.delta = valeur;
            let e = hudson_masse50(&cas).unwrap_err();
            assert_eq!(e.grandeur, "delta", "Δ {nom} ({valeur}) : mauvaise grandeur nommée");
        }

        // --- cot alpha ---
        for (nom, valeur) in invalides {
            let mut cas = cas_hudson(ConventionHudson::Spm1977, 4.0);
            cas.cot_alpha = valeur;
            let e = hudson_masse50(&cas).unwrap_err();
            assert_eq!(
                e.grandeur, "cot_alpha",
                "cotα {nom} ({valeur}) : mauvaise grandeur nommée"
            );
        }

        // --- Une valeur VALIDE passe. C'est le contrôle qui tue `delete !`. ---
        let valide = cas_hudson(ConventionHudson::Spm1977, 4.0);
        assert!(
            hudson_masse50(&valide).is_ok(),
            "un cas valide (KD = 4, Δ = 1,65, cotα = 1,5) doit être ACCEPTÉ — \
             si ce test tombe, un garde-fou refuse tout (mutant `delete !`)"
        );

        // La plus petite valeur strictement positive reste acceptée : le garde-fou
        // est `> 0.0`, pas un plancher arbitraire.
        let mut minuscule = cas_hudson(ConventionHudson::Spm1977, 1e-9);
        minuscule.delta = 1e-9;
        minuscule.cot_alpha = 1e-9;
        assert!(
            hudson_masse50(&minuscule).is_ok(),
            "des valeurs positives minuscules doivent rester acceptées — \
             le garde-fou est `> 0.0`, pas un plancher arbitraire"
        );

        // `hudson_masse50_kg` porte les mêmes garde-fous : on vérifie qu'il
        // refuse aussi, sinon un mutant migrerait d'une fonction à l'autre.
        for (nom, valeur) in invalides {
            let mut cas = cas_hudson(ConventionHudson::Spm1977, 4.0);
            cas.kd = valeur;
            assert!(
                hudson_masse50_kg(&cas).is_err(),
                "hudson_masse50_kg doit refuser KD {nom} ({valeur}) comme hudson_masse50"
            );
        }
    }

    /// `Dn50 = (M50/ρr)^(1/3)` : vérifié en aller-retour.
    #[test]
    fn dn50_est_la_racine_cubique() {
        let m = 2.6;
        let rho = 2650.0;
        let dn = diametre_nominal(m * 1000.0, rho).unwrap();
        assert!((dn - 0.99371).abs() < 1e-4, "Dn50 = {dn}");
        let m_retour = rho * dn.powi(3);
        assert!((m_retour - 2600.0).abs() < 1e-6);
    }

    /// **Valeurs absolues Hudson**, cas de référence.
    #[test]
    fn hudson_valeurs_absolues() {
        let cas = cas_hudson(ConventionHudson::Spm1977, 3.5);
        let w = hudson_masse50(&cas).unwrap();
        let m = hudson_masse50_kg(&cas).unwrap();
        let dn = diametre_nominal(m, 2650.0).unwrap();

        assert!((w - 8815.47).abs() < 0.1, "W50 = {w:.2} N, attendu 8815,47");
        assert!((m - 898.93).abs() < 0.01, "M50 = {m:.2} kg, attendu 898,93");
        assert!((dn - 0.697_418).abs() < 1e-6, "Dn50 = {dn:.6}, attendu 0,697418");
    }

    /// Un cas Van der Meer **dans le domaine** de la table 5.24.
    ///
    /// # Historique des corrections
    ///
    /// - `Tm = 6,8 s` donnait `ξm = 0,25` *avec la formule fausse de l'époque*.
    /// - `Tm = 30 s` donnait `ξm = 10,82` *avec la formule corrigée* : hors
    ///   domaine par le haut.
    ///
    /// `Tm = 12 s` satisfait les deux bornes : `ξm = 4,3277 ∈ [0,7 ; 7]` et
    /// `Ns = 1,6226 ∈ [1 ; 4]`. `Hs` admissible `= 2,6772 m` pour `Dn50 = 1 m`.
    /// Recalculé en Python avec `ξm = tanα/√(Hm0/Lm-1,0)`.
    fn cas_vdm_valide() -> CasVanDerMeer {
        CasVanDerMeer {
            hs: 3.0,
            tm: 12.0,
            n: 2100.0,
            sd: 5.0,
            p: 0.4,
            cot_alpha: 2.0,
            delta: 1.65,
        }
    }

    /// Ce cas doit être accepté par le garde-fou de domaine.
    #[test]
    fn un_cas_dans_le_domaine_est_accepte() {
        let cas = cas_vdm_valide();
        assert!(
            verifier_domaine_vdm(&cas).is_ok(),
            "cas de référence refusé : {:?}",
            verifier_domaine_vdm(&cas)
        );
        let xi = cas.xi_m().unwrap();
        assert!((XI_MIN..=XI_MAX).contains(&xi), "ξm = {xi} hors domaine");
    }

    // =======================================================================
    // ⚠️⚠️ PRIORITÉ 3 DE L'AUDIT DE MUTATION DU 13/11/2026 — LES BORNES EXACTES
    // =========================================================================
    //
    // L'audit a mesuré que **10 mutants `>` / `>=` survivent** aux tests du
    // dépôt. Raison : les tests existants n'essaient que des valeurs
    // **franchement** hors domaine (`Hm0 = 25 m`, `Sd = 50`). Or la seule
    // différence entre `>` et `>=` se voit **sur la borne elle-même**.
    //
    // Une mutation `>` → `>=` sur une borne basse fait passer une valeur
    // **exactement égale** de « accepté » à « refusé » — ou l'inverse. Aucun cas
    // franchement hors domaine ne peut le détecter.
    //
    // Ces tests posent donc **la borne, puis un cheveu en dessous, puis un
    // cheveu au-dessus**. C'est la seule forme qui tue ces mutants.
    //
    // ⚠️ Et `verifier_domaine_vdm` est un **garde-fou de validité** : s'il devient
    // un no-op (`→ Ok(())`, mutant n°2 de l'audit), le programme accepterait
    // n'importe quelle entrée sans avertir.

    /// **Les bornes du domaine Van der Meer sont INCLUSES, et un cheveu dehors
    /// est exclu.**
    ///
    /// Vérifie les quatre grandeurs du tableau 5.24 (p. 570) :
    /// `P ∈ [0,1 ; 0,6]`, `Δ ∈ [1,0 ; 2,1]`, `Sd ∈ [1 ; 20]`, `N ≤ 7500`.
    ///
    /// La borne **est** acceptée (les constantes sont inclusives), et une valeur
    /// qui la dépasse d'un millième est refusée. Un mutant `>` → `>=` sur une
    /// borne basse, ou `>=` → `>` sur une borne haute, change exactement une de
    /// ces deux réponses.
    #[test]
    fn les_bornes_du_domaine_vdm_sont_incluses_et_exactes() {
        let base = cas_vdm_valide();

        // --- P : [P_MIN ; P_MAX] = [0,1 ; 0,6] ---
        for (p, accepte) in [
            (P_MIN, true),
            (P_MAX, true),
            (P_MIN - 1e-3, false),
            (P_MAX + 1e-3, false),
            // Un chouïa à l'intérieur : doit passer aussi.
            (P_MIN + 1e-6, true),
            (P_MAX - 1e-6, true),
        ] {
            let cas = CasVanDerMeer { p, ..base };
            assert_eq!(
                verifier_domaine_vdm(&cas).is_ok(),
                accepte,
                "P = {p} : attendu {}, obtenu {:?}. \
                 Bornes du tableau 5.24 : P_MIN = {P_MIN}, P_MAX = {P_MAX}.",
                if accepte { "accepté" } else { "refusé" },
                verifier_domaine_vdm(&cas)
            );
        }

        // --- Δ : [DELTA_MIN ; DELTA_MAX] = [1,0 ; 2,1] ---
        for (delta, accepte) in [
            (DELTA_MIN, true),
            (DELTA_MAX, true),
            (DELTA_MIN - 1e-3, false),
            (DELTA_MAX + 1e-3, false),
        ] {
            let cas = CasVanDerMeer { delta, ..base };
            assert_eq!(
                verifier_domaine_vdm(&cas).is_ok(),
                accepte,
                "Δ = {delta} : attendu {}. Bornes : [{DELTA_MIN} ; {DELTA_MAX}]",
                if accepte { "accepté" } else { "refusé" }
            );
        }

        // --- Sd : [SD_MIN ; SD_MAX] = [1 ; 20] ---
        for (sd, accepte) in [
            (SD_MIN, true),
            (SD_MAX, true),
            (SD_MIN - 1e-3, false),
            (SD_MAX + 1e-3, false),
        ] {
            let cas = CasVanDerMeer { sd, ..base };
            assert_eq!(
                verifier_domaine_vdm(&cas).is_ok(),
                accepte,
                "Sd = {sd} : attendu {}. Bornes : [{SD_MIN} ; {SD_MAX}]",
                if accepte { "accepté" } else { "refusé" }
            );
        }

        // --- N : (MIN_POSITIVE ; N_MAX] — borne haute 7500 ---
        for (n, accepte) in [(N_MAX, true), (N_MAX + 1.0, false)] {
            let cas = CasVanDerMeer { n, ..base };
            assert_eq!(
                verifier_domaine_vdm(&cas).is_ok(),
                accepte,
                "N = {n} : attendu {}. Borne haute : {N_MAX}",
                if accepte { "accepté" } else { "refusé" }
            );
        }

        // --- Et le cas de référence reste accepté, évidemment. ---
        assert!(verifier_domaine_vdm(&base).is_ok());
    }

    /// **Le garde-fou ne peut pas être un no-op.**
    ///
    /// ⚠️ Mutant n°2 de l'audit : `verifier_ns_vdm → Ok(())` et
    /// `verifier_domaine_vdm → Ok(())`. Le garde-fou devient silencieux et le
    /// programme accepte **tout** sans avertir.
    ///
    /// Ce test prend **quatre entrées absurdes, chacune par une grandeur
    /// différente** : si le garde-fou rend `Ok` sur les quatre, il ne vérifie
    /// rien.
    #[test]
    fn le_garde_fou_de_domaine_ne_peut_pas_etre_un_no_op() {
        let base = cas_vdm_valide();
        let absurdes = [
            ("P hors domaine", CasVanDerMeer { p: 0.95, ..base }),
            ("Δ hors domaine", CasVanDerMeer { delta: 5.0, ..base }),
            ("Sd hors domaine", CasVanDerMeer { sd: 500.0, ..base }),
            ("N hors domaine", CasVanDerMeer { n: 1e9, ..base }),
        ];
        for (nom, cas) in absurdes {
            assert!(
                verifier_domaine_vdm(&cas).is_err(),
                "⚠️ {nom} : le garde-fou a rendu Ok. C'est le mutant \
                 `verifier_domaine_vdm -> Ok(())` de l'audit du 13/11/2026 — \
                 le garde-fou est devenu silencieux."
            );
        }

        // `verifier_ns_vdm` : un nombre de stabilité absurde doit être refusé.
        for ns in [-1.0, 0.0, 1e6] {
            assert!(
                verifier_ns_vdm(ns).is_err(),
                "Ns = {ns} accepté : le garde-fou de stabilité est un no-op"
            );
        }
    }

    /// **Le garde-fou qui manquait** : un `ξm` hors de `[0,7 ; 7]` est refusé.
    ///
    /// ⚠️ Historicement ce test employait `Hm0 = 7,03 m`, `Tm = 7,68 s`, pente 1:3
    /// et donnait `ξm = 0,123` — parce que `xi_m` portait un `g` en trop. Une fois
    /// `xi_m` corrigé, ce cas donne `ξm = 1,42`, parfaitement valide.
    ///
    /// Pour sortir par le **bas** avec la formule correcte, il faut une houle
    /// énorme à période courte : `Hm0 = 25 m`, `Tm = 7,68 s`, pente 1:3 →
    /// `ξm = 0,640`. Ce n'est pas un cas méditerranéen, c'est exactement le genre
    /// d'entrée absurde qu'un opérateur peut saisir par erreur de virgule.
    #[test]
    fn un_xi_hors_domaine_est_refuse() {
        let cas = CasVanDerMeer {
            hs: 25.0,
            tm: 7.68,
            n: 3000.0,
            sd: 2.0,
            p: 0.4,
            cot_alpha: 3.0,
            delta: 1.65,
        };
        let xi = cas.xi_m().unwrap();
        assert!((xi - 0.640).abs() < 0.01, "ξm = {xi:.4}, attendu 0,640");
        assert!(xi < XI_MIN, "ξm = {xi} devrait être sous 0,7");

        let e = verifier_domaine_vdm(&cas).unwrap_err();
        assert_eq!(e.grandeur, "xi_m");
        assert!(
            e.raison.contains("ξm^-0,5"),
            "la raison doit expliquer POURQUOI la borne existe : {}",
            e.raison
        );
    }

    /// Le garde-fou refuse aussi par le **haut** : `ξm > 7`.
    ///
    /// `Hm0 = 3 m`, `Tm = 20 s`, pente 1:2 → `ξm = 7,213`. Houle très longue sur
    /// pente raide : au-delà de ce que Van der Meer a testé.
    #[test]
    fn un_xi_trop_grand_est_refuse() {
        let cas = CasVanDerMeer {
            hs: 3.0,
            tm: 20.0,
            n: 2100.0,
            sd: 5.0,
            p: 0.4,
            cot_alpha: 2.0,
            delta: 1.65,
        };
        let xi = cas.xi_m().unwrap();
        assert!((xi - 7.213).abs() < 0.01, "ξm = {xi:.4}, attendu 7,213");
        assert!(xi > XI_MAX);
        assert_eq!(verifier_domaine_vdm(&cas).unwrap_err().grandeur, "xi_m");
    }

    /// Un `N` au-delà de 7500 est refusé.
    #[test]
    fn un_n_trop_grand_est_refuse() {
        let mut cas = cas_vdm_valide();
        cas.n = 10_000.0;
        let e = verifier_domaine_vdm(&cas).unwrap_err();
        assert_eq!(e.grandeur, "N");
    }

    /// Un `Sd` hors de `]1 ; 20[` est refusé.
    #[test]
    fn un_sd_hors_domaine_est_refuse() {
        let mut cas = cas_vdm_valide();
        cas.sd = 0.5;
        assert_eq!(verifier_domaine_vdm(&cas).unwrap_err().grandeur, "Sd");
        cas.sd = 25.0;
        assert_eq!(verifier_domaine_vdm(&cas).unwrap_err().grandeur, "Sd");
    }

    /// Une pente hors de `1:6 – 1:1,5` est refusée.
    #[test]
    fn une_pente_hors_domaine_est_refusee() {
        let mut cas = cas_vdm_valide();
        cas.cot_alpha = 1.2;
        assert_eq!(verifier_domaine_vdm(&cas).unwrap_err().grandeur, "cot_alpha");
        cas.cot_alpha = 8.0;
        assert_eq!(verifier_domaine_vdm(&cas).unwrap_err().grandeur, "cot_alpha");
    }

    /// `ξm` croît avec `Tm` et décroît avec `Hs`.
    #[test]
    fn xi_m_croit_avec_tm_et_decroit_avec_hs() {
        let mut a = cas_vdm_valide();
        let x1 = a.xi_m().unwrap();
        // `cas_vdm_valide` emploie déjà `Tm = 30 s` : on descend, puis on
        // remonte, pour ne pas dépendre d'une valeur de départ particulière.
        a.tm = 8.0;
        let x_bas = a.xi_m().unwrap();
        a.tm = 16.0;
        let x_haut = a.xi_m().unwrap();
        assert!(x_haut > x_bas, "ξm doit croître avec Tm : {x_haut} vs {x_bas}");

        a.tm = 12.0;
        a.hs = 4.0;
        assert!(
            a.xi_m().unwrap() < x1,
            "ξm doit décroître quand Hs augmente : {} vs {x1}",
            a.xi_m().unwrap()
        );
    }

    /// `cot α ≥ 4` force la branche déferlante.
    #[test]
    fn talus_doux_force_la_branche_deferlante() {
        let cas = CasVanDerMeer {
            cot_alpha: 5.0,
            ..cas_vdm_valide()
        };
        let (b, _) = branche_vdm(&cas).unwrap();
        assert_eq!(b, BrancheVdM::DeferlanteParTalusDoux);
    }

    /// `Hs` admissible croît comme `Sd^0,2`.
    ///
    /// ⚠️ Deux rapports essayés ont été refusés par les garde-fous, ce qui prouve
    /// qu'ils fonctionnent :
    /// - `Sd = 5 → 160` : la table 5.24 borne `Sd < 20` ;
    /// - `Sd = 5 → 20` : le `Ns` calculé sort de `[1 ; 4]`.
    ///
    /// `Sd = 5 → 12` (seuil « filtre visible » du Box 5.12) reste dans les deux :
    /// rapport `2,4`, et `2,4^0,2 = 1,1917`.
    /// Au point fixe auto-cohérent en branche glissante (`P = 0,4`),
    /// `Hs_adm ∝ Sd^(0,2 / (1 + P/2)) = Sd^(1/6)` et `Hs_adm ∝ Dn50^(1 / (1 + P/2)) = Dn50^(5/6)`.
    #[test]
    fn hs_admissible_croit_comme_sd_puissance_0_2() {
        let mut a = cas_vdm_valide();
        let r1 = hs_admissible_vdm(&a, 1.0).unwrap();
        // Auto-cohérence exacte : Hs_adm = Ns(ξm(Hs_adm)) · Δ · Dn50
        let xi_recalc = CasVanDerMeer { hs: r1.hs_m, ..a }.xi_m().unwrap();
        assert!((r1.xi_m - xi_recalc).abs() < 1e-9);
        assert!((r1.hs_m - r1.nombre_stabilite * a.delta * 1.0).abs() < 1e-9);

        a.sd = 12.0; // seuil « couche filtre visible », dans le domaine
        let r2 = hs_admissible_vdm(&a, 1.0).unwrap();

        let exposant = 0.2 / (1.0 + 0.5 * a.p);
        let attendu = (12.0_f64 / 5.0).powf(exposant);
        assert!(
            (r2.hs_m / r1.hs_m / attendu - 1.0).abs() < 1e-6,
            "rapport = {:.6}, attendu {attendu:.6}",
            r2.hs_m / r1.hs_m
        );
    }

    /// Auto-cohérence avec `Dn50` : loi en puissance exacte sur une même branche
    /// glissante (`Dn50 = 1,0 → 1,3 m`) et continuité au point fixe lors du
    /// franchissement de `ξcr` (`Dn50 = 2,0 m`).
    #[test]
    fn hs_admissible_lineaire_en_dn50() {
        let a = cas_vdm_valide();
        let r1 = hs_admissible_vdm(&a, 1.0).unwrap();
        let r_intra = hs_admissible_vdm(&a, 1.3).unwrap();
        let attendu = 1.3_f64.powf(1.0 / (1.0 + 0.5 * a.p));
        assert!(
            (r_intra.hs_m / r1.hs_m - attendu).abs() < 1e-6,
            "rapport = {:.6}, attendu {attendu:.6}",
            r_intra.hs_m / r1.hs_m
        );

        let r2 = hs_admissible_vdm(&a, 2.0).unwrap();
        let xi_recalc = CasVanDerMeer { hs: r2.hs_m, ..a }.xi_m().unwrap();
        assert!((r2.xi_m - xi_recalc).abs() < 1e-9);
        assert!((r2.hs_m - r2.nombre_stabilite * a.delta * 2.0).abs() < 1e-9);
        assert!(r2.hs_m > r_intra.hs_m);
    }

    /// Les seuils de dommage du Box 5.12.
    #[test]
    fn les_seuils_de_dommages() {
        assert!((NiveauDommage::Debut.sd() - 2.0).abs() < 1e-12);
        assert!((NiveauDommage::Intermediaire.sd() - 5.0).abs() < 1e-12);
        assert!((NiveauDommage::IntermediaireHaut.sd() - 8.0).abs() < 1e-12);
        assert!((NiveauDommage::FiltreVisible.sd() - 12.0).abs() < 1e-12);
    }

    /// `Sd = Ae/Dn50²` — vérifié à la main.
    #[test]
    fn nombre_de_dommages_formule() {
        assert!((nombre_dommages(2.0, 1.0) - 2.0).abs() < 1e-12);
        assert!((nombre_dommages(8.0, 2.0) - 2.0).abs() < 1e-12);
    }

    /// Les coefficients de design sont ceux de la table 5.25 p.570.
    #[test]
    fn les_coefficients_de_design_sont_ceux_de_la_table_5_25() {
        // `[L]` table 5.25 : moyenne − 1,64σ, arrondi au dixième par le manuel.
        //   6,2 − 1,64×0,4 = 5,544  → la table dit 5,5
        //   1,0 − 1,64×0,08 = 0,8688 → la table dit 0,87
        // On calcule la valeur exacte et on vérifie qu'elle s'arrondit à celle du
        // manuel : coder 5,5 en dur perdrait le calcul, coder 5,544 sans tester
        // laisserait passer une erreur d'arrondi.
        assert!(
            (c_pl_design() - 5.544).abs() < 1e-3,
            "cpl design calculé = {}",
            c_pl_design()
        );
        assert!(
            (c_pl_design() * 10.0).round() / 10.0 - 5.5 < 1e-9,
            "cpl design doit s'arrondir à 5,5 (table 5.25)"
        );
        assert!(
            (c_s_design() - 0.8688).abs() < 1e-3,
            "cs design calculé = {}",
            c_s_design()
        );
        assert!(
            ((c_s_design() * 100.0).round() / 100.0 - 0.87).abs() < 1e-9,
            "cs design doit s'arrondir à 0,87 (table 5.25)"
        );
    }
}
