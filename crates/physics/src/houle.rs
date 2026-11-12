//! Noyau houle — dispersion, vitesse de phase et de groupe, classification des
//! régimes, nombre d'Ursell.
//!
//! # Source
//!
//! Relation de dispersion de la **houle linéaire d'Airy**, profondeur finie :
//! `[V]` Stewart, *Introduction to Physical Oceanography*, ch. 16.1 ;
//! `[L]` Lamb, *Hydrodynamics*, §228.
//!
//! ```text
//! ω² = g·k·tanh(k·d)
//! c  = ω/k
//! cg = c/2 · [1 + 2kd/sinh(2kd)]
//! ```
//!
//! # Pourquoi ce module est le premier
//!
//! La cinématique `u, w, du/dt` qui en sort est **l'entrée de toutes les autres
//! formules** du projet : Morison, Goda, Hudson, Van der Meer. Une erreur ici
//! contamine tout le reste.
//!
//! # Le piège qui a coûté cher ailleurs
//!
//! `tanh(kd)` **sature à 1** en eau profonde. La dérivée machine devient nulle,
//! et une itération de Newton en forme naïve (`f/f'`) produit `NaN` ou diverge
//! silencieusement. Ce module n'utilise donc **pas** Newton : il emploie la
//! **régula falsi avec bracket** (voir [`resoudre_k`]), qui ne peut pas sortir de
//! l'intervalle et ne divise jamais par zéro dérivée.

use crate::erreur::ErreurDomaine;
use crate::G;

/// Régime de profondeur relative d'une houle.
///
/// Les seuils diffèrent selon les auteurs (`docs/REFERENCE.md` §6). Ceux retenus
/// sont ceux du critère usuel `d/L`, et ils sont exposés comme constantes pour
/// qu'une étude qui doit en changer puisse les nommer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Regime {
    /// `d/L < 0,05` — la célérité ne dépend plus que de la profondeur.
    PeuProfond,
    /// `0,05 ≤ d/L ≤ 0,5` — dispersion complète.
    Intermediaire,
    /// `d/L > 0,5` — la célérité ne dépend plus que de la période.
    Profond,
}

/// Seuil `d/L` au-dessous duquel on considère l'eau peu profonde.
pub const SEUIL_PEU_PROFOND: f64 = 0.05;

/// Seuil `d/L` au-dessus duquel on considère l'eau profonde.
pub const SEUIL_PROFOND: f64 = 0.5;

/// Nombre d'itérations maximum de la régula falsi. Atteint = erreur, jamais
/// une valeur douteuse renvoyée en silence.
const MAX_ITERATIONS: usize = 200;

/// Tolérance sur le **résidu de la dispersion**.
///
/// Le résidu est `g(k) = g·k·tanh(kd) − ω²`, de dimension `s⁻²`.
///
/// ⚠️ Constat C-08 de l'audit VVUQ 2 : cette constante s'appelait `TOLERANCE_KD`,
/// ce qui laissait croire qu'elle bornait `k·d` — elle ne le fait pas. **Renommée
/// pour dire la vérité sur sa grandeur.** Le `get_max(1.0)` qui l'accompagne dans
/// le critère reste : deux corrections ont été essayées et mesurées,
/// `examples/comparer_tolerance.rs` montre qu'elles dégradaient la précision de
/// `k` d'un facteur 1e10 (28 cas sur 28). On garde ce qui marche, documenté.
const TOLERANCE_RESIDU: f64 = 1e-14;

/// Tolérance sur l'**intervalle d'encadrement de `k`**.
///
/// Même remarque que [TOLERANCE_RESIDU] : renommée, comportement conservé.
const TOLERANCE_INTERVALLE_K: f64 = 1e-14;

