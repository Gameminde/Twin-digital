import { expect, it } from "vitest";
import { buildPresetSpatialProject, editOuvrageGeometry } from "./domain2dCatalog";

it("T09 : la position, la rotation et la longueur changent le tracé envoyé au moteur", () => {
  const d = buildPresetSpatialProject("port_maritime").ouvrages[0];
  const [x, z] = d.sommetsXZ![0];
  const moved = editOuvrageGeometry(d, { cxM: d.cxM + 20, czM: d.czM - 10 });
  expect(moved.sommetsXZ![0]).toEqual([x + 20, z - 10]);
  const turned = editOuvrageGeometry(d, { angleDeg: d.angleDeg + 90 });
  expect(turned.sommetsXZ![0][0]).toBeCloseTo(d.cxM - (z - d.czM), 9);
  expect(turned.sommetsXZ![0][1]).toBeCloseTo(d.czM + (x - d.cxM), 9);
  const scaled = editOuvrageGeometry(d, { longueurM: d.longueurM / 2 });
  expect(scaled.sommetsXZ![0]).toEqual([(x + d.cxM) / 2, (z + d.czM) / 2]);
  expect(editOuvrageGeometry(d, { sommetsXZ: undefined }).sommetsXZ).toBeUndefined();
  expect(editOuvrageGeometry(d, { sommetsXZ: [[0, 0], [3, 4]] }).longueurM).toBe(5);
  expect(d.sommetsXZ![0]).toEqual([-358, 305]);
});
