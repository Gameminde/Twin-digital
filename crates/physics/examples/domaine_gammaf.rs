//! Preuve que C-06 est corrigé : le garde-fou `verifier_domaine_gammaf` REFUSE.
//!
//! ⚠️ Avant le 12/11/2026, `surverse_moyenne` et `run_up_2pct` calculaient une
//! valeur plausible pour un `ξ` hors de `[2,8 ; 4,5]` — plage où les `γf` de la
//! table 5.2 n'ont pas été mesurés. Le garde-fou existait, était testé, et
//! **n'était jamais appelé** (constat C-06 de l'audit VVUQ 2).
//!
//! Ce banc vérifie le comportement RÉEL, pas la présence de la fonction.

use lem_physics::eurotop::{self, NiveauSurete, Revetement, Talus};

fn main() {
    // Un talus enroché dont ξ sort de [2,8 ; 4,5] : pente très raide + houle courte
    // → ξ petit (~1). Et pente douce + houle longue → ξ grand (~6).
    let cas: [(&str, Talus); 3] = [
        (
            "ξ trop petit",
            Talus {
                hm0: 3.0,
                tm_minus_1_0: 4.0,
                tan_alpha: 1.0 / 1.5,
                rc: 2.0,
                revetement: Revetement::RochesDeuxCouchesPerm,
                gamma_b: 1.0,
                gamma_beta: 1.0,
            },
        ),
        (
            "ξ trop grand",
            Talus {
                hm0: 1.0,
                tm_minus_1_0: 12.0,
                tan_alpha: 1.0 / 5.0,
                rc: 2.0,
                revetement: Revetement::RochesDeuxCouchesPerm,
                gamma_b: 1.0,
                gamma_beta: 1.0,
            },
        ),
        (
            "ξ dans le domaine",
            Talus {
                hm0: 3.0,
                tm_minus_1_0: 8.0,
                tan_alpha: 1.0 / 3.0,
                rc: 2.0,
                revetement: Revetement::RochesDeuxCouchesPerm,
                gamma_b: 1.0,
                gamma_beta: 1.0,
            },
        ),
    ];

    for (nom, t) in cas {
        let xi = eurotop::xi_m_minus_1_0(t.tan_alpha, t.hm0, t.tm_minus_1_0);
        let q = eurotop::surverse_moyenne(&t, NiveauSurete::Moyenne);
        let ru = eurotop::run_up_2pct(&t, NiveauSurete::Moyenne);
        println!(
            "{nom:22} ξ = {:>8} · q = {:<8} · run-up = {}",
            xi.map(|v| format!("{v:.3}")).unwrap_or_else(|e| format!("ERR {e}")),
            q.as_ref().map(|v| format!("{v:.4e}")).unwrap_or_else(|e| format!("REFUS: {e}")),
            ru.as_ref().map(|v| format!("{v:.3}")).unwrap_or_else(|e| format!("REFUS: {e}")),
        );
    }
}
