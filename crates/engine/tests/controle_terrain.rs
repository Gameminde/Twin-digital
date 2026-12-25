//! Grille non carrée, décentrée : la coupe est entre deux colonnes du levé.
use lem_engine::routes::{HttpReply, dispatch_http};
use serde_json::{Value, json};
use std::path::Path;

const CSV: &str = "x_m;z_m;cote_zh_m\n20;10;-12\n120;10;-8\n20;90;-4\n120;90;0\n";

fn fiche() -> Value {
    json!({
        "schema": 1, "leve_sha256": "14eab53dbe607c70af8935421a45c952571df5f5d3e55cab46eebf2e7f4622bf",
        "date_leve":"2024-02-29", "source":"Plan analytique",
        "repere_horizontal":"Axes locaux en mètres", "rattachement_zh":"ZH fictif",
        "origine_controles":"Exercice de calcul manuel", "tolerance_m":0.1,
        "emprise":{"x_min_m":20,"x_max_m":120,"z_min_m":10,"z_max_m":90,"nx":2,"nz":2},
        "profil":[
            {"id":"P1","x_m":45,"z_m":10,"cote_zh_m":-11.0},
            {"id":"P2","x_m":45,"z_m":50,"cote_zh_m":-7.1},
            {"id":"P3","x_m":45,"z_m":90,"cote_zh_m":-2.9}
        ],
        "temoins":[{"id":"T1","x_m":120,"z_m":90,"cote_zh_m":0.0}]
    })
}

fn source(f: &Value) -> Value {
    json!({"nom":"pente.csv","texte":CSV, "controle":{"nom":"profil.json","texte":f.to_string()}})
}

fn post(url: &str, data: Value) -> HttpReply {
    dispatch_http("POST", url, data.to_string().as_bytes(), Path::new("."))
}

#[test]
fn controle_coupe_et_temoins_sur_plan_incline() {
    let f = fiche();
    let r = post("/api/site/terrain", source(&f));
    assert_eq!(r.status, 200, "{}", r.body);
    let v: Value = serde_json::from_str(&r.body).unwrap();
    let bilan = &v["reference"]["controle"];
    assert_eq!(bilan["hors_tolerance"], 0);
    assert!(bilan["biais_m"].as_f64().unwrap().abs() < 1e-12);
    assert!((bilan["rmse_m"].as_f64().unwrap() - 0.005_f64.sqrt()).abs() < 1e-12);
    assert_eq!(v["ecarts"][1]["grille_zh_m"], -7.);
    assert!((v["ecarts"][1]["ecart_m"].as_f64().unwrap() - 0.1).abs() < 1e-12);
    assert_eq!(v["ecarts"][3]["grille_zh_m"], 0.);
}

#[test]
fn profil_invalide_refuse_avant_calcul() {
    for (pointer, value) in [
        ("/leve_sha256", json!("autre")),
        ("/emprise/nx", json!(3)),
        ("/emprise/z_min_m", json!(11)),
        ("/date_leve", json!("2026-02-29")),
        ("/rattachement_zh", json!("  ")),
        ("/tolerance_m", json!(0)),
        ("/temoins", json!([])),
        ("/temoins/0/x_m", json!(45)),
        ("/temoins/0/x_m", json!(121)),
        ("/temoins/0/id", json!(" P2 ")),
        ("/profil/2/z_m", json!(49)),
        ("/profil/2/x_m", json!(47)),
    ] {
        let mut f = fiche();
        *f.pointer_mut(pointer).unwrap() = value;
        assert_eq!(
            post("/api/site/terrain", source(&f)).status,
            400,
            "{pointer}"
        );
    }
    let mut f = fiche();
    f["temoins"][0]["cote_zh_m"] = json!(0.12);
    let preview = post("/api/site/terrain", source(&f));
    let v: Value = serde_json::from_str(&preview.body).unwrap();
    assert_eq!(v["reference"]["controle"]["hors_tolerance"], 1);
    assert_eq!(v["reference"]["controle"]["id_max"], "T1");
    let mut domaine = json!({"terrain":source(&f), "type_projet":"port_maritime",
        "largeur_domaine_x_m":100,"longueur_domaine_z_m":80,
        "hm0_large_m":0.0,"tp_s":8,"resolution_grille":64,"nb_pas_temps":45});
    let save = post(
        "/api/spatial-studies/save",
        json!({"etude":{
            "titre":"Pente","site_id":"S","variante":"A","domaine":domaine
        }}),
    );
    assert_eq!(save.status, 400);
    assert!(save.body.contains("hors tolérance"), "{}", save.body);
    domaine["celeris_session_id"] = json!("test");
    let run = post("/api/solver/domain2d/binary", domaine);
    assert_eq!(run.status, 400);
    assert!(run.body.contains("hors tolérance"), "{}", run.body);
}
