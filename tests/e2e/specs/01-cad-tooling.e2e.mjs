import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CAD_DIR,
  CAD_PYTHON,
  PUBLIC_DIR,
  REPO_ROOT,
  defineE2ETest,
  inspectGlb,
  runCadPython,
  runCmd,
} from "../lib/e2e-helpers.mjs";

const CAD_OUT_DIR = path.join(CAD_DIR, "out");

function sha256(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

async function runCadCli(args) {
  const cadExe =
    process.platform === "win32"
      ? path.join(CAD_DIR, ".venv", "Scripts", "cad.exe")
      : path.join(CAD_DIR, ".venv", "bin", "cad");
  if (fs.existsSync(cadExe)) {
    return runCmd(cadExe, args, { cwd: REPO_ROOT, timeoutMs: 60_000 });
  }
  const modRes = await runCadPython(
    "import sys, cad_server.cli; sys.argv = ['cad'] + sys.argv[1:]; sys.exit(cad_server.cli.main())",
    args,
    { cwd: REPO_ROOT, timeoutMs: 60_000 }
  );
  if (modRes.code !== 0 && modRes.stderr.includes("No module named")) {
    return runCmd("cad", args, { cwd: REPO_ROOT, timeoutMs: 30_000 });
  }
  return modRes;
}

function sortedExtents(extent) {
  return [...extent].sort((a, b) => a - b);
}

// ============================================================================
// Feature #1 — text-to-cad & cad/.venv setup (T1-F01-01..05, T2-F01-01..05)
// ============================================================================

defineE2ETest({
  id: "T1-F01-01",
  tier: 1,
  featureIds: [1],
  title: "cad doctor --check succeeds in cad/.venv",
  async run() {
    const res = await runCadCli(["doctor", "--check"]);
    assert.equal(
      res.code,
      0,
      `cad doctor --check failed (code=${res.code}): ${res.stderr || res.stdout}`
    );
  },
});

defineE2ETest({
  id: "T1-F01-02",
  tier: 1,
  featureIds: [1],
  title: "cad/.venv imports build123d, OCP, trimesh, pygltflib, netCDF4",
  async run() {
    const res = await runCadPython(
      "import build123d, OCP, trimesh, pygltflib, netCDF4; print('OK', build123d.__version__, trimesh.__version__)"
    );
    assert.equal(
      res.code,
      0,
      `Required Python CAD imports failed: ${res.stderr || res.stdout}`
    );
    assert.match(res.stdout, /OK/);
  },
});

defineE2ETest({
  id: "T1-F01-03",
  tier: 1,
  featureIds: [1],
  title: "cad/build_all.py generates materiel_amarrage.glb and .step cleanly",
  async run() {
    const res = await runCadPython(path.join(CAD_DIR, "build_all.py"), [], {
      timeoutMs: 240_000,
    });
    assert.equal(res.code, 0, `build_all.py failed: ${res.stderr || res.stdout}`);
    const glbPath = path.join(CAD_OUT_DIR, "materiel_amarrage.glb");
    const stepPath = path.join(CAD_OUT_DIR, "materiel_amarrage.step");
    assert.ok(fs.existsSync(glbPath), `Missing ${glbPath}`);
    assert.ok(fs.existsSync(stepPath), `Missing ${stepPath}`);
    const info = await inspectGlb(glbPath);
    assert.equal(info.validHeader, true, `Invalid GLB header: ${info.error}`);
    assert.ok(info.meshes >= 1, `Expected >= 1 mesh, got ${info.meshes}`);
  },
});

defineE2ETest({
  id: "T1-F01-04",
  tier: 1,
  featureIds: [1],
  title: "cad/check_scale.py runs cleanly and verifies meter-scale hull",
  async run() {
    const res = await runCadPython(path.join(CAD_DIR, "check_scale.py"));
    assert.equal(res.code, 0, `check_scale.py failed: ${res.stderr || res.stdout}`);
    assert.match(res.stdout, /GLB accessor0 min/);
    assert.match(res.stdout, /GLB accessor0 max/);
  },
});

defineE2ETest({
  id: "T1-F01-05",
  tier: 1,
  featureIds: [1],
  title: "cad/verify_outputs.py runs cleanly and passes all validation checks",
  async run() {
    const res = await runCadPython(path.join(CAD_DIR, "verify_outputs.py"));
    assert.equal(res.code, 0, `verify_outputs.py failed: ${res.stderr || res.stdout}`);
    assert.match(res.stdout, /all checks pass\s*:\s*True/);
    assert.match(res.stdout, /match=True/);
  },
});

defineE2ETest({
  id: "T2-F01-01",
  tier: 2,
  featureIds: [1],
  title: "Boundary: inspectGlb detects invalid GLB magic and truncated files",
  async run() {
    const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), "sbg-e2e-scratch-f01-"));
    try {
      const badGlb = path.join(scratchDir, "corrupt.glb");
      fs.writeFileSync(badGlb, Buffer.from("BAD!00000000000000000000"));
      const badInfo = await inspectGlb(badGlb);
      assert.equal(badInfo.exists, true);
      assert.equal(badInfo.validHeader, false, "Corrupt GLB magic must be rejected");

      const tinyGlb = path.join(scratchDir, "tiny.glb");
      fs.writeFileSync(tinyGlb, Buffer.from("glTF"));
      const tinyInfo = await inspectGlb(tinyGlb);
      assert.equal(tinyInfo.validHeader, false, "Truncated GLB must be rejected");
    } finally {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    }
  },
});

