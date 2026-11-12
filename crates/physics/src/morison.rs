//! Charge de Morison sur un cylindre — coefficients de **DNV-RP-C205**.
//!
//! # Sources
//!
//! - **`[V]` DNV-RP-C205 *Environmental Conditions and Environmental Loads***,
//!   édition août 2017 (aussi avril 2014 / octobre 2010), §6.6 à §6.9.
//!   C'est le document de référence des coefficients `CD` et `CM`.
//! - **`[L]` Sarpkaya (2010), *Wave Forces on Offshore Structures***, ch.3 §3.9,
//!   équations 3.9.13 à 3.9.15, pour la **structure** du problème.
//!
//! # Ce que Sarpkaya a établi, et qui change la façon de paramétrer
//!
//! `[L]` Sarpkaya p.77, équation 3.9.14 :
//!
//! ```text
//! Cd = f1(K, Re, k/D, t/T)
//! ```
//!
//! puis équation 3.9.15, après élimination du temps :
//!
//! ```text
//! Ci = fi(K, β, k/D)     avec    β = Re/K = D²/(ν·T)
//! ```
//!
//! Sarpkaya écrit que c'est **`β`**, et non `Re`, qui universalise les
//! coefficients : *« Its universality was not known until 1976 »*.
//!
//! **DNV-RP-C205 emploie toutefois `(Re, KC, Δ)`** directement.
//!
//! # ⚠️ CE MODULE N'IMPLÉMENTE QUE `(KC, Δ)` — PAS `Re`
//!
//! Une version précédente de cet en-tête affirmait : *« On suit le document de
//! référence pour le calcul »*. **C'était faux**, et l'audit du 12/11/2026 l'a
//! relevé.
//!
//! DNV-RP-C205 §6.7.1.1 `[V]` : *« Two-dimensional drag coefficients ... as a
//! function of Reynolds number are given in Figure 6-6. There is a distinct
//! **drop** in the drag coefficient in a certain Reynolds number range. This is
//! referred to as the **critical flow regime**, and is very pronounced for a
//! smooth circular cylinder. »*
//!
//! **Figure 6-6 n'a pas été lue.** Elle est graphique, et l'inventer serait
//! exactement ce que le projet interdit. Conséquence assumée :
//!
//! - `CD` ne dépend que de `KC` et de `Δ` ;
//! - le **régime critique** — où `CD` chute brutalement, typiquement de ~1,2 à
//!   ~0,3 — n'est **pas** modélisé ;
//! - pour un cylindre dans ce régime, ce module **surestime** la traînée. Le sens
//!   de l'erreur est connu, ce qui la rend présentable — mais elle doit être
//!   **affichée**, pas cachée.
//!
//! [`ForceLineique::re`] expose le Reynolds calculé pour que l'interface puisse
//! signaler à l'utilisateur qu'il est peut-être dans le régime critique.
//!
//! # Les coefficients : ce qui est CERTIFIÉ et ce qui ne l'est pas
//!
//! Les formules ci-dessous sont **explicites dans DNV-RP-C205** et donc codables
//! `[V]`. En revanche, les **figures** 6-6 à 6-8 (courbes `Cd(Re)` par régime)
//! ne sont pas extractibles par lecture automatique : ce module **n'invente pas**
//! de table par régime. Il emploie les formules publiées, qui couvrent le régime
//! post-critique — celui d'un ouvrage côtier réel.

use crate::erreur::ErreurDomaine;

/// Viscosité cinématique de l'eau de mer (m²·s⁻¹).
///
/// ⚠️ **`[NV]`** — valeur usuelle pour l'eau de mer à 15 °C. DNV-RP-C205 renvoie
/// à son annexe F pour la valeur exacte selon température et salinité. Varier
/// `ν` de 10 % change `Re` de 10 %, donc peut changer de régime.
pub const NU_EAU_MER: f64 = 1.05e-6;

/// Rugosité relative `Δ = k/D` en deçà de laquelle le cylindre est lisse.
pub const DELTA_LISSE: f64 = 1.0e-4;
/// Rugosité relative `Δ = k/D` au-delà de laquelle le cylindre est rugueux.
pub const DELTA_RUGUEUX: f64 = 1.0e-2;

/// Coefficient de traînée stationnaire lisse `CDS = 0,65` `[V]` §6.7.1.5.
pub const CDS_LISSE: f64 = 0.65;
/// Coefficient de traînée stationnaire rugueux `CDS = 1,05` `[V]` §6.7.1.5.
pub const CDS_RUGUEUX: f64 = 1.05;

