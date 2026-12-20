import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  REPO_ROOT,
  AGENT_BASE_URL,
  AGENT_WS_URL,
  ENGINE_BASE_URL,
  ENGINE_WS_URL,
  WEB_BASE_URL,
  defineE2ETest,
  runCmd,
  httpJson,
  wsSession,
  withBrowserPage,
  waitForSpatialReady,
  assertLayoutProbeHealthy,
  assertZeroVantageResidue,
  analyzePngStats,
  pngDiffRatio,
} from "../lib/e2e-helpers.mjs";

const STUDIO_URL = `${WEB_BASE_URL}/`;
const EKINOX_WINDOW_URL = `${WEB_BASE_URL}/?window=ekinox`;
const EKINOX_VIEW_URL = `${WEB_BASE_URL}/?view=ekinox`;
const EKINOX_BENCH_URL = `${WEB_BASE_URL}/?bench=ekinox`;
const EKINOX_PATH_URL = `${WEB_BASE_URL}/ekinox`;
const EKINOX_ROOT_SEL = '[data-testid="ekinox-bench-root"]';
const LAUNCHER_BAT = path.join(REPO_ROOT, "lancer-jumeau-numerique.bat");
const SESSION_V1 = "session-1786973486306-vsy66";
const SESSION_V3 = "session-1787038176500-vyo5t";
const SESSION_V4 = "session-1790598575784-gg83o";

const EKINOX_SCROLLABLE_RAILS = [
  "aside.operator-rail",
  "div.drawer-body",
  "div.ekinox-drawer-viewport",
  "div.telemetry-drawer-body",
  "div.sessions-workspace",
];

const FABRICATIONS = [
  "100.0%",
  "< 0.5 ms",
  "40.0 Hz",
  "998.0 kg/m³",
  "1.50m",
  "0.15m",
  "+0.05m",
  "HDF5",
  "NDJSON",
  "SCIENTIFIC",
  "60 fps",
  "60 FPS",
];

async function waitForEkinoxReady(page) {
  await page.waitForSelector(EKINOX_ROOT_SEL, { state: "visible", timeout: 30000 });
  await page.waitForSelector(`${EKINOX_ROOT_SEL} canvas`, { state: "visible", timeout: 30000 });
  await page.waitForTimeout(650);
}

function assertCleanSession({ consoleErrors, pageErrors, failedRequests, webglLost }) {
  assert.deepEqual(webglLost, [], `WebGL context lost in Ekinox Window 2: ${JSON.stringify(webglLost)}`);
  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join(" | ")}`);
  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join(" | ")}`);
  const badReqs = failedRequests.filter((r) => !r.url.includes("favicon"));
  assert.deepEqual(badReqs, [], `Failed network requests: ${JSON.stringify(badReqs)}`);
}

async function getCanvasInfo(page) {
  return page.evaluate((rootSel) => {
    const canvas = /** @type {HTMLCanvasElement | null} */ (document.querySelector(`${rootSel} canvas`));
    if (!canvas) return { found: false };
    const rect = canvas.getBoundingClientRect();
    const gl = canvas.getContext("webgl2");
    return {
      found: true,
      isWebGL2: Boolean(gl),
      contextLost: gl ? gl.isContextLost() : true,
      clientWidth: rect.width,
      clientHeight: rect.height,
    };
  }, EKINOX_ROOT_SEL);
}

async function requireControl(page, selectors, description) {
  const root = page.locator(EKINOX_ROOT_SEL);
  for (const sel of selectors) {
    const loc = typeof sel === "function" ? sel(root) : root.locator(sel);
    if ((await loc.count()) > 0) return loc.first();
  }
  assert.fail(`Contract control missing in Ekinox Window 2 UI: ${description}`);
}

async function selectEkinoxCameraPreset(page, patterns) {
  const selectors = patterns.map((pat) => (p) => p.getByRole("button", { name: pat }));
  const btn = await requireControl(page, selectors, `Camera preset (${patterns.map(String).join(" / ")})`);
  await btn.click();
  await page.waitForTimeout(250);
}

async function openEkinoxTelemetryTab(page, pattern) {
  const tab = await requireControl(
    page,
    [(p) => p.getByRole("tab", { name: pattern }), (p) => p.getByRole("button", { name: pattern })],
    `Ekinox telemetry tab (${pattern})`
  );
  await tab.click();
  await page.waitForTimeout(200);
}

