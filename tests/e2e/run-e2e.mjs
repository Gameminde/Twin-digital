import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  AGENT_BASE_URL,
  ENGINE_BASE_URL,
  REPO_ROOT,
  WEB_BASE_URL,
  getRegisteredTests,
  probeServiceHealth,
  runCmd,
} from "./lib/e2e-helpers.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SPECS_DIR = path.join(__dirname, "specs");

const EXPECTED_SPECS = [
  "01-cad-tooling.e2e.mjs",
  "02-rust-engine-science.e2e.mjs",
  "03-webgl-primary-twin.e2e.mjs",
  "04-ekinox-launcher.e2e.mjs",
  "05-pairwise-and-scenarios.e2e.mjs",
];

const SPEC_ALIASES = {
  "1": "01-cad-tooling",
  "01": "01-cad-tooling",
  cad: "01-cad-tooling",
  "2": "02-rust-engine-science",
  "02": "02-rust-engine-science",
  engine: "02-rust-engine-science",
  science: "02-rust-engine-science",
  "3": "03-webgl-primary-twin",
  "03": "03-webgl-primary-twin",
  twin: "03-webgl-primary-twin",
  spatial: "03-webgl-primary-twin",
  webgl: "03-webgl-primary-twin",
  "4": "04-ekinox-launcher",
  "04": "04-ekinox-launcher",
  ekinox: "04-ekinox-launcher",
  launcher: "04-ekinox-launcher",
  "5": "05-pairwise-and-scenarios",
  "05": "05-pairwise-and-scenarios",
  scenarios: "05-pairwise-and-scenarios",
  pairwise: "05-pairwise-and-scenarios",
};

function requireArgValue(flagName, argv, nextIdx) {
  const val = argv[nextIdx];
  if (val === undefined || val === "" || val.startsWith("-")) {
    throw new Error(`Missing value for ${flagName}`);
  }
  return val;
}

function parseArgs(argv) {
  const opts = {
    tier: "all",
    spec: "all",
    list: false,
    checkSyntax: false,
    jsonPath: null,
    screenshotsDir: null,
    requireAll: false,
    startServices: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--list") {
      opts.list = true;
    } else if (arg === "--check-syntax") {
      opts.checkSyntax = true;
    } else if (arg === "--require-all") {
      opts.requireAll = true;
    } else if (arg === "--start-services") {
      opts.startServices = true;
    } else if (arg === "--tier") {
      opts.tier = requireArgValue("--tier", argv, ++i);
    } else if (arg.startsWith("--tier=")) {
      const val = arg.slice("--tier=".length);
      if (!val || val.startsWith("-")) throw new Error("Missing value for --tier");
      opts.tier = val;
    } else if (arg === "--spec") {
      opts.spec = requireArgValue("--spec", argv, ++i);
    } else if (arg.startsWith("--spec=")) {
      const val = arg.slice("--spec=".length);
      if (!val || val.startsWith("-")) throw new Error("Missing value for --spec");
      opts.spec = val;
    } else if (arg === "--json") {
      opts.jsonPath = requireArgValue("--json", argv, ++i);
    } else if (arg.startsWith("--json=")) {
      const val = arg.slice("--json=".length);
      if (!val || val.startsWith("-")) throw new Error("Missing value for --json");
      opts.jsonPath = val;
    } else if (arg === "--screenshots" || arg === "--shots-dir") {
      opts.screenshotsDir = requireArgValue(arg, argv, ++i);
    } else if (arg.startsWith("--screenshots=")) {
      const val = arg.slice("--screenshots=".length);
      if (!val || val.startsWith("-")) throw new Error("Missing value for --screenshots");
      opts.screenshotsDir = val;
    } else if (arg.startsWith("--shots-dir=")) {
      const val = arg.slice("--shots-dir=".length);
      if (!val || val.startsWith("-")) throw new Error("Missing value for --shots-dir");
      opts.screenshotsDir = val;
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`Usage: node tests/e2e/run-e2e.mjs [options]

Options:
  --tier <1|2|3|4|all>        Filter tests by tier (comma-separated allowed, default: all)
  --spec <filter|all>         Filter spec file (01..05, cad, engine, spatial, twin, ekinox, scenarios, or all)
  --list                      List all registered test IDs, tiers, features, and counts
  --check-syntax              Check ESM syntax and imports for runner, helpers, and all spec files
  --json <path>               Write structured JSON report to <path>
  --screenshots <dir>         Enable PNG visual captures and write them to <dir> (sets E2E_CAPTURE_SHOTS=1 & E2E_SHOTS_DIR)
  --require-all               Fail if any expected spec file (01..05) is missing
  --start-services            Start missing local services (lem-engine, agent, web) and tear down on exit
  --help, -h                  Show this help message`);
}

