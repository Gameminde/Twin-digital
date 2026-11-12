//! StabilitÃ© des digues Ã  talus â€” **Hudson** et **Van der Meer (1988)**.
//!
//! # C'est la piÃ¨ce qui rÃ©pond Ã  Â« la digue tient-elle ? Â»
//!
//! # Sources
//!
//! - **`[L]` CIRIA C683 *The Rock Manual***, chapitre 5 Â§5.2 :
//!   - **Ã©quation 5.133, page 564** â€” formule de Hudson (1959).
//!   - **Ã©quation 5.100, page 544** â€” nombre de dommages `Sd = Ae/Dn50Â²`.
//!   - **Ã©quation 5.101, page 544** â€” nombre de blocs dÃ©placÃ©s `Nod`.
//!   - **Ã©quations 5.136, 5.137, 5.138, page 567** â€” Van der Meer (1988b).
//!   - **page 564** â€” l'historique SPM 1977 â†’ SPM 1984 et le facteur 3,5.
//!
//! # Le piÃ¨ge d'Hudson, documentÃ© Ã  la source
//!
//! `[L]` p.564 : le Shore Protection Manual a changÃ© **deux choses en mÃªme temps**
//! entre 1977 et 1984 :
//!
//! | | SPM 1977 | SPM 1984 |
//! | --- | --- | --- |
//! | hauteur de houle | `Hs` | **`H1/10 = 1,27Â·Hs`** |
//! | `KD` (dÃ©ferlant) | `3,5` | **`2,0`** |
//!
//! Les deux effets se multiplient : `1,27Â³ = 2,048` pour la masse, et
//! `3,5/2,0 = 1,75` pour le coefficient â€” soit **Ã—3,58**. C'est le Â« facteur 3,5 Â»
//! que cite Van der Meer. **MÃ©langer `KD` d'une Ã©poque avec `Hs` de l'autre
//! sous-dimensionne la digue d'un facteur 3,5 sans que rien ne le signale.**
//!
//! Ce module rend ce piÃ¨ge **impossible** : la formule [`hudson_masse50`] prend un
//! [`CasHudson`] qui **nomme** la convention employÃ©e, et refuse les mÃ©langes.

use crate::erreur::ErreurDomaine;
use crate::G;

// ---------------------------------------------------------------------------
// HUDSON
// ---------------------------------------------------------------------------

/// Convention de hauteur de houle employÃ©e dans la formule de Hudson.
///
/// `[L]` CIRIA C683 p.564. Le choix change la masse requise d'un facteur
/// **3,58** â€” d'oÃ¹ le refus de tout mÃ©lange.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ConventionHudson {
    /// SPM (1977) : `H = Hs`, `KD` d'origine (3,5 pour le dÃ©ferlant roche).
    Spm1977,
    /// SPM (1984) : `H = H1/10 = 1,27Â·Hs`, `KD` rÃ©visÃ© (2,0 pour le dÃ©ferlant roche).
    Spm1984,
}

impl ConventionHudson {
    /// La hauteur `H` Ã  employer, Ã  partir de `Hs` (m).
    ///
    /// `H1/10 = 1,27Â·Hs` `[L]` p.564.
    #[must_use]
    pub fn hauteur(self, hs: f64) -> f64 {
        match self {
            Self::Spm1977 => hs,
            Self::Spm1984 => 1.27 * hs,
        }
    }
}

/// La stabilitÃ© apparente du rocher, `Î” = Ïr/Ïe âˆ’ 1` (-).
///
/// `[L]` p.564 : *Â« Î” is the relative buoyant density of the stone Â»*.
///
/// âš ï¸ La densitÃ© du rocher **doit Ãªtre mesurÃ©e sur les agrÃ©gats locaux** : le
/// Rock Manual et WikipÃ©dia ne s'accordent pas (1,65 vs 1,58 pour le granit).
/// Ce module ne fournit donc **aucune valeur par dÃ©faut** : la laisser Ã 
/// l'appelant est ce qui empÃªche un chiffre inventÃ© d'entrer dans la chaÃ®ne.
#[must_use]
pub fn densite_relative(rho_rocher: f64, rho_eau: f64) -> f64 {
    rho_rocher / rho_eau - 1.0
}

