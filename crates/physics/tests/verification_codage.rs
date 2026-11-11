//! VÉRIFICATION DE CODE — niveau 2 de la hiérarchie ASME V&V 10.
//!
//! # Ce que ce fichier prouve, et ce qu'il ne prouve pas
//!
//! Il prouve que **le code résout correctement les équations qu'il prétend
//! résoudre**. Il ne prouve **rien** sur la physique réelle : c'est le rôle de la
//! validation (niveau 5), qui demande des mesures de bassin.
//!
//! # Pourquoi ces tests existent
//!
//! `docs/PLAN_VV.md` §2 établit que le projet est au **niveau 1 sur 6** : les tests
//! existants vérifient le logiciel, pas les équations. Ces tests-ci sont les
//! premiers du niveau 2.
//!
//! # La méthode
//!
//! 1. **Solution manufacturée** : on vérifie que le résidu de l'équation est nul
//!    à la précision machine.
//! 2. **Asymptotes** : on vérifie que le code retrouve les limites analytiques
//!    connues, avec l'écart que la théorie prédit.
//! 3. **Couverture** : on balaie 10 000 couples `(T, d)` couvrant `d/L` de 10⁻³
//!    à 10³.

use lem_physics::houle::{
    celerite_groupe, celerite_phase, longueur_onde, nombre_ursell, regime, resoudre_k, Regime,
    Theorie, theorie_recommandee,
};
use lem_physics::G;

/// Nombre de couples `(T, d)` du balayage. Assez pour couvrir 6 décades de `d/L`.
const N_T: usize = 100;
const N_D: usize = 100;

/// Grille de périodes : 2 s à 20 s, géométrique.
fn periodes() -> Vec<f64> {
    (0..N_T)
        .map(|i| 2.0 * (10.0f64).powf(i as f64 / (N_T - 1) as f64))
        .collect()
}

/// Grille de profondeurs : 0,1 m à 1000 m, géométrique.
fn profondeurs() -> Vec<f64> {
    (0..N_D)
        .map(|i| 0.1 * (10_000.0f64).powf(i as f64 / (N_D - 1) as f64))
        .collect()
}

/// **V2-01** — Le résidu de la relation de dispersion doit être nul à la
/// précision machine sur **10 000 couples** `(T, d)`.
///
/// C'est la vérification la plus importante du crate : si la racine n'est pas
/// juste, tout ce qui en dépend l'est encore moins.
#[test]
fn v2_01_residu_de_dispersion_nul_sur_10000_cas() {
    let mut pire_residu = 0.0_f64;
    let mut pire_cas = (0.0, 0.0);
    let mut n = 0usize;

    for t in periodes() {
        for d in profondeurs() {
            let k = resoudre_k(t, d).expect("la dispersion doit converger sur tout le domaine");
            let omega = std::f64::consts::TAU / t;
            let residu = (G * k * (k * d).tanh() - omega * omega).abs() / (omega * omega);

            if residu > pire_residu {
                pire_residu = residu;
                pire_cas = (t, d);
            }
            n += 1;
        }
    }

    assert_eq!(n, N_T * N_D, "le balayage doit couvrir 10 000 couples");
    assert!(
        pire_residu < 1e-10,
        "résidu relatif pire = {pire_residu:e} pour T={} s, d={} m (seuil 1e-10)",
        pire_cas.0,
        pire_cas.1
    );
}

/// **V2-02a** — Asymptote profonde : `c → gT/(2π)` quand `kd → ∞`.
///
/// La théorie annonce l'asymptote à mieux que 0,1 % dès `kd > 5`.
#[test]
fn v2_02a_asymptote_profonde_sous_0_1_pourcent() {
    // T = 6 s, d = 200 m : kd ≈ 2,6 ; T = 10 s, d = 500 m : kd ≈ 4,5.
    // On prend le cas le plus profond que la grille permette.
    let cas = [(6.0, 500.0), (10.0, 500.0), (4.0, 300.0)];

    for (t, d) in cas {
        let k = resoudre_k(t, d).unwrap();
        let kd = k * d;
        // L'asymptote n'est légitime que si kd est grand ; on le vérifie plutôt
        // que de le supposer.
        assert!(kd > 3.5, "cas non profond : kd = {kd:.3} pour T={t}, d={d}");

        let c = celerite_phase(k, t);
        let limite = G * t / std::f64::consts::TAU;
        let ecart = ((c - limite) / limite).abs();
        assert!(
            ecart < 1e-3,
            "T={t} d={d} kd={kd:.3} : écart {:.5} % (seuil 0,1 %)",
            ecart * 100.0
        );
    }
}

/// **V2-02b** — Asymptote peu profonde : `c → √(gd)` quand `kd → 0`.
///
/// La théorie annonce mieux que 2 % dès `d/L < 1/20`.
#[test]
fn v2_02b_asymptote_peu_profonde_sous_2_pourcent() {
    // T = 20 s, d = 0,1 m → d/L ≈ 0,001 : très peu profond.
    let cas = [(20.0, 0.1), (18.0, 0.2), (15.0, 0.3)];

    for (t, d) in cas {
        let k = resoudre_k(t, d).unwrap();
        let kd = k * d;
        assert!(kd < 0.35, "cas non peu profond : kd = {kd:.3} pour T={t}, d={d}");

        let c = celerite_phase(k, t);
        let limite = (G * d).sqrt();
        let ecart = ((c - limite) / limite).abs();
        assert!(
            ecart < 0.02,
            "T={t} d={d} kd={kd:.3} : écart {:.5} % (seuil 2 %)",
            ecart * 100.0
        );
    }
}

