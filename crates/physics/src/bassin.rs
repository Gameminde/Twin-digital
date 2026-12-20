//! Hydrodynamique en bassin portuaire : clapotis partiel oblique, diffraction autour
//! du musoir (`Penney & Price 1952`, `Goda Eq 3.14`), et décomposition incident/réfléchi
//! multi-sondes $N \ge 2$ par moindres carrés hermitiens (`Zelt & Skjelbreia 1992` / `Goda & Suzuki`).

use crate::erreur::ErreurDomaine;
use crate::houle::{longueur_onde, resoudre_k};
use std::f64::consts::PI;

/// Petit complexe cartésien (zéro dépendance externe pour `crates/physics`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Complexe {
    pub re: f64,
    pub im: f64,
}

impl Complexe {
    #[must_use]
    pub const fn new(re: f64, im: f64) -> Self {
        Self { re, im }
    }

    #[must_use]
    pub fn from_polar(r: f64, phase: f64) -> Self {
        Self {
            re: r * phase.cos(),
            im: r * phase.sin(),
        }
    }

    #[must_use]
    pub fn module(self) -> f64 {
        self.re.hypot(self.im)
    }

    #[must_use]
    pub fn norme2(self) -> f64 {
        self.re * self.re + self.im * self.im
    }

    #[must_use]
    pub fn conj(self) -> Self {
        Self {
            re: self.re,
            im: -self.im,
        }
    }

    #[must_use]
    pub fn add(self, o: Self) -> Self {
        Self {
            re: self.re + o.re,
            im: self.im + o.im,
        }
    }

    #[must_use]
    pub fn sub(self, o: Self) -> Self {
        Self {
            re: self.re - o.re,
            im: self.im - o.im,
        }
    }

    #[must_use]
    pub fn mul(self, o: Self) -> Self {
        Self {
            re: self.re * o.re - self.im * o.im,
            im: self.re * o.im + self.im * o.re,
        }
    }

    #[must_use]
    pub fn div_real(self, s: f64) -> Self {
        Self {
            re: self.re / s,
            im: self.im / s,
        }
    }
}

/// Champ stationnaire de **clapotis partiel oblique** devant un ouvrage réfléchissant en $x = 0$
/// (mer côté $x \le 0$, réflexion en amplitude $R \in [0, 1]$, déphasage $\delta_R$, incidence $\beta$).
///
/// Provenance : `[L: CEM II-1 ; Goda 2000 §3.2.2 Eq 3.28 p.87 ; Takahashi 2002 Eq 4.4]`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ClapotisPartielOblique {
    pub h_incidente: f64,
    pub periode: f64,
    pub profondeur: f64,
    pub reflexion_r: f64,
    pub dephasage_r_rad: f64,
    pub beta_deg: f64,
    pub nombre_onde_k: f64,
    pub longueur_onde: f64,
    pub k_x: f64,
    pub k_y: f64,
    pub u_b0: f64,
}

/// Amplitudes des composantes orbitales au fond ($z = -d$) devant l'ouvrage.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct VitessesFondClapotis {
    /// Amplitude de la composante normale à la paroi $|u_x|$ [m/s].
    pub u_x_normale_abs: f64,
    /// Amplitude de la composante longitudinale longeant la berme $|u_y|$ [m/s].
    pub u_y_tangente_abs: f64,
    /// Amplitude totale maximale au fond $|u_{\text{bed}}|$ [m/s] (pour couplage Swart–Shields).
    pub u_bed_abs: f64,
}

