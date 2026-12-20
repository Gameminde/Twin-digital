//! Affouillement marin (`P-02`) autour des pieux, conduites sous-marines, musoirs et troncs
//! de digues verticales/à talus selon `Sumer & Fredsøe` (reproduit dans `CEM Part VI Ch. 5` et
//! `DTU Pipeline Seabed Interaction`), couplé au critère de mobilité des sédiments de `Shields`
//! (`Soulsby & Whitehouse 1997`) et à la contrainte oscillatoire de fond de `Swart (1974)`.

use crate::G;
use crate::erreur::ErreurDomaine;
use crate::houle::resoudre_k;
use std::f64::consts::{PI, SQRT_2};

/// Masse volumique standard des grains de quartz ($\text{kg/m}^3$).
pub const RHO_QUARTZ: f64 = 2650.0;
/// Masse volumique standard de l'eau de mer ($\text{kg/m}^3$).
pub const RHO_EAU_MER: f64 = 1025.0;
/// Viscosité cinématique de l'eau de mer à $\approx 15^\circ\text{C}$ ($\text{m}^2/\text{s}$).
pub const NU_EAU_MER: f64 = 1.188e-6;

/// Géométrie en plan d'un pieu vertical exposé à la houle (`CEM Eqs VI-5-267..269` & `Fig VI-5-121`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FormePieu {
    /// Section circulaire de diamètre $D$ (`Eq VI-5-267`, seuil $KC \ge 6$).
    Circulaire,
    /// Section carrée de largeur $D$ avec face normale à l'écoulement $90^\circ$ (`Eq VI-5-268`, seuil $KC \ge 11$).
    Carre90,
    /// Section carrée orientée à $45^\circ$ (`Eq VI-5-269`, seuil $KC \ge 3$).
    Carre45,
}

/// Résultat d'affouillement d'équilibre sur pieu mince sous houle (`CEM VI-5-267..269`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResultatAffouillementPieu {
    /// Nombre de Keulegan–Carpenter $KC = U_m T / D$ [-].
    pub kc: f64,
    /// Profondeur d'affouillement d'équilibre $S_m$ [m].
    pub s_m: f64,
    /// Rapport adimensionnel $S_m / D$ [-].
    pub s_m_sur_d: f64,
}

/// Résultat pour pieu large ($D > 0.1 L$) selon Rance (`CEM Fig VI-5-121 p.272`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResultatPieuLarge {
    /// Diamètre équivalent $D_e$ [m] ($D$ pour cercle, $1.13 S$ pour carré).
    pub d_eq: f64,
    /// Profondeur d'affouillement d'équilibre $S_m$ [m].
    pub s_m: f64,
    /// Rayon/étendue latérale de la fosse $L_s$ [m].
    pub etendue_ls: f64,
}

/// Résultat du critère de Shields–Swart couplé à une vitesse orbitale au fond (ex. clapotis).
///
/// Provenance : `[L: CEM III-6 p.III-6-30 ; CIRIA C683]`, `[V: Soulsby & Whitehouse 1997]`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResultatShieldsSwart {
    /// Diamètre adimensionnel des grains $D_*$ [-].
    pub d_star: f64,
    /// Paramètre critique de Shields $\theta_{\text{cr}}$ [-].
    pub theta_cr: f64,
    /// Excursion orbitale semi-amplitude $A = |u_{\text{bed}}| T / (2\pi)$ [m].
    pub excursion_a: f64,
    /// Facteur de frottement de houle de Swart (lit rugueux $k_s = 2.5 d_{50}$) $f_w$ [-].
    pub facteur_frottement_fw: f64,
    /// Contrainte maximale de cisaillement au fond $\tau_w$ [Pa].
    pub tau_w_pa: f64,
    /// Paramètre de Shields oscillatoire $\theta_w$ [-].
    pub theta_w: f64,
    /// Rapport d'intensité $\theta_w / \theta_{\text{cr}}$ [-].
    pub ratio_shields: f64,
    /// `true` si $\theta_w > \theta_{\text{cr}}$ (mise en mouvement / affouillement actif).
    pub en_mouvement: bool,
}