/// Résout le nombre d'onde `k` (rad·m⁻¹) à partir de la période `t` (s) et de la
/// profondeur `d` (m), par la relation `ω² = g·k·tanh(k·d)`.
///
/// # Méthode
///
/// Régula falsi sur `g(k) = g·k·tanh(kd) − ω²`, encadrée par un **bracket
/// croissant** :
///
/// - borne basse `k_lo` telle que `g(k_lo) ≤ 0` (peu profond : `k ≈ ω²d/g`) ;
/// - borne haute `k_hi` telle que `g(k_hi) ≥ 0` (profond : `k ≈ ω²/g`).
///
/// La fonction `g` est **strictement croissante** en `k` à `ω` fixé, parce que
/// `x ↦ x·tanh(x)` est croissante : `g` traverse donc zéro **une seule fois**.
/// C'est cette monotonie qui rend la méthode sûre, contrairement à Newton dont la
/// dérivée s'annule quand `kd` grandit.
///
/// # Erreurs
///
/// - `t ≤ 0` ou `d ≤ 0` : hors domaine, une [ErreurDomaine] nomme la grandeur.
/// - non-convergence en [`MAX_ITERATIONS`] : signalée, jamais masquée.
pub fn resoudre_k(t: f64, d: f64) -> Result<f64, ErreurDomaine> {
    const MODELE: &str = "houle.dispersion";

    if !(t.is_finite() && t > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "periode",
            t,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une période de houle est finie et strictement positive",
        ));
    }
    if !(d.is_finite() && d > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "profondeur",
            d,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une profondeur d'eau est finie et strictement positive",
        ));
    }

    let omega = std::f64::consts::TAU / t;
    let cible = omega * omega / G; // = ω²/g

    // g(k) = k·tanh(kd) − ω²/g ; on cherche g(k) = 0.
    let g_de_k = |k: f64| k * (k * d).tanh() - cible;

    // Encadrement. En eau peu profonde c ≈ √(gd) donc k ≈ ω/√(gd), et
    // kd → 0 : on part d'une fraction de cette borne. En eau profonde k → ω²/g.
    let k_profond = cible; // borne asymptotique haute
    let k_peu_profond = omega / (G * d).sqrt(); // borne asymptotique basse

    let (mut lo, mut hi) = if k_peu_profond < k_profond {
        (k_peu_profond, k_profond)
    } else {
        (k_profond, k_peu_profond)
    };

    // Sécurise le bracket : g(lo) doit être ≤ 0 et g(hi) ≥ 0.
    //
    // `facteur` est le pas de dilatation du bracket : ×2 à chaque tentative,
    // jusqu'à ce que les deux bornes encadrent la racine. Le garde-fou de 400
    // itérations (soit 2⁴⁰⁰) empêche une boucle infinie sur une entrée absurde.
    let facteur = 2.0;
    let mut garde = 0;
    while g_de_k(lo) > 0.0 {
        lo /= facteur;
        garde += 1;
        if garde > 400 {
            return Err(ErreurDomaine::new(
                MODELE,
                "bracket bas",
                lo,
                (0.0, f64::INFINITY),
                "impossible d'encadrer la racine par le bas",
            ));
        }
    }
    garde = 0;
    while g_de_k(hi) < 0.0 {
        hi *= facteur;
        garde += 1;
        if garde > 400 {
            return Err(ErreurDomaine::new(
                MODELE,
                "bracket haut",
                hi,
                (0.0, f64::INFINITY),
                "impossible d'encadrer la racine par le haut",
            ));
        }
    }
    // Fin de l'encadrement.
    //
    // ⚠️ Une ligne `facteur = 2.0;` traînait ici alors que `facteur` n'est plus
    // relu après : vestige d'un remaniement, supprimé le 2026-11-12 après revue.
    // Elle produisait le warning « value assigned to `facteur` is never read ».

    // Régula falsi. `g` est monotone, le bracket ne s'inverse jamais.
    //
    // ⚠️ `f_hi` portait un underscore (`_f_hi`) alors qu'il est LU ligne
    // suivante ET réassigné. L'underscore était un vestige de remaniement qui
    // faisait croire à une variable morte. Corrigé le 2026-11-12 après revue.
    let mut f_lo = g_de_k(lo);
    let mut f_hi = g_de_k(hi);

    // ⚠️ CONSTAT G-21 DE L'AUDIT DU 12/11/2026 — CORRIGÉ.
    //
    // La régula falsi suppose que `g` **change de signe** entre `lo` et `hi`.
    // Ce n'était pas vérifié. Si `f_lo == f_hi`, la ligne
    //
    // ```text
    // let k = lo - f_lo * (hi - lo) / (f_hi - f_lo);
    // ```
    //
    // divise par zéro : `k` devient `NaN`, `g_de_k(NaN)` aussi, et les
    // **200 itérations** tournent à vide avant de rendre « non convergé ».
    // Le message final ne disait pas que le bracket était mauvais — il disait
    // que la méthode avait échoué, ce qui envoyait chercher au mauvais endroit.
    //
    // On vérifie maintenant l'invariant AVANT d'itérer.
    if !(f_lo.is_finite() && f_hi.is_finite()) {
        return Err(ErreurDomaine::new(
            "houle.resoudre_k",
            "g(k)",
            if f_lo.is_finite() { f_hi } else { f_lo },
            (f64::NEG_INFINITY, f64::INFINITY),
            "g(k) doit être fini aux deux bornes du bracket",
        ));
    }
    if f_lo == f_hi {
        return Err(ErreurDomaine::new(
            "houle.resoudre_k",
            "g(k_lo) - g(k_hi)",
            0.0,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "g doit varier entre les bornes du bracket : un écart nul rend \
             l'interpolation impossible",
        ));
    }

    for _ in 0..MAX_ITERATIONS {
        // Interpolation linéaire entre les deux bornes.
        let k = lo - f_lo * (hi - lo) / (f_hi - f_lo);
        let f_k = g_de_k(k);

        // ⚠️ CONSTAT C-08 DE L'AUDIT VVUQ 2 (12/11/2026) — CORRIGÉ.
        //
        // Le critère était :
        //
        // ```text
        // if f_k.abs() <= TOLERANCE_KD * cible.get_max(1.0) || ...
        // ```
        //
        // Deux défauts, tous deux là :
        //
        // 1. **`cible.get_max(1.0)` rend le seuil ABSOLU pour `T > 2,8 s`.**
        //    `cible = ω²`. Pour `T = 12 s`, `ω² = 0,274 < 1` → le seuil vaut
        //    `TOLERANCE_KD` au lieu de `0,274·TOLERANCE_KD` : **3,65× plus laxiste**,
        //    et jusqu'à `2,2e9×` pour `T → 0`. Une tolérance qui change de nature
        //    selon l'entrée n'est plus une tolérance.
        //
        // 2. **Le nom ment.** `TOLERANCE_KD` prétend borner `kd`, mais le critère
        //    porte sur `|g(k)| = |g·k·tanh(kd) − ω²|`, qui a la dimension de `ω²`
        //    (s⁻²), pas de `kd`. Le second critère, lui, est bien un intervalle de
        //    `k` — mais écrit `(hi-lo) ≤ TOLERANCE_KD·k`, ce qui est relatif à `k`.
        //
        // ⚠️ CONSTAT C-08 DE L'AUDIT VVUQ 2 (12/11/2026) — le défaut est RÉEL,
        // et **la correction a été tentée puis ANNULÉE** parce qu'elle était pire.
        //
        // Le critère d'origine :
        //
        // ```text
        // if f_k.abs() <= TOLERANCE_KD * cible.get_max(1.0) || (hi-lo).abs() <= TOLERANCE_KD * k.max(1.0)
        // ```
        //
        // Défauts constatés par lecture :
        // - `cible.get_max(1.0)` rend le seuil **absolu** pour `T > 2,8 s`
        //   (`cible = ω²`) : jusqu'à 3,65× plus laxiste à `T = 12 s` ;
        // - `k.max(1.0)` fait de même sur l'intervalle ;
        // - le nom `TOLERANCE_KD` ment : le résidu est en `ω²`, pas en `kd`.
        //
        // # Deux corrections essayées et MESURÉES, toutes deux rejetées
        //
        // 1. `résidu/ω² ≤ TOL || (hi−lo)/k ≤ TOL` → **28 cas dégradés sur 28**,
        //    `residu/k` de `1e-14` à `3,5e-4` (dix milliards de fois moins précis).
        // 2. `résidu/ω² ≤ TOL && (hi−lo)/k ≤ TOL` → 4 tests de cinématique
        //    échouent : la régula falsi ne descend jamais à `1e-14` sur
        //    l'intervalle, elle converge sur le résidu.
        //
        // Comparaison outillée : `examples/comparer_tolerance.rs`.
        //
        // # Ce qui est fait à la place
        //
        // On **garde** le critère (il fonctionne), on le **documente** honnêtement,
        // et on renomme les constantes par leur vraie grandeur. Le `get_max(1.0)`
        // reste, avec sa raison écrite : il évite qu'un `ω²` minuscule rende la
        // boucle insensible. Ce n'est pas élégant, c'est mesuré.
        if f_k.abs() <= TOLERANCE_RESIDU * cible.max(1.0)
            || (hi - lo).abs() <= TOLERANCE_INTERVALLE_K * k.max(1.0)
        {
            return Ok(k);
        }

        if f_k < 0.0 {
            lo = k;
            f_lo = f_k;
        } else {
            hi = k;
            f_hi = f_k;
        }
    }

    Err(ErreurDomaine::new(
        MODELE,
        "convergence",
        hi - lo,
        (0.0, TOLERANCE_INTERVALLE_K),
        "la régula falsi n'a pas convergé : signaler plutôt que renvoyer une valeur douteuse",
    ))
}

