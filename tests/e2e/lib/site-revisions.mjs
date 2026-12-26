import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import geo from "geographiclib-geodesic";

const shot = async (page, name) => {
  if (process.env.LEM_ATLAS_SHOTS) {
    await page.screenshot({ path: path.join(process.env.LEM_ATLAS_SHOTS, name + ".png") });
  }
};
const axis = async page => {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter l’axe" }).click();
  return JSON.parse(await readFile(await (await download).path(), "utf8"));
};
const attachment = obj => ({
  name: "temoins.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(obj)),
});

export async function saveGeographicSite(page, csv, fiche) {
  const button = name => page.getByRole("button", { name, exact: true });
  await page.getByLabel("Largeur (m)").fill("252");
  await page.getByLabel("Hauteur (m)").fill("252");
  await page.getByLabel("Azimut du haut (°)").fill("35");
  await button("Ouvrir le site 3D").click();
  await button("Vue du dessus").click();
  await page.getByLabel("Nom du site").fill("Essai synthétique · Nord");
  const grid = page.getByLabel("Grille du site");
  await grid.setInputFiles(csv);
  await page.getByLabel("Contrôle des cotes ZH", { exact:true }).setInputFiles(fiche);
  await page.getByTestId("check-summary").waitFor();
  const template = await page.getByLabel("Modèle Témoins XY et WGS84").getAttribute("href");
  const check = JSON.parse(decodeURIComponent(template.split(",")[1]));
  check.origine_controles = "Cas analytique, sans mesure terrain";
  check.tolerance_m = 0.02;
  check.temoins = [[-100,0],[0,100],[100,0]].map(([x,z],i) => {
    const p = geo.Geodesic.WGS84.Direct(36.82387,5.8898,35+Math.atan2(x,-z)*180/Math.PI,Math.hypot(x,z));
    return { id:String(i), x_m:1126+x,z_m:2126+z,lat:p.lat2,lon:p.lon2 };
  });
  const input = page.getByLabel("Témoins XY et WGS84", {exact:true});
  check.temoins[1].x_m = 1127;
  await input.setInputFiles(attachment(check));
  await page.getByText("XY · 1 hors tolérance",{exact:false}).waitFor();
  assert.ok(await button("Enregistrer le site").isDisabled());
  check.temoins[1].x_m = 1126;
  await input.setInputFiles(attachment(check));
  await page.getByText("XY · Écarts dans la tolérance",{exact:false}).waitFor();
  await page.getByText("Je confirme",{exact:false}).click();
  await grid.setInputFiles({ name:"vide.csv",mimeType:"text/csv",buffer:Buffer.from("x;z") });
  await page.getByRole("alert").waitFor();
  await page.getByText("Cotes déclarées",{exact:false}).waitFor();
  await button("Vue du dessus").click();
  await button("Tracer un axe").click();
  const canvas = page.locator("canvas");
  const box = await canvas.boundingBox();
  for (const x of [0.44,0.6]) await canvas.click({ position: { x:box.width*x, y:box.height*0.5 } });
  const result = await axis(page);
  await page.getByLabel("Campagnes en mer").setInputFiles("crates/engine/tests/fixtures/campagnes_pilote.json");
  await page.getByText("ADCP · A1").click();
  assert.match(await page.getByRole("table",{name:"Profil ADCP"}).innerText(), /-0,2/);
  const before = await canvas.screenshot();
  await button("Localiser A1").click();
  await page.getByText("A1 · position en plan").waitFor();
  assert.ok(!before.equals(await canvas.screenshot()));
  await page.getByText("Houle · H1").click();
  assert.equal(await button("Localiser H1").count(), 0);
  await page.getByText("Houle · H1").click();
  await page.getByText("Niveau · N1").click();
  await page.getByText("Série : 1 instant(s) manquant(s)",{exact:false}).waitFor();
  await page.getByText("Hors emprise · période absente").scrollIntoViewIfNeeded();
  await shot(page,"site-campaigns");
  await button("Enregistrer le site").click();
  await page.getByText("R1 · enregistré").waitFor();
  await shot(page, "site-record");
  await page.getByLabel("Nom du site").fill("Variante B");
  await button("Enregistrer la révision").click();
  await page.getByText("R2 · enregistré").waitFor();
  await button("Atlas").click();
  await page.getByTestId("atlas-map").waitFor();
  return result;
}

export async function restoreGeographicSite(page, expected) {
  const button = name => page.getByRole("button", { name, exact: true });
  await button("Sites enregistrés").click();
  const entries = page.locator(".site-entry");
  await entries.nth(1).waitFor();
  assert.equal(await entries.count(), 2);
  await shot(page, "site-history");
  await page.getByLabel("Même emprise").check();
  assert.equal(await entries.count(), 0);
  await page.getByLabel("Même emprise").uncheck();
  await page.getByLabel("Rechercher un site").fill("2026-01-02");
  await entries.filter({hasText:"Nord · R1"}).click();
  await page.locator("canvas").waitFor();
  assert.deepEqual(await axis(page), expected);
  await page.getByText("ADCP · A1").click();
  assert.match(await page.getByRole("table",{name:"Profil ADCP"}).innerText(), /0,4/);
  await page.getByText("Dans l’emprise · période partielle").waitFor();
  await page.getByTestId("check-summary").click();
  await page.getByText("XY · Écarts dans la tolérance",{exact:false}).waitFor();
  await page.getByText("Cotes déclarées",{exact:false}).waitFor();
  await page.getByLabel("Nom du site").fill("Variante C");
  await button("Enregistrer la révision").click();
  await page.getByRole("alert").filter({hasText:"périmé"}).waitFor();
  await button("Créer une copie").click();
  await page.getByText("R1 · enregistré").waitFor();
  await button("Atlas").click();
  assert.equal(await page.getByLabel("Azimut du haut (°)").inputValue(), "35");
  await button("Sites enregistrés").click();
  await entries.nth(2).waitFor();
  assert.match(await entries.first().innerText(), /Variante C/);
  await button("Fermer les sites").click();
  console.log("Site 1:1 : écarts XY et ZH, grille, axe, révisions, redémarrage, conflit et copie vérifiés.");
}
