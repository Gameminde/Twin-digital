//! Serveur WebSocket RFC 6455 pur Rust (SHA-1 RFC 3174 + base64 0.22).

use std::sync::{Arc, RwLock};

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use lem_scene::{Bassin, ChampHoule, Parois};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::net::tcp::{OwnedReadHalf, OwnedWriteHalf};
use tokio::sync::{broadcast, mpsc, watch};
use tokio::time::{Duration, Instant};

use crate::dto::WallType;

const WS_GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_WS_PAYLOAD: usize = 256 * 1024;

/// État runtime partagé entre les routes HTTP et les sessions WebSocket actives.
pub struct EngineRuntime {
    pub active_wave: RwLock<ChampHoule>,
    pub ws_events: broadcast::Sender<WsServerMessage>,
}

impl Default for EngineRuntime {
    fn default() -> Self {
        Self::new()
    }
}

impl EngineRuntime {
    #[must_use]
    pub fn new() -> Self {
        let champ = ChampHoule::construire(&Bassin::default(), 9.60, 14.20, 3.3, 0.0)
            .expect("champ par défaut Djen Djen A-6 valide");
        let (tx, _) = broadcast::channel(64);
        Self {
            active_wave: RwLock::new(champ),
            ws_events: tx,
        }
    }

    pub fn set_active_wave(&self, champ: ChampHoule) {
        if let Ok(mut guard) = self.active_wave.write() {
            *guard = champ;
        }
    }

    pub fn update_calibrated_kr(&self, kr: f64) {
        if let Ok(mut guard) = self.active_wave.write() {
            guard.coefficient_reflexion = kr.clamp(0.0, 1.0);
        }
    }

    pub fn emit_calibration_progress(&self, stage: &str, progress_pct: f64) {
        let _ = self.ws_events.send(WsServerMessage::CalibrationProgress {
            stage: stage.to_string(),
            progress_pct: progress_pct.clamp(0.0, 100.0),
        });
    }
}

/// Calcule le digest SHA-1 (RFC 3174) d'une tranche d'octets.
#[must_use]
pub fn sha1_digest(data: &[u8]) -> [u8; 20] {
    let mut h: [u32; 5] = [
        0x6745_2301,
        0xEFCD_AB89,
        0x98BA_DCFE,
        0x1032_5476,
        0xC3D2_E1F0,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(data.len() + 72);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 80];
        for (i, word) in chunk.chunks_exact(4).enumerate() {
            w[i] = u32::from_be_bytes([word[0], word[1], word[2], word[3]]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }

        let [mut a, mut b, mut c, mut d, mut e] = h;
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A82_7999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9_EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1B_BCDCu32),
                _ => (b ^ c ^ d, 0xCA62_C1D6u32),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
    }

    let mut out = [0u8; 20];
    for (i, word) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