function discoverSpecFiles() {
  if (!fs.existsSync(SPECS_DIR)) {
    return [];
  }
  return fs
    .readdirSync(SPECS_DIR)
    .filter((f) => f.endsWith(".e2e.mjs"))
    .sort()
    .map((f) => ({
      name: f,
      fullPath: path.join(SPECS_DIR, f),
    }));
}

function matchesSpecFilter(fileName, specFilter) {
  if (!specFilter || specFilter === "all") return true;
  const tokens = specFilter
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const stem = fileName.toLowerCase().replace(/\.e2e\.mjs$/, "");
  return tokens.some((tok) => {
    const mapped = SPEC_ALIASES[tok] || tok;
    return stem.includes(mapped);
  });
}

function parseTierFilter(tierArg) {
  if (!tierArg || tierArg === "all") return null;
  const set = new Set();
  for (const part of tierArg.split(",")) {
    const n = Number(part.trim());
    if (![1, 2, 3, 4].includes(n)) {
      throw new Error(`Invalid tier value: ${part}`);
    }
    set.add(n);
  }
  return set;
}

async function checkSyntax(specFiles) {
  const targets = [
    __filename,
    path.join(__dirname, "lib", "e2e-helpers.mjs"),
    ...specFiles.map((s) => s.fullPath),
  ];

  let allOk = true;
  for (const filePath of targets) {
    const res = await runCmd(process.execPath, ["--check", filePath], { timeoutMs: 15_000 });
    const rel = path.relative(REPO_ROOT, filePath);
    if (res.code === 0) {
      console.log(`[SYNTAX OK] ${rel}`);
    } else {
      allOk = false;
      console.error(`[SYNTAX FAIL] ${rel}\n${res.stderr || res.stdout}`);
    }
  }
  return allOk;
}

function killChildTree(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } else {
      child.kill("SIGTERM");
    }
  } catch {
    // ignore
  }
}

async function waitForPortReady(probeFn, timeoutMs = 20_000, child = null) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) {
      return false;
    }
    const ok = await probeFn();
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function attachDiagnosticRingBuffer(child, maxLines = 40) {
  const lines = [];
  const pushChunk = (streamLabel, chunk) => {
    const parts = chunk.toString("utf8").split(/\r?\n/);
    for (const part of parts) {
      const trimmed = part.trimEnd();
      if (!trimmed) continue;
      lines.push(`[${streamLabel}] ${trimmed}`);
      if (lines.length > maxLines) {
        lines.shift();
      }
    }
  };
  child.stdout?.on("data", (c) => pushChunk("stdout", c));
  child.stderr?.on("data", (c) => pushChunk("stderr", c));
  return () => lines.join("\n");
}

function logStartupFailureDiagnostics(serviceName, child, getLogs) {
  const exitInfo = child?.exitCode !== null && child?.exitCode !== undefined ? `exitCode=${child.exitCode}` : "still running";
  console.error(`[services] Startup diagnostics for ${serviceName} (${exitInfo}):`);
  const tail = getLogs();
  if (tail) {
    console.error(tail);
  } else {
    console.error("  (no stdout/stderr captured)");
  }
}

function determineRequiredServices(selectedSpecFiles) {
  const names = selectedSpecFiles.map((s) => s.name);
  const needsWeb = names.some(
    (n) =>
      n.startsWith("03-") ||
      n.startsWith("04-") ||
      n.startsWith("05-")
  );
  const needsAgent =
    needsWeb ||
    names.some((n) => n.startsWith("02-"));
  const needsEngine =
    needsWeb ||
    names.some((n) => n.startsWith("02-"));
  return { needsEngine, needsAgent, needsWeb };
}

