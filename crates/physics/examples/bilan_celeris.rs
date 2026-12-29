//! P01.2a : bilans 2DH synthétiques. Sans argument : synthèse CSV.
//! Un répertoire neuf en argument ajoute la chronologie par pas nominal.
use lem_physics::G;
use lem_physics::solveur_2d::{ConfigDomaineSpatial2D, TypeProjetHydraulique};
use lem_physics::solveur_celeris::bilan::{BancCeleris, BilanCeleris};
use lem_physics::terrain::Terrain;
use std::error::Error;
use std::fs::{self, File};
use std::io::{self, BufWriter, Write};
use std::path::PathBuf;

const COLONNES: &str = concat!(
    "modele;provenance;essai;pas_nominal;sous_pas;temps_s;volume_initial_m3;volume_m3;",
    "sortie_moins_z_m3;sortie_plus_z_m3;generateur_m3;eponge_m3;",
    "defaut_brut_m3;max_abs_defaut_brut_m3;historique_efface_m3;redistribution_m3;",
    "ecretage_m3;corrections_rive;ecretages_surface;residu_m3;max_abs_residu_m3;",
    "energie_initiale_j;potentielle_j;cinetique_j;energie_hydrostatique_j;energie_max_j;",
    "perte_frottement_j;perte_eponge_potentielle_j;perte_eponge_cinetique_j;variation_non_attribuee_j"
);

fn ligne(out: &mut impl Write, essai: &str, pas: usize, b: BilanCeleris) -> io::Result<()> {
    writeln!(
        out,
        concat!(
            "P01.2a-Celeris;[C];{};{};{};{};{};{};",
            "{};{};{};{};{};{};{};{};",
            "{};{};{};{};{};{};{};{};{};{};",
            "{};{};{};{}"
        ),
        essai,
        pas,
        b.sous_pas,
        b.temps_s,
        b.volume_initial_m3,
        b.volume_m3,
        b.sortie_sud_m3,
        b.sortie_nord_m3,
        b.generateur_m3,
        b.eponge_m3,
        b.defaut_brut_m3(),
        b.max_defaut_brut_m3,
        b.historique_efface_m3,
        b.redistribution_m3,
        b.ecretage_m3,
        b.corrections_rive,
        b.ecretages_surface,
        b.residu_m3(),
        b.max_residu_m3,
        b.energie_initiale_j,
        b.potentielle_j,
        b.cinetique_j,
        b.energie_hydrostatique_j(),
        b.energie_max_j,
        b.perte_frottement_j,
        b.perte_eponge_potentielle_j,
        b.perte_eponge_cinetique_j,
        b.variation_non_attribuee_j()
    )
}

#[derive(Clone, Copy)]
enum Cas {
    Repos,
    Impulsion,
    Ouvert,
    Generateur,
    Rive,
}

