import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import {
  AGENT_BASE_URL,
  ENGINE_BASE_URL,
  ENGINE_WS_URL,
  REPO_ROOT,
  defineE2ETest,
  formatMultiProbeCsv,
  generateSyntheticWaveField,
  httpJson,
  probeServiceHealth,
  runCmd,
  wsSession,
} from "../lib/e2e-helpers.mjs";

async function requireEngineUp() {
  const health = await probeServiceHealth(ENGINE_BASE_URL);
  assert.equal(
    health.up,
    true,
    `lem-engine is not reachable at ${ENGINE_BASE_URL}/api/health (${health.error || `HTTP ${health.status}`})`
  );
  return health;
}

function assertFiniteArray(arr, label) {
  assert.ok(Array.isArray(arr) && arr.length > 0, `${label} must be a non-empty array`);
  for (let i = 0; i < arr.length; i++) {
    assert.ok(Number.isFinite(arr[i]), `${label}[${i}] is not finite: ${arr[i]}`);
  }
}

function spectrumPayload(overrides = {}) {
  return {
    scale_denominator: 60.0,
    water_depth_modele_m: 1.0,
    basin_length_m: 36.3,
    basin_width_m: 26.0,
    parois: "Reflechissantes",
    hm0_reel_m: 9.6,
    tp_reel_s: 14.2,
    ...overrides,
  };
}

function froudePayload(overrides = {}) {
  return {
    scale_denominator: 60.0,
    basin_length_m: 36.3,
    basin_width_m: 26.0,
    water_depth_modele_m: 1.0,
    parois: "Reflechissantes",
    hm0_reel_m: 9.6,
    tp_reel_s: 14.2,
    ...overrides,
  };
}

function jsonSeriesPayload(field) {
  return JSON.stringify({
    dt_s: field.dt,
    probes: field.seriesByProbe.map((values_m, idx) => ({
      label: `S${idx + 1}`,
      x_m: field.xProbes[idx],
      values_m,
    })),
  });
}

function sendOversizedJsonRequest(url, totalBytes, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const socket = net.createConnection({
      host: parsed.hostname,
      port: Number(parsed.port || 80),
    });
    const chunks = [];
    let settled = false;
    let bodyTimer = null;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        if (bodyTimer) clearTimeout(bodyTimer);
        socket.destroy();
        reject(new Error(`Timeout waiting for 413 response from ${url}`));
      }
    }, timeoutMs);

    const finish = () => {
      if (settled) return;
      const raw = Buffer.concat(chunks).toString("utf8");
      const m = raw.match(/^HTTP\/\d\.\d\s+(\d{3})/);
      if (m) {
        settled = true;
        clearTimeout(timer);
        if (bodyTimer) clearTimeout(bodyTimer);
        socket.destroy();
        resolve({ status: Number(m[1]), raw });
      }
    };

    socket.on("data", (d) => {
      chunks.push(d);
      const raw = Buffer.concat(chunks).toString("utf8");
      const hdrEnd = raw.indexOf("\r\n\r\n");
      if (hdrEnd >= 0) {
        const clMatch = raw.slice(0, hdrEnd).match(/content-length:\s*(\d+)/i);
        if (!clMatch || Buffer.byteLength(raw.slice(hdrEnd + 4), "utf8") >= Number(clMatch[1])) {
          finish();
        }
      }
    });
    socket.on("end", finish);
    socket.on("close", finish);
    socket.on("error", (err) => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const m = raw.match(/^HTTP\/\d\.\d\s+(\d{3})/);
      if (m) {
        finish();
        return;
      }
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        if (bodyTimer) clearTimeout(bodyTimer);
        reject(err);
      }
    });

    socket.on("connect", () => {
      const header =
        `POST ${parsed.pathname}${parsed.search} HTTP/1.1\r\n` +
        `Host: ${parsed.host}\r\n` +
        `Content-Type: application/json\r\n` +
        `Content-Length: ${totalBytes}\r\n` +
        `Connection: close\r\n\r\n`;
      socket.write(header);
      const chunk = Buffer.alloc(65536, 0x78);
      let sent = 0;
      const pump = () => {
        while (sent < totalBytes && !socket.destroyed && !settled) {
          const n = Math.min(chunk.length, totalBytes - sent);
          const ok = socket.write(n === chunk.length ? chunk : chunk.subarray(0, n));
          sent += n;
          if (!ok) {
            socket.once("drain", pump);
            return;
          }
        }
      };
      // Yield briefly so servers enforcing Content-Length immediately reply 413 before TCP RST on body chunks
      bodyTimer = setTimeout(pump, 35);
    });
  });
}

function extractAlertFlags(data) {
  // Support either explicit boolean flags map (`alerts_flags` / `flags`) or array of alert objects (`alertes` / `alerts`)
  const flagsObj = data?.alert_flags || data?.flags || data?.scale_alerts || {};
  const alertsArr = data?.alertes || data?.alerts || [];
  const textList = Array.isArray(alertsArr)
    ? alertsArr.map((a) => `${a.code || a.critere || ""} ${a.detail || a.message || ""}`.toLowerCase())
    : [];

  return {
    re_bloc_low:
      flagsObj.re_bloc_low === true ||
      data?.re_bloc_low === true ||
      textList.some((s) => s.includes("re_bloc") || s.includes("reynolds") || s.includes("visqueux")),
    bd_low:
      flagsObj.bd_low === true ||
      data?.bd_low === true ||
      textList.some((s) => s.includes("b/d") || s.includes("b / d") || s.includes("largeur")),
    wave_breaking:
      flagsObj.wave_breaking === true ||
      data?.wave_breaking === true ||
      textList.some((s) => s.includes("déferlement") || s.includes("deferlement") || s.includes("h/d") || s.includes("breaking")),
    surface_tension:
      flagsObj.surface_tension === true ||
      data?.surface_tension === true ||
      textList.some((s) => s.includes("tension") || s.includes("capillaire") || s.includes("surface_tension")),
  };
}

// ============================================================================
// Feature #2 — Decouple crates/scene from eframe/egui (T1-F02-01..05, T2-F02-01..05)
// ============================================================================

defineE2ETest({
  id: "T1-F02-01",
  tier: 1,
  featureIds: [10],
  title: "cargo check -p lem-scene --no-default-features compiles headless",
  async run() {
    const res = await runCmd("cargo", ["check", "-p", "lem-scene", "--no-default-features"], {
      timeoutMs: 120_000,
    });
    assert.equal(res.code, 0, `Headless cargo check failed:\n${res.stderr || res.stdout}`);
  },
});

defineE2ETest({
  id: "T1-F02-02",
  tier: 1,
  featureIds: [10],
  title: "cargo tree -p lem-scene --no-default-features contains zero eframe/egui/wgpu",
  async run() {
    const res = await runCmd("cargo", ["tree", "-p", "lem-scene", "--no-default-features"], {
      timeoutMs: 60_000,
    });
    assert.equal(res.code, 0, `cargo tree failed:\n${res.stderr || res.stdout}`);
    assert.doesNotMatch(res.stdout, /\beframe\b/i, "Headless lem-scene must not depend on eframe");
    assert.doesNotMatch(res.stdout, /\begui\b/i, "Headless lem-scene must not depend on egui");
    assert.doesNotMatch(res.stdout, /\bwgpu\b/i, "Headless lem-scene must not depend on wgpu");
  },
});

defineE2ETest({
  id: "T1-F02-03",
  tier: 1,
  featureIds: [10],
  title: "cargo test -p lem-scene --no-default-features passes all math/twin tests",
  async run() {
    const res = await runCmd("cargo", ["test", "-p", "lem-scene", "--no-default-features"], {
      timeoutMs: 120_000,
    });
    assert.equal(res.code, 0, `cargo test -p lem-scene --no-default-features failed:\n${res.stderr || res.stdout}`);
    assert.match(res.stdout, /test result: ok\./);
  },
});

defineE2ETest({
  id: "T1-F02-04",
  tier: 1,
  featureIds: [10],
  title: "cargo test -p lem-scene --features gui compiles and passes GUI-enabled tests",
  async run() {
    const res = await runCmd("cargo", ["test", "-p", "lem-scene", "--features", "gui"], {
      timeoutMs: 120_000,
    });
    assert.equal(res.code, 0, `cargo test -p lem-scene --features gui failed:\n${res.stderr || res.stdout}`);
    assert.match(res.stdout, /test result: ok\./);
  },
});

defineE2ETest({
  id: "T1-F02-05",
  tier: 1,
  featureIds: [10],
  title: "cargo check -p lem-engine compiles cleanly",
  async run() {
    const res = await runCmd("cargo", ["check", "-p", "lem-engine"], {
      timeoutMs: 120_000,
    });
    assert.equal(res.code, 0, `cargo check -p lem-engine failed:\n${res.stderr || res.stdout}`);
  },
});

defineE2ETest({
  id: "T2-F02-01",
  tier: 2,
  featureIds: [10],
  title: "Boundary: gui feature explicitly gates eframe/egui in crates/scene",
  async run() {
    const cargoToml = fs.readFileSync(path.join(REPO_ROOT, "crates", "scene", "Cargo.toml"), "utf8");
    assert.match(cargoToml, /^\s*gui\s*=/m, "crates/scene/Cargo.toml must define 'gui' feature");
    const treeGui = await runCmd("cargo", ["tree", "-p", "lem-scene", "--features", "gui"], {
      timeoutMs: 60_000,
    });
    assert.equal(treeGui.code, 0, `cargo tree --features gui failed:\n${treeGui.stderr}`);
    assert.match(treeGui.stdout, /\beframe\b/i, "gui feature must include eframe");
  },
});

