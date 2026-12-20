//! Ingestion et structuration des données métocéaniques offshore :
//! - Tables d'états de mer déjà traités (CSV : `code, tr, hm0, tp, tm10, tm02, dir, zh, duree`) ;
//! - Séries temporelles houlographes / réanalyses CSV (`time, hm0, tp, tm10, tm02, dir`) ;
//! - Conversion spectrale JONSWAP explicite (`[C]`, jamais silencieuse) lorsque seul `Tp` est fourni.

use core::fmt;
use lem_physics::Provenance as NiveauProvenance;
use lem_physics::extremes::EchantillonHouleHoraire;

/// Un état de mer de projet importé depuis une table offshore traitée.
#[derive(Debug, Clone, PartialEq)]
pub struct CasTempeteImporte {
    pub code: String,
    pub periode_retour_ans: Option<u32>,
    pub hm0_m: f64,
    pub tp_s: f64,
    pub tm_minus_1_0_s: Option<f64>,
    pub tm_s: Option<f64>,
    pub direction_deg: Option<f64>,
    pub niveau_zh_m: f64,
    pub duree_min: Option<f64>,
    pub niveau_provenance: NiveauProvenance,
    pub source: String,
}

/// Périodes spectrales estimées à partir de `Tp` pour un spectre JONSWAP standard (`γ = 3,3`).
///
/// Sources :
/// - `[L]` EurOtop (2018) Éq. 5.3 p.115 : `Tp = 1,10 · Tm-1,0` (spectre à pic unique).
/// - `[L]` CIRIA C683 Table 4.4 : `Tp / Tm0,2 ≈ 1,28` pour `γ = 3,3`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PeriodesJonswapEstimees {
    pub tm_minus_1_0_s: f64,
    pub tm_s: f64,
    pub note_provenance: &'static str,
}

/// Estime explicitement `Tm-1,0` et `Tm0,2` depuis `Tp` (JONSWAP `γ = 3,3`, provenance `[C]`).
#[must_use]
pub fn estimer_periodes_jonswap(tp_s: f64) -> Option<PeriodesJonswapEstimees> {
    if !(tp_s.is_finite() && tp_s > 0.0) {
        return None;
    }
    Some(PeriodesJonswapEstimees {
        tm_minus_1_0_s: tp_s / 1.10,
        tm_s: tp_s / 1.28,
        note_provenance: "[C] Conversion JONSWAP γ=3,3 (EurOtop 2018 Éq.5.3 : Tm-1,0=Tp/1,10 ; CIRIA C683 : Tm≈Tp/1,28)",
    })
}

/// Erreur explicite d'import métocéanique (nomme la ligne et la colonne en défaut).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ErreurImportMetocean {
    pub ligne: usize,
    pub colonne: String,
    pub message: String,
}

impl fmt::Display for ErreurImportMetocean {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "Ligne {} (colonne « {} ») : {}",
            self.ligne, self.colonne, self.message
        )
    }
}

impl std::error::Error for ErreurImportMetocean {}

fn detecter_separateur(header: &str) -> char {
    let sc = header.matches(';').count();
    let cm = header.matches(',').count();
    let tb = header.matches('\t').count();
    if tb >= sc && tb >= cm && tb > 0 {
        '\t'
    } else if sc >= cm && sc > 0 {
        ';'
    } else {
        ','
    }
}

fn normaliser_nom_colonne(raw: &str) -> String {
    raw.trim()
        .trim_matches('"')
        .to_ascii_lowercase()
        .replace([' ', '-', '.', '(', ')', '[', ']'], "_")
}

fn parser_f64_strict(raw: &str) -> Option<f64> {
    let clean = raw.trim().trim_matches('"').replace(',', ".");
    if clean.is_empty() || clean.eq_ignore_ascii_case("na") || clean.eq_ignore_ascii_case("nan") {
        return None;
    }
    clean.parse::<f64>().ok().filter(|v| v.is_finite())
}

fn trouver_colonne(headers: &[String], alias: &[&str]) -> Option<usize> {
    headers
        .iter()
        .position(|h| alias.iter().any(|a| h == a || h.starts_with(a)))
}

