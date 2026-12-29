// Run with the local Atelier and Rust engine started as in docs/CAP_LEM.md.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { PNG } from "pngjs";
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
      const file = p.locator('input[accept=".json"]');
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
    }
    assert.deepEqual(errors,[]);
    console.log("Atelier",width,height,mer,"pixels bathymétriques, contrôles OK");
    await p.close({runBeforeUnload:false});
  }
} finally {
  await browser.close();
}
