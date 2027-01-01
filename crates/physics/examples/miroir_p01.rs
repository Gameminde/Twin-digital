//! Cuve P01 fermée : paquet longitudinal, mode oblique et retour temporel.
//! Le calcul de Kr est externe au solveur. Voir docs/CUVE_P01.md.
use lem_physics::G;
use lem_physics::dispersion_p01::{CuveDispersiveP01, Discretisation, LoiDispersion, PROVENANCE};
use std::error::Error;
use std::f64::consts::PI;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::Path;

const NX: usize = 6;
const NZ: usize = 192;
const GRILLE: Discretisation = Discretisation {
    profondeur_m: 10.,
    dx_m: 3.5,
    dz_m: 2.,
    dt_s: 1. / 16.,
};
const RHO: f64 = 1025.;
const PAS: usize = 72 * 16;
const LIGNES: [usize; 14] = [
    30, 53, 74, 96, 110, 128, 139, 153, 171, 184, 43, 88, 120, 191,
];

fn etat_initial(loi: LoiDispersion) -> (Vec<f64>, Vec<[f64; 2]>) {
    let mut eta = vec![0.001; NX * NZ];
    let mut q = vec![[0.; 2]; NX * NZ];
    let d = GRILLE.profondeur_m;
    let symbole = |k: f64, h: f64| {
        let a = k * h / 2.;
        (2.25 * a.sin() - (3. * a).sin() / 12.) / h
    };
    let mut ajouter = |mx: usize, mz: usize, amplitude: f64, phase: f64| {
        let kx = mx as f64 * PI / (NX as f64 * GRILLE.dx_m);
        let kz = mz as f64 * PI / (NZ as f64 * GRILLE.dz_m);
        let sx = symbole(kx, GRILLE.dx_m);
        let sz = symbole(kz, GRILLE.dz_m);
        let l = sx * sx + sz * sz;
        let y = d * d * l;
        let rapport = match loi {
            LoiDispersion::Ms92 => (1. + y / 15.) / (1. + 0.4 * y),
            LoiDispersion::Pade22 => (945. + 105. * y + y * y) / (945. + 420. * y + 15. * y * y),
        };
        let omega = (G * d * l * rapport).sqrt();
        let debit = amplitude * phase.sin() * omega / l;
        for i in 0..NX * NZ {
            let x = (i % NX) as f64;
            let z = (i / NX) as f64;
            let cx = (kx * GRILLE.dx_m * (x + 0.5)).cos();
            let cz = (kz * GRILLE.dz_m * (z + 0.5)).cos();
            eta[i] += amplitude * phase.cos() * cx * cz;
            if i % NX != NX - 1 {
                q[i][0] += debit * sx * (kx * GRILLE.dx_m * (x + 1.)).sin() * cz;
            }
            if i / NX != NZ - 1 {
                q[i][1] += debit * sz * (kz * GRILLE.dz_m * (z + 1.)).sin() * cx;
            }
        }
    };
    // Superposition d'un paquet vers +Z et de son image hors cuve (période 2L).
    let poids = |m: usize| (-0.5 * ((m as f64 - 16.) / 2.5).powi(2)).exp();
    let somme: f64 = (8..=24).map(poids).sum();
    for m in 8..=24 {
        let k = m as f64 * PI / (NZ as f64 * GRILLE.dz_m);
        ajouter(0, m, 0.02 * poids(m) / somme, k * 151.);
    }
    ajouter(1, 11, 0.003, -0.7);
    (eta, q)
}

fn sortie(dir: &Path, nom: &str) -> std::io::Result<BufWriter<File>> {
    File::create_new(dir.join(nom)).map(BufWriter::new)
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    let usage = "miroir_p01 dossier_neuf [ms92|pade22]";
    let chemin = args.next().ok_or(usage)?;
    let loi = match args.next() {
        None => LoiDispersion::Ms92,
        Some(v) if v == "ms92" => LoiDispersion::Ms92,
        Some(v) if v == "pade22" => LoiDispersion::Pade22,
        _ => return Err(usage.into()),
    };
    if args.next().is_some() {
        return Err(usage.into());
    }
    let dir = Path::new(&chemin);
    fs::create_dir(dir)?;
    let mut bilans = sortie(dir, "bilans.csv")?;
    let mut sondes = sortie(dir, "sondes.csv")?;
    writeln!(
        bilans,
        "sens;temps_s;volume_m3;energie_j;iterations;residu_relatif"
    )?;
    writeln!(sondes, "temps_s;x_m;z_m;eta_m;p_face_x_m2_s;q_face_z_m2_s")?;
    let (eta, q) = etat_initial(loi);
    let mut cuve = CuveDispersiveP01::selon_loi(loi, GRILLE, NX, NZ, &eta, Some(&q), RHO)?;
    let modele = cuve.loi().identifiant();
    for sens in ["aller", "inverse"] {
        if sens == "inverse" {
            let retour: Vec<_> = cuve.debits_m2_s().iter().map(|[p, q]| [-p, -q]).collect();
            cuve = CuveDispersiveP01::selon_loi(
                loi,
                GRILLE,
                NX,
                NZ,
                cuve.eta_m(),
                Some(&retour),
                RHO,
            )?;
        }
        for n in 0..=PAS {
            let b = if n == 0 {
                cuve.bilan()
            } else {
                cuve.avancer_un_pas()?
            };
            let t = b.temps_s;
            writeln!(
                bilans,
                "{sens};{t};{};{};{};{}",
                b.anomalie_volume_m3, b.energie_j, b.iterations, b.residu_relatif
            )?;
            if sens == "aller" && n % 4 == 0 {
                for z in LIGNES {
                    for x in 0..NX {
                        let i = NX * z + x;
                        let [p, q] = cuve.debits_m2_s()[i];
                        let xc = (x as f64 + 0.5) * GRILLE.dx_m;
                        let zc = (z as f64 + 0.5) * GRILLE.dz_m;
                        writeln!(sondes, "{t};{xc};{zc};{};{p};{q}", cuve.eta_m()[i])?;
                    }
                }
            }
        }
    }
    sondes.flush()?;
    bilans.flush()?;
    let mut dh = 0_f64;
    let mut dq = 0_f64;
    for i in 0..NX * NZ {
        dh = dh.max((cuve.eta_m()[i] - eta[i]).abs());
        for axe in 0..2 {
            dq = dq.max((cuve.debits_m2_s()[i][axe] + q[i][axe]).abs());
        }
    }
    println!("{modele} {PROVENANCE} | inversion : {dh:e} m, {dq:e} m²/s");
    if dh > 1e-9 || dq > 1e-8 {
        return Err("retour temporel hors tolérance".into());
    }
    let mut inversion = sortie(dir, "inversion.csv")?;
    writeln!(inversion, "modele;provenance;ecart_eta_m;ecart_debit_m2_s")?;
    writeln!(inversion, "{modele};{PROVENANCE};{dh};{dq}")?;
    inversion.flush()?;
    Ok(())
}
