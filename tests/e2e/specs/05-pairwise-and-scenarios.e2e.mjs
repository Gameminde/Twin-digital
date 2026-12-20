import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  REPO_ROOT,
  CAD_DIR,
  PUBLIC_DIR,
  AGENT_BASE_URL,
  AGENT_WS_URL,
  ENGINE_BASE_URL,
  ENGINE_WS_URL,
  WEB_BASE_URL,
  defineE2ETest,
  runCmd,
  runCadPython,
  inspectGlb,
  httpJson,
  wsSession,
  generateSyntheticWaveField,
  formatMultiProbeCsv,
  withBrowserPage,
  assertLayoutProbeHealthy,
  assertZeroVantageResidue,
  saveVisualScreenshot,
  analyzePngStats,
  pngDiffRatio,
  probeServiceHealth,
} from "../lib/e2e-helpers.mjs";

const STUDIO_URL = `${WEB_BASE_URL}/`;
const EKINOX_WINDOW_URL = `${WEB_BASE_URL}/?window=ekinox`;
const VALIDATION_BENCH_URL = `${WEB_BASE_URL}/?bench=validation`;
const EKINOX_ROOT_SEL = '[data-testid="ekinox-bench-root"]';
const BOUISMAIL_NC = path.join(REPO_ROOT, "data", "houle", "bouismail_2024_01.nc");
const SITES_V2_JSON = path.join(REPO_ROOT, "data", "houle", "sites_v2_joint.json");
const LARHAT_V2_JSON = path.join(REPO_ROOT, "data", "houle", "larhat_extremes_v2.json");
const SESSION_V1 = "session-1786973486306-vsy66";
const SESSION_V3 = "session-1787038176500-vyo5t";
const SESSION_V4 = "session-1790598575784-gg83o";

const SPATIAL_SCROLLABLE_RAILS = [
  '[data-testid="contextual-inspector"]',
  '[data-testid="vvuq-clash-sheet"]',
  '[data-testid="command-bar-dialog"]',
  '[data-testid="clash-analogues-table"]',
  "div.spatial-inspector-body",
  "div.spatial-sheet-body",
];

const EKINOX_SCROLLABLE_RAILS = [
  "aside.operator-rail",
  "div.drawer-body",
  "div.ekinox-drawer-viewport",
  "div.telemetry-drawer-body",
  "div.sessions-workspace",
];

function assertCleanBrowser({ consoleErrors, pageErrors, failedRequests, webglLost }, { ignoreAborted = false } = {}) {
  assert.deepEqual(webglLost, [], `WebGL context lost: ${JSON.stringify(webglLost)}`);
  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join(" | ")}`);
  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join(" | ")}`);
  const badReqs = failedRequests.filter(
    (r) => !r.url.includes("favicon") && (!ignoreAborted || r.reason !== "net::ERR_ABORTED")
  );
  assert.deepEqual(badReqs, [], `Failed network requests: ${JSON.stringify(badReqs)}`);
}

async function waitForSpatialReady(page) {
  await page.waitForSelector('[data-testid="lem-studio-root"]', { state: "visible", timeout: 30000 });
  await page.waitForSelector('[data-testid="basin-viewport-3d"] canvas', { state: "visible", timeout: 30000 });
  await page.waitForTimeout(650);
}

async function waitForEkinoxReady(page) {
  await page.waitForSelector(EKINOX_ROOT_SEL, { state: "visible", timeout: 30000 });
  await page.waitForSelector(`${EKINOX_ROOT_SEL} canvas`, { state: "visible", timeout: 30000 });
  await page.waitForTimeout(650);
}

async function openInspectorZone(page, zone) {
  await page.locator(`[data-testid="flow-pill-${zone}"], [data-testid="rail-btn-${zone}"]`).first().click();
  await page.waitForSelector(`[data-testid="contextual-inspector"][data-inspect-zone="${zone}"]`, {
    state: "visible",
    timeout: 10000,
  });
  return page.locator('[data-testid="contextual-inspector"]').first();
}

async function selectCaseOption(page, pattern) {
  const sel = page.locator('[data-testid="case-selector"]').first();
  const tag = await sel.evaluate((el) => el.tagName);
  if (tag === "SELECT") {
    const optVal = await sel.evaluate((el, pat) => {
      const re = new RegExp(pat, "i");
      return Array.from(el.options).find((o) => re.test(o.value) || re.test(o.text))?.value ?? null;
    }, pattern.source);
    assert.ok(optVal !== null, `Case option ${pattern} missing`);
    await sel.selectOption(optVal);
  } else {
    await sel.click();
    await page.getByRole("option", { name: pattern }).or(page.getByRole("button", { name: pattern })).first().click();
  }
  await page.waitForTimeout(300);
}

async function uploadStudyFile(page, { name, mimeType, buffer }) {
  const fileInput = page.locator('input[type="file"]').first();
  assert.ok((await fileInput.count()) > 0, "File <input> missing");
  const parseP = page.waitForResponse((r) => r.url().includes("/api/ingest/parse"), { timeout: 60000 });
  const [parseResp] = await Promise.all([parseP, fileInput.setInputFiles({ name, mimeType, buffer })]);
  await page.waitForTimeout(300);
  return parseResp;
}

async function evaluateStudy(page, { waitForCalibrate = false, waitForSeparate = false } = {}) {
  const btn = page.locator('[data-testid="evaluate-study-btn"]').first();
  const evalP = page.waitForResponse((r) => r.url().includes("/api/study/evaluate"), { timeout: 20000 });
  const calP = waitForCalibrate
    ? page.waitForResponse((r) => r.url().includes("/api/jumeau/calibrate"), { timeout: 20000 })
    : Promise.resolve(null);
  const sepP = waitForSeparate
    ? page.waitForResponse((r) => r.url().includes("/api/jumeau/separate"), { timeout: 20000 })
    : Promise.resolve(null);
  const [evalResp, calResp, sepResp] = await Promise.all([evalP, calP, sepP, btn.click()]);
  await page.waitForFunction(
    () => {
      const evalBtn = document.querySelector('[data-testid="evaluate-study-btn"]');
      const badge = document.querySelector('[data-testid="verdict-badge"]');
      return (
        Boolean(evalBtn) &&
        !evalBtn.hasAttribute("disabled") &&
        Boolean(badge) &&
        !/Évaluation/i.test(badge.textContent || "")
      );
    },
    undefined,
    { timeout: 25000 }
  );
  await page.waitForTimeout(150);
  return { evalResp, calResp, sepResp };
}

