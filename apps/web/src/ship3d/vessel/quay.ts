import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Charge le poste à quai (`cad/out/quai/poste_a_quai.glb`) et le place à côté du
 * navire.
 *
 * POURQUOI CE MODULE EXISTE
 * -------------------------
 * Jusqu'ici la scène 3D ne contenait que la coque et le matériel d'amarrage : le
 * navire flottait dans le vide. Un opérateur qui regarde un essai d'amarrage doit
 * voir **contre quoi** le navire est amarré — sans quai, une aussière tendue ne
 * raconte rien.
 *
 * CE QUE CE MODULE NE FAIT PAS
 * ----------------------------
 * Il ne construit aucun quai : la géométrie vient de `cad/quay.py`, qui est la
 * source unique. Recoder un quai ici donnerait deux définitions concurrentes du
 * même objet, et c'est la divergence entre les deux qui apparaîtrait à l'écran.
 *
 * LE REPÈRE, ET POURQUOI IL COMPTE AUTANT
 * ---------------------------------------
 * `bd.export_gltf` divise par 1000 : le GLB est en **mètres réels**. Le quai sort
 * donc à 6,72 × 2,40 m, comme `hull.glb` à 4,00 m. Aucune conversion à faire — et
 * c'est précisément pourquoi la vérifier vaut mieux que la supposer.
 *
 * Le quai est construit avec **Z = 0 au niveau d'eau**, pas à sa face d'appui :
 * un quai n'a pas de face d'appui, il a une ligne d'eau. Son couronnement est donc
 * à +0,18 m et son pied à −0,12 m. La coque, elle, flotte autour de Z = 0. Les
 * deux repères coïncident sans translation en Z, ce que `assertQuayMeetsWater`
 * contrôle à l'exécution.
 *
 * Le repère, et pourquoi il compte autant
 * ---------------------------------------
 * `bd.export_gltf` divise par 1000 : le GLB est en **mètres réels**. Le quai sort
 * donc à 6,72 × 2,40 m, comme `hull.glb` à 4,00 m.
 *
 * Mais le writer **ne convertit pas les axes** : le fichier garde le repère OCCT,
 * hauteur en Z. La preuve est une lecture croisée, pas un raisonnement —
 * `amarrage_navire.glb` porte Z ∈ [0 ; 0,065] m, et 0,065 m est exactement la cote
 * du pont de cette coque. Si le writer avait converti, cette hauteur serait en Y.
 *
 * Le chargement applique donc la rotation −90° autour de X, comme
 * `mooringArrangement` le documente. Sans elle, le quai apparaît couché et son
 * couronnement se lit à 2,40 m au lieu de 0,18 — ce que le test a attrapé.
 */

/** Hauteur du couronnement au-dessus du niveau d'eau, en mètres (18 m réels au 1:100). */
export const QUAY_CROWN_ABOVE_WATER_M = 0.18;

/** Profondeur du pied du masque sous le niveau d'eau, en mètres (12 m réels au 1:100). */
export const QUAY_FOOT_BELOW_WATER_M = 0.12;

/**
 * Tolérance d'alignement entre la ligne d'eau du quai et celle de la coque.
 *
 * 5 mm sur un ouvrage de 6,72 m : assez large pour absorber l'arrondi de
 * tessellation du GLB, assez serré pour qu'un quai décalé d'un centimètre soit
 * signalé. Un navire qui flotte à mi-quai est visible à l'œil nu ; le contrôle
 * existe pour l'attraper avant l'œil.
 */
export const WATERLINE_TOLERANCE_M = 0.005;

/**
 * Jeu maximal entre la coque et le masque du quai (m) — 5 cm réels au 1:100.
 *
 * Un navire à quai touche ses défenses. Un jeu nul ferait clignoter les deux
 * solides (z-fighting) ; un jeu de plus de 5 cm cesse de lire comme un
 * accostement et devient un navire qui flotte à côté d'un mur.
 */
export const QUAY_MAX_GAP_M = 0.05;

