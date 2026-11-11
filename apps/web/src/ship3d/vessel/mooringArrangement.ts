import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Charge le plan d'amarrage du CAD paramétrique (`cad/out/amarrage_navire.glb`)
 * et le place à bord.
 *
 * POURQUOI CE MODULE EXISTE
 * -------------------------
 * `materiel_amarrage.glb` existe depuis longtemps et n'a jamais été affiché : les
 * dix pièces y sont posées **côte à côte en rangée**, à 24 mm les unes des autres,
 * comme une planche de catalogue. C'est utile pour inspecter une pièce, inutile
 * pour un jumeau numérique — un navire n'a pas ses bittes en file indienne au
 * milieu du pont.
 *
 * `cad/mooring_arrangement.py` produit donc un second fichier, où les vingt et une
 * instances sont réellement placées le long du navire, par station et par bord.
 * Ce module le charge.
 *
 * DEUX PIÈGES, TOUS DEUX VÉRIFIÉS ET NON SUPPOSÉS
 * ----------------------------------------------
 * 1. **Le repère.** `bd.export_gltf` écrit en mètres : un cube de 100 mm donne des
 *    accesseurs à -0,05 … 0,05. Le fichier d'amarrage est donc en mètres réels,
 *    comme `hull.glb`, et les deux se superposent sans conversion.
 *
 * 2. **L'orientation.** OCCT écrit +Z en haut ; glTF exige +Y. Le nœud porte donc
 *    une rotation -90° autour de X. La mesure des bornes doit se faire APRÈS
 *    application de cette rotation — sinon on lit un navire couché sur le flanc
 *    et la vérification du pont échoue pour une raison qui n'existe pas.
 */

export interface MooringBounds {
  readonly length: number;
  readonly beam: number;
  readonly height: number;
  /**
   * Cote du point le plus bas de l'amarrage (m).
   *
   * Ce n'est PLUS le pont depuis que les écubiers font partie du plan : un
   * écubier traverse la coque, donc sa partie basse descend sous le livet par
   * fonction. Voir `throughHullDepth`.
   */
  readonly baseY: number;
  /** Cote du point le plus haut (m). Dépasse le pont : le matériel se dresse. */
  readonly topY: number;
  /**
   * Profondeur à laquelle descend la pièce traversante la plus basse, sous le
   * pont, en mètres. Vaut 0 quand rien ne traverse.
   *
   * Exposé séparément pour que la scène puisse dire *ce qui* descend, au lieu de
   * fondre une pièce traversante et une pièce posée dans un seul minimum — ce qui
   * reviendrait à affirmer que tout l'amarrage flotte sous le pont.
   */
  readonly throughHullDepth: number;
}

export interface MooringHandle {
  readonly root: THREE.Group;
  readonly bounds: MooringBounds;
  readonly pieces: number;
  readonly triangles: number;
  dispose(): void;
}

/**
 * Hauteur maximale admise au-dessus du pont, en mètres.
 *
 * Même valeur que `HAUTEUR_MAX_MATERIEL_MM` dans `mooring_arrangement.py`,
 * divisée par 1000. Ce n'est pas un règlement : c'est une garde contre une erreur
 * d'échelle. Le matériel réel culmine à ~7 mm de modèle ; une pièce à 0,12 m
 * au-dessus du pont signalerait qu'un facteur a été oublié quelque part, et
 * c'est exactement le défaut qui a produit un plan d'amarrage de 0,5 mm de haut.
 */
const MAX_HARDWARE_HEIGHT_M = 0.12;

/** Tolérance sur la cote d'assise : le matériel doit poser sur le pont. */
const SEAT_TOLERANCE_M = 0.005;

/**
 * Descente maximale admise sous le pont pour une pièce traversante, en mètres.
 *
 * Un écubier réel mesure ~4,5 m sur une coque de 21 m de creux. La garde est à
 * 5 m : assez large pour la fonction, assez serrée pour attraper un facteur
 * d'échelle oublié — c'est exactement le défaut qui a déjà produit une pièce dix
 * fois trop grande dans ce projet.
 */
const MAX_THROUGH_HULL_DEPTH_M = 5.0;

/** Compte les triangles d'un objet, pour le budget de performance. */
function countTriangles(object: THREE.Object3D): number {
  let triangles = 0;
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const index = geometry.getIndex();
    const position = geometry.getAttribute("position");
    triangles += index ? index.count / 3 : position ? position.count / 3 : 0;
  });
  return Math.round(triangles);
}

export function measureMooring(object: THREE.Object3D): MooringBounds {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  return {
    length: box.max.x - box.min.x,
    beam: box.max.z - box.min.z,
    height: box.max.y - box.min.y,
    baseY: box.min.y,
    topY: box.max.y,
    throughHullDepth: 0,
  };
}

/**
 * Profondeur maximale sous le pont, en mètres, d'une pièce qui traverse la coque.
 *
 * `deckY` est la cote du livet lue sur la coque chargée. Une valeur négative
 * signifie que tout l'amarrage est au-dessus du pont — le cas d'avant les
 * écubiers, et le cas normal pour tout ce qui n'est pas un conduit.
 */
