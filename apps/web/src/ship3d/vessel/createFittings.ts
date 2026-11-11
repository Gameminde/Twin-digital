import * as THREE from "three";
import { HULL_PARAMS } from "./vesselConfig";
import { gunwalePoint, halfSection, profileDeck, xnOf } from "./hullMath";
import type { VesselMaterials } from "./materials";
import type { HullParams } from "./vesselTypes";

function addBox(
  parent: THREE.Object3D,
  mat: THREE.Material,
  name: string,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
  m.position.set(x, y, z);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Object3D,
  mat: THREE.Material,
  name: string,
  r: number,
  h: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, 0, rz);
  m.name = name;
  m.castShadow = true;
  parent.add(m);
  return m;
}

function makeBollard(mats: VesselMaterials): THREE.Group {
  const g = new THREE.Group();
  addCyl(g, mats.steel, "BOLLARD_POST", 0.004, 0.016, 0, 0.008, 0);
  addCyl(g, mats.steel, "BOLLARD_CAP", 0.0065, 0.005, 0, 0.016, 0, Math.PI / 2, 0);
  return g;
}

function makeRailing(
  start: THREE.Vector3,
  end: THREE.Vector3,
  mats: VesselMaterials,
  posts = 8,
): THREE.Group {
  const g = new THREE.Group();
  const h = 0.022;
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    const p = start.clone().lerp(end, t);
    addCyl(g, mats.steelDark, "RAIL_POST", 0.0012, h, p.x, p.y + h * 0.5, p.z);
  }
  const mid = start.clone().lerp(end, 0.5);
  const len = start.distanceTo(end);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.0016, 0.0016), mats.steel);
  rail.position.set(mid.x, mid.y + h, mid.z);
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  rail.rotation.y = -Math.atan2(dz, dx);
  rail.castShadow = true;
  g.add(rail);
  const rail2 = rail.clone();
  rail2.position.y = mid.y + h * 0.55;
  g.add(rail2);
  return g;
}

