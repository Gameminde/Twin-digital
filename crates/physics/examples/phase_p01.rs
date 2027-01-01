//! Analyse du symbole du noyau candidat. Aucun pas de simulation.
use lem_physics::dispersion_p01::{
    Discretisation, LoiDispersion, MODELE, PROVENANCE, preparer_mode_p01,
};
use std::error::Error;

fn main() -> Result<(), Box<dyn Error>> {
    let args = std::env::args().skip(1).collect::<Vec<_>>();
    let comparer = args.first().is_some_and(|v| v == "--comparer");
    let [periode, profondeur, direction, dx, dz, dt, trajet] = &args[usize::from(comparer)..]
    else {
        return Err(
            "usage : phase_p01 [--comparer] periode_s profondeur_m direction_deg dx_m dz_m dt_s trajet_m".into(),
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
    if comparer {
        return comparer_lois(grille, periode, direction, trajet);
    }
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

fn comparer_lois(
    grille: Discretisation,
    periode: f64,
    direction: f64,
    trajet: f64,
) -> Result<(), Box<dyn Error>> {
    // Ne pas publier une comparaison partielle si la seconde loi refuse le cas.
    let mut lignes = String::from(
        "modele;provenance;periode_s;profondeur_m;direction_deg;dx_m;dz_m;dt_s;trajet_m;etape;k_rad_m;phase_m_s;groupe_x_m_s;groupe_z_m_s;groupe_axial_m_s;temps_groupe_s;derive_transverse_m;ecart_phase_airy_deg;ecart_temps_airy_s;increment_phase_deg;increment_temps_s\n",
    );
    for loi in [LoiDispersion::Ms92, LoiDispersion::Pade22] {
        let p = loi.propagation(grille, periode, direction, trajet)?;
        let mut avant = p.airy;
        for (etape, onde) in [
            ("airy", p.airy),
            ("continu", p.continu),
            ("espace", p.espace),
            ("complet", p.complet),
        ] {
            use std::fmt::Write;
            let [gx, gz] = onde.groupe_xz_m_s;
            let phase = |k| f64::to_degrees((onde.k_rad_m - k) * trajet);
            writeln!(
                lignes,
                "{};{PROVENANCE};{periode};{};{direction};{};{};{};{trajet};{etape};{};{};{gx};{gz};{};{};{};{};{};{};{}",
                loi.identifiant(),
                grille.profondeur_m,
                grille.dx_m,
                grille.dz_m,
                grille.dt_s,
                onde.k_rad_m,
                onde.phase_m_s,
                onde.groupe_axial_m_s,
                onde.temps_groupe_s,
                onde.derive_transverse_m,
                phase(p.airy.k_rad_m),
                onde.temps_groupe_s - p.airy.temps_groupe_s,
                phase(avant.k_rad_m),
                onde.temps_groupe_s - avant.temps_groupe_s
            )?;
            avant = onde;
        }
    }
    print!("{lignes}");
    Ok(())
}
