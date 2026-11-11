import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { VesselMaterials } from "./materials";
import type { HullParams } from "./vesselTypes";

/**
 * Coque importée depuis le CAD paramétrique.
 *
 * POURQUOI CE MODULE EXISTE
 * -------------------------
 * Le laboratoire a maintenant DEUX descriptions de la même coque :
 *
 * 1. `createHull.ts` — une coque procédurale construite en TypeScript à partir
 *    de `parametricHull.ts`. Elle est rapide, synchrone, et elle est la source
 *    de vérité du calcul hydrostatique (12 tests la verrouillent).
 * 2. `cad/hull.py` — la même forme, construite avec build123d/OCCT, résolue
 *    pour que le volume de carène tombe exactement sur 0.291595122 m³, exportée
 *    en STEP/GLB/STL, et vérifiée étanche.
 *
 * Ces deux géométries ne peuvent pas diverger en silence. Ce module charge la
 * seconde et la substitue à la première dans la scène, ce qui rend la divergence
 * VISIBLE : si les deux formes ne se superposent pas à l'écran, c'est qu'elles
 * ont divergé.
 *
 * CE N'EST PAS UN REMPLACEMENT
 * ----------------------------
 * La coque CAD ne remplace PAS la coque procédurale pour le calcul. Le calcul
 * hydrostatique reste branché sur `parametricHull.ts`, qui est testé. Une
 * géométrie de visualisation ne devient jamais une preuve hydrostatique — c'est
 * la règle de `PRODUCT.md`, et elle vaut dans les deux sens : la coque CAD est
 * jolie et exacte en volume, elle n'est pas une source de coefficients.
 *
 * L'ORIENTATION, ET LE PIÈGE QU'ELLE CONTIENT
 * -------------------------------------------
 * OCCT écrit le glTF avec `+Z` vers le haut et `+Y` vers bâbord. La spécification
 * glTF exige `+Y` vers le haut. Le fichier résout le conflit en posant une
 * rotation de −90° sur l'axe X dans la transformation du nœud racine :
 *
 *     rotation [-0.7071, 0, 0, 0.7071]
 *
 * Le chargeur l'applique, et la coque arrive dans le bon repère sans qu'on ait
 * rien à faire. **Mais les bornes brutes des accesseurs, elles, sont restées
 * dans le repère OCCT.** Un contrôle qui lit `accessor.min` / `accessor.max`
 * pour vérifier les dimensions voit `Y` à ±0,323 (la largeur) et `Z` de −0,145
 * à +0,065 (la hauteur) — c'est-à-dire une coque couchée sur le flanc. J'ai
 * failli conclure que le fichier était cassé sur cette seule lecture.
 *
 * D'où `measureLoaded()` : il mesure le résultat APRÈS application des
 * transformations, dans le monde réel, et c'est cette mesure-là qui fait foi.
 */

/** Erreur explicite quand la coque CAD ne correspond pas au navire attendu. */
export class CadHullMismatchError extends Error {
  constructor(
    message: string,
    readonly measured: { loa: number; beam: number; height: number },
    readonly expected: { loa: number; beam: number; height: number }
  ) {
    super(message);
    this.name = "CadHullMismatchError";
  }
}

export interface CadHullBounds {
  readonly loa: number;
  readonly beam: number;
  readonly height: number;
  /** Cote du livet au-dessus de la flottaison (m). */
  readonly deckY: number;
  /** Cote de la quille sous la flottaison (m, négative). */
  readonly keelY: number;
}

export interface CadHullHandle {
  /** Le groupe à ajouter à la scène. Contient déjà la rotation du glTF. */
  readonly root: THREE.Group;
  /** Bornes mesurées APRÈS chargement, dans le repère de la scène. */
  readonly bounds: CadHullBounds;
  /** Nombre de triangles, pour le budget de performance. */
  readonly triangles: number;
  dispose(): void;
}

/** Tolérance relative sur les dimensions, alignée sur celle de `hull.py`. */
const DIMENSION_TOLERANCE = 0.02;

/**
 * Copie d'un matériau sans `vertexColors`.
 *
 * La coque procédurale colore ses sommets (carène, bande de flottaison, œuvre
 * morte). Une géométrie CAD n'a pas d'attribut `color` : réutiliser le matériau
 * d'origine laisserait `vertexColors: true` sur une géométrie qui n'a pas la
 * donnée, et le shader lirait des zéros. La coque sortirait noire, ce qui se
 * diagnostique très mal — on croit à un problème d'éclairage.
 *
 * On clone donc le matériau en retirant le drapeau, plutôt que de modifier
 * l'original, qui reste utilisé par la coque procédurale.
 */
