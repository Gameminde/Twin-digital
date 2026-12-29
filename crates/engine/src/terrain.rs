//! Entrée unique du terrain, pour la prévisualisation et le calcul.
//! Format numérique volontairement restreint ; pas d'inférence de CRS ni de conversion de datum.

use crate::routes::HttpReply;
use lem_physics::terrain::Terrain;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

mod controle;
use controle::{Bilan, Ecart, FichierControle};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SourceTerrain {
    pub nom: String,
    pub texte: String,
    // Omit absent extensions so the original revision fingerprints remain valid.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub controle: Option<FichierControle>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReferenceTerrain {
    pub nom: String,
    pub sha256: String,
    pub nx: usize,
    pub nz: usize,
    pub centre_x_m: f64,
    pub centre_z_m: f64,
    pub largeur_m: f64,
    pub longueur_m: f64,
    pub min_zh_m: f64,
    pub max_zh_m: f64,
    pub profondeur_large_zh_m: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub controle: Option<Bilan>,
}

#[derive(Serialize)]
struct Apercu<'a> {
    reference: ReferenceTerrain,
    cotes_zh_m: &'a [f64],
    #[serde(skip_serializing_if = "Vec::is_empty")]
    ecarts: Vec<Ecart>,
}

fn axe(mut valeurs: Vec<f64>, nom: &str) -> Result<Vec<f64>, String> {
    valeurs.sort_unstable_by(f64::total_cmp);
    valeurs.dedup();
    if !(2..=256).contains(&valeurs.len()) {
        return Err(format!("Axe {nom} : 2 à 256 coordonnées distinctes requises."));
    }
    let pas = (valeurs[valeurs.len() - 1] - valeurs[0]) / (valeurs.len() - 1) as f64;
    for (i, v) in valeurs.iter().enumerate() {
        if (v - (valeurs[0] + i as f64 * pas)).abs() > 1e-6 {
            return Err(format!("Axe {nom} irrégulier. Fournir une grille régulière sans trous."));
        }
    }
    Ok(valeurs)
}

impl SourceTerrain {
    pub fn lire(&self) -> Result<(ReferenceTerrain, Terrain), String> {
        let (reference, terrain) = self.lire_leve()?;
        terrain.profondeur_large(0.)?;
        Ok((reference, terrain))
    }

    /// Le bord -Z au large est une hypothèse du solveur et non du levé.
    pub(crate) fn lire_leve(&self) -> Result<(ReferenceTerrain, Terrain), String> {
        let (reference, terrain, _) = self.examiner()?;
        if let Some(bilan) = &reference.controle
            && bilan.hors_tolerance != 0
        {
            return Err(format!("Contrôle du levé : {} cote(s) hors tolérance. Calcul suspendu.", bilan.hors_tolerance));
        }
        Ok((reference, terrain))
    }

