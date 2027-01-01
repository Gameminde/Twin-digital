//! Analyse du symbole du noyau candidat. Aucun pas de simulation.
use lem_physics::dispersion_p01::{Discretisation, MODELE, PROVENANCE, preparer_mode_p01};
use std::error::Error;

fn main() -> Result<(), Box<dyn Error>> {
    let args = std::env::args().skip(1).collect::<Vec<_>>();
    let [periode, profondeur, direction, dx, dz, dt, trajet] = args.as_slice() else {
        return Err(
            "usage : phase_p01 periode_s profondeur_m direction_deg dx_m dz_m dt_s trajet_m".into(),
        );
    };
    let grille = Discretisation {
        profondeur_m: profondeur.parse()?,
        dx_m: dx.parse()?,
        dz_m: dz.parse()?,
        dt_s: dt.parse()?,
    };
    let periode: f64 = periode.parse()?;
    let direction: f64 = direction.parse()?;
    let trajet: f64 = trajet.parse()?;
    let p = preparer_mode_p01(grille, periode, direction, trajet)?;
    println!(
        "modele;provenance;periode_s;profondeur_m;direction_deg;dx_m;dz_m;dt_s;trajet_m;k_airy_rad_m;k_ms92_rad_m;k_espace_rad_m;k_complet_rad_m;ecart_modele_deg;ecart_espace_deg;ecart_temps_deg;ecart_total_deg"
    );
    println!(
        "{MODELE};{PROVENANCE};{periode};{};{direction};{};{};{};{trajet};{};{};{};{};{};{};{};{}",
        grille.profondeur_m,
        grille.dx_m,
        grille.dz_m,
        grille.dt_s,
        p.k_airy_rad_m,
        p.k_ms92_rad_m,
        p.k_espace_rad_m,
        p.k_complet_rad_m,
        p.ecart_modele_deg,
        p.ecart_espace_deg,
        p.ecart_temps_deg,
        p.ecart_total_deg,
    );
    Ok(())
}
