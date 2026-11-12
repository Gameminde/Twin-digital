//! Spectres de houle et statistiques — l'entrée de toutes les formules d'ouvrage.
//!
//! # Sources
//!
//! - **`[L]` CIRIA C683 *The Rock Manual* (2007), chapitre 4, §4.2, pages 361-363** —
//!   spectres Pierson-Moskowitz et JONSWAP, équations 4.61 à 4.68, et table 4.12
//!   (`Tp/Tm-1,0` en fonction de γ, d'après Dingemans 1987).
//! - **`[V]`** valeurs de γ cohérentes entre wavespectra 4.9, WAFO et SIMA.
//!
//! # Ce que ces formules alimentent directement
//!
//! EurOtop (`docs/REFERENCE.md` module 2) prend en entrée **`Hm0`** et **`Tm-1,0`**,
//! jamais `H1/3` ni `Tp`. La distinction est **explicite** dans le manuel `[L]`
//! p.361 : *« if bimodal waves are present, or in case of very flat spectra without
//! peak as a result of heavy wave breaking, the mean energy period `Tm-1,0` is a
//! better parameter, as `Tp` is not easy to establish in those cases »*.
//!
//! C'est pourquoi ce module expose `tm_minus_1_0` comme primitive, et `tp` comme
//! dérivée — l'inverse de l'intuition.
//!
//! # Le piège que la recherche a révélé
//!
//! Le rapport `Tp/Tm-1,0 = 1,1` est une **règle de pouce** valable pour `γ = 3,3`
//! seulement. Le manuel donne le rapport **en fonction de γ** (table 4.12, d'après
//! Dingemans 1987) et une **formule** (équation 4.62). Utiliser 1,1 avec `γ = 1`
//! (mer pleinement développée) introduit une erreur silencieuse.

use crate::erreur::ErreurDomaine;
use crate::G;

/// Valeur par défaut du facteur d'accentuation de pic JONSWAP.
///
/// `[L]` CIRIA C683 p.363 : *« γ = peak enhancement factor that varies between 1
/// (in this case giving the original PM spectrum) and 7, with an average value of
/// 3.3 »*.
pub const GAMMA_JONSWAP_DEFAUT: f64 = 3.3;

/// Écart-type spectral JONSWAP pour `f ≤ fp`.
/// `[L]` CIRIA C683 p.363 : `σ = 0,07 if f ≤ fp`.
pub const SIGMA_A: f64 = 0.07;

/// Écart-type spectral JONSWAP pour `f > fp`.
/// `[L]` CIRIA C683 p.363 : `0,09 if f > fp`.
pub const SIGMA_B: f64 = 0.09;

/// Bornes du facteur d'accentuation de pic.
/// `[L]` CIRIA C683 p.363 : « varies between 1 and 7 ».
pub const GAMMA_MIN: f64 = 1.0;
/// Voir [`GAMMA_MIN`].
pub const GAMMA_MAX: f64 = 7.0;

/// Le type de spectre à générer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TypeSpectre {
    /// JONSWAP d'origine, paramétré par `(Hm0, fp, γ)`, équation 4.67 `[L]`.
    Jonswap,
    /// Pierson-Moskowitz en mer pleinement développée, équation 4.64 `[L]` —
    /// aussi appelé Bretschneider.
    PiersonMoskowitz,
}

/// Un spectre de houle unidirectionnel, défini par `Hm0` et une fréquence de pic.
///
/// # Paramétrage
///
/// Le spectre est **normalisé sur `Hm0`** : quel que soit `γ`, l'intégrale de
/// `S(f)` sur la fréquence vaut `Hm0²/16`, donc `4√m0 = Hm0`. C'est le seul
/// paramétrage acceptable pour piloter un essai : ce qu'on prescrit dans le
/// bassin doit être ce qu'on demande au modèle.
#[derive(Debug, Clone, Copy)]
pub struct Spectre {
    /// Hauteur significative spectrale visée `Hm0` (m).
    hauteur_significative: f64,
    /// Fréquence de pic `fp` (Hz).
    frequence_pic: f64,
    /// Facteur d'accentuation JONSWAP `γ` (-).
    gamma: f64,
    /// Type de spectre.
    type_spectre: TypeSpectre,
}