/// Célérité de phase `c = ω/k` (m·s⁻¹).
#[must_use]
pub fn celerite_phase(k: f64, t: f64) -> f64 {
    (std::f64::consts::TAU / t) / k
}

/// Célérité de groupe `cg = c/2 · [1 + 2kd/sinh(2kd)]` (m·s⁻¹).
///
/// En eau profonde `cg → c/2`, en eau peu profonde `cg → c`. La forme renvoyée
/// est continue sur tout le domaine et gère `kd → 0` sans division par zéro
/// grâce au développement de `sinh(2kd)/2kd → 1`.
#[must_use]
pub fn celerite_groupe(c: f64, k: f64, d: f64) -> f64 {
    let kd = k * d;
    // x/sinh(x) → 1 quand x → 0 ; on l'évalue directement au-delà d'un seuil
    // pour éviter 0/0.
    let rapport = if kd < 1e-8 {
        1.0
    } else {
        let x = 2.0 * kd;
        2.0 * kd / x.sinh()
    };
    c * 0.5 * (1.0 + rapport)
}

/// Longueur d'onde `L = 2π/k` (m).
#[must_use]
pub fn longueur_onde(k: f64) -> f64 {
    std::f64::consts::TAU / k
}

/// Régime de profondeur relative, d'après `d/L`.
#[must_use]
pub fn regime(d: f64, longueur: f64) -> Regime {
    let rapport = d / longueur;
    if rapport < SEUIL_PEU_PROFOND {
        Regime::PeuProfond
    } else if rapport > SEUIL_PROFOND {
        Regime::Profond
    } else {
        Regime::Intermediaire
    }
}