fn check_pos(mod_nom: &'static str, nom: &'static str, val: f64) -> Result<f64, ErreurDomaine> {
    if !val.is_finite() || val <= 0.0 {
        return Err(ErreurDomaine::new(
            mod_nom,
            nom,
            val,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La grandeur doit être strictement positive et finie.",
        ));
    }
    Ok(val)
}

/// Affouillement d'équilibre sous houle seule autour d'un **pieu mince** (`CEM Eqs VI-5-267..269 pp.268–269`).
///
/// - `Circulaire` (`Eq 267`) : $S_m/D = 1.3 [1 - \exp(-0.03(KC - 6))]$ pour $KC \ge 6$ (`0` en deçà) ;
/// - `Carre90` (`Eq 268`) : $S_m/D = 2.0 [1 - \exp(-0.015(KC - 11))]$ pour $KC \ge 11$ ;
/// - `Carre45` (`Eq 269`) : $S_m/D = 2.0 [1 - \exp(-0.019(KC - 3))]$ pour $KC \ge 3$.
///
/// Provenance : `[L: CEM Part VI Ch. 5 Eqs VI-5-267..269 pp.VI-5-268..269]`.
pub fn affouillement_pieu_houle(
    forme: FormePieu,
    diametre_ou_cote_d: f64,
    u_m: f64,
    periode: f64,
) -> Result<ResultatAffouillementPieu, ErreurDomaine> {
    check_pos("AffouillementPieu (267-269)", "diametre D (m)", diametre_ou_cote_d)?;
    if !u_m.is_finite() || u_m < 0.0 {
        return Err(ErreurDomaine::new(
            "AffouillementPieu (267-269)",
            "vitesse u_m (m/s)",
            u_m,
            (0.0, f64::INFINITY),
            "La vitesse orbitale u_m doit être >= 0 et finie.",
        ));
    }
    check_pos("AffouillementPieu (267-269)", "periode T (s)", periode)?;

    let kc = u_m * periode / diametre_ou_cote_d;
    let s_m_sur_d = match forme {
        FormePieu::Circulaire => {
            if kc < 6.0 {
                0.0
            } else {
                1.3 * (1.0 - (-0.03 * (kc - 6.0)).exp())
            }
        }
        FormePieu::Carre90 => {
            if kc < 11.0 {
                0.0
            } else {
                2.0 * (1.0 - (-0.015 * (kc - 11.0)).exp())
            }
        }
        FormePieu::Carre45 => {
            if kc < 3.0 {
                0.0
            } else {
                2.0 * (1.0 - (-0.019 * (kc - 3.0)).exp())
            }
        }
    };
    Ok(ResultatAffouillementPieu {
        kc,
        s_m: s_m_sur_d * diametre_ou_cote_d,
        s_m_sur_d,
    })
}

/// Affouillement en régime de diffraction / pieu large ($D > 0.1 L$) selon Rance (1980).
///
/// Provenance : `[L: CEM Part VI Ch. 5 Fig VI-5-121 p.VI-5-272]`.
pub fn affouillement_pieu_large(
    forme: FormePieu,
    taille_d_ou_s: f64,
) -> Result<ResultatPieuLarge, ErreurDomaine> {
    check_pos("AffouillementPieuLarge (VI-5-121)", "dimension D ou S (m)", taille_d_ou_s)?;
    let (d_eq, coef_s, coef_l) = match forme {
        FormePieu::Circulaire => (taille_d_ou_s, 0.06, 0.75),
        FormePieu::Carre90 => (1.13 * taille_d_ou_s, 0.13, 0.75),
        FormePieu::Carre45 => (1.13 * taille_d_ou_s, 0.18, 1.0),
    };
    Ok(ResultatPieuLarge {
        d_eq,
        s_m: coef_s * d_eq,
        etendue_ls: coef_l * d_eq,
    })
}

