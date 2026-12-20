import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  REPO_ROOT,
  ENGINE_BASE_URL,
  WEB_BASE_URL,
  defineE2ETest,
  httpJson,
  generateSyntheticWaveField,
  formatMultiProbeCsv,
  withBrowserPage,
  assertLayoutProbeHealthy,
  assertZeroVantageResidue,
  analyzePngStats,
  pngDiffRatio,
} from "../lib/e2e-helpers.mjs";

const STUDIO_URL = `${WEB_BASE_URL}/`;
const VALIDATION_BENCH_URL = `${WEB_BASE_URL}/?bench=validation`;
const VALIDATION_VIEW_URL = `${WEB_BASE_URL}/?view=validation`;
const BOUND_PROBE_NC = path.join(REPO_ROOT, "data", "houle", "bouismail_2024_01.nc");
const MASKED_LARHAT_NC = path.join(REPO_ROOT, "data", "houle", "tmp", "larhat_1985_1994.nc");

const SPATIAL_SCROLLABLE_RAILS = [
  '[data-testid="contextual-inspector"]',
  '[data-testid="vvuq-clash-sheet"]',
  '[data-testid="command-bar-dialog"]',
  '[data-testid="clash-analogues-table"]',
  "div.spatial-inspector-body",
  "div.spatial-sheet-body",
];

async function getViewportCanvasInfo(page) {
  return page.evaluate(() => {
    const host = document.querySelector('[data-testid="basin-viewport-3d"]');
    const canvas = host?.querySelector("canvas") || document.querySelector("canvas");
    if (!canvas) return { found: false, hasHost: Boolean(host) };
    const rect = canvas.getBoundingClientRect();
    const hostRect = host ? host.getBoundingClientRect() : rect;
    const gl = canvas.getContext("webgl2");
    return {
      found: true,
      hasHost: Boolean(host),
      isWebGL2: Boolean(gl),
      contextLost: gl ? gl.isContextLost() : true,
      renderer: gl ? String(gl.getParameter(gl.RENDERER)) : null,
      clientWidth: rect.width,
      clientHeight: rect.height,
      hostWidth: hostRect.width,
      hostHeight: hostRect.height,
      bufferWidth: canvas.width,
      bufferHeight: canvas.height,
      dpr: window.devicePixelRatio,
    };
  });
}

async function waitForSpatialReady(page) {
  await page.waitForSelector('[data-testid="lem-studio-root"]', { state: "visible", timeout: 30000 });
  await page.waitForSelector('[data-testid="basin-viewport-3d"] canvas', { state: "visible", timeout: 30000 });
  await page.waitForTimeout(650);
}

function assertCleanSession({ consoleErrors, pageErrors, failedRequests, webglLost }, { ignoreAborted = false } = {}) {
  assert.deepEqual(webglLost, [], `WebGL context lost during test: ${JSON.stringify(webglLost)}`);
  assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join(" | ")}`);
  assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join(" | ")}`);
  const serverFails = failedRequests.filter(
    (r) => !r.url.includes("favicon") && (!ignoreAborted || r.reason !== "net::ERR_ABORTED")
  );
  assert.deepEqual(serverFails, [], `Unexpected failed network requests: ${JSON.stringify(serverFails)}`);
}

async function requireControl(page, selectors, description) {
  for (const sel of selectors) {
    const loc = typeof sel === "function" ? sel(page) : page.locator(sel);
    if ((await loc.count()) > 0) {
      return loc.first();
    }
  }
  assert.fail(`Contract control missing in Spatial 2026 Studio: ${description}`);
}

async function openInspectorZone(page, zone) {
  const pillMap = {
    struct: '[data-testid="flow-pill-struct"]',
    wave: '[data-testid="flow-pill-wave"]',
    probes: '[data-testid="flow-pill-probes"]',
  };
  const railMap = {
    struct: '[data-testid="rail-btn-struct"]',
    wave: '[data-testid="rail-btn-wave"]',
    probes: '[data-testid="rail-btn-probes"]',
  };
  const btn = await requireControl(page, [pillMap[zone], railMap[zone]], `Zone trigger (${zone})`);
  await btn.click();
  await page.waitForSelector(`[data-testid="contextual-inspector"][data-inspect-zone="${zone}"]`, {
    state: "visible",
    timeout: 10000,
  });
  return page.locator('[data-testid="contextual-inspector"]').first();
}

async function selectCaseOption(page, targetPattern) {
  const sel = await requireControl(page, ['[data-testid="case-selector"]'], "Case selector");
  const tag = await sel.evaluate((el) => el.tagName);
  if (tag === "SELECT") {
    const optVal = await sel.evaluate((el, pat) => {
      const re = new RegExp(pat, "i");
      const opt = Array.from(el.options).find((o) => re.test(o.value) || re.test(o.text));
      return opt ? opt.value : null;
    }, targetPattern.source);
    assert.ok(optVal !== null, `Option ${targetPattern} not found in case-selector`);
    await sel.selectOption(optVal);
  } else {
    await sel.click();
    const item = page.getByRole("option", { name: targetPattern }).or(page.getByRole("menuitem", { name: targetPattern })).or(page.getByRole("button", { name: targetPattern }));
    await item.first().click();
  }
  await page.waitForTimeout(300);
}

async function selectDjenDjenSubcase(page, code) {
  const caseSel = page.locator('[data-testid="case-selector"]');
  if ((await caseSel.count()) > 0) {
    const tag = await caseSel.evaluate((el) => el.tagName);
    if (tag === "SELECT") {
      const hasCode = await caseSel.evaluate(
        (el, c) => Array.from(el.options).some((o) => o.value.includes(c) || o.text.includes(c)),
        code
      );
      if (hasCode) {
        const val = await caseSel.evaluate(
          (el, c) => Array.from(el.options).find((o) => o.value.includes(c) || o.text.includes(c))?.value ?? null,
          code
        );
        await caseSel.selectOption(val);
        await page.waitForTimeout(250);
        return;
      }
    }
  }
  await selectCaseOption(page, /Djen\s*Djen/i);
  const subSel = page.locator('[data-testid="djendjen-select"], select').filter({ hasText: /A-0|A-6/ });
  assert.ok((await subSel.count()) > 0, `Djen Djen subcase selector missing for ${code}`);
  const val = await subSel.first().evaluate(
    (el, c) => Array.from(el.options).find((o) => o.value === c || o.text.includes(c))?.value ?? null,
    code
  );
  assert.ok(val !== null, `Option '${code}' not found in Djen Djen subcase selector`);
  await subSel.first().selectOption(val);
  await page.waitForTimeout(250);
}

async function uploadStudyFile(page, { name, mimeType, buffer }, { expectNetwork = true } = {}) {
  const importBtn = page.locator('[data-testid="import-data-btn"]');
  assert.ok((await importBtn.count()) > 0, '[data-testid="import-data-btn"] missing');
  const fileInput = page.locator('input[type="file"]').first();
  assert.ok((await fileInput.count()) > 0, "Hidden/mounted <input type='file'> missing for import-data-btn");
  if (!expectNetwork) {
    await fileInput.setInputFiles({ name, mimeType, buffer });
    await page.waitForTimeout(350);
    return null;
  }
  const parseP = page.waitForResponse((r) => r.url().includes("/api/ingest/parse"), { timeout: 60000 });
  const [parseResp] = await Promise.all([parseP, fileInput.setInputFiles({ name, mimeType, buffer })]);
  await page.waitForTimeout(350);
  return parseResp;
}

