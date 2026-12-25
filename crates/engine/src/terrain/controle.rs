//! Contrôle externe du levé initial, avant interpolation sur le maillage de calcul.
use super::ReferenceTerrain;
use chrono::NaiveDate;
use lem_physics::terrain::Terrain;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FichierControle {
    nom: String,
    texte: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Fiche {
    schema: u32,
    leve_sha256: String,
    source: String,
    date_leve: NaiveDate,
    repere_horizontal: String,
    rattachement_zh: String,
    origine_controles: String,
    emprise: Emprise,
    tolerance_m: f64,
    profil: Vec<Point>,
    temoins: Vec<Point>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Emprise {
    x_min_m: f64,
    x_max_m: f64,
    z_min_m: f64,
    z_max_m: f64,
    nx: usize,
    nz: usize,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Point {
    id: String,
    x_m: f64,
    z_m: f64,
    cote_zh_m: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Bilan {
    nom: String,
    sha256: String,
    source: String,
    date_leve: NaiveDate,
    repere_horizontal: String,
    rattachement_zh: String,
    origine_controles: String,
    tolerance_m: f64,
    nb_profil: usize,
    nb_temoins: usize,
    pub(super) hors_tolerance: usize,
    biais_m: f64,
    rmse_m: f64,
    max_abs_m: f64,
    id_max: String,
}

#[derive(Serialize)]
pub(super) struct Ecart {
    id: String,
    x_m: f64,
    z_m: f64,
    cote_zh_m: f64,
    grille_zh_m: f64,
    ecart_m: f64,
    hors_tolerance: bool,
}

fn libelle(s: &str) -> bool {
    !s.trim().is_empty() && s.len() <= 255 && !s.chars().any(char::is_control)
}

impl FichierControle {
    pub(super) fn comparer(
        &self,
        r: &ReferenceTerrain,
        terrain: &Terrain,
    ) -> Result<(Bilan, Vec<Ecart>), String> {
        if !libelle(&self.nom) || self.nom.contains(['/', '\\']) || self.texte.len() > 256 * 1024 {
            return Err("Fiche de contrôle : nom invalide ou fichier de plus de 256 Kio.".into());
        }
        let fiche: Fiche = serde_json::from_str(self.texte.trim_start_matches('\u{feff}'))
            .map_err(|e| format!("Fiche de contrôle invalide : {e}"))?;
        if fiche.schema != 1 || fiche.leve_sha256 != r.sha256 {
            return Err(
                "Fiche incompatible : vérifier la version et l’empreinte SHA-256 du levé.".into(),
            );
        }
        if [
            &fiche.source,
            &fiche.repere_horizontal,
            &fiche.rattachement_zh,
            &fiche.origine_controles,
        ]
        .iter()
        .any(|s| !libelle(s))
        {
            return Err("Renseigner la source, le repère horizontal, le rattachement ZH et l’origine des contrôles.".into());
        }
        let e = &fiche.emprise;
        if e.nx != r.nx
            || e.nz != r.nz
            || (e.x_min_m - (r.centre_x_m - r.largeur_m / 2.)).abs() > 1e-6
            || (e.x_max_m - (r.centre_x_m + r.largeur_m / 2.)).abs() > 1e-6
            || (e.z_min_m - (r.centre_z_m - r.longueur_m / 2.)).abs() > 1e-6
            || (e.z_max_m - (r.centre_z_m + r.longueur_m / 2.)).abs() > 1e-6
        {
            return Err("Emprise ou nombre de nœuds différent de la fiche de contrôle.".into());
        }
        if fiche.tolerance_m <= 0. {
            return Err("Fixer une tolérance verticale strictement positive, en mètres.".into());
        }
        let nb_profil = fiche.profil.len();
        let nb_temoins = fiche.temoins.len();
        if nb_profil < 3 || nb_temoins == 0 || nb_profil + nb_temoins > 1024 {
            return Err(
                "Fournir au moins 3 points de coupe et 1 témoin hors coupe (1 024 points maximum)."
                    .into(),
            );
        }
        let x = fiche.profil[0].x_m;
        if fiche.profil.iter().any(|p| p.x_m != x)
            || fiche.profil.windows(2).any(|w| w[1].z_m <= w[0].z_m)
            || fiche.temoins.iter().any(|p| p.x_m == x)
        {
            return Err(
                "Coupe : X constant et Z strictement croissant. Placer les témoins hors coupe."
                    .into(),
            );
        }

        let mut ids = HashSet::new();
        let mut positions = HashSet::new();
        let mut ecarts = Vec::with_capacity(nb_profil + nb_temoins);
        for p in fiche.profil.iter().chain(&fiche.temoins) {
            let cle = |v: f64| if v == 0. { 0 } else { v.to_bits() };
            if !libelle(&p.id)
                || !ids.insert(p.id.trim())
                || !positions.insert((cle(p.x_m), cle(p.z_m)))
                || !(-200.0..=200.0).contains(&p.cote_zh_m)
            {
                return Err(
                    "Contrôle : identifiant ou position en double, nom vide ou cote hors limites."
                        .into(),
                );
            }
            let grille = terrain
                .cote(p.x_m - r.centre_x_m, p.z_m - r.centre_z_m)
                .ok_or_else(|| {
                    format!(
                        "Contrôle {} hors du levé. Utiliser les coordonnées du CSV.",
                        p.id
                    )
                })?;
            let ecart = grille - p.cote_zh_m;
            // Only compensate for floating point round-off at the inclusive limit.
            let arrondi = 16. * f64::EPSILON * grille.abs().max(p.cote_zh_m.abs()).max(1.);
            ecarts.push(Ecart {
                id: p.id.clone(),
                x_m: p.x_m,
                z_m: p.z_m,
                cote_zh_m: p.cote_zh_m,
                grille_zh_m: grille,
                ecart_m: ecart,
                hors_tolerance: ecart.abs() > fiche.tolerance_m + arrondi,
            });
        }
        let n = ecarts.len() as f64;
        let pire = ecarts
            .iter()
            .max_by(|a, b| a.ecart_m.abs().total_cmp(&b.ecart_m.abs()))
            .expect("coupe non vide");
        Ok((
            Bilan {
                nom: self.nom.clone(),
                sha256: Sha256::digest(self.texte.as_bytes())
                    .iter()
                    .map(|b| format!("{b:02x}"))
                    .collect(),
                source: fiche.source,
                date_leve: fiche.date_leve,
                repere_horizontal: fiche.repere_horizontal,
                rattachement_zh: fiche.rattachement_zh,
                origine_controles: fiche.origine_controles,
                tolerance_m: fiche.tolerance_m,
                nb_profil,
                nb_temoins,
                hors_tolerance: ecarts.iter().filter(|e| e.hors_tolerance).count(),
                biais_m: ecarts.iter().map(|e| e.ecart_m).sum::<f64>() / n,
                rmse_m: (ecarts.iter().map(|e| e.ecart_m.powi(2)).sum::<f64>() / n).sqrt(),
                max_abs_m: pire.ecart_m.abs(),
                id_max: pire.id.clone(),
            },
            ecarts,
        ))
    }
}