function stripVertexColors(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial
): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
  const copy = material.clone();
  copy.vertexColors = false;
  // `needsUpdate` est indispensable : changer un drapeau de programme sur un
  // matériau déjà compilé ne déclenche aucun recompilation sans lui.
  copy.needsUpdate = true;
  return copy;
}

/**
 * Mesure les bornes réelles d'un objet chargé, dans son propre repère.
 *
 * `Box3.setFromObject` traverse la hiérarchie et applique `matrixWorld`, donc il
 * voit le résultat après la rotation du nœud glTF. C'est exactement ce qu'on
 * veut : la mesure dans le repère où la scène va l'utiliser.
 */
export function measureLoaded(object: THREE.Object3D): CadHullBounds {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  return {
    loa: box.max.x - box.min.x,
    beam: box.max.z - box.min.z,
    height: box.max.y - box.min.y,
    deckY: box.max.y,
    keelY: box.min.y
  };
}

/**
 * Contrôle que la coque chargée est bien CE navire.
 *
 * Une coque au mauvais gabarit est pire qu'aucune coque : la scène paraît
 * correcte, la mesure à l'écran est fausse, et rien ne le signale. On compare
 * donc aux dimensions du projet avec une tolérance explicite et on lève plutôt
 * que de laisser passer.
 */
export function assertMatchesVessel(
  bounds: CadHullBounds,
  hullParams: HullParams,
  tolerance = DIMENSION_TOLERANCE
): void {
  const expected = {
    loa: hullParams.loa,
    beam: hullParams.beam,
    // La coque CAD va de la quille au livet : c'est le creux.
    height: hullParams.depth
  };
  const within = (actual: number, want: number) =>
    want === 0 ? actual === 0 : Math.abs(actual - want) / want <= tolerance;

  if (!within(bounds.loa, expected.loa)) {
    throw new CadHullMismatchError(
      `longueur ${bounds.loa.toFixed(3)} m au lieu de ${expected.loa.toFixed(3)} m`,
      bounds,
      expected
    );
  }
  if (!within(bounds.beam, expected.beam)) {
    throw new CadHullMismatchError(
      `largeur ${bounds.beam.toFixed(3)} m au lieu de ${expected.beam.toFixed(3)} m`,
      bounds,
      expected
    );
  }
  if (!within(bounds.height, expected.height)) {
    throw new CadHullMismatchError(
      `hauteur ${bounds.height.toFixed(3)} m au lieu de ${expected.height.toFixed(3)} m`,
      bounds,
      expected
    );
  }
}

/**
 * Charge `cad/out/hull.glb` et le prépare pour la scène.
 *
 * Le chemin est relatif à la racine servie par Vite. Le fichier est produit par
 * `cad/hull.py` ; s'il est absent, le rechargement échoue avec un message qui
 * dit quoi lancer, plutôt qu'avec une 404 dans la console.
 */
export async function loadCadHull(
  url: string,
  hullParams: HullParams,
  options: { materials?: VesselMaterials; tolerance?: number } = {}
): Promise<CadHullHandle> {
  const loader = new GLTFLoader();
  let gltf;
  try {
    gltf = await loader.loadAsync(url);
  } catch (cause) {
    throw new Error(
      `coque CAD introuvable ou illisible (${url}) — la générer avec ` +
        `\`cad/.venv/Scripts/python.exe cad/hull.py\``,
      { cause }
    );
  }

  const root = new THREE.Group();
  root.name = "cadHull";
  root.add(gltf.scene);

  const bounds = measureLoaded(root);
  assertMatchesVessel(bounds, hullParams, options.tolerance);

  let triangles = 0;
  gltf.scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const index = geometry.getIndex();
    const position = geometry.getAttribute("position");
    triangles += index ? index.count / 3 : position ? position.count / 3 : 0;
    // Le matériau du fichier ne connaît pas la charte du laboratoire : on
    // substitue celui du navire pour que la coque CAD et la coque procédurale
    // se comparent à armes égales.
    if (options.materials?.hull) {
      // La coque procédurale porte ses couleurs par sommet (œuvre morte /
      // carène / flottaison). La coque CAD n'en a pas : en gardant le matériau
      // tel quel, `vertexColors` resterait vrai sans attribut de couleur, et le
      // shader lirait des zéros — la coque sortirait noire.
      const material = options.materials.hull;
      mesh.material = material.vertexColors ? stripVertexColors(material) : material;
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });

  return {
    root,
    bounds,
    triangles: Math.round(triangles),
    dispose() {
      root.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
      });
      root.removeFromParent();
    }
  };
}