defineE2ETest({
  id: "T2-F02-02",
  tier: 2,
  featureIds: [10],
  title: "Boundary: cargo tree -p lem-engine has zero OpenGL/GUI dependencies",
  async run() {
    const res = await runCmd("cargo", ["tree", "-p", "lem-engine"], { timeoutMs: 60_000 });
    assert.equal(res.code, 0, `cargo tree -p lem-engine failed:\n${res.stderr || res.stdout}`);
    for (const banned of ["eframe", "egui", "wgpu", "glow", "glutin", "winit"]) {
      assert.doesNotMatch(
        res.stdout,
        new RegExp(`\\b${banned}\\b`, "i"),
        `lem-engine dependency tree must not contain ${banned}`
      );
    }
  },
});

defineE2ETest({
  id: "T2-F02-03",
  tier: 2,
  featureIds: [10],
  title: "Boundary: lem-physics compiles and passes tests with pure math dependencies",
  async run() {
    const tree = await runCmd("cargo", ["tree", "-p", "lem-physics"], { timeoutMs: 60_000 });
    assert.equal(tree.code, 0);
    assert.doesNotMatch(tree.stdout, /\b(eframe|egui|tokio|axum|wgpu)\b/i);
    const testRes = await runCmd("cargo", ["test", "-p", "lem-physics"], { timeoutMs: 240_000 });
    assert.equal(testRes.code, 0, `lem-physics tests failed:\n${testRes.stderr || testRes.stdout}`);
  },
});

defineE2ETest({
  id: "T2-F02-04",
  tier: 2,
  featureIds: [10],
  title: "Boundary: static calculator lem-app compiles and passes tests unaffected",
  async run() {
    const res = await runCmd("cargo", ["test", "-p", "lem-app"], { timeoutMs: 240_000 });
    assert.equal(res.code, 0, `cargo test -p lem-app failed:\n${res.stderr || res.stdout}`);
  },
});

defineE2ETest({
  id: "T2-F02-05",
  tier: 2,
  featureIds: [10],
  title: "Boundary: cargo metadata includes lem-engine in Cargo workspace members",
  async run() {
    const res = await runCmd("cargo", ["metadata", "--no-deps", "--format-version", "1"], {
      timeoutMs: 60_000,
    });
    assert.equal(res.code, 0, `cargo metadata failed:\n${res.stderr}`);
    const meta = JSON.parse(res.stdout);
    const names = new Set((meta.packages || []).map((p) => p.name));
    for (const req of ["lem-physics", "lem-domain", "lem-app", "lem-scene", "lem-engine"]) {
      assert.ok(names.has(req), `Workspace missing package '${req}'`);
    }
  },
});

// ============================================================================
// Feature #3 — Headless Rust service lem-engine (T1-F03-01..05, T2-F03-01..05)
// ============================================================================

defineE2ETest({
  id: "T1-F03-01",
  tier: 1,
  featureIds: [10],
  title: "GET /api/health on lem-engine (48733) returns ok, version, capabilities",
  async run() {
    const health = await requireEngineUp();
    assert.equal(health.json?.status, "ok", `Unexpected health payload: ${JSON.stringify(health.json)}`);
    assert.ok(health.json?.version, "Missing version in /api/health");
    assert.ok(health.json?.capabilities, "Missing capabilities in /api/health");
  },
});

defineE2ETest({
  id: "T1-F03-02",
  tier: 1,
  featureIds: [10],
  title: "GET /api/catalog returns Djen Djen A-0..A-8 and Algerian sites",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/catalog`);
    assert.equal(res.status, 200, `GET /api/catalog failed: ${res.status} ${res.text}`);
    const bodyText = res.text;
    for (let i = 0; i <= 8; i++) {
      assert.ok(bodyText.includes(`A-${i}`), `Catalog missing Djen Djen case A-${i}`);
    }
    for (const site of ["bouismail", "alger", "arzew", "djendjen", "benihaoua"]) {
      assert.ok(bodyText.toLowerCase().includes(site), `Catalog missing Algerian site '${site}'`);
    }
  },
});

defineE2ETest({
  id: "T1-F03-03",
  tier: 1,
  featureIds: [10],
  title: "POST /api/wave/spectrum returns JONSWAP 32-64 components + Kr",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/wave/spectrum`, {
      method: "POST",
      body: spectrumPayload({
        gamma: 3.3,
        direction_deg: 0.0,
        kr: 0.35,
      }),
    });
    assert.equal(res.status, 200, `POST /api/wave/spectrum failed: ${res.status} ${res.text}`);
    const comps = res.json?.composantes;
    assert.ok(
      Array.isArray(comps) && comps.length >= 32 && comps.length <= 64,
      `Expected 32..64 spectral composantes, got ${comps?.length}`
    );
    assert.ok(Math.abs(res.json.kr - 0.35) < 1e-9, `Expected kr=0.35, got ${res.json.kr}`);
    assert.ok(Math.abs(res.json.hm0_modele_m - 0.16) < 1e-3, `Expected hm0_modele_m=0.160, got ${res.json.hm0_modele_m}`);
    assert.ok(Math.abs(res.json.tp_modele_s - 1.8332) < 2e-3, `Expected tp_modele_s=1.833, got ${res.json.tp_modele_s}`);
    const c0 = comps[0];
    for (const k of ["amplitude", "k", "omega", "theta", "phase", "cx", "cy"]) {
      assert.ok(Number.isFinite(c0[k]), `Component missing finite '${k}': ${JSON.stringify(c0)}`);
    }
  },
});

defineE2ETest({
  id: "T1-F03-04",
  tier: 1,
  featureIds: [10],
  title: "WS /ws on lem-engine accepts localhost Origin and opens cleanly",
  async run() {
    await requireEngineUp();
    const ws = await wsSession(ENGINE_WS_URL, {
      origin: "http://127.0.0.1:5173",
      waitMs: 500,
    });
    assert.equal(ws.opened, true, `WS failed to open (upgradeStatus=${ws.upgradeStatus})`);
    assert.equal(ws.upgradeStatus, 101);
  },
});

defineE2ETest({
  id: "T1-F03-05",
  tier: 1,
  featureIds: [10],
  title: "Port isolation: lem-engine (48733) is isolated from apps/agent (48732)",
  async run() {
    const engineHealth = await requireEngineUp();
    assert.notEqual(
      engineHealth.json?.service,
      "sbg-ops-agent",
      "48733 must serve lem-engine, not sbg-ops-agent"
    );
    const agentHealth = await probeServiceHealth(AGENT_BASE_URL);
    if (agentHealth.up) {
      assert.equal(agentHealth.json?.service, "sbg-ops-agent");
    }
  },
});

defineE2ETest({
  id: "T2-F03-01",
  tier: 2,
  featureIds: [10],
  title: "Boundary: disallowed Origin rejected with HTTP 403 and WS 1008/403",
  async run() {
    await requireEngineUp();
    const badOrigin = "https://evil.example";
    const httpRes = await httpJson(`${ENGINE_BASE_URL}/api/health`, {
      headers: { Origin: badOrigin },
    });
    const acao = httpRes.headers["access-control-allow-origin"];
    assert.ok(
      httpRes.status === 403 || !acao || acao !== badOrigin,
      `Disallowed Origin was permitted on HTTP (status=${httpRes.status}, ACAO=${acao})`
    );

    const optRes = await httpJson(`${ENGINE_BASE_URL}/api/catalog`, {
      method: "OPTIONS",
      headers: {
        Origin: badOrigin,
        "Access-Control-Request-Method": "GET",
      },
    });
    assert.equal(optRes.status, 403, `Expected OPTIONS 403 for disallowed Origin, got ${optRes.status}`);

    const ws = await wsSession(ENGINE_WS_URL, { origin: badOrigin, waitMs: 500 });
    assert.ok(
      !ws.opened || ws.upgradeStatus === 403 || ws.closeCode === 1008,
      `Disallowed Origin was not rejected on WS (opened=${ws.opened}, status=${ws.upgradeStatus}, close=${ws.closeCode})`
    );
  },
});

defineE2ETest({
  id: "T2-F03-02",
  tier: 2,
  featureIds: [10],
  title: "Boundary: malformed JSON and oversized body return 400/413 without crashing",
  async run() {
    await requireEngineUp();
    const badJsonRes = await httpJson(`${ENGINE_BASE_URL}/api/wave/spectrum`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not_valid_json",
    });
    assert.ok(
      badJsonRes.status === 400 || badJsonRes.status === 422,
      `Expected 400/422 on malformed JSON, got ${badJsonRes.status}`
    );

    const bigRes = await sendOversizedJsonRequest(
      `${ENGINE_BASE_URL}/api/wave/spectrum`,
      16 * 1024 * 1024 + 1024
    );
    assert.equal(
      bigRes.status,
      413,
      `Expected 413 Payload Too Large above 16 MiB MAX_BODY_BYTES, got ${bigRes.status}: ${bigRes.raw}`
    );
    assert.match(bigRes.raw, /payload_too_large/i);

    const postCheck = await probeServiceHealth(ENGINE_BASE_URL);
    assert.equal(postCheck.up, true, "lem-engine became unhealthy after malformed/oversized input");
  },
});

defineE2ETest({
  id: "T2-F03-03",
  tier: 2,
  featureIds: [10],
  title: "Boundary: missing route returns HTTP 404 cleanly",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/__nonexistent_endpoint__`);
    assert.equal(res.status, 404, `Expected 404 for unknown route, got ${res.status}`);
  },
});

defineE2ETest({
  id: "T2-F03-04",
  tier: 2,
  featureIds: [10],
  title: "Boundary: wrong HTTP method returns 405 or 404 cleanly",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/wave/spectrum`, { method: "GET" });
    assert.ok(
      res.status === 405 || res.status === 404,
      `Expected 405/404 for GET /api/wave/spectrum, got ${res.status}`
    );
  },
});

