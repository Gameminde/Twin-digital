//! [C] P01.2g. Profil complet de la raie 16 à incidence normale.
use super::*;
use lem_physics::solveur_celeris::bilan::direction::axial::{
    CasAxial::{self, *},
    geometrie_axiale, preparer_axial,
};

const ESSAIS: [(&str, CasAxial); 8] = [
    ("temoin", Temoin),
    ("demi_pas", DemiPas),
    ("intermediaire", Intermediaire),
    ("fin", Fin),
    ("eloigne", BordsEloignes),
    ("extension", Extension),
    ("eponges", EpongesLarges),
    ("source", SourceLarge),
];

fn lire_axe(banc: &BancCeleris, valeurs: &mut [[f64; 2]]) -> Sortie<()> {
    let s = banc.session();
    for (j, y) in valeurs.iter_mut().enumerate() {
        let i = (j + 1) * s.nx;
        for (dest, champ) in y.iter_mut().zip([&s.eta_rel, &s.pz]) {
            let centre = champ[i + s.nx / 2];
            if !centre.is_finite() || champ[i + 1..i + s.nx - 1].iter().any(|&v| v != centre) {
                return Err("profil non uniforme en X ou non fini".into());
            }
            *dest = centre.into();
        }
    }
    Ok(())
}

fn axe_interpole(profil: &[[f64; 2]], dz: f64, z: f64) -> f64 {
    let u = z / dz + (profil.len() - 1) as f64 / 2.;
    let i = u.round();
    if (u - i).abs() < 1e-10 {
        return profil[i as usize][0];
    }
    let j = u.floor() as usize;
    profil[j][0] + u.fract() * (profil[j + 1][0] - profil[j][0])
}

fn echantillon_axial(
    dir: &Path,
    nom: &str,
    mut banc: BancCeleris,
    pos: &[[f64; 2]; P],
    fiche: &mut impl Write,
) -> Sortie<Serie> {
    let geo = geometrie_axiale(&banc);
    let m = geo.len();
    let s = banc.session();
    let dz = s.dz_m;
    let dt = s.dt_s;
    let source = parametres_source(&banc)[0];
    let mut grille = BufWriter::new(File::create_new(dir.join(format!("{nom}_grille.csv")))?);
    writeln!(grille, "z_m;gauss;amortissement_s_inv;viscosite_m2_s")?;
    for [z, g, a, v] in geo {
        writeln!(grille, "{z};{g};{a};{v}")?;
    }
    grille.flush()?;
    let mut brut = BufWriter::new(File::create_new(dir.join(format!("{nom}_axe.csv")))?);
    write!(brut, "temps_s")?;
    for j in 1..=m {
        write!(brut, ";eta_{j}_m;qz_{j}_m2_s")?;
    }
    writeln!(brut)?;
    let mut sondes = BufWriter::new(File::create_new(dir.join(format!("{nom}.csv")))?);
    write!(sondes, "temps_s")?;
    for j in 1..=P {
        write!(sondes, ";S{j:02}_m")?;
    }
    writeln!(sondes)?;
    let mut avant = vec![[0.; 2]; m];
    let mut apres = avant.clone();
    let mut profil = avant.clone();
    let mut serie = Serie::with_capacity(2 * N);
    let mut pas = 0;
    while banc.session().temps_s < 3. * CYCLE {
        let t0 = banc.session().temps_s;
        let b = banc.avancer_banc(1)?;
        pas += 1;
        if b.ecretages_surface != 0
            || b.corrections_rive != 0
            || b.max_defaut_brut_m3 > 0.01
            || b.sous_pas != pas
            || b.temps_s <= t0
            || b.temps_s - t0 > DT
        {
            return Err("intégrité du banc axial".into());
        }
        lire_axe(&banc, &mut apres)?;
        let t = CYCLE + serie.len() as f64 * DT;
        if t <= b.temps_s && serie.len() < 2 * N {
            if t < t0 {
                return Err("instant hors intervalle".into());
            }
            let w = (t - t0) / (b.temps_s - t0);
            write!(brut, "{t}")?;
            for j in 0..m {
                profil[j] = std::array::from_fn(|k| avant[j][k] + w * (apres[j][k] - avant[j][k]));
                write!(brut, ";{};{}", profil[j][0], profil[j][1])?;
            }
            writeln!(brut)?;
            // L'égalité transverse est vérifiée à chaque pas, y compris hors axe.
            let lectures = pos.map(|[_, z]| axe_interpole(&profil, dz, z));
            write!(sondes, "{t}")?;
            for v in lectures {
                write!(sondes, ";{v}")?;
            }
            writeln!(sondes)?;
            serie.push(lectures);
        }
        std::mem::swap(&mut avant, &mut apres);
    }
    if serie.len() != 2 * N {
        return Err("cycle incomplet".into());
    }
    brut.flush()?;
    sondes.flush()?;
    let b = banc.bilan()?;
    writeln!(
        fiche,
        "{nom};{m};{dz};{};{pas};{};{};{};{};{};{}",
        f64::from(dt),
        source.omega,
        source.kz,
        source.phase_rad,
        source.debit_m_s,
        b.max_defaut_brut_m3,
        b.max_residu_m3
    )?;
    Ok(serie)
}