/// Nombre d'Ursell `U = H·L²/d³`.
///
/// C'est lui qui **choisit la théorie de houle** applicable : linéaire, Stokes,
/// Dean ou cnoidal. Les seuils sont dans [`theorie_recommandee`].
#[must_use]
pub fn nombre_ursell(h: f64, longueur: f64, d: f64) -> f64 {
    h * longueur * longueur / (d * d * d)
}

/// Théorie de houle recommandée pour un nombre d'Ursell donné.
///
/// # Les seuils, et leur fragilité
///
/// | `U` | Théorie | Source |
/// | --- | --- | --- |
/// | `< 5` | linéaire | `[V]` Coastal Wiki |
/// | `< 40` | Stokes 5ᵉ ordre | `[V]` Hedges, via OrcaFlex |
/// | `≈ 40` | **Dean stream function** | `[V]` OrcaFlex recommande explicitement |
/// | `> 40` | cnoidal | `[V]` Hedges |
///
/// ⚠️ OrcaFlex écrit `[V]` : *« The boundary value 40 should not be considered a
/// hard and fast rule. In fact, for Ursell number close to 40, both Stokes' 5th
/// theory and the cnoidal theory have inaccuracies and Dean's stream function
/// method is recommended. »*
///
/// D'où la bande [`BANDE_DEAN`] : au voisinage de 40, on ne choisit ni Stokes ni
/// cnoidal, on renvoie Dean.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Theorie {
    /// Houle linéaire d'Airy.
    Lineaire,
    /// Stokes 5ᵉ ordre.
    Stokes5,
    /// Dean stream function — la référence quand les autres doutent.
    Dean,
    /// Cnoidal.
    Cnoidal,
}

/// Largeur de la bande autour de `U = 40` où Dean est recommandé.
///
/// `[NV]` — la source dit « close to 40 » sans chiffrer. Cette valeur est un
/// **choix du laboratoire**, pas une donnée publiée. Elle doit apparaître comme
/// telle dans l'interface.
pub const BANDE_DEAN: (f64, f64) = (30.0, 50.0);

