import { describe, expect, it } from "vitest";
import source from "../../../../../data/houle/sites_v2_joint.json";
import {
  catalog, distanceKm, footprint, initialFrame, limits, pilot, stations, toGeoJson, validateFrame, withinSheet, worldPoint,
} from "./atlas.js";

describe("Cadrage côtier 1:1", () => {
  const frame = { ...initialFrame(pilot), height: 2000 };
  it("retrouve les quatre coins depuis X à droite, Z vers le bas du plan orienté", () => {
    for (const bearing of [0, 33, 90, 278]) {
      const f = { ...frame, bearing };
      const corners = footprint(f);
      for (const [i,[x,z]] of [[-1500,1000],[1500,1000],[1500,-1000],[-1500,-1000]].entries()) {
        const [lon,lat] = worldPoint(f,[x,z]);
        expect(distanceKm({lat,lon},corners[i])).toBeLessThan(1e-8);
      }
    }
  });
  it("conserve les six points et cellules du catalogue, couverts au niveau local", () => {
    expect(stations).toHaveLength(6);
    expect(catalog.dataset).toBe(source.dataset_id);
    for (const site of stations) {
      const original = Object.values(source.sites).find(s => s.site_id === site.id)!;
      expect(site.anchor).toEqual(original.configured_port);
      expect(site.wave).toEqual(original.selected_point);
      expect(site.name).toBeTruthy();
      const points = [site.anchor, site.wave, ...footprint(initialFrame(site))];
      expect(catalog.sheets.some(s => s.z === 12 && withinSheet(points, s))).toBe(true);
    }
    expect(withinSheet(footprint(initialFrame(pilot)), catalog.sheets.find(s => s.id === "port")!)).toBe(true);
  });

  it("distingue le repère portuaire de Djen Djen du point de recherche et de la maille", () => {
    expect(frame.center).toEqual({ lat: 36.82387, lon: 5.8898 });
    expect(distanceKm(frame.center, pilot.anchor)).toBeCloseTo(10.697, 2);
    expect(distanceKm(frame.center, pilot.wave)).toBeCloseTo(12.915, 2);
    expect(pilot.wave.dist_km).toBeCloseTo(4.188, 2);
    expect(stations.filter(s => s.port)).toEqual([pilot]);
  });

  it("construit les côtés en mètres et tourne le haut vers l'est à 90°", () => {
    const [sw, se, ne] = footprint(frame);
    expect(distanceKm(sw, se) * 1000).toBeCloseTo(3000, 3);
    expect(distanceKm(se, ne) * 1000).toBeCloseTo(2000, 3);
    expect(sw.lat).toBeLessThan(frame.center.lat);
    expect(sw.lon).toBeLessThan(frame.center.lon);
    const [nw, , rotated] = footprint({ ...frame, bearing: 90 });
    expect(nw.lat).toBeGreaterThan(frame.center.lat);
    expect(rotated.lon).toBeGreaterThan(frame.center.lon);
    expect(rotated.lat).toBeLessThan(frame.center.lat);
    expect(distanceKm(nw, frame.center)).toBeCloseTo(Math.hypot(1.5, 1), 7);
  });

  it("exporte longitude puis latitude, anneau fermé direct, sans affectation hydraulique", () => {
    const { features } = toGeoJson(pilot, { ...frame, bearing: 37 });
    expect(features.map(f => f.properties.role)).toEqual([
      "emprise_exploratoire", "port_indicatif", "repere_catalogue", "maille_houle",
    ]);
    expect(features[0].properties).toMatchObject({ rattachement_verifie: false, houle_affectee: false });
    expect(features[1].geometry.coordinates).toEqual([5.8898, 36.82387]);
    const [ring] = features[0].geometry.coordinates as number[][][];
    expect(ring).toHaveLength(5);
    expect(ring[0]).toEqual(ring[4]);
    expect(ring.slice(1).reduce((a,[x,y],i) => a + ring[i][0] * y - x * ring[i][1], 0)).toBeGreaterThan(0);
    expect(toGeoJson(stations[0], initialFrame(stations[0])).features).toHaveLength(3);
  });

  it("refuse les valeurs non finies, tailles, rotations et sommets hors limites", () => {
    expect(validateFrame({ ...frame, width: 40, height: 5000, bearing: 359.9 })).toBeNull();
    for (const change of [
      { width: NaN }, { height: Infinity }, { height: 39 }, { width: 5001 }, { bearing: -1 }, { bearing: 360 },
      { center: { lat: 36, lon: limits(catalog.sheets[0]).west } },
      { center: { lat: 0, lon: 0 } },
    ]) {
      expect(() => toGeoJson(pilot, { ...frame, ...change })).toThrow(RangeError);
    }
  });
});