/// Coefficient stationnaire `CDS(Δ)` — DNV-RP-C205 §6.7.1.5 `[V]`.
///
/// ```text
/// CDS(Δ) = 0,65                          si Δ < 10⁻⁴
///        = (29 + 4·log₁₀Δ)/20            si 10⁻⁴ ≤ Δ ≤ 10⁻²
///        = 1,05                          si Δ > 10⁻²
/// ```
///
/// Le raccord est continu aux bornes : `(29 + 4·(−4))/20 = 0,65` et
/// `(29 + 4·(−2))/20 = 1,05`. Vérifié par test.
#[must_use]
pub fn cds_delta(delta: f64) -> f64 {
    if !delta.is_finite() || delta <= 0.0 {
        return CDS_LISSE;
    }
    if delta < DELTA_LISSE {
        CDS_LISSE
    } else if delta > DELTA_RUGUEUX {
        CDS_RUGUEUX
    } else {
        (29.0 + 4.0 * delta.log10()) / 20.0
    }
}

/// Facteur d'amplification de sillage `ψ(KC)` — DNV-RP-C205 §6.7.2.2 `[V]`.
///
/// ```text
/// Cπ     = 1,50 − 0,024·(12/CDS − 10)
/// ψ(KC)  = Cπ + 0,10·(KC − 12)              si 2 ≤ KC < 12
///        = Cπ − 1,00                        si 0,75 ≤ KC < 2
///        = Cπ − 1,00 − 2,00·(KC − 0,75)     si KC < 0,75
/// ```
///
/// Au-delà de `KC = 12`, le facteur vaut `Cπ` (palier asymptotique) : le document
/// donne la formule pour `KC < 12` et les courbes au-delà.
///
/// Le nom garde la casse mathématique (`ψ_KC`, écrit `psi_KC`) plutôt que
/// `psi_kc` : c'est la notation du document, et la retrouver à l'identique rend
/// la vérification contre la source possible. L'exception est explicite.
#[allow(non_snake_case)]
#[must_use]
pub fn psi_KC(kc: f64, cds: f64) -> f64 {
    let c_pi = 1.50 - 0.024 * (12.0 / cds - 10.0);

    if kc >= 12.0 {
        c_pi
    } else if kc >= 2.0 {
        c_pi + 0.10 * (kc - 12.0)
    } else if kc >= 0.75 {
        c_pi - 1.00
    } else {
        c_pi - 1.00 - 2.00 * (kc - 0.75)
    }
}

/// Coefficient de traînée `CD` — DNV-RP-C205 §6.7.2.1 `[V]`.
///
/// `CD = CDS(Δ) · ψ(KC)`.
#[must_use]
pub fn coefficient_trainee(kc: f64, delta: f64) -> f64 {
    let cds = cds_delta(delta);
    cds * psi_KC(kc, cds)
}

/// Coefficient de masse `CM = 1 + CA` — DNV-RP-C205 §6.9.1 `[V]`.
///
/// ```text
/// CM = 2,0                                          si KC < 3
///    = max[2,0 − 0,044·(KC − 3) ; 1,6 − (CDS − 0,65)]  si KC > 3
/// ```
///
/// ⚠️ La **2010** édition donnait cette formule pour `CA` (avec `1,0` et `0,6`) ;
/// la **2017** la donne pour `CM` (avec `2,0` et `1,6`). La valeur `Cm = 2` pour
/// `KC < 3` est identique dans les deux : `CA = 1,0` équivaut à `CM = 2,0`.
/// Ce module suit l'édition 2017, et le test le vérifie.
#[must_use]
pub fn coefficient_masse(kc: f64, delta: f64) -> f64 {
    if kc < 3.0 {
        return 2.0;
    }
    let cds = cds_delta(delta);
    let decroissance = 2.0 - 0.044 * (kc - 3.0);
    let plancher = 1.6 - (cds - CDS_LISSE);
    decroissance.max(plancher)
}

/// Nombre de Keulegan-Carpenter `KC = vm·T/D` `[V]` DNV-RP-C205 §6.6.1.1.
///
/// En zone de houle, `KC = πH/D` — relation exacte pour une houle linéaire de
/// hauteur `H` sur un cylindre vertical en eau profonde.
#[must_use]
pub fn nombre_keulegan_carpenter(v_max: f64, t: f64, diametre: f64) -> f64 {
    v_max * t / diametre
}