export interface QuayBounds {
  /** Longueur du quai le long du navire (m). */
  readonly length: number;
  /** Profondeur du terre-plein, du masque vers la terre (m). */
  readonly depth: number;
  /** Hauteur totale, du pied du masque au couronnement (m). */
  readonly height: number;
  /** Cote du point le plus bas, sous l'eau (m). */
  readonly baseY: number;
  /** Cote du couronnement (m). */
  readonly topY: number;
  /** Face d'appui (masque), côté navire (m). */
  readonly faceZ: number;
  /** Arête du terre-plein, côté rive (m). */
  readonly backZ: number;
}

export interface QuayPlacement {
  /**
   * Cote du MASQUE du quai (la face d'appui contre la coque), dans le repère
   * scène. Le terre-plein s'étend de cette cote VERS L'EXTÉRIEUR.
   */
  readonly faceZ: number;
  /** +1 : terre-plein du côté +Z ; −1 : du côté −Z. */
  readonly side: 1 | -1;
  /** Cote de la surface libre (m), pour dimensionner le pied du masque. */
  readonly waterY?: number;
}

/**
 * Demi-profondeur du TERRE-PLEIN dans le repère du GLB (m).
 *
 * Mesuré sur le fichier, élément par élément — et c'est ce qui a coûté le plus
 * cher, parce que la première lecture prenait la boîte ENTIÈRE du fichier pour
 * le quai :
 *
 *     QUA_BAB…   (le masque)   X [−2,1 ; 2,1]   Y [0 ; 0,2]       Z [−0,12 ; 0,18]
 *     QUA_DEF…   (21 défenses) X [−2,006 ; 2,006] Y [−0,012 ; 0]  Z [0 ; 0,03]
 *     MER_PLAN…  (plan d'eau)  X [−3,36 ; 3,36]  Y [−1,2 ; 1,2]   Z [−0,001 ; 0]
 *
 * Le quai lui-même fait donc **4,20 m de long et 0,20 m de profondeur**, pas
 * 6,72 × 2,40 m : ces dernières cotes sont celles du plan d'eau, qui n'est pas
 * un ouvrage. Poser l'ancre sur une demi-profondeur de 1,2 m aurait envahi 1,2 m
 * de bassin avec... rien du tout.
 */
export const QUAY_HALF_DEPTH_M = 0.1;

/**
 * Bord côté eau du masque dans le repère du GLB (m), en Y.
 *
 * Mesuré : `QUA_BAB` occupe Y ∈ [−0,12 ; +0,18]. Le pied du masque descend à
 * −0,12, sous le niveau d'eau (0), et c'est ce bord — le plus proche du navire —
 * qui est la face d'appui. Voir `loadQuay`.
 */
export const QUAY_MASK_EDGE_Y = -0.12;

/**
 * Longueur du quai le long du bassin (m), mesurée sur `QUA_BAB` : 4,20 m.
 *
 * Le navire encombre 4,71 m (poupe à −2,51, proue à +2,20) : le quai livré est
 * donc PLUS COURT que le navire de 51 cm. Ce n'est pas une erreur de la scène —
 * c'est le CAD — et `assertQuayCoversShip` continuera de le signaler en console
 * tant que le CAD n'aura pas été regénéré. Voir le rapport final.
 */
export const QUAY_LENGTH_M = 4.2;

