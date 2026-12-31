//! [C] P01.2b : houle totale locale ; --direction : banc séparé P01.2e.
//! Une fenêtre de répétition est exclue, puis deux fenêtres disjointes sont mesurées.
use lem_physics::solveur_2d::{ConfigDomaineSpatial2D, TypeProjetHydraulique};
use lem_physics::solveur_celeris::bilan::BancCeleris;
use lem_physics::terrain::Terrain;
use std::error::Error;
use std::f64::consts::TAU;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::PathBuf;

#[path = "generation_p01/direction.rs"]
mod direction;

const TP: f64 = 8.;
const CYCLE: f64 = 16. * TP;
const CIBLE: f64 = 0.2;
const N: usize = 1024;
const DT: f64 = CYCLE / N as f64;
// Grille impaire pour échantillonner exactement l'axe. Z croît vers la côte.
const SONDES: [(&str, usize, usize); 5] = [
    ("amont", 36, 26),
    ("centre", 36, 36),
    ("aval", 36, 46),
    ("gauche", 26, 36),
    ("droite", 46, 36),
];

#[derive(Debug)]
struct Mesure {
    niveau_m: f64,
    hm0_total_m: f64,
    hm0_bande_m: f64,
    pic_hz: Option<f64>,
    raies_m2: [f64; 15],
}

fn analyser_cycle(serie: &[f64]) -> Result<Mesure, &'static str> {
    if serie.len() != N || !serie.iter().all(|v| v.is_finite()) {
        return Err("cycle incomplet ou signal non fini");
    }
    let niveau_m = serie.iter().sum::<f64>() / N as f64;
    let variance = serie.iter().map(|x| (x - niveau_m).powi(2)).sum::<f64>() / N as f64;
    // Projection sur les 15 fréquences effectivement visées par le générateur.
    // Variance d'une raie réelle de fréquence positive : 2 |DFT/N|².
    let raies_m2: [f64; 15] = std::array::from_fn(|j| {
        let mut re = 0.;
        let mut im = 0.;
        for (i, v) in serie.iter().enumerate() {
            let (s, c) = (TAU * (j + 10) as f64 * i as f64 / N as f64).sin_cos();
            re += (v - niveau_m) * c;
            im -= (v - niveau_m) * s;
        }
        2. * (re * re + im * im) / (N * N) as f64
    });
    let bande = raies_m2.iter().sum::<f64>();
    if !variance.is_finite() || !bande.is_finite() || bande > variance * (1. + 1e-10) + 1e-20 {
        return Err("variance incohérente");
    }
    let pic_hz = raies_m2
        .iter()
        .enumerate()
        .max_by(|a, b| a.1.total_cmp(b.1))
        .filter(|(_, v)| **v > 1e-20)
        .map(|(i, _)| (i + 10) as f64 / CYCLE);
    Ok(Mesure {
        niveau_m,
        hm0_total_m: 4. * variance.sqrt(),
        hm0_bande_m: 4. * bande.sqrt(),
        pic_hz,
        raies_m2,
    })
}

fn preparer_essai() -> Result<BancCeleris, Box<dyn Error>> {
    let cfg = ConfigDomaineSpatial2D {
        terrain: Some(Terrain::grille(2, 2, 320., 320., vec![-10.; 4])?),
        type_projet: TypeProjetHydraulique::LittoralPlage,
        largeur_domaine_x_m: 320.,
        longueur_domaine_z_m: 320.,
        profondeur_large_m: 10.,
        cote_rivage_m: 4.,
        profondeur_bassin_port_m: 8.,
        hm0_large_m: CIBLE,
        tp_s: TP,
        dir_houle_deg: 0.,
        niveau_eau_zh_m: 0.,
        resolution_grille: 73,
        nb_pas_temps: 320,
        ouvrages: vec![],
        navire: None,
    };
    Ok(BancCeleris::preparer(cfg, false, |_, _, _| [0.; 3])?)
}

fn lire_sondes(banc: &BancCeleris) -> [f64; 5] {
    let s = banc.session();
    SONDES.map(|(_, x, z)| f64::from(s.eta_rel[z * s.nx + x]))
}

fn interpoler(
    t: f64,
    debut: f64,
    fin: f64,
    a: [f64; 5],
    b: [f64; 5],
) -> Result<[f64; 5], &'static str> {
    if !(debut..=fin).contains(&t) || fin <= debut || fin - debut > DT {
        return Err("temps hors intervalle ou pas supérieur à la cadence de mesure");
    }
    let w = (t - debut) / (fin - debut);
    Ok(std::array::from_fn(|i| a[i] + w * (b[i] - a[i])))
}