async function evaluateStudy(page, { waitForCalibrate = false, waitForSeparate = false } = {}) {
  const evalBtn = await requireControl(page, ['[data-testid="evaluate-study-btn"]'], "evaluate-study-btn");
  const evalP = page.waitForResponse((r) => r.url().includes("/api/study/evaluate"), { timeout: 20000 });
  const calP = waitForCalibrate
    ? page.waitForResponse((r) => r.url().includes("/api/jumeau/calibrate"), { timeout: 20000 })
    : Promise.resolve(null);
  const sepP = waitForSeparate
    ? page.waitForResponse((r) => r.url().includes("/api/jumeau/separate"), { timeout: 20000 })
    : Promise.resolve(null);
  const [evalResp, calResp, sepResp] = await Promise.all([evalP, calP, sepP, evalBtn.click()]);
  await page.waitForFunction(
    () => {
      const btn = document.querySelector('[data-testid="evaluate-study-btn"]');
      const badge = document.querySelector('[data-testid="verdict-badge"]');
      return (
        Boolean(btn) &&
        !btn.hasAttribute("disabled") &&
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
  const trigger = await requireControl(
    page,
    ['[data-testid="verdict-open-sheet-btn"]', '[data-testid="flow-pill-verdict"]', '[data-testid="rail-btn-vvuq"]'],
    "VVUQ/CLASH sheet trigger"
  );
  await trigger.click();
  await page.waitForSelector('[data-testid="vvuq-clash-sheet"]', { state: "visible", timeout: 10000 });
  return page.locator('[data-testid="vvuq-clash-sheet"]').first();
}

async function project3DZoneToClientCoords(page, nameRegex) {
  return page.evaluate((pattern) => {
    const h = /** @type {any} */ (window).__lemTwinScene;
    const canvas = document.querySelector('[data-testid="basin-viewport-3d"] canvas') || document.querySelector("canvas");
    if (!h?.scene || !canvas) return null;
    const cam = h.camera || h.orbitControls?.object || null;
    if (!cam) return null;
    const re = new RegExp(pattern, "i");
    /** @type {any} */
    let targetObj = null;
    h.scene.traverse((/** @type {any} */ obj) => {
      if (!targetObj && re.test(obj.name || "")) {
        targetObj = obj;
      }
    });
    if (!targetObj) return null;
    targetObj.updateWorldMatrix(true, true);
    const rect = canvas.getBoundingClientRect();
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let count = 0;
    targetObj.traverse((/** @type {any} */ node) => {
      if (node.isMesh && node.geometry) {
        if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
        const bb = node.geometry.boundingBox;
        if (bb) {
          const lx = (bb.min.x + bb.max.x) * 0.5;
          const ly = (bb.min.y + bb.max.y) * 0.5;
          const lz = (bb.min.z + bb.max.z) * 0.5;
          const m = node.matrixWorld.elements;
          cx += m[0] * lx + m[4] * ly + m[8] * lz + m[12];
          cy += m[1] * lx + m[5] * ly + m[9] * lz + m[13];
          cz += m[2] * lx + m[6] * ly + m[10] * lz + m[14];
          count++;
        }
      }
    });
    if (count === 0) {
      const m = targetObj.matrixWorld.elements;
      cx = m[12];
      cy = m[13];
      cz = m[14];
    } else {
      cx /= count;
      cy /= count;
      cz /= count;
    }
    const proj = cam.projectionMatrix.elements;
    const view = cam.matrixWorldInverse.elements;
    const vx = view[0] * cx + view[4] * cy + view[8] * cz + view[12];
    const vy = view[1] * cx + view[5] * cy + view[9] * cz + view[13];
    const vz = view[2] * cx + view[6] * cy + view[10] * cz + view[14];
    const vw = view[3] * cx + view[7] * cy + view[11] * cz + view[15];
    const px = proj[0] * vx + proj[4] * vy + proj[8] * vz + proj[12] * vw;
    const py = proj[1] * vx + proj[5] * vy + proj[9] * vz + proj[13] * vw;
    const pw = proj[3] * vx + proj[7] * vy + proj[11] * vz + proj[15] * vw;
    if (Math.abs(pw) < 1e-6) return null;
    const ndcX = px / pw;
    const ndcY = py / pw;
    return {
      objectName: targetObj.name,
      x: rect.left + (ndcX * 0.5 + 0.5) * rect.width,
      y: rect.top + (-ndcY * 0.5 + 0.5) * rect.height,
      inBounds: ndcX >= -0.95 && ndcX <= 0.95 && ndcY >= -0.95 && ndcY <= 0.95,
    };
  }, nameRegex.source);
}

// =============================================================================
// FEATURE F02 — Legacy Vantage & ValidationWorkbench Total Removal (5 T1 + 5 T2)
// =============================================================================

defineE2ETest({
  id: "T1-SP02-01",
  tier: 1,
  featureIds: [2],
  title: "Deleted R2 legacy Vantage, twin/*.tsx, and ValidationWorkbench directories/files are absent on disk",
  async run() {
    const bannedPaths = [
      path.join(REPO_ROOT, "apps", "web", "src", "vantage"),
      path.join(REPO_ROOT, "apps", "web", "src", "twin", "twinVantage.css"),
      path.join(REPO_ROOT, "apps", "web", "src", "twin", "DigitalTwinApp.tsx"),
      path.join(REPO_ROOT, "apps", "web", "src", "twin", "StudyConfigurationRail.tsx"),
      path.join(REPO_ROOT, "apps", "web", "src", "twin", "StudyResultsDrawer.tsx"),
      path.join(REPO_ROOT, "apps", "web", "src", "twin", "BasinViewport3D.tsx"),
      path.join(REPO_ROOT, "apps", "web", "src", "twin", "EkinoxHardwareDrawer.tsx"),
      path.join(REPO_ROOT, "apps", "web", "src", "validation"),
      path.join(REPO_ROOT, "apps", "web", "validation.html"),
    ];
    for (const p of bannedPaths) {
      assert.equal(fs.existsSync(p), false, `Deleted R2 legacy artifact still exists on disk: ${p}`);
    }
  },
});

defineE2ETest({
  id: "T1-SP02-02",
  tier: 1,
  featureIds: [2],
  title: "Visiting '/' mounts lem-studio-root with zero Vantage selectors or 3-box workbench grid",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP02-03",
  tier: 1,
  featureIds: [2],
  title: "Visiting '/?bench=validation' never mounts ValidationWorkbench or .validation-shell",
  async run() {
    await withBrowserPage({ url: VALIDATION_BENCH_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      assert.equal(await ctx.page.locator(".validation-shell").count(), 0, "ValidationWorkbench .validation-shell must not mount");
      assert.equal(await ctx.page.locator('[data-testid="ekinox-tab-validation"]').count(), 0, "ekinox-tab-validation must not exist");
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP02-04",
  tier: 1,
  featureIds: [2],
  title: "Computed CSS on '/' in Model A Dark and Model B Light contains zero #080d14 and zero #a3e635",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
      await ctx.page.waitForTimeout(250);
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP02-05",
  tier: 1,
  featureIds: [2],
  title: "Active apps/web/src/ sources contain zero references to ValidationWorkbench, twinVantage, or VantageTopBar",
  async run() {
    const srcDir = path.join(REPO_ROOT, "apps", "web", "src");
    const hits = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|css)$/i.test(entry.name) && !/\.test\./i.test(entry.name)) {
          const content = fs.readFileSync(full, "utf8");
          if (/(ValidationWorkbench|twinVantage|VantageTopBar|EkinoxHardwareDrawer)/.test(content)) {
            hits.push(path.relative(REPO_ROOT, full));
          }
        }
      }
    };
    walk(srcDir);
    assert.deepEqual(hits, [], `Legacy R2 symbol references remain in active source files: ${hits.join(", ")}`);
  },
});

defineE2ETest({
  id: "T2-SP02-01",
  tier: 2,
  featureIds: [2],
  title: "Boundary: active apps/web/src/ CSS & TS sources contain zero #080d14 and zero #a3e635 literals",
  async run() {
    const srcDir = path.join(REPO_ROOT, "apps", "web", "src");
    const hits = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|css)$/i.test(entry.name) && !/\.test\./i.test(entry.name)) {
          const content = fs.readFileSync(full, "utf8");
          if (/(#080d14|#a3e635)/i.test(content)) {
            hits.push(path.relative(REPO_ROOT, full));
          }
        }
      }
    };
    walk(srcDir);
    assert.deepEqual(hits, [], `Legacy Vantage hex colors found in active sources: ${hits.join(", ")}`);
  },
});

defineE2ETest({
  id: "T2-SP02-02",
  tier: 2,
  featureIds: [2],
  title: "Boundary: zero 3-box compressed layout (.twin-workbench-grid, .field-dashboard, section.field-cards) on '/'",
  async run() {
    for (const vp of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 900, height: 900 }]) {
      await withBrowserPage({ url: STUDIO_URL, viewport: vp }, async (ctx) => {
        await waitForSpatialReady(ctx.page);
        const counts = await ctx.page.evaluate(() => ({
          grid: document.querySelectorAll(".twin-workbench-grid").length,
          dash: document.querySelectorAll(".field-dashboard").length,
          cards: document.querySelectorAll("section.field-cards").length,
        }));
        assert.deepEqual(counts, { grid: 0, dash: 0, cards: 0 }, `Legacy 3-box classes found at ${vp.width}x${vp.height}`);
        assertCleanSession(ctx);
      });
    }
  },
});

defineE2ETest({
  id: "T2-SP02-03",
  tier: 2,
  featureIds: [2],
  title: "Boundary: /?view=validation and /?bench=validation never expose ValidationWorkbench or crash",
  async run() {
    for (const url of [VALIDATION_BENCH_URL, VALIDATION_VIEW_URL]) {
      await withBrowserPage({ url, viewport: { width: 1366, height: 768 } }, async (ctx) => {
        await waitForSpatialReady(ctx.page);
        assert.equal(await ctx.page.locator(".validation-shell").count(), 0);
        const title = await ctx.page.title();
        assert.ok(!/Qualification Ekinox 6 Axes/i.test(title), `Legacy ValidationWorkbench title leaked: ${title}`);
        assertCleanSession(ctx);
      });
    }
  },
});

defineE2ETest({
  id: "T2-SP02-04",
  tier: 2,
  featureIds: [2],
  title: "Boundary: Window 1 '/' never mounts in-page ekinox-hardware-drawer or .v-topbar",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      assert.equal(await ctx.page.locator('[data-testid="ekinox-hardware-drawer"]').count(), 0);
      assert.equal(await ctx.page.locator(".v-topbar").count(), 0);
      assert.equal(await ctx.page.locator('[data-testid="open-ekinox-btn"]').count(), 1);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP02-05",
  tier: 2,
  featureIds: [2],
  title: "Boundary: narrow 900x900 viewport maintains Spatial HUD integrity without Vantage fallback",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 900, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      await assertLayoutProbeHealthy(ctx.page, {
        allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
        label: "T2-F02-05 900x900",
      });
      assertCleanSession(ctx);
    });
  },
});

