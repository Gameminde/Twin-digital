//! Recherche d'analogues empiriques CLASH par distance pondérée sur 15 variables adimensionnelles.
//!
//! Remplace `clash_residual.onnx` (rejeté en audit V2 : $R^2 = -0.3193$, fuite d'échelle et
//! effondrement à `-30`). Produit des analogues expérimentaux traçables (`TestName`, `Reference`,
//! `WF`), des quantiles pondérés `[q10, q25, q50, q75, q90]` sur $\log_{10}(q^*)$ et un contrôle
//! d'enveloppe `d_mean` bloquant toute prédiction hors domaine (`OutOfDomain -> [NV]`).
//!
//! Provenance : `[V]/[C]` `docs/AUDIT_DATASETS_V2.md §3.1–3.3`, `data/clash/clash_analogues_v2.json`.

use crate::provenance::{Niveau, Provenance};
use core::fmt;
use std::cmp::Ordering;
use std::f64::consts::PI;

/// Gravité exacte employée lors du calage des grandeurs adimensionnelles CLASH ($\text{m/s}^2$).
pub const G_CLASH: f64 = 9.81;

/// Nombre de descripteurs adimensionnels.
pub const NB_FEATURES_CLASH: usize = 15;

/// Plancher de bande passante du noyau gaussien (`kernel_defaults.gaussian_bandwidth_floor`).
pub const GAUSSIAN_BANDWIDTH_FLOOR: f64 = 0.25;

/// Décalage du noyau inverse carré (`kernel_defaults.inv_sq_offset`).
pub const INV_SQ_OFFSET: f64 = 0.05;

/// Seuils d'enveloppe sur `d_mean` calibrés sur `k10_gauss_allpool` (`[C]`).
pub const D_MEAN_IN_DOMAIN_P90: f64 = 3.514_237_217_391_204;
pub const D_MEAN_MARGINAL_P95: f64 = 4.272_254_581_817_54;
pub const D_MEAN_EXTRAPOLATED_P99: f64 = 6.577_100_855_291_596;

/// Noms ordonnés des 15 variables du vecteur d'analogues CLASH (`data/clash/clash_analogues_v2.json`).
pub const FEATURE_NAMES_CLASH: [&str; NB_FEATURES_CLASH] = [
    "Rc_Hm0t",
    "Ac_Hm0t",
    "Hm0t_Lm10t",
    "gf",
    "cotad_log",
    "cotaincl_clip",
    "beta_deg",
    "h_Lm10t",
    "ht_Hm0t",
    "B_Lm10t",
    "db_Hm0t",
    "Gc_Lm10t",
    "Bt_Lm10t",
    "is_vertical",
    "is_rc_neg",
];

/// Poids physiques EurOtop `WEIGHTS_PHYSICS` (`AUDIT_DATASETS_V2.md §3.1`).
pub const PHYSICS_WEIGHTS_CLASH: [f64; NB_FEATURES_CLASH] = [
    3.0, 1.5, 1.8, 2.5, 2.5, 1.2, 1.5, 1.0, 1.2, 1.2, 0.8, 0.8, 0.6, 4.0, 5.0,
];

/// Centres globaux exacts `global_scaler_center` (moyennes sur `8,864` essais propres).
pub const GLOBAL_SCALER_CENTER_CLASH: [f64; NB_FEATURES_CLASH] = [
    1.4148808174092646,
    1.3151813989765058,
    0.03202328172664083,
    0.7114470122480206,
    0.9330716165577131,
    2.127676595668748,
    3.9178136281588447,
    0.12272706441606523,
    3.2081965653087603,
    0.020849049992744204,
    0.12875766357444457,
    0.028353516969761943,
    0.02408799540636991,
    0.19618682310469315,
    0.0,
];

/// Échelles globales exactes `global_scaler_scale` (écarts-types sur `8,864` essais, `1.0` sur indicateurs).
pub const GLOBAL_SCALER_SCALE_CLASH: [f64; NB_FEATURES_CLASH] = [
    0.6875055443498495,
    0.6959439948963404,
    0.014690749630991744,
    0.27553178532360945,
    0.5551369389544717,
    1.6930321042098226,
    12.453477855527542,
    0.11105225250116145,
    2.502085682241921,
    0.06885306794893453,
    0.3741712971930829,
    0.04212692982471478,
    0.05463150823396822,
    1.0,
    1.0,
];

/// Mode de pondération des $k$ plus proches voisins.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModeNoyauClash {
    /// Noyau gaussien adaptatif `bw = max(median(d_1..k), 0.25)` (`k10_gauss_wfpool` défaut).
    Gaussien,
    /// Noyau inverse carré `1 / (d_i + 0.05)^2`.
    InverseCarre,
    /// Poids uniformes `1`.
    Uniforme,
}

