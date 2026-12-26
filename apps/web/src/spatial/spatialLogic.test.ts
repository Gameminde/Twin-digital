import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import type {
  ClashAnaloguesResponse,
  StudyEvaluateRequest,
  StudyEvaluateResponse,
} from "@sbg-ops/types";
import { LemEngineError, type LemEngineClient } from "../lib/lemEngineClient.js";
import { parseOptionalNumberInput } from "../lib/numberInput.js";
import {
  DEFAULT_PROBES,
  buildDefaultStructureV2,
  computeLocalScaleGuardrails,
  resolveBasinPresetConfig,
} from "../twin/twinCatalog.js";
import {
  WaveProbeArray3D,
  WavemakerDriver,
  buildTestStructure,
  computeFlumeDiagnostics,
  createGraduatedBasinTank,
} from "../twin3d/index.js";
import {
  DEFAULT_PORT_TWIN_CONFIG_1_1,
  buildCasePresetDefaults,
  buildFastPreviewDomain2D,
  buildPresetSpatialProject,
  buildProbeCheckRequest,
  buildSpatialCommandItems,
  buildVerdictCapsuleSummary,
  computeBasinCameraFraming,
  computeParametricCutGeometry,
  computeReinforcementDesign,
  detectFileFormat,
  evaluatePortTwinLocal1_1,
  filterSpatialCommands,
  formatClashEnvelopeLabel,
  getLemExperimentalRef,
  getLiveTelemetrySnapshot,
  getNextBinaryPolarity,
  mapStudyStructureTo3D,
  mapTwinProbesTo3D,
  openEkinoxBrowserPopup,
  pushLiveTelemetrySample,
  raycastBasinZone,
  resetLiveTelemetryHistory,
  resolveR04BadgeInfo,
  runTwoStepStudyEvaluation,
  toEngineIngestFormat,
  toGuardrailInputs,
  validateStudyClient,
  type SpatialStudioActions,
  type SpatialStudioState,
} from "./index.js";
import {
  SpatialStudioProvider,
  uint8ToBase64,
  useSpatialStudio,
} from "./useSpatialStudioState.js";

describe("M3 3-zone raycastBasinZone", () => {
  it("classifies probes, wave (wavemaker), and struct while ignoring BASIN_VIEWING_GLASS, Sprites, and invisible meshes", () => {
    const basin = resolveBasinPresetConfig("LemN01Musoir");
    const probes = mapTwinProbesTo3D(DEFAULT_PROBES);
    const originX = -basin.lengthM * 0.5;
    const originZ = 0;

    const probeArray = new WaveProbeArray3D({
      probes,
      basinLengthM: basin.lengthM,
      originX,
      originZ,
      waterLevelY: 0,
      floorY: -basin.waterDepthModeleM,
      showLabels: true,
    });

    const wavemaker = new WavemakerDriver({
      type: "piston",
      originX,
      originZ,
      widthM: basin.widthM,
      waterDepthM: basin.waterDepthModeleM,
      floorY: -basin.waterDepthModeleM,
      waveAngleDeg: 20,
      showDirectionIndicator: true,
    });

    const structHandle = buildTestStructure({
      kind: "caisson",
      basinLengthM: basin.lengthM,
      basinWidthM: basin.widthM,
      waterDepthM: basin.waterDepthModeleM,
      originX,
      originZ,
      waterLevelY: 0,
      crestFreeboardM: 0.14,
    });

    // Place a viewing glass wall between camera and basin (not passed in target roots)
    const glassMesh = new THREE.Mesh(
      new THREE.BoxGeometry(basin.lengthM, 2, 0.05),
      new THREE.MeshBasicMaterial(),
    );
    glassMesh.name = "BASIN_VIEWING_GLASS";
    glassMesh.position.set(0, 0, basin.widthM * 0.5 + 0.2);

    const scene = new THREE.Scene();
    scene.add(probeArray.group, wavemaker.group, structHandle.group, glassMesh);
    scene.updateMatrixWorld(true);

    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
    camera.position.set(0, 12, 26);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);

    const raycaster = new THREE.Raycaster();
    const projectToNdc = (worldPos: THREE.Vector3) => {
      const p = worldPos.clone().project(camera);
      return new THREE.Vector2(p.x, p.y);
    };

    // 1. Probe hit -> "probes" with exact probeId
    const s1Target = probeArray.getPickTargets().find((t) => t.userData.probeId === "S1");
    expect(s1Target).toBeDefined();
    const s1Center = new THREE.Box3().setFromObject(s1Target!).getCenter(new THREE.Vector3());
    const probeHit = raycastBasinZone(raycaster, camera, projectToNdc(s1Center), {
      probeArray,
      wavemakerGroup: wavemaker.group,
      structGroup: structHandle.group,
    });
    expect(probeHit).toEqual({ zone: "probes", probeId: "S1" });

    // 2. Wavemaker snake paddle hit -> "wave"
    const paddleTarget =
      wavemaker.snakeGroup.children[Math.floor(wavemaker.snakeGroup.children.length / 2)] ??
      wavemaker.pivotGroup;
    const waveCenter = new THREE.Box3().setFromObject(paddleTarget).getCenter(new THREE.Vector3());
    const waveHit = raycastBasinZone(raycaster, camera, projectToNdc(waveCenter), {
      probeArray,
      wavemakerGroup: wavemaker.group,
      structGroup: structHandle.group,
    });
    expect(waveHit).toEqual({ zone: "wave", probeId: null });

    // 3. Structure hit -> "struct"
    const structCenter = new THREE.Box3().setFromObject(structHandle.group).getCenter(new THREE.Vector3());
    const structHit = raycastBasinZone(raycaster, camera, projectToNdc(structCenter), {
      probeArray,
      wavemakerGroup: wavemaker.group,
      structGroup: structHandle.group,
    });
    expect(structHit).toEqual({ zone: "struct", probeId: null });

    // 4. Hidden structure group must NOT be picked
    structHandle.group.visible = false;
    const hiddenStructHit = raycastBasinZone(raycaster, camera, projectToNdc(structCenter), {
      probeArray,
      wavemakerGroup: wavemaker.group,
      structGroup: structHandle.group,
    });
    expect(hiddenStructHit).toBeNull();

    // 5. Sprite-only raycast in space is ignored
    const spriteOnly = new THREE.Group();
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial());
    sprite.position.set(0, 4, 0);
    sprite.scale.set(2, 2, 1);
    spriteOnly.add(sprite);
    spriteOnly.updateMatrixWorld(true);
    const spriteHit = raycastBasinZone(raycaster, camera, projectToNdc(new THREE.Vector3(0, 4, 0)), {
      probeArray: { group: spriteOnly, pickFromRaycaster: () => null },
      wavemakerGroup: new THREE.Group(),
      structGroup: null,
    });
    expect(spriteHit).toBeNull();

    structHandle.dispose();
    wavemaker.dispose();
    probeArray.dispose();
    glassMesh.geometry.dispose();
    glassMesh.material.dispose();
  });

  it("rejects invisible probeArray.group, invisible individual WAVE_PROBE_S1, and enforces nearest-hit occlusion (Finding 7)", () => {
    const basin = resolveBasinPresetConfig("LemN01Musoir");
    const probes = mapTwinProbesTo3D(DEFAULT_PROBES);
    const originX = -basin.lengthM * 0.5;
    const originZ = 0;

    const probeArray = new WaveProbeArray3D({
      probes,
      basinLengthM: basin.lengthM,
      originX,
      originZ,
      waterLevelY: 0,
      floorY: -basin.waterDepthModeleM,
      showLabels: false,
    });
    const wavemaker = new WavemakerDriver({
      type: "piston",
      originX,
      originZ,
      widthM: basin.widthM,
      waterDepthM: basin.waterDepthModeleM,
      floorY: -basin.waterDepthModeleM,
      waveAngleDeg: 0,
      showDirectionIndicator: false,
    });
    const structHandle = buildTestStructure({
      kind: "caisson",
      basinLengthM: basin.lengthM,
      basinWidthM: basin.widthM,
      waterDepthM: basin.waterDepthModeleM,
      originX,
      originZ,
      waterLevelY: 0,
      crestFreeboardM: 0.14,
    });

    const scene = new THREE.Scene();
    scene.add(probeArray.group, wavemaker.group, structHandle.group);
    scene.updateMatrixWorld(true);

    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
    camera.position.set(0, 12, 26);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);

    const raycaster = new THREE.Raycaster();
    const projectToNdc = (worldPos: THREE.Vector3) => {
      const p = worldPos.clone().project(camera);
      return new THREE.Vector2(p.x, p.y);
    };

    const s1Target = probeArray.getPickTargets().find((t) => t.userData.probeId === "S1")!;
    const s1Center = new THREE.Box3().setFromObject(s1Target).getCenter(new THREE.Vector3());
    const s1Ndc = projectToNdc(s1Center);

    // 1. Hiding entire probeArray.group must suppress S1 even though s1Target.visible === true
    expect(s1Target.visible).toBe(true);
    probeArray.group.visible = false;
    expect(
      raycastBasinZone(raycaster, camera, s1Ndc, {
        probeArray,
        wavemakerGroup: wavemaker.group,
        structGroup: structHandle.group,
      }),
    ).toBeNull();
    probeArray.group.visible = true;

    // 2. Hiding individual WAVE_PROBE_S1 subtree must suppress S1
    const s1Subtree = probeArray.group.getObjectByName("WAVE_PROBE_S1")!;
    expect(s1Subtree).toBeDefined();
    s1Subtree.visible = false;
    expect(
      raycastBasinZone(raycaster, camera, s1Ndc, {
        probeArray,
        wavemakerGroup: wavemaker.group,
        structGroup: structHandle.group,
      }),
    ).toBeNull();
    s1Subtree.visible = true;

    // 3. Nearest-hit occlusion: structure mesh placed directly in front of S1 wins over S1
    const occluder = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 2.5, 1.2),
      new THREE.MeshBasicMaterial(),
    );
    occluder.position.copy(s1Center).lerp(camera.position, 0.25);
    structHandle.group.add(occluder);
    structHandle.group.updateMatrixWorld(true);
    expect(
      raycastBasinZone(raycaster, camera, s1Ndc, {
        probeArray,
        wavemakerGroup: wavemaker.group,
        structGroup: structHandle.group,
      }),
    ).toEqual({ zone: "struct", probeId: null });

    // Placing occluder BEHIND S1 lets S1 win
    occluder.position.copy(s1Center).add(new THREE.Vector3(0, 0, -4));
    structHandle.group.updateMatrixWorld(true);
    expect(
      raycastBasinZone(raycaster, camera, s1Ndc, {
        probeArray,
        wavemakerGroup: wavemaker.group,
        structGroup: structHandle.group,
      }),
    ).toEqual({ zone: "probes", probeId: "S1" });

    occluder.geometry.dispose();
    occluder.material.dispose();
    structHandle.dispose();
    wavemaker.dispose();
    probeArray.dispose();
  });
});

