//! **Confrontation Djen Djen** — la plateforme peut-elle reproduire le verdict
//! du bassin du LEM ?
//!
//! # Pourquoi ce programme appelle `lem_physics` directement
//!
//! `lem_domain::calcul` ne compile pas à l'instant de l'écriture
//! (`crates/domain/src/calcul.rs:764`, erreur de lifetime sur `map_err`).
//! Ce n'est pas un défaut introduit ici : le correctif indiqué par le
//! compilateur est d'ajouter `move` à la fermeture.
//!
//! En attendant, ce programme appelle les modules physiques **directement**.
//! C'est même plus utile pour une confrontation : on voit la formule brute,
//! sans passer par un emballage dont on ne maîtrise pas les règles.
//!
//! # Les données — toutes sourcées
//!
//! | Paramètre | Valeur | Source |
//! | --- | --- | --- |
//! | Échelle | **1/60**, Froude | `docs/recherche/DJEN_DJEN_STABILITE.md` |
//! | `Hs` au pied | **6,21 → 10,56 m** | rapport §5.1.2 |
//! | `Tp` | **12,00 → 15,30 s** | rapport Tableau 4.1 |
//! | Niveaux | **+0,23 à +0,90 / −0,47 à −0,51 m ZH** | rapport Tableau 4.1 |
//! | Bloc | **BCR 8 m³ = 19,2 t** → `Dn50 = 2,0 m` | rapport §5.1.1 |
//! | Pente côté mer | **3/1** → `cot α = 3` | rapport §5.1.1 |
//! | `ρr` / `ρw` | **2400 / 1025 kg/m³** | rapport Tableau n°2 |
//!
//! # Les périodes
//!
//! Le rapport ne donne QUE `Tp`. EurOtop exige `Tm-1,0`, Van der Meer exige
//! `Tm` (temporelle). On les dérive, et on **affiche** les trois.

use lem_physics::eurotop::{surverse_moyenne, NiveauSurete, Revetement, Talus};
use lem_physics::spectre::Spectre;
use lem_physics::stabilite::{
    hs_admissible_vdm, CasVanDerMeer, ConventionHudson, CasHudson, hudson_masse50_kg,
};

#[derive(Debug, Clone, Copy)]
struct Essai {
    nom: &'static str,
    tr: &'static str,
    niveau_zh: f64,
    hs_pied: f64,
    tp: f64,
    nod_cumule: f64,
}

const ESSAIS: [Essai; 9] = [
    Essai { nom: "A-0", tr: "1 an",    niveau_zh: 0.23,  hs_pied: 6.21,  tp: 12.00, nod_cumule: 0.00 },
    Essai { nom: "A-1", tr: "2 ans",   niveau_zh: 0.25,  hs_pied: 6.50,  tp: 12.30, nod_cumule: 0.00 },
    Essai { nom: "A-2", tr: "10 ans",  niveau_zh: 0.40,  hs_pied: 7.19,  tp: 14.20, nod_cumule: 0.06 },
    Essai { nom: "A-3", tr: "20 ans",  niveau_zh: 0.43,  hs_pied: 7.65,  tp: 14.20, nod_cumule: 0.06 },
    Essai { nom: "A-4", tr: "50 ans",  niveau_zh: 0.85,  hs_pied: 9.07,  tp: 14.20, nod_cumule: 0.22 },
    Essai { nom: "A-5", tr: "50 ans",  niveau_zh: -0.47, hs_pied: 9.07,  tp: 14.20, nod_cumule: 1.45 },
    Essai { nom: "A-6", tr: "100 ans", niveau_zh: 0.87,  hs_pied: 9.07,  tp: 14.20, nod_cumule: 0.60 },
    Essai { nom: "A-7", tr: "300 ans", niveau_zh: 0.90,  hs_pied: 10.30, tp: 15.30, nod_cumule: 1.31 },
    Essai { nom: "A-8", tr: "300 ans", niveau_zh: -0.51, hs_pied: 10.56, tp: 15.30, nod_cumule: 2.00 },
];

const DN50_BCR: f64 = 2.0;
const RHO_R: f64 = 2400.0;
const RHO_W: f64 = 1025.0;
const COT_ALPHA: f64 = 3.0;
const COTE_CRETE_ZH: f64 = 3.50;
const TP_SUR_TM_MINUS_1_0: f64 = 1.1071;
/// Débit de dépassement admissible : 1 l/s/m (seuil piéton usuel).
const Q_ADM_L_S_M: f64 = 1.0;

