//! VÉRIFICATION CROISÉE — le test qui aurait attrapé le bug du facteur `g`.
//!
//! # Ce que ce fichier existe pour empêcher
//!
//! Le 12/11/2026, `stabilite::CasVanDerMeer::xi_m` calculait
//! `tanα·Tm/√(2π·g·Hm0)` au lieu de `tanα/√(Hm0/Lm-1,0)` — un `g` en trop au
//! dénominateur, soit un rapport de **9,807** sur le résultat.
//!
//! Le bug a survécu à 146 tests parce que **chaque module testait sa propre
//! formule contre elle-même**. `eurotop::xi_m_minus_1_0` était juste,
//! `stabilite::xi_m` était faux, et personne ne les comparait.
//!
//! ⚠️ La revue de code avait même signalé leur « redondance à trancher » **sans
//! voir que l'une des deux était fausse**. Ce n'est pas une redondance : c'est un
//! **test croisé**.
//!
//! # Règle générale posée ici
//!
//! Toute grandeur calculée par deux modules différents doit être comparée par un
//! test. Quand deux chemins divergent, l'un des deux a tort — et le rapport entre
//! eux désigne souvent la faute (ici, `g`).

use lem_physics::eurotop;
use lem_physics::houle;
use lem_physics::spectre;
use lem_physics::stabilite;
use lem_physics::G;

/// Tolérance relative pour comparer deux chemins de calcul indépendants.
const TOL: f64 = 1e-12;

/// **V2-10** — `ξm-1,0` calculé par `eurotop` et par `stabilite` doivent coïncider.
///
/// C'est LE test qui aurait attrapé le facteur `g`. Les deux fonctions prennent
/// les mêmes entrées physiques (`Hm0`, `Tm-1,0`, pente) et doivent rendre le même
/// nombre.
#[test]
fn v2_10_chaque_xi_est_calcule_avec_sa_propre_periode() {
    // ⚠️⚠️ CONSTAT C-08 DE L'AUDIT DE CLÔTURE DU 12/11/2026 — TEST RÉÉCRIT.
    //
    // La version précédente s'appelait `v2_10_xi_identique_entre_eurotop_et_stabilite`
    // et passait la **MÊME période** aux deux fonctions, en exigeant l'égalité à
    // `1e-12`. Or elles n'attendent pas la même :
    //
    // - `eurotop::xi_m_minus_1_0` : `ξ = tanα/√(Hm0/Lm-1,0)` → **`Tm-1,0`** ;
    // - `stabilite::CasVanDerMeer::xi_m` : `ξ = tanα/√(2π·Hs/(g·Tm²))` → **`Tm`**.
    //
    // Avec `t` égal, les deux tombent d'accord **par coïncidence** — et ce test
    // **interdisait de corriger F-04** : passer la bonne période à chacune cassait
    // l'assertion.
    //
    // Chacune est maintenant testée contre SA référence indépendante.
    for &(hs, tm_minus_1_0, cot_alpha) in &[
        (2.0, 5.4545, 3.0),
        (6.269, 10.0143, 3.0),
        (3.0, 12.0, 2.0),
        (1.5, 6.0, 1.5),
        (4.0, 10.0, 6.0),
        (7.03, 11.09, 2.5),
    ] {
        let tan_alpha = 1.0 / cot_alpha;

        // 1. EurOtop — référence indépendante : `ξ = tanα/√(Hm0/Lm-1,0)`,
        //    `Lm-1,0 = g·Tm-1,0²/(2π)`.
        let l_m_moins_1 = lem_physics::G * tm_minus_1_0 * tm_minus_1_0
            / std::f64::consts::TAU;
        let xi_eurotop_ref = tan_alpha / (hs / l_m_moins_1).sqrt();
        let via_eurotop = eurotop::xi_m_minus_1_0(tan_alpha, hs, tm_minus_1_0).unwrap();
        assert!(
            (via_eurotop / xi_eurotop_ref - 1.0).abs() < TOL,
            "EurOtop : Hs={hs} Tm-1,0={tm_minus_1_0} cotα={cot_alpha} : \
             code {via_eurotop:.9}, référence {xi_eurotop_ref:.9}"
        );

        // 2. Van der Meer — référence indépendante : `ξm = tanα/√(2π·Hs/(g·Tm²))`.
        //    `Tm` vient de `Tm-1,0` par le rapport JONSWAP γ=3,3 (0,9239).
        let tm = tm_minus_1_0 * 0.9239;
        let xi_vdm_ref = tan_alpha
            / (std::f64::consts::TAU * hs / (lem_physics::G * tm * tm)).sqrt();
        let cas = stabilite::CasVanDerMeer {
            hs,
            tm,
            n: 3000.0,
            sd: 2.0,
            p: 0.4,
            cot_alpha,
            delta: 1.65,
        };
        let via_stabilite = cas.xi_m().unwrap();
        assert!(
            (via_stabilite / xi_vdm_ref - 1.0).abs() < TOL,
            "Van der Meer : Hs={hs} Tm={tm} cotα={cot_alpha} : \
             code {via_stabilite:.9}, référence {xi_vdm_ref:.9}"
        );
    }
}

