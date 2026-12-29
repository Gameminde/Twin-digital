//! Banc P01.0. Sans argument : synthèse sur la sortie standard.
//! Un répertoire neuf en argument ajoute les quatre CSV sans écraser un essai.
use lem_physics::qualification_p01::{
    EssaiCanal, HAUTEUR_M, MAILLES_M, MODELE, PERIODE_S, PROFONDEUR_M, PROVENANCE, SONDES_M,
    qualifier_canal_p01,
};
use std::error::Error;
use std::fs::{self, File};
use std::io::{self, BufWriter, Write};
use std::path::PathBuf;

fn bilan(out: &mut impl Write, essais: &[EssaiCanal]) -> io::Result<()> {
    writeln!(
        out,
        "modele;provenance;profondeur_m;periode_s;hauteur_cible_m;maille_m;pas_s;k_airy_rad_m;reseau;amplitude_incidente_m;erreur_amplitude_pct;reflexion_apparente_pct;det_normalise;avance_aval_sur_amont_deg"
    )?;
    for e in essais {
        for (nom, r) in [("amont", &e.amont), ("aval", &e.aval)] {
            writeln!(
                out,
                "{MODELE};{PROVENANCE};{PROFONDEUR_M};{PERIODE_S};{HAUTEUR_M};{};{};{};{nom};{:.10};{:.6};{:.6};{:.6};{:.6}",
                e.dx_m,
                e.signaux.dt_s,
                e.k_airy_rad_m,
                r.amplitude_incidente_m,
                r.erreur_amplitude_pct,
                r.reflexion_apparente_pct,
                r.determinant_normalise,
                e.avance_phase_deg
            )?;
        }
    }
    out.flush()
}

fn sondes(out: &mut impl Write, e: &EssaiCanal) -> io::Result<()> {
    write!(out, "echantillon;temps_simulation_s")?;
    for x in SONDES_M {
        write!(out, ";eta_x{x}m_m")?;
    }
    writeln!(out)?;
    for (i, t) in e.signaux.temps_analyse_s.iter().enumerate() {
        write!(out, "{i};{t}")?;
        for s in &e.signaux.series_sondes_m {
            write!(out, ";{}", s[i])?;
        }
        writeln!(out)?;
    }
    out.flush()
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    let dossier = args.next().map(PathBuf::from);
    if args.next().is_some() {
        return Err("usage : qualification_p01 [nouveau_repertoire]".into());
    }
    if let Some(dir) = &dossier {
        fs::create_dir(dir)?;
    }
    let essais = MAILLES_M
        .into_iter()
        .map(qualifier_canal_p01)
        .collect::<Result<Vec<_>, _>>()?;
    if let Some(dir) = dossier {
        for e in &essais {
            let fichier = dir.join(format!("sondes_{}cm.csv", e.dx_m * 100.0));
            sondes(&mut BufWriter::new(File::create_new(fichier)?), e)?;
        }
        bilan(
            &mut BufWriter::new(File::create_new(dir.join("bilan.csv"))?),
            &essais,
        )?;
    }
    bilan(&mut io::stdout().lock(), &essais)?;
    Ok(())
}