describe("M3 AG-04 null preservation, guards & domain mapping", () => {
  it("preserves null for blank/invalid numeric drafts and only yields 0 for literal '0'", () => {
    expect(parseOptionalNumberInput("")).toBeNull();
    expect(parseOptionalNumberInput("   ")).toBeNull();
    expect(parseOptionalNumberInput("abc")).toBeNull();
    expect(parseOptionalNumberInput("0")).toBe(0);
    expect(parseOptionalNumberInput("12.9")).toBe(12.9);
  });

  it("preserves tpProtoS = null on static Larhat & Arzew fallbacks and marks Libre as [NV]", () => {
    const larhat = buildCasePresetDefaults("larhat");
    expect(larhat.study.seaState.hm0ProtoM).toBeGreaterThan(0);
    expect(larhat.study.seaState.tpProtoS).toBeNull();
    expect(larhat.study.seaState.provenanceHoule).toBe("[C]");

    const arzew = buildCasePresetDefaults("arzew");
    expect(arzew.study.seaState.tpProtoS).toBeNull();
    expect(arzew.study.structure.kind).toBe("caisson_composite");

    const free = buildCasePresetDefaults("free");
    expect(free.study.seaState.provenanceHoule).toBe("[NV]");
  });

  it("enforces LemCanal2D beta=0, >=3 resistive probes, waterDepth > 0, and scale > 0", () => {
    const base = buildCasePresetDefaults("djendjen-A6");
    expect(validateStudyClient(base.study, base.basin, base.probes).valid).toBe(true);

    // LemCanal2D requires beta = 0
    const canal = resolveBasinPresetConfig("LemCanal2D");
    const canalBad = validateStudyClient(base.study, canal, base.probes);
    expect(canalBad.valid).toBe(false);
    expect(canalBad.errors.betaDeg).toContain("β = 0°");

    const canalOk = validateStudyClient(
      { ...base.study, seaState: { ...base.study.seaState, betaDeg: 0 } },
      canal,
      base.probes,
    );
    expect(canalOk.valid).toBe(true);

    // >= 3 resistive probes required
    const twoProbes = validateStudyClient(base.study, base.basin, base.probes.slice(0, 2));
    expect(twoProbes.valid).toBe(false);
    expect(twoProbes.errors.probes).toContain("3 sondes");

    // waterDepthModeleM > 0 and scaleDenominator > 0
    const badDepth = validateStudyClient(
      base.study,
      { ...base.basin, waterDepthModeleM: 0 },
      base.probes,
    );
    expect(badDepth.valid).toBe(false);
    expect(badDepth.errors.waterDepthModeleM).toBeDefined();

    const badScale = validateStudyClient(
      base.study,
      { ...base.basin, scaleDenominator: -10 },
      base.probes,
    );
    expect(badScale.valid).toBe(false);
    expect(badScale.errors.scaleDenominator).toBeDefined();

    // Null Hm0 or Tp blocks evaluation
    const nullTp = validateStudyClient(
      { ...base.study, seaState: { ...base.study.seaState, tpProtoS: null } },
      base.basin,
      base.probes,
    );
    expect(nullTp.valid).toBe(false);
    expect(nullTp.errors.tpProtoS).toBeDefined();
  });

  it("maps tsv -> csv and builds valid ProbeCheckRequest", () => {
    expect(detectFileFormat("campaign.tsv")).toBe("tsv");
    expect(detectFileFormat("bouismail_2024_01.nc")).toBe("netcdf");
    expect(detectFileFormat("probes.json")).toBe("json");
    expect(detectFileFormat("run.csv")).toBe("csv");

    expect(toEngineIngestFormat("tsv")).toBe("csv");
    expect(toEngineIngestFormat("netcdf")).toBe("netcdf");

    const base = buildCasePresetDefaults("djendjen-A6");
    const canal = resolveBasinPresetConfig("LemCanal2D");
    const req = buildProbeCheckRequest(base.study, canal, base.probes);
    expect(req).not.toBeNull();
    expect(req!.beta_deg).toBe(0);
    expect(req!.f_min_hz).toBeGreaterThan(0);
    expect(req!.f_max_hz).toBeGreaterThan(req!.f_min_hz);
    expect(req!.probes?.length).toBe(base.probes.length);

    // Finding 2: tpProtoS null or <= 0 returns null (never fabricates 12.0s)
    const larhat = buildCasePresetDefaults("larhat");
    expect(buildProbeCheckRequest(larhat.study, larhat.basin, larhat.probes)).toBeNull();
    expect(
      buildProbeCheckRequest(
        { ...base.study, seaState: { ...base.study.seaState, tpProtoS: 0 } },
        canal,
        base.probes,
      ),
    ).toBeNull();
  });

  it("returns null from toGuardrailInputs on static Copernicus presets or missing inputs (Finding 1)", () => {
    for (const presetId of ["larhat", "arzew", "bouismail", "alger", "benihaoua"] as const) {
      const preset = buildCasePresetDefaults(presetId);
      expect(toGuardrailInputs(preset.study), presetId).toBeNull();
    }

    const djen = buildCasePresetDefaults("djendjen-A6");
    const validInputs = toGuardrailInputs(djen.study);
    expect(validInputs).not.toBeNull();
    const guardrails = computeLocalScaleGuardrails(djen.basin, validInputs!.wave, validInputs!.structure);
    expect(guardrails.hm0ModeleM).toBeGreaterThan(0);
    expect(guardrails.tpModeleS).toBeGreaterThan(0);

    expect(
      toGuardrailInputs({ ...djen.study, seaState: { ...djen.study.seaState, hm0ProtoM: null } }),
    ).toBeNull();
    expect(
      toGuardrailInputs({ ...djen.study, seaState: { ...djen.study.seaState, tpProtoS: null } }),
    ).toBeNull();
    expect(toGuardrailInputs({ ...djen.study, qAdmissibleLsM: null })).toBeNull();
    expect(
      toGuardrailInputs({
        ...djen.study,
        structure: { ...(djen.study.structure as Extract<typeof djen.study.structure, { kind: "talus_blocs_beton" }>), dn_m: null },
      }),
    ).toBeNull();
    expect(
      toGuardrailInputs({
        ...djen.study,
        structure: { ...(djen.study.structure as Extract<typeof djen.study.structure, { kind: "talus_blocs_beton" }>), rc_m: null },
      }),
    ).toBeNull();

    const enrochement = buildDefaultStructureV2("talus_enrochement");
    if (enrochement.kind === "talus_enrochement") {
      expect(
        toGuardrailInputs({ ...djen.study, structure: { ...enrochement, dn50_m: null } }),
      ).toBeNull();
    }
  });

  it("rejects hPiedProtoM <= 0 and estAuLarge && hLargeProtoM <= 0 in validateStudyClient (Finding 8)", () => {
    const base = buildCasePresetDefaults("djendjen-A6");
    const badPiedZero = validateStudyClient(
      { ...base.study, seaState: { ...base.study.seaState, hPiedProtoM: 0 } },
      base.basin,
      base.probes,
    );
    expect(badPiedZero.valid).toBe(false);
    expect(badPiedZero.errors.hPiedProtoM).toBeDefined();

    const badPiedNeg = validateStudyClient(
      { ...base.study, seaState: { ...base.study.seaState, hPiedProtoM: -3 } },
      base.basin,
      base.probes,
    );
    expect(badPiedNeg.valid).toBe(false);
    expect(badPiedNeg.errors.hPiedProtoM).toBeDefined();

    const badLargeZero = validateStudyClient(
      { ...base.study, seaState: { ...base.study.seaState, estAuLarge: true, hLargeProtoM: 0 } },
      base.basin,
      base.probes,
    );
    expect(badLargeZero.valid).toBe(false);
    expect(badLargeZero.errors.hLargeProtoM).toBeDefined();
  });

  it("omits optional crestFreeboardM / dn50ModelM in mapStudyStructureTo3D when nullable fields are null", () => {
    const basin = resolveBasinPresetConfig("LemN01Musoir");
    const talus = buildDefaultStructureV2("talus_enrochement");
    if (talus.kind === "talus_enrochement") {
      const mapped = mapStudyStructureTo3D({ ...talus, rc_m: null, dn50_m: null }, basin);
      expect(mapped.crestFreeboardM).toBeUndefined();
      expect(mapped.dn50ModelM).toBeUndefined();
    }
    const weir = buildDefaultStructureV2("barrage_deversoir");
    if (weir.kind === "barrage_deversoir") {
      const mapped = mapStudyStructureTo3D({ ...weir, hauteur_crete_p_m: null }, basin);
      expect(mapped.crestFreeboardM).toBeUndefined();
    }
  });

  it("maps all 9 StudyStructureKind variants into valid 3D specs", () => {
    const basin = resolveBasinPresetConfig("LemN01Musoir");
    const kinds = [
      "talus_blocs_beton",
      "talus_enrochement",
      "caisson_composite",
      "pieu",
      "conduite_sous_marine",
      "barrage_deversoir",
      "sablette_fond",
      "port_agitation",
      "navire_tenue6_dof",
    ] as const;
    for (const kind of kinds) {
      const preset = buildCasePresetDefaults(kind === "caisson_composite" ? "arzew" : "djendjen-A6");
      const spec = mapStudyStructureTo3D({ ...preset.study.structure, kind } as never, basin);
      expect([
        "talus_musoir",
        "caisson",
        "pieu",
        "barrage",
        "conduite_sous_marine",
        "sablette_fond",
      ]).toContain(spec.kind);
    }

    const pipeSpec = mapStudyStructureTo3D(buildDefaultStructureV2("conduite_sous_marine"), basin);
    expect(pipeSpec.kind).toBe("conduite_sous_marine");
    const sandSpec = mapStudyStructureTo3D(buildDefaultStructureV2("sablette_fond"), basin);
    expect(sandSpec.kind).toBe("sablette_fond");
    const squarePile = mapStudyStructureTo3D(
      { kind: "pieu", nom: "Pieu carré", forme: "carre90", diametre_m: 1.5, rugosite_m: 0.002, z_evaluation_m: -2.0 },
      basin,
    );
    expect(squarePile.kind).toBe("pieu");
    expect(squarePile.pileShape).toBe("carre90");
  });
});

