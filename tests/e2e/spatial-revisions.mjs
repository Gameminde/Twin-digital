// Run after cargo build -p lem-engine. Uses only a temporary study directory.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { createServer } from "vite";
import { loadPlaywright, REPO_ROOT } from "./lib/e2e-helpers.mjs";

const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lem-revisions-"));
const engineBin = path.join(process.env.CARGO_TARGET_DIR || "target", "debug",
  process.platform === "win32" ? "lem-engine.exe" : "lem-engine");
let engine, server, browser;
async function stopEngine() {
  if (!engine || engine.exitCode !== null || engine.signalCode !== null) return;
  const stopped = once(engine, "exit");
  engine.kill();
  await stopped;
}
async function startEngine(port = "0") {
  engine = spawn(engineBin, ["--port", port, "--host", "127.0.0.1"], {
    env: { ...process.env, LEM_STUDIES_DIR: dir }, windowsHide: true,
    stdio: ["ignore", "ignore", "pipe"],
  });
  const lines = createInterface({ input: engine.stderr });
  const [banner] = await Promise.race([
    once(lines, "line"), once(engine, "exit").then(() => { throw Error("Engine exited"); }),
  ]);
  const url = banner.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(url, banner.toString());
  return url;
}

try {
  const base = await startEngine();
  process.env.VITE_LEM_ENGINE_URL = base;
  const { chromium, executablePath } = await loadPlaywright();
  server = await createServer({
    root: path.join(REPO_ROOT, "apps/web"), server: { host: "127.0.0.1", port: 0, strictPort: false },
    logLevel: "error",
  });
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath, args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(30000);
  page.on("requestfailed", r => {
    if (r.url().includes("/api/")) console.warn(r.url(), r.failure()?.errorText);
  });
  page.on("response", r => {
    if (r.url().includes("/api/")) console.log(r.status(), r.url());
  });
  await page.routeWebSocket("**/*", socket => socket.close());
  const button = name => page.getByRole("button", { name, exact: true });
  const history = () => page.getByTestId("open-revisions").click();
  const project = page.getByTestId("open-project-launcher-btn");
  const replay = () => page.waitForResponse(r => r.url().endsWith("/spatial-studies/replay"), {timeout: 45000});
  const read = async response => {
    assert.equal(response.status(), 200, response.url());
    const data = await response.body();
    const pos = 16 + data.readUInt32LE(4);
    const h = JSON.parse(data.subarray(16, pos));
    return { key: h.revision, data: data.subarray(pos), session: h.celeris_session_id };
  };
  await page.goto(server.resolvedUrls.local[0]);
  await page.getByTestId("site-file").setInputFiles("crates/engine/tests/fixtures/port_pilote.csv");
  await page.getByTestId("site-preview").waitFor();
  await page.getByTestId("launcher-confirm-btn").click();
  await project.click();
  await history();
  await page.getByLabel("Seuil Hm0 (m)", { exact: true }).fill("0,4");
  const first = replay();
  await button("Enregistrer l’étude").click();
  const a = await read(await first);
  assert.equal(a.key.numero, 1);
  await project.click();
  await history();
  await page.getByLabel("Seuil Hm0 (m)", { exact: true }).fill("0,25");
  const next = replay();
  await button("Enregistrer une révision").click();
  const b = await read(await next);
  assert.equal(b.key.etude_id, a.key.etude_id);
  assert.equal(b.key.numero, 2);
  assert.notEqual(a.key.sha256, b.key.sha256);
  await stopEngine();
  assert.equal(await startEngine(new URL(base).port), base);
  await page.reload();
  await history();
  const entries = page.locator(".revision-entry");
  await entries.nth(1).waitFor();
  assert.equal(await entries.count(), 2);
  assert.match(await entries.first().innerText(), /0,25 m/);
  if (process.env.LEM_REVISION_SCREENSHOT) await page.screenshot({ path: process.env.LEM_REVISION_SCREENSHOT });
  const again = replay();
  await entries.nth(1).click();
  const reloaded = await read(await again);
  assert.deepEqual(reloaded.key, a.key);
  assert.notEqual(reloaded.session, a.session);
  assert.ok(reloaded.data.equals(a.data));
  await project.click();
  await history();
  const threshold = page.getByLabel("Seuil Hm0 (m)", { exact: true });
  await threshold.fill("0,19");
  await entries.first().click();
  await button("Annuler").click();
  assert.equal(await threshold.inputValue(), "0,19");
  await button("Enregistrer une révision").click();
  await page.getByRole("alert").filter({ hasText: "périmé" }).waitFor();
  assert.deepEqual(errors, []);
  console.log("Études : sauvegarde, R2, redémarrage moteur, rejeu R1 et conflit vérifiés.");
} finally {
  await browser?.close();
  await server?.close();
  await stopEngine();
  if (path.dirname(dir) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith("lem-revisions-")) {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