/// **Le rapport des deux `ξ` est celui des deux périodes — pas 1.**
///
/// ⚠️⚠️ Constat C-08. `ξ ∝ T` dans les deux formules, donc
/// `ξm-1,0/ξm = Tm-1,0/Tm = 1,0824` pour JONSWAP γ=3,3.
///
/// # Pourquoi une constante ANCRÉE et non une formule recalculée
///
/// Une première version de ce test recalculait la référence avec la **même
/// valeur** que le code — puis vérifiait que le code donne ce qu'il donne.
/// Injecté `tm = tm_minus_1_0` (le défaut F-04), **le test passait** : c'est une
/// preuve circulaire, la même que celle dénoncée par l'audit.
///
/// Le test **ancre maintenant un nombre**, calculé hors du code testé :
///
/// ```text
/// ξm(6,269 · Tm = 6,6 · cotα = 3) = 1,097725997   (avec Tm)
/// ξm(6,269 · Tm = 7,68      · cotα = 3) = 1,277353887   (avec Tm-1,0 — FAUX)
/// ```
///
/// Un `1,277` là où la référence attend `1,098` **échoue**, quel que soit le
/// chemin qui l'a produit.
#[test]
fn v2_10_le_rapport_des_xi_est_celui_des_periodes() {
    let tm_moins_1 = 10.0143_f64;
    let tm = tm_moins_1 * 0.9239;
    let (hs, cot_alpha) = (6.269_f64, 3.0);
    let tan_alpha = 1.0 / cot_alpha;

    let xi_e = eurotop::xi_m_minus_1_0(tan_alpha, hs, tm_moins_1).unwrap();
    let cas = stabilite::CasVanDerMeer {
        hs,
        tm,
        n: 3000.0,
        sd: 2.0,
        p: 0.4,
        cot_alpha,
        delta: 1.65,
    };
    let xi_s = cas.xi_m().unwrap();

    let rapport = tm_moins_1 / tm;
    assert!(
        (xi_e / xi_s / rapport - 1.0).abs() < 1e-6,
        "ξm-1,0/ξm = {:.6}, doit valoir Tm-1,0/Tm = {rapport:.6}",
        xi_e / xi_s
    );
    assert!(
        xi_e / xi_s > 1.03,
        "le rapport {:.4} doit dépasser 1,03 : des périodes interchangeables \
         rendraient F-04 indétectable",
        xi_e / xi_s
    );

    // ⚠️ L'ANCRE : un `ξm` calculé à la main, hors du code testé.
    //
    // `ξm = tanα/√(2π·Hs/(g·Tm²))` avec Hs = 6,269, Tm = 6,6, cotα = 3
    // (g = lem_physics::G, TAU = 2π). Recalculé dans un script indépendant.
    //
    //   tanα = 1/3 = 0,333333
    //   2π·Hs/(g·Tm²) = 6,283185 × 6,269 / (9,80665 × 43,56) = 0,0922436
    //   √ = 0,303716
    //   ξ = 0,333333/0,303716 = 1,097725997
    const XI_ANCRE_AVEC_TM: f64 = 1.097_725_997;
    // Et la même chose avec `Tm-1,0 = 7,68` à la place — le défaut F-04 :
    const XI_AVEC_TM_MOINS_1: f64 = 1.277_353_887;

    let cas_ancre = stabilite::CasVanDerMeer {
        hs: 6.269,
        tm: 6.6,
        n: 3000.0,
        sd: 2.0,
        p: 0.4,
        cot_alpha: 3.0,
        delta: 1.65,
    };
    let xi_ancre = cas_ancre.xi_m().unwrap();
    assert!(
        (xi_ancre - XI_ANCRE_AVEC_TM).abs() < 1e-8,
        "ξm(Hs=6,269 · Tm=6,6 · cotα=3) = {xi_ancre:.9}, ancré à \
         {XI_ANCRE_AVEC_TM:.9}. Si le code donne {XI_AVEC_TM_MOINS_1:.9}, il \
         utilise Tm-1,0 au lieu de Tm — c'est le défaut F-04."
    );
    // Et l'ancre doit être LOIN de la valeur qu'on obtiendrait avec la mauvaise
    // période : sinon elle ne distinguerait rien. L'écart réel est de 16 %.
    assert!(
        (XI_ANCRE_AVEC_TM - XI_AVEC_TM_MOINS_1).abs() > 0.15,
        "les deux valeurs font {XI_ANCRE_AVEC_TM:.6} et {XI_AVEC_TM_MOINS_1:.6} : \
         trop proches pour distinguer les deux périodes"
    );
}