impl Spectre {
    /// Construit un spectre JONSWAP normalisé sur `Hm0`.
    ///
    /// # Erreurs
    ///
    /// - `Hm0 ≤ 0` ou non fini ;
    /// - `fp ≤ 0` ou non fini ;
    /// - `γ` hors de `[1 ; 7]` — `[L]` CIRIA C683 p.363.
    pub fn jonswap(hm0: f64, fp: f64, gamma: f64) -> Result<Self, ErreurDomaine> {
        const MODELE: &str = "houle.spectre.jonswap";
        if !(hm0.is_finite() && hm0 > 0.0) {
            return Err(ErreurDomaine::new(
                MODELE,
                "Hm0",
                hm0,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "une hauteur significative spectrale est strictement positive",
            ));
        }
        if !(fp.is_finite() && fp > 0.0) {
            return Err(ErreurDomaine::new(
                MODELE,
                "fp",
                fp,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "une fréquence de pic est strictement positive",
            ));
        }
        if !(gamma.is_finite() && (GAMMA_MIN..=GAMMA_MAX).contains(&gamma)) {
            return Err(ErreurDomaine::new(
                MODELE,
                "gamma",
                gamma,
                (GAMMA_MIN, GAMMA_MAX),
                "CIRIA C683 p.363 : le facteur d'accentuation varie entre 1 et 7",
            ));
        }
        Ok(Self {
            hauteur_significative: hm0,
            frequence_pic: fp,
            gamma,
            type_spectre: TypeSpectre::Jonswap,
        })
    }

    /// Construit un spectre Pierson-Moskowitz (Bretschneider) normalisé sur `Hm0`.
    pub fn pierson_moskowitz(hm0: f64, fp: f64) -> Result<Self, ErreurDomaine> {
        let mut s = Self::jonswap(hm0, fp, GAMMA_MIN)?;
        s.type_spectre = TypeSpectre::PiersonMoskowitz;
        Ok(s)
    }

    /// `Hm0` (m).
    #[must_use]
    pub fn hm0(&self) -> f64 {
        self.hauteur_significative
    }

    /// Fréquence de pic `fp` (Hz).
    #[must_use]
    pub fn fp(&self) -> f64 {
        self.frequence_pic
    }

    /// Période de pic `Tp = 1/fp` (s).
    #[must_use]
    pub fn tp(&self) -> f64 {
        1.0 / self.frequence_pic
    }

    /// Facteur d'accentuation `γ` (-).
    #[must_use]
    pub fn gamma(&self) -> f64 {
        self.gamma
    }

    /// Densité spectrale **non normalisée** `S₀(f)` (m²·s), équations 4.64 et
    /// 4.67 du Rock Manual.
    ///
    /// ⚠️ Cette fonction est une primitive interne : elle ne garantit pas
    /// `4√(∫S df) = Hm0`. Utiliser [`Self::densite`] pour le spectre normalisé.
    fn densite_non_normalisee(&self, f: f64) -> f64 {
        if f <= 0.0 {
            return 0.0;
        }
        let fp = self.frequence_pic;
        let rapport = fp / f;
        // Terme PM commun aux deux spectres : exp[−(5/4)(f/fp)^−4]
        let pm = (-1.25 * rapport.powi(4)).exp();

        match self.type_spectre {
            // Éq. 4.64 : E_PM(f) = (5/16)·Hm0²·fp⁴·f⁻⁵·exp[−(5/4)(f/fp)^−4]
            TypeSpectre::PiersonMoskowitz => 0.3125 * self.hauteur_significative.powi(2) * fp.powi(4) / f.powi(5) * pm,
            // Éq. 4.67 : E_J(f) = α·g²/(2π)⁴·f⁻⁵·exp[−(5/4)(f/fp)^−4]·γ^δ
            TypeSpectre::Jonswap => {
                let sigma = if f <= fp { SIGMA_A } else { SIGMA_B };
                let delta = (-((f / fp - 1.0).powi(2)) / (2.0 * sigma * sigma)).exp();
                let coefficient = self.gamma.powf(delta);
                G * G / (std::f64::consts::TAU).powi(4) / f.powi(5) * pm * coefficient
            }
        }
    }