/// Sous-corpus utilisé pour l'interrogation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PoolAnaloguesClash {
    /// Essais à fiabilité élevée `WF > 0` (`wf_pool_eligible == true`, 8 195 essais).
    WfFiableSeulement,
    /// Corpus propre complet (`8,864` essais).
    ToutCorpus,
}

/// Statut d'appartenance à l'enveloppe empirique calibrée (`AUDIT_DATASETS_V2.md §3.3`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EnvelopeStatus {
    /// $d_{\text{mean}} \le 3.514237$ ($p_{90}$) : couverture physique fiable.
    InDomain,
    /// $3.514237 < d_{\text{mean}} \le 4.272255$ ($p_{95}$) : voisinage clairsemé.
    Marginal,
    /// $4.272255 < d_{\text{mean}} \le 6.577101$ ($p_{99}$) : extrapolation à forte dispersion.
    Extrapolated,
    /// $d_{\text{mean}} > 6.577101$ ($> p_{99}$) : hors enveloppe $\implies$ estimation bloquée `[NV]`.
    OutOfDomain,
}

impl EnvelopeStatus {
    #[must_use]
    pub fn depuis_d_mean(d_mean: f64) -> Self {
        if !d_mean.is_finite() || d_mean > D_MEAN_EXTRAPOLATED_P99 {
            Self::OutOfDomain
        } else if d_mean > D_MEAN_MARGINAL_P95 {
            Self::Extrapolated
        } else if d_mean > D_MEAN_IN_DOMAIN_P90 {
            Self::Marginal
        } else {
            Self::InDomain
        }
    }

    #[must_use]
    pub const fn est_presentable(self) -> bool {
        !matches!(self, Self::OutOfDomain)
    }

    #[must_use]
    pub const fn provenance_niveau(self) -> Niveau {
        match self {
            Self::OutOfDomain => Niveau::NonVerifie,
            _ => Niveau::Calcule,
        }
    }
}

/// Paramètres géométriques et hydrauliques d'une requête d'analogue CLASH.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RequeteClash {
    pub hm0_toe_m: f64,
    pub tm_m1_0_toe_s: f64,
    pub beta_deg: f64,
    pub h_m: f64,
    pub ht_m: f64,
    pub bt_m: f64,
    pub hb_m: f64,
    pub b_berm_m: f64,
    pub rc_m: f64,
    pub ac_m: f64,
    pub gc_m: f64,
    pub cotad: f64,
    pub cotaincl: f64,
    pub gf: f64,
    /// Permet d'exclure un identifiant `Reference` donné (garantie LORO sans fuite).
    pub exclude_reference_id: Option<i32>,
}

/// Enregistrement typé du corpus CLASH (fourni au domaine par le chargeur JSON de `engine`).
#[derive(Debug, Clone, PartialEq)]
pub struct EnregistrementClash {
    pub id: usize,
    pub test_name: String,
    pub reference_id: i32,
    pub reference_citation: Option<String>,
    pub hm0_toe_m: f64,
    pub tm_m1_0_toe_s: f64,
    pub beta_deg: f64,
    pub h_m: f64,
    pub ht_m: f64,
    pub bt_m: f64,
    pub hb_m: f64,
    pub b_berm_m: f64,
    pub rc_m: f64,
    pub ac_m: f64,
    pub gc_m: f64,
    pub cotad: f64,
    pub cotaincl: f64,
    pub gf: f64,
    pub wf_pool_eligible: bool,
    pub q_obs_m3_s_m: f64,
    pub log10_q_star: f64,
}

/// Erreur de validation ou de requête CLASH.
#[derive(Debug, Clone, PartialEq)]
pub enum ErreurClash {
    ParametreInvalide(&'static str),
    CorpusVideOuInsuffisant { requis: usize, disponibles: usize },
}

impl fmt::Display for ErreurClash {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ParametreInvalide(champ) => {
                write!(f, "paramètre d'entrée CLASH invalide ou non fini : {champ}")
            }
            Self::CorpusVideOuInsuffisant {
                requis,
                disponibles,
            } => write!(
                f,
                "corpus d'analogues CLASH insuffisant : {disponibles} disponibles pour k={requis}"
            ),
        }
    }
}

impl std::error::Error for ErreurClash {}