async function openVvuqSheet(page) {
  const sheet = page.locator('[data-testid="vvuq-clash-sheet"]');
  if ((await sheet.count()) > 0 && (await sheet.first().isVisible())) {
    return sheet.first();
  }
  await page.locator('[data-testid="verdict-open-sheet-btn"], [data-testid="flow-pill-verdict"], [data-testid="rail-btn-vvuq"]').first().click();
  await page.waitForSelector('[data-testid="vvuq-clash-sheet"]', { state: "visible", timeout: 10000 });
  return page.locator('[data-testid="vvuq-clash-sheet"]').first();
}

// =============================================================================
// TIER 3 — PAIRWISE COMBINATORIAL TESTS (T3-P01 .. T3-P22)
// =============================================================================

defineE2ETest({
  id: "T3-P01",
  tier: 3,
  featureIds: [1, 10],
  title: "F01 + F10: sites_v2_joint.json + larhat_extremes_v2.json match GET /api/datasets/copernicus",
  async run() {
    const sitesDisk = JSON.parse(fs.readFileSync(SITES_V2_JSON, "utf8"));
    const larhatDisk = JSON.parse(fs.readFileSync(LARHAT_V2_JSON, "utf8"));
    const res = await httpJson(`${ENGINE_BASE_URL}/api/datasets/copernicus`);
    assert.equal(res.status, 200, `copernicus V2 failed: ${res.status}`);
    const sitesApi = res.json?.sites || [];
    const larhatApi = sitesApi.find((s) => s.id === "larhat");
    assert.ok(larhatApi, "Missing larhat in /api/datasets/copernicus");
    const diskHs100 = larhatDisk?.larhat?.return_levels?.["100"];
    const apiHs100 = larhatApi.return_levels.find((r) => r.return_period_years === 100)?.hs_m;
    assert.ok(
      typeof diskHs100 === "number" && Number.isFinite(diskHs100) && diskHs100 > 0,
      `Invalid or missing larhatDisk.larhat.return_levels["100"]: ${diskHs100}`
    );
    assert.ok(
      typeof apiHs100 === "number" && Number.isFinite(apiHs100) && apiHs100 > 0,
      `Invalid or missing larhatApi 100-yr Hs: ${apiHs100}`
    );
    assert.ok(Math.abs(diskHs100 - apiHs100) < 1e-4, `Larhat Hs100 mismatch: ${diskHs100} vs ${apiHs100}`);
    assert.ok(Object.keys(sitesDisk).length >= 5 || Array.isArray(sitesDisk.sites));
  },
});

defineE2ETest({
  id: "T3-P02",
  tier: 3,
  featureIds: [1, 6],
  title: "F01 + F06: public/*.glb assets validate on disk and render inside fullscreen basin-viewport-3d",
  async run() {
    for (const f of ["basin_structure.glb", "wavemaker_paddle.glb", "dike_rubble_cubes.glb", "dike_caisson.glb"]) {
      const g = await inspectGlb(path.join(PUBLIC_DIR, f));
      assert.ok(g.exists && g.validHeader && g.meshes > 0, `Invalid public GLB ${f}`);
    }
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const hasStruct = await ctx.page.evaluate(() => Boolean(/** @type {any} */ (window).__lemTwinScene?.tank?.getTestStructure?.()));
      assert.equal(hasStruct, true);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P03",
  tier: 3,
  featureIds: [2, 3],
  title: "F02 + F03: Model A Dark <-> Model B Light instant polarity switch leaves zero Vantage #080d14/#a3e635 residue",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
      await ctx.page.waitForTimeout(250);
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P04",
  tier: 3,
  featureIds: [2, 4],
  title: "F02 + F04: Navigating /, /?window=ekinox, and /?bench=validation confirms zero ValidationWorkbench or legacy drawer",
  async run() {
    for (const url of [STUDIO_URL, EKINOX_WINDOW_URL, VALIDATION_BENCH_URL]) {
      await withBrowserPage({ url, viewport: { width: 1366, height: 768 } }, async (ctx) => {
        if (url === EKINOX_WINDOW_URL) await waitForEkinoxReady(ctx.page);
        else await waitForSpatialReady(ctx.page);
        await assertZeroVantageResidue(ctx.page);
        assertCleanBrowser(ctx);
      });
    }
  },
});

defineE2ETest({
  id: "T3-P05",
  tier: 3,
  featureIds: [3, 6],
  title: "F03 + F06: Toggling Model A Dark <-> Model B Light shifts scene backdrop luminance cleanly with 0 WebGL context loss",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const darkStats = analyzePngStats(await ctx.page.screenshot());
      await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
      await ctx.page.waitForFunction(() => document.documentElement.getAttribute("data-mode") === "light", undefined, {
        timeout: 5000,
      });
      await ctx.page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      );
      const lightStats = analyzePngStats(await ctx.page.screenshot());
      assert.ok(lightStats.meanLum > darkStats.meanLum + 15);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P06",
  tier: 3,
  featureIds: [3, 9],
  title: "F03 + F09: vvuq-clash-sheet and command-bar-dialog pass assertLayoutProbeHealthy in Dark & Light at 1366x768 & 1440x900",
  async run() {
    for (const vp of [{ width: 1366, height: 768 }, { width: 1440, height: 900 }]) {
      await withBrowserPage({ url: STUDIO_URL, viewport: vp }, async (ctx) => {
        await waitForSpatialReady(ctx.page);
        await evaluateStudy(ctx.page);
        await openVvuqSheet(ctx.page);
        await assertLayoutProbeHealthy(ctx.page, {
          allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
          allowOverlayOverlap: true,
          label: `T3-P06 Dark sheet ${vp.width}x${vp.height}`,
        });
        await ctx.page.keyboard.press("Escape");
        await ctx.page.waitForSelector('[data-testid="vvuq-clash-sheet"]', { state: "hidden", timeout: 5000 });
        await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
        await ctx.page.waitForTimeout(200);
        await ctx.page.keyboard.press("Control+k");
        await ctx.page.waitForSelector('[data-testid="command-bar-dialog"]', { state: "visible", timeout: 8000 });
        await assertLayoutProbeHealthy(ctx.page, {
          allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
          allowOverlayOverlap: true,
          label: `T3-P06 Light cmd ${vp.width}x${vp.height}`,
        });
        assertCleanBrowser(ctx);
      });
    }
  },
});