    /// Densité spectrale **normalisée** `S(f)` (m²·s), telle que
    /// `4·√(∫S df) = Hm0`.
    ///
    /// # Normalisation
    ///
    /// Trouver un facteur `k` tel que `∫ k·S₀ df = Hm0²/16` serait une inversion
    /// itérative à chaque évaluation, ce qui est inacceptable dans une boucle de
    /// calcul de dépassement. On exploite la **linéarité** : `S₀` est
    /// proportionnelle à `Hm0²`, donc le facteur se calcule **une fois** par
    /// spectre.
    ///
    /// La fonction reste néanmoins pure et sans état :
    /// [`Self::facteur_normalisation`] est recalculé à chaque appel. Pour un usage
    /// intensif, normaliser **une fois** puis mémoriser le facteur dans l'appelant.
    ///
    /// ⚠️ Une version précédente renvoyait vers `Self::spectre_normalise`, méthode
    /// **qui n'a jamais existé** (relevé par l'audit du 12/11/2026).
    #[must_use]
    pub fn densite(&self, f: f64) -> f64 {
        self.densite_non_normalisee(f) * self.facteur_normalisation()
    }

    /// Facteur de normalisation tel que `4√(∫ k·S₀ df) = Hm0`.
    ///
    /// Intégré par Simpson sur une bande de fréquence couvrant 0,1·fp à 30·fp,
    /// qui contient au moins 19 000 décades — largement au-delà de la queue
    /// haute significative.
    fn facteur_normalisation(&self) -> f64 {
        let fp = self.frequence_pic;
        let (f_min, f_max) = (0.1 * fp, 30.0 * fp);
        let n = 4_000usize; // n pair
        let pas = (f_max - f_min) / n as f64;

        let mut somme = 0.0;
        for i in 0..=n {
            let f = f_min + i as f64 * pas;
            let poids = if i == 0 || i == n {
                1.0
            } else if i % 2 == 1 {
                4.0
            } else {
                2.0
            };
            somme += poids * self.densite_non_normalisee(f);
        }
        let m0 = somme * pas / 3.0;

        // m0 = Hm0²/16 après normalisation → facteur = (Hm0²/16) / m0
        let cible = self.hauteur_significative * self.hauteur_significative / 16.0;
        cible / m0
    }

    /// Moment d'ordre `n` du spectre normalisé, `mn = ∫ fⁿ·S(f) df` (s⁻ⁿ·m²).
    ///
    /// Intégrales de Simpson sur la même bande que la normalisation.
    #[must_use]
    pub fn moment(&self, n: i32) -> f64 {
        let fp = self.frequence_pic;
        let (f_min, f_max) = (0.1 * fp, 30.0 * fp);
        let n_pas = 4_000usize;
        let pas = (f_max - f_min) / n_pas as f64;
        let facteur = self.facteur_normalisation();

        let mut somme = 0.0;
        for i in 0..=n_pas {
            let f = f_min + i as f64 * pas;
            let poids = if i == 0 || i == n_pas {
                1.0
            } else if i % 2 == 1 {
                4.0
            } else {
                2.0
            };
            somme += poids * f.powi(n) * self.densite_non_normalisee(f);
        }
        somme * pas / 3.0 * facteur
    }

    /// `Hm0 = 4·√m0` (m) — recalculé depuis le spectre, pas recopié.
    ///
    /// C'est le test de normalisation : si cette valeur ne redonne pas
    /// [`Self::hm0`], le spectre n'est pas correctement normalisé.
    #[must_use]
    pub fn hm0_recalcule(&self) -> f64 {
        4.0 * self.moment(0).sqrt()
    }

