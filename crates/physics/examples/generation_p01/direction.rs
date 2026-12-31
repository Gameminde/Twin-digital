//! Banc P01.2e. Même session, pas, positions et fenêtres que generation_p01.
use super::{CYCLE, DT, N, SONDES, preparer_essai};
use lem_physics::bassin::Complexe;
use lem_physics::solveur_celeris::bilan::BancCeleris;
use lem_physics::solveur_celeris::bilan::direction::{
    SourceBanc, diagnostic_oblique, filtrer_sources, parametres_source,
};
use std::error::Error;
use std::f64::consts::TAU;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};

#[path = "axial.rs"]
pub(super) mod axial;

const FIT: usize = 12;
const P: usize = FIT + SONDES.len();
const IMAGES: usize = 128;
type Serie = Vec<[f64; P]>;
type Sortie<T> = Result<T, Box<dyn Error>>;

fn sondes_banc(banc: &BancCeleris) -> ([(usize, usize); P], [[f64; 2]; P]) {
    let s = banc.session();
    let indices = std::array::from_fn(|i| {
        if i < FIT {
            ([28, 36, 44][i % 3], [25, 32, 39, 48][i / 3])
        } else {
            let (_, x, z) = SONDES[i - FIT];
            (x, z)
        }
    });
    let pos = indices.map(|(x, z)| [s.x_min_m + x as f64 * s.dx_m, s.z_min_m + z as f64 * s.dz_m]);
    (indices, pos)
}

fn inscrire_fiche(dir: &Path, sources: &[SourceBanc], pos: &[[f64; 2]; P]) -> Sortie<()> {
    let mut f = File::create_new(dir.join("sources.csv"))?;
    writeln!(
        f,
        "famille;indice;frequence_hz;omega_rad_s;kx_rad_m;kz_rad_m;direction_deg;phase_rad;source_m_s"
    )?;
    for (i, c) in sources.iter().enumerate() {
        let (famille, id) = if c.liee {
            ("liee", i - 15)
        } else {
            ("libre", i + 10)
        };
        writeln!(
            f,
            "{famille};{id};{};{};{};{};{};{};{}",
            c.omega / TAU,
            c.omega,
            c.kx,
            c.kz,
            c.kx.atan2(c.kz).to_degrees(),
            c.phase_rad,
            c.debit_m_s
        )?;
    }
    let mut f = File::create_new(dir.join("positions.csv"))?;
    writeln!(f, "id;fonction;x_m;z_m")?;
    for (i, [x, z]) in pos.iter().enumerate() {
        let fonction = if i < FIT {
            "ajustement"
        } else {
            SONDES[i - FIT].0
        };
        writeln!(f, "S{:02};{fonction};{x};{z}", i + 1)?;
    }
    Ok(())
}

fn interpoler_champ(f: &mut impl Write, precedent: &[f32], actuel: &[f32], w: f64) -> Sortie<()> {
    // L'ordre de stockage est Z croissant, puis X. Exclure les cellules fantômes.
    for iz in 1..72 {
        for ix in 1..72 {
            let j = 73 * iz + ix;
            let a = f64::from(precedent[j]);
            let y = (a + w * (f64::from(actuel[j]) - a)) as f32;
            if !y.is_finite() {
                return Err("champ non fini".into());
            }
            f.write_all(&y.to_le_bytes())?;
        }
    }
    Ok(())
}

