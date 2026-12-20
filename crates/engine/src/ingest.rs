//! Parseur multi-format des données expérimentales & hindcast pour `lem-engine`.
//!
//! Formats pris en charge sans dépendance externe :
//! - CSV / TSV multi-sondes (délimiteurs `;`, `,`, `\t`, unités `m` / `cm` / `mm`) ;
//! - Télémétrie inertielle SBG Ekinox (`telemetry.csv` V1 9 colonnes et V4 38 colonnes) ;
//! - JSON (séries temporelles multi-sondes, `extremes_results.json`, `bouismail_profiles.json`) ;
//! - NetCDF `.nc` (NetCDF-3 classic et NetCDF-4/HDF5, y compris détection des grilles 100 % masquées).

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;

use crate::dto::{
    DetectedIngestFormat, IngestFormat, IngestParseRequest, IngestParseResponse,
    IngestProbeSeriesDto, LengthUnit, PayloadEncoding, ProvenanceMarker, ProvenanceRef,
};
use crate::netcdf::parse_netcdf_bytes;

#[derive(Debug)]
pub enum IngestError {
    BadRequest(String),
    Forbidden(String),
    NotFound(String),
}

fn unit_scale_to_m(unit: LengthUnit) -> f64 {
    match unit {
        LengthUnit::M => 1.0,
        LengthUnit::Cm => 0.01,
        LengthUnit::Mm => 0.001,
    }
}

fn infer_unit_from_header(header: &str, default_unit: LengthUnit) -> f64 {
    let lower = header.to_ascii_lowercase();
    if lower.ends_with("_mm") || lower.contains("(mm)") || lower.contains("[mm]") {
        0.001
    } else if lower.ends_with("_cm") || lower.contains("(cm)") || lower.contains("[cm]") {
        0.01
    } else if lower.ends_with("_m") || lower.contains("(m)") || lower.contains("[m]") {
        1.0
    } else {
        unit_scale_to_m(default_unit)
    }
}

/// Parse une ligne CSV en respectant les guillemets doubles (`"..."`) pour Ekinox V4.
fn split_csv_line(line: &str, sep: char) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    let mut chars = line.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '"' {
            if in_quotes && chars.peek() == Some(&'"') {
                current.push('"');
                chars.next();
            } else {
                in_quotes = !in_quotes;
            }
        } else if ch == sep && !in_quotes {
            fields.push(current.trim().to_string());
            current.clear();
        } else {
            current.push(ch);
        }
    }
    fields.push(current.trim().to_string());
    fields
}

fn detect_delimiter(lines: &[&str]) -> char {
    let sample = lines
        .iter()
        .copied()
        .find(|l| {
            let t = l.trim();
            !t.is_empty() && !t.starts_with('#')
        })
        .unwrap_or("");
    let tabs = sample.matches('\t').count();
    let semis = sample.matches(';').count();
    let commas = sample.matches(',').count();
    if tabs > 0 && tabs >= semis && tabs >= commas {
        '\t'
    } else if semis > 0 && semis >= commas {
        ';'
    } else {
        ','
    }
}

fn parse_number_cell(cell: &str, sep: char) -> Option<f64> {
    let cleaned = cell.trim();
    if cleaned.is_empty() {
        return None;
    }
    let normalized = if sep != ',' && cleaned.contains(',') && !cleaned.contains('.') {
        cleaned.replace(',', ".")
    } else {
        cleaned.to_string()
    };
    let v = normalized.parse::<f64>().ok()?;
    if v.is_finite() { Some(v) } else { None }
}

fn resolve_confined_data_path(raw_path: &str, data_dir: &Path) -> Result<PathBuf, IngestError> {
    let normalized = raw_path.trim().replace('\\', "/");
    if normalized.is_empty() {
        return Err(IngestError::BadRequest("Chemin vide".to_string()));
    }
    if normalized.starts_with('/')
        || normalized.contains(':')
        || normalized.split('/').any(|seg| seg == "..")
    {
        return Err(IngestError::Forbidden(format!(
            "Accès hors répertoire data/houle interdit : {raw_path}"
        )));
    }
    let rel = normalized
        .strip_prefix("data/houle/")
        .or_else(|| normalized.strip_prefix("./data/houle/"))
        .unwrap_or(&normalized);

    let canon_base = std::fs::canonicalize(data_dir).map_err(|e| {
        IngestError::NotFound(format!(
            "Répertoire data_dir inaccessible ({}) : {e}",
            data_dir.display()
        ))
    })?;
    let candidate = canon_base.join(rel);
    if !candidate.exists() {
        return Err(IngestError::NotFound(format!(
            "Fichier introuvable sous data/houle : {rel}"
        )));
    }
    let canon_target = std::fs::canonicalize(&candidate).map_err(|e| {
        IngestError::NotFound(format!("Chemin invalide ({rel}) : {e}"))
    })?;
    if !canon_target.starts_with(&canon_base) {
        return Err(IngestError::Forbidden(format!(
            "Traversée hors data_dir refusée : {raw_path}"
        )));
    }
    Ok(canon_target)
}

