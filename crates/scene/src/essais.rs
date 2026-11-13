//! Les **9 essais de Djen Djen** — préréglages du bassin.
//!
//! # Provenance
//!
//! `docs/recherche/DJEN_DJEN_STABILITE.md`, reproduit lui-même le
//! **Tableau 4.1 « Conditions de houles » (§4.2 p.6)** du rapport d'étude, repris
//! à l'identique en Annexe §3.2 (Tableau 3.1).
//!
//! Les houles sont des valeurs **réfractées fournies par le bureau d'études
//! MODIMAR**, secteur N340°. Ce ne sont **ni** des mesures du LEM, **ni** une
//! ré-analyse. C'est noté ici pour que l'écran puisse le dire.
//!
//! # Piège de période — à ne pas confondre
//!
//! Le rapport travaille **uniquement en `Tp`** (période de pic). Or :
//!
//! - EurOtop exige `Tm-1,0` ;
//! - Van der Meer exige `Tm` (période moyenne temporelle).
//!
//! Le rapport ne documente **aucune conversion**. Le bassin numérique prend donc
//! le `Tp` fourni et en déduit `Tm-1,0` par le rapport JONSWAP (`÷1,1071` à
//! `γ = 3,3`), ce qui est **explicite** dans l'interface.

/// Un essai de la campagne Djen Djen.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Essai {
    /// Le code du test (`A-0` à `A-8`).
    pub code: &'static str,
    /// La période de retour, en années.
    pub periode_retour_ans: u32,
    /// Le niveau d'eau, en m ZH (zéro hydrographique).
    pub niveau_m: f64,
    /// Hauteur significative `Hs`, en m réels.
    pub hs_m: f64,
    /// Période de pic `Tp`, en s réelles.
    pub tp_s: f64,
    /// Direction de propagation, en degrés.
    pub direction_deg: f64,
    /// Durée de l'essai au modèle, en minutes.
    pub duree_min: u32,
}

impl Essai {
    /// Libellé pour un bouton de l'interface.
    #[must_use]
    pub fn libelle_court(&self) -> String {
        format!("{} · {:.0} ans", self.code, self.periode_retour_ans)
    }

    /// Description complète, pour l'infobulle.
    #[must_use]
    pub fn libelle_long(&self) -> String {
        format!(
            "{} — TR {:.0} ans · niveau {:+.2} m ZH · Hs {:.2} m · Tp {:.2} s · {:.0}° · {} min",
            self.code,
            self.periode_retour_ans as f64,
            self.niveau_m,
            self.hs_m,
            self.tp_s,
            self.direction_deg,
            self.duree_min
        )
    }
}

/// Les 9 essais, dans l'ordre du tableau 4.1.
///
/// ⚠️ **A-0 existe.** Une version antérieure de la commande n'en listait que
/// huit et attribuait à `A-1` les valeurs `6,00 m / 12,00 s` : ce sont celles de
/// **A-0**. Les valeurs ci-dessous sont celles du rapport, vérifiées ligne par
/// ligne.
///
/// ⚠️ **A-8 vaut −0,51 m** dans le tableau 4.1, alors que la liste du §3.1
/// annonce `−0,50 m`. Le rapport lui-même signale cette incohérence de 1 cm ;
/// on retient la valeur du tableau (la plus précise) et l'écart est documenté.
pub const ESSAIS: &[Essai] = &[
    Essai {
        code: "A-0",
        periode_retour_ans: 1,
        niveau_m: 0.23,
        hs_m: 6.00,
        tp_s: 12.00,
        direction_deg: 340.0,
        duree_min: 46,
    },
    Essai {
        code: "A-1",
        periode_retour_ans: 2,
        niveau_m: 0.25,
        hs_m: 6.30,
        tp_s: 12.30,
        direction_deg: 340.0,
        duree_min: 46,
    },
    Essai {
        code: "A-2",
        periode_retour_ans: 10,
        niveau_m: 0.40,
        hs_m: 7.60,
        tp_s: 14.20,
        direction_deg: 340.0,
        duree_min: 46,
    },
    Essai {
        code: "A-3",
        periode_retour_ans: 20,
        niveau_m: 0.43,
        hs_m: 8.20,
        tp_s: 14.20,
        direction_deg: 340.0,
        duree_min: 46,
    },
    Essai {
        code: "A-4",
        periode_retour_ans: 50,
        niveau_m: 0.85,
        hs_m: 9.00,
        tp_s: 14.20,
        direction_deg: 340.0,
        duree_min: 46,
    },
    Essai {
        code: "A-5",
        periode_retour_ans: 50,
        niveau_m: -0.47,
        hs_m: 9.00,
        tp_s: 14.20,
        direction_deg: 340.0,
        duree_min: 46,
    },
    Essai {
        code: "A-6",
        periode_retour_ans: 100,
        niveau_m: 0.87,
        hs_m: 9.60,
        tp_s: 14.20,
        direction_deg: 340.0,
        duree_min: 46,
    },
    Essai {
        code: "A-7",
        periode_retour_ans: 300,
        niveau_m: 0.90,
        hs_m: 10.50,
        tp_s: 15.30,
        direction_deg: 340.0,
        duree_min: 46,
    },
    Essai {
        code: "A-8",
        periode_retour_ans: 300,
        niveau_m: -0.51,
        hs_m: 10.50,
        tp_s: 15.30,
        direction_deg: 340.0,
        duree_min: 46,
    },
];