defineE2ETest({
  id: "T2-F01-02",
  tier: 2,
  featureIds: [1],
  title: "Boundary: meter-scale consistency between hull.glb and materiel_amarrage.glb",
  async run() {
    const hull = await inspectGlb(path.join(CAD_OUT_DIR, "hull.glb"));
    const mooring = await inspectGlb(path.join(CAD_OUT_DIR, "materiel_amarrage.glb"));
    assert.equal(hull.validHeader, true, "hull.glb must have valid GLB header");
    assert.equal(mooring.validHeader, true, "materiel_amarrage.glb must have valid GLB header");

    const hullMax = Math.max(...hull.extent);
    const mooringMax = Math.max(...mooring.extent);
    assert.ok(hullMax >= 3.9 && hullMax <= 4.1, `hull.glb LOA=${hullMax} m out of [3.9, 4.1]`);
    assert.ok(
      mooringMax >= 0.1 && mooringMax <= 2.5,
      `materiel_amarrage.glb max extent=${mooringMax} (must be meter-scale, not mm-exploded)`
    );
  },
});

defineE2ETest({
  id: "T2-F01-03",
  tier: 2,
  featureIds: [1],
  title: "Boundary: missing GLB path causes non-zero exit in check_scale.py",
  async run() {
    const missingPath = path.join(CAD_OUT_DIR, "__nonexistent_model__.glb");
    const info = await inspectGlb(missingPath);
    assert.equal(info.exists, false);
    assert.equal(info.validHeader, false);

    const res = await runCadPython(path.join(CAD_DIR, "check_scale.py"), [missingPath]);
    assert.notEqual(
      res.code,
      0,
      "check_scale.py must accept/validate target path and return non-zero on missing GLB"
    );
  },
});

defineE2ETest({
  id: "T2-F01-04",
  tier: 2,
  featureIds: [1],
  title: "Boundary: build123d OCCT B-rep solid validity check passes",
  async run() {
    const res = await runCadPython(
      [
        "import build123d as bd",
        "b = bd.Box(1.0, 0.5, 0.25)",
        "assert b.is_valid, 'Box solid invalid'",
        "assert abs(b.volume - 0.125) < 1e-6, f'Unexpected volume {b.volume}'",
        "print('OCCT_VALID')",
      ].join("; ")
    );
    assert.equal(res.code, 0, `OCCT solid check failed: ${res.stderr || res.stdout}`);
    assert.match(res.stdout, /OCCT_VALID/);
  },
});

defineE2ETest({
  id: "T2-F01-05",
  tier: 2,
  featureIds: [1],
  title: "Boundary: cad/out/validation.json hydrostatics within tolerance",
  async run() {
    const valPath = path.join(CAD_OUT_DIR, "validation.json");
    assert.ok(fs.existsSync(valPath), `Missing ${valPath}`);
    const v = JSON.parse(fs.readFileSync(valPath, "utf8"));
    assert.equal(v.is_valid, true, "validation.json is_valid must be true");
    assert.ok(Math.abs(v.volume_error_pct) < 1.0, `volume_error_pct=${v.volume_error_pct} >= 1%`);
    assert.ok(
      Math.abs(v.k_cad - v.k_analytic) < 0.01,
      `k_cad=${v.k_cad} vs k_analytic=${v.k_analytic}`
    );
    for (const [k, passed] of Object.entries(v.checks || {})) {
      assert.equal(passed, true, `validation.json check '${k}' failed`);
    }
  },
});

