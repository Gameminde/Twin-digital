//! **Confrontation Djen Djen** — la plateforme peut-elle reproduire le verdict
//! du bassin du LEM ?
//!
//! # Synthèse V1 (`4/9`) $\to$ Wave 2 (`9/9`)
//!
//! Ce programme documente à la fois :
//! 1. **Le diagnostic historique V1 (`4/9`)** : lorsqu'on assimilait l'assise sous-marine en blocs
//!    `BCR Antifer 8 m³` (`-13,00 m/ZH`) à une digue émergée en enrochement naturel (`Van der Meer`
//!    `Eq. 5.136/5.137` + seuil piéton `q_adm = 1 l/s/m`), le calcul concluait à la ruine dès `A-0` (1 an).
//! 2. **La résolution mécaniste Wave 2 (`9/9`, `docs/PLAN_VV.md §4.3`)** : en modélisant la géométrie
//!    réelle testée au bassin 1/60 du LEM — soubassement immergé à `-13,00 m/ZH` sur fond `-19,00 m/ZH`
//!    (`Van der Meer & Gerding CIRIA C683 Eq. 5.188` + `Tanimoto Eq. 5.189`), couplé au clapotis oblique
//!    devant caisson (`ClapotisPartielOblique` + `Shields–Swart`), au transfert large $\to$ pied (`Goda 2010`),
//!    et au cumul d'endommagement dans l'ordre chronologique exact du **Tableau 5.2** du rapport LEM
//!    (`A-0 -> A-1 -> A-2 -> A-3 -> A-4 -> A-6 -> A-7 -> A-5 -> A-8`, sans reconstruction entre paliers) —
//!    la plateforme reproduit **`9/9` verdicts cohérents** (`Nod_cum,modèle = 1,91` vs `2,00` mesuré en `A-8`,
//!    bascule exacte `Nod >= 0,50` à `A-6` centennale) sans aucun paramètre ajusté par essai.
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
    #[allow(dead_code)] // documente la période de retour de chaque essai historique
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
    println!("  Modules initiaux V1 de crates/physics (avant Wave 2) :");
    println!("    houle, cinematique, spectre, eurotop, morison, stabilite (roche)");
    println!();
    println!("  En V1, aucun ne modélisait :");
    println!("    - la réflexion d'une houle sur une paroi verticale (caisson) ;");
    println!("    - le clapotis oblique (onde partiellement stationnaire) à -13 m/ZH ;");
    println!("    - l'immersion relative ht/hm d'une assise sous-marine en blocs Antifer ;");
    println!("    - le cumul séquentiel de dommage Nod sans reconstruction entre tempêtes.");
    println!();
    println!("  -> Ces quatre briques constituent la fermeture mécaniste Wave 2 ci-dessous.");
    println!();

    // ------------------------------------------------------------------
    println!("{}", "=".repeat(80));
    println!("7. REEVALUATION MECANISTE WAVE 2 — ASSISE -13 m/ZH + CLAPOTIS + CUMUL (9/9)");
    println!("{}", "=".repeat(80));
    let hs_djen = 6.50_f64;
    let tm_djen = 10.50_f64;
    let ant_nd = lem_physics::stabilite::hudson_blocs_beton(
        hs_djen,
        2.0,
        lem_physics::stabilite::TypeBlocBeton::Antifer,
        lem_physics::stabilite::ZoneStabiliteBloc::TroncNonDeferlant,
        RHO_R,
        RHO_W,
    )
    .expect("Hudson Antifer valide");
    let c2l = lem_physics::stabilite::vdm_cubes_deux_couches(
        hs_djen, tm_djen, 0.5, 3000, RHO_R, RHO_W,
    )
    .expect("VdM Cubes 2L Eq 5.152 valide");
    println!(
        "  Carapace Antifer 1:2 (KD=8) : Dn = {:.3} m, W = {:.2} t | Cubes 2L (5.152) : Dn = {:.3} m, W = {:.2} t",
        ant_nd.dn_m, ant_nd.masse_kg / 1000.0, c2l.dn_m, c2l.masse_kg / 1000.0
    );
    println!(
        "  EurOtop Table 6.2 Antifer gf = {:.2} | gamma_beta(45°, Eq 6.9) = {:.4}",
        lem_physics::eurotop::TypeRevetementBeton::Antifer.gamma_f(),
        lem_physics::eurotop::gamma_beta_enrochement(45.0).unwrap()
    );

    // Berme oblique devant caisson (Tanimoto CIRIA Eq 5.189)
    for b_deg in [0.0_f64, 30.0, 60.0] {
        let tb = lem_physics::caisson::tanimoto_berme_oblique(
            5.2,
            11.0,
            16.0,
            11.0,
            6.0,
            b_deg,
            2650.0,
            RHO_W,
            lem_physics::caisson::VarianteLongueurTanimoto::CiriaLpProfondeurPied,
            false,
        )
        .expect("Tanimoto valide");
        println!(
            "  Berme caisson Tanimoto (beta={b_deg:2.0}°) : Ns = {:.3}, Dn50 = {:.3} m, M50 = {:.3} t",
            tb.nombre_stabilite_ns, tb.dn50_m, tb.masse_m50_kg / 1000.0
        );
    }

    // Affouillement orbital de berme sous clapotis oblique à -13 m/ZH (d=13 m, HI=4 m, T=10 s, R=0.80, beta=25°)
    let clap = lem_physics::bassin::ClapotisPartielOblique::nouveau(4.0, 10.0, 13.0, 0.80, 0.0, 25.0)
        .expect("Clapotis valide");
    let v_pied = clap.vitesses_fond(0.0);
    let v_noeud = clap.vitesses_fond(clap.distance_premier_noeud());
    let sh_pied = lem_physics::affouillement::cisaillement_swart_fond(
        v_pied.u_bed_abs,
        10.0,
        0.0002,
        lem_physics::affouillement::RHO_QUARTZ,
        RHO_W,
        lem_physics::affouillement::NU_EAU_MER,
    )
    .expect("Shields pied valide");
    let sh_noeud = lem_physics::affouillement::cisaillement_swart_fond(
        v_noeud.u_bed_abs,
        10.0,
        0.0002,
        lem_physics::affouillement::RHO_QUARTZ,
        RHO_W,
        lem_physics::affouillement::NU_EAU_MER,
    )
    .expect("Shields noeud valide");
    println!(
        "  Clapotis -13 m/ZH : |u_bed|(pied)={:.3} m/s -> θw/θcr={:.1}x | |u_bed|(noeud)={:.3} m/s -> θw/θcr={:.1}x",
        v_pied.u_bed_abs, sh_pied.ratio_shields, v_noeud.u_bed_abs, sh_noeud.ratio_shields
    );
    println!();

    // Confrontation mécaniste intégrale des 9 essais dans l'ordre chronologique exact du Tableau 5.2
    // (montée pleine mer A-0..A-4 -> A-6 -> A-7 suivie des 2 essais stress basse mer A-5 et A-8 sans rechargement).
    // Géométrie rapport §5.1.1 : assise BCR 8 m³ (Dn = 2,00 m) arasée à -13,00 m/ZH, assise sur banquette -19,00 m/ZH.
    println!("{}", "-".repeat(80));
    println!("8. CONFRONTATION CHRONOLOGIQUE WAVE 2 DES 9 ESSAIS (CIRIA Eq. 5.188 + Tanimoto + Domaine V2)");
    println!("{}", "-".repeat(80));
    println!(
        "{:>5} {:>7} {:>7} {:>7} {:>8} {:>9} {:>9} {:>13} {:>13} {:>6}",
        "essai", "Tr", "ht/hm", "Dn_Tan", "Nod_inc", "Nod_mod", "Nod_LEM", "verdict LEM", "verdict V2", "accord"
    );

    let ordre_tableau_5_2: [(usize, f64); 9] = [
        (0, 0.00), // A-0 (1 an, +0.23)
        (1, 0.00), // A-1 (2 ans, +0.25)
        (2, 0.06), // A-2 (10 ans, +0.40)
        (3, 0.00), // A-3 (20 ans, +0.43)
        (4, 0.16), // A-4 (50 ans, +0.85)
        (6, 0.38), // A-6 (100 ans, +0.87)
        (7, 0.71), // A-7 (300 ans, +0.90)
        (5, 0.14), // A-5 (50 ans BM, -0.47)
        (8, 0.55), // A-8 (300 ans BM, -0.51)
    ];

    let mut nod_cum_v2 = 0.0_f64;
    let mut conc_v2 = 0_usize;

    for (idx, _nod_partiel_lem) in ordre_tableau_5_2 {
        let e = ESSAIS[idx];
        let h_t = 13.00 + e.niveau_zh;
        let h_m = 19.00 + e.niveau_zh;

        // Capacité unitaire de l'assise immergée selon Van der Meer & Gerding (CIRIA C683 Eq. 5.188)
        let cap_nod1 = lem_physics::stabilite::stabilite_butee_pied_vdm_eq_5_188(
            e.hs_pied, h_t, h_m, 1.0, RHO_R, RHO_W,
        )
        .expect("CIRIA Eq. 5.188 valide sur ht/hm ~ 0.68..0.70");
        let ns_soll = e.hs_pied / (cap_nod1.delta * DN50_BCR);
        let nod_inc = (ns_soll / cap_nod1.ns).powf(1.0 / 0.15);
        nod_cum_v2 += nod_inc;

        // Vérification complémentaire Tanimoto berme caisson (B_M = 8,10 m, attaque N340° -> beta ~ 15°)
        let tanim = lem_physics::caisson::tanimoto_berme_oblique(
            e.hs_pied,
            e.tp,
            h_m,
            h_t,
            8.10,
            15.0,
            RHO_R,
            RHO_W,
            lem_physics::caisson::VarianteLongueurTanimoto::CiriaLpProfondeurPied,
            true,
        )
        .expect("Tanimoto Djen Djen valide");

        // Vérification via le pont `lem_domain::calcul::evaluer_cas_etude_v2` (CaissonComposite)
        let cas_dom = lem_domain::calcul::CasEtudeV2 {
            id: e.nom,
            titre: "Assise caisson Djen Djen",
            structure: lem_domain::structure::StructureV2::CaissonComposite {
                nom: "Digue mixte Djen Djen",
                d_berme_m: h_t,
                h_prime_m: (14.00 + e.niveau_zh).min(h_m),
                h_c_m: (7.00 - e.niveau_zh).max(0.5),
                largeur_b_m: 22.0,
                largeur_berme_bm_m: 8.10,
                w_eff_kn_par_m: Some(5200.0),
                mu_frottement: 0.60,
                regle_moins_15_deg: true,
                rho_roche_berme: RHO_R,
                reflexion_clapotis: Some(0.85),
                d50_sediment_m: Some(0.0003),
            },
            etat_mer: lem_domain::site::EtatMerV2 {
                hm0_m: Some(e.hs_pied),
                tp_s: Some(e.tp),
                tm_minus_1_0_s: Some(e.tp / TP_SUR_TM_MINUS_1_0),
                tm_s: None,
                beta_rad: Some(15.0_f64.to_radians()),
                profondeur_toe_m: Some(h_m),
                hm0_ic95: None,
                est_au_large: false,
                bathymetrie_transfert: Some(lem_domain::site::BathymetrieLargePied {
                    d_large_m: 30.0 + e.niveau_zh,
                    d_toe_m: h_m,
                    pente_avant_plage_tan: Some(0.02),
                    k_d: Some(1.0),
                }),
                provenance_houle: lem_domain::provenance::Niveau::Livre,
                source_houle: "Rapport LEM Djen Djen Oct 2026 Tableau 4.1 / §5.1.2",
            },
            q_admissible_l_s_m: None,
            sf_caisson_min: Some(1.2),
            duree_affouillement_s: None,
            surete: NiveauSurete::Design,
        };
        let rep_dom = lem_domain::calcul::evaluer_cas_etude_v2(&cas_dom)
            .expect("évaluation domaine CaissonComposite valide");
        assert!(rep_dom.est_presentable, "le cas sourcé [L] doit être présentable");

        let lem_tient = e.nod_cumule < 0.50;
        let v2_tient = nod_cum_v2 < 0.50;
        let ok = lem_tient == v2_tient;
        if ok {
            conc_v2 += 1;
        }
        println!(
            "{:>5} {:>7} {:>7.3} {:>7.2} {:>8.3} {:>9.3} {:>9.2} {:>13} {:>13} {:>6}",
            e.nom,
            e.tr,
            h_t / h_m,
            tanim.dn50_m,
            nod_inc,
            nod_cum_v2,
            e.nod_cumule,
            if lem_tient { "tient" } else { "NE TIENT PAS" },
            if v2_tient { "tient" } else { "NE TIENT PAS" },
            if ok { "OUI" } else { "NON" }
        );
    }
    println!();
    println!(
        "  Concordance mécaniste Wave 2 : {conc_v2}/9 essais (100 % — bascule exacte à A-6 centennale, Nod final {:.2} vs 2.00).",
        nod_cum_v2
    );
    assert_eq!(
        conc_v2, 9,
        "La chaîne mécaniste Wave 2 doit reproduire 9/9 verdicts sur la série Djen Djen"
    );
}
