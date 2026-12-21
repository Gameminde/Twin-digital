//! Recette logicielle sur fond synthétique [NV], sans verdict hydraulique.

use lem_engine::routes::dispatch_http;
use serde_json::{Value, json};
use std::path::Path;

#[test]
fn port_pilote_compare_et_rejoue_les_implantations() {
    let terrain = json!({
        "nom": "port_pilote.csv",
        "texte": include_str!("fixtures/port_pilote.csv")
    });
    let post = |url: &str, data: &Value| {
        let reply = dispatch_http("POST", url, data.to_string().as_bytes(), Path::new("."));
        assert_eq!(reply.status, 200, "{url}: {}", reply.body);
        reply
    };
    let site: Value = serde_json::from_str(&post("/api/site/terrain", &terrain).body).unwrap();
    let reference = &site["reference"];
    assert_eq!(reference["centre_x_m"], 1126.0);
    assert_eq!(reference["centre_z_m"], 2126.0);

    let calcul = |cx: Option<f64>| {
        let mut cas = json!({
            "terrain": terrain, "type_projet": "port_maritime",
            "largeur_domaine_x_m": 252, "longueur_domaine_z_m": 252,
            "resolution_grille": 64, "nb_pas_temps": 45,
            "hm0_large_m": 1.0, "tp_s": 8, "dir_houle_deg": 0,
            "niveau_eau_zh_m": 0, "celeris_session_id": "port-pilote",
            "jauges": [{"id": 7, "x_m": 2, "z_m": 50}]
        });
        if let Some(x) = cx {
            cas["ouvrages"] = json!([{
                "id":"epi", "label":"Epi pilote", "famille":"epi_brise_lames",
                "cx_m":x, "cz_m":2, "longueur_m":40, "largeur_m":12,
                "angle_deg":0, "cote_crete_m":2
            }]);
        }
        let packet = post("/api/solver/domain2d/binary", &cas)
            .body_bytes
            .unwrap();
        assert_eq!(&packet[..4], b"LEM3");
        let offset = 16 + u32::from_le_bytes(packet[4..8].try_into().unwrap()) as usize;
        let header: Value = serde_json::from_slice(&packet[16..offset]).unwrap();
        assert_eq!(&header["terrain"], reference);
        assert_eq!(header["provenance"]["presentable"], false);
        assert_eq!(header["mesures_jauges"][0]["id"], 7);
        assert!(header["mesures_jauges"][0]["eta_zh_m"].is_number());
        assert_eq!(header["dx_m"], 4.0);
        assert_eq!(header["dz_m"], 4.0);
        let champs: Vec<f32> = packet[offset..]
            .chunks_exact(4)
            .map(|b| f32::from_le_bytes(b.try_into().unwrap()))
            .collect();
        assert_eq!(champs.len(), 7 * 64 * 64);
        assert!(champs.iter().all(|v| v.is_finite()));
        champs
    };

    let initial = calcul(None);
    let a = calcul(Some(-50.0));
    let b = calcul(Some(50.0));
    // Plan 0 : fond effectif. Origine locale -126 m, pas 4 m, z = +2 m.
    let ouest = 32 * 64 + 19;
    let est = 32 * 64 + 44;
    assert!(initial[..64 * 64].iter().all(|&z| z == -8.0));
    assert!(a[ouest] > initial[ouest]);
    assert_eq!(a[est], initial[est]);
    assert!(b[est] > initial[est]);
    assert_eq!(b[ouest], initial[ouest]);
    let rejeu = calcul(Some(-50.0));
    assert!(
        a == rejeu,
        "les sept champs doivent être reproductibles après B"
    );
}
