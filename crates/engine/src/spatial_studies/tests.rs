use super::*;
use serde_json::Value;

#[test]
fn coastal_works_rebuild_same_mesh_and_reject_invalid_revision() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    let frame = json!({"center":{"lat":36.82387,"lon":5.8898},"width":252.0,"height":252.0,"bearing":35.0});
    let context = crate::site_context::prepare_site(&serde_json::to_vec(&frame).unwrap());
    let context: Value = serde_json::from_str(&context.body).unwrap();
    let project = json!({"plan_zh_m":null,"ouvrages":[{
        "nom":"Digue 1","axe":[[-50.,0.],[50.,0.]],"crete_zh_m":2.0,"largeur_m":6.0,
        "gauche_h_v":1.0,"droite_h_v":2.0,"debut_arrondi":false,"fin_arrondie":false,
        "materiau":"Roche","porosite":0.4,"masse_volumique_kg_m3":2500.
    }]});
    let study = json!({"titre":"Test ouvrage", "frame":frame, "edition":context["edition"],
        "satellite":context["satellite"],"axe":[], "declaration":true,
        "terrain":example()["domaine"]["terrain"], "projet":project});
    let mesh = |s:&Value| -> Value {
        serde_json::from_str(&post(dir,"sites/works",s,200).body).unwrap()
    };
    let near = |a:&Value,b:f64| assert!((a.as_f64().unwrap()-b).abs()<1e-6,"{a} != {b}");
    let first = mesh(&study);
    near(&first[0]["volume_m3"],21000.);
    near(&first[0]["emprise_m2"],3600.);
    near(&first[0]["volume_solide_m3"],12600.);
    near(&first[0]["masse_t"],31500.);
    let revision:Value = serde_json::from_str(&post(dir,"sites/save",&json!({"etude":study}),201).body).unwrap();
    let reopened:Value = serde_json::from_str(&post(dir,"sites/open",&revision,200).body).unwrap();
    assert_eq!(mesh(&reopened["dossier"]["etude"]),first);
    let mut flat=study.clone();
    flat["terrain"]=Value::Null;
    flat["declaration"]=json!(false);
    flat["projet"]["plan_zh_m"]=json!(-8.);
    near(&mesh(&flat)[0]["volume_m3"],21000.);
    let mut inclined=study.clone();
    inclined["terrain"]["texte"]=json!("x_m;z_m;cote_zh_m\n0;0;-10\n252;0;-6\n0;252;-10\n252;252;-6\n");
    // h(x)=10-4x/252. Integrate 6h + 1.5h^2 from -50 to +50.
    near(&mesh(&inclined)[0]["volume_m3"],21000.+1.5*(4_f64/252.).powi(2)*100_f64.powi(3)/12.);
    let mut pier=study.clone();
    pier["projet"]["ouvrages"][0]["gauche_h_v"]=json!(0.);
    pier["projet"]["ouvrages"][0]["droite_h_v"]=json!(0.);
    let pier_mesh=mesh(&pier);
    near(&pier_mesh[0]["volume_m3"],6000.);
    let checks = pier_mesh[0]["controles"].as_array().unwrap();
    assert_eq!(checks.len(), 3);
    // With a 4 m pitch: 26 longitudinal nodes and two rows at +/-2 m.
    assert_eq!(checks[0]["noeuds"], 52);
    let cells = checks[0]["echantillons"].as_array().unwrap();
    assert_eq!(cells.len(), 52);
    assert_eq!(cells[0][0], 31*64+19);
    near(&cells[0][1], -8.);
    near(&cells[0][2], 10.);
    near(&checks[0]["emprise_m2"], 832.);
    near(&checks[0]["volume_m3"], 8320.);
    near(&checks[0]["ecart_volume_pct"], 100. * 2320. / 6000.);
    let mut thin = pier.clone();
    thin["projet"]["ouvrages"][0]["largeur_m"] = json!(0.1);
    let missed = mesh(&thin);
    near(&missed[0]["volume_m3"], 100.);
    for r in missed[0]["controles"].as_array().unwrap() {
        assert_eq!(r["noeuds"], 0);
        near(&r["ecart_emprise_pct"], -100.);
        near(&r["ecart_volume_pct"], -100.);
    }
    let mut parallel = pier.clone();
    let mut other = pier["projet"]["ouvrages"][0].clone();
    other["nom"] = json!("Quai B");
    other["axe"] = json!([[-50.,6.5],[50.,6.5]]);
    parallel["projet"]["ouvrages"].as_array_mut().unwrap().push(other);
    for m in mesh(&parallel).as_array().unwrap() {
        assert_eq!(m["controles"][0]["contact"], true);
        assert_eq!(m["controles"][2]["contact"], false);
    }
    assert!(pier_mesh[0]["parois"].as_array().unwrap().len()>=8);
    let mut rounded=study.clone();
    let work=&mut rounded["projet"]["ouvrages"][0];
    work["gauche_h_v"]=json!(2.);
    work["debut_arrondi"]=json!(true);
    work["fin_arrondie"]=json!(true);
    let polygon_area=32.*(std::f64::consts::PI/32.).sin();
    near(&mesh(&rounded)[0]["volume_m3"],26000.+polygon_area*10.*(9.+69.+529.)/3.);
    let mut bent=study.clone();
    bent["projet"]["ouvrages"][0]["axe"]=json!([[-50.,0.],[0.,0.],[0.,50.]]);
    assert_eq!(mesh(&bent)[0]["troncons"].as_array().unwrap().len(),2);
    let mut pair=study.clone();
    let mut second=project["ouvrages"][0].clone();
    second["nom"]=json!("B");
    pair["projet"]["ouvrages"].as_array_mut().unwrap().push(second);
    post(dir,"sites/works",&pair,400);
    pair["projet"]["ouvrages"][1]["axe"]=json!([[-50.,70.],[50.,70.]]);
    assert_eq!(mesh(&pair)[0],first[0]);
    for (pointer,v) in [
        ("/projet/ouvrages/0/porosite",json!(1.)),
        ("/projet/ouvrages/0/axe",json!([[0.,0.],[100.,120.]])),
        ("/projet/ouvrages/0/axe",json!([[0.,0.],[10.,0.],[0.,0.]])),
        ("/projet/ouvrages/0/crete_zh_m",json!(-9.)),
        ("/projet/plan_zh_m",json!(-8.)),
        ("/declaration",json!(false)),
    ] {
        let mut bad=study.clone();
        *bad.pointer_mut(pointer).unwrap()=v;
        post(dir,"sites/save",&json!({"parent":revision,"etude":bad}),400);
    }
}