fn enregistrer_essai(dir: &Path, mut banc: BancCeleris, nom: &str) -> Sortie<Serie> {
    let (indices, _) = sondes_banc(&banc);
    let s = banc.session();
    if (s.nx, s.nz) != (73, 73)
        || (s.dx_m - 320. / 72.).abs() > 1e-12
        || (s.dz_m - s.dx_m).abs() > 1e-12
    {
        return Err("grille inattendue".into());
    }
    let lire = |b: &BancCeleris| indices.map(|(x, z)| f64::from(b.session().eta_rel[z * 73 + x]));
    let mut avant = lire(&banc);
    let mut serie = Serie::with_capacity(2 * N);
    let mut champ = if nom == "complet" {
        Some(BufWriter::new(File::create_new(dir.join("surface.f32"))?))
    } else {
        None
    };
    let mut memo = Vec::new();
    let mut images = 0;
    let mut pas_demandes = 0;
    while banc.session().temps_s < 3. * CYCLE {
        let capture = champ.is_some() && serie.len() >= 2 * N - IMAGES && serie.len() < 2 * N;
        if capture {
            memo.clone_from(&banc.session().eta_rel);
        }
        let t0 = banc.session().temps_s;
        let b = banc.avancer_banc(1)?;
        pas_demandes += 1;
        let apres = lire(&banc);
        if b.ecretages_surface != 0
            || b.corrections_rive != 0
            || b.max_defaut_brut_m3 > 0.01
            || b.sous_pas != pas_demandes
        {
            return Err("intégrité du pas à examiner".into());
        }
        let t = CYCLE + serie.len() as f64 * DT;
        if t <= b.temps_s && serie.len() < 2 * N {
            let dt = b.temps_s - t0;
            if t < t0 || dt <= 0. || dt > DT {
                return Err("interpolation hors intervalle".into());
            }
            let w = (t - t0) / dt;
            serie.push(std::array::from_fn(|j| {
                avant[j] + w * (apres[j] - avant[j])
            }));
            if capture {
                interpoler_champ(champ.as_mut().unwrap(), &memo, &banc.session().eta_rel, w)?;
                images += 1;
            }
        }
        avant = apres;
    }
    if let Some(mut f) = champ {
        f.flush()?;
        if images != IMAGES {
            return Err("champ tronqué".into());
        }
    }
    if serie.len() != 2 * N {
        return Err("cycle incomplet".into());
    }
    let mut f = BufWriter::new(File::create_new(dir.join(format!("{nom}.csv")))?);
    write!(f, "temps_s")?;
    for i in 1..=P {
        write!(f, ";S{i:02}_m")?;
    }
    writeln!(f)?;
    for (i, y) in serie.iter().enumerate() {
        write!(f, "{}", CYCLE + i as f64 * DT)?;
        for v in y {
            write!(f, ";{v}")?;
        }
        writeln!(f)?;
    }
    f.flush()?;
    Ok(serie)
}

fn harmonique_reseau(bloc: &[[f64; P]], h: usize) -> [Complexe; P] {
    let mut out = [Complexe::new(0., 0.); P];
    for (i, v) in bloc.iter().enumerate() {
        let p = Complexe::from_polar(2. / N as f64, -TAU * h as f64 * i as f64 / N as f64);
        for (a, y) in out.iter_mut().zip(v) {
            a.re += y * p.re;
            a.im += y * p.im;
        }
    }
    out
}

fn analyser_raies(
    f: &mut impl Write,
    nom: &str,
    serie: &Serie,
    sources: &[SourceBanc],
    pos: &[[f64; 2]; P],
    seule: Option<usize>,
) -> Sortie<()> {
    for (i, source) in sources[..15].iter().enumerate() {
        if seule.is_some_and(|k| k != i) {
            continue;
        }
        let h = i + 10;
        let a = harmonique_reseau(&serie[..N], h);
        let b = harmonique_reseau(&serie[N..], h);
        let q = diagnostic_oblique(pos, FIT, &a, &b, source.kx, source.kz)?;
        let amplitudes = if let Some([inc, ret]) = q.amplitudes {
            format!(
                "{};{};{}",
                inc.module(),
                ret.module(),
                100. * ret.module() / inc.module()
            )
        } else {
            ";;".to_owned()
        };
        writeln!(
            f,
            "{nom};{h};{};{};{};{};{};{};{amplitudes};{}",
            h as f64 / CYCLE,
            b[FIT + 1].module(),
            q.determinant,
            100. * q.residu,
            100. * q.prediction,
            100. * q.derive,
            q.refus.join("+")
        )?;
    }
    Ok(())
}

fn comparer_signaux(dir: &Path, somme: &Serie, libres: &Serie, complet: &Serie) -> Sortie<()> {
    let mut f = File::create_new(dir.join("comparaison.csv"))?;
    writeln!(
        f,
        "sonde;debut_s;hm0_somme_m;hm0_libres_m;hm0_complet_m;rms_libres_moins_somme_m;rms_complet_moins_libres_m"
    )?;
    for debut in [0, N] {
        let bande = |s: &Serie| -> [f64; P] {
            let mut m = [0.; P];
            for h in 10..=24 {
                let a = harmonique_reseau(&s[debut..debut + N], h);
                for j in 0..P {
                    m[j] += a[j].norme2() / 2.;
                }
            }
            m.map(|v| 4. * v.sqrt())
        };
        let [s, l, c] = [somme, libres, complet].map(bande);
        for j in 0..P {
            let rms = |a: &Serie, b: &Serie| {
                ((debut..debut + N)
                    .map(|i| (a[i][j] - b[i][j]).powi(2))
                    .sum::<f64>()
                    / N as f64)
                    .sqrt()
            };
            writeln!(
                f,
                "S{:02};{};{};{};{};{};{}",
                j + 1,
                CYCLE + debut as f64 * DT,
                s[j],
                l[j],
                c[j],
                rms(libres, somme),
                rms(complet, libres)
            )?;
        }
    }
    Ok(())
}