// =============================================================================
// FEATURE F04 — Isolated Window 2 SBG Ekinox 6-DOF (6 T1 + 6 T2, cross-checks F02)
// =============================================================================

defineE2ETest({
  id: "T1-EK04-01",
  tier: 1,
  featureIds: [4],
  title: "Routes /?window=ekinox, /?view=ekinox, /?bench=ekinox, and /ekinox mount ekinox-bench-root with WebGL2 __sbgScene",
  async run() {
    for (const targetUrl of [EKINOX_WINDOW_URL, EKINOX_VIEW_URL, EKINOX_BENCH_URL, EKINOX_PATH_URL]) {
      await withBrowserPage({ url: targetUrl, viewport: { width: 1366, height: 768 } }, async (ctx) => {
        await waitForEkinoxReady(ctx.page);
        const info = await getCanvasInfo(ctx.page);
        assert.ok(info.found && info.isWebGL2 && !info.contextLost, `Ekinox WebGL2 canvas inactive at ${targetUrl}`);
        const hasSbg = await ctx.page.evaluate(() => Boolean(/** @type {any} */ (window).__sbgScene?.scene));
        assert.equal(hasSbg, true, `window.__sbgScene missing at ${targetUrl}`);
        assertCleanSession(ctx);
      });
    }
  },
});

defineE2ETest({
  id: "T1-EK04-02",
  tier: 1,
  featureIds: [4],
  title: "__sbgScene loads poste_a_quai_v2.glb, hull_v2.glb, catenary moorings, bright LabHallEnvironment & zero breakwater bleed",
  async run() {
    await withBrowserPage({ url: null, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      const quayP = ctx.page.waitForResponse((res) => res.url().includes("poste_a_quai_v2.glb"), { timeout: 20000 });
      const hullP = ctx.page.waitForResponse((res) => res.url().includes("hull_v2.glb"), { timeout: 20000 });
      await ctx.page.goto(EKINOX_WINDOW_URL, { waitUntil: "networkidle" });
      const [quayRes, hullRes] = await Promise.all([quayP, hullP]);
      await waitForEkinoxReady(ctx.page);
      assert.equal(quayRes.status(), 200);
      assert.equal(hullRes.status(), 200);

      const sceneAudit = await ctx.page.evaluate(() => {
        const sbg = /** @type {any} */ (window).__sbgScene?.scene;
        const twin = /** @type {any} */ (window).__lemTwinScene?.scene;
        if (!sbg) return { hasSbg: false };
        let moorings = 0;
        const bleed = [];
        sbg.traverse((obj) => {
          const n = obj.name || "";
          if (/mooring|catenary|hawser|amarre/i.test(n)) moorings++;
          if (/(breakwater|dike|caisson|armor_cube|houle_digue|flume|batteur|wavemaker_paddle|wave_probe_rig|basin_structure)/i.test(n)) {
            bleed.push(n);
          }
        });
        return {
          hasSbg: true,
          distinctFromTwin: sbg !== twin,
          moorings,
          bleed,
        };
      });
      assert.equal(sceneAudit.hasSbg, true);
      assert.equal(sceneAudit.distinctFromTwin, true);
      assert.ok(sceneAudit.moorings > 0, "Catenary mooring lines missing in __sbgScene");
      assert.deepEqual(sceneAudit.bleed, [], `Breakwater/flume bleed in __sbgScene: ${sceneAudit.bleed.join(", ")}`);

      const stats = analyzePngStats(await ctx.page.locator(`${EKINOX_ROOT_SEL} canvas`).first().screenshot());
      assert.ok(stats.meanLum > 45 && stats.stdDevLum > 12, `Unexpected Ekinox scene luminance/variance: ${JSON.stringify(stats)}`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T1-EK04-03",
  tier: 1,
  featureIds: [4],
  title: "Agent :48732 exposes >= 24 sessions and replays V1 (vsy66), V3 (vyo5t), and V4 (gg83o) updating 3D vessel pose",
  async run() {
    const wsList = await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "requestState" }], waitMs: 700 });
    assert.ok(wsList.opened, "Agent WebSocket failed to open");
    const sessionsMsg = wsList.messages.find((m) => m.type === "sessionsList");
    assert.ok(sessionsMsg, "Agent did not emit sessionsList");
    assert.ok((sessionsMsg.sessions || []).length >= 24, `Expected >= 24 sessions, got ${sessionsMsg.sessions?.length}`);

    const ids = new Set((sessionsMsg.sessions || []).map((s) => s.id));
    for (const sid of [SESSION_V1, SESSION_V3, SESSION_V4]) {
      assert.ok(ids.has(sid), `Missing session ${sid}`);
      const res = await wsSession(AGENT_WS_URL, {
        sendMessages: [{ type: "startReplay", sessionId: sid, speed: 4 }],
        waitMs: 600,
      });
      assert.ok(res.messages.some((m) => m.type === "sample" || m.type === "motionState" || m.type === "replayStatus"));
      await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "stopReplay" }], waitMs: 200 });
    }

    await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "startReplay", sessionId: SESSION_V4, speed: 2 }], waitMs: 900 });
    try {
      await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
        await waitForEkinoxReady(ctx.page);
        const canvas = ctx.page.locator(`${EKINOX_ROOT_SEL} canvas`).first();
        const s1 = await canvas.screenshot();
        await ctx.page.waitForTimeout(600);
        const s2 = await canvas.screenshot();
        assert.ok(pngDiffRatio(s1, s2) > 0.002, "Ekinox viewport frozen during V4 gg83o 6-DOF replay");
        assertCleanSession(ctx);
      });
    } finally {
      await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "stopReplay" }], waitMs: 250 }).catch(() => {});
    }
  },
});