defineE2ETest({
  id: "T2-F03-05",
  tier: 2,
  featureIds: [10],
  title: "Boundary: 10 concurrent catalog + spectrum requests succeed cleanly",
  async run() {
    await requireEngineUp();
    const tasks = [];
    for (let i = 0; i < 5; i++) {
      tasks.push(httpJson(`${ENGINE_BASE_URL}/api/catalog`));
      tasks.push(
        httpJson(`${ENGINE_BASE_URL}/api/wave/spectrum`, {
          method: "POST",
          body: spectrumPayload({ gamma: 3.3, direction_deg: 0.0, kr: 0.25 }),
        })
      );
    }
    const responses = await Promise.all(tasks);
    for (const r of responses) {
      assert.equal(r.status, 200, `Concurrent request failed with ${r.status}: ${r.text}`);
    }
  },
});

// ============================================================================
// Feature #4 — Mansard & Funke (1980) 3+ probe FFT separation (T1-F04-01..05, T2-F04-01..05)
// ============================================================================

async function runMansardFunkeCase({ kr, xProbes, durationS = 51.2, dt = 0.05, waterDepth = 1.0, components = undefined }) {
  await requireEngineUp();
  const field = generateSyntheticWaveField({
    components,
    kr,
    xProbes,
    dt,
    durationS,
    waterDepth,
  });
  const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/mansard-funke`, {
    method: "POST",
    body: {
      probes_x_m: field.xProbes,
      dt_s: field.dt,
      eta_series: field.seriesByProbe,
      water_depth_m: field.waterDepth,
      f_min_hz: 0.25,
      f_max_hz: 1.5,
    },
  });
  return { field, res };
}

defineE2ETest({
  id: "T1-F04-01",
  tier: 1,
  featureIds: [10],
  title: "Mansard-Funke recovers Kr = 0.00 (< 1% error) on 3-probe synthetic signal",
  async run() {
    const { res } = await runMansardFunkeCase({ kr: 0.0, xProbes: [15.0, 15.22, 15.65] });
    assert.equal(res.status, 200, `mansard-funke failed: ${res.status} ${res.text}`);
    assert.ok(
      Math.abs(res.json.kr_global - 0.0) < 0.01,
      `Expected kr_global ~0.00, got ${res.json.kr_global}`
    );
    assertFiniteArray(res.json.freqs_hz, "freqs_hz");
    assertFiniteArray(res.json.s_inc, "s_inc");
    assertFiniteArray(res.json.s_ref, "s_ref");
  },
});

defineE2ETest({
  id: "T1-F04-02",
  tier: 1,
  featureIds: [10],
  title: "Mansard-Funke recovers Kr = 0.25 (< 1% error) on 3-probe synthetic signal",
  async run() {
    const { res } = await runMansardFunkeCase({ kr: 0.25, xProbes: [15.0, 15.22, 15.65] });
    assert.equal(res.status, 200, `mansard-funke failed: ${res.status} ${res.text}`);
    assert.ok(
      Math.abs(res.json.kr_global - 0.25) < 0.01,
      `Expected kr_global=0.25 ± 0.01, got ${res.json.kr_global}`
    );
  },
});

defineE2ETest({
  id: "T1-F04-03",
  tier: 1,
  featureIds: [10],
  title: "Mansard-Funke recovers Kr = 0.50 (< 1% error) on 3-probe synthetic signal",
  async run() {
    const { res } = await runMansardFunkeCase({ kr: 0.5, xProbes: [15.0, 15.22, 15.65] });
    assert.equal(res.status, 200, `mansard-funke failed: ${res.status} ${res.text}`);
    assert.ok(
      Math.abs(res.json.kr_global - 0.5) < 0.01,
      `Expected kr_global=0.50 ± 0.01, got ${res.json.kr_global}`
    );
  },
});

defineE2ETest({
  id: "T1-F04-04",
  tier: 1,
  featureIds: [10],
  title: "Mansard-Funke recovers Kr = 0.85 (< 1% error) and per-bin Kr(f)",
  async run() {
    const { res } = await runMansardFunkeCase({ kr: 0.85, xProbes: [15.0, 15.22, 15.65] });
    assert.equal(res.status, 200, `mansard-funke failed: ${res.status} ${res.text}`);
    assert.ok(
      Math.abs(res.json.kr_global - 0.85) < 0.01,
      `Expected kr_global=0.85 ± 0.01, got ${res.json.kr_global}`
    );
    assertFiniteArray(res.json.kr_f, "kr_f");
    assert.equal(res.json.kr_f.length, res.json.freqs_hz.length);
  },
});

defineE2ETest({
  id: "T1-F04-05",
  tier: 1,
  featureIds: [10],
  title: "Mansard-Funke overdetermined 5-probe array recovers Kr = 0.40 (< 1% error)",
  async run() {
    const { res } = await runMansardFunkeCase({
      kr: 0.4,
      xProbes: [14.7, 15.0, 15.22, 15.65, 16.1],
    });
    assert.equal(res.status, 200, `mansard-funke failed: ${res.status} ${res.text}`);
    assert.ok(
      Math.abs(res.json.kr_global - 0.4) < 0.01,
      `Expected kr_global=0.40 ± 0.01, got ${res.json.kr_global}`
    );
  },
});

defineE2ETest({
  id: "T2-F04-01",
  tier: 2,
  featureIds: [10],
  title: "Boundary: k*dx = n*pi singular spacing triggers singular_masked_bins without NaN",
  async run() {
    // At f = 0.5 Hz (T = 2.0 s), h = 1.0 m -> k ~ 1.1325 rad/m -> lambda ~ 5.548 m -> dx = lambda/2 = 2.774 m
    const f0 = 0.5;
    const dxSing = 2.77401;
    const { res } = await runMansardFunkeCase({
      kr: 0.35,
      xProbes: [12.0, 12.0 + dxSing, 12.0 + 2 * dxSing],
      components: [
        { frequencyHz: f0, amplitude: 0.03, phase: 0.4 },
        { frequencyHz: 0.72, amplitude: 0.025, phase: 1.7 },
      ],
    });
    assert.equal(res.status, 200, `singular case failed: ${res.status} ${res.text}`);
    assertFiniteArray(res.json.s_inc, "s_inc");
    assertFiniteArray(res.json.s_ref, "s_ref");
    assertFiniteArray(res.json.kr_f, "kr_f");
    assert.ok(Number.isFinite(res.json.kr_global), "kr_global must be finite");
    assert.ok(
      Array.isArray(res.json.singular_masked_bins) && res.json.singular_masked_bins.length >= 1,
      `Expected singular_masked_bins >= 1 for equidistant lambda/2 probe spacing, got ${JSON.stringify(res.json.singular_masked_bins)}`
    );
  },
});

defineE2ETest({
  id: "T2-F04-02",
  tier: 2,
  featureIds: [10],
  title: "Boundary: pure standing wave Kr = 1.0 recovers ~1.0 without division by zero",
  async run() {
    const { res } = await runMansardFunkeCase({ kr: 1.0, xProbes: [15.0, 15.22, 15.65] });
    assert.equal(res.status, 200, `Kr=1.0 failed: ${res.status} ${res.text}`);
    assert.ok(
      Math.abs(res.json.kr_global - 1.0) < 0.015,
      `Expected kr_global ~1.0, got ${res.json.kr_global}`
    );
  },
});

defineE2ETest({
  id: "T2-F04-03",
  tier: 2,
  featureIds: [10],
  title: "Boundary: fewer than 3 probes rejected cleanly with 4xx status",
  async run() {
    const { res } = await runMansardFunkeCase({ kr: 0.3, xProbes: [15.0, 15.25] });
    assert.ok(
      res.status >= 400 && res.status < 500,
      `Expected 4xx for < 3 probes, got ${res.status}`
    );
  },
});

defineE2ETest({
  id: "T2-F04-04",
  tier: 2,
  featureIds: [10],
  title: "Boundary: zero-amplitude flat signal produces zero NaN/Inf",
  async run() {
    await requireEngineUp();
    const zeros = new Array(256).fill(0.0);
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/mansard-funke`, {
      method: "POST",
      body: {
        probes_x_m: [15.0, 15.22, 15.65],
        dt_s: 0.05,
        eta_series: [zeros, zeros, zeros],
        water_depth_m: 1.0,
        f_min_hz: 0.25,
        f_max_hz: 1.5,
      },
    });
    assert.ok(res.status === 200 || (res.status >= 400 && res.status < 500));
    if (res.status === 200) {
      assert.ok(Number.isFinite(res.json.kr_global), "kr_global must not be NaN/Inf");
      assertFiniteArray(res.json.s_inc, "s_inc");
    }
  },
});

defineE2ETest({
  id: "T2-F04-05",
  tier: 2,
  featureIds: [10],
  title: "Boundary: shallow (0.35 m) vs deep (4.0 m) dispersion recovers Kr = 0.35",
  async run() {
    for (const depth of [0.35, 4.0]) {
      const { res } = await runMansardFunkeCase({
        kr: 0.35,
        xProbes: [15.0, 15.22, 15.65],
        waterDepth: depth,
      });
      assert.equal(res.status, 200, `depth=${depth} failed: ${res.status}`);
      assert.ok(
        Math.abs(res.json.kr_global - 0.35) < 0.015,
        `depth=${depth}: expected kr_global ~0.35, got ${res.json.kr_global}`
      );
    }
  },
});

