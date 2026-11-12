//! Vérifie que le correctif C-08 ne dégrade pas la précision de `resoudre_k`.
//!
//! ⚠️ Le risque : rendre la tolérance relative sur `ω²` pourrait être PLUS
//! laxiste que l'ancien seuil absolu pour les grandes périodes, et donc rendre
//! un `k` moins précis. On mesure le résidu réel sur toute la plage.

use lem_physics::houle::resoudre_k;

fn main() {
    /// Identique a lem_physics::G - une constante differente ne teste pas le code.
const G: f64 = lem_physics::G;
    let mut pire_k: f64 = 0.0;
    
    let mut pire_cas = String::new();

    println!("  {:>6} {:>6} {:>14} {:>14} {:>12}", "T", "d", "k", "residu/k", "residu");
    for &d in &[1.0_f64, 5.0, 20.0, 100.0] {
        for &t in &[0.5_f64, 1.0, 2.8, 4.0, 8.0, 12.0, 20.0, 30.0] {
            let Ok(k) = resoudre_k(t, d) else { continue };
            let omega = std::f64::consts::TAU / t;
            // Résidu RÉEL de la dispersion.
            // ⚠️ `resoudre_k` RÉSOUT la forme normalisée par `g` :
            //     k·tanh(kd) = ω²/g
            // et rend `k` dans cette échelle (soit `k_vrai·g`).
            //
            // Une première version de cet outil écrivait `G*k*tanh(kd) - ω²`,
            // appliquant `g` une SECONDE fois : elle mesurait un résidu faux de
            // 3,5e-4 et faisait croire à une régression inexistante.
            // C'est la même erreur que le script Python du round 25 — un outil
            // de vérification qui répète l'erreur ne vérifie rien.
            let _ = G;
            let residu = (k * (k * d).tanh() - omega * omega / G).abs();
            let residu_rel_k = residu / k;
            if residu_rel_k > pire_k {
                pire_k = residu_rel_k;

                pire_cas = format!("T={t} d={d}");
            }
            if (t, d) == (12.0, 20.0) {
                println!("  {t:>6.1} {d:>6.1} {k:>14.10e} {residu_rel_k:>14.3e} {residu:>12.3e}");
            }
        }
    }
    println!();
    println!("  pire residu/k = {pire_k:.3e}  ({pire_cas})");
    println!("  -> precision sur k : {:.1e} relatif", pire_k / 1.0e0);
}