describe("M3 2-step offshore -> toe propagation + CLASH evaluation", () => {
  it("executes step 1 (clash_query: null) then step 2 (propagated toe CLASH) when estAuLarge is true", async () => {
    const calls: StudyEvaluateRequest[] = [];
    const mockPropagation = {
      l_0_m: 314.5,
      l_toe_m: 162.4,
      beta_toe_deg: 13.3,
      k_r: 0.96,
      k_s_lin_large: 1.0,
      k_s_lin_toe: 0.98,
      k_s_shuto: 1.02,
      h_0_m: 9.8,
      h_0_prime_m: 9.4,
      h_1_3_toe_m: 8.75,
      h_max_toe_m: 14.1,
      h_b_goda_2010_m: 14.55,
      t_m_minus_1_0_s: 12.9,
      q_b: 0.011,
    };

    const mockClient = {
      evaluateStudyV2: async (req: StudyEvaluateRequest): Promise<StudyEvaluateResponse> => {
        calls.push(req);
        if (calls.length === 1) {
          return {
            id: req.id,
            titre: req.titre,
            domaine: "TalusBlocsBeton",
            capacite_status: "calculable",
            modules: ["propagation", "eurotop"],
            est_presentable: true,
            verdict: "NE TIENT PAS",
            biais: [],
            manques: [],
            entrees_non_verifiees: [],
            provenances: [],
            propagation: mockPropagation,
          };
        }
        return {
          id: req.id,
          titre: req.titre,
          domaine: "TalusBlocsBeton",
          capacite_status: "calculable",
          modules: ["propagation", "eurotop", "clash"],
          est_presentable: true,
          verdict: "NE TIENT PAS",
          biais: [],
          manques: [],
          entrees_non_verifiees: [],
          provenances: [],
          propagation: mockPropagation,
          clash: {
            corpus_rows: 8864,
            wf_pool_rows: 8195,
            k: 10,
            kernel: "gaussien",
            pool: "wf_fiable_seulement",
            envelope: "in_domain",
            est_presentable: true,
            q_median_m3_s_m: 0.0031,
            quantiles_q_m3_s_m: [0.001, 0.002, 0.0031, 0.004, 0.006],
            quantiles_log10_q_star: [-3.4, -3.1, -2.9, -2.7, -2.4],
            d_min: 1.2,
            d_mean: 1.96,
            bandwidth: 2.0,
            analogues: [],
            provenance: { niveau: "[C]", source: "clash-v2", presentable: true },
            diagnostic: "InDomain",
          },
        };
      },
    };

    const djen = buildCasePresetDefaults("djendjen-A6");
    const result = await runTwoStepStudyEvaluation(mockClient, djen.study);

    expect(calls).toHaveLength(2);
    expect(calls[0].clash_query).toBeNull();
    expect(calls[0].include_clash_analogues).toBeNull();
    expect(calls[1].clash_query).not.toBeNull();
    expect(calls[1].clash_query?.hm0_toe_m).toBeCloseTo(8.75, 4);
    expect(calls[1].clash_query?.beta_deg).toBeCloseTo(13.3, 4);
    expect(result.clash?.corpus_rows).toBe(8864);
  });
});