defineE2ETest({
  id: "T1-EK04-04",
  tier: 1,
  featureIds: [4],
  title: "5 camera presets, 4 compact telemetry tabs (incl. zeta damping & catenary), and assertLayoutProbeHealthy pass cleanly",
  async run() {
    for (const vp of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
      await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: vp }, async (ctx) => {
        await waitForEkinoxReady(ctx.page);
        assert.equal(await ctx.page.locator("section.field-cards").count(), 0);
        assert.equal(await ctx.page.locator('[data-testid="ekinox-tab-validation"]').count(), 0);

        if (vp.width === 1366) {
          const canvas = ctx.page.locator(`${EKINOX_ROOT_SEL} canvas`).first();
          await selectEkinoxCameraPreset(ctx.page, [/Perspective/i]);
          const pPersp = await canvas.screenshot();
          await selectEkinoxCameraPreset(ctx.page, [/Profil|Profile/i]);
          const pProfil = await canvas.screenshot();
          await selectEkinoxCameraPreset(ctx.page, [/^Plan\b|Top view/i]);
          const pPlan = await canvas.screenshot();
          await selectEkinoxCameraPreset(ctx.page, [/Poste Quai|Quai/i]);
          await selectEkinoxCameraPreset(ctx.page, [/Suivi 6-DOF|6-DOF/i]);
          assert.ok(pngDiffRatio(pPersp, pProfil) > 0.01, "Profil preset did not move camera");
          assert.ok(pngDiffRatio(pProfil, pPlan) > 0.01, "Plan preset did not move camera");
        }

        for (const pat of [/6-DOF/i, /Spectre.*RAO|RAO/i, /Caténaire/i, /COM4|Replay/i]) {
          await openEkinoxTelemetryTab(ctx.page, pat);
          await assertLayoutProbeHealthy(ctx.page, {
            allowScrollableRails: EKINOX_SCROLLABLE_RAILS,
            label: `T1-F04-04 ${vp.width}x${vp.height} ${pat}`,
          });
        }
        assertCleanSession(ctx);
      });
    }
  },
});

defineE2ETest({
  id: "T1-EK04-05",
  tier: 1,
  featureIds: [4],
  title: "attitudeZero Zero / Clear arms .zero-disclosure banner while leaving raw agent session.json unmutated",
  async run() {
    const rawBefore = await httpJson(`${AGENT_BASE_URL}/api/sessions/${SESSION_V4}/session.json`);
    assert.equal(rawBefore.status, 200);
    await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "startReplay", sessionId: SESSION_V4, speed: 2 }], waitMs: 900 });
    try {
      await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
        await waitForEkinoxReady(ctx.page);
        await ctx.page.waitForTimeout(800);
        const root = ctx.page.locator(EKINOX_ROOT_SEL);
        await root.getByRole("button", { name: /^Zero$/i }).first().click();
        await ctx.page.waitForTimeout(250);
        assert.ok(await root.locator(".zero-disclosure").first().isVisible(), ".zero-disclosure banner missing");
        await root.getByRole("button", { name: /^Clear$/i }).first().click();
        await ctx.page.waitForTimeout(200);
        assert.equal(await root.locator(".zero-disclosure").count(), 0);
        assertCleanSession(ctx);
      });
    } finally {
      await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "stopReplay" }], waitMs: 250 }).catch(() => {});
    }
    const rawAfter = await httpJson(`${AGENT_BASE_URL}/api/sessions/${SESSION_V4}/session.json`);
    assert.equal(rawBefore.text, rawAfter.text, "attitudeZero mutated raw session.json");
  },
});