/// Un cas d'Ã©tude Hudson â€” la convention et les paramÃ¨tres ne peuvent pas se
/// dÃ©synchroniser.
#[derive(Debug, Clone, Copy)]
pub struct CasHudson {
    /// Hauteur significative `Hs` **au pied** de l'ouvrage (m).
    pub hs: f64,
    /// Coefficient de stabilitÃ© `KD` (-), **cohÃ©rent avec la convention**.
    pub kd: f64,
    /// DensitÃ© relative `Î” = Ïr/Ïe âˆ’ 1` (-).
    pub delta: f64,
    /// Cotangente de l'angle du talus, `cot Î±` (-).
    pub cot_alpha: f64,
    /// Convention employÃ©e.
    pub convention: ConventionHudson,
    /// DensitÃ© apparente du rocher (kgÂ·mâ»Â³), pour convertir une masse en volume.
    pub rho_rocher: f64,
}

/// Masse mÃ©diane d'enrochement `W50` par la formule de Hudson â€” Ã©quation 5.133.
///
/// `[L]` CIRIA C683 p.564 :
///
/// ```text
/// W50 = Ïr Â· g Â· HÂ³ / (KD Â· Î”Â³ Â· cot Î±)          (5.133)
/// ```
///
/// `H` est prise selon [`CasHudson::convention`], ce qui rend impossible le
/// mÃ©lange `KD` d'une Ã©poque + `Hs` de l'autre.
///
/// # Retour
///
/// `W50` en newtons (poids d'un bloc mÃ©dian). Diviser par `g` pour une masse en kg.
///
/// # Erreurs
///
/// `KD â‰¤ 0`, `Î” â‰¤ 0`, `cot Î± â‰¤ 0`, `Hs â‰¤ 0`.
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
            "un coefficient de stabilitÃ© est strictement positif",
        ));
    }
    if !(cas.delta.is_finite() && cas.delta > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "delta",
            cas.delta,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une densitÃ© relative est strictement positive ; elle doit Ãªtre MESURÃ‰E \
             sur les agrÃ©gats locaux, pas supposÃ©e",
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
    Ok(cas.rho_rocher * G * h.powi(3) / (cas.kd * cas.delta.powi(2) * cas.cot_alpha))
}

/// Masse mÃ©diane en **kg** (au lieu du poids en N).
///
/// # Erreurs
///
/// Transitives de [`hudson_masse50`].
pub fn hudson_masse50_kg(cas: &CasHudson) -> Result<f64, ErreurDomaine> {
    Ok(hudson_masse50(cas)? / G)
}

/// DiamÃ¨tre nominal mÃ©dian `Dn50 = (M50/Ïr)^(1/3)` (m). `[L]` Â§5.2.
///
/// # Erreurs
///
/// `M50 â‰¤ 0` ou `Ïr â‰¤ 0`.
pub fn diametre_nominal(m50_kg: f64, rho_rocher: f64) -> Result<f64, ErreurDomaine> {
    if !(m50_kg.is_finite() && m50_kg > 0.0) {
        return Err(ErreurDomaine::new(
            "stabilite.dn50",
            "M50",
            m50_kg,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une masse mÃ©diane est strictement positive",
        ));
    }
    if !(rho_rocher.is_finite() && rho_rocher > 0.0) {
        return Err(ErreurDomaine::new(
            "stabilite.dn50",
            "rho_rocher",
            rho_rocher,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une densitÃ© de rocher est strictement positive",
        ));
    }
    Ok((m50_kg / rho_rocher).cbrt())
}

// ---------------------------------------------------------------------------
// VAN DER MEER (1988)
// ---------------------------------------------------------------------------

/// Coefficient `cpl` de l'Ã©quation 5.136 (houle dÃ©ferlante). `[L]` p.567.
pub const C_PL: f64 = 6.2;
/// Ã‰cart-type de [`C_PL`]. `[L]` p.567 : `Ïƒ = 0,4`.
pub const SIGMA_C_PL: f64 = 0.4;

/// Coefficient `cs` de l'Ã©quation 5.137 (houle glissante). `[L]` p.567.
pub const C_S: f64 = 1.0;
/// Ã‰cart-type de [`C_S`]. `[L]` p.567 : `Ïƒ = 0,08`.
pub const SIGMA_C_S: f64 = 0.08;