/// Affouillement d'équilibre sous **conduite sous-marine** exposée à la houle (`CEM Eqs VI-5-273..274`) :
/// $$\frac{S_m}{D} = 0.1\,\sqrt{KC}, \qquad \frac{e_{\text{cr}}}{D} = 0.1\,\ln(KC), \qquad 2 < KC < 300$$
///
/// Retourne `(KC, S_m, e_cr)`. Si `enfouissement_initial >= 0.5 * d_conduite`, aucun affouillement
/// spontané en tunnel ne s'amorce (retourne `s_m = 0.0` selon la note `VI-5-274`).
/// Rejette $KC \notin (2, 300)$.
///
/// Provenance : `[L: CEM Part VI Ch. 5 Eqs VI-5-273..274 pp.VI-5-272..273]`.
pub fn affouillement_conduite_houle(
    d_conduite: f64,
    u_m: f64,
    periode: f64,
    enfouissement_initial_m: f64,
) -> Result<(f64, f64, f64), ErreurDomaine> {
    check_pos("AffouillementConduite (273-274)", "D (m)", d_conduite)?;
    check_pos("AffouillementConduite (273-274)", "u_m (m/s)", u_m)?;
    check_pos("AffouillementConduite (273-274)", "T (s)", periode)?;
    if !enfouissement_initial_m.is_finite() || enfouissement_initial_m < 0.0 {
        return Err(ErreurDomaine::new(
            "AffouillementConduite (273-274)",
            "enfouissement (m)",
            enfouissement_initial_m,
            (0.0, f64::INFINITY),
            "L'enfouissement initial doit être >= 0 et fini.",
        ));
    }
    let kc = u_m * periode / d_conduite;
    if kc <= 2.0 || kc >= 300.0 {
        return Err(ErreurDomaine::new(
            "AffouillementConduite (273-274)",
            "KC",
            kc,
            (2.0, 300.0),
            "Eqs (VI-5-273..274) pour conduite sous houle sont limitées à 2 < KC < 300.",
        ));
    }
    let e_cr = 0.1 * kc.ln() * d_conduite;
    let s_m = if enfouissement_initial_m >= 0.5 * d_conduite {
        0.0
    } else {
        0.1 * kc.sqrt() * d_conduite
    };
    Ok((kc, s_m, e_cr))
}

/// Affouillement d'équilibre sous conduite en **courant permanent lit vif** (`CEM Eq VI-5-272 p.271`).
///
/// Rejette $U / U_c \le 1$ (régime en eau claire relevant de Hoffmans `VI-5-270`).
/// Retourne la borne conservatrice $S_m = 0.7\,D$ (plage $0.6 \pm 0.1 D$).
///
/// Provenance : `[L: CEM Part VI Ch. 5 Eq VI-5-272 p.VI-5-271]`.
pub fn affouillement_conduite_courant_lit_vif(
    d_conduite: f64,
    u_courant: f64,
    u_critique: f64,
) -> Result<f64, ErreurDomaine> {
    check_pos("AffouillementConduiteCourant (272)", "D (m)", d_conduite)?;
    check_pos("AffouillementConduiteCourant (272)", "U (m/s)", u_courant)?;
    check_pos("AffouillementConduiteCourant (272)", "Uc (m/s)", u_critique)?;
    let ratio = u_courant / u_critique;
    if ratio <= 1.0 {
        return Err(ErreurDomaine::new(
            "AffouillementConduiteCourant (272)",
            "U / Uc",
            ratio,
            (1.000001, f64::INFINITY),
            "Eq (VI-5-272) exige un régime en lit vif (U / Uc > 1).",
        ));
    }
    Ok(0.7 * d_conduite)
}