fn median_dt(times: &[f64]) -> Option<f64> {
    if times.len() < 2 {
        return None;
    }
    let mut diffs: Vec<f64> = times
        .windows(2)
        .map(|w| w[1] - w[0])
        .filter(|d| d.is_finite() && *d > 1e-9)
        .collect();
    if diffs.is_empty() {
        return None;
    }
    diffs.sort_by(f64::total_cmp);
    Some(diffs[diffs.len() / 2])
}

/// Point d'entrée principal de `POST /api/ingest/parse`.
pub fn parse_ingest_request(
    req: &IngestParseRequest,
    data_dir: &Path,
) -> Result<IngestParseResponse, IngestError> {
    if let Some(dt) = req.dt_s {
        if !(dt.is_finite() && dt > 0.0) {
            return Err(IngestError::BadRequest(format!(
                "dt_s doit être fini et > 0 (reçu {dt})"
            )));
        }
    }

    // 1. Chargement depuis `path` confiné (ex. `data/houle/bouismail_2024_01.nc`) si fourni.
    if let Some(ref rel_path) = req.path {
        let resolved = resolve_confined_data_path(rel_path, data_dir)?;
        let ext = resolved
            .extension()
            .and_then(|e| e.to_str())
            .map(str::to_ascii_lowercase)
            .unwrap_or_default();
        let is_nc = matches!(req.format, Some(IngestFormat::Netcdf)) || ext == "nc";
        if is_nc {
            let bytes = std::fs::read(&resolved).map_err(|e| {
                IngestError::BadRequest(format!("Lecture NetCDF impossible : {e}"))
            })?;
            return parse_netcdf_response(&bytes, rel_path, req.dt_s);
        }
        let text = std::fs::read_to_string(&resolved).map_err(|e| {
            IngestError::BadRequest(format!("Lecture fichier impossible : {e}"))
        })?;
        return dispatch_text_ingest(&text, Some(rel_path), req);
    }

    // 2. Chargement depuis `payload` (texte UTF-8, objet JSON structuré, ou base64).
    let Some(ref raw_payload_val) = req.payload else {
        return Err(IngestError::BadRequest(
            "payload ou path confiné data/houle requis".to_string(),
        ));
    };

    if !raw_payload_val.is_string() {
        if matches!(req.format, Some(IngestFormat::Json) | Some(IngestFormat::Auto) | None) {
            return parse_json_value_ingest(raw_payload_val, req);
        }
        return Err(IngestError::BadRequest(
            "payload objet JSON incompatible avec le format demandé".to_string(),
        ));
    }

    let payload_str = raw_payload_val.as_str().unwrap_or("");
    if payload_str.trim().is_empty() {
        return Err(IngestError::BadRequest(
            "payload ne doit pas être vide".to_string(),
        ));
    }

    if matches!(req.encoding, Some(PayloadEncoding::Base64))
        || matches!(req.format, Some(IngestFormat::Netcdf))
    {
        let cleaned: String = payload_str.chars().filter(|c| !c.is_whitespace()).collect();
        let decoded = BASE64_STANDARD.decode(cleaned.as_bytes()).map_err(|e| {
            IngestError::BadRequest(format!("Décodage base64 NetCDF invalide : {e}"))
        })?;
        return parse_netcdf_response(
            &decoded,
            req.filename.as_deref().unwrap_or("upload.nc"),
            req.dt_s,
        );
    }

    dispatch_text_ingest(payload_str, req.filename.as_deref(), req)
}

fn dispatch_text_ingest(
    text: &str,
    filename: Option<&str>,
    req: &IngestParseRequest,
) -> Result<IngestParseResponse, IngestError> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err(IngestError::BadRequest("Contenu vide".to_string()));
    }

    let format = match req.format.unwrap_or(IngestFormat::Auto) {
        IngestFormat::Auto => auto_detect_text_format(trimmed, filename),
        other => other,
    };

    match format {
        IngestFormat::Json => {
            let val: serde_json::Value = serde_json::from_str(trimmed).map_err(|e| {
                IngestError::BadRequest(format!("JSON invalide : {e}"))
            })?;
            parse_json_value_ingest(&val, req)
        }
        IngestFormat::Ekinox | IngestFormat::EkinoxCsv => parse_ekinox_csv(trimmed, req),
        IngestFormat::Csv | IngestFormat::Tsv => {
            // Si le CSV porte une en-tête Ekinox et que le format n'est pas forcé différent,
            // ou contient `heaveM`/`hostTimestampMs`, le parseur Ekinox gère V1/V4 proprement.
            if looks_like_ekinox_header(trimmed) {
                parse_ekinox_csv(trimmed, req)
            } else {
                parse_multiprobe_csv(trimmed, req, matches!(format, IngestFormat::Tsv))
            }
        }
        IngestFormat::Netcdf => parse_netcdf_response(
            trimmed.as_bytes(),
            filename.unwrap_or("payload.nc"),
            req.dt_s,
        ),
        IngestFormat::Auto => unreachable!(),
    }
}