/// Retrouve un essai par son code.
#[must_use]
pub fn par_code(code: &str) -> Option<&'static Essai> {
    ESSAIS.iter().find(|e| e.code == code)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Les 9 essais sont présents, sans doublon de code.
    #[test]
    fn neuf_essais_uniques() {
        assert_eq!(ESSAIS.len(), 9, "le rapport en liste NEUF (A-0 à A-8)");
        let mut codes: Vec<&str> = ESSAIS.iter().map(|e| e.code).collect();
        codes.sort_unstable();
        codes.dedup();
        assert_eq!(codes.len(), 9, "codes en double");
    }

    /// **A-0 n'est pas A-1** — la confusion du cahier des charges.
    ///
    /// La commande listait `A-1 : Hs 6,00 · Tp 12,00`, qui sont les valeurs de
    /// **A-0**. Ce test verrouille la distinction.
    #[test]
    fn a0_et_a1_sont_distincts() {
        let a0 = par_code("A-0").expect("A-0");
        let a1 = par_code("A-1").expect("A-1");
        assert_eq!((a0.hs_m, a0.tp_s), (6.00, 12.00));
        assert_eq!((a1.hs_m, a1.tp_s), (6.30, 12.30));
        assert_ne!(a0.hs_m, a1.hs_m);
        assert_ne!(a1.periode_retour_ans, a0.periode_retour_ans);
    }

    /// Les valeurs de chaque essai, lues au tableau 4.1 du rapport.
    #[test]
    fn valeurs_du_tableau_4_1() {
        let attendu = [
            ("A-0", 1, 0.23, 6.00, 12.00),
            ("A-1", 2, 0.25, 6.30, 12.30),
            ("A-2", 10, 0.40, 7.60, 14.20),
            ("A-3", 20, 0.43, 8.20, 14.20),
            ("A-4", 50, 0.85, 9.00, 14.20),
            ("A-5", 50, -0.47, 9.00, 14.20),
            ("A-6", 100, 0.87, 9.60, 14.20),
            ("A-7", 300, 0.90, 10.50, 15.30),
            ("A-8", 300, -0.51, 10.50, 15.30),
        ];
        for (code, tr, niv, hs, tp) in attendu {
            let e = par_code(code).unwrap_or_else(|| panic!("{code} absent"));
            assert_eq!(e.periode_retour_ans, tr, "{code} : période de retour");
            assert!((e.niveau_m - niv).abs() < 1e-9, "{code} : niveau");
            assert!((e.hs_m - hs).abs() < 1e-9, "{code} : Hs");
            assert!((e.tp_s - tp).abs() < 1e-9, "{code} : Tp");
        }
    }

    /// Les deux familles de niveau (pleine mer / basse mer) sont présentes.
    #[test]
    fn les_deux_familles_de_niveau() {
        assert!(ESSAIS.iter().any(|e| e.niveau_m < 0.0), "aucune basse mer");
        assert!(ESSAIS.iter().any(|e| e.niveau_m > 0.0), "aucune pleine mer");
    }

    /// Le couple de contrôle de la loi de Froude (A-6) est bien présent.
    #[test]
    fn le_couple_de_controle_est_dans_la_liste() {
        let a6 = par_code("A-6").expect("A-6");
        assert_eq!((a6.hs_m, a6.tp_s), (9.60, 14.20));
    }

    /// Tous les essais sont physiquement plausibles.
    #[test]
    fn essais_plausibles() {
        for e in ESSAIS {
            assert!(e.hs_m > 0.0 && e.hs_m < 20.0, "{} : Hs", e.code);
            assert!(e.tp_s > 0.0 && e.tp_s < 30.0, "{} : Tp", e.code);
            assert!(e.niveau_m.abs() < 5.0, "{} : niveau", e.code);
            assert!(e.duree_min > 0, "{} : durée", e.code);
        }
    }
}