/// Échelle de temps adimensionnelle et temporelle d'affouillement sous conduite (`Fredsøe et al. 1992`
/// / `DTU Eq 7`) :
/// $$T^* = \frac{T_s\sqrt{g(s-1)d_{50}^3}}{D^2} = 0.02\,\theta^{-1.7}, \qquad S(t) = S_m\left(1 - e^{-t/T_s}\right)$$
///
/// Retourne `(T*, T_s (s), fraction_equilibre)` pour une durée `t_s_opt` (si `None`, fraction `0.0`).
///
/// Provenance : `[L: DTU_Pipeline_Seabed_Interaction.pdf p.11 (PDF p.12) Eq 7]`.
pub fn echelle_temps_conduite_dtu(
    d_conduite: f64,
    d50: f64,
    rho_s: f64,
    rho_w: f64,
    theta_shields: f64,
    t_ecoule_opt_s: Option<f64>,
) -> Result<(f64, f64, f64), ErreurDomaine> {
    check_pos("DTU Temps Affouillement (Eq 7)", "D (m)", d_conduite)?;
    check_pos("DTU Temps Affouillement (Eq 7)", "d50 (m)", d50)?;
    check_pos("DTU Temps Affouillement (Eq 7)", "theta (-)", theta_shields)?;
    if !rho_s.is_finite() || !rho_w.is_finite() || rho_w <= 0.0 || rho_s <= rho_w {
        return Err(ErreurDomaine::new(
            "DTU Temps Affouillement (Eq 7)",
            "rho_s - rho_w",
            rho_s - rho_w,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La masse volumique des grains rho_s doit dépasser rho_w > 0.",
        ));
    }
    let s = rho_s / rho_w;
    let t_star = 0.02 * theta_shields.powf(-1.7);
    let ts_s = t_star * d_conduite * d_conduite / (G * (s - 1.0) * d50.powi(3)).sqrt();
    let frac = match t_ecoule_opt_s {
        Some(t) => {
            if !t.is_finite() || t < 0.0 {
                return Err(ErreurDomaine::new(
                    "DTU Temps Affouillement (Eq 7)",
                    "temps t (s)",
                    t,
                    (0.0, f64::INFINITY),
                    "Le temps écoulé t doit être >= 0 et fini.",
                ));
            }
            1.0 - (-t / ts_s).exp()
        }
        None => 0.0,
    };
    Ok((t_star, ts_s, frac))
}

/// Affouillement en **tête (musoir) de digue verticale** sous houle (`CEM Eqs VI-5-257 & 258 p.261`).
///
/// - `circulaire == true` (`Eq 257`, valide $1 \le KC < 10$) :
///   $S_m / B = 0.5\,C_u\,[1 - \exp(-0.175\,(KC - 1))]$ ($C_u = 1.0$ moyenne).
/// - `circulaire == false` (tête carrée `Eq 258`, valide $KC \ge 0.7318$) :
///   $S_m / B = -0.09 + 0.123\,KC$.
///
/// Provenance : `[L: CEM Part VI Ch. 5 Eqs VI-5-257..258 p.VI-5-261]`.
pub fn affouillement_tete_digue_verticale(
    circulaire: bool,
    largeur_b: f64,
    u_m: f64,
    periode: f64,
    c_u: f64,
) -> Result<(f64, f64), ErreurDomaine> {
    check_pos("TeteDigueVerticale (257-258)", "B (m)", largeur_b)?;
    check_pos("TeteDigueVerticale (257-258)", "u_m (m/s)", u_m)?;
    check_pos("TeteDigueVerticale (257-258)", "T (s)", periode)?;
    check_pos("TeteDigueVerticale (257-258)", "Cu", c_u)?;
    let kc = u_m * periode / largeur_b;
    let s_m = if circulaire {
        if !(1.0..10.0).contains(&kc) {
            return Err(ErreurDomaine::new(
                "TeteDigueVerticale (257)",
                "KC",
                kc,
                (1.0, 9.9999),
                "Eq (VI-5-257) pour tête verticale circulaire est valide sur 1 <= KC < 10.",
            ));
        }
        0.5 * c_u * (1.0 - (-0.175 * (kc - 1.0)).exp()) * largeur_b
    } else {
        if kc < 0.732 || kc > 10.0 {
            return Err(ErreurDomaine::new(
                "TeteDigueVerticale (258)",
                "KC",
                kc,
                (0.732, 10.0),
                "Eq (VI-5-258) pour tête verticale carrée exige KC in [0.732, 10].",
            ));
        }
        (-0.09 + 0.123 * kc) * largeur_b
    };
    Ok((kc, s_m))
}

