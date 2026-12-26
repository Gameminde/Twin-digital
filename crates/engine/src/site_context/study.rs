//! Geographic archive, independent of the solver. No datum or fit is inferred.
use super::{Frame, Geodesic, Point, build};
use crate::terrain::{ReferenceTerrain, SourceTerrain};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashSet;

mod campaign;
mod works;
use works::{Model, Works};

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct GeographicStudy {
    titre: String,
    frame: Frame,
    edition: String,
    satellite: String,
    axe: Vec<Point>,
    terrain: Option<SourceTerrain>,
    declaration: bool,
    controle_xy: Option<Attachment>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    campagnes: Option<Attachment>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    projet: Option<Works>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Attachment {
    nom: String,
    texte: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WitnessFile {
    schema: u32,
    leve_sha256: String,
    origine_controles: String,
    tolerance_m: f64,
    temoins: Vec<Witness>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Witness {
    id: String,
    x_m: f64,
    z_m: f64,
    lat: f64,
    lon: f64,
}

#[derive(Serialize)]
pub(crate) struct Check {
    origine_controles: String,
    tolerance_m: f64,
    max_m: f64,
    rmse_m: f64,
    hors_tolerance: usize,
    ecarts: Vec<Value>,
}

fn label(s: &str) -> bool {
    !s.trim().is_empty() && s.len() <= 255 && !s.chars().any(char::is_control)
}

fn spans_plane(points: &[Point]) -> bool {
    let [x, z] = points[0];
    let [u, v] = points[1];
    points[2..]
        .iter()
        .any(|[a, b]| ((u - x) * (b - z) - (v - z) * (a - x)).abs() > 1e-6)
}

impl Attachment {
    fn compare(&self, frame: Frame, r: &ReferenceTerrain) -> Result<Check, String> {
        if !label(&self.nom) || self.nom.contains(['/', '\\']) || self.texte.len() > 256 * 1024 {
            return Err("Fiche XY : nom invalide ou fichier de plus de 256 Kio.".into());
        }
        let file: WitnessFile = serde_json::from_str(self.texte.trim_start_matches('\u{feff}'))
            .map_err(|e| format!("Fiche XY invalide : {e}"))?;
        if file.schema != 1 || file.leve_sha256 != r.sha256 {
            return Err("Fiche XY : vérifier la version et l’empreinte du levé.".into());
        }
        if !label(&file.origine_controles)
            || file.tolerance_m <= 0.
            || !(3..=256).contains(&file.temoins.len())
        {
            return Err("Fiche XY : origine, tolérance positive et 3 à 256 témoins requis.".into());
        }
        let geo = Geodesic::wgs84();
        let mut ids = HashSet::new();
        let mut source = Vec::new();
        let mut target = Vec::new();
        let mut ecarts = Vec::new();
        let mut sum = 0.;
        let mut max_m = 0_f64;
        let mut hors_tolerance = 0;
        for p in &file.temoins {
            let local = [p.x_m - r.centre_x_m, p.z_m - r.centre_z_m];
            if !label(&p.id)
                || !ids.insert(p.id.trim())
                || !frame.contains(local)
                || !(-90.0..=90.).contains(&p.lat)
                || !(-180.0..=180.).contains(&p.lon)
            {
                return Err("Témoin XY invalide, répété ou hors grille.".into());
            }
            let expected = frame.local(&geo, [p.lon, p.lat]);
            if source.contains(&local) || target.contains(&expected) {
                return Err("Témoins XY confondus.".into());
            }
            source.push(local);
            target.push(expected);
            let dx = local[0] - expected[0];
            let dz = local[1] - expected[1];
            let distance = dx.hypot(dz);
            max_m = max_m.max(distance);
            sum += distance * distance;
            hors_tolerance += usize::from(distance > file.tolerance_m);
            ecarts.push(json!({"id":p.id, "dx_m":dx, "dz_m":dz, "distance_m":distance}));
        }
        if !spans_plane(&source) || !spans_plane(&target) {
            return Err("Témoins XY alignés : contrôle du plan impossible.".into());
        }
        Ok(Check {
            origine_controles: file.origine_controles,
            tolerance_m: file.tolerance_m,
            max_m,
            rmse_m: (sum / ecarts.len() as f64).sqrt(),
            hors_tolerance,
            ecarts,
        })
    }
}

type Inspection = Result<
    (
        Option<ReferenceTerrain>,
        Option<Check>,
        Option<Value>,
        Vec<Model>,
    ),
    String,
>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rotated_grid_rejects_shift_alignment_and_wrong_source() {
        let frame = Frame {
            center: super::super::Center {
                lat: 36.82387,
                lon: 5.8898,
            },
            width: 252.,
            height: 252.,
            bearing: 35.,
        };
        let context = build(frame).unwrap();
        let source = SourceTerrain {
            nom: "port.csv".into(),
            texte: include_str!("../../tests/fixtures/port_pilote.csv").into(),
            controle: None,
        };
        let (r, _) = source.lire().unwrap();
        let geo = Geodesic::wgs84();
        let point = |id: &str, x: f64, z: f64| {
            let [lon, lat] = frame.geographic(&geo, [x, z]);
            json!({"id":id, "x_m":1126.+x, "z_m":2126.+z, "lon":lon, "lat":lat})
        };
        let mut file = json!({"schema":1, "leve_sha256":r.sha256, "origine_controles":"Test synthétique",
            "tolerance_m":0.02, "temoins":[point("A",0.,0.),point("B",80.,0.),point("C",0.,70.)]});
        let study = |f: &Value| GeographicStudy {
            titre: "Test".into(),
            frame,
            edition: context.edition.into(),
            satellite: context.satellite.into(),
            axe: vec![],
            terrain: Some(source.clone()),
            declaration: true,
            campagnes: None,
            projet: None,
            controle_xy: Some(Attachment {
                nom: "xy.json".into(),
                texte: f.to_string(),
            }),
        };
        let check = study(&file).validate().unwrap().1.unwrap();
        assert!(check.max_m < 1e-6);
        file["temoins"][2]["x_m"] = json!(1126.05);
        let check = study(&file).inspect().unwrap().1.unwrap();
        assert_eq!(check.hors_tolerance, 1);
        assert!((check.max_m - 0.05).abs() < 1e-6);
        assert!(study(&file).validate().is_err());
        file["temoins"][2] = point("C", 30., 0.);
        assert!(study(&file).inspect().is_err());
        file["temoins"][2] = point("C", 0., 70.);
        file["leve_sha256"] = json!("incorrect");
        assert!(study(&file).inspect().is_err());
    }
}

impl GeographicStudy {
    pub(crate) fn preview_works(&self) -> Result<Vec<Model>, String> {
        let (_, _, _, mut models) = self.validate()?;
        works::audit(self.frame, &mut models)?;
        Ok(models)
    }

    pub(crate) fn inspect(&self) -> Inspection {
        let context = build(self.frame)?;
        if context.edition != self.edition || context.satellite != self.satellite {
            return Err(
                "Édition du contexte ou de l’imagerie différente. Site non substitué.".into(),
            );
        }
        let inventory = self
            .campagnes
            .as_ref()
            .map(|file| file.inventory(self.frame))
            .transpose()?;
        if !label(&self.titre)
            || self.axe.len() > 4096
            || self.axe.iter().any(|&p| !self.frame.contains(p))
            || self.axe.windows(2).any(|pair| pair[0] == pair[1])
        {
            return Err(
                "Nom requis et axe limité à 4 096 sommets dans l’emprise, sans segment nul.".into(),
            );
        }
        let Some(source) = &self.terrain else {
            if self.declaration || self.controle_xy.is_some() {
                return Err("Levé requis pour confirmer le repère ou joindre des témoins.".into());
            }
            let models = match &self.projet {
                Some(project) => project.build(self.frame, None)?,
                None => Vec::new(),
            };
            return Ok((None, None, inventory, models));
        };
        let (reference, terrain) = source.lire()?;
        if (reference.largeur_m - self.frame.width).abs() > 1e-6
            || (reference.longueur_m - self.frame.height).abs() > 1e-6
        {
            return Err("Dimensions du levé différentes de l’emprise.".into());
        }
        let check = self
            .controle_xy
            .as_ref()
            .map(|file| file.compare(self.frame, &reference))
            .transpose()?;
        let models = match &self.projet {
            Some(project) if self.declaration => {
                project.build(self.frame, Some((&reference, &terrain)))?
            }
            Some(_) => return Err("Confirmer le repère du levé avant de construire.".into()),
            None => Vec::new(),
        };
        Ok((Some(reference), check, inventory, models))
    }

    pub(crate) fn validate(&self) -> Inspection {
        let result = self.inspect()?;
        if result
            .1
            .as_ref()
            .is_some_and(|check| check.hors_tolerance > 0)
        {
            return Err("Positionnement XY hors tolérance. Révision refusée.".into());
        }
        Ok(result)
    }

    pub(crate) fn summary(&self, terrain: &Option<ReferenceTerrain>) -> Value {
        json!({
            "titre": self.titre, "frame": self.frame, "sommets": self.axe.len(),
            "terrain": terrain, "declaration": self.declaration,
            "controle_xy": self.controle_xy.is_some(),
            "campagnes":self.campagnes.as_ref().map(|c| &c.nom),
            "ouvrages":self.projet.as_ref().map_or(0,|p|p.ouvrages.len()),
        })
    }
}
