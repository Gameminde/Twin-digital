//! Mesure l''impact du garde-fou C-06 sur le domaine d''usage RÉEL.
//!
//! Question : brancher `verifier_domaine_gammaf` refuse-t-il des cas qu''un
//! ingénieur tape tous les jours ? Si oui, le garde-fou est trop large.

use lem_physics::eurotop;

fn main() {
    let mut dans = 0;
    let mut hors = 0;
    let mut exemples_hors = Vec::new();

    for &hm0 in &[0.5_f64, 1.0, 2.0, 3.0, 4.0, 6.0] {
        for &tm in &[4.0_f64, 6.0, 8.0, 10.0, 12.0] {
            for &cot in &[1.5_f64, 2.0, 3.0, 4.0, 6.0] {
                let tan_alpha = 1.0 / cot;
                if let Ok(xi) = eurotop::xi_m_minus_1_0(tan_alpha, hm0, tm) {
                    if (2.8..=4.5).contains(&xi) {
                        dans += 1;
                    } else {
                        hors += 1;
                        if exemples_hors.len() < 8 {
                            exemples_hors.push((hm0, tm, cot, xi));
                        }
                    }
                }
            }
        }
    }

    println!("Hors domaine : {hors} / {}", dans + hors);
    println!();
    println!("Exemples hors domaine (Hm0, Tm-1,0, cot a, xi) :");
    for (h, t, c, x) in exemples_hors {
        println!("  Hm0={h:.1}  T={t:.0}  cotA={c:.1}  ->  xi = {x:.3}");
    }
}