impl ClapotisPartielOblique {
    /// Construit le champ d'interférence incident + réfléchi devant l'ouvrage ($R \in [0, 1]$, $|\beta| < 90^\circ$).
    pub fn nouveau(
        h_incidente: f64,
        periode: f64,
        profondeur: f64,
        reflexion_r: f64,
        dephasage_r_rad: f64,
        beta_deg: f64,
    ) -> Result<Self, ErreurDomaine> {
        if !h_incidente.is_finite()
            || h_incidente <= 0.0
            || !periode.is_finite()
            || periode <= 0.0
            || !profondeur.is_finite()
            || profondeur <= 0.0
        {
            return Err(ErreurDomaine::new(
                "ClapotisPartielOblique",
                "HI / T / d",
                h_incidente.min(periode).min(profondeur),
                (f64::MIN_POSITIVE, f64::INFINITY),
                "HI, T et d doivent être strictement positifs et finis.",
            ));
        }
        if !reflexion_r.is_finite() || !(0.0..=1.0).contains(&reflexion_r) {
            return Err(ErreurDomaine::new(
                "ClapotisPartielOblique",
                "reflexion R",
                reflexion_r,
                (0.0, 1.0),
                "Le coefficient de réflexion R doit appartenir à [0, 1].",
            ));
        }
        if !dephasage_r_rad.is_finite() || !beta_deg.is_finite() || beta_deg.abs() >= 90.0 {
            return Err(ErreurDomaine::new(
                "ClapotisPartielOblique",
                "beta (deg)",
                beta_deg,
                (-89.9999, 89.9999),
                "L'angle d'incidence |beta| doit être fini et < 90°.",
            ));
        }
        let k = resoudre_k(periode, profondeur)?;
        let l = longueur_onde(k);
        let br = beta_deg.to_radians();
        let k_x = k * br.cos();
        let k_y = k * br.sin();
        let u_b0 = PI * h_incidente / (periode * (k * profondeur).sinh());

        Ok(Self {
            h_incidente,
            periode,
            profondeur,
            reflexion_r,
            dephasage_r_rad,
            beta_deg,
            nombre_onde_k: k,
            longueur_onde: l,
            k_x,
            k_y,
            u_b0,
        })
    }

    /// Position du 1er nœud d'élévation au large de la paroi : $x_{\text{nœud}} = \dfrac{\pi + \delta_R}{2 k_x}$
    /// (soit $L / (4\cos\beta)$ pour $\delta_R = 0$) [m].
    #[must_use]
    pub fn distance_premier_noeud(&self) -> f64 {
        (PI + self.dephasage_r_rad) / (2.0 * self.k_x)
    }

    /// Hauteur d'enveloppe spatiale $H(x) = H_I \sqrt{1 + R^2 + 2 R \cos(2 k_x x - \delta_R)}$ [m].
    #[must_use]
    pub fn enveloppe_hauteur(&self, x: f64) -> f64 {
        let r = self.reflexion_r;
        let phi = 2.0 * self.k_x * x - self.dephasage_r_rad;
        self.h_incidente * (1.0 + r * r + 2.0 * r * phi.cos()).max(0.0).sqrt()
    }

    /// Élévation instantanée $\eta(x, y, t)$ [m].
    #[must_use]
    pub fn elevation(&self, x: f64, y: f64, t: f64) -> f64 {
        let a_i = 0.5 * self.h_incidente;
        let omega = 2.0 * PI / self.periode;
        let inc_phase = self.k_x * x + self.k_y * y - omega * t;
        let ref_phase = -self.k_x * x + self.k_y * y + self.dephasage_r_rad - omega * t;
        a_i * (inc_phase.cos() + self.reflexion_r * ref_phase.cos())
    }

    /// Vitesses orbitales d'amplitude au fond ($z = -d$) à la distance $x$ de l'ouvrage.
    #[must_use]
    pub fn vitesses_fond(&self, x: f64) -> VitessesFondClapotis {
        let r = self.reflexion_r;
        let br = self.beta_deg.to_radians();
        let phi = 2.0 * self.k_x * x - self.dephasage_r_rad;
        let fac_x = (1.0 + r * r - 2.0 * r * phi.cos()).max(0.0).sqrt();
        let fac_y = (1.0 + r * r + 2.0 * r * phi.cos()).max(0.0).sqrt();
        let u_x = self.u_b0 * br.cos().abs() * fac_x;
        let u_y = self.u_b0 * br.sin().abs() * fac_y;
        VitessesFondClapotis {
            u_x_normale_abs: u_x,
            u_y_tangente_abs: u_y,
            u_bed_abs: u_x.hypot(u_y),
        }
    }
}