/// Nombre de Reynolds `Re = v·D/ν` `[V]` §6.6.1.1.
#[must_use]
pub fn nombre_reynolds(v: f64, diametre: f64, nu: f64) -> f64 {
    v * diametre / nu
}

/// Paramètre de fréquence `β = Re/KC = D²/(ν·T)` `[L]` Sarpkaya éq. 3.9.15.
///
/// C'est le paramètre que Sarpkaya identifie comme **universel** pour les
/// coefficients, à la place de `Re`. Exposé comme diagnostic.
#[must_use]
pub fn beta_sarpkaya(diametre: f64, nu: f64, t: f64) -> f64 {
    diametre * diametre / (nu * t)
}

/// Paramètres d'une houle au droit d'un cylindre, calculés une fois.
#[derive(Debug, Clone, Copy)]
pub struct Cylindre {
    /// Diamètre `D` (m).
    pub diametre: f64,
    /// Hauteur de houle `H` (m).
    pub hauteur: f64,
    /// Période `T` (s).
    pub periode: f64,
    /// Rugosité absolue `k` (m) — 0 pour un cylindre lisse.
    pub rugosite: f64,
    /// Viscosité cinématique `ν` (m²·s⁻¹).
    pub nu: f64,
}

impl Cylindre {
    /// `KC` estimé par `πH/D`, relation de zone de houle `[V]` §6.6.1.1.
    #[must_use]
    pub fn kc(&self) -> f64 {
        std::f64::consts::PI * self.hauteur / self.diametre
    }

    /// Rugosité relative `Δ = k/D`.
    #[must_use]
    pub fn delta(&self) -> f64 {
        if self.diametre > 0.0 {
            self.rugosite / self.diametre
        } else {
            0.0
        }
    }

    /// Une force par unité de longueur, à un point et un instant donnés.
    ///
    /// `u` vitesse horizontale (m·s⁻¹), `du_dt` accélération horizontale (m·s⁻²).
    ///
    /// ```text
    /// dF/dz = CD·(ρ/2)·D·|u|·u  +  CM·ρ·(πD²/4)·du/dt        [V] DNV §6.6
    /// ```
    ///
    /// # ⚠️ LIMITE MAJEURE — `Re` n'entre PAS dans le calcul
    ///
    /// DNV-RP-C205 §6.6.1.1 `[V]` exige `CD = CD(Re, KC, Δ)` et `CM = CM(Re, KC, Δ)`.
    /// §6.7.1.1 précise : *« Two-dimensional drag coefficients ... as a function of
    /// Reynolds number are given in Figure 6-6. There is a distinct **drop** in the
    /// drag coefficient in a certain Reynolds number range. This is referred to as
    /// the **critical flow regime**. »*
    ///
    /// **Ce module ne tient compte que de `KC` et `Δ`.** Reynolds est calculé
    /// ([`nombre_reynolds`]) mais **n'entre pas** dans `CD` : Figure 6-6 est une
    /// figure, elle n'a pas été lue, et l'inventer serait exactement ce que le
    /// projet interdit.
    ///
    /// **Conséquence physique :** le régime critique — où `CD` chute brutalement,
    /// typiquement de 1,2 à 0,3 — n'est **pas** modélisé. Pour un cylindre dans
    /// ce régime, ce module **surestime** la traînée.
    ///
    /// L'audit du 12/11/2026 a trouvé ce défaut : le commentaire de tête annonçait
    /// `(Re, KC, Δ)` et le code n'en employait que deux sur trois.
    ///
    /// # Erreurs
    ///
    /// `D ≤ 0`, `T ≤ 0`, `H < 0`, `nu ≤ 0`.
    pub fn force_lineique(&self, u: f64, du_dt: f64, rho: f64) -> Result<ForceLineique, ErreurDomaine> {
        const MODELE: &str = "morison.force";
        self.verifier(MODELE)?;

        let kc = self.kc();
        let delta = self.delta();
        let cd = coefficient_trainee(kc, delta);
        let cm = coefficient_masse(kc, delta);

        // Re est calculé pour l'exposer au diagnostic — mais n'entre PAS dans CD.
        // Voir l'avertissement de la doc ci-dessus.
        let re = nombre_reynolds(u.abs(), self.diametre, self.nu);

        // Traînée : quadratique en u, de même signe que u.
        let trainee = cd * 0.5 * rho * self.diametre * u.abs() * u;
        // Inertie : linéaire en du/dt.
        let inertie = cm * rho * (std::f64::consts::PI * self.diametre * self.diametre / 4.0) * du_dt;

        Ok(ForceLineique {
            trainee,
            inertie,
            cd,
            cm,
            kc,
            re,
        })
    }

