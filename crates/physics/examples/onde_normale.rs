//! P01.2c/d : comparaisons sur fond plat. Un dossier neuf conserve les sondes.
use lem_physics::solveur_celeris::bilan::onde_normale::{
    AMPLITUDE_M, CasNormal, EssaiNormal, LIGNES_X_M, PROFONDEUR_M, SONDES_M, absorption,
    qualifier_onde_normale, relecture_absorption,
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
    let matrice = matches!(e.cas, CasNormal::Absorption(_));
    for (nom, r) in ["amont", "aval"].into_iter().zip(&e.reseaux) {
        let kr = r
            .kr_apparent
            .map(|v| (100. * v).to_string())
            .unwrap_or_default();
        let phase = e
            .avance_phase_deg
            .map(|v| v.to_string())
            .unwrap_or_default();
        write!(
            out,
            concat!(
                "{};[C];{};{};{};{};{};{};{};{};{};{};{};{};",
                "{};{};{};{};{};{};{};{};{};{};{};{};{}"
            ),
            if matrice { "P01.2d" } else { "P01.2c" },
            e.cas.identifiant(),
            nom,
            e.periode_s,
            PROFONDEUR_M,
            AMPLITUDE_M,
            e.longueur_m,
            e.dx_m,
            e.dz_m,
            e.pas_s,
            e.source_m,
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
        if matrice {
            write!(
                out,
                ";{};{};{};{};{};{};{}",
                e.eponge_aval_m,
                e.origine_m,
                e.bilan.volume_initial_m3,
                e.signaux[0].temps_s,
                e.signaux[e.signaux.len() / 2].temps_s,
                e.bilan.temps_s,
                e.bilan.sous_pas
            )?;
        }
        writeln!(out)?;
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
    let premier = args.next();
    let relecture = premier.as_deref() == Some(std::ffi::OsStr::new("--relecture"));
    let matrice = relecture || premier.as_deref() == Some(std::ffi::OsStr::new("--absorption"));
    let dossier = (if matrice { args.next() } else { premier }).map(PathBuf::from);
    if args.next().is_some() || (relecture && dossier.is_none()) {
        return Err("usage : onde_normale [--absorption] [nouveau_repertoire] ou --relecture nouveau_repertoire".into());
    }
    let (liste, lignes, distances, repere) = if matrice {
        (
            absorption::matrice_absorption()
                .into_iter()
                .filter(|c| {
                    !relecture
                        || ["t8_x96_e0", "t8_x96_e1", "t8_x96_e2"]
                            .contains(&c.identifiant().as_str())
                })
                .map(CasNormal::Absorption)
                .collect::<Vec<_>>(),
            absorption::TRANSECTS_M,
            absorption::DISTANCES_M,
            "distance_depuis_face_amont_m",
        )
    } else {
        (
            CasNormal::TOUS.to_vec(),
            LIGNES_X_M,
            SONDES_M,
            "distance_depuis_moins_z_m",
        )
    };
    if let Some(dir) = &dossier {
        fs::create_dir(dir)?;
        let mut geo = BufWriter::new(File::create_new(dir.join("sondes.csv"))?);
        writeln!(geo, "colonne;x_centre_m;{repere}")?;
        for (i, x) in lignes.iter().enumerate() {
            for (j, z) in distances.iter().enumerate() {
                writeln!(geo, "eta_L{}_S{}_m;{x};{z}", i + 1, j + 1)?;
            }
        }
        geo.flush()?;
    }
    let mut resume = Vec::new();
    write!(resume, "{ENTETE}")?;
    if matrice {
        write!(
            resume,
            ";largeur_aval_m;origine_m;volume_initial_m3;debut_s;separation_s;fin_exclue_s;sous_pas"
        )?;
    }
    writeln!(resume)?;
    let mut profils = Vec::new();
    writeln!(profils, "cas;{repere};eta_re_m;eta_im_m")?;
    for (numero, &cas) in liste.iter().enumerate() {
        if matrice {
            eprintln!("{}/{} : {}", numero + 1, liste.len(), cas.identifiant());
        }
        let e = if let (true, Some(dir), CasNormal::Absorption(a)) = (relecture, &dossier, cas) {
            let (essai, profils) = relecture_absorption(a)?;
            let mut sortie = BufWriter::new(File::create_new(
                dir.join(format!("{}.f32", cas.identifiant())),
            )?);
            for eta in profils {
                sortie.write_all(&eta.to_le_bytes())?;
            }
            sortie.flush()?;
            essai
        } else {
            qualifier_onde_normale(cas)?
        };
        if let Some(dir) = &dossier {
            let path = dir.join(format!("{}.csv", cas.identifiant()));
            signaux(&mut BufWriter::new(File::create_new(path)?), &e)?;
            for (i, v) in e.profil.eta_m.iter().enumerate() {
                writeln!(
                    profils,
                    "{};{};{};{}",
                    cas.identifiant(),
                    (i + 1) as f64 * e.dz_m - e.origine_m,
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