defineE2ETest({
  id: "T1-EK04-06",
  tier: 1,
  featureIds: [2, 4],
  title: "Model A Dark / Model B Light polarity applies cleanly on /?window=ekinox with zero Vantage #080d14/#a3e635 residue",
  async run() {
    await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1440, height: 900 } }, async (ctx) => {
      await waitForEkinoxReady(ctx.page);
      await assertZeroVantageResidue(ctx.page, { rootSelector: EKINOX_ROOT_SEL });
      assert.equal(await ctx.page.locator(".v-topbar").count(), 0);
      assert.equal(await ctx.page.locator('[data-testid="ekinox-hardware-drawer"]').count(), 0);
      assert.equal(await ctx.page.locator(".validation-shell").count(), 0);

      const toggle = ctx.page.locator('[data-testid="theme-polarity-toggle"]');
      assert.ok((await toggle.count()) > 0, '[data-testid="theme-polarity-toggle"] missing on /?window=ekinox');
      const modeBefore = await ctx.page.evaluate(() => document.documentElement.getAttribute("data-mode"));
      await toggle.first().click();
      await ctx.page.waitForTimeout(250);
      const modeAfter = await ctx.page.evaluate(() => document.documentElement.getAttribute("data-mode"));
      assert.notEqual(modeAfter, modeBefore, "theme-polarity-toggle did not switch data-mode on /?window=ekinox");
      await assertZeroVantageResidue(ctx.page, { rootSelector: EKINOX_ROOT_SEL });
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-EK04-01",
  tier: 2,
  featureIds: [4],
  title: "Boundary (AG-07): cold disconnected Ekinox state shows zero FABRICATIONS and honest '--' (NotMeasured)",
  async run() {
    await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "stopReplay" }], waitMs: 250 }).catch(() => {});
    await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForEkinoxReady(ctx.page);
      const txt = await ctx.page.locator(EKINOX_ROOT_SEL).innerText();
      for (const fab of FABRICATIONS) {
        assert.ok(!txt.includes(fab), `Fabricated telemetry literal '${fab}' found in cold Ekinox Window 2`);
      }
      assert.ok(txt.includes("--"), "Expected honest '--' placeholder when live data is absent");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-EK04-02",
  tier: 2,
  featureIds: [2, 4],
  title: "Boundary (AG-07): zero '60 fps' / '60 FPS' anywhere in ekinox-bench-root DOM text OR title attributes",
  async run() {
    await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForEkinoxReady(ctx.page);
      await assertZeroVantageResidue(ctx.page, { rootSelector: EKINOX_ROOT_SEL });
      const titleHit = await ctx.page.evaluate((sel) => {
        const root = document.querySelector(sel);
        if (!root) return "missing-root";
        for (const el of [root, ...root.querySelectorAll("*")]) {
          for (const attr of ["title", "aria-label"]) {
            const v = el.getAttribute(attr);
            if (v && /\b60\s*fps\b/i.test(v)) return `${el.tagName}[${attr}]="${v}"`;
          }
        }
        return null;
      }, EKINOX_ROOT_SEL);
      assert.equal(titleHit, null, `Forbidden '60 FPS' tooltip/attribute found: ${titleHit}`);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-EK04-03",
  tier: 2,
  featureIds: [4],
  title: "Boundary (AG-04): missing IMU channels never fallback via ?? 0 and show .pose-integrity-banner",
  async run() {
    await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "stopReplay" }], waitMs: 250 }).catch(() => {});
    await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForEkinoxReady(ctx.page);
      const root = ctx.page.locator(EKINOX_ROOT_SEL);
      const banner = root.locator(".pose-integrity-banner").first();
      assert.ok((await banner.count()) > 0, ".pose-integrity-banner missing when IMU channels absent");
      assert.match(await banner.innerText(), /Pose incomplete|not a measurement/i);
      const provText = await root.locator(".provenance-stack").first().innerText();
      assert.match(provText, /No source has supplied|NotMeasured|--/i);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-EK04-04",
  tier: 2,
  featureIds: [4],
  title: "Boundary: invalid session replay rejected cleanly and SeakeepingPanel refuses outOfLinearRange RAO",
  async run() {
    const badReplay = await wsSession(AGENT_WS_URL, {
      sendMessages: [{ type: "startReplay", sessionId: "__nonexistent_session__", speed: 1 }],
      waitMs: 500,
    });
    assert.ok(badReplay.opened);
    assert.ok(
      badReplay.messages.some((m) => m.type === "error" || (m.type === "commandResult" && m.ok === false)) ||
        !badReplay.messages.some((m) => m.type === "sample"),
      "Invalid session replay must not stream fake samples"
    );

    await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForEkinoxReady(ctx.page);
      await openEkinoxTelemetryTab(ctx.page, /Spectre.*RAO|RAO/i);
      const root = ctx.page.locator(EKINOX_ROOT_SEL);
      const hsInput = root.locator(".seakeeping-inputs input").first();
      await hsInput.fill("0.45");
      await hsInput.dispatchEvent("change");
      const tpInput = root.locator(".seakeeping-inputs input").nth(1);
      await tpInput.fill("0.5");
      await tpInput.dispatchEvent("change");
      await ctx.page.waitForTimeout(250);
      assert.match(await root.locator(".seakeeping-card").first().innerText(), /not provided|hors domaine/i);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-EK04-05",
  tier: 2,
  featureIds: [4],
  title: "Boundary (AG-04): attitudeZero Zero button is disabled when live roll/pitch/yaw are missing ('--')",
  async run() {
    await wsSession(AGENT_WS_URL, { sendMessages: [{ type: "stopReplay" }], waitMs: 250 }).catch(() => {});
    await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForEkinoxReady(ctx.page);
      const zeroBtn = ctx.page.locator(EKINOX_ROOT_SEL).getByRole("button", { name: /^Zero$/i }).first();
      assert.ok((await zeroBtn.count()) > 0, "Zero attitude button missing");
      assert.equal(await zeroBtn.isDisabled(), true, "Zero button must remain disabled when attitude channels are missing");
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-EK04-06",
  tier: 2,
  featureIds: [4],
  title: "Boundary: RenderProfile field-lite <-> lab-high switching in Window 2 stays WebGL2 healthy with 0 errors",
  async run() {
    await withBrowserPage({ url: EKINOX_WINDOW_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForEkinoxReady(ctx.page);
      const lite = await requireControl(
        ctx.page,
        [(p) => p.getByRole("button", { name: /field-lite/i }), 'select:has-text("field-lite")'],
        "Ekinox field-lite RenderProfile control"
      );
      if ((await lite.evaluate((e) => e.tagName)) === "SELECT") {
        await lite.selectOption({ label: /field-lite/i });
      } else {
        await lite.click();
      }
      await ctx.page.waitForTimeout(300);
      const info = await getCanvasInfo(ctx.page);
      assert.equal(info.isWebGL2, true);
      assert.equal(info.contextLost, false);
      assertCleanSession(ctx);
    });
  },
});

