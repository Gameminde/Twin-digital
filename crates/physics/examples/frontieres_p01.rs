//! Export P01.2h. Un répertoire neuf, une série par calcul et une synthèse ordonnée.
use lem_physics::solveur_celeris::bilan::onde_normale::{
    AMPLITUDE_M,
    frontieres::{
        EssaiFrontiere, MesureFrontiere, POSITIONS_M, calculer_frontiere, calculer_trajet,
        matrice_attente, matrice_fine_six_secondes, matrice_frontieres, matrice_trajet,
    },
};
use std::{
    error::Error,
    fs,
    io::{BufWriter, Write},
    path::Path,
};

fn ecrire_frontiere(dir: &Path, essai: EssaiFrontiere) -> Result<String, Box<dyn Error>> {
    enregistrer_frontiere(
        dir,
        &essai.identifiant_frontiere(),
        POSITIONS_M,
        calculer_frontiere(essai)?,
    )
}

fn enregistrer_frontiere(
    dir: &Path,
    nom: &str,
    positions: [f64; 9],
    m: MesureFrontiere,
) -> Result<String, Box<dyn Error>> {
    let mut f = BufWriter::new(fs::File::create_new(dir.join(format!("{nom}.csv")))?);
    write!(f, "temps_s")?;
    for d in positions {
        write!(f, ";eta_{d}_m;q_{d}_m2_s")?;
    }
    writeln!(f)?;
    for e in &m.signaux {
        write!(f, "{}", e.temps_s)?;
        for (eta, q) in e.eta_m.iter().zip(e.q_m2_s) {
            write!(f, ";{eta};{q}")?;
        }
        writeln!(f)?;
    }
    f.flush()?;
    let o = m.onde;
    let b = m.bilan;
    let mut refus = o.refus;
    let valeurs = if let (Some([a, r]), Some(dq)) = (o.amplitudes, m.ecart_debit) {
        let kr = r.module() / a.module();
        let phase = r.mul(a.conj());
        let angle = phase.im.atan2(phase.re).to_degrees();
        if dq > 0.05 {
            refus.push("debit");
        }
        if m.miroir {
            if (kr - 1.).abs() > 0.05 {
                refus.push("amplitude_mur");
            }
            if angle.abs() > 5. {
                refus.push("phase_mur");
            }
        } else if kr > 0.05 {
            refus.push("retour");
        }
        if (a.module() / AMPLITUDE_M - 1.).abs() > 0.05 {
            refus.push("incident");
        }
        format!("{};{};{};{};{kr};{angle};{dq}", a.re, a.im, r.re, r.im)
    } else {
        ";;;;;;".to_owned()
    };
    let etat = if refus.is_empty() {
        "ok".to_owned()
    } else {
        refus.join("|")
    };
    Ok(format!(
        "{nom};{};{};{};{};{};{};{};{};{};{};{};{valeurs};{};{};{};{};{};{};{};{};{};{etat}",
        m.periode_s,
        m.dz_m,
        m.k_rad_m,
        m.longueur_m,
        m.amont_m,
        m.aval_m,
        u8::from(m.miroir),
        o.determinant,
        o.residu,
        o.prediction,
        o.derive,
        b.sous_pas,
        b.volume_initial_m3,
        b.volume_m3,
        b.sortie_sud_m3,
        b.sortie_nord_m3,
        b.generateur_m3,
        b.eponge_m3,
        b.max_defaut_brut_m3,
        b.variation_non_attribuee_j()
    ))
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = std::env::args_os().skip(1);
    // La grille fine active déjà le parallélisme interne du solveur.
    let (essais, simultanes, attente, dir) = match args.next() {
        Some(option) if option == "--attente" => (matrice_attente(), 1, Some(240), args.next()),
        Some(option) if option == "--trajet" => (matrice_trajet(), 1, Some(120), args.next()),
        Some(option) if option == "--fin-6s" => (matrice_fine_six_secondes(), 1, None, args.next()),
        chemin => (matrice_frontieres(), 3, None, chemin),
    };
    let dir = dir.ok_or("répertoire de sortie requis")?;
    if args.next().is_some() {
        return Err("usage : frontieres_p01 [--fin-6s | --trajet | --attente] sortie".into());
    }
    let dir = Path::new(&dir);
    fs::create_dir(dir)?;
    let mut lignes = String::from(
        "cas;periode_s;dz_m;k_rad_m;longueur_m;amont_m;aval_m;miroir;determinant;residu;prediction;derive;incident_re_m;incident_im_m;retour_re_m;retour_im_m;kr;phase_deg;ecart_debit;pas;initial_m3;final_m3;sud_m3;nord_m3;source_m3;eponge_m3;defaut_max_m3;non_attribue_j;controle\n",
    );
    // Calculs indépendants, trois au plus, sans modifier le parallélisme du solveur.
    for lot in essais.chunks(simultanes) {
        if let Some(secondes) = attente {
            for &essai in lot {
                let phases = [("mobile", false), ("fixe", true)];
                for &(phase, fixe) in &phases[..if secondes == 120 { 2 } else { 1 }] {
                    let reseaux = calculer_trajet(essai, fixe, secondes)?;
                    for (suffixe, (positions, m)) in
                        ["amont", "historique", "proche"].into_iter().zip(reseaux)
                    {
                        let nom = format!("{}_{phase}_{suffixe}", essai.identifiant_frontiere());
                        lignes.push_str(&enregistrer_frontiere(dir, &nom, positions, m)?);
                        lignes.push('\n');
                    }
                    println!("{} {phase}", essai.identifiant_frontiere());
                }
            }
            continue;
        }
        std::thread::scope(|scope| -> Result<(), Box<dyn Error>> {
            let jobs: Vec<_> = lot
                .iter()
                .map(|&essai| {
                    scope.spawn(move || {
                        ecrire_frontiere(dir, essai)
                            .map_err(|e| format!("{} : {e}", essai.identifiant_frontiere()))
                    })
                })
                .collect();
            for job in jobs {
                let ligne = job.join().expect("calcul interrompu")?;
                println!("{ligne}");
                lignes.push_str(&ligne);
                lignes.push('\n');
            }
            Ok(())
        })?;
    }
    fs::write(dir.join("synthese.csv"), lignes)?;
    Ok(())
}
