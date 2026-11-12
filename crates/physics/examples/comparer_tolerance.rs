//! Compare la précision de `resoudre_k` AVANT et APRÈS le correctif C-08.
//!
//! La question honnête : mon changement a-t-il DÉGRADÉ la précision, ou a-t-il
//! seulement rendu visible un défaut qui existait déjà ?

use lem_physics::houle::resoudre_k;

/// Identique a lem_physics::G - une constante differente ne teste pas le code.
const G: f64 = lem_physics::G;

/// Ancien critère : `|f| <= TOL * cible.get_max(1.0) || (hi-lo) <= TOL * k.max(1.0)`
/// Réimplémenté ici en local, avec la MÊME régula falsi, pour comparer.
fn resoudre_k_ancien(t: f64, d: f64) -> f64 {
    const TOL: f64 = 1e-14;
    let omega = std::f64::consts::TAU / t;
    let cible = omega * omega;
    let g_de_k = |k: f64| G * k * (k * d).tanh() - cible;
    let k_profond = cible / G;
    let k_peu_profond = omega / (G * d).sqrt();
    let (mut lo, mut hi) = if k_peu_profond < k_profond {
        (k_peu_profond, k_profond)
    } else {
        (k_profond, k_peu_profond)
    };
    let facteur = 2.0;
    let mut garde = 0;
    while g_de_k(lo) > 0.0 {
        lo /= facteur;
        garde += 1;
        if garde > 400 { return f64::NAN; }
    }
    garde = 0;
    while g_de_k(hi) < 0.0 {
        hi *= facteur;
        garde += 1;
        if garde > 400 { return f64::NAN; }
    }
    let mut f_lo = g_de_k(lo);
    let mut f_hi = g_de_k(hi);
    for _ in 0..200 {
        let k = lo - f_lo * (hi - lo) / (f_hi - f_lo);
        let f_k = g_de_k(k);
        if f_k.abs() <= TOL * cible.max(1.0) || (hi - lo).abs() <= TOL * k.max(1.0) {
            return k;
        }
        if f_k < 0.0 { lo = k; f_lo = f_k; } else { hi = k; f_hi = f_k; }
    }
    f64::NAN
}

fn residu_sur_k(k: f64, t: f64, d: f64) -> f64 {
    let omega = std::f64::consts::TAU / t;
    (G * k * (k * d).tanh() - omega * omega).abs() / k
}

fn main() {
    println!("  {:>6} {:>5} {:>13} {:>13} {:>8}", "T", "d", "ancien res/k", "nouveau res/k", "verdict");
    let mut degrade = 0;
    let mut ameliore = 0;
    for &d in &[1.0_f64, 5.0, 20.0, 100.0] {
        for &t in &[0.5_f64, 1.0, 2.8, 4.0, 8.0, 12.0, 20.0] {
            let Ok(kn) = resoudre_k(t, d) else { continue };
            let ka = resoudre_k_ancien(t, d);
            if !ka.is_finite() { continue }
            let ra = residu_sur_k(ka, t, d);
            let rn = residu_sur_k(kn, t, d);
            let verdict = if rn < ra * 0.99 { ameliore += 1; "mieux" }
                          else if rn > ra * 1.01 { degrade += 1; "PIRE" }
                          else { 0; "egal" };
            println!("  {t:>6.1} {d:>5.0} {ra:>13.3e} {rn:>13.3e} {verdict:>8}");
        }
    }
    println!();
    println!("  AMELIORES : {ameliore}   DEGRADES : {degrade}");
}