fn looks_like_ekinox_header(text: &str) -> bool {
    let first = text
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty() && !l.starts_with('#'))
        .unwrap_or("");
    let lower = first.to_ascii_lowercase();
    lower.contains("hosttimestampms") || (lower.contains("heavem") && lower.contains("rolldeg"))
}

fn auto_detect_text_format(trimmed: &str, filename: Option<&str>) -> IngestFormat {
    if let Some(name) = filename {
        let lower = name.to_ascii_lowercase();
        if lower.ends_with(".nc") {
            return IngestFormat::Netcdf;
        }
        if lower.ends_with(".json") {
            return IngestFormat::Json;
        }
        if lower.ends_with(".tsv") {
            return IngestFormat::Tsv;
        }
    }
    if trimmed.starts_with('{') || trimmed.starts_with('[') {
        return IngestFormat::Json;
    }
    if looks_like_ekinox_header(trimmed) {
        return IngestFormat::Ekinox;
    }
    IngestFormat::Csv
}

fn parse_multiprobe_csv(
    text: &str,
    req: &IngestParseRequest,
    force_tab: bool,
) -> Result<IngestParseResponse, IngestError> {
    let lines: Vec<&str> = text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect();
    if lines.is_empty() {
        return Err(IngestError::BadRequest("CSV sans lignes de données".to_string()));
    }

    let sep = if force_tab { '\t' } else { detect_delimiter(&lines) };
    let first_fields = split_csv_line(lines[0], sep);
    if first_fields.is_empty() {
        return Err(IngestError::BadRequest("En-tête CSV vide".to_string()));
    }

    // Détection d'une ligne d'en-tête (présence d'au moins une cellule non numérique).
    let has_header = first_fields
        .iter()
        .any(|c| parse_number_cell(c, sep).is_none());

    let headers: Vec<String> = if has_header {
        first_fields.clone()
    } else {
        (0..first_fields.len())
            .map(|i| {
                if i == 0 && first_fields.len() >= 2 {
                    "t_s".to_string()
                } else {
                    format!("S{i}")
                }
            })
            .collect()
    };
    let data_start = usize::from(has_header);

    // Repérer la colonne de temps éventuelle (`t`, `t_s`, `time`, `time_s`, `temps`).
    let time_col = headers.iter().position(|h| {
        let l = h.to_ascii_lowercase();
        matches!(
            l.as_str(),
            "t" | "t_s" | "time" | "time_s" | "temps" | "temps_s" | "timestamp"
        ) || l.starts_with("time_")
            || l.starts_with("t_")
    });

    let probe_cols: Vec<usize> = (0..headers.len())
        .filter(|&c| Some(c) != time_col)
        .collect();
    if probe_cols.is_empty() {
        return Err(IngestError::BadRequest(
            "Aucune colonne de sonde identifiée dans le CSV".to_string(),
        ));
    }

    let mut time_raw: Vec<f64> = Vec::new();
    let mut series: Vec<Vec<f64>> = vec![Vec::new(); probe_cols.len()];
    let mut skipped_rows = 0usize;

    let scales: Vec<f64> = probe_cols
        .iter()
        .map(|&col| match req.unit {
            Some(u) => unit_scale_to_m(u),
            None => infer_unit_from_header(&headers[col], LengthUnit::M),
        })
        .collect();

    for line in &lines[data_start..] {
        let cells = split_csv_line(line, sep);
        if cells.len() < probe_cols.len() {
            skipped_rows += 1;
            continue;
        }
        let t_val = if let Some(tc) = time_col {
            match cells.get(tc).and_then(|c| parse_number_cell(c, sep)) {
                Some(v) => v,
                None => {
                    skipped_rows += 1;
                    continue;
                }
            }
        } else {
            f64::NAN
        };

        let mut row_vals = Vec::with_capacity(probe_cols.len());
        let mut valid_row = true;
        for (k, &col) in probe_cols.iter().enumerate() {
            match cells.get(col).and_then(|c| parse_number_cell(c, sep)) {
                Some(v) => row_vals.push(v * scales[k]),
                None => {
                    valid_row = false;
                    break;
                }
            }
        }
        if !valid_row {
            skipped_rows += 1;
            continue;
        }
        time_raw.push(t_val);
        for (k, v) in row_vals.into_iter().enumerate() {
            series[k].push(v);
        }
    }

    let sample_count = series.first().map_or(0, Vec::len);
    if sample_count < 2 {
        return Err(IngestError::BadRequest(
            "Données CSV numériques insuffisantes (< 2 lignes valides)".to_string(),
        ));
    }

    let dt_s = if let Some(dt) = req.dt_s {
        dt
    } else if time_col.is_some() {
        let t_base = time_raw[0];
        let rel: Vec<f64> = time_raw.iter().map(|&t| t - t_base).collect();
        median_dt(&rel).ok_or_else(|| {
            IngestError::BadRequest(
                "Impossible de déduire un pas de temps dt_s > 0 depuis la colonne temps"
                    .to_string(),
            )
        })?
    } else {
        return Err(IngestError::BadRequest(
            "dt_s requis en l'absence de colonne temps dans le CSV".to_string(),
        ));
    };

    if !(dt_s.is_finite() && dt_s > 0.0) {
        return Err(IngestError::BadRequest(format!("dt_s invalide : {dt_s}")));
    }

    let time_s: Vec<f64> = if time_col.is_some() {
        let t0 = time_raw[0];
        time_raw.iter().map(|&t| t - t0).collect()
    } else {
        (0..sample_count).map(|i| (i as f64) * dt_s).collect()
    };

    let probes = probe_cols
        .iter()
        .enumerate()
        .map(|(k, &col)| IngestProbeSeriesDto {
            label: headers[col].clone(),
            x_m: req.probes_x_m.as_ref().and_then(|xs| xs.get(k).copied()),
            values_m: std::mem::take(&mut series[k]),
        })
        .collect();

    let mut metadata = BTreeMap::new();
    metadata.insert(
        "delimiter".to_string(),
        serde_json::json!(match sep {
            '\t' => "tab",
            ';' => ";",
            _ => ",",
        }),
    );
    metadata.insert("skipped_rows".to_string(), serde_json::json!(skipped_rows));
    metadata.insert(
        "unit".to_string(),
        serde_json::json!(match req.unit.unwrap_or(LengthUnit::M) {
            LengthUnit::M => "m",
            LengthUnit::Cm => "cm",
            LengthUnit::Mm => "mm",
        }),
    );

    let mut warnings = Vec::new();
    if skipped_rows > 0 {
        warnings.push(format!(
            "{skipped_rows} ligne(s) non numérique(s) ou incomplète(s) ignorée(s)"
        ));
    }

    Ok(IngestParseResponse {
        detected_format: DetectedIngestFormat::Csv,
        dt_s,
        sample_count,
        time_s,
        probes,
        metadata,
        warnings,
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Mesure,
            source: format!(
                "CSV multi-sondes ({}, {sample_count} échantillons, dt={dt_s:.4} s)",
                req.filename.as_deref().unwrap_or("flux")
            ),
            presentable: true,
        },
    })
}

