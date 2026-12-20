use std::path::Path;

use base64::Engine as _;
use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;

use crate::engine_host::EngineEndpoints;

pub const MAX_NETCDF_IMPORT_BYTES: usize = 11_500_000;
pub const MAX_TEXT_IMPORT_BYTES: usize = 15_500_000;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EngineEndpointsDto {
    pub http_base: String,
    pub ws_base: String,
    pub managed_in_process: bool,
}

impl From<&EngineEndpoints> for EngineEndpointsDto {
    fn from(value: &EngineEndpoints) -> Self {
        Self {
            http_base: value.http_base.clone(),
            ws_base: value.ws_base.clone(),
            managed_in_process: value.managed_in_process,
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ImportFilePayload {
    pub name: String,
    pub path: String,
    pub format: String,
    pub encoding: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExportFileResult {
    pub saved: bool,
    pub path: Option<String>,
}

#[must_use]
pub fn detect_import_format(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase);
    match ext.as_deref() {
        Some("nc" | "cdf") => "netcdf",
        Some("tsv") => "tsv",
        Some("json") => "json",
        _ => "csv",
    }
}

#[must_use]
pub fn max_import_bytes_for_format(format: &str) -> usize {
    if format == "netcdf" {
        MAX_NETCDF_IMPORT_BYTES
    } else {
        MAX_TEXT_IMPORT_BYTES
    }
}

pub fn encode_import_bytes(path: &Path, bytes: &[u8]) -> Result<ImportFilePayload, String> {
    let format = detect_import_format(path);
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("import.dat")
        .to_string();
    let path_str = path.to_string_lossy().into_owned();

    if format == "netcdf" {
        if bytes.len() > MAX_NETCDF_IMPORT_BYTES {
            return Err(format!(
                "Fichier NetCDF trop volumineux ({} octets, max {} octets pour transport base64).",
                bytes.len(),
                MAX_NETCDF_IMPORT_BYTES
            ));
        }
        let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
        return Ok(ImportFilePayload {
            name,
            path: path_str,
            format: format.to_string(),
            encoding: "base64".to_string(),
            content: encoded,
        });
    }

    if bytes.len() > MAX_TEXT_IMPORT_BYTES {
        return Err(format!(
            "Fichier texte trop volumineux ({} octets, max {} octets).",
            bytes.len(),
            MAX_TEXT_IMPORT_BYTES
        ));
    }
    let text = String::from_utf8(bytes.to_vec())
        .map_err(|e| format!("Le fichier sélectionné n'est pas en UTF-8 valide : {e}"))?;

    Ok(ImportFilePayload {
        name,
        path: path_str,
        format: format.to_string(),
        encoding: "utf8".to_string(),
        content: text,
    })
}

#[tauri::command]
pub fn get_engine_endpoints(state: State<'_, EngineEndpoints>) -> EngineEndpointsDto {
    EngineEndpointsDto::from(state.inner())
}

#[tauri::command]
pub async fn open_ekinox_window(app: AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("ekinox") {
        let _ = existing.show();
        let _ = existing.unminimize();
        existing
            .set_focus()
            .map_err(|e| format!("Impossible de donner le focus à la fenêtre Ekinox : {e}"))?;
        return Ok(());
    }

    WebviewWindowBuilder::new(&app, "ekinox", WebviewUrl::App("/?window=ekinox".into()))
        .title("LEM · Banc Ekinox 6-DOF")
        .inner_size(1360.0, 860.0)
        .min_inner_size(960.0, 640.0)
        .decorations(false)
        .transparent(false)
        .center()
        .build()
        .map(|_| ())
        .map_err(|e| format!("Impossible d'ouvrir la fenêtre Ekinox : {e}"))
}

#[tauri::command]
pub async fn read_import_file(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<Option<ImportFilePayload>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_parent(&window)
        .add_filter("Données LEM", &["csv", "tsv", "txt", "json", "nc", "cdf"])
        .pick_file(move |picked| {
            let _ = tx.send(picked);
        });

    let picked = rx
        .await
        .map_err(|_| "La boîte de dialogue d'ouverture a été interrompue.".to_string())?;
    let Some(file_path) = picked else {
        return Ok(None);
    };

    let path = file_path
        .into_path()
        .map_err(|e| format!("Chemin de fichier non pris en charge : {e}"))?;
    let meta = tokio::fs::metadata(&path)
        .await
        .map_err(|e| format!("Impossible d'inspecter {}: {e}", path.display()))?;
    let max_bytes = max_import_bytes_for_format(detect_import_format(&path));
    if meta.len() > max_bytes as u64 {
        return Err(format!(
            "Fichier trop volumineux ({} octets, max {} octets).",
            meta.len(),
            max_bytes
        ));
    }
    let bytes = tokio::fs::read(&path)
        .await
        .map_err(|e| format!("Impossible de lire {}: {e}", path.display()))?;

    encode_import_bytes(&path, &bytes).map(Some)
}

#[tauri::command]
pub async fn write_export_file(
    app: AppHandle,
    window: WebviewWindow,
    default_filename: String,
    content: String,
    filter_ext: String,
) -> Result<ExportFileResult, String> {
    let normalized_ext = if filter_ext.eq_ignore_ascii_case("json") {
        "json"
    } else {
        "txt"
    };
    let filter_label = if normalized_ext == "json" {
        "Rapport JSON"
    } else {
        "Rapport texte"
    };

    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_parent(&window)
        .set_file_name(&default_filename)
        .add_filter(filter_label, &[normalized_ext])
        .save_file(move |picked| {
            let _ = tx.send(picked);
        });

    let picked = rx
        .await
        .map_err(|_| "La boîte de dialogue d'enregistrement a été interrompue.".to_string())?;
    let Some(file_path) = picked else {
        return Ok(ExportFileResult {
            saved: false,
            path: None,
        });
    };

    let path = file_path
        .into_path()
        .map_err(|e| format!("Chemin de sauvegarde non pris en charge : {e}"))?;
    tokio::fs::write(&path, content.as_bytes())
        .await
        .map_err(|e| format!("Impossible d'écrire {}: {e}", path.display()))?;

    Ok(ExportFileResult {
        saved: true,
        path: Some(path.to_string_lossy().into_owned()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn dto_serializes_with_camel_case_keys() {
        let endpoints = EngineEndpointsDto {
            http_base: "http://127.0.0.1:48733".to_string(),
            ws_base: "ws://127.0.0.1:48733/ws".to_string(),
            managed_in_process: true,
        };
        let v = serde_json::to_value(&endpoints).unwrap();
        assert_eq!(v["httpBase"], "http://127.0.0.1:48733");
        assert_eq!(v["wsBase"], "ws://127.0.0.1:48733/ws");
        assert_eq!(v["managedInProcess"], true);

        let exported = ExportFileResult {
            saved: false,
            path: None,
        };
        let ev = serde_json::to_value(&exported).unwrap();
        assert_eq!(ev["saved"], false);
        assert!(ev["path"].is_null());
    }

    #[test]
    fn detect_import_format_maps_extensions_case_insensitively() {
        assert_eq!(detect_import_format(Path::new("run.csv")), "csv");
        assert_eq!(detect_import_format(Path::new("run.TSV")), "tsv");
        assert_eq!(detect_import_format(Path::new("study.Json")), "json");
        assert_eq!(detect_import_format(Path::new("bouismail.nc")), "netcdf");
        assert_eq!(detect_import_format(Path::new("grid.CDF")), "netcdf");
        assert_eq!(detect_import_format(Path::new("raw.txt")), "csv");
    }

    #[test]
    fn encode_import_bytes_handles_utf8_and_netcdf_base64() {
        let csv_path = PathBuf::from("fixtures/houle.tsv");
        let csv_payload = encode_import_bytes(&csv_path, b"t\teta\n0.0\t0.12\n").unwrap();
        assert_eq!(csv_payload.name, "houle.tsv");
        assert_eq!(csv_payload.format, "tsv");
        assert_eq!(csv_payload.encoding, "utf8");
        assert_eq!(csv_payload.content, "t\teta\n0.0\t0.12\n");

        let nc_path = PathBuf::from("bouismail_2024_01.nc");
        let raw_nc = [0x43u8, 0x44, 0x46, 0x01, 0xff, 0x00];
        let nc_payload = encode_import_bytes(&nc_path, &raw_nc).unwrap();
        assert_eq!(nc_payload.format, "netcdf");
        assert_eq!(nc_payload.encoding, "base64");
        assert_eq!(
            base64::engine::general_purpose::STANDARD
                .decode(&nc_payload.content)
                .unwrap(),
            raw_nc
        );

        let bad_utf8 = encode_import_bytes(&csv_path, &[0xff, 0xfe, 0x80]);
        assert!(bad_utf8.is_err());
    }

    #[test]
    fn encode_import_bytes_enforces_size_caps() {
        let nc_path = Path::new("large.nc");
        let ok_nc = vec![0u8; MAX_NETCDF_IMPORT_BYTES];
        assert!(encode_import_bytes(nc_path, &ok_nc).is_ok());

        let too_big_nc = vec![0u8; MAX_NETCDF_IMPORT_BYTES + 1];
        assert!(encode_import_bytes(nc_path, &too_big_nc).is_err());

        let csv_path = Path::new("large.csv");
        let ok_csv = vec![b'a'; MAX_TEXT_IMPORT_BYTES];
        assert!(encode_import_bytes(csv_path, &ok_csv).is_ok());

        let too_big_csv = vec![b'a'; MAX_TEXT_IMPORT_BYTES + 1];
        assert!(encode_import_bytes(csv_path, &too_big_csv).is_err());
    }
}