// ============================================================================
// Feature #5 — Phase-resolved reconstruction & calibration (T1-F05-01..05, T2-F05-01..05)
// ============================================================================

defineE2ETest({
  id: "T1-F05-01",
  tier: 1,
  featureIds: [10],
  title: "Calibrate on matched synthetic signal passes ±3% verdict (within_3pct == true)",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.35, xProbes: [15.0, 15.22, 15.65], durationS: 51.2 });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        raw_payload: jsonSeriesPayload(field),
        format: "json",
        unit: "m",
        probes_x_m: field.xProbes,
        dt_s: field.dt,
        water_depth_m: field.waterDepth,
        target_hs_m: field.hm0IncidentM,
        target_tp_s: field.tpIncidentS,
      },
    });
    assert.equal(res.status, 200, `calibrate failed: ${res.status} ${res.text}`);
    const r = res.json?.residuals;
    assert.ok(r, "Missing residuals in calibrate response");
    assert.equal(r.within_3pct, true, `Expected within_3pct=true, got ${JSON.stringify(r)}`);
    assert.ok(Math.abs(r.delta_hm0_pct) <= 3.0, `delta_hm0_pct=${r.delta_hm0_pct}`);
    assert.ok(Math.abs(r.delta_tp_pct) <= 3.0, `delta_tp_pct=${r.delta_tp_pct}`);
    assert.ok(Number.isFinite(r.rmse_m) && r.rmse_m >= 0);
  },
});

defineE2ETest({
  id: "T1-F05-02",
  tier: 1,
  featureIds: [10],
  title: "Calibrate via parsed IngestParseResponse converges calibrated_kr to 0.60 ± 0.03",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.6, xProbes: [15.0, 15.22, 15.65], durationS: 51.2 });
    const ingestRes = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: {
        payload: jsonSeriesPayload(field),
        format: "json",
        unit: "m",
        probes_x_m: field.xProbes,
        dt_s: field.dt,
      },
    });
    assert.equal(ingestRes.status, 200, `ingest failed: ${ingestRes.status} ${ingestRes.text}`);
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        parsed: ingestRes.json,
        probes_x_m: field.xProbes,
        dt_s: field.dt,
        water_depth_m: field.waterDepth,
        target_hs_m: field.hm0IncidentM,
        target_tp_s: field.tpIncidentS,
      },
    });
    assert.equal(res.status, 200, `calibrate failed: ${res.status} ${res.text}`);
    assert.ok(
      Math.abs(res.json.calibrated_kr - 0.6) < 0.03,
      `Expected calibrated_kr ~0.60, got ${res.json.calibrated_kr}`
    );
    assert.equal(res.json.residuals.within_3pct, true);
  },
});

defineE2ETest({
  id: "T1-F05-03",
  tier: 1,
  featureIds: [10],
  title: "Calibrate returns finite phase-resolved reconstructed_eta and simulated_eta",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.3, xProbes: [15.0, 15.22, 15.65], durationS: 25.6 });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        raw_payload: jsonSeriesPayload(field),
        format: "json",
        unit: "m",
        probes_x_m: field.xProbes,
        dt_s: field.dt,
        water_depth_m: field.waterDepth,
        target_hs_m: field.hm0IncidentM,
        target_tp_s: field.tpIncidentS,
      },
    });
    assert.equal(res.status, 200, `calibrate failed: ${res.status} ${res.text}`);
    assertFiniteArray(res.json.time_s, "time_s");
    assertFiniteArray(res.json.measured_eta, "measured_eta");
    assertFiniteArray(res.json.reconstructed_eta, "reconstructed_eta");
    assertFiniteArray(res.json.simulated_eta, "simulated_eta");
  },
});

defineE2ETest({
  id: "T1-F05-04",
  tier: 1,
  featureIds: [10],
  title: "Djen Djen A-4 calibration includes mansard_funke spectra and residuals",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.45, xProbes: [15.0, 15.22, 15.65], durationS: 51.2 });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        raw_payload: jsonSeriesPayload(field),
        format: "json",
        unit: "m",
        probes_x_m: field.xProbes,
        dt_s: field.dt,
        water_depth_m: 1.0,
        target_hs_m: field.hm0IncidentM,
        target_tp_s: field.tpIncidentS,
      },
    });
    assert.equal(res.status, 200, `calibrate failed: ${res.status} ${res.text}`);
    assert.ok(res.json.mansard_funke, "Missing mansard_funke sub-object");
    assert.ok(Math.abs(res.json.mansard_funke.kr_global - 0.45) < 0.02);
    assert.equal(res.json.residuals.within_3pct, true);
  },
});

defineE2ETest({
  id: "T1-F05-05",
  tier: 1,
  featureIds: [10],
  title: "Calibrate directly from raw semicolon-delimited cm CSV payload",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.25, xProbes: [15.0, 15.22, 15.65], durationS: 51.2 });
    const csv = formatMultiProbeCsv(field.seriesByProbe, field.dt, { delimiter: ";", unit: "cm" });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        raw_payload: csv,
        format: "csv",
        unit: "cm",
        probes_x_m: field.xProbes,
        dt_s: field.dt,
        water_depth_m: 1.0,
        target_hs_m: field.hm0IncidentM,
        target_tp_s: field.tpIncidentS,
      },
    });
    assert.equal(res.status, 200, `CSV calibrate failed: ${res.status} ${res.text}`);
    assert.equal(res.json.residuals.within_3pct, true);
  },
});

defineE2ETest({
  id: "T2-F05-01",
  tier: 2,
  featureIds: [10],
  title: "Boundary: +3.5% Hm0 mismatch triggers within_3pct == false",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.2, xProbes: [15.0, 15.22, 15.65], durationS: 51.2 });
    const mf = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/mansard-funke`, {
      method: "POST",
      body: {
        probes_x_m: field.xProbes,
        dt_s: field.dt,
        eta_series: field.seriesByProbe,
        water_depth_m: 1.0,
        f_min_hz: 0.25,
        f_max_hz: 1.5,
      },
    });
    assert.equal(mf.status, 200, `mansard-funke failed: ${mf.status} ${mf.text}`);
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        raw_payload: jsonSeriesPayload(field),
        format: "json",
        unit: "m",
        probes_x_m: field.xProbes,
        dt_s: field.dt,
        water_depth_m: 1.0,
        target_hs_m: mf.json.hm0_inc_m / 1.035,
        target_tp_s: field.tpIncidentS,
      },
    });
    assert.equal(res.status, 200, `calibrate failed: ${res.status} ${res.text}`);
    assert.equal(
      res.json.residuals.within_3pct,
      false,
      `+3.5% Hm0 error must fail ±3% gate: ${JSON.stringify(res.json.residuals)}`
    );
    assert.ok(res.json.residuals.delta_hm0_pct > 3.0);
  },
});

defineE2ETest({
  id: "T2-F05-02",
  tier: 2,
  featureIds: [10],
  title: "Boundary: -3.5% Tp shift triggers within_3pct == false",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.2, xProbes: [15.0, 15.22, 15.65], durationS: 51.2 });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        raw_payload: jsonSeriesPayload(field),
        format: "json",
        unit: "m",
        probes_x_m: field.xProbes,
        dt_s: field.dt,
        water_depth_m: 1.0,
        target_hs_m: field.hm0IncidentM,
        target_tp_s: field.tpIncidentS / 0.965,
      },
    });
    assert.equal(res.status, 200, `calibrate failed: ${res.status} ${res.text}`);
    assert.equal(
      res.json.residuals.within_3pct,
      false,
      `-3.5% Tp error must fail ±3% gate: ${JSON.stringify(res.json.residuals)}`
    );
  },
});

defineE2ETest({
  id: "T2-F05-03",
  tier: 2,
  featureIds: [10],
  title: "Boundary: deterministic noisy signal produces finite positive RMSE",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.3, xProbes: [15.0, 15.22, 15.65], durationS: 25.6 });
    const noisy = field.seriesByProbe.map((arr, p) =>
      arr.map((v, i) => v + 0.005 * Math.sin(17.3 * i + p * 1.1))
    );
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        raw_payload: jsonSeriesPayload({ ...field, seriesByProbe: noisy }),
        format: "json",
        unit: "m",
        probes_x_m: field.xProbes,
        dt_s: field.dt,
        water_depth_m: 1.0,
        target_hs_m: field.hm0IncidentM,
        target_tp_s: field.tpIncidentS,
      },
    });
    assert.equal(res.status, 200, `calibrate failed: ${res.status} ${res.text}`);
    assert.ok(Number.isFinite(res.json.residuals.rmse_m) && res.json.residuals.rmse_m > 0);
  },
});

defineE2ETest({
  id: "T2-F05-04",
  tier: 2,
  featureIds: [10],
  title: "Boundary: empty or too-short recording rejected cleanly with 4xx",
  async run() {
    await requireEngineUp();
    const tinyPayload = JSON.stringify({
      dt_s: 0.05,
      probes: [
        { label: "S1", values_m: [0.01, 0.02] },
        { label: "S2", values_m: [0.01, 0.02] },
        { label: "S3", values_m: [0.01, 0.02] },
      ],
    });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        raw_payload: tinyPayload,
        format: "json",
        unit: "m",
        probes_x_m: [15.0, 15.22, 15.65],
        dt_s: 0.05,
        water_depth_m: 1.0,
        target_hs_m: 0.16,
        target_tp_s: 1.833,
      },
    });
    assert.ok(res.status >= 400 && res.status < 500, `Expected 4xx for tiny series, got ${res.status}`);
  },
});

defineE2ETest({
  id: "T2-F05-05",
  tier: 2,
  featureIds: [10],
  title: "Boundary: mismatched probe coordinates vs series length returns 4xx",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.3, xProbes: [15.0, 15.22, 15.65], durationS: 10.0 });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/calibrate`, {
      method: "POST",
      body: {
        raw_payload: jsonSeriesPayload(field),
        format: "json",
        unit: "m",
        probes_x_m: [15.0, 15.22, 15.65, 16.1],
        dt_s: field.dt,
        water_depth_m: 1.0,
        target_hs_m: field.hm0IncidentM,
        target_tp_s: field.tpIncidentS,
      },
    });
    assert.ok(res.status >= 400 && res.status < 500, `Expected 4xx on probe mismatch, got ${res.status}`);
  },
});