pub(super) fn protocole_direction(dir: PathBuf) -> Sortie<()> {
    fs::create_dir(&dir)?;
    let banc = preparer_essai()?;
    let (_, pos) = sondes_banc(&banc);
    let sources = parametres_source(&banc);
    if sources.iter().filter(|v| !v.liee).count() != 15
        || sources
            .iter()
            .take(15)
            .enumerate()
            .any(|(i, v)| (v.omega / TAU - (10 + i) as f64 / CYCLE).abs() > 1e-7)
    {
        return Err("fréquences de référence modifiées".into());
    }
    inscrire_fiche(&dir, &sources, &pos)?;
    let mut f = File::create_new(dir.join("diagnostic.csv"))?;
    writeln!(
        f,
        "cas;harmonique;frequence_hz;amplitude_centre_m;det_normalise;residu_pct;prediction_pct;intercycles_pct;incident_m;retour_m;kr_pct;refus"
    )?;
    let complet = enregistrer_essai(&dir, banc, "complet")?;
    analyser_raies(&mut f, "complet", &complet, &sources, &pos, None)?;
    let libres = enregistrer_essai(&dir, filtrer_sources(preparer_essai()?, None)?, "libres")?;
    analyser_raies(&mut f, "libres", &libres, &sources, &pos, None)?;
    let mut somme = vec![[0.; P]; 2 * N];
    for i in 0..15 {
        let nom = format!("raie_{}", 10 + i);
        eprintln!("{nom} : {}/15", i + 1);
        let seule = enregistrer_essai(&dir, filtrer_sources(preparer_essai()?, Some(i))?, &nom)?;
        analyser_raies(&mut f, &nom, &seule, &sources, &pos, Some(i))?;
        for (v, y) in somme.iter_mut().zip(seule) {
            for j in 0..P {
                v[j] += y[j];
            }
        }
    }
    analyser_raies(&mut f, "somme", &somme, &sources, &pos, None)?;
    comparer_signaux(&dir, &somme, &libres, &complet)
}

