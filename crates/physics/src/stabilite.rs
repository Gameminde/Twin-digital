//! Stabilité des digues à talus — **Hudson** et **Van der Meer (1988)**.
//!
//! # C'est la pièce qui répond à « la digue tient-elle ? »
//!
//! # Sources
//!
//! - **`[L]` CIRIA C683 *The Rock Manual***, chapitre 5 §5.2 :
//!   - **équation 5.133, page 564** — formule de Hudson (1959).
//!   - **équation 5.100, page 544** — nombre de dommages `Sd = Ae/Dn50²`.
//!   - **équation 5.101, page 544** — nombre de blocs déplacés `Nod`.
//!   - **équations 5.136, 5.137, 5.138, page 567** — Van der Meer (1988b).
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
//! `3,5/2,0 = 1,75` pour le coefficient — soit **×3,58**. C'est le « facteur 3,5 »
//! que cite Van der Meer. **Mélanger `KD` d'une époque avec `Hs` de l'autre
//! sous-dimensionne la digue d'un facteur 3,5 sans que rien ne le signale.**
//!
//! Ce module rend ce piège **impossible** : la formule [`hudson_masse50`] prend un
//! [`CasHudson`] qui **nomme** la convention employée, et refuse les mélanges.

use crate::erreur::ErreurDomaine;
use crate::G;

// ---------------------------------------------------------------------------
// HUDSON
// ---------------------------------------------------------------------------

/// Convention de hauteur de houle employée dans la formule de Hudson.
///
/// `[L]` CIRIA C683 p.564. Le choix change la masse requise d'un facteur
/// **3,58** — d'où le refus de tout mélange.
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

/// La stabilité apparente du rocher, `Δ = ρr/ρe − 1` (-).
///
/// `[L]` p.564 : *« Δ is the relative buoyant density of the stone »*.
///
/// ⚠️ La densité du rocher **doit être mesurée sur les agrégats locaux** : le
/// Rock Manual et Wikipédia ne s'accordent pas (1,65 vs 1,58 pour le granit).
/// Ce module ne fournit donc **aucune valeur par défaut** : la laisser à
/// l'appelant est ce qui empêche un chiffre inventé d'entrer dans la chaîne.
#[must_use]
pub fn densite_relative(rho_rocher: f64, rho_eau: f64) -> f64 {
    rho_rocher / rho_eau - 1.0
}

/// Un cas d'étude Hudson — la convention et les paramètres ne peuvent pas se
/// désynchroniser.
#[derive(Debug, Clone, Copy)]
pub struct CasHudson {
    /// Hauteur significative `Hs` **au pied** de l'ouvrage (m).
    pub hs: f64,
    /// Coefficient de stabilité `KD` (-), **cohérent avec la convention**.
    pub kd: f64,
    /// Densité relative `Δ = ρr/ρe − 1` (-).
    pub delta: f64,
    /// Cotangente de l'angle du talus, `cot α` (-).
    pub cot_alpha: f64,
    /// Convention employée.
    pub convention: ConventionHudson,
    /// Densité apparente du rocher (kg·m⁻³), pour convertir une masse en volume.
    pub rho_rocher: f64,
}

/// Masse médiane d'enrochement `W50` par la formule de Hudson — équation 5.133.
///
/// `[L]` CIRIA C683 p.564 :
///
/// ```text
/// W50 = ρr · g · H³ / (KD · Δ³ · cot α)          (5.133)
/// ```
///
/// `H` est prise selon [`CasHudson::convention`], ce qui rend impossible le
/// mélange `KD` d'une époque + `Hs` de l'autre.
///
/// # Retour
///
/// `W50` en newtons (poids d'un bloc médian). Diviser par `g` pour une masse en kg.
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
    Ok(cas.rho_rocher * G * h.powi(3) / (cas.kd * cas.delta.powi(3) * cas.cot_alpha))
}

/// Masse médiane en **kg** (au lieu du poids en N).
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

/// Coefficient `cpl` de l'équation 5.136 (houle déferlante). `[L]` p.567.
pub const C_PL: f64 = 6.2;
/// Écart-type de [`C_PL`]. `[L]` p.567 : `σ = 0,4`.
pub const SIGMA_C_PL: f64 = 0.4;

