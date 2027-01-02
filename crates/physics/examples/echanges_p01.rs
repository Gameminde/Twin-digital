//! Canal normal : bilan des ports, sondes et témoin désaccordé.
//! Le contrôle séparé est dans scripts/analysis/check_echanges_p01.py.
use lem_physics::{
    G,
    bassin::Complexe,
    dispersion_p01::{
        AccordP01, BordP01, CanalP01, CuveDispersiveP01, Discretisation, LoiDispersion, PROVENANCE,
    },
};
use std::{
    error::Error,
    f64::consts::PI,
    fs::{self, File},
    io::{BufWriter, Write},
    path::Path,
};

const NX: usize = 4;
const GRILLE: Discretisation = Discretisation {
    profondeur_m: 10.,
    dx_m: 64.,
    dz_m: 2.,
    dt_s: 1. / 32.,
};
const RHO: f64 = 1025.;

// Même commande pour les deux sorties : 10 mm directs avant tout retour.
fn generer(canal: &CanalP01, periode: f64) -> Result<AccordP01, Box<dyn Error>> {
    let charge = canal.accord_normal(6.)?;
    if periode == charge.periode_s {
        return Ok(charge);
    }
    let cible = canal.accord_normal(periode)?;
    let w = 2. * (PI * GRILLE.dt_s / periode).tan() / GRILLE.dt_s;
    // Gain multiplié par (1 + Y_charge Z) / (1 + Y_cible Z).
    let gain = Complexe::new(cible.gain_re_m_s, cible.gain_im_m_s)
        .mul(Complexe::new(
            cible.admittance_m_s + charge.admittance_m_s,
            w * (charge.capacite_m - cible.capacite_m),
        ))
        .div_real(2. * cible.admittance_m_s);
    Ok(AccordP01 {
        periode_s: periode,
        gain_re_m_s: gain.re,
        gain_im_m_s: gain.im,
        ..charge
    })
}

fn main() -> Result<(), Box<dyn Error>> {
    let usage = "echanges_p01 dossier_neuf 384|376 accord|longue|mur|aval8|desaccord";
    let args: Vec<_> = std::env::args().skip(1).collect();
    let [dossier, longueur, cas] = args.as_slice() else {
        return Err(usage.into());
    };
    let l: usize = longueur.parse()?;
    if !matches!(l, 384 | 376) {
        return Err(usage.into());
    }
    let periode = match cas.as_str() {
        "accord" | "longue" | "mur" => 6,
        "aval8" | "desaccord" => 8,
        _ => return Err(usage.into()),
    };
    let nz = l / 2;
    let loi = LoiDispersion::Ms92;
    let cuve = CuveDispersiveP01::selon_loi(loi, GRILLE, NX, nz, &vec![0.; NX * nz], None, RHO)?;
    let mut canal = CanalP01::nouveau(cuve)?;
    let reglage = generer(&canal, periode as f64)?;
    let sortie = match cas.as_str() {
        "mur" => BordP01::Mur,
        "longue" => BordP01::Charge {
            admittance_m_s: (G * GRILLE.profondeur_m).sqrt(),
        },
        "aval8" => canal.accord_normal(8.)?.bord(0.),
        _ => reglage.bord(0.),
    };
    let ra = canal.retour_normal(reglage.periode_s, reglage.bord(0.))?;
    let rb = canal.retour_normal(reglage.periode_s, sortie)?;
    let dir = Path::new(dossier);
    fs::create_dir(dir)?;
    let fichier = |nom: &str| File::create_new(dir.join(nom)).map(BufWriter::new);
    let mut series = fichier("sondes.csv")?;
    let mut bilans = fichier("bilans.csv")?;
    let mut meta = fichier("canal.csv")?;
    writeln!(
        meta,
        "modele;statut;longueur_m;cas;admittance_m_s;capacite_m;gain_re_m_s;gain_im_m_s;periode_s;r_amont_re;r_amont_im;r_aval_re;r_aval_im"
    )?;
    writeln!(
        meta,
        "{};{PROVENANCE};{l};{cas};{};{};{};{};{periode};{};{};{};{}",
        loi.identifiant(),
        reglage.admittance_m_s,
        reglage.capacite_m,
        reglage.gain_re_m_s,
        reglage.gain_im_m_s,
        ra.re,
        ra.im,
        rb.re,
        rb.im
    )?;
    meta.flush()?;
    println!("{l} m, {cas}, {reglage:?}, prévision amont {ra:?}, aval {rb:?}");
    writeln!(series, "temps_s;z_m;eta_gauche_m;eta_droite_m;q_m2_s")?;
    writeln!(
        bilans,
        "temps_s;volume_m3;energie_j;residu_relatif;iterations;amont_m3;aval_m3;amont_j;aval_j;commande_j;absorption_amont_j;absorption_aval_j;stock_amont_j;stock_aval_j;defaut_amont_m2_s;defaut_aval_m2_s"
    )?;
    let duree = 12 * periode;
    for n in 1..=(240 + duree) * 32 {
        let t = (n as f64 - 0.5) * GRILLE.dt_s;
        let rampe = 0.5 * (1. - (PI * (t / (6. * reglage.periode_s)).min(1.)).cos());
        let commande = reglage.commande_m2_s(t, 0.01 * rampe);
        let p = canal.avancer(reglage.bord(commande), sortie, None)?;
        let (a, b) = (p.amont, p.aval);
        let e = p.etat;
        let t = e.temps_s;
        writeln!(
            bilans,
            "{t};{};{};{};{};{};{};{};{};{};{};{};{};{};{};{}",
            e.anomalie_volume_m3,
            e.energie_j,
            e.residu_relatif,
            e.iterations,
            a.volume_sortant_m3,
            b.volume_sortant_m3,
            a.energie_sortante_j,
            b.energie_sortante_j,
            a.travail_commande_j,
            a.energie_absorbee_j,
            b.energie_absorbee_j,
            a.variation_stock_j,
            b.variation_stock_j,
            a.defaut_loi_m2_s,
            b.defaut_loi_m2_s
        )?;
        let eta = canal.cuve().eta_m();
        let q = canal.cuve().debits_m2_s();
        for i in 0..NX * nz {
            let j = i - i % NX;
            if eta[i] != eta[j] || q[i][0] != 0. || q[i][1] != q[j][1] {
                return Err("perte d'uniformité transverse".into());
            }
        }
        if [120., 240.]
            .iter()
            .any(|&debut| (debut..debut + duree as f64).contains(&t))
        {
            for debut in [208, 128, l - 72] {
                for dz in [0, 16, 32, 56, 4, 24, 40, 48, 64] {
                    let z = debut + dz;
                    let i = (z / 2 - 1) * NX;
                    writeln!(series, "{t};{z};{};{};{}", eta[i], eta[i + NX], q[i][1])?;
                }
            }
        }
    }
    series.flush()?;
    bilans.flush()?;
    Ok(())
}
