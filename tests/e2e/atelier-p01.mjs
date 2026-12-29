// Run with the local Atelier and Rust engine started as in docs/CAP_LEM.md.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { PNG } from "pngjs";
import proj4 from "proj4";
import { loadPlaywright } from "./lib/e2e-helpers.mjs";

const {chromium, executablePath} = await loadPlaywright();
const browser = await chromium.launch({headless:true,executablePath,args:["--enable-unsafe-swiftshader"]});
const url = "http://127.0.0.1:5186";
try {
  for (const [width,height] of [[1366,768],[390,844]]) {
    const p = await browser.newPage({viewport:{width,height}});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(12000);
    await p.goto(url);
    const canvas = p.locator("canvas");
    const btn = name=>p.getByRole("button",{name,exact:true});
    const cote = ()=>p.locator(".mesure").textContent();
    await p.locator(".balise").first().waitFor();
    const initial = await cote();
    const before = await canvas.screenshot();
    const png = PNG.sync.read(before);
    let mer=0;
    for (let i=0;i<png.data.length;i+=4) {
      if (png.data[i+2]>png.data[i]+45 && png.data[i+1]>png.data[i]+30) mer++;
    }
    assert.ok(mer>png.width*png.height*.035,"maquette vide ou trop petite");
    await btn("Plan").click();
    assert.ok(!(await canvas.screenshot()).equals(before), "plan inchangé");
    assert.equal(await cote(),initial);
    assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    if(width===1366) {
      await btn("Retirer S01").click();
      assert.equal(await p.locator(".ligne b").textContent(),"S02");
      const box = await canvas.boundingBox();
      await canvas.click({position:{x:box.width*.5,y:box.height*.5}});
      await btn("Fixer une sonde").click();
      const niveau = await cote();
      assert.deepEqual(await p.locator(".inspect dd").allTextContents(),["500,00 m","360,00 m"]);
      await p.locator(".facteur select").selectOption("1");
      await btn("Relief").click();
      assert.equal(await cote(),niveau);
      const dl = p.waitForEvent("download");
      await btn("Exporter").click();
      const data = await fs.readFile(await (await dl).path());
      const projet = JSON.parse(data.toString());
      assert.deepEqual(projet.sondes,[{id:2,noeud:89*201+123},{id:1,noeud:72*201+100}]);
      await p.reload();
      await p.locator(".balise").first().waitFor();
      const file = p.locator('header input[accept=".json"]');
      await file.setInputFiles({name:"reprise.lem.json",mimeType:"application/json",buffer:data});
      await p.locator(".ligne:first-of-type b",{hasText:"S02"}).waitFor();
      await p.locator(".ligne button").filter({hasText:"S01"}).click();
      assert.equal(await cote(),niveau);
      const csv = p.locator('input[accept=".csv"]');
      const header = "x_m;z_m;cote_zh_m\n0;0;-8\n100;0;-5\n0;80;-2\n";
      await btn("Importer un levé").click();
      await csv.setInputFiles({name:"trou.csv",mimeType:"text/csv",buffer:Buffer.from(header)});
      await p.getByRole("alert").waitFor();
      assert.match(await p.getByRole("alert").textContent(),/incomplète/);
      assert.equal(await cote(),niveau);
      await btn("Fermer").click();
      await btn("Importer un levé").click();
      await csv.setInputFiles({name:"test.csv",mimeType:"text/csv",buffer:Buffer.from(header+"100;80;-1")});
      await p.getByText("Import non validé",{exact:true}).waitFor();
      assert.equal(await cote(),"-1,000 m ZH");
      assert.equal(await p.locator(".ligne").count(),0);
      await btn("Plan").click();
      await btn("Fixer une sonde").click();
      await btn("Repère local").click();
      const champs={campagne:"Contrôle P01",source:"Terrain synthétique",date:"2026-03-14",
        zh:"Repère de test",lat:"36.8",lon:"5.9",angle:"30"};
      for(const [key,value] of Object.entries(champs)) {
        await p.locator('input[name="'+key+'"]').fill(value);
      }
      await btn("Vérifier").click();
      const download=async label=>{
        const evt=p.waitForEvent("download");
        await btn(label).click();
        return JSON.parse(await fs.readFile(await (await evt).path(),"utf8"));
      };
      const fiche=await download("Fiche JSON");
      const a=Math.PI/6;
      const temoins=[[0,0,-8],[100,0,-5],[100,80,-1]].map(([x_m,z_m,cote_zh_m],i)=>{
        const x=x_m-50, z=z_m-40;
        const [lon_deg,lat_deg]=proj4("+proj=aeqd +lat_0=36.8 +lon_0=5.9 +ellps=WGS84 +units=m",
          "EPSG:4326",[x*Math.cos(a)+z*Math.sin(a),-x*Math.sin(a)+z*Math.cos(a)]);
        return {id:String(i),x_m,z_m,cote_zh_m,lat_deg,lon_deg};
      });
      fiche.controle={origine:"proj4js",tolerance_xy_m:.01,tolerance_zh_m:.01,temoins};
      const chargerFiche=()=>p.locator(".fiche input[type=file]").setInputFiles({
        name:"plan.repere.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(fiche))});
      fiche.controle.temoins[0].cote_zh_m=-4;
      await chargerFiche();
      await p.locator('.fiche [data-etat="hors_tolerance"]').waitFor();
      assert.equal(await btn("GeoJSON").count(),0);
      fiche.controle.temoins[0].cote_zh_m=-8;
      await chargerFiche();
      await p.locator('.fiche [data-etat="conforme"]').waitFor();
      await btn("Appliquer au site").click();
      const angle=await p.locator(".boussole").evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).b);
      assert.ok(Math.abs(angle+.5)<1e-5);
      const projetGeo=await download("Exporter");
      await p.reload();
      await p.locator(".balise").first().waitFor();
      await file.setInputFiles({name:"reprise.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(projetGeo))});
      await btn("Témoins dans les tolérances").click();
      const geo=await download("GeoJSON");
      assert.equal(geo.features[1].properties.cote_zh_m,-1);
      const [lon,lat]=geo.features[1].geometry.coordinates;
      const valeurs=await p.locator(".inspect > dl dd").allTextContents();
      assert.deepEqual(valeurs.slice(2),[lat,lon].map(n=>n.toFixed(7).replace(".",",")+"°"));
      await btn("Fermer la fiche").click();
      await p.locator(".immersion input").fill("1.2");
      await btn("Calculer").click();
      const resultat=await download("Exporter le bilan JSON");
      // Les profondeurs des deux triangles valent (9.2,6.2,2.2) et (9.2,2.2,3.2).
      assert.equal(resultat.bilan.aire_m2,8000);
      assert.ok(Math.abs(resultat.bilan.volume_m3-4000*(17.6+14.6)/3)<1e-6);
      assert.equal(resultat.bilan.sondes[0].hauteur_m,2.2);
      await btn("Plan").click();
      await p.locator(".facteur select").selectOption("5");
      const sauvegarde=await download("Exporter");
      await p.reload();
      await p.locator(".balise").first().waitFor();
      await file.setInputFiles({name:"calcul.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(sauvegarde))});
      const relu=await download("Exporter le bilan JSON");
      assert.deepEqual(relu,resultat);
      await btn("Retirer le niveau").click();
      await p.locator(".execution").waitFor({state:"detached"});
    }
    assert.deepEqual(errors,[]);
    console.log("Atelier",width,height,mer,"pixels bathymétriques, contrôles OK");
    await p.close({runBeforeUnload:false});
  }
} finally {
  await browser.close();
}
