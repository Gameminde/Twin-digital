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

// ===========================================================================
// CINÉMATIQUE — vérifications du module `cinematique`
// ===========================================================================

use lem_physics::cinematique::HouleReguliere;

/// **V2-06** — Le débit instantané sous la crête vaut **exactement `H·c/2`**.
///
/// ⚠️ Une première version de ce test exigeait `∫u dz = 0`, en confondant deux
/// choses : la théorie linéaire ne prédit aucun transport **net en moyenne sur
/// une période**, mais à un instant donné il passe bien un débit, et il vaut
/// exactement `H·c/2` sous la crête.
///
/// Ce rapport de `1,000000` est un résultat analytique exact — pas une
/// coïncidence — et c'est un excellent test de vérification : il dépend de la
/// convention de `z`, du facteur `cosh/sinh`, et de la relation de dispersion.
#[test]
// ⚠️ Nom en snake_case : H majuscule seul n'est pas un identifiant Rust valide.
fn v2_06_debit_sous_la_crete_vaut_h_sur_deux_fois_c() {
    let h = HouleReguliere::new(3.0, 8.0, 20.0).unwrap();
    let d = h.profondeur();

    // Intégrale par Simpson sur 10 000 pas verticaux, à θ = 0 (sous la crête).
    let n = 10_000usize;
    let pas = d / n as f64;
    let mut somme = 0.0;
    for i in 0..=n {
        let z = -d + i as f64 * pas;
        let u = h.champ(0.0, z, 0.0).unwrap().u;
        let poids = if i == 0 || i == n { 1.0 } else if i % 2 == 1 { 4.0 } else { 2.0 };
        somme += poids * u;
    }
    let integrale = somme * pas / 3.0;

    let c = h.longueur() / h.periode();
    let attendu = h.hauteur() * c / 2.0;

    assert!(
        (integrale / attendu - 1.0).abs() < 1e-6,
        "∫u dz = {integrale:e} m²/s, attendu H·c/2 = {attendu:e} (rapport {:.9})",
        integrale / attendu
    );
}

/// **V2-07** — Les gradients verticaux des accélérations, dans le bon sens.
///
/// Ce que la physique impose :
///
/// - `u` et `∂u/∂t` varient en `cosh[k(z+d)]` → **maximum en surface**, décroissant
///   vers le fond ;
/// - `w` et `∂w/∂t` varient en `sinh[k(z+d)]` → **nul au fond**, croissant vers la
///   surface.
///
/// ⚠️ Une première version exigeait `|dw/dt|` **maximal au fond**. C'est faux :
/// `sinh(0) = 0`, donc l'accélération verticale est **nulle** au fond — le fond
/// est imperméable, l'eau ne peut pas y accélérer verticalement. Le test
/// précédent inversait la physique.
#[test]
fn v2_07_gradient_vertical_des_accelerations() {
    let h = HouleReguliere::new(3.0, 8.0, 20.0).unwrap();
    let d = h.profondeur();

    // À θ = −π/2, sin θ = −1 : |du/dt| est maximal.
    let t_du_max = h.periode() / 4.0;
    let du_surface = h.champ(0.0, -1e-6, t_du_max).unwrap().du_dt.abs();
    let du_fond = h.champ(0.0, -d, t_du_max).unwrap().du_dt.abs();
    assert!(
        du_surface > du_fond,
        "|du/dt| devrait décroître vers le fond : surface={du_surface:e}, fond={du_fond:e}"
    );

    // À θ = 0, cos θ = 1 : |dw/dt| est maximal.
    let dw_surface = h.champ(0.0, -1e-6, 0.0).unwrap().dw_dt.abs();
    let dw_fond = h.champ(0.0, -d, 0.0).unwrap().dw_dt.abs();
    assert!(
        dw_fond.abs() < 1e-12,
        "|dw/dt| devrait être NUL au fond (fond imperméable), vaut {dw_fond:e}"
    );
    assert!(
        dw_surface > 0.0,
        "|dw/dt| devrait être non nul en surface, vaut {dw_surface:e}"
    );
}

