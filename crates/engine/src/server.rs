//! Serveur HTTP/1.1 + mise à niveau WebSocket (`/ws`) pour `lem-engine`.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;

use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};

use crate::origin::is_allowed_origin;
use crate::routes::{HttpReply, dispatch_http_with_runtime};
use crate::ws::{EngineRuntime, compute_accept_key, handle_ws_connection_with_runtime};

const MAX_HEADER_LINES: usize = 64;
const MAX_BODY_BYTES: usize = 16 * 1024 * 1024;

/// Configuration runtime du serveur `lem-engine`.
#[derive(Debug, Clone)]
pub struct EngineConfig {
    pub data_dir: PathBuf,
    pub allowed_origins: Vec<String>,
}

/// Lance la boucle d'acceptation TCP sur un `TcpListener` déjà lié.
pub async fn serve(listener: TcpListener, config: EngineConfig) -> std::io::Result<()> {
    let shared = Arc::new(config);
    let runtime = Arc::new(EngineRuntime::new());
    loop {
        let (stream, _) = listener.accept().await?;
        let cfg = Arc::clone(&shared);
        let rt = Arc::clone(&runtime);
        tokio::spawn(async move {
            handle_connection(stream, cfg, rt).await;
        });
    }
}

async fn handle_connection(
    stream: TcpStream,
    config: Arc<EngineConfig>,
    runtime: Arc<EngineRuntime>,
) {
    let mut reader = BufReader::new(stream);
    let mut request_line = String::new();
    match reader.read_line(&mut request_line).await {
        Ok(0) | Err(_) => return,
        Ok(_) => {}
    }

    let trimmed = request_line.trim_end_matches(['\r', '\n']);
    let mut parts = trimmed.split_whitespace();
    let (Some(method), Some(target), Some(_version)) = (parts.next(), parts.next(), parts.next())
    else {
        let mut s = reader.into_inner();
        let _ = write_http_response(
            &mut s,
            None,
            true,
            &HttpReply::bad_request("Ligne de requête HTTP malformée"),
        )
        .await;
        return;
    };

    let mut headers: BTreeMap<String, String> = BTreeMap::new();
    for _ in 0..MAX_HEADER_LINES {
        let mut line = String::new();
        match reader.read_line(&mut line).await {
            Ok(0) | Err(_) => return,
            Ok(_) => {}
        }
        let clean = line.trim_end_matches(['\r', '\n']);
        if clean.is_empty() {
            break;
        }
        if let Some((k, v)) = clean.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }

    let origin = headers.get("origin").map(String::as_str);
    let origin_allowed = is_allowed_origin(origin, &config.allowed_origins);
    let clean_path = target.split('?').next().unwrap_or(target);

    // A CORS response header alone cannot stop a write from a foreign origin.
    if clean_path.starts_with("/api/spatial-studies/")
        && (!origin_allowed
            || !stream_is_local(reader.get_ref())
            || !crate::spatial_studies::local_origin(origin))
    {
        let mut s = reader.into_inner();
        let _ = write_empty_response(&mut s, 403, "Forbidden", origin, false).await;
        return;
    }

    if method == "OPTIONS" {
        let mut s = reader.into_inner();
        if !origin_allowed {
            let _ = write_empty_response(&mut s, 403, "Forbidden", origin, false).await;
        } else {
            let _ = write_empty_response(&mut s, 204, "No Content", origin, true).await;
        }
        return;
    }

    if clean_path == "/ws" {
        let is_upgrade = headers
            .get("upgrade")
            .is_some_and(|v| v.eq_ignore_ascii_case("websocket"));
        if method != "GET" || !is_upgrade {
            let mut s = reader.into_inner();
            let _ = write_http_response(
                &mut s,
                origin,
                origin_allowed,
                &HttpReply::bad_request("L'endpoint /ws requiert GET Upgrade: websocket"),
            )
            .await;
            return;
        }

        if !origin_allowed {
            let mut s = reader.into_inner();
            let reply = HttpReply::json(
                403,
                "Forbidden",
                &crate::dto::ErrorResponse {
                    error: "origin_forbidden".to_string(),
                    message: format!("Origin non autorisée : {}", origin.unwrap_or("")),
                },
            );
            let _ = write_http_response(&mut s, origin, false, &reply).await;
            return;
        }

        let Some(ws_key) = headers.get("sec-websocket-key").cloned() else {
            let mut s = reader.into_inner();
            let _ = write_http_response(
                &mut s,
                origin,
                true,
                &HttpReply::bad_request("En-tête Sec-WebSocket-Key manquant"),
            )
            .await;
            return;
        };

        let accept = compute_accept_key(&ws_key);
        let mut s = reader.into_inner();
        let handshake = format!(
            "HTTP/1.1 101 Switching Protocols\r\n\
             Upgrade: websocket\r\n\
             Connection: Upgrade\r\n\
             Sec-WebSocket-Accept: {accept}\r\n\
             X-Content-Type-Options: nosniff\r\n\r\n"
        );
        if s.write_all(handshake.as_bytes()).await.is_err() || s.flush().await.is_err() {
            return;
        }
        handle_ws_connection_with_runtime(s, Some(runtime)).await;
        return;
    }

    let content_length: usize = match headers.get("content-length") {
        Some(raw) => match raw.parse::<usize>() {
            Ok(n) if n <= MAX_BODY_BYTES => n,
            Ok(_) => {
                let mut s = reader.into_inner();
                let _ = write_http_response(
                    &mut s,
                    origin,
                    origin_allowed,
                    &HttpReply::payload_too_large("Corps HTTP supérieur à la limite de 16 Mio"),
                )
                .await;
                return;
            }
            Err(_) => {
                let mut s = reader.into_inner();
                let _ = write_http_response(
                    &mut s,
                    origin,
                    origin_allowed,
                    &HttpReply::bad_request("Content-Length invalide"),
                )
                .await;
                return;
            }
        },
        None => 0,
    };

    let mut body = vec![0u8; content_length];
    if content_length > 0 && reader.read_exact(&mut body).await.is_err() {
        return;
    }

    let reply = dispatch_http_with_runtime(
        method,
        target,
        &body,
        &config.data_dir,
        Some(&runtime),
    );
    let mut s = reader.into_inner();
    let _ = write_http_response(&mut s, origin, origin_allowed, &reply).await;
}