    fn verifier(&self, modele: &'static str) -> Result<(), ErreurDomaine> {
        if !(self.diametre.is_finite() && self.diametre > 0.0) {
            return Err(ErreurDomaine::new(
                modele,
                "diametre",
                self.diametre,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "un diamètre de cylindre est strictement positif",
            ));
        }
        if !(self.periode.is_finite() && self.periode > 0.0) {
            return Err(ErreurDomaine::new(
                modele,
                "periode",
                self.periode,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "une période est strictement positive",
            ));
        }
        if !(self.hauteur.is_finite() && self.hauteur >= 0.0) {
            return Err(ErreurDomaine::new(
                modele,
                "hauteur",
                self.hauteur,
                (0.0, f64::INFINITY),
                "une hauteur de houle est positive ou nulle",
            ));
        }
        if !(self.nu.is_finite() && self.nu > 0.0) {
            return Err(ErreurDomaine::new(
                modele,
                "nu",
                self.nu,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "une viscosité cinématique est strictement positive",
            ));
        }
        Ok(())
    }
}

/// Décomposition d'une force de Morison par unité de longueur (N·m⁻¹).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ForceLineique {
    /// Part de traînée (N·m⁻¹).
    pub trainee: f64,
    /// Part d'inertie (N·m⁻¹).
    pub inertie: f64,
    /// Coefficient de traînée employé.
    pub cd: f64,
    /// Coefficient de masse employé.
    pub cm: f64,
    /// Nombre de Keulegan-Carpenter du cas.
    pub kc: f64,
    /// Nombre de Reynolds au moment du calcul — **diagnostic seulement**.
    ///
    /// ⚠️ Ce nombre n'entre **pas** dans `CD` : voir l'avertissement de
    /// [`Cylindre::force_lineique`]. Il est exposé pour que l'interface puisse
    /// signaler à l'utilisateur qu'il est peut-être dans le régime critique, où
    /// `CD` devrait chuter (DNV Figure 6-6) et où ce module surestime la traînée.
    pub re: f64,
}

impl ForceLineique {
    /// Force totale par unité de longueur (N·m⁻¹).
    #[must_use]
    pub fn totale(&self) -> f64 {
        self.trainee + self.inertie
    }
}

/// Longueur d'onde locale `L` (m) pour le critère de diffraction.
///
/// Reprise de [`crate::houle::longueur_onde`] via la résolution de dispersion, pour
/// que le test `D/L < 0,2` ne duplique pas la physique.
///
/// # Erreurs
///
/// Transitives de [`crate::houle::resoudre_k`].
///
/// ⚠️ **Retirée du périmètre public le 12/11/2026** (constat G-24 de l'audit) :
/// cette fonction n'avait **aucun appelant**. Elle a été conservée en `#[cfg(test)]`
/// ci-dessous, où l'utilise le test de validité du critère — c'est son seul usage.
///
/// ⚠️⚠️ **RÉINTÉGRÉE EN PRODUCTION LE MÊME JOUR (constat C-04).** `verifier_domaine_morison`
/// prend désormais `(D, T, h)` et doit résoudre `L` lui-même : cette fonction a
/// donc un appelant, et celui-là est réel. La retirer avait été correct **au
/// moment où on l'a fait** — elle est devenue nécessaire en corrigeant C-04.
///
/// # Erreurs
///
/// Transitives de [`crate::houle::resoudre_k`].
pub fn longueur_onde_locale(t: f64, d: f64) -> Result<f64, ErreurDomaine> {
    let k = crate::houle::resoudre_k(t, d)?;
    Ok(crate::houle::longueur_onde(k))
}

/// Critère de validité de Morison : `D/L < 0,2`.
///
/// # Statut : `[NV]`
///
/// **DNV-RP-C205 ne fixe pas ce seuil** dans les sections lues. Le `0,2` est une
/// pratique courante : au-delà, l'hypothèse « le cylindre ne perturbe pas le
/// champ incident » tombe et il faut un modèle de diffraction
/// (MacCamy-Fuchs ou équivalent).
///
/// Il est donc exposé comme **paramètre**, avec ce statut, plutôt que caché.
pub const SEUIL_DIFFRACTION: f64 = 0.2;