// =============================================================================
// FEATURE F05 — Tauri v2 Desktop Shell, tauri.localhost Origin & Vite :5173 Compat (5 T1 + 5 T2)
// =============================================================================

defineE2ETest({
  id: "T1-TK05-01",
  tier: 1,
  featureIds: [5],
  title: "apps/desktop/src-tauri/tauri.conf.json configures frameless window, NSIS/MSI, and Vite :5173 devUrl",
  async run() {
    const confPath = path.join(REPO_ROOT, "apps", "desktop", "src-tauri", "tauri.conf.json");
    assert.ok(fs.existsSync(confPath), `Missing Tauri v2 config: ${confPath}`);
    const conf = JSON.parse(fs.readFileSync(confPath, "utf8"));
    assert.match(String(conf?.build?.devUrl || ""), /5173/, "tauri.conf.json devUrl must preserve Vite :5173");
    const win0 = conf?.app?.windows?.[0];
    assert.ok(win0, "tauri.conf.json missing main window definition");
    assert.equal(win0.decorations, false, "Frameless native titlebar requires decorations: false");
    assert.ok(conf?.bundle, "tauri.conf.json missing Windows installer bundle config");
  },
});

defineE2ETest({
  id: "T1-TK05-02",
  tier: 1,
  featureIds: [5],
  title: "cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml compiles Tauri v2 shell cleanly",
  async run() {
    const cargoPath = path.join(REPO_ROOT, "apps", "desktop", "src-tauri", "Cargo.toml");
    assert.ok(fs.existsSync(cargoPath), `Missing Tauri Cargo.toml: ${cargoPath}`);
    const res = await runCmd("cargo", ["check", "--manifest-path", cargoPath], {
      cwd: REPO_ROOT,
      timeoutMs: 180_000,
    });
    assert.equal(res.code, 0, `Tauri cargo check failed:\n${res.stderr || res.stdout}`);
  },
});

