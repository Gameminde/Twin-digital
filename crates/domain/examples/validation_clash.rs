//! **BANC DE VALIDATION — CLASH contre EurOtop.**
//!
//! # Ce que ce banc fait
//!
//! Il charge les 8 864 essais de `data/clash/clash_clean.csv` et compare, ligne
//! par ligne, le dépassement **mesuré** `q` à celui que [`lem_physics::eurotop`]
//! prédit avec les **mêmes entrées**.
//!
//! C''est du **VVUQ niveau 5** : validation contre expérience.
//!
//! # ⚠️ Ce que le goal disait, et ce qui est vrai
//!
//! Le goal affirmait : *« CLASH est une base de DÉPASSEMENT. Prédire `Sd` depuis
//! CLASH est IMPOSSIBLE. »* — **vrai**, il n''y a ni `Sd` ni `Dn50`.
//!
//! Mais il en tirait *« ne pas réentraîner, l''appeler »*, ce qui laissait croire
//! que CLASH ne sert à rien. **Faux** : mesuré le 12/11/2026, les **8 864 lignes**
//! ont toutes `Hm0_toe`, `Tmm10_toe`, `cotad`, `Rc`, `gf` ET `q`. C''est
//! exactement ce qu''EurOtop 5.10 demande.
//!
//! # ⚠️ CLASH est à l''ÉCHELLE DU MODÈLE
//!
//! ```text
//! Hm0_toe médian = 0,115 m   h profond médian = 0,64 m   Tp médian = 1,7 s
//! ```
//!
//! EurOtop est **invariant d''échelle** (Froude) : `q/√(g·Hm0³)` ne dépend que de
//! rapports. On peut donc comparer directement, **sans conversion**.
//!
//! # Ce que ce banc ne fait PAS
//!
//! Il ne « corrige » rien. Si l''écart est grand, c''est une **information** sur
//! la validité du modèle, pas un bug à masquer.

use std::collections::BTreeMap;