fn parse_ekinox_csv(
    text: &str,
    req: &IngestParseRequest,
) -> Result<IngestParseResponse, IngestError> {
    let lines: Vec<&str> = text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect();
    if lines.len() < 2 {
        return Err(IngestError::BadRequest(
            "CSV Ekinox insuffisant (< 2 lignes)".to_string(),
        ));
    }
    let sep = detect_delimiter(&lines);
    let headers = split_csv_line(lines[0], sep);

    let find_col = |candidates: &[&str]| -> Option<usize> {
        headers
            .iter()
            .position(|h| candidates.iter().any(|c| h.eq_ignore_ascii_case(c)))
    };

    let col_heave = find_col(&["heaveM", "heave_m", "heave"]).ok_or_else(|| {
        IngestError::BadRequest(
            "Colonne 'heaveM' absente du fichier télémétrie Ekinox".to_string(),
        )
    })?;
    let col_ts_ms = find_col(&["hostTimestampMs", "deviceUtcTimestampMs"]);
    let col_ts_us = find_col(&["timestampUs", "scientificTimestampUs", "deviceTimestampUs"]);
    let col_roll = find_col(&["rollDeg", "roll_deg"]);
    let col_pitch = find_col(&["pitchDeg", "pitch_deg"]);
    let col_surge = find_col(&["surgeM", "surge_m"]);
    let col_sway = find_col(&["swayM", "sway_m"]);

    let scale = unit_scale_to_m(req.unit.unwrap_or(LengthUnit::M));
    let mut times_raw = Vec::new();
    let mut heave_vals = Vec::new();
    let mut roll_count = 0usize;
    let mut pitch_count = 0usize;
    let mut surge_vals = Vec::new();
    let mut sway_vals = Vec::new();
    let mut t0_sec: Option<f64> = None;
    let mut unclosed_or_truncated = false;

    for line in &lines[1..] {
        let cells = split_csv_line(line, sep);
        if cells.len() < headers.len().min(6) {
            unclosed_or_truncated = true;
            continue;
        }
        if let Some(cr) = col_roll {
            if cells.get(cr).and_then(|c| parse_number_cell(c, sep)).is_some() {
                roll_count += 1;
            }
        }
        if let Some(cp) = col_pitch {
            if cells.get(cp).and_then(|c| parse_number_cell(c, sep)).is_some() {
                pitch_count += 1;
            }
        }

        // Ne jamais fabriquer `0.0` quand une ligne EKF_EULER omet heaveM :
        // seules les trames SHIP_MOTION portant un heaveM fini entrent dans la série.
        let Some(heave) = cells
            .get(col_heave)
            .and_then(|c| parse_number_cell(c, sep))
        else {
            continue;
        };

        let t_sec = if let Some(cts) = col_ts_us {
            cells
                .get(cts)
                .and_then(|c| parse_number_cell(c, sep))
                .map(|us| us * 1e-6)
        } else {
            None
        }
        .or_else(|| {
            col_ts_ms.and_then(|cms| {
                cells
                    .get(cms)
                    .and_then(|c| parse_number_cell(c, sep))
                    .map(|ms| ms * 1e-3)
            })
        });

        let ts = match t_sec {
            Some(v) => {
                let base = *t0_sec.get_or_insert(v);
                v - base
            }
            None => (heave_vals.len() as f64) * req.dt_s.unwrap_or(0.025),
        };
        times_raw.push(ts);
        heave_vals.push(heave * scale);

        if let Some(cs) = col_surge {
            if let Some(v) = cells.get(cs).and_then(|c| parse_number_cell(c, sep)) {
                surge_vals.push(v * scale);
            }
        }
        if let Some(csw) = col_sway {
            if let Some(v) = cells.get(csw).and_then(|c| parse_number_cell(c, sep)) {
                sway_vals.push(v * scale);
            }
        }
    }

    if heave_vals.len() < 2 {
        return Err(IngestError::BadRequest(
            "Moins de 2 mesures heaveM valides dans la télémétrie Ekinox".to_string(),
        ));
    }

    let dt_s = req
        .dt_s
        .or_else(|| median_dt(&times_raw))
        .unwrap_or(0.025);
    if !(dt_s.is_finite() && dt_s > 0.0) {
        return Err(IngestError::BadRequest(format!("dt_s invalide : {dt_s}")));
    }

    let is_v4 = headers.len() >= 20;
    let sample_count = heave_vals.len();
    let mut probes = vec![IngestProbeSeriesDto {
        label: "heaveM".to_string(),
        x_m: req.probes_x_m.as_ref().and_then(|xs| xs.first().copied()),
        values_m: heave_vals,
    }];
    if surge_vals.len() == sample_count {
        probes.push(IngestProbeSeriesDto {
            label: "surgeM".to_string(),
            x_m: None,
            values_m: surge_vals,
        });
    }
    if sway_vals.len() == sample_count {
        probes.push(IngestProbeSeriesDto {
            label: "swayM".to_string(),
            x_m: None,
            values_m: sway_vals,
        });
    }

    let mut metadata = BTreeMap::new();
    metadata.insert(
        "ekinox_schema".to_string(),
        serde_json::json!(if is_v4 { "v4_38col" } else { "v1_9col" }),
    );
    metadata.insert("roll_samples".to_string(), serde_json::json!(roll_count));
    metadata.insert("pitch_samples".to_string(), serde_json::json!(pitch_count));
    metadata.insert(
        "sampling_hz".to_string(),
        serde_json::json!(1.0 / dt_s),
    );

    let mut warnings = Vec::new();
    if unclosed_or_truncated {
        warnings.push("Session Ekinox partielle ou ligne finale tronquée ignorée".to_string());
    }

    Ok(IngestParseResponse {
        detected_format: DetectedIngestFormat::Ekinox,
        dt_s,
        sample_count,
        time_s: times_raw,
        probes,
        metadata,
        warnings,
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Mesure,
            source: format!(
                "Centrale inertielle SBG Ekinox ({}, {sample_count} points heaveM)",
                if is_v4 { "V4" } else { "V1" }
            ),
            presentable: true,
        },
    })
}