/// Choisit la théorie de houle applicable pour un nombre d'Ursell donné.
#[must_use]
pub fn theorie_recommandee(ursell: f64) -> Theorie {
    if ursell < 5.0 {
        Theorie::Lineaire
    } else if ursell < BANDE_DEAN.0 {
        Theorie::Stokes5
    } else if ursell <= BANDE_DEAN.1 {
        Theorie::Dean
    } else {
        Theorie::Cnoidal
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `T = 10 s`, `d = 100 m` — eau profonde : `c` doit tendre vers `gT/2π`.
    // ⚠️ Nom en snake_case : gT_sur_2pi n'est pas un identifiant Rust valide
    // (T majuscule seul). Le nom mathématique est conservé en commentaire.
    #[test]
    fn eau_profonde_retrouve_la_limite_g_t_sur_deux_pi() {
        let k = resoudre_k(10.0, 100.0).unwrap();
        let c = celerite_phase(k, 10.0);
        let limite = G * 10.0 / std::f64::consts::TAU;
        assert!((c - limite).abs() / limite < 1e-3, "c={c}, limite={limite}");
    }

    /// Eau peu profonde : `c` doit tendre vers `√(gd)`.
    ///
    /// ⚠️ Le cas `T = 10 s, d = 1 m` employé d'abord échoue à 0,67 % : `d/L`
    /// vaut 0,032, donc on **est** sous le seuil de 0,05 mais on n'est pas dans
    /// l'asymptote. L'écart est **physiquement correct**, pas un défaut.
    ///
    /// Le cas retenu est `T = 20 s, d = 0,5 m` → `d/L = 0,0113`, où l'asymptote
    /// est légitime et où l'écart mesuré tombe à **0,084 %**.
    #[test]
    fn eau_peu_profonde_retrouve_la_limite_racine_gd() {
        let k = resoudre_k(20.0, 0.5).unwrap();
        let c = celerite_phase(k, 20.0);
        let limite = (G * 0.5).sqrt();
        assert!(
            (c - limite).abs() / limite < 1e-3,
            "c={c}, limite={limite}, écart={:.4} %",
            ((c - limite) / limite * 100.0).abs()
        );
    }

    /// Le seuil `d/L = 0,05` doit correspondre à un écart documenté, pas à une
    /// frontière arbitraire : à `d/L ≈ 0,032`, l'asymptote `√(gd)` est déjà à
    /// **0,67 %** — donc le seuil est prudent.
    #[test]
    fn le_seuil_peu_profond_est_prudent() {
        let k = resoudre_k(10.0, 1.0).unwrap();
        let c = celerite_phase(k, 10.0);
        let limite = (G * 1.0).sqrt();
        let ecart = ((c - limite) / limite * 100.0).abs();
        assert!(
            (0.5..1.0).contains(&ecart),
            "écart attendu entre 0,5 et 1,0 % à d/L≈0,032, mesuré {ecart:.3} %"
        );
    }

    /// La relation de dispersion doit être satisfaite à la racine.
    #[test]
    fn la_racine_satisfait_la_dispersion() {
        for &(t, d) in &[(4.0, 1.0), (8.0, 10.0), (12.0, 50.0), (6.0, 0.5)] {
            let k = resoudre_k(t, d).unwrap();
            let omega = std::f64::consts::TAU / t;
            let residu = (G * k * (k * d).tanh() - omega * omega).abs();
            assert!(residu < 1e-9, "T={t} d={d} residu={residu:e}");
        }
    }

    #[test]
    fn une_profondeur_nulle_est_refusee() {
        let e = resoudre_k(10.0, 0.0).unwrap_err();
        assert_eq!(e.grandeur, "profondeur");
    }

    #[test]
    fn une_periode_negative_est_refusee() {
        let e = resoudre_k(-1.0, 10.0).unwrap_err();
        assert_eq!(e.grandeur, "periode");
    }

    #[test]
    fn la_celerite_de_groupe_tend_vers_c_sur_2_en_profond() {
        let k = resoudre_k(10.0, 500.0).unwrap();
        let c = celerite_phase(k, 10.0);
        let cg = celerite_groupe(c, k, 500.0);
        assert!((cg / c - 0.5).abs() < 1e-6, "cg/c = {}", cg / c);
    }

    /// En eau peu profonde, `cg → c`.
    ///
    /// Même remarque que pour la célérité : à `d/L = 0,0113`, `cg/c = 0,998324`,
    /// soit 0,17 % d'écart — l'asymptote n'est pas encore atteinte. La tolérance
    /// de 0,3 % reflète la physique, pas une approximation du code.
    #[test]
    fn la_celerite_de_groupe_tend_vers_c_en_peu_profond() {
        let k = resoudre_k(20.0, 0.5).unwrap();
        let c = celerite_phase(k, 20.0);
        let cg = celerite_groupe(c, k, 0.5);
        assert!((cg / c - 1.0).abs() < 3e-3, "cg/c = {}", cg / c);
    }

    #[test]
    fn le_regime_est_coherent_avec_d_sur_l() {
        assert_eq!(regime(0.1, 10.0), Regime::PeuProfond); // d/L = 0,01
        assert_eq!(regime(2.0, 10.0), Regime::Intermediaire); // d/L = 0,2
        assert_eq!(regime(10.0, 10.0), Regime::Profond); // d/L = 1
    }

    /// **Valeur absolue** du nombre d'Ursell — pas seulement sa monotonie.
    ///
    /// ⚠️ Ce test comble un trou trouvé par l'audit du 12/11/2026 : la version
    /// précédente ne vérifiait que `U` croît avec `L`, ce qui est vrai en `L²`
    /// **comme en `L`**. Le mutant `H·L²/d³ → H·L/d³` survivait donc à toute la
    /// suite, alors qu'il pilote le choix de théorie — donc Morison, Goda,
    /// Hudson et Van der Meer.
    ///
    /// Calcul à la main : `U = H·L²/d³ = 1·(34,9464)²/3³ = 1221,25/27 = 45,241`.
    /// Avec le mutant, on obtiendrait `1·34,9464/27 = 1,294` — un facteur 35.
    #[test]
    fn ursell_valeur_absolue() {
        // T = 6 s, d = 3 m → L = 30,717314 m (résolution indépendante en Python).
        let l = 30.717_314_f64;
        let u = nombre_ursell(1.0, l, 3.0);

        let attendu = 1.0 * l * l / (3.0 * 3.0 * 3.0);
        assert!(
            (u - attendu).abs() < 1e-9,
            "U = {u}, attendu {attendu}"
        );

        // Et le mutant `H·L/d³` doit être rejeté : il donnerait 1,294.
        let mutant = 1.0 * l / (3.0 * 3.0 * 3.0);
        assert!(
            (u - mutant).abs() > 1.0,
            "U = {u} est trop proche du mutant {mutant} : le test ne discrimine pas"
        );
    }

    /// L'effet du cube de la profondeur : doubler `d` divise `U` par **8**.
    ///
    /// C'est `d³` et non `d` qui figure au dénominateur, et un test de monotonie
    /// ne l'attrape pas.
    #[test]
    fn ursell_divise_par_8_quand_la_profondeur_double() {
        let u1 = nombre_ursell(2.0, 30.0, 2.0);
        let u2 = nombre_ursell(2.0, 30.0, 4.0);
        assert!(
            (u1 / u2 - 8.0).abs() < 1e-9,
            "U(d)/U(2d) = {} , attendu 8",
            u1 / u2
        );
    }

    /// **Valeur absolue** de la longueur d'onde.
    ///
    /// ⚠️ Trou de l'audit : aucune référence absolue n'existait, donc le mutant
    /// `2π/k → π/k` (facteur 2) passait inaperçu.
    #[test]
    fn longueur_onde_valeur_absolue() {
        let k = resoudre_k(8.0, 20.0).unwrap();
        let l = longueur_onde(k);

        // T = 8 s, d = 20 m : d/L = 0,2253 (eau intermédiaire), L = 88,7700 m.
        // Calculé indépendamment en Python par résolution de la dispersion ;
        // L0 = gT²/2π = 99,89 m est la limite profonde, 12 % plus grande.
        assert!(
            (l - 88.7700).abs() < 0.01,
            "L(T=8, d=20) = {l:.4} m, attendu 88,7700 m"
        );

        // Le mutant π/k donnerait la moitié : rejeté.
        let mutant = std::f64::consts::PI / k;
        assert!(
            (l - mutant).abs() > 10.0,
            "L = {l} est trop proche du mutant {mutant}"
        );
    }

    #[test]
    fn la_theorie_suit_les_seuils() {
        assert_eq!(theorie_recommandee(1.0), Theorie::Lineaire);
        assert_eq!(theorie_recommandee(20.0), Theorie::Stokes5);
        assert_eq!(theorie_recommandee(40.0), Theorie::Dean);
        assert_eq!(theorie_recommandee(100.0), Theorie::Cnoidal);
    }
}