/// Affouillement en **musoir à talus `1:1.5`** (`CEM Eqs VI-5-262..263 p.265`) avec $U_m$ linéaire
/// calculé pour $H = H_s / \sqrt{2}$ et $T_p$.
///
/// Provenance : `[L: CEM Part VI Ch. 5 Eqs VI-5-262..263 p.VI-5-265]`.
pub fn affouillement_musoir_talus(
    largeur_b_pied: f64,
    h_s: f64,
    t_p: f64,
    profondeur: f64,
    c_u: f64,
) -> Result<(f64, f64, f64), ErreurDomaine> {
    check_pos("MusoirTalus (262-263)", "B_pied (m)", largeur_b_pied)?;
    check_pos("MusoirTalus (262-263)", "Hs (m)", h_s)?;
    check_pos("MusoirTalus (262-263)", "Tp (s)", t_p)?;
    check_pos("MusoirTalus (262-263)", "h (m)", profondeur)?;
    check_pos("MusoirTalus (262-263)", "Cu", c_u)?;
    let k = resoudre_k(t_p, profondeur)?;
    let h_rms = h_s / SQRT_2;
    let u_m = PI * h_rms / (t_p * (k * profondeur).sinh());
    let kc = u_m * t_p / largeur_b_pied;
    if kc < 0.05 {
        return Err(ErreurDomaine::new(
            "MusoirTalus (262)",
            "KC",
            kc,
            (0.05, f64::INFINITY),
            "Eq (VI-5-262) requiert KC >= 0.05.",
        ));
    }
    let s_m = 0.04 * c_u * (1.0 - (-4.0 * (kc - 0.05)).exp()) * largeur_b_pied;
    Ok((u_m, kc, s_m))
}

/// Affouillement maximal au tronc d'une digue verticale sous **houle régulière** (Xie 1981, 1985) :
/// $$\frac{S_m}{H} = \frac{0.4}{[\sinh(kh)]^{1.35}} \qquad (\text{au premier nœud } x = L/4)$$
///
/// Provenance : `[L: CEM Part VI Ch. 5 Fig VI-5-115 & Eq VI-5-253 p.VI-5-258]`.
pub fn affouillement_tronc_vertical_xie(
    hauteur_h: f64,
    periode: f64,
    profondeur_h: f64,
) -> Result<f64, ErreurDomaine> {
    check_pos("TroncVertical Xie (253)", "H (m)", hauteur_h)?;
    check_pos("TroncVertical Xie (253)", "T (s)", periode)?;
    check_pos("TroncVertical Xie (253)", "h (m)", profondeur_h)?;
    let k = resoudre_k(periode, profondeur_h)?;
    let kh = k * profondeur_h;
    if !(0.05..=3.0).contains(&kh) {
        return Err(ErreurDomaine::new(
            "TroncVertical Xie (253)",
            "k*h",
            kh,
            (0.05, 3.0),
            "La loi de Xie au pied d'ouvrage exige k*h in [0.05, 3.0].",
        ));
    }
    Ok(0.4 * hauteur_h / kh.sinh().powf(1.35))
}

