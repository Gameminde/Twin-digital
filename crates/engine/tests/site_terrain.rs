use lem_engine::routes::dispatch_http;
use serde_json::{Value, json};
use std::path::Path;

#[test]
fn terrain_de_reference_jusque_dans_la_trame_lem3() {
    let source = json!({
        "nom": "pente.csv",
        "texte": "x_m;z_m;cote_zh_m\n0;0;-20\n200;0;-18\n0;100;-10\n200;100;-8"
    });
    let appel = |path: &str, data: &Value| {
        dispatch_http("POST", path, data.to_string().as_bytes(), Path::new("."))
    };
    let apercu = appel("/api/site/terrain", &source);
    assert_eq!(apercu.status, 200);
    let grille: Value = serde_json::from_str(&apercu.body).unwrap();
    let mut cas = json!({
        "terrain": source, "largeur_domaine_x_m": 200, "longueur_domaine_z_m": 100,
        "type_projet": "littoral_plage", "hm0_large_m": 0, "tp_s": 8,
        "resolution_grille": 64, "nb_pas_temps": 45,
        "celeris_session_id": "test-site"
    });
    let endpoint = "/api/solver/domain2d/binary";
    let reply = appel(endpoint, &cas);
    assert_eq!(reply.status, 200, "{}", reply.body);
    let buf = reply.body_bytes.unwrap();
    let p = 16 + u32::from_le_bytes(buf[4..8].try_into().unwrap()) as usize;
    let header: Value = serde_json::from_slice(&buf[16..p]).unwrap();
    assert_eq!(header["terrain"], grille["reference"]);
    assert_eq!(header["provenance"]["presentable"], false);
    let n = 64 * 64;
    let at = |i: usize| f32::from_le_bytes(buf[p+4*i..p+4*i+4].try_into().unwrap());
    for i in 0..n {
        let attendu = -20. + (2 * (i % 64) + 10 * (i / 64)) as f32 / 63.;
        assert!((at(i) - attendu).abs() < 3e-6);
        assert_eq!(at(2*n+i), 0.0, "surface au repos");
    }
    cas["ouvrages"] = json!([{
        "id":"epi","label":"Épi","famille":"epi_brise_lames",
        "cx_m":0,"cz_m":0,"longueur_m":60,"largeur_m":8,"angle_deg":0,"cote_crete_m":2
    }]);
    for (h, nb) in [(0.0, 0), (1.0, 1)] {
        cas["hm0_large_m"] = json!(h);
        let r = appel(endpoint, &cas);
        assert_eq!(r.status, 200, "{}", r.body);
        let packet = r.body_bytes.unwrap();
        let len = u32::from_le_bytes(packet[4..8].try_into().unwrap()) as usize;
        let hdr: Value = serde_json::from_slice(&packet[16..16 + len]).unwrap();
        assert_eq!(hdr["bilans_ouvrages"].as_array().unwrap().len(), nb);
    }
    cas["largeur_domaine_x_m"] = json!(250);
    assert_eq!(appel(endpoint, &cas).status, 400);
    cas["largeur_domaine_x_m"] = json!(200);
    cas["celeris_session_id"] = Value::Null;
    assert_eq!(appel(endpoint, &cas).status, 400);
    assert_eq!(appel("/api/solver/domain2d", &cas).status, 400);
}
