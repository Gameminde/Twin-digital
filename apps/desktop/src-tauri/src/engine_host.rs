use std::path::{Path, PathBuf};
use std::time::Duration;

use lem_engine::server::{EngineConfig, serve};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

pub const DEFAULT_ENGINE_PORT: u16 = 48733;
const TAURI_PROBE_ORIGIN: &str = "http://tauri.localhost";
const PROBE_TIMEOUT: Duration = Duration::from_millis(400);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EngineEndpoints {
    pub http_base: String,
    pub ws_base: String,
    pub managed_in_process: bool,
}

#[must_use]
pub fn build_allowed_origins(extra_env: Option<&str>) -> Vec<String> {
    let mut origins = vec![
        "http://tauri.localhost".to_string(),
        "https://tauri.localhost".to_string(),
        "tauri://localhost".to_string(),
        "http://localhost:5173".to_string(),
        "http://127.0.0.1:5173".to_string(),
    ];

    if let Some(raw) = extra_env {
        for item in raw.split(',').map(str::trim).filter(|s| !s.is_empty()) {
            if !origins.iter().any(|existing| existing == item) {
                origins.push(item.to_string());
            }
        }
    }

    origins
}

#[must_use]
pub fn resolve_data_dir(env_dir: Option<&str>, resource_dir: Option<&Path>) -> PathBuf {
    if let Some(raw) = env_dir.map(str::trim).filter(|s| !s.is_empty()) {
        let candidate = PathBuf::from(raw);
        if candidate.exists() {
            return candidate;
        }
    }

    for rel in ["data/houle", "../../data/houle", "../../../data/houle"] {
        let candidate = PathBuf::from(rel);
        if candidate.exists() {
            return candidate;
        }
    }

    if let Some(res) = resource_dir {
        let candidate = res.join("data").join("houle");
        if candidate.exists() {
            return candidate;
        }
    }

    let manifest_candidate = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("..")
        .join("data")
        .join("houle");
    if manifest_candidate.exists() {
        return manifest_candidate;
    }

    env_dir
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("data/houle"))
}

async fn probe_existing_engine(port: u16) -> bool {
    let addr = format!("127.0.0.1:{port}");
    let Ok(Ok(mut stream)) = tokio::time::timeout(PROBE_TIMEOUT, TcpStream::connect(&addr)).await
    else {
        return false;
    };

    let req = format!(
        "GET /api/health HTTP/1.1\r\nHost: {addr}\r\nOrigin: {TAURI_PROBE_ORIGIN}\r\nConnection: close\r\n\r\n"
    );
    if tokio::time::timeout(PROBE_TIMEOUT, stream.write_all(req.as_bytes()))
        .await
        .is_err()
    {
        return false;
    }

    let mut raw = Vec::with_capacity(2048);
    let mut chunk = [0u8; 1024];
    let deadline = tokio::time::Instant::now() + PROBE_TIMEOUT;
    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() || raw.len() >= 16_384 {
            break;
        }
        match tokio::time::timeout(remaining, stream.read(&mut chunk)).await {
            Ok(Ok(0)) | Err(_) => break,
            Ok(Ok(n)) => raw.extend_from_slice(&chunk[..n]),
            Ok(Err(_)) => return false,
        }
    }

    let Some(split_pos) = raw.windows(4).position(|w| w == b"\r\n\r\n") else {
        return false;
    };
    let head = String::from_utf8_lossy(&raw[..split_pos]);
    let body = &raw[split_pos + 4..];

    let mut lines = head.lines();
    let Some(status_line) = lines.next() else {
        return false;
    };
    if !status_line.starts_with("HTTP/1.1 200") && !status_line.starts_with("HTTP/1.0 200") {
        return false;
    }

    let has_cors = lines.any(|line| {
        if let Some((name, val)) = line.split_once(':')
            && name.trim().eq_ignore_ascii_case("access-control-allow-origin")
        {
            let origin_val = val.trim();
            return origin_val == "*" || origin_val == TAURI_PROBE_ORIGIN;
        }
        false
    });
    if !has_cors {
        return false;
    }

    let Ok(json) = serde_json::from_slice::<serde_json::Value>(body) else {
        return false;
    };
    json.get("service").and_then(|v| v.as_str()) == Some("lem-engine")
        && json.get("status").and_then(|v| v.as_str()) == Some("ok")
}

pub async fn start_or_reuse_engine(
    data_dir: PathBuf,
    allowed_origins: Vec<String>,
) -> Result<EngineEndpoints, String> {
    start_or_reuse_engine_on_port(DEFAULT_ENGINE_PORT, data_dir, allowed_origins).await
}