export function createFittings(mats: VesselMaterials, p: HullParams = HULL_PARAMS): THREE.Group {
  const group = new THREE.Group();
  group.name = "FITTINGS";

  const bowY = profileDeck(0.9, p);
  const sternY = profileDeck(-0.92, p);

  for (const side of [-1, 1] as const) {
    const hawse = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.014, 0.04, 14),
      mats.steelDark,
    );
    hawse.rotation.z = side * 0.55;
    hawse.rotation.x = 0.35;
    const sec = halfSection(1.78, 0.72, p);
    hawse.position.set(1.78, sec.y - 0.01, side * (sec.z - 0.01));
    hawse.name = side > 0 ? "HAWSE_STBD" : "HAWSE_PORT";
    hawse.castShadow = true;
    group.add(hawse);

    const shank = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.006, 0.008), mats.steel);
    shank.position.set(1.82, sec.y - 0.028, side * (sec.z + 0.004));
    shank.rotation.z = -0.4;
    shank.rotation.y = side * 0.2;
    shank.name = "ANCHOR_SHANK";
    shank.castShadow = true;
    group.add(shank);
    const fluke = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.004, 0.018), mats.steelDark);
    fluke.position.set(1.832, sec.y - 0.036, side * (sec.z + 0.006));
    fluke.castShadow = true;
    group.add(fluke);
  }

  const bollardXs = [1.72, 1.86, -1.78, -1.9];
  for (const x of bollardXs) {
    const y = profileDeck(xnOf(x, p), p);
    for (const side of [-1, 1] as const) {
      const g = gunwalePoint(x, side, p);
      const b = makeBollard(mats);
      b.position.set(x, y + 0.002, side * Math.max(Math.abs(g.z) - 0.035, 0.08));
      b.name = "BOLLARD";
      group.add(b);
    }
  }

  addBox(group, mats.steelDark, "WINCH_FWD", 0.055, 0.018, 0.04, 1.74, bowY + 0.012, 0.08);
  addCyl(group, mats.steel, "WINCH_DRUM_FWD", 0.012, 0.032, 1.74, bowY + 0.02, 0.08, Math.PI / 2, 0);
  addBox(group, mats.steelDark, "WINCH_FWD_2", 0.055, 0.018, 0.04, 1.74, bowY + 0.012, -0.08);
  addCyl(group, mats.steel, "WINCH_DRUM_FWD_2", 0.012, 0.032, 1.74, bowY + 0.02, -0.08, Math.PI / 2, 0);

  addBox(group, mats.steelDark, "WINCH_AFT", 0.05, 0.016, 0.038, -1.82, sternY + 0.012, 0.09);
  addCyl(group, mats.steel, "WINCH_DRUM_AFT", 0.011, 0.03, -1.82, sternY + 0.02, 0.09, Math.PI / 2, 0);
  addBox(group, mats.steelDark, "WINCH_AFT_2", 0.05, 0.016, 0.038, -1.82, sternY + 0.012, -0.09);
  addCyl(group, mats.steel, "WINCH_DRUM_AFT_2", 0.011, 0.03, -1.82, sternY + 0.02, -0.09, Math.PI / 2, 0);

  const fairXs = [1.9, -1.94];
  for (const x of fairXs) {
    const y = profileDeck(xnOf(x, p), p);
    for (const side of [-1, 1] as const) {
      const g = gunwalePoint(x, side, p);
      addBox(
        group,
        mats.steel,
        "FAIRLEAD",
        0.016,
        0.008,
        0.014,
        x,
        y + 0.006,
        side * Math.max(Math.abs(g.z) - 0.018, 0.05),
      );
    }
  }

  group.add(
    makeRailing(
      new THREE.Vector3(1.62, bowY, -0.18),
      new THREE.Vector3(1.93, profileDeck(0.96, p), -0.08),
      mats,
      6,
    ),
  );
  group.add(
    makeRailing(
      new THREE.Vector3(1.62, bowY, 0.18),
      new THREE.Vector3(1.93, profileDeck(0.96, p), 0.08),
      mats,
      6,
    ),
  );
  group.add(
    makeRailing(
      new THREE.Vector3(-1.72, sternY, -0.2),
      new THREE.Vector3(-1.96, profileDeck(-0.98, p), -0.12),
      mats,
      5,
    ),
  );
  group.add(
    makeRailing(
      new THREE.Vector3(-1.72, sternY, 0.2),
      new THREE.Vector3(-1.96, profileDeck(-0.98, p), 0.12),
      mats,
      5,
    ),
  );

  addBox(group, mats.steelDark, "MOORING_PLATFORM_FWD", 0.08, 0.006, 0.22, 1.8, bowY + 0.004, 0);
  addBox(group, mats.steelDark, "MOORING_PLATFORM_AFT", 0.07, 0.006, 0.2, -1.86, sternY + 0.004, 0);

  const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.09, 0.028), mats.steel);
  ladder.position.set(-0.86, profileDeck(-0.43, p) + 0.05, p.beam * 0.46);
  ladder.name = "ACCESS_LADDER";
  ladder.castShadow = true;
  group.add(ladder);

  addCyl(group, mats.navWhite, "STERN_LIGHT", 0.003, 0.006, -1.97, sternY + 0.04, 0);
  addCyl(group, mats.navWhite, "BOW_LIGHT", 0.003, 0.006, 1.94, bowY + 0.05, 0);

  addCyl(group, mats.steelDark, "JACKSTAFF", 0.002, 0.07, 1.95, bowY + 0.04, 0);
  addBox(group, mats.steelDark, "FORECASTLE_HOUSE", 0.07, 0.028, 0.055, 1.68, bowY + 0.016, 0);

  for (const side of [-1, 1] as const) {
    const bw = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.004), mats.steelDark);
    const g = gunwalePoint(1.78, side, p);
    bw.position.set(1.78, g.y + 0.01, g.z);
    bw.rotation.y = side * -0.15;
    bw.name = "FORECASTLE_BULWARK";
    bw.castShadow = true;
    group.add(bw);
  }

  return group;
}