/// Intégrale complexe de Fresnel normée $f(w) = \frac{1+i}{2}\int_{-\infty}^w e^{-i\pi t^2 / 2}\,dt$.
fn fresnel_penney_price(w: f64) -> Complexe {
    let sgn = if w >= 0.0 { 1.0 } else { -1.0 };
    let x = w.abs();
    let (c, s) = if x == 0.0 {
        (0.0, 0.0)
    } else if x <= 12.0 {
        let n = 800_usize;
        let h = x / (n as f64);
        let mut sc = 0.0;
        let mut ss = 0.0;
        for i in 0..=n {
            let t = (i as f64) * h;
            let ang = 0.5 * PI * t * t;
            let wt = if i == 0 || i == n {
                1.0
            } else if i % 2 == 1 {
                4.0
            } else {
                2.0
            };
            sc += wt * ang.cos();
            ss += wt * ang.sin();
        }
        (sgn * sc * h / 3.0, sgn * ss * h / 3.0)
    } else {
        let ang = 0.5 * PI * x * x;
        (
            sgn * (0.5 + ang.sin() / (PI * x)),
            sgn * (0.5 - ang.cos() / (PI * x)),
        )
    };
    // f(w) = 0.5 * (1 + i) * ((0.5 + C) - i * (0.5 + S))
    Complexe::new(0.5, 0.5).mul(Complexe::new(0.5 + c, -(0.5 + s)))
}

/// Coefficient de diffraction `Penney & Price (1952)` / `Sommerfeld (1896)` autour du musoir
/// d'une digue semi-infinie (`CEM Part II Ch. 7 §II-7-2 pp.II-7-4..6`).
///
/// Convention polaire $(r, \theta, \theta_0)$ de la Fig `II-7-2` :
/// - $\theta \in [0, 360^\circ]$ mesuré depuis la paroi abritée arrière ($\theta = 0^\circ$) autour du musoir ;
/// - $\theta_0 \in (0, 180^\circ]$ angle d'incidence de la houle mesuré depuis cette même droite.
/// - Le long de la limite d'ombre géométrique ($\theta = \theta_0$), $K_d \approx 0.50$.
///
/// Provenance : `[L: CEM Part II Ch. 7 §II-7-2 & Exemple II-7-1 pp.II-7-4..6]`.
pub fn diffraction_penny_price(
    r: f64,
    theta_deg: f64,
    theta0_deg: f64,
    longueur_onde_l: f64,
) -> Result<f64, ErreurDomaine> {
    if !r.is_finite() || r <= 0.0 || !longueur_onde_l.is_finite() || longueur_onde_l <= 0.0 {
        return Err(ErreurDomaine::new(
            "DiffractionPennyPrice (II-7)",
            "r / L (m)",
            r.min(longueur_onde_l),
            (f64::MIN_POSITIVE, f64::INFINITY),
            "Le rayon r et la longueur d'onde L doivent être strictement positifs et finis.",
        ));
    }
    if !theta_deg.is_finite()
        || !(0.0..=360.0).contains(&theta_deg)
        || !theta0_deg.is_finite()
        || theta0_deg <= 0.0
        || theta0_deg > 180.0
    {
        return Err(ErreurDomaine::new(
            "DiffractionPennyPrice (II-7)",
            "theta / theta0 (deg)",
            theta_deg,
            (0.0, 360.0),
            "theta in [0°, 360°] et theta0 in (0°, 180°] sont requis.",
        ));
    }
    let th = theta_deg.to_radians();
    let th0 = theta0_deg.to_radians();
    let kr = 2.0 * PI * (r / longueur_onde_l);
    let fac = 2.0 * (kr / PI).sqrt();
    let sig = fac * (0.5 * (th - th0)).sin();
    let sig_p = -fac * (0.5 * (th + th0)).sin();
    let term1 = fresnel_penney_price(sig).mul(Complexe::from_polar(1.0, -kr * (th - th0).cos()));
    let term2 = fresnel_penney_price(sig_p).mul(Complexe::from_polar(1.0, -kr * (th + th0).cos()));
    Ok(term1.add(term2).module())
}