impl Cas {
    fn nom(self) -> &'static str {
        match self {
            Self::Repos => "plage_repos",
            Self::Impulsion => "impulsion_fermee",
            Self::Ouvert => "impulsion_ouverte",
            Self::Generateur => "generation_repos",
            Self::Rive => "jet_de_rive",
        }
    }

    fn banc(self) -> Result<BancCeleris, Box<dyn Error>> {
        let fermee = !matches!(self, Self::Ouvert | Self::Generateur);
        let terrain = match self {
            Self::Rive | Self::Repos => None,
            _ => Some(Terrain::grille(2, 2, 320., 320., vec![-10.; 4])?),
        };
        let cfg = ConfigDomaineSpatial2D {
            type_projet: TypeProjetHydraulique::LittoralPlage,
            terrain,
            largeur_domaine_x_m: 320.,
            longueur_domaine_z_m: 320.,
            profondeur_large_m: 10.,
            cote_rivage_m: 4.,
            profondeur_bassin_port_m: 8.,
            hm0_large_m: if matches!(self, Self::Generateur) {
                0.2
            } else {
                0.
            },
            tp_s: 8.,
            dir_houle_deg: 0.,
            niveau_eau_zh_m: 0.,
            resolution_grille: 72,
            nb_pas_temps: 320,
            ouvrages: vec![],
            navire: None,
        };
        Ok(BancCeleris::preparer(cfg, fermee, |x, z, h| match self {
            Self::Impulsion | Self::Ouvert => {
                [0.02 * (-(z * z + x * x) / (2. * 30. * 30.)).exp(), 0., 0.]
            }
            Self::Rive if h > 1.2 && x.abs() < 144. && z.abs() < 144. => {
                let e = 2.2 * (-0.5 * (((z + 35.) / 24.).powi(2) + (x / 95.).powi(2))).exp();
                [e, 0., 2.4 * e * (G * (h + e)).sqrt()]
            }
            _ => [0.; 3],
        })?)
    }
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    let dossier = args.next().map(PathBuf::from);
    if args.next().is_some() {
        return Err("usage : bilan_celeris [nouveau_repertoire]".into());
    }
    if let Some(dir) = &dossier {
        fs::create_dir(dir)?;
    }
    let mut synthese = Vec::new();
    writeln!(&mut synthese, "{COLONNES}")?;
    for cas in [
        Cas::Repos,
        Cas::Impulsion,
        Cas::Ouvert,
        Cas::Generateur,
        Cas::Rive,
    ] {
        let mut banc = cas.banc()?;
        let mut serie = Vec::new();
        writeln!(&mut serie, "{COLONNES}")?;
        ligne(&mut serie, cas.nom(), 0, banc.bilan()?)?;
        let pas = banc.session().cfg.nb_pas_temps;
        for i in 1..=pas {
            ligne(&mut serie, cas.nom(), i, banc.avancer_banc(1)?)?;
        }
        if let Some(dir) = &dossier {
            let mut csv = BufWriter::new(File::create_new(dir.join(format!("{}.csv", cas.nom())))?);
            csv.write_all(&serie)?;
            csv.flush()?;
        }
        ligne(&mut synthese, cas.nom(), pas, banc.bilan()?)?;
    }
    if let Some(dir) = &dossier {
        File::create_new(dir.join("synthese.csv"))?.write_all(&synthese)?;
    }
    io::stdout().lock().write_all(&synthese)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cinq_essais_complets_et_sensibilite_aux_bords() {
        let executer = |cas: Cas| {
            let mut banc = cas.banc().unwrap();
            let b = banc.avancer_banc(320).unwrap();
            assert!(b.max_defaut_brut_m3 < 0.01, "{b:?}");
            assert!(b.max_residu_m3 < 0.01, "{b:?}");
            assert_eq!(b.ecretages_surface, 0);
            b
        };
        assert_eq!(executer(Cas::Repos).energie_max_j, 0.);
        let ferme = executer(Cas::Impulsion);
        let ouvert = executer(Cas::Ouvert);
        assert_eq!(ouvert.energie_initiale_j, ferme.energie_initiale_j);
        assert_eq!(ouvert.temps_s, ferme.temps_s);
        assert!(ferme.energie_hydrostatique_j() > 0.9 * ferme.energie_initiale_j);
        assert!(ouvert.energie_hydrostatique_j() < 0.1 * ferme.energie_initiale_j);
        assert!(ouvert.eponge_m3 < 0. && ouvert.sortie_sud_m3 > 0. && ouvert.sortie_nord_m3 > 0.);
        let generateur = executer(Cas::Generateur);
        assert_eq!(generateur.energie_initiale_j, 0.);
        assert!(generateur.energie_hydrostatique_j() > 0.);
        assert!(generateur.generateur_m3.abs() > 1.);
        assert!(executer(Cas::Rive).sous_pas > 320);
    }

    #[test]
    fn export_par_colonne_et_champs_finis() {
        let mut csv = Vec::new();
        let b = Cas::Ouvert.banc().unwrap().avancer_banc(2).unwrap();
        ligne(&mut csv, "impulsion_ouverte", 2, b).unwrap();
        let ligne = String::from_utf8(csv).unwrap();
        let cols: Vec<_> = ligne.trim_end().split(';').collect();
        assert_eq!(cols.len(), COLONNES.split(';').count());
        assert_eq!(cols[2], "impulsion_ouverte");
        assert_eq!(cols[5].parse::<f64>().unwrap(), b.temps_s);
        assert!(
            cols[3..]
                .iter()
                .all(|s| s.parse::<f64>().unwrap().is_finite())
        );
    }
}