fn parse_json_value_ingest(
    val: &serde_json::Value,
    req: &IngestParseRequest,
) -> Result<IngestParseResponse, IngestError> {
    let obj = val.as_object().ok_or_else(|| {
        IngestError::BadRequest("Le payload JSON doit être un objet".to_string())
    })?;

    // Cas 1 : format `extremes_results.json` (objet de sites algériens avec `return_levels`).
    if obj.values().any(|v| v.get("return_levels").is_some()) {
        return parse_extremes_results_json(obj);
    }

    // Cas 2 : format `bouismail_profiles.json` (objet de profils avec `rl`).
    if obj.values().any(|v| v.get("rl").is_some() && v.get("hs_max").is_some()) {
        return parse_bouismail_profiles_json(obj);
    }

    // Cas 3 : séries temporelles multi-sondes `{ dt_s, eta_series | series | probes, probes_x_m?, time_s? }`.
    let scale = unit_scale_to_m(req.unit.unwrap_or(LengthUnit::M));
    let dt_from_json = obj.get("dt_s").and_then(|v| v.as_f64());
    if let Some(dt) = dt_from_json {
        if !(dt.is_finite() && dt > 0.0) {
            return Err(IngestError::BadRequest(format!(
                "dt_s doit être fini et > 0 (reçu {dt})"
            )));
        }
    }

    let time_opt = obj.get("time_s").and_then(|v| v.as_array()).map(|arr| {
        arr.iter()
            .filter_map(|x| x.as_f64().filter(|v| v.is_finite()))
            .collect::<Vec<f64>>()
    });

    let dt_s = req
        .dt_s
        .or(dt_from_json)
        .or_else(|| time_opt.as_deref().and_then(median_dt))
        .ok_or_else(|| {
            IngestError::BadRequest("dt_s positif requis dans JSON ou requête".to_string())
        })?;
    if !(dt_s.is_finite() && dt_s > 0.0) {
        return Err(IngestError::BadRequest(format!("dt_s invalide : {dt_s}")));
    }

    let probes_x = req.probes_x_m.clone().or_else(|| {
        obj.get("probes_x_m")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_f64()).collect())
    });

    let mut probes = Vec::new();
    if let Some(arr) = obj
        .get("eta_series")
        .or_else(|| obj.get("series"))
        .and_then(|v| v.as_array())
    {
        for (idx, item) in arr.iter().enumerate() {
            let Some(vals) = item.as_array() else {
                return Err(IngestError::BadRequest(format!(
                    "eta_series[{idx}] doit être un tableau de nombres"
                )));
            };
            let mut out = Vec::with_capacity(vals.len());
            for v in vals {
                let Some(num) = v.as_f64().filter(|x| x.is_finite()) else {
                    return Err(IngestError::BadRequest(format!(
                        "Valeur non numérique ou non finie dans eta_series[{idx}]"
                    )));
                };
                out.push(num * scale);
            }
            probes.push(IngestProbeSeriesDto {
                label: format!("S{}", idx + 1),
                x_m: probes_x.as_ref().and_then(|xs| xs.get(idx).copied()),
                values_m: out,
            });
        }
    } else if let Some(arr) = obj.get("probes").and_then(|v| v.as_array()) {
        for (idx, item) in arr.iter().enumerate() {
            let label = item
                .get("label")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| format!("S{}", idx + 1));
            let x_m = item
                .get("x_m")
                .and_then(|v| v.as_f64())
                .or_else(|| probes_x.as_ref().and_then(|xs| xs.get(idx).copied()));
            let vals_arr = item
                .get("values_m")
                .and_then(|v| v.as_array())
                .ok_or_else(|| {
                    IngestError::BadRequest(format!("probes[{idx}].values_m manquant"))
                })?;
            let mut out = Vec::with_capacity(vals_arr.len());
            for v in vals_arr {
                let Some(num) = v.as_f64().filter(|x| x.is_finite()) else {
                    return Err(IngestError::BadRequest(format!(
                        "Valeur non finie dans probes[{idx}].values_m"
                    )));
                };
                out.push(num * scale);
            }
            probes.push(IngestProbeSeriesDto {
                label,
                x_m,
                values_m: out,
            });
        }
    } else {
        return Err(IngestError::BadRequest(
            "JSON doit contenir eta_series, series, probes ou un format catalogue LEM".to_string(),
        ));
    }

    if probes.is_empty() || probes[0].values_m.len() < 2 {
        return Err(IngestError::BadRequest(
            "Séries JSON insuffisantes (< 2 points)".to_string(),
        ));
    }
    let sample_count = probes[0].values_m.len();
    if probes.iter().any(|p| p.values_m.len() != sample_count) {
        return Err(IngestError::BadRequest(
            "Toutes les sondes JSON doivent avoir la même longueur".to_string(),
        ));
    }

    let time_s = match time_opt {
        Some(t) if t.len() == sample_count => t,
        _ => (0..sample_count).map(|i| (i as f64) * dt_s).collect(),
    };

    Ok(IngestParseResponse {
        detected_format: DetectedIngestFormat::Json,
        dt_s,
        sample_count,
        time_s,
        probes,
        metadata: BTreeMap::new(),
        warnings: Vec::new(),
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Mesure,
            source: "JSON séries multi-sondes".to_string(),
            presentable: true,
        },
    })
}

