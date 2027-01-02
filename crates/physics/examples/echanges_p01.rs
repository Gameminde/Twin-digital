//! Canal normal : bilan des ports, sondes et témoin désaccordé.
//! Le contrôle séparé est dans scripts/analysis/check_echanges_p01.py.
use lem_physics::{
    G,
    bassin::Complexe,
    dispersion_p01::{
        AccordP01, BordP01, CanalP01, CanalRepartiP01, CommandeRepartieP01, CuveDispersiveP01,
        Discretisation, LoiDispersion, PROVENANCE,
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

enum Banc {
    Ponctuel(CanalP01, AccordP01, BordP01),
    Reparti(CanalRepartiP01, CommandeRepartieP01),
}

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
    let usage = "echanges_p01 dossier_neuf 384|376 accord|longue|mur|aval8|desaccord|reparti{5,6,8,10}|miroir{5,6,8,10}";
    let args: Vec<_> = std::env::args().skip(1).collect();
    let [dossier, longueur, cas] = args.as_slice() else {
        return Err(usage.into());
    };
    let l: usize = longueur.parse()?;
    if !matches!(l, 384 | 376) {
        return Err(usage.into());
    }
    let reparti = cas
        .strip_prefix("reparti")
        .or_else(|| cas.strip_prefix("miroir"));
    let periode = match (cas.as_str(), reparti) {
        ("accord" | "longue" | "mur", _) => 6,
        ("aval8" | "desaccord", _) => 8,
        (_, Some(t @ ("5" | "6" | "8" | "10"))) => t.parse()?,
        _ => return Err(usage.into()),
    };
    let nz = l / 2;
    let loi = LoiDispersion::Ms92;
    let cuve = CuveDispersiveP01::selon_loi(loi, GRILLE, NX, nz, &vec![0.; NX * nz], None, RHO)?;
    let mut banc = if reparti.is_some() {
        let canal = CanalRepartiP01::nouveau(cuve, cas.starts_with("miroir"))?;
        let onde = canal.commande_normale(periode as f64)?;
        Banc::Reparti(canal, onde)
    } else {
        let canal = CanalP01::nouveau(cuve)?;
        let reglage = generer(&canal, periode as f64)?;
        let sortie = match cas.as_str() {
            "mur" => BordP01::Mur,
            "longue" => BordP01::Charge {
                admittance_m_s: (G * GRILLE.profondeur_m).sqrt(),
            },
            "aval8" => canal.accord_normal(8.)?.bord(0.),
            _ => reglage.bord(0.),
        };
        Banc::Ponctuel(canal, reglage, sortie)
    };
    let dir = Path::new(dossier);
    fs::create_dir(dir)?;
    let fichier = |nom: &str| File::create_new(dir.join(nom)).map(BufWriter::new);
    let mut series = fichier("sondes.csv")?;
    let mut bilans = fichier("bilans.csv")?;
    let mut meta = fichier("canal.csv")?;
    let (champs, y, parametre, re, im, ra, rb) = match &banc {
        Banc::Ponctuel(c, reglage, sortie) => (
            "admittance_m_s;capacite_m",
            reglage.admittance_m_s,
            reglage.capacite_m,
            reglage.gain_re_m_s,
            reglage.gain_im_m_s,
            c.retour_normal(reglage.periode_s, reglage.bord(0.))?,
            c.retour_normal(reglage.periode_s, *sortie)?,
        ),
        Banc::Reparti(c, onde) => {
            let mut profil = fichier("poids.csv")?;
            writeln!(profil, "z_m;poids")?;
            for (i, p) in c.poids_amont().iter().enumerate() {
                writeln!(profil, "{};{p}", (i as f64 + 0.5) * GRILLE.dz_m)?;
            }
            profil.flush()?;
            let r = Complexe::new(onde.retour_amplitude, 0.);
            (
                "celerite_m_s;relaxation_s",
                (G * GRILLE.profondeur_m).sqrt(),
                c.relaxation_s(),
                onde.gain_re_m_s,
                onde.gain_im_m_s,
                r,
                if cas.starts_with("miroir") {
                    Complexe::new(1., 0.)
                } else {
                    r
                },
            )
        }
    };
    writeln!(
        meta,
        "modele;statut;longueur_m;cas;{champs};gain_re_m_s;gain_im_m_s;periode_s;r_amont_re;r_amont_im;r_aval_re;r_aval_im"
    )?;
    writeln!(
        meta,
        "{};{PROVENANCE};{l};{cas};{y};{parametre};{re};{im};{periode};{};{};{};{}",
        loi.identifiant(),
        ra.re,
        ra.im,
        rb.re,
        rb.im
    )?;
    meta.flush()?;
    println!("{l} m, {cas}, prévision amont {ra:?}, aval {rb:?}");
    let supplement = if reparti.is_some() {
        ";q_precedent_m2_s;q_suivant_m2_s;volume_amont_m3"
    } else {
        ""
    };
    writeln!(
        series,
        "temps_s;z_m;eta_gauche_m;eta_droite_m;q_m2_s{supplement}"
    )?;
    writeln!(
        bilans,
        "temps_s;volume_m3;energie_j;residu_relatif;iterations;amont_m3;aval_m3;amont_j;aval_j;commande_j;absorption_amont_j;absorption_aval_j;stock_amont_j;stock_aval_j;defaut_amont_m2_s;defaut_aval_m2_s"
    )?;
    let duree = 12 * periode;
    for n in 1..=(240 + duree) * 32 {
        let t = (n as f64 - 0.5) * GRILLE.dt_s;
        let rampe = 0.5 * (1. - (PI * (t / (6. * periode as f64)).min(1.)).cos());
        let (p, cuve) = match &mut banc {
            Banc::Ponctuel(c, onde, sortie) => {
                let commande = onde.commande_m2_s(t, 0.01 * rampe);
                (c.avancer(onde.bord(commande), *sortie, None)?, c.cuve())
            }
            Banc::Reparti(c, onde) => (c.avancer(onde.commande_m2_s(t, 0.01 * rampe))?, c.cuve()),
        };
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
        let eta = cuve.eta_m();
        let q = cuve.debits_m2_s();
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
                    write!(series, "{t};{z};{};{};{}", eta[i], eta[i + NX], q[i][1])?;
                    if reparti.is_some() {
                        let volume = eta[..i + NX].iter().sum::<f64>() * GRILLE.dx_m * GRILLE.dz_m;
                        write!(series, ";{};{};{volume}", q[i - NX][1], q[i + NX][1])?;
                    }
                    writeln!(series)?;
                }
            }
        }
    }
    series.flush()?;
    bilans.flush()?;
    Ok(())
}