/// Calcule `Sec-WebSocket-Accept` selon RFC 6455 §1.3.
#[must_use]
pub fn compute_accept_key(sec_websocket_key: &str) -> String {
    let mut input = String::with_capacity(sec_websocket_key.len() + WS_GUID.len());
    input.push_str(sec_websocket_key.trim());
    input.push_str(WS_GUID);
    let digest = sha1_digest(input.as_bytes());
    BASE64_STANDARD.encode(digest)
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type")]
enum WsClientMessage {
    #[serde(rename = "ping")]
    Ping,
    #[serde(rename = "subscribeWave")]
    SubscribeWave {
        interval_ms: Option<u64>,
        probes_x_m: Option<Vec<f64>>,
        #[serde(default)]
        probes_xy_m: Option<Vec<[f64; 2]>>,
        hm0_reel_m: Option<f64>,
        tp_reel_s: Option<f64>,
        gamma: Option<f64>,
        direction_deg: Option<f64>,
        #[serde(default)]
        beta_deg: Option<f64>,
        scale_denominator: Option<f64>,
        water_depth_modele_m: Option<f64>,
        basin_length_m: Option<f64>,
        basin_width_m: Option<f64>,
        parois: Option<WallType>,
        kr: Option<f64>,
    },
    #[serde(rename = "unsubscribeWave")]
    UnsubscribeWave,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum WsServerMessage {
    #[serde(rename = "hello")]
    Hello {
        version: String,
        capabilities: Vec<String>,
    },
    #[serde(rename = "pong")]
    Pong,
    #[serde(rename = "waveFrame")]
    WaveFrame {
        t_s: f64,
        probes_eta_m: Vec<f64>,
    },
    #[serde(rename = "calibrationProgress")]
    CalibrationProgress {
        stage: String,
        progress_pct: f64,
    },
    #[serde(rename = "error")]
    Error { message: String },
}

enum WsOutbound {
    Json(WsServerMessage),
    Pong(Vec<u8>),
    Close(Vec<u8>),
}

enum WsFrame {
    Text(String),
    Ping(Vec<u8>),
    Pong,
    Close(Vec<u8>),
    Ignored,
}

#[derive(Debug, Clone)]
struct WaveSubState {
    active: bool,
    interval_ms: u64,
    probes_xy: Vec<(f64, f64)>,
    override_wave: Option<ChampHoule>,
}

async fn write_frame(
    stream: &mut OwnedWriteHalf,
    opcode: u8,
    payload: &[u8],
) -> std::io::Result<()> {
    let mut header = Vec::with_capacity(10);
    header.push(0x80 | (opcode & 0x0F));
    let len = payload.len();
    if len < 126 {
        header.push(len as u8);
    } else if len <= u16::MAX as usize {
        header.push(126);
        header.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        header.push(127);
        header.extend_from_slice(&(len as u64).to_be_bytes());
    }
    stream.write_all(&header).await?;
    stream.write_all(payload).await?;
    stream.flush().await
}

struct RawWsFrame {
    fin: bool,
    opcode: u8,
    payload: Vec<u8>,
}

async fn read_raw_frame(stream: &mut OwnedReadHalf) -> std::io::Result<Option<RawWsFrame>> {
    let mut head = [0u8; 2];
    match stream.read_exact(&mut head).await {
        Ok(_) => {}
        Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => return Ok(None),
        Err(e) => return Err(e),
    }

    let fin = (head[0] & 0x80) != 0;
    let opcode = head[0] & 0x0F;
    let masked = (head[1] & 0x80) != 0;
    let len_code = head[1] & 0x7F;

    let payload_len: usize = match len_code {
        0..=125 => len_code as usize,
        126 => {
            let mut ext = [0u8; 2];
            stream.read_exact(&mut ext).await?;
            u16::from_be_bytes(ext) as usize
        }
        _ => {
            let mut ext = [0u8; 8];
            stream.read_exact(&mut ext).await?;
            let raw = u64::from_be_bytes(ext);
            if raw > MAX_WS_PAYLOAD as u64 {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    "WS payload trop grand",
                ));
            }
            raw as usize
        }
    };

    if payload_len > MAX_WS_PAYLOAD {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "WS payload trop grand",
        ));
    }

    let mask_key = if masked {
        let mut key = [0u8; 4];
        stream.read_exact(&mut key).await?;
        Some(key)
    } else {
        None
    };

    let mut payload = vec![0u8; payload_len];
    if payload_len > 0 {
        stream.read_exact(&mut payload).await?;
    }
    if let Some(key) = mask_key {
        for (i, byte) in payload.iter_mut().enumerate() {
            *byte ^= key[i % 4];
        }
    }

    Ok(Some(RawWsFrame {
        fin,
        opcode,
        payload,
    }))
}

/// Lit un message WebSocket complet en réassemblant les trames fragmentées (`opcode 0x0` / `!fin`),
/// tout en gérant les trames de contrôle interleaved selon RFC 6455 §5.4.
async fn read_frame(stream: &mut OwnedReadHalf) -> std::io::Result<Option<WsFrame>> {
    let mut frag_buf: Option<(u8, Vec<u8>)> = None;

    loop {
        let Some(raw) = read_raw_frame(stream).await? else {
            return Ok(None);
        };

        // Les trames de contrôle (>= 0x8) peuvent s'intercaler au milieu d'un message fragmenté.
        match raw.opcode {
            0x8 => return Ok(Some(WsFrame::Close(raw.payload))),
            0x9 => return Ok(Some(WsFrame::Ping(raw.payload))),
            0xA => {
                if frag_buf.is_none() {
                    return Ok(Some(WsFrame::Pong));
                }
                continue;
            }
            0x1 | 0x2 => {
                if raw.fin {
                    if raw.opcode == 0x1 {
                        let text = String::from_utf8(raw.payload).map_err(|_| {
                            std::io::Error::new(std::io::ErrorKind::InvalidData, "UTF-8 invalide")
                        })?;
                        return Ok(Some(WsFrame::Text(text)));
                    }
                    return Ok(Some(WsFrame::Ignored));
                }
                frag_buf = Some((raw.opcode, raw.payload));
            }
            0x0 => {
                let Some((orig_op, mut buf)) = frag_buf.take() else {
                    return Err(std::io::Error::new(
                        std::io::ErrorKind::InvalidData,
                        "Trame de continuation inattendue",
                    ));
                };
                if buf.len() + raw.payload.len() > MAX_WS_PAYLOAD {
                    return Err(std::io::Error::new(
                        std::io::ErrorKind::InvalidData,
                        "Message WebSocket fragmenté trop grand",
                    ));
                }
                buf.extend_from_slice(&raw.payload);
                if raw.fin {
                    if orig_op == 0x1 {
                        let text = String::from_utf8(buf).map_err(|_| {
                            std::io::Error::new(std::io::ErrorKind::InvalidData, "UTF-8 invalide")
                        })?;
                        return Ok(Some(WsFrame::Text(text)));
                    }
                    return Ok(Some(WsFrame::Ignored));
                }
                frag_buf = Some((orig_op, buf));
            }
            _ => {
                if frag_buf.is_none() {
                    return Ok(Some(WsFrame::Ignored));
                }
            }
        }
    }
}