/// Vérifie que le cylindre est dans le domaine de Morison.
///
/// # ⚠️⚠️ Signature corrigée le 12/11/2026 — constat C-04 de l'audit de clôture
///
/// La version précédente était `verifier_domaine_morison(diametre, longueur_onde)`.
/// **Un appelant qui dimensionne une pile n'a pas `L` sous la main** : il a le
/// diamètre `D`, la période `T` et la profondeur `h`. La longueur d'onde se
/// calcule, elle ne se « passe » pas.
///
/// L'auditeur avait identifié le piège exact : le futur appelant aurait pris la
/// seule longueur disponible dans son contexte — `tan α` d'un talus — et le
/// rapport serait devenu `D/tanα`. Un nombre parfaitement plausible, pour une
/// grandeur qui n'a rien à voir. **Aucune erreur de type ne l'aurait arrêté** :
/// les deux sont des `f64`.
///
/// La fonction prend maintenant **ce que l'appelant possède**, et résout `L`
/// elle-même par [`longueur_onde_locale`].
///
/// [`verifier_domaine_morison_depuis_longueur`] reste disponible pour le cas où
/// `L` a réellement été calculé en amont.
///
/// Returns une [ErreurDomaine] dont la raison **dit** que le seuil est `[NV]`.
///
/// # Erreurs
///
/// Erreur de [`longueur_onde_locale`] si `T` ou `h` sortent du domaine de
/// dispersion, ou erreur de domaine si `D/L ≥ 0,2`.
#[must_use = "le résultat dit si Morison s'applique : l'ignorer annule le contrôle"]
pub fn verifier_domaine_morison(
    diametre: f64,
    periode: f64,
    profondeur: f64,
) -> Result<(), ErreurDomaine> {
    let longueur_onde = longueur_onde_locale(periode, profondeur)?;
    verifier_domaine_morison_depuis_longueur(diametre, longueur_onde)
}

/// Variante qui part d'une longueur d'onde **déjà calculée**.
///
/// ⚠️ Préférer [`verifier_domaine_morison`], qui part de `(D, T, h)` — voir le
/// constat C-04 : passer une longueur d'onde qui n'en est pas une produit un
/// rapport plausible et faux.
///
/// # Erreurs
///
/// Erreur de domaine si `D/L ≥ 0,2`.
#[must_use = "le résultat dit si Morison s'applique : l'ignorer annule le contrôle"]
pub fn verifier_domaine_morison_depuis_longueur(
    diametre: f64,
    longueur_onde: f64,
) -> Result<(), ErreurDomaine> {
    let rapport = diametre / longueur_onde;
    if rapport < SEUIL_DIFFRACTION {
        Ok(())
    } else {
        Err(ErreurDomaine::new(
            "morison.domaine",
            "D/L",
            rapport,
            (0.0, SEUIL_DIFFRACTION),
            "au-delà de D/L = 0,2 le cylindre perturbe le champ incident et Morison \
             ne s'applique plus (seuil de pratique [NV] : DNV-RP-C205 ne le chiffre pas)",
        ))
    }
}

// ⚠️ `G_TEST` a été SUPPRIMÉE ici le 12/11/2026 (round 77).
//
// Elle existait encore : `pub const G_TEST: f64 = G;`, `#[doc(hidden)]`,
// **jamais lue nulle part** — et le goal du projet la listait pourtant parmi
// les cicatrices « ✅ DÉJÀ CORRIGÉES ».
//
// La documentation affirmait donc une correction qui n'avait pas eu lieu.
// C'est exactement le défaut que l'audit final reprochait au dépôt : *« une
// correction DÉCRITE n'est pas une correction VÉRIFIÉE »*.
//
// Le test de cohérence utilise directement `crate::G`.

#[cfg(test)]
mod tests {
    use super::*;