async function startManagedServices(selectedSpecFiles = []) {
  const started = [];
  const { needsEngine, needsAgent, needsWeb } = determineRequiredServices(selectedSpecFiles);

  try {
    if (needsEngine) {
      const engineHealth = await probeServiceHealth(ENGINE_BASE_URL);
      if (!engineHealth.up && fs.existsSync(path.join(REPO_ROOT, "crates", "engine", "Cargo.toml"))) {
        console.log(`[services] Starting lem-engine on ${ENGINE_BASE_URL}...`);
        const tauriAllowedOrigins = [
          "http://tauri.localhost",
          "https://tauri.localhost",
          "tauri://localhost",
        ];
        const existingAllowedOrigins = (process.env.LEM_ALLOWED_ORIGINS || "")
          .split(",")
          .map((s) => s.trim())
          .filter((s) => Boolean(s) && s !== "*");
        const mergedAllowed = Array.from(new Set([...tauriAllowedOrigins, ...existingAllowedOrigins])).join(",");
        const child = spawn("cargo", ["run", "-p", "lem-engine"], {
          cwd: REPO_ROOT,
          env: { ...process.env, LEM_ALLOWED_ORIGINS: mergedAllowed },
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
        });
        const getLogs = attachDiagnosticRingBuffer(child);
        started.push({ name: "lem-engine", child });
        const engineReady = await waitForPortReady(
          async () => (await probeServiceHealth(ENGINE_BASE_URL)).up,
          60_000,
          child
        );
        if (!engineReady) {
          logStartupFailureDiagnostics("lem-engine", child, getLogs);
          throw new Error(`lem-engine failed to bind/become healthy on ${ENGINE_BASE_URL} within 60000 ms`);
        }
      }
    }

    if (needsAgent) {
      const agentHealth = await probeServiceHealth(AGENT_BASE_URL);
      if (!agentHealth.up && fs.existsSync(path.join(REPO_ROOT, "apps", "agent", "package.json"))) {
        console.log(`[services] Starting apps/agent on ${AGENT_BASE_URL}...`);
        const child = spawn("npm", ["run", "dev", "-w", "@sbg-ops/agent"], {
          cwd: REPO_ROOT,
          shell: process.platform === "win32",
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
        });
        const getLogs = attachDiagnosticRingBuffer(child);
        started.push({ name: "agent", child });
        const agentReady = await waitForPortReady(
          async () => (await probeServiceHealth(AGENT_BASE_URL)).up,
          20_000,
          child
        );
        if (!agentReady) {
          logStartupFailureDiagnostics("apps/agent", child, getLogs);
          throw new Error(`apps/agent failed to bind/become healthy on ${AGENT_BASE_URL} within 20000 ms`);
        }
      }
    }

    if (needsWeb) {
      let webUp = false;
      try {
        const res = await fetch(WEB_BASE_URL);
        webUp = res.ok;
      } catch {
        webUp = false;
      }
      if (!webUp && fs.existsSync(path.join(REPO_ROOT, "apps", "web", "package.json"))) {
        console.log(`[services] Starting apps/web on ${WEB_BASE_URL}...`);
        const child = spawn("npm", ["run", "dev", "-w", "@sbg-ops/web"], {
          cwd: REPO_ROOT,
          shell: process.platform === "win32",
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
        });
        const getLogs = attachDiagnosticRingBuffer(child);
        started.push({ name: "web", child });
        const webReady = await waitForPortReady(
          async () => {
            try {
              const r = await fetch(WEB_BASE_URL);
              return r.ok;
            } catch {
              return false;
            }
          },
          20_000,
          child
        );
        if (!webReady) {
          logStartupFailureDiagnostics("apps/web", child, getLogs);
          throw new Error(`apps/web failed to bind/become healthy on ${WEB_BASE_URL} within 20000 ms`);
        }
      }
    }

    return started;
  } catch (err) {
    for (const svc of started) {
      killChildTree(svc.child);
    }
    throw err;
  }
}