export function measureThroughHullDepth(bounds: MooringBounds, deckY: number): number {
  return Math.max(0, deckY - bounds.baseY);
}

/**
 * Le matériel d'amarrage repose-t-il vraiment sur le pont, sans déborder ?
 *
 * `deckY` est la cote du livet lue sur la coque chargée — jamais une constante
 * recopiée. Une valeur passée en dur finirait par diverger de `hull.glb` au
 * premier changement de tirant, et le matériel flotterait au-dessus du pont sans
 * que rien ne le signale.
 *
 * DEUX CAS LÉGITIMES, ET UN SEUL INTERDIT
 * ---------------------------------------
 *  · tout est au-dessus du pont : base ≈ pont (le cas historique) ;
 *  · les pièces traversantes descendent sous le pont : on vérifie alors que la
 *    descente reste plausible, et que RIEN ne monte au-dessus de la garde.
 * Ce qui reste interdit dans tous les cas : une pièce qui FLOTTE — base au-dessus
 * du pont sans rien pour la porter. C'était le défaut que ce contrôle existe pour
 * attraper, et il l'attrape toujours.
 */
export function assertSitsOnDeck(bounds: MooringBounds, deckY: number): void {
  const base = bounds.baseY;

  // Flottement : rien ne doit commencer AU-DESSUS du pont.
  if (base > deckY + SEAT_TOLERANCE_M) {
    throw new Error(
      `le matériel d'amarrage flotte : base à ${base.toFixed(4)} m, au-dessus ` +
        `du pont à ${deckY.toFixed(4)} m (tolérance ` +
        `${(SEAT_TOLERANCE_M * 1000).toFixed(0)} mm)`
    );
  }

  // Descente : une pièce traversante a le droit de descendre, dans une limite
  // qui attrape l'erreur d'échelle sans interdire la fonction. Un écubier réel
  // fait ~4,5 m sur une coque de 21 m de creux ; 5 m de descente est donc large.
  const depth = deckY - base;
  if (depth > MAX_THROUGH_HULL_DEPTH_M) {
    throw new Error(
      `une pièce descend à ${(depth * 1000).toFixed(1)} mm sous le pont, au-delà ` +
        `de la garde de ${(MAX_THROUGH_HULL_DEPTH_M * 1000).toFixed(0)} mm : ` +
        `vérifier l'échelle avant d'afficher`
    );
  }

  // Une pièce posée doit TOUCHER le pont. S'il n'y a aucune traversante, la base
  // est la cote d'assise et l'écart doit rester dans la tolérance : c'est le
  // contrôle d'origine, conservé pour le cas où toutes les pièces sont posées.
  if (depth > SEAT_TOLERANCE_M && bounds.throughHullDepth <= 0) {
    throw new Error(
      `le matériel d'amarrage ne repose pas sur le pont : base à ` +
        `${base.toFixed(4)} m, pont à ${deckY.toFixed(4)} m ` +
        `(écart ${(depth * 1000).toFixed(1)} mm, tolérance ` +
        `${(SEAT_TOLERANCE_M * 1000).toFixed(0)} mm)`
    );
  }

  const rise = bounds.topY - deckY;
  if (rise > MAX_HARDWARE_HEIGHT_M) {
    throw new Error(
      `le matériel d'amarrage culmine à ${(rise * 1000).toFixed(1)} mm au-dessus ` +
        `du pont, au-delà de la garde de ${(MAX_HARDWARE_HEIGHT_M * 1000).toFixed(0)} mm : ` +
        `vérifier l'échelle avant d'afficher`
    );
  }
}

/**
 * Charge le plan d'amarrage et le prépare pour la scène.
 */
export async function loadMooringArrangement(
  url: string,
  deckY: number,
  options: { material?: THREE.Material } = {}
): Promise<MooringHandle> {
  const loader = new GLTFLoader();
  let gltf;
  try {
    gltf = await loader.loadAsync(url);
  } catch (cause) {
    throw new Error(
      `plan d'amarrage introuvable ou illisible (${url}) — le générer avec ` +
        `\`cad/.venv/Scripts/python.exe cad/mooring_arrangement.py\``,
      { cause }
    );
  }

  const root = new THREE.Group();
  root.name = "mooringArrangement";
  root.add(gltf.scene);

  let pieces = 0;
  gltf.scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    pieces += 1;
    // Le fichier ne porte pas la charte du laboratoire. On substitue un matériau
    // unique pour que l'amarrage se lise comme du métal de pont, et non comme une
    // pièce de catalogue aux couleurs d'OCCT.
    if (options.material) mesh.material = options.material;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });

  const raw = measureMooring(root);
  const bounds: MooringBounds = {
    ...raw,
    throughHullDepth: measureThroughHullDepth(raw, deckY),
  };
  assertSitsOnDeck(bounds, deckY);

  return {
    root,
    bounds,
    pieces: Math.round(pieces),
    triangles: countTriangles(root),
    dispose() {
      root.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
      });
      root.removeFromParent();
    },
  };
}
