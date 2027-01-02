//! Réponse harmonique d'une demi-grille, à incidence normale. On soustrait
//! analytiquement le pôle propagatif avant la quadrature de la partie locale.
use super::{BordP01, CanalP01, ErreurDomaine, G, PI, erreur};
use crate::bassin::Complexe;
use crate::dispersion_p01::symbole_face;

#[derive(Clone, Copy, Debug)]
pub struct AccordP01 {
    pub admittance_m_s: f64,
    pub capacite_m: f64,
    /// Commande au milieu du pas pour une cote incidente cosinus de 1 m
    /// à la face, donnée aux temps entiers. Convention exp(+i ωt).
    pub gain_re_m_s: f64,
    pub gain_im_m_s: f64,
    pub periode_s: f64,
}

impl AccordP01 {
    pub fn bord(self, injection_m2_s: f64) -> BordP01 {
        BordP01::Memoire {
            admittance_m_s: self.admittance_m_s,
            capacite_m: self.capacite_m,
            injection_m2_s,
        }
    }

    pub fn commande_m2_s(self, temps_milieu_s: f64, amplitude_m: f64) -> f64 {
        let (s, c) = (2. * PI * temps_milieu_s / self.periode_s).sin_cos();
        amplitude_m * (self.gain_re_m_s * c - self.gain_im_m_s * s)
    }
}

// Polynômes en b = [2 sin(kh/2)/h]², coefficients par degré croissant.
fn multiplier(p: &[f64], q: &[f64]) -> Vec<f64> {
    let mut r = vec![0.; p.len() + q.len() - 1];
    for (i, &a) in p.iter().enumerate() {
        for (j, &b) in q.iter().enumerate() {
            r[i + j] += a * b;
        }
    }
    r
}

fn evaluer(p: &[f64], x: f64) -> f64 {
    p.iter().rev().fold(0., |acc, &a| acc * x + a)
}

// (p(b)-p(b0))/(b-b0), régulier même si un nœud coïncide avec le pôle.
fn divisee(p: &[f64], b0: f64) -> Vec<f64> {
    let mut r = p[1..].to_vec();
    for i in (1..r.len()).rev() {
        r[i - 1] += b0 * r[i];
    }
    r
}

impl CanalP01 {
    /// Rapport complexe renvoyé/incident à la face, exp(+iωt), mode normal.
    /// Réponse incrémentale à commande inchangée, hors allers-retours du canal.
    pub fn retour_normal(&self, periode_s: f64, bord: BordP01) -> Result<Complexe, ErreurDomaine> {
        let g = self.cuve.grille;
        let dt = g.pas.dt_s;
        bord.parametres(dt, 0.).map_err(|e| g.loi.attribuer(e))?;
        let accord = self.accord_normal(periode_s)?;
        let w = 2. * (PI * dt / periode_s).tan() / dt;
        let y = Complexe::new(accord.admittance_m_s, w * accord.capacite_m);
        let charge = match bord {
            BordP01::Mur | BordP01::DebitSortant { .. } => return Ok(Complexe::new(1., 0.)),
            BordP01::Charge { admittance_m_s } => Complexe::new(admittance_m_s, 0.),
            BordP01::Memoire {
                admittance_m_s,
                capacite_m,
                ..
            } => Complexe::new(admittance_m_s, w * capacite_m),
        };
        // Z = 1/conj(y) ; r = (1 - charge*conj(Z)) / (1 + charge*Z).
        let num = y.sub(charge).mul(y.conj());
        let den = y.conj().add(charge).mul(y);
        let r = num.mul(den.conj()).div_real(den.norme2());
        if !r.module().is_finite() || r.module() > 1. + 1e-12 {
            return Err(g.loi.attribuer(erreur(
                "module_retour",
                r.module(),
                "réponse passive non résolue",
            )));
        }
        Ok(r)
    }

    /// Charge passive ajustée à UNE période, sans mesure du champ du canal.
    /// À utiliser à partir du repos. Ne pas sommer plusieurs charges par raie.
    pub fn accord_normal(&self, periode_s: f64) -> Result<AccordP01, ErreurDomaine> {
        let g = self.cuve.grille;
        let p = g.pas;
        let h = p.dz_m;
        let d = p.profondeur_m;
        let k = g.loi.propagation(p, periode_s, 0., h)?.complet.k_rad_m;
        let theta = PI * p.dt_s / periode_s;
        let w = 2. * theta.tan() / p.dt_s;
        let c = g.loi.coefficients();
        let b0 = (2. * (0.5 * k * h).sin() / h).powi(2);
        let l0 = symbole_face(k, h).powi(2);
        let y = d * d * l0;
        let n0 = 1. + y * (c.n1 + c.n2 * y);
        let d0 = 1. + y * (c.d1 + c.d2 * y);
        let r = h * h / 24.;
        let l = [0., 1., 2. * r, r * r];
        let l2 = multiplier(&l, &l);
        let poly = |a: f64, b: f64| {
            let mut coeff: Vec<_> = l2.iter().map(|&x| b * d.powi(4) * x).collect();
            for i in 0..l.len() {
                coeff[i] += a * d * d * l[i];
            }
            coeff[0] += 1.;
            coeff
        };
        let n = poly(c.n1, c.n2);
        let den = poly(c.d1, c.d2);
        let mut f = multiplier(&l, &n);
        for a in &mut f {
            *a *= G * d;
        }
        for (a, &b) in f.iter_mut().zip(&den) {
            *a -= w * w * b;
        }
        let p1 = divisee(&f, b0);
        let pente = evaluer(&p1, b0);
        let p2 = divisee(&p1, b0);
        let u1 = divisee(&multiplier(&n, &den), b0);
        let alpha = w * d0 / (pente * b0.sqrt());
        let reactance = |nb: usize| {
            let mut somme = 0.;
            for i in 0..nb {
                let cos = (PI * (i as f64 + 0.5) / nb as f64).cos();
                let b = 2. * (1. - cos) / (h * h);
                let reg =
                    w * (evaluer(&u1, b) - n0 * d0 * evaluer(&p2, b) / pente) / evaluer(&p1, b);
                somme += (1. + cos) * reg;
            }
            somme / (nb as f64 * h) - alpha * n0 * (k * h / 2.).sin()
        };
        let re = alpha * n0 * (k * h / 2.).cos();
        let im = reactance(256);
        let controle = reactance(128);
        let norme2 = re * re + im * im;
        let gain = 2. * re * theta.cos() / alpha;
        let a = AccordP01 {
            admittance_m_s: re / norme2,
            capacite_m: im / (w * norme2),
            gain_re_m_s: gain * re / norme2,
            gain_im_m_s: gain * im / norme2,
            periode_s,
        };
        if ![
            alpha,
            re,
            im,
            controle,
            a.admittance_m_s,
            a.capacite_m,
            a.gain_re_m_s,
            a.gain_im_m_s,
        ]
        .iter()
        .all(|&x| x.is_finite() && x > 0.)
            || (im - controle).abs() > 1e-10 * re.hypot(im)
        {
            return Err(g.loi.attribuer(erreur(
                "reactance_s_m",
                im,
                "accord non passif ou quadrature non convergée",
            )));
        }
        Ok(a)
    }
}
