import { Geodesic } from "geographiclib-geodesic";
import catalog from "./catalog.json";

export { catalog };
export type Position = { lat: number; lon: number };
export type Sheet = typeof catalog.sheets[number];
export type Frame = { center: Position; width: number; height: number; bearing: number };
export type LocalPoint = [number, number];
export type SiteFeature = {
  kind: "building" | "coast" | "pier";
  height: number | null;
  rings: LocalPoint[][];
};
export type SiteContext = {
  frame: Frame;
  edition: string;
  satellite: string;
  grid: number;
  surface: [number, number, number][];
  objects: SiteFeature[];
  hydraulic_ready: false;
};
const geo = Geodesic.WGS84;
const names: Record<string, string> = {
  arzew: "Arzew", benihaoua: "Béni Haoua", larhat: "Larhat", bouismail: "Bou Ismaïl",
  alger: "Alger", djendjen: "Djen Djen",
};

// The wave catalog's configured port is a search seed, not a survey monument.
export const stations = catalog.sites.map(s => ({
  ...s, name: names[s.id],
  port: s.id === "djendjen" ? { lat: 36.82387, lon: 5.8898 } : null,
})).sort((a,b) => a.anchor.lon - b.anchor.lon);
export type Station = typeof stations[number];
export const pilot = stations.find(s => s.id === "djendjen")!;

export function initialFrame(site: Station): Frame {
  return { center: site.port ?? site.anchor, width: 3000, height: site.port ? 3000 : 2000, bearing: 0 };
}

export function distanceKm(a: Position, b: Position) {
  return geo.Inverse(a.lat, a.lon, b.lat, b.lon).s12! / 1000;
}

export function worldPoint(frame: Frame, [x,z]: LocalPoint): LocalPoint {
  const {center, bearing} = frame;
  const p = geo.Direct(center.lat, center.lon, bearing + Math.atan2(x,-z)*180/Math.PI, Math.hypot(x,z));
  return [p.lon2!, p.lat2!];
}

// WGS84 direct geodesics from the origin. Clockwise rotation of the top edge's
// outward normal from true north. GeoJSON exterior ring is counterclockwise.
export function footprint({ center, width, height, bearing }: Frame): Position[] {
  const diagonal = Math.hypot(width, height) / 2;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x,y]) => {
    const azimuth = bearing + Math.atan2(x * width, y * height) * 180 / Math.PI;
    const p = geo.Direct(center.lat, center.lon, azimuth, diagonal);
    return { lat: p.lat2!, lon: p.lon2! };
  });
}

export function limits(sheet: Sheet) {
  const n = 2 ** sheet.z;
  const lat = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2*y/n))) * 180 / Math.PI;
  return {
    west: sheet.x * 360/n - 180, east: (sheet.x + sheet.cols) * 360/n - 180,
    north: lat(sheet.y), south: lat(sheet.y + sheet.rows),
  };
}

export function withinSheet(points: Position[], sheet: Sheet) {
  const { west, east, north, south } = limits(sheet);
  return points.every(p => p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north);
}

export function validateFrame(frame: Frame) {
  const { center, width, height, bearing } = frame;
  if (![center.lat, center.lon, width, height, bearing].every(Number.isFinite)) return "Valeur manquante ou invalide.";
  if (width < 40 || height < 40 || width > 5000 || height > 5000) return "Longueurs admises : 40 à 5 000 m.";
  if (bearing < 0 || bearing >= 360) return "Orientation : de 0° à moins de 360°.";
  const region = catalog.sheets[0];
  if (!withinSheet([center], region) || !withinSheet(footprint(frame), region)) return "Emprise hors de la carte régionale.";
  return null;
}

export function toGeoJson(site: Station, frame: Frame) {
  const error = validateFrame(frame);
  if (error) throw new RangeError(error);
  const coords = (p: Position) => [p.lon, p.lat];
  const ring = footprint(frame).map(coords);
  const point = (role: string, p: Position, source: string) => ({
    type: "Feature", properties: { role, source, site_catalogue: site.id },
    geometry: { type: "Point", coordinates: coords(p) },
  });
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          role: "emprise_exploratoire", version: 1, site_catalogue: site.id,
          centre_lon: frame.center.lon, centre_lat: frame.center.lat,
          largeur_m: frame.width, hauteur_m: frame.height,
          azimut_haut_deg_nord_vrai: frame.bearing, rattachement_verifie: false,
          houle_affectee: false, edition_cartographique: catalog.edition,
        },
        geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] },
      },
      ...(site.port ? [point("port_indicatif", site.port, "OpenStreetMap W250465184 via Mapcarta")] : []),
      point("repere_catalogue", site.anchor, "sites_v2_joint.configured_port"),
      point("maille_houle", site.wave, catalog.dataset),
    ],
  };
}
