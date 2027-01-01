//! [C] Mode longitudinal 2, cuve fermée : comparaison de période à A11 (SWASH).
//! Similitude de Froude pour respecter le domaine de validité géométrique de LEM.
use lem_physics::G;
use lem_physics::solveur_2d::{ConfigDomaineSpatial2D, TypeProjetHydraulique};
use lem_physics::solveur_celeris::bilan::BancCeleris;
use lem_physics::terrain::Terrain;
use std::error::Error;
use std::f64::consts::TAU;
use std::fs;
use std::io::{BufWriter, Write};
use std::path::Path;

const ECHELLE: f64 = 2.25;
const LONGUEUR: f64 = 20. * ECHELLE;
const H: f64 = 5.5 * ECHELLE;

fn mode_cuve_swash(z: f64) -> f64 {
    (TAU * (z / LONGUEUR + 0.5)).cos()
}

#[test]
fn mode_de_la_cuve() {
    for n in [64, 96] {
        let modes: Vec<_> = (0..n)
            .map(|i| mode_cuve_swash(LONGUEUR * ((i as f64 + 0.5) / n as f64 - 0.5)))
            .collect();
        assert!(modes.iter().sum::<f64>().abs() < 1e-12);
        let norme = modes.iter().map(|x| x * x).sum::<f64>();
        assert!((norme - n as f64 / 2.).abs() < 1e-12);
    }
}

fn calculer_cuve_swash(dir: &Path, n: usize) -> Result<(), Box<dyn Error>> {
    let taille = LONGUEUR + LONGUEUR / n as f64;
    let k = TAU / LONGUEUR;
    let cfg = ConfigDomaineSpatial2D {
        terrain: Some(Terrain::grille(2, 2, taille, taille, vec![-H; 4])?),
        type_projet: TypeProjetHydraulique::LittoralPlage,
        largeur_domaine_x_m: taille,
        longueur_domaine_z_m: taille,
        profondeur_large_m: H,
        cote_rivage_m: 0.,
        profondeur_bassin_port_m: H,
        hm0_large_m: 0.,
        tp_s: TAU / (G * k * (k * H).tanh()).sqrt(),
        dir_houle_deg: 0.,
        niveau_eau_zh_m: 0.,
        resolution_grille: n + 2,
        nb_pas_temps: 5000,
        ouvrages: vec![],
        navire: None,
    };
    let mut banc = BancCeleris::preparer(cfg, true, |_, z, _| {
        [0.1 * ECHELLE * mode_cuve_swash(z), 0., 0.]
    })?;
    let s = banc.session();
    assert_eq!((s.nx, s.nz), (n + 2, n + 2));
    assert!((s.dz_m * n as f64 - LONGUEUR).abs() < 1e-10);
    let base: Vec<_> = (1..=n)
        .map(|j| mode_cuve_swash(s.z_min_m + j as f64 * s.dz_m))
        .collect();
    let mut f = BufWriter::new(fs::File::create_new(dir.join(format!("cuve_{n}.csv")))?);
    writeln!(
        f,
        "temps_equivalent_s;mode_equivalent_m;residu_spatial_m;defaut_max_m3;sous_pas"
    )?;
    let mut b = banc.bilan()?;
    loop {
        let s = banc.session();
        let mut projection = 0.;
        let mut carre = 0.;
        for (j, &poids) in base.iter().enumerate() {
            let debut = (j + 1) * s.nx + 1;
            let ligne = &s.eta_rel[debut..debut + n];
            if ligne.iter().any(|&x| x != ligne[0]) {
                return Err("mode non uniforme transversalement".into());
            }
            let eta = f64::from(ligne[0]) / ECHELLE;
            projection += eta * poids;
            carre += eta * eta;
        }
        let mode = 2. * projection / n as f64;
        let residu = (carre / n as f64 - 0.5 * mode * mode).max(0.).sqrt();
        let t = b.temps_s / ECHELLE.sqrt();
        if b.corrections_rive != 0
            || b.ecretages_surface != 0
            || b.max_defaut_brut_m3 > 0.01
            || b.sortie_sud_m3 != 0.
            || b.sortie_nord_m3 != 0.
            || b.generateur_m3 != 0.
            || b.eponge_m3 != 0.
        {
            return Err("flux ou intervention inattendue en cuve".into());
        }
        writeln!(
            f,
            "{t};{mode};{residu};{};{}",
            b.max_defaut_brut_m3, b.sous_pas
        )?;
        if t >= 30. {
            break;
        }
        b = banc.avancer_banc(1)?;
    }
    f.flush()?;
    Ok(())
}

fn main() -> Result<(), Box<dyn Error>> {
    let dir = std::env::args_os()
        .nth(1)
        .ok_or("répertoire de sortie requis")?;
    let dir = Path::new(&dir);
    fs::create_dir(dir)?;
    for n in [64, 96] {
        calculer_cuve_swash(dir, n)?;
    }
    Ok(())
}
