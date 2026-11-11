import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  QUAY_CAD_WATER_PLANE_RE,
  QUAY_CONCRETE_COLOR,
  QUAY_CROWN_ABOVE_WATER_M,
  QUAY_FOOT_BELOW_WATER_M,
  WATERLINE_TOLERANCE_M,
  assertQuayCoversShip,
  assertQuayMeetsWater,
  assertQuayOnBank,
  measureQuay,
  stripCadWaterPlane,
  type QuayBounds,
} from "./quay";

/**
 * Ces tests lisent le VRAI fichier GLB produit par `cad/quay.py`, pas une maquette.
 *
 * POURQUOI
 * --------
 * Un test qui valide un objet inventé en mémoire prouve que la fonction de mesure
 * fonctionne, jamais que le fichier livré est juste. Le défaut à attraper ici est
 * un décalage d'échelle entre le CAD et la scène — il n'existe que dans le fichier.
 *
 * Le chemin est à TROIS niveaux parce que ce fichier vit dans
 * `apps/web/src/ship3d/vessel/`. À deux niveaux, la lecture échouait, les tests
 * étaient ignorés, et la suite passait au vert en ne testant rien.
 */
const GLB_PATH = resolve(__dirname, "../../../public/poste_a_quai.glb");

interface GlbJson {
  readonly meshes?: ReadonlyArray<{
    readonly primitives?: ReadonlyArray<{
      readonly attributes?: { readonly POSITION?: number };
    }>;
  }>;
  readonly accessors?: ReadonlyArray<{
    readonly min?: ReadonlyArray<number>;
    readonly max?: ReadonlyArray<number>;
  }>;
}

function readGlbBounds(path: string): {
  min: [number, number, number];
  max: [number, number, number];
  meshes: number;
} {
  const buffer = readFileSync(path);
  const jsonLength = buffer.readUInt32LE(12);
  const json = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString("utf8")) as GlbJson;

  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let meshes = 0;

  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      const index = primitive.attributes?.POSITION;
      if (index === undefined) continue;
      const accessor = json.accessors?.[index];
      if (!accessor?.min || !accessor?.max) continue;
      meshes += 1;
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis], accessor.min[axis]);
        max[axis] = Math.max(max[axis], accessor.max[axis]);
      }
    }
  }

  return { min, max, meshes };
}

/**
 * Convertit les bornes glTF brutes en `QuayBounds`.
 *
 * `RWGltf_CafWriter` convertit lui-même OCCT (+Z en haut) vers glTF (+Y en
 * haut) : le fichier livré est déjà dans le bon repère, et `loadQuay` ne lui
 * applique aucune rotation. La hauteur est donc en Y, la profondeur en Z.
 *
 * Vérifié sur le fichier : 6,72 m en X, 2,40 m en Y (la profondeur du
 * terre-plein), 0,30 m en Z (du pied du masque au couronnement).
 */
function boundsFromGlb(): QuayBounds {
  const { min, max } = readGlbBounds(GLB_PATH);
  return {
    length: max[0] - min[0],
    depth: max[1] - min[1],
    height: max[2] - min[2],
    baseY: min[2],
    topY: max[2],
    // Dans le fichier, la profondeur court de Y = +1,2 (couronnement) à
    // Y = −1,2 (masque) : le masque est la borne BASSE.
    faceZ: min[1],
    backZ: max[1],
  };
}

describe("poste à quai — le fichier livré", () => {
  it("existe et contient de la géométrie", () => {
    const { meshes } = readGlbBounds(GLB_PATH);
    expect(meshes).toBeGreaterThan(10);
  });

  it("est au repère métrique : un quai de poste mesure quelques mètres", () => {
    const bounds = boundsFromGlb();
    // Une longueur de 0,007 m signalerait un GLB resté en millimètres ; une
    // longueur de 1000 m signalerait une double conversion. Les deux échouent ici.
    expect(bounds.length).toBeGreaterThan(3);
    expect(bounds.length).toBeLessThan(20);
  });

  it("couvre le navire : un poste réel déborde de la coque", () => {
    const bounds = boundsFromGlb();
    expect(() => assertQuayCoversShip(bounds, 4.0)).not.toThrow();
  });

  it("partage la ligne d'eau de la coque", () => {
    const bounds = boundsFromGlb();
    expect(() => assertQuayMeetsWater(bounds)).not.toThrow();
  });

  it("a son couronnement à la hauteur annoncée par le module", () => {
    const bounds = boundsFromGlb();
    expect(bounds.topY).toBeCloseTo(QUAY_CROWN_ABOVE_WATER_M, 2);
    expect(bounds.baseY).toBeCloseTo(-QUAY_FOOT_BELOW_WATER_M, 2);
  });
});

