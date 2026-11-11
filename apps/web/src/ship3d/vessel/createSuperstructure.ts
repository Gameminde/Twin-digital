import * as THREE from "three";
import { HULL_PARAMS } from "./vesselConfig";
import { profileDeck } from "./hullMath";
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
  rTop: number,
  rBot: number,
  h: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  rz = 0,
  radial = 16,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, radial), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, 0, rz);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Chamfered accommodation/bridge block for a less boxy silhouette. */
function addChamferedBlock(
  parent: THREE.Object3D,
  mat: THREE.Material,
  name: string,
  sx: number,
  sy: number,
  sz: number,
  chamfer: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const hx = sx * 0.5;
  const hz = sz * 0.5;
  const c = Math.min(chamfer, hx * 0.45, hz * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hx + c, -hz);
  shape.lineTo(hx - c, -hz);
  shape.lineTo(hx, -hz + c);
  shape.lineTo(hx, hz - c);
  shape.lineTo(hx - c, hz);
  shape.lineTo(-hx + c, hz);
  shape.lineTo(-hx, hz - c);
  shape.lineTo(-hx, -hz + c);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: sy,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0018,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -sy * 0.5, 0);

  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function windowStrip(
  parent: THREE.Object3D,
  mats: VesselMaterials,
  name: string,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
): void {
  const glass = addBox(parent, mats.window, name, sx, sy, sz, x, y, z);
  glass.castShadow = false;
}

function addBalcony(
  parent: THREE.Object3D,
  mats: VesselMaterials,
  x: number,
  y: number,
  widthX: number,
  widthZ: number,
): void {
  addBox(parent, mats.superstructureDark, "BALCONY_DECK", widthX, 0.004, widthZ, x, y, 0);
  for (const side of [-1, 1] as const) {
    addBox(parent, mats.steelDark, "BALCONY_RAIL", widthX, 0.003, 0.002, x, y + 0.012, side * widthZ * 0.5);
    for (let i = 0; i < 6; i++) {
      const px = x - widthX * 0.44 + (i / 5) * widthX * 0.88;
      addCyl(parent, mats.steelDark, "BALCONY_POST", 0.001, 0.001, 0.013, px, y + 0.0065, side * widthZ * 0.5);
    }
  }
}

