// Run from the repository root: node tests/e2e/lem-integrity.mjs
// Deliberately ignore abort in the mock transport: the UI must reject late responses itself.
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { loadPlaywright } from "./lib/e2e-helpers.mjs";

const probe = `
  import { createRoot } from "react-dom/client";
  import { SpatialStudioProvider, useSpatialStudio } from "./apps/web/src/spatial/useSpatialStudioState";
  import { ContextualInspector } from "./apps/web/src/spatial/ContextualInspector";
  import { VerdictCapsule } from "./apps/web/src/spatial/VerdictCapsule";
  import { VvuqClashSheet } from "./apps/web/src/spatial/VvuqClashSheet";
  import { LemEngineError } from "./apps/web/src/lib/lemEngineClient";
  function Test() {
    window.studio = useSpatialStudio();
    return <><ContextualInspector/><VerdictCapsule/><VvuqClashSheet/></>;
  }
  window.calls = { domain: [], exports: [], writes: [], propagation: [], section: [], nlsw: [] };
  window.client = {
    catalog: async () => null,
    fetchCopernicusV2: async () => null,
    evaluatePort1_1: async () => { throw Error("offline"); },
    simulateDomain2DBinary: async (request, signal) => {
      calls.domain.push(request);
      if (window.failure === 503) throw new LemEngineError("Panne", 503, "/test");
      if (window.failure === "timeout") {
        return new Promise((_, reject) => signal.addEventListener("abort", () => reject(Error("deadline"))));
      }
      if (!window.online) throw Error("offline");
      const result = studio.state.spatialSolver.result;
      const eta = request.hm0_large_m;
      const frame = { ...result, is_lem3_celeris: true, header: { ...result.header, temps_final_s: eta,
        celeris_session_id: "server-" + calls.domain.length, celeris_frame: 0,
        mesures_jauges: [{ id: 1, eta_zh_m: eta }], provenance: { niveau: "[C]", source: "test", presentable: false },
      }};
      if (window.delay) await new Promise(resolve => { window.finish = resolve; });
      return frame;
    },
    stepCelerisDomain2DBinary: async () => { throw new LemEngineError("Pas refusé", 409, "/test"); },
    propagateBathymetry: async req => {
      calls.propagation.push(req);
      if (window.delay) await new Promise(resolve => { window.finishToe = resolve; });
      return { hm0_pied_m: req.hm0_large_m === 9.6 ? 1.75 : 1.15, d_pied_m: 12,
        d_large_m: 31, beta_pied_deg: 6, pente_locale_pied_tan: 0.03 };
    },
    evaluateMultilayerStructure: async req => { calls.section.push(req); throw Error("test"); },
    simulateNlsw1d: async req => { calls.nlsw.push(req); throw Error("test"); },
    evaluateStudyV2: async req => ({
      id: req.id, titre: req.titre, modules: [], biais: [], manques: [],
      est_presentable: !!window.presentable, entrees_non_verifiees: window.presentable ? [] : ["test"],
      provenances: [{niveau: "[C]", source: "test", presentable: !!window.presentable}],
    }),
    checkBasinProbes: async () => ({ conditioning: { det_norm_min: 0.5, sans_singularite: true } }),
    evaluateFroude: async () => { throw Error("test"); },
    waveSpectrum: async () => { throw Error("test"); },
    exportStudyV2: async req => {
      calls.exports.push(req);
      const draft = req.allow_non_verifie_draft && !window.wrongStatus;
      if (window.delay) await new Promise(resolve => { window.finishExport = resolve; });
      return {
        format: req.format, evaluation: studio.state.studyEval.result, nom_fichier: "test." + req.format,
        contenu_texte: draft ? "BROUILLON [NV]" : "final", est_presentable: !draft,
        bloque_par_r04: draft, est_brouillon_nv: draft, entrees_non_verifiees: draft ? ["test"] : [],
      };
    },
  };
  const bridge = { onWriteExportFile: async (name, contents) => {
    calls.writes.push([name, contents]);
    return { saved: true };
  }};
  createRoot(document.body.appendChild(document.createElement("div"))).render(
    <SpatialStudioProvider client={client} bridge={bridge} initialLauncherOpen><Test/></SpatialStudioProvider>
  );
`;
const bundle = buildSync({
  stdin: { contents: probe, resolveDir: process.cwd(), loader: "tsx" },
  jsx: "automatic", bundle: true, format: "iife", write: false,
  define: { "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' },
}).outputFiles[0].text;

const { chromium, executablePath } = await loadPlaywright();
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  const discarded = [];
  const commands = [];
  let agent;
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  page.on("console", m => { if (m.text().includes("périmée ignorée")) discarded.push(m.text()); });
  page.setDefaultTimeout(6000);
  await page.route("**/*", r => r.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
  await page.routeWebSocket("**/*", socket => {
    if (!agent) return socket.close();
    agent = socket;
    socket.onMessage(raw => commands.push(JSON.parse(raw)));
  });
  await page.goto("http://localhost:5099/");
  await page.addScriptTag({ content: bundle });
  await page.waitForFunction(() => window.studio?.state.projectLauncherOpen);
  // Wait past the 110 ms debounce: no port calculation behind the initial project choice.
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => calls.domain.length), 0);
  await page.evaluate(() => studio.actions.setProjectLauncherOpen(false));
  await page.waitForFunction(() => window.studio?.state.spatialSolver.status === "error");
  const action = (name, ...args) => page.evaluate(([name, args]) => studio.actions[name](...args), [name, args]);
  const wait = fn => page.waitForFunction(fn);
  const button = id => page.getByTestId(id);

  await action("setProjectLauncherOpen", true);
  await wait(() => studio.state.projectLauncherOpen);
  await action("setProjectLauncherOpen", false);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => calls.domain.length), 1);
  await action("selectSpatialTarget", { kind: "navire" }, true);
  assert.match(await button("verdict-badge").innerText(), /Aperçu.*indisponible/);
  assert.equal(await button("navire-hydro-bilan").count(), 0);
  assert.deepEqual(await page.evaluate(() => {
    const h = studio.state.spatialSolver.result.header;
    return [h.provenance.presentable, h.bilans_ouvrages.length, h.bilan_navire];
  }), [false, 0, null]);
  await page.evaluate(() => { window.failure = 503; });
  await action("runSpatialDomain2DSolver");
  await wait(() => studio.state.spatialSolver.error?.includes("503"));
  await page.clock.install();
  await page.evaluate(() => {
    window.failure = "timeout";
    void studio.actions.runSpatialDomain2DSolver();
  });
  await page.clock.fastForward(30100);
  await wait(() => studio.state.spatialSolver.error?.includes("30 s"));
  await page.evaluate(() => { window.failure = null; window.online = true; });
  await action("runSpatialDomain2DSolver");
  await wait(() => studio.state.spatialSolver.status === "ready");
  await action("toggleCelerisLiveStreaming");
  await wait(() => studio.state.spatialSolver.error?.includes("409"));
  assert.equal(await page.evaluate(() => studio.state.celerisLiveStreaming), false);
  console.log("T01 OK: offline, HTTP 503, timeout, retry, failed stream");

  await page.getByText("Sessions SBG", { exact: true }).click();
  await page.getByText("Agent SBG non connecté").waitFor();
  const noMotion = async () => assert.deepEqual(await page.evaluate(() =>
    [studio.state.sbgReplayActive, studio.state.sbgPortPose, studio.state.sbgRollHistoryDeg.length]), [false, null, 0]);
  await action("startPortSbgReplay", "unknown");
  await page.clock.fastForward(500);
  await noMotion();
  await action("updatePortConfig", { ekinoxSourceMode: "twin_hydro" });
  await wait(() => studio.state.portTwinConfig.ekinoxSourceMode === "twin_hydro");
  agent = true;
  await page.getByText("Sessions SBG", { exact: true }).click();
  await wait(() => studio.state.sbgPortConnected);
  const send = msg => agent.send(JSON.stringify(msg));
  send({ type: "sessionsList", sessions: [{ id: "A" }, { id: "B" }] });
  await page.getByLabel("Session SBG à rejouer").selectOption("B");
  await wait(() => studio.state.sbgActiveSessionId === "B");
  const sample = { type: "motionState", state: { staleAfterMs: 3000,
    rollDeg: { source: "replay", stale: false, value: 1.5, hostTimestampMs: 100, quality: "good" },
    pitchDeg: { source: "replay", stale: true, value: -8 },
    yawDeg: { source: "ethernet", stale: false, value: 22 } } };
  const confirm = sessionId => send({ type: "replayStatus", status: { active: true, sessionId } });
  confirm("A");
  send(sample);
  confirm("B");
  await wait(() => studio.state.sbgReplayActive);
  assert.equal(await page.evaluate(() => studio.state.sbgPortPose), null);
  assert.deepEqual(commands.filter(c => c.type === "startReplay").map(c => c.sessionId), ["B"]);
  send(sample);
  await wait(() => studio.state.sbgPortPose?.rollDeg === 1.5);
  assert.deepEqual(await page.evaluate(() => Object.values(studio.state.sbgPortPose)), [1.5, null, null, null, null, null]);
  send(sample);
  send({ ...sample, state: { ...sample.state, heaveM: {
    source: "replay", stale: false, value: 0.30, hostTimestampMs: 101, quality: "good",
  } } });
  await wait(() => studio.state.sbgPortPose?.heaveM === 0.30);
  assert.deepEqual(await page.evaluate(() => studio.state.sbgRollHistoryDeg), [1.5]);
  await action("stopPortSbgReplay");
  await wait(() => !studio.state.sbgReplayActive);
  await noMotion();
  await action("startPortSbgReplay", "B");
  confirm("B");
  send(sample);
  await wait(() => studio.state.sbgPortPose?.rollDeg === 1.5);
  await agent.close();
  await wait(() => !studio.state.sbgPortConnected);
  await noMotion();
  await action("updatePortConfig", { ekinoxSourceMode: "twin_hydro" });
  console.log("T02 OK: missing agent, matching replay only, stale/live rejection, stop and disconnect");

  await action("setVvuqSheetOpen", true);
  await button("export-json-btn").waitFor();
  for (const id of ["export-json-btn", "export-txt-btn", "export-draft-checkbox"]) {
    assert.ok(await button(id).isDisabled());
  }
  await action("exportStudy", "txt", true);
  await action("exportStudy", "json", false);
  assert.equal(await page.evaluate(() => calls.exports.length), 0);
  await button("vvuq-close-btn").click();
  await action("setSceneViewMode", "flume");
  await action("evaluateStudy");
  await wait(() => studio.state.studyEval.status === "ready");
  await action("setVvuqSheetOpen", true);
  await button("export-json-btn").waitFor();
  assert.ok(await button("export-json-btn").isDisabled());
  await action("exportStudy", "json", false);
  assert.equal(await page.evaluate(() => calls.exports.length), 0);
  await button("export-draft-checkbox").check();
  await page.evaluate(() => { window.wrongStatus = true; });
  await button("export-json-btn").click();
  await wait(() => studio.state.exportState.status === "error");
  assert.equal(await page.evaluate(() => calls.writes.length), 0);
  await page.evaluate(() => { window.wrongStatus = false; });
  await button("export-json-btn").click();
  await wait(() => studio.state.exportState.status === "ready");
  await button("vvuq-close-btn").click();
  await page.evaluate(() => { window.presentable = true; });
  await action("evaluateStudy");
  await wait(() => studio.state.studyEval.result?.est_presentable);
  await action("exportStudy", "txt", false);
  assert.deepEqual(await page.evaluate(() => calls.writes), [["test.json", "BROUILLON [NV]"], ["test.txt", "final"]]);
  assert.match(await page.evaluate(() => calls.exports.at(-1).titre), /^Coupe 2DV/);
  await page.evaluate(() => { window.delay = true; void studio.actions.exportStudy("txt", false); });
  await wait(() => !!window.finishExport);
  await action("setSceneViewMode", "port_1_1");
  await page.evaluate(() => window.finishExport());
  await wait(() => studio.state.exportState.status === "idle");
  assert.equal(await page.evaluate(() => calls.writes.length), 2);
  console.log("T03 OK: port blocked, draft opt-in, mismatched status, real write boundary, late response");

  await action("updateSpatialProject", { hm0LargeM: 0.8 });
  await wait(() => !!window.finish && calls.domain.at(-1).hm0_large_m === 0.8);
  await page.evaluate(() => { window.delay = false; });
  await action("updateSpatialProject", { hm0LargeM: 4.5 });
  await wait(() => studio.state.spatialSolver.status === "ready" &&
    studio.state.spatialSolver.result.header.temps_final_s === 4.5);
  await page.evaluate(() => window.finish());
  const count = await page.evaluate(() => calls.domain.length);
  for (let i = 0; i < 20; i++) {
    const visualLayer = i % 2 ? "agitation_map" : "realistic";
    await action("updateSpatialProject", { visualLayer });
    await page.waitForFunction(layer => studio.state.spatialProject.visualLayer === layer, visualLayer);
    await page.clock.fastForward(150);
  }
  await page.clock.fastForward(400);
  assert.ok(discarded.length);
  assert.equal(await page.evaluate(() => calls.domain.length), count);
  assert.deepEqual(await page.evaluate(() => studio.state.spatialGaugeHistory[1]), [4.5]);
  assert.equal(await page.evaluate(() => studio.state.spatialSolver.result.header.temps_final_s), 4.5);
  assert.equal(await page.evaluate(() => new Set(calls.domain.map(r => r.celeris_session_id)).size), count);
  console.log("T04 OK: rejected late frame, no new request on layer change");

  const compute = async () => {
    await action("evaluateMultilayer");
    await action("runNlswSimulation");
  };
  await action("selectSpatialTarget", { kind: "navire" });
  const select = button("port-berth-quay-select");
  assert.deepEqual(await select.locator("option").evaluateAll(opts => opts.map(o => o.value)),
    ["", "quai-nord-p1", "quai-est-p2"]);
  await action("removeSpatialOuvrage", "quai-nord-p1");
  await wait(() => studio.state.spatialProject.navire.quaiId === "");
  await action("selectSpatialTarget", { kind: "navire" });
  await select.selectOption("quai-est-p2");
  await action("updateSpatialOuvrage", "quai-est-p2", { famille: "digue_talus" });
  await wait(() => studio.state.spatialProject.navire.quaiId === "");
  console.log("T07 OK: removal and change of family detach the vessel");

  await action("setSceneViewMode", "flume");
  await action("runBathymetryPropagation", true);
  await compute();
  assert.deepEqual(await page.evaluate(() => [calls.propagation[0].hm0_large_m,
    calls.section.at(-1).sollicitation.hm0_pied_m, calls.nlsw.at(-1).hm0_m]), [9.6, 1.75, 1.75]);
  await page.evaluate(() => { window.delay = true; void studio.actions.runBathymetryPropagation(true); });
  await wait(() => !!window.finishToe);
  await action("injectMetoceanStorm", {
    code: "B", hm0_m: 4.1, tp_s: 9.5, tm_minus_1_0_s: 8.5, tm_s: 7.9,
    provenance: { niveau: "[F]", source: "essai B" }, niveau_zh_m: 0.5, direction_deg: 20,
  });
  await page.evaluate(() => { window.delay = false; window.finishToe(); });
  await compute();
  await action("evaluateStudy");
  assert.deepEqual(await page.evaluate(() => [calls.section.length, calls.nlsw.length,
    studio.state.bathymetryEval.result]), [1, 1, null]);
  await action("runBathymetryPropagation", true);
  await compute();
  assert.deepEqual(await page.evaluate(() => [calls.section.at(-1).sollicitation.hm0_pied_m,
    calls.nlsw.at(-1).hm0_m, calls.nlsw.at(-1).tp_s]), [1.15, 1.15, 9.5]);
  await action("setOrientationAngles", 30, 0);
  await compute();
  assert.deepEqual(await page.evaluate(() => [calls.section.length, calls.nlsw.length]), [2, 2]);
  await action("updateSeaState", { estAuLarge: false, hm0ProtoM: 2.3 });
  await compute();
  assert.deepEqual(await page.evaluate(() => [calls.section.at(-1).sollicitation.hm0_pied_m,
    calls.nlsw.at(-1).hm0_m]), [2.3, 2.3]);
  assert.deepEqual(errors, []);
  console.log("T05 OK: storms A and B, late A, changed orientation, explicit toe input");
} finally {
  await browser.close();
}
