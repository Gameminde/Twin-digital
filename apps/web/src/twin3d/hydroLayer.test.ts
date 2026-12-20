import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Domain2DBinaryResult } from "@sbg-ops/types";
import { buildFastPreviewDomain2D, buildPresetSpatialProject } from "../spatial/domain2dCatalog";
import { HULL_PARAMS } from "../ship3d/vessel/vesselConfig";
import { hasHydroLayer, hydroScale } from "./hydroLayer";
import { buildLNGDeck } from "./lngDeck";
import { SpatialDomainScene3D } from "./SpatialDomainScene3D";

describe("T19 | cartes et origine des données", () => {
  const base = buildPresetSpatialProject("barrage_hydraulique");
  const project = { ...base, niveauEauZhM: 1, ouvrages: [] };
  const preview = buildFastPreviewDomain2D(project);
  const frame = (time: number): Domain2DBinaryResult => ({
    header: {
      ...preview.header, nx: 3, nz: 2, temps_final_s: time,
      dx_m: project.largeurDomaineXM / 2, dz_m: project.longueurDomaineZM,
      provenance: { niveau: "[C]", source: "test", presentable: false },
    },
    is_lem3_celeris: true,
    zb_fond_m: new Float32Array([-180, -4, 3, -8, -2, 4]),
    eta_inst_m: new Float32Array([1 + 0.01 * time, 1, 3, 1, 1.3, 4.5]),
    hs_champ_m: new Float32Array([17, 0, 0, 2, 3, 4]),
    u_x_m_s: new Float32Array([8, 0, 0, 0, 0, -1]),
    u_z_m_s: new Float32Array([0, 0, 0, 0, 0, 2]),
    etaSeicheGrid: new Float32Array([-0.015, 0, 0, 0, 0, 0.037]),
    vitesse_m_s: new Float32Array(6),
    deferlement_masque: new Float32Array(6),
  });

  it("n'invente ni septième plan ni carte à partir de l'aperçu", () => {
    expect(hasHydroLayer("elevation", preview)).toBe(false);
    expect(hasHydroLayer("forces", null)).toBe(false);
    expect(hasHydroLayer("seiche_ondes_longues", { ...frame(1), etaSeicheGrid: new Float32Array(5) })).toBe(false);
    expect(hasHydroLayer("forces", { ...frame(1), u_z_m_s: undefined })).toBe(false);
    expect(hydroScale("agitation_map", 3.2).limit).toBeCloseTo(6.4);
  });

  it("conserve les unités, les deux bords et la cote du fond sec à trois instants, même en barrage", () => {
    const scene = new SpatialDomainScene3D();
    try {
      for (const time of [1, 2, 3]) {
        const result = frame(time);
        scene.sync({
          project, solverResult: result, selectedTarget: { kind: "ocean" }, hoveredTarget: null,
          visualLayerOverride: "elevation",
        });
        scene.update(time, undefined, 800, 0.01);
        const water = scene.group.getObjectByName("SPATIAL_OCEAN_SURFACE") as THREE.Mesh<
          THREE.PlaneGeometry, THREE.ShaderMaterial
        >;
        expect(water.geometry.attributes.position.count).toBe(6);
        expect(scene.group.getObjectByName("SPATIAL_HORIZON_WATER_SKIRT")?.children).toHaveLength(0);
        const uniforms = water.material.uniforms;
        expect(uniforms.uVisualMode.value).toBe(4);
        const read = (name: string) => Array.from(
          uniforms[name].value.image.data as Uint16Array, (x) => THREE.DataUtils.fromHalfFloat(x),
        );
        const hydro = read("uCelerisTex");
        const bed = read("uBathyHsTex");
        const filtered = read("uSeicheTex");
        for (let i = 0; i < 6; ++i) {
          const surface = Math.max(1, bed[4*i]) + hydro[4*i];
          expect(surface).toBeCloseTo(result.eta_inst_m[i], 3);
          expect(hydro[4*i+1]).toBeCloseTo(result.u_x_m_s![i], 3);
          expect(hydro[4*i+2]).toBeCloseTo(result.u_z_m_s![i], 3);
          expect(bed[4*i+1]).toBe(result.hs_champ_m[i]);
          expect(filtered[i]).toBeCloseTo(result.etaSeicheGrid![i], 3);
        }
      }
      scene.sync({
        project, solverResult: null, selectedTarget: { kind: "ocean" }, hoveredTarget: null,
        visualLayerOverride: "seiche_ondes_longues",
      });
      expect(scene.getVisualModeUniform()).toBe(0);
    } finally {
      scene.dispose();
    }
  });

  it("limite le détail illustratif du méthanier au gabarit du pont", () => {
    const hull = { ...HULL_PARAMS, loa: 4, beam: 4 * 46 / 295 };
    const deck = buildLNGDeck(hull);
    const bounds = new THREE.Box3().setFromObject(deck);
    expect(bounds.min.x).toBeGreaterThan(-0.82);
    expect(bounds.max.x).toBeLessThan(1.47);
    expect(bounds.max.z - bounds.min.z).toBeLessThan(hull.beam);
    expect(deck.children).toHaveLength(7);
  });
});