// ============================================================================
// Feature #8 — Parametric wave basin CAD (T1-F08-01..05, T2-F08-01..05)
// ============================================================================

const WAVE_BASIN_SCRIPT = path.join(CAD_DIR, "wave_basin.py");
const WAVE_BASIN_ASSETS = ["basin_structure.glb", "wavemaker_paddle.glb", "wave_probe_rig.glb"];

defineE2ETest({
  id: "T1-F08-01",
  tier: 1,
  featureIds: [1],
  title: "cad/wave_basin.py runs cleanly and generates all 3 basin GLBs",
  async run() {
    assert.ok(fs.existsSync(WAVE_BASIN_SCRIPT), `Missing ${WAVE_BASIN_SCRIPT}`);
    const res = await runCadPython(WAVE_BASIN_SCRIPT, [], { timeoutMs: 240_000 });
    assert.equal(res.code, 0, `wave_basin.py failed: ${res.stderr || res.stdout}`);
    for (const name of WAVE_BASIN_ASSETS) {
      const p = path.join(CAD_OUT_DIR, name);
      assert.ok(fs.existsSync(p), `Missing generated asset ${p}`);
    }
  },
});

defineE2ETest({
  id: "T1-F08-02",
  tier: 1,
  featureIds: [1],
  title: "basin_structure.glb matches Bassin::DEFAUT meter-scale bounds (36.3 x 26.0 x >=1.0 m)",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "basin_structure.glb"));
    assert.equal(info.validHeader, true, `Invalid GLB: ${info.error}`);
    assert.ok(info.meshes >= 1 && info.vertexCount > 24, "basin_structure.glb missing geometry");
    const [s0, s1, s2] = sortedExtents(info.extent);
    assert.ok(s2 >= 35.0 && s2 <= 42.0, `Expected basin length ~36.3 m, got ${s2.toFixed(3)} m`);
    assert.ok(s1 >= 24.0 && s1 <= 30.0, `Expected basin width ~26.0 m, got ${s1.toFixed(3)} m`);
    assert.ok(s0 >= 1.0 && s0 <= 6.0, `Expected basin height >= 1.0 m, got ${s0.toFixed(3)} m`);
  },
});

defineE2ETest({
  id: "T1-F08-03",
  tier: 1,
  featureIds: [1],
  title: "wavemaker_paddle.glb has valid GLB v2 geometry and meter-scale extent",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "wavemaker_paddle.glb"));
    assert.equal(info.validHeader, true, `Invalid GLB: ${info.error}`);
    assert.ok(info.meshes >= 1 && info.vertexCount >= 24, "wavemaker_paddle.glb missing geometry");
    const maxExt = Math.max(...info.extent);
    assert.ok(maxExt >= 0.8 && maxExt <= 28.0, `Unexpected paddle max extent ${maxExt} m`);
  },
});

defineE2ETest({
  id: "T1-F08-04",
  tier: 1,
  featureIds: [1],
  title: "wave_probe_rig.glb has valid GLB v2 geometry and realistic rig extent",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "wave_probe_rig.glb"));
    assert.equal(info.validHeader, true, `Invalid GLB: ${info.error}`);
    assert.ok(info.meshes >= 1 && info.vertexCount >= 24, "wave_probe_rig.glb missing geometry");
    const maxExt = Math.max(...info.extent);
    assert.ok(maxExt >= 0.1 && maxExt <= 5.0, `Unexpected probe rig max extent ${maxExt} m`);
  },
});

defineE2ETest({
  id: "T1-F08-05",
  tier: 1,
  featureIds: [1],
  title: "Wave basin GLBs are synced identically into apps/web/public/",
  async run() {
    for (const name of WAVE_BASIN_ASSETS) {
      const outFile = path.join(CAD_OUT_DIR, name);
      const pubFile = path.join(PUBLIC_DIR, name);
      assert.ok(fs.existsSync(outFile), `Missing ${outFile}`);
      assert.ok(fs.existsSync(pubFile), `Missing ${pubFile}`);
      assert.equal(sha256(pubFile), sha256(outFile), `${name} in public/ differs from cad/out/`);
    }
  },
});

defineE2ETest({
  id: "T2-F08-01",
  tier: 2,
  featureIds: [1],
  title: "Boundary: wave basin GLBs have no mm-exploded extents (> 100 m)",
  async run() {
    for (const name of WAVE_BASIN_ASSETS) {
      const info = await inspectGlb(path.join(CAD_OUT_DIR, name));
      assert.equal(info.validHeader, true, `${name}: invalid header`);
      assert.ok(
        Math.max(...info.extent) < 100.0,
        `${name}: max extent ${Math.max(...info.extent)} m indicates mm-scale leak`
      );
    }
  },
});

