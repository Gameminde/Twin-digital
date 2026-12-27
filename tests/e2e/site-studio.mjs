// Run with local lem-engine on 48733, or VITE_LEM_ENGINE_URL set for Vite dev.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import path from "node:path";
import { createServer, preview } from "vite";
import geo from "geographiclib-geodesic";
import { loadPlaywright, REPO_ROOT } from "./lib/e2e-helpers.mjs";

const root = path.join(REPO_ROOT,"apps/web");
const local = {host:"127.0.0.1",port:0,strictPort:false};
let server, browser, page;
const shot = async name => {
  if (process.env.LEM_ATLAS_SHOTS) await page.screenshot({path:path.join(process.env.LEM_ATLAS_SHOTS,name+".png")});
};
try {
  if (process.env.LEM_ATLAS_PREVIEW) server = await preview({root,preview:local,logLevel:"error"});
  else {
    server = await createServer({root,server:local,logLevel:"error"});
    await server.listen();
  }
  const {chromium, executablePath} = await loadPlaywright();
  browser = await chromium.launch({headless:true,executablePath,args:["--enable-unsafe-swiftshader"]});
  page = await browser.newPage({viewport:{width:1366,height:768}});
  const errors = [];
  page.on("pageerror",e => {console.error(e.message);errors.push(e.message);});
  await page.routeWebSocket("**/*", socket => socket.close());
  await page.route("**/*",route=>{
    const {hostname,pathname} = new URL(route.request().url());
    if (!["localhost","127.0.0.1"].includes(hostname) || pathname.includes("/solver/")) {
      errors.push(hostname+pathname);
      return route.abort();
    }
    return route.continue();
  });
  const button = name => page.getByRole("button",{name,exact:true});
  const download = async name => {
    const next = page.waitForEvent("download");
    await button(name).click();
    return JSON.parse(await readFile(await (await next).path(),"utf-8"));
  };
  await page.route("**/api/site/context",route=>route.abort());
  await page.goto(server.resolvedUrls.local[0],{timeout:90000});
  await button("Réessayer").waitFor();
  await page.unroute("**/api/site/context");
  await button("Réessayer").click();
  const demo=page.getByTestId("work-quantities");
  await demo.waitFor();
  const initial=await demo.innerText();
  const solid=page.locator("canvas");
  const first=PNG.sync.read(await solid.screenshot());
  assert.ok(new Set(first.data.filter((v,i)=>i%4===0)).size>100);
  await shot("studio-start");
  for (const key of ["crete_zh_m","largeur_m","gauche_h_v","droite_h_v"]) {
    const knob=await page.locator('[data-grip="'+key+'"]').boundingBox();
    const cx=knob.x+knob.width/2, cy=knob.y+knob.height/2;
    await page.mouse.move(cx,cy);
    await page.mouse.down();
    await page.mouse.move(cx+(key==="crete_zh_m"?0:6),cy-(key==="crete_zh_m"?5:0),{steps:4});
    await page.mouse.up();
    await demo.waitFor();
    assert.notEqual(await demo.innerText(),initial,key);
    await button("Annuler la dernière édition").click();
    await demo.waitFor();
    assert.equal(await demo.innerText(),initial);
  }
  await page.getByLabel("Niveau visuel (m ZH)").fill("1.5");
  await page.getByText("Crête − eau : +2,5 m",{exact:false}).waitFor();
  assert.equal(await demo.innerText(),initial);
  await page.getByLabel("Niveau visuel (m ZH)").fill("0");
  const canvasRef=await solid.elementHandle();
  await page.getByLabel("Tronçon de coupe").selectOption("1");
  await page.getByLabel("Position de coupe du tronçon").press("End");
  await page.getByLabel("Fond supposé (m ZH)").fill("-10");
  await demo.waitFor();
  assert.notEqual(await demo.innerText(),initial);
  assert.ok(await canvasRef.evaluate(el=>el.isConnected),"Le fond doit changer sans recréer le contexte WebGL.");
  assert.equal(await page.getByLabel("Tronçon de coupe").inputValue(),"1");
  assert.equal(await page.getByLabel("Position de coupe du tronçon").inputValue(),"99");
  await button("Annuler la dernière édition").click();
  await demo.waitFor();
  assert.equal(await demo.innerText(),initial);
  await button("Déplacer les sommets").click();
  await page.locator(".length-tag").first().waitFor();
  const plan=PNG.sync.read(await solid.screenshot());
  assert.ok(!plan.data.equals(first.data));
  // Pick a rendered yellow handle rather than relying on a particular camera pixel.
  const handles=[];
  for(let k=0;k<plan.width*plan.height;k++) {
    const [r,g,b]=plan.data.subarray(k*4,k*4+3);
    if(r>235 && g>240 && b<110) handles.push([k%plan.width,Math.floor(k/plan.width)]);
  }
  assert.ok(handles.length>50);
  const [x,y]=handles.sort((a,b)=>Math.abs(a[0]-plan.width/2)-Math.abs(b[0]-plan.width/2))[0];
  const viewport=await solid.boundingBox();
  await page.mouse.move(x+viewport.x,y+viewport.y);
  await page.mouse.down();
  await page.mouse.move(x+viewport.x+22,y+viewport.y-35,{steps:8});
  await page.mouse.up();
  await demo.waitFor();
  assert.notEqual(await demo.innerText(),initial);
  await shot("studio-moved");
  await button("Annuler la dernière édition").click();
  await demo.waitFor();
  assert.equal(await demo.innerText(),initial);
  await button("Vérifier la géométrie").click();
  await button("Voir le métré").click();
  const sample=await download("Métré du projet · JSON");
  assert.equal(sample.exemple_synthetique,true);
  assert.equal(sample.frame.center,undefined);
  await button("Conception").click();
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>document.querySelector("canvas")?.width===390);
  await button("Perspective").click();
  const small=PNG.sync.read(await solid.screenshot());
  assert.ok(small.width>=360 && new Set(small.data.filter((v,i)=>i%4===0)).size>100);
  await shot("studio-narrow");
  await button("Vue du dessus").click();
  assert.ok(!PNG.sync.read(await solid.screenshot()).data.equals(small.data));
  await shot("studio-narrow-plan");
  await page.setViewportSize({width:1366,height:768});
  await button("Nouvelle étude").click();
  await page.waitForFunction(()=>document.querySelector('img[src="/atlas/djendjen-s2.png"]')?.naturalWidth>0);
  await shot("site-atlas");
  const contour = await download("Exporter en GeoJSON");
  const context = page.waitForResponse(r=>r.url().endsWith("/api/site/context"));
  await button("Ouvrir le site 3D").click();
  const data = await (await context).json();
  assert.equal(data.hydraulic_ready,false);
  assert.equal(data.frame.width,3000);
  assert.ok(data.objects.some(o=>o.kind==="coast"));
  // Web Mercator UV on the engine grid must land on the four exported WGS84 corners.
  const n = data.grid;
  const bounds = [8458,6385,4,4];
  const corners = [n*(n-1),n*n-1,n-1,0];
  const ring = contour.features[0].geometry.coordinates[0];
  for (const [index,idx] of corners.entries()) {
    const [u,v] = data.surface[idx];
    const lon = (bounds[0]+u*bounds[2])*360/16384-180;
    const lat = Math.atan(Math.sinh(Math.PI*(1-2*(bounds[1]+v*bounds[3])/16384)))*180/Math.PI;
    assert.ok(geo.Geodesic.WGS84.Inverse(lat,lon,ring[index][1],ring[index][0]).s12 < 0.02);
  }
  const canvas = page.locator("canvas");
  await canvas.waitFor();
  const image = async () => {
    const {data} = PNG.sync.read(await canvas.screenshot());
    assert.ok(new Set(data.filter((v,i)=>i%4===0)).size>100);
    return data;
  };
  const perspective = await image();
  await shot("site-3d");
  await button("Vue du dessus").click();
  assert.ok(!perspective.equals(await image()));
  await shot("site-plan");
  await canvas.click();
  await page.getByTestId("site-pick").waitFor();
  assert.match(await page.getByTestId("site-pick").innerText(), /36\.823\d+° N/);
  await button("Tracer un axe").click();
  const box = await canvas.boundingBox();
  for (const x of [0.42,0.55,0.63]) await canvas.click({position:{x:box.width*x, y:box.height*0.45}});
  const file = await download("Exporter l’axe");
  const axis = file.features.at(-1);
  assert.equal(axis.geometry.coordinates.length,3);
  assert.ok(axis.properties.longueur_plane_m>500 && axis.properties.longueur_plane_m<1300);
  assert.deepEqual(file.features[0].geometry,contour.features[0].geometry);
  await button("Annuler le dernier point").click();
  await page.getByText("2 sommet(s)").waitFor();
  await page.setViewportSize({width:1920,height:1080});
  await image();
  await shot("site-axis");
  await button("Site et levé").click();
  const input = page.getByLabel("Grille du site");
  await input.setInputFiles("crates/engine/tests/fixtures/port_pilote.csv");
  await page.getByRole("alert").filter({hasText:"dimensions différentes"}).waitFor();
  await input.setInputFiles({name:"essai.csv",mimeType:"text/csv",buffer:Buffer.from(
    "x_m;z_m;cote_zh_m\n0;0;-10\n3000;0;-8\n0;3000;-6\n3000;3000;-1\n")});
  await page.getByText("Je confirme",{exact:false}).click();
  await page.getByText("Cotes déclarées",{exact:false}).waitFor();
  await button("Inspecter").click();
  await canvas.click();
  await page.getByText("Cote du maillage 3D", {exact:false}).waitFor();
  const section = page.getByTestId("site-section");
  const slider = section.getByRole("slider");
  await slider.press("Home");
  await page.waitForFunction(() => document.querySelector('[data-testid="site-section"]').textContent.includes("Distance 0 m"));
  const left = await image();
  await slider.press("End");
  assert.notEqual(await slider.getAttribute("aria-valuetext"),"0 m");
  assert.ok(!left.equals(await image()),"La position de la coupe doit changer dans la scène 3D");
  await shot("site-grid");
  page.once("dialog",dialog=>dialog.accept());
  await button("Atlas").click();
  await page.getByTestId("atlas-map").waitFor();
  assert.equal(await canvas.count(),0);
  await button("Ouvrir le site 3D").click();
  await button("Vue du dessus").click();
  const createWork = button("Confirmer l’ouvrage 3D");
  const draw = async (y) => {
    await button("Tracer un axe").click();
    const r = await canvas.boundingBox();
    for (const x of [0.4,0.5,0.6]) await canvas.click({position:{x:r.width*x,y:r.height*y}});
  };
  await draw(0.42);
  assert.ok(await createWork.isDisabled());
  await page.getByLabel("Fond hypothétique (m ZH)").fill("5");
  await page.getByRole("alert").filter({hasText:"crête"}).waitFor();
  assert.ok(await createWork.isDisabled());
  assert.ok(await button("Enregistrer le site").isDisabled());
  await page.getByLabel("Fond hypothétique (m ZH)").fill("-8");
  await button("Quai").click();
  await page.getByTestId("draft-quantities").waitFor();
  const pier=await page.getByTestId("draft-quantities").innerText();
  await button("Épi").click();
  await page.getByTestId("draft-quantities").waitFor();
  assert.notEqual(await page.getByTestId("draft-quantities").innerText(),pier);
  await button("Digue").click();
  await page.getByTestId("draft-quantities").waitFor();
  assert.ok(await button("Enregistrer le site").isDisabled());
  const expected=await page.getByTestId("draft-quantities").locator("strong").allTextContents();
  await shot("studio-proposal");
  await createWork.click();
  const quantities=page.getByTestId("work-quantities");
  await quantities.waitFor();
  const before=await quantities.innerText();
  assert.ok(await button("Enregistrer le site").isEnabled());
  assert.equal(await button("Perspective").getAttribute("aria-pressed"),"true");
  await shot("studio-confirmed");
  assert.deepEqual(await quantities.locator("strong").allTextContents(),expected);
  await page.getByText("Fond hypothétique · -8 m ZH",{exact:false}).waitFor();
  await button("Vue du dessus").click();
  await draw(0.60);
  await createWork.click();
  await quantities.waitFor();
  await page.getByLabel("Largeur crête (m)").fill("12");
  await quantities.waitFor();
  assert.notEqual(await quantities.innerText(),before);
  await page.getByLabel("Ouvrage actif").selectOption("0");
  assert.equal(await quantities.innerText(),before);
  await page.getByLabel("Tronçon de coupe").selectOption("1");
  await page.getByLabel("Position de coupe du tronçon").press("End");
  await button("Métré").click();
  const report=await download("Métré du projet · JSON");
  assert.equal(report.ouvrages.length,2);
  assert.equal(report.plan_hypothetique_zh_m,-8);
  assert.equal(report.volume_brut_total_m3,report.ouvrages[0].volume_m3+report.ouvrages[1].volume_m3);
  assert.equal(report.volume_solide_total_m3,report.ouvrages[0].volume_solide_m3+report.ouvrages[1].volume_solide_m3);
  assert.equal(report.emprise_totale_m2,report.ouvrages[0].emprise_m2+report.ouvrages[1].emprise_m2);
  assert.equal(report.longueur_totale_m,report.ouvrages[0].longueur_m+report.ouvrages[1].longueur_m);
  assert.equal(report.hydraulique,false);
  for (const work of report.ouvrages) {
    assert.deepEqual(work.controle_geometrique_hors_solveur.map(r=>r.nx),[64,128,256]);
    for (const r of work.controle_geometrique_hors_solveur) {
      assert.ok(!("echantillons" in r));
      assert.ok(Math.abs(r.ecart_volume_pct-100*(r.volume_m3/work.volume_m3-1))<1e-8);
    }
  }
  await shot("work-pair");
  await button("Vérification").click();
  const table=page.getByRole("table",{name:"Écarts géométriques par grille"});
  await table.scrollIntoViewIfNeeded();
  assert.equal(await table.locator("tbody tr").count(),3);
  await shot("work-resolution");
  let recalculs=0;
  const countWorks=request=>{
    if (request.url().endsWith("/api/spatial-studies/sites/works")) recalculs++;
  };
  page.on("request",countWorks);
  const original=await quantities.innerText();
  for (let i=0;i<5;i++) {
    for (const name of ["64×64","128×128","256×256","Projet"]) {
      await button(name).click();
      assert.equal(await button(name).getAttribute("aria-pressed"),"true");
    }
  }
  assert.equal(await quantities.innerText(),original);
  page.off("request",countWorks);
  assert.equal(recalculs,0);
  await button("Conception").click();
  page.once("dialog",dialog=>dialog.accept());
  await button("Retirer l’ouvrage").click();
  await quantities.waitFor();
  assert.equal(await page.getByLabel("Largeur crête (m)").inputValue(),"12");
  await button("Site et levé").click();
  await input.setInputFiles({name:"levé.csv",mimeType:"text/csv",buffer:Buffer.from(
    "x_m;z_m;cote_zh_m\n0;0;-10\n3000;0;-8\n0;3000;-6\n3000;3000;-1\n")});
  page.once("dialog",dialog=>dialog.accept());
  await page.getByText("Je confirme",{exact:false}).click();
  await button("Conception").click();
  await quantities.waitFor();
  await button("Métré").click();
  const fromGrid=await download("Métré du projet · JSON");
  assert.equal(fromGrid.plan_hypothetique_zh_m,null);
  assert.equal(fromGrid.leve_sha256.length,64);
  assert.notEqual(fromGrid.volume_brut_total_m3,report.ouvrages[1].volume_m3);
  page.once("dialog",dialog=>dialog.accept());
  await button("Atlas").click();
  await page.getByLabel("Site du catalogue").selectOption("alger");
  assert.ok(await button("Ouvrir le site 3D").isDisabled());
  assert.deepEqual(errors,[]);
  console.log("Djen Djen : carte, contexte Rust, coins WGS84, vues 3D, axe et grille vérifiés.");
} catch(e) {
  if (page && !page.isClosed()) await shot("site-failed");
  throw e;
} finally {
  await browser?.close();
  await server?.close();
}
