//! P01.2c : comparaisons sur fond plat. Un dossier neuf conserve les sondes.
use lem_physics::solveur_celeris::bilan::onde_normale::{
    AMPLITUDE_M, CasNormal, EssaiNormal, LIGNES_X_M, PERIODE_S, PROFONDEUR_M, SONDES_M, SOURCE_M,
    qualifier_onde_normale,
};
use std::error::Error;
use std::fs::{self, File};
use std::io::{self, BufWriter, Write};
use std::path::PathBuf;

const ENTETE: &str = concat!(
    "modele;provenance;cas;reseau;periode_s;profondeur_m;amplitude_cible_m;",
    "longueur_m;dx_m;dz_m;pas_s;source_depuis_moins_z_m;source_m_s;k_airy_rad_m;",
    "amplitude_ajustee_plus_m;amplitude_ajustee_moins_m;ecart_plus_pct;kr_apparent_pct;",
    "det_normalise;residu_pct;transverse_pct;interfenetres_pct;avance_aval_deg;",
    "max_abs_defaut_m3;refus;pic_court_mailles;amplitude_courte_mm"
);

fn synthese(out: &mut impl Write, e: &EssaiNormal) -> io::Result<()> {
    for (nom, r) in ["amont", "aval"].into_iter().zip(&e.reseaux) {
        let kr = r
            .kr_apparent
            .map(|v| (100. * v).to_string())
            .unwrap_or_default();
        let phase = e
            .avance_phase_deg
            .map(|v| v.to_string())
            .unwrap_or_default();
        writeln!(
            out,
            concat!(
                "P01.2c;[C];{};{};{};{};{};{};{};{};{};{};{};{};",
                "{};{};{};{};{};{};{};{};{};{};{};{};{}"
            ),
            e.cas.nom(),
            nom,
            PERIODE_S,
            PROFONDEUR_M,
            AMPLITUDE_M,
            e.longueur_m,
            e.dx_m,
            e.dz_m,
            e.pas_s,
            SOURCE_M,
            e.source_amplitude_m_s,
            e.k_airy_rad_m,
            r.amplitude_incidente_m,
            r.amplitude_retour_m,
            100. * (r.amplitude_incidente_m / AMPLITUDE_M - 1.),
            kr,
            r.determinant_normalise,
            100. * r.residu_relatif,
            100. * r.ecart_transverse,
            100. * r.ecart_interfenetres,
            phase,
            e.bilan.max_defaut_brut_m3,
            r.refus.join("+"),
            e.profil.pic_court_mailles,
            1000. * e.profil.amplitude_courte_m
        )?;
    }
    out.flush()
}

fn signaux(out: &mut impl Write, e: &EssaiNormal) -> io::Result<()> {
    write!(out, "temps_s")?;
    for i in 0..3 {
        for j in 0..8 {
            write!(out, ";eta_L{}_S{}_m", i + 1, j + 1)?;
        }
    }
    writeln!(out)?;
    for ech in &e.signaux {
        write!(out, "{}", ech.temps_s)?;
        for v in ech.eta_m.iter().flatten() {
            write!(out, ";{v}")?;
        }
        writeln!(out)?;
    }
    out.flush()
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    let dossier = args.next().map(PathBuf::from);
    if args.next().is_some() {
        return Err("usage : onde_normale [nouveau_repertoire]".into());
    }
    if let Some(dir) = &dossier {
        fs::create_dir(dir)?;
        let mut geo = BufWriter::new(File::create_new(dir.join("sondes.csv"))?);
        writeln!(geo, "colonne;x_centre_m;distance_depuis_moins_z_m")?;
        for (i, x) in LIGNES_X_M.iter().enumerate() {
            for (j, z) in SONDES_M.iter().enumerate() {
                writeln!(geo, "eta_L{}_S{}_m;{x};{z}", i + 1, j + 1)?;
            }
        }
        geo.flush()?;
    }
    let mut resume = Vec::new();
    writeln!(resume, "{ENTETE}")?;
    let mut profils = Vec::new();
    writeln!(profils, "cas;distance_depuis_moins_z_m;eta_re_m;eta_im_m")?;
    for cas in CasNormal::TOUS {
        let e = qualifier_onde_normale(cas)?;
        if let Some(dir) = &dossier {
            let path = dir.join(format!("{}.csv", cas.nom()));
            signaux(&mut BufWriter::new(File::create_new(path)?), &e)?;
            for (i, v) in e.profil.eta_m.iter().enumerate() {
                writeln!(
                    profils,
                    "{};{};{};{}",
                    cas.nom(),
                    (i + 1) as f64 * e.dz_m,
                    v.re,
                    v.im
                )?;
            }
        }
        synthese(&mut resume, &e)?;
    }
    if let Some(dir) = dossier {
        File::create_new(dir.join("profils.csv"))?.write_all(&profils)?;
        File::create_new(dir.join("synthese.csv"))?.write_all(&resume)?;
    }
    io::stdout().lock().write_all(&resume)?;
    Ok(())
}
