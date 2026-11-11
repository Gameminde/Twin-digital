import * as THREE from "three";
import { HULL_PARAMS } from "./vesselConfig";
import { profileKeel } from "./hullMath";
import type { VesselMaterials } from "./materials";
import type { HullParams } from "./vesselTypes";

function makePropeller(mats: VesselMaterials, diameter: number): THREE.Group {
  const g = new THREE.Group();
  g.name = "PROPELLER";
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(diameter * 0.09, diameter * 0.11, diameter * 0.16, 14),
    mats.propeller,
  );
  hub.rotation.z = Math.PI / 2;
  hub.castShadow = true;
  g.add(hub);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(diameter * 0.09, 12, 8), mats.propeller);
  cap.position.x = diameter * 0.08;
  cap.scale.set(1.3, 0.8, 0.8);
  g.add(cap);

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.quadraticCurveTo(diameter * 0.12, diameter * 0.08, diameter * 0.08, diameter * 0.38);
  bladeShape.quadraticCurveTo(0.0, diameter * 0.42, -diameter * 0.05, diameter * 0.3);
  bladeShape.quadraticCurveTo(-diameter * 0.04, diameter * 0.12, 0, 0);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: diameter * 0.018,
    bevelEnabled: true,
    bevelThickness: diameter * 0.006,
    bevelSize: diameter * 0.006,
    bevelSegments: 2,
  });
  bladeGeo.translate(0, 0, -diameter * 0.009);

  for (let i = 0; i < 5; i++) {
    const blade = new THREE.Mesh(bladeGeo, mats.propeller);
    blade.rotation.x = (i * Math.PI * 2) / 5;
    blade.rotation.y = 0.35;
    blade.castShadow = true;
    blade.name = `BLADE_${i}`;
    g.add(blade);
  }
  return g;
}

export function createPropulsion(
  mats: VesselMaterials,
  p: HullParams = HULL_PARAMS,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "PROPULSION";

  const diameter = 0.09;
  const propX = -1.88;
  const propY = -p.draft + diameter * 0.55;

  const skeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.018), mats.rudder);
  skeg.position.set(-1.72, profileKeel(-0.86, p) + 0.012, 0);
  skeg.name = "SKEG";
  skeg.castShadow = true;
  group.add(skeg);

  const boss = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.022, 0.16, 12),
    mats.steelDark,
  );
  boss.rotation.z = Math.PI / 2;
  boss.position.set(-1.78, propY, 0);
  boss.name = "SHAFT_BOSSING";
  boss.castShadow = true;
  group.add(boss);

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.007, 0.007, 0.12, 10),
    mats.steel,
  );
  shaft.rotation.z = Math.PI / 2;
  shaft.position.set(-1.84, propY, 0);
  shaft.name = "SHAFT";
  group.add(shaft);

  const prop = makePropeller(mats, diameter);
  prop.position.set(propX, propY, 0);
  group.add(prop);

  const rudderShape = new THREE.Shape();
  rudderShape.moveTo(0.02, -0.042);
  rudderShape.lineTo(0.018, 0.038);
  rudderShape.lineTo(-0.012, 0.042);
  rudderShape.quadraticCurveTo(-0.024, 0.0, -0.01, -0.042);
  rudderShape.closePath();
  const rudderGeo = new THREE.ExtrudeGeometry(rudderShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  rudderGeo.translate(0, 0, -0.004);
  rudderGeo.rotateY(Math.PI / 2);
  const rudder = new THREE.Mesh(rudderGeo, mats.rudder);
  rudder.position.set(-1.955, propY + 0.008, 0);
  rudder.name = "RUDDER";
  rudder.castShadow = true;
  group.add(rudder);

  const rudderStock = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.06, 8),
    mats.steel,
  );
  rudderStock.position.set(-1.955, propY + 0.055, 0);
  rudderStock.name = "RUDDER_STOCK";
  group.add(rudderStock);

  const horn = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.007), mats.rudder);
  horn.position.set(-1.94, propY + 0.03, 0);
  horn.name = "RUDDER_HORN";
  group.add(horn);

  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, 0.05), mats.steelDark);
  bracket.position.set(-1.8, propY + 0.02, 0);
  bracket.rotation.x = 0;
  bracket.name = "A_BRACKET";
  group.add(bracket);

  return group;
}