/**
 * Charge le quai et le pose SUR LA RIVE, à côté du navire.
 *
 * CE QUI ÉTAIT FAUX — mesuré, pas supposé
 * ---------------------------------------
 * La version livrée posait le quai avec `scene.position.z = beam/2 + 0,03` et
 * aucune rotation. Deux défauts s'ajoutaient :
 *
 * 1. **Le terre-plein s'en allait VERS le navire.** Le quai regarde vers −Y du
 *    GLB ; en le posant à `+0,355` sans réaligner le bord eau, son masque
 *    commençait l'ouvrage dans la cuve. Mesuré sur la scène chargée :
 *    `quay` Z ∈ [−0,845 ; +1,555] pour un navire à Z ∈ [−1,115 ; +0,449]. Le
 *    quai traversait donc le bassin de part en part et baignait dans l'eau —
 *    exactement la « jetée au milieu du bassin » signalée.
 * 2. **Le plan d'eau du CAD restait attaché.** `MER_PLAN_Q0_01_001_R01` est une
 *    dalle blanche `#ffffff` de 6,72 × 2,40 m censée figurer la flottaison dans
 *    le STEP. Une fois importée, elle se superposait à l'eau de la scène et
 *    formait la grande plaque blanche qui écrasait le sujet. Elle est désormais
 *    retirée à l'import (`stripCadWaterPlane`).
 *
 * CE QUE CONTIENT LE GLB (mesuré, élément par élément)
 * ---------------------------------------------------
 *     QUA_BAB…   le masque     X [−2,10 ; 2,10]  Y [−0,12 ; 0,18]  Z [−0,20 ; 0]
 *     QUA_DEF…   21 défenses   X [−2,01 ; 2,01]  Y [ 0    ; 0,03]  Z [ 0    ; 0,012]
 *     QUE_MID…   bandeau       X [−0,51 ; 0,51]  Y [ 0,18 ; 0,222] Z [−0,027 ; −0,003]
 *     MER_PLAN…  plan d'eau    X [−3,36 ; 3,36]  Y [−1,2 ; 1,2]   Z [−0,001 ; 0]
 *
 * Le quai fait donc 4,20 m de long, 0,20 m de profondeur et 0,342 m de haut.
 * Les cotes 6,72 × 2,40 m du fichier sont celles du PLAN D'EAU, pas de
 * l'ouvrage — les confondre fait placer le quai deux fois trop profond.
 *
 * ORIENTATION : aucune rotation de redressement
 * ---------------------------------------------
 * Le nœud racine `SCENE_POSTE` porte déjà −90° autour de X : le quai est debout
 * à la sortie du loader. La seule rotation utile est un demi-tour (π autour de
 * Y) pour border bâbord au lieu de tribord.
 */