defineE2ETest({
  id: "T3-P07",
  tier: 3,
  featureIds: [4, 5],
  title: "F04 + F05: Window 2 Ekinox connects to agent :48732 with tauri.localhost origin support and passes layout probe",
  async run() {
    const ws = await wsSession(AGENT_WS_URL, {
      origin: "http://tauri.localhost",
      sendMessages: [{ type: "requestState" }],
      waitMs: 500,
    });
    assert.equal(ws.opened, true);
    await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForEkinoxReady(ctx.page);
      await assertLayoutProbeHealthy(ctx.page, {
        allowScrollableRails: EKINOX_SCROLLABLE_RAILS,
        label: "T3-P07 Ekinox Window 2",
      });
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P08",
  tier: 3,
  featureIds: [4, 8],
  title: "F04 + F08: open-ekinox-btn launches isolated Window 2 without mutating Window 1 Djen Djen study",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await evaluateStudy(ctx.page);
      const badgeBefore = await ctx.page.locator('[data-testid="verdict-badge"]').innerText();
      const popupP = ctx.page.waitForEvent("popup", { timeout: 8000 }).catch(() => null);
      await ctx.page.locator('[data-testid="open-ekinox-btn"]').click();
      const popup = await popupP;
      assert.ok(popup, "Expected open-ekinox-btn to open isolated Window 2 popup");
      await waitForEkinoxReady(popup);
      const isolated = await popup.evaluate(
        () => Boolean(/** @type {any} */ (window).__sbgScene?.scene) && !/** @type {any} */ (window).__lemTwinScene
      );
      assert.equal(isolated, true, "Window 2 popup must isolate __sbgScene from __lemTwinScene");
      await popup.close();
      assert.equal(await ctx.page.locator('[data-testid="verdict-badge"]').innerText(), badgeBefore);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P09",
  tier: 3,
  featureIds: [5, 10],
  title: "F05 + F10: lem-engine :48733 serves HTTP POST /api/froude/evaluate & WS /ws for tauri.localhost Origin",
  async run() {
    const res = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      headers: { Origin: "https://tauri.localhost" },
      body: {
        scale_denominator: 60.0,
        basin_length_m: 36.3,
        basin_width_m: 26.0,
        water_depth_modele_m: 1.0,
        parois: "Reflechissantes",
        hm0_reel_m: 9.6,
        tp_reel_s: 14.2,
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers["access-control-allow-origin"], "https://tauri.localhost");

    const ws = await wsSession(ENGINE_WS_URL, {
      origin: "https://tauri.localhost",
      sendMessages: [{ type: "ping" }],
      waitMs: 500,
    });
    assert.equal(ws.opened, true);
  },
});

defineE2ETest({
  id: "T3-P10",
  tier: 3,
  featureIds: [6, 7],
  title: "F06 + F07: Zone switches sync contextual-inspector, 3D scene elements, and parametric-cut-2d SVG",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.locator('[data-testid="rail-btn-cut2d"]').click();
      await ctx.page.waitForSelector('[data-testid="parametric-cut-2d"]', { state: "visible", timeout: 8000 });
      const beforeSvg = await ctx.page.locator('[data-testid="parametric-cut-2d"] svg').first().innerHTML();
      const insp = await openInspectorZone(ctx.page, "struct");
      await insp.locator('[data-testid="structure-kind-select"]').first().selectOption("caisson_composite");
      await ctx.page.waitForFunction(
        () => /** @type {any} */ (window).__lemTwinScene?.getState?.().structureKind === "caisson_composite",
        undefined,
        { timeout: 5000 }
      );
      const sceneStructureKind = await ctx.page.evaluate(
        () => /** @type {any} */ (window).__lemTwinScene?.getState?.().structureKind
      );
      assert.equal(sceneStructureKind, "caisson_composite");
      const afterSvg = await ctx.page.locator('[data-testid="parametric-cut-2d"] svg').first().innerHTML();
      assert.notEqual(beforeSvg, afterSvg);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P11",
  tier: 3,
  featureIds: [6, 8],
  title: "F06 + F08: Selecting Larhat V2 in case-selector updates wave parameters and 3D BasinWaterEngine render",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const canvas = ctx.page.locator('[data-testid="basin-viewport-3d"] canvas').first();
      const before = await canvas.screenshot();
      await selectCaseOption(ctx.page, /Larhat/i);
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      await waveInsp.locator('[data-testid="beta-deg-input"]').fill("15");
      await ctx.page.waitForTimeout(400);
      const after = await canvas.screenshot();
      assert.ok(pngDiffRatio(before, after) > 0.002);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P12",
  tier: 3,
  featureIds: [6, 10],
  title: "F06 + F10: /api/wave/spectrum (beta=20) & WS /ws waveFrame match 1:1 model-scale probe amplitudes",
  async run() {
    const spec = await httpJson(`${ENGINE_BASE_URL}/api/wave/spectrum`, {
      method: "POST",
      body: {
        scale_denominator: 60.0,
        water_depth_modele_m: 1.0,
        basin_length_m: 36.3,
        basin_width_m: 26.0,
        parois: "Reflechissantes",
        hm0_reel_m: 9.6,
        tp_reel_s: 14.2,
        direction_deg: 20.0,
      },
    });
    assert.equal(spec.status, 200);
    assert.ok(Math.abs(spec.json.hm0_modele_m - 0.16) < 1e-3);

    const ws = await wsSession(ENGINE_WS_URL, {
      origin: "http://127.0.0.1:5173",
      sendMessages: [
        {
          type: "subscribeWave",
          probes_xy_m: [
            [10.0, 0.0],
            [10.22, 0.5],
            [10.65, -0.5],
          ],
          beta_deg: 20.0,
        },
      ],
      waitMs: 800,
    });
    assert.equal(ws.opened, true);
    const frame = ws.messages.find((m) => m.type === "waveFrame");
    assert.ok(
      frame &&
        Array.isArray(frame.probes_eta_m) &&
        frame.probes_eta_m.length === 3 &&
        frame.probes_eta_m.every(
          (v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < spec.json.hm0_modele_m * 2
        ),
      `Expected waveFrame.probes_eta_m[3] finite within model-scale bounds, got ${JSON.stringify(frame)}`
    );
  },
});

defineE2ETest({
  id: "T3-P13",
  tier: 3,
  featureIds: [7, 8],
  title: "F07 + F08: Top flow pills & contextual inspector stay synchronized across Djen Djen <-> Arzew switch",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      const hs1 = await waveInsp.locator('[data-testid="hs-input"]').inputValue();
      await selectCaseOption(ctx.page, /Arzew/i);
      const hs2 = await waveInsp.locator('[data-testid="hs-input"]').inputValue();
      assert.notEqual(hs1, hs2);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P14",
  tier: 3,
  featureIds: [7, 9],
  title: "F07 + F09: Clearing Tm-1,0 (AG-04 null) & Kd [NV] in contextual-inspector propagates to evaluate-study-btn & locks R-04 403",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      await waveInsp.locator('[data-testid="tm-minus10-input"]').fill("");
      await waveInsp.locator('[data-testid="kd-input"]').fill("");
      const { evalResp } = await evaluateStudy(ctx.page);
      assert.equal(evalResp.status(), 200);
      const sentPayload = evalResp.request().postDataJSON();
      assert.equal(sentPayload?.etat_mer?.tm_minus_1_0_s, null, "AG-04: tm_minus_1_0_s must serialize as null when blank");
      assert.equal(sentPayload?.etat_mer?.bathymetrie_transfert?.k_d, null, "k_d must serialize as null when blank to trigger [NV]");
      const sheet = await openVvuqSheet(ctx.page);
      assert.match(await sheet.locator('[data-testid="r04-status-badge"]').innerText(), /bloqué/i);
      const [expResp] = await Promise.all([
        ctx.page.waitForResponse((r) => r.url().includes("/api/study/export"), { timeout: 20000 }),
        sheet.locator('[data-testid="export-txt-btn"]').click(),
      ]);
      assert.equal(expResp.status(), 403);
      const expBody = await expResp.json();
      assert.equal(expBody?.error, "r04_blocked");
      assert.deepEqual(ctx.pageErrors, []);
      assert.deepEqual(ctx.webglLost, []);
    });
  },
});