/// Affouillement maximal au tronc d'une digue verticale sous **houle irrégulière** (Hughes & Fowler 1991) :
/// $$\frac{(u_{\text{rms}})_m}{g k_p T_p H_{m0}} = \frac{\sqrt{2}}{4\pi\cosh(k_p h)}\left[0.54\,\cosh\!\left(\frac{1.5 - k_p h}{2.8}\right)\right]$$
/// $$\frac{S_m}{(u_{\text{rms}})_m T_p} = \frac{0.05}{[\sinh(k_p h)]^{0.35}}, \qquad 0.05 < k_p h < 3.0$$
///
/// Retourne `((u_rms)_m, S_m)`.
///
/// Provenance : `[L: CEM Part VI Ch. 5 Eqs VI-5-254..255 p.VI-5-259]`.
pub fn affouillement_tronc_vertical_hughes_fowler(
    hm0: f64,
    t_p: f64,
    profondeur_h: f64,
) -> Result<(f64, f64), ErreurDomaine> {
    check_pos("TroncVertical HughesFowler (254-255)", "Hm0 (m)", hm0)?;
    check_pos("TroncVertical HughesFowler (254-255)", "Tp (s)", t_p)?;
    check_pos("TroncVertical HughesFowler (254-255)", "h (m)", profondeur_h)?;
    let k_p = resoudre_k(t_p, profondeur_h)?;
    let kh = k_p * profondeur_h;
    if kh <= 0.05 || kh >= 3.0 {
        return Err(ErreurDomaine::new(
            "TroncVertical HughesFowler (254-255)",
            "kp*h",
            kh,
            (0.05, 3.0),
            "Eqs (VI-5-254..255) sont validées exclusivement pour 0.05 < kp*h < 3.0.",
        ));
    }
    let u_rms_m = (SQRT_2 / (4.0 * PI * kh.cosh()))
        * (0.54 * ((1.5 - kh) / 2.8).cosh())
        * G
        * k_p
        * t_p
        * hm0;
    let s_m = 0.05 * u_rms_m * t_p / kh.sinh().powf(0.35);
    Ok((u_rms_m, s_m))
}

/// Diamètre adimensionnel $D_*$ (`CEM III-6 p.III-6-30`) et paramètre critique de Shields
/// $\theta_{\text{cr}}$ (`Soulsby & Whitehouse 1997`) :
/// $$D_* = d_{50}\left[\frac{g(s - 1)}{\nu^2}\right]^{1/3}, \qquad \theta_{\text{cr}} = \frac{0.30}{1 + 1.2 D_*} + 0.055\left(1 - e^{-0.020 D_*}\right)$$
///
/// Provenance : `[L: CEM III-6 p.III-6-30]`, `[V: Soulsby & Whitehouse 1997 ISBN 0-7277-2585-8]`.
pub fn shields_critique_soulsby(
    d50: f64,
    rho_s: f64,
    rho_w: f64,
    nu: f64,
) -> Result<(f64, f64), ErreurDomaine> {
    check_pos("SoulsbyShieldsCr", "d50 (m)", d50)?;
    check_pos("SoulsbyShieldsCr", "nu (m^2/s)", nu)?;
    if !rho_s.is_finite() || !rho_w.is_finite() || rho_w <= 0.0 || rho_s <= rho_w {
        return Err(ErreurDomaine::new(
            "SoulsbyShieldsCr",
            "rho_s - rho_w",
            rho_s - rho_w,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La densité du sédiment doit dépasser rho_w > 0.",
        ));
    }
    let s = rho_s / rho_w;
    let d_star = d50 * (G * (s - 1.0) / (nu * nu)).cbrt();
    let theta_cr = 0.30 / (1.0 + 1.2 * d_star) + 0.055 * (1.0 - (-0.020 * d_star).exp());
    Ok((d_star, theta_cr))
}