pub(crate) fn protocole_axial(dir: PathBuf) -> Sortie<()> {
    fs::create_dir(&dir)?;
    let reference = preparer_essai()?;
    let (_, pos) = sondes_banc(&reference);
    let sources = parametres_source(&reference);
    inscrire_fiche(&dir, &sources, &pos)?;
    let mut fiche = File::create_new(dir.join("essais.csv"))?;
    writeln!(
        fiche,
        "cas;nz_physique;dz_m;dt_s;pas;omega_rad_s;kz_rad_m;phase_rad;source_m_s;defaut_max_m3;residu_max_m3"
    )?;
    let mut f = File::create_new(dir.join("diagnostic.csv"))?;
    writeln!(
        f,
        "cas;harmonique;frequence_hz;amplitude_centre_m;det_normalise;residu_pct;prediction_pct;intercycles_pct;incident_m;retour_m;kr_pct;refus"
    )?;
    for (nom, cas) in ESSAIS {
        eprintln!("{nom}");
        let banc = preparer_axial(preparer_essai()?, cas)?;
        let serie = echantillon_axial(&dir, nom, banc, &pos, &mut fiche)?;
        analyser_raies(&mut f, nom, &serie, &sources, &pos, Some(6))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn noeuds_et_faces_fixes() {
        let r = preparer_essai().unwrap();
        let dt = r.session().dt_s;
        let dz = r.session().dz_m;
        let source = parametres_source(&r)[6];
        for (_, cas) in ESSAIS {
            let b = preparer_axial(preparer_essai().unwrap(), cas).unwrap();
            let s = b.session();
            let extension = match cas {
                BordsEloignes | SourceLarge => 12. * dz,
                Extension | EpongesLarges => 18. * s.dz_m,
                _ => 0.,
            };
            assert!((s.z_max_m - 0.5 * s.dz_m - 35.5 * dz - extension).abs() < 1e-10);
            assert!((s.x_max_m - 0.5 * s.dx_m - 35.5 * dz).abs() < 1e-10);
            assert_eq!(s.dt_s, if matches!(cas, Temoin) { dt } else { dt * 0.5 });
            let c = parametres_source(&b);
            assert_eq!(c.len(), 1);
            assert_eq!(
                [c[0].omega, c[0].kz, c[0].phase_rad, c[0].debit_m_s],
                [source.omega, source.kz, source.phase_rad, source.debit_m_s]
            );
            let profil: Vec<_> = geometrie_axiale(&b).iter().map(|q| [q[0], 0.]).collect();
            for [_, z] in sondes_banc(&r).1 {
                assert!((axe_interpole(&profil, s.dz_m, z) - z).abs() < 1e-11);
            }
        }
    }

    #[test]
    fn sans_16_reproduit() {
        use lem_physics::solveur_celeris::bilan::direction::retirer_amortissement_x;
        let mut a =
            retirer_amortissement_x(filtrer_sources(preparer_essai().unwrap(), Some(6)).unwrap())
                .unwrap();
        let mut b = preparer_axial(preparer_essai().unwrap(), Temoin).unwrap();
        a.avancer_banc(70).unwrap();
        b.avancer_banc(70).unwrap();
        assert_eq!(a.session().eta_rel, b.session().eta_rel);
        assert_eq!(a.session().pz, b.session().pz);
        assert!(a.session().eta_rel.iter().any(|v| v.abs() > 1e-6));
    }
}