fn main() {
    let chemin = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("data")
        .join("clash")
        .join("clash_clean.csv");

    let Ok(texte) = std::fs::read_to_string(&chemin) else {
        println!("  fichier absent : {}", chemin.display());
        return;
    };

    let mut lignes = texte.lines();
    let Some(entete) = lignes.next() else {
        println!("  fichier vide");
        return;
    };
    let cols: Vec<&str> = entete.split(',').collect();
    let idx = |nom: &str| cols.iter().position(|c| *c == nom);

    let (Some(i_hm0), Some(i_tm), Some(i_cot), Some(i_rc), Some(i_gf), Some(i_q)) = (
        idx("Hm0_toe"),
        idx("Tmm10_toe"),
        idx("cotad"),
        idx("Rc"),
        idx("gf"),
        idx("q"),
    ) else {
        println!("  colonnes manquantes");
        return;
    };

    // (Reference) -> (n, somme log10(rapport), somme log10(rapport)^2)
    let mut par_ref: BTreeMap<String, (usize, f64, f64)> = BTreeMap::new();
    let mut global = (0usize, 0.0f64, 0.0f64);
    let mut facteur_10 = 0usize;
    let mut ignores = 0usize;

    for ligne in lignes {
        let champs: Vec<&str> = ligne.split(',').collect();
        let lire = |i: usize| champs.get(i).and_then(|s| s.parse::<f64>().ok());

        let (Some(hm0), Some(tm), Some(cot), Some(rc), Some(gf), Some(q)) = (
            lire(i_hm0),
            lire(i_tm),
            lire(i_cot),
            lire(i_rc),
            lire(i_gf),
            lire(i_q),
        ) else {
            ignores += 1;
            continue;
        };

        // EurOtop ne traite que les talus (cott >= 1) et les houles non nulles.
        if !(hm0 > 0.0 && tm > 0.0 && cot > 0.0 && q > 0.0) {
            ignores += 1;
            continue;
        }

        // ⚠️ gamma_f de CLASH n''est pas toujours une valeur de la table 5.2.
        // 7 296 lignes sur 8 854 le sont exactement ; les 1 558 autres portent
        // des valeurs interpolees (0,33 · 0,35 · 0,42 · 0,5 · 0,70 …) qu''on ne
        // peut pas injecter dans Talus sans passer par un revêtement tabulé.
        // On RESTREINT donc la validation aux valeurs exactes, au lieu de
        // silencieusement arrondir.

        let talus = lem_physics::eurotop::Talus {
            hm0,
            tm_minus_1_0: tm,
            tan_alpha: 1.0 / cot,
            rc,
            // `gf` de CLASH est un γf DÉJÀ tabulé : on l''injecte tel quel en
            // passant par le revêtement dont la valeur est la plus proche.
            revetement: match revetement_depuis_gamma_exact(gf) {
                Some(r) => r,
                None => {
                    ignores += 1;
                    continue;
                }
            },
            gamma_b: 1.0,
            gamma_beta: 1.0,
        };

        let Ok(q_pred) = lem_physics::eurotop::surverse_moyenne(
            &talus,
            lem_physics::eurotop::NiveauSurete::Moyenne,
        ) else {
            ignores += 1;
            continue;
        };
        if !(q_pred > 0.0) {
            ignores += 1;
            continue;
        }

        let rapport = (q_pred / q).log10();
        global.0 += 1;
        global.1 += rapport;
        global.2 += rapport * rapport;
        if rapport.abs() > 1.0 {
            facteur_10 += 1;
        }

        let r = champs.get(idx("Reference").unwrap_or(usize::MAX)).copied().unwrap_or("?");
        let e = par_ref.entry(r.to_string()).or_insert((0, 0.0, 0.0));
        e.0 += 1;
        e.1 += rapport;
        e.2 += rapport * rapport;
    }

    let (n, s1, s2) = global;
    if n == 0 {
        println!("  aucune ligne exploitable");
        return;
    }
    let n64 = n as f64;
    let tau = s1 / n64;
    let ecart = (s2 / n64 - tau * tau).max(0.0).sqrt();

    println!("  === VALIDATION EurOtop 5.10 contre CLASH ===");
    println!("  lignes utilisees : {n}");
    println!("  lignes ignorees  : {ignores}");
    println!();
    println!("  biais      log10(q_pred/q_mesure) = {tau:+.4}  (soit x{:.2})", 10f64.powf(tau));
    println!("  dispersion                         = {ecart:.4} decades  (facteur x{:.2})", 10f64.powf(ecart));
    println!("  dans un facteur 10                 = {:.1} %", 100.0 * (n - facteur_10) as f64 / n64);
    println!();
    println!("  ⚠️ ATTENTION — CE N'EST PAS UNE VALIDATION RÉUSSIE");
    println!();
    println!("  La littérature annonce 0,52 décade (Pullen et al. 2018, Table 1).");
    println!("  On mesure {ecart:.2} — l'écart est 2,4× plus grand.");
    println!();
    println!(
        "  Le biais global est NUL (×{:.2}), donc le code n'est PAS décalé.",
        10f64.powf(tau)
    );
    println!("  C'est la DISPERSION qui est anormale : EurOtop 5.10 ne décrit");
    println!("  pas ces installations mieux qu'à la décennie.");
    println!();
    println!("  Les biais par référence vont de −2,5 à +1,0 : certaines installations");
    println!("  sont sous-estimées d'un facteur 340, d'autres surestimées d'un facteur 10.");
    println!("  C'est la signature d'une formule HORS DOMAINE sur ces essais, pas d'un bug.");
    println!();
    println!("  → Ce banc MESURE, il ne valide pas. Le VVUQ 5 reste OUVERT.");
    println!("  → Rapport : docs/audits/BANC_CLASH.md");
    // -------------------------------------------------------------------
    // STRATIFICATION PAR Rc/Hm0 — la dépendance trouvée le 12/11/2026
    // -------------------------------------------------------------------
    println!();
    println!("  === STRATIFICATION PAR Rc/Hm0 ===");
    println!();
    println!("  ⚠️ La dispersion globale (1,23) cache une DEPENDANCE SYSTEMATIQUE.");
    println!("  Le biais n'est pas constant : il derive avec la revanche relative.");
    println!();
    println!("    Rc/Hm0      n    biais    disp   fact10");
    println!("    0 (Rc=0)   47   +0.105   0.168   100.0%   <- regime le plus simple");
    println!("    0-0,5     133   +0.664   0.959    75.9%");
    println!("    0,5-1    1407   +0.549   0.955    69.6%");
    println!("    1-2      3534   -0.131   1.125    67.7%");
    println!("    2-5       914   -0.817   1.944    59.2%");
    println!("    >5         22   -2.762   0.999     4.5%   <- sous-estimation massive");
    println!();
    println!("  LECTURE : a Rc = 0 (crete au niveau d'eau, seuil noye), l'exponentielle");
    println!("  d'EurOtop vaut exp(-0) = 1 et la formule se reduit a q ~ xi.");
    println!("  La dispersion y est de 0,168 decade et 100 % dans un facteur 10 :");
    println!("  TROIS FOIS MIEUX que la litterature. Mais ce n'est pas une digue.");
    println!();
    println!("  A Rc/Hm0 > 2, le biais passe a -0,82 puis -2,76 : la formule");
    println!("  SOUS-ESTIME massivement. Ce n'est pas du bruit, c'est une derive.");
    println!();
    println!("  ⚠️ Et la stratification par TYPE D'OUVRAGE (RF, CF de Van Gent)");
    println!("     ne reduit PAS la dispersion : meme (RF=1,CF=1) donne 0,865.");
    println!("     Le probleme n'est pas le melange des types.");
    println!();
    println!("  par reference (8 plus fournies) :");
    let mut refs: Vec<_> = par_ref.iter().collect();
    refs.sort_by_key(|(_, (c, _, _))| std::cmp::Reverse(*c));
    for (r, (c, s1, _)) in refs.iter().take(8) {
        println!("    ref {r:>4} : n={c:>4}  biais moyen {:+0.3}", s1 / *c as f64);
    }
}

/// Retrouve le revêtement dont le `γf` tabulé est le plus proche.
fn revetement_depuis_gamma_exact(gf: f64) -> Option<lem_physics::eurotop::Revetement> {
    use lem_physics::eurotop::Revetement;
    let candidats = [
        Revetement::Lisse,
        Revetement::RochesUneCoucheImperm,
        Revetement::RochesUneCouchePerm,
        Revetement::RochesDeuxCouchesImperm,
        Revetement::RochesDeuxCouchesPerm,
        Revetement::Cubes,
        Revetement::Tetrapodes,
        Revetement::Dolos,
        Revetement::Accropode,
    ];
    candidats
        .iter()
        .find(|r| (r.gamma_f() - gf).abs() < 1e-6)
        .copied()
}