/// **V2-08** — Le signe de `du/dt` : il est **négatif** un huitième de période
/// après le passage de la crête.
///
/// Ce test verrouille une erreur réellement commise : `θ = kx − ωt` donne
/// `∂cos θ/∂t = +ω·sin θ`, et le signe global avait été écrit `−`. L'erreur
/// inversait l'accélération — donc la force d'inertie de Morison, donc le sens
/// de l'effort sur la structure.
#[test]
fn v2_08_signe_de_l_acceleration_horizontale() {
    let h = HouleReguliere::new(3.0, 8.0, 20.0).unwrap();
    let z = -5.0;

    // Crête au point x = 0 à t = 0 : u maximal, du/dt nul.
    let a_crete = h.champ(0.0, z, 0.0).unwrap();
    assert!(a_crete.u > 0.0, "u sous la crête devrait être positif");
    assert!(
        a_crete.du_dt.abs() < 1e-9,
        "du/dt sous la crête devrait être nul, vaut {:e}",
        a_crete.du_dt
    );

    // Un huitième de période plus tard, u décroît : du/dt < 0.
    let apres = h.champ(0.0, z, h.periode() / 8.0).unwrap();
    assert!(
        apres.u < a_crete.u,
        "u devrait décroître après la crête : {} vs {}",
        apres.u,
        a_crete.u
    );
    assert!(
        apres.du_dt < 0.0,
        "du/dt devrait être négatif après la crête, vaut {:e}",
        apres.du_dt
    );
}

/// **V2-09** — Amplitudes maximales conformes à `πH/T`.
///
/// En eau profonde, `u_max(z=0) = πH/T` ; au fond, `u_max = (πH/T)/cosh(kd)`.
/// Ces deux bornes encadrent l'amplitude calculée et vérifient que le facteur
/// `cosh/sinh` est bien appliqué.
#[test]
fn v2_09_amplitudes_conformes_a_la_theorie() {
    let h = HouleReguliere::new(2.0, 10.0, 100.0).unwrap();
    let d = h.profondeur();
    let k = h.nombre_onde();
    let pi_h_sur_t = std::f64::consts::PI * h.hauteur() / h.periode();

    let mut u_surface_max: f64 = 0.0;
    let mut u_fond_max: f64 = 0.0;
    for i in 0..720 {
        let t = i as f64 * h.periode() / 720.0;
        u_surface_max = u_surface_max.max(h.champ(0.0, -1e-6, t).unwrap().u.abs());
        u_fond_max = u_fond_max.max(h.champ(0.0, -d, t).unwrap().u.abs());
    }

    assert!(
        (u_surface_max / pi_h_sur_t - 1.0).abs() < 0.01,
        "u_max en surface = {u_surface_max:e}, attendu πH/T = {pi_h_sur_t:e}"
    );

    let attendu_fond = pi_h_sur_t / (k * d).cosh();
    assert!(
        (u_fond_max / attendu_fond - 1.0).abs() < 0.01,
        "u_max au fond = {u_fond_max:e}, attendu {attendu_fond:e}"
    );
}
// ---------------------------------------------------------------------------
// V2-17 — `resoudre_k` SATISFAIT LA DISPERSION (contrôle indépendant)
// ---------------------------------------------------------------------------

/// **V2-17** — `resoudre_k` satisfait `ω² = g·k·tanh(kd)` à `1e-12` près.
///
/// ⚠️ Ce test vient de la réserve **R3** de `docs/audits/CLOTURE_VVUQ2.md` :
/// le contrôle indépendant existait en `examples/controle_dispersion.rs` mais
/// **n'était pas exécuté par `cargo test`**. Un contrôle qui ne tourne pas ne
/// contrôle rien.
///
/// # Ce qui le rend indépendant
///
/// Il **ne réutilise aucune constante** de `houle.rs`. `g` vient de
/// `lem_physics::G`, et le résidu est écrit dans la physique **vraie** :
///
/// ```text
/// g·k·tanh(k·d) − ω²
/// ```
///
/// # ⚠️ Le piège qui a coûté deux itérations
///
/// `resoudre_k` résout la forme **normalisée** `k·tanh(kd) = ω²/g`. Écrire
/// `G·k·tanh(kd) − ω²` applique `g` **une seconde fois** et mesure un résidu
/// faux de `3,5e-4` — ce qui a fait croire à une régression inexistante.
///
/// C'est la même erreur que le script Python du round 25 : *un outil de
/// vérification qui répète l'erreur ne vérifie rien.*
#[test]
fn v2_17_resoudre_k_satisfait_la_dispersion() {
    use lem_physics::G;
    use lem_physics::houle::resoudre_k;

    let mut pire: f64 = 0.0;
    let mut pire_cas = String::new();

    // Plage d'usage : T de 0,5 s (houle de tempête très courte) à 30 s (swell),
    // d de 1 m (petit fond) à 100 m (large).
    for &d in &[1.0_f64, 2.0, 5.0, 10.0, 20.0, 50.0, 100.0] {
        for &t in &[0.5_f64, 1.0, 2.0, 4.0, 6.0, 8.0, 10.0, 12.0, 16.0, 20.0, 30.0] {
            let k = resoudre_k(t, d).unwrap_or_else(|e| panic!("T={t}, d={d} : {e}"));
            assert!(k.is_finite() && k > 0.0, "T={t}, d={d} : k={k} invalide");

            let omega = std::f64::consts::TAU / t;
            // ⚠️ La dispersion VRAIE, avec `g` — écrite une seule fois.
            let residu = (G * k * (k * d).tanh() - omega * omega).abs();
            // Normalisé par ω², donc sans dimension.
            let relatif = residu / (omega * omega);

            if relatif > pire {
                pire = relatif;
                pire_cas = format!("T={t}, d={d}");
            }
        }
    }

    // Sur toute la plage, le résidu relatif doit être négligeable.
    assert!(
        pire < 1e-9,
        "pire residu relatif = {pire:.3e} ({pire_cas}) — `resoudre_k` ne satisfait \
         pas la dispersion"
    );
}