/// Parse une table CSV d'états de mer offshore déjà traités (ex. tempêtes de projet par `TR`).
pub fn parser_table_etats_mer_csv(
    contenu: &str,
    nom_source: &str,
) -> Result<Vec<CasTempeteImporte>, ErreurImportMetocean> {
    let mut lignes = contenu
        .lines()
        .enumerate()
        .filter(|(_, l)| !l.trim().is_empty() && !l.trim_start().starts_with('#'));

    let Some((hdr_idx, hdr_line)) = lignes.next() else {
        return Err(ErreurImportMetocean {
            ligne: 1,
            colonne: "fichier".to_string(),
            message: "Fichier CSV vide.".to_string(),
        });
    };

    let sep = detecter_separateur(hdr_line);
    let headers: Vec<String> = hdr_line.split(sep).map(normaliser_nom_colonne).collect();

    let col_code = trouver_colonne(&headers, &["code", "id", "cas", "case", "nom", "name", "essai"]);
    let col_tr = trouver_colonne(
        &headers,
        &["tr", "periode_retour", "return_period", "retour", "rp"],
    );
    let col_hm0 = trouver_colonne(&headers, &["hm0", "hs", "vhm0", "swh", "h_s", "h_m0"]);
    let col_tp = trouver_colonne(&headers, &["tp", "vtpk", "t_p", "periode_pic"]);
    let col_tm10 = trouver_colonne(&headers, &["tm10", "tm_1_0", "tm_minus_1_0", "vtm10", "tm_10"]);
    let col_tm = trouver_colonne(&headers, &["tm02", "vtm02", "tm_s", "tm_moy", "tm"]);
    let col_dir = trouver_colonne(&headers, &["dir", "direction", "azimut", "vmdr", "mwd", "beta"]);
    let col_zh = trouver_colonne(&headers, &["zh", "niveau", "wl", "water_level", "surcote", "eta"]);
    let col_duree = trouver_colonne(&headers, &["duree", "duration", "dur"]);

    let Some(i_hm0) = col_hm0 else {
        return Err(ErreurImportMetocean {
            ligne: hdr_idx + 1,
            colonne: "hm0 / hs".to_string(),
            message: "Colonne hauteur de houle introuvable (attendu : hm0, hs, vhm0 ou swh)."
                .to_string(),
        });
    };
    let Some(i_tp) = col_tp else {
        return Err(ErreurImportMetocean {
            ligne: hdr_idx + 1,
            colonne: "tp".to_string(),
            message: "Colonne période de pic introuvable (attendu : tp ou vtpk).".to_string(),
        });
    };

    let mut cas = Vec::new();
    for (idx, line) in lignes {
        let num_ligne = idx + 1;
        let champs: Vec<&str> = line.split(sep).collect();
        let get = |opt_i: Option<usize>| -> Option<&str> { opt_i.and_then(|i| champs.get(i).copied()) };

        let hm0_raw = get(Some(i_hm0)).unwrap_or("");
        let hm0_m = parser_f64_strict(hm0_raw).ok_or_else(|| ErreurImportMetocean {
            ligne: num_ligne,
            colonne: "hm0".to_string(),
            message: format!("Valeur Hm0 invalide : « {} ».", hm0_raw.trim()),
        })?;
        if hm0_m <= 0.0 {
            return Err(ErreurImportMetocean {
                ligne: num_ligne,
                colonne: "hm0".to_string(),
                message: format!("Hm0 doit être > 0 (reçu {hm0_m})."),
            });
        }

        let tp_raw = get(Some(i_tp)).unwrap_or("");
        let tp_s = parser_f64_strict(tp_raw).ok_or_else(|| ErreurImportMetocean {
            ligne: num_ligne,
            colonne: "tp".to_string(),
            message: format!("Valeur Tp invalide : « {} ».", tp_raw.trim()),
        })?;
        if tp_s <= 0.0 {
            return Err(ErreurImportMetocean {
                ligne: num_ligne,
                colonne: "tp".to_string(),
                message: format!("Tp doit être > 0 (reçu {tp_s})."),
            });
        }

        let periode_retour_ans = get(col_tr)
            .and_then(parser_f64_strict)
            .filter(|v| *v >= 1.0 && *v <= 10_000.0)
            .map(|v| v.round() as u32);
        let tm_minus_1_0_s = get(col_tm10).and_then(parser_f64_strict).filter(|v| *v > 0.0);
        let tm_s = get(col_tm).and_then(parser_f64_strict).filter(|v| *v > 0.0);
        let direction_deg = get(col_dir).and_then(parser_f64_strict);
        let niveau_zh_m = get(col_zh).and_then(parser_f64_strict).unwrap_or(0.0);
        let duree_min = get(col_duree).and_then(parser_f64_strict).filter(|v| *v > 0.0);

        let code = get(col_code)
            .map(|s| s.trim().trim_matches('"').to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| match periode_retour_ans {
                Some(tr) => format!("TR-{tr}a"),
                None => format!("CAS-{}", cas.len() + 1),
            });

        cas.push(CasTempeteImporte {
            code,
            periode_retour_ans,
            hm0_m,
            tp_s,
            tm_minus_1_0_s,
            tm_s,
            direction_deg,
            niveau_zh_m,
            duree_min,
            niveau_provenance: NiveauProvenance::Fichier,
            source: format!("{nom_source} (ligne {num_ligne})"),
        });
    }

    if cas.is_empty() {
        return Err(ErreurImportMetocean {
            ligne: hdr_idx + 1,
            colonne: "lignes".to_string(),
            message: "Aucune ligne de données trouvée sous l'en-tête CSV.".to_string(),
        });
    }

    Ok(cas)
}

