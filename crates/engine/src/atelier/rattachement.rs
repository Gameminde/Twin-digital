//! Projection azimutale équidistante ellipsoïdale WGS84 au centre de grille.
//! https://proj.org/en/stable/operations/projections/aeqd.html
//! L'axe +Z du fichier est horizontal. Son azimut est horaire depuis le nord
//! géodésique au centre. La cote ZH ne participe jamais au problème géodésique.
use super::Vue;
use crate::terrain::ReferenceTerrain;
use chrono::NaiveDate;
use geographiclib_rs::{DirectGeodesic, Geodesic, InverseGeodesic};
use lem_physics::terrain::Terrain;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Fiche {
    schema: String,
    leve_sha256: String,
    campagne: String,
    date_leve: NaiveDate,
    source: String,
    crs: String,
    centre_lat_deg: f64,
    centre_lon_deg: f64,
    azimut_z_deg: f64,
    reference_zh: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    controle: Option<Controle>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Controle {
    origine: String,
    tolerance_xy_m: f64,
    tolerance_zh_m: f64,
    temoins: Vec<Temoin>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Temoin {
    id: String,
    x_m: f64,
    z_m: f64,
    lat_deg: f64,
    lon_deg: f64,
    cote_zh_m: f64,
}

#[derive(Serialize)]
pub(super) struct Rapport {
    etat: &'static str,
    ecarts: Vec<Ecart>,
}

#[derive(Serialize)]
struct Ecart {
    id: String,
    distance_m: f64,
    delta_zh_m: f64,
    conforme: bool,
}

fn libelle(s: &str) -> bool {
    !s.trim().is_empty() && s.len() <= 255 && !s.chars().any(char::is_control)
}

fn coordonnees(lat: f64, lon: f64) -> bool {
    lat.abs() < 90. && lon.abs() <= 180.
}

impl Fiche {
    fn lon_lat(&self, geo: &Geodesic, x: f64, z: f64) -> [f64; 2] {
        let (lat, lon): (f64, f64) = geo.direct(
            self.centre_lat_deg,
            self.centre_lon_deg,
            self.azimut_z_deg + x.atan2(z).to_degrees(),
            x.hypot(z),
        );
        [lon, lat]
    }

    pub(super) fn controler(
        &self,
        r: &ReferenceTerrain,
        grille: &Terrain,
    ) -> Result<Rapport, String> {
        if self.schema != "lem.rattachement.1" || self.leve_sha256 != r.sha256 {
            return Err("Fiche incompatible : vérifier la version et l'empreinte du CSV.".into());
        }
        if self.crs != "EPSG:4326"
            || !coordonnees(self.centre_lat_deg, self.centre_lon_deg)
            || !(0.0..360.).contains(&self.azimut_z_deg)
        {
            return Err("Centre WGS84 invalide ou azimut +Z hors de [0, 360[ degrés.".into());
        }
        if ![&self.campagne, &self.source, &self.reference_zh]
            .iter()
            .all(|s| libelle(s))
        {
            return Err(
                "Campagne, source et référence du zéro hydrographique obligatoires.".into(),
            );
        }
        let Some(c) = &self.controle else {
            return Ok(Rapport {
                etat: "declare",
                ecarts: Vec::new(),
            });
        };
        if !libelle(&c.origine)
            || c.tolerance_xy_m <= 0.
            || c.tolerance_zh_m <= 0.
            || !(3..=256).contains(&c.temoins.len())
        {
            return Err(
                "Contrôle : origine, tolérances positives et 3 à 256 témoins requis.".into(),
            );
        }
        let geo = Geodesic::wgs84();
        let mut ids = HashSet::new();
        let mut ecarts = Vec::new();
        let a = &c.temoins[0];
        let b = &c.temoins[1];
        let mut non_alignes = false;
        for (i, t) in c.temoins.iter().enumerate() {
            if !libelle(&t.id)
                || !ids.insert(t.id.trim())
                || !coordonnees(t.lat_deg, t.lon_deg)
                || !(-200.0..=200.0).contains(&t.cote_zh_m)
                || c.temoins[..i].iter().any(|u| {
                    (u.x_m == t.x_m && u.z_m == t.z_m)
                        || (u.lat_deg == t.lat_deg && u.lon_deg == t.lon_deg)
                })
            {
                return Err("Témoin invalide ou doublon de nom ou de position.".into());
            }
            let x = t.x_m - r.centre_x_m;
            let z = t.z_m - r.centre_z_m;
            let hauteur = grille
                .cote(x, z)
                .ok_or_else(|| format!("Témoin {} hors du levé.", t.id))?;
            let aire2 = (b.x_m - a.x_m) * (t.z_m - a.z_m) - (b.z_m - a.z_m) * (t.x_m - a.x_m);
            non_alignes |= aire2.abs() > 1e-10 * r.largeur_m * r.longueur_m;
            let [lon, lat] = self.lon_lat(&geo, x, z);
            let distance_m: f64 = geo.inverse(lat, lon, t.lat_deg, t.lon_deg);
            let delta_zh_m = hauteur - t.cote_zh_m;
            if !distance_m.is_finite() || !delta_zh_m.is_finite() {
                return Err("Résidu non fini au contrôle du repère.".into());
            }
            ecarts.push(Ecart {
                id: t.id.clone(),
                distance_m,
                delta_zh_m,
                conforme: distance_m <= c.tolerance_xy_m && delta_zh_m.abs() <= c.tolerance_zh_m,
            });
        }
        if !non_alignes {
            return Err("Il faut trois témoins non alignés.".into());
        }
        let etat = if ecarts.iter().all(|e| e.conforme) {
            "conforme"
        } else {
            "hors_tolerance"
        };
        Ok(Rapport { etat, ecarts })
    }
}

/// Carte d'échange 2D : l'altitude hydrographique est un attribut, jamais
/// une troisième coordonnée GeoJSON (elle serait interprétée comme ellipsoïdale).
pub(super) fn geojson(v: &Vue) -> Result<Value, &'static str> {
    let p = &v.projet;
    let f = p.site.rattachement.as_ref().ok_or("Aucun rattachement.")?;
    if !matches!(&v.rattachement,Some(r) if r.etat=="conforme") {
        return Err("Export géographique réservé aux contrôles dans les tolérances.".into());
    }
    let geo = Geodesic::wgs84();
    let r = &v.reference;
    let pt = |i: usize| {
        let x = (i % r.nx) as f64 / (r.nx - 1) as f64 - 0.5;
        let z = (i / r.nx) as f64 / (r.nz - 1) as f64 - 0.5;
        f.lon_lat(&geo, x * r.largeur_m, z * r.longueur_m)
    };
    let n = r.nx * r.nz;
    let bord: Vec<_> = (0..r.nx)
        .chain((1..r.nz).map(|j| (j + 1) * r.nx - 1))
        .chain((n - r.nx..n - 1).rev())
        .chain((0..r.nz - 1).rev().map(|j| j * r.nx))
        .map(pt)
        .collect();
    if bord.windows(2).any(|w| (w[0][0] - w[1][0]).abs() > 180.) {
        return Err("Emprise traversant l'antiméridien : export non pris en charge.");
    }
    let proprietes = |id: &str| {
        json!({
            "id":id, "campagne":f.campagne, "date_leve":f.date_leve, "source":f.source,
            "reference_zh":f.reference_zh, "synthetique":p.site.synthetique,
            "empreinte_site":p.empreinte_site
        })
    };
    let mut features = vec![json!({
        "type":"Feature", "properties":proprietes("emprise"),
        "geometry":{"type":"Polygon","coordinates":[bord]}
    })];
    for s in &p.sondes {
        let mut props = proprietes(&format!("S{:02}", s.id));
        props["cote_zh_m"] = json!(v.cotes[s.noeud]);
        features.push(json!({"type":"Feature","properties":props,
            "geometry":{"type":"Point","coordinates":pt(s.noeud)}}));
    }
    Ok(json!({"type":"FeatureCollection","features":features}))
}