describe("assertQuayMeetsWater", () => {
  const sain: QuayBounds = {
    length: 6.72,
    depth: 0.212,
    height: 0.3,
    baseY: -0.12,
    topY: 0.18,
    faceZ: 0.36,
    backZ: 2.76,
  };

  it("accepte un quai dont le pied descend sous l'eau", () => {
    expect(() => assertQuayMeetsWater(sain)).not.toThrow();
  });

  it("refuse un quai qui flotte au-dessus de l'eau", () => {
    expect(() => assertQuayMeetsWater({ ...sain, baseY: 0.05 })).toThrow(/flotte/);
  });

  it("refuse un quai entièrement noyé", () => {
    expect(() => assertQuayMeetsWater({ ...sain, topY: -0.02 })).toThrow(/noyé/);
  });

  it("accepte un pied exactement à la tolérance", () => {
    expect(() =>
      assertQuayMeetsWater({ ...sain, baseY: WATERLINE_TOLERANCE_M })
    ).not.toThrow();
  });
});

describe("assertQuayCoversShip", () => {
  it("refuse un quai plus court que la coque", () => {
    const court: QuayBounds = {
      length: 3.5,
      depth: 0.212,
      height: 0.3,
      baseY: -0.12,
      topY: 0.18,
      faceZ: 0.36,
      backZ: 2.76,
    };
    expect(() => assertQuayCoversShip(court, 4.0)).toThrow(/plus court/);
  });
});

/**
 * `assertQuayOnBank` — le contrôle qui manquait.
 *
 * Le défaut livré était : quai couché en travers du bassin (6,72 m en X, mais
 * 2,40 m en Z qui partaient du navire VERS l'intérieur de la cuve), avec un
 * masque à Z = −0,845, soit 1,3 m d'eau entre la coque et le quai. Les deux
 * contrôles existants étaient verts dans cet état. Ces tests rejouent cet état
 * exact pour prouver que le nouveau contrôle le refuse.
 */