fn parse_extremes_results_json(
    obj: &serde_json::Map<String, serde_json::Value>,
) -> Result<IngestParseResponse, IngestError> {
    let return_periods = [1u32, 2, 5, 10, 20, 30, 50, 100, 200];
    let time_s: Vec<f64> = return_periods.iter().map(|&tr| tr as f64).collect();
    let mut probes = Vec::new();
    let mut metadata = BTreeMap::new();

    for (site_id, entry) in obj {
        let Some(rl_obj) = entry.get("return_levels").and_then(|v| v.as_object()) else {
            continue;
        };
        let vals: Vec<f64> = return_periods
            .iter()
            .filter_map(|tr| rl_obj.get(&tr.to_string()).and_then(|v| v.as_f64()))
            .collect();
        if vals.len() == return_periods.len() {
            probes.push(IngestProbeSeriesDto {
                label: format!("{site_id}_Hs_retour_m"),
                x_m: None,
                values_m: vals,
            });
        }
        if let Some(hs_max) = entry.get("hs_max").and_then(|v| v.as_f64()) {
            metadata.insert(format!("{site_id}_hs_max_m"), serde_json::json!(hs_max));
        }
    }

    metadata.insert("dataset".to_string(), serde_json::json!("extremes_results"));
    Ok(IngestParseResponse {
        detected_format: DetectedIngestFormat::Json,
        dt_s: 1.0,
        sample_count: time_s.len(),
        time_s,
        probes,
        metadata,
        warnings: vec!["Axe time_s représente ici les périodes de retour (années)".to_string()],
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Fichier,
            source: "data/houle/extremes_results.json (POT GPD)".to_string(),
            presentable: true,
        },
    })
}