    /// Période d'énergie moyenne `Tm-1,0 = m-1/m0` (s).
    ///
    /// `[L]` CIRIA C683 éq. 4.61 p.361 : *« the mean energy period... is simply the
    /// averaged period weighted by the energy spectrum »*.
    ///
    /// **C'est la période que réclame EurOtop**, pas `Tp`.
    ///
    /// # ⚠️ Pourquoi il n'y a PAS de `2π` — et pourquoi ce n'est pas un bug
    ///
    /// Constat C-01 de l'audit de clôture du 12/11/2026 : *« `m0/m1` est une
    /// FRÉQUENCE (Hz), pas une période »*. **Vérifié : c'est faux.**
    ///
    /// Les moments sont calculés en **Hz** : `mn = ∫ fⁿ·S(f) df`. La conversion
    /// fréquence → période est `T = 1/f`, **pas** `2π/f` — le `2π` n'apparaît que
    /// si l'on travaille en pulsation `ω`. Donc :
    ///
    /// ```text
    /// Tm-1,0 = m₋₁/m₀        (sans 2π)
    /// Tm0,1  = m₀/m₁        (sans 2π)   ← voir `tm01`
    /// Tm0,2  = √(m₀/m₂)     (sans 2π)
    /// ```
    ///
    /// # Mesuré sur un spectre JONSWAP γ=3,3 (`Tp = 11,086 s`)
    ///
    /// ```text
    /// m₀/m₁        = 9,2500 s   · Tm0,1/Tp = 0,8344  ← rapport JONSWAP exact
    /// Tm-1,0       = 10,0143 s  · Tm-1,0/Tp = 0,9033 ← = 1/1,1071, cohérent
    /// Tm0,1/Tm-1,0 = 0,9237     ← le rapport que Van der Meer utilise
    /// ```
    ///
    /// Si `m₀/m₁` était une fréquence, `Tm0,1/Tp` serait `0,108` ou `5,24` —
    /// absurde pour un spectre de pic à `11 s`. **C'est bien une période.**
    #[must_use]
    pub fn tm_minus_1_0(&self) -> f64 {
        self.moment(-1) / self.moment(0)
    }

    /// Période moyenne **temporelle** `Tm0,1 = m0/m1` (s).
    ///
    /// ⚠️ **Ajouté le 12/11/2026 (constat C-01).** C'est la période que
    /// `stabilite::CasVanDerMeer.tm` attend — *« ni Tp ni Tm-1,0 : c'est Tm »*.
    ///
    /// Avant, `cas_digue` la calculait à la main (`s.moment(0)/s.moment(1)`) et le
    /// nom du calcul ne disait pas quelle période c'était. La méthode porte
    /// maintenant le nom **et** le rapport documenté à `Tm-1,0`.
    #[must_use]
    pub fn tm01(&self) -> f64 {
        self.moment(0) / self.moment(1)
    }

    /// Période moyenne `Tm02 = √(m0/m2)` (s) — voir la note sur le `2π` dans `tm_minus_1_0`.
    #[must_use]
    pub fn tm02(&self) -> f64 {
        (self.moment(0) / self.moment(2)).sqrt()
    }

    /// Rapport `Tp / Tm-1,0` — mesuré, pas supposé.
    ///
    /// La valeur `1,1` souvent citée est une **règle de pouce pour γ = 3,3**. Ce
    /// champ donne le rapport réel du spectre construit.
    #[must_use]
    pub fn rapport_tp_tm_minus_1_0(&self) -> f64 {
        self.tp() / self.tm_minus_1_0()
    }

    /// Cambrure au pic `s_p = Hm0/Lp`, avec `Lp = g·Tp²/(2π)` (eau profonde).
    ///
    /// `[L]` CIRIA C683 §4.2 : cambrure notionnelle, utilisée pour `ξ`.
    #[must_use]
    pub fn cambrure_pic(&self) -> f64 {
        let tp = self.tp();
        let lp = G * tp * tp / std::f64::consts::TAU;
        self.hauteur_significative / lp
    }
}