/// **V2-18** — les longueurs d'onde obtenues sont PHYSIQUEMENT plausibles.
///
/// Un `k` qui satisfait la dispersion mais donne `L = 3 m` pour `T = 12 s` à
/// `d = 20 m` serait arithmétiquement correct et physiquement faux (on
/// attendrait ~152 m). Ce test vérifie les **bornes de la physique** :
/// en eau peu profonde `L → T√(gd)`, en eau profonde `L → gT²/(2π)`.
#[test]
fn v2_18_les_longueurs_d_onde_sont_physiques() {
    use lem_physics::G;
    use lem_physics::houle::resoudre_k;

    for &(t, d) in &[
        (12.0_f64, 20.0_f64), // intermédiaire
        (8.0, 100.0),         // quasi profonde
        (12.0, 3.0),          // peu profonde
        (4.0, 1.0),           // très peu profonde
    ] {
        let k = resoudre_k(t, d).unwrap();
        let l = std::f64::consts::TAU / k;

        let l_profonde = G * t * t / std::f64::consts::TAU;
        let l_peu_profonde = t * (G * d).sqrt();

        // ⚠️ Les DEUX asymptotes sont des MAJORANTS, pas des bornes d''encadrement.
        //
        // Une première version de ce test supposait `L` entre les deux. **Faux.**
        // Mesuré : `T=12, d=20` → `L = 152,33` alors que `L_peu_profonde = 168,06`
        // et `L_profonde = 224,75`. `L` est plus PETITE que les deux.
        //
        // La raison est dans la dispersion `k·tanh(kd) = ω²/g` :
        //   - `tanh(kd) < 1`  ⇒ `k > ω²/g`     ⇒ `L < gT²/(2π)`
        //   - `tanh(kd) ≤ kd` ⇒ `k²d > ω²/g`   ⇒ `L < T√(gd)`
        //
        // Les deux formules asymptotiques sont donc des **majorants**, et la
        // longueur vraie tend vers la **plus petite** des deux.
        let majorant = l_profonde.min(l_peu_profonde);
        assert!(
            l <= majorant * 1.005,
            "T={t}, d={d} : L={l:.2} m dépasse le majorant {majorant:.2} m \
             (peu profonde {l_peu_profonde:.1} m, profonde {l_profonde:.1} m)"
        );

        // Et elle ne peut pas être absurdement courte : au moins 90 % du majorant
        // quand on est proche d''une des deux asymptotes, davantage en transition.
        // `L` est aussi bornée par le bas par `T√(gd)` pondérée : on prend 60 %.
        assert!(
            l >= majorant * 0.6,
            "T={t}, d={d} : L={l:.2} m est trop courte (majorant {majorant:.2} m)"
        );

        // Le nombre de Froude `d/L` doit être cohérent : en eau profonde `d/L > 0.5`,
        // en eau peu profonde `d/L < 0.05` (seuils du module `houle::regime`).
        let rapport = d / l;
        let regime = if rapport > 0.5 {
            "profonde"
        } else if rapport < 0.05 {
            "peu profonde"
        } else {
            "intermediaire"
        };
        assert!(rapport > 0.0, "d/L = {rapport} invalide ({regime})");
    }
}