#[test]
fn campaign_inventory_never_fills_gaps_or_merges_depths() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    let frame = json!({"center":{"lat":36.82387,"lon":5.8898},"width":252.0,"height":252.0,"bearing":35.0});
    let context = crate::site_context::prepare_site(&serde_json::to_vec(&frame).unwrap());
    let context: Value = serde_json::from_str(&context.body).unwrap();
    let original = include_str!("../../tests/fixtures/campagnes_pilote.json");
    let mut study = json!({
        "titre":"Inventaire", "frame":frame, "edition":context["edition"], "satellite":context["satellite"],
        "axe":[], "declaration":false, "campagnes":{"nom":"inventaire.json","texte":original}
    });
    let report: Value = serde_json::from_str(&post(dir, "sites/campaigns", &study, 200).body).unwrap();
    let rows = &report["stations"];
    assert_eq!(rows[0]["couverture"],"complete");
    assert_eq!(rows[0]["dans_emprise"],true);
    assert_eq!(rows[0]["premier_profil"]["cellules"][1]["est_m_s"],-0.2);
    assert_eq!(rows[1]["couverture"],"partielle");
    assert_eq!(rows[1]["manquants"],1);
    assert_eq!(rows[2]["dans_emprise"],false);
    assert_eq!(rows[2]["couverture"],"absente");
    let first: Value = serde_json::from_str(&post(dir, "sites/save", &json!({"etude":study}), 201).body).unwrap();
    let opened: Value = serde_json::from_str(&post(dir, "sites/open", &first, 200).body).unwrap();
    assert_eq!(opened["inventaire"],report);
    assert_eq!(opened["dossier"]["etude"]["campagnes"]["texte"],original);
    for (pointer, value) in [
        ("/stations/0/serie/mesures/1/utc",json!("2026-01-02T10:00:00Z")),
        ("/stations/0/serie/mesures/1/utc",json!("2026-01-02T10:01:00Z")),
        ("/stations/0/serie/mesures/0/valeur/1/profondeur_m",json!(1)),
        ("/stations/1/horloge",json!("")),
        ("/stations/2/serie/mesures/0/valeur/provenance_deg_nord_vrai",json!(360)),
        ("/debut_utc",json!("2026-01-02T10:00:00")),
    ] {
        let mut invalid: Value = serde_json::from_str(original).unwrap();
        *invalid.pointer_mut(pointer).unwrap() = value;
        study["campagnes"]["texte"] = json!(invalid.to_string());
        post(dir, "sites/save", &json!({"etude":study}), 400);
    }
}