    /// Le raccord de `CDS(Δ)` est continu aux deux bornes.
    /// **C-04 — la signature prend `(D, T, h)`, pas une longueur qu'on n'a pas.**
    ///
    /// ⚠️ Constat de l'audit de clôture : un appelant qui dimensionne une pile n'a
    /// pas `L`. Il a `D`, `T` et `h`. L'ancienne signature l'aurait poussé à passer
    /// la seule longueur présente dans son contexte — `tan α` d'un talus — et le
    /// rapport serait devenu `D/tanα`. **Plausible et faux, sans erreur de type.**
    #[test]
    fn c04_le_domaine_se_calcule_depuis_periode_et_profondeur() {
        // Une pile de 2 m de diamètre, houle de 10 s, 20 m de fond.
        // L ≈ 87 m en eau profonde → D/L ≈ 0,023 : Morison s'applique.
        assert!(
            verifier_domaine_morison(2.0, 10.0, 20.0).is_ok(),
            "D = 2 m, T = 10 s, h = 20 m : D/L doit être bien sous 0,2"
        );

        // Et une longueur calculée à part doit donner le MÊME verdict.
        let l = longueur_onde_locale(10.0, 20.0).unwrap();
        assert!(
            verifier_domaine_morison_depuis_longueur(2.0, l).is_ok(),
            "les deux chemins doivent concorder (L = {l:.3} m)"
        );

        // Un cylindre énorme sur eau peu profonde : hors domaine.
        let erreur = verifier_domaine_morison(40.0, 10.0, 20.0)
            .expect_err("D = 40 m sur D/L ≈ 0,46 doit sortir du domaine");
        assert!(
            erreur.to_string().contains("D/L"),
            "l'erreur doit nommer le rapport : {erreur}"
        );

        // ⚠️ LE PIÈGE FERMÉ : si on passait `tan α` par erreur, avec une pente
        // 1:3 (`tan α = 0,333`), le rapport vaudrait `2/0,333 = 6` — donc REFUSÉ.
        // L'ancienne signature aurait accepté cet appel sans broncher.
        let avec_tan_alpha = verifier_domaine_morison_depuis_longueur(2.0, 1.0 / 3.0);
        assert!(
            avec_tan_alpha.is_err(),
            "passer tanα comme longueur doit être REFUSÉ — c'est le piège C-04"
        );
    }
    #[test]
    fn cds_raccorde_continuement() {
        assert!((cds_delta(1.0e-4) - CDS_LISSE).abs() < 1e-12);
        assert!((cds_delta(1.0e-2) - CDS_RUGUEUX).abs() < 1e-12);
        // Valeur intermédiaire : Δ = 1e-3 → (29 + 4·(−3))/20 = 17/20 = 0,85
        assert!((cds_delta(1.0e-3) - 0.85).abs() < 1e-12);
    }

    /// `CM = 2` pour `KC < 3`, quelle que soit la rugosité `[V]` §6.9.1.1.
    #[test]
    fn cm_vaut_deux_sous_kc_trois() {
        for &kc in &[0.1, 1.0, 2.9] {
            for &delta in &[0.0, 1e-3, 1e-1] {
                assert!((coefficient_masse(kc, delta) - 2.0).abs() < 1e-12, "KC={kc}, Δ={delta}");
            }
        }
    }

    /// `CM` décroît au-delà de `KC = 3`, et ne descend pas sous son plancher.
    #[test]
    fn cm_decroit_apres_kc_trois() {
        let cm3 = coefficient_masse(3.0, 0.0);
        let cm10 = coefficient_masse(10.0, 0.0);
        let cm50 = coefficient_masse(50.0, 0.0);
        assert!(cm3 > cm10, "{cm3} > {cm10}");
        assert!(cm10 > cm50 || (cm10 - cm50).abs() < 1e-12, "plancher atteint");

        // Plancher lisse : 1,6 − (0,65 − 0,65) = 1,6
        assert!(cm50 >= 1.6 - 1e-12, "CM={cm50} sous le plancher 1,6");
    }

    /// `CD` pour un cylindre lisse à grand `KC` tend vers **`CDS · Cπ`**, pas
    /// vers `CDS`.
    ///
    /// ⚠️ Une première version de ce test attendait `0,65` et échouait sur
    /// `0,843`. Le code avait raison : le facteur `ψ(KC)` ne tend **pas** vers 1,
    /// il tend vers `Cπ = 1,50 − 0,024·(12/CDS − 10)`.
    ///
    /// Pour un cylindre lisse : `Cπ = 1,296923`, donc
    /// `CD → 0,65 × 1,296923 = 0,843000`.
    #[test]
    fn cd_lisse_tend_vers_cds_fois_cpi() {
        let c_pi = 1.50 - 0.024 * (12.0 / CDS_LISSE - 10.0);
        let attendu = CDS_LISSE * c_pi;

        for &kc in &[12.0, 50.0, 200.0] {
            let cd = coefficient_trainee(kc, 0.0);
            assert!(
                (cd - attendu).abs() < 1e-9,
                "CD à KC={kc} = {cd}, attendu CDS·Cπ = {attendu}"
            );
        }

        // Et il vaut bien 0,843, valeur prédite à la main.
        assert!(
            (attendu - 0.843).abs() < 1e-9,
            "CDS·Cπ = {attendu}, attendu 0,843"
        );
    }