describe("M3 ParametricCut2D geometry & Polarity/Contrast invariants", () => {
  it("computes dynamic 2D cut dimensions for talus, caisson, and section clip", () => {
    const djen = buildCasePresetDefaults("djendjen-A6");
    const g1 = computeParametricCutGeometry(djen.study, djen.basin, {
      mode: "off",
      longitudinalEnabled: false,
      longitudinalZ: 0,
      longitudinalSide: -1,
      transverseEnabled: false,
      transverseX: 0,
      transverseSide: -1,
    });
    expect(g1.dProto).toBeCloseTo(60 + djen.study.seaState.niveauZhM, 2);
    expect(g1.rcProto).toBeCloseTo(7.0, 2);
    expect(g1.clipLabel).toBe("Plan libre");
    expect(g1.crestY).toBeLessThan(g1.waterY);

    const arzew = buildCasePresetDefaults("arzew");
    const g2 = computeParametricCutGeometry(arzew.study, arzew.basin, {
      mode: "longitudinal",
      longitudinalEnabled: true,
      longitudinalZ: 1.5,
      longitudinalSide: -1,
      transverseEnabled: false,
      transverseX: 0,
      transverseSide: -1,
    });
    expect(g2.cotAlpha).toBe(0);
    expect(g2.clipLabel).toBe("Coupe Z=1.5m");

    // Finding 3: null rc_m / null hm0 must yield rcProto: null, "Rc = --", waterModelBandPx: 0
    const talusNullRc = computeParametricCutGeometry(
      {
        ...djen.study,
        seaState: { ...djen.study.seaState, hm0ProtoM: null },
        structure: {
          ...(djen.study.structure as Extract<typeof djen.study.structure, { kind: "talus_blocs_beton" }>),
          rc_m: null,
        },
      },
      djen.basin,
      {
        mode: "off",
        longitudinalEnabled: false,
        longitudinalZ: 0,
        longitudinalSide: -1,
        transverseEnabled: false,
        transverseX: 0,
        transverseSide: -1,
      },
    );
    expect(talusNullRc.rcProto).toBeNull();
    expect(talusNullRc.rcLabel).toBe("Rc = --");
    expect(talusNullRc.waterModelBandPx).toBe(0);

    // Finding 9: transverse & combined clip labels
    const gTrans = computeParametricCutGeometry(arzew.study, arzew.basin, {
      mode: "transverse",
      longitudinalEnabled: false,
      longitudinalZ: 0,
      longitudinalSide: -1,
      transverseEnabled: true,
      transverseX: 6.5,
      transverseSide: -1,
    });
    expect(gTrans.clipLabel).toBe("Coupe X=6.5m");

    const gBoth = computeParametricCutGeometry(arzew.study, arzew.basin, {
      mode: "both",
      longitudinalEnabled: true,
      longitudinalZ: 1.5,
      longitudinalSide: -1,
      transverseEnabled: true,
      transverseX: 6.5,
      transverseSide: -1,
    });
    expect(gBoth.clipLabel).toBe("Coupe Z=1.5m · X=6.5m");

    // Finding 9: barrage_deversoir reacts to hauteur_crete_p_m
    const weirBase = buildDefaultStructureV2("barrage_deversoir");
    if (weirBase.kind === "barrage_deversoir") {
      const w4 = computeParametricCutGeometry(
        { ...djen.study, structure: { ...weirBase, hauteur_crete_p_m: 4 } },
        djen.basin,
        {
          mode: "off",
          longitudinalEnabled: false,
          longitudinalZ: 0,
          longitudinalSide: -1,
          transverseEnabled: false,
          transverseX: 0,
          transverseSide: -1,
        },
      );
      const w10 = computeParametricCutGeometry(
        { ...djen.study, structure: { ...weirBase, hauteur_crete_p_m: 10 } },
        djen.basin,
        {
          mode: "off",
          longitudinalEnabled: false,
          longitudinalZ: 0,
          longitudinalSide: -1,
          transverseEnabled: false,
          transverseX: 0,
          transverseSide: -1,
        },
      );
      const wNull = computeParametricCutGeometry(
        { ...djen.study, structure: { ...weirBase, hauteur_crete_p_m: null } },
        djen.basin,
        {
          mode: "off",
          longitudinalEnabled: false,
          longitudinalZ: 0,
          longitudinalSide: -1,
          transverseEnabled: false,
          transverseX: 0,
          transverseSide: -1,
        },
      );
      expect(w4.crestY).not.toBe(w10.crestY);
      expect(w4.weirHeightM).toBe(4);
      expect(w10.weirHeightM).toBe(10);
      expect(wNull.rcLabel).toContain("P = --");
    }

    // Finding 9: caisson_composite reacts to largeur_b_m, largeur_berme_bm_m, d_berme_m
    if (arzew.study.structure.kind === "caisson_composite") {
      const cSmall = computeParametricCutGeometry(
        {
          ...arzew.study,
          structure: { ...arzew.study.structure, largeur_b_m: 12, largeur_berme_bm_m: 6, d_berme_m: 8 },
        },
        arzew.basin,
        {
          mode: "off",
          longitudinalEnabled: false,
          longitudinalZ: 0,
          longitudinalSide: -1,
          transverseEnabled: false,
          transverseX: 0,
          transverseSide: -1,
        },
      );
      const cLarge = computeParametricCutGeometry(
        {
          ...arzew.study,
          structure: { ...arzew.study.structure, largeur_b_m: 30, largeur_berme_bm_m: 18, d_berme_m: 24 },
        },
        arzew.basin,
        {
          mode: "off",
          longitudinalEnabled: false,
          longitudinalZ: 0,
          longitudinalSide: -1,
          transverseEnabled: false,
          transverseX: 0,
          transverseSide: -1,
        },
      );
      expect(cLarge.caissonWidthPx!).toBeGreaterThan(cSmall.caissonWidthPx!);
      expect(cLarge.bermForePx!).toBeGreaterThan(cSmall.bermForePx!);
      expect(cLarge.bermTopY!).toBeGreaterThan(cSmall.bermTopY!);
    }
  });

  it("frames all 4 zones inside |ndcX|<0.85, |ndcY|<0.85 across all 4 presets & viewports (Finding 6a)", () => {
    const presets = ["LemN01Musoir", "LemN02", "LemCanal2D", "CustomBasin"] as const;
    const viewports = [
      [1440, 900],
      [1366, 768],
      [1920, 1080],
      [900, 900],
    ] as const;

    const baseStruct = buildCasePresetDefaults("djendjen-A6").study.structure;
    for (const presetId of presets) {
      const basinCfg = resolveBasinPresetConfig(presetId);
      const tank = createGraduatedBasinTank({
        presetId,
        lengthM: basinCfg.lengthM,
        widthM: basinCfg.widthM,
        depthM: basinCfg.waterDepthModeleM,
        includeLabHall: true,
        structure: mapStudyStructureTo3D(baseStruct, basinCfg),
      });
      const wavemaker = new WavemakerDriver({
        type: "piston",
        originX: tank.originX,
        originZ: tank.originZ,
        widthM: tank.widthM,
        waterDepthM: tank.depthM,
        floorY: tank.floorY,
        waveAngleDeg: 0,
        showDirectionIndicator: true,
      });
      const probeArray = new WaveProbeArray3D({
        probes: mapTwinProbesTo3D(DEFAULT_PROBES),
        basinLengthM: tank.lengthM,
        originX: tank.originX,
        originZ: tank.originZ,
        waterLevelY: tank.waterLevelY,
        floorY: tank.floorY,
        showLabels: false,
      });

      const scene = new THREE.Scene();
      scene.add(tank.group, wavemaker.group, probeArray.group);
      scene.updateMatrixWorld(true);

      const walkway = tank.group.getObjectByName("LAB_WALKWAY_WAVEMAKER")!;
      const structGroup = tank.getTestStructure()!.group;
      expect(walkway).toBeDefined();

      const targets = [walkway, wavemaker.group, structGroup, probeArray.group];
      for (const [vw, vh] of viewports) {
        const aspect = vw / vh;
        const framing = computeBasinCameraFraming(tank, aspect);
        const cam = new THREE.PerspectiveCamera(framing.fov, aspect, 0.08, 400);
        cam.position.set(...framing.position);
        cam.lookAt(...framing.target);
        cam.updateMatrixWorld(true);

        for (const obj of targets) {
          const center = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
          const p = center.project(cam);
          expect(Math.abs(p.x), `${presetId} ${vw}x${vh} ${obj.name} ndcX=${p.x}`).toBeLessThan(0.85);
          expect(Math.abs(p.y), `${presetId} ${vw}x${vh} ${obj.name} ndcY=${p.y}`).toBeLessThan(0.85);
          expect(p.z).toBeGreaterThanOrEqual(-1);
          expect(p.z).toBeLessThanOrEqual(1);
        }
      }

      probeArray.dispose();
      wavemaker.dispose();
      tank.dispose();
    }
  });

  it("opens Window 2 Ekinox without noopener/noreferrer so Playwright popup fires (Finding 6b)", () => {
    const calls: unknown[][] = [];
    const mockWin = {
      open: (...args: unknown[]) => {
        calls.push(args);
        return null;
      },
    };
    openEkinoxBrowserPopup(mockWin as unknown as Pick<Window, "open">);
    expect(calls).toEqual([["/?window=ekinox", "lem-ekinox"]]);
  });

  it("toggles polarity strictly between dark and light, syncs single theme owner, removes absolute overlap, and avoids ?? <num> defaults", () => {
    expect(getNextBinaryPolarity("dark")).toBe("light");
    expect(getNextBinaryPolarity("light")).toBe("dark");

    const spatialDir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")));
    const tokensCss = readFileSync(path.join(spatialDir, "tokens.css"), "utf8");
    expect(tokensCss).toContain("--accent-primary: oklch(0.50 0.19 255)");
    expect(tokensCss).toContain("--text-on-accent: #ffffff");

    // Finding 4: single useThemeMode() owner in useSpatialStudioState.ts; SpatialStudio binds state.polarity
    const spatialStudioTsx = readFileSync(path.join(spatialDir, "SpatialStudio.tsx"), "utf8");
    const topBarTsx = readFileSync(path.join(spatialDir, "TopStudioBar.tsx"), "utf8");
    const stateTs = readFileSync(path.join(spatialDir, "useSpatialStudioState.ts"), "utf8");
    expect(spatialStudioTsx).not.toContain("useThemeMode(");
    expect(topBarTsx).not.toContain("useThemeMode(");
    expect(stateTs).toContain("useThemeMode(");
    expect(spatialStudioTsx).toContain("data-polarity={state.polarity}");

    // Finding 5: .basin-viewport-host uses position: relative and .lem-studio-root uses width: 100%
    const spatialCss = readFileSync(path.join(spatialDir, "spatial.css"), "utf8");
    expect(spatialCss).toMatch(/\.lem-studio-root\s*\{[^}]*width:\s*100%/);
    expect(spatialCss).not.toMatch(/\.lem-studio-root\s*\{[^}]*width:\s*100vw/);
    expect(spatialCss).toMatch(/\.basin-viewport-host\s*\{[^}]*position:\s*relative/);
    expect(spatialCss).not.toMatch(/\.basin-viewport-host\s*\{[^}]*position:\s*absolute/);

    const forbidden = ["#080d14", "#a3e635", "0xa3e635", "ValidationWorkbench", "60 fps", ".v-topbar"];
    const numericFallbackRegex = /(\?\?|\|\|)\s*-?[0-9]+/;
    for (const entry of readdirSync(spatialDir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const file = path.relative(spatialDir, path.join(entry.parentPath, entry.name));
      if (file.endsWith(".test.ts") || file.endsWith(".test.tsx")) continue;
      const raw = readFileSync(path.join(spatialDir, file), "utf8");
      const content = raw.toLowerCase();
      for (const needle of forbidden) {
        expect(content, `${file} ne doit pas contenir ${needle}`).not.toContain(needle.toLowerCase());
      }
      expect(raw, `${file} ne doit pas contenir de repli ?? <nombre>`).not.toMatch(numericFallbackRegex);
    }
  });
});

function makeSpatialStateFixture(overrides: Partial<SpatialStudioState> = {}): SpatialStudioState {
  const defaults = buildCasePresetDefaults("djendjen-A6");
  const guardrails = toGuardrailInputs(defaults.study);
  return {
    casePresetId: "djendjen-A6",
    study: defaults.study,
    basin: defaults.basin,
    probes: defaults.probes,
    selectedProbeId: "S1",
    activeZone: "struct",
    hoveredZone: null,
    inspectorOpen: false,
    cut2dOpen: false,
    sectionClipMode: "off",
    sectionClipOffsetZ: 0,
    sectionClipOffsetX: 0,
    sectionClipState: {
      mode: "off",
      longitudinalEnabled: false,
      longitudinalZ: 0,
      longitudinalSide: -1,
      transverseEnabled: false,
      transverseX: 0,
      transverseSide: -1,
    },
    vvuqSheetOpen: false,
    commandBarOpen: false,
    probePlanOpen: false,
    activeCameraPreset: "overview",
    sceneViewMode: "flume",
    diagnosticMode: "heatmap",
    renderProfileId: "lab-high",
    paused: false,
    fps: null,
    catalog: {
      djenDjenEssais: [],
      sites: [],
      loadedFromEngine: false,
    },
    ingest: {
      status: "idle",
      filename: null,
      unit: "cm",
      parsed: null,
      error: null,
      maskedAll: false,
    },
    calibration: {
      status: "idle",
      mansardFunke: null,
      result: null,
      error: null,
    },
    separateV2: {
      status: "idle",
      result: null,
      error: null,
    },
    studyEval: {
      status: "idle",
      result: null,
      error: null,
    },
    exportState: {
      status: "idle",
      result: null,
      blocked: null,
      error: null,
    },
    studyStale: false,
    spectrum: null,
    probeCheck: null,
    froude: null,
    engineOnline: false,
    polarity: "dark",
    localGuardrails: guardrails
      ? computeLocalScaleGuardrails(defaults.basin, guardrails.wave, guardrails.structure)
      : null,
    probeSpacing: { hasOverlap: false, hasSingularityRisk: false, messages: [] },
    validation: { valid: true, errors: {}, globalErrors: [] },
    draftErrors: {},
    workbenchStep: "structure",
    metocean: { status: "idle", result: null, error: null },
    bathymetryPoints: [
      { x_m: 0, z_fond_zh_m: -45 },
      { x_m: 1700, z_fond_zh_m: -13 },
    ],
    azimutHouleDeg: 340,
    azimutNormaleOuvrageDeg: 0,
    bathymetryEval: { status: "idle", result: null, error: null },
    multilayerSpec: {
      nom: "Djen Djen",
      cote_fond_pied_zh_m: -13,
      niveau_eau_zh_m: 0.87,
      rho_eau_mer_kg_m3: 1025,
      cot_alpha_ext: 1.5,
      nb_couches_carapace: 2,
      berme_largeur_b_m: 0,
      berme_profondeur_hb_m: 0,
      carapace: {
        kind: "bloc_beton",
        bloc: "antifer",
        zone: "tronc_non_deferlant",
        rho_beton_kg_m3: 2400,
        dn_m: 2.38,
        nod_admissible: 0.5,
        revetement_eurotop: "antifer",
      },
      sous_couche_dn50_m: 1.05,
      sous_couche_rho_kg_m3: 2650,
      sous_couche_nb_couches: 2,
      noyau_dn50_m: 0.35,
      noyau_rho_kg_m3: 2600,
      noyau_porosite_nv: 0.35,
      butee_largeur_bt_m: 6,
      butee_epaisseur_m: 3,
      butee_dn50_m: 1.25,
      butee_rho_kg_m3: 2650,
      butee_nod_admissible: 0.5,
      revanche_carapace_ac_m: 6,
      revanche_mur_rc_m: 7,
      largeur_crete_gc_m: 6,
      largeur_mur_m: 8,
      rho_beton_mur_kg_m3: 2400,
      cot_alpha_int: 2,
      dn50_int_m: 0.95,
      rho_roche_int_kg_m3: 2650,
    },
    multilayerEval: { status: "idle", result: null, error: null },
    nlswEval: { status: "idle", result: null, error: null },
    nlswFrameIndex: 0,
    nlswPlaying: false,
    labMeasurements: { qMesureLsM: null, nodMesure: null, note: "" },
    autoSyncPhysics: true,
    telemetryDockOpen: true,
    portTwinConfig: DEFAULT_PORT_TWIN_CONFIG_1_1,
    portTwinEval: evaluatePortTwinLocal1_1(DEFAULT_PORT_TWIN_CONFIG_1_1),
    portSelectedEntity: "quai_nord",
    portHoveredEntity: null,
    portCurvesOpen: false,
    sbgPortPose: null,
    sbgPortConnected: false,
    sbgPortSessions: [],
    sbgActiveSessionId: null,
    sbgReplayActive: false,
    sbgRollHistoryDeg: [],
    projectLauncherOpen: false,
    spatialProject: buildPresetSpatialProject("port_maritime"),
    spatialSolver: {
      status: "ready",
      result: buildFastPreviewDomain2D(buildPresetSpatialProject("port_maritime")),
      error: null,
    },
    spatialSelectedTarget: { kind: "ouvrage", id: "quai-nord-p1" },
    spatialHoveredTarget: null,
    dragReadout: null,
    ...overrides,
  };
}

describe("M4 VerdictCapsule, CommandBar & R-04 / CLASH logic", () => {
  it("formats cold, stale, engine error, and evaluated VerdictCapsule summaries without fabricating 0 or TIENT", () => {
    const cold = buildVerdictCapsuleSummary(makeSpatialStateFixture({ localGuardrails: null }));
    expect(cold.badgeLabel).toMatch(/attente.*\[NV\]/i);
    expect(cold.reBlocLabel).toBe("--");
    expect(cold.primaryLabel).toBe("--");

    const errSummary = buildVerdictCapsuleSummary(
      makeSpatialStateFixture({
        studyEval: {
          status: "error",
          result: null,
          error: "Erreur moteur lem-engine (HTTP 500) : injected_engine_failure",
        },
      }),
    );
    expect(errSummary.badgeLabel).toMatch(/Erreur moteur/i);
    expect(errSummary.badgeLabel).not.toMatch(/\bTIENT\b/);
    expect(errSummary.statusNote).toMatch(/500|erreur/i);

    const mockClash: ClashAnaloguesResponse = {
      corpus_rows: 8864,
      wf_pool_rows: 8195,
      k: 10,
      kernel: "gaussien",
      pool: "wf_fiable_seulement",
      envelope: "in_domain",
      est_presentable: true,
      q_median_m3_s_m: 0.0031,
      quantiles_q_m3_s_m: [0.001, 0.002, 0.0031, 0.004, 0.006],
      quantiles_log10_q_star: [-3, -2.8, -2.5, -2.2, -2],
      d_min: 1.2,
      d_mean: 1.96,
      bandwidth: 0.4,
      analogues: [],
      provenance: { niveau: "[F]", source: "data/clash/clash_analogues_v2.json", presentable: true },
      diagnostic: "in_domain",
    };

    const mockResult: StudyEvaluateResponse = {
      id: "djen-djen-a6",
      titre: "Djen Djen A-6",
      domaine: "TalusBlocsBeton",
      capacite_status: "calculable",
      modules: ["eurotop", "clash"],
      est_presentable: true,
      verdict: "NE TIENT PAS",
      plage: { min: 2.78, max: 3.39, niveau_confiance: 0.9 },
      biais: ["Batteur directionnel", "Parois Kr"],
      manques: [],
      entrees_non_verifiees: [],
      provenances: [{ niveau: "[L]", source: "EurOtop 2018", presentable: true }],
      surverse: {
        valeur: 3.08,
        unite: "l/s/m",
        plage_min: 2.78,
        plage_max: 3.39,
        niveau_confiance: 0.9,
        verdict: "NE TIENT PAS",
        presentable: true,
        provenance: { niveau: "[L]", source: "EurOtop 2018", presentable: true },
        biais: [],
        manques: [],
      },
      clash: mockClash,
    };

    const evaluated = buildVerdictCapsuleSummary(
      makeSpatialStateFixture({
        studyEval: { status: "ready", result: mockResult, error: null },
      }),
    );
    expect(evaluated.badgeLabel).toBe("NE TIENT PAS");
    expect(evaluated.provenanceTag).toBe("[L]");
    expect(evaluated.primaryLabel).toContain("3.08");
    expect(evaluated.clashLabel).toContain("d_mean=1.96");

    const stale = buildVerdictCapsuleSummary(
      makeSpatialStateFixture({
        studyEval: { status: "ready", result: mockResult, error: null },
        studyStale: true,
      }),
    );
    expect(stale.badgeLabel).toMatch(/réévaluer|modifié/i);
  });

  it("filters and executes Ctrl+K CommandBar items (Larhat, polarity, obliquity, unknown query)", () => {
    const state = makeSpatialStateFixture();
    const setCasePreset = vi.fn();
    const selectZone = vi.fn();
    const updateSeaState = vi.fn();
    const toggleCut2d = vi.fn();
    const evaluateStudy = vi.fn(async () => {});
    const setVvuqSheetOpen = vi.fn();
    const togglePolarity = vi.fn();
    const openEkinoxWindow = vi.fn();

    const commands = buildSpatialCommandItems(state, {
      setCasePreset,
      selectZone,
      updateSeaState,
      toggleCut2d,
      evaluateStudy,
      setVvuqSheetOpen,
      togglePolarity,
      openEkinoxWindow,
    });

    const larhatMatches = filterSpatialCommands(commands, "Larhat");
    expect(larhatMatches.length).toBeGreaterThan(0);
    larhatMatches[0].run();
    expect(setCasePreset).toHaveBeenCalledWith("larhat");

    const beniMatches = filterSpatialCommands(commands, "Beni Haoua");
    expect(beniMatches.length).toBe(1);
    beniMatches[0].run();
    expect(setCasePreset).toHaveBeenCalledWith("benihaoua");

    const emptyMatches = filterSpatialCommands(commands, "__nonexistent_cmd_xyz__");
    expect(emptyMatches).toEqual([]);

    const flipMatches = filterSpatialCommands(commands, "inverser");
    expect(flipMatches.length).toBe(1);
    flipMatches[0].run();
    expect(updateSeaState).toHaveBeenCalledWith({ betaDeg: -20 });
  });

  it("enforces R-04 badge states, CLASH envelope labels, and finite validation/SVG guards", () => {
    expect(formatClashEnvelopeLabel("in_domain")).toBe("DANS_DOMAINE");
    expect(formatClashEnvelopeLabel("out_of_domain")).toMatch(/hors_domaine|Hors domaine|\[NV\]/i);

    const coldBadge = resolveR04BadgeInfo(makeSpatialStateFixture());
    expect(coldBadge.blocked).toBe(true);
    expect(coldBadge.label).toMatch(/R-04|Bloqué|NV/i);

    const blockedBadge = resolveR04BadgeInfo(
      makeSpatialStateFixture({
        exportState: {
          status: "blocked",
          result: null,
          blocked: {
            error: "r04_blocked",
            message: "Verrou R-04 actif",
            bloque_par_r04: true,
            est_presentable: false,
            entrees_non_verifiees: ["tm_minus_1_0_s"],
            manques: [],
          },
          error: "Verrou R-04 actif",
        },
      }),
    );
    expect(blockedBadge.blocked).toBe(true);

    // Infinite / NaN guards in validateStudyClient & computeParametricCutGeometry
    const base = buildCasePresetDefaults("djendjen-A6");
    const infCheck = validateStudyClient(
      {
        ...base.study,
        seaState: { ...base.study.seaState, hm0ProtoM: Number.POSITIVE_INFINITY, tpProtoS: Number.NaN },
      },
      { ...base.basin, widthM: 0 },
      base.probes,
    );
    expect(infCheck.valid).toBe(false);
    expect(infCheck.errors.hm0ProtoM).toBeDefined();
    expect(infCheck.errors.tpProtoS).toBeDefined();
    expect(infCheck.errors.basinWidthM).toBeDefined();

    const weirCut = computeParametricCutGeometry(
      {
        ...base.study,
        structure: {
          ...buildDefaultStructureV2("barrage_deversoir"),
          charge_h0_m: Number.NaN,
        } as typeof base.study.structure,
      },
      { ...base.basin, scaleDenominator: Number.NaN },
      {
        mode: "off",
        longitudinalEnabled: false,
        longitudinalZ: 0,
        longitudinalSide: -1,
        transverseEnabled: false,
        transverseX: 0,
        transverseSide: -1,
      },
    );
    expect(weirCut.rcLabel).not.toContain("NaN");
    expect(weirCut.scale).toBe(60);

    // Verify LemEngineError message preservation
    const err = new LemEngineError("injected_engine_failure", 500, "/api/study/evaluate");
    expect(err.status).toBe(500);
  });

  it("sets kDiffraction=1.0 on verified offshore presets, keeps Arzew null, guards niveauZhM NaN/±Infinity, and blocks stale froude Re_bloc leak", () => {
    const djen = buildCasePresetDefaults("djendjen-A6");
    expect(djen.study.seaState.kDiffraction).toBe(1.0);
    expect(djen.study.seaState.cotPenteFond).toBe(50.0);

    for (const siteId of ["bouismail", "larhat", "alger", "benihaoua"] as const) {
      const site = buildCasePresetDefaults(siteId);
      expect(site.study.seaState.estAuLarge, siteId).toBe(true);
      expect(site.study.seaState.cotPenteFond, siteId).toBe(45.0);
      expect(site.study.seaState.kDiffraction, siteId).toBe(1.0);
    }

    const arzew = buildCasePresetDefaults("arzew");
    expect(arzew.study.seaState.estAuLarge).toBe(false);
    expect(arzew.study.seaState.cotPenteFond).toBeNull();
    expect(arzew.study.seaState.kDiffraction).toBeNull();

    // niveauZhM non-finite guards
    for (const badZh of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const check = validateStudyClient(
        {
          ...djen.study,
          seaState: { ...djen.study.seaState, niveauZhM: badZh },
        },
        djen.basin,
        djen.probes,
      );
      expect(check.valid, String(badZh)).toBe(false);
      expect(check.errors.niveauZhM, String(badZh)).toBeDefined();
    }

    // Stale froude must not leak Re_bloc when localGuardrails === null or studyStale === true
    const staleFroude = {
      bilan: {
        lambda: 1 / 60,
        lambda_t: Math.sqrt(1 / 60),
        facteur_debit: Math.pow(1 / 60, 1.5),
        facteur_masse: Math.pow(1 / 60, 3),
        hm0_modele_m: 0.16,
        tp_modele_s: 1.83,
        rapport_h_sur_d: 0.16,
        nb_blocs_largeur: 780,
        reynolds_bloc: 41000,
        flags: { re_bloc_low: false, bd_low: false, wave_breaking: false, surface_tension: false },
        alertes: [],
      },
      flags: { re_bloc_low: false, bd_low: false, wave_breaking: false, surface_tension: false },
      eurotop: { status: "incomplete" as const, manques: [] },
      van_der_meer: { status: "incomplete" as const, manques: [] },
      traceability: [{ niveau: "[C]" as const, source: "Froude", presentable: true }],
    };

    const caissonOrCleared = buildVerdictCapsuleSummary(
      makeSpatialStateFixture({
        localGuardrails: null,
        studyStale: true,
        froude: staleFroude,
      }),
    );
    expect(caissonOrCleared.reBlocLabel).toBe("--");

    const staleWithNullGuardrailsNoStaleFlag = buildVerdictCapsuleSummary(
      makeSpatialStateFixture({
        localGuardrails: null,
        studyStale: false,
        froude: staleFroude,
      }),
    );
    expect(staleWithNullGuardrailsNoStaleFlag.reBlocLabel).toBe("--");

    const staleWithLiveGuardrails = buildVerdictCapsuleSummary(
      makeSpatialStateFixture({
        studyStale: true,
        froude: staleFroude,
      }),
    );
    expect(staleWithLiveGuardrails.reBlocLabel).not.toBe("41\u202f000");
    expect(staleWithLiveGuardrails.reBlocLabel).not.toBe("41 000");
  });
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("M5 Tier 2 evaluation epoch cancellation & base64 encoding", () => {
  it("encodes empty, full-byte-range, and multi-chunk Uint8Array payloads cleanly via uint8ToBase64", () => {
    expect(uint8ToBase64(new Uint8Array(0))).toBe("");

    const allBytes = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      allBytes[i] = i;
    }
    const b64All = uint8ToBase64(allBytes);
    expect(Buffer.from(b64All, "base64")).toEqual(Buffer.from(allBytes));

    // Span multiple 0x8000 (32768-byte) chunks to verify chunked join without concatenation drift
    const large = new Uint8Array(100_000);
    for (let i = 0; i < large.length; i++) {
      large[i] = (i * 31) & 0xff;
    }
    const b64Large = uint8ToBase64(large);
    expect(Buffer.from(b64Large, "base64")).toEqual(Buffer.from(large));
  });

  it("discards in-flight evaluateStudy results and keeps studyStale=true when setCasePreset or mutators run mid-flight", async () => {
    const evalDeferred = createDeferred<StudyEvaluateResponse>();
    const waveSpectrum = vi.fn(async () => ({}));
    const checkBasinProbes = vi.fn(async () => ({}));
    const evaluateFroude = vi.fn(async () => ({}));
    const exportPayloads: Array<{ id: string; clash_query: unknown }> = [];

    const mockClient = {
      catalog: vi.fn(async () => null),
      fetchCopernicusV2: vi.fn(async () => null),
      evaluateStudyV2: vi.fn(() => evalDeferred.promise),
      waveSpectrum,
      checkBasinProbes,
      evaluateFroude,
      exportStudyV2: vi.fn(async (req: { evaluation: { id: string; clash_query: unknown } }) => {
        exportPayloads.push({ id: req.evaluation.id, clash_query: req.evaluation.clash_query });
        return {
          nom_fichier: "out.json",
          format: "json" as const,
          contenu_texte: "{}",
          est_brouillon_nv: false,
          verdict: "TIENT" as const,
          est_presentable: true,
        };
      }),
    } as unknown as LemEngineClient;

    let capturedActions: SpatialStudioActions | undefined;
    function CaptureProbe() {
      const { actions } = useSpatialStudio();
      capturedActions = actions;
      return null;
    }

    renderToStaticMarkup(
      createElement(SpatialStudioProvider, {
        client: mockClient,
        initialSceneViewMode: "flume",
        bridge: { onWriteExportFile: async () => ({ saved: true, path: null }) },
        children: createElement(CaptureProbe),
      }),
    );
    expect(capturedActions).toBeDefined();

    // 1. Start evaluateStudy on Djen Djen A-6 (in-flight), then switch case to "free" before Step 1 settles
    const pendingEval = capturedActions!.evaluateStudy();
    capturedActions!.setCasePreset("free");

    evalDeferred.resolve({
      id: "djen-djen-a6-v2",
      titre: "Djen Djen A-6",
      domaine: "TalusBlocsBeton",
      capacite_status: "calculable",
      modules: ["propagation"],
      est_presentable: true,
      verdict: "NE TIENT PAS",
      biais: [],
      manques: [],
      entrees_non_verifiees: [],
      provenances: [{ niveau: "[L]", source: "EurOtop", presentable: true }],
      propagation: {
        l_0_m: 314.5,
        l_toe_m: 162.4,
        beta_toe_deg: 13.3,
        k_r: 0.96,
        k_s_lin_large: 1.0,
        k_s_lin_toe: 0.98,
        k_s_shuto: 1.02,
        h_0_m: 9.8,
        h_0_prime_m: 9.4,
        h_1_3_toe_m: 8.75,
        h_max_toe_m: 14.1,
        h_b_goda_2010_m: 14.55,
        t_m_minus_1_0_s: 12.9,
        q_b: 0.011,
      },
    });
    await pendingEval;

    // Stale evaluation must have aborted before launching sideTasks and must NOT clear studyStale
    expect(waveSpectrum).not.toHaveBeenCalled();
    expect(checkBasinProbes).not.toHaveBeenCalled();
    expect(evaluateFroude).not.toHaveBeenCalled();

    expect(await capturedActions!.exportStudy("json", false)).toBeNull();
    expect(await capturedActions!.exportStudy("json", true)).toBeNull();
    expect(exportPayloads).toHaveLength(0);

    // 2. Switching to "larhat" (tpProtoS = null) mid-flight also discards stale evaluation & prevents export
    const evalDeferred2 = createDeferred<StudyEvaluateResponse>();
    (mockClient.evaluateStudyV2 as ReturnType<typeof vi.fn>).mockImplementationOnce(() => evalDeferred2.promise);
    capturedActions!.setCasePreset("djendjen-A6");
    const pendingEval2 = capturedActions!.evaluateStudy();
    capturedActions!.setCasePreset("larhat");
    evalDeferred2.resolve({
      id: "djen-djen-a6-v2",
      titre: "Djen Djen A-6",
      domaine: "TalusBlocsBeton",
      capacite_status: "calculable",
      modules: ["propagation"],
      est_presentable: true,
      verdict: "NE TIENT PAS",
      biais: [],
      manques: [],
      entrees_non_verifiees: [],
      provenances: [{ niveau: "[L]", source: "EurOtop", presentable: true }],
    });
    await pendingEval2;
    expect(waveSpectrum).not.toHaveBeenCalled();
    const larhatExport = await capturedActions!.exportStudy("json", false);
    expect(larhatExport).toBeNull();
    expect(exportPayloads).toHaveLength(0);
  });

  it("ignores sideTasks completion and keeps studyStale=true when mutators fire after runTwoStepStudyEvaluation", async () => {
    const spectrumDeferred = createDeferred<Record<string, unknown>>();
    const exportPayloads: Array<{ clash_query: unknown }> = [];
    const mockPropagation = {
      l_0_m: 314.5,
      l_toe_m: 162.4,
      beta_toe_deg: 13.3,
      k_r: 0.96,
      k_s_lin_large: 1.0,
      k_s_lin_toe: 0.98,
      k_s_shuto: 1.02,
      h_0_m: 9.8,
      h_0_prime_m: 9.4,
      h_1_3_toe_m: 8.75,
      h_max_toe_m: 14.1,
      h_b_goda_2010_m: 14.55,
      t_m_minus_1_0_s: 12.9,
      q_b: 0.011,
    };

    const mockClient = {
      catalog: vi.fn(async () => null),
      fetchCopernicusV2: vi.fn(async () => null),
      evaluateStudyV2: vi.fn(async () => ({
        id: "djen-djen-a6-v2",
        titre: "Djen Djen A-6",
        domaine: "TalusBlocsBeton",
        capacite_status: "calculable",
        modules: ["propagation"],
        est_presentable: true,
        verdict: "NE TIENT PAS",
        biais: [],
        manques: [],
        entrees_non_verifiees: [],
        provenances: [{ niveau: "[L]", source: "EurOtop", presentable: true }],
        propagation: mockPropagation,
      })),
      waveSpectrum: vi.fn(() => spectrumDeferred.promise),
      checkBasinProbes: vi.fn(async () => ({})),
      evaluateFroude: vi.fn(async () => ({})),
      exportStudyV2: vi.fn(async (req: { evaluation: { clash_query: unknown } }) => {
        exportPayloads.push({ clash_query: req.evaluation.clash_query });
        return {
          nom_fichier: "out.json",
          format: "json" as const,
          contenu_texte: "{}",
          est_brouillon_nv: false,
          verdict: "NE TIENT PAS" as const,
          est_presentable: true,
        };
      }),
    } as unknown as LemEngineClient;

    let capturedActions: SpatialStudioActions | undefined;
    function CaptureProbe() {
      const { actions } = useSpatialStudio();
      capturedActions = actions;
      return null;
    }

    renderToStaticMarkup(
      createElement(SpatialStudioProvider, {
        client: mockClient,
        initialSceneViewMode: "flume",
        bridge: { onWriteExportFile: async () => ({ saved: true, path: null }) },
        children: createElement(CaptureProbe),
      }),
    );
    expect(capturedActions).toBeDefined();

    // Start evaluation and flush microtasks so 2-step study/evaluate finishes and waveSpectrum is pending
    const pendingEval = capturedActions!.evaluateStudy();
    for (let i = 0; i < 6; i++) {
      await Promise.resolve();
    }

    // Mutate probe & sea state while sideTasks are in flight
    capturedActions!.updateProbe("S1", { xBasinM: 9.25 });
    capturedActions!.updateSeaState({ hm0ProtoM: 7.4 });

    spectrumDeferred.resolve({});
    await pendingEval;

    // A stale evaluation cannot be used, even for a draft.
    expect(await capturedActions!.exportStudy("json", false)).toBeNull();
    expect(await capturedActions!.exportStudy("json", true)).toBeNull();
    expect(exportPayloads).toHaveLength(0);
  });
});

describe("Digital Twin Confrontation & 1-Click Reinforcement Proof", () => {
  it("provides authentic LEM Hydra Oct 2026 basin references without fabricating unmeasured q", () => {
    const a6 = getLemExperimentalRef("djendjen-A6");
    expect(a6).not.toBeNull();
    expect(a6!.provenance).toBe("[F]");
    expect(a6!.blocsBcrDeplaces).toBe(19);
    expect(a6!.nodCumule).toBeCloseTo(0.6, 3);
    expect(a6!.qMesureLsM).toBeNull();

    const a5 = getLemExperimentalRef("djendjen-A5");
    expect(a5!.hsPiedMesureM).toBeNull();
    expect(getLemExperimentalRef("arzew")).toBeNull();
    expect(getLemExperimentalRef("free")).toBeNull();
  });

  it("computes CIRIA/EurOtop reinforcement that transitions failing Djen Djen A-6 and Caisson to TIENT", () => {
    const fixture = makeSpatialStateFixture();
    const failDiag = computeFlumeDiagnostics({
      structure: fixture.study.structure,
      multilayerSpec: fixture.multilayerSpec,
      hm0M: fixture.study.seaState.hm0ProtoM,
      tpS: fixture.study.seaState.tpProtoS,
      betaDeg: fixture.study.seaState.betaDeg,
      gamma: fixture.study.seaState.gamma,
      depthPiedM: fixture.study.seaState.hPiedProtoM,
      niveauZhM: fixture.study.seaState.niveauZhM,
      qAdmissibleLsM: fixture.study.qAdmissibleLsM,
      sfCaissonMin: fixture.study.sfCaissonMin,
      diagnosticMode: "heatmap",
      studyEval: null,
      multilayerEval: null,
      nlswEval: null,
    });
    expect(failDiag.verdict).toBe("NE TIENT PAS");

    const reinforced = computeReinforcementDesign(fixture.study.structure, fixture.multilayerSpec, failDiag);
    expect(reinforced.nextMultilayer.butee_largeur_bt_m / reinforced.nextMultilayer.butee_dn50_m).toBeGreaterThanOrEqual(3.0);

    const afterDiag = computeFlumeDiagnostics({
      structure: reinforced.nextStructure,
      multilayerSpec: reinforced.nextMultilayer,
      hm0M: fixture.study.seaState.hm0ProtoM,
      tpS: fixture.study.seaState.tpProtoS,
      betaDeg: fixture.study.seaState.betaDeg,
      gamma: fixture.study.seaState.gamma,
      depthPiedM: fixture.study.seaState.hPiedProtoM,
      niveauZhM: fixture.study.seaState.niveauZhM,
      qAdmissibleLsM: fixture.study.qAdmissibleLsM,
      sfCaissonMin: fixture.study.sfCaissonMin,
      diagnosticMode: "heatmap",
      studyEval: null,
      multilayerEval: null,
      nlswEval: null,
    });
    expect(afterDiag.verdict).toBe("TIENT");
    expect(afterDiag.utilization).toBeLessThan(0.78);
  });

  it("resolves distinct LEM Hydra sea states across all djendjen-A0..A8 presets without falling back to A-6", () => {
    const a0 = buildCasePresetDefaults("djendjen-A0");
    const a5 = buildCasePresetDefaults("djendjen-A5");
    const a6 = buildCasePresetDefaults("djendjen-A6");
    const a7 = buildCasePresetDefaults("djendjen-A7");
    const a8 = buildCasePresetDefaults("djendjen-A8");

    expect(a0.djenDjenEssai?.code).toBe("A-0");
    expect(a0.study.seaState.hm0ProtoM).toBeCloseTo(6.0, 3);
    expect(a0.study.seaState.tpProtoS).toBeCloseTo(12.0, 3);
    expect(a0.study.seaState.niveauZhM).toBeCloseTo(0.23, 3);

    expect(a5.djenDjenEssai?.code).toBe("A-5");
    expect(a5.study.seaState.hm0ProtoM).toBeCloseTo(9.0, 3);

    expect(a6.djenDjenEssai?.code).toBe("A-6");
    expect(a6.study.seaState.hm0ProtoM).toBeCloseTo(9.6, 3);
    expect(a6.study.seaState.tpProtoS).toBeCloseTo(14.2, 3);

    expect(a7.djenDjenEssai?.code).toBe("A-7");
    expect(a7.study.seaState.hm0ProtoM).toBeCloseTo(10.5, 3);
    expect(a7.study.seaState.tpProtoS).toBeCloseTo(15.3, 3);

    expect(a8.djenDjenEssai?.code).toBe("A-8");
    expect(a8.study.seaState.niveauZhM).toBeCloseTo(-0.51, 3);
  });

  it("enforces EurOtop overtopping on caisson_composite and reinforces caisson, pipeline, pile, and sediment bed to TIENT", () => {
    const fixture = makeSpatialStateFixture();

    // 1. Caisson composite failing both sliding/overturning AND crest overtopping
    const caissonStruct = buildDefaultStructureV2("caisson_composite");
    const caissonFail = computeFlumeDiagnostics({
      structure: caissonStruct,
      multilayerSpec: fixture.multilayerSpec,
      hm0M: 7.8,
      tpS: 12.2,
      betaDeg: 0,
      gamma: 3.3,
      depthPiedM: 18.0,
      niveauZhM: 0.45,
      qAdmissibleLsM: 5.0,
      sfCaissonMin: 1.2,
      diagnosticMode: "heatmap",
      studyEval: null,
      multilayerEval: null,
      nlswEval: null,
    });
    expect(caissonFail.verdict).toBe("NE TIENT PAS");
    expect(caissonFail.overtoppingUtilization).toBeGreaterThan(1.0);
    expect(caissonFail.failureReasons.some((r) => r.includes("Surverse Crête"))).toBe(true);

    const caissonReinf = computeReinforcementDesign(caissonStruct, fixture.multilayerSpec, caissonFail);
    const caissonAfter = computeFlumeDiagnostics({
      structure: caissonReinf.nextStructure,
      multilayerSpec: caissonReinf.nextMultilayer,
      hm0M: 7.8,
      tpS: 12.2,
      betaDeg: 0,
      gamma: 3.3,
      depthPiedM: 18.0,
      niveauZhM: 0.45,
      qAdmissibleLsM: 5.0,
      sfCaissonMin: 1.2,
      diagnosticMode: "heatmap",
      studyEval: null,
      multilayerEval: null,
      nlswEval: null,
    });
    expect(caissonAfter.verdict).toBe("TIENT");
    expect(caissonAfter.qLsM).toBeLessThanOrEqual(5.0);
    expect(caissonAfter.sfSliding).toBeGreaterThanOrEqual(1.2);
    expect(caissonAfter.sfOverturning).toBeGreaterThanOrEqual(1.2);

    // 2. Submarine pipeline, monopile, and sediment bed reinforcement transitions
    for (const kind of ["conduite_sous_marine", "pieu", "sablette_fond"] as const) {
      const baseStruct = buildDefaultStructureV2(kind);
      const s0 =
        baseStruct.kind === "pieu"
          ? { ...baseStruct, diametre_m: 0.55 }
          : baseStruct.kind === "conduite_sous_marine"
            ? { ...baseStruct, diametre_m: 0.95, enfouissement_m: 0.0 }
            : baseStruct;
      const testDepthM = 10.5;
      const d0 = computeFlumeDiagnostics({
        structure: s0,
        multilayerSpec: fixture.multilayerSpec,
        hm0M: 9.6,
        tpS: 14.2,
        betaDeg: 0,
        gamma: 3.3,
        depthPiedM: testDepthM,
        niveauZhM: 0.45,
        qAdmissibleLsM: 5.0,
        sfCaissonMin: 1.2,
        diagnosticMode: "heatmap",
        studyEval: null,
        multilayerEval: null,
        nlswEval: null,
      });
      expect(d0.verdict).toBe("NE TIENT PAS");

      const reinf = computeReinforcementDesign(s0, fixture.multilayerSpec, d0);
      const dAfter = computeFlumeDiagnostics({
        structure: reinf.nextStructure,
        multilayerSpec: reinf.nextMultilayer,
        hm0M: 9.6,
        tpS: 14.2,
        betaDeg: 0,
        gamma: 3.3,
        depthPiedM: testDepthM,
        niveauZhM: 0.45,
        qAdmissibleLsM: 5.0,
        sfCaissonMin: 1.2,
        diagnosticMode: "heatmap",
        studyEval: null,
        multilayerEval: null,
        nlswEval: null,
      });
      expect(dAfter.verdict).toBe("TIENT");
      expect(dAfter.utilization).toBeLessThan(0.85);
    }
  });

  it("bounds live telemetry ring buffer to 76 samples and resets cleanly", () => {
    resetLiveTelemetryHistory();
    expect(getLiveTelemetrySnapshot().latest).toBeNull();
    for (let i = 0; i < 90; i += 1) {
      pushLiveTelemetrySample({
        simTimeS: i * 0.1,
        physicsSource: "NLSW_1D",
        nlswTimeS: i * 0.1,
        nlswProgress: (i % 20) / 20,
        wavemakerStrokeM: 0.4,
        runupInstM: 5.2,
        qInstLsM: 0.8,
        uToeMps: 0.5,
        catchTankFillPct: 12,
        probes: [{ id: "S1", label: "S1", role: "separation", xBasinM: 10, xProtoM: -18, etaProtoM: 1.1, etaModelCm: 1.8 }],
      });
    }
    const snap = getLiveTelemetrySnapshot();
    expect(snap.runupHistoryM).toHaveLength(76);
    expect(snap.probeHistoryById.S1).toHaveLength(76);
    resetLiveTelemetryHistory();
    expect(getLiveTelemetrySnapshot().runupHistoryM).toHaveLength(0);
  });

  it("couples 1:1 Open Sea -> Breakwater Diffraction -> Quay Partial Reflection -> 6-DOF Moored Ship & Hawsers", () => {
    // 1. Honest absence: missing Hm0 or Tp returns null (never fabricates 0)
    expect(
      evaluatePortTwinLocal1_1({ ...DEFAULT_PORT_TWIN_CONFIG_1_1, hm0LargeM: null }),
    ).toBeNull();
    expect(
      evaluatePortTwinLocal1_1({ ...DEFAULT_PORT_TWIN_CONFIG_1_1, tpS: null }),
    ).toBeNull();

    // 2. Calm water boundary (Hm0 = 0 m): finite zero agitation, TIENT
    const calm = evaluatePortTwinLocal1_1({ ...DEFAULT_PORT_TWIN_CONFIG_1_1, hm0LargeM: 0 });
    expect(calm).not.toBeNull();
    expect(calm!.quaiNord.hsDevantQuaiM).toBe(0);
    expect(calm!.digue.verdict).toBe("TIENT");

    // 3. Causal proof: replacing Solid Quay (Kr ~ 0.95) with Jarlan Perforated Quay (Kr ~ 0.35)
    //    reduces agitation, roll and hawser load. These are internal thresholds.
    const stormBase = { ...DEFAULT_PORT_TWIN_CONFIG_1_1, hm0LargeM: 9.2, tpS: 15.0 };
    const evalPlein = evaluatePortTwinLocal1_1({ ...stormBase, quaiNordArch: "poids_plein" })!;
    const evalJarlan = evaluatePortTwinLocal1_1({ ...stormBase, quaiNordArch: "jarlan_perfore" })!;
    const evalPieux = evaluatePortTwinLocal1_1({ ...stormBase, quaiNordArch: "pieux_talus" })!;

    expect(evalJarlan.quaiNord.krEffectif).toBeLessThan(evalPlein.quaiNord.krEffectif);
    expect(evalJarlan.facteurReverberationBassin).toBeLessThan(evalPlein.facteurReverberationBassin);
    expect(evalJarlan.quaiNord.hsDevantQuaiM).toBeLessThan(evalPlein.quaiNord.hsDevantQuaiM * 0.72);
    expect(evalJarlan.navire.roulisMaxDeg).toBeLessThan(evalPlein.navire.roulisMaxDeg * 0.55);
    expect(evalJarlan.navire.tensionMblPct).toBeLessThan(50.0);
    expect(evalPlein.navire.tensionMblPct).toBeGreaterThan(65.0);
    expect(evalJarlan.navire.verdictTenue).toBe("SOUS LES SEUILS");
    // T0 = 18.5 s, Tp = 15 s: the gain must use omega/omega0, not its reciprocal.
    expect(evalPlein.navire.roulisMaxDeg).toBeCloseTo(2.41909, 4);
    expect(evalPlein.navire.tensionMblPct).toBeCloseTo(66.76107, 4);
    expect(evalPlein.navire.verdictTenue).toBe("VIGILANCE");
    const sixLines = evaluatePortTwinLocal1_1({
      ...stormBase, quaiNordArch: "poids_plein", nbAussieres: 6,
    })!;
    expect(sixLines.navire.tensionMblPct).toBeGreaterThan(72);
    expect(sixLines.navire.verdictTenue).toBe("ALERTE RUPTURE");
    expect(evalPieux.quaiNord.hsDevantQuaiM).toBeLessThan(evalJarlan.quaiNord.hsDevantQuaiM);

    // 4. Causal proof: rotating/extending the Main Breakwater increases diffraction shadow shelter
    const exposedBw = evaluatePortTwinLocal1_1({
      ...stormBase,
      digueAngleDeg: -8,
      digueLongueurM: 440,
    })!;
    expect(stormBase.digueLongueurM).toBeGreaterThan(440);
    expect(evalJarlan.quaiNord.kdDiffraction).toBeLessThan(exposedBw.quaiNord.kdDiffraction);
    expect(evalJarlan.quaiNord.hsDevantQuaiM).toBeLessThan(exposedBw.quaiNord.hsDevantQuaiM);

    // 5. Causal proof: Accropode interlocking blocks (Kd=12) require smaller Dn than Voronoi quarry rock (Kd=3.8)
    const antiferBw = evaluatePortTwinLocal1_1({ ...stormBase, digueRcM: 12.0, digueDnM: 3.2, digueArmorKind: "antifer" })!;
    const rockBw = evaluatePortTwinLocal1_1({ ...stormBase, digueRcM: 12.0, digueDnM: 3.2, digueArmorKind: "roche_voronoi" })!;
    expect(antiferBw.digue.dnRequisM).toBeLessThan(rockBw.digue.dnRequisM);
    expect(antiferBw.digue.utilisationStabilite).toBeLessThan(rockBw.digue.utilisationStabilite);
  });
});