pub(super) fn protocole_lateral(dir: PathBuf) -> Sortie<()> {
    use lem_physics::solveur_celeris::bilan::direction::retirer_amortissement_x;
    fs::create_dir(&dir)?;
    let reference = preparer_essai()?;
    let (_, pos) = sondes_banc(&reference);
    let sources = parametres_source(&reference);
    inscrire_fiche(&dir, &sources, &pos)?;
    let mut f = File::create_new(dir.join("diagnostic.csv"))?;
    writeln!(
        f,
        "cas;harmonique;frequence_hz;amplitude_centre_m;det_normalise;residu_pct;prediction_pct;intercycles_pct;incident_m;retour_m;kr_pct;refus"
    )?;
    for h in [16, 15, 17] {
        for avec in [true, false] {
            let nom = format!("{}_{}", if avec { "avec" } else { "sans" }, h);
            eprintln!("{nom}");
            let b = filtrer_sources(preparer_essai()?, Some(h - 10))?;
            let banc = if avec { b } else { retirer_amortissement_x(b)? };
            let serie = enregistrer_essai(&dir, banc, &nom)?;
            analyser_raies(&mut f, &nom, &serie, &sources, &pos, Some(h - 10))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use lem_physics::bassin::ClapotisPartielOblique;

    #[test]
    fn essai_oblique_connu() {
        let banc = preparer_essai().unwrap();
        let (_, p) = sondes_banc(&banc);
        for angle in [-14., 0., 16.] {
            let vagues = ClapotisPartielOblique::nouveau(0.06, 8., 10., 0.34, 1.19, angle).unwrap();
            let bloc: Serie = (0..N)
                .map(|i| p.map(|[x, z]| vagues.elevation(z, x, i as f64 * DT)))
                .collect();
            let y = harmonique_reseau(&bloc, 16);
            let q = diagnostic_oblique(&p, FIT, &y, &y, vagues.k_y, vagues.k_x).unwrap();
            let [a, b] = q.amplitudes.unwrap();
            assert!(a.sub(Complexe::new(0.03, 0.)).module() < 1e-12);
            assert!(b.sub(Complexe::from_polar(0.03 * 0.34, -1.19)).module() < 1e-12);
            assert!(q.prediction < 1e-11 && q.residu < 1e-11);
            if angle != 0. {
                assert!(
                    diagnostic_oblique(&p, FIT, &y, &y, -vagues.k_y, vagues.k_x)
                        .unwrap()
                        .amplitudes
                        .is_none()
                );
            }
        }
    }

    #[test]
    fn espacement_singulier() {
        let y = [Complexe::new(0.01, 0.); 4];
        let p = [[0., 0.], [1., 0.], [2., 0.], [0., 2.]];
        assert!(diagnostic_oblique(&p, 3, &y, &y, 0., 1.).is_err());
        let p = [[0., 0.], [1., 1.], [2., 2.], [0., 3.]];
        assert!(diagnostic_oblique(&p, 3, &y, &y, 0., TAU / 2.).is_err());
        assert!(diagnostic_oblique(&p, 3, &y, &y, 0., 0.).is_err());
        assert!(diagnostic_oblique(&p, 3, &y, &y, f64::NAN, 1.).is_err());
        assert!(diagnostic_oblique(&p, 4, &y, &y, 0., 1.).is_err());
    }

    #[test]
    fn signal_incompatible() {
        let p = [[0., 0.], [1., 1.], [2., 2.], [0., 3.]];
        let mut y = p.map(|[_, z]| Complexe::from_polar(0.01, -z));
        let ancien = y;
        y[3] = Complexe::new(0., 0.);
        let d = diagnostic_oblique(&p, 3, &ancien, &y, 0., 1.).unwrap();
        assert!(d.amplitudes.is_none() && d.refus.contains(&"prediction"));
        let nul = [Complexe::new(0., 0.); 4];
        assert!(
            diagnostic_oblique(&p, 3, &nul, &nul, 0., 1.)
                .unwrap()
                .refus
                .contains(&"incident_faible")
        );
        y[3].re = f64::NAN;
        assert!(diagnostic_oblique(&p, 3, &y, &y, 0., 1.).is_err());
    }

    #[test]
    fn uniformite_apres_retrait() {
        use lem_physics::solveur_celeris::bilan::direction::retirer_amortissement_x;
        let mut temoin = filtrer_sources(preparer_essai().unwrap(), Some(6)).unwrap();
        let mut modifie =
            retirer_amortissement_x(filtrer_sources(preparer_essai().unwrap(), Some(6)).unwrap())
                .unwrap();
        assert_eq!(temoin.session().dt_s, modifie.session().dt_s);
        assert_eq!(
            parametres_source(&temoin)[0].debit_m_s,
            parametres_source(&modifie)[0].debit_m_s
        );
        temoin.avancer_banc(100).unwrap();
        modifie.avancer_banc(100).unwrap();
        assert_ne!(temoin.session().eta_rel, modifie.session().eta_rel);
        assert!(modifie.session().eta_rel.iter().any(|x| x.abs() > 0.001));
        for ligne in modifie.session().eta_rel.chunks_exact(73).skip(1).take(71) {
            assert!(ligne[1..72].iter().all(|&v| v == ligne[36]));
        }
        assert!(retirer_amortissement_x(temoin).is_err());
        assert!(retirer_amortissement_x(preparer_essai().unwrap()).is_err());
    }

    #[test]
    fn variantes_sans_gain() {
        let original = parametres_source(&preparer_essai().unwrap());
        for i in 0..15 {
            let b = filtrer_sources(preparer_essai().unwrap(), Some(i)).unwrap();
            let v = parametres_source(&b);
            assert_eq!(v.len(), 1);
            assert_eq!(v[0].debit_m_s, original[i].debit_m_s);
            assert_eq!(v[0].phase_rad, original[i].phase_rad);
        }
        assert!(filtrer_sources(preparer_essai().unwrap(), Some(15)).is_err());
        let mut b = preparer_essai().unwrap();
        b.avancer_banc(1).unwrap();
        assert!(filtrer_sources(b, None).is_err());
    }
}