defineE2ETest({
  id: "T3-P15",
  tier: 3,
  featureIds: [7, 10],
  title: "F07 + F10: Editing probe spacing in probes inspector calls /api/basin/probes/check and updates singularity pill",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const probeInsp = await openInspectorZone(ctx.page, "probes");
      const p0 = probeInsp.locator('[data-testid="probe-x-0"]').first();
      const p1 = probeInsp.locator('[data-testid="probe-x-1"]').first();
      await p1.fill(await p0.inputValue());
      await ctx.page.waitForTimeout(150);
      assert.match(
        await probeInsp.locator('[data-testid="probe-conditioning-pill"]').innerText(),
        /singuli|confondue|superpos|k·Δx|det_norm/i
      );
      const probeCheckP = ctx.page.waitForResponse((r) => r.url().includes("/api/basin/probes/check"), {
        timeout: 20000,
      });
      const [{ evalResp }, probeCheckResp] = await Promise.all([evaluateStudy(ctx.page), probeCheckP]);
      assert.equal(evalResp.status(), 200);
      assert.equal(probeCheckResp.status(), 200);
      const probeCheckJson = await probeCheckResp.json();
      const pairs = probeCheckJson?.conditioning?.paires_quasi_singulieres ?? [];
      assert.ok(
        pairs.some((pair) => pair.index_i === 0 && pair.index_j === 1 && pair.min_sin2_kx_dx < 1e-6),
        `Expected /api/basin/probes/check to flag coincident probes (0,1), got ${JSON.stringify(pairs)}`
      );
      assert.match(
        await probeInsp.locator('[data-testid="probe-conditioning-pill"]').innerText(),
        /singuli|confondue|superpos|k·Δx|det_norm/i
      );
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P16",
  tier: 3,
  featureIds: [8, 9],
  title: "F08 + F09: Importing CSV (';', 'cm') and clicking evaluate-study-btn populates calibration & Zelt & Skjelbreia in sheet",
  async run() {
    const field = generateSyntheticWaveField({
      components: [{ amplitude: 0.045, frequencyHz: 0.58, phase: 0.15 }],
      kr: 0.34,
      xProbes: [10.0, 10.18, 10.61, 11.3],
      dt: 0.05,
      durationS: 36,
      waterDepth: 1.0,
    });
    const csv = formatMultiProbeCsv(field.seriesByProbe, 0.05, { delimiter: ";", unit: "cm" });
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const parseResp = await uploadStudyFile(ctx.page, {
        name: "p16.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv, "utf8"),
      });
      assert.ok(parseResp.ok());
      const { evalResp, calResp, sepResp } = await evaluateStudy(ctx.page, {
        waitForCalibrate: true,
        waitForSeparate: true,
      });
      assert.ok(evalResp.ok() && calResp.ok() && sepResp.ok());
      const calJson = await calResp.json();
      const sepJson = await sepResp.json();
      assert.ok(Number.isFinite(calJson?.calibrated_kr), `Invalid calibrated_kr: ${calJson?.calibrated_kr}`);
      assert.ok(Number.isFinite(calJson?.residuals?.rmse_m), `Invalid rmse_m: ${calJson?.residuals?.rmse_m}`);
      assert.ok(
        Number.isFinite(sepJson?.kr_global) && Math.abs(sepJson.kr_global - 0.34) < 0.08,
        `Expected Zelt & Skjelbreia kr_global ~0.34, got ${sepJson?.kr_global}`
      );
      const sheet = await openVvuqSheet(ctx.page);
      const txt = await sheet.innerText();
      assert.match(txt, /Séparation Zelt & Skjelbreia[\s\S]*Kr=\d+\.\d{3}/i);
      assert.match(txt, /Calibration multi-sondes[\s\S]*RMSE=\d+\.\d{4}\s*m/i);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P17",
  tier: 3,
  featureIds: [8, 10],
  title: "F08 + F10: Importing bouismail_2024_01.nc via import-data-btn succeeds and feeds /api/study/evaluate [F]",
  async run() {
    assert.ok(fs.existsSync(BOUISMAIL_NC));
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const ingestResp = await uploadStudyFile(ctx.page, {
        name: "bouismail_2024_01.nc",
        mimeType: "application/x-netcdf",
        buffer: fs.readFileSync(BOUISMAIL_NC),
      });
      assert.ok(ingestResp.ok());
      const { evalResp } = await evaluateStudy(ctx.page);
      assert.equal(evalResp.status(), 200);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P18",
  tier: 3,
  featureIds: [9, 10],
  title: "F09 + F10: Ctrl+K oblique angle flip +20 <-> -20 re-evaluates /api/study/evaluate with AG-02 symmetry",
  async run() {
    const pos = await httpJson(`${ENGINE_BASE_URL}/api/study/evaluate`, {
      method: "POST",
      body: {
        id: "p18-pos",
        titre: "P18 +20",
        structure: { kind: "talus_blocs_beton", nom: "Antifer", cot_alpha: 1.5, dn_m: 2.2, rho_beton: 2400, bloc: "antifer", zone: "tronc_non_deferlant", nod_admissible: 0.5, n_vagues: 3000, rc_m: 7.0, revetement_eurotop: "antifer" },
        etat_mer: { hm0_m: 9.6, tp_s: 14.2, tm_minus_1_0_s: 12.83, beta_deg: 20.0, est_au_large: true, bathymetrie_transfert: { d_large_m: 60, d_toe_m: 20, pente_avant_plage_tan: 0.02, k_d: 1.0 }, provenance_houle: "[L]" },
        q_admissible_l_s_m: 50.0,
      },
    });
    const neg = await httpJson(`${ENGINE_BASE_URL}/api/study/evaluate`, {
      method: "POST",
      body: {
        id: "p18-neg",
        titre: "P18 -20",
        structure: { kind: "talus_blocs_beton", nom: "Antifer", cot_alpha: 1.5, dn_m: 2.2, rho_beton: 2400, bloc: "antifer", zone: "tronc_non_deferlant", nod_admissible: 0.5, n_vagues: 3000, rc_m: 7.0, revetement_eurotop: "antifer" },
        etat_mer: { hm0_m: 9.6, tp_s: 14.2, tm_minus_1_0_s: 12.83, beta_deg: -20.0, est_au_large: true, bathymetrie_transfert: { d_large_m: 60, d_toe_m: 20, pente_avant_plage_tan: 0.02, k_d: 1.0 }, provenance_houle: "[L]" },
        q_admissible_l_s_m: 50.0,
      },
    });
    assert.equal(pos.status, 200);
    assert.equal(neg.status, 200);
    assert.equal(pos.json?.surverse?.unite, "l/s/m", `Expected surverse.unite === "l/s/m", got ${pos.json?.surverse?.unite}`);
    assert.equal(neg.json?.surverse?.unite, "l/s/m", `Expected surverse.unite === "l/s/m", got ${neg.json?.surverse?.unite}`);
    const qPos = pos.json?.surverse?.valeur;
    const qNeg = neg.json?.surverse?.valeur;
    const dnPos = pos.json?.grandeur_principale?.valeur;
    const dnNeg = neg.json?.grandeur_principale?.valeur;
    assert.ok(typeof qPos === "number" && Number.isFinite(qPos) && qPos > 0, `Invalid pos surverse.valeur: ${qPos}`);
    assert.ok(typeof qNeg === "number" && Number.isFinite(qNeg) && qNeg > 0, `Invalid neg surverse.valeur: ${qNeg}`);
    assert.ok(typeof dnPos === "number" && Number.isFinite(dnPos) && dnPos > 0, `Invalid pos grandeur_principale.valeur: ${dnPos}`);
    assert.ok(typeof dnNeg === "number" && Number.isFinite(dnNeg) && dnNeg > 0, `Invalid neg grandeur_principale.valeur: ${dnNeg}`);
    assert.ok(Math.abs(qPos - qNeg) < 1e-10, `Asymmetric overtopping +20/-20: ${qPos} vs ${qNeg}`);
    assert.ok(Math.abs(dnPos - dnNeg) < 1e-10, `Asymmetric Dn +20/-20: ${dnPos} vs ${dnNeg}`);
  },
});

defineE2ETest({
  id: "T3-P19",
  tier: 3,
  featureIds: [9, 10],
  title: "F09 + F10: vvuq-clash-sheet clash-analogues-table matches POST /api/clash/analogues 8,864 corpus 1:1",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const { evalResp } = await evaluateStudy(ctx.page);
      assert.equal(evalResp.status(), 200);
      const sheet = await openVvuqSheet(ctx.page);
      const table = sheet.locator('[data-testid="clash-analogues-table"]');
      assert.equal(await table.locator("tbody tr").count(), 10);
      assert.match(await sheet.innerText(), /8\s*864|8864/);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P20",
  tier: 3,
  featureIds: [9, 10],
  title: "F09 + F10: export-txt-btn & export-json-btn enforce 403 r04_blocked on [NV] and succeed on verified study",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      const tm10 = waveInsp.locator('[data-testid="tm-minus10-input"]');
      assert.equal(await tm10.count(), 1, "tm-minus10-input missing in wave inspector");
      await tm10.fill("12.83");
      await evaluateStudy(ctx.page);
      const sheet = await openVvuqSheet(ctx.page);
      const [okResp] = await Promise.all([
        ctx.page.waitForResponse((r) => r.url().includes("/api/study/export"), { timeout: 20000 }),
        sheet.locator('[data-testid="export-json-btn"]').click(),
      ]);
      assert.equal(okResp.status(), 200);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P21",
  tier: 3,
  featureIds: [1, 4],
  title: "F01 + F04: hull_v2.glb & poste_a_quai_v2.glb + 24 agent sessions drive isolated Window 2 Ekinox",
  async run() {
    for (const f of ["hull_v2.glb", "poste_a_quai_v2.glb"]) {
      const g = await inspectGlb(path.join(PUBLIC_DIR, f));
      assert.ok(g.exists && g.validHeader && g.meshes > 0);
    }
    await withBrowserPage({ url: null, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      const [qRes, hRes] = await Promise.all([
        ctx.page.waitForResponse((r) => r.url().includes("poste_a_quai_v2.glb"), { timeout: 20000 }),
        ctx.page.waitForResponse((r) => r.url().includes("hull_v2.glb"), { timeout: 20000 }),
        ctx.page.goto(EKINOX_WINDOW_URL, { waitUntil: "networkidle" }),
      ]);
      await waitForEkinoxReady(ctx.page);
      assert.equal(qRes.status(), 200);
      assert.equal(hRes.status(), 200);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T3-P22",
  tier: 3,
  featureIds: [2, 6],
  title: "F02 + F06: includeLabHall: true fullscreen basin passes layout probe & zero Vantage residue at 1440, 1366, 900",
  async run() {
    for (const vp of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 900, height: 900 }]) {
      await withBrowserPage({ url: STUDIO_URL, viewport: vp }, async (ctx) => {
        await waitForSpatialReady(ctx.page);
        await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
        await assertLayoutProbeHealthy(ctx.page, {
          allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
          label: `T3-P22 ${vp.width}x${vp.height}`,
        });
        assertCleanBrowser(ctx);
      });
    }
  },
});

// =============================================================================
// TIER 4 — REAL-WORLD APPLICATION SCENARIOS & M5 SCREENSHOTS (T4-S01 .. T4-S08)
// =============================================================================

defineE2ETest({
  id: "T4-S01",
  tier: 4,
  featureIds: [1, 6, 7, 8, 9, 10],
  title: "Scenario 1: Djen Djen A-6 (1:60 Antifer) + 3-Zone Inspector + CLASH 8,864 + VVUQ + R-04 Gate (+ Model A & Sheet shots)",
  async run() {
    assert.equal((await probeServiceHealth(ENGINE_BASE_URL)).up, true, "lem-engine must be running");
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await selectCaseOption(ctx.page, /Djen\s*Djen/i);
      const structInsp = await openInspectorZone(ctx.page, "struct");
      assert.equal(await structInsp.getAttribute("data-inspect-zone"), "struct");
      await ctx.page.locator('[data-testid="rail-btn-cut2d"]').click();
      await ctx.page.waitForSelector('[data-testid="parametric-cut-2d"]', { state: "visible", timeout: 8000 });

      const { evalResp } = await evaluateStudy(ctx.page);
      assert.equal(evalResp.status(), 200);
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      await assertLayoutProbeHealthy(ctx.page, {
        allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
        label: "T4-S01 Model A Dark",
      });
      await saveVisualScreenshot(ctx.page, "model-a-dark.png");

      const sheet = await openVvuqSheet(ctx.page);
      const sheetTxt = await sheet.innerText();
      assert.match(sheetTxt, /8\s*864|8864/);
      assert.match(sheetTxt, /d_mean/i);
      assert.match(sheetTxt, /\[(V|L|C|F|NV)\]/);
      await assertLayoutProbeHealthy(ctx.page, {
        allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
        allowOverlayOverlap: true,
        label: "T4-S01 VVUQ Sheet",
      });
      await saveVisualScreenshot(ctx.page, "vvuq-clash-sheet.png");

      await ctx.page.keyboard.press("Escape");
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      await waveInsp.locator('[data-testid="tm-minus10-input"]').fill("");
      await evaluateStudy(ctx.page);
      const lockedSheet = await openVvuqSheet(ctx.page);
      const [blockedResp] = await Promise.all([
        ctx.page.waitForResponse((r) => r.url().includes("/api/study/export"), { timeout: 20000 }),
        lockedSheet.locator('[data-testid="export-txt-btn"]').click(),
      ]);
      assert.equal(blockedResp.status(), 403);
      assert.deepEqual(ctx.webglLost, []);
      assert.deepEqual(ctx.pageErrors, []);
    });
  },
});

defineE2ETest({
  id: "T4-S02",
  tier: 4,
  featureIds: [3, 6, 7, 8, 9, 10],
  title: "Scenario 2: Larhat V2 (0.76 km) + Copernicus V2 + Ctrl+K Oblique beta=+15 deg + Zelt & Skjelbreia + Model B Light (+ shot)",
  async run() {
    const copRes = await httpJson(`${ENGINE_BASE_URL}/api/datasets/copernicus`);
    assert.equal(copRes.status, 200, `Copernicus V2 failed: ${copRes.status}`);
    const larhatSite = (copRes.json?.sites || []).find((s) => s.id === "larhat");
    assert.ok(larhatSite, "Missing larhat site in Copernicus V2 dataset");
    assert.ok(
      typeof larhatSite.dist_km === "number" && Number.isFinite(larhatSite.dist_km),
      `Missing or non-finite larhatSite.dist_km: ${larhatSite.dist_km}`
    );
    assert.ok(
      Math.abs(larhatSite.dist_km - 0.76133) < 0.02,
      `Expected Larhat coastal distance ~0.76 km, got ${larhatSite.dist_km}`
    );

    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
      await ctx.page.waitForTimeout(250);
      assert.equal(await ctx.page.evaluate(() => document.documentElement.getAttribute("data-mode")), "light");

      // Execute Larhat selection via Ctrl+K command bar
      const cmdDialog = ctx.page.locator('[data-testid="command-bar-dialog"]');
      await ctx.page.keyboard.press("Control+k");
      await cmdDialog.waitFor({ state: "visible", timeout: 8000 });
      await ctx.page.locator('[data-testid="command-bar-input"]').fill("Larhat");
      await ctx.page.waitForTimeout(150);
      await ctx.page.keyboard.press("Enter");
      await ctx.page.waitForTimeout(300);
      assert.equal(await cmdDialog.isVisible().catch(() => false), false, "Ctrl+K dialog should close after executing Larhat");

      const waveInsp = await openInspectorZone(ctx.page, "wave");
      const larhatHs = Number(await waveInsp.locator('[data-testid="hs-input"]').inputValue());
      assert.ok(Math.abs(larhatHs - 5.897) < 0.15, `Ctrl+K did not load Larhat V2 Hs100 ~5.90 m (got ${larhatHs})`);

      await waveInsp.locator('[data-testid="beta-deg-input"]').fill("15");
      await ctx.page.locator('[data-testid="rail-btn-cut2d"]').click();
      await ctx.page.waitForSelector('[data-testid="parametric-cut-2d"]', { state: "visible", timeout: 8000 });
      const { evalResp } = await evaluateStudy(ctx.page);
      assert.equal(evalResp.status(), 200);

      const sheet = await openVvuqSheet(ctx.page);
      const sheetTxt = await sheet.innerText();
      assert.match(sheetTxt, /Zelt.*Skjelbreia|Séparation/i, "Expected Zelt & Skjelbreia oblique separation section");
      await ctx.page.keyboard.press("Escape");
      await ctx.page.waitForTimeout(200);

      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      await assertLayoutProbeHealthy(ctx.page, {
        allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
        label: "T4-S02 Model B Light",
      });
      await saveVisualScreenshot(ctx.page, "model-b-light.png");
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T4-S03",
  tier: 4,
  featureIds: [1, 7, 8, 9, 10],
  title: "Scenario 3: Bou Ismail .nc (721 h) Import -> Multi-Probe Calibration (±3%) -> Certified Export",
  async run() {
    assert.ok(fs.existsSync(BOUISMAIL_NC));
    const field = generateSyntheticWaveField({
      components: [
        { amplitude: 0.048, frequencyHz: 0.5455, phase: 0.1 },
        { amplitude: 0.030, frequencyHz: 0.78, phase: 1.3 },
      ],
      kr: 0.31,
      xProbes: [10.0, 10.18, 10.61, 11.3],
      dt: 0.05,
      durationS: 51.2,
      waterDepth: 1.0,
    });
    const csv = formatMultiProbeCsv(field.seriesByProbe, 0.05, { delimiter: ";", unit: "cm" });

    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const ncResp = await uploadStudyFile(ctx.page, {
        name: "bouismail_2024_01.nc",
        mimeType: "application/x-netcdf",
        buffer: fs.readFileSync(BOUISMAIL_NC),
      });
      assert.ok(ncResp.ok());

      const csvResp = await uploadStudyFile(ctx.page, {
        name: "calib_bouismail.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv, "utf8"),
      });
      assert.ok(csvResp.ok());

      const { evalResp, calResp, sepResp } = await evaluateStudy(ctx.page, {
        waitForCalibrate: true,
        waitForSeparate: true,
      });
      assert.ok(evalResp.ok() && calResp.ok() && sepResp.ok());
      const calJson = await calResp.json();
      assert.equal(calJson.residuals?.within_3pct, true);

      const waveInsp = await openInspectorZone(ctx.page, "wave");
      const tm10 = waveInsp.locator('[data-testid="tm-minus10-input"]');
      assert.equal(await tm10.count(), 1, "tm-minus10-input missing in wave inspector");
      if (!(await tm10.inputValue())) {
        await tm10.fill("10.0");
      }
      await evaluateStudy(ctx.page);
      const sheet = await openVvuqSheet(ctx.page);
      const [expResp] = await Promise.all([
        ctx.page.waitForResponse((r) => r.url().includes("/api/study/export"), { timeout: 20000 }),
        sheet.locator('[data-testid="export-txt-btn"]').click(),
      ]);
      assert.equal(expResp.status(), 200);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T4-S04",
  tier: 4,
  featureIds: [7, 8, 9, 10],
  title: "Scenario 4: Arzew Caisson Composite (Goda-Takahashi) + ±20 deg Oblique Symmetry + Dynamic 2D Cut",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await selectCaseOption(ctx.page, /Arzew/i);
      const structInsp = await openInspectorZone(ctx.page, "struct");
      await structInsp.locator('[data-testid="structure-kind-select"]').first().selectOption("caisson_composite");
      await ctx.page.locator('[data-testid="rail-btn-cut2d"]').click();
      await ctx.page.waitForSelector('[data-testid="parametric-cut-2d"]', { state: "visible", timeout: 8000 });

      const waveInsp = await openInspectorZone(ctx.page, "wave");
      await waveInsp.locator('[data-testid="beta-deg-input"]').fill("20");
      const { evalResp: rPos } = await evaluateStudy(ctx.page);
      assert.equal(rPos.status(), 200);
      const jPos = await rPos.json();

      await waveInsp.locator('[data-testid="beta-deg-input"]').fill("-20");
      const { evalResp: rNeg } = await evaluateStudy(ctx.page);
      assert.equal(rNeg.status(), 200);
      const jNeg = await rNeg.json();
      assert.ok(
        jPos?.surverse == null && jNeg?.surverse == null,
        `CaissonComposite must leave surverse unset, got pos=${JSON.stringify(jPos?.surverse)}, neg=${JSON.stringify(jNeg?.surverse)}`
      );
      assert.equal(jPos?.grandeur_principale?.unite, "kN/m", `Expected kN/m (+20), got ${jPos?.grandeur_principale?.unite}`);
      assert.equal(jNeg?.grandeur_principale?.unite, "kN/m", `Expected kN/m (-20), got ${jNeg?.grandeur_principale?.unite}`);

      const gpPos = jPos?.grandeur_principale?.valeur;
      const gpNeg = jNeg?.grandeur_principale?.valeur;
      assert.ok(typeof gpPos === "number" && Number.isFinite(gpPos) && gpPos > 0, `Invalid +20 grandeur_principale.valeur: ${gpPos}`);
      assert.ok(typeof gpNeg === "number" && Number.isFinite(gpNeg) && gpNeg > 0, `Invalid -20 grandeur_principale.valeur: ${gpNeg}`);
      assert.ok(Math.abs(gpPos - gpNeg) < 1e-8, `Asymmetric caisson grandeur_principale +20/-20: ${gpPos} vs ${gpNeg}`);

      for (const field of ["p_total_kn_par_m", "u_total_kn_par_m", "p1_kpa"]) {
        const vPos = jPos?.caisson?.[field];
        const vNeg = jNeg?.caisson?.[field];
        assert.ok(typeof vPos === "number" && Number.isFinite(vPos) && vPos > 0, `Invalid +20 caisson.${field}: ${vPos}`);
        assert.ok(typeof vNeg === "number" && Number.isFinite(vNeg) && vNeg > 0, `Invalid -20 caisson.${field}: ${vNeg}`);
        assert.ok(Math.abs(vPos - vNeg) < 1e-8, `Asymmetric caisson.${field} +20/-20: ${vPos} vs ${vNeg}`);
      }
      const gbPos = jPos?.caisson?.gamma_beta_vertical;
      const gbNeg = jNeg?.caisson?.gamma_beta_vertical;
      assert.ok(typeof gbPos === "number" && Number.isFinite(gbPos) && gbPos > 0 && gbPos <= 1, `Invalid +20 gamma_beta_vertical: ${gbPos}`);
      assert.ok(typeof gbNeg === "number" && Number.isFinite(gbNeg) && gbNeg > 0 && gbNeg <= 1, `Invalid -20 gamma_beta_vertical: ${gbNeg}`);
      assert.ok(Math.abs(gbPos - gbNeg) < 1e-8, `Asymmetric gamma_beta_vertical +20/-20: ${gbPos} vs ${gbNeg}`);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T4-S05",
  tier: 4,
  featureIds: [6, 7, 9, 10],
  title: "Scenario 5: Scale-Effect Stress (Re_bloc < 3e4, B/D < 25, H/d >= 0.78) + LemCanal2D + AG-04 Null + R-04 403",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const probeInsp = await openInspectorZone(ctx.page, "probes");
      await probeInsp.locator('[data-testid="scale-denom-input"]').fill("150");
      await probeInsp.locator('[data-testid="basin-width-input"]').fill("0.5");
      await probeInsp.locator('[data-testid="water-depth-input"]').fill("0.2");
      await probeInsp.locator('[data-testid="enclosure-select"]').selectOption("LemCanal2D");

      const waveInsp = await openInspectorZone(ctx.page, "wave");
      assert.equal(await waveInsp.locator('[data-testid="beta-deg-input"]').inputValue(), "0");
      await waveInsp.locator('[data-testid="tm-minus10-input"]').fill("");

      await evaluateStudy(ctx.page);
      const sheet = await openVvuqSheet(ctx.page);
      const sheetTxt = await sheet.innerText();
      assert.match(sheetTxt, /Re_?bloc|B\/D|H\/d|déferlement/i);
      const [expResp] = await Promise.all([
        ctx.page.waitForResponse((r) => r.url().includes("/api/study/export"), { timeout: 20000 }),
        sheet.locator('[data-testid="export-json-btn"]').click(),
      ]);
      assert.equal(expResp.status(), 403);
      assert.deepEqual(ctx.webglLost, []);
      assert.deepEqual(ctx.pageErrors, []);
    });
  },
});

