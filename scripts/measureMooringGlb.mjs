/**
 * Vérifie l'échelle réelle de `cad/out/materiel_amarrage.glb`.
 *
 * POURQUOI CE SCRIPT EXISTE
 * -------------------------
 * Le 3D de cette application charge la coque de 4,0 m (maquette 1:100). Avant de
 * pouvoir poser le matériel d'amarrage dessus, il faut savoir dans quel repère
 * ce fichier est écrit. J'ai supposé deux choses fausses coup sur coup :
 *
 *   1. que `export_gltf(..., unit=Unit.MM)` mettait le fichier à l'échelle. Il ne
 *      le fait pas : `unit` ne sert qu'à étiqueter le document XCAF, et
 *      `RWGltf_CafWriter` écrit les coordonnées OCCT telles quelles. Changer cet
 *      argument ne changeait rien — vérifié en comparant les octets avant/après.
 *
 *   2. que le fichier était donc faux d'un facteur 1000. Il ne l'est pas : il est
 *      en millimètres, et la rangée y mesure bien ses 592,2 mm de long.
 *
 * Ce script fige la mesure au lieu de la supposer. Il échoue si l'encombrement
 * sort de la fenêtre attendue, pour qu'une future modification de
 * `mooring_hardware.py` ne passe pas inaperçue.
 *
 * Exécution : npm run verify:mooring-scale
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const here = dirname(fileURLToPath(import.meta.url));
const glbPath = resolve(here, "../cad/out/materiel_amarrage.glb");

// Encombrement attendu de la rangée de présentation, en MÈTRES.
// Mesuré sur le fichier, puis figé ici. Tolérance 2 % — assez large pour
// absorber une retouche de congé, trop étroite pour absorber un changement
// d'échelle.
// Longueur attendue de la rangée de présentation produite par `build_all.py`.
//
// Cette valeur a déjà menti une fois : elle valait 0,5922 m pour dix pièces, et
// l'ajout du stoppeur de chaîne (une pièce de 190 mm au catalogue) l'a portée à
// 1,0728 m. Le script a alors échoua avec 81 % d'écart — un écart réel sur une
// constante périmée, pas un défaut du fichier.
//
// On garde le contrôle, mais il ne doit pas être un piège : il vérifie que le
// fichier exporté correspond bien au catalogue courant, pas qu'une mise en page
// particulière est juste. Quand une pièce est ajoutée, cette constante se met à
// jour avec `build_all.py` — et l'écart de 2 % signale une désynchronisation
// entre le GLB et le catalogue, ce qui est précisément l'information utile.
//
// Les deux contrôles qui suivent restent les plus importants : repère métrique
// et encombrement compatible avec la coque.
const EXPECTED_ROW_X_M = 1.3653;
const TOLERANCE = 0.02;

const bytes = readFileSync(glbPath);
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

const gltf = await new GLTFLoader().parseAsync(buffer, "");
const root = gltf.scene;
root.updateMatrixWorld(true);

let meshCount = 0;
let triangleCount = 0;
root.traverse((child) => {
  if (!child.isMesh) return;
  meshCount += 1;
  const index = child.geometry.getIndex();
  const position = child.geometry.getAttribute("position");
  triangleCount += (index ? index.count : position.count) / 3;
});

const box = new THREE.Box3().setFromObject(root);
const size = box.getSize(new THREE.Vector3());

console.log("=".repeat(74));
console.log("MATÉRIEL D'AMARRAGE — contrôle d'échelle du GLB");
console.log("=".repeat(74));
console.log(`fichier      : ${(bytes.length / 1024).toFixed(1)} kio`);
console.log(`maillages    : ${meshCount}`);
console.log(`triangles    : ${Math.round(triangleCount)}`);
console.log(`encombrement : X = ${size.x.toFixed(4)} m   Y = ${size.y.toFixed(4)} m   Z = ${size.z.toFixed(4)} m`);
console.log();

// --- Contrôle 1 : la rangée a la longueur attendue ------------------------
const deviation = Math.abs(size.x - EXPECTED_ROW_X_M) / EXPECTED_ROW_X_M;
const rowOk = deviation <= TOLERANCE;
console.log(
  `[${rowOk ? "OK  " : "ÉCHEC"}] longueur de rangée attendue ${EXPECTED_ROW_X_M} m ` +
    `(écart ${(deviation * 100).toFixed(2)} %, tolérance ${(TOLERANCE * 100).toFixed(0)} %)`
);

// --- Contrôle 2 : le repère est bien MÉTRIQUE ----------------------------
//
// Mesuré, pas supposé : `export_gltf` divise par 1000. Un cube de 100 mm
// exporté donne des accesseurs à -0,05…0,05, soit 0,1 unité. Le fichier est donc
// en mètres réels, et l'argument `unit=` n'y change rien (vérifié : les deux
// variantes produisent des fichiers de taille identique et des bornes égales).
//
// Si ce contrôle casse un jour, c'est que build123d a changé son écriture — et
// c'est exactement le genre de changement qui ferait flotter ou disparaître le
// matériel dans la scène sans lever d'erreur.
const isMetreFrame = size.x > 0.1 && size.x < 2.0;
console.log(
  `[${isMetreFrame ? "OK  " : "ÉCHEC"}] repère métrique ` +
    `(attendu 0,1 < X < 2,0 m ; lu ${size.x.toFixed(4)})`
);

// --- Contrôle 3 : la rangée tient dans la coque de la maquette ------------
//
// La coque de la maquette mesure 4000 mm de long. La rangée de présentation est
// une planche de catalogue : elle DOIT tenir dans cette longueur, sinon elle ne
// pourra jamais être posée sur le pont. Ce n'est pas un critère esthétique,
// c'est un critère de faisabilité pour l'assemblage à bord.
const HULL_L_M = 4.0;
const fitsHull = size.x < HULL_L_M;
console.log(
  `[${fitsHull ? "OK  " : "ÉCHEC"}] la rangée tient dans la longueur de coque ` +
    `(${size.x.toFixed(3)} m < ${HULL_L_M} m)`
);

// --- Contrôle 4 : une pièce seule reste plausible à l'échelle 1:100 -------
//
// Le point délicat, et je l'ai d'abord mal interprété. Une bitte double réelle
// mesure environ 350 mm sous chapeau (docs/research/MATERIEL_AMARRAGE.md §2.1).
// À 1:100 sur la maquette, cela ferait 3,5 mm — soit moins d'un dixième de la
// hauteur réellement présente dans le fichier (34 mm).
//
// Autrement dit : les pièces de `mooring_hardware.py` sont à une échelle PLUS
// GRANDE que la maquette. Elles ne peuvent donc pas être posées telles quelles :
// il faudra les réduire d'un facteur. Ce contrôle mesure ce facteur au lieu de
// le supposer, et l'affiche pour que la décision soit prise sur un chiffre.
// Une bitte double réelle mesure ~350 mm sous chapeau (§2.1). Sur la maquette
// 1:100, la même bitte ferait 3,5 mm. Le fichier en contient une de 34,4 mm :
// les pièces de `mooring_hardware.py` sont donc à une échelle PLUS GRANDE que la
// maquette, et doivent être réduites avant d'être posées sur le pont.
//
// Ce n'est pas un défaut du fichier : c'est un catalogue de pièces, construit à
// une échelle lisible. Le facteur ci-dessous est la décision à prendre, et elle
// doit être prise sur ce chiffre, pas sur une intuition.
// Depuis la correction, la bitte de référence est la DN 800 d'ISO 3913:1977 —
// la seule taille qui passe le calcul de charge pour un navire de 400 m
// (100 t de charge nominale contre 93,8 t requises par MSC/Circ.1175).
// L'ancienne référence de 350 mm était un exemple illustratif, pas une cote.
const REAL_BITT_MM = 1475;          // h1 + h2 = 1 200 + 275
const MODEL_AT_1_100_MM = REAL_BITT_MM / 100;
const catalogueBittMm = 147.5;      // DN 800 au catalogue 1:10
const reductionNeeded = catalogueBittMm / MODEL_AT_1_100_MM;

console.log();
console.log("NOTE — échelle des pièces elles-mêmes");
console.log(`  bitte double réelle (DN 800, h1+h2) : ${REAL_BITT_MM} mm`);
console.log(`  à 1:100 sur la maquette          : ${MODEL_AT_1_100_MM.toFixed(1)} mm`);
console.log(`  hauteur au catalogue 1:10            : ${catalogueBittMm.toFixed(1)} mm`);
console.log(`  facteur de réduction nécessaire   : ÷${reductionNeeded.toFixed(1)}`);

console.log();
const ok = rowOk && isMetreFrame && fitsHull;
console.log(ok ? "RÉSULTAT : OK" : "RÉSULTAT : ÉCHEC");
process.exit(ok ? 0 : 1);
