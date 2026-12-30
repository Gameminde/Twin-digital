// Avec l'atelier et le moteur Rust de docs/CAP_LEM.md.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { PNG } from "pngjs";
import { loadPlaywright } from "./lib/e2e-helpers.mjs";

const z = [128,144,160,184,208,224,240,264];
// Ces 8 distances tombent exactement sur des faces entre deux centres.
function sondeTemoin(brut, n, distance) {
  const offset = (144*n + distance*3/8)*4;
  return (brut.readFloatLE(offset-4)+brut.readFloatLE(offset))/2;
}

const {chromium, executablePath} = await loadPlaywright();
const browser = await chromium.launch({headless:true,executablePath,args:["--enable-unsafe-swiftshader"]});
try {
  for (const [width,height] of [[1366,768],[390,844]]) {
    const p = await browser.newPage({viewport:{width,height}});
    const errors = [];
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(15000);
    await p.goto("http://127.0.0.1:5186/");
    await p.locator(".balise").first().waitFor();
    const pc = width===1366;
    if (pc) {
      await p.getByRole("button",{name:"Retirer S01"}).click();
      await p.getByRole("button",{name:"Plan",exact:true}).click();
    }
    const cote = await p.locator(".mesure").textContent();
    const ouvrir = p.getByRole("button",{name:/Canal d/});
    const canal = p.locator(".canal");
    const boutonCanal = name=>canal.getByRole("button",{name,exact:true});
    const surface = canal.locator("canvas");
    const instant = canal.locator("output");
    await ouvrir.click();
    await canal.locator(".repereCanal").waitFor();
    const relief = await surface.screenshot();
    const png = PNG.sync.read(relief);
    let eau=0;
    for (let i=0;i<png.data.length;i+=4) {
      if (png.data[i+2]>png.data[i]+55 && png.data[i+1]>png.data[i]+40) eau++;
    }
    assert.ok(eau>png.width*png.height*.045,"surface vide ou trop petite");
    assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
    await boutonCanal("Image suivante").click();
    assert.equal(await instant.textContent(),"208,0625 s");
    assert.ok(!(await surface.screenshot()).equals(relief));
    await boutonCanal("Plan").click();
    const plan = await surface.screenshot();
    const box = await surface.boundingBox();
    await surface.click({position:{x:box.width*.5,y:box.height*.5}});
    assert.equal(await canal.locator(".repereCanal").textContent(),"S04");
    await boutonCanal("Lire").click();
    await p.waitForFunction(()=>Number(document.querySelector(".canal input[type=range]").value)>3);
    await boutonCanal("Pause").click();
    assert.ok(!(await surface.screenshot()).equals(plan));
    if (pc) {
      await canal.getByRole("slider").press("Home");
      await boutonCanal("Image suivante").click();
      await boutonCanal("S06").click();
      for (let e=0;e<3;e++) {
        const id="t8_x96_e"+e;
        const brut=await fs.readFile("apps/web/atelier/temoins/"+id+".f32");
        await canal.locator(".comparaison button").nth(e).click();
        assert.equal(await instant.textContent(),"208,0625 s");
        assert.equal(await canal.locator(".mesure").textContent(),
          (sondeTemoin(brut,1,224)*1000).toFixed(3).replace(".",",")+" mm");
        assert.equal(await canal.locator("dd").first().textContent(),["43,02 %","10,32 %","1,39 %"][e]);
        const dl=p.waitForEvent("download");
        await boutonCanal("Exporter les sondes CSV").click();
        const data=await fs.readFile(await (await dl).path(),"utf8");
        const lignes=data.trim().split(/\r?\n/);
        assert.equal(lignes.shift(),"cas;echantillon;temps_s;"+z.map((v,i)=>`S0${i+1}_z${v}_eta_m`).join(";"));
        assert.equal(lignes.length,128);
        lignes.forEach((ligne,n)=>{
          const [cas,...valeurs]=ligne.split(";");
          assert.equal(cas,id);
          assert.deepEqual(valeurs.map(Number),[n,208+n/16,...z.map(v=>sondeTemoin(brut,n,v))]);
        });
      }
      await canal.getByRole("checkbox").uncheck();
      await surface.waitFor({state:"detached"});
      await canal.getByRole("slider").press("End");
      assert.equal(await instant.textContent(),"215,9375 s");
      assert.ok(await boutonCanal("Image suivante").isDisabled());
      await canal.getByRole("checkbox").check();
      await surface.waitFor();
      await surface.evaluate(el=>el.dispatchEvent(new Event("webglcontextlost",{cancelable:true})));
      await canal.getByText("Rendu 3D interrompu").waitFor();
      await boutonCanal("Image précédente").click();
      assert.equal(await instant.textContent(),"215,8750 s");
    }
    await boutonCanal("Retour au site").click();
    await p.locator(".balise").first().waitFor();
    assert.equal(await p.locator(".mesure").textContent(),cote);
    if (pc) {
      assert.equal(await p.locator(".ligne b").textContent(),"S02");
      assert.equal(await p.getByRole("button",{name:"Plan",exact:true}).getAttribute("aria-pressed"),"true");
      const route="**/t8_x96_e0.f32";
      await p.route(route,r=>r.fulfill({body:Buffer.alloc(73728)}));
      await ouvrir.click();
      await canal.getByRole("alert").waitFor();
      assert.match(await canal.getByRole("alert").textContent(),/incomplet ou modifié/);
      assert.equal(await surface.count(),0);
      await p.unroute(route);
      await boutonCanal("Réessayer").click();
      await canal.locator(".repereCanal").waitFor();
      await p.keyboard.press("Escape");
      await canal.waitFor({state:"detached"});
    }
    assert.deepEqual(errors,[]);
    await p.close();
    console.log("Canal P01.2d OK",width,height);
  }
} finally { await browser.close(); }