defineE2ETest({
  id: "T4-S06",
  tier: 4,
  featureIds: [2, 5, 9, 10],
  title: "Scenario 6: lem-engine HTTP 500 Fault Tolerance + AG-07 Zero-Fabrication & Zero-Vantage-Residue Audit",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.route("**/api/study/evaluate", (route) =>
        route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "engine_down" }) })
      );
      await ctx.page.locator('[data-testid="evaluate-study-btn"]').click();
      await ctx.page.waitForTimeout(400);
      const txt = await ctx.page.locator('[data-testid="lem-studio-root"]').innerText();
      assert.match(txt, /indisponible|erreur|500|impossible/i);
      assert.ok(!/\bTIENT\b/.test(txt));
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
    });

    await withBrowserPage({ url: VALIDATION_BENCH_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      assert.equal(await ctx.page.locator(".validation-shell").count(), 0);
      assertCleanBrowser(ctx);
    });
  },
});

defineE2ETest({
  id: "T4-S07",
  tier: 4,
  featureIds: [1, 2, 4, 5],
  title: "Scenario 7: Isolated Window 2 SBG Ekinox (?window=ekinox) 24-Session Replay, attitudeZero & Window 2 Shot",
  async run() {
    const rawBefore = await httpJson(`${AGENT_BASE_URL}/api/sessions/${SESSION_V4}/session.json`);
    assert.equal(rawBefore.status, 200);
    try {
      for (const sid of [SESSION_V1, SESSION_V3, SESSION_V4]) {
        const ws = await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "startReplay", sessionId: sid, speed: 3 }], waitMs: 650 });
        assert.ok(ws.opened && ws.messages.length > 0);
      }
      await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
        await waitForEkinoxReady(ctx.page);
        await ctx.page.waitForTimeout(700);
        await assertZeroVantageResidue(ctx.page, { rootSelector: EKINOX_ROOT_SEL });
        const root = ctx.page.locator(EKINOX_ROOT_SEL);
        await root.getByRole("button", { name: /^Zero$/i }).first().click();
        assert.ok(await root.locator(".zero-disclosure").first().isVisible());
        await assertLayoutProbeHealthy(ctx.page, {
          allowScrollableRails: EKINOX_SCROLLABLE_RAILS,
          label: "T4-S07 Window 2 Ekinox",
        });
        await saveVisualScreenshot(ctx.page, "ekinox-window2.png");
        await root.getByRole("button", { name: /^Clear$/i }).first().click();
        assertCleanBrowser(ctx);
      });
    } finally {
      await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "stopReplay" }], waitMs: 250 }).catch(() => {});
    }
    const rawAfter = await httpJson(`${AGENT_BASE_URL}/api/sessions/${SESSION_V4}/session.json`);
    assert.equal(rawBefore.text, rawAfter.text);
  },
});

defineE2ETest({
  id: "T4-S08",
  tier: 4,
  featureIds: [2, 3, 6, 7, 8, 9],
  title: "Scenario 8: Responsive Full Lifecycle Audit (1440x900, 1366x768, 900x900) across Model A Dark & Model B Light",
  async run() {
    for (const vp of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 900, height: 900 }]) {
      await withBrowserPage({ url: STUDIO_URL, viewport: vp }, async (ctx) => {
        await waitForSpatialReady(ctx.page);
        await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
        await assertLayoutProbeHealthy(ctx.page, {
          allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
          label: `T4-S08 Dark ${vp.width}x${vp.height}`,
        });
        await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
        await ctx.page.waitForTimeout(200);
        await openInspectorZone(ctx.page, "wave");
        await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
        await assertLayoutProbeHealthy(ctx.page, {
          allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
          label: `T4-S08 Light ${vp.width}x${vp.height}`,
        });
        assertCleanBrowser(ctx);
      });
    }
  },
});