/// **V2-11** — `Lm-1,0` calculé par trois modules doit coïncider.
///
/// `eurotop::xi_m_minus_1_0`, `stabilite::cambrure_fictive_diagnostic` et
/// `spectre::parametre_deferlement` emploient tous la longueur d'onde en eau
/// profonde `L = g·T²/(2π)`. Trois copies de la même formule = trois occasions
/// de diverger.
#[test]
fn v2_11_longueur_en_eau_profonde_identique_partout() {
    for &tm in &[4.0, 6.0, 8.39, 11.09, 20.0] {
        let l_reference = G * tm * tm / std::f64::consts::TAU;

        // Via `eurotop` : `ξ = tanα/√(H/L)`
        //
        //     ξ² = tan²α·L/H   ⟹   L = H·ξ²/tan²α
        //
        // ⚠️ Une première version écrivait `L = H·(tanα/ξ)²` — l'INVERSE.
        // Le test échouait avec `L = 0,16` au lieu de `24,97`, facteur 156. Le
        // code testé était juste ; c'est l'inversion qui se trompait. Deuxième
        // fois de la session qu'un test de vérification porte sa propre erreur.
        let hs = 2.0;
        let tan_alpha = 0.5;
        let xi = eurotop::xi_m_minus_1_0(tan_alpha, hs, tm).unwrap();
        let l_via_eurotop = hs * (xi / tan_alpha).powi(2);

        assert!(
            (l_via_eurotop / l_reference - 1.0).abs() < TOL,
            "Tm={tm} : eurotop sous-entend L={l_via_eurotop:.6}, référence {l_reference:.6}"
        );

        // Via `stabilite::cambrure_fictive_diagnostic` : `s = Hs/L` ⟹ `L = Hs/s`
        let s = stabilite::cambrure_fictive_diagnostic(hs, tm);
        let l_via_stabilite = hs / s;

        assert!(
            (l_via_stabilite / l_reference - 1.0).abs() < TOL,
            "Tm={tm} : stabilite sous-entend L={l_via_stabilite:.6}, référence {l_reference:.6}"
        );
    }
}

