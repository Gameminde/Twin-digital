import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { PNG } from "pngjs";
import { loadPlaywright } from "./lib/e2e-helpers.mjs";

const {chromium,executablePath}=await loadPlaywright();
const browser=await chromium.launch({headless:true,executablePath,args:["--enable-unsafe-swiftshader"]});
const d="apps/web/atelier/temoins/direction/";
const brut=await fs.readFile(d+"surface.f32");
const fiche=JSON.parse(await fs.readFile(d+"bassin.json","utf8"));
const lireCoteBassin=(i,n)=>brut.readFloatLE((n*5041+i)*4);
try{
  for(const [width,height] of [[1366,768],[390,844]]){
    const p=await browser.newPage({viewport:{width,height}});
    const errors=[];
    p.setDefaultTimeout(30000);
    p.on("pageerror",e=>errors.push(e.message));
    p.on("console",msg=>{if(msg.type()==="error"&&/shader|webgl/i.test(msg.text()))errors.push(msg.text());});
    await p.goto("http://127.0.0.1:5186/");
    const btn=name=>p.getByRole("button",{name,exact:true});
    await p.locator(".balise").first().waitFor();
    const site=p.locator("canvas").first();
    const cote=await p.locator(".mesure").textContent();
    const littoral=await site.screenshot();
    assert.equal(await btn("Littoral").getAttribute("aria-pressed"),"true");
    await btn("Relief").click();
    assert.ok(!(await site.screenshot()).equals(littoral));
    await btn("Littoral").click();
    assert.equal(await p.locator(".mesure").textContent(),cote);
    await btn("Bassin de houle").click();
    const scene=p.locator(".bassin"),canvas=scene.locator("canvas");
    const valeur=()=>scene.locator(".mesure").textContent();
    await scene.locator(".repereCanal").waitFor();
    const initial=await valeur();
    const image=await canvas.screenshot();
    const png=PNG.sync.read(image);
    let eau=0;
    for(let i=0;i<png.data.length;i+=4){
      if(png.data[i+2]-png.data[i]>42 && png.data[i+1]-png.data[i]>35)eau++;
    }
    assert.ok(eau>png.width*png.height*.24,"surface trop petite ou absente");
    assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    await btn("Image suivante").click();
    assert.equal(await scene.locator("output").textContent(),"368,125 s");
    assert.ok(!(await canvas.screenshot()).equals(image));
    await btn("Image précédente").click();
    await scene.locator(".facteur select").selectOption("1");
    assert.equal(await valeur(),initial);
    await btn("Mesure").click();
    assert.equal(await valeur(),initial);
    assert.ok(!(await canvas.screenshot()).equals(image));
    const box=await canvas.boundingBox();
    const pxParMetre=Math.min(box.width/370,box.height/(box.width<620?430:370));
    await canvas.click({position:{x:box.width*.5+8*fiche.pas*pxParMetre,y:box.height*.5}});
    await scene.locator(".inspect h2",{hasText:"Point libre"}).waitFor();
    const index=35*71+43;
    assert.equal(await valeur(),(100*lireCoteBassin(index,0)).toFixed(3).replace(".",",")+" cm");
    const evt=p.waitForEvent("download");
    await btn("Exporter le point CSV").click();
    const csv=await fs.readFile(await (await evt).path(),"utf8");
    const rows=csv.trim().split(/\r?\n/);
    assert.equal(rows.shift(),"echantillon;temps_s;x_m;z_m;eta_m");
    assert.equal(rows.length,128);
    rows.forEach((row,n)=>assert.deepEqual(row.split(";").map(Number),[n,368+n/8,8*320/72,0,lireCoteBassin(index,n)]));
    for(const [j,pt] of fiche.points.entries()){
      await scene.locator(".positionBassin").nth(j).click();
      assert.equal(await valeur(),(100*lireCoteBassin(pt.index,0)).toFixed(3).replace(".",",")+" cm");
    }
    await btn("Surface").click();
    await btn("Lire").click();
    await p.waitForFunction(()=>+document.querySelector(".bassin input[type=range]").value>=3);
    await btn("Pause").click();
    await scene.getByRole("checkbox").uncheck();
    await canvas.waitFor({state:"detached"});
    await scene.getByRole("slider").press("End");
    assert.equal(await scene.locator("output").textContent(),"383,875 s");
    await scene.getByRole("checkbox").check();
    await canvas.waitFor();
    await btn("Retour au site").click();
    await p.locator(".balise").first().waitFor();
    assert.equal(await p.locator(".mesure").textContent(),cote);
    assert.equal(await btn("Littoral").getAttribute("aria-pressed"),"true");
    if(width>700){
      await p.route("**/surface.f32",r=>r.fulfill({body:Buffer.alloc(brut.length)}));
      await btn("Bassin de houle").click();
      await scene.getByRole("alert").waitFor();
      assert.equal(await canvas.count(),0);
      await p.keyboard.press("Escape");
      await scene.waitFor({state:"detached"});
    }
    assert.deepEqual(errors,[]);
    console.log(width,height,eau,"pixels de bassin ; lectures et export OK");
    await p.close();
  }
}finally{await browser.close();}