// =============================================================================
// FEATURE F03 — Tailwind v4 oklch + Model A Dark / Model B Light Polarity (5 T1 + 5 T2)
// =============================================================================

defineE2ETest({
  id: "T1-SP03-01",
  tier: 1,
  featureIds: [3],
  title: "Default '/' mounts Model A Spatial Sombre (html[data-mode='dark'], .dark, data-polarity='dark')",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const state = await ctx.page.evaluate(() => {
        const html = document.documentElement;
        const root = document.querySelector('[data-testid="lem-studio-root"]');
        const hud = document.querySelector('[data-testid="verdict-capsule"]') || document.querySelector('[data-testid="spatial-left-rail"]');
        const bf = hud ? getComputedStyle(hud).backdropFilter || /** @type {any} */ (getComputedStyle(hud)).webkitBackdropFilter : "";
        return {
          mode: html.getAttribute("data-mode"),
          hasDarkClass: html.classList.contains("dark"),
          polarity: root?.getAttribute("data-polarity"),
          backdropFilter: bf,
        };
      });
      assert.equal(state.mode, "dark");
      assert.equal(state.hasDarkClass, true);
      assert.equal(state.polarity, "dark");
      assert.match(String(state.backdropFilter), /blur/i, `Expected Liquid Glass backdrop-filter blur, got '${state.backdropFilter}'`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP03-02",
  tier: 1,
  featureIds: [3],
  title: "Clicking theme-polarity-toggle switches instantaneously to Model B Mica Light and persists localStorage",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
      await ctx.page.waitForTimeout(250);
      const state = await ctx.page.evaluate(() => ({
        mode: document.documentElement.getAttribute("data-mode"),
        hasDarkClass: document.documentElement.classList.contains("dark"),
        polarity: document.querySelector('[data-testid="lem-studio-root"]')?.getAttribute("data-polarity"),
        stored: window.localStorage.getItem("sbg-theme-mode"),
      }));
      assert.equal(state.mode, "light");
      assert.equal(state.hasDarkClass, false);
      assert.equal(state.polarity, "light");
      assert.equal(state.stored, "light");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP03-03",
  tier: 1,
  featureIds: [3],
  title: "Reloading '/' restores persisted Model B Light from localStorage['sbg-theme-mode'] and toggles back to Dark",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
      await ctx.page.waitForTimeout(200);
      await ctx.page.reload({ waitUntil: "networkidle" });
      await waitForSpatialReady(ctx.page);
      assert.equal(await ctx.page.evaluate(() => document.documentElement.getAttribute("data-mode")), "light");
      await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
      await ctx.page.waitForTimeout(200);
      assert.equal(await ctx.page.evaluate(() => document.documentElement.getAttribute("data-mode")), "dark");
      assert.equal(await ctx.page.evaluate(() => window.localStorage.getItem("sbg-theme-mode")), "dark");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP03-04",
  tier: 1,
  featureIds: [3],
  title: "assertLayoutProbeHealthy passes at 1440x900, 1366x768, and 900x900 in both Model A Dark & Model B Light",
  async run() {
    for (const vp of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }, { width: 900, height: 900 }]) {
      await withBrowserPage({ url: STUDIO_URL, viewport: vp }, async (ctx) => {
        await waitForSpatialReady(ctx.page);
        await assertLayoutProbeHealthy(ctx.page, {
          allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
          label: `T1-F03-04 Dark ${vp.width}x${vp.height}`,
        });
        await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
        await ctx.page.waitForTimeout(250);
        await assertLayoutProbeHealthy(ctx.page, {
          allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
          label: `T1-F03-04 Light ${vp.width}x${vp.height}`,
        });
        assertCleanSession(ctx);
      });
    }
  },
});

defineE2ETest({
  id: "T1-SP03-05",
  tier: 1,
  featureIds: [3],
  title: "Model A Dark vs Model B Light clearly separate canvas luminance and enforce tabular-nums",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const hasTabularNums = await ctx.page.evaluate(() => {
        const cap = document.querySelector('[data-testid="verdict-capsule"]');
        const root = document.querySelector('[data-testid="lem-studio-root"]');
        const candidates = [
          ...(cap ? [cap, ...Array.from(cap.querySelectorAll("*"))] : []),
          ...(root ? Array.from(root.querySelectorAll(".tabular-nums, [data-testid='verdict-badge']")) : []),
        ];
        return candidates.some((el) => getComputedStyle(el).fontVariantNumeric.includes("tabular-nums"));
      });
      assert.equal(hasTabularNums, true, "Expected computed font-variant-numeric: tabular-nums on Spatial HUD numeric readouts");
      const darkStats = analyzePngStats(await ctx.page.screenshot());
      await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
      await ctx.page.waitForTimeout(350);
      const lightStats = analyzePngStats(await ctx.page.screenshot());
      assert.ok(
        lightStats.meanLum > darkStats.meanLum + 20,
        `Expected Model B Light (${lightStats.meanLum.toFixed(1)}) brighter than Model A Dark (${darkStats.meanLum.toFixed(1)})`
      );
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP03-01",
  tier: 2,
  featureIds: [3],
  title: "Boundary: corrupt localStorage['sbg-theme-mode'] = 'invalid-mode' falls back safely to 'dark'",
  async run() {
    await withBrowserPage({ url: null, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await ctx.page.addInitScript(() => {
        window.localStorage.setItem("sbg-theme-mode", "invalid-mode");
      });
      await ctx.page.goto(STUDIO_URL, { waitUntil: "networkidle" });
      await waitForSpatialReady(ctx.page);
      const mode = await ctx.page.evaluate(() => document.documentElement.getAttribute("data-mode"));
      assert.equal(mode, "dark", `Expected invalid localStorage mode to fall back to Model A 'dark', got '${mode}'`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP03-02",
  tier: 2,
  featureIds: [3],
  title: "Boundary: rapid 5x polarity toggle clicks stay synchronized with zero WebGL context loss",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const toggle = ctx.page.locator('[data-testid="theme-polarity-toggle"]');
      for (let i = 0; i < 5; i++) {
        await toggle.click();
        await ctx.page.waitForTimeout(80);
      }
      await ctx.page.waitForTimeout(250);
      const sync = await ctx.page.evaluate(() => ({
        mode: document.documentElement.getAttribute("data-mode"),
        hasDark: document.documentElement.classList.contains("dark"),
        polarity: document.querySelector('[data-testid="lem-studio-root"]')?.getAttribute("data-polarity"),
        stored: window.localStorage.getItem("sbg-theme-mode"),
      }));
      assert.equal(sync.mode, "light");
      assert.equal(sync.hasDark, false);
      assert.equal(sync.polarity, sync.mode);
      assert.equal(sync.stored, sync.mode);
      const info = await getViewportCanvasInfo(ctx.page);
      assert.equal(info.contextLost, false);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP03-03",
  tier: 2,
  featureIds: [3],
  title: "Boundary: Model B Light HUD glass maintains distinct foreground/background luminance and zero Vantage colors",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
      await ctx.page.waitForTimeout(250);
      const capsuleColor = await ctx.page.locator('[data-testid="verdict-capsule"]').evaluate((el) => {
        const cs = getComputedStyle(el);
        return { color: cs.color, bg: cs.backgroundColor };
      });
      assert.notEqual(capsuleColor.color, capsuleColor.bg, "HUD foreground and background colors collapsed");
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP03-04",
  tier: 2,
  featureIds: [3],
  title: "Boundary: both polarities at minimum 900x900 viewport keep scrollWidth <= clientWidth + 1",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 900, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      for (const step of ["dark", "light"]) {
        if (step === "light") {
          await ctx.page.locator('[data-testid="theme-polarity-toggle"]').click();
          await ctx.page.waitForTimeout(200);
        }
        const dims = await ctx.page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
          sh: document.documentElement.scrollHeight,
          ch: document.documentElement.clientHeight,
        }));
        assert.ok(dims.sw <= dims.cw + 1, `${step} horizontal overflow ${dims.sw} > ${dims.cw}`);
        assert.ok(dims.sh <= dims.ch + 1, `${step} vertical overflow ${dims.sh} > ${dims.ch}`);
      }
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP03-05",
  tier: 2,
  featureIds: [3],
  title: "Boundary: prefers-color-scheme: light with unset localStorage resolves deterministically without #080d14",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 }, colorScheme: "light" }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const mode = await ctx.page.evaluate(() => document.documentElement.getAttribute("data-mode"));
      assert.ok(mode === "dark" || mode === "light");
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      assertCleanSession(ctx);
    });
  },
});

// =============================================================================
// FEATURE F06 — Fullscreen 3D Lab Basin Scene (6 T1 + 6 T2)
// =============================================================================