fn stream_is_local(stream: &TcpStream) -> bool {
    stream.peer_addr().is_ok_and(|addr| addr.ip().is_loopback())
}

fn append_cors_headers(buf: &mut String, origin: Option<&str>, origin_allowed: bool) {
    if origin_allowed {
        match origin {
            Some(o) if !o.is_empty() => {
                buf.push_str(&format!("Access-Control-Allow-Origin: {o}\r\n"));
                buf.push_str("Vary: Origin\r\n");
            }
            _ => {
                buf.push_str("Access-Control-Allow-Origin: *\r\n");
            }
        }
        buf.push_str("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
        buf.push_str("Access-Control-Allow-Headers: Content-Type, Authorization\r\n");
    }
    buf.push_str("X-Content-Type-Options: nosniff\r\n");
}

async fn write_empty_response(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    origin: Option<&str>,
    origin_allowed: bool,
) -> std::io::Result<()> {
    let mut head = format!("HTTP/1.1 {status} {reason}\r\nContent-Length: 0\r\nConnection: close\r\n");
    append_cors_headers(&mut head, origin, origin_allowed);
    head.push_str("\r\n");
    stream.write_all(head.as_bytes()).await?;
    stream.flush().await
}

async fn write_http_response(
    stream: &mut TcpStream,
    origin: Option<&str>,
    origin_allowed: bool,
    reply: &HttpReply,
) -> std::io::Result<()> {
    let bytes: &[u8] = match &reply.body_bytes {
        Some(raw) => raw.as_slice(),
        None => reply.body.as_bytes(),
    };
    let mut head = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n",
        reply.status,
        reply.reason,
        reply.content_type,
        bytes.len()
    );
    append_cors_headers(&mut head, origin, origin_allowed);
    head.push_str("\r\n");
    stream.write_all(head.as_bytes()).await?;
    stream.write_all(bytes).await?;
    stream.flush().await
}