fn parse_bouismail_profiles_json(
    obj: &serde_json::Map<String, serde_json::Value>,
) -> Result<IngestParseResponse, IngestError> {
    let return_periods = [1u32, 10, 30, 100];
    let time_s: Vec<f64> = return_periods.iter().map(|&tr| tr as f64).collect();
    let mut probes = Vec::new();
    let mut metadata = BTreeMap::new();

    for (profile_id, entry) in obj {
        let Some(rl_obj) = entry.get("rl").and_then(|v| v.as_object()) else {
            continue;
        };
        let vals: Vec<f64> = return_periods
            .iter()
            .filter_map(|tr| rl_obj.get(&tr.to_string()).and_then(|v| v.as_f64()))
            .collect();
        if vals.len() == return_periods.len() {
            probes.push(IngestProbeSeriesDto {
                label: format!("{profile_id}_Hs_m"),
                x_m: None,
                values_m: vals,
            });
        }
        if let Some(hs_max) = entry.get("hs_max").and_then(|v| v.as_f64()) {
            metadata.insert(format!("{profile_id}_hs_max_m"), serde_json::json!(hs_max));
        }
    }

    metadata.insert("dataset".to_string(), serde_json::json!("bouismail_profiles"));
    Ok(IngestParseResponse {
        detected_format: DetectedIngestFormat::Json,
        dt_s: 1.0,
        sample_count: time_s.len(),
        time_s,
        probes,
        metadata,
        warnings: vec!["Axe time_s représente ici les périodes de retour (années)".to_string()],
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Fichier,
            source: "data/houle/bouismail_profiles.json".to_string(),
            presentable: true,
        },
    })
}