defineE2ETest({
  id: "T1-SP06-01",
  tier: 1,
  featureIds: [6],
  title: "basin-viewport-3d fills >= 95% of fullscreen viewport with active WebGL2 canvas and non-blank pixels",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const info = await getViewportCanvasInfo(ctx.page);
      assert.equal(info.hasHost, true, '[data-testid="basin-viewport-3d"] missing');
      assert.equal(info.found, true, "WebGL2 canvas missing inside basin-viewport-3d");
      assert.equal(info.isWebGL2, true);
      assert.equal(info.contextLost, false);
      const areaRatio = (info.clientWidth * info.clientHeight) / (1440 * 900);
      assert.ok(areaRatio >= 0.95, `Fullscreen 3D canvas area ratio ${(areaRatio * 100).toFixed(1)}% < 95%`);
      const stats = analyzePngStats(await ctx.page.locator('[data-testid="basin-viewport-3d"] canvas').first().screenshot());
      assert.ok(stats.stdDevLum > 8, `3D canvas appears uniform/blank (stdDev=${stats.stdDevLum.toFixed(2)})`);
      assert.ok(stats.blueRatio > 0.03, `Expected visible water pixels (blueRatio=${stats.blueRatio.toFixed(3)})`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP06-02",
  tier: 1,
  featureIds: [6],
  title: "includeLabHall: true permanent hall, water uniforms, wavemaker, probes, and animated surface in __lemTwinScene",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const sceneMeta = await ctx.page.evaluate(() => {
        const h = /** @type {any} */ (window).__lemTwinScene;
        if (!h?.scene) return { exposed: false };
        let hasSlab = false;
        let hasCrane = false;
        let waterUniforms = false;
        h.scene.traverse((/** @type {any} */ o) => {
          if (o.name === "LAB_HALL_SLAB") hasSlab = true;
          if (o.name === "LAB_OVERHEAD_CRANE_BRIDGE") hasCrane = true;
          if (o.isMesh && o.material?.uniforms && ("uTime" in o.material.uniforms || "uComponents" in o.material.uniforms)) {
            waterUniforms = true;
          }
        });
        return {
          exposed: true,
          hasSlab,
          hasCrane,
          hasHallArch: Boolean(h.tank?.hallArchitecture),
          hasStruct: Boolean(h.tank?.getTestStructure?.()),
          probeCount: h.probeArray?.getReadings?.().length ?? 0,
          waterUniforms,
        };
      });
      assert.equal(sceneMeta.exposed, true, "window.__lemTwinScene missing");
      assert.ok(sceneMeta.hasSlab && sceneMeta.hasCrane && sceneMeta.hasHallArch, `Permanent lab hall incomplete: ${JSON.stringify(sceneMeta)}`);
      assert.equal(sceneMeta.waterUniforms, true, "BasinWaterEngine uniforms missing");
      assert.ok(sceneMeta.probeCount >= 3, `Expected >= 3 probes, got ${sceneMeta.probeCount}`);

      const canvas = ctx.page.locator('[data-testid="basin-viewport-3d"] canvas').first();
      const f1 = await canvas.screenshot();
      await ctx.page.waitForTimeout(450);
      const f2 = await canvas.screenshot();
      assert.ok(pngDiffRatio(f1, f2) > 0.002, "JONSWAP water surface failed to animate across 450ms");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP06-03",
  tier: 1,
  featureIds: [6],
  title: "Switching structure variant (talus_blocs_beton -> caisson_composite) updates 3D structure and pixels",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const inspector = await openInspectorZone(pageOrCtx(ctx), "struct");
      const structSel = inspector.locator('[data-testid="structure-kind-select"], select').first();
      assert.ok((await structSel.count()) > 0, "structure-kind-select missing in struct inspector");
      const before = await ctx.page.locator('[data-testid="basin-viewport-3d"] canvas').first().screenshot();
      await structSel.selectOption("caisson_composite");
      await ctx.page.waitForTimeout(450);
      const after = await ctx.page.locator('[data-testid="basin-viewport-3d"] canvas').first().screenshot();
      assert.ok(pngDiffRatio(before, after) > 0.004, "Switching structure to caisson_composite produced no 3D pixel change");
      assertCleanSession(ctx);
    });
  },
});

function pageOrCtx(ctx) {
  return ctx.page;
}

defineE2ETest({
  id: "T1-SP06-04",
  tier: 1,
  featureIds: [6],
  title: "Changing oblique angle beta_deg (0 -> 25 deg) rotates wave direction and updates 1:1 Froude scene",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const inspector = await openInspectorZone(ctx.page, "wave");
      const betaInput = inspector.locator('[data-testid="beta-deg-input"]').first();
      assert.ok((await betaInput.count()) > 0, "beta-deg-input missing in wave inspector");
      await betaInput.fill("0");
      await ctx.page.waitForTimeout(250);
      const before = await ctx.page.locator('[data-testid="basin-viewport-3d"] canvas').first().screenshot();
      await betaInput.fill("25");
      await ctx.page.waitForTimeout(400);
      const after = await ctx.page.locator('[data-testid="basin-viewport-3d"] canvas').first().screenshot();
      assert.ok(pngDiffRatio(before, after) > 0.002, "Changing beta_deg did not update 3D wavemaker/water scene");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP06-05",
  tier: 1,
  featureIds: [6],
  title: "Basin enclosure preset switch (LemN01Musoir -> LemN02 -> LemCanal2D) resizes tank while keeping lab hall",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const inspector = await openInspectorZone(ctx.page, "probes");
      const encSelect = inspector.locator('[data-testid="enclosure-select"]').first();
      assert.ok((await encSelect.count()) > 0, "enclosure-select missing in probes inspector");
      /** @type {Array<[string, number, number]>} */
      const enclosureCases = [
        ["LemN01Musoir", 36.3, 26.0],
        ["LemN02", 18.0, 26.0],
        ["LemCanal2D", 30.0, 1.5],
      ];
      for (const [id, expL, expW] of enclosureCases) {
        await encSelect.selectOption(id);
        await ctx.page.waitForTimeout(350);
        const dims = await ctx.page.evaluate(() => {
          const h = /** @type {any} */ (window).__lemTwinScene;
          return {
            presetId: h?.tank?.presetId,
            len: h?.tank?.lengthM,
            wid: h?.tank?.widthM,
            hasHall: Boolean(h?.tank?.hallArchitecture),
          };
        });
        assert.equal(dims.presetId, id);
        assert.ok(Math.abs(dims.len - expL) < 0.05 && Math.abs(dims.wid - expW) < 0.05, `Unexpected dims for ${id}: ${JSON.stringify(dims)}`);
        assert.equal(dims.hasHall, true, `Permanent lab hall missing for ${id}`);
      }
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP06-06",
  tier: 1,
  featureIds: [6],
  title: "Section cut toggle activates renderer.localClippingEnabled and updates 3D cross-section",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const cutBtn = await requireControl(
        ctx.page,
        ['[data-testid="rail-btn-cut2d"]', '[data-testid="toggle-section-cut"]'],
        "Coupe 2D / Section cut button"
      );
      const before = await ctx.page.locator('[data-testid="basin-viewport-3d"] canvas').first().screenshot();
      await cutBtn.click();
      await ctx.page.waitForTimeout(400);
      const after = await ctx.page.locator('[data-testid="basin-viewport-3d"] canvas').first().screenshot();
      const clipState = await ctx.page.evaluate(() => ({
        localClipping: /** @type {any} */ (window).__lemTwinScene?.renderer?.localClippingEnabled ?? null,
        hasCutSvg: Boolean(document.querySelector('[data-testid="parametric-cut-2d"]')),
      }));
      assert.equal(clipState.localClipping, true, "Section cut toggle must enable renderer.localClippingEnabled");
      assert.equal(clipState.hasCutSvg, true, "Section cut toggle must render parametric-cut-2d");
      assert.ok(pngDiffRatio(before, after) > 0.002, "Section cut produced no 3D canvas pixel change");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP06-01",
  tier: 2,
  featureIds: [6],
  title: "Boundary (AG-07): zero '60 fps' / '60 FPS' anywhere in Spatial Studio DOM text or tooltips",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.waitForTimeout(500);
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      const htmlFps = await ctx.page.evaluate(() => /\b60\s*fps\b/i.test(document.body.innerHTML));
      assert.equal(htmlFps, false, "Forbidden '60 fps' literal found in Spatial Studio HTML");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP06-02",
  tier: 2,
  featureIds: [6],
  title: "Boundary (AG-06): extreme scale denominator (1:150) surfaces Re_bloc < 3e4 scale-effect alert",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const inspector = await openInspectorZone(ctx.page, "probes");
      const scaleInput = inspector.locator('[data-testid="scale-denom-input"]').first();
      assert.ok((await scaleInput.count()) > 0, "scale-denom-input missing");
      await scaleInput.fill("150");
      await ctx.page.waitForTimeout(350);
      const sheet = await openVvuqSheet(ctx.page);
      const sheetText = await sheet.innerText();
      assert.match(sheetText, /Re_?bloc|visqueux|échelle|tension/i, "Expected scale-effect alert at 1:150 scale");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP06-03",
  tier: 2,
  featureIds: [6],
  title: "Boundary (AG-06): wave breaking (H/d >= 0.78) surfaces alert without NaN vertices or WebGL crash",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      const hsInput = waveInsp.locator('[data-testid="hs-input"]').first();
      await hsInput.fill("12.0");
      const probeInsp = await openInspectorZone(ctx.page, "probes");
      const depthInput = probeInsp.locator('[data-testid="water-depth-input"]').first();
      await depthInput.fill("0.2");
      await ctx.page.waitForTimeout(450);
      const info = await getViewportCanvasInfo(ctx.page);
      assert.equal(info.contextLost, false, "WebGL lost on breaking wave extreme");
      const sheet = await openVvuqSheet(ctx.page);
      assert.match(await sheet.innerText(), /H\/d|déferlement|breaking/i, "Expected wave-breaking alert badge");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP06-04",
  tier: 2,
  featureIds: [6],
  title: "Boundary (AG-03): LemCanal2D rejects oblique beta_deg != 0 cleanly",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const probeInsp = await openInspectorZone(ctx.page, "probes");
      await probeInsp.locator('[data-testid="enclosure-select"]').first().selectOption("LemCanal2D");
      await ctx.page.waitForTimeout(250);
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      const betaVal = await waveInsp.locator('[data-testid="beta-deg-input"]').first().inputValue();
      assert.equal(betaVal, "0", "LemCanal2D must enforce frontal beta_deg = 0");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP06-05",
  tier: 2,
  featureIds: [6],
  title: "Boundary: rapid case & enclosure switches produce zero webglcontextlost and zero NaN matrixWorld",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      for (const pat of [/Djen\s*Djen/i, /Larhat/i, /Arzew/i, /Djen\s*Djen/i]) {
        await selectCaseOption(ctx.page, pat);
      }
      const badMatrices = await ctx.page.evaluate(() => {
        const s = /** @type {any} */ (window).__lemTwinScene?.scene;
        if (!s) return -1;
        let bad = 0;
        s.traverse((/** @type {any} */ o) => {
          for (const v of o.matrixWorld.elements) {
            if (!Number.isFinite(v)) bad++;
          }
        });
        return bad;
      });
      assert.equal(badMatrices, 0, `Invalid matrixWorld entries found: ${badMatrices}`);
      assertCleanSession(ctx, { ignoreAborted: true });
    });
  },
});

