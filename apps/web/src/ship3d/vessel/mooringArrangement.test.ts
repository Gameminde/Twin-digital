import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import {
  assertSitsOnDeck,
  measureMooring,
  measureThroughHullDepth,
} from "./mooringArrangement";
import { HULL_PARAMS } from "./vesselConfig";

/**
 * Ces tests chargent le VRAI `amarrage_navire.glb`, pas une géométrie inventée.
 *
 * C'est le même choix que `verifyCadHull.mjs` pour la coque, et pour la même
 * raison : une suite qui ne charge jamais le fichier ne prouve rien sur le
 * fichier. Elle prouve qu'une fonction de calcul fonctionne sur des nombres
 * qu'on a choisis pour qu'elle fonctionne.
 *
 * Le fichier peut être absent (clone frais, CI sans CAD). Dans ce cas les tests
 * sont explicitement ignorés plutôt que de passer à vide — un test vert qui n'a
 * rien testé est pire qu'un test absent.
 */

// Depuis `src/ship3d/vessel/`, `public/` est à trois niveaux au-dessus. Deux
// niveaux tombaient dans `src/public`, qui n'existe pas — et le `skipIf`
// transformait la faute de frappe en sept tests verts qui n'avaient rien testé.
const GLB = new URL("../../../public/amarrage_navire.glb", import.meta.url);

/** Cote du livet de la maquette : 210 mm de creux − 145 mm de tirant = +65 mm. */
const DECK_Y_M = 0.065;

function exists(): boolean {
  try {
    readFileSync(GLB);
    return true;
  } catch {
    return false;
  }
}

async function load(): Promise<THREE.Group> {
  const bytes = readFileSync(GLB);
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  const gltf = await new GLTFLoader().parseAsync(buffer as ArrayBuffer, "");
  return gltf.scene;
}

describe.skipIf(!exists())("plan d'amarrage chargé depuis le GLB", () => {
  it("se charge sans erreur et contient des maillages", async () => {
    const scene = await load();
    let meshes = 0;
    scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) meshes += 1;
    });
    // 21 instances, plusieurs solides chacune : le compte est élevé, mais il doit
    // au moins valoir le nombre d'instances placées par mooring_arrangement.py.
    expect(meshes).toBeGreaterThanOrEqual(21);
  });

  it("repose sur le pont, hors pièces traversantes", async () => {
    const raw = measureMooring(await load());
    // Le plan contient désormais deux écubiers, qui descendent sous le livet par
    // fonction. Le minimum global n'est donc plus le pont — mais l'écart doit
    // rester exactement celui d'une pièce traversante crédible, et le contrôle
    // complet doit passer. On vérifie les deux, pas seulement le « ne lève pas ».
    const depth = measureThroughHullDepth(raw, DECK_Y_M);
    expect(depth).toBeGreaterThan(0.0);
    expect(depth).toBeLessThan(0.2);
    const bounds = { ...raw, throughHullDepth: depth };
    expect(() => assertSitsOnDeck(bounds, DECK_Y_M)).not.toThrow();
  });

  it("ne dépasse pas la garde de hauteur au-dessus du pont", async () => {
    const bounds = measureMooring(await load());
    const rise = bounds.topY - DECK_Y_M;
    // Le matériel réel culmine à ~7 mm. La garde est à 120 mm : elle doit être
    // franchie largement, pas frôlée. Ce test attrape le défaut qui a produit un
    // plan d'amarrage de 0,5 mm de haut — une échelle oubliée.
    expect(rise).toBeGreaterThan(0.001);
    expect(rise).toBeLessThan(0.12);
  });

  it("tient dans l'emprise de la coque de la maquette", async () => {
    const bounds = measureMooring(await load());
    // Coque : 4,0 m de long, 0,65 m de large. L'amarrage est posé sur le pont,
    // donc il doit rester strictement à l'intérieur.
    expect(bounds.length).toBeLessThan(4.0);
    expect(bounds.beam).toBeLessThan(0.65);
  });

  it("couvre l'essentiel de la longueur du navire", async () => {
    const bounds = measureMooring(await load());
    // Un plan d'amarrage qui ne couvrirait que l'avant serait faux : les postes
    // sont répartis de la pointe avant à la poupe. On attend au moins 75 % de la
    // longueur hors-tout.
    expect(bounds.length).toBeGreaterThan(0.75 * 4.0);
  });

  it("la cote du pont est la même des deux côtés de la frontière CAD", () => {
    // Trois endroits calculent ou supposent cette cote :
    //   - `HULL_PARAMS.depth − HULL_PARAMS.draft` côté TS (VesselMotionViewport),
    //   - `DECK_Z_MM = CREUX − TIRANT` côté Python (mooring_arrangement.py),
    //   - `deckY` mesuré sur `hull.glb` (cadHull.test.ts, 0,065 m).
    //
    // Si le tirant passe de PROVISIONAL à mesuré, les trois doivent bouger
    // ensemble. Ce test vérifie que la dérivation TS donne bien la cote que le
    // fichier d'amarrage suppose — sinon le matériel flotterait au-dessus du
    // pont, ou s'y enfoncerait, sans qu'aucune erreur ne soit levée.
    const deck = HULL_PARAMS.depth - HULL_PARAMS.draft;
    expect(deck).toBeCloseTo(DECK_Y_M, 6);
  });

  it("refuse un matériel qui flotte au-dessus du pont", () => {
    // Base à 0,2 m alors que le pont est à 0,065 : le matériel est en l'air. Ce
    // cas levait « ne repose pas sur le pont » ; depuis que les pièces
    // traversantes descendent légitimement sous le pont, le défaut s'appelle ce
    // qu'il est — il flotte — et le message le dit.
    const bounds = {
      length: 3.4,
      beam: 0.57,
      height: 0.005,
      baseY: 0.2,
      topY: 0.205,
      throughHullDepth: 0,
    };
    expect(() => assertSitsOnDeck(bounds, DECK_Y_M)).toThrow(/flotte/);
  });

  it("refuse un matériel absurdement haut au-dessus du pont", () => {
    const bounds = {
      length: 3.4,
      beam: 0.57,
      height: 0.5,
      baseY: DECK_Y_M,
      topY: DECK_Y_M + 0.5,
      throughHullDepth: 0,
    };
    expect(() => assertSitsOnDeck(bounds, DECK_Y_M)).toThrow(/culmine/);
  });

  it("accepte qu'une pièce traversante descende sous le pont", () => {
    // L'écubier conduit la chaîne de la sortie de coque au pont : sa partie basse
    // est SOUS le livet par construction. Le refuser reviendrait à interdire la
    // fonction. On vérifie donc que la dérogation existe — et qu'elle est bornée.
    const bounds = {
      length: 3.4,
      beam: 0.57,
      height: 0.08,
      baseY: DECK_Y_M - 0.0584,
      topY: DECK_Y_M + 0.016,
      throughHullDepth: 0.0584,
    };
    expect(() => assertSitsOnDeck(bounds, DECK_Y_M)).not.toThrow();
  });

  it("refuse une pièce qui descend absurdement loin sous le pont", () => {
    // Même dérogation, mais à 6 m de descente : c'est un facteur d'échelle oublié,
    // pas un écubier. La garde doit mordre.
    const bounds = {
      length: 3.4,
      beam: 0.57,
      height: 6.0,
      baseY: DECK_Y_M - 6.0,
      topY: DECK_Y_M,
      throughHullDepth: 6.0,
    };
    expect(() => assertSitsOnDeck(bounds, DECK_Y_M)).toThrow(/sous le pont/);
  });
});