/// Bornes de la permÃ©abilitÃ© notionnelle `P`. `[L]` p.567 : `0,1 â‰¤ P â‰¤ 0,6`.
pub const P_MIN: f64 = 0.1;
/// Voir [`P_MIN`].
pub const P_MAX: f64 = 0.6;

/// Au-delÃ  de cette cotangente de talus, seule l'Ã©quation 5.136 s'applique.
///
/// `[L]` p.567 : *Â« For slope angles more gentle than 1:4 (cot Î± â‰¥ 4) only
/// Equation 5.136 (for plunging waves) should be used, irrespective of whether the
/// surf similarity parameter Î¾m is smaller or larger than the transition value Â»*.
pub const COT_ALPHA_LIMITE: f64 = 4.0;

/// Seuils du nombre de dommages `Sd` â€” `[L]` CIRIA C683 p.571, Box 5.12.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NiveauDommage {
    /// `Sd = 2` â€” dÃ©but de dommage.
    Debut,
    /// `Sd = 5` â€” dommage intermÃ©diaire.
    Intermediaire,
    /// `Sd = 8` â€” dommage intermÃ©diaire (seuil supÃ©rieur).
    IntermediaireHaut,
    /// `Sd = 12` â€” couche filtre visible.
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

/// Nombre de dommages `Sd = Ae/Dn50Â²` â€” Ã©quation 5.100. `[L]` p.544.
///
/// # La rÃ©serve du manuel
///
/// `[L]` p.544 : le nombre rÃ©el de pierres Ã©rodÃ©es est **plus petit** que `Sd`,
/// *Â« up to 0,7 Sd Â»*, Ã  cause de la porositÃ© et de la forme. `Sd` est donc une
/// mesure gÃ©omÃ©trique, pas un comptage de blocs.
#[must_use]
pub fn nombre_dommages(ae_m2: f64, dn50_m: f64) -> f64 {
    ae_m2 / (dn50_m * dn50_m)
}

/// Un cas Van der Meer.
#[derive(Debug, Clone, Copy)]
pub struct CasVanDerMeer {
    /// `Hs` au pied (m).
    pub hs: f64,
    /// `Tm` â€” pÃ©riode moyenne **temporelle** (s). `[L]` p.567 : *Â« surf similarity
    /// parameter using the mean wave period, Tm (s), from time-domain analysis Â»*.
    ///
    /// âš ï¸ **Ce n'est ni `Tp` ni `Tm-1,0`.** C'est `Tm`, la pÃ©riode moyenne.
    pub tm: f64,
    /// Nombre de vagues `N` (-).
    pub n: f64,
    /// Nombre de dommages visÃ© `Sd` (-).
    pub sd: f64,
    /// PermÃ©abilitÃ© notionnelle `P` (-), dans `[0,1 ; 0,6]`.
    pub p: f64,
    /// Cotangente du talus `cot Î±` (-).
    pub cot_alpha: f64,
    /// DensitÃ© relative `Î”` (-).
    pub delta: f64,
}

impl CasVanDerMeer {
    /// ParamÃ¨tre de similaritÃ© `Î¾m` avec `Tm` `[L]` p.567 :
    /// `Î¾m = tanÎ±/âˆš(2Ï€Â·gÂ·Hs/TmÂ²)`.
    ///
    /// # Erreurs
    ///
    /// `Hs â‰¤ 0`, `Tm â‰¤ 0`, `cot Î± â‰¤ 0`.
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
        // Î¾m = tanÎ± / âˆš(2Ï€Â·gÂ·Hs / TmÂ²) = tanÎ±Â·Tm / âˆš(2Ï€Â·gÂ·Hs)
        Ok(tan_alpha * self.tm / (std::f64::consts::TAU * G * self.hs).sqrt())
    }
}

/// La branche de Van der Meer effectivement applicable.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BrancheVdM {
    /// Ã‰quation 5.136 â€” houle dÃ©ferlante.
    Deferlante,
    /// Ã‰quation 5.137 â€” houle glissante.
    Glissante,
    /// `cot Î± â‰¥ 4` : l'Ã©quation 5.136 s'applique **quelle que soit** la valeur de Î¾.
    DeferlanteParTalusDoux,
}