/// **V2-02c** — Monotonie : pour une profondeur fixée, la longueur d'onde croît
/// strictement avec la période.
///
/// C'est une propriété physique non triviale : `L` apparaît des deux côtés de
/// `L = gT²/2π · tanh(2πd/L)`. Un solveur qui diverge inverserait l'ordre.
#[test]
fn v2_02c_longueur_onde_croit_avec_la_periode() {
    for &d in &[0.5, 2.0, 10.0, 100.0] {
        let mut precedente = 0.0;
        for t in periodes() {
            let k = resoudre_k(t, d).unwrap();
            let l = longueur_onde(k);
            assert!(
                l > precedente,
                "d={d} : L ne croît plus à T={t} (L={l:.4}, précédente={precedente:.4})"
            );
            precedente = l;
        }
    }
}

/// **V2-03** — Cohérence des deux célérités.
///
/// La célérité de groupe doit être strictement comprise entre `c/2` et `c`, et
/// tendre vers `c/2` en profondeur. Une erreur de signe ou de facteur 2 sur le
/// terme `2kd/sinh(2kd)` ferait sortir de cette bande.
#[test]
fn v2_03_celerite_de_groupe_bornee_entre_c_sur_2_et_c() {
    for t in periodes().iter().step_by(9) {
        for d in profondeurs().iter().step_by(9) {
            let k = resoudre_k(*t, *d).unwrap();
            let c = celerite_phase(k, *t);
            let cg = celerite_groupe(c, k, *d);
            let ratio = cg / c;

            assert!(
                (0.5 - 1e-8..=1.0 + 1e-8).contains(&ratio),
                "T={t} d={d} : cg/c = {ratio:.9} hors de [0,5 ; 1,0]"
            );
        }
    }
}

/// **V2-04** — Classification des régimes : `d/L` et le régime retourné doivent
/// concorder sur tout le balayage.
#[test]
fn v2_04_classification_coherente_sur_tout_le_balayage() {
    let mut compte = [0usize; 3];

    for t in periodes().iter().step_by(7) {
        for d in profondeurs().iter().step_by(7) {
            let k = resoudre_k(*t, *d).unwrap();
            let l = longueur_onde(k);
            let r = regime(*d, l);
            let d_sur_l = d / l;

            match r {
                Regime::PeuProfond => {
                    assert!(d_sur_l < lem_physics::houle::SEUIL_PEU_PROFOND);
                    compte[0] += 1;
                }
                Regime::Intermediaire => {
                    assert!(d_sur_l >= lem_physics::houle::SEUIL_PEU_PROFOND);
                    assert!(d_sur_l <= lem_physics::houle::SEUIL_PROFOND);
                    compte[1] += 1;
                }
                Regime::Profond => {
                    assert!(d_sur_l > lem_physics::houle::SEUIL_PROFOND);
                    compte[2] += 1;
                }
            }
        }
    }

    // Le balayage doit réellement couvrir les trois régimes, sinon le test ne
    // prouve que dalle.
    assert!(compte[0] > 0, "aucun cas peu profond dans le balayage");
    assert!(compte[1] > 0, "aucun cas intermédiaire dans le balayage");
    assert!(compte[2] > 0, "aucun cas profond dans le balayage");
}

/// **V2-05** — Le nombre d'Ursell et le choix de théorie doivent être cohérents
/// sur un cas réel : la houle de Bou-Ismail mesurée le 6 janvier 2024.
///
/// `Hs = 3,18 m`, `Tp = 8,39 s`, profondeur prise à 20 m (bathymétrie de la baie
/// non encore documentée — `B1` du LEM).
#[test]
fn v2_05_cas_reel_bou_ismail() {
    let hs_m = 3.18;
    let tp_s = 8.39;
    let d_m = 20.0;

    let k = resoudre_k(tp_s, d_m).unwrap();
    let l = longueur_onde(k);
    let u = nombre_ursell(hs_m, l, d_m);
    let th = theorie_recommandee(u);

    // À d = 20 m et T = 8,39 s, la houle est en eau intermédiaire et la linéaire
    // n'est pas absurde : l'Ursell doit rester modéré.
    assert!(
        u < 100.0,
        "Ursell = {u:.2} — surprenant pour ce cas, vérifier la bathymétrie"
    );
    assert_eq!(
        th,
        Theorie::Lineaire,
        "à U={u:.2} la linéaire devrait suffire ; théorie retenue : {th:?}"
    );
}

/// **Couverture du domaine** — vérifie que le solveur reste stable sur les
/// extrêmes : très petites et très grandes périodes, très faibles et très
/// grandes profondeurs.
#[test]
fn robustesse_sur_les_extremes() {
    let cas = [
        (0.1, 0.01),    // onde capillaire-gravitaire, très petite période
        (0.5, 1000.0),  // petite période, grande profondeur
        (60.0, 0.05),   // grande période, très peu profond (tsunami)
        (300.0, 5000.0),// houle très longue, eau très profonde
    ];

    for (t, d) in cas {
        let k = resoudre_k(t, d).unwrap_or_else(|e| panic!("T={t} d={d} : {e}"));
        assert!(k.is_finite() && k > 0.0, "T={t} d={d} : k = {k}");
        assert!(longueur_onde(k).is_finite());
    }
}