    fn examiner(&self) -> Result<(ReferenceTerrain, Terrain, Vec<Ecart>), String> {
        if self.nom.trim().is_empty() || self.nom.len() > 255 || self.nom.contains(['/', '\\']) || self.nom.chars().any(char::is_control) {
            return Err("Nom de fichier invalide.".into());
        }
        if self.texte.len() > 4 * 1024 * 1024 {
            return Err("La grille dépasse 4 Mio.".into());
        }
        let mut lignes = self.texte.trim_start_matches('\u{feff}').lines();
        let sep = match lignes.next().unwrap_or("").trim() {
            "x_m;z_m;cote_zh_m" => ';',
            "x_m,z_m,cote_zh_m" => ',',
            _ => return Err("En-tête attendu : x_m;z_m;cote_zh_m (mètres, cotes positives vers le haut).".into()),
        };
        let mut points = Vec::new();
        for (i, ligne) in lignes.enumerate() {
            if ligne.trim().is_empty() {
                continue;
            }
            if points.len() >= 256 * 256 {
                return Err("Maximum : 65 536 points.".into());
            }
            let erreur = || format!("Ligne {} : trois nombres finis attendus, sans valeur manquante.", i + 2);
            let mut champs = ligne.split(sep);
            let mut lire = || {
                let brut = champs.next()?.trim();
                let valeur = if sep == ';' && brut.contains(',') {
                    brut.replace(',', ".").parse::<f64>().ok()?
                } else {
                    brut.parse::<f64>().ok()?
                };
                valeur.is_finite().then_some(if valeur == 0. { 0. } else { valeur })
            };
            let x = lire().ok_or_else(erreur)?;
            let z = lire().ok_or_else(erreur)?;
            let cote = lire().ok_or_else(erreur)?;
            if champs.next().is_some() || x.abs() > 1e8 || z.abs() > 1e8 {
                return Err(erreur());
            }
            points.push((x, z, cote));
        }
        let xs = axe(points.iter().map(|p| p.0).collect(), "X")?;
        let zs = axe(points.iter().map(|p| p.1).collect(), "Z")?;
        let (nx, nz) = (xs.len(), zs.len());
        let mut cotes = vec![f64::NAN; nx * nz];
        for (x, z, cote) in points {
            let ix = xs.binary_search_by(|v| v.total_cmp(&x)).expect("X répertorié");
            let iz = zs.binary_search_by(|v| v.total_cmp(&z)).expect("Z répertorié");
            let c = &mut cotes[iz * nx + ix];
            if c.is_finite() {
                return Err(format!("Doublon au point X = {x}, Z = {z}."));
            }
            *c = cote;
        }
        if let Some(i) = cotes.iter().position(|c| c.is_nan()) {
            return Err(format!("Grille incomplète : point absent X = {}, Z = {}.", xs[i % nx], zs[i / nx]));
        }
        let largeur_m = xs[nx - 1] - xs[0];
        let longueur_m = zs[nz - 1] - zs[0];
        let t = Terrain::grille(nx, nz, largeur_m, longueur_m, cotes)?;
        let mut reference = ReferenceTerrain {
            nom: self.nom.clone(),
            sha256: Sha256::digest(self.texte.as_bytes()).iter().map(|b| format!("{b:02x}")).collect(),
            nx, nz, largeur_m, longueur_m,
            centre_x_m: xs[0] + largeur_m * 0.5,
            centre_z_m: zs[0] + longueur_m * 0.5,
            min_zh_m: t.cotes().iter().copied().fold(f64::INFINITY, f64::min),
            max_zh_m: t.cotes().iter().copied().fold(f64::NEG_INFINITY, f64::max),
            profondeur_large_zh_m: t.profondeur_large(0.).ok(),
            controle: None,
        };
        let mut ecarts = Vec::new();
        if let Some(fichier) = &self.controle {
            let (bilan, lignes) = fichier.comparer(&reference, &t)?;
            reference.controle = Some(bilan);
            ecarts = lignes;
        }
        Ok((reference, t, ecarts))
    }
}

pub fn inspecter(body: &[u8]) -> HttpReply {
    let source = match serde_json::from_slice::<SourceTerrain>(body) {
        Ok(source) => source,
        Err(e) => return HttpReply::bad_request(format!("Fichier de terrain invalide : {e}")),
    };
    match source.examiner() {
        Ok((reference, terrain, ecarts)) => match terrain.profondeur_large(0.) {
            Ok(_) => HttpReply::json(200, "OK", &Apercu { reference, cotes_zh_m: terrain.cotes(), ecarts }),
            Err(e) => HttpReply::bad_request(e),
        },
        Err(e) => HttpReply::bad_request(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lire(lignes: &str) -> Result<(ReferenceTerrain, Terrain), String> {
        SourceTerrain { nom: "plan.csv".into(), texte: format!("\u{feff}x_m;z_m;cote_zh_m\r\n{lignes}"), controle: None }.lire()
    }

    #[test]
    fn terrain_trie_recentre_et_conserve_les_cotes() {
        let (r, t) = lire("120;90;2,5\n20;10;-6\n120;10;-8\n20;90;0").unwrap();
        assert_eq!((r.centre_x_m, r.centre_z_m), (70., 50.));
        assert_eq!((r.largeur_m, r.longueur_m), (100., 80.));
        assert_eq!(t.cotes(), &[-6., -8., 0., 2.5]);
        assert_eq!(r.profondeur_large_zh_m, Some(7.));
    }

    #[test]
    fn leve_sec_reste_interdit_aux_clients_hydrauliques() {
        let s = SourceTerrain {
            nom: "sec.csv".into(),
            texte: "x_m;z_m;cote_zh_m\n0;0;6\n100;0;6\n0;80;0\n100;80;0".into(),
            controle: None,
        };
        assert!(s.lire_leve().unwrap().0.profondeur_large_zh_m.is_none());
        assert!(s.lire().is_err());
        assert_eq!(inspecter(&serde_json::to_vec(&s).unwrap()).status, 400);
    }

    #[test]
    fn terrain_refuse_les_donnees_ambigues() {
        for faux in [
            "0;0;-6\n100;0;-6\n0;80;0",
            "0;0;-6\n100;0;-6\n0;80;0\n100;80;0\n-0;0;-6",
            "0;0;NaN\n100;0;-6\n0;80;0\n100;80;0",
            "0;0;6\n100;0;6\n0;80;0\n100;80;0",
            "0;0;-6\n100;0;-6\n0;80;0\n100;80;-9999",
            "0;0;-6\n100;0;-6\n0;80;0\n100;80;0\n10;0;-6\n10;80;0",
        ] {
            assert!(lire(faux).is_err(), "{faux}");
        }
    }
}