export function createSuperstructure(
  mats: VesselMaterials,
  p: HullParams = HULL_PARAMS,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "SUPERSTRUCTURE";

  const cx = -1.055;
  const deckY = profileDeck(-0.53, p) + 0.004;

  // Machinery/accommodation pedestal with layered setbacks.
  addChamferedBlock(group, mats.superstructureDark, "HOUSE_BASE", 0.34, 0.030, 0.43, 0.018, cx, deckY + 0.015, 0);

  const levels = [
    { h: 0.030, sx: 0.315, sz: 0.395, dx: -0.006 },
    { h: 0.030, sx: 0.300, sz: 0.375, dx: 0.000 },
    { h: 0.030, sx: 0.285, sz: 0.350, dx: 0.008 },
    { h: 0.030, sx: 0.270, sz: 0.325, dx: 0.014 },
    { h: 0.030, sx: 0.255, sz: 0.300, dx: 0.020 },
  ];

  let levelBase = deckY + 0.046;
  levels.forEach((lv, i) => {
    const y = levelBase + i * 0.031;
    addChamferedBlock(
      group,
      i % 2 === 0 ? mats.superstructure : mats.superstructureDark,
      `HOUSE_LEVEL_${i + 1}`,
      lv.sx,
      lv.h,
      lv.sz,
      0.014,
      cx + lv.dx,
      y,
      0,
    );

    // Continuous dark glazing bands make the accommodation block read as a real ship.
    windowStrip(group, mats, `WINDOW_BAND_FWD_${i}`, cx + lv.dx + lv.sx * 0.502, y + 0.002, 0, 0.004, 0.011, lv.sz * 0.76);
    windowStrip(group, mats, `WINDOW_BAND_STBD_${i}`, cx + lv.dx, y + 0.002, lv.sz * 0.502, lv.sx * 0.72, 0.010, 0.004);
    windowStrip(group, mats, `WINDOW_BAND_PORT_${i}`, cx + lv.dx, y + 0.002, -lv.sz * 0.502, lv.sx * 0.72, 0.010, 0.004);

    if (i === 1 || i === 3) addBalcony(group, mats, cx + lv.dx, y + lv.h * 0.54, lv.sx * 1.02, lv.sz * 1.05);
  });

  // Bridge deck: wider, forward-projecting and visually distinct.
  const bridgeY = levelBase + levels.length * 0.031 + 0.008;
  const bridgeX = cx + 0.038;
  addChamferedBlock(group, mats.superstructure, "BRIDGE", 0.245, 0.036, 0.345, 0.026, bridgeX, bridgeY, 0);

  // Continuous wraparound bridge glazing.
  windowStrip(group, mats, "BRIDGE_GLASS_FWD", bridgeX + 0.124, bridgeY + 0.004, 0, 0.004, 0.017, 0.285);
  windowStrip(group, mats, "BRIDGE_GLASS_STBD", bridgeX + 0.015, bridgeY + 0.004, 0.174, 0.185, 0.016, 0.004);
  windowStrip(group, mats, "BRIDGE_GLASS_PORT", bridgeX + 0.015, bridgeY + 0.004, -0.174, 0.185, 0.016, 0.004);

  // Bridge wings extend almost to the ship sides.
  for (const side of [-1, 1] as const) {
    addChamferedBlock(
      group,
      mats.superstructure,
      side > 0 ? "BRIDGE_WING_STBD" : "BRIDGE_WING_PORT",
      0.095,
      0.020,
      0.120,
      0.010,
      bridgeX + 0.035,
      bridgeY + 0.004,
      side * 0.223,
    );
    windowStrip(
      group,
      mats,
      "BRIDGE_WING_GLASS",
      bridgeX + 0.084,
      bridgeY + 0.005,
      side * 0.223,
      0.004,
      0.012,
      0.085,
    );
    addBox(group, mats.steelDark, "WING_RAIL", 0.090, 0.003, 0.003, bridgeX + 0.035, bridgeY + 0.019, side * 0.282);
  }

  // Roof / navigation deck.
  addChamferedBlock(group, mats.superstructureDark, "BRIDGE_ROOF", 0.215, 0.012, 0.315, 0.020, bridgeX - 0.005, bridgeY + 0.026, 0);

  const mastBase = bridgeY + 0.032;
  addCyl(group, mats.steel, "MAIN_MAST", 0.0045, 0.0075, 0.145, bridgeX - 0.010, mastBase + 0.0725, 0);
  addBox(group, mats.steelDark, "YARDARM_LOWER", 0.008, 0.004, 0.155, bridgeX - 0.010, mastBase + 0.070, 0);
  addBox(group, mats.steelDark, "YARDARM_UPPER", 0.006, 0.003, 0.105, bridgeX - 0.010, mastBase + 0.105, 0);

  // Twin radar scanners.
  for (const [dy, len] of [[0.082, 0.070], [0.116, 0.052]] as const) {
    const scanner = addBox(group, mats.steel, "RADAR_SCANNER", 0.010, 0.005, len, bridgeX - 0.010, mastBase + dy, 0);
    scanner.rotation.y = 0.12;
  }

  // Satcom domes.
  for (const side of [-1, 1] as const) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.014, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), mats.superstructure);
    dome.position.set(bridgeX - 0.060, bridgeY + 0.048, side * 0.070);
    dome.name = side > 0 ? "SAT_DOME_STBD" : "SAT_DOME_PORT";
    dome.castShadow = true;
    group.add(dome);
  }

  // Funnel: tapered octagonal body rather than a rectangular box.
  const funnelX = cx - 0.125;
  const funnelY = deckY + 0.155;
  const funnel = addCyl(group, mats.funnel, "FUNNEL", 0.041, 0.052, 0.115, funnelX, funnelY, 0, 0, 0.10, 10);
  funnel.scale.z = 0.90;
  addCyl(group, mats.funnelTop, "FUNNEL_CAP", 0.039, 0.043, 0.020, funnelX - 0.006, funnelY + 0.064, 0, 0, 0.10, 10);
  addCyl(group, mats.steelDark, "UPTAKE_1", 0.0075, 0.0075, 0.034, funnelX - 0.010, funnelY + 0.077, 0.012);
  addCyl(group, mats.steelDark, "UPTAKE_2", 0.0065, 0.0065, 0.030, funnelX + 0.008, funnelY + 0.075, -0.012);

  // Lifeboats and davits.
  for (const side of [-1, 1] as const) {
    const boat = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.058, 5, 10), mats.lifeboat);
    boat.rotation.z = Math.PI / 2;
    boat.position.set(cx - 0.015, deckY + 0.060, side * 0.215);
    boat.name = side > 0 ? "LIFEBOAT_STBD" : "LIFEBOAT_PORT";
    boat.castShadow = true;
    group.add(boat);

    addBox(group, mats.steel, "DAVIT_ARM", 0.060, 0.005, 0.005, cx - 0.015, deckY + 0.080, side * 0.215);
    addCyl(group, mats.steelDark, "DAVIT_POST", 0.003, 0.003, 0.040, cx + 0.015, deckY + 0.066, side * 0.215);
  }

  // Navigation lights.
  addBox(group, mats.navRed, "NAV_PORT", 0.006, 0.006, 0.006, bridgeX + 0.015, bridgeY + 0.018, -0.285);
  addBox(group, mats.navGreen, "NAV_STBD", 0.006, 0.006, 0.006, bridgeX + 0.015, bridgeY + 0.018, 0.285);
  addBox(group, mats.navWhite, "NAV_STEAMING", 0.005, 0.005, 0.005, bridgeX - 0.010, mastBase + 0.145, 0);

  return group;
}