/// Gère une session WebSocket sans état partagé externe.
pub async fn handle_ws_connection(stream: TcpStream) {
    handle_ws_connection_with_runtime(stream, None).await;
}

/// Gère une session WebSocket reliée à l'état actif du jumeau (`active_wave` + `calibrationProgress`).
pub async fn handle_ws_connection_with_runtime(
    stream: TcpStream,
    runtime: Option<Arc<EngineRuntime>>,
) {
    let runtime = runtime.unwrap_or_else(|| Arc::new(EngineRuntime::new()));
    let (mut rd, mut wr) = stream.into_split();
    let (tx, mut rx) = mpsc::channel::<WsOutbound>(64);

    let writer_task = tokio::spawn(async move {
        while let Some(item) = rx.recv().await {
            let res = match item {
                WsOutbound::Json(msg) => {
                    let text = serde_json::to_string(&msg).unwrap_or_else(|e| {
                        format!(r#"{{"type":"error","message":{:?}}}"#, e.to_string())
                    });
                    write_frame(&mut wr, 0x1, text.as_bytes()).await
                }
                WsOutbound::Pong(payload) => write_frame(&mut wr, 0xA, &payload).await,
                WsOutbound::Close(code) => {
                    let _ = write_frame(&mut wr, 0x8, &code).await;
                    break;
                }
            };
            if res.is_err() {
                break;
            }
        }
    });

    let hello = WsServerMessage::Hello {
        version: env!("CARGO_PKG_VERSION").to_string(),
        capabilities: vec![
            "catalog".to_string(),
            "froude".to_string(),
            "wave-spectrum".to_string(),
            "mansard-funke".to_string(),
            "calibrate".to_string(),
            "ingest".to_string(),
            "ws".to_string(),
            "study-v2".to_string(),
            "probes-check".to_string(),
            "separate-v2".to_string(),
            "datasets-copernicus".to_string(),
            "clash-analogues".to_string(),
        ],
    };
    if tx.send(WsOutbound::Json(hello)).await.is_err() {
        writer_task.abort();
        return;
    }

    let mut events_rx = runtime.ws_events.subscribe();
    let events_tx = tx.clone();
    let events_task = tokio::spawn(async move {
        while let Ok(msg) = events_rx.recv().await {
            if events_tx.send(WsOutbound::Json(msg)).await.is_err() {
                break;
            }
        }
    });

    let initial_sub = WaveSubState {
        active: false,
        interval_ms: 100,
        probes_xy: vec![(12.0, 0.0), (18.0, 0.0), (24.0, 0.0)],
        override_wave: None,
    };
    let (sub_tx, mut sub_rx) = watch::channel(initial_sub);

    let stream_tx = tx.clone();
    let stream_rt = Arc::clone(&runtime);
    let streamer_task = tokio::spawn(async move {
        let started = Instant::now();
        loop {
            let sub = sub_rx.borrow_and_update().clone();
            if !sub.active {
                if sub_rx.changed().await.is_err() {
                    break;
                }
                continue;
            }
            tokio::time::sleep(Duration::from_millis(sub.interval_ms)).await;
            let latest = sub_rx.borrow().clone();
            if !latest.active {
                continue;
            }

            let t_s = started.elapsed().as_secs_f64();
            let probes_eta_m = if let Some(ref c) = latest.override_wave {
                latest
                    .probes_xy
                    .iter()
                    .map(|&(x, y)| c.elevation(x, y, t_s))
                    .collect()
            } else if let Ok(guard) = stream_rt.active_wave.read() {
                latest
                    .probes_xy
                    .iter()
                    .map(|&(x, y)| guard.elevation(x, y, t_s))
                    .collect()
            } else {
                Vec::new()
            };

            if !probes_eta_m.is_empty()
                && stream_tx
                    .send(WsOutbound::Json(WsServerMessage::WaveFrame {
                        t_s,
                        probes_eta_m,
                    }))
                    .await
                    .is_err()
            {
                break;
            }
        }
    });

    loop {
        match read_frame(&mut rd).await {
            Ok(Some(WsFrame::Text(text))) => {
                match serde_json::from_str::<WsClientMessage>(&text) {
                    Ok(WsClientMessage::Ping) => {
                        if tx.send(WsOutbound::Json(WsServerMessage::Pong)).await.is_err() {
                            break;
                        }
                    }
                    Ok(WsClientMessage::SubscribeWave {
                        interval_ms,
                        probes_x_m,
                        probes_xy_m,
                        hm0_reel_m,
                        tp_reel_s,
                        gamma,
                        direction_deg,
                        beta_deg,
                        scale_denominator,
                        water_depth_modele_m,
                        basin_length_m,
                        basin_width_m,
                        parois,
                        kr,
                    }) => {
                        if let Some(b) = beta_deg
                            && (!b.is_finite() || b.abs() >= 90.0)
                        {
                            let _ = tx
                                .send(WsOutbound::Json(WsServerMessage::Error {
                                    message: format!("beta_deg WS hors domaine (-90° ; 90°) : {b}"),
                                }))
                                .await;
                            continue;
                        }
                        let next_interval = interval_ms.unwrap_or(100).clamp(50, 5000);
                        let mut cur = sub_tx.borrow().clone();
                        cur.active = true;
                        cur.interval_ms = next_interval;
                        if let Some(xys) = probes_xy_m {
                            let valid: Vec<(f64, f64)> = xys
                                .into_iter()
                                .filter(|[x, y]| x.is_finite() && y.is_finite())
                                .map(|[x, y]| (x, y))
                                .collect();
                            if !valid.is_empty() {
                                cur.probes_xy = valid;
                            }
                        } else if let Some(xs) = probes_x_m {
                            let valid: Vec<(f64, f64)> = xs
                                .into_iter()
                                .filter(|x| x.is_finite())
                                .map(|x| (x, 0.0))
                                .collect();
                            if !valid.is_empty() {
                                cur.probes_xy = valid;
                            }
                        }

                        if hm0_reel_m.is_some()
                            || tp_reel_s.is_some()
                            || gamma.is_some()
                            || direction_deg.is_some()
                            || beta_deg.is_some()
                            || scale_denominator.is_some()
                            || water_depth_modele_m.is_some()
                            || basin_length_m.is_some()
                            || basin_width_m.is_some()
                            || parois.is_some()
                            || kr.is_some()
                        {
                            let def = Bassin::default();
                            let bassin = Bassin {
                                longueur_m: basin_length_m.unwrap_or(def.longueur_m),
                                largeur_m: basin_width_m.unwrap_or(def.largeur_m),
                                profondeur_m: water_depth_modele_m.unwrap_or(def.profondeur_m),
                                echelle: scale_denominator.unwrap_or(def.echelle),
                                parois: parois.map(Parois::from).unwrap_or(def.parois),
                            };
                            let angle = beta_deg.or(direction_deg).unwrap_or(0.0);
                            match ChampHoule::construire_avec_options(
                                &bassin,
                                hm0_reel_m.unwrap_or(9.60),
                                tp_reel_s.unwrap_or(14.20),
                                gamma.unwrap_or(3.3),
                                angle,
                                lem_scene::houle::NB_COMPOSANTES,
                                kr.unwrap_or(0.95),
                            ) {
                                Ok(custom) => cur.override_wave = Some(custom),
                                Err(err) => {
                                    let _ = tx
                                        .send(WsOutbound::Json(WsServerMessage::Error {
                                            message: format!("Paramètres subscribeWave invalides : {err}"),
                                        }))
                                        .await;
                                    continue;
                                }
                            }
                        } else {
                            cur.override_wave = None;
                        }

                        let _ = sub_tx.send(cur);
                    }
                    Ok(WsClientMessage::UnsubscribeWave) => {
                        let mut cur = sub_tx.borrow().clone();
                        cur.active = false;
                        let _ = sub_tx.send(cur);
                    }
                    Err(err) => {
                        let msg = WsServerMessage::Error {
                            message: format!("Message WS invalide : {err}"),
                        };
                        if tx.send(WsOutbound::Json(msg)).await.is_err() {
                            break;
                        }
                    }
                }
            }
            Ok(Some(WsFrame::Ping(payload))) => {
                if tx.send(WsOutbound::Pong(payload)).await.is_err() {
                    break;
                }
            }
            Ok(Some(WsFrame::Close(payload))) => {
                let code = if payload.len() >= 2 {
                    payload[..2].to_vec()
                } else {
                    Vec::new()
                };
                let _ = tx.send(WsOutbound::Close(code)).await;
                break;
            }
            Ok(Some(WsFrame::Pong | WsFrame::Ignored)) => {}
            Ok(None) | Err(_) => break,
        }
    }

    drop(sub_tx);
    streamer_task.abort();
    events_task.abort();
    let _ = writer_task.await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha1_matches_rfc3174_abc_and_rfc6455_vector() {
        let digest = sha1_digest(b"abc");
        let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
        assert_eq!(hex, "a9993e364706816aba3e25717850c26c9cd0d89d");

        assert_eq!(
            compute_accept_key("dGhlIHNhbXBsZSBub25jZQ=="),
            "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
        );
    }
}