defineE2ETest({
  id: "T2-F08-02",
  tier: 2,
  featureIds: [1],
  title: "Boundary: wave basin GLBs have strictly non-zero thickness on all 3 axes",
  async run() {
    for (const name of WAVE_BASIN_ASSETS) {
      const info = await inspectGlb(path.join(CAD_OUT_DIR, name));
      assert.equal(info.validHeader, true, `${name}: invalid header`);
      const minExt = Math.min(...info.extent);
      assert.ok(minExt > 0.005, `${name}: degenerate axis thickness ${minExt} m`);
    }
  },
});

defineE2ETest({
  id: "T2-F08-03",
  tier: 2,
  featureIds: [1],
  title: "Boundary: wave basin GLBs have finite right-handed meter coordinates within [-60, 60] m",
  async run() {
    for (const name of WAVE_BASIN_ASSETS) {
      const info = await inspectGlb(path.join(CAD_OUT_DIR, name));
      assert.equal(info.validHeader, true, `${name}: invalid header`);
      for (let i = 0; i < 3; i++) {
        assert.ok(Number.isFinite(info.worldMin[i]) && Number.isFinite(info.worldMax[i]));
        assert.ok(
          info.worldMin[i] >= -60 && info.worldMax[i] <= 60,
          `${name}: axis ${i} bounds [${info.worldMin[i]}, ${info.worldMax[i]}] out of meter frame`
        );
      }
    }
  },
});

defineE2ETest({
  id: "T2-F08-04",
  tier: 2,
  featureIds: [1],
  title: "Boundary: wave basin GLBs contain valid meshes, nodes, and materials",
  async run() {
    for (const name of WAVE_BASIN_ASSETS) {
      const info = await inspectGlb(path.join(CAD_OUT_DIR, name));
      assert.equal(info.validHeader, true, `${name}: invalid header`);
      assert.ok(info.meshes >= 1, `${name}: meshes=${info.meshes}`);
      assert.ok(info.nodes >= 1, `${name}: nodes=${info.nodes}`);
      assert.ok(info.vertexCount >= 24, `${name}: vertexCount=${info.vertexCount}`);
    }
  },
});

defineE2ETest({
  id: "T2-F08-05",
  tier: 2,
  featureIds: [1],
  title: "Boundary: public wave basin GLBs independently pass inspectGlb",
  async run() {
    for (const name of WAVE_BASIN_ASSETS) {
      const pubInfo = await inspectGlb(path.join(PUBLIC_DIR, name));
      assert.equal(pubInfo.exists, true, `${name} missing in apps/web/public/`);
      assert.equal(pubInfo.validHeader, true, `${name} in apps/web/public/ has invalid GLB`);
      assert.ok(pubInfo.vertexCount >= 24, `${name} in public/ has empty geometry`);
    }
  },
});

// ============================================================================
// Feature #9 — Parametric breakwater CAD (T1-F09-01..05, T2-F09-01..05)
// ============================================================================

const BREAKWATER_SCRIPT = path.join(CAD_DIR, "breakwater_structures.py");
const BREAKWATER_ASSETS = ["dike_rubble_cubes.glb", "dike_caisson.glb", "armor_cube_grooved.glb"];

defineE2ETest({
  id: "T1-F09-01",
  tier: 1,
  featureIds: [1],
  title: "cad/breakwater_structures.py runs cleanly and generates all 3 breakwater GLBs",
  async run() {
    assert.ok(fs.existsSync(BREAKWATER_SCRIPT), `Missing ${BREAKWATER_SCRIPT}`);
    const res = await runCadPython(BREAKWATER_SCRIPT, [], { timeoutMs: 240_000 });
    assert.equal(res.code, 0, `breakwater_structures.py failed: ${res.stderr || res.stdout}`);
    for (const name of BREAKWATER_ASSETS) {
      const p = path.join(CAD_OUT_DIR, name);
      assert.ok(fs.existsSync(p), `Missing generated asset ${p}`);
    }
  },
});