// ============================================================================
// Feature #6 — Multi-format ingestion & datasets (T1-F06-01..05, T2-F06-01..05)
// ============================================================================

defineE2ETest({
  id: "T1-F06-01",
  tier: 1,
  featureIds: [10],
  title: "Ingest semicolon CSV in cm and convert to meters",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({
      components: [{ frequencyHz: 0.5, amplitude: 0.16, phase: 0 }],
      kr: 0.0,
      xProbes: [15.0, 15.22, 15.65],
      dt: 0.05,
      durationS: 4.0,
    });
    const csv = formatMultiProbeCsv(field.seriesByProbe, 0.05, { delimiter: ";", unit: "cm" });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: { payload: csv, format: "csv", unit: "cm" },
    });
    assert.equal(res.status, 200, `ingest CSV cm failed: ${res.status} ${res.text}`);
    assert.equal(res.json?.detected_format, "csv");
    const s0 = res.json?.probes?.[0]?.values_m;
    assertFiniteArray(s0, "probes[0].values_m");
    const maxAbs = Math.max(...s0.map(Math.abs));
    assert.ok(maxAbs > 0.14 && maxAbs < 0.18, `Expected ~0.16 m after cm->m, got ${maxAbs}`);
  },
});

defineE2ETest({
  id: "T1-F06-02",
  tier: 1,
  featureIds: [10],
  title: "Ingest comma CSV in mm and convert to meters",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({
      components: [{ frequencyHz: 0.5, amplitude: 0.16, phase: 0 }],
      kr: 0.0,
      xProbes: [15.0, 15.22, 15.65],
      dt: 0.05,
      durationS: 4.0,
    });
    const csv = formatMultiProbeCsv(field.seriesByProbe, 0.05, { delimiter: ",", unit: "mm" });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: { payload: csv, format: "csv", unit: "mm" },
    });
    assert.equal(res.status, 200, `ingest CSV mm failed: ${res.status} ${res.text}`);
    assert.equal(res.json?.detected_format, "csv");
    const s0 = res.json?.probes?.[0]?.values_m;
    assertFiniteArray(s0, "probes[0].values_m");
    const maxAbs = Math.max(...s0.map(Math.abs));
    assert.ok(maxAbs > 0.14 && maxAbs < 0.18, `Expected ~0.16 m after mm->m, got ${maxAbs}`);
  },
});

defineE2ETest({
  id: "T1-F06-03",
  tier: 1,
  featureIds: [10],
  title: "Ingest tab-delimited TSV in meters",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.2, xProbes: [15.0, 15.22, 15.65], durationS: 4.0 });
    const tsv = formatMultiProbeCsv(field.seriesByProbe, 0.05, { delimiter: "\t", unit: "m" });
    const res = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: { filename: "probes.tsv", payload: tsv, format: "auto", unit: "m" },
    });
    assert.equal(res.status, 200, `ingest TSV failed: ${res.status} ${res.text}`);
    assert.equal(res.json?.detected_format, "csv");
    assert.equal(res.json?.probes?.length, 3);
    assertFiniteArray(res.json?.probes?.[0]?.values_m, "tsv probes[0].values_m");
  },
});

defineE2ETest({
  id: "T1-F06-04",
  tier: 1,
  featureIds: [10],
  title: "Ingest JSON series and recorded Ekinox V4 session (gg83o)",
  async run() {
    await requireEngineUp();
    const field = generateSyntheticWaveField({ kr: 0.25, xProbes: [15.0, 15.22, 15.65], durationS: 4.0 });
    const jsonRes = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: {
        filename: "series.json",
        payload: jsonSeriesPayload(field),
        format: "json",
        unit: "m",
      },
    });
    assert.equal(jsonRes.status, 200, `ingest JSON failed: ${jsonRes.status} ${jsonRes.text}`);
    assert.equal(jsonRes.json?.detected_format, "json");
    assert.equal(jsonRes.json?.probes?.length, 3);
    assertFiniteArray(jsonRes.json?.probes?.[0]?.values_m, "json probes[0].values_m");

    const ggPath = path.join(REPO_ROOT, "apps", "agent", "sessions", "session-1790598575784-gg83o", "telemetry.csv");
    assert.ok(fs.existsSync(ggPath), `Missing ${ggPath}`);
    const csvSample = fs.readFileSync(ggPath, "utf8").split(/\r?\n/).slice(0, 201).join("\n");
    const res = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: { filename: "telemetry.csv", payload: csvSample, format: "ekinox", unit: "m" },
    });
    assert.equal(res.status, 200, `ingest Ekinox V4 failed: ${res.status} ${res.text}`);
    assert.equal(res.json?.detected_format, "ekinox");
    assert.ok(Array.isArray(res.json?.probes) && res.json.probes.length >= 1);
    assert.equal(res.json.probes[0].label, "heaveM");
    assert.ok(res.json.sample_count > 0 && res.json.sample_count < 150, "Interleaved EKF_EULER rows must not invent heaveM samples");
    assertFiniteArray(res.json.probes[0].values_m, "ekinox heaveM values_m");
  },
});

defineE2ETest({
  id: "T1-F06-05",
  tier: 1,
  featureIds: [10],
  title: "Catalog matches extremes_results.json (5 sites) & ingests valid NetCDF",
  async run() {
    await requireEngineUp();
    const extremes = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "data", "houle", "extremes_results.json"), "utf8")
    );
    const sites = Object.keys(extremes);
    assert.deepEqual(sites.sort(), ["alger", "arzew", "benihaoua", "bouismail", "djendjen"]);

    const catRes = await httpJson(`${ENGINE_BASE_URL}/api/catalog`);
    assert.equal(catRes.status, 200);
    for (const s of sites) {
      assert.ok(catRes.text.toLowerCase().includes(s), `Catalog missing site ${s}`);
    }

    const ncPath = path.join(REPO_ROOT, "data", "houle", "bouismail_2024_01.nc");
    const ncRes = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: {
        filename: "bouismail_2024_01.nc",
        format: "netcdf",
        encoding: "base64",
        payload: fs.readFileSync(ncPath).toString("base64"),
      },
    });
    assert.equal(ncRes.status, 200, `Valid NetCDF ingest failed: ${ncRes.status} ${ncRes.text}`);
    assert.equal(ncRes.json?.detected_format, "netcdf");
    assert.equal(ncRes.json?.metadata?.masked_all, false);
    assert.ok(ncRes.json?.sample_count > 0, "Expected non-empty valid bouismail_2024_01.nc samples");
    assert.equal(ncRes.json?.provenance?.niveau, "[F]");
    assertFiniteArray(ncRes.json?.probes?.[0]?.values_m, "bouismail_2024_01.nc values_m");
  },
});

defineE2ETest({
  id: "T2-F06-01",
  tier: 2,
  featureIds: [10],
  title: "Boundary: 100%-masked NaN NetCDF (larhat_1985_1994.nc) handled gracefully without NaN",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: {
        path: "data/houle/tmp/larhat_1985_1994.nc",
        format: "netcdf",
      },
    });
    assert.equal(res.status, 200, `Expected 200 diagnostic response for masked larhat.nc, got ${res.status}: ${res.text}`);
    assert.ok(!res.text.includes("NaN"), "Response JSON must never serialize raw NaN");
    assert.equal(res.json?.detected_format, "netcdf");
    assert.equal(res.json?.metadata?.masked_all, true, `Expected metadata.masked_all=true: ${res.text}`);
    assert.equal(res.json?.sample_count, 0);
    assert.equal(res.json?.provenance?.niveau, "[NV]");
    assert.equal(res.json?.provenance?.presentable, false);
    assert.ok(Array.isArray(res.json?.warnings) && res.json.warnings.length > 0);
  },
});

defineE2ETest({
  id: "T2-F06-02",
  tier: 2,
  featureIds: [10],
  title: "Boundary: malformed CSV with non-numeric garbage rejected cleanly with 4xx",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: {
        payload: "t_s,S1_m,S2_m,S3_m\nabc,def,ghi,jkl\nfoo,bar,baz,qux\n",
        format: "csv",
        unit: "m",
      },
    });
    assert.ok(res.status >= 400 && res.status < 500, `Expected 4xx on non-numeric CSV, got ${res.status}`);
  },
});

defineE2ETest({
  id: "T2-F06-03",
  tier: 2,
  featureIds: [10],
  title: "Boundary: Ekinox V1 legacy (vsy66, 9-col CSV) parses by header name cleanly",
  async run() {
    await requireEngineUp();
    const v1Path = path.join(REPO_ROOT, "apps", "agent", "sessions", "session-1786973486306-vsy66", "telemetry.csv");
    assert.ok(fs.existsSync(v1Path), `Missing ${v1Path}`);
    const csvSample = fs.readFileSync(v1Path, "utf8").split(/\r?\n/).slice(0, 201).join("\n");
    const res = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: { filename: "telemetry.csv", payload: csvSample, format: "ekinox", unit: "m" },
    });
    assert.equal(res.status, 200, `Ekinox V1 CSV parse failed: ${res.status} ${res.text}`);
    assert.equal(res.json?.detected_format, "ekinox");
    assertFiniteArray(res.json?.probes?.[0]?.values_m, "vsy66 heaveM");
  },
});

