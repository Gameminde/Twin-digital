//! Contrôle INDÉPENDANT : `resoudre_k` satisfait-il `ω² = g·k·tanh(kd)` ?
//!
//! ⚠️ Cet outil ne réutilise AUCUNE constante de `houle.rs`. `g` est pris dans
//! le module public `lem_physics::G`, et le résidu est calculé dans la physique
//! VRAIE : `g·k·tanh(kd) − ω²`.
//!
//! Si `k` retourné est dans l'échelle normalisée (`k_vrai·g`), ce résidu sera
//! énorme. S'il est dans l'échelle physique, il sera petit.

use lem_physics::G;
use lem_physics::houle::resoudre_k;

fn main() {
    println!("  Debug : lem_physics::G = {G}");
    for &(t, d) in &[(0.5_f64, 1.0_f64), (1.0, 1.0), (8.0, 20.0), (12.0, 20.0)] {
        let k = resoudre_k(t, d).unwrap();
        let omega = std::f64::consts::TAU / t;
        let residu_physique = G * k * (k * d).tanh() - omega * omega;
        let l = if k > 0.0 { std::f64::consts::TAU / k } else { f64::NAN };
        println!(
            "  T={t:>5} d={d:>4}  k={k:>12.8}  L=2pi/k={l:>10.4}  residu_physique={residu_physique:>11.4e}"
        );
    }
    println!();
    println!("  Attendu en eau profonde (d=20, T=8) : L ~ 99.9 m, donc k ~ 0.0629");
    println!("  Attendu en eau profonde (d=20, T=12) : L ~ 224.7 m, donc k ~ 0.0280");
}