defineE2ETest({
  id: "T1-TK05-03",
  tier: 1,
  featureIds: [5],
  title: "lem-engine (:48733) HTTP & WS /ws allow Tauri v2 origins (http://tauri.localhost, https://tauri.localhost, tauri://localhost)",
  async run() {
    for (const origin of ["http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"]) {
      const httpRes = await httpJson(`${ENGINE_BASE_URL}/api/health`, { headers: { Origin: origin } });
      assert.equal(httpRes.status, 200, `lem-engine rejected HTTP from ${origin}: ${httpRes.status}`);
      assert.equal(httpRes.headers["access-control-allow-origin"], origin, `Missing ACAO=${origin} header`);

      const wsRes = await wsSession(ENGINE_WS_URL, {
        origin,
        sendMessages: [{ type: "ping" }],
        waitMs: 500,
      });
      assert.equal(wsRes.opened, true, `lem-engine WS rejected ${origin} (status=${wsRes.upgradeStatus})`);
      assert.equal(wsRes.upgradeStatus, 101);
    }
  },
});

defineE2ETest({
  id: "T1-TK05-04",
  tier: 1,
  featureIds: [5],
  title: "apps/agent (:48732) HTTP & WebSocket allow Tauri v2 origins for isolated Window 2 Ekinox",
  async run() {
    for (const origin of ["http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"]) {
      const httpRes = await httpJson(`${AGENT_BASE_URL}/api/health`, { headers: { Origin: origin } });
      assert.equal(httpRes.status, 200, `agent HTTP rejected ${origin}: ${httpRes.status}`);
      const wsRes = await wsSession(AGENT_WS_URL, {
        origin,
        sendMessages: [{ type: "requestState" }],
        waitMs: 600,
      });
      assert.equal(wsRes.opened, true, `agent WS rejected ${origin} (status=${wsRes.upgradeStatus})`);
      assert.equal(wsRes.upgradeStatus, 101);
    }
  },
});

defineE2ETest({
  id: "T1-TK05-05",
  tier: 1,
  featureIds: [5],
  title: "Vite :5173 browser fallback works without window.__TAURI_INTERNALS__ and launches Window 2 Ekinox",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const hasTauri = await ctx.page.evaluate(() => Boolean(/** @type {any} */ (window).__TAURI_INTERNALS__));
      assert.equal(hasTauri, false, "Browser Playwright run should execute browser fallback without __TAURI_INTERNALS__");
      const [evalResp] = await Promise.all([
        ctx.page.waitForResponse((r) => r.url().includes(":48733/api/study/evaluate"), { timeout: 20000 }),
        ctx.page.locator('[data-testid="evaluate-study-btn"]').click(),
      ]);
      assert.equal(evalResp.status(), 200);
      assertCleanSession(ctx);
    });
  },
});

defineE2ETest({
  id: "T2-TK05-01",
  tier: 2,
  featureIds: [5],
  title: "Boundary: lem-engine rejects untrusted Origin https://evil.example on OPTIONS & WS /ws",
  async run() {
    const bad = "https://evil.example";
    const optRes = await httpJson(`${ENGINE_BASE_URL}/api/catalog`, {
      method: "OPTIONS",
      headers: { Origin: bad, "Access-Control-Request-Method": "GET" },
    });
    assert.equal(optRes.status, 403);
    const ws = await wsSession(ENGINE_WS_URL, { origin: bad, waitMs: 500 });
    assert.ok(!ws.opened || ws.upgradeStatus === 403 || ws.closeCode === 1008);
  },
});

defineE2ETest({
  id: "T2-TK05-02",
  tier: 2,
  featureIds: [5],
  title: "Boundary: apps/agent rejects untrusted Origin https://evil.example on WebSocket upgrade",
  async run() {
    const ws = await wsSession(AGENT_WS_URL, { origin: "https://evil.example", waitMs: 500 });
    assert.ok(!ws.opened || ws.upgradeStatus === 403 || ws.closeCode === 1008, `Agent accepted evil.example WS: ${JSON.stringify(ws)}`);
  },
});