defineE2ETest({
  id: "T2-F06-04",
  tier: 2,
  featureIds: [10],
  title: "Boundary: negative or zero dt_s rejected cleanly with 4xx",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: {
        payload: JSON.stringify({
          dt_s: -0.05,
          probes: [{ label: "S1", values_m: [0.01, 0.02, 0.03, 0.04] }],
        }),
        format: "json",
        unit: "m",
      },
    });
    assert.ok(res.status >= 400 && res.status < 500, `Expected 4xx on negative dt_s, got ${res.status}`);
  },
});

defineE2ETest({
  id: "T2-F06-05",
  tier: 2,
  featureIds: [10],
  title: "Boundary: unclosed Ekinox session (s6rj4) handled cleanly without crash",
  async run() {
    await requireEngineUp();
    const s6Path = path.join(REPO_ROOT, "apps", "agent", "sessions", "session-1787576725660-s6rj4", "session.json");
    assert.ok(fs.existsSync(s6Path), `Missing ${s6Path}`);
    const csvPath = path.join(REPO_ROOT, "apps", "agent", "sessions", "session-1787576725660-s6rj4", "telemetry.csv");
    const csvSample = fs.readFileSync(csvPath, "utf8").split(/\r?\n/).slice(0, 150).join("\n");
    const res = await httpJson(`${ENGINE_BASE_URL}/api/ingest/parse`, {
      method: "POST",
      body: { filename: "telemetry.csv", payload: csvSample, format: "ekinox", unit: "m" },
    });
    assert.equal(res.status, 200, `Unclosed session s6rj4 parse failed: ${res.status} ${res.text}`);
    assert.equal(res.json?.detected_format, "ekinox");
    assertFiniteArray(res.json?.probes?.[0]?.values_m, "s6rj4 heaveM");
  },
});

// ============================================================================
// Feature #7 — Bidirectional Froude scaling & guardrails (T1-F07-01..05, T2-F07-01..05)
// ============================================================================

defineE2ETest({
  id: "T1-F07-01",
  tier: 1,
  featureIds: [10],
  title: "Froude evaluates Djen Djen A-6 (9.60 m, 14.20 s) at 1:60 -> (0.160 m, 1.833 s)",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload(),
    });
    assert.equal(res.status, 200, `froude/evaluate failed: ${res.status} ${res.text}`);
    const hm0Mod = res.json?.bilan?.hm0_modele_m;
    const tpMod = res.json?.bilan?.tp_modele_s;
    assert.ok(Math.abs(hm0Mod - 0.16) < 1e-3, `Expected hm0_modele_m=0.160, got ${hm0Mod}`);
    assert.ok(Math.abs(tpMod - 1.8332) < 2e-3, `Expected tp_modele_s=1.833, got ${tpMod}`);
  },
});

defineE2ETest({
  id: "T1-F07-02",
  tier: 1,
  featureIds: [10],
  title: "Froude scaling factors match lambda_t = sqrt(lambda), lambda_q = lambda^1.5, lambda_M = lambda^3",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload(),
    });
    assert.equal(res.status, 200, `froude/evaluate failed: ${res.status} ${res.text}`);
    const b = res.json?.bilan;
    const lam = 1.0 / 60.0;
    assert.ok(Math.abs(b.lambda - lam) < 1e-6);
    assert.ok(Math.abs(b.lambda_t - Math.sqrt(lam)) < 1e-6);
    assert.ok(Math.abs(b.facteur_debit - Math.pow(lam, 1.5)) < 1e-6);
    assert.ok(Math.abs(b.facteur_masse - Math.pow(lam, 3)) < 1e-9);
    const tpRatio = b.tp_modele_s / 14.2;
    assert.ok(Math.abs(tpRatio - Math.sqrt(lam)) < 1e-5);
  },
});

defineE2ETest({
  id: "T1-F07-03",
  tier: 1,
  featureIds: [10],
  title: "Froude endpoint returns EurOtop/Van der Meer verdicts with [F]/[C]/[M] provenance",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({
        niveau_eau_reel_m: 0.87,
        tm_minus_1_0_reel_s: 12.83,
        tm_reel_s: 11.0,
        cot_alpha: 3.0,
        revanche_m: 6.0,
        dn50_m: 2.0,
        cube_m: 2.0,
        delta: 1.4,
        n_vagues: 3000.0,
        sd_admissible: 2.0,
        permeabilite: 0.4,
        q_admissible_l_s_m: 10.0,
        revetement: "CubesRainures",
      }),
    });
    assert.equal(res.status, 200, `froude/evaluate failed: ${res.status} ${res.text}`);
    assert.equal(res.json?.eurotop?.status, "computed");
    assert.equal(res.json?.van_der_meer?.status, "computed");
    assert.match(res.text, /\[(F|C|M)\]/, `Expected [F]/[C]/[M] provenance tag in ${res.text}`);
  },
});

defineE2ETest({
  id: "T1-F07-04",
  tier: 1,
  featureIds: [10],
  title: "Froude preserves A-0 vs A-1 vs A-8 distinctness",
  async run() {
    await requireEngineUp();
    const a0 = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({ hm0_reel_m: 6.0, tp_reel_s: 12.0, niveau_eau_reel_m: 0.23 }),
    });
    const a1 = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({ hm0_reel_m: 6.3, tp_reel_s: 12.3, niveau_eau_reel_m: 0.25 }),
    });
    const a8 = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({ hm0_reel_m: 10.5, tp_reel_s: 15.3, niveau_eau_reel_m: -0.51 }),
    });
    assert.equal(a0.status, 200);
    assert.equal(a1.status, 200);
    assert.equal(a8.status, 200);
    const h0 = a0.json?.bilan?.hm0_modele_m;
    const h1 = a1.json?.bilan?.hm0_modele_m;
    const h8 = a8.json?.bilan?.hm0_modele_m;
    assert.ok(Math.abs(h0 - 0.1) < 1e-4);
    assert.ok(Math.abs(h1 - 0.105) < 1e-4);
    assert.ok(Math.abs(h8 - 0.175) < 1e-4);
    assert.notEqual(h0, h1);
    assert.notEqual(h1, h8);
  },
});

defineE2ETest({
  id: "T1-F07-05",
  tier: 1,
  featureIds: [10],
  title: "Djen Djen A-6 baseline (d=1m, B=26m, cube=2m) passes without breaking/width alerts",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({ cube_m: 2.0 }),
    });
    assert.equal(res.status, 200, `froude/evaluate failed: ${res.status} ${res.text}`);
    const flags = extractAlertFlags(res.json);
    assert.equal(flags.wave_breaking, false);
    assert.equal(flags.bd_low, false);
    assert.equal(flags.surface_tension, false);
    assert.equal(flags.re_bloc_low, false);
  },
});

defineE2ETest({
  id: "T2-F07-01",
  tier: 2,
  featureIds: [10],
  title: "Boundary: Re_bloc < 3e4 triggers re_bloc_low scale alert",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({
        scale_denominator: 100.0,
        hm0_reel_m: 2.0,
        tp_reel_s: 8.0,
        cube_m: 0.8,
      }),
    });
    assert.equal(res.status, 200, `froude/evaluate failed: ${res.status} ${res.text}`);
    const flags = extractAlertFlags(res.json);
    assert.equal(flags.re_bloc_low, true, `Expected re_bloc_low=true, got ${res.text}`);
    assert.ok(res.json.bilan.reynolds_bloc < 3.0e4);
  },
});

defineE2ETest({
  id: "T2-F07-02",
  tier: 2,
  featureIds: [10],
  title: "Boundary: B/D < 25 triggers bd_low lateral-wall alert",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({
        basin_width_m: 0.5,
        cube_m: 2.0,
      }),
    });
    assert.equal(res.status, 200, `froude/evaluate failed: ${res.status} ${res.text}`);
    const flags = extractAlertFlags(res.json);
    assert.equal(flags.bd_low, true, `Expected bd_low=true for B/D=15, got ${res.text}`);
  },
});

defineE2ETest({
  id: "T2-F07-03",
  tier: 2,
  featureIds: [10],
  title: "Boundary: H/d >= 0.78 triggers wave_breaking critical alert",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({
        water_depth_modele_m: 0.18,
        cube_m: 2.0,
      }),
    });
    assert.equal(res.status, 200, `froude/evaluate failed: ${res.status} ${res.text}`);
    const flags = extractAlertFlags(res.json);
    assert.equal(flags.wave_breaking, true, `Expected wave_breaking=true for H/d=0.89, got ${res.text}`);
  },
});

defineE2ETest({
  id: "T2-F07-04",
  tier: 2,
  featureIds: [10],
  title: "Boundary: Tp_m < 0.35 or Hm0_m < 0.02 triggers surface_tension alert",
  async run() {
    await requireEngineUp();
    const res = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({
        hm0_reel_m: 0.9,
        tp_reel_s: 2.5,
        cube_m: 2.0,
      }),
    });
    assert.equal(res.status, 200, `froude/evaluate failed: ${res.status} ${res.text}`);
    const flags = extractAlertFlags(res.json);
    assert.equal(flags.surface_tension, true, `Expected surface_tension=true, got ${res.text}`);
  },
});