/// **V2-12** — La célérité en eau profonde `c = gT/(2π)` est cohérente entre
/// `houle` et la longueur d'onde en eau profonde.
///
/// `c = L/T` avec `L = gT²/(2π)` donne `c = gT/(2π)`. Si `houle::longueur_onde`
/// et `spectre`/`eurotop` divergent d'un facteur, ce test le dit.
#[test]
fn v2_12_celerite_profonde_coherente() {
    for &t in &[4.0, 8.0, 12.0] {
        // `houle` en eau très profonde
        let k = houle::resoudre_k(t, 1000.0).unwrap();
        let l_houle = houle::longueur_onde(k);
        let c_houle = houle::celerite_phase(k, t);

        // Forme analytique `L0 = gT²/(2π)`
        let l0 = G * t * t / std::f64::consts::TAU;

        // À `d = 1000 m`, `tanh(kd)` vaut 1 à mieux que 1e-15 : la différence
        // entre `L` et `L0` doit être nulle à la précision machine.
        assert!(
            (l_houle / l0 - 1.0).abs() < 1e-6,
            "T={t} : L(houle)={l_houle:.6}, L0={l0:.6}"
        );

        // Et `c = L/T` doit valoir `gT/2π`
        assert!(
            (c_houle / (G * t / std::f64::consts::TAU) - 1.0).abs() < 1e-6,
            "T={t} : c={c_houle:.6}, gT/2π={:.6}",
            G * t / std::f64::consts::TAU
        );
    }
}

/// **V2-13** — `spectre::cambrure_pic` et `stabilite::cambrure_fictive_diagnostic`
/// doivent employer la **même** définition de longueur d'onde.
///
/// `spectre::cambrure_pic` emploie `Tp`, `stabilite` emploie `Tm` : ce ne sont pas
/// les mêmes entrées, donc pas la même valeur — mais la **formule** doit être
/// identique. On vérifie en donnant la même période aux deux.
#[test]
fn v2_13_cambrure_meme_formule_entre_spectre_et_stabilite() {
    let hm0 = 2.0;
    let t = 8.0;

    // `spectre::cambrure_pic` emploie `Tp` : on construit un spectre dont le pic
    // est à `1/t`.
    let spectre = spectre::Spectre::jonswap(hm0, 1.0 / t, 3.3).unwrap();
    let s_spectre = spectre.cambrure_pic();

    // `stabilite` avec la même période
    let s_stabilite = stabilite::cambrure_fictive_diagnostic(hm0, t);

    assert!(
        (s_spectre / s_stabilite - 1.0).abs() < 1e-12,
        "cambrure : spectre {s_spectre:.9}, stabilite {s_stabilite:.9}"
    );
}

/// **Contrôle de dimension** — le rapport `ξ/eurotop : ξ/stabilite` vaut `g`
/// **si et seulement si** `xi_m` porte le bug.
///
/// Ce test ne vérifie pas le code : il vérifie que **le test croisé détecte
/// bien** l'erreur historique. Si quelqu'un réintroduisait le `g` en trop dans
/// `xi_m`, `v2_10` échouerait avec un rapport de 9,807 — et ce test documente
/// pourquoi c'est ce nombre-là qu'on verrait.
#[test]
fn v2_14_le_rapport_du_bug_historique_est_g() {
    // Reproduction de la formule FAUSSE, pour mémoire.
    let tan_alpha = 1.0 / 3.0;
    let hs = 6.269;
    let tm = 7.68;

    let xi_faux =
        tan_alpha * tm / (std::f64::consts::TAU * G * hs).sqrt();
    let xi_juste = eurotop::xi_m_minus_1_0(tan_alpha, hs, tm).unwrap();

    let rapport = xi_juste / xi_faux;
    assert!(
        (rapport / G - 1.0).abs() < 1e-9,
        "le rapport entre la formule juste et la formule fausse vaut {rapport:.6}, \
         attendu g = {G}"
    );

    // Et la valeur juste est bien 1,277, pas 0,130.
    assert!((xi_juste - 1.277).abs() < 0.01, "ξ juste = {xi_juste:.4}");
    assert!(xi_faux < 0.2, "ξ faux = {xi_faux:.4}");
}