/// Un essai expérimental retenu comme plus proche analogue.
#[derive(Debug, Clone, PartialEq)]
pub struct AnalogueTrouve {
    pub id: usize,
    pub test_name: String,
    pub reference_id: i32,
    pub reference_citation: Option<String>,
    pub wf_pool_eligible: bool,
    pub distance: f64,
    pub poids_noyau: f64,
    pub log10_q_star: f64,
    pub q_obs_m3_s_m: f64,
    /// Débit ré-échellé sur le $H_{m0,\text{toe}}$ de la requête : $10^{\log_{10} q^*} \sqrt{9.81 H_{m0,\text{toe}}^3}$ [m³/s/m].
    pub q_reechelle_m3_s_m: f64,
}

/// Résultat complet d'une recherche d'analogues CLASH.
#[derive(Debug, Clone, PartialEq)]
pub struct ResultatAnaloguesClash<'a> {
    pub envelope: EnvelopeStatus,
    /// `false` dès que `envelope == OutOfDomain` (`q_median_m3_s_m == None`, niveau `[NV]`).
    pub est_presentable: bool,
    /// Médiane empirique pondérée $q_{50}$ ré-échellée [m³/s/m] — `None` si `OutOfDomain`.
    pub q_median_m3_s_m: Option<f64>,
    /// Quantiles `[q10, q25, q50, q75, q90]` ré-échellés [m³/s/m] — `None` si `OutOfDomain`.
    pub quantiles_q_m3_s_m: Option<[f64; 5]>,
    /// Quantiles bruts `[q10, q25, q50, q75, q90]` sur $\log_{10}(q^*)$ (conservés pour audit).
    pub quantiles_log10_q_star: [f64; 5],
    pub d_min: f64,
    pub d_mean: f64,
    pub bandwidth: f64,
    pub analogues: Vec<AnalogueTrouve>,
    pub provenance: Provenance<'a>,
    pub diagnostic: &'static str,
}

#[inline]
fn borner(val: f64, lo: f64, hi: f64) -> f64 {
    if val < lo {
        lo
    } else if val > hi {
        hi
    } else {
        val
    }
}

/// Construit le vecteur brut des 15 descripteurs exactement selon `build_analogue_matrix`
/// (`v2_clash_audit_and_analogue.py:580-600`, `G_CLASH = 9.81`).
pub fn construire_features_bruts(r: &RequeteClash) -> Result<[f64; NB_FEATURES_CLASH], ErreurClash> {
    let checks = [
        ("hm0_toe_m", r.hm0_toe_m, true),
        ("tm_m1_0_toe_s", r.tm_m1_0_toe_s, true),
        ("beta_deg", r.beta_deg, false),
        ("h_m", r.h_m, false),
        ("ht_m", r.ht_m, false),
        ("bt_m", r.bt_m, false),
        ("hb_m", r.hb_m, false),
        ("b_berm_m", r.b_berm_m, false),
        ("rc_m", r.rc_m, false),
        ("ac_m", r.ac_m, false),
        ("gc_m", r.gc_m, false),
        ("cotad", r.cotad, false),
        ("cotaincl", r.cotaincl, false),
        ("gf", r.gf, true),
    ];
    for &(nom, v, strict_pos) in &checks {
        if !v.is_finite() || (strict_pos && v <= 0.0) {
            return Err(ErreurClash::ParametreInvalide(nom));
        }
    }
    if !r.beta_deg.is_finite() || r.beta_deg.abs() > 90.0 {
        return Err(ErreurClash::ParametreInvalide("beta_deg"));
    }
    if r.h_m < 0.0 {
        return Err(ErreurClash::ParametreInvalide("h_m"));
    }

    let lm10 = G_CLASH * r.tm_m1_0_toe_s * r.tm_m1_0_toe_s / (2.0 * PI);
    let rc_h = r.rc_m / r.hm0_toe_m;
    let beta_abs = r.beta_deg.abs();

    Ok([
        borner(rc_h, -3.0, 10.0),
        borner(r.ac_m / r.hm0_toe_m, -3.0, 10.0),
        borner(r.hm0_toe_m / lm10, 0.0, 0.25),
        r.gf,
        borner(r.cotad, 0.0, 25.0).ln_1p(),
        borner(r.cotaincl, -5.0, 25.0),
        beta_abs,
        borner(r.h_m / lm10, 0.0, 5.0),
        borner(r.ht_m / r.hm0_toe_m, -1.0, 30.0),
        borner(r.b_berm_m / lm10, 0.0, 1.5),
        borner(r.hb_m.abs() / r.hm0_toe_m, 0.0, 10.0),
        borner(r.gc_m / lm10, 0.0, 1.5),
        borner(r.bt_m / lm10, 0.0, 1.5),
        if r.cotad <= 0.05 { 1.0 } else { 0.0 },
        if rc_h < 0.0 { 1.0 } else { 0.0 },
    ])
}

