import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import type {
  Domain2DBinaryResult,
  Flatbed20ProbesResponseDto,
  OlaFlowCaseExportResponseDto,
} from "@sbg-ops/types";
import { LemEngineClient } from "../lib/lemEngineClient";
import { solveDispersionWaveNumber } from "../ship3d/water/waveKinematics";
import {
  buildPresetSpatialProject,
  evaluateBathymetryNatural1_1,
} from "../spatial/domain2dCatalog";
import { SpatialStudio } from "../spatial/SpatialStudio";
import {
  SpatialStudioProvider,
  useSpatialStudioV4,
  type SpatialStudioV4OverlayState,
} from "../spatial/useSpatialStudioState";
import {
  bisectSlopeToeOffset,
  buildCoastalCorridorGeometry,
  buildFilletedPolylineXZ,
} from "./CoastalCorridorBuilder";
import { packCurvilinearCorridorArmor } from "./NaturalArmorPacker";
import { buildStitchedQuayAprons, resolveQuayFrame2D } from "./QuayApronStitcher";
import {
  SpatialDomainScene3D,
  computeArmorReynoldsScaleDiagnostic,
  computeQuayFenderCompressionRatio,
  detectSingularSpatialGaugePairs,
  resolveHawserMeg4ColorHex,
} from "./SpatialDomainScene3D";

