import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { BasinWaterEngine } from "../ship3d/water/BasinWaterEngine";
import { createPremiumBasin } from "../ship3d/scene/PremiumBasin";
import {
  BASIN_ENCLOSURE_PRESETS,
  CAD_MODEL_PATHS,
  CadAssetDimensionError,
  GlassFlumeScene3D,
  SectionClipController,
  WaveProbeArray3D,
  WavemakerDriver,
  applyLabMaterialPreset,
  assertAssetDimensions,
  buildInstancedArmorLayer,
  buildTestStructure,
  computeBieselTransfer,
  computeFlumeDiagnostics,
  computeWavemakerKinematics,
  createArmorUnitGeometry,
  createGraduatedBasinTank,
  defaultProbeConfigs,
  evaluateProbeArrayConditioning,
  measureAssetBounds,
  stripCadWaterSlabs,
} from "./index";

describe("SectionClipController", () => {
  it("synchronizes longitudinal and transverse clipping planes with BasinWaterEngine and profile ribbon", () => {
    const water = new BasinWaterEngine({
      lengthM: 20,
      widthM: 10,
      floorY: -1,
      originX: -10,
      quality: "field",
    });
    water.setJonswapSeaState({
      hsM: 6.0,
      tpS: 10.0,
      scaleDenominator: 50,
      waterDepthM: 1.0,
      componentCount: 16,
    });

    const targetMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 1, 2),
      new THREE.MeshStandardMaterial({ color: 0x999999 }),
    );
    const mockRenderer = {
      localClippingEnabled: true,
      clippingPlanes: [] as THREE.Plane[],
    } as unknown as THREE.WebGLRenderer;

    const clip = new SectionClipController({
      bounds: { minX: -10, maxX: 10, minY: -1, maxY: 1, minZ: -5, maxZ: 5 },
      waterProfileSamples: 40,
    });
    clip.attach({ renderer: mockRenderer, waterEngine: water, targetRoot: targetMesh });

    expect(clip.getActivePlanes()).toHaveLength(0);
    expect(water.uniforms.uClipPlaneCount.value).toBe(0);
    expect(mockRenderer.localClippingEnabled).toBe(false);

    clip.setLongitudinalCut(1.2, -1, true);
    expect(mockRenderer.localClippingEnabled).toBe(true);
    expect(clip.getState().mode).toBe("longitudinal");
    expect(clip.getActivePlanes()).toHaveLength(1);
    expect(water.uniforms.uClipPlaneCount.value).toBe(1);
    expect(water.uniforms.uClipPlanes.value[0].z).toBe(-1);
    expect(water.uniforms.uClipPlanes.value[0].w).toBeCloseTo(1.2, 6);
    expect((targetMesh.material as THREE.Material).clippingPlanes).toHaveLength(1);

    clip.updateWaterProfile(0.5);
    const profileAttr = (clip.group.getObjectByName("CLIP_WATER_PROFILE") as THREE.Line).geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    expect(profileAttr.count).toBe(40);
    // All points lie on the longitudinal slice z ≈ 1.2
    expect(profileAttr.getZ(0)).toBeCloseTo(1.2 - 0.002, 4);

    clip.setTransverseCut(2.5, -1, true);
    expect(clip.getState().mode).toBe("both");
    expect(clip.getActivePlanes()).toHaveLength(2);
    expect(water.uniforms.uClipPlaneCount.value).toBe(2);

    clip.setMode("off");
    expect(clip.getActivePlanes()).toHaveLength(0);
    expect(water.uniforms.uClipPlaneCount.value).toBe(0);
    expect(mockRenderer.localClippingEnabled).toBe(false);

    clip.setLongitudinalCut(0.5, -1, true);
    expect(mockRenderer.localClippingEnabled).toBe(true);
    clip.dispose();
    expect(mockRenderer.localClippingEnabled).toBe(false);
    targetMesh.geometry.dispose();
    (targetMesh.material as THREE.Material).dispose();
    water.dispose();
  });
});