#[test]
fn geographic_revisions_keep_sources_and_do_not_enter_solver() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    let frame = json!({"center":{"lat":36.82387,"lon":5.8898},"width":252.0,"height":252.0,"bearing":27.5});
    let context = crate::site_context::prepare_site(&serde_json::to_vec(&frame).unwrap());
    let context: Value = serde_json::from_str(&context.body).unwrap();
    let mut study = json!({
        "titre":"Contrôle port", "frame":frame, "edition":context["edition"], "satellite":context["satellite"],
        "axe":[[-56.5,-12.0],[8.2,80.0]], "declaration":true, "controle_xy":null,
        "terrain":example()["domaine"]["terrain"]
    });
    study["terrain"]["controle"] = json!({"nom":"fiche.json",
        "texte":include_str!("../../tests/fixtures/port_pilote.controle.json")});
    let first: Value = serde_json::from_str(&post(dir, "sites/save", &json!({"etude":study}), 201).body).unwrap();
    let opened: Value = serde_json::from_str(&post(dir, "sites/open", &first, 200).body).unwrap();
    assert_eq!(opened["dossier"]["etude"], study);
    assert_eq!(opened["dossier"]["terrain"]["centre_x_m"], 1126.);
    assert_eq!(opened["dossier"]["terrain"]["controle"]["hors_tolerance"], 0);
    post(dir, "replay", &first, 409);
    let index = |action: &str| -> Value {
        let r = route(dir, "GET", &format!("/api/spatial-studies/{action}"), b"").ok().unwrap();
        serde_json::from_str(&r.body).unwrap()
    };
    assert_eq!(index("list")["revisions"], json!([]));
    assert_eq!(index("sites/list")["revisions"][0]["revision"], first);
    for (pointer, value) in [
        ("/frame/width", json!(253)), ("/frame/bearing", json!(360)),
        ("/axe/0/0", json!(127)), ("/edition", json!("autre")), ("/terrain", Value::Null),
    ] {
        let mut invalid = study.clone();
        *invalid.pointer_mut(pointer).unwrap() = value;
        post(dir, "sites/save", &json!({"parent":first,"etude":invalid}), 400);
    }
    study["titre"] = json!("Variante");
    let request = json!({"parent":first,"etude":study});
    let next: Value = serde_json::from_str(&post(dir, "sites/save", &request, 201).body).unwrap();
    assert_eq!(next["numero"], 2);
    post(dir, "sites/save", &request, 409);
    let id = serde_json::from_value(first["etude_id"].clone()).unwrap();
    fs::write(path(&dir.join("sites"), id, 2), b"{}").unwrap();
    post(dir, "sites/open", &next, 500);
    assert_eq!(index("sites/list")["illisibles"], 1);
    post(dir, "sites/open", &first, 200);
}

fn example() -> Value {
    json!({
        "titre":"Mission pilote", "site_id":"T01", "variante":"A", "seuil_hm0_m":0.4,
        "domaine":{
            "type_projet":"port_maritime", "largeur_domaine_x_m":252,"longueur_domaine_z_m":252,
            "hm0_large_m":0.8,"tp_s":8.0,"resolution_grille":64,"nb_pas_temps":45,
            "terrain":{"nom":"port.csv","texte":include_str!("../../tests/fixtures/port_pilote.csv")}
        }
    })
}