/// **V2-15** — `spectre::parametre_deferlement` et `eurotop::xi_m_minus_1_0`
/// doivent calculer le **même** `ξ`.
///
/// La revue de code avait signalé leur « redondance à trancher ». Après l'affaire
/// du facteur `g` dans `stabilite::xi_m`, la décision est prise : **on ne supprime
/// pas une seconde implémentation, on la teste contre la première**.
///
/// Les signatures diffèrent — `spectre` prend un **angle en radians**,
/// `eurotop` une **tangente** — mais la physique doit être identique.
#[test]
fn v2_15_xi_identique_entre_spectre_et_eurotop() {
    for &(hm0, tm) in &[(2.0, 6.0), (6.269, 7.68), (3.0, 12.0), (1.5, 5.0)] {
        for &pente_deg in &[10.0_f64, 18.43, 26.57, 33.69, 45.0] {
            let pente_rad = pente_deg.to_radians();
            let tan_alpha = pente_rad.tan();

            let via_spectre = spectre::parametre_deferlement(pente_rad, hm0, tm).unwrap();
            let via_eurotop = eurotop::xi_m_minus_1_0(tan_alpha, hm0, tm).unwrap();

            assert!(
                (via_spectre / via_eurotop - 1.0).abs() < 1e-12,
                "Hm0={hm0} T={tm} pente={pente_deg}° : spectre {via_spectre:.12}, \
                 eurotop {via_eurotop:.12}"
            );
        }
    }
}

/// **V2-16** — Et les deux doivent employer `Tm-1,0`, pas `Tp`.
///
/// `ξ = tanα/√(Hm0/Lm-1,0)` avec `Lm-1,0 = g·Tm-1,0²/(2π)`. Confondre `Tp` et
/// `Tm-1,0` change `ξ` de **10,7 %** (rapport mesuré sur JONSWAP à `γ = 3,3`).
#[test]
fn v2_16_xi_emploie_tm_minus_1_0_pas_tp() {
    let hm0 = 2.0;
    let tm = 5.4545_f64;
    let tp = 6.0_f64;
    let tan_alpha = 1.0 / 3.0;

    let xi_tm = eurotop::xi_m_minus_1_0(tan_alpha, hm0, tm).unwrap();
    let xi_tp = eurotop::xi_m_minus_1_0(tan_alpha, hm0, tp).unwrap();

    // `ξ ∝ T`, donc `ξ(Tp)/ξ(Tm-1,0) = Tp/Tm-1,0`.
    //
    // ⚠️ `Tm-1,0 = 5,4545` est un ARRONDI de `6,0/1,1` : le rapport exact vaut
    // `6,0/5,4545 = 1,100009`, pas `1,100000`. Une tolérance de `1e-9` échouait
    // sur `1,100009`. La tolérance doit refléter la précision de l'ENTRÉE, pas
    // celle du calcul.
    let rapport = xi_tp / xi_tm;
    assert!(
        (rapport - 1.1).abs() < 1e-4,
        "ξ ∝ T : le rapport doit valoir ≈ Tp/Tm-1,0 = 1,1, obtenu {rapport:.9}"
    );

    // Concrètement, sur ce cas : ξ(Tm-1,0 = 5,45) = 1,606 ; ξ(Tp = 6,0) = 1,767
    assert!((xi_tm - 1.606).abs() < 0.01, "ξ(Tm-1,0) = {xi_tm:.4}");
    assert!((xi_tp - 1.767).abs() < 0.01, "ξ(Tp) = {xi_tp:.4}");
}