defineE2ETest({
  id: "T1-F09-02",
  tier: 1,
  featureIds: [1],
  title: "armor_cube_grooved.glb matches CotesOuvrage 1:60 cube (~3.33 cm = 0.0333 m)",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "armor_cube_grooved.glb"));
    assert.equal(info.validHeader, true, `Invalid GLB: ${info.error}`);
    const expected = 2.0 / 60.0; // 0.033333 m
    for (let i = 0; i < 3; i++) {
      const relErr = Math.abs(info.extent[i] - expected) / expected;
      assert.ok(
        relErr <= 0.15,
        `armor_cube_grooved axis ${i}=${info.extent[i].toFixed(5)} m vs ${expected.toFixed(5)} m`
      );
    }
  },
});

defineE2ETest({
  id: "T1-F09-03",
  tier: 1,
  featureIds: [1],
  title: "dike_rubble_cubes.glb matches 1:60 CotesOuvrage geometry (slope/berm scale)",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "dike_rubble_cubes.glb"));
    assert.equal(info.validHeader, true, `Invalid GLB: ${info.error}`);
    assert.ok(info.meshes >= 1 && info.vertexCount >= 100, "dike_rubble_cubes.glb missing mesh");
    const [s0, s1, s2] = sortedExtents(info.extent);
    assert.ok(s0 >= 0.10 && s0 <= 1.5, `Unexpected dike height/min ${s0} m`);
    assert.ok(s2 >= 0.30 && s2 <= 5.0, `Unexpected dike span ${s2} m (expected ~1:60 model scale)`);
  },
});

defineE2ETest({
  id: "T1-F09-04",
  tier: 1,
  featureIds: [1],
  title: "dike_caisson.glb matches 1:60 CotesOuvrage caisson scale (10x4 m -> ~16.7x6.7 cm)",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "dike_caisson.glb"));
    assert.equal(info.validHeader, true, `Invalid GLB: ${info.error}`);
    assert.ok(info.meshes >= 1 && info.vertexCount >= 24, "dike_caisson.glb missing mesh");
    const [s0, s1, s2] = sortedExtents(info.extent);
    assert.ok(s0 >= 0.04 && s0 <= 0.6, `Unexpected caisson min dim ${s0} m`);
    assert.ok(s2 >= 0.12 && s2 <= 4.0, `Unexpected caisson max dim ${s2} m`);
  },
});

defineE2ETest({
  id: "T1-F09-05",
  tier: 1,
  featureIds: [1],
  title: "Breakwater GLBs are synced identically into apps/web/public/",
  async run() {
    for (const name of BREAKWATER_ASSETS) {
      const outFile = path.join(CAD_OUT_DIR, name);
      const pubFile = path.join(PUBLIC_DIR, name);
      assert.ok(fs.existsSync(outFile), `Missing ${outFile}`);
      assert.ok(fs.existsSync(pubFile), `Missing ${pubFile}`);
      assert.equal(sha256(pubFile), sha256(outFile), `${name} in public/ differs from cad/out/`);
    }
  },
});

defineE2ETest({
  id: "T2-F09-01",
  tier: 2,
  featureIds: [1],
  title: "Boundary: breakwater GLBs have non-degenerate positive extents on all axes",
  async run() {
    for (const name of BREAKWATER_ASSETS) {
      const info = await inspectGlb(path.join(CAD_OUT_DIR, name));
      assert.equal(info.validHeader, true, `${name}: invalid header`);
      for (let i = 0; i < 3; i++) {
        assert.ok(info.extent[i] > 1e-3, `${name}: axis ${i} extent=${info.extent[i]} degenerate`);
      }
    }
  },
});

defineE2ETest({
  id: "T2-F09-02",
  tier: 2,
  featureIds: [1],
  title: "Boundary: armor_cube_grooved.glb grooves/chamfers produce > 48 vertices",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "armor_cube_grooved.glb"));
    assert.equal(info.validHeader, true);
    assert.ok(
      info.vertexCount > 48,
      `Expected grooved/chamfered armor cube to have > 48 vertices, got ${info.vertexCount}`
    );
  },
});

defineE2ETest({
  id: "T2-F09-03",
  tier: 2,
  featureIds: [1],
  title: "Boundary: armor_cube_grooved.glb 1:60 scaling accuracy within 10%",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "armor_cube_grooved.glb"));
    assert.equal(info.validHeader, true);
    const meanExt = (info.extent[0] + info.extent[1] + info.extent[2]) / 3;
    const expected = 2.0 / 60.0;
    const relErr = Math.abs(meanExt - expected) / expected;
    assert.ok(
      relErr <= 0.1,
      `armor_cube_grooved mean extent ${meanExt.toFixed(5)} m deviates ${(relErr * 100).toFixed(2)}% from ${expected.toFixed(5)} m`
    );
  },
});