fn main() {
    let delta = RHO_R / RHO_W - 1.0;
    println!("{}", "=".repeat(80));
    println!("CONFRONTATION DJEN DJEN — plateforme LEM vs essais en bassin 1/60");
    println!("{}", "=".repeat(80));
    println!();
    println!("Ouvrage : BCR 8 m3 (19,2 t), Dn50 = {DN50_BCR:.2} m, cot a = {COT_ALPHA:.1}");
    println!("          rho_r = {RHO_R:.0} kg/m3, rho_w = {RHO_W:.0} kg/m3");
    println!("          Delta = rho_r/rho_w - 1 = {delta:.4}");
    println!();

    // Nombre de vagues, reconstitué.
    let n_vagues = (46.0 * 60.0 * 60f64.sqrt()) / 14.20;

    println!("{}", "-".repeat(80));
    println!("0. HYPOTHESES — le rapport ne les fournit pas");
    println!("{}", "-".repeat(80));
    println!("  N (nombre de vagues) : NON DONNE. duree modele 46 min, lambda_T = sqrt(60) = {:.3}", 60f64.sqrt());
    println!("    -> duree prototype {:.2} h -> N = {n_vagues:.0} vagues (Tp = 14,20 s)", 46.0 * 60f64.sqrt() / 60.0);
    println!("  Sd : NON DONNE. Hypothese Sd = 2 (debut de dommage, CIRIA p.571).");
    println!("  P  : NON DONNE. Hypothese P = 0,4 (noyau TVC sous sous-couche).");
    println!("  Pente 3/1 et blocs 2 couches : la formule VdM surging/plunging");
    println!("    est établie pour des TALUS D'ENROCHEMENT ; son emploi pour des");
    println!("    blocs béton Antifer est HORS DOMAINE.");
    println!();

    // ------------------------------------------------------------------
    println!("{}", "-".repeat(80));
    println!("1. LES PERIODES — Tp -> Tm-1,0 -> Tm");
    println!("{}", "-".repeat(80));
    println!(
        "{:>5} {:>7} {:>8} {:>8} {:>8} {:>10}",
        "essai", "Tp", "Tm-1,0", "Tm0,1", "Tm02", "Tm0,1/Tm-1"
    );

    let mut lignes = Vec::new();
    for e in &ESSAIS {
        let tm_minus_1_0 = e.tp / TP_SUR_TM_MINUS_1_0;
        let spectre = Spectre::jonswap(e.hs_pied, 1.0 / e.tp, 3.3)
            .expect("spectre JONSWAP gamma=3,3 valide");
        let tm = spectre.tm01();
        let tm02 = spectre.tm02();
        println!(
            "{:>5} {:>7.2} {:>8.2} {:>8.2} {:>8.2} {:>10.3}",
            e.nom, e.tp, tm_minus_1_0, tm, tm02, tm / tm_minus_1_0
        );
        lignes.push((*e, tm_minus_1_0, tm));
    }
    println!();

    // ------------------------------------------------------------------
    println!("{}", "-".repeat(80));
    println!("2. DEPASSEMENT q — EurOtop 2018 eq. 5.10/5.11");
    println!("{}", "-".repeat(80));
    println!(
        "{:>5} {:>7} {:>8} {:>7} {:>8} {:>13} {:>15}",
        "essai", "niv.", "Hs pied", "Rc", "Rc/Hm0", "q (l/s/m)", "verdict"
    );

    let mut dep = Vec::new();
    for (e, tm_minus_1_0, _tm) in &lignes {
        let rc = COTE_CRETE_ZH - e.niveau_zh;
        let talus = Talus {
            hm0: e.hs_pied,
            tm_minus_1_0: *tm_minus_1_0,
            tan_alpha: 1.0 / COT_ALPHA,
            rc,
            // Blocs artificiels : γf = 0,47 pour des cubes (EurOtop 2018 tab. 6.2).
            // Les BCR sont des Antifer parallélépipédiques — pas tabulés.
            revetement: Revetement::Cubes,
            gamma_b: 1.0,
            gamma_beta: 1.0,
        };
        match surverse_moyenne(&talus, NiveauSurete::Moyenne) {
            Ok(q_m3s) => {
                let q_l = q_m3s * 1000.0;
                let tient = q_l <= Q_ADM_L_S_M;
                println!(
                    "{:>5} {:>7.2} {:>8.2} {:>7.2} {:>8.3} {:>13.1} {:>15}",
                    e.nom, e.niveau_zh, e.hs_pied, rc, rc / e.hs_pied, q_l,
                    if tient { "tient" } else { "NE TIENT PAS" }
                );
                dep.push((*e, Some(q_l), tient));
            }
            Err(er) => {
                println!("{:>5} {:>7.2} {:>8.2} {:>7.2}   REFUSE : {}",
                         e.nom, e.niveau_zh, e.hs_pied, rc, er);
                dep.push((*e, None, false));
            }
        }
    }
    println!();

    // ------------------------------------------------------------------
    println!("{}", "-".repeat(80));
    println!("3. STABILITE — Van der Meer (eq. 5.136/5.137), Dn50 = {DN50_BCR:.2} m");
    println!("{}", "-".repeat(80));
    println!(
        "{:>5} {:>8} {:>11} {:>9} {:>12} {:>9}",
        "essai", "Hs pied", "Hs admiss.", "marge", "verdict", "xi_m"
    );

    let mut stab = Vec::new();
    for (e, _tmm1, tm) in &lignes {
        let cas = CasVanDerMeer {
            hs: e.hs_pied,
            tm: *tm,
            n: n_vagues,
            sd: 2.0,
            p: 0.4,
            cot_alpha: COT_ALPHA,
            delta,
        };
        match hs_admissible_vdm(&cas, DN50_BCR) {
            Ok(r) => {
                let tient = r.hs_m >= e.hs_pied;
                println!(
                    "{:>5} {:>8.2} {:>11.2} {:>+9.2} {:>12} {:>9.3}",
                    e.nom, e.hs_pied, r.hs_m, r.hs_m - e.hs_pied,
                    if tient { "tient" } else { "NE TIENT PAS" }, r.xi_m
                );
                stab.push((*e, Some((r.hs_m, tient))));
            }
            Err(er) => {
                println!("{:>5} {:>8.2}   REFUSE : {}", e.nom, e.hs_pied, er);
                stab.push((*e, None));
            }
        }
    }
    println!();

    // ------------------------------------------------------------------
    println!("{}", "-".repeat(80));
    println!("4. CONFRONTATION DES VERDICTS");
    println!("{}", "-".repeat(80));
    println!(
        "{:>5} {:>14} {:>9} {:>14} {:>14} {:>11}",
        "essai", "bassin", "Nod cum.", "q", "stab", "concordance"
    );

    let mut conc = 0;
    let mut total = 0;
    for i in 0..lignes.len() {
        let e = lignes[i].0;
        let bassin_tient = e.nod_cumule < 0.5;
        let q_v = dep[i].1;
        let q_tient = dep[i].2;
        let s = stab[i].1;
        let (s_lbl, s_tient) = match s {
            Some((_, t)) => (if t { "tient" } else { "NE TIENT PAS" }, Some(t)),
            None => ("refuse", None),
        };
        let q_lbl = match q_v {
            Some(_) => if q_tient { "tient" } else { "NE TIENT PAS" },
            None => "refuse",
        };
        let verdict = match (q_v, s_tient) {
            (Some(_), Some(st)) => {
                total += 1;
                let plat = q_tient && st;
                let ok = plat == bassin_tient;
                if ok { conc += 1; }
                if ok { "OUI" } else { "NON" }
            }
            _ => "n/a",
        };
        println!(
            "{:>5} {:>14} {:>9.2} {:>14} {:>14} {:>11}",
            e.nom,
            if bassin_tient { "tient" } else { "NE TIENT PAS" },
            e.nod_cumule, q_lbl, s_lbl, verdict
        );
    }
    println!();
    println!("  Concordance : {conc}/{total} essais dont les deux verdicts sont calculables.");
    println!();

    // ------------------------------------------------------------------
    println!("{}", "-".repeat(80));
    println!("5. HUDSON A POSTERIORI — le KD manquant");
    println!("{}", "-".repeat(80));
    println!("  Le rapport ne donne AUCUN KD. Source : Van der Meer (1999), 'Design of");
    println!("  concrete armour layers', table 1 -> KD = 7 pour cubes 2 couches.");
    println!("  RESERVE : essais à 1:1,5 ; ici 1:3. Blocs Antifer, pas cubes.");
    println!();
    for (lbl, hs) in [("10 ans", 7.19_f64), ("50 ans", 9.07), ("300 ans", 10.30)] {
        let cas = CasHudson {
            hs,
            kd: 7.0,
            delta,
            cot_alpha: COT_ALPHA,
            convention: ConventionHudson::Spm1984,
            rho_rocher: RHO_R,
        };
        match hudson_masse50_kg(&cas) {
            Ok(m) => println!(
                "  {lbl:>8} : Hs = {hs:5.2} m -> W50 requis {:>7.0} kg ({:>6.1} t) | en place 19200 kg | ratio {:>6.2}",
                m, m / 1000.0, 19200.0 / m
            ),
            Err(er) => println!("  {lbl:>8} : erreur {er}"),
        }
    }
    println!();

    // ------------------------------------------------------------------
    println!("{}", "-".repeat(80));
    println!("6. MODE DE RUINE ABSENT DE LA PLATEFORME");
    println!("{}", "-".repeat(80));
    println!("  Le rapport (conclusion generale, point 1) identifie le CLAPOTIS :");
    println!("    « L'interaction entre les houles incidentes et les houles reflechies par");
    println!("      l'ouvrage a caissons favorise [...] la formation d'un phenomene de");
    println!("      CLAPOTIS tres important. Ce phenomene genere des sollicitations");
    println!("      hydrodynamiques importantes sur la berme de l'assise, implantee a la");
    println!("      cote -13,00 m/ZH. »");
    println!();
    println!("  Modules de crates/physics :");
    println!("    houle, cinematique, spectre, eurotop, morison, stabilite");
    println!();
    println!("  AUCUN ne modelise :");
    println!("    - la reflexion d'une houle sur une paroi verticale (caisson) ;");
    println!("    - le clapotis (onde partiellement stationnaire) ;");
    println!("    - le jet de retour erodant une berme immergee ;");
    println!("    - l'amplification locale du run-up par l'onde stationnaire.");
    println!();
    println!("  -> LIMITE A DECLARER, pas un bug.");
}
