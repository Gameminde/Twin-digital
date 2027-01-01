//! P01.2h : témoins ouverts et miroir sur le même canal plan que P01.2d.
//! Hors site. Le miroir ne peut être activé que sur ce banc initialement au repos.
use super::super::direction::{OndeSeparee, diagnostic_oblique};
use super::absorption::{CasAbsorption, matrice_absorption};
use super::{
    BancCeleris, BilanCeleris, Complexe, ErreurDomaine, PERIODES_BLOC, PROFONDEUR_M, TAU, erreur,
    monter_banc, resoudre_k,
};

pub const POSITIONS_M: [f64; 9] = [208., 224., 240., 264., 212., 232., 248., 256., 272.];
const N: usize = POSITIONS_M.len();
// Les deux grilles doivent rester carrées après arrondi du nombre de lignes.
const DECALAGE_M: f64 = -8.;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum LimiteAval {
    Ouvert,
    AmontCourt,
    AvalCourt,
    OuvertDecale,
    Mur,
    MurDecale,
}

#[derive(Clone, Copy, Debug)]
pub struct EssaiFrontiere {
    base: CasAbsorption,
    variante: LimiteAval,
}

impl EssaiFrontiere {
    pub fn identifiant_frontiere(self) -> String {
        let suffixe = match self.variante {
            LimiteAval::Ouvert => "ouvert",
            LimiteAval::AmontCourt => "amont_court",
            LimiteAval::AvalCourt => "aval_court",
            LimiteAval::OuvertDecale => "ouvert_376",
            LimiteAval::Mur => "mur",
            LimiteAval::MurDecale => "mur_376",
        };
        format!("{}_{suffixe}", self.base.identifiant())
    }
}

pub fn matrice_frontieres() -> Vec<EssaiFrontiere> {
    use LimiteAval::*;
    let mut essais = Vec::new();
    let references = matrice_absorption();
    for t in [6, 8, 10] {
        for x in [64, 96] {
            let id = format!("t{t}_x{x}_e2");
            let base = *references
                .iter()
                .find(|c| c.identifiant() == id)
                .expect("référence P01.2d");
            for variante in [Ouvert, AmontCourt, AvalCourt, OuvertDecale, Mur, MurDecale] {
                essais.push(EssaiFrontiere { base, variante });
            }
        }
    }
    essais
}

/// Même protocole que P01.2h, mais sur la troisième grille P01.2d à 6 s.
pub fn matrice_fine_six_secondes() -> Vec<EssaiFrontiere> {
    use LimiteAval::*;
    let base = matrice_absorption()
        .into_iter()
        .find(|cas| cas.identifiant() == "t6_x128_e2")
        .expect("référence fine P01.2d");
    [Ouvert, AmontCourt, AvalCourt, OuvertDecale, Mur, MurDecale]
        .into_iter()
        .map(|variante| EssaiFrontiere { base, variante })
        .collect()
}

pub struct EchantillonFrontiere {
    pub temps_s: f64,
    pub eta_m: [f64; N],
    pub q_m2_s: [f64; N],
}

pub struct MesureFrontiere {
    pub periode_s: f64,
    pub dz_m: f64,
    pub k_rad_m: f64,
    pub longueur_m: f64,
    pub amont_m: f64,
    pub aval_m: f64,
    pub miroir: bool,
    pub signaux: Vec<EchantillonFrontiere>,
    pub onde: OndeSeparee,
    pub ecart_debit: Option<f64>,
    pub bilan: BilanCeleris,
}

fn ajouter_paroi_aval(banc: &mut BancCeleris) {
    let s = &mut banc.session;
    s.miroir_aval = true;
    // Thomas en Z porte sur l'incrément de débit. Éliminer l'inconnue
    // fantôme impaire (-delta q_n) ajoute c à la dernière diagonale.
    // Les pivots précédents restent identiques, la ligne fantôme est découplée.
    let n = s.nz - 2;
    for col in &mut s.thomas_colonnes_z {
        let c = -col.a_sub[n];
        col.inv_denom[n] = 1. / (1. + 3. * c + c * col.c_prime[n - 1]);
        col.c_prime[n] = 0.;
    }
}