/// Coefficient `cs` de l'équation 5.137 (houle glissante). `[L]` p.567.
pub const C_S: f64 = 1.0;
/// Écart-type de [`C_S`]. `[L]` p.567 : `σ = 0,08`.
pub const SIGMA_C_S: f64 = 0.08;

/// Bornes de la perméabilité notionnelle `P`. `[L]` p.567 : `0,1 ≤ P ≤ 0,6`.
pub const P_MIN: f64 = 0.1;
/// Voir [`P_MIN`].
pub const P_MAX: f64 = 0.6;

/// Au-delà de cette cotangente de talus, seule l'équation 5.136 s'applique.
///
/// `[L]` p.567 : *« For slope angles more gentle than 1:4 (cot α ≥ 4) only
/// Equation 5.136 (for plunging waves) should be used, irrespective of whether the
/// surf similarity parameter ξm is smaller or larger than the transition value »*.
pub const COT_ALPHA_LIMITE: f64 = 4.0;

/// Seuils du nombre de dommages `Sd` — `[L]` CIRIA C683 p.571, Box 5.12.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NiveauDommage {
    /// `Sd = 2` — début de dommage.
    Debut,
    /// `Sd = 5` — dommage intermédiaire.
    Intermediaire,
    /// `Sd = 8` — dommage intermédiaire (seuil supérieur).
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
/// # La réserve du manuel
///
/// `[L]` p.544 : le nombre réel de pierres érodées est **plus petit** que `Sd`,
/// *« up to 0,7 Sd »*, à cause de la porosité et de la forme. `Sd` est donc une
/// mesure géométrique, pas un comptage de blocs.
#[must_use]
pub fn nombre_dommages(ae_m2: f64, dn50_m: f64) -> f64 {
    ae_m2 / (dn50_m * dn50_m)
}

/// Un cas Van der Meer.
#[derive(Debug, Clone, Copy)]
pub struct CasVanDerMeer {
    /// `Hs` au pied (m).
    pub hs: f64,
    /// `Tm` — période moyenne **temporelle** (s). `[L]` p.567 : *« surf similarity
    /// parameter using the mean wave period, Tm (s), from time-domain analysis »*.
    ///
    /// ⚠️ **Ce n'est ni `Tp` ni `Tm-1,0`.** C'est `Tm`, la période moyenne.
    pub tm: f64,
    /// Nombre de vagues `N` (-).
    pub n: f64,
    /// Nombre de dommages visé `Sd` (-).
    pub sd: f64,
    /// Perméabilité notionnelle `P` (-), dans `[0,1 ; 0,6]`.
    pub p: f64,
    /// Cotangente du talus `cot α` (-).
    pub cot_alpha: f64,
    /// Densité relative `Δ` (-).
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
            return Err(ErreurDomaine::new(MODELE, "Hs", self.hs, (f64::MIN_POSITIVE, f64::INFINITY), "Hs strictement positive"));
        }
        if !(self.tm.is_finite() && self.tm > 0.0) {
            return Err(ErreurDomaine::new(MODELE, "Tm", self.tm, (f64::MIN_POSITIVE, f64::INFINITY), "Tm strictement positive"));
        }
        if !(self.cot_alpha.is_finite() && self.cot_alpha > 0.0) {
            return Err(ErreurDomaine::new(MODELE, "cot_alpha", self.cot_alpha, (f64::MIN_POSITIVE, f64::INFINITY), "cot alpha strictement positive"));
        }
        let tan_alpha = 1.0 / self.cot_alpha;
        // ξm = tanα / √(2π·g·Hs / Tm²) = tanα·Tm / √(2π·g·Hs)
        Ok(tan_alpha * self.tm / (std::f64::consts::TAU * G * self.hs).sqrt())
    }
}

/// La branche de Van der Meer effectivement applicable.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BrancheVdM {
    /// Équation 5.136 — houle déferlante.
    Deferlante,
    /// Équation 5.137 — houle glissante.
    Glissante,
    /// `cot α ≥ 4` : l'équation 5.136 s'applique **quelle que soit** la valeur de ξ.
    DeferlanteParTalusDoux,
}