fn ligne_sondes(out: &mut impl Write, t: f64, y: [f64; 5]) -> io::Result<()> {
    writeln!(out, "{t};{};{};{};{};{}", y[0], y[1], y[2], y[3], y[4])
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    let dossier = args.next().map(PathBuf::from);
    if dossier.as_deref() == Some(std::path::Path::new("--axial")) {
        let destination = args.next().ok_or("dossier de sortie requis")?;
        if args.next().is_some() {
            return Err("usage : generation_p01 --axial nouveau_repertoire".into());
        }
        return direction::axial::protocole_axial(PathBuf::from(destination));
    }
    if dossier.as_deref() == Some(std::path::Path::new("--laterales")) {
        let destination = args.next().ok_or("dossier de sortie requis")?;
        if args.next().is_some() {
            return Err("usage : generation_p01 --laterales nouveau_repertoire".into());
        }
        return direction::protocole_lateral(PathBuf::from(destination));
    }
    if dossier.as_deref() == Some(std::path::Path::new("--direction")) {
        let destination = args.next().ok_or("dossier de sortie requis")?;
        if args.next().is_some() {
            return Err("usage : generation_p01 --direction nouveau_repertoire".into());
        }
        return direction::protocole_direction(PathBuf::from(destination));
    }
    if args.next().is_some() {
        return Err("usage : generation_p01 [nouveau_repertoire]".into());
    }
    if let Some(dir) = &dossier {
        fs::create_dir(dir)?;
    }
    let mut banc = preparer_essai()?;
    let entete = b"temps_s;amont_m;centre_m;aval_m;gauche_m;droite_m\n";
    let mut brutes = entete.to_vec();
    let mut uniformes = entete.to_vec();
    let mut series = Vec::with_capacity(2 * N);
    let mut avant = lire_sondes(&banc);
    ligne_sondes(&mut brutes, 0., avant)?;
    while banc.session().temps_s < 3. * CYCLE {
        let t0 = banc.session().temps_s;
        let b = banc.avancer_banc(1)?;
        let apres = lire_sondes(&banc);
        ligne_sondes(&mut brutes, b.temps_s, apres)?;
        if b.ecretages_surface != 0 || b.corrections_rive != 0 || b.max_defaut_brut_m3 > 0.01 {
            return Err("intégrité du calcul à examiner avant analyse spectrale".into());
        }
        let t = CYCLE + series.len() as f64 * DT;
        if t <= b.temps_s && series.len() < 2 * N {
            let y = interpoler(t, t0, b.temps_s, avant, apres)?;
            ligne_sondes(&mut uniformes, t, y)?;
            series.push(y);
        }
        avant = apres;
    }
    if series.len() != 2 * N {
        return Err("fenêtre incomplète".into());
    }
    let mut synthese = Vec::new();
    writeln!(
        &mut synthese,
        "modele;provenance;sonde;x_m;z_m;debut_s;fin_exclue_s;niveau_m;hm0_total_m;hm0_bande_m;cible_m;ecart_bande_pct;pic_bande_hz;variation_cycle_m"
    )?;
    let mut spectre = Vec::new();
    writeln!(
        &mut spectre,
        "sonde;debut_s;frequence_hz;variance_raie_m2;densite_m2_par_hz"
    )?;
    let s = banc.session();
    for (j, (nom, ix, iz)) in SONDES.into_iter().enumerate() {
        let x = s.x_min_m + ix as f64 * s.dx_m;
        let z = s.z_min_m + iz as f64 * s.dz_m;
        let mut precedent: Option<f64> = None;
        for (k, bloc) in series.chunks_exact(N).enumerate() {
            let start = (k + 1) as f64 * CYCLE;
            let m = analyser_cycle(&bloc.iter().map(|y| y[j]).collect::<Vec<_>>())?;
            let ecart = 100. * (m.hm0_bande_m / CIBLE - 1.);
            let delta = precedent
                .map(|p| (m.hm0_bande_m - p).to_string())
                .unwrap_or_default();
            let pic = m.pic_hz.map(|p| p.to_string()).unwrap_or_default();
            writeln!(
                &mut synthese,
                "P01.2b;[C];{nom};{x};{z};{start};{};{};{};{};{CIBLE};{ecart};{pic};{delta}",
                start + CYCLE,
                m.niveau_m,
                m.hm0_total_m,
                m.hm0_bande_m
            )?;
            for (i, v) in m.raies_m2.into_iter().enumerate() {
                writeln!(
                    &mut spectre,
                    "{nom};{start};{};{v};{}",
                    (10 + i) as f64 / CYCLE,
                    v * CYCLE
                )?;
            }
            precedent = Some(m.hm0_bande_m);
        }
    }
    if let Some(dir) = dossier {
        for (nom, donnees) in [
            ("sondes_brutes", &brutes),
            ("sondes_8hz", &uniformes),
            ("spectre", &spectre),
            ("synthese", &synthese),
        ] {
            File::create_new(dir.join(format!("{nom}.csv")))?.write_all(donnees)?;
        }
    }
    io::stdout().lock().write_all(&synthese)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deux_raies_une_onde_longue_et_un_niveau_moyen() {
        let serie: Vec<_> = (0..N)
            .map(|i| {
                let angle = TAU * i as f64 / N as f64;
                0.012
                    + 0.03 * (angle * 16. + 0.4).sin()
                    + 0.01 * (angle * 11.).cos()
                    + 0.02 * angle.cos()
            })
            .collect();
        let m = analyser_cycle(&serie).unwrap();
        assert!((m.niveau_m - 0.012).abs() < 1e-12);
        assert_eq!(m.pic_hz, Some(1. / TP));
        assert!((m.hm0_total_m - 4. * 0.0007_f64.sqrt()).abs() < 1e-12);
        assert!((m.hm0_bande_m - 4. * 0.0005_f64.sqrt()).abs() < 1e-12);
        assert!((m.raies_m2[6] - 0.00045).abs() < 1e-12);
    }

    #[test]
    fn silence_et_temps_invalides() {
        assert_eq!(analyser_cycle(&[0.; N]).unwrap().pic_hz, None);
        assert!(analyser_cycle(&[0.; N - 1]).is_err());
        assert!(analyser_cycle(&[f64::NAN; N]).is_err());
        assert_eq!(
            interpoler(1.0625, 1., 1.125, [1.; 5], [3.; 5]).unwrap(),
            [2.; 5]
        );
        assert!(interpoler(1.25, 1., 1.125, [0.; 5], [0.; 5]).is_err());
        assert!(interpoler(1., 1., 1., [0.; 5], [0.; 5]).is_err());
        assert!(interpoler(1., 1., 1.25, [0.; 5], [0.; 5]).is_err());
    }
}