defineE2ETest({
  id: "T2-F07-05",
  tier: 2,
  featureIds: [10],
  title: "Boundary: invalid scale <= 0 rejected with 4xx; unverified inputs flagged [NV]",
  async run() {
    await requireEngineUp();
    const badScale = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({ scale_denominator: 0 }),
    });
    assert.ok(
      badScale.status >= 400 && badScale.status < 500,
      `Expected 4xx on scale_denominator=0, got ${badScale.status}`
    );

    const unverifiedRes = await httpJson(`${ENGINE_BASE_URL}/api/froude/evaluate`, {
      method: "POST",
      body: froudePayload({
        tm_minus_1_0_reel_s: 12.83,
        tm_reel_s: 11.0,
        cot_alpha: 3.0,
        revanche_m: 6.0,
        dn50_m: 2.0,
        cube_m: 2.0,
        delta: 1.4,
        n_vagues: 3000.0,
        sd_admissible: 2.0,
        permeabilite: 0.4,
        q_admissible_l_s_m: 10.0,
        revetement: "CubesRainures",
        provenance_entrees: { revanche_m: "[NV]" },
      }),
    });
    assert.equal(unverifiedRes.status, 200, `unverified evaluate failed: ${unverifiedRes.status} ${unverifiedRes.text}`);
    assert.equal(unverifiedRes.json?.eurotop?.status, "computed");
    assert.equal(unverifiedRes.json.eurotop.result.presentable, false);
    assert.equal(unverifiedRes.json.eurotop.result.provenance.niveau, "[NV]");
  },
});

// ============================================================================
// Option A V2 HTTP Contracts (Copernicus V2, Study V2, R-04 Export, Probes, Separate V2, CLASH)
// ============================================================================

function studyAntiferLargePayload(pente = 0.02, betaDeg = 25.0, prov = "[L]") {
  return {
    id: "e2e-djen-v2",
    titre: "E2E Digue Antifer Djen Djen",
    structure: {
      kind: "talus_blocs_beton",
      nom: "Carapace Antifer",
      cot_alpha: 2.0,
      dn_m: 2.0,
      rho_beton: 2400.0,
      bloc: "antifer",
      zone: "tronc_non_deferlant",
      nod_admissible: 0.5,
      n_vagues: 3000,
      rc_m: 3.5,
      revetement_eurotop: "antifer",
    },
    etat_mer: {
      hm0_m: 6.8,
      tp_s: 12.0,
      tm_s: 10.5,
      beta_deg: betaDeg,
      est_au_large: true,
      bathymetrie_transfert: {
        d_large_m: 50.0,
        d_toe_m: 15.0,
        pente_avant_plage_tan: pente,
        k_d: 1.0,
      },
      provenance_houle: prov,
      source_houle: "Copernicus Djen Djen",
    },
    q_admissible_l_s_m: 50.0,
    niveau_surete: "Design",
  };
}

function clashQueryPayload(overrides = {}) {
  return {
    hm0_toe_m: 0.1,
    tm_m1_0_toe_s: 1.6,
    beta_deg: 20.0,
    h_m: 0.25,
    ht_m: 0.25,
    bt_m: 0.0,
    hb_m: 0.0,
    b_berm_m: 0.0,
    rc_m: 0.12,
    ac_m: 0.12,
    gc_m: 0.0,
    cotad: 2.0,
    cotaincl: 2.0,
    gf: 0.5,
    k: 10,
    ...overrides,
  };
}

defineE2ETest({
  id: "T1-F06-V2",
  tier: 1,
  featureIds: [10],
  title: "GET /api/datasets/copernicus returns 6 Algerian sites with promoted coastal larhat ([F]/[C])",
  async run() {
    await requireEngineUp();
    const cat = await httpJson(`${ENGINE_BASE_URL}/api/catalog`);
    assert.equal(cat.status, 200);
    assert.equal(cat.json?.enclosures?.length, 4, "Expected 4 V2 enclosures in /api/catalog");
    assert.equal(cat.json?.sensor_plan_presets?.length, 4, "Expected 4 V2 sensor_plan_presets in /api/catalog");

    const res = await httpJson(`${ENGINE_BASE_URL}/api/datasets/copernicus`);
    assert.equal(res.status, 200, `copernicus V2 failed: ${res.status} ${res.text}`);
    const sites = res.json?.sites || [];
    assert.equal(sites.length, 6, `Expected 6 Copernicus V2 sites, got ${sites.length}`);
    for (const id of ["bouismail", "alger", "arzew", "djendjen", "larhat", "benihaoua"]) {
      assert.ok(sites.some((s) => s.id === id), `Missing Copernicus V2 site '${id}'`);
    }
    const larhat = sites.find((s) => s.id === "larhat");
    assert.equal(larhat.status, "ValidComputed");
    assert.equal(larhat.provenance?.presentable, true);
    assert.notEqual(larhat.provenance?.niveau, "[NV]");
    assert.ok(Math.abs(larhat.dist_km - 0.76133) < 0.02, `Expected larhat dist_km ~0.761, got ${larhat.dist_km}`);
    const rl50 = larhat.return_levels.find((r) => r.return_period_years === 50);
    const rl100 = larhat.return_levels.find((r) => r.return_period_years === 100);
    assert.ok(rl50 && Math.abs(rl50.hs_m - 5.6259) < 0.01, `Unexpected Larhat Hs50: ${rl50?.hs_m}`);
    assert.ok(rl100 && Math.abs(rl100.hs_m - 5.8968) < 0.01, `Unexpected Larhat Hs100: ${rl100?.hs_m}`);
    assert.equal(larhat.vtm02_available, true);
    assert.equal(larhat.vtm10_available, true);
  },
});

defineE2ETest({
  id: "T1-F07-V2",
  tier: 1,
  featureIds: [10],
  title: "POST /api/study/evaluate computes offshore->toe propagation, Dean, ±beta symmetry & caisson",
  async run() {
    await requireEngineUp();
    const pos = await httpJson(`${ENGINE_BASE_URL}/api/study/evaluate`, {
      method: "POST",
      body: studyAntiferLargePayload(0.02, 25.0, "[F]"),
    });
    const neg = await httpJson(`${ENGINE_BASE_URL}/api/study/evaluate`, {
      method: "POST",
      body: studyAntiferLargePayload(0.02, -25.0, "[F]"),
    });
    assert.equal(pos.status, 200, `study/evaluate failed: ${pos.status} ${pos.text}`);
    assert.equal(neg.status, 200, `study/evaluate -beta failed: ${neg.status} ${neg.text}`);
    assert.equal(pos.json.capacite_status, "calculable");
    assert.equal(pos.json.est_presentable, true);
    assert.ok(pos.json.propagation && pos.json.propagation.h_1_3_toe_m > 0);
    assert.ok(Math.abs(pos.json.propagation.beta_toe_deg) < 25.0);
    assert.ok(pos.json.dean && Number.isFinite(pos.json.dean.ursell));
    assert.ok(
      Math.abs(pos.json.surverse.valeur - neg.json.surverse.valeur) < 1e-10,
      `±beta symmetry violated: ${pos.json.surverse.valeur} vs ${neg.json.surverse.valeur}`
    );

    const cai = await httpJson(`${ENGINE_BASE_URL}/api/study/evaluate`, {
      method: "POST",
      body: {
        id: "e2e-caisson-v2",
        titre: "E2E Caisson Djen Djen",
        structure: {
          kind: "caisson_composite",
          nom: "Caisson -13m",
          d_berme_m: 13.0,
          h_prime_m: 15.0,
          h_c_m: 6.0,
          largeur_b_m: 22.0,
          largeur_berme_bm_m: 10.0,
          w_eff_kn_par_m: 4500.0,
          mu_frottement: 0.6,
          regle_moins_15_deg: true,
          rho_roche_berme: 2650.0,
          reflexion_clapotis: 0.9,
          d50_sediment_m: 0.0002,
        },
        etat_mer: {
          hm0_m: 5.2,
          tp_s: 11.0,
          tm_minus_1_0_s: 10.0,
          beta_deg: 30.0,
          profondeur_toe_m: 18.0,
          est_au_large: false,
          provenance_houle: "[L]",
        },
        sf_caisson_min: 1.2,
      },
    });
    assert.equal(cai.status, 200, `caisson evaluate failed: ${cai.status} ${cai.text}`);
    assert.ok(cai.json.caisson?.p1_kpa > 0 && cai.json.caisson?.berme_m50_t > 0.3);
  },
});

defineE2ETest({
  id: "T2-F07-V2",
  tier: 2,
  featureIds: [10],
  title: "Boundary: /api/study/evaluate rejects null offshore slope/beta (AG-04) & flags [NV] structures",
  async run() {
    await requireEngineUp();
    const noSlope = await httpJson(`${ENGINE_BASE_URL}/api/study/evaluate`, {
      method: "POST",
      body: studyAntiferLargePayload(null, 25.0, "[F]"),
    });
    assert.equal(noSlope.status, 400, `Expected 400 when pente_avant_plage_tan=null, got ${noSlope.status}`);

    const noBeta = await httpJson(`${ENGINE_BASE_URL}/api/study/evaluate`, {
      method: "POST",
      body: studyAntiferLargePayload(0.02, null, "[F]"),
    });
    assert.equal(noBeta.status, 400, `Expected 400 when beta_deg=null, got ${noBeta.status}`);

    for (const kind of ["port_agitation", "navire_tenue6_dof"]) {
      const nv = await httpJson(`${ENGINE_BASE_URL}/api/study/evaluate`, {
        method: "POST",
        body: {
          id: `e2e-${kind}`,
          titre: `E2E ${kind}`,
          structure: { kind, nom: `Test ${kind}` },
          etat_mer: { hm0_m: 3.0, tp_s: 9.0, est_au_large: false, provenance_houle: "[L]" },
        },
      });
      assert.equal(nv.status, 200, `${kind} evaluate failed: ${nv.status}`);
      assert.equal(nv.json.est_presentable, false);
      assert.equal(nv.json.capacite_status, "estimation_non_disponible");
      assert.ok(nv.json.message_indisponibilite);
    }
  },
});