/// Coefficient de diffraction spectrale effectif `Goda Eq (3.14)` : $(K_d)_{\text{eff}} = \sqrt{\sum w_j K_{d,j}^2 / \sum w_j}$.
///
/// Provenance : `[L: Goda 2000 Eq 3.14 p.67]`.
pub fn kd_aleatoire_goda(kds: &[f64], poids: &[f64]) -> Result<f64, ErreurDomaine> {
    if kds.is_empty() || kds.len() != poids.len() {
        return Err(ErreurDomaine::new(
            "Goda Kd Aleatoire (3.14)",
            "longueur vecteurs",
            kds.len() as f64,
            (1.0, f64::INFINITY),
            "Les tableaux Kd et poids doivent être non vides et de même longueur.",
        ));
    }
    let mut sw = 0.0;
    let mut swk = 0.0;
    for (&kd, &w) in kds.iter().zip(poids.iter()) {
        if !kd.is_finite() || kd < 0.0 || !w.is_finite() || w < 0.0 {
            return Err(ErreurDomaine::new(
                "Goda Kd Aleatoire (3.14)",
                "Kd / poids",
                kd.min(w),
                (0.0, f64::INFINITY),
                "Kd et poids doivent être >= 0 et finis.",
            ));
        }
        sw += w;
        swk += w * kd * kd;
    }
    if sw <= 0.0 {
        return Err(ErreurDomaine::new(
            "Goda Kd Aleatoire (3.14)",
            "somme des poids",
            sw,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La somme des poids spectraux doit être > 0.",
        ));
    }
    Ok((swk / sw).sqrt())
}

/// Résultat de séparation incident / réfléchi par moindres carrés pondérés (`Zelt & Skjelbreia 1992`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResultatDecompositionSondes {
    /// Amplitude complexe incidente $A_I$.
    pub a_incident: Complexe,
    /// Amplitude complexe réfléchie $A_R$.
    pub a_reflechi: Complexe,
    /// Coefficient de réflexion $R = |A_R| / |A_I|$.
    pub coefficient_reflexion: f64,
    /// Déterminant normalisé $\det(\mathbf{M}) / (\sum W_p)^2 \ge 10^{-3}$ (qualité de conditionnement).
    pub det_normalise: f64,
    /// Déterminant brut $\det(\mathbf{M})$.
    pub determinant: f64,
}