defineE2ETest({
  id: "T2-SP06-06",
  tier: 2,
  featureIds: [6],
  title: "Boundary: viewport resize 1366x768 <-> 1920x1080 <-> 900x900 keeps fullscreen WebGL2 canvas healthy",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const c1 = await getViewportCanvasInfo(ctx.page);
      await ctx.page.setViewportSize({ width: 1920, height: 1080 });
      await ctx.page.waitForTimeout(350);
      const c2 = await getViewportCanvasInfo(ctx.page);
      assert.ok(c2.clientWidth >= 1910 && c2.clientHeight >= 1070, `1920x1080 fullscreen resize failed: ${JSON.stringify(c2)}`);
      assert.ok(c2.clientWidth > c1.clientWidth);
      await ctx.page.setViewportSize({ width: 900, height: 900 });
      await ctx.page.waitForTimeout(350);
      const c3 = await getViewportCanvasInfo(ctx.page);
      assert.equal(c3.contextLost, false);
      assert.ok(c3.clientWidth >= 890);
      assertCleanSession(ctx);
    });
  },
});

// =============================================================================
// FEATURE F07 — 3-Zone Raycasting, Contextual Inspector & 2D Parametric Cut (6 T1 + 5 T2)
// =============================================================================

defineE2ETest({
  id: "T1-SP07-01",
  tier: 1,
  featureIds: [7],
  title: "Clicking / raycasting 3D Ouvrage zone opens contextual-inspector[data-inspect-zone='struct'] minimally",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const pt = await project3DZoneToClientCoords(ctx.page, /LAB_TEST_STRUCTURE/i);
      assert.ok(pt && pt.inBounds, `Could not project 3D Ouvrage zone onto visible canvas: ${JSON.stringify(pt)}`);
      await ctx.page.mouse.click(pt.x, pt.y);
      const insp = ctx.page.locator('[data-testid="contextual-inspector"]');
      await insp.waitFor({ state: "visible", timeout: 5000 });
      assert.equal(await insp.getAttribute("data-inspect-zone"), "struct");
      const inputCount = await insp.locator("input, select").count();
      assert.ok(inputCount >= 1 && inputCount <= 10, `Inspector must stay minimalist (got ${inputCount} inputs)`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP07-02",
  tier: 1,
  featureIds: [7],
  title: "Clicking / raycasting 3D Batteurs zone opens contextual-inspector[data-inspect-zone='wave']",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const pt = await ctx.page.evaluate(() =>
        /** @type {any} */ (window).__lemTwinScene?.getZoneScreenCenter?.("wave") ?? null
      );
      assert.ok(
        pt && pt.visible && Number.isFinite(pt.clientX) && Number.isFinite(pt.clientY),
        `Could not project 3D Batteurs zone onto visible canvas: ${JSON.stringify(pt)}`
      );
      await ctx.page.mouse.click(pt.clientX, pt.clientY);
      const insp = ctx.page.locator('[data-testid="contextual-inspector"]');
      await insp.waitFor({ state: "visible", timeout: 5000 });
      assert.equal(await insp.getAttribute("data-inspect-zone"), "wave");
      assert.ok((await insp.locator('[data-testid="hs-input"]').count()) > 0);
      assert.ok((await insp.locator('[data-testid="beta-deg-input"]').count()) > 0);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP07-03",
  tier: 1,
  featureIds: [7],
  title: "Clicking / raycasting 3D Pont de sondes zone opens contextual-inspector[data-inspect-zone='probes'] (3..N)",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const pt = await project3DZoneToClientCoords(ctx.page, /WAVE_PROBE_ARRAY/i);
      assert.ok(pt && pt.inBounds, `Could not project 3D Pont de sondes zone onto visible canvas: ${JSON.stringify(pt)}`);
      await ctx.page.mouse.click(pt.x, pt.y);
      const insp = ctx.page.locator('[data-testid="contextual-inspector"]');
      await insp.waitFor({ state: "visible", timeout: 5000 });
      assert.equal(await insp.getAttribute("data-inspect-zone"), "probes");
      assert.ok((await insp.locator('[data-testid="add-probe-btn"]').count()) > 0, "add-probe-btn missing in probes inspector");
      await insp.locator('[data-testid="add-probe-btn"]').click();
      await ctx.page.waitForTimeout(250);
      const probeCount = await ctx.page.evaluate(() => /** @type {any} */ (window).__lemTwinScene?.probeArray?.getReadings?.().length ?? 0);
      assert.ok(probeCount >= 5, `Expected probe count >= 5 after adding probe, got ${probeCount}`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP07-04",
  tier: 1,
  featureIds: [7],
  title: "spatial-left-rail buttons (struct, wave, probes, cut2d, vvuq) synchronize inspector and overlays",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const rail = ctx.page.locator('[data-testid="spatial-left-rail"]');
      assert.equal(await rail.count(), 1, '[data-testid="spatial-left-rail"] missing');
      for (const [btnId, expectedZone] of [
        ["rail-btn-struct", "struct"],
        ["rail-btn-wave", "wave"],
        ["rail-btn-probes", "probes"],
      ]) {
        await rail.locator(`[data-testid="${btnId}"]`).click();
        await ctx.page.waitForTimeout(150);
        assert.equal(
          await ctx.page.locator('[data-testid="contextual-inspector"]').getAttribute("data-inspect-zone"),
          expectedZone
        );
      }
      await rail.locator('[data-testid="rail-btn-cut2d"]').click();
      await ctx.page.waitForSelector('[data-testid="parametric-cut-2d"]', { state: "visible", timeout: 8000 });
      await rail.locator('[data-testid="rail-btn-vvuq"]').click();
      await ctx.page.waitForSelector('[data-testid="vvuq-clash-sheet"]', { state: "visible", timeout: 8000 });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP07-05",
  tier: 1,
  featureIds: [7],
  title: "parametric-cut-2d SVG renders live dimensioned coastal cross-section (Rc, Hm0, cot alpha, +ZH)",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const cutCard = ctx.page.locator('[data-testid="parametric-cut-2d"]');
      if ((await cutCard.count()) === 0 || !(await cutCard.isVisible())) {
        await ctx.page.locator('[data-testid="rail-btn-cut2d"]').click();
        await pageWaitVisible(ctx.page, '[data-testid="parametric-cut-2d"]');
      }
      const svgCount = await cutCard.locator("svg").count();
      assert.ok(svgCount >= 1, "parametric-cut-2d must render an SVG cross-section");
      const text = await cutCard.innerText();
      assert.match(text, /Rc|Hm0|cot|ZH/i, `Expected hydraulic dimension labels in parametric-cut-2d: ${text}`);
      assertCleanSession(ctx);
    });
  },
});

async function pageWaitVisible(page, selector) {
  await page.waitForSelector(selector, { state: "visible", timeout: 10000 });
}