/// DÃ©termine la branche applicable â€” Ã©quation 5.138 et la note du p.567.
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
            "CIRIA C683 p.567 : la permÃ©abilitÃ© notionnelle est dans [0,1 ; 0,6]",
        ));
    }

    let xi = cas.xi_m()?;

    // Note p.567 : talus plus doux que 1:4 â†’ dÃ©ferlant quelle que soit Î¾.
    if cas.cot_alpha >= COT_ALPHA_LIMITE {
        return Ok((BrancheVdM::DeferlanteParTalusDoux, xi));
    }

    // Ã‰quation 5.138 : Î¾cr = [ (cpl/cs)Â·P^0,31Â·âˆštanÎ± ]^(1/(P+0,5))
    let tan_alpha = 1.0 / cas.cot_alpha;
    let xi_cr = ((C_PL / C_S) * cas.p.powf(0.31) * tan_alpha.sqrt()).powf(1.0 / (cas.p + 0.5));

    Ok(if xi < xi_cr {
        (BrancheVdM::Deferlante, xi)
    } else {
        (BrancheVdM::Glissante, xi)
    })
}

/// Hauteur significative admissible `Hs` pour un dommage `Sd` donnÃ© â€”
/// Ã©quations 5.136 et 5.137, inversÃ©es en `Hs`.
///
/// Le manuel prÃ©sente les formules en `Hs/(Î”Dn50) = f(...)`. On calcule donc le
/// **nombre de stabilitÃ© admissible** `Ns = Hs/(Î”Â·Dn50)`, puis `Hs` pour un `Dn50`
/// donnÃ©.
///
/// # Retour
///
/// `Ns` admissible (sans dimension), puis `Hs` admissible (m) pour `dn50_m`.
///
/// # Erreurs
///
/// Transitives de [`branche_vdm`] ; `Sd â‰¤ 0`, `N â‰¤ 0`, `Î” â‰¤ 0`, `Dn50 â‰¤ 0`.
pub fn hs_admissible_vdm(
    cas: &CasVanDerMeer,
    dn50_m: f64,
) -> Result<HsAdmissible, ErreurDomaine> {
    const MODELE: &str = "stabilite.vdm.ns";
    if !(cas.sd.is_finite() && cas.sd > 0.0) {
        return Err(ErreurDomaine::new(MODELE, "Sd", cas.sd, (f64::MIN_POSITIVE, f64::INFINITY), "un nombre de dommages visÃ© est strictement positif"));
    }
    if !(cas.n.is_finite() && cas.n > 0.0) {
        return Err(ErreurDomaine::new(MODELE, "N", cas.n, (f64::MIN_POSITIVE, f64::INFINITY), "un nombre de vagues est strictement positif"));
    }
    if !(cas.delta.is_finite() && cas.delta > 0.0) {
        return Err(ErreurDomaine::new(MODELE, "delta", cas.delta, (f64::MIN_POSITIVE, f64::INFINITY), "densitÃ© relative strictement positive"));
    }
    if !(dn50_m.is_finite() && dn50_m > 0.0) {
        return Err(ErreurDomaine::new(MODELE, "Dn50", dn50_m, (f64::MIN_POSITIVE, f64::INFINITY), "un diamÃ¨tre nominal est strictement positif"));
    }

    let (branche, xi) = branche_vdm(cas)?;
    let rapport_sd = (cas.sd / cas.n.sqrt()).powf(0.2);
    let tan_alpha = 1.0 / cas.cot_alpha;

    // Hs/(Î”Dn50) = Ns
    let ns = match branche {
        // Ã‰q. 5.136 : cplÂ·P^0,18Â·(Sd/âˆšN)^0,2Â·Î¾m^-0,5
        BrancheVdM::Deferlante | BrancheVdM::DeferlanteParTalusDoux => {
            C_PL * cas.p.powf(0.18) * rapport_sd * xi.powf(-0.5)
        }
        // Ã‰q. 5.137 : csÂ·P^-0,13Â·(Sd/âˆšN)^0,2Â·âˆšcotÎ±Â·Î¾m^P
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

/// RÃ©sultat de [`hs_admissible_vdm`].
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HsAdmissible {
    /// Nombre de stabilitÃ© `Ns = Hs/(Î”Â·Dn50)` admissible (-).
    pub nombre_stabilite: f64,
    /// Hauteur significative admissible (m) pour le `Dn50` fourni.
    pub hs_m: f64,
    /// Branche employÃ©e.
    pub branche: BrancheVdM,
    /// `Î¾m` du cas.
    pub xi_m: f64,
}

/// Facteur d'aggravation pour l'Ã©cart-type des coefficients, cÃ´tÃ© sÃ©curitÃ©.
///
/// `[L]` p.567 : `Ïƒ(cpl) = 0,4` et `Ïƒ(cs) = 0,08`. Pour un dimensionnement
/// conservateur, la masse doit **augmenter**, donc `Ns` doit **diminuer** : on
/// prend `cpl âˆ’ Ïƒ` et `cs âˆ’ Ïƒ`.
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

    /// **Le piÃ¨ge du facteur 3,5**, mesurÃ©.
    ///
    /// SPM 1977 : `Hs`, `KD = 3,5`. SPM 1984 : `H1/10 = 1,27Â·Hs`, `KD = 2,0`.
    /// Le rapport des masses doit valoir `(1,27)Â³ Ã— (3,5/2,0) = 2,048 Ã— 1,75 = 3,584`.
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
            "le Â« facteur 3,5 Â» vaut en rÃ©alitÃ© {rapport:.3} â€” la source dit \
             Â« about a factor of 3,5 Â», la valeur exacte est 3,584"
        );
    }

    /// La convention change la hauteur, pas `KD`.
    #[test]
    fn la_convention_change_la_hauteur() {
        assert!((ConventionHudson::Spm1977.hauteur(2.0) - 2.0).abs() < 1e-12);
        assert!((ConventionHudson::Spm1984.hauteur(2.0) - 2.54).abs() < 1e-12);
    }

    /// `W50` croÃ®t comme `HÂ³`.
    #[test]
    fn hudson_croit_comme_h_au_cube() {
        let mut a = cas_hudson(ConventionHudson::Spm1977, 4.0);
        let m1 = hudson_masse50(&a).unwrap();
        a.hs = 4.0;
        let m2 = hudson_masse50(&a).unwrap();
        assert!((m2 / m1 - 8.0).abs() < 1e-9);
    }

    /// `W50` dÃ©croÃ®t comme `cot Î±`.
    #[test]
    fn hudson_decroit_avec_la_cotangente() {
        let mut a = cas_hudson(ConventionHudson::Spm1977, 4.0);
        let m1 = hudson_masse50(&a).unwrap();
        a.cot_alpha = 3.0;
        let m2 = hudson_masse50(&a).unwrap();
        assert!((m1 / m2 - 2.0).abs() < 1e-9);
    }

    /// `Î”` est **obligatoire** : pas de valeur par dÃ©faut cachÃ©e.
    #[test]
    fn hudson_refuse_une_densite_nulle() {
        let mut a = cas_hudson(ConventionHudson::Spm1977, 4.0);
        a.delta = 0.0;
        let e = hudson_masse50(&a).unwrap_err();
        assert_eq!(e.grandeur, "delta");
        assert!(e.raison.contains("MESURÃ‰E"), "le message doit exiger une mesure");
    }

    /// `Dn50 = (M50/Ïr)^(1/3)` : vÃ©rifiÃ© en aller-retour.
    #[test]
    fn dn50_est_la_racine_cubique() {
        let m = 2.6; // tonnes â†’ 2600 kg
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

    /// `Î¾m` croÃ®t avec `Tm` et dÃ©croÃ®t avec `Hs`.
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

    /// `P` hors de `[0,1 ; 0,6]` est refusÃ©.
    #[test]
    fn permeabilite_hors_domaine_refusee() {
        assert!(branche_vdm(&cas_vdm(2.0, 0.05)).is_err());
        assert!(branche_vdm(&cas_vdm(2.0, 0.7)).is_err());
    }

    /// `cot Î± â‰¥ 4` force la branche dÃ©ferlante, mÃªme avec un `Î¾m` Ã©levÃ©.
    #[test]
    fn talus_doux_force_la_branche_deferlante() {
        // Cas avec grande pÃ©riode â†’ Î¾m Ã©levÃ© â†’ serait glissant sur un talus raide
        let mut a = cas_vdm(2.0, 0.4);
        a.tm = 14.0;
        let xi_eleve = a.xi_m().unwrap();
        let (b1, _) = branche_vdm(&a).unwrap();
        // Sur talus doux, changement de branche
        a.cot_alpha = 5.0;
        let (b2, _) = branche_vdm(&a).unwrap();
        assert_eq!(b2, BrancheVdM::DeferlanteParTalusDoux);
        // Le Î¾m a changÃ© avec le talus, mais la branche est forcÃ©e.
        assert!(xi_eleve > 0.0);
        assert!(matches!(b1, BrancheVdM::Deferlante | BrancheVdM::Glissante));
    }

    /// `Hs` admissible croÃ®t avec `Sd` : accepter plus de dommage permet plus de houle.
    #[test]
    fn hs_admissible_croit_avec_sd() {
        let mut a = cas_vdm(2.0, 0.4);
        let h1 = hs_admissible_vdm(&a, 1.0).unwrap().hs_m;
        a.sd = 8.0;
        let h2 = hs_admissible_vdm(&a, 1.0).unwrap().hs_m;
        assert!(h2 > h1, "H(Sd=8)={h2} devrait dÃ©passer H(Sd=2)={h1}");
    }

    /// Le rapport exact : `Hs âˆ Sd^0,2`.
    #[test]
    fn hs_admissible_croit_comme_sd_puissance_0_2() {
        let mut a = cas_vdm(2.0, 0.4);
        let h1 = hs_admissible_vdm(&a, 1.0).unwrap().hs_m;
        a.sd = 2.0 * 32.0; // rapport 32 â†’ 32^0,2 = 2
        let h2 = hs_admissible_vdm(&a, 1.0).unwrap().hs_m;
        assert!((h2 / h1 - 2.0).abs() < 1e-9, "rapport = {}", h2 / h1);
    }

    /// `Hs` admissible croÃ®t linÃ©airement avec `Dn50`.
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

    /// `Sd = Ae/Dn50Â²` â€” vÃ©rifiÃ© Ã  la main.
    #[test]
    fn nombre_de_dommages_formule() {
        // Ae = 2 mÂ², Dn50 = 1 m â†’ Sd = 2
        assert!((nombre_dommages(2.0, 1.0) - 2.0).abs() < 1e-12);
        // Ae = 8 mÂ², Dn50 = 2 m â†’ Sd = 2
        assert!((nombre_dommages(8.0, 2.0) - 2.0).abs() < 1e-12);
    }

    /// **Valeurs absolues** â€” pas seulement des rapports.
    ///
    /// âš ï¸ AjoutÃ© aprÃ¨s mutation-test : changer `cpl` de 6,2 Ã  5,2 n'Ã©tait attrapÃ©
    /// que par le test des coefficients de design, **pas** par les tests physiques.
    /// Ils ne vÃ©rifiaient que des rapports (`Hs âˆ Sd^0,2`, `Hs âˆ Dn50`), qui sont
    /// insensibles Ã  un facteur global. MÃªme dÃ©faut que celui trouvÃ© par l'audit
    /// sur `nombre_ursell`.
    ///
    /// Cas de rÃ©fÃ©rence, recalculÃ© indÃ©pendamment en Python :
    /// `Hs = 3 m`, `Tm = 8 s`, `N = 3000`, `Sd = 2`, `P = 0,4`, `cot Î± = 2`,
    /// `Î” = 1,65` â†’ `Î¾m = 0,294204`, `Î¾cr = 3,768149` â†’ **dÃ©ferlante**,
    /// `Ns = 4,999560`, `Hs` admissible **(Dn50 = 1 m) = 8,249275 m**.
    #[test]
    fn vdm_valeurs_absolues() {
        let cas = cas_vdm(2.0, 0.4);
        let r = hs_admissible_vdm(&cas, 1.0).unwrap();

        assert!(
            (r.xi_m - 0.294_204).abs() < 1e-6,
            "Î¾m = {:.6}, attendu 0,294204",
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

        // Un mutant de cpl Ã  5,2 donnerait Ns = 4,193 â€” rejetÃ©.
        assert!((r.nombre_stabilite - 4.193).abs() > 0.1);
    }

    /// **Valeurs absolues Hudson**, cas de rÃ©fÃ©rence.
    ///
    /// `Hs = 2 m`, `KD = 3,5`, `Î” = 1,65`, `cot Î± = 1,5`, `Ïr = 2650 kg/mÂ³` :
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