defineE2ETest({
  id: "T2-F09-04",
  tier: 2,
  featureIds: [1],
  title: "Boundary: public breakwater GLBs independently pass inspectGlb",
  async run() {
    for (const name of BREAKWATER_ASSETS) {
      const pubInfo = await inspectGlb(path.join(PUBLIC_DIR, name));
      assert.equal(pubInfo.exists, true, `${name} missing in apps/web/public/`);
      assert.equal(pubInfo.validHeader, true, `${name} invalid in apps/web/public/`);
      assert.ok(pubInfo.vertexCount >= 24, `${name} empty geometry in public/`);
    }
  },
});

defineE2ETest({
  id: "T2-F09-05",
  tier: 2,
  featureIds: [1],
  title: "Boundary: check_scale.py and verify_outputs.py remain passing with breakwater GLBs",
  async run() {
    for (const name of BREAKWATER_ASSETS) {
      assert.ok(fs.existsSync(path.join(CAD_OUT_DIR, name)), `Missing ${name} in cad/out/`);
    }
    const s = await runCadPython(path.join(CAD_DIR, "check_scale.py"));
    assert.equal(s.code, 0, `check_scale.py failed: ${s.stderr || s.stdout}`);
    const v = await runCadPython(path.join(CAD_DIR, "verify_outputs.py"));
    assert.equal(v.code, 0, `verify_outputs.py failed: ${v.stderr || v.stdout}`);
    for (const name of BREAKWATER_ASSETS) {
      assert.ok(v.stdout.includes(name), `verify_outputs.py output did not list ${name}`);
    }
  },
});

// ============================================================================
// Feature #10 — Quay v2 & Vessel Superstructure CAD (T1-F10-01..05, T2-F10-01..05)
// ============================================================================

const QUAY_V2_SCRIPT = path.join(CAD_DIR, "quay_v2.py");
const VESSEL_V2_SCRIPT = path.join(CAD_DIR, "vessel_superstructure.py");

defineE2ETest({
  id: "T1-F10-01",
  tier: 1,
  featureIds: [1],
  title: "cad/quay_v2.py runs cleanly and generates poste_a_quai_v2.glb",
  async run() {
    assert.ok(fs.existsSync(QUAY_V2_SCRIPT), `Missing ${QUAY_V2_SCRIPT}`);
    const res = await runCadPython(QUAY_V2_SCRIPT, [], { timeoutMs: 240_000 });
    assert.equal(res.code, 0, `quay_v2.py failed: ${res.stderr || res.stdout}`);
    assert.ok(fs.existsSync(path.join(CAD_OUT_DIR, "poste_a_quai_v2.glb")), "Missing poste_a_quai_v2.glb");
  },
});

defineE2ETest({
  id: "T1-F10-02",
  tier: 1,
  featureIds: [1],
  title: "poste_a_quai_v2.glb length >= 6.5 m (covers 4.71 m ship bounds)",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "poste_a_quai_v2.glb"));
    assert.equal(info.validHeader, true, `Invalid GLB: ${info.error}`);
    assert.ok(info.meshes >= 1 && info.vertexCount >= 24, "poste_a_quai_v2.glb missing geometry");
    const maxExt = Math.max(...info.extent);
    assert.ok(maxExt >= 6.5, `Expected poste_a_quai_v2 length >= 6.5 m, got ${maxExt.toFixed(3)} m`);
  },
});

defineE2ETest({
  id: "T1-F10-03",
  tier: 1,
  featureIds: [1],
  title: "cad/vessel_superstructure.py runs cleanly and generates hull_v2.glb",
  async run() {
    assert.ok(fs.existsSync(VESSEL_V2_SCRIPT), `Missing ${VESSEL_V2_SCRIPT}`);
    const res = await runCadPython(VESSEL_V2_SCRIPT, [], { timeoutMs: 240_000 });
    assert.equal(res.code, 0, `vessel_superstructure.py failed: ${res.stderr || res.stdout}`);
    assert.ok(fs.existsSync(path.join(CAD_OUT_DIR, "hull_v2.glb")), "Missing hull_v2.glb");
  },
});