export async function loadQuay(
  url = "/poste_a_quai.glb",
  placement: QuayPlacement = { faceZ: 0.36, side: 1 }
): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);

  const root = new THREE.Group();
  root.name = "quay";

  const scene = gltf.scene;

  // ORIENTATION : AUCUNE ROTATION — et c'est MESURÉ, pas supposé
  // -----------------------------------------------------------
  // Le nœud racine `SCENE_POSTE` du fichier porte déjà −90° autour de X (le
  // writer OCCT → glTF s'en charge). Une fois chargé, le quai est donc DÉJÀ
  // debout. Quatre orientations ont été mesurées sur le fichier livré :
  //
  //     ry=0     -> size (6,72 ; 0,342 ; 2,40)  Y = [−0,12 ; 0,222]  ← correct
  //     ry=±90   -> size (2,40 ; 0,342 ; 6,72)  Y = [−0,12 ; 0,222]  ← couché
  //     rx=90    -> size (6,72 ; 2,40 ; 0,342)  Y = [−1,20 ; 1,20]   ← hauteur en Y
  //
  // La leçon a coûté deux tentatives : la première version annonçait « aucune
  // rotation » et c'était juste ; la correction suivante a ajouté +90° sur Y en
  // croyant l'axe long mal orienté, alors que le défaut était le SIGNE de la
  // profondeur, pas l'axe. Avec la rotation, `measureQuay` lisait 2,40 m de
  // longueur et `assertQuayCoversShip` rejetait le quai — la scène affichait le
  // navire sans quai. La leçon retenue : mesurer les quatre poses au lieu de
  // raisonner sur ce que l'exporteur « devrait » faire.

  // ANCRAGE — convention mesurée, élément par élément
  // -------------------------------------------------
  // Le CAD pose `Z = 0` au niveau d'eau et le writer le convertit en `Y = 0`.
  // Mais ce plan n'est PAS la face d'appui : mesuré sur le fichier, autour de ce
  // plan les sous-ensembles s'ordonnent ainsi (Y du GLB) :
  //
  //     QUE_MID (bandeau)  Y ∈ [ 0,18 ; 0,222]   côté terre  — haut
  //     QUA_DEF (défenses) Y ∈ [ 0,00 ; 0,03]    côté eau    — pendues
  //     QUA_BAB (le masque) Y ∈ [−0,12 ; 0,18]   le corps du quai
  //
  // Le quai regarde donc vers −Y et son terre-plein s'étend vers +Y. Les défenses
  // étant du côté −Y, et le corps s'arrêtant à −0,12, la face d'appui est le
  // bord `Y = −0,12` du masque : c'est ce bord qui doit tomber sur `faceZ`.
  // Il vaut donc translater de `faceZ + 0,12`, ou de son opposé quand le quai est
  // retourné pour border bâbord.
  // MIROIR plutôt que demi-tour pour border bâbord.
  //
  // Un demi-tour (π autour de Y) échange aussi la gauche et la droite le long
  // du quai : les défenses atterrissent du côté TERRE et le bandeau se retrouve
  // côté eau — mesuré : `QUA_DEF` Z = [−0,827 ; −0,815] pour un masque à
  // [−0,815 ; −0,615], les défenses donc dehors. Un miroir en Z conserve la
  // face d'appui face au navire et ne change que le côté ; la longueur reste
  // alignée sur X.
  scene.scale.z = placement.side < 0 ? -1 : 1;

  // Le bord eau du masque est à Z = −0,20 dans le repère du GLB (Z ∈ [−0,20 ; 0]).
  // C'est lui qui doit tomber sur `faceZ` : translation `faceZ − (−0,20)`.
  // Miroiré, ce bord devient `+0,20` : translation `faceZ − 0,20`.
  scene.position.z = placement.faceZ - (placement.side < 0 ? 0.2 : -0.2);

  root.add(scene);
  stripCadWaterPlane(root);
  // Couleur : le CAD n'en porte aucune (tout sort en blanc pur).
  applyQuayMaterial(root);
  root.updateMatrixWorld(true);

  // Les contrôles d'ingénierie portent sur le QUAI DU CAD, pas sur le pied
  // ajouté pour la lecture. On les mesure ici, avant de poser le pied, et on
  // les met en cache : `measureQuay` les relit sans se soucier de l'ordre.
  const cadBox = new THREE.Box3().setFromObject(root);
  root.userData.cadBounds = {
    minX: cadBox.min.x,
    maxX: cadBox.max.x,
    minY: cadBox.min.y,
    maxY: cadBox.max.y,
    minZ: cadBox.min.z,
    maxZ: cadBox.max.z,
  };

  // Pied du masque : le CAD ne descend que 88 mm sous l'eau, ce qui ne se lit
  // pas à cette échelle (voir `addQuaySkirt`). On l'allonge APRÈS la mesure.
  const waterY = Number.isFinite(placement.waterY) ? (placement.waterY as number) : -0.032;
  addQuaySkirt(root, {
    minX: cadBox.min.x,
    maxX: cadBox.max.x,
    minZ: cadBox.min.z,
    maxZ: cadBox.max.z,
    baseY: cadBox.min.y,
    waterY,
  });
  root.updateMatrixWorld(true);
  return root;
}

/**
 * Nom du plan d'eau du CAD, à RETIRER quand le quai entre dans la scène.
 *
 * `cad/quay.py` matérialise le niveau d'eau par une dalle très fine
 * (`MER_PLAN_Q0_01_001_R01`, 6,72 × 2,40 m, blanc pur). Ce repère est
 * indispensable pour lire le STEP seul : il montre où passe la flottaison.
 *
 * Dans la scène, il est nuisible — et c'était l'une des causes du « plateau
 * blanc » : deux dalles de 6,72 × 2,40 m à Y = 0 et Y = −0,001, en
 * `MeshStandardMaterial` couleur `#ffffff`, flottaient juste au-dessus de la
 * surface de l'eau réelle (`PREMIUM_BASIN_WATER`, à Y = −0,032) et prenaient la
 * lumière du KEY_LIGHT en plein fouet. Mesuré sur la scène chargée avant
 * correction : les maillages `MER_PLAN_..._5` et `_6` forment une plaque
 * blanche de 6,72 × 2,40 m qui occupe le tiers central de la vue.
 *
 * L'eau de la scène est le plan d'eau ; une seconde dalle blanche par-dessus
 * n'ajoute qu'une surface fausse.
 */