fn parse_netcdf_response(
    bytes: &[u8],
    label: &str,
    dt_override: Option<f64>,
) -> Result<IngestParseResponse, IngestError> {
    let ds = parse_netcdf_bytes(bytes).map_err(IngestError::BadRequest)?;

    let mut metadata = BTreeMap::new();
    metadata.insert("netcdf_variant".to_string(), serde_json::json!(ds.format_variant));
    let var_names: Vec<String> = ds.variables.keys().cloned().collect();
    metadata.insert("variables".to_string(), serde_json::json!(var_names.join(",")));

    if let Some(lat) = ds.variables.get("latitude").or_else(|| ds.variables.get("lat")) {
        if let Some(v) = lat.values.iter().copied().find(|v| v.is_finite()) {
            metadata.insert("lat_min".to_string(), serde_json::json!(v));
        }
    }
    if let Some(lon) = ds.variables.get("longitude").or_else(|| ds.variables.get("lon")) {
        if let Some(v) = lon.values.iter().copied().find(|v| v.is_finite()) {
            metadata.insert("lon_min".to_string(), serde_json::json!(v));
        }
    }

    // Repérer la variable principale de hauteur de houle (VHM0 / hs / eta / elevation).
    let primary_var = ds
        .variables
        .get("VHM0")
        .or_else(|| ds.variables.get("hs"))
        .or_else(|| ds.variables.get("eta"))
        .or_else(|| {
            ds.variables
                .values()
                .find(|v| !matches!(v.name.as_str(), "time" | "latitude" | "longitude" | "lat" | "lon"))
        })
        .ok_or_else(|| {
            IngestError::BadRequest("Aucune variable géophysique trouvée dans le NetCDF".to_string())
        })?;

    let valid_total = primary_var
        .values
        .iter()
        .filter(|v| v.is_finite())
        .count();

    if valid_total == 0 {
        metadata.insert("masked_all".to_string(), serde_json::json!(true));
        metadata.insert(
            "fill_count".to_string(),
            serde_json::json!(primary_var.fill_count),
        );
        return Ok(IngestParseResponse {
            detected_format: DetectedIngestFormat::Netcdf,
            dt_s: dt_override.unwrap_or(3600.0),
            sample_count: 0,
            time_s: Vec::new(),
            probes: Vec::new(),
            metadata,
            warnings: vec![format!(
                "Grille NetCDF 100% masquée (_FillValue sur {}/{} cellules de '{}') — aucune mesure mer valide [NV]",
                primary_var.fill_count,
                primary_var.values.len(),
                primary_var.name
            )],
            provenance: ProvenanceRef {
                niveau: ProvenanceMarker::NonVerifie,
                source: format!("{label} (grille 100% masquée _FillValue)"),
                presentable: false,
            },
        });
    }

    let n_time = primary_var.dims.first().copied().unwrap_or(primary_var.values.len()).max(1);
    let spatial_stride = (primary_var.values.len() / n_time).max(1);

    // Extraire l'axe temps relatif (secondes depuis t0).
    let time_s: Vec<f64> = if let Some(tvar) = ds.variables.get("time") {
        let units_l = tvar
            .units
            .as_deref()
            .unwrap_or("seconds")
            .to_ascii_lowercase();
        let mult = if units_l.contains("hour") {
            3600.0
        } else if units_l.contains("day") {
            86400.0
        } else {
            1.0
        };
        let t0 = tvar.values.first().copied().unwrap_or(0.0);
        tvar.values
            .iter()
            .take(n_time)
            .map(|&t| (t - t0) * mult)
            .collect()
    } else {
        let dt = dt_override.unwrap_or(3600.0);
        (0..n_time).map(|i| (i as f64) * dt).collect()
    };

    let dt_s = dt_override
        .or_else(|| median_dt(&time_s))
        .unwrap_or(3600.0);

    // Moyenne spatiale des cellules mer non masquées à chaque pas de temps (évite tout NaN).
    let extract_time_series = |var: &crate::netcdf::NetcdfVariable| -> Option<Vec<f64>> {
        let nt = var.dims.first().copied().unwrap_or(var.values.len()).max(1);
        let stride = (var.values.len() / nt).max(1);
        let mut series = Vec::with_capacity(nt);
        for t_idx in 0..nt {
            let chunk = &var.values[t_idx * stride..(t_idx + 1) * stride];
            let mut sum = 0.0_f64;
            let mut cnt = 0usize;
            for &val in chunk {
                if val.is_finite() {
                    sum += val;
                    cnt += 1;
                }
            }
            if cnt == 0 {
                return None;
            }
            series.push(sum / (cnt as f64));
        }
        Some(series)
    };

    let mut probes = Vec::new();
    let mut warnings = Vec::new();
    let time_out: Vec<f64> = if let Some(main_series) = extract_time_series(primary_var) {
        probes.push(IngestProbeSeriesDto {
            label: primary_var.name.clone(),
            x_m: None,
            values_m: main_series,
        });
        time_s.into_iter().take(probes[0].values_m.len()).collect()
    } else {
        // Fallback : ne retenir que les pas de temps ayant au moins une cellule valide.
        let mut filtered_t = Vec::new();
        let mut filtered_v = Vec::new();
        for t_idx in 0..n_time {
            let chunk = &primary_var.values[t_idx * spatial_stride..(t_idx + 1) * spatial_stride];
            let (mut sum, mut cnt) = (0.0_f64, 0usize);
            for &val in chunk {
                if val.is_finite() {
                    sum += val;
                    cnt += 1;
                }
            }
            if cnt > 0 {
                filtered_t.push(time_s.get(t_idx).copied().unwrap_or((t_idx as f64) * dt_s));
                filtered_v.push(sum / (cnt as f64));
            }
        }
        warnings.push("Certains pas de temps NetCDF masqués ont été filtrés".to_string());
        probes.push(IngestProbeSeriesDto {
            label: primary_var.name.clone(),
            x_m: None,
            values_m: filtered_v,
        });
        filtered_t
    };

    if let Some(vtpk) = ds.variables.get("VTPK") {
        if let Some(tp_series) = extract_time_series(vtpk) {
            if tp_series.len() == probes[0].values_m.len() {
                probes.push(IngestProbeSeriesDto {
                    label: "VTPK_s".to_string(),
                    x_m: None,
                    values_m: tp_series,
                });
            }
        }
    }

    metadata.insert("masked_all".to_string(), serde_json::json!(false));
    metadata.insert("time_steps".to_string(), serde_json::json!(n_time));
    let sample_count = probes[0].values_m.len();

    Ok(IngestParseResponse {
        detected_format: DetectedIngestFormat::Netcdf,
        dt_s,
        sample_count,
        time_s: time_out,
        probes,
        metadata,
        warnings,
        provenance: ProvenanceRef {
            niveau: ProvenanceMarker::Fichier,
            source: format!("{label} ({}, {} pas de temps)", ds.format_variant, sample_count),
            presentable: true,
        },
    })
}