/// Séparation incident / réfléchi multi-sondes $N \ge 2$ sous incidence connue ($k_x = k\cos\beta$)
/// par équations normales hermitiennes $2 \times 2$ de `Zelt & Skjelbreia (1992)` :
/// $$\hat{\eta}_p = A_I\,e^{-i k_x x_p} + A_R\,e^{+i k_x x_p} + \varepsilon_p$$
///
/// Contrôle strict de singularité de phase (`Goda & Suzuki` / `Zelt & Skjelbreia`) :
/// rejette toute géométrie telle que $\det(\mathbf{M}) / (\sum W_p)^2 < 10^{-3}$ (ex. 2 sondes
/// séparées de $n L / 2 \implies k_x\Delta x = n\pi \implies \det = 0$).
///
/// Provenance : `[V: Zelt & Skjelbreia 1992 DOI 10.1061/9780872629332.058]`,
/// `[L: Goda 2000 §10.4.3 Eqs 10.106–10.116 pp.357–360 (avec correction k*x1 en Eq 10.109)]`.
pub fn decomposition_multi_sondes(
    positions_x: &[f64],
    eta_chapeaux: &[Complexe],
    poids_opt: Option<&[f64]>,
    k_x: f64,
) -> Result<ResultatDecompositionSondes, ErreurDomaine> {
    let n = positions_x.len();
    if n < 2 || eta_chapeaux.len() != n {
        return Err(ErreurDomaine::new(
            "ZeltSkjelbreia (1992)",
            "nombre de sondes N",
            n as f64,
            (2.0, f64::INFINITY),
            "Il faut au moins N >= 2 sondes (recommandé N >= 3) et autant de mesures complexes.",
        ));
    }
    if !k_x.is_finite() || k_x <= 0.0 {
        return Err(ErreurDomaine::new(
            "ZeltSkjelbreia (1992)",
            "kx = k*cos(beta)",
            k_x,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "Le nombre d'onde normal kx doit être strictement positif et fini.",
        ));
    }
    if let Some(w) = poids_opt
        && w.len() != n
    {
        return Err(ErreurDomaine::new(
            "ZeltSkjelbreia (1992)",
            "longueur poids",
            w.len() as f64,
            (n as f64, n as f64),
            "La longueur du vecteur de poids doit égaler le nombre de sondes N.",
        ));
    }

    let mut sum_w = 0.0;
    let mut s_diag_off = Complexe::new(0.0, 0.0); // sum W_p exp(+2 i kx x_p)
    let mut rhs_1 = Complexe::new(0.0, 0.0); // sum W_p exp(+i kx x_p) eta_p
    let mut rhs_2 = Complexe::new(0.0, 0.0); // sum W_p exp(-i kx x_p) eta_p

    for i in 0..n {
        let xp = positions_x[i];
        let ep = eta_chapeaux[i];
        let wp = poids_opt.map_or(1.0, |w| w[i]);
        if !xp.is_finite() || !ep.re.is_finite() || !ep.im.is_finite() || !wp.is_finite() || wp < 0.0 {
            return Err(ErreurDomaine::new(
                "ZeltSkjelbreia (1992)",
                "donnees sonde",
                wp,
                (0.0, f64::INFINITY),
                "Positions, mesures et poids doivent être finis (W_p >= 0).",
            ));
        }
        sum_w += wp;
        let phi = k_x * xp;
        let e_pos = Complexe::from_polar(1.0, phi);
        let e_neg = Complexe::from_polar(1.0, -phi);
        let e_2pos = Complexe::from_polar(1.0, 2.0 * phi);

        s_diag_off = s_diag_off.add(Complexe::new(wp * e_2pos.re, wp * e_2pos.im));
        let w_ep = Complexe::new(wp * ep.re, wp * ep.im);
        rhs_1 = rhs_1.add(e_pos.mul(w_ep));
        rhs_2 = rhs_2.add(e_neg.mul(w_ep));
    }
    if sum_w <= 0.0 {
        return Err(ErreurDomaine::new(
            "ZeltSkjelbreia (1992)",
            "somme des poids",
            sum_w,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La somme des poids doit être > 0.",
        ));
    }

    // M = [[sum_w, C], [C*, sum_w]] => det(M) = sum_w^2 - |C|^2 (réel >= 0)
    let determinant = sum_w * sum_w - s_diag_off.norme2();
    let det_normalise = determinant / (sum_w * sum_w);
    if det_normalise < 1e-3 {
        return Err(ErreurDomaine::new(
            "ZeltSkjelbreia (1992)",
            "det(M) / (sum W)^2",
            det_normalise,
            (1e-3, 1.0),
            "Singularité d'espacement inter-sondes (kx * dx ~ n*pi) : conditionnement insuffisant.",
        ));
    }

    // Cramer sur matrice hermitienne 2x2 :
    // A_I = (sum_w * rhs_1 - C * rhs_2) / det
    // A_R = (sum_w * rhs_2 - C* * rhs_1) / det
    let a_incident = Complexe::new(sum_w * rhs_1.re, sum_w * rhs_1.im)
        .sub(s_diag_off.mul(rhs_2))
        .div_real(determinant);
    let a_reflechi = Complexe::new(sum_w * rhs_2.re, sum_w * rhs_2.im)
        .sub(s_diag_off.conj().mul(rhs_1))
        .div_real(determinant);

    let ai_mod = a_incident.module();
    let ar_mod = a_reflechi.module();
    let coefficient_reflexion = if ai_mod > 0.0 { ar_mod / ai_mod } else { 0.0 };

    Ok(ResultatDecompositionSondes {
        a_incident,
        a_reflechi,
        coefficient_reflexion,
        det_normalise,
        determinant,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::affouillement::{NU_EAU_MER, RHO_EAU_MER, RHO_QUARTZ, cisaillement_swart_fond};

    #[test]
    fn clapotis_oblique_et_couplage_shields_djen_djen() {
        let clap = ClapotisPartielOblique::nouveau(4.0, 10.0, 13.0, 0.80, 0.0, 25.0).unwrap();
        assert!((clap.nombre_onde_k - 0.060991).abs() < 1e-5);
        assert!((clap.longueur_onde - 103.0177).abs() < 1e-2);
        assert!((clap.k_x - 0.055277).abs() < 1e-5);
        assert!((clap.u_b0 - 1.430248).abs() < 1e-4);

        assert!((clap.enveloppe_hauteur(0.0) - 7.20).abs() < 1e-9);
        let x_n = clap.distance_premier_noeud();
        assert!((x_n - 28.4169).abs() < 1e-2);
        assert!((clap.enveloppe_hauteur(x_n) - 0.80).abs() < 1e-9);

        let v0 = clap.vitesses_fond(0.0);
        assert!((v0.u_x_normale_abs - 0.259249).abs() < 1e-4);
        assert!((v0.u_y_tangente_abs - 1.088008).abs() < 1e-4);
        assert!((v0.u_bed_abs - 1.118468).abs() < 1e-4);

        let vn = clap.vitesses_fond(x_n);
        assert!((vn.u_x_normale_abs - 2.333240).abs() < 1e-4);
        assert!((vn.u_y_tangente_abs - 0.120890).abs() < 1e-4);
        assert!((vn.u_bed_abs - 2.336370).abs() < 1e-4);

        // Symétrie beta <-> -beta
        let clap_neg = ClapotisPartielOblique::nouveau(4.0, 10.0, 13.0, 0.80, 0.0, -25.0).unwrap();
        assert!((clap_neg.vitesses_fond(0.0).u_bed_abs - v0.u_bed_abs).abs() < 1e-12);

        // Couplage direct avec Swart–Shields (§5.3.3)
        let sh0 = cisaillement_swart_fond(v0.u_bed_abs, 10.0, 0.0002, RHO_QUARTZ, RHO_EAU_MER, NU_EAU_MER)
            .unwrap();
        let shn = cisaillement_swart_fond(vn.u_bed_abs, 10.0, 0.0002, RHO_QUARTZ, RHO_EAU_MER, NU_EAU_MER)
            .unwrap();
        assert!((sh0.theta_w - 1.4828).abs() < 5e-3);
        assert!((shn.theta_w - 5.6133).abs() < 1e-2);
    }

    #[test]
    fn diffraction_penny_price_et_ombre() {
        // Exemple CEM II-7-1 : theta = 30°, theta0 = 60°, r/L = 2.07 => Kd ~ 0.28
        let kd_ex = diffraction_penny_price(2.07 * 48.3, 30.0, 60.0, 48.3).unwrap();
        assert!((kd_ex - 0.272).abs() < 0.02, "kd_ex={kd_ex}");
        // Ligne d'ombre theta = theta0 => Kd ~ 0.5
        let kd_ombre = diffraction_penny_price(500.0, 60.0, 60.0, 100.0).unwrap();
        assert!((kd_ombre - 0.50).abs() < 0.05, "kd_ombre={kd_ombre}");
    }

    #[test]
    fn multi_sondes_zelt_skjelbreia_fixture_3_5_3() {
        let kx = 0.060991_f64;
        let l_half = PI / kx;
        let a_i = Complexe::from_polar(2.0, 0.3);
        let a_r = Complexe::from_polar(1.2, -0.7);
        let meas = |xs: &[f64]| -> Vec<Complexe> {
            xs.iter()
                .map(|&x| {
                    a_i.mul(Complexe::from_polar(1.0, -kx * x))
                        .add(a_r.mul(Complexe::from_polar(1.0, kx * x)))
                })
                .collect()
        };

        // 2 sondes singulières [0, L/2] -> rejet singulier
        let xs_bad = [0.0, l_half];
        assert!(decomposition_multi_sondes(&xs_bad, &meas(&xs_bad), None, kx).is_err());

        // 3 sondes [0, 8.5, 21.0]
        let xs3 = [0.0, 8.5, 21.0];
        let r3 = decomposition_multi_sondes(&xs3, &meas(&xs3), None, kx).unwrap();
        assert!((r3.determinant - 6.5631).abs() < 1e-2);
        assert!((r3.a_incident.module() - 2.0).abs() < 1e-10);
        assert!((r3.a_reflechi.module() - 1.2).abs() < 1e-10);
        assert!((r3.coefficient_reflexion - 0.60).abs() < 1e-10);

        // 4 sondes incluant une paire singulière [0, L/2] -> sauvé par les sondes supplémentaires!
        let xs4 = [0.0, l_half, 12.0, 31.0];
        let r4 = decomposition_multi_sondes(&xs4, &meas(&xs4), None, kx).unwrap();
        assert!((r4.determinant - 14.1402).abs() < 1e-2);
        assert!((r4.a_incident.module() - 2.0).abs() < 1e-10);
        assert!((r4.coefficient_reflexion - 0.60).abs() < 1e-10);
    }

    #[test]
    fn domaine_negatif_bassin() {
        assert!(ClapotisPartielOblique::nouveau(4.0, 10.0, 13.0, 1.2, 0.0, 10.0).is_err());
        assert!(ClapotisPartielOblique::nouveau(4.0, 10.0, 13.0, 0.8, 0.0, 90.0).is_err());
        assert!(diffraction_penny_price(0.0, 30.0, 60.0, 50.0).is_err());
        assert!(kd_aleatoire_goda(&[], &[]).is_err());
    }
}