describe("WavemakerDriver", () => {
  it("computes Biésel transfer and drives paddle velocity in phase with eta(x=0, t)", () => {
    const bPiston = computeBieselTransfer(1.0, "piston");
    const bFlap = computeBieselTransfer(1.0, "flap");
    expect(bPiston).toBeGreaterThan(0.5);
    expect(bFlap).toBeGreaterThan(0.3);
    expect(bPiston).toBeGreaterThan(bFlap);

    const k = 1.2;
    const omega = 3.2;
    const comp = [{ amplitude: 0.04, k, omega, theta: 0, phase: 0, cx: 1, cy: 0 }];

    // At t = 0 with phase = 0: wave crest eta = +a at x = 0, paddle passes center with peak +velocity
    const atCrest = computeWavemakerKinematics(0, comp, 1.0, "piston");
    expect(atCrest.etaAtPaddleM).toBeCloseTo(0.04, 6);
    expect(atCrest.displacementM).toBeCloseTo(0, 6);
    expect(atCrest.velocityMps).toBeGreaterThan(0);

    // Quarter-period earlier (omega*t = -pi/2), paddle is fully retracted (-strokeAmp)
    const quarterEarlier = computeWavemakerKinematics((-Math.PI / 2) / omega, comp, 1.0, "piston");
    expect(quarterEarlier.displacementM).toBeLessThan(0);
  });

  it("updates 3D paddle transform and BasinWaterEngine wavemaker meniscus", () => {
    const water = new BasinWaterEngine({
      lengthM: 20,
      widthM: 8,
      floorY: -1,
      originX: -10,
      quality: "field",
    });
    water.setJonswapSeaState({
      hsM: 6.0,
      tpS: 10.0,
      scaleDenominator: 50,
      waterDepthM: 1.0,
      componentCount: 16,
    });

    const driver = new WavemakerDriver({
      type: "piston",
      originX: -10,
      widthM: 8,
      waterDepthM: 1.0,
      floorY: -1,
    });
    const state = driver.update(0.35, water);
    expect(driver.pivotGroup.position.x).toBeCloseTo(-10 + state.displacementM, 6);
    expect(water.uniforms.uWavemaker.value.z).toBe(1);
    expect(water.uniforms.uWavemaker.value.x).toBeCloseTo(-10 + state.displacementM, 6);

    driver.setType("flap");
    const flapState = driver.update(0.35, water);
    expect(driver.pivotGroup.position.x).toBeCloseTo(-10, 6);
    expect(driver.pivotGroup.rotation.z).toBeCloseTo(flapState.flapAngleRad, 6);

    // Attaching a CAD GLB hides the procedural paddle cleanly
    const fakeCad = new THREE.Group();
    driver.attachCadModel(fakeCad);
    expect(driver.pivotGroup.getObjectByName("WAVEMAKER_PROCEDURAL_PADDLE")?.visible).toBe(false);
    driver.attachCadModel(null);
    expect(driver.pivotGroup.getObjectByName("WAVEMAKER_PROCEDURAL_PADDLE")?.visible).toBe(true);

    driver.dispose();
    water.dispose();
  });
});

describe("WaveProbeArray3D", () => {
  it("tracks S1..S4 elevation rings, feeds water meniscus footprints, and supports raycast selection", () => {
    const water = new BasinWaterEngine({
      lengthM: 36.3,
      widthM: 26,
      floorY: -1,
      originX: -18.15,
      quality: "field",
    });
    water.setJonswapSeaState({
      hsM: 9.6,
      tpS: 14.2,
      scaleDenominator: 60,
      waterDepthM: 1.0,
      componentCount: 32,
    });

    const onSelect = vi.fn();
    const probes = new WaveProbeArray3D({
      probes: defaultProbeConfigs(36.3),
      basinLengthM: 36.3,
      originX: -18.15,
      floorY: -1,
      onSelectProbe: onSelect,
    });

    const readings = probes.update(water, 1.4);
    expect(readings).toHaveLength(4);
    expect(readings.map((r) => r.id)).toEqual(["S1", "S2", "S3", "S4"]);
    expect(water.uniforms.uProbeCount.value).toBe(4);

    // Elevation ring matches CPU/GPU wave elevation at probe world position
    const s2 = readings[1];
    const ring2 = probes.group.getObjectByName("WAVE_PROBE_RING_S2")!;
    expect(ring2.position.y).toBeCloseTo(water.evaluateElevation(s2.worldX, s2.worldZ, 1.4) + 0.002, 6);

    // Raycast picking selects S2
    const hitTargets = probes.getPickTargets();
    expect(hitTargets).toHaveLength(4);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(s2.worldX, 0.2, 2.0),
      new THREE.Vector3(0, 0, -1),
    );
    const picked = probes.pickFromRaycaster(ray);
    expect(picked).toBe("S2");
    probes.setSelectedProbe(picked);
    expect(onSelect).toHaveBeenCalledWith("S2");
    expect(probes.getSelectedProbeId()).toBe("S2");

    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
    cam.position.set(0, 5, 12);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const tooltips = probes.getProjectedTooltips(cam, 1280, 720);
    expect(tooltips).toHaveLength(4);
    expect(tooltips.every((t) => t.visible)).toBe(true);

    probes.dispose();
    water.dispose();
  });
});