fn post(dir: &Path, action: &str, data: &Value, expected: u16) -> HttpReply {
    let path = format!("/api/spatial-studies/{action}");
    let reply = route(dir, "POST", &path, &serde_json::to_vec(data).unwrap()).unwrap_or_else(|r| r);
    assert_eq!(reply.status, expected, "{path}: {}", reply.body);
    reply
}

fn saved(dir: &Path, study: &Value, parent: &Value) -> Value {
    let reply = post(dir, "save", &json!({"etude":study,"parent":parent}), 201);
    serde_json::from_str(&reply.body).unwrap()
}

fn replay(dir: &Path, key: &Value) -> (Value, Vec<u8>) {
    let packet = post(dir, "replay", key, 200).body_bytes.unwrap();
    assert_eq!(&packet[0..4], b"LEM3");
    let start = 16 + u32::from_le_bytes(packet[4..8].try_into().unwrap()) as usize;
    let h: Value = serde_json::from_slice(&packet[16..start]).unwrap();
    assert_eq!(&h["revision"], key);
    assert_eq!(h["provenance"]["presentable"], false);
    let receipt = json!({"revision":key,"celeris_frame":h["celeris_frame"],
        "temps_final_s":h["temps_final_s"],"celeris_session_id":h["celeris_session_id"]});
    (receipt, packet[start..].to_vec())
}

#[test]
fn fiche_pilote_sauvegarde_uniquement_si_conforme() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    let mut study = example();
    let source = &mut study["domaine"]["terrain"];
    source["controle"] = json!({
        "nom": "port_pilote.controle.json",
        "texte": include_str!("../../tests/fixtures/port_pilote.controle.json")
    });
    let first = saved(dir, &study, &Value::Null);
    let record: Value = serde_json::from_str(&post(dir, "open", &first, 200).body).unwrap();
    let bilan = &record["dossier"]["terrain"]["controle"];
    assert_eq!(bilan["hors_tolerance"], 0);
    assert!((bilan["max_abs_m"].as_f64().unwrap() - 0.02).abs() < 1e-12);
    let texte = &mut study["domaine"]["terrain"]["controle"]["texte"];
    *texte = json!(texte.as_str().unwrap().replace("-7.98", "-7.80"));
    post(dir, "save", &json!({"etude":study,"parent":first}), 400);
    assert_eq!(fs::read_dir(dir).unwrap().count(), 1);
}

#[test]
fn ancienne_version_consultable_sans_rejeu() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    let key = saved(dir, &example(), &Value::Null);
    let id = serde_json::from_value(key["etude_id"].clone()).unwrap();
    let mut record = read::<Study>(dir, id, 1).ok().unwrap();
    record.dossier.moteur = "lem-engine/ancien".into();
    record.revision = fingerprint(&record.dossier).ok().unwrap();
    let bytes = serde_json::to_vec(&record).unwrap();
    fs::write(path(dir, id, 1), &bytes).unwrap();
    let ancienne = json!(record.revision);
    post(dir, "open", &ancienne, 200);
    assert!(post(dir, "replay", &ancienne, 400).body.contains("Version du moteur"));
    let nouvelle = saved(dir, &example(), &ancienne);
    assert_eq!(nouvelle["numero"], 2);
    assert_eq!(fs::read(path(dir, id, 1)).unwrap(), bytes);
}

#[test]
fn homonyms_stale_results_and_explicit_replay() {
    let _guard = crate::routes_v3::SESSION_TEST.lock().unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    let mut study = example();
    let a = saved(dir, &study, &Value::Null);
    let (result, fields) = replay(dir, &a);
    let refused = post(dir, "export", &result, 403);
    assert!(refused.body.contains("r04_blocked"));
    study["domaine"]["hm0_large_m"] = json!(4.5);
    let b = saved(dir, &study, &Value::Null);
    assert_ne!(a["etude_id"], b["etude_id"]);
    assert!(fields != replay(dir, &b).1);
    let mut swapped = result.clone();
    swapped["revision"] = b.clone();
    post(dir, "export", &swapped, 409);
    swapped["celeris_step_only"] = json!(true);
    let step = |req: &Value| {
        crate::routes_v3::handle_solver_domain2d_binary(&serde_json::to_vec(req).unwrap())
    };
    assert_eq!(step(&swapped).status, 409);
    swapped["revision"] = a.clone();
    assert_eq!(step(&swapped).status, 200);
    post(dir, "export", &result, 409);
    let mut substitution = a.clone();
    substitution["sha256"] = b["sha256"].clone();
    post(dir, "open", &substitution, 409);
    let mut injected = a.clone();
    injected["domaine"] = study["domaine"].clone();
    post(dir, "replay", &injected, 400);
    assert!(fields == replay(dir, &a).1);
}

