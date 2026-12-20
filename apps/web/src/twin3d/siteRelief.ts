import * as THREE from "three";
import { coteLevee, type SiteTerrain } from "../spatial/domain2dCatalog";

const profond = new THREE.Color("#114374");
const moyen = new THREE.Color("#008cad");
const faible = new THREE.Color("#74d8be");
const plage = new THREE.Color("#ecd69f");
const haut = new THREE.Color("#708749");

export function couleurRelief(out: THREE.Color, cote: number, site: SiteTerrain) {
  const { min_zh_m, max_zh_m } = site.reference;
  if (cote >= 0) return out.copy(plage).lerp(haut, Math.min(1, cote / Math.max(0.01, max_zh_m)));
  const t = Math.min(1, cote / min_zh_m);
  return t < 0.5 ? out.copy(faible).lerp(moyen, 2*t) : out.copy(moyen).lerp(profond, 2*t-1);
}

// Fermeture graphique de la tranche, sans extrapoler le levé au-delà des bords.
export function trancheRelief(surface: THREE.BufferAttribute, nx: number, nz: number, minimum: number) {
  const indices: number[] = [];
  for (let x = 0; x < nx; x++) indices.push(x);
  for (let z = 0; z < nz; z++) indices.push(z * (nx + 1) + nx);
  for (let x = nx; x > 0; x--) indices.push(nz * (nx + 1) + x);
  for (let z = nz; z > 0; z--) indices.push(z * (nx + 1));
  const vertices: number[] = [], faces: number[] = [];
  for (const [i, id] of indices.entries()) {
    const x = surface.getX(id), z = surface.getZ(id);
    vertices.push(x, surface.getY(id), z, x, minimum, z);
    const a = 2*i, b = 2*((i+1) % indices.length);
    faces.push(a, a+1, b, b, a+1, b+1);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geom.setIndex(faces);
  const mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ color: "#344855", side: THREE.DoubleSide }));
  mesh.name = "SITE_SECTION_EDGE";
  return mesh;
}

export function coupeTerrain(site: SiteTerrain, x: number) {
  const { nz, longueur_m } = site.reference;
  const pts = Array.from({ length: nz }, (_, i) => {
    const z = (i / (nz - 1) - 0.5) * longueur_m;
    return new THREE.Vector3(x, coteLevee(site, x, z) + 0.15, z);
  });
  const group = new THREE.Group();
  group.name = "SITE_SECTION_X";
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: "#ffb82d", depthTest: false }));
  const ends = new THREE.Points(new THREE.BufferGeometry().setFromPoints([pts[0], pts[nz-1]]),
    new THREE.PointsMaterial({ color: "#ffb82d", size: 6, sizeAttenuation: false, depthTest: false }));
  line.renderOrder = ends.renderOrder = 6;
  group.add(line, ends);
  return group;
}