/// Applique la standardisation globale et la pondération physique `z_j * w_j`.
#[must_use]
pub fn standardiser_et_ponderer(raw: &[f64; NB_FEATURES_CLASH]) -> [f64; NB_FEATURES_CLASH] {
    let mut z = [0.0; NB_FEATURES_CLASH];
    for j in 0..NB_FEATURES_CLASH {
        let scale = GLOBAL_SCALER_SCALE_CLASH[j].max(1e-3);
        z[j] = ((raw[j] - GLOBAL_SCALER_CENTER_CLASH[j]) / scale) * PHYSICS_WEIGHTS_CLASH[j];
    }
    z
}

impl EnregistrementClash {
    /// Convertit un enregistrement corpus en requête géométrique (avec exclusion automatique de sa référence si voulu).
    #[must_use]
    pub fn comme_requete(&self, exclure_sa_reference: bool) -> RequeteClash {
        RequeteClash {
            hm0_toe_m: self.hm0_toe_m,
            tm_m1_0_toe_s: self.tm_m1_0_toe_s,
            beta_deg: self.beta_deg,
            h_m: self.h_m,
            ht_m: self.ht_m,
            bt_m: self.bt_m,
            hb_m: self.hb_m,
            b_berm_m: self.b_berm_m,
            rc_m: self.rc_m,
            ac_m: self.ac_m,
            gc_m: self.gc_m,
            cotad: self.cotad,
            cotaincl: self.cotaincl,
            gf: self.gf,
            exclude_reference_id: if exclure_sa_reference {
                Some(self.reference_id)
            } else {
                None
            },
        }
    }

    pub fn weighted_z_features(&self) -> Result<[f64; NB_FEATURES_CLASH], ErreurClash> {
        let raw = construire_features_bruts(&self.comme_requete(false))?;
        Ok(standardiser_et_ponderer(&raw))
    }
}

fn mediane(vals: &[f64]) -> f64 {
    let mut s = vals.to_vec();
    s.sort_by(|a, b| a.partial_cmp(b).unwrap_or(Ordering::Equal));
    let n = s.len();
    if n % 2 == 1 {
        s[n / 2]
    } else {
        0.5 * (s[n / 2 - 1] + s[n / 2])
    }
}

/// Quantiles pondérés exacts par interpolation linéaire sur la CDF au point milieu
/// (`v2_clash_audit_and_analogue.py:603-630`).
pub fn quantiles_ponderes(values: &[f64], weights: &[f64], qs: &[f64; 5]) -> [f64; 5] {
    let k = values.len();
    let mut pairs: Vec<(f64, f64)> = values.iter().copied().zip(weights.iter().copied()).collect();
    pairs.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(Ordering::Equal));

    let sum_w = pairs.iter().map(|p| p.1).sum::<f64>().max(1e-12);
    let mut cdf = Vec::with_capacity(k);
    let mut acc = 0.0;
    for &(_, w) in &pairs {
        let wn = w / sum_w;
        acc += wn;
        cdf.push(acc - 0.5 * wn);
    }

    let mut out = [0.0; 5];
    for (j, &q) in qs.iter().enumerate() {
        let r = cdf.iter().filter(|&&c| c < q).count();
        out[j] = if r == 0 {
            pairs[0].0
        } else if r >= k {
            pairs[k - 1].0
        } else {
            let cl = cdf[r - 1];
            let cr = cdf[r];
            let t = (q - cl) / (cr - cl).max(1e-12);
            pairs[r - 1].0 + t * (pairs[r].0 - pairs[r - 1].0)
        };
    }
    out
}

