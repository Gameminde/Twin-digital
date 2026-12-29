//! Atelier P01.1. Grille locale : X et Z horizontaux, cote positive
//! vers le haut en m ZH. L'archive embarque la source, jamais un maillage de rendu.
use crate::routes::HttpReply;
use crate::terrain::{ReferenceTerrain, SourceTerrain};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fmt::Write;

mod rattachement;
use rattachement::{Fiche, Rapport};

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
enum Requete {
    Exemple {},
    Importer {
        source: SourceTerrain,
        repere: String,
        zero: String,
    },
    Ouvrir {
        projet: Projet,
    },
    Rattacher {
        projet: Projet,
        fiche: Fiche,
    },
    Geojson {
        projet: Projet,
    },
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Projet {
    schema: String,
    site: Site,
    empreinte_site: String,
    sondes: Vec<Sonde>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    niveau_zh_m: Option<f64>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Sonde {
    id: u16,
    noeud: usize,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Site {
    source: SourceTerrain,
    repere: String,
    zero: String,
    synthetique: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    rattachement: Option<Fiche>,
}

#[derive(Serialize)]
struct Vue {
    projet: Projet,
    reference: ReferenceTerrain,
    cotes: Vec<f64>,
    rattachement: Option<Rapport>,
    bilan: Option<serde_json::Value>,
}

fn bilan_geometrique(
    projet: &Projet,
    r: &ReferenceTerrain,
    terrain: &lem_physics::terrain::Terrain,
    niveau: f64,
) -> Result<serde_json::Value, String> {
    use lem_physics::terrain::immersion::{MODELE, PROVENANCE};
    use serde_json::json;
    let v = terrain.immersion(niveau).map_err(|e| e.to_string())?;
    let mut sondes: Vec<_> = projet.sondes.iter().collect();
    sondes.sort_by_key(|s| s.id);
    let entree = json!({
        "modele":MODELE, "version_moteur":env!("CARGO_PKG_VERSION"), "precision":"f64",
        "empreinte_site":projet.empreinte_site, "variante":"R", "maillage":[r.nx,r.nz],
        "niveau_zh_m":niveau, "sondes":sondes
    });
    let digest = Sha256::digest(serde_json::to_vec(&entree).map_err(|e| e.to_string())?);
    let id: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    Ok(json!({
        "id":id, "entree":entree, "provenance":PROVENANCE.marqueur(),
        "aire_m2":v.aire_m2, "volume_m3":v.volume_m3,
        "sondes":sondes.iter().map(|s|json!({
            "id":s.id, "hauteur_m":(niveau-terrain.cotes()[s.noeud]).max(0.)
        })).collect::<Vec<_>>()
    }))
}

fn empreinte(site: &Site) -> String {
    // Structure sérialisée à ordre de champs fixe. Contrôle de cohérence, pas de signature.
    let bytes = serde_json::to_vec(site).expect("site composé de texte et de booléens");
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn baie_temoin() -> Site {
    // Surface analytique fictive, sans rattachement à un port ni à une mesure.
    let mut texte = String::from("x_m;z_m;cote_zh_m\n");
    for j in 0..=144 {
        for i in 0..=200 {
            let x = (i as f64 - 100.) / 100.;
            let y = j as f64 / 144.;
            let baie = 0.49
                + 0.30 * (-5. * (x - 0.04).powi(2)).exp()
                + 0.055 * (9. * x + 1.).sin()
                + 0.024 * (19. * x).cos();
            let relief = |u: f64, v: f64, a: f64, b: f64| {
                (-((x - u) / a).powi(2) - ((y - v) / b).powi(2)).exp()
            };
            let roche = (20. * x + 8. * y).sin() * (24. * y - 6. * x).cos()
                + 0.4 * (41. * x + 31. * y).cos()
                + 0.2 * (84. * x - 56. * y).sin();
            let z = 46. * (y - baie)
                + 16. * relief(-0.69, 0.41, 0.17, 0.16)
                + 18. * relief(0.68, 0.47, 0.21, 0.22)
                + 11. * relief(-0.47, 0.27, 0.09, 0.066)
                - 8. * relief(0.24, 0.26, 0.25, 0.17)
                + roche * (0.4 + 3.2 * y.powi(2));
            writeln!(texte, "{};{};{z:.3}", i * 5, j * 5).unwrap();
        }
    }
    Site {
        source: SourceTerrain {
            nom: "Baie témoin.csv".into(),
            texte,
            controle: None,
        },
        repere: "Local EN · m".into(),
        zero: "ZH".into(),
        synthetique: true,
        rattachement: None,
    }
}

fn preparer(req: Requete) -> Result<Vue, String> {
    const SCHEMA: &str = "lem.site.1";
    let nouveau = |site, sondes| Projet {
        schema: SCHEMA.into(),
        empreinte_site: empreinte(&site),
        site,
        sondes,
        niveau_zh_m: None,
    };
    let mut projet = match req {
        Requete::Ouvrir { projet } | Requete::Geojson { projet } => projet,
        Requete::Rattacher { projet, fiche } => {
            let mut p = preparer(Requete::Ouvrir { projet })?.projet;
            p.site.rattachement = Some(fiche);
            p.site.repere = "Local XZ · m".into();
            p.empreinte_site = empreinte(&p.site);
            p
        }
        Requete::Exemple {} => nouveau(
            baie_temoin(),
            vec![
                Sonde {
                    id: 1,
                    noeud: 65 * 201 + 96,
                },
                Sonde {
                    id: 2,
                    noeud: 89 * 201 + 123,
                },
            ],
        ),
        Requete::Importer {
            source,
            repere,
            zero,
        } => nouveau(
            Site {
                source,
                repere,
                zero,
                synthetique: false,
                rattachement: None,
            },
            vec![],
        ),
    };
    if projet.schema != SCHEMA {
        return Err("Format de projet inconnu. Version lem.site.1 requise.".into());
    }
    // Les niveaux +0 et -0 doivent rejouer la même exécution, y compris après JSON JS.
    if projet.niveau_zh_m == Some(0.) {
        projet.niveau_zh_m = Some(0.);
    }
    let site = &projet.site;
    let attendu = if site.rattachement.is_some() {
        "Local XZ · m"
    } else {
        "Local EN · m"
    };
    if site.repere != attendu || site.zero != "ZH" {
        return Err(
            "Repère local est/nord en mètres et cotes positives vers le haut en m ZH requis."
                .into(),
        );
    }
    if projet.empreinte_site != empreinte(site) {
        return Err("Le levé ou son repère a changé. Réimporter le fichier source.".into());
    }
    let (reference, terrain) = site.source.lire_leve()?;
    let rattachement = site
        .rattachement
        .as_ref()
        .map(|f| f.controler(&reference, &terrain))
        .transpose()?;
    let mut indices = HashSet::new();
    let mut ids = HashSet::new();
    if projet.sondes.len() > 32
        || projet.sondes.iter().any(|s| {
            s.noeud >= terrain.cotes().len()
                || !indices.insert(s.noeud)
                || !(1..=32).contains(&s.id)
                || !ids.insert(s.id)
        })
    {
        return Err("Sondes invalides : 32 nœuds distincts du levé au maximum.".into());
    }
    let bilan = projet
        .niveau_zh_m
        .map(|niveau| bilan_geometrique(&projet, &reference, &terrain, niveau))
        .transpose()?;
    Ok(Vue {
        projet,
        reference,
        cotes: terrain.cotes().to_vec(),
        rattachement,
        bilan,
    })
}

pub(crate) fn prepare_atelier_site(body: &[u8]) -> HttpReply {
    let req = match serde_json::from_slice(body) {
        Ok(req) => req,
        Err(_) => {
            return HttpReply::bad_request(
                "Fichier, fiche de rattachement ou requête de site invalide.",
            );
        }
    };
    let geojson = matches!(req, Requete::Geojson { .. });
    match preparer(req) {
        Ok(vue) if geojson => match rattachement::geojson(&vue) {
            Ok(doc) => HttpReply::json(200, "OK", &doc),
            Err(e) => HttpReply::bad_request(e),
        },
        Ok(vue) => HttpReply::json(200, "OK", &vue),
        Err(message) => HttpReply::bad_request(message),
    }
}

#[cfg(test)]
mod tests {
    use crate::routes::dispatch_http;
    use serde_json::{Value, json};
    use std::path::Path;

    fn post(req: Value, status: u16) -> Value {
        let r = dispatch_http(
            "POST",
            "/api/atelier/site",
            &serde_json::to_vec(&req).unwrap(),
            Path::new("."),
        );
        assert_eq!(r.status, status, "{:.80}", r.body);
        serde_json::from_str(&r.body).unwrap()
    }

    fn leve() -> Value {
        json!({"action":"importer", "repere":"Local EN · m", "zero":"ZH",
            "source":{"nom":"terrain.csv","texte":"x_m;z_m;cote_zh_m\n600;700;4\n500;600;-10\n500;700;1\n600;600;-7"}})
    }

    #[test]
    fn site_portable_trie_et_restitue_les_sondes() {
        let vue = post(leve(), 200);
        assert_eq!(vue["cotes"], json!([-10., -7., 1., 4.]));
        let mut projet = vue["projet"].clone();
        projet["sondes"] = json!([{"id":7,"noeud":2},{"id":2,"noeud":0}]);
        let relu = post(json!({"action":"ouvrir","projet":projet}), 200);
        assert_eq!(relu["projet"], projet);
        assert_eq!(relu["reference"], vue["reference"]);
        assert_eq!(relu["cotes"], vue["cotes"]);
        assert_eq!(relu["reference"]["centre_x_m"], 550.);
        assert_eq!(relu["reference"]["centre_z_m"], 650.);
    }

    #[test]
    fn rejette_les_incoherences() {
        for (champ, valeur) in [("zero", "IGN"), ("repere", "cm")] {
            let mut src = leve();
            src[champ] = json!(valeur);
            post(src, 400);
        }
        let mut src = leve();
        src["source"]["texte"] = json!("x_m;z_m;cote_zh_m\n0;0;-4\n40;0;-5\n0;40;1");
        post(src, 400);
        let projet = post(leve(), 200)["projet"].clone();
        for indices in [
            json!([{"id":1,"noeud":4}]),
            json!([{"id":1,"noeud":1},{"id":2,"noeud":1}]),
            json!([{"id":1,"noeud":1},{"id":1,"noeud":2}]),
            json!([{"id":0,"noeud":1}]),
            json!([{"id":1,"noeud":-1}]),
        ] {
            let mut p = projet.clone();
            p["sondes"] = indices;
            post(json!({"action":"ouvrir","projet":p}), 400);
        }
        let mut p = projet;
        p["site"]["source"]["texte"] = json!("x_m;z_m;cote_zh_m\n0;0;-4\n40;0;-5\n0;40;1\n40;40;1");
        post(json!({"action":"ouvrir","projet":p}), 400);
    }

    #[test]
    fn execution_geometrique_rejouable_sans_camera() {
        let vue = post(leve(), 200);
        assert!(vue["bilan"].is_null());
        let mut p = vue["projet"].clone();
        let ouvrir = |p: &Value| post(json!({"action":"ouvrir","projet":p}), 200);
        p["niveau_zh_m"] = json!(5.);
        let v = ouvrir(&p);
        assert_eq!(v["bilan"]["aire_m2"], 10000.);
        assert_eq!(ouvrir(&v["projet"]), v);
        p["niveau_zh_m"] = json!(0.);
        let bas = ouvrir(&p);
        assert_ne!(v["bilan"]["id"], bas["bilan"]["id"]);
        p["sondes"] = json!([{"id":7,"noeud":0},{"id":8,"noeud":2}]);
        let sondes = ouvrir(&p);
        assert_eq!(sondes["bilan"]["sondes"][0]["hauteur_m"], 10.);
        assert_eq!(sondes["bilan"]["sondes"][1]["hauteur_m"], 0.);
        assert_ne!(bas["bilan"]["id"], sondes["bilan"]["id"]);
        p["sondes"].as_array_mut().unwrap().reverse();
        assert_eq!(ouvrir(&p)["bilan"], sondes["bilan"]);
        p["niveau_zh_m"] = json!(201);
        post(json!({"action":"ouvrir","projet":p}), 400);
    }

    #[test]
    fn exemple_rejouable_sans_donnees_externes() {
        let vue = post(json!({"action":"exemple"}), 200);
        assert_eq!(vue["projet"]["site"]["synthetique"], true);
        assert_eq!(vue["cotes"].as_array().unwrap().len(), 201 * 145);
        let relu = post(json!({"action":"ouvrir","projet":vue["projet"]}), 200);
        assert_eq!(vue, relu);
    }
}