defineE2ETest({
  id: "T1-F10-04",
  tier: 1,
  featureIds: [1],
  title: "hull_v2.glb matches LOA~4.00m, Beam~0.65m, and superstructure height > 0.21m",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "hull_v2.glb"));
    assert.equal(info.validHeader, true, `Invalid GLB: ${info.error}`);
    assert.ok(info.meshes >= 1 && info.vertexCount >= 100, "hull_v2.glb missing geometry");
    const [s0, s1, s2] = sortedExtents(info.extent);
    assert.ok(Math.abs(s2 - 4.0) <= 0.2, `Expected LOA ~4.00 m, got ${s2.toFixed(3)} m`);
    assert.ok(Math.abs(s1 - 0.65) <= 0.05, `Expected Beam ~0.65 m, got ${s1.toFixed(3)} m`);
    assert.ok(s0 > 0.21, `Expected total height with superstructure > 0.21 m, got ${s0.toFixed(3)} m`);
  },
});

defineE2ETest({
  id: "T1-F10-05",
  tier: 1,
  featureIds: [1],
  title: "poste_a_quai_v2.glb and hull_v2.glb are synced identically into apps/web/public/",
  async run() {
    for (const name of ["poste_a_quai_v2.glb", "hull_v2.glb"]) {
      const outFile = path.join(CAD_OUT_DIR, name);
      const pubFile = path.join(PUBLIC_DIR, name);
      assert.ok(fs.existsSync(outFile), `Missing ${outFile}`);
      assert.ok(fs.existsSync(pubFile), `Missing ${pubFile}`);
      assert.equal(sha256(pubFile), sha256(outFile), `${name} in public/ differs from cad/out/`);
    }
  },
});

defineE2ETest({
  id: "T2-F10-01",
  tier: 2,
  featureIds: [1],
  title: "Boundary: poste_a_quai_v2.glb covers 4.71 m loaded ship bounds with safety margin",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "poste_a_quai_v2.glb"));
    assert.equal(info.validHeader, true);
    const maxExt = Math.max(...info.extent);
    assert.ok(
      maxExt >= 6.5 && maxExt <= 30.0,
      `Quay v2 length ${maxExt.toFixed(3)} m must be >= 6.5 m and <= 30 m`
    );
  },
});

defineE2ETest({
  id: "T2-F10-02",
  tier: 2,
  featureIds: [1],
  title: "Boundary: v2 GLBs avoid sub-millimeter collapse and mm-explosion",
  async run() {
    for (const name of ["poste_a_quai_v2.glb", "hull_v2.glb"]) {
      const info = await inspectGlb(path.join(CAD_OUT_DIR, name));
      assert.equal(info.validHeader, true, `${name}: invalid header`);
      assert.ok(Math.min(...info.extent) > 0.05, `${name}: collapsed min extent ${Math.min(...info.extent)}`);
      assert.ok(Math.max(...info.extent) < 30.0, `${name}: exploded max extent ${Math.max(...info.extent)}`);
    }
  },
});

defineE2ETest({
  id: "T2-F10-03",
  tier: 2,
  featureIds: [1],
  title: "Boundary: hull_v2.glb preserves keel depth (~-0.145 m) with elevated superstructure",
  async run() {
    const info = await inspectGlb(path.join(CAD_OUT_DIR, "hull_v2.glb"));
    assert.equal(info.validHeader, true);
    // Check vertical axis (Y in Y-up glTF or Z if unrotated): find axis whose min is near -0.145
    const verticalCandidates = [0, 1, 2].filter(
      (i) => Math.abs(info.worldMin[i] - -0.145) < 0.03
    );
    assert.ok(
      verticalCandidates.length >= 1,
      `Expected a vertical axis with keel near -0.145 m, got worldMin=${JSON.stringify(info.worldMin)}`
    );
    const vAxis = verticalCandidates[0];
    assert.ok(
      info.worldMax[vAxis] > 0.065,
      `Expected superstructure top > 0.065 m above waterline, got ${info.worldMax[vAxis]}`
    );
  },
});

defineE2ETest({
  id: "T2-F10-04",
  tier: 2,
  featureIds: [1],
  title: "Boundary: generalized verify_outputs.py validates v2 GLB outputs",
  async run() {
    const res = await runCadPython(path.join(CAD_DIR, "verify_outputs.py"));
    assert.equal(res.code, 0, `verify_outputs.py failed: ${res.stderr || res.stdout}`);
    assert.match(res.stdout, /poste_a_quai_v2\.glb/);
    assert.match(res.stdout, /hull_v2\.glb/);
  },
});