describe("V4 3D Basin Closure — Curvilinear CAD, Quay Aprons, 36B Armor & LEM3 Protocol", () => {
  it("daylights sloped breakwater toes onto 1:1 bathymetry within < 2 cm and fillets sharp bends", () => {
    const cfg = buildPresetSpatialProject("port_maritime");
    const mainBw = cfg.ouvrages.find((o) => o.id === "digue-ouest-principale")!;
    expect(mainBw.sommetsXZ).toBeDefined();

    const filleted = buildFilletedPolylineXZ(
      [
        [-300, 200],
        [-240, -50],
        [120, -70],
      ],
      32,
    );
    expect(filleted.length).toBeGreaterThan(6);

    const toe = bisectSlopeToeOffset(cfg, -120, -60, 0, -1, 8.2, 7.0, 2.0);
    const zSlopeAtToe = 8.2 - (toe.offsetM - 7.0) / 2.0;
    const zbActual = evaluateBathymetryNatural1_1(cfg, -120, -60 - toe.offsetM);
    expect(Math.abs(zSlopeAtToe - zbActual)).toBeLessThan(0.02);

    const bundle = buildCoastalCorridorGeometry(cfg, mainBw);
    expect(bundle.stations.length).toBeGreaterThan(20);
    expect(bundle.endExposedTip).toBe(true);
    expect(bundle.coreAndFoundationGeometry.getAttribute("position").count).toBeGreaterThan(200);
    expect(bundle.crownWallGeometry).not.toBeNull();
  });

  it("stitches watertight landward terminal aprons, coping beams, bollards & fenders behind all quays", () => {
    const portCfg = buildPresetSpatialProject("port_maritime");
    const aprons = buildStitchedQuayAprons(portCfg);
    expect(aprons.length).toBe(2);
    for (const ap of aprons) {
      expect(ap.apronGeometry.getAttribute("position").count).toBeGreaterThan(40);
      expect(ap.bollardTransforms.length).toBeGreaterThanOrEqual(4);
      expect(ap.fenderTransforms.length).toBeGreaterThanOrEqual(6);
    }

    // Verify right-handed orthonormal frame (`det = +1`) & closed NE L-corner between Quai Nord and Quai Est
    const qNord = portCfg.ouvrages.find((o) => o.id === "quai-nord-p1")!;
    const qEst = portCfg.ouvrages.find((o) => o.id === "quai-est-p2")!;
    const fNord = resolveQuayFrame2D(portCfg, qNord);
    const fEst = resolveQuayFrame2D(portCfg, qEst);
    const detNord = fNord.tangentX * fNord.berthNz - fNord.tangentZ * fNord.berthNx;
    const detEst = fEst.tangentX * fEst.berthNz - fEst.tangentZ * fEst.berthNx;
    expect(detNord).toBeCloseTo(1.0, 5);
    expect(detEst).toBeCloseTo(1.0, 5);

    const nordBerthZ = qNord.czM + fNord.berthNz * fNord.halfB;
    const estBerthX = qEst.cxM + fEst.berthNx * fEst.halfB;
    expect(nordBerthZ).toBeCloseTo(213.0, 1);
    expect(estBerthX).toBeCloseTo(236.0, 1);
  });

  it("packs 36-byte quaternion armor buffers with unit norms and flags CLI > 20 row monolayer slopes", () => {
    const cfg = buildPresetSpatialProject("port_maritime");
    const mainBw = cfg.ouvrages[0];
    const corridor = buildCoastalCorridorGeometry(cfg, mainBw);

    const antiferPacked = packCurvilinearCorridorArmor({
      stations: corridor.stations,
      crestY: mainBw.coteCreteM,
      halfCrestM: mainBw.largeurM * 0.5,
      cotAlpha: mainBw.cotAlpha,
      dnM: mainBw.dn50M,
      armorKind: "antifer",
      startExposedTip: corridor.startExposedTip,
      endExposedTip: corridor.endExposedTip,
      swlM: cfg.niveauEauZhM,
      maxInstances: 600,
      seed: 42,
    });
    expect(antiferPacked.totalInstances).toBeGreaterThan(120);
    const b0 = antiferPacked.buckets[0];
    expect(b0.posScale.byteLength + b0.quat.byteLength + b0.meta.byteLength).toBe(b0.count * 36);
    for (let i = 0; i < Math.min(25, b0.count); i += 1) {
      const qNorm = Math.hypot(
        b0.quat[i * 4],
        b0.quat[i * 4 + 1],
        b0.quat[i * 4 + 2],
        b0.quat[i * 4 + 3],
      );
      expect(Math.abs(qNorm - 1.0)).toBeLessThan(1e-4);
    }

    const deepAccropode = packCurvilinearCorridorArmor({
      stations: corridor.stations,
      crestY: 12.0,
      halfCrestM: 7.0,
      cotAlpha: 1.5,
      dnM: 1.1,
      armorKind: "accropode",
      startExposedTip: false,
      endExposedTip: true,
      swlM: 0.0,
      maxInstances: 400,
    });
    expect(deepAccropode.maxUpslopeRows).toBeGreaterThan(20);
    expect(deepAccropode.cliRowLimitWarning).not.toBeNull();
  });

  it("decodes zero-copy LEM3 (0x334D454C) 6-grid real-time Celeris packets with gauges & 6-DOF pose", async () => {
    const nx = 4;
    const nz = 3;
    const nCells = nx * nz;
    const hdrObj = {
      nx,
      nz,
      x_min_m: -100,
      x_max_m: 100,
      z_min_m: -80,
      z_max_m: 80,
      dx_m: 66.6,
      dz_m: 80.0,
      temps_final_s: 14.5,
      bilans_ouvrages: [],
      bilan_navire: null,
      mesures_jauges: [{ id: 1, eta_zh_m: 1.25 }],
      pose_navire_6dof: [0.12, -0.08, 0.22, 1.4, 0.35, -0.2, 410, 290],
      provenance: { niveau: "[C]", source: "Celeris test", presentable: true },
    };
    let hdrStr = JSON.stringify(hdrObj);
    while (hdrStr.length % 4 !== 0) hdrStr += " ";
    const hdrBytes = new TextEncoder().encode(hdrStr);

    const totalBytes = 16 + hdrBytes.byteLength + nCells * 4 * 6;
    const rawBuf = new ArrayBuffer(totalBytes);
    const dv = new DataView(rawBuf);
    dv.setUint32(0, 0x334d454c, true); // LEM3
    dv.setUint32(4, hdrBytes.byteLength, true);
    dv.setUint32(8, nx, true);
    dv.setUint32(12, nz, true);
    new Uint8Array(rawBuf, 16, hdrBytes.byteLength).set(hdrBytes);

    const floats = new Float32Array(rawBuf, 16 + hdrBytes.byteLength, nCells * 6);
    floats[nCells * 3 + 0] = 3.0; // u_x = 3 m/s
    floats[nCells * 4 + 0] = 4.0; // u_z = 4 m/s -> |u| = 5 m/s
    floats[nCells * 5 + 0] = 0.75; // ecume_intensite = 0.75

    const client = new LemEngineClient({
      baseUrl: "http://127.0.0.1:48733",
      fetchFn: async () =>
        new Response(rawBuf, {
          status: 200,
          headers: { "Content-Type": "application/octet-stream" },
        }),
    });

    const decoded = await client.stepCelerisDomain2DBinary({
      sessionId: "test-s1",
      frame: 0,
      timeS: 1.2,
      substeps: 4,
    });

    expect(decoded.is_lem3_celeris).toBe(true);
    expect(decoded.header.mesures_jauges?.[0]?.eta_zh_m).toBeCloseTo(1.25, 4);
    expect(decoded.header.pose_navire_6dof?.[3]).toBeCloseTo(1.4, 4);
    expect(decoded.vitesse_m_s[0]).toBeCloseTo(5.0, 4);
    expect(decoded.ecume_intensite?.[0]).toBeCloseTo(0.75, 4);
  });

  it("T3 (Q21): updates 6-DOF hawser catenaries in-place, colors OCIMF MEG4 load bands, and compresses quay fenders", () => {
    expect(resolveHawserMeg4ColorHex(32)).toBe(0xfbbf24);
    expect(resolveHawserMeg4ColorHex(62)).toBe(0xf97316);
    expect(resolveHawserMeg4ColorHex(84)).toBe(0xef4444);
    expect(computeQuayFenderCompressionRatio(0.4, 0, 128000)).toBe(0);
    expect(computeQuayFenderCompressionRatio(-0.64, 0, 128000)).toBeCloseTo(0.4, 3);
    expect(computeQuayFenderCompressionRatio(0.0, 950, 128000)).toBeGreaterThan(0.18);

    const cfg = buildPresetSpatialProject("port_maritime");
    const scene3d = new SpatialDomainScene3D();

    const mkLem3WithPose = (
      tempsS: number,
      pose: [number, number, number, number, number, number, number, number],
      mblKn = 1000,
    ): Domain2DBinaryResult => {
      const nCells = 16;
      return {
        header: {
          nx: 4,
          nz: 4,
          x_min_m: -450,
          x_max_m: 450,
          z_min_m: -370,
          z_max_m: 370,
          dx_m: 300,
          dz_m: 246.6,
          temps_final_s: tempsS,
          bilans_ouvrages: [],
          bilan_navire: {
            quai_id: cfg.navire.quaiId,
            classe: cfg.navire.classe,
            profondeur_poste_m: 16.5,
            tirant_eau_m: 11.8,
            pied_pilote_ok: true,
            hs_poste_m: 0.42,
            hs_adm_pianc_m: 0.5,
            roulis_max_deg: 1.5,
            tangage_max_deg: 0.6,
            pilonnement_max_m: 0.25,
            cavalement_max_m: 0.4,
            embardee_max_m: 0.35,
            lacet_max_deg: 0.4,
            tension_max_kn: 420,
            tension_mbl_pct: 42,
            mbl_kn: mblKn,
            compression_defense_kn: 310,
            verdict: "TENUE CERTIFIÉE",
          },
          mesures_jauges: [],
          pose_navire_6dof: pose,
          provenance: { niveau: "[C]", source: "test", presentable: true },
        },
        zb_fond_m: new Float32Array(nCells).fill(-16.5),
        hs_champ_m: new Float32Array(nCells).fill(1.2),
        eta_inst_m: new Float32Array(nCells).fill(0),
        vitesse_m_s: new Float32Array(nCells).fill(0.2),
        deferlement_masque: new Float32Array(nCells).fill(0),
        u_x_m_s: new Float32Array(nCells).fill(0.2),
        u_z_m_s: new Float32Array(nCells).fill(0),
        ecume_intensite: new Float32Array(nCells).fill(0),
        is_lem3_celeris: true,
      };
    };

    // 1. Safe mooring load (< 50 % MBL = 320 / 1000 kN = 32 %), sway = +0.5 m away from quay (fenders uncompressed)
    scene3d.sync({
      project: cfg,
      solverResult: mkLem3WithPose(10.0, [0, 0.5, 0, 0, 0, 0, 320, 0], 1000),
      selectedTarget: { kind: "navire" },
      hoveredTarget: null,
      arrivalPerfMs: 1000,
    });
    expect(scene3d.getHawserLiveDiagnostics().colorHex).toBe(0xfbbf24);
    expect(scene3d.getBerthFenderCompressionRatio()).toBe(0);

    const hawserMesh = scene3d.group.getObjectByName("SPATIAL_HAWSER_1") as THREE.Mesh;
    expect(hawserMesh).toBeDefined();
    const restStartX = (hawserMesh.geometry.getAttribute("position") as THREE.BufferAttribute).getX(0);

    // 2. Snap-load (> 75 % MBL = 820 / 1000 kN = 82 %) + surge 2.4 m + sway -0.8 m compressing fenders!
    scene3d.sync({
      project: cfg,
      solverResult: mkLem3WithPose(11.0, [2.4, -0.8, 0.6, 3.5, 1.1, -0.8, 820, 960], 1000),
      selectedTarget: { kind: "navire" },
      hoveredTarget: null,
      arrivalPerfMs: 2000,
    });
    // Advance full elapsed 1.0 s interval so LEM3 pose reaches target frame
    scene3d.update(11.0, undefined, 800, 1.0);

    // Same Mesh instance updated in-place (zero reallocation), moved with 6-DOF hull, colored snap-load red!
    expect(scene3d.group.getObjectByName("SPATIAL_HAWSER_1")).toBe(hawserMesh);
    const movedStartX = (hawserMesh.geometry.getAttribute("position") as THREE.BufferAttribute).getX(0);
    expect(Math.abs(movedStartX - restStartX)).toBeGreaterThan(0.8);
    expect(scene3d.getHawserLiveDiagnostics().colorHex).toBe(0xef4444);
    expect(scene3d.getBerthFenderCompressionRatio()).toBeGreaterThan(0.45);

    const fenderCones = scene3d.group.getObjectByName(
      `QUAY_FENDER_CONES_${cfg.navire.quaiId}`,
    ) as THREE.InstancedMesh;
    expect(fenderCones).toBeDefined();
    const mat0 = new THREE.Matrix4();
    fenderCones.getMatrixAt(0, mat0);
    const pos0 = new THREE.Vector3();
    const quat0 = new THREE.Quaternion();
    const scale0 = new THREE.Vector3();
    mat0.decompose(pos0, quat0, scale0);
    expect(scale0.z).toBeLessThan(0.6);

    const vessel = scene3d.group.getObjectByName("SPATIAL_VESSEL_GROUP")!;
    for (const heaveM of [0.30, 0, -0.30]) {
      scene3d.sync({
        project: cfg,
        solverResult: null,
        selectedTarget: { kind: "navire" },
        hoveredTarget: null,
        sbgPose: { heaveM, rollDeg: null, pitchDeg: null, yawDeg: null, surgeM: null, swayM: null },
      });
      expect(vessel.children[0].position.y).toBeCloseTo(cfg.niveauEauZhM - heaveM, 6);
    }
    scene3d.sync({
      project: { ...cfg, navire: { ...cfg.navire, quaiId: cfg.ouvrages[0].id } },
      solverResult: null,
      selectedTarget: { kind: "navire" },
      hoveredTarget: null,
    });
    expect(vessel.visible).toBe(false);
    expect(scale0.x).toBeGreaterThan(1.05);

    scene3d.dispose();
  });

  it("T6-3D (Q06) & T10-3D (Q19): renders 20-probe flat-bed 3D energy ramp + target line and Seiche uVisualMode = 3", () => {
    const cfg = buildPresetSpatialProject("port_maritime");
    const scene3d = new SpatialDomainScene3D();

    const sondes = Array.from({ length: 20 }, (_, i) => ({
      id: i + 1,
      label: `G${String(i + 1).padStart(2, "0")}`,
      abscisse_x_m: i * 12.2,
      distance_en_lp: (i * 12.2) / 77.4,
      m0_m2: 0.1406,
      hm0_mesure_m: 1.5,
      energie_j_m2: 1414.0,
      ecart_hm0_pct: 0.1,
      ecart_energie_pct: 0.2,
    }));
    const mockBench: Flatbed20ProbesResponseDto = {
      profondeur_d0_m: 12.0,
      tp_s: 8.0,
      gamma_jonswap: 3.3,
      longueur_onde_pic_m: 77.4,
      dx_m: 1.6,
      dt_s: 0.03,
      nb_pas_temps: 4200,
      hm0_cible_m: 1.5,
      energie_cible_j_m2: 1411.2,
      hm0_moyen_m: 1.501,
      energie_moyenne_j_m2: 1414.0,
      dispersion_inter_sondes_hm0_pct: 0.42,
      derive_energie_g1_gn_pct: -0.35,
      coeff_reflexion_kr: 0.014,
      en_bonne_position: true,
      sondes,
      provenance: { niveau: "[V]", source: "Madsen-Sorensen AB3", presentable: true },
    };

    scene3d.sync({
      project: { ...cfg, niveauEauZhM: 0, profondeurLargeM: 12.0 },
      solverResult: null,
      selectedTarget: { kind: "ocean" },
      hoveredTarget: null,
      flatbedBenchmark: {
        active: true,
        depthD0M: 12.0,
        hm0M: 1.5,
        tpS: 8.0,
        result: mockBench,
      },
    });

    const bathyMesh = scene3d.group.getObjectByName("SPATIAL_BATHYMETRY_MESH") as THREE.Mesh;
    const bathyPos = bathyMesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    expect(bathyPos.getY(0)).toBeCloseTo(-12.0, 4);
    expect(bathyPos.getY(Math.floor(bathyPos.count / 2))).toBeCloseTo(-12.0, 4);

    const g01Col = scene3d.group.getObjectByName("BENCHMARK_ENERGY_COL_G01") as THREE.Mesh;
    const g20Col = scene3d.group.getObjectByName("BENCHMARK_ENERGY_COL_G20") as THREE.Mesh;
    const targetLine = scene3d.group.getObjectByName("BENCHMARK_ENERGY_TARGET_LINE") as THREE.Mesh;
    const collarG01 = scene3d.group.getObjectByName("BENCHMARK_COLLAR_G01") as THREE.Mesh;
    expect(g01Col).toBeDefined();
    expect(g20Col).toBeDefined();
    expect(targetLine).toBeDefined();
    expect(collarG01).toBeDefined();

    scene3d.update(0.0, undefined, 800, 0.0);
    const yT0 = collarG01.position.y;
    scene3d.update(2.0, undefined, 800, 2.0);
    expect(Math.abs(collarG01.position.y - yT0)).toBeGreaterThan(0.05);

    // Switch to Seiche / Ondes Longues visual layer (`uVisualMode = 3.0`) with 7th-plane `etaSeicheGrid`
    const nCells = 16;
    const seicheGrid = new Float32Array(nCells);
    seicheGrid[0] = -0.28;
    seicheGrid[15] = 0.42;
    scene3d.sync({
      project: cfg,
      solverResult: {
        header: {
          nx: 4,
          nz: 4,
          x_min_m: -450,
          x_max_m: 450,
          z_min_m: -370,
          z_max_m: 370,
          dx_m: 300,
          dz_m: 246.6,
          temps_final_s: 24.0,
          bilans_ouvrages: [],
          bilan_navire: null,
          provenance: { niveau: "[C]", source: "Celeris", presentable: true },
        },
        zb_fond_m: new Float32Array(nCells).fill(-16.0),
        hs_champ_m: new Float32Array(nCells).fill(2.4),
        eta_inst_m: new Float32Array(nCells).fill(0.1),
        vitesse_m_s: new Float32Array(nCells).fill(0.4),
        deferlement_masque: new Float32Array(nCells).fill(0),
        u_x_m_s: new Float32Array(nCells).fill(0.4),
        u_z_m_s: new Float32Array(nCells).fill(0),
        ecume_intensite: new Float32Array(nCells).fill(0),
        etaSeicheGrid: seicheGrid,
        is_lem3_celeris: true,
      },
      selectedTarget: { kind: "ocean" },
      hoveredTarget: null,
      visualLayerOverride: "seiche_ondes_longues",
      flatbedBenchmark: null,
    });

    expect(scene3d.getVisualModeUniform()).toBeCloseTo(3.0, 5);
    scene3d.dispose();
  });

  it("T4, T13 & T7-UI (Q12, Q22, Q23, olaFlow): interpolates LEM3 phase-locked frames, flags sin^2(kx*dx)<0.08 & Re_a<3e4, and exports olaFlow", async () => {
    const cfg = {
      ...buildPresetSpatialProject("port_maritime"),
      tpS: 10.0,
      dirHouleDeg: 0, // waves propagating along +Z
      niveauEauZhM: 0,
    };

    // 1. Q12: Solve exact wavelength at gauge location (x = -200, z = -180) and place G2 at half-wavelength dz = Lp / 2
    const zbRef = evaluateBathymetryNatural1_1(cfg, -200, -180);
    const dRef = Math.max(1.0, cfg.niveauEauZhM - zbRef);
    const kRef = solveDispersionWaveNumber((2 * Math.PI) / cfg.tpS, dRef)!;
    const lpRef = (2 * Math.PI) / kRef;

    const singularGauges = [
      { id: 1, label: "G1", xM: -200, zM: -180 },
      { id: 2, label: "G2", xM: -200, zM: -180 + lpRef * 0.5 }, // exact half-wavelength along +Z? note bathymetry varies slightly so test zM = -180 (dz = 0 -> sin^2 = 0 < 0.08)
    ];
    const coCrestGauges = [
      { id: 1, label: "G1", xM: -200, zM: -180 },
      { id: 2, label: "G2", xM: -160, zM: -180 }, // transverse line -> dx_long = 0 -> sin^2(0) = 0 < 0.08!
    ];
    const diagSing = detectSingularSpatialGaugePairs(cfg, coCrestGauges);
    expect(diagSing.pairs.length).toBe(1);
    expect(diagSing.pairs[0].sin2Phase).toBeLessThan(0.08);
    expect(diagSing.singularGaugeIds.has(1)).toBe(true);

    // Flat constant-depth exact half-wavelength check (`dx_long = Lp / 2` -> `sin^2(pi) = 0 < 0.08`, vs `Lp / 4` -> `sin^2(pi/2) = 1.0`)
    const halfWaveFlat = detectSingularSpatialGaugePairs(cfg, singularGauges, dRef);
    expect(halfWaveFlat.pairs.length).toBe(1);
    expect(halfWaveFlat.pairs[0].sin2Phase).toBeLessThan(1e-6);

    const quarterWaveFlat = detectSingularSpatialGaugePairs(
      cfg,
      [
        { id: 1, label: "G1", xM: -200, zM: -180 },
        { id: 2, label: "G2", xM: -200, zM: -180 + lpRef * 0.25 },
      ],
      dRef,
    );
    expect(quarterWaveFlat.pairs.length).toBe(0);

    // 2. Q22: Armor Reynolds scale diagnostic (`Re_a < 3e4` at 1:80 reduced scale, null-safe on missing inputs)
    const reaLow = computeArmorReynoldsScaleDiagnostic({
      scaleDenominator: 80,
      hm0ProtoM: 3.2,
      dn50ProtoM: 1.6,
    });
    expect(reaLow.applicable).toBe(true);
    expect(reaLow.reynoldsArmor).not.toBeNull();
    expect(reaLow.reynoldsArmor!).toBeLessThan(3.0e4);
    expect(reaLow.lowScaleWarning).toBe(true);

    const reaMissing = computeArmorReynoldsScaleDiagnostic({
      scaleDenominator: 60,
      hm0ProtoM: null,
      dn50ProtoM: 2.0,
    });
    expect(reaMissing.reynoldsArmor).toBeNull();
    expect(reaMissing.lowScaleWarning).toBe(false);

    // 3. Q23: Phase-locked LEM3 interpolation between two frames at measured dtSec = 0.25 s (alpha = 0.5)
    const scene3d = new SpatialDomainScene3D();
    const mkFrame = (tS: number, gaugeEta: number, surgeM: number): Domain2DBinaryResult => {
      const nCells = 16;
      return {
        header: {
          nx: 4,
          nz: 4,
          x_min_m: -450,
          x_max_m: 450,
          z_min_m: -370,
          z_max_m: 370,
          dx_m: 300,
          dz_m: 246.6,
          temps_final_s: tS,
          bilans_ouvrages: [],
          bilan_navire: null,
          mesures_jauges: [{ id: 1, eta_zh_m: gaugeEta }],
          pose_navire_6dof: [surgeM, 0, 0, 0, 0, 0, 300, 0],
          provenance: { niveau: "[C]", source: "LEM3", presentable: true },
        },
        zb_fond_m: new Float32Array(nCells).fill(-16),
        hs_champ_m: new Float32Array(nCells).fill(2.0),
        eta_inst_m: new Float32Array(nCells).fill(gaugeEta),
        vitesse_m_s: new Float32Array(nCells).fill(0.3),
        deferlement_masque: new Float32Array(nCells).fill(0),
        u_x_m_s: new Float32Array(nCells).fill(0.3),
        u_z_m_s: new Float32Array(nCells).fill(0),
        ecume_intensite: new Float32Array(nCells).fill(0),
        is_lem3_celeris: true,
      };
    };

    scene3d.sync({
      project: cfg,
      solverResult: mkFrame(10.0, 0.0, 0.0),
      selectedTarget: { kind: "ocean" },
      hoveredTarget: null,
      waveGauges: coCrestGauges,
      arrivalPerfMs: 1000,
    });
    expect(scene3d.group.getObjectByName("GAUGE_SINGULARITY_HALO_1")).toBeDefined();
    const shipRoot = scene3d.group.getObjectByName("SPATIAL_VESSEL_GROUP")!.children[0];
    const xAtFrameA = shipRoot.position.x;

    // Arrive 500 ms later (`span = 0.5 s`) with `eta = 2.0 m` and `surge = 2.0 m`
    scene3d.sync({
      project: cfg,
      solverResult: mkFrame(10.5, 2.0, 2.0),
      selectedTarget: { kind: "ocean" },
      hoveredTarget: null,
      waveGauges: coCrestGauges,
      arrivalPerfMs: 1500,
    });
    // Step by measured `dtSec = 0.25 s` -> exact midpoint `alpha = 0.5`!
    scene3d.update(10.25, undefined, 800, 0.25);

    const collar1 = scene3d.group.getObjectByName("WAVE_GAUGE_COLLAR_1")!;
    expect(collar1.position.y).toBeCloseTo(1.0 + 0.08, 3);
    expect(Math.abs(shipRoot.position.x - xAtFrameA)).toBeCloseTo(1.0, 2);
    scene3d.dispose();

    // 4. T7-UI & Studio SSR: verify Étalon 20 Sondes toggle, Seiche option, and OpenFOAM export action
    const ssrHtml = renderToStaticMarkup(createElement(SpatialStudio));
    expect(ssrHtml).toContain('data-testid="toggle-etalon-20-sondes-btn"');
    expect(ssrHtml).toContain('value="seiche_ondes_longues"');
    expect(ssrHtml).toContain('data-testid="export-olaflow-top-btn"');
    expect(ssrHtml).toContain('data-testid="export-olaflow-btn"');
    expect(ssrHtml).toContain('data-testid="export-glb-btn"');

    const writtenFiles: Array<{ name: string; content: string }> = [];
    const mockOlaRes: OlaFlowCaseExportResponseDto = {
      project_slug: "port_djen_djen",
      readme_instructions: "Run blockMesh && olaFlow",
      files: [
        { relative_path: "constant/waveDict", content: "waveType irregular;" },
        { relative_path: "constant/porosityDict", content: "a 1000;" },
      ],
      provenance: { niveau: "[L]", source: "Higuera 2013", presentable: true },
    };
    const exportOlaFlowCaseMock = vi.fn(async () => mockOlaRes);
    const mockClient = {
      catalog: vi.fn(async () => null),
      fetchCopernicusV2: vi.fn(async () => null),
      exportOlaFlowCase: exportOlaFlowCaseMock,
    } as unknown as LemEngineClient;

    let capturedV4: SpatialStudioV4OverlayState | undefined;
    function CaptureV4() {
      capturedV4 = useSpatialStudioV4();
      return null;
    }

    renderToStaticMarkup(
      createElement(SpatialStudioProvider, {
        client: mockClient,
        bridge: {
          onWriteExportFile: async (defaultFilename, content) => {
            writtenFiles.push({ name: defaultFilename, content });
            return { saved: true, path: defaultFilename };
          },
        },
        children: createElement(CaptureV4),
      }),
    );

    expect(capturedV4).toBeDefined();
    const olaOut = await capturedV4!.triggerOlaFlowExport();
    expect(exportOlaFlowCaseMock).toHaveBeenCalledTimes(1);
    expect(olaOut?.project_slug).toBe("port_djen_djen");
    expect(writtenFiles).toHaveLength(1);
    expect(writtenFiles[0].name).toBe("port_djen_djen_olaflow_case.json");
    expect(writtenFiles[0].content).toContain("constant/waveDict");
  });
});