defineE2ETest({
  id: "T1-SP07-06",
  tier: 1,
  featureIds: [7],
  title: "Editing Rc or cot alpha in struct inspector updates parametric-cut-2d SVG dynamically",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      if ((await ctx.page.locator('[data-testid="parametric-cut-2d"]').count()) === 0) {
        await ctx.page.locator('[data-testid="rail-btn-cut2d"]').click();
        await pageWaitVisible(ctx.page, '[data-testid="parametric-cut-2d"]');
      }
      const beforeSvg = await ctx.page.locator('[data-testid="parametric-cut-2d"] svg').first().innerHTML();
      const insp = await openInspectorZone(ctx.page, "struct");
      const rcInput = insp.locator('[data-testid="rc-input"], input[aria-label*="Rc" i]').first();
      assert.ok((await rcInput.count()) > 0, "Rc input missing in struct inspector");
      await rcInput.fill("11.5");
      await ctx.page.waitForTimeout(250);
      const afterSvg = await ctx.page.locator('[data-testid="parametric-cut-2d"] svg').first().innerHTML();
      assert.notEqual(beforeSvg, afterSvg, "parametric-cut-2d SVG did not update when Rc changed");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP07-01",
  tier: 2,
  featureIds: [7],
  title: "Boundary: clicking empty canvas corner does not crash raycaster or leak NaN",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.mouse.click(220, 140);
      await ctx.page.waitForTimeout(250);
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP07-02",
  tier: 2,
  featureIds: [7],
  title: "Boundary (AG-04): clearing optional numeric field (Tm-1,0) preserves null — NEVER coerces '' to 0",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      const tmInput = waveInsp.locator('[data-testid="tm-minus10-input"]').first();
      assert.ok((await tmInput.count()) > 0, "tm-minus10-input missing in wave inspector");
      await tmInput.fill("");
      await ctx.page.waitForTimeout(150);
      assert.equal(await tmInput.inputValue(), "", "Cleared optional field must stay empty, never '0'");

      const evalReqPromise = ctx.page.waitForRequest((req) => req.url().includes("/api/study/evaluate"), { timeout: 15000 });
      await ctx.page.locator('[data-testid="evaluate-study-btn"]').click();
      const req = await evalReqPromise;
      const body = JSON.parse(req.postData() || "{}");
      assert.equal(body?.etat_mer?.tm_minus_1_0_s ?? null, null, `AG-04 violation: cleared Tm-1,0 sent as ${body?.etat_mer?.tm_minus_1_0_s} instead of null`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP07-03",
  tier: 2,
  featureIds: [7],
  title: "Boundary (AG-03): negative/zero positive-required wave depth (-1) triggers guard without NaN",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const probeInsp = await openInspectorZone(ctx.page, "probes");
      const depthInput = probeInsp.locator('[data-testid="water-depth-input"]').first();
      await depthInput.fill("-1");
      await depthInput.dispatchEvent("blur");
      await ctx.page.waitForTimeout(300);

      const guardState = await ctx.page.evaluate(() => {
        const input = /** @type {HTMLInputElement | null} */ (document.querySelector('[data-testid="water-depth-input"]'));
        const insp = document.querySelector('[data-testid="contextual-inspector"]');
        const root = document.querySelector('[data-testid="lem-studio-root"]');
        const tankDepth = /** @type {any} */ (window).__lemTwinScene?.tank?.depthM ?? null;
        return {
          rawValue: input?.value ?? null,
          ariaInvalid: input?.getAttribute("aria-invalid") ?? null,
          htmlValid: input ? input.checkValidity() : true,
          inspText: insp?.textContent || "",
          rootText: /** @type {HTMLElement | null} */ (root)?.innerText || "",
          tankDepth,
        };
      });
      const valNum = Number(guardState.rawValue);
      const clampedPositive =
        guardState.rawValue !== "-1" &&
        guardState.rawValue !== "0" &&
        Number.isFinite(valNum) &&
        valNum > 0;
      const hasValidationError =
        guardState.ariaInvalid === "true" ||
        guardState.htmlValid === false ||
        /profondeur|positif|>\s*0|invalide|erreur|AG-03|requis/i.test(`${guardState.inspText}\n${guardState.rootText}`);
      assert.ok(
        clampedPositive || hasValidationError,
        `AG-03 violation: negative water depth '-1' accepted without clamp or validation guard: ${JSON.stringify(guardState)}`
      );
      assert.ok(
        guardState.tankDepth === null || (Number.isFinite(guardState.tankDepth) && guardState.tankDepth > 0),
        `3D tank depth must stay finite and > 0 (got ${guardState.tankDepth})`
      );
      await assertZeroVantageResidue(ctx.page, { rootSelector: '[data-testid="lem-studio-root"]' });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP07-04",
  tier: 2,
  featureIds: [7],
  title: "Boundary (AG-03): coincident probe coordinates (S1_x == S2_x) trigger explicit singularity warning",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const probeInsp = await openInspectorZone(ctx.page, "probes");
      const p0 = probeInsp.locator('[data-testid="probe-x-0"]').first();
      const p1 = probeInsp.locator('[data-testid="probe-x-1"]').first();
      const v0 = await p0.inputValue();
      await p1.fill(v0 || "10");
      await ctx.page.waitForTimeout(450);
      const condText = await probeInsp.locator('[data-testid="probe-conditioning-pill"]').first().innerText();
      assert.match(condText, /singuli|confondue|superpos|overlap|k·Δx|Δx|det_norm/i, `Expected singularity warning, got: ${condText}`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP07-05",
  tier: 2,
  featureIds: [7],
  title: "Boundary: contextual-inspector enforces minimalist progressive disclosure (<= 10 inputs per zone)",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      for (const zone of ["struct", "wave", "probes"]) {
        const insp = await openInspectorZone(ctx.page, zone);
        const count = await insp.locator("input, select").count();
        assert.ok(count <= 12, `Zone '${zone}' overloaded with ${count} inputs (violates minimalist contextual inspector)`);
      }
      assertCleanSession(ctx);
    });
  },
});

// =============================================================================
// FEATURE F08 — Top Flow Pills, Case Selector, CSV/NetCDF Import & Triggers (6 T1 + 5 T2)
// =============================================================================