defineE2ETest({
  id: "T2-TK05-03",
  tier: 2,
  featureIds: [5],
  title: "Boundary: Tauri IPC contract & tauriBridge.ts expose exact 4 commands without altering lemEngineClient.ts",
  async run() {
    const bridgePath = path.join(REPO_ROOT, "apps", "web", "src", "lib", "tauriBridge.ts");
    assert.ok(fs.existsSync(bridgePath), `Missing ${bridgePath}`);
    const bridge = fs.readFileSync(bridgePath, "utf8");
    for (const cmd of ["get_engine_endpoints", "open_ekinox_window", "read_import_file", "write_export_file"]) {
      assert.ok(bridge.includes(cmd), `tauriBridge.ts missing IPC command '${cmd}'`);
    }
    const clientSrc = fs.readFileSync(path.join(REPO_ROOT, "apps", "web", "src", "lib", "lemEngineClient.ts"), "utf8");
    assert.ok(!clientSrc.includes("__TAURI_INTERNALS__"), "Preserved lemEngineClient.ts must remain Tauri-agnostic");
  },
});

defineE2ETest({
  id: "T2-TK05-04",
  tier: 2,
  featureIds: [5],
  title: "Boundary: lancer-jumeau-numerique.bat validates syntax, --help, --ekinox, --calculateur, --heritage-2d",
  async run() {
    assert.ok(fs.existsSync(LAUNCHER_BAT), "lancer-jumeau-numerique.bat missing");
    const bat = fs.readFileSync(LAUNCHER_BAT, "utf8");
    assert.match(bat, /48733/);
    assert.match(bat, /48732/);
    assert.match(bat, /5173/);
    assert.match(bat, /--ekinox/i);
    assert.match(bat, /--calculateur/i);
    assert.match(bat, /--heritage-2d/i);
    assert.match(bat, /WGPU_BACKEND=dx12/i);

    const labels = new Set([...bat.matchAll(/^\s*:([A-Za-z0-9_]+)/gm)].map((m) => m[1].toLowerCase()));
    for (const m of bat.matchAll(/\bgoto\s+:?([A-Za-z0-9_]+)/gi)) {
      const target = m[1].toLowerCase();
      if (target !== "eof") assert.ok(labels.has(target), `Undefined batch goto :${target}`);
    }

    const helpRes = await runCmd("cmd", ["/c", LAUNCHER_BAT, "--help"], {
      cwd: REPO_ROOT,
      timeoutMs: 8000,
      input: "\r\n",
    });
    assert.equal(helpRes.code, 0, `--help failed: ${helpRes.stderr}`);
    assert.ok(!/syntax|unexpected|inattendu/i.test(helpRes.stderr));
  },
});

defineE2ETest({
  id: "T2-TK05-05",
  tier: 2,
  featureIds: [5],
  title: "Boundary: browser fallback on Vite :5173 handles cancelled import/export cleanly without uncaught rejections",
  async run() {
    await withBrowserPage({ url: STUDIO_URL, viewport: { width: 1366, height: 768 } }, async (ctx) => {
      await waitForSpatialReady(ctx.page);
      const hasTauri = await ctx.page.evaluate(() => Boolean(/** @type {any} */ (window).__TAURI_INTERNALS__));
      assert.equal(hasTauri, false, "Vite :5173 browser session must not define window.__TAURI_INTERNALS__");
      const importBtn = ctx.page.locator('[data-testid="import-data-btn"]');
      assert.equal(await importBtn.count(), 1, "import-data-btn must exist");
      assert.equal(await importBtn.isVisible(), true, "import-data-btn must be visible");
      assert.equal(await importBtn.isEnabled(), true, "import-data-btn must be enabled");
      const [chooser] = await Promise.all([
        ctx.page.waitForEvent("filechooser", { timeout: 8000 }),
        importBtn.click(),
      ]);
      await chooser.setFiles([]);
      await ctx.page.waitForTimeout(250);
      assert.equal(
        await ctx.page.locator('[role="alert"], [data-testid="ingest-warning"]').count(),
        0,
        "Cancelled filechooser must not emit ingest error banner"
      );
      assertCleanSession(ctx);
    });
  },
});
