//! Local, append-only spatial studies. A runtime session is never a revision.
use crate::routes::HttpReply;
use crate::routes_v3::{
    Domain2DSimulateRequestDto, current_spatial_result, handle_celeris_streaming_binary,
};
use crate::site_context::study::GeographicStudy;
use crate::terrain::ReferenceTerrain;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    time::SystemTime,
};
use uuid::Uuid;

const SCHEMA: u32 = 1;
const ENGINE: &str = concat!("lem-engine/", env!("CARGO_PKG_VERSION"), "/LEM3.1");

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RevisionRef {
    etude_id: Uuid,
    numero: u32,
    sha256: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Study {
    titre: String,
    site_id: String,
    variante: String,
    seuil_hm0_m: Option<f64>,
    domaine: Domain2DSimulateRequestDto,
    #[serde(default)]
    carapaces: Vec<String>,
    #[serde(default)]
    libelles_jauges: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Save<T> {
    parent: Option<RevisionRef>,
    etude: T,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Snapshot<T> {
    schema: u32,
    moteur: String,
    etude_id: Uuid,
    numero: u32,
    cree_ms: u64,
    parent: Option<RevisionRef>,
    unites: String,
    repere: String,
    terrain: Option<ReferenceTerrain>,
    etude: T,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Record<T> {
    revision: RevisionRef,
    dossier: Snapshot<T>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Report {
    revision: RevisionRef,
    celeris_session_id: String,
    celeris_frame: u64,
    temps_final_s: f64,
}

type Answer<T> = Result<T, HttpReply>;

pub(crate) fn local_origin(origin: Option<&str>) -> bool {
    let Some(origin) = origin else {
        return true;
    };
    if origin == "tauri://localhost" {
        return true;
    }
    let Some(host) = origin
        .strip_prefix("http://")
        .or_else(|| origin.strip_prefix("https://"))
    else {
        return false;
    };
    ["localhost", "127.0.0.1", "[::1]", "tauri.localhost"]
        .iter()
        .any(|prefix| {
            host.strip_prefix(prefix).is_some_and(|tail| {
                tail.is_empty()
                    || tail
                        .strip_prefix(':')
                        .is_some_and(|port| port.parse::<u16>().is_ok())
            })
        })
}

fn root() -> Answer<PathBuf> {
    let path = std::env::var_os("LEM_STUDIES_DIR")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("LOCALAPPDATA")
                .or_else(|| std::env::var_os("XDG_DATA_HOME"))
                .map(PathBuf::from)
                .or_else(|| {
                    std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share"))
                })
                .map(|p| p.join("LEMStudio/etudes"))
        });
    path.filter(|p| p.is_absolute())
        .ok_or_else(|| storage_error("Dossier utilisateur indisponible."))
}

fn storage_error(message: &str) -> HttpReply {
    HttpReply::json(
        500,
        "Internal Server Error",
        &json!({"error":"study_storage","message":message}),
    )
}

fn io_error(_: io::Error) -> HttpReply {
    storage_error("Accès aux études impossible. Vérifier les droits et l’espace disque.")
}

fn conflict() -> HttpReply {
    HttpReply::json(
        409,
        "Conflict",
        &json!({
            "error":"revision_conflict",
            "message":"Révision ou calcul périmé. Rouvrir la dernière révision ou créer une copie."
        }),
    )
}

fn parse<T: DeserializeOwned>(body: &[u8]) -> Answer<T> {
    serde_json::from_slice(body)
        .map_err(|e| HttpReply::bad_request(format!("Dossier invalide : {e}")))
}

fn fingerprint<T: Serialize>(data: &Snapshot<T>) -> Answer<RevisionRef> {
    let bytes = serde_json::to_vec(data).map_err(|_| storage_error("Dossier illisible."))?;
    Ok(RevisionRef {
        etude_id: data.etude_id,
        numero: data.numero,
        sha256: Sha256::digest(bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect(),
    })
}

fn validate(study: &Study) -> Answer<Option<ReferenceTerrain>> {
    for value in [&study.titre, &study.site_id, &study.variante] {
        if value.trim().is_empty() || value.len() > 256 || value.chars().any(char::is_control) {
            return Err(HttpReply::bad_request(
                "Titre, site et variante obligatoires (256 octets maximum).",
            ));
        }
    }
    let d = &study.domaine;
    if study.seuil_hm0_m.is_some_and(|v| v <= 0.0)
        || d.celeris_session_id.is_some()
        || d.celeris_step_only.is_some()
        || d.celeris_substeps.is_some()
        || !matches!(
            d.type_projet.as_str(),
            "port_maritime" | "littoral_plage" | "station_dessalement" | "barrage_hydraulique"
        )
        || !(64..=256).contains(&d.resolution_grille)
        || !(45..=220).contains(&d.nb_pas_temps)
        || !(40.0..=5000.0).contains(&d.largeur_domaine_x_m)
        || !(40.0..=5000.0).contains(&d.longueur_domaine_z_m)
        || !(0.0..=25.0).contains(&d.hm0_large_m)
        || !(1.5..=30.0).contains(&d.tp_s)
        || study.carapaces.len() != d.ouvrages.len()
        || study.libelles_jauges.len() != d.jauges.len()
        || study.carapaces.iter().any(|a| {
            !matches!(
                a.as_str(),
                "roche_voronoi" | "antifer" | "accropode" | "tetrapode"
            )
        })
    {
        return Err(HttpReply::bad_request(
            "Domaine, seuil, sondes ou paramètres numériques invalides.",
        ));
    }
    let mut ids = HashSet::new();
    for item in &d.ouvrages {
        lem_physics::solveur_2d::FamilleOuvrage2D::from_code(&item.famille)
            .map_err(HttpReply::bad_request)?;
        if item.id.trim().is_empty()
            || !ids.insert(&item.id)
            || item.longueur_m <= 0.
            || item.largeur_m <= 0.
        {
            return Err(HttpReply::bad_request("Ouvrage invalide ou dupliqué."));
        }
    }
    let mut gauges = HashSet::new();
    if d.jauges.iter().any(|j| {
        !gauges.insert(j.id)
            || j.x_m.abs() > d.largeur_domaine_x_m / 2.
            || j.z_m.abs() > d.longueur_domaine_z_m / 2.
    }) {
        return Err(HttpReply::bad_request("Sonde hors domaine ou dupliquée."));
    }
    if let Some(source) = &d.terrain {
        let (reference, _) = source.lire().map_err(HttpReply::bad_request)?;
        if (reference.largeur_m - d.largeur_domaine_x_m).abs() > 1e-8
            || (reference.longueur_m - d.longueur_domaine_z_m).abs() > 1e-8
            || d.navire.is_some()
            || d.type_projet == "barrage_hydraulique"
        {
            return Err(HttpReply::bad_request("Levé incompatible avec le domaine."));
        }
        return Ok(Some(reference));
    }
    Ok(None)
}

fn path(root: &Path, id: Uuid, n: u32) -> PathBuf {
    root.join(format!("{id}.{n}.json"))
}

fn read<T: DeserializeOwned + Serialize>(root: &Path, id: Uuid, n: u32) -> Answer<Record<T>> {
    let bytes = fs::read(path(root, id, n)).map_err(|e| match e.kind() {
        io::ErrorKind::NotFound => conflict(),
        _ => io_error(e),
    })?;
    let broken = || storage_error("Révision altérée ou format incompatible. Original conservé.");
    let record: Record<T> = serde_json::from_slice(&bytes).map_err(|_| broken())?;
    if record.dossier.schema != SCHEMA
        || record.revision.etude_id != id
        || record.revision.numero != n
        || record.revision != fingerprint(&record.dossier)?
    {
        return Err(broken());
    }
    Ok(record)
}

fn load<T: DeserializeOwned + Serialize>(
    root: &Path,
    key: &RevisionRef,
    current: bool,
) -> Answer<Record<T>> {
    let record = read(root, key.etude_id, key.numero)?;
    if &record.revision != key
        || (current
            && path(root, key.etude_id, key.numero.saturating_add(1))
                .try_exists()
                .map_err(io_error)?)
    {
        return Err(conflict());
    }
    Ok(record)
}

fn save(root: &Path, req: Save<Study>) -> Answer<HttpReply> {
    let terrain = validate(&req.etude)?;
    persist(
        root,
        req,
        terrain,
        "XZ horizontal local centré, +Z vers le rivage, cote ZH positive vers le haut",
    )
}

fn persist<T: DeserializeOwned + Serialize>(
    root: &Path,
    req: Save<T>,
    terrain: Option<ReferenceTerrain>,
    repere: &str,
) -> Answer<HttpReply> {
    let (etude_id, numero) = match &req.parent {
        Some(parent) => {
            load::<T>(root, parent, true)?;
            (
                parent.etude_id,
                parent.numero.checked_add(1).ok_or_else(conflict)?,
            )
        }
        None => (Uuid::new_v4(), 1),
    };
    let dossier = Snapshot {
        schema: SCHEMA,
        moteur: ENGINE.into(),
        etude_id,
        numero,
        cree_ms: SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .map_err(|_| storage_error("Horloge du poste invalide."))?
            .as_millis() as u64,
        parent: req.parent,
        unites: "SI, angles en degrés, échelle 1:1".into(),
        repere: repere.into(),
        terrain,
        etude: req.etude,
    };
    let record = Record {
        revision: fingerprint(&dossier)?,
        dossier,
    };
    fs::create_dir_all(root).map_err(io_error)?;
    // Each successor has a single destination, including across two engine processes.
    let mut tmp = tempfile::NamedTempFile::new_in(root).map_err(io_error)?;
    let data = serde_json::to_vec(&record).map_err(|_| storage_error("Écriture impossible."))?;
    tmp.write_all(&data).map_err(io_error)?;
    tmp.as_file().sync_all().map_err(io_error)?;
    tmp.persist_noclobber(path(root, etude_id, numero))
        .map_err(|e| match e.error.kind() {
            io::ErrorKind::AlreadyExists => conflict(),
            _ => io_error(e.error),
        })?;
    Ok(HttpReply::json(201, "Created", &record.revision))
}

fn list<T: DeserializeOwned + Serialize>(
    root: &Path,
    summarize: fn(&Snapshot<T>) -> serde_json::Value,
) -> Answer<HttpReply> {
    let mut rows = Vec::new();
    let mut unreadable = 0;
    if root.try_exists().map_err(io_error)? {
        for entry in fs::read_dir(root).map_err(io_error)? {
            let name = entry.map_err(io_error)?.file_name();
            let Some((id, n)) = name
                .to_str()
                .and_then(|s| s.strip_suffix(".json"))
                .and_then(|s| s.split_once('.'))
            else {
                continue;
            };
            let (Ok(id), Ok(n)) = (Uuid::parse_str(id), n.parse::<u32>()) else {
                continue;
            };
            let Ok(record) = read::<T>(root, id, n) else {
                unreadable += 1;
                continue;
            };
            let mut row = summarize(&record.dossier);
            row["revision"] = json!(record.revision);
            row["cree_ms"] = json!(record.dossier.cree_ms);
            rows.push(row);
        }
    }
    rows.sort_by_cached_key(|r| {
        std::cmp::Reverse((r["cree_ms"].as_u64(), r["revision"]["numero"].as_u64()))
    });
    Ok(HttpReply::json(
        200,
        "OK",
        &json!({"revisions":rows, "illisibles":unreadable}),
    ))
}

fn route(root: &Path, method: &str, url: &str, body: &[u8]) -> Answer<HttpReply> {
    if let Some(action) = url.strip_prefix("/api/spatial-studies/sites/") {
        return site_route(&root.join("sites"), method, action, body);
    }
    match (method, url) {
        ("GET", "/api/spatial-studies/list") => list::<Study>(root, |d| {
            json!({
                "titre":d.etude.titre, "site_id":d.etude.site_id,
                "variante":d.etude.variante, "seuil_hm0_m":d.etude.seuil_hm0_m,
                "hm0_large_m":d.etude.domaine.hm0_large_m,
            })
        }),
        ("POST", "/api/spatial-studies/save") => save(root, parse(body)?),
        ("POST", "/api/spatial-studies/open") => {
            let record = load::<Study>(root, &parse(body)?, false)?;
            Ok(HttpReply::json(200, "OK", &record))
        }
        ("POST", "/api/spatial-studies/replay") => {
            let record = load::<Study>(root, &parse(body)?, false)?;
            if record.dossier.moteur != ENGINE {
                return Err(HttpReply::bad_request(
                    "Version du moteur différente. Créer une nouvelle révision.",
                ));
            }
            Ok(handle_celeris_streaming_binary(
                record.dossier.etude.domaine,
                Some(record.revision),
            ))
        }
        ("POST", "/api/spatial-studies/export") => {
            let req: Report = parse(body)?;
            load::<Study>(root, &req.revision, true)?;
            if !current_spatial_result(
                &req.revision,
                &req.celeris_session_id,
                req.celeris_frame,
                req.temps_final_s,
            ) {
                return Err(conflict());
            }
            Ok(HttpReply::json(
                403,
                "Forbidden",
                &json!({
                    "error":"r04_blocked","bloque_par_r04":true,"est_presentable":false,
                    "message":"Rapport spatial suspendu : qualification du domaine non acquise."
                }),
            ))
        }
        (
            _,
            "/api/spatial-studies/list"
            | "/api/spatial-studies/save"
            | "/api/spatial-studies/open"
            | "/api/spatial-studies/replay"
            | "/api/spatial-studies/export",
        ) => Err(HttpReply::method_not_allowed(method, url)),
        _ => Err(HttpReply::not_found(url)),
    }
}

fn site_route(root: &Path, method: &str, action: &str, body: &[u8]) -> Answer<HttpReply> {
    match (method, action) {
        ("GET", "list") => list::<GeographicStudy>(root, |d| d.etude.summary(&d.terrain)),
        ("POST", "campaigns" | "check") => {
            let study: GeographicStudy = parse(body)?;
            let (_, check, inventory, _) = study.inspect().map_err(HttpReply::bad_request)?;
            if action == "campaigns" {
                return Ok(HttpReply::json(200, "OK", &inventory));
            }
            Ok(HttpReply::json(200, "OK", &check))
        }
        ("POST", "works") => {
            let study: GeographicStudy = parse(body)?;
            let (_, _, _, models) = study.validate().map_err(HttpReply::bad_request)?;
            Ok(HttpReply::json(200, "OK", &models))
        }
        ("POST", "save") => {
            let req: Save<GeographicStudy> = parse(body)?;
            let (terrain, _, _, _) = req.etude.validate().map_err(HttpReply::bad_request)?;
            persist(
                root,
                req,
                terrain,
                "WGS84, azimut du haut depuis le nord vrai, X droite, Z bas du plan, cote ZH positive vers le haut",
            )
        }
        ("POST", "open") => {
            let record = load::<GeographicStudy>(root, &parse(body)?, false)?;
            let (terrain, check, inventory, _) = record
                .dossier
                .etude
                .validate()
                .map_err(HttpReply::bad_request)?;
            if json!(terrain) != json!(record.dossier.terrain) {
                return Err(storage_error(
                    "Références du levé différentes à la relecture.",
                ));
            }
            Ok(HttpReply::json(
                200,
                "OK",
                &json!({
                    "revision": record.revision, "dossier": record.dossier, "planimetrie": check,
                    "inventaire": inventory,
                }),
            ))
        }
        (_, "list" | "check" | "save" | "open" | "campaigns" | "works") => {
            Err(HttpReply::method_not_allowed(method, action))
        }
        _ => Err(HttpReply::not_found(action)),
    }
}

pub(crate) fn dispatch(method: &str, url: &str, body: &[u8]) -> HttpReply {
    root()
        .and_then(|root| route(&root, method, url, body))
        .unwrap_or_else(|reply| reply)
}

#[cfg(test)]
mod tests;