function summarizeResults(tests, results = null) {
  const byTier = { 1: { total: 0, passed: 0, failed: 0 }, 2: { total: 0, passed: 0, failed: 0 }, 3: { total: 0, passed: 0, failed: 0 }, 4: { total: 0, passed: 0, failed: 0 } };
  const byFeature = {};

  for (let i = 0; i < tests.length; i++) {
    const t = tests[i];
    const r = results ? results[i] : null;
    byTier[t.tier].total += 1;
    if (r) {
      if (r.passed) byTier[t.tier].passed += 1;
      else byTier[t.tier].failed += 1;
    }
    for (const fid of t.featureIds) {
      if (!byFeature[fid]) byFeature[fid] = { total: 0, passed: 0, failed: 0 };
      byFeature[fid].total += 1;
      if (r) {
        if (r.passed) byFeature[fid].passed += 1;
        else byFeature[fid].failed += 1;
      }
    }
  }
  return { byTier, byFeature };
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[ERROR] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  let resolvedShotsDir = process.env.E2E_SHOTS_DIR || null;
  if (opts.screenshotsDir) {
    resolvedShotsDir = path.isAbsolute(opts.screenshotsDir)
      ? opts.screenshotsDir
      : path.resolve(REPO_ROOT, opts.screenshotsDir);
    process.env.E2E_CAPTURE_SHOTS = "1";
    process.env.E2E_SHOTS_DIR = resolvedShotsDir;
  } else if (resolvedShotsDir && !process.env.E2E_CAPTURE_SHOTS) {
    process.env.E2E_CAPTURE_SHOTS = "1";
  }

  const allSpecFiles = discoverSpecFiles();
  const missingExpected = EXPECTED_SPECS.filter(
    (expected) => !allSpecFiles.some((f) => f.name === expected)
  );
  if (missingExpected.length > 0) {
    const msg = `Missing spec file(s): ${missingExpected.join(", ")}`;
    if (opts.requireAll) {
      console.error(`[ERROR] ${msg}`);
      process.exit(1);
    } else {
      console.warn(`[WARN] ${msg}`);
    }
  }

  const selectedSpecFiles = allSpecFiles.filter((f) => matchesSpecFilter(f.name, opts.spec));
  if (selectedSpecFiles.length === 0) {
    console.error(`[ERROR] No spec files matched --spec=${opts.spec}`);
    process.exit(1);
  }

  if (opts.checkSyntax) {
    const syntaxOk = await checkSyntax(selectedSpecFiles);
    if (!syntaxOk) {
      process.exit(1);
    }
  }

  const perSpecCounts = new Map();
  for (const spec of selectedSpecFiles) {
    const countBefore = getRegisteredTests().length;
    await import(pathToFileURL(spec.fullPath).href);
    const added = getRegisteredTests().length - countBefore;
    perSpecCounts.set(spec.name, added);
  }

  if (opts.requireAll) {
    const expectedZero = EXPECTED_SPECS.filter(
      (expected) => perSpecCounts.has(expected) && (perSpecCounts.get(expected) ?? 0) === 0
    );
    const anyZero = Array.from(perSpecCounts.entries())
      .filter(([, count]) => count === 0)
      .map(([name]) => name);
    const emptySpecs = Array.from(new Set([...expectedZero, ...anyZero]));
    if (emptySpecs.length > 0) {
      console.error(`[ERROR] --require-all failed: spec file(s) yielded 0 registered tests: ${emptySpecs.join(", ")}`);
      process.exit(1);
    }
    if (opts.spec === "all") {
      const unimported = EXPECTED_SPECS.filter((expected) => (perSpecCounts.get(expected) ?? 0) === 0);
      if (unimported.length > 0) {
        console.error(`[ERROR] --require-all failed: expected spec(s) did not register tests: ${unimported.join(", ")}`);
        process.exit(1);
      }
    }
  }

  if (opts.checkSyntax) {
    console.log(`[IMPORTS OK] Imported ${selectedSpecFiles.length} spec file(s), ${getRegisteredTests().length} test(s) registered.`);
    process.exit(0);
  }

  const tierSet = parseTierFilter(opts.tier);
  const allRegistered = getRegisteredTests();
  const selectedTests = allRegistered.filter((t) => !tierSet || tierSet.has(t.tier));

  if (opts.list) {
    for (const t of selectedTests) {
      const fStr = t.featureIds.map((f) => `F${String(f).padStart(2, "0")}`).join(",");
      console.log(`${t.id} | T${t.tier} | [${fStr}] | ${t.title}`);
    }
    const { byTier, byFeature } = summarizeResults(selectedTests);
    console.log("\nSummary (registered):");
    console.log(
      `Total: ${selectedTests.length} | T1: ${byTier[1].total} | T2: ${byTier[2].total} | T3: ${byTier[3].total} | T4: ${byTier[4].total}`
    );
    const featSummary = Object.keys(byFeature)
      .sort((a, b) => Number(a) - Number(b))
      .map((f) => `F${String(f).padStart(2, "0")}:${byFeature[f].total}`)
      .join(" ");
    console.log(`Features: ${featSummary}`);
    process.exit(0);
  }

  if (selectedTests.length === 0) {
    console.error("[ERROR] No tests matched the current --spec / --tier filter.");
    process.exit(1);
  }

  let managedServices = [];
  if (opts.startServices) {
    managedServices = await startManagedServices(selectedSpecFiles);
  }

  const results = [];
  const suiteStart = Date.now();
  const testRunContext = {
    captureShots: process.env.E2E_CAPTURE_SHOTS === "1",
    screenshotsDir: process.env.E2E_SHOTS_DIR || null,
  };

  try {
    for (const t of selectedTests) {
      const t0 = Date.now();
      let passed = false;
      let errorMsg = null;
      try {
        await t.run(testRunContext);
        passed = true;
      } catch (err) {
        passed = false;
        errorMsg = err instanceof Error ? err.message : String(err);
      }
      const durationMs = Date.now() - t0;
      results.push({
        id: t.id,
        tier: t.tier,
        featureIds: t.featureIds,
        title: t.title,
        passed,
        durationMs,
        error: errorMsg,
      });

      const statusTag = passed ? "PASS" : "FAIL";
      console.log(`[${statusTag}] ${t.id} (${durationMs}ms) — ${t.title}`);
      if (!passed && errorMsg) {
        const firstLines = errorMsg.split(/\r?\n/).slice(0, 4).join(" | ");
        console.log(`       ↳ ${firstLines}`);
      }
    }
  } finally {
    for (const svc of managedServices) {
      killChildTree(svc.child);
    }
  }

  const totalDurationMs = Date.now() - suiteStart;
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  const { byTier, byFeature } = summarizeResults(selectedTests, results);

  console.log("\n================ E2E SUMMARY ================");
  console.log(`Total: ${results.length} | Passed: ${passedCount} | Failed: ${failedCount} | Duration: ${totalDurationMs} ms`);
  for (const tier of [1, 2, 3, 4]) {
    if (byTier[tier].total > 0) {
      console.log(
        `  Tier ${tier}: ${byTier[tier].passed}/${byTier[tier].total} passed (${byTier[tier].failed} failed)`
      );
    }
  }
  const featureLine = Object.keys(byFeature)
    .sort((a, b) => Number(a) - Number(b))
    .map((f) => `F${String(f).padStart(2, "0")}:${byFeature[f].passed}/${byFeature[f].total}`)
    .join(" ");
  console.log(`  Features: ${featureLine}`);

  if (opts.jsonPath) {
    const outAbs = path.isAbsolute(opts.jsonPath)
      ? opts.jsonPath
      : path.resolve(REPO_ROOT, opts.jsonPath);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(
      outAbs,
      JSON.stringify(
        {
          timestampUtc: new Date().toISOString(),
          total: results.length,
          passed: passedCount,
          failed: failedCount,
          durationMs: totalDurationMs,
          byTier,
          byFeature,
          results,
        },
        null,
        2
      ),
      "utf8"
    );
    console.log(`JSON report written to ${outAbs}`);
  }

  process.exit(failedCount === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("[FATAL]", err);
  process.exit(1);
});