/// Exécute la recherche des `k` plus proches analogues CLASH sans fuite et applique
/// les garde-fous d'enveloppe (`OutOfDomain -> [NV]`, estimation ponctuelle bloquée).
///
/// Provenance : `[V]/[C]` `AUDIT_DATASETS_V2.md §3.1–3.3`.
pub fn rechercher_analogues_clash(
    corpus: &[EnregistrementClash],
    requete: &RequeteClash,
    k: usize,
    mode_noyau: ModeNoyauClash,
    pool: PoolAnaloguesClash,
) -> Result<ResultatAnaloguesClash<'static>, ErreurClash> {
    if k == 0 {
        return Err(ErreurClash::ParametreInvalide("k"));
    }
    let raw_q = construire_features_bruts(requete)?;
    let wz_q = standardiser_et_ponderer(&raw_q);

    let mut candidats: Vec<(f64, &EnregistrementClash)> = Vec::new();
    for rec in corpus {
        if matches!(pool, PoolAnaloguesClash::WfFiableSeulement) && !rec.wf_pool_eligible {
            continue;
        }
        if let Some(ref_exclu) = requete.exclude_reference_id
            && rec.reference_id == ref_exclu
        {
            continue;
        }
        if let Ok(wz_r) = rec.weighted_z_features() {
            let mut d2 = 0.0;
            for j in 0..NB_FEATURES_CLASH {
                let diff = wz_q[j] - wz_r[j];
                d2 += diff * diff;
            }
            candidats.push((d2.sqrt(), rec));
        }
    }

    if candidats.len() < k {
        return Err(ErreurClash::CorpusVideOuInsuffisant {
            requis: k,
            disponibles: candidats.len(),
        });
    }

    candidats.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(Ordering::Equal));
    let top_k = &candidats[..k];
    let dists: Vec<f64> = top_k.iter().map(|&(d, _)| d).collect();
    let ys: Vec<f64> = top_k.iter().map(|&(_, r)| r.log10_q_star).collect();

    let d_min = dists[0];
    let d_mean = dists.iter().sum::<f64>() / (k as f64);
    let med_d = mediane(&dists);
    let bandwidth = med_d.max(GAUSSIAN_BANDWIDTH_FLOOR);

    let weights: Vec<f64> = dists
        .iter()
        .map(|&d| match mode_noyau {
            ModeNoyauClash::Uniforme => 1.0,
            ModeNoyauClash::InverseCarre => 1.0 / (d + INV_SQ_OFFSET).powi(2),
            ModeNoyauClash::Gaussien => (-0.5 * (d / bandwidth).powi(2)).exp(),
        })
        .collect();

    let qs_log10 = quantiles_ponderes(&ys, &weights, &[0.10, 0.25, 0.50, 0.75, 0.90]);
    let facteur_q = (G_CLASH * requete.hm0_toe_m.powi(3)).sqrt();
    let mut qs_q = [0.0; 5];
    for j in 0..5 {
        qs_q[j] = 10.0_f64.powf(qs_log10[j]) * facteur_q;
    }

    let envelope = EnvelopeStatus::depuis_d_mean(d_mean);
    let est_presentable = envelope.est_presentable();
    let (q_median_m3_s_m, quantiles_q_m3_s_m, provenance, diagnostic) = if est_presentable {
        let diag = match envelope {
            EnvelopeStatus::InDomain => {
                "Enveloppe fiable (d_mean <= 3.5142) : estimation empirique appuyée sur des essais analogues."
            }
            EnvelopeStatus::Marginal => {
                "Enveloppe marginale (3.5142 < d_mean <= 4.2723) : voisinage clairsemé, élargir la bande de lecture [q10, q90]."
            }
            EnvelopeStatus::Extrapolated => {
                "Enveloppe extrapolée (4.2723 < d_mean <= 6.5771) : dispersion élevée, confronter impérativement à EurOtop 2018."
            }
            EnvelopeStatus::OutOfDomain => unreachable!(),
        };
        (
            Some(qs_q[2]),
            Some(qs_q),
            Provenance::calculee("CLASH analogues (k-NN pondéré, AUDIT_DATASETS_V2 §3)"),
            diag,
        )
    } else {
        (
            None,
            None,
            Provenance::non_verifiee(
                "CLASH OutOfDomain (d_mean > 6.5771, p99) — estimation bloquée [NV]",
            ),
            "Hors domaine CLASH (d_mean > 6.5771) : estimation analogue supprimée [NV], repli obligatoire sur EurOtop 2018.",
        )
    };

    let analogues = top_k
        .iter()
        .zip(weights.iter())
        .map(|(&(d, r), &w)| AnalogueTrouve {
            id: r.id,
            test_name: r.test_name.clone(),
            reference_id: r.reference_id,
            reference_citation: r.reference_citation.clone(),
            wf_pool_eligible: r.wf_pool_eligible,
            distance: d,
            poids_noyau: w,
            log10_q_star: r.log10_q_star,
            q_obs_m3_s_m: r.q_obs_m3_s_m,
            q_reechelle_m3_s_m: 10.0_f64.powf(r.log10_q_star) * facteur_q,
        })
        .collect();

    Ok(ResultatAnaloguesClash {
        envelope,
        est_presentable,
        q_median_m3_s_m,
        quantiles_q_m3_s_m,
        quantiles_log10_q_star: qs_log10,
        d_min,
        d_mean,
        bandwidth,
        analogues,
        provenance,
        diagnostic,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_rec(id: usize, ref_id: i32, hm0: f64, rc: f64, beta: f64, logq: f64) -> EnregistrementClash {
        EnregistrementClash {
            id,
            test_name: format!("T-{id:03}"),
            reference_id: ref_id,
            reference_citation: None,
            hm0_toe_m: hm0,
            tm_m1_0_toe_s: 1.5,
            beta_deg: beta,
            h_m: 0.4,
            ht_m: 0.4,
            bt_m: 0.0,
            hb_m: -0.036,
            b_berm_m: 0.1,
            rc_m: rc,
            ac_m: rc,
            gc_m: 0.2,
            cotad: 2.0,
            cotaincl: 2.0,
            gf: 0.55,
            wf_pool_eligible: true,
            q_obs_m3_s_m: 10.0_f64.powf(logq) * (G_CLASH * hm0.powi(3)).sqrt(),
            log10_q_star: logq,
        }
    }

    #[test]
    fn parite_features_et_hb_abs_exacte() {
        // Reproduit la règle exacte db_Hm0t = |hb| / Hm0_t vérifiée sur la ligne 139 de clash_analogues_v2.json
        let r = mk_rec(0, 1, 0.068, 0.1, 0.0, -3.0);
        let raw = construire_features_bruts(&r.comme_requete(false)).unwrap();
        assert!((raw[10] - 0.5294117647058825).abs() < 1e-14);
        assert!((raw[13] - 0.0).abs() < 1e-15);
        assert!((raw[14] - 0.0).abs() < 1e-15);

        let r_vert_neg = EnregistrementClash {
            cotad: 0.0,
            rc_m: -0.02,
            cotaincl: -12.0, // doit être borné dans [-5, 25]
            ..r
        };
        let raw_vn = construire_features_bruts(&r_vert_neg.comme_requete(false)).unwrap();
        assert_eq!(raw_vn[5], -5.0);
        assert_eq!(raw_vn[13], 1.0);
        assert_eq!(raw_vn[14], 1.0);
    }

    #[test]
    fn enveloppe_out_of_domain_bloque_point_en_nv() {
        let mut corpus = Vec::new();
        for i in 0..12 {
            corpus.push(mk_rec(i, (i as i32) + 10, 0.10, 0.12, 0.0, -3.5));
        }
        // Requête extrême hors domaine : beta=80°, Rc/Hm0=9.5, h très grand
        let req_ood = RequeteClash {
            hm0_toe_m: 0.02,
            tm_m1_0_toe_s: 0.8,
            beta_deg: 80.0,
            h_m: 5.0,
            ht_m: 5.0,
            bt_m: 0.0,
            hb_m: 0.0,
            b_berm_m: 0.0,
            rc_m: 0.19,
            ac_m: 0.19,
            gc_m: 0.0,
            cotad: 0.0,
            cotaincl: 0.0,
            gf: 1.0,
            exclude_reference_id: None,
        };
        let res = rechercher_analogues_clash(
            &corpus,
            &req_ood,
            10,
            ModeNoyauClash::Gaussien,
            PoolAnaloguesClash::WfFiableSeulement,
        )
        .unwrap();
        assert_eq!(res.envelope, EnvelopeStatus::OutOfDomain);
        assert!(!res.est_presentable);
        assert!(res.q_median_m3_s_m.is_none());
        assert!(res.quantiles_q_m3_s_m.is_none());
        assert_eq!(res.provenance.niveau, Niveau::NonVerifie);
    }

    #[test]
    fn garde_loro_exclut_reference_requete_et_quantiles_exact() {
        let mut corpus = Vec::new();
        for i in 0..15 {
            corpus.push(mk_rec(i, if i < 5 { 99 } else { (i as i32) + 1 }, 0.10, 0.12, 0.0, -3.0 - 0.1 * (i as f64)));
        }
        let req = corpus[0].comme_requete(true); // exclude_reference_id = Some(99)
        let res = rechercher_analogues_clash(
            &corpus,
            &req,
            10,
            ModeNoyauClash::Gaussien,
            PoolAnaloguesClash::WfFiableSeulement,
        )
        .unwrap();
        assert!(res.analogues.iter().all(|a| a.reference_id != 99));
        assert_eq!(res.analogues.len(), 10);
        assert_eq!(res.envelope, EnvelopeStatus::InDomain);
        assert!(res.est_presentable);
        assert!(res.q_median_m3_s_m.is_some());
    }

    #[test]
    fn parite_exacte_python_rec10_clash_json() {
        let mk_real = |id,
                       ref_id,
                       hm0_t,
                       tm10_t,
                       h,
                       ht,
                       beta,
                       bt,
                       hb,
                       cotad,
                       rc,
                       ac,
                       bc,
                       gc,
                       gf,
                       cotaincl,
                       y| EnregistrementClash {
            id,
            test_name: format!("CLASH-{id}"),
            reference_id: ref_id,
            reference_citation: None,
            hm0_toe_m: hm0_t,
            tm_m1_0_toe_s: tm10_t,
            beta_deg: beta,
            h_m: h,
            ht_m: ht,
            bt_m: bt,
            hb_m: hb,
            b_berm_m: bc,
            rc_m: rc,
            ac_m: ac,
            gc_m: gc,
            cotad,
            cotaincl,
            gf,
            wf_pool_eligible: true,
            q_obs_m3_s_m: 10.0_f64.powf(y) * (G_CLASH * hm0_t * hm0_t * hm0_t).sqrt(),
            log10_q_star: y,
        };

        let q_rec = mk_real(
            10, 1, 0.063, 1.9683794466403164, 0.085, 0.085, 0.0, 0.0, 0.0, 0.0, 0.025, 0.08375, 0.0, 0.431875,
            1.0, 0.0, -2.086051953883416,
        );
        let pool = vec![
            mk_real(382, 19, 0.09366666666666666, 1.9105948349008666, 0.14533333333333331, 0.14533333333333331, 0.0, 0.0, 0.04349999999999999, 0.0, 0.097, 0.097, 0.07, 0.0, 1.0, 0.2533263157894737, -1.93844506216932),
            mk_real(381, 19, 0.08866666666666667, 1.7207407740195502, 0.14533333333333331, 0.14533333333333331, 0.0, 0.0, 0.04349999999999999, 0.0, 0.097, 0.097, 0.07, 0.0, 1.0, 0.26158695652173913, -2.05397571258895),
            mk_real(118, 6, 0.069, 1.5734575288330226, 0.12333333333333332, 0.12333333333333332, 0.0, 0.0, 0.0, 0.1, 0.038333333333333344, 0.038333333333333344, 0.0, 0.0, 0.9666666666666666, 0.1, -1.556490257794099),
            mk_real(114, 6, 0.066, 1.6132918966515801, 0.09, 0.09, 0.0, 0.0, 0.0, 0.1, 0.055, 0.055, 0.0, 0.0, 1.0, 0.1, -1.8689502817761456),
            mk_real(117, 6, 0.069, 1.5734575288330226, 0.12333333333333332, 0.12333333333333332, 0.0, 0.0, 0.0, 0.1, 0.021666666666666678, 0.021666666666666678, 0.0, 0.0, 1.0, 0.1, -1.460587499544248),
            mk_real(119, 6, 0.068, 1.5734575288330226, 0.12333333333333332, 0.12333333333333332, 0.0, 0.0, 0.0, 0.1, 0.04833333333333334, 0.04833333333333334, 0.0, 0.0, 0.8735294117647059, 0.1, -1.646412534459669),
            mk_real(385, 19, 0.09066666666666667, 1.8849796044644982, 0.10533333333333333, 0.10533333333333333, 0.0, 0.0, 0.0035000000000000144, 0.0, 0.13699999999999998, 0.13699999999999998, 0.07, 0.0, 1.0, 0.2495925414364641, -3.033744507434436),
            mk_real(384, 19, 0.08766666666666666, 1.7252611088024383, 0.10533333333333333, 0.10533333333333333, 0.0, 0.0, 0.0035000000000000144, 0.0, 0.13699999999999998, 0.13699999999999998, 0.07, 0.0, 1.0, 0.25566502463054186, -3.3476168760409672),
            mk_real(195, 8, 0.112, 2.1227272727272726, 0.134, 0.086, 0.0, 0.1, 0.0, 0.1, 0.05800000000000001, 0.034400000000000014, 0.0, 0.2, 1.0, 3.7683018867924525, -1.899165131950399),
            mk_real(380, 19, 0.06266666666666666, 1.4721223609606833, 0.14533333333333331, 0.14533333333333331, 0.0, 0.0, 0.04349999999999999, 0.0, 0.097, 0.097, 0.07, 0.0, 1.0, 0.3211436170212766, -3.00398129059355),
        ];

        let req = q_rec.comme_requete(true);
        let q_raw = construire_features_bruts(&req).unwrap();
        let expected_raw = [
            0.39682539682539686, 1.3293650793650795, 0.010414388323312063, 1.0, 0.0, 0.0, 0.0,
            0.014051158848913102, 1.3492063492063493, 0.0, 0.0, 0.07139228503381582, 0.0, 1.0, 0.0,
        ];
        for (a, b) in q_raw.iter().zip(expected_raw.iter()) {
            assert!((a - b).abs() < 1e-13, "raw mismatch: {a} vs {b}");
        }
        let q_wz = standardiser_et_ponderer(&q_raw);
        let expected_wz = [
            -4.442387827780827, 0.030570736638125012, -2.6476530539964007, 2.618146100758181,
            -4.2019885143791385, -1.5080705843993079, -0.47189391673666914, -0.9786015422426082,
            -0.891571489799686, -0.36336594340064116, -0.2752913749191232, 0.8173160160141392,
            -0.26455058099303275, 3.2152527075812274, 0.0,
        ];
        for (a, b) in q_wz.iter().zip(expected_wz.iter()) {
            assert!((a - b).abs() < 1e-13, "wz mismatch: {a} vs {b}");
        }

        let res_g = rechercher_analogues_clash(
            &pool,
            &req,
            10,
            ModeNoyauClash::Gaussien,
            PoolAnaloguesClash::WfFiableSeulement,
        )
        .unwrap();
        let expected_ds = [
            3.411187663082184, 3.7083045546715767, 4.720206296550284, 4.828409941782809,
            4.883375265858178, 4.8833820284557525, 5.123880653975173, 5.400596927219326,
            5.4475804518366395, 5.562608636780042,
        ];
        for (an, ed) in res_g.analogues.iter().zip(expected_ds.iter()) {
            assert!((an.distance - ed).abs() < 1e-12, "dist mismatch: {} vs {}", an.distance, ed);
        }
        assert!((res_g.d_min - 3.411187663082184).abs() < 1e-12);
        assert!((res_g.d_mean - 4.796953242021196).abs() < 1e-12);
        assert!((res_g.bandwidth - 4.883378647156965).abs() < 1e-12);
        assert_eq!(res_g.envelope, EnvelopeStatus::Extrapolated);
        let expected_gauss = [
            -3.1539846313038713, -2.7640251280967467, -1.9206373708543323, -1.6481045696251335,
            -1.5092999378097585,
        ];
        for (a, b) in res_g.quantiles_log10_q_star.iter().zip(expected_gauss.iter()) {
            assert!((a - b).abs() < 1e-12, "gauss q mismatch: {a} vs {b}");
        }

        let res_i = rechercher_analogues_clash(
            &pool,
            &req,
            10,
            ModeNoyauClash::InverseCarre,
            PoolAnaloguesClash::WfFiableSeulement,
        )
        .unwrap();
        let expected_invsq = [
            -3.091308297108924, -2.4911660348843965, -1.9291207212538433, -1.694541198575972,
            -1.5176144615463392,
        ];
        for (a, b) in res_i.quantiles_log10_q_star.iter().zip(expected_invsq.iter()) {
            assert!((a - b).abs() < 1e-12, "invsq q mismatch: {a} vs {b}");
        }
    }

    #[test]
    fn rejet_entrees_invalides_clash() {
        let corpus = vec![mk_rec(0, 1, 0.1, 0.1, 0.0, -3.0)];
        let req = corpus[0].comme_requete(false);
        assert!(matches!(
            rechercher_analogues_clash(&corpus, &req, 5, ModeNoyauClash::Gaussien, PoolAnaloguesClash::ToutCorpus),
            Err(ErreurClash::CorpusVideOuInsuffisant { requis: 5, disponibles: 1 })
        ));
        let mut req_nan = req;
        req_nan.hm0_toe_m = f64::NAN;
        assert!(matches!(construire_features_bruts(&req_nan), Err(ErreurClash::ParametreInvalide("hm0_toe_m"))));

        // AG-03 : |beta_deg| > 90° rejeté
        let mut req_95 = req;
        req_95.beta_deg = 95.0;
        assert!(matches!(construire_features_bruts(&req_95), Err(ErreurClash::ParametreInvalide("beta_deg"))));
        req_95.beta_deg = -95.0;
        assert!(matches!(construire_features_bruts(&req_95), Err(ErreurClash::ParametreInvalide("beta_deg"))));
    }

    #[test]
    fn ag02_symetrie_beta_negatif_positif_exacte() {
        let corpus: Vec<EnregistrementClash> = (0..10)
            .map(|i| mk_rec(i, (i as i32) + 1, 0.10, 0.12 + 0.005 * (i as f64), 30.0, -3.0))
            .collect();
        let mut req_pos = corpus[0].comme_requete(false);
        req_pos.beta_deg = 30.0;
        let mut req_neg = req_pos;
        req_neg.beta_deg = -30.0;

        assert_eq!(construire_features_bruts(&req_pos).unwrap(), construire_features_bruts(&req_neg).unwrap());
        let rp = rechercher_analogues_clash(&corpus, &req_pos, 10, ModeNoyauClash::Gaussien, PoolAnaloguesClash::WfFiableSeulement).unwrap();
        let rn = rechercher_analogues_clash(&corpus, &req_neg, 10, ModeNoyauClash::Gaussien, PoolAnaloguesClash::WfFiableSeulement).unwrap();
        assert!((rp.d_mean - rn.d_mean).abs() < 1e-15);
        assert_eq!(rp.envelope, rn.envelope);
        assert_eq!(rp.q_median_m3_s_m, rn.q_median_m3_s_m);
    }
}
