//! Outil de recalcul : réévalue les cas publiés dans `docs/REFERENCE.md`.
//!
//! C''est l''outil qui MANQUAIT (constat C-03 de l''audit VVUQ 2, 12/11/2026) :
//! un cas publié comme « vérifié [C] » n''était **jamais exécuté**. Le document
//! publiait des chiffres issus de l''ancien `xi_m` avec le facteur `g`, que le
//! code refuse aujourd''hui.
//!
//! Lancer : `cargo run -p lem-physics --example recalcul_reference`

use lem_physics::stabilite::{self, CasHudson, CasVanDerMeer, ConventionHudson};

fn main() {
    println!("=== Hudson : Hs=2, KD=3,5, delta=1,65, cot_a=1,5, rho_r=2650 ===");
    let hudson = CasHudson {
        hs: 2.0,
        kd: 3.5,
        delta: 1.65,
        cot_alpha: 1.5,
        convention: ConventionHudson::Spm1977,
        rho_rocher: 2650.0,
    };
    match stabilite::hudson_masse50(&hudson) {
        Ok(w50) => {
            let m50 = w50 / lem_physics::G;
            let dn50 = (m50 / 2650.0).cbrt();
            println!("  W50  = {w50:.2} N");
            println!("  M50  = {m50:.2} kg");
            println!("  Dn50 = {dn50:.6} m");
        }
        Err(e) => println!("  REFUS : {e}"),
    }

    println!();
    println!("=== Van der Meer : Hs=3, Tm=8, N=3000, Sd=2, P=0,4, cot_a=2, delta=1,65 ===");
    let vdm = CasVanDerMeer {
        hs: 3.0,
        tm: 8.0,
        n: 3000.0,
        sd: 2.0,
        p: 0.4,
        cot_alpha: 2.0,
        delta: 1.65,
    };
    match stabilite::verifier_domaine_vdm(&vdm) {
        Ok(()) => println!("  domaine : OK"),
        Err(e) => println!("  domaine : REFUS -> {e}"),
    }
    match vdm.xi_m() {
        Ok(xi) => println!("  xi_m (Van der Meer, Tm)      = {xi:.6}"),
        Err(e) => println!("  xi_m : REFUS -> {e}"),
    }
    match lem_physics::eurotop::xi_m_minus_1_0(0.5, 3.0, 8.0) {
        Ok(xi) => println!("  xi_m-1,0 (EurOtop, Tm-1,0)   = {xi:.6}"),
        Err(e) => println!("  xi   : REFUS -> {e}"),
    }
    let l0 = lem_physics::G * 64.0 / std::f64::consts::TAU;
    println!("  L0(Tm) = {l0:.4} m");
    println!("  controle manuel tanA/sqrt(Hm0/L0) = {:.6}", 0.5 / (3.0 / l0).sqrt());

    println!();
    println!("  --- Hs admissible pour Dn50 = 1,00 m ---");
    match stabilite::hs_admissible_vdm(&vdm, 1.0) {
        Ok(r) => {
            println!("  branche   = {:?}", r.branche);
            println!("  Ns        = {:.6}", r.nombre_stabilite);
            println!("  Hs adm.   = {:.6} m", r.hs_m);
            println!("  xi_m      = {:.6}", r.xi_m);
        }
        Err(e) => println!("  REFUS -> {e}"),
    }
}