describe("CadAssetLoader & GraduatedBasinTank", () => {
  it("uses canonical root public GLB paths aligned with E2E contract", () => {
    expect(CAD_MODEL_PATHS.basinStructure).toBe("/basin_structure.glb");
    expect(CAD_MODEL_PATHS.wavemakerPaddle).toBe("/wavemaker_paddle.glb");
    expect(CAD_MODEL_PATHS.waveProbeRig).toBe("/wave_probe_rig.glb");
    expect(CAD_MODEL_PATHS.dikeRubbleCubes).toBe("/dike_rubble_cubes.glb");
    expect(CAD_MODEL_PATHS.dikeCaisson).toBe("/dike_caisson.glb");
    expect(CAD_MODEL_PATHS.armorCubeGrooved).toBe("/armor_cube_grooved.glb");
    expect(CAD_MODEL_PATHS.posteAQuaiV2).toBe("/poste_a_quai_v2.glb");
    expect(CAD_MODEL_PATHS.hullV2).toBe("/hull_v2.glb");
  });

  it("measures bounds, validates dimensions, strips CAD water slabs, and builds instanced armor", () => {
    const root = new THREE.Group();
    const dike = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.5, 1.0),
      new THREE.MeshStandardMaterial({ vertexColors: true }),
    );
    dike.name = "DIKE_CAISSON";
    const slab = new THREE.Mesh(new THREE.BoxGeometry(6, 0.01, 6));
    slab.name = "MER_PLAN_SLAB";
    root.add(dike, slab);

    const removed = stripCadWaterSlabs(root);
    expect(removed).toHaveLength(1);
    applyLabMaterialPreset(root, "preserve");
    expect((dike.material as THREE.MeshStandardMaterial).vertexColors).toBe(false);

    const bounds = measureAssetBounds(root);
    expect(bounds.size[0]).toBeCloseTo(2.0, 5);
    expect(bounds.size[1]).toBeCloseTo(0.5, 5);
    expect(bounds.size[2]).toBeCloseTo(1.0, 5);
    expect(() => assertAssetDimensions(bounds, [2.0, 0.5, 1.0], 0.02)).not.toThrow();
    expect(() => assertAssetDimensions(bounds, [4.0, 0.5, 1.0], 0.02)).toThrow(CadAssetDimensionError);

    const armor = buildInstancedArmorLayer(
      [
        { x: 1, y: 0.1, z: 0 },
        { x: 1.04, y: 0.12, z: 0.04, rotY: 0.3 },
      ],
      { cubeEdgeM: 0.0333 },
    );
    expect(armor.count).toBe(2);
    expect(armor.mesh.count).toBe(2);

    armor.dispose();
    dike.geometry.dispose();
    (dike.material as THREE.Material).dispose();
    slab.geometry.dispose();
    (slab.material as THREE.Material).dispose();
  });

  it("builds GraduatedBasinTank and PremiumBasin cleanly without requiring DOM", () => {
    const tank = createGraduatedBasinTank({
      lengthM: 36.3,
      widthM: 26.0,
      depthM: 1.0,
      viewingWindows: true,
      absorptionBeach: false,
    });
    expect(tank.floorY).toBeCloseTo(-1.0, 6);
    const beach = tank.group.getObjectByName("ABSORPTION_BEACH")!;
    expect(beach.visible).toBe(false);
    tank.setAbsorptionBeachVisible(true);
    expect(beach.visible).toBe(true);
    tank.dispose();

    const basin = createPremiumBasin(4.0, 0.65, 1.6);
    expect(basin.floorY).toBeCloseTo(-1.6, 6);
    basin.setDepth(1.0);
    expect(basin.floorY).toBeCloseTo(-1.0, 6);
    basin.dispose();
  });

  it("supports arbitrary N>8 typed sensors, pressure cells, catch tanks, and L/2 singularity highlighting", () => {
    const water = new BasinWaterEngine({
      lengthM: 36.3,
      widthM: 26.0,
      floorY: -1.0,
      originX: -18.15,
      quality: "field",
    });
    water.setJonswapSeaState({
      hsM: 9.6,
      tpS: 14.2,
      scaleDenominator: 60,
      waterDepthM: 1.0,
      directionDeg: 0,
      componentCount: 24,
    });

    const halfL = 1.6;
    const plan = [
      { id: "WG-01", label: "WG-01", sensorType: "SondeResistive" as const, xBasinM: 10.0, zBasinM: 0 },
      // Deliberate L/2 = 1.6m spacing singularity against WG-01 when L = 3.2m
      { id: "WG-02", label: "WG-02", sensorType: "SondeResistive" as const, xBasinM: 10.0 + halfL, zBasinM: 0 },
      { id: "WG-03", label: "WG-03", sensorType: "SondeResistive" as const, xBasinM: 11.92, zBasinM: 0 },
      { id: "WG-04", label: "WG-04", sensorType: "SondeResistive" as const, xBasinM: 13.8, zBasinM: 2.5 },
      { id: "WG-05", label: "WG-05", sensorType: "SondeResistive" as const, xBasinM: 15.68, zBasinM: -2.5 },
      { id: "WG-06", label: "WG-06", sensorType: "SondeResistive" as const, xBasinM: 17.56, zBasinM: 1.2 },
      { id: "P-01", label: "P-01", sensorType: "CapteurPressionWall" as const, xBasinM: 30.2, zBasinM: 0, zElevationM: -0.35 },
      { id: "P-02", label: "P-02", sensorType: "CapteurPressionWall" as const, xBasinM: 30.2, zBasinM: 1.5, zElevationM: -0.6 },
      { id: "BAC-01", label: "BAC-01", sensorType: "BacFranchissement" as const, xBasinM: 31.1, zBasinM: 0, zElevationM: 0.24, widthM: 0.4 },
      { id: "BAC-02", label: "BAC-02", sensorType: "BacFranchissement" as const, xBasinM: 31.1, zBasinM: -1.8, zElevationM: 0.24, widthM: 0.4 },
    ];

    const array = new WaveProbeArray3D({
      probes: plan,
      basinLengthM: 36.3,
      originX: -18.15,
      floorY: -1.0,
    });

    const readings = array.update(water, 0.8);
    expect(readings).toHaveLength(10);
    // Only surface-piercing resistive probes push water meniscus footprints
    expect(water.uniforms.uProbeCount.value).toBe(6);
    expect(array.group.getObjectByName("PRESSURE_CELL_P-01")).toBeDefined();
    expect(array.group.getObjectByName("CATCH_TANK_BAC-01")).toBeDefined();

    const report = evaluateProbeArrayConditioning(plan, halfL * 2, 0);
    expect(report.illConditioned).toBe(true);
    expect(report.singularPairs).toHaveLength(1);
    expect(report.singularPairs[0]).toMatchObject({ a: "WG-01", b: "WG-02" });
    expect(report.statusByProbeId["WG-01"]).toBe("singular");
    expect(report.statusByProbeId["WG-02"]).toBe("singular");
    expect(report.statusByProbeId["WG-03"]).toBe("ok");
    expect(report.statusByProbeId["WG-06"]).toBe("ok");

    // Regression 1: Transverse same-X line (dx = 0, dz != 0) is strictly singular
    const transverseReport = evaluateProbeArrayConditioning(
      [
        { id: "T1", label: "T1", sensorType: "SondeResistive", xBasinM: 12.0, zBasinM: -2.0 },
        { id: "T2", label: "T2", sensorType: "SondeResistive", xBasinM: 12.0, zBasinM: 0.0 },
        { id: "T3", label: "T3", sensorType: "SondeResistive", xBasinM: 12.0, zBasinM: 2.0 },
      ],
      3.2,
      15,
    );
    expect(transverseReport.illConditioned).toBe(true);
    expect(transverseReport.minSinSq).toBe(0);
    expect(transverseReport.statusByProbeId["T1"]).toBe("singular");
    expect(transverseReport.statusByProbeId["T2"]).toBe("singular");
    expect(transverseReport.statusByProbeId["T3"]).toBe("singular");

    // Regression 2: Staggered 2D L_x/2 singularity (dz = 2m) under oblique wave attack
    const betaDeg = 25;
    const waveLengthM = 3.0;
    const halfLx = (0.5 * waveLengthM) / Math.cos((betaDeg * Math.PI) / 180);
    const staggeredReport = evaluateProbeArrayConditioning(
      [
        { id: "ST1", label: "ST1", sensorType: "SondeResistive", xBasinM: 8.0, zBasinM: -1.0 },
        { id: "ST2", label: "ST2", sensorType: "SondeResistive", xBasinM: 8.0 + halfLx, zBasinM: 1.0 },
      ],
      waveLengthM,
      betaDeg,
    );
    expect(staggeredReport.illConditioned).toBe(true);
    expect(staggeredReport.minSinSq).toBeLessThan(1e-12);
    expect(staggeredReport.statusByProbeId["ST1"]).toBe("singular");
    expect(staggeredReport.statusByProbeId["ST2"]).toBe("singular");

    // Regression 3: Grazing incidence (|beta| = 90 deg) yields kx = 0 -> singular (no 0.05 clamp)
    const grazingReport = evaluateProbeArrayConditioning(
      [
        { id: "G1", label: "G1", sensorType: "SondeResistive", xBasinM: 8.0, zBasinM: 0 },
        { id: "G2", label: "G2", sensorType: "SondeResistive", xBasinM: 8.75, zBasinM: 0 },
      ],
      3.0,
      90,
    );
    expect(grazingReport.illConditioned).toBe(true);
    expect(grazingReport.minSinSq).toBeLessThan(1e-12);
    expect(grazingReport.statusByProbeId["G1"]).toBe("singular");
    expect(() => evaluateProbeArrayConditioning(plan, 3.0, Number.NaN)).toThrow(RangeError);

    const applied = array.applyConditioning(halfL * 2, 0);
    expect(applied.singularPairs.length).toBeGreaterThan(0);
    const updatedReadings = array.getReadings();
    expect(updatedReadings.find((r) => r.id === "WG-01")?.singularityStatus).toBe("singular");
    expect(updatedReadings.find((r) => r.id === "WG-03")?.singularityStatus).toBe("ok");

    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
    cam.position.set(0, 8, 16);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    expect(array.getProjectedTooltips(cam, 1280, 720)).toHaveLength(10);

    array.dispose();
    water.dispose();
  });

  it("constructs fixed LEM lab hall enclosures, X/Y/-d rulers, absorbers, and switches all 4 test structures", () => {
    expect(BASIN_ENCLOSURE_PRESETS.LemN01Musoir.lengthM).toBeCloseTo(36.3, 6);
    expect(BASIN_ENCLOSURE_PRESETS.LemN02.lengthM).toBeCloseTo(18.0, 6);
    expect(BASIN_ENCLOSURE_PRESETS.LemCanal2D.widthM).toBeCloseTo(0.6, 6);
    expect(BASIN_ENCLOSURE_PRESETS.LemCanal2DHydra.lengthM).toBeCloseTo(40.0, 6);
    expect(BASIN_ENCLOSURE_PRESETS.LemCanal2DHydra.widthM).toBeCloseTo(0.6, 6);
    expect(BASIN_ENCLOSURE_PRESETS.LemBassin3D26x19.lengthM).toBeCloseTo(26.0, 6);
    expect(BASIN_ENCLOSURE_PRESETS.LemBassin3D34x19.lengthM).toBeCloseTo(34.0, 6);

    const tank = createGraduatedBasinTank({
      presetId: "LemN01Musoir",
      absorptionBeach: true,
      sideAbsorbers: true,
    });
    expect(tank.lengthM).toBeCloseTo(36.3, 6);
    expect(tank.widthM).toBeCloseTo(26.0, 6);
    expect(tank.hallArchitecture).not.toBeNull();
    expect(tank.group.getObjectByName("LAB_HALL_SLAB")).toBeDefined();
    expect(tank.group.getObjectByName("LAB_HALL_EXTENDED_GROUND")).toBeDefined();
    expect(tank.group.getObjectByName("LAB_CONTROL_CABIN")).toBeDefined();
    expect(tank.group.getObjectByName("LAB_GANTRY_RAIL_REAR")).toBeDefined();
    expect(tank.group.getObjectByName("BASIN_X_RULER")).toBeDefined();
    expect(tank.group.getObjectByName("BASIN_Y_RULER")).toBeDefined();
    expect(tank.group.getObjectByName("BASIN_DEPTH_STAFF")).toBeDefined();
    expect(tank.getPassiveAbsorbersState()).toEqual({ endBeach: true, sideWalls: true });

    tank.setPassiveAbsorbers({ endBeach: false, sideWalls: false });
    expect(tank.getPassiveAbsorbersState()).toEqual({ endBeach: false, sideWalls: false });
    tank.setLabHallVisible(false);
    expect(tank.hallArchitecture?.group.visible).toBe(false);

    for (const kind of [
      "talus_musoir",
      "caisson",
      "pieu",
      "barrage",
      "conduite_sous_marine",
      "sablette_fond",
    ] as const) {
      const handle = tank.setTestStructure({ kind });
      expect(handle).not.toBeNull();
      expect(handle?.kind).toBe(kind);
      expect(handle?.footprints.length).toBeGreaterThan(0);
      expect(Number.isFinite(handle?.crestY)).toBe(true);
    }

    // Water engine structure wave-barrier & NLSW 1D profile uniforms
    const waterBarrierTest = new BasinWaterEngine({
      lengthM: 20,
      widthM: 10,
      floorY: -1,
      originX: -10,
      quality: "field",
    });
    waterBarrierTest.setStructureBarrier(4.0, 0.12, 0.1);
    expect(waterBarrierTest.uniforms.uStructureBarrier.value.w).toBe(1);
    waterBarrierTest.setNlswWaveProfile([0.05, 0.04, 0.02, 0.0], 0, 16, 12);
    expect(waterBarrierTest.uniforms.uNlswDomain.value.w).toBe(1);
    waterBarrierTest.clearNlswWaveProfile();
    expect(waterBarrierTest.uniforms.uNlswDomain.value.w).toBe(0);
    waterBarrierTest.dispose();

    const musoirHandle = buildTestStructure({
      kind: "talus_musoir",
      basinLengthM: 18,
      basinWidthM: 12,
      waterDepthM: 1.0,
      armorBlockType: "tetrapode",
      hasMusoir: true,
    });
    expect(musoirHandle.group.getObjectByName("MUSOIR_ROUNDHEAD_CORE")).toBeDefined();
    expect(musoirHandle.group.getObjectByName("DIKE_CORE")).toBeDefined();
    expect(musoirHandle.group.getObjectByName("DIKE_FILTER_LAYER")).toBeDefined();
    expect(musoirHandle.group.getObjectByName("DIKE_TOE_BERM")).toBeDefined();
    expect(musoirHandle.group.getObjectByName("DIKE_CROWN_PARAPET")).toBeDefined();
    expect(musoirHandle.group.getObjectByName("DIKE_ARMOR_LAYER")).toBeDefined();
    musoirHandle.dispose();

    // Every coastal armor block family builds a clean non-empty geometry
    for (const block of [
      "antifer",
      "tetrapode",
      "accropode",
      "core_loc_ou_xbloc",
      "dolos",
      "cube_deux_couches",
      "enrochement",
    ] as const) {
      const geom = createArmorUnitGeometry(block, 0.08);
      const pos = geom.getAttribute("position");
      expect(pos.count, `armor geometry ${block} must have triangles`).toBeGreaterThanOrEqual(36);
      geom.dispose();
    }

    expect(() =>
      createGraduatedBasinTank({ lengthM: 0, widthM: 10, depthM: 1 }),
    ).toThrow(RangeError);

    tank.dispose();
  });

  it("drives segmented directional snake paddles with k_y*y phase lag and aligns wave-ray arc", () => {
    const water = new BasinWaterEngine({
      lengthM: 26,
      widthM: 20,
      floorY: -1,
      originX: -13,
      quality: "field",
    });
    water.setJonswapSeaState({
      hsM: 6.0,
      tpS: 10.0,
      scaleDenominator: 50,
      waterDepthM: 1.0,
      waveAngleDeg: 28,
      componentCount: 16,
    });

    const driver = new WavemakerDriver({
      type: "piston",
      originX: -13,
      widthM: 20,
      waterDepthM: 1.0,
      floorY: -1,
      paddleSegments: 10,
      waveAngleDeg: 0,
    });
    expect(driver.getPaddleSegmentsCount()).toBe(10);

    driver.update(0.45, water);
    const segs = driver.getSegmentStates();
    expect(segs).toHaveLength(10);
    // Lateral phase lag k_y * y causes outer segments to differ cleanly when beta != 0
    expect(Math.abs(segs[0].displacementM - segs[9].displacementM)).toBeGreaterThan(1e-4);

    expect(driver.directionIndicator).not.toBeNull();
    expect(driver.getWaveAngleDeg()).toBeCloseTo(28, 3);
    expect(driver.directionIndicator?.rayPivot.rotation.y).toBeCloseTo((-28 * Math.PI) / 180, 3);
    expect(driver.directionIndicator?.group.getObjectByName("WAVE_DIR_ATTACK_ARC")?.visible).toBe(true);

    driver.setWaveAngleDeg(0);
    expect(driver.directionIndicator?.group.getObjectByName("WAVE_DIR_ATTACK_ARC")?.visible).toBe(false);

    driver.dispose();
    water.dispose();
  });

  it("evaluates TIENT vs NE TIENT PAS in GlassFlumeScene3D with overtopping spray, armor extraction, Goda prism & scour", () => {
    const baseSpec = {
      nom: "Djen Djen Test",
      cote_fond_pied_zh_m: -14,
      niveau_eau_zh_m: 0.8,
      rho_eau_mer_kg_m3: 1025,
      cot_alpha_ext: 1.5,
      nb_couches_carapace: 2 as const,
      berme_largeur_b_m: 0,
      berme_profondeur_hb_m: 0,
      carapace: {
        kind: "bloc_beton" as const,
        bloc: "antifer" as const,
        zone: "tronc_non_deferlant" as const,
        rho_beton_kg_m3: 2400,
        dn_m: 3.4,
        nod_admissible: 0.5,
        revetement_eurotop: "antifer" as const,
      },
      sous_couche_dn50_m: 1.2,
      sous_couche_rho_kg_m3: 2650,
      sous_couche_nb_couches: 2,
      noyau_dn50_m: 0.35,
      noyau_rho_kg_m3: 2600,
      noyau_porosite_nv: 0.35,
      butee_largeur_bt_m: 6,
      butee_epaisseur_m: 3,
      butee_dn50_m: 1.3,
      butee_rho_kg_m3: 2650,
      butee_nod_admissible: 0.5,
      revanche_carapace_ac_m: 9.5,
      revanche_mur_rc_m: 11.5,
      largeur_crete_gc_m: 6,
      largeur_mur_m: 8,
      rho_beton_mur_kg_m3: 2400,
      cot_alpha_int: 2,
      dn50_int_m: 0.95,
      rho_roche_int_kg_m3: 2650,
    };

    const flume = new GlassFlumeScene3D();
    const safeInput = {
      structure: {
        kind: "talus_blocs_beton" as const,
        nom: "Digue Antifer Test",
        bloc: "antifer" as const,
        zone: "tronc_non_deferlant" as const,
        rho_beton: 2400,
        dn_m: 3.4,
        cot_alpha: 1.5,
        nod_admissible: 0.5,
        n_vagues: 3000,
        rc_m: 11.5,
        revetement_eurotop: "antifer" as const,
      },
      multilayerSpec: baseSpec,
      hm0M: 7.5,
      tpS: 12.5,
      betaDeg: 0,
      gamma: 3.3,
      depthPiedM: 18,
      niveauZhM: 0.8,
      qAdmissibleLsM: 10.0,
      sfCaissonMin: 1.2,
      diagnosticMode: "heatmap" as const,
      studyEval: null,
      multilayerEval: null,
      nlswEval: null,
    };

    const safeDiag = flume.sync(safeInput);
    expect(safeDiag.verdict).toBe("TIENT");
    expect(safeDiag.utilization).toBeLessThan(0.85);
    expect(flume.group.getObjectByName("FLUME_WATER_SURFACE")).toBeDefined();
    expect(flume.group.getObjectByName("FLUME_WATER_GLASS_CURTAIN")).toBeDefined();
    expect(flume.group.getObjectByName("FLUME_B_REP_ARMOR_UNITS")).toBeDefined();
    expect(flume.group.getObjectByName("BAC_SURVERSE_3D")).toBeDefined();

    // Under-dimensioned breakwater -> NE TIENT PAS (overtopping + armor extraction)
    const failDiag = computeFlumeDiagnostics({
      ...safeInput,
      hm0M: 9.8,
      qAdmissibleLsM: 1.0,
      structure: {
        ...safeInput.structure,
        dn_m: 0.95,
        rc_m: 2.4,
      },
    });
    expect(failDiag.verdict).toBe("NE TIENT PAS");
    expect(failDiag.armorUtilization).toBeGreaterThan(1.0);
    expect(failDiag.overtoppingUtilization).toBeGreaterThan(1.0);
    expect(failDiag.qLsM).toBeGreaterThan(failDiag.qAdmLsM);

    const syncedFail = flume.sync({
      ...safeInput,
      hm0M: 9.8,
      qAdmissibleLsM: 1.0,
      structure: {
        ...safeInput.structure,
        dn_m: 0.95,
        rc_m: 2.4,
      },
    });
    flume.update(2.4, 0.05);
    expect(syncedFail.verdict).toBe("NE TIENT PAS");

    // Caisson composite -> 3D Goda trapezoidal pressure prism
    const caissonDiag = flume.sync({
      ...safeInput,
      structure: {
        kind: "caisson_composite",
        nom: "Caisson Arzew Test",
        d_berme_m: 12,
        h_prime_m: 14,
        h_c_m: 7.5,
        largeur_b_m: 22,
        largeur_berme_bm_m: 8,
        w_eff_kn_par_m: 5800,
        mu_frottement: 0.6,
        regle_moins_15_deg: false,
        rho_roche_berme: 2650,
      },
    });
    expect(flume.group.getObjectByName("GODA_3D_PRESSURE_PRISM")).toBeDefined();
    expect(caissonDiag.godaP1Kpa).toBeGreaterThan(0);

    // Monopile -> 3D local scour pit
    const pileDiag = flume.sync({
      ...safeInput,
      structure: {
        kind: "pieu",
        nom: "Monopieu Test",
        forme: "circulaire",
        diametre_m: 3.2,
        rugosite_m: 0.002,
        z_evaluation_m: -6.0,
      },
    });
    expect(flume.group.getObjectByName("FLUME_PILE_SCOUR_BED")).toBeDefined();
    expect(pileDiag.scourDepthM).toBeGreaterThan(0);

    // 3D resistive wave probes, wall pressure sensor, coordinate round-trip, NLSW sub-frame blend & caisson water clamping
    flume.sync({
      ...safeInput,
      basinLengthM: 36.3,
      basinWidthM: 26,
      scaleDenominator: 60,
      selectedProbeId: "S2",
      probes: [
        { id: "S1", label: "S1", kind: "sonde_resistive", role: "separation", xBasinM: 10.0, zBasinM: 0 },
        { id: "S2", label: "S2", kind: "sonde_resistive", role: "separation", xBasinM: 10.8, zBasinM: 0 },
        { id: "S3", label: "S3", kind: "sonde_resistive", role: "separation", xBasinM: 12.1, zBasinM: 0 },
        { id: "P1", label: "P1", kind: "capteur_pression_wall", role: "paroi", xBasinM: 18.0, zBasinM: 0, zElevationM: 0.02 },
      ],
    });
    expect(flume.group.getObjectByName("FLUME_GANTRY_BEAM")).toBeDefined();
    expect(flume.group.getObjectByName("FLUME_PROBE_S1")).toBeDefined();
    expect(flume.group.getObjectByName("FLUME_PROBE_RING_S2")).toBeDefined();
    expect(flume.group.getObjectByName("FLUME_PRESSURE_P1")).toBeDefined();

    const fx = flume.basinXToFlumeX(11.4, 36.3);
    expect(flume.flumeXToBasinX(fx, 36.3)).toBeCloseTo(11.4, 4);

    flume.update(1.75, 0.016);
    const live = flume.sampleLiveTelemetry(1.75);
    expect(live).not.toBeNull();
    expect(live!.probes).toHaveLength(3);
    expect(live!.physicsSource).toBe("SPECTRAL_STOKES");
    expect(Number.isFinite(live!.runupInstM)).toBe(true);

    // Verify caisson water mesh never spikes into the sky over the horizontal monolith roof
    flume.sync({
      ...safeInput,
      hm0M: 6.2,
      tpS: 10.2,
      structure: {
        kind: "caisson_composite",
        nom: "Caisson Clapotis Check",
        d_berme_m: 12,
        h_prime_m: 14,
        h_c_m: 6.0,
        largeur_b_m: 22,
        largeur_berme_bm_m: 8,
        w_eff_kn_par_m: 5800,
        mu_frottement: 0.6,
        regle_moins_15_deg: false,
        rho_roche_berme: 2650,
      },
    });
    flume.update(2.1, 0.016);
    const waterSurface = flume.group.getObjectByName("FLUME_WATER_SURFACE") as THREE.Mesh;
    const posAttr = waterSurface.geometry.getAttribute("position") as THREE.BufferAttribute;
    let maxWaterY = -Infinity;
    for (let k = 0; k < posAttr.count; k += 1) {
      maxWaterY = Math.max(maxWaterY, posAttr.getY(k));
    }
    expect(maxWaterY).toBeLessThan(8.5);

    // Verify dynamic probe pick cylinders never overlap even on tightly spaced Mansard-Funke arrays
    flume.sync({
      ...safeInput,
      basinLengthM: 36.3,
      basinWidthM: 26,
      scaleDenominator: 60,
      polarity: "light",
      probes: [
        { id: "S1", label: "S1", kind: "sonde_resistive", role: "separation", xBasinM: 10.0, zBasinM: 0 },
        { id: "S2", label: "S2", kind: "sonde_resistive", role: "separation", xBasinM: 10.55, zBasinM: 0 },
        { id: "S3", label: "S3", kind: "sonde_resistive", role: "separation", xBasinM: 11.45, zBasinM: 0 },
        { id: "S4", label: "S4", kind: "sonde_resistive", role: "separation", xBasinM: 12.80, zBasinM: 0 },
      ],
    });
    const x1 = flume.basinXToFlumeX(10.0, 36.3);
    const x2 = flume.basinXToFlumeX(10.55, 36.3);
    const pick1 = flume.group.getObjectByName("FLUME_PROBE_PICK_S1") as THREE.Mesh;
    const pick2 = flume.group.getObjectByName("FLUME_PROBE_PICK_S2") as THREE.Mesh;
    const r1 = (pick1.geometry as THREE.CylinderGeometry).parameters.radiusTop;
    const r2 = (pick2.geometry as THREE.CylinderGeometry).parameters.radiusTop;
    expect(r1 + r2).toBeLessThan(Math.abs(x2 - x1));

    flume.dispose();
  });

  it("colors TestStructureBuilder meshes according to diagnosticMode heatmap utilization", () => {
    const safeCaisson = buildTestStructure({
      kind: "caisson",
      scaleDenominator: 60,
      originX: 5,
      originZ: 0,
      floorY: -0.45,
      waterLevelY: 0,
      caissonWidthM: 22,
      caissonHeightM: 21,
      bermHeightM: 3,
      diagnosticMode: "heatmap",
      utilization: 0.42,
    });
    const failCaisson = buildTestStructure({
      kind: "caisson",
      scaleDenominator: 60,
      originX: 5,
      originZ: 0,
      floorY: -0.45,
      waterLevelY: 0,
      caissonWidthM: 22,
      caissonHeightM: 21,
      bermHeightM: 3,
      diagnosticMode: "heatmap",
      utilization: 1.65,
    });

    const getPrimaryHex = (root: THREE.Group): number | null => {
      let hex: number | null = null;
      root.traverse((obj) => {
        if (hex === null && obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          hex = obj.material.color.getHex();
        }
      });
      return hex;
    };

    expect(getPrimaryHex(safeCaisson.group)).toBe(0x10b981);
    expect(getPrimaryHex(failCaisson.group)).toBe(0xef4444);
    safeCaisson.dispose();
    failCaisson.dispose();
  });
});