pub async fn start_or_reuse_engine_on_port(
    preferred_port: u16,
    data_dir: PathBuf,
    allowed_origins: Vec<String>,
) -> Result<EngineEndpoints, String> {
    let config = EngineConfig {
        data_dir,
        allowed_origins,
    };

    match TcpListener::bind(("127.0.0.1", preferred_port)).await {
        Ok(listener) => {
            let bound_port = listener
                .local_addr()
                .map_err(|e| format!("Impossible de lire le port local : {e}"))?
                .port();
            tokio::spawn(async move {
                if let Err(err) = serve(listener, config).await {
                    eprintln!("[lem-desktop] Erreur serveur lem-engine : {err}");
                }
            });
            Ok(EngineEndpoints {
                http_base: format!("http://127.0.0.1:{bound_port}"),
                ws_base: format!("ws://127.0.0.1:{bound_port}/ws"),
                managed_in_process: true,
            })
        }
        Err(_) => {
            if probe_existing_engine(preferred_port).await {
                return Ok(EngineEndpoints {
                    http_base: format!("http://127.0.0.1:{preferred_port}"),
                    ws_base: format!("ws://127.0.0.1:{preferred_port}/ws"),
                    managed_in_process: false,
                });
            }

            let fallback_listener = TcpListener::bind("127.0.0.1:0")
                .await
                .map_err(|e| format!("Impossible de lier un port éphémère pour lem-engine : {e}"))?;
            let fallback_port = fallback_listener
                .local_addr()
                .map_err(|e| format!("Impossible de lire le port de repli : {e}"))?
                .port();
            tokio::spawn(async move {
                if let Err(err) = serve(fallback_listener, config).await {
                    eprintln!("[lem-desktop] Erreur serveur lem-engine (repli) : {err}");
                }
            });
            Ok(EngineEndpoints {
                http_base: format!("http://127.0.0.1:{fallback_port}"),
                ws_base: format!("ws://127.0.0.1:{fallback_port}/ws"),
                managed_in_process: true,
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_allowed_origins_includes_tauri_and_vite_and_dedups_env() {
        let origins = build_allowed_origins(Some(
            "http://tauri.localhost, http://localhost:9000 , , https://lab.local",
        ));
        assert!(origins.contains(&"http://tauri.localhost".to_string()));
        assert!(origins.contains(&"https://tauri.localhost".to_string()));
        assert!(origins.contains(&"tauri://localhost".to_string()));
        assert!(origins.contains(&"http://localhost:5173".to_string()));
        assert!(origins.contains(&"http://127.0.0.1:5173".to_string()));
        assert!(origins.contains(&"http://localhost:9000".to_string()));
        assert!(origins.contains(&"https://lab.local".to_string()));
        assert_eq!(
            origins
                .iter()
                .filter(|o| *o == "http://tauri.localhost")
                .count(),
            1
        );
    }

    #[test]
    fn resolve_data_dir_prefers_existing_env_then_repo_data() {
        let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let env_str = manifest_dir.to_string_lossy().into_owned();
        assert_eq!(resolve_data_dir(Some(&env_str), None), manifest_dir);

        let fallback = resolve_data_dir(Some("Z:\\definitely-missing-lem-path"), None);
        assert!(
            fallback.ends_with("data\\houle") || fallback.ends_with("data/houle"),
            "unexpected resolved path: {fallback:?}"
        );
    }

    #[tokio::test]
    async fn start_or_reuse_reuses_healthy_cors_compatible_engine() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let data_dir = resolve_data_dir(None, None);
        let origins = build_allowed_origins(None);
        tokio::spawn(async move {
            let _ = serve(
                listener,
                EngineConfig {
                    data_dir,
                    allowed_origins: origins,
                },
            )
            .await;
        });

        let resolved = start_or_reuse_engine_on_port(
            port,
            resolve_data_dir(None, None),
            build_allowed_origins(None),
        )
        .await
        .expect("should reuse healthy engine");

        assert!(!resolved.managed_in_process);
        assert_eq!(resolved.http_base, format!("http://127.0.0.1:{port}"));
        assert_eq!(resolved.ws_base, format!("ws://127.0.0.1:{port}/ws"));
    }

    #[tokio::test]
    async fn start_or_reuse_falls_back_to_ephemeral_port_when_incompatible_server_occupies_port() {
        let occupied = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let occupied_port = occupied.local_addr().unwrap().port();

        // Serve a 200 JSON response WITHOUT lem-engine service / CORS header
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = occupied.accept().await else {
                    break;
                };
                tokio::spawn(async move {
                    let mut buf = [0u8; 512];
                    let _ = sock.read(&mut buf).await;
                    let body = r#"{"status":"ok","service":"other-service"}"#;
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    let _ = sock.write_all(resp.as_bytes()).await;
                });
            }
        });

        let resolved = start_or_reuse_engine_on_port(
            occupied_port,
            resolve_data_dir(None, None),
            build_allowed_origins(None),
        )
        .await
        .expect("should fall back to ephemeral port");

        assert!(resolved.managed_in_process);
        assert_ne!(
            resolved.http_base,
            format!("http://127.0.0.1:{occupied_port}")
        );
        assert!(resolved.ws_base.ends_with("/ws"));

        let fallback_port: u16 = resolved
            .http_base
            .rsplit(':')
            .next()
            .unwrap()
            .parse()
            .unwrap();
        assert!(
            probe_existing_engine(fallback_port).await,
            "fallback engine should pass CORS + health probe"
        );
    }

    #[tokio::test]
    async fn start_or_reuse_falls_back_when_existing_lem_engine_lacks_tauri_origin_cors() {
        let occupied = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let occupied_port = occupied.local_addr().unwrap().port();
        let data_dir = resolve_data_dir(None, None);
        // External lem-engine with empty allowed_origins rejects http://tauri.localhost CORS
        tokio::spawn(async move {
            let _ = serve(
                occupied,
                EngineConfig {
                    data_dir,
                    allowed_origins: Vec::new(),
                },
            )
            .await;
        });

        let resolved = start_or_reuse_engine_on_port(
            occupied_port,
            resolve_data_dir(None, None),
            build_allowed_origins(None),
        )
        .await
        .expect("should fall back when existing engine lacks tauri.localhost CORS");

        assert!(resolved.managed_in_process);
        assert_ne!(
            resolved.http_base,
            format!("http://127.0.0.1:{occupied_port}")
        );
        let fallback_port: u16 = resolved
            .http_base
            .rsplit(':')
            .next()
            .unwrap()
            .parse()
            .unwrap();
        assert!(probe_existing_engine(fallback_port).await);
    }
}