/// Parse une série temporelle houlographe / réanalyse CSV en échantillons horaires pour POT/GPD.
///
/// Accepte une colonne temporelle en secondes ou heures (`time`, `timestamp`, `t_s`, `heures`) ;
/// si la colonne temporelle est au format ISO ou absente, incrémente à pas régulier `dt_defaut_s`
/// (par défaut `3600.0 s` = pas horaire standard CMEMS/bouée).
pub fn parser_serie_temporelle_csv(
    contenu: &str,
    dt_defaut_s: f64,
) -> Result<Vec<EchantillonHouleHoraire>, ErreurImportMetocean> {
    let mut lignes = contenu
        .lines()
        .enumerate()
        .filter(|(_, l)| !l.trim().is_empty() && !l.trim_start().starts_with('#'));

    let Some((hdr_idx, hdr_line)) = lignes.next() else {
        return Err(ErreurImportMetocean {
            ligne: 1,
            colonne: "fichier".to_string(),
            message: "Fichier série temporelle CSV vide.".to_string(),
        });
    };

    let sep = detecter_separateur(hdr_line);
    let headers: Vec<String> = hdr_line.split(sep).map(normaliser_nom_colonne).collect();
    let col_t = trouver_colonne(&headers, &["timestamp", "time", "t_s", "temps", "heure", "hour"]);
    let col_hm0 = trouver_colonne(&headers, &["hm0", "hs", "vhm0", "swh", "h_s", "h_m0"]);
    let col_tp = trouver_colonne(&headers, &["tp", "vtpk", "t_p"]);
    let col_tm10 = trouver_colonne(&headers, &["tm10", "vtm10", "tm_1_0", "tm_minus_1_0"]);
    let col_tm02 = trouver_colonne(&headers, &["tm02", "vtm02", "tm_s", "tm"]);
    let col_dir = trouver_colonne(&headers, &["dir", "direction", "vmdr", "mwd", "azimut"]);

    let Some(i_hm0) = col_hm0 else {
        return Err(ErreurImportMetocean {
            ligne: hdr_idx + 1,
            colonne: "hm0 / hs".to_string(),
            message: "Colonne hauteur significative (hm0/hs/vhm0) introuvable.".to_string(),
        });
    };

    let is_hours = col_t
        .and_then(|i| headers.get(i))
        .is_some_and(|h| h.contains("hour") || h.contains("heure"));

    let mut out = Vec::new();
    for (row_pos, (_, line)) in lignes.enumerate() {
        let champs: Vec<&str> = line.split(sep).collect();
        let get = |opt_i: Option<usize>| -> Option<&str> { opt_i.and_then(|i| champs.get(i).copied()) };
        let Some(hm0_m) = get(Some(i_hm0)).and_then(parser_f64_strict) else {
            continue;
        };
        if hm0_m < 0.0 {
            continue;
        }
        let timestamp_s = get(col_t)
            .and_then(parser_f64_strict)
            .map(|t| if is_hours { t * 3600.0 } else { t })
            .unwrap_or_else(|| row_pos as f64 * dt_defaut_s.max(1.0));
        out.push(EchantillonHouleHoraire {
            timestamp_s,
            hm0_m,
            tp_s: get(col_tp).and_then(parser_f64_strict).filter(|v| *v > 0.0),
            tm10_s: get(col_tm10).and_then(parser_f64_strict).filter(|v| *v > 0.0),
            tm02_s: get(col_tm02).and_then(parser_f64_strict).filter(|v| *v > 0.0),
            dir_deg: get(col_dir).and_then(parser_f64_strict),
        });
    }

    if out.len() < 10 {
        return Err(ErreurImportMetocean {
            ligne: hdr_idx + 1,
            colonne: "hm0".to_string(),
            message: "Moins de 10 enregistrements valides trouvés dans la série CSV.".to_string(),
        });
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_table_etats_mer_semicolon_fr() {
        let csv = "code;TR;Hs;Tp;Dir;ZH\nT10;10;6,2;12,5;340;0,45\nT100;100;9,6;14,2;340;0,87\n";
        let res = parser_table_etats_mer_csv(csv, "offshore_djendjen.csv").unwrap();
        assert_eq!(res.len(), 2);
        assert_eq!(res[1].code, "T100");
        assert_eq!(res[1].periode_retour_ans, Some(100));
        assert!((res[1].hm0_m - 9.6).abs() < 1e-12);
        assert!((res[1].niveau_zh_m - 0.87).abs() < 1e-12);
    }

    #[test]
    fn refuse_hm0_negatif_en_nommant_la_ligne() {
        let csv = "code,hs,tp\nA1,-2.0,10.0\n";
        let err = parser_table_etats_mer_csv(csv, "bad.csv").unwrap_err();
        assert_eq!(err.ligne, 2);
        assert_eq!(err.colonne, "hm0");
    }
}
