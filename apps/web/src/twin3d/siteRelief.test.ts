import { expect, it } from "vitest";
import type { Mesh } from "three";
import {
  buildFastPreviewDomain2D, buildPresetSpatialProject, coteLevee,
  evaluateBathymetryNatural1_1, toDomain2DSimulateRequest, type SpatialDomainProjectConfig,
} from "../spatial/domain2dCatalog";
import { SpatialDomainScene3D } from "./SpatialDomainScene3D";

const terrain = {
  source: { nom: "test.csv", texte: "x_m;z_m;cote_zh_m" },
  reference: {
    nom: "test.csv", sha256: "fixture", centre_x_m: 10, centre_z_m: 15,
    nx: 3, nz: 2, largeur_m: 200, longueur_m: 80,
    min_zh_m: -12, max_zh_m: 4, profondeur_large_zh_m: 8,
  },
  cotes_zh_m: [-12, -8, -4, -4, 0, 4],
};
const project: SpatialDomainProjectConfig = {
  ...buildPresetSpatialProject("littoral_plage"), terrain, visualLayer: "terrain",
  largeurDomaineXM: 200, longueurDomaineZM: 80, ouvrages: [], niveauEauZhM: 0,
};

it("terrain : le profil et le maillage reprennent le plan de contrôle Rust", () => {
  expect(coteLevee(terrain, -50, 20)).toBeCloseTo(-4, 9);
  expect(evaluateBathymetryNatural1_1(project, 100, 40)).toBe(4);
  const req = toDomain2DSimulateRequest(project);
  expect(req.terrain).toBe(terrain.source);
  expect(req.navire).toBeFalsy();
  expect(buildFastPreviewDomain2D(project).hs_champ_m.every(v => v === 0)).toBe(true);
  const scene = new SpatialDomainScene3D();
  try {
    const input = { project, solverResult: null, selectedTarget: { kind: "ocean" } as const, hoveredTarget: null };
    scene.sync(input);
    const get = (name: string) => scene.group.getObjectByName(name) as Mesh;
    const mesh = get("SPATIAL_BATHYMETRY_MESH");
    const pos = mesh.geometry.attributes.position;
    expect(pos.getY(0)).toBe(-12);
    expect(pos.getY(pos.count - 1)).toBe(4);
    expect(get("SPATIAL_OCEAN_SURFACE").visible).toBe(false);
    scene.sync({ ...input, project: { ...project, coupeXM: 25 } });
    expect(get("SPATIAL_BATHYMETRY_MESH")).toBe(mesh);
    expect((get("SITE_SECTION_X").children[0] as Mesh).geometry.attributes.position.getX(0)).toBe(25);
    scene.sync({ ...input, project: { ...project, visualLayer: "realistic" } });
    expect(get("SITE_SECTION_X")).toBeUndefined();
    expect(get("SPATIAL_OCEAN_SURFACE").visible).toBe(true);
    expect(get("SPATIAL_HORIZON_WATER_SKIRT").visible).toBe(false);
  } finally {
    scene.dispose();
  }
});