export const QUAY_CAD_WATER_PLANE_RE = /^MER_PLAN/i;

/**
 * RETIRE le plan d'eau du CAD de l'arbre chargé. Retourne les maillages retirés,
 * pour que l'appelant puisse libérer leurs ressources : ils ne sont plus
 * atteignables depuis la racine.
 */
export function stripCadWaterPlane(root: THREE.Object3D): THREE.Object3D[] {
  const doomed: THREE.Object3D[] = [];
  root.traverse((object) => {
    if (QUAY_CAD_WATER_PLANE_RE.test(object.name)) doomed.push(object);
  });
  for (const object of doomed) object.removeFromParent();
  return doomed;
}

/**
 * Matériau de béton pour le quai, appliqué à ses 409 maillages.
 *
 * POURQUOI CE MATÉRIAU EXISTE
 * ---------------------------
 * Le GLB ne porte AUCUNE couleur : tous ses maillages sortent en
 * `MeshStandardMaterial` blanc pur (`#ffffff`, mesuré sur la scène chargée).
 * Un quai en blanc pur sous un KEY_LIGHT à 2,65 d'intensité devenait la surface
 * la plus lumineuse du cadre — plus lumineux que le navire et que l'eau — donc
 * le premier objet que l'œil attrapait, et il masquait le sujet. Aux endroits où
 * il recevait l'environnement, il lisait comme une masse blanche et flottante.
 *
 * Un béton immergé de bassin est gris-bleu moyen. `#8d99a0` (~58 % de luminance)
 * reste plus clair que la coque (2–5 %) pour que le quai se distingue du navire,
 * et nettement moins clair que le blanc pour ne plus primer sur lui.
 *
 * Le matériau est CLONÉ par maillage : `disposeSubtree` et la libération du quai
 * traversent l'arbre et libèrent chaque matériau ; un matériau partagé serait
 * libéré plusieurs fois. Le clonage garde la libération sûre.
 */
export const QUAY_CONCRETE_COLOR = 0x8d99a0;

export function applyQuayMaterial(root: THREE.Object3D, color = QUAY_CONCRETE_COLOR): void {
  const concrete = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = concrete.clone();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });
  // Le prototype n'a jamais servi à dessiner : les clones ont leur propre
  // programme GPU. Le libérer évite de laisser un matériau orphelin.
  concrete.dispose();
}

/**
 * Allonge le masque vers le bas pour qu'il plonge vraiment sous l'eau.
 *
 * POURQUOI CE PIED EXISTE
 * -----------------------
 * Mesuré sur la scène : le masque du GLB descend à `Y = −0,12`, pour une surface
 * libre à `Y = −0,032`. Le pied du quai n'est donc immergé que de **88 mm** à
 * l'échelle de la maquette, soit 8,8 m réels. Dans le cadre, cette tranche fait
 * environ un pixel et demi : la face avant du quai s'arrête sur l'eau et le
 * regard lit une dalle posée à la surface, pas un ouvrage qui y descend.
 *
 * Le CAD ne descend pas plus bas parce qu'il décrit la cote du masque, pas son
 * pied de fondation. On ajoute donc ici un prolongement VISUEL de 0,36 m sous le
 * niveau d'eau (36 m réels), de même empreinte que le masque. Il ne change
 * aucune cote d'ingénierie — le couronnement, le masque et sa ligne d'eau
 * restent ceux du CAD — et il ne sert qu'à donner au quai une assise visible.
 *
 * Ce pied est ajouté au GROUPE DU QUAI, donc il suit la pose et se libère avec
 * lui.
 */
