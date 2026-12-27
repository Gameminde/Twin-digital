// No engine, survey data or online tile service is needed for the atlas.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createServer, preview } from "vite";
import { loadPlaywright, REPO_ROOT } from "./lib/e2e-helpers.mjs";

let server, browser;
try {
  const { chromium, executablePath } = await loadPlaywright();
  const root = path.join(REPO_ROOT, "apps/web");
  const local = { host: "127.0.0.1", port: 0, strictPort: false };
  if (process.env.LEM_ATLAS_PREVIEW) {
    server = await preview({ root, preview: local, logLevel: "error" });
  } else {
    server = await createServer({ root, server: local, logLevel: "error" });
    await server.listen();
  }
  browser = await chromium.launch({ headless: true, executablePath });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  await page.routeWebSocket("**/*", socket => socket.close());
  await page.route("**/*", route => {
    const { hostname, pathname } = new URL(route.request().url());
    if (hostname !== "127.0.0.1" && hostname !== "localhost") {
      errors.push("Requête externe : " + hostname);
      return route.abort();
    }
    if (pathname.startsWith("/api/")) {
      if (pathname.includes("domain2d")) errors.push("Calcul au démarrage : " + pathname);
      return route.abort();
    }
    return route.continue();
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const field = name => page.getByLabel(name, { exact: true });
  const shot = async name => {
    if (process.env.LEM_ATLAS_SHOTS) await page.screenshot({ path: path.join(process.env.LEM_ATLAS_SHOTS, name + ".png") });
  };
  const loaded = async id => {
    try {
      await page.waitForFunction(id => document.querySelector('img[src="/atlas/' + id + '.webp"]')?.naturalWidth > 0, id);
    } catch (error) {
      await shot("atlas-failure");
      console.error(id, await page.locator("body").innerText(), await page.locator("img").evaluateAll(images => images.map(i => i.src)));
      throw error;
    }
  };
  await page.goto(server.resolvedUrls.local[0], { timeout: 90000 });
  await button("Réessayer").waitFor();
  assert.equal(await page.getByText("Calcul géométrique…").count(),0);
  await button("Atlas").click();
  await loaded("port");
  const sites = field("Site du catalogue");
  assert.equal(await sites.inputValue(), "djendjen");
  assert.equal(await sites.locator("option").count(), 6);
  assert.equal(await page.getByTestId("basin-viewport-3d").count(), 0);
  assert.equal(await page.locator("canvas").count(), 0);
  assert.ok(await page.locator(".atlas-fields").evaluate(el => el.scrollHeight <= el.clientHeight));
  assert.ok(await page.locator('img[src="/atlas/port.webp"]').evaluate(img => {
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.drawImage(img, 0, 0, 64, 64);
    const pixels = ctx.getImageData(0, 0, 64, 64).data;
    return new Set(pixels.filter((_,i) => i % 4 === 0)).size > 30;
  }));
  await shot("atlas");
  await button("Repères").click();
  await loaded("djendjen");
  assert.equal(await page.locator(".atlas-tag").count(), 3);
  await shot("reperes");
  await button("Littoral").click();
  await loaded("littoral");
  assert.equal(await page.locator(".atlas-tag").count(), 6);
  await shot("littoral");
  await page.locator(".atlas-tag").filter({ hasText: "Arzew" }).click();
  await loaded("arzew");
  assert.equal(await sites.inputValue(), "arzew");
  for (const [id, sheet] of [["larhat","benihaoua"],["benihaoua","benihaoua"],["bouismail","bouismail"],["alger","alger"],["djendjen","port"]]) {
    await sites.selectOption(id);
    await loaded(sheet);
  }
  const width = field("Largeur (m)");
  const bearing = field("Azimut du haut (°)");
  const save = button("Exporter en GeoJSON");
  await width.fill("5001");
  assert.ok(await save.isDisabled());
  await width.fill("1250,5");
  await bearing.fill("32");
  const lat = field("Latitude (°)");
  const original = await lat.inputValue();
  await button("Placer le centre sur la carte").click();
  await page.getByTestId("atlas-map").click({ position: { x: 450, y: 310 } });
  const placed = await lat.inputValue();
  assert.notEqual(placed, original);
  const handle = await page.locator(".atlas-origin").boundingBox();
  await page.mouse.move(handle.x + 11, handle.y + 11);
  await page.mouse.down();
  await page.mouse.move(handle.x + 50, handle.y + 50, { steps: 10 });
  await page.mouse.up();
  const moved = await lat.inputValue();
  assert.notEqual(moved, placed);
  await sites.selectOption("alger");
  await sites.selectOption("djendjen");
  assert.equal(await lat.inputValue(), moved);
  const download = page.waitForEvent("download");
  await save.click();
  const file = await download;
  assert.equal(file.suggestedFilename(), "emprise-djendjen.geojson");
  const data = JSON.parse(await readFile(await file.path(), "utf8"));
  assert.equal(data.features.length, 4);
  const polygon = data.features[0];
  assert.equal(polygon.properties.centre_lat, Number(moved));
  assert.equal(polygon.properties.largeur_m, 1250.5);
  assert.equal(polygon.properties.azimut_haut_deg_nord_vrai, 32);
  assert.equal(polygon.properties.houle_affectee, false);
  assert.deepEqual(polygon.geometry.coordinates[0][0], polygon.geometry.coordinates[0][4]);
  await page.getByTestId("atlas-project").click();
  for (const family of ["port_maritime", "littoral_plage", "station_dessalement", "barrage_hydraulique"]) {
    assert.ok(await page.getByTestId("launcher-family-" + family).isVisible());
  }
  await page.getByTestId("close-launcher-btn").click();
  assert.equal(await lat.inputValue(), moved);
  await page.getByTestId("atlas-revisions").click();
  await button("Fermer").click();
  assert.equal(await lat.inputValue(), moved);
  await button("Rétablir l’emprise initiale").click();
  assert.equal(await lat.inputValue(), original);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await loaded("port");
  await button("Recadrer la vue").click();
  await shot("atlas-wide");
  assert.deepEqual(errors, []);
  console.log("Atlas : sept fonds locaux, six secteurs, repères, édition, export et navigation vérifiés.");
} finally {
  await browser?.close();
  await server?.close();
}