/// Cisaillement oscillatoire maximal au fond et critère de mise en mouvement (`Swart 1974` + `Shields`)
/// à partir de l'amplitude de vitesse au fond $|u_{\text{bed}}|$ (issue p. ex. d'un clapotis oblique) :
/// $$A = \frac{|u_{\text{bed}}|\,T}{2\pi}, \qquad k_s = 2.5\,d_{50}, \qquad f_w = \exp\!\left[5.213\left(\frac{k_s}{A}\right)^{0.194} - 5.977\right]$$
/// $$\tau_w = \frac{1}{2}\rho_w\,f_w\,|u_{\text{bed}}|^2, \qquad \theta_w = \frac{\tau_w}{\rho_w g (s - 1) d_{50}}$$
///
/// Rejette $A / k_s \le 1.0$ (hors domaine turbulent rugueux de Swart, utiliser jonction laminaire/transition).
///
/// Provenance : `[L: CEM III-6 ; CIRIA C683 ; Soulsby & Whitehouse 1997]`.
pub fn cisaillement_swart_fond(
    u_bed_abs: f64,
    periode: f64,
    d50: f64,
    rho_s: f64,
    rho_w: f64,
    nu: f64,
) -> Result<ResultatShieldsSwart, ErreurDomaine> {
    check_pos("SwartShields", "u_bed (m/s)", u_bed_abs)?;
    check_pos("SwartShields", "T (s)", periode)?;
    let (d_star, theta_cr) = shields_critique_soulsby(d50, rho_s, rho_w, nu)?;
    let s = rho_s / rho_w;
    let excursion_a = u_bed_abs * periode / (2.0 * PI);
    let k_s = 2.5 * d50;
    if excursion_a <= k_s {
        return Err(ErreurDomaine::new(
            "SwartShields",
            "A / ks",
            excursion_a / k_s,
            (1.000001, f64::INFINITY),
            "La formule de frottement rugueux de Swart (1974) requiert A > ks (= 2.5 d50).",
        ));
    }
    let fw = (5.213 * (k_s / excursion_a).powf(0.194) - 5.977).exp();
    let tau_w_pa = 0.5 * rho_w * fw * u_bed_abs * u_bed_abs;
    let theta_w = tau_w_pa / (rho_w * G * (s - 1.0) * d50);
    let ratio_shields = theta_w / theta_cr;
    Ok(ResultatShieldsSwart {
        d_star,
        theta_cr,
        excursion_a,
        facteur_frottement_fw: fw,
        tau_w_pa,
        theta_w,
        ratio_shields,
        en_mouvement: theta_w > theta_cr,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pieux_et_conduites_table_5_3_2() {
        let cases = [
            (8.0, 0.07571, 0.0, 0.18125, 0.28284),
            (15.0, 0.30761, 0.11647, 0.40775, 0.38730),
            (30.0, 0.66722, 0.49597, 0.80261, 0.54772),
            (100.0, 1.22251, 1.47368, 1.68332, 1.00000),
        ];
        for (kc, c, s90, s45, pipe) in cases {
            let p_c = affouillement_pieu_houle(FormePieu::Circulaire, 1.0, kc / 10.0, 10.0).unwrap();
            let p_90 = affouillement_pieu_houle(FormePieu::Carre90, 1.0, kc / 10.0, 10.0).unwrap();
            let p_45 = affouillement_pieu_houle(FormePieu::Carre45, 1.0, kc / 10.0, 10.0).unwrap();
            let (_, sm_pipe, _) = affouillement_conduite_houle(1.0, kc / 10.0, 10.0, 0.0).unwrap();
            assert!((p_c.s_m_sur_d - c).abs() < 1e-4, "kc={kc}");
            assert!((p_90.s_m_sur_d - s90).abs() < 1e-4, "kc={kc}");
            assert!((p_45.s_m_sur_d - s45).abs() < 1e-4, "kc={kc}");
            assert!((sm_pipe - pipe).abs() < 1e-4, "kc={kc}");
        }
    }

    #[test]
    fn musoir_et_tronc_vertical_fixtures_5_3_2() {
        let u_m = 2.336370;
        let t = 10.0;
        let (kc20, s_c20) = affouillement_tete_digue_verticale(true, 20.0, u_m, t, 1.0).unwrap();
        let (_, s_sq20) = affouillement_tete_digue_verticale(false, 20.0, u_m, t, 1.0).unwrap();
        assert!((kc20 - 1.16819).abs() < 1e-4);
        assert!((s_c20 - 0.2900).abs() < 1e-3);
        assert!((s_sq20 - 1.0737).abs() < 1e-3);

        let (kc8, s_c8) = affouillement_tete_digue_verticale(true, 8.0, u_m, t, 1.0).unwrap();
        let (_, s_sq8) = affouillement_tete_digue_verticale(false, 8.0, u_m, t, 1.0).unwrap();
        assert!((kc8 - 2.92046).abs() < 1e-4);
        assert!((s_c8 - 1.1417).abs() < 1e-3);
        assert!((s_sq8 - 2.1537).abs() < 1e-3);

        // Xie & Hughes-Fowler (h=13 m, H=4 m, Tp=10 s)
        let s_xie = affouillement_tronc_vertical_xie(4.0, 10.0, 13.0).unwrap();
        let (u_rms_m, s_hf) = affouillement_tronc_vertical_hughes_fowler(4.0, 10.0, 13.0).unwrap();
        assert!((s_xie - 1.9054).abs() < 1e-3);
        assert!((u_rms_m - 1.12726).abs() < 1e-4);
        assert!((s_hf - 0.5897).abs() < 1e-3);
    }

    #[test]
    fn shields_swart_et_dtu_fixtures_5_3_3() {
        // Au pied de mur : |u_bed| = 1.118468 m/s
        let r0 = cisaillement_swart_fond(1.118468, 10.0, 0.0002, RHO_QUARTZ, RHO_EAU_MER, NU_EAU_MER)
            .unwrap();
        assert!((r0.d_star - 4.4501).abs() < 1e-3);
        assert!((r0.theta_cr - 0.05200).abs() < 1e-4);
        assert!((r0.excursion_a - 1.7801).abs() < 1e-3);
        assert!((r0.facteur_frottement_fw - 0.007371).abs() < 1e-5);
        assert!((r0.tau_w_pa - 4.726).abs() < 5e-2);
        assert!((r0.theta_w - 1.4828).abs() < 2e-3);
        assert!(r0.en_mouvement);

        let (t_star, ts_s, _) =
            echelle_temps_conduite_dtu(1.0, 0.0002, RHO_QUARTZ, RHO_EAU_MER, r0.theta_w, None)
                .unwrap();
        assert!((t_star - 0.010237).abs() < 1e-4);
        assert!((ts_s - 917.95).abs() < 2.0);

        // Au 1er nœud : |u_bed| = 2.336370 m/s
        let rn = cisaillement_swart_fond(2.336370, 10.0, 0.0002, RHO_QUARTZ, RHO_EAU_MER, NU_EAU_MER)
            .unwrap();
        assert!((rn.excursion_a - 3.7184).abs() < 1e-3);
        assert!((rn.facteur_frottement_fw - 0.006395).abs() < 1e-5);
        assert!((rn.tau_w_pa - 17.891).abs() < 5e-2);
        assert!((rn.theta_w - 5.6133).abs() < 5e-3);
        assert!((rn.ratio_shields - 107.95).abs() < 0.2);
    }

    #[test]
    fn domaine_negatif_affouillement() {
        assert!(affouillement_conduite_houle(1.0, 0.1, 10.0, 0.0).is_err()); // KC = 1 <= 2
        assert!(affouillement_conduite_houle(1.0, 40.0, 10.0, 0.0).is_err()); // KC = 400 >= 300
        assert!(affouillement_conduite_courant_lit_vif(1.0, 0.4, 0.5).is_err()); // U <= Uc
        assert!(affouillement_tete_digue_verticale(true, 50.0, 0.5, 10.0, 1.0).is_err()); // KC < 1
        assert!(affouillement_tronc_vertical_hughes_fowler(4.0, 10.0, 500.0).is_err()); // kh >= 3
        assert!(cisaillement_swart_fond(0.0001, 10.0, 0.01, RHO_QUARTZ, RHO_EAU_MER, NU_EAU_MER).is_err());
    }
}