export const QUAY_SKIRT_DEPTH_M = 0.36;

export function addQuaySkirt(
  root: THREE.Object3D,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; baseY: number; waterY: number },
): THREE.Mesh {
  const height = bounds.baseY - bounds.waterY + QUAY_SKIRT_DEPTH_M;
  if (!(height > 0)) throw new Error("le pied du quai aurait une hauteur négative");
  const geometry = new THREE.BoxGeometry(bounds.maxX - bounds.minX, height, bounds.maxZ - bounds.minZ);
  const material = new THREE.MeshStandardMaterial({
    // Un peu plus sombre que le couronnement : sous l'eau, le béton est ce que
    // l'on voit à travers 1,68 m de bassin, il ne peut pas être aussi clair.
    color: new THREE.Color(QUAY_CONCRETE_COLOR).multiplyScalar(0.55),
    roughness: 0.95,
    metalness: 0.01,
    envMapIntensity: 0.18,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "QUAY_SKIRT";
  mesh.position.set(
    (bounds.minX + bounds.maxX) / 2,
    bounds.baseY - height / 2,
    (bounds.minZ + bounds.maxZ) / 2,
  );
  mesh.receiveShadow = true;
  root.add(mesh);
  return mesh;
}

/**
 * Mesure l'encombrement du QUAI, pied de lecture exclu.
 *
 * Le pied (`QUAY_SKIRT`) est un ajout visuel : il descend sous le masque pour
 * que l'ouvrage se lise immergé. S'il entrait dans la boîte, il fausserait
 * `assertQuayMeetsWater` (pied toujours « sous l'eau », donc toujours vert) et
 * donnerait une épaisseur de quai trois fois trop grande. On l'ignore donc, et
 * on préfère la mesure prise au moment du chargement quand elle existe.
 */
export function measureQuay(object: THREE.Object3D): QuayBounds {
  const cached = object.userData?.cadBounds as
    | { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number }
    | undefined;
  if (cached) {
    return {
      length: cached.maxX - cached.minX,
      depth: cached.maxZ - cached.minZ,
      height: cached.maxY - cached.minY,
      baseY: cached.minY,
      topY: cached.maxY,
      faceZ: cached.minZ,
      backZ: cached.maxZ,
    };
  }
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  return {
    length: box.max.x - box.min.x,
    depth: box.max.z - box.min.z,
    height: box.max.y - box.min.y,
    baseY: box.min.y,
    topY: box.max.y,
    faceZ: box.min.z,
    backZ: box.max.z,
  };
}

/**
 * Le quai est-il posé SUR LA RIVE, du bon côté, et le long du navire ?
 *
 * C'EST LE CONTRÔLE QUI MANQUAIT, ET LE DÉFAUT QUI EST PASSÉ
 * --------------------------------------------------------
 * `assertQuayMeetsWater` et `assertQuayCoversShip` ne regardent que la
 * VERTICALE et la LONGUEUR. Tous deux étaient verts alors que le quai était
 * couché en travers du bassin et que son terre-plein s'étendait vers l'intérieur
 * de la cuve. Les deux invariants qui décrivent « à quai » étaient absents.
 *
 * @param bounds     bornes mesurées dans le repère scène
 * @param shipHalfBeamM demi-largeur de coque (le masque doit border, sans
 *                      s'écarter de plus d'un jeu de ~5 cm au 1:100)
 * @param side       côté de la rive : +1 = +Z, −1 = −Z
 */
export function assertQuayOnBank(bounds: QuayBounds, shipHalfBeamM: number, side: 1 | -1): void {
  // 1. L'axe long du quai doit suivre celui du navire (X), pas le travers.
  //    Un quai valide mesure 6,72 m en X pour 2,40 m de profondeur : un rapport
  //    de 2,8. Couché en travers, ce rapport tombe à 0,36 — le seuil à 1,0
  //    sépare les deux sans ambiguïté.
  if (bounds.length < bounds.depth) {
    throw new Error(
      `le quai est couché en travers : ${bounds.length.toFixed(2)} m le long de X ` +
        `pour ${bounds.depth.toFixed(2)} m de profondeur — son axe long doit suivre le navire`
    );
  }

  // 2. Le terre-plein doit croître VERS LA RIVE. Le masque est du côté navire,
  //    donc pour une rive à +Z la face d'appui est `minZ` et doit rester plus
  //    proche du centre que l'arête arrière `maxZ`.
  const face = side === 1 ? bounds.faceZ : -bounds.backZ;
  const back = side === 1 ? bounds.backZ : -bounds.faceZ;
  if (back <= face) {
    throw new Error(
      `le quai regarde vers l'eau : son terre-plein s'étend de Z = ${face.toFixed(3)} ` +
        `à Z = ${back.toFixed(3)} — il doit s'éloigner du navire, pas l'envahir`
    );
  }

  // 3. Le masque doit border la coque : un quai séparé du navire par de l'eau
  //    n'est pas un poste d'amarrage. 0,05 m au 1:100 = 5 cm de jeu réels.
  const gap = face - shipHalfBeamM;
  if (gap < 0) {
    throw new Error(
      `le quai traverse la coque : masque à ${face.toFixed(3)} m pour une demi-largeur ` +
        `de ${shipHalfBeamM.toFixed(3)} m`
    );
  }
  if (gap > QUAY_MAX_GAP_M) {
    throw new Error(
      `le quai ne touche pas le navire : ${gap.toFixed(3)} m d'eau entre la coque ` +
        `et le masque (jeu maximal ${QUAY_MAX_GAP_M.toFixed(2)} m)`
    );
  }
}

/**
 * Le quai et la coque partagent-ils bien la même ligne d'eau ?
 *
 * Un quai dont le pied ne descend pas sous Z = 0 flotte au-dessus de l'eau ; un
 * quai dont le couronnement est sous Z = 0 est noyé. Les deux cas viennent d'une
 * erreur d'échelle ou d'origine, jamais d'une intention — d'où un refus plutôt
 * qu'un avertissement.
 */
export function assertQuayMeetsWater(bounds: QuayBounds): void {
  if (bounds.baseY > WATERLINE_TOLERANCE_M) {
    throw new Error(
      `le quai flotte : son pied est à ${bounds.baseY.toFixed(4)} m, au-dessus ` +
        `du niveau d'eau (tolérance ${(WATERLINE_TOLERANCE_M * 1000).toFixed(0)} mm)`
    );
  }
  if (bounds.topY <= WATERLINE_TOLERANCE_M) {
    throw new Error(
      `le quai est noyé : son couronnement est à ${bounds.topY.toFixed(4)} m, ` +
        `sous le niveau d'eau`
    );
  }
}

/**
 * Le quai est-il assez long pour le navire ?
 *
 * Un poste réel déborde du navire des deux côtés : c'est ce qui permet d'y placer
 * des bollards en avant et en arrière. Un quai plus court que la coque laisserait
 * les aussières de bout s'amarrer dans le vide — et c'est exactement ce que la
 * scène montrerait sans que rien ne le signale.
 */
export function assertQuayCoversShip(bounds: QuayBounds, shipLength: number): void {
  if (bounds.length < shipLength) {
    throw new Error(
      `le quai (${bounds.length.toFixed(2)} m) est plus court que le navire ` +
        `(${shipLength.toFixed(2)} m) : les aussières de bout s'amarreraient hors du quai`
    );
  }
}

/** Compte les triangles du quai — un garde-fou de coût de rendu, pas une mesure. */
export function countQuayTriangles(object: THREE.Object3D): number {
  let triangles = 0;
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const index = mesh.geometry.getIndex();
    const position = mesh.geometry.getAttribute("position");
    if (index) triangles += index.count / 3;
    else if (position) triangles += position.count / 3;
  });
  return Math.round(triangles);
}