fn echantillon_frontiere(banc: &BancCeleris) -> Result<EchantillonFrontiere, ErreurDomaine> {
    let s = banc.session();
    let mut eta_m = [0.; N];
    let mut q_m2_s = [0.; N];
    for (j, d) in POSITIONS_M.into_iter().enumerate() {
        let z = (d + s.dz_m / 2.) / s.dz_m;
        let i = z.floor() as usize;
        for (champ, cible) in [(&s.eta_rel, &mut eta_m), (&s.pz, &mut q_m2_s)] {
            let mut valeurs = [0.; 2];
            for (offset, valeur) in valeurs.iter_mut().enumerate() {
                let ligne = (i + offset) * s.nx;
                let bande = &champ[ligne + 1..ligne + s.nx - 1];
                if bande.iter().any(|&v| v != bande[0]) {
                    return Err(erreur("transverse", d, "champ non uniforme en X"));
                }
                *valeur = f64::from(bande[0]);
            }
            cible[j] = valeurs[0] + z.fract() * (valeurs[1] - valeurs[0]);
        }
    }
    Ok(EchantillonFrontiere {
        temps_s: s.temps_s,
        eta_m,
        q_m2_s,
    })
}

fn projeter_frontiere(bloc: &[EchantillonFrontiere], periode: f64) -> [[Complexe; N]; 2] {
    let mut somme = [[Complexe::new(0., 0.); N]; 2];
    for e in bloc {
        let poids = Complexe::from_polar(2. / bloc.len() as f64, -TAU * e.temps_s / periode);
        for (acc, valeurs) in somme.iter_mut().zip([e.eta_m, e.q_m2_s]) {
            for (v, y) in acc.iter_mut().zip(valeurs) {
                *v = v.add(poids.mul(Complexe::new(y, 0.)));
            }
        }
    }
    somme
}

// La continuité linéaire impose q = (omega/k)(eta+ - eta-).
// Les débits ne participent jamais à l'ajustement de la surface.
fn controle_aval(
    points: &[[f64; 2]; N],
    k: f64,
    periode: f64,
    [a, b]: [Complexe; 2],
    debit: &[Complexe; N],
) -> f64 {
    let c = TAU / (periode * k);
    let mut erreur2 = 0.;
    let mut norme2 = 0.;
    for ([_, z], q) in points.iter().zip(debit) {
        let predit = a
            .mul(Complexe::from_polar(c, -k * z))
            .sub(b.mul(Complexe::from_polar(c, k * z)));
        erreur2 += predit.sub(*q).norme2();
        norme2 += q.norme2();
    }
    (erreur2 / norme2.max(1e-12)).sqrt()
}