    /// `CD` est plus grand pour un cylindre rugueux.
    #[test]
    fn cd_rugueux_depasse_cd_lisse() {
        assert!(coefficient_trainee(10.0, 5e-2) > coefficient_trainee(10.0, 0.0));
    }

    /// `ψ(KC)` vaut exactement `Cπ − 1` pour `0,75 ≤ KC < 2`.
    #[test]
    fn psi_au_palier_bas() {
        for &cds in &[CDS_LISSE, CDS_RUGUEUX] {
            let c_pi = 1.50 - 0.024 * (12.0 / cds - 10.0);
            let psi = psi_KC(1.0, cds);
            assert!((psi - (c_pi - 1.0)).abs() < 1e-12);
        }
    }

    /// `ψ(KC)` vérifie la forme montante pour `2 ≤ KC < 12`.
    #[test]
    fn psi_monte_entre_2_et_12() {
        let cds = CDS_LISSE;
        let c_pi = 1.50 - 0.024 * (12.0 / cds - 10.0);
        assert!((psi_KC(2.0, cds) - (c_pi - 1.0)).abs() < 1e-12);
        assert!((psi_KC(12.0, cds) - c_pi).abs() < 1e-12);
        assert!((psi_KC(7.0, cds) - (c_pi - 0.5)).abs() < 1e-12);
    }

    /// La traînée est quadratique et de même signe que `u`.
    #[test]
    fn la_trainee_est_quadratique_et_signee() {
        let c = Cylindre { diametre: 1.0, hauteur: 2.0, periode: 8.0, rugosite: 0.0, nu: NU_EAU_MER };
        let rho = 1025.0;

        let a = c.force_lineique(1.0, 0.0, rho).unwrap();
        let b = c.force_lineique(2.0, 0.0, rho).unwrap();
        let n = c.force_lineique(-1.0, 0.0, rho).unwrap();

        assert!((b.trainee / a.trainee - 4.0).abs() < 1e-9, "quadratique : {}", b.trainee / a.trainee);
        assert!(n.trainee < 0.0, "u négatif doit donner une traînée négative");
        assert!((n.trainee + a.trainee).abs() < 1e-9, "symétrie |u|u");
    }

    /// L'inertie est linéaire et change de signe avec l'accélération.
    #[test]
    fn l_inertie_est_lineaire() {
        let c = Cylindre { diametre: 1.0, hauteur: 2.0, periode: 8.0, rugosite: 0.0, nu: NU_EAU_MER };
        let rho = 1025.0;
        let a = c.force_lineique(0.0, 1.0, rho).unwrap();
        let b = c.force_lineique(0.0, 3.0, rho).unwrap();
        let n = c.force_lineique(0.0, -1.0, rho).unwrap();

        assert!((b.inertie / a.inertie - 3.0).abs() < 1e-9);
        assert!((n.inertie + a.inertie).abs() < 1e-9);
        assert!(a.trainee.abs() < 1e-12, "u=0 → pas de traînée");
    }