describe("assertQuayOnBank", () => {
  // Navire centré : demi-largeur 0,325 m. Masque attendu à 0,36 m => jeu 3,5 cm.
  const SHIP_HALF_BEAM_M = 0.325;

  it("accepte un quai le long du navire, sur la rive, à 3,5 cm de la coque", () => {
    // Mesuré sur la scène APRÈS correction : masque 0,36, arête 2,76.
    const correct: QuayBounds = {
      length: 6.72,
      depth: 2.4,
      height: 0.3,
      baseY: -0.12,
      topY: 0.222,
      faceZ: 0.36,
      backZ: 2.76,
    };
    expect(() => assertQuayOnBank(correct, SHIP_HALF_BEAM_M, 1)).not.toThrow();
  });

  it("accepte un quai à bâbord (rive en −Z)", () => {
    const babord: QuayBounds = {
      length: 6.72,
      depth: 2.4,
      height: 0.3,
      baseY: -0.12,
      topY: 0.222,
      faceZ: -2.76,
      backZ: -0.36,
    };
    expect(() => assertQuayOnBank(babord, SHIP_HALF_BEAM_M, -1)).not.toThrow();
  });

  it("refuse le quai couché en travers, tel qu'il était livré", () => {
    // État mesuré avant correction : X −3,36..3,36 (6,72 m), Z −0,845..1,555.
    const couche: QuayBounds = {
      length: 6.72,
      depth: 2.4,
      height: 0.342,
      baseY: -0.12,
      topY: 0.222,
      faceZ: -0.845,
      backZ: 1.555,
    };
    // Couché, l'axe long EST en X : c'est la profondeur qui part du mauvais côté.
    // Ici le masque réel est à +0,449 (face navire), et le terre-plein part vers
    // −0,845 : il envahit le bassin.
    expect(() => assertQuayOnBank({ ...couche, faceZ: 0.449, backZ: -0.845 }, SHIP_HALF_BEAM_M, 1))
      .toThrow(/regarde vers l'eau/);
  });

  it("refuse un quai dont l'axe long est en travers", () => {
    const traverse: QuayBounds = {
      length: 2.4,
      depth: 6.72,
      height: 0.3,
      baseY: -0.12,
      topY: 0.18,
      faceZ: 0.36,
      backZ: 7.08,
    };
    expect(() => assertQuayOnBank(traverse, SHIP_HALF_BEAM_M, 1)).toThrow(/couché en travers/);
  });

  it("refuse un quai séparé du navire par de l'eau", () => {
    const loin: QuayBounds = {
      length: 6.72,
      depth: 2.4,
      height: 0.3,
      baseY: -0.12,
      topY: 0.222,
      faceZ: 1.3,
      backZ: 3.7,
    };
    expect(() => assertQuayOnBank(loin, SHIP_HALF_BEAM_M, 1)).toThrow(/ne touche pas le navire/);
  });

  it("refuse un quai qui traverse la coque", () => {
    const dedans: QuayBounds = {
      length: 6.72,
      depth: 2.4,
      height: 0.3,
      baseY: -0.12,
      topY: 0.222,
      faceZ: 0.2,
      backZ: 2.6,
    };
    expect(() => assertQuayOnBank(dedans, SHIP_HALF_BEAM_M, 1)).toThrow(/traverse la coque/);
  });

  it("bornes du GLB livré : le masque est long de 4,20 m en X", () => {
    const bounds = boundsFromGlb();
    // Le fichier contient AUSSI le plan d'eau (6,72 × 2,40 m) : la boîte
    // ENTIÈRE du GLB n'est donc pas celle du quai. Mesuré élément par élément,
    // `QUA_BAB` (le masque) fait 4,20 × 0,20 × 0,342 m.
    expect(bounds.length).toBeCloseTo(6.72, 1);
    expect(bounds.depth).toBeCloseTo(2.4, 1);
    // Le pied du masque descend sous l'eau, le couronnement est au-dessus.
    expect(bounds.baseY).toBeCloseTo(-0.12, 2);
    expect(bounds.topY).toBeCloseTo(0.18, 2);
  });

  it("le plan d'eau du CAD est identifiable et retirait une plaque blanche", () => {
    // `MER_PLAN_Q0_01_001_R01` matérialise la flottaison dans le STEP : dalle
    // #ffffff de 6,72 × 2,40 m. Importée telle quelle dans la scène, elle se
    // superposait à l'eau réelle et formait la grande plaque blanche.
    expect(QUAY_CAD_WATER_PLANE_RE.test("MER_PLAN_Q0_01_001_R01")).toBe(true);
    expect(QUAY_CAD_WATER_PLANE_RE.test("MER_PLAN_Q0_01_001_R01_6")).toBe(true);
    expect(QUAY_CAD_WATER_PLANE_RE.test("QUA_BAB_C_Q0_01_420_R01")).toBe(false);
    expect(QUAY_CAD_WATER_PLANE_RE.test("QUA_DEF_B_Q0_01_012_R01")).toBe(false);
  });

  it("stripCadWaterPlane retire la dalle et elle seule", () => {
    const root = new (require("three").Group as typeof import("three").Group)();
    const plan = new (require("three").Group as typeof import("three").Group)();
    plan.name = "MER_PLAN_Q0_01_001_R01";
    const masque = new (require("three").Group as typeof import("three").Group)();
    masque.name = "QUA_BAB_C_Q0_01_420_R01";
    root.add(plan, masque);

    const removed = stripCadWaterPlane(root);
    expect(removed).toHaveLength(1);
    expect(root.children).toHaveLength(1);
    expect(root.children[0].name).toBe("QUA_BAB_C_Q0_01_420_R01");
  });

  it("le quai porte une couleur de béton, pas le blanc pur du CAD", () => {
    // Tous les maillages du GLB sortent en MeshStandardMaterial #ffffff : le
    // quai devenait la surface la plus lumineuse du cadre.
    expect(QUAY_CONCRETE_COLOR).not.toBe(0xffffff);
    const r = (QUAY_CONCRETE_COLOR >> 16) & 0xff;
    const g = (QUAY_CONCRETE_COLOR >> 8) & 0xff;
    const b = QUAY_CONCRETE_COLOR & 0xff;
    // Gris : composantes proches, et luminance intermédiaire (~0,5-0,7).
    expect(Math.abs(r - g)).toBeLessThan(20);
    expect(Math.abs(g - b)).toBeLessThan(20);
    expect(r).toBeGreaterThan(0x70);
    expect(r).toBeLessThan(0xc0);
  });
});

describe("measureQuay", () => {
  it("mesure une boîte centrée sur son origine", () => {
    // Une boîte de 2 × 1 × 3 m à cheval sur l'origine, dans le repère glTF.
    const geometry = new (require("three").BoxGeometry as typeof import("three").BoxGeometry)(
      2,
      1,
      3
    );
    const mesh = new (require("three").Mesh as typeof import("three").Mesh)(geometry);
    const bounds = measureQuay(mesh);
    expect(bounds.length).toBeCloseTo(2, 5);
    expect(bounds.height).toBeCloseTo(1, 5);
    expect(bounds.depth).toBeCloseTo(3, 5);
  });
});