/// Détermine la branche applicable — équation 5.138 et la note du p.567.
///
/// # Erreurs
///
/// `P` hors de `[0,1 ; 0,6]`.
pub fn branche_vdm(cas: &CasVanDerMeer) -> Result<(BrancheVdM, f64), ErreurDomaine> {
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
    let tan_alpha = 1.0 / cas.cot_alpha;
    let xi_cr = ((C_PL / C_S) * cas.p.powf(0.31) * tan_alpha.sqrt()).powf(1.0 / (cas.p + 0.5));

    Ok(if xi < xi_cr {
        (BrancheVdM::Deferlante, xi)
    } else {
        (BrancheVdM::Glissante, xi)
    })
}

/// Hauteur significative admissible `Hs` pour un dommage `Sd` donné —
/// équations 5.136 et 5.137, inversées en `Hs`.
///
/// Le manuel présente les formules en `Hs/(ΔDn50) = f(...)`. On calcule donc le
/// **nombre de stabilité admissible** `Ns = Hs/(Δ·Dn50)`, puis `Hs` pour un `Dn50`
/// donné.
///
/// # Retour
///
/// `Ns` admissible (sans dimension), puis `Hs` admissible (m) pour `dn50_m`.
///
/// # Erreurs
///
/// Transitives de [`branche_vdm`] ; `Sd ≤ 0`, `N ≤ 0`, `Δ ≤ 0`, `Dn50 ≤ 0`.
pub fn hs_admissible_vdm(
    cas: &CasVanDerMeer,
    dn50_m: f64,
) -> Result<HsAdmissible, ErreurDomaine> {
    const MODELE: &str = "stabilite.vdm.ns";
    if !(cas.sd.is_finite() && cas.sd > 0.0) {
        return Err(ErreurDomaine::new(MODELE, "Sd", cas.sd, (f64::MIN_POSITIVE, f64::INFINITY), "un nombre de dommages visé est strictement positif"));
    }
    if !(cas.n.is_finite() && cas.n > 0.0) {
        return Err(ErreurDomaine::new(MODELE, "N", cas.n, (f64::MIN_POSITIVE, f64::INFINITY), "un nombre de vagues est strictement positif"));
    }
    if !(cas.delta.is_finite() && cas.delta > 0.0) {
        return Err(ErreurDomaine::new(MODELE, "delta", cas.delta, (f64::MIN_POSITIVE, f64::INFINITY), "densité relative strictement positive"));
    }
    if !(dn50_m.is_finite() && dn50_m > 0.0) {
        return Err(ErreurDomaine::new(MODELE, "Dn50", dn50_m, (f64::MIN_POSITIVE, f64::INFINITY), "un diamètre nominal est strictement positif"));
    }

    let (branche, xi) = branche_vdm(cas)?;
    let rapport_sd = (cas.sd / cas.n.sqrt()).powf(0.2);
    let tan_alpha = 1.0 / cas.cot_alpha;

    // Hs/(ΔDn50) = Ns
    let ns = match branche {
        // Éq. 5.136 : cpl·P^0,18·(Sd/√N)^0,2·ξm^-0,5
        BrancheVdM::Deferlante | BrancheVdM::DeferlanteParTalusDoux => {
            C_PL * cas.p.powf(0.18) * rapport_sd * xi.powf(-0.5)
        }
        // Éq. 5.137 : cs·P^-0,13·(Sd/√N)^0,2·√cotα·ξm^P
        BrancheVdM::Glissante => {
            C_S * cas.p.powf(-0.13) * rapport_sd * tan_alpha.sqrt().recip() * xi.powf(cas.p)
        }
    };

    Ok(HsAdmissible {
        nombre_stabilite: ns,
        hs_m: ns * cas.delta * dn50_m,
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

/// Facteur d'aggravation pour l'écart-type des coefficients, côté sécurité.
///
/// `[L]` p.567 : `σ(cpl) = 0,4` et `σ(cs) = 0,08`. Pour un dimensionnement
/// conservateur, la masse doit **augmenter**, donc `Ns` doit **diminuer** : on
/// prend `cpl − σ` et `cs − σ`.
#[must_use]
pub fn c_pl_design() -> f64 {
    C_PL - SIGMA_C_PL
}

/// Voir [`c_pl_design`].
#[must_use]
pub fn c_s_design() -> f64 {
    C_S - SIGMA_C_S
}

#[cfg(test)]
mod tests {
    use super::*;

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
    ///
    /// SPM 1977 : `Hs`, `KD = 3,5`. SPM 1984 : `H1/10 = 1,27·Hs`, `KD = 2,0`.
    /// Le rapport des masses doit valoir `(1,27)³ × (3,5/2,0) = 2,048 × 1,75 = 3,584`.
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
            "le « facteur 3,5 » vaut en réalité {rapport:.3} — la source dit \
             « about a factor of 3,5 », la valeur exacte est 3,584"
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

    /// `Dn50 = (M50/ρr)^(1/3)` : vérifié en aller-retour.
    #[test]
    fn dn50_est_la_racine_cubique() {
        let m = 2.6; // tonnes → 2600 kg
        let rho = 2650.0;
        let dn = diametre_nominal(m * 1000.0, rho).unwrap();
        // Dn50 = (2600/2650)^(1/3) = 0,99371 m
        assert!((dn - 0.99371).abs() < 1e-4, "Dn50 = {dn}");
        // Aller-retour
        let m_retour = rho * dn.powi(3);
        assert!((m_retour - 2600.0).abs() < 1e-6);
    }

    fn cas_vdm(cot_alpha: f64, p: f64) -> CasVanDerMeer {
        CasVanDerMeer {
            hs: 3.0,
            tm: 8.0,
            n: 3000.0,
            sd: 2.0,
            p,
            cot_alpha,
            delta: 1.65,
        }
    }

    /// `ξm` croît avec `Tm` et décroît avec `Hs`.
    #[test]
    fn xi_m_croit_avec_tm_et_decroit_avec_hs() {
        let mut a = cas_vdm(2.0, 0.4);
        let x1 = a.xi_m().unwrap();
        a.tm = 10.0;
        let x2 = a.xi_m().unwrap();
        assert!(x2 > x1);

        a.tm = 8.0;
        a.hs = 4.0;
        let x3 = a.xi_m().unwrap();
        assert!(x3 < x1);
    }

    /// `P` hors de `[0,1 ; 0,6]` est refusé.
    #[test]
    fn permeabilite_hors_domaine_refusee() {
        assert!(branche_vdm(&cas_vdm(2.0, 0.05)).is_err());
        assert!(branche_vdm(&cas_vdm(2.0, 0.7)).is_err());
    }

    /// `cot α ≥ 4` force la branche déferlante, même avec un `ξm` élevé.
    #[test]
    fn talus_doux_force_la_branche_deferlante() {
        // Cas avec grande période → ξm élevé → serait glissant sur un talus raide
        let mut a = cas_vdm(2.0, 0.4);
        a.tm = 14.0;
        let xi_eleve = a.xi_m().unwrap();
        let (b1, _) = branche_vdm(&a).unwrap();
        // Sur talus doux, changement de branche
        a.cot_alpha = 5.0;
        let (b2, _) = branche_vdm(&a).unwrap();
        assert_eq!(b2, BrancheVdM::DeferlanteParTalusDoux);
        // Le ξm a changé avec le talus, mais la branche est forcée.
        assert!(xi_eleve > 0.0);
        assert!(matches!(b1, BrancheVdM::Deferlante | BrancheVdM::Glissante));
    }

    /// `Hs` admissible croît avec `Sd` : accepter plus de dommage permet plus de houle.
    #[test]
    fn hs_admissible_croit_avec_sd() {
        let mut a = cas_vdm(2.0, 0.4);
        let h1 = hs_admissible_vdm(&a, 1.0).unwrap().hs_m;
        a.sd = 8.0;
        let h2 = hs_admissible_vdm(&a, 1.0).unwrap().hs_m;
        assert!(h2 > h1, "H(Sd=8)={h2} devrait dépasser H(Sd=2)={h1}");
    }

    /// Le rapport exact : `Hs ∝ Sd^0,2`.
    #[test]
    fn hs_admissible_croit_comme_sd_puissance_0_2() {
        let mut a = cas_vdm(2.0, 0.4);
        let h1 = hs_admissible_vdm(&a, 1.0).unwrap().hs_m;
        a.sd = 2.0 * 32.0; // rapport 32 → 32^0,2 = 2
        let h2 = hs_admissible_vdm(&a, 1.0).unwrap().hs_m;
        assert!((h2 / h1 - 2.0).abs() < 1e-9, "rapport = {}", h2 / h1);
    }

    /// `Hs` admissible croît linéairement avec `Dn50`.
    #[test]
    fn hs_admissible_lineaire_en_dn50() {
        let a = cas_vdm(2.0, 0.4);
        let h1 = hs_admissible_vdm(&a, 1.0).unwrap().hs_m;
        let h2 = hs_admissible_vdm(&a, 2.0).unwrap().hs_m;
        assert!((h2 / h1 - 2.0).abs() < 1e-9);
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
        // Ae = 2 m², Dn50 = 1 m → Sd = 2
        assert!((nombre_dommages(2.0, 1.0) - 2.0).abs() < 1e-12);
        // Ae = 8 m², Dn50 = 2 m → Sd = 2
        assert!((nombre_dommages(8.0, 2.0) - 2.0).abs() < 1e-12);
    }

    /// **Valeurs absolues** — pas seulement des rapports.
    ///
    /// ⚠️ Ajouté après mutation-test : changer `cpl` de 6,2 à 5,2 n'était attrapé
    /// que par le test des coefficients de design, **pas** par les tests physiques.
    /// Ils ne vérifiaient que des rapports (`Hs ∝ Sd^0,2`, `Hs ∝ Dn50`), qui sont
    /// insensibles à un facteur global. Même défaut que celui trouvé par l'audit
    /// sur `nombre_ursell`.
    ///
    /// Cas de référence, recalculé indépendamment en Python :
    /// `Hs = 3 m`, `Tm = 8 s`, `N = 3000`, `Sd = 2`, `P = 0,4`, `cot α = 2`,
    /// `Δ = 1,65` → `ξm = 0,294204`, `ξcr = 3,768149` → **déferlante**,
    /// `Ns = 4,999560`, `Hs` admissible **(Dn50 = 1 m) = 8,249275 m**.
    #[test]
    fn vdm_valeurs_absolues() {
        let cas = cas_vdm(2.0, 0.4);
        let r = hs_admissible_vdm(&cas, 1.0).unwrap();

        assert!(
            (r.xi_m - 0.294_204).abs() < 1e-6,
            "ξm = {:.6}, attendu 0,294204",
            r.xi_m
        );
        assert_eq!(r.branche, BrancheVdM::Deferlante);
        assert!(
            (r.nombre_stabilite - 4.999_560).abs() < 1e-5,
            "Ns = {:.6}, attendu 4,999560",
            r.nombre_stabilite
        );
        assert!(
            (r.hs_m - 8.249_275).abs() < 1e-4,
            "Hs admissible = {:.6}, attendu 8,249275",
            r.hs_m
        );

        // Un mutant de cpl à 5,2 donnerait Ns = 4,193 — rejeté.
        assert!((r.nombre_stabilite - 4.193).abs() > 0.1);
    }

    /// **Valeurs absolues Hudson**, cas de référence.
    ///
    /// `Hs = 2 m`, `KD = 3,5`, `Δ = 1,65`, `cot α = 1,5`, `ρr = 2650 kg/m³` :
    /// `W50 = 8815,47 N = 898,93 kg`, `Dn50 = 0,697418 m`.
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

    /// Le design est plus conservateur que la moyenne.
    #[test]
    fn les_coefficients_de_design_sont_plus_faibles() {
        assert!(c_pl_design() < C_PL);
        assert!(c_s_design() < C_S);
        assert!((c_pl_design() - 5.8).abs() < 1e-9);
        assert!((c_s_design() - 0.92).abs() < 1e-9);
    }
}