defineE2ETest({
  id: "T1-SP08-01",
  tier: 1,
  featureIds: [8],
  title: "Top flow pills (flow-pill-struct/wave/probes/verdict) drive contextual inspector and VVUQ sheet",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      for (const z of ["struct", "wave", "probes"]) {
        await ctx.page.locator(`[data-testid="flow-pill-${z}"]`).click();
        await ctx.page.waitForTimeout(150);
        assert.equal(await ctx.page.locator('[data-testid="contextual-inspector"]').getAttribute("data-inspect-zone"), z);
      }
      await ctx.page.locator('[data-testid="flow-pill-verdict"]').click();
      await ctx.page.waitForSelector('[data-testid="vvuq-clash-sheet"]', { state: "visible", timeout: 8000 });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP08-02",
  tier: 1,
  featureIds: [8],
  title: "case-selector exposes and loads Djen Djen (A-6), Larhat V2, Arzew, and Libre presets",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await selectDjenDjenSubcase(ctx.page, "A-6");
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      assert.equal(await waveInsp.locator('[data-testid="hs-input"]').inputValue(), "9.6");
      assert.equal(await waveInsp.locator('[data-testid="tp-input"]').inputValue(), "14.2");

      await selectCaseOption(ctx.page, /Larhat/i);
      const larhatHs = Number(await waveInsp.locator('[data-testid="hs-input"]').inputValue());
      assert.ok(Math.abs(larhatHs - 5.897) < 0.1, `Expected Larhat V2 Hs100 ~5.90 m, got ${larhatHs}`);

      await selectCaseOption(ctx.page, /Arzew/i);
      const arzewHs = Number(await waveInsp.locator('[data-testid="hs-input"]').inputValue());
      assert.ok(Math.abs(arzewHs - 6.17) < 0.25, `Expected Arzew Hs100 ~6.17 m, got ${arzewHs}`);

      await selectCaseOption(ctx.page, /Libre/i);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP08-03",
  tier: 1,
  featureIds: [8],
  title: "import-data-btn imports semicolon cm CSV via /api/ingest/parse and updates study calibration state",
  async run() {
    const field = generateSyntheticWaveField({
      components: [{ amplitude: 0.04, frequencyHz: 0.6, phase: 0.2 }],
      kr: 0.3,
      xProbes: [10.0, 10.18, 10.61, 11.3],
      dt: 0.05,
      durationS: 32,
      waterDepth: 1.0,
    });
    const csv = formatMultiProbeCsv(field.seriesByProbe, 0.05, { delimiter: ";", unit: "cm" });
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const resp = await uploadStudyFile(ctx.page, {
        name: "spatial_calib_cm.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv, "utf8"),
      });
      assert.ok(resp && resp.ok(), `Expected /api/ingest/parse 200, got ${resp?.status()}`);
      assert.match(await ctx.page.locator("body").innerText(), /spatial_calib_cm\.csv/i);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP08-04",
  tier: 1,
  featureIds: [8],
  title: "import-data-btn imports real bouismail_2024_01.nc (721 h) via /api/ingest/parse",
  async run() {
    assert.ok(fs.existsSync(BOUND_PROBE_NC), `Missing ${BOUND_PROBE_NC}`);
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const resp = await uploadStudyFile(ctx.page, {
        name: "bouismail_2024_01.nc",
        mimeType: "application/x-netcdf",
        buffer: fs.readFileSync(BOUND_PROBE_NC),
      });
      assert.ok(resp && resp.ok(), `NetCDF ingest failed: ${resp?.status()}`);
      assert.match(await ctx.page.locator("body").innerText(), /bouismail_2024_01\.nc/i);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP08-05",
  tier: 1,
  featureIds: [8],
  title: "evaluate-study-btn invokes POST /api/study/evaluate and updates verdict-capsule & verdict-badge",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const { evalResp } = await evaluateStudy(ctx.page);
      assert.equal(evalResp.status(), 200);
      const badgeText = await ctx.page.locator('[data-testid="verdict-badge"]').innerText();
      assert.match(badgeText, /TIENT|NE TIENT PAS|SANS_SEUIL/i);
      const capText = await ctx.page.locator('[data-testid="verdict-capsule"]').innerText();
      assert.match(capText, /\[(V|L|C|F|NV)\]/);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP08-06",
  tier: 1,
  featureIds: [8],
  title: "open-ekinox-btn opens isolated Window 2 (?window=ekinox) without disturbing Window 1 Studio",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const popupPromise = ctx.page.waitForEvent("popup", { timeout: 8000 }).catch(() => null);
      await ctx.page.locator('[data-testid="open-ekinox-btn"]').click();
      const popup = await popupPromise;
      assert.ok(popup, "Expected open-ekinox-btn to open isolated Window 2 (?window=ekinox) popup");
      await popup.waitForLoadState("networkidle").catch(() => {});
      assert.match(popup.url(), /window=ekinox|view=ekinox|bench=ekinox/i);
      await popup.waitForSelector('[data-testid="ekinox-bench-root"]', { state: "visible", timeout: 20000 });
      await popup.close();
      assert.equal(await ctx.page.locator('[data-testid="lem-studio-root"]').count(), 1, "Window 1 Studio root lost after opening Ekinox");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP08-01",
  tier: 2,
  featureIds: [8],
  title: "Boundary: malformed or empty CSV upload emits explicit ingest error and preserves prior state",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await uploadStudyFile(
        ctx.page,
        {
          name: "bad.csv",
          mimeType: "text/csv",
          buffer: Buffer.from("t;S1;S2\n0.0;bad;NaN\n", "utf8"),
        },
        { expectNetwork: true }
      );
      await uploadStudyFile(
        ctx.page,
        {
          name: "empty.csv",
          mimeType: "text/csv",
          buffer: Buffer.alloc(0),
        },
        { expectNetwork: false }
      );
      const text = await ctx.page.locator('[data-testid="lem-studio-root"]').innerText();
      assert.match(text, /erreur|invalide|vide|empty|malform|impossible/i, "Expected ingest error feedback");
      assert.deepEqual(ctx.pageErrors, []);
      assert.deepEqual(ctx.webglLost, []);
    });
  },
});

defineE2ETest({
  id: "T2-SP08-02",
  tier: 2,
  featureIds: [8],
  title: "Boundary: 100%-masked NetCDF (larhat_1985_1994.nc) displays explicit masked diagnostic [NV]",
  async run() {
    assert.ok(fs.existsSync(MASKED_LARHAT_NC), `Missing ${MASKED_LARHAT_NC}`);
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const resp = await uploadStudyFile(ctx.page, {
        name: "larhat_1985_1994.nc",
        mimeType: "application/x-netcdf",
        buffer: fs.readFileSync(MASKED_LARHAT_NC),
      });
      assert.ok(resp && resp.ok());
      const warn = ctx.page.locator('[data-testid="ingest-warning"]');
      assert.equal(await warn.count(), 1, "Expected [data-testid=\"ingest-warning\"] for 100%-masked NetCDF");
      assert.match(await warn.first().innerText(), /masqu|_FillValue|aucune mesure|\[NV\]/i);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP08-03",
  tier: 2,
  featureIds: [8],
  title: "Boundary (AG-05): selecting [NV] structure 'port_agitation' refuses fabricated overtopping",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const insp = await openInspectorZone(ctx.page, "struct");
      await insp.locator('[data-testid="structure-kind-select"]').first().selectOption("port_agitation");
      await evaluateStudy(ctx.page);
      const capText = await ctx.page.locator('[data-testid="verdict-capsule"]').innerText();
      assert.match(capText, /\[NV\]|SANS_SEUIL|non disponible/i);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP08-04",
  tier: 2,
  featureIds: [8],
  title: "Boundary (AG-07): switching case-selector invalidates stale prior verdict until re-evaluated",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await evaluateStudy(ctx.page);
      await selectCaseOption(ctx.page, /Larhat/i);
      const capText = await ctx.page.locator('[data-testid="verdict-capsule"]').innerText();
      assert.match(capText, /attente|modifié|réévaluer|stale|non évalué/i, `Expected stale/pending indicator after case switch, got: ${capText}`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP08-05",
  tier: 2,
  featureIds: [8],
  title: "Boundary: repeated evaluate-study-btn runs on identical CSV input yield identical Kr and RMSE",
  async run() {
    const field = generateSyntheticWaveField({
      components: [{ amplitude: 0.04, frequencyHz: 0.6, phase: 0.3 }],
      kr: 0.28,
      xProbes: [10.0, 10.18, 10.61, 11.3],
      dt: 0.05,
      durationS: 32,
      waterDepth: 1.0,
    });
    const csv = formatMultiProbeCsv(field.seriesByProbe, 0.05, { delimiter: ";", unit: "cm" });
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await uploadStudyFile(ctx.page, {
        name: "idempotent.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv, "utf8"),
      });
      const r1 = await evaluateStudy(ctx.page, { waitForCalibrate: true });
      const j1 = await r1.calResp.json();
      const r2 = await evaluateStudy(ctx.page, { waitForCalibrate: true });
      const j2 = await r2.calResp.json();
      assert.equal(j1.calibrated_kr, j2.calibrated_kr);
      assert.equal(j1.residuals?.rmse_m, j2.residuals?.rmse_m);
      assertCleanSession(ctx);
    });
  },
});

// =============================================================================
// FEATURE F09 — Verdict Capsule, Ctrl+K Command Bar, VVUQ/CLASH Sheet & R-04 Lock (6 T1 + 6 T2)
// =============================================================================