#[test]
fn only_one_successor_and_no_silent_overwrite() {
    let _guard = crate::routes_v3::SESSION_TEST.lock().unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    let mut study = example();
    let first = saved(dir, &study, &Value::Null);
    let (prior, _) = replay(dir, &first);
    study["seuil_hm0_m"] = json!(0.25);
    let second = saved(dir, &study, &first);
    post(dir, "save", &json!({"parent":first,"etude":study}), 409);
    post(dir, "export", &prior, 409);
    assert_eq!(second["numero"], 2);
    let open =
        |key: &Value| serde_json::from_str::<Value>(&post(dir, "open", key, 200).body).unwrap();
    assert_eq!(open(&first)["dossier"]["etude"]["seuil_hm0_m"], 0.4);
    assert_eq!(open(&second)["dossier"]["parent"], first);
    let (receipt, _) = replay(dir, &second);
    let csv = study["domaine"]["terrain"]["texte"]
        .as_str()
        .unwrap()
        .replace("-8", "-9");
    study["domaine"]["terrain"]["texte"] = json!(csv);
    let third = saved(dir, &study, &second);
    assert_ne!(
        open(&third)["dossier"]["terrain"]["sha256"],
        open(&second)["dossier"]["terrain"]["sha256"]
    );
    post(dir, "export", &receipt, 409);
    let mut damaged = open(&third);
    damaged["dossier"]["etude"]["variante"] = json!("Autre");
    fs::write(
        dir.join(format!("{}.3.json", third["etude_id"].as_str().unwrap())),
        damaged.to_string(),
    )
    .unwrap();
    post(dir, "replay", &third, 500);
    let index = route(dir, "GET", "/api/spatial-studies/list", b"")
        .ok()
        .unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&index.body).unwrap()["illisibles"],
        1
    );
}

#[test]
fn concurrent_saves_preserve_a_single_successor() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path();
    let first = saved(dir, &example(), &Value::Null);
    let barrier = std::sync::Barrier::new(2);
    let write = |name| {
        let mut study = example();
        study["variante"] = json!(name);
        let request = serde_json::to_vec(&json!({"parent":first,"etude":study})).unwrap();
        barrier.wait();
        let reply = route(dir, "POST", "/api/spatial-studies/save", &request).unwrap_or_else(|r| r);
        (reply.status, name)
    };
    let mut replies = std::thread::scope(|s| {
        let other = s.spawn(|| write("A"));
        [write("B"), other.join().unwrap()]
    });
    replies.sort_by_key(|r| r.0);
    assert_eq!([replies[0].0, replies[1].0], [201, 409]);
    let id = serde_json::from_value(first["etude_id"].clone()).unwrap();
    let winner = read::<Study>(dir, id, 2).ok().unwrap();
    assert_eq!(winner.dossier.etude.variante, replies[0].1);
    assert_eq!(fs::read_dir(dir).unwrap().count(), 2);
}

#[test]
fn invalid_inputs_never_create_a_file() {
    let dir = tempfile::tempdir().unwrap();
    let mut study = example();
    study["domaine"]["terrain"]["texte"] = json!("x;z;cote");
    post(dir.path(), "save", &json!({"etude":study}), 400);
    let mut live = example();
    live["domaine"]["celeris_session_id"] = json!("runtime");
    post(dir.path(), "save", &json!({"etude":live}), 400);
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    assert!(!local_origin(Some("http://192.168.1.10")));
    assert!(local_origin(Some("http://localhost:5173")));
    assert!(local_origin(Some("http://tauri.localhost")));
}