    /// **Le maximum de `|F|` peut dépasser les deux valeurs aux extrema.**
    ///
    /// ⚠️ La formulation initiale affirmait que le maximum tombe *toujours*
    /// entre les extrema. **Faux** : à `θ = π/2`, `u = 0` et `du/dt` est maximal,
    /// donc l'inertie seule y atteint déjà un extremum. Le maximum balayé valait
    /// exactement `a_max` (1279,2 = 1279,2).
    ///
    /// Ce que la physique dit : quand la **traînée et l'inertie sont du même
    /// ordre**, leur somme dépasse chacune. Quand l'inertie domine (grande
    /// période, petit diamètre), la somme plafonne à `a_max`. Les deux régimes
    /// sont ici testés séparément.
    #[test]
    fn le_maximum_depasse_les_extrema_quand_trainee_et_inertie_sont_comparables() {
        let d = 0.3;
        let h = 1.5;
        let t = 4.0;
        let rho = 1025.0;
        let omega = std::f64::consts::TAU / t;
        let u_max = std::f64::consts::PI * h / t;
        let a_max = omega * u_max;

        let c = Cylindre { diametre: d, hauteur: h, periode: t, rugosite: 0.0, nu: NU_EAU_MER };

        let mut max_total = 0.0_f64;
        for i in 0..2000 {
            let theta = i as f64 * std::f64::consts::TAU / 2000.0;
            let u = u_max * theta.cos();
            let du_dt = omega * u_max * theta.sin();
            max_total = max_total.max(c.force_lineique(u, du_dt, rho).unwrap().totale().abs());
        }

        let au_max_u = c.force_lineique(u_max, 0.0, rho).unwrap().totale().abs();
        let au_max_a = c.force_lineique(0.0, a_max, rho).unwrap().totale().abs();

        assert!(
            max_total > au_max_u,
            "traînée : le max balayé ({max_total:.1}) devrait dépasser u_max ({au_max_u:.1})"
        );
        assert!(
            max_total > au_max_a * 1.001,
            "inertie : le max balayé ({max_total:.1}) devrait dépasser a_max ({au_max_a:.1})"
        );
    }

    /// Le régime dominé par l'inertie : le maximum EST au `du/dt` maximal.
    #[test]
    fn en_regime_d_inertie_le_maximum_est_au_max_de_du_dt() {
        let d = 1.0;
        let h = 3.0;
        let t = 8.0;
        let rho = 1025.0;
        let omega = std::f64::consts::TAU / t;
        let u_max = std::f64::consts::PI * h / t;
        let a_max = omega * u_max;
        let c = Cylindre { diametre: d, hauteur: h, periode: t, rugosite: 0.0, nu: NU_EAU_MER };

        let max_balaye = (0..2000)
            .map(|i| {
                let th = i as f64 * std::f64::consts::TAU / 2000.0;
                c.force_lineique(u_max * th.cos(), omega * u_max * th.sin(), rho)
                    .unwrap()
                    .totale()
                    .abs()
            })
            .fold(0.0_f64, f64::max);

        let au_max_a = c.force_lineique(0.0, a_max, rho).unwrap().totale().abs();
        assert!(
            (max_balaye / au_max_a - 1.0).abs() < 1e-3,
            "max balayé {max_balaye:.3} vs a_max {au_max_a:.3}"
        );
    }

    /// Le critère de diffraction rejette un cylindre trop gros.
    #[test]
    fn critere_de_diffraction() {
        assert!(verifier_domaine_morison_depuis_longueur(1.0, 20.0).is_ok()); // D/L = 0,05
        let e = verifier_domaine_morison_depuis_longueur(5.0, 10.0).unwrap_err(); // D/L = 0,5
        assert_eq!(e.grandeur, "D/L");
        assert!(e.raison.contains("[NV]"), "la raison doit porter le statut");
    }

    /// `β = Re/KC = D²/(νT)` : vérifié par cohérence entre les deux définitions.
    #[test]
    fn beta_egale_rey_division_kc() {
        let (d, t, nu) = (1.0, 8.0, NU_EAU_MER);
        let v = 1.5;
        let re = nombre_reynolds(v, d, nu);
        let kc = nombre_keulegan_carpenter(v, t, d);
        let beta_direct = beta_sarpkaya(d, nu, t);
        assert!(
            (re / kc / beta_direct - 1.0).abs() < 1e-9,
            "Re/KC = {}, D²/(νT) = {beta_direct}",
            re / kc
        );
    }

    /// `KC = πH/D` en zone de houle.
    #[test]
    fn kc_egale_pi_h_sur_d() {
        let c = Cylindre { diametre: 2.0, hauteur: 1.0, periode: 8.0, rugosite: 0.0, nu: NU_EAU_MER };
        assert!((c.kc() - std::f64::consts::PI / 2.0).abs() < 1e-12);
    }

    /// Un diamètre nul est refusé.
    #[test]
    fn diametre_nul_refuse() {
        let c = Cylindre { diametre: 0.0, hauteur: 1.0, periode: 8.0, rugosite: 0.0, nu: NU_EAU_MER };
        let e = c.force_lineique(1.0, 0.0, 1025.0).unwrap_err();
        assert_eq!(e.grandeur, "diametre");
    }
}