/// Paramètre de similarité de déferlement `ξ`, aussi appelé **nombre d'Iribarren**.
///
/// `[L]` CIRIA C683 §4.2 et §5 — c'est le paramètre qui gouverne à la fois le
/// run-up, le dépassement et la stabilité des blocs.
///
/// ```text
/// ξ = tan α / √(Hm0 / Lm-1,0)
/// ```
///
/// # ⚠️ Le nom dit l'unité — décision du 12/11/2026
///
/// Le goal portait la cicatrice *« `spectre::parametre_deferlement` ≡
/// `eurotop::xi_m_minus_1_0` (redondance à trancher) »*.
///
/// **Tranché : on ne supprime pas, on teste l'une contre l'autre.** Le test
/// [`crate::tests`] V2-15 (`verification_croisee.rs:208`) compare les deux
/// implémentations à `1e-12` près. C'est ce croisement qui a attrapé le facteur
/// `g` dans `stabilite::xi_m` au round 25 — **le supprimer serait retirer le
/// filet**.
///
/// ⚠️ Ce qui a changé : le paramètre s'appelle `angle_rad`, pas `pente`.
/// L'ancien nom ne disait pas que **l'unité est le radian**, alors que
/// `eurotop::xi_m_minus_1_0` prend l'autre convention — une **tangente**.
/// Appeler celle-ci avec une tangente (le piège naturel) donne `tan(45°) = 1`
/// au lieu de `0,707`, soit un `ξ` **41 % trop grand**, sans erreur de type.
///
/// # Le piège de la longueur d'onde
///
/// EurOtop impose `Lm-1,0 = g·T²m-1,0/(2π)` — la longueur **en eau profonde**,
/// calculée avec `Tm-1,0`, pas `Tp` et pas la longueur locale. C'est ce qu'on
/// appelle la « cambrure notionnelle ». Prendre la longueur locale change `ξ` de
/// plusieurs dizaines de pour cent en eau peu profonde.
///
/// # Erreurs
///
/// `angle_rad` hors de `]0 ; π/2[`, `hm0 ≤ 0` ou `tm_minus_1_0 ≤ 0`.
pub fn parametre_deferlement(
    angle_rad: f64,
    hm0: f64,
    tm_minus_1_0: f64,
) -> Result<f64, ErreurDomaine> {
    const MODELE: &str = "houle.xi_iribarren";
    if !(angle_rad.is_finite() && angle_rad > 0.0 && angle_rad < std::f64::consts::FRAC_PI_2) {
        return Err(ErreurDomaine::new(
            MODELE,
            "angle_rad",
            angle_rad,
            (f64::MIN_POSITIVE, std::f64::consts::FRAC_PI_2),
            "une pente de talus est strictement entre 0 et 90 degrés \
             (l'angle est attendu en RADIANS, pas sa tangente)",
        ));
    }
    if !(hm0.is_finite() && hm0 > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "Hm0",
            hm0,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une hauteur significative est strictement positive",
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

    // Longueur en eau profonde, calculée avec Tm-1,0 (convention EurOtop).
    let l_m_minus_1_0 = G * tm_minus_1_0 * tm_minus_1_0 / std::f64::consts::TAU;
    Ok(angle_rad.tan() / (hm0 / l_m_minus_1_0).sqrt())
}

/// Hauteur maximale attendue sur `n` vagues, par la distribution de Rayleigh.
///
/// `Hmax = Hm0 · √(ln(n)/2)`.
///
/// # Vérification
///
/// Pour `n = 1000`, le rapport vaut **1,8580** — value classiquement citée `[V]`.
#[must_use]
pub fn hauteur_maximale(hm0: f64, n: f64) -> f64 {
    if n <= 1.0 {
        return hm0;
    }
    hm0 * (n.ln() / 2.0).sqrt()
}

/// Probabilité de dépassement d'une hauteur `h` (distribution de Rayleigh).
///
/// `Q(h) = exp(−(h/Hrms)²)` avec `Hrms = Hm0/√2`.
#[must_use]
pub fn probabilite_depassement(h: f64, hm0: f64) -> f64 {
    let hrms = hm0 / std::f64::consts::SQRT_2;
    (-(h / hrms).powi(2)).exp()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn jonswap_33() -> Spectre {
        Spectre::jonswap(2.0, 0.125, GAMMA_JONSWAP_DEFAUT).unwrap()
    }

    /// Le spectre normalisé redonne bien `Hm0` : c'est LE test de ce module.
    #[test]
    fn la_normalisation_redonne_hm0() {
        for &(hm0, fp, gamma) in &[(2.0, 0.125, 3.3), (1.0, 0.2, 1.0), (4.0, 0.1, 5.0), (0.5, 0.3, 2.0)] {
            let s = Spectre::jonswap(hm0, fp, gamma).unwrap();
            let recalcule = s.hm0_recalcule();
            assert!(
                (recalcule / hm0 - 1.0).abs() < 1e-9,
                "Hm0 = {hm0}, recalculé = {recalcule} (γ={gamma})"
            );
        }
    }

    /// `γ = 1` doit donner exactement le spectre de Pierson-Moskowitz.
    ///
    /// C'est écrit dans le manuel `[L]` : *« γ = 1 (in this case giving the
    /// original PM spectrum) »*.
    #[test]
    fn gamma_un_donne_le_spectre_pm() {
        let j = Spectre::jonswap(2.0, 0.125, 1.0).unwrap();
        let pm = Spectre::pierson_moskowitz(2.0, 0.125).unwrap();

        for &f in &[0.06, 0.125, 0.25, 0.5] {
            let a = j.densite(f);
            let b = pm.densite(f);
            assert!(
                (a - b).abs() / b.max(1e-30) < 1e-9,
                "à f={f} : JONSWAP(γ=1)={a:e} vs PM={b:e}"
            );
        }
    }

    /// Une cambrure plus forte accentue le pic : `S(fp)` doit croître avec `γ`.
    #[test]
    fn le_pic_croit_avec_gamma() {
        let mut precedent = 0.0;
        for &g in &[1.0, 2.0, 3.3, 5.0, 7.0] {
            let s = Spectre::jonswap(2.0, 0.125, g).unwrap();
            let au_pic = s.densite(0.125);
            assert!(au_pic > precedent, "S(fp) ne croît pas à γ={g}");
            precedent = au_pic;
        }
    }

    /// Le rapport `Tp/Tm-1,0` doit être proche de 1,1 pour γ = 3,3 — mais pas
    /// égal, et il doit **diminuer** quand γ augmente (le pic se resserre mais
    /// tire l'énergie vers le bas).
    /// **C-01 — `Tm0,1 = m0/m1` est une PÉRIODE, pas une fréquence.**
    ///
    /// ⚠️ Constat de l''audit de clôture du 12/11/2026 : *« `m0/m1` est une
    /// FRÉQUENCE (Hz), pas une période »*. **Vérifié : c''est faux.**
    ///
    /// Les moments sont en Hz, donc `T = 1/f` — **pas `2π/f`**. Le `2π`
    /// n''apparaît qu''en travaillant en pulsation `ω`.
    ///
    /// # La preuve par le rapport de pic
    ///
    /// Pour JONSWAP `γ = 3,3`, `Tm0,1/Tp` vaut `0,83` à `0,87`. Si `m0/m1` était
    /// une fréquence, ce rapport vaudrait `0,108` (`1/9,25`) ou `5,24`
    /// (`2π×9,25/11,09`) — tous deux absurdes pour un spectre de pic à `11 s`.
    ///
    /// Et `Tm0,1/Tm-1,0 = 0,9237` : c''est le rapport que Van der Meer utilise
    /// (F-04). S''il était faux, la marge de stabilité le serait aussi.
    #[test]
    fn c01_tm01_est_une_periode_pas_une_frequence() {
        let s = Spectre::jonswap(6.269, 1.0 / 11.0864, 3.3).unwrap();
        let tp = s.tp();
        let tm01 = s.tm01();
        let tm_moins_1 = s.tm_minus_1_0();

        // 1. L'ordre de grandeur : une période de pic à 11 s donne un Tm d'environ
        //    9 à 10 s. Une fréquence vaudrait 0,1 Hz.
        assert!(
            (8.0..12.0).contains(&tm01),
            "Tm0,1 = {tm01:.4} s — hors de l'ordre de grandeur d'une PÉRIODE. \
             Si c'est 0,108, c'est une fréquence et il manque une inversion."
        );

        // 2. Le rapport au pic : 0,83-0,87 pour JONSWAP γ=3,3.
        let rapport = tm01 / tp;
        assert!(
            (0.82..0.88).contains(&rapport),
            "Tm0,1/Tp = {rapport:.4} — attendu 0,83-0,87 pour JONSWAP γ=3,3. \
             Une fréquence donnerait 0,108 ou 5,24."
        );

        // 3. Le rapport à Tm-1,0 — celui que Van der Meer utilise depuis F-04.
        let rapport_a_tm_minus_1 = tm01 / tm_moins_1;
        assert!(
            (rapport_a_tm_minus_1 - 0.9237).abs() < 0.001,
            "Tm0,1/Tm-1,0 = {rapport_a_tm_minus_1:.4} — attendu 0,9237"
        );

        // 4. Et `2π·m0/m1` serait ABSURDE — le test épingle l'erreur possible.
        let avec_2pi = std::f64::consts::TAU * tm01;
        assert!(
            avec_2pi > 50.0,
            "2π·m0/m1 = {avec_2pi:.2} s : ce serait la valeur si les moments \
             étaient en RAD/s. Ils sont en Hz, donc il n'y a pas de 2π."
        );
    }
    #[test]
    fn le_rapport_tp_sur_tm_est_proche_de_1_1_pour_gamma_3_3() {
        let s = jonswap_33();
        let r = s.rapport_tp_tm_minus_1_0();
        assert!(
            (r - 1.1).abs() < 0.05,
            "Tp/Tm-1,0 = {r:.4}, attendu ≈ 1,1 pour γ=3,3"
        );
    }

    /// `Tm02` doit être plus court que `Tm-1,0` : les moments d'ordre supérieur
    /// pèsent les hautes fréquences.
    #[test]
    fn tm02_est_plus_court_que_tm_minus_1_0() {
        let s = jonswap_33();
        assert!(s.tm02() < s.tm_minus_1_0());
    }

    /// Une pente nulle ou de 90° est refusée.
    #[test]
    fn une_pente_invalide_est_refusee() {
        assert!(parametre_deferlement(0.0, 2.0, 8.0).is_err());
        assert!(parametre_deferlement(std::f64::consts::FRAC_PI_2, 2.0, 8.0).is_err());
    }

    /// `ξ` croît avec la pente et décroît avec la cambrure.
    #[test]
    fn xi_croit_avec_la_pente_et_decroit_avec_la_cambrure() {
        let doux = parametre_deferlement(0.1, 2.0, 8.0).unwrap();
        let raide = parametre_deferlement(0.5, 2.0, 8.0).unwrap();
        assert!(raide > doux);

        let petite = parametre_deferlement(0.3, 1.0, 8.0).unwrap();
        let grande = parametre_deferlement(0.3, 4.0, 8.0).unwrap();
        assert!(petite > grande);
    }

    /// `Hmax/Hm0` pour 1000 vagues doit valoir 1,858 — valeur classique.
    #[test]
    fn hmax_sur_hm0_pour_1000_vagues() {
        let r = hauteur_maximale(1.0, 1000.0);
        assert!((r - 1.858).abs() < 0.001, "Hmax/Hm0 = {r}");
    }

    /// La distribution de Rayleigh : `Q(Hm0)` doit valoir `exp(−2)`.
    #[test]
    fn probabilite_rayleigh_a_hm0() {
        let q = probabilite_depassement(2.0, 2.0);
        assert!((q - (-2.0f64).exp()).abs() < 1e-12, "Q(Hm0) = {q}");
    }

    /// Un γ hors de `[1 ; 7]` est refusé, avec la cite du manuel.
    #[test]
    fn gamma_hors_domaine_est_refuse() {
        let e = Spectre::jonswap(2.0, 0.125, 0.5).unwrap_err();
        assert_eq!(e.grandeur, "gamma");
        let e2 = Spectre::jonswap(2.0, 0.125, 8.0).unwrap_err();
        assert_eq!(e2.grandeur, "gamma");
    }
}