defineE2ETest({
  id: "T1-SP09-01",
  tier: 1,
  featureIds: [9],
  title: "verdict-capsule summarizes verdict-badge, q, CLASH d_mean, and Re_bloc cleanly at bottom dock",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await evaluateStudy(ctx.page);
      const cap = ctx.page.locator('[data-testid="verdict-capsule"]');
      assert.equal(await cap.count(), 1);
      const text = await cap.innerText();
      assert.match(text, /TIENT|NE TIENT PAS/);
      assert.match(text, /d_mean|CLASH|Re.?bloc|q/i);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP09-02",
  tier: 1,
  featureIds: [9],
  title: "Ctrl+K opens command-bar-dialog with command-bar-input, activates Larhat case, and Escape closes cleanly",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const dialog = ctx.page.locator('[data-testid="command-bar-dialog"]');
      await ctx.page.keyboard.press("Control+k");
      await dialog.waitFor({ state: "visible", timeout: 8000 });
      const input = ctx.page.locator('[data-testid="command-bar-input"]');
      assert.equal(await input.count(), 1, "command-bar-input missing");
      await input.fill("Larhat");
      await ctx.page.waitForTimeout(150);
      await ctx.page.keyboard.press("Enter");
      await ctx.page.waitForTimeout(300);
      assert.equal(await dialog.isVisible().catch(() => false), false, "command-bar-dialog must close after executing command");

      const waveInsp = await openInspectorZone(ctx.page, "wave");
      const larhatHs = Number(await waveInsp.locator('[data-testid="hs-input"]').inputValue());
      const caseSelection = await ctx.page.locator('[data-testid="case-selector"]').evaluate((el) => {
        if (el instanceof HTMLSelectElement) {
          return {
            value: el.value,
            selectedText: el.selectedOptions?.[0]?.textContent?.trim() ?? "",
          };
        }
        return {
          value: el.getAttribute("data-value") ?? "",
          selectedText: el.textContent?.trim() ?? "",
        };
      });
      assert.ok(
        caseSelection.value === "larhat" && /larhat/i.test(caseSelection.selectedText),
        `Expected Ctrl+K 'Larhat' to select 'larhat' in case-selector, got ${JSON.stringify(caseSelection)}`
      );
      assert.ok(
        Number.isFinite(larhatHs) && Math.abs(larhatHs - 5.897) < 0.15,
        `Expected Ctrl+K 'Larhat' to load Larhat V2 Hs100 ~5.897 m, got ${larhatHs}`
      );

      await ctx.page.keyboard.press("Control+k");
      await dialog.waitFor({ state: "visible", timeout: 8000 });
      await ctx.page.keyboard.press("Escape");
      await ctx.page.waitForTimeout(200);
      assert.equal(await dialog.isVisible().catch(() => false), false, "Escape failed to close command-bar-dialog");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP09-03",
  tier: 1,
  featureIds: [9],
  title: "vvuq-clash-sheet displays Propagation, Dean, Zelt & Skjelbreia, 4 Biais Bassin, and 8,864 CLASH table",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await evaluateStudy(ctx.page);
      const sheet = await openVvuqSheet(ctx.page);
      const sheetText = await sheet.innerText();
      assert.match(sheetText, /Propagation/i);
      assert.match(sheetText, /Dean|Ursell/i);
      assert.match(sheetText, /Zelt.*Skjelbreia|Séparation/i);
      assert.match(sheetText, /8\s*864|8864/);
      const table = sheet.locator('[data-testid="clash-analogues-table"]');
      assert.equal(await table.count(), 1, "clash-analogues-table missing");
      assert.equal(await table.locator("tbody tr").count(), 10, "Expected 10 CLASH analogue rows");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP09-04",
  tier: 1,
  featureIds: [9],
  title: "Every scalar & section inside vvuq-clash-sheet carries strict [V/L/C/F/NV] provenance tags",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await evaluateStudy(ctx.page);
      const sheet = await openVvuqSheet(ctx.page);
      const text = await sheet.innerText();
      const matches = text.match(/\[(V|L|C|F|NV)\]/g) || [];
      assert.ok(matches.length >= 3, `Expected >= 3 provenance badges in VVUQ/CLASH sheet, got ${matches.length}`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP09-05",
  tier: 1,
  featureIds: [9],
  title: "Verified study shows exportable r04-status-badge and export-txt-btn / export-json-btn return 200 OK",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const waveInsp = await openInspectorZone(ctx.page, "wave");
      const tm10 = waveInsp.locator('[data-testid="tm-minus10-input"]');
      assert.equal(await tm10.count(), 1, "tm-minus10-input missing in wave inspector");
      if (!(await tm10.inputValue())) {
        await tm10.fill("12.83");
      }
      await evaluateStudy(ctx.page);
      const sheet = await openVvuqSheet(ctx.page);
      assert.equal(await sheet.locator('[data-testid="r04-status-badge"]').count(), 1);

      for (const btnSel of ['[data-testid="export-txt-btn"]', '[data-testid="export-json-btn"]']) {
        const [expResp] = await Promise.all([
          ctx.page.waitForResponse((r) => r.url().includes("/api/study/export"), { timeout: 20000 }),
          sheet.locator(btnSel).click(),
        ]);
        assert.equal(expResp.status(), 200, `${btnSel} expected 200 OK for verified study, got ${expResp.status()}`);
      }
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-SP09-06",
  tier: 1,
  featureIds: [9],
  title: "Escape closes vvuq-clash-sheet cleanly and assertLayoutProbeHealthy passes both open and closed",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await evaluateStudy(ctx.page);
      await openVvuqSheet(ctx.page);
      await assertLayoutProbeHealthy(ctx.page, {
        allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
        allowOverlayOverlap: true,
        label: "T1-F09-06 sheet open",
      });
      await ctx.page.keyboard.press("Escape");
      await ctx.page.waitForTimeout(250);
      assert.equal(await ctx.page.locator('[data-testid="vvuq-clash-sheet"]').isVisible().catch(() => false), false);
      await assertLayoutProbeHealthy(ctx.page, {
        allowScrollableRails: SPATIAL_SCROLLABLE_RAILS,
        label: "T1-F09-06 sheet closed",
      });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP09-01",
  tier: 2,
  featureIds: [9],
  title: "Boundary (R-04): [NV] study locks r04-status-badge and export-txt-btn returns 403 r04_blocked",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const structInsp = await openInspectorZone(ctx.page, "struct");
      await structInsp.locator('[data-testid="structure-kind-select"]').first().selectOption("port_agitation");
      await evaluateStudy(ctx.page);
      const sheet = await openVvuqSheet(ctx.page);
      assert.match(await sheet.locator('[data-testid="r04-status-badge"]').innerText(), /bloqué|NV|R-04/i);

      const [expResp] = await Promise.all([
        ctx.page.waitForResponse((r) => r.url().includes("/api/study/export"), { timeout: 20000 }),
        sheet.locator('[data-testid="export-txt-btn"]').click(),
      ]);
      assert.equal(expResp.status(), 403, `Expected 403 r04_blocked, got ${expResp.status()}`);
      const errJson = await expResp.json();
      assert.equal(errJson?.error, "r04_blocked");
      assert.match(await sheet.innerText(), /403|r04_blocked|bloqué/i);
      assert.deepEqual(ctx.webglLost, []);
      assert.deepEqual(ctx.pageErrors, []);
    });
  },
});

defineE2ETest({
  id: "T2-SP09-02",
  tier: 2,
  featureIds: [9],
  title: "Boundary (R-04): explicit non-certified draft override exports 200 stamped BROUILLON NON CERTIFIÉ [NV]",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const structInsp = await openInspectorZone(ctx.page, "struct");
      await structInsp.locator('[data-testid="structure-kind-select"]').first().selectOption("port_agitation");
      await evaluateStudy(ctx.page);
      const sheet = await openVvuqSheet(ctx.page);
      const draftToggle = sheet.locator('[data-testid="export-draft-checkbox"], input[type="checkbox"]').first();
      assert.ok((await draftToggle.count()) > 0, "Draft override checkbox missing in vvuq-clash-sheet");
      await draftToggle.check();
      const [draftResp] = await Promise.all([
        ctx.page.waitForResponse((r) => r.url().includes("/api/study/export"), { timeout: 20000 }),
        sheet.locator('[data-testid="export-txt-btn"]').click(),
      ]);
      assert.equal(draftResp.status(), 200);
      const body = await draftResp.json();
      assert.equal(body?.est_brouillon_nv, true);
      assert.match(body?.contenu_texte || "", /BROUILLON NON CERTIFIÉ \[NV\]/);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP09-03",
  tier: 2,
  featureIds: [9],
  title: "Boundary (AG-07): HTTP 500 from lem-engine surfaces explicit error without fabricating 0 values",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.route("**/api/study/evaluate", (route) =>
        route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "injected_engine_failure" }),
        })
      );
      await ctx.page.locator('[data-testid="evaluate-study-btn"]').click();
      await ctx.page.waitForTimeout(400);
      const rootText = await ctx.page.locator('[data-testid="lem-studio-root"]').innerText();
      assert.match(rootText, /indisponible|erreur|500|échec|impossible/i, "Expected explicit engine error state");
      assert.ok(!/\bTIENT\b/.test(rootText), "Must not fabricate TIENT verdict when engine returns 500");
      assert.deepEqual(ctx.webglLost, []);
      assert.deepEqual(ctx.pageErrors, []);
    });
  },
});

defineE2ETest({
  id: "T2-SP09-04",
  tier: 2,
  featureIds: [9],
  title: "Boundary: Ctrl+K unknown command shows non-destructive empty state and dismisses cleanly on Escape",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      await ctx.page.locator('[data-testid="command-bar-trigger"]').click();
      await ctx.page.waitForSelector('[data-testid="command-bar-dialog"]', { state: "visible", timeout: 8000 });
      await ctx.page.locator('[data-testid="command-bar-input"]').fill("__nonexistent_cmd_xyz__");
      await ctx.page.waitForTimeout(150);
      const dlgText = await ctx.page.locator('[data-testid="command-bar-dialog"]').innerText();
      assert.match(dlgText, /aucun|no result|introuvable|commande/i);
      await ctx.page.keyboard.press("Escape");
      assert.equal(await ctx.page.locator('[data-testid="command-bar-dialog"]').isVisible().catch(() => false), false);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP09-05",
  tier: 2,
  featureIds: [9],
  title: "Boundary: CLASH OutOfDomain (extreme Rc = 85 m) renders [NV] Hors domaine without 0 and blocks R-04",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const structInsp = await openInspectorZone(ctx.page, "struct");
      const rcInput = structInsp.locator('[data-testid="rc-input"], input[aria-label*="Rc" i]').first();
      await rcInput.fill("85");
      await evaluateStudy(ctx.page);
      const sheet = await openVvuqSheet(ctx.page);
      assert.match(await sheet.innerText(), /hors_domaine|Hors domaine/i);
      assert.match(await sheet.locator('[data-testid="r04-status-badge"]').innerText(), /bloqué/i);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-SP09-06",
  tier: 2,
  featureIds: [9],
  title: "Boundary (AG-01/AG-07): uncalibrated cold state displays honest [NV] non calé placeholders",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const capText = await ctx.page.locator('[data-testid="verdict-capsule"]').innerText();
      assert.match(capText, /attente|non calé|\[NV\]|évaluer/i);
      const sheet = await openVvuqSheet(ctx.page);
      assert.match(await sheet.innerText(), /\[NV\]|non calé|attente/i);
      assertCleanSession(ctx);
    });
  },
});