pub fn calculer_frontiere(essai: EssaiFrontiere) -> Result<MesureFrontiere, ErreurDomaine> {
    use LimiteAval::*;
    let periode = essai.base.periode as f64;
    let k = resoudre_k(periode, PROFONDEUR_M)?;
    let mut plan = essai.base.plan_canal(k);
    let miroir = matches!(essai.variante, Mur | MurDecale);
    match essai.variante {
        AmontCourt => plan.amont /= 2.,
        AvalCourt => plan.aval /= 2.,
        OuvertDecale | MurDecale => plan.longueur += DECALAGE_M,
        _ => {}
    }
    if miroir {
        plan.aval = 0.;
    }
    let longueur_m = plan.longueur - 2. * plan.origine;
    let mut banc = monter_banc(&plan, k)?;
    if miroir {
        ajouter_paroi_aval(&mut banc);
    }
    let dz_m = banc.session.dz_m;
    let avant = plan.periodes_avant * plan.pas_par_periode;
    let bloc = PERIODES_BLOC * plan.pas_par_periode;
    let mut signaux = Vec::with_capacity(2 * bloc);
    for pas in 0..avant + 2 * bloc {
        if pas >= avant {
            signaux.push(echantillon_frontiere(&banc)?);
        }
        let b = banc.avancer_banc(1)?;
        if b.sous_pas != (pas + 1) as u64
            || b.temps_s != (pas + 1) as f64 / 32.
            || b.corrections_rive != 0
            || b.ecretages_surface != 0
            || b.max_defaut_brut_m3 > 0.01
            || (miroir && b.sortie_nord_m3 != 0.)
        {
            return Err(erreur(
                "controle_pas",
                b.temps_s,
                "temps, flux ou volume hors protocole",
            ));
        }
    }
    let [precedent, _] = projeter_frontiere(&signaux[..bloc], periode);
    let [eta, debit] = projeter_frontiere(&signaux[bloc..], periode);
    let points = POSITIONS_M.map(|d| [0., d - longueur_m]);
    let onde = diagnostic_oblique(&points, 4, &precedent, &eta, 0., k)?;
    let ecart_debit = onde
        .amplitudes
        .map(|ab| controle_aval(&points, k, periode, ab, &debit));
    Ok(MesureFrontiere {
        periode_s: periode,
        dz_m,
        k_rad_m: k,
        longueur_m,
        amont_m: plan.amont,
        aval_m: plan.aval,
        miroir,
        signaux,
        onde,
        ecart_debit,
        bilan: banc.bilan()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn controle_de_l_emprise_decalee() {
        for essai in matrice_frontieres()
            .into_iter()
            .chain(matrice_fine_six_secondes())
        {
            if essai.variante != LimiteAval::OuvertDecale {
                continue;
            }
            let k = resoudre_k(essai.base.periode as f64, PROFONDEUR_M).unwrap();
            let mut plan = essai.base.plan_canal(k);
            plan.longueur += DECALAGE_M;
            let banc = monter_banc(&plan, k).unwrap();
            let s = banc.session();
            assert!(((s.nz - 2) as f64 * s.dz_m - 376.).abs() < 1e-9);
            assert!((s.dx_m - s.dz_m).abs() < 1e-9);
            assert!(376. - plan.aval > 272. + s.dz_m);
            // Une extension de 16 m forcerait un changement de maille.
            plan.longueur += 24.;
            assert!(monter_banc(&plan, k).is_err());
        }
    }

    #[test]
    fn miroir_implicite_verifie_la_derniere_equation() {
        let k = resoudre_k(6., PROFONDEUR_M).unwrap();
        let mut plan = matrice_frontieres()[0].base.plan_canal(k);
        plan.aval = 0.;
        let mut banc = monter_banc(&plan, k).unwrap();
        ajouter_paroi_aval(&mut banc);
        let s = banc.session();
        let n = s.nz - 2;
        let mut rhs = vec![0.; s.nz];
        rhs[n] = 1.;
        s.thomas_colonnes_z[s.nx / 2].resoudre_en_place(&mut rhs);
        let c = (0.4 * PROFONDEUR_M.powi(2) / s.dz_m.powi(2)) as f32;
        let residu = (1. + 2. * c) * rhs[n] - c * (rhs[n - 1] - rhs[n]) - 1.;
        assert!(residu.abs() < 1e-6);
    }

    #[test]
    fn face_nord_impermeable() {
        let essai = matrice_frontieres()[4];
        let mut plan = essai.base.plan_canal(resoudre_k(6., PROFONDEUR_M).unwrap());
        plan.aval = 0.;
        let mut banc = monter_banc(&plan, resoudre_k(6., PROFONDEUR_M).unwrap()).unwrap();
        ajouter_paroi_aval(&mut banc);
        let s = &mut banc.session;
        s.composantes_wks.clear();
        let i = (s.nz - 2) * s.nx + s.nx / 2;
        let g = i + s.nx;
        s.eta_rel[i] = 0.01;
        s.eta_rel[g] = 0.01;
        for _ in 0..12 {
            let b = banc.avancer_banc(1).unwrap();
            assert_eq!(b.sortie_nord_m3, 0.);
            let s = banc.session();
            assert_eq!(s.eta_rel[g], s.eta_rel[i]);
            assert_eq!(s.pz[g], -s.pz[i]);
            assert_eq!(s.px[g], s.px[i]);
            assert_ne!(s.pz[i], 0.);
        }
    }

    #[test]
    fn paroi_analytique() {
        let k = resoudre_k(8., PROFONDEUR_M).unwrap();
        let points = POSITIONS_M.map(|d| [0., d - super::super::absorption::LONGUEUR_M]);
        let a = Complexe::from_polar(0.01, 0.7);
        let eta = points.map(|[_, z]| a.mul(Complexe::new(2. * (k * z).cos(), 0.)));
        let q = points.map(|[_, z]| a.mul(Complexe::new(0., -2. * TAU / (8. * k) * (k * z).sin())));
        let ab = diagnostic_oblique(&points, 4, &eta, &eta, 0., k)
            .unwrap()
            .amplitudes
            .unwrap();
        for v in ab {
            assert!(v.sub(a).module() < 1e-12);
        }
        assert!(controle_aval(&points, k, 8., ab, &q) < 1e-12);
        assert!(controle_aval(&points, k, 8., ab, &q.map(|v| Complexe::new(-v.re, -v.im))) > 1.99);
    }
}