defineE2ETest({
  id: "T2-F10-05",
  tier: 2,
  featureIds: [1],
  title: "Boundary: mesh integrity and non-degenerate geometry on hull_v2 and poste_a_quai_v2",
  async run() {
    for (const name of ["poste_a_quai_v2.glb", "hull_v2.glb"]) {
      const info = await inspectGlb(path.join(CAD_OUT_DIR, name));
      assert.equal(info.validHeader, true, `${name}: invalid header`);
      assert.ok(info.meshes >= 1, `${name}: meshes=${info.meshes}`);
      assert.ok(info.vertexCount >= 100, `${name}: vertexCount=${info.vertexCount}`);
      if (info.watertight !== null) {
        assert.equal(info.watertight, true, `${name}: non-watertight mesh detected`);
      }
    }
  },
});

// ============================================================================
// R1 / AG-07 — Verified Datasets, 24 Ekinox Sessions & ONNX Quarantine (T1-F01-06, T2-F01-06)
// ============================================================================

defineE2ETest({
  id: "T1-F01-06",
  tier: 1,
  featureIds: [1],
  title: "apps/agent/sessions preserves >= 24 real Ekinox folders & verified CLASH/Copernicus datasets",
  async run() {
    const sessionsRoot = path.join(REPO_ROOT, "apps", "agent", "sessions");
    assert.ok(fs.existsSync(sessionsRoot), `Missing ${sessionsRoot}`);
    const sessionDirs = fs
      .readdirSync(sessionsRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    assert.ok(
      sessionDirs.length >= 24,
      `Expected >= 24 preserved Ekinox session folders in apps/agent/sessions/, found ${sessionDirs.length}`
    );
    for (const required of [
      "session-1786973486306-vsy66",
      "session-1787038176500-vyo5t",
      "session-1790598575784-gg83o",
    ]) {
      assert.ok(sessionDirs.includes(required), `Missing required recorded session ${required}`);
      assert.ok(
        fs.existsSync(path.join(sessionsRoot, required, "telemetry.csv")),
        `Missing telemetry.csv in ${required}`
      );
    }

    const clashCsv = path.join(REPO_ROOT, "data", "clash", "clash_clean.csv");
    assert.ok(fs.existsSync(clashCsv), `Missing ${clashCsv}`);
    const csvLines = fs.readFileSync(clashCsv, "utf8").trimEnd().split(/\r?\n/);
    assert.equal(csvLines.length - 1, 8864, `Expected 8,864 rows in clash_clean.csv, got ${csvLines.length - 1}`);

    const clashJsonPath = path.join(REPO_ROOT, "data", "clash", "clash_analogues_v2.json");
    assert.ok(fs.existsSync(clashJsonPath), `Missing ${clashJsonPath}`);
    const clashMetaText = fs.readFileSync(clashJsonPath, "utf8").slice(0, 4096);
    assert.match(clashMetaText, /"n_rows"\s*:\s*8864/);
    assert.match(clashMetaText, /"n_wf_pool"\s*:\s*8195/);

    for (const reqFile of [
      path.join(REPO_ROOT, "data", "houle", "sites_v2_joint.json"),
      path.join(REPO_ROOT, "data", "houle", "larhat_extremes_v2.json"),
      path.join(REPO_ROOT, "data", "houle", "bouismail_2024_01.nc"),
    ]) {
      assert.ok(fs.existsSync(reqFile), `Missing verified dataset ${reqFile}`);
    }
    const ncStat = fs.statSync(path.join(REPO_ROOT, "data", "houle", "bouismail_2024_01.nc"));
    assert.equal(ncStat.size, 141656, `Unexpected bouismail_2024_01.nc byte size: ${ncStat.size}`);
  },
});

defineE2ETest({
  id: "T2-F01-06",
  tier: 2,
  featureIds: [1],
  title: "Boundary: data/clash/clash_residual.onnx remains absent (AG-07 quarantine) & check_provenance.py passes",
  async run() {
    const quarantinedOnnx = path.join(REPO_ROOT, "data", "clash", "clash_residual.onnx");
    assert.equal(
      fs.existsSync(quarantinedOnnx),
      false,
      `Quarantined ONNX model must remain absent: ${quarantinedOnnx}`
    );

    const provScript = path.join(CAD_DIR, "check_provenance.py");
    assert.ok(fs.existsSync(provScript), `Missing ${provScript}`);
    const res = await runCadPython(provScript, [], { cwd: CAD_DIR, timeoutMs: 180_000 });
    assert.equal(res.code, 0, `cad/check_provenance.py failed: ${res.stderr || res.stdout}`);
  },
});
