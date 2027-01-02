//! P01.2, lot 2h : paquet sur le mode transversal 1, sortie ouverte ou miroir.
use lem_physics::dispersion_p01::{
    CanalRayonnantP01, CuveDispersiveP01, Discretisation, LoiDispersion, PROVENANCE,
    mode_transversal_p01,
};
use std::error::Error;
use std::f64::consts::PI;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::Path;

const NX: usize = 8;
const NZ: usize = 192;
const PAS: Discretisation = Discretisation {
    dx_m: 8.,
    dz_m: 2.,
    profondeur_m: 10.,
    dt_s: 1. / 16.,
};
const Z: [usize; 9] = [177, 193, 209, 233, 181, 201, 217, 225, 241];

fn main() -> Result<(), Box<dyn Error>> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    let [dossier, sortie] = args.as_slice() else {
        return Err("paquet_modal_p01 dossier_neuf ouvert|mur".into());
    };
    let mur = match sortie.as_str() {
        "ouvert" => false,
        "mur" => true,
        _ => return Err("sortie inconnue".into()),
    };
    let loi = LoiDispersion::Ms92;
    for i in 35..=43 {
        if !mode_transversal_p01(loi, PAS, NX, 1, 240. / i as f64)?.propagation_commune() {
            return Err("raie hors domaine".into());
        }
    }
    let cuve = CuveDispersiveP01::sans_debit_initial(PAS, NX, NZ, &[0.; NX * NZ], 1025.)?;
    let mut canal = CanalRayonnantP01::nouveau(cuve, 1, mur)?;
    let racine = Path::new(dossier);
    fs::create_dir(racine)?;
    let fichier = |nom: &str| File::create_new(racine.join(nom)).map(BufWriter::new);
    let mut meta = fichier("canal.csv")?;
    writeln!(
        meta,
        "modele;statut;sortie;nx;nz;dx_m;dz_m;profondeur_m;dt_s;indice"
    )?;
    writeln!(
        meta,
        "{};{PROVENANCE};{sortie};{NX};{NZ};{};{};{};{};1",
        loi.identifiant(),
        PAS.dx_m,
        PAS.dz_m,
        PAS.profondeur_m,
        PAS.dt_s
    )?;
    meta.flush()?;
    let mut poids = fichier("poids.csv")?;
    writeln!(poids, "z_m;poids")?;
    for (j, p) in canal.poids_amont().iter().enumerate() {
        writeln!(poids, "{};{p}", 2 * j + 1)?;
    }
    poids.flush()?;
    let mut series = fichier("sondes.csv")?;
    let mut bilan = fichier("bilans.csv")?;
    writeln!(series, "temps_s;z_m;x_m;eta_m;qz_face_plus_m2_s")?;
    writeln!(
        bilan,
        "temps_s;commande_m2_s;volume_m3;energie_j;residu_relatif;e0_m;e1_m;q0_m2_s;q1_m2_s;stock0_j;stock1_j"
    )?;
    for i in 1..=3840 {
        let t = (i as f64 - 0.5) * PAS.dt_s;
        let injection =
            0.12 * (-0.5 * ((t - 36.) / 8.).powi(2)).exp() * (2. * PI * (t - 36.) / 6.).cos();
        let p = canal.avancer(injection)?;
        let a = p.amont;
        let b = p.aval;
        let e = p.etat;
        let [s0, s1] = canal.stock_exterieur_j();
        writeln!(
            bilan,
            "{};{injection};{};{};{};{};{};{};{};{s0};{s1}",
            e.temps_s,
            e.anomalie_volume_m3,
            e.energie_j,
            e.residu_relatif,
            a.effort_m,
            b.effort_m,
            a.debit_sortant_m2_s,
            b.debit_sortant_m2_s
        )?;
        for z in Z {
            for j in 0..NX {
                let k = z / 2 * NX + j;
                writeln!(
                    series,
                    "{};{z};{};{};{}",
                    e.temps_s,
                    8 * j + 4,
                    canal.cuve().eta_m()[k],
                    canal.cuve().debits_m2_s()[k][1]
                )?;
            }
        }
    }
    bilan.flush()?;
    series.flush()?;
    println!(
        "{sortie} : énergie finale {} J, extérieur {:?} J",
        canal.cuve().bilan().energie_j,
        canal.stock_exterieur_j()
    );
    Ok(())
}
