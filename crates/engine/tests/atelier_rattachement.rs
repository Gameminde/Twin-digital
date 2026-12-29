use lem_engine::routes::dispatch_http;
use serde_json::{Value, json};
use std::path::Path;

fn atelier(req: Value, status: u16) -> Value {
    let r = dispatch_http(
        "POST",
        "/api/atelier/site",
        &serde_json::to_vec(&req).unwrap(),
        Path::new("."),
    );
    assert_eq!(r.status, status, "{:.220}", r.body);
    serde_json::from_str(&r.body).unwrap()
}

fn cas() -> Value {
    let src = json!({"nom":"plan.csv","texte":"x_m;z_m;cote_zh_m\n500;700;-1\n700;700;1\n500;800;3\n700;800;5"});
    let mut v = atelier(
        json!({"action":"importer","source":src,"zero":"ZH","repere":"Local EN · m"}),
        200,
    );
    assert!(v["reference"]["profondeur_large_zh_m"].is_null());
    v["projet"]["sondes"] = json!([{"id":4,"noeud":2}]);
    // Étalons externes proj4js : AEQD ellipsoïdal, grille tournée de 30°,
    // centre à (600,750). Témoin D dans la maille, cote bilinéaire 3,5 m.
    json!({"action":"rattacher","projet":v["projet"],"fiche":{
    "schema":"lem.rattachement.1","leve_sha256":v["reference"]["sha256"],
    "campagne":"Test rotation","date_leve":"2026-03-14","source":"Grille artificielle",
    "crs":"EPSG:4326","centre_lat_deg":36.8,"centre_lon_deg":5.9,
    "azimut_z_deg":30,"reference_zh":"Zéro de test",
    "controle":{"origine":"Comparaison proj4js","tolerance_xy_m":0.01,"tolerance_zh_m":0.01,
    "temoins":[
    {"id":"A","x_m":500,"z_m":700,"lon_deg":5.898749469981694,"lat_deg":36.80006035653748,"cote_zh_m":-1},
    {"id":"B","x_m":700,"z_m":700,"lon_deg":5.900690261363658,"lat_deg":36.799159248266314,"cote_zh_m":1},
    {"id":"C","x_m":700,"z_m":800,"lon_deg":5.901250528055591,"lat_deg":36.79993963031364,"cote_zh_m":5},
    {"id":"D","x_m":650,"z_m":775,"lon_deg":5.900625264273161,"lat_deg":36.79996981680042,"cote_zh_m":3.5}
    ]}}})
}

#[test]
fn rotation_cotes_et_reouverture_geojson() {
    let req = cas();
    let v = atelier(req.clone(), 200);
    assert_eq!(
        v["rattachement"]["etat"], "conforme",
        "{}",
        v["rattachement"]
    );
    assert_ne!(
        v["projet"]["empreinte_site"],
        req["projet"]["empreinte_site"]
    );
    assert_eq!(
        v,
        atelier(json!({"action":"ouvrir","projet":v["projet"]}), 200)
    );
    let doc = atelier(json!({"action":"geojson","projet":v["projet"]}), 200);
    let a = doc["features"][0]["geometry"]["coordinates"][0]
        .as_array()
        .unwrap();
    assert_eq!(a.len(), 5);
    assert_eq!(a.first(), a.last());
    assert!((a[0][0].as_f64().unwrap() - 5.898749469981694).abs() < 1e-7);
    assert!((a[0][1].as_f64().unwrap() - 36.80006035653748).abs() < 1e-7);
    let sonde = &doc["features"][1];
    assert_eq!(sonde["properties"]["id"], "S04");
    assert_eq!(sonde["properties"]["cote_zh_m"], 3.);
    assert_eq!(sonde["geometry"]["coordinates"], a[3]);
    assert_eq!(a[3].as_array().unwrap().len(), 2);
    let mut p = v["projet"].clone();
    p["site"]["rattachement"]["azimut_z_deg"] = json!(29.9);
    atelier(json!({"action":"ouvrir","projet":p}), 400);
}

#[test]
fn echec_xy_ou_zh_bloque_export_et_garde_les_residus() {
    for champ in ["lat_deg", "cote_zh_m"] {
        let mut req = cas();
        req["fiche"]["controle"]["temoins"][2][champ] = json!(4.);
        let v = atelier(req, 200);
        assert_eq!(v["rattachement"]["etat"], "hors_tolerance");
        let ecart = &v["rattachement"]["ecarts"][2];
        assert_eq!(ecart["conforme"], false);
        if champ == "cote_zh_m" {
            assert_eq!(ecart["delta_zh_m"], 1.);
        }
        atelier(json!({"action":"geojson","projet":v["projet"]}), 400);
    }
    let mut req = cas();
    req["fiche"].as_object_mut().unwrap().remove("controle");
    let v = atelier(req, 200);
    assert_eq!(v["rattachement"]["etat"], "declare");
    atelier(json!({"action":"geojson","projet":v["projet"]}), 400);
}

#[test]
fn refuse_les_reperes_incompatibles_et_temoins_degeneres() {
    for (champ, val) in [
        ("crs", json!("EPSG:32631")),
        ("centre_lat_deg", json!(91.)),
        ("azimut_z_deg", json!(360)),
        ("leve_sha256", json!("autre")),
        ("reference_zh", json!(" ")),
        ("date_leve", json!("2026-02-30")),
    ] {
        let mut req = cas();
        req["fiche"][champ] = val;
        atelier(req, 400);
    }
    let mut req = cas();
    req["fiche"]["controle"]["temoins"][0]["x_m"] = json!(300);
    atelier(req, 400);
    let mut req = cas();
    let pts = req["fiche"]["controle"]["temoins"].as_array_mut().unwrap();
    pts.truncate(3);
    pts[2]["z_m"] = json!(700);
    pts[2]["x_m"] = json!(600);
    let err = atelier(req, 400);
    assert!(err["message"].as_str().unwrap().contains("alignés"));
}