defineE2ETest({
  id: "T1-F03-V2",
  tier: 1,
  featureIds: [10],
  title: "POST /api/study/export returns 200 for verified [L] study & POST /api/clash/analogues queries 8,864 rows",
  async run() {
    await requireEngineUp();
    const expOk = await httpJson(`${ENGINE_BASE_URL}/api/study/export`, {
      method: "POST",
      body: {
        titre: "Djen Djen Valide E2E",
        horodatage: "2026-11-28T15:00:00Z",
        evaluation: studyAntiferLargePayload(0.02, 20.0, "[L]"),
        format: "json",
      },
    });
    assert.equal(expOk.status, 200, `study/export valid failed: ${expOk.status} ${expOk.text}`);
    assert.equal(expOk.json.est_presentable, true);
    assert.equal(expOk.json.bloque_par_r04, false);
    assert.equal(expOk.json.est_brouillon_nv, false);
    assert.ok(expOk.json.nom_fichier.endsWith(".json"));

    const clashPos = await httpJson(`${ENGINE_BASE_URL}/api/clash/analogues`, {
      method: "POST",
      body: clashQueryPayload({ beta_deg: 20.0 }),
    });
    const clashNeg = await httpJson(`${ENGINE_BASE_URL}/api/clash/analogues`, {
      method: "POST",
      body: clashQueryPayload({ beta_deg: -20.0 }),
    });
    assert.equal(clashPos.status, 200, `clash/analogues failed: ${clashPos.status} ${clashPos.text}`);
    assert.equal(clashNeg.status, 200);
    assert.equal(clashPos.json.corpus_rows, 8864);
    assert.equal(clashPos.json.wf_pool_rows, 8195);
    assert.equal(clashPos.json.analogues.length, 10);
    assert.equal(clashPos.json.est_presentable, true);
    assert.ok(Number.isFinite(clashPos.json.q_median_m3_s_m));
    assert.ok(Math.abs(clashPos.json.d_mean - clashNeg.json.d_mean) < 1e-12);
  },
});

defineE2ETest({
  id: "T2-F03-V2",
  tier: 2,
  featureIds: [10],
  title: "Boundary: /api/study/export enforces 403 r04_blocked vs 200 draft & CLASH blocks OutOfDomain",
  async run() {
    await requireEngineUp();
    const nvEval = studyAntiferLargePayload(0.02, 20.0, "[NV]");
    const blocked = await httpJson(`${ENGINE_BASE_URL}/api/study/export`, {
      method: "POST",
      body: {
        titre: "Djen Djen NV E2E",
        horodatage: "2026-11-28T15:00:01Z",
        evaluation: nvEval,
      },
    });
    assert.equal(blocked.status, 403, `Expected 403 r04_blocked, got ${blocked.status}: ${blocked.text}`);
    assert.equal(blocked.json?.error, "r04_blocked");
    assert.equal(blocked.json?.bloque_par_r04, true);

    const draft = await httpJson(`${ENGINE_BASE_URL}/api/study/export`, {
      method: "POST",
      body: {
        titre: "Djen Djen Brouillon E2E",
        horodatage: "2026-11-28T15:00:02Z",
        evaluation: nvEval,
        allow_non_verifie_draft: true,
      },
    });
    assert.equal(draft.status, 200, `Expected 200 draft export, got ${draft.status}`);
    assert.equal(draft.json.est_brouillon_nv, true);
    assert.ok(draft.json.contenu_texte.includes("BROUILLON NON CERTIFIÉ [NV]"));

    const ood = await httpJson(`${ENGINE_BASE_URL}/api/clash/analogues`, {
      method: "POST",
      body: clashQueryPayload({ hm0_toe_m: 9.0, beta_deg: 85.0, cotad: 20.0, cotaincl: 20.0, rc_m: -5.0, ac_m: -5.0 }),
    });
    assert.equal(ood.status, 200);
    assert.equal(ood.json.envelope, "out_of_domain");
    assert.equal(ood.json.est_presentable, false);
    assert.equal(ood.json.q_median_m3_s_m, null);
    assert.equal(ood.json.provenance?.niveau, "[NV]");

    const badBeta = await httpJson(`${ENGINE_BASE_URL}/api/clash/analogues`, {
      method: "POST",
      body: clashQueryPayload({ beta_deg: 95.0 }),
    });
    assert.equal(badBeta.status, 400);
  },
});

defineE2ETest({
  id: "T1-F04-V2",
  tier: 1,
  featureIds: [10],
  title: "POST /api/basin/probes/check & /api/jumeau/separate support 5-probe 2D oblique array",
  async run() {
    await requireEngineUp();
    const chk = await httpJson(`${ENGINE_BASE_URL}/api/basin/probes/check`, {
      method: "POST",
      body: {
        enclosure: { kind: "lem_n01_musoir" },
        preset: "reseau_oblique2d",
        x_ouvrage_m: 24.0,
        f_min_hz: 0.4,
        f_max_hz: 1.2,
        beta_deg: 20.0,
      },
    });
    assert.equal(chk.status, 200, `probes/check failed: ${chk.status} ${chk.text}`);
    assert.equal(chk.json.conditioning.nb_sondes, 5);
    assert.equal(chk.json.conditioning.est_exploitable, true);
    assert.equal(chk.json.hors_veine_utile.length, 0);

    const depth = 1.0;
    const betaDeg = 20.0;
    const br = (betaDeg * Math.PI) / 180;
    const xs = [10.0, 10.31, 10.77, 11.19, 11.73];
    const ys = [-2.0, 0.0, 1.8, -0.9, 2.2];
    const dt = 0.05;
    const n = 512;
    const krTrue = 0.55;
    const freqs = Array.from({ length: 12 }, (_, j) => 0.45 + 0.05 * j);
    const g = 9.81;
    const ks = freqs.map((f) => {
      const w = 2 * Math.PI * f;
      let k = (w * w) / g;
      for (let it = 0; it < 30; it++) {
        const th = Math.tanh(k * depth);
        const s2 = 1 / (Math.cosh(k * depth) * Math.cosh(k * depth));
        k -= (g * k * th - w * w) / (g * (th + k * depth * s2));
      }
      return k;
    });
    const series = xs.map((x, idx) => {
      const y = ys[idx];
      return Array.from({ length: n }, (_, ti) => {
        const t = ti * dt;
        let eta = 0;
        for (let j = 0; j < freqs.length; j++) {
          const om = 2 * Math.PI * freqs[j];
          const kx = ks[j] * Math.cos(br);
          const ky = ks[j] * Math.sin(br);
          const phi = j * 1.1;
          const a = 0.015;
          eta += a * Math.cos(kx * x + ky * y - om * t + phi);
          eta += krTrue * a * Math.cos(-kx * x + ky * y - om * t + phi + 0.3);
        }
        return eta;
      });
    });

    const sep = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/separate`, {
      method: "POST",
      body: {
        enclosure: { kind: "lem_n01_musoir" },
        probes_x_m: xs,
        probes_y_m: ys,
        eta_series: series,
        dt_s: dt,
        water_depth_m: depth,
        beta_deg: betaDeg,
        f_min_hz: 0.4,
        f_max_hz: 1.1,
      },
    });
    assert.equal(sep.status, 200, `jumeau/separate failed: ${sep.status} ${sep.text}`);
    assert.equal(sep.json.nb_sondes, 5);
    assert.ok(Math.abs(sep.json.kr_global - krTrue) < 0.08, `Expected kr ~0.55, got ${sep.json.kr_global}`);
    assertFiniteArray(sep.json.s_inc, "separateV2.s_inc");
    assertFiniteArray(sep.json.s_ref, "separateV2.s_ref");
  },
});

defineE2ETest({
  id: "T2-F04-V2",
  tier: 2,
  featureIds: [10],
  title: "Boundary: lem_canal2d rejects oblique beta != 0 & /api/jumeau/separate rejects singular spacing",
  async run() {
    await requireEngineUp();
    const badCanal = await httpJson(`${ENGINE_BASE_URL}/api/basin/probes/check`, {
      method: "POST",
      body: {
        enclosure: {
          kind: "lem_canal2d",
          longueur_m: 30.0,
          largeur_m: 1.5,
          profondeur_m: 1.0,
          echelle: 30.0,
        },
        preset: "rampe_canal1d",
        f_min_hz: 0.4,
        f_max_hz: 1.2,
        beta_deg: 15.0,
      },
    });
    assert.equal(badCanal.status, 400, `Expected 400 for oblique wave in lem_canal2d, got ${badCanal.status}`);

    const dummy = Array.from({ length: 3 }, () => new Array(128).fill(0.01));
    const sing = await httpJson(`${ENGINE_BASE_URL}/api/jumeau/separate`, {
      method: "POST",
      body: {
        probes_x_m: [10.0, 10.0, 10.0],
        eta_series: dummy,
        dt_s: 0.05,
        water_depth_m: 1.0,
        beta_deg: 0.0,
        f_min_hz: 0.5,
        f_max_hz: 1.1,
      },
    });
    assert.equal(sing.status, 400, `Expected 400 for coincident probes in separate, got ${sing.status}`);
  },
});
