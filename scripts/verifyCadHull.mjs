/**
 * Vérifie que la coque CAD se charge RÉELLEMENT avec le GLTFLoader de Three.js.
 *
 * Pourquoi ce script existe : les tests unitaires de `cadHull.test.ts` couvrent
 * la comparaison aux dimensions, mais ils ne chargent pas le fichier — la suite
 * tourne sans WebGL ni réseau. Il restait donc une hypothèse non vérifiée : que
 * `GLTFLoader` sache lire ce que OCCT a écrit, et que les bornes obtenues après
 * application des transformations soient celles qu'on croit.
 *
 * C'est exactement le genre d'hypothèse qui tient six mois puis casse au moment
 * d'une démonstration. Le script la lève une fois pour toutes.
 *
 * Exécution :
 *   node scripts/verifyCadHull.mjs
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const here = dirname(fileURLToPath(import.meta.url));
const glbPath = resolve(here, "../cad/out/hull.glb");

// Dimensions attendues, lues dans le projet.
const EXPECTED = { loa: 4.0, beam: 0.65, depth: 0.21, draft: 0.145 };
const TOLERANCE = 0.02;

const bytes = readFileSync(glbPath);
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

const loader = new GLTFLoader();
const gltf = await loader.parseAsync(buffer, "");

const root = new THREE.Group();
root.name = "cadHull";
root.add(gltf.scene);
root.updateMatrixWorld(true);

const box = new THREE.Box3().setFromObject(root);
const bounds = {
  loa: box.max.x - box.min.x,
  beam: box.max.z - box.min.z,
  height: box.max.y - box.min.y,
  deckY: box.max.y,
  keelY: box.min.y
};

let triangles = 0;
let meshes = 0;
gltf.scene.traverse((child) => {
  if (!child.isMesh) return;
  meshes += 1;
  const index = child.geometry.getIndex();
  const position = child.geometry.getAttribute("position");
  triangles += index ? index.count / 3 : position ? position.count / 3 : 0;
});

const checks = [];
const within = (actual, want) => Math.abs(actual - want) / want <= TOLERANCE;

checks.push(["longueur ≈ 4,00 m", within(bounds.loa, EXPECTED.loa), `${bounds.loa.toFixed(4)} m`]);
checks.push(["largeur ≈ 0,65 m", within(bounds.beam, EXPECTED.beam), `${bounds.beam.toFixed(4)} m`]);
checks.push(["creux ≈ 0,21 m", within(bounds.height, EXPECTED.depth), `${bounds.height.toFixed(4)} m`]);
checks.push([
  "quille sous la flottaison",
  Math.abs(bounds.keelY - -EXPECTED.draft) < 1e-3,
  `keelY = ${bounds.keelY.toFixed(4)} m`
]);
checks.push([
  "livet au-dessus de la flottaison",
  Math.abs(bounds.deckY - (EXPECTED.depth - EXPECTED.draft)) < 1e-3,
  `deckY = ${bounds.deckY.toFixed(4)} m`
]);
checks.push(["au moins un maillage", meshes > 0, `${meshes} maillage(s)`]);
checks.push(["un maillage non vide", triangles > 0, `${Math.round(triangles)} triangles`]);

console.log("=== Coque CAD chargée par GLTFLoader ===");
console.log(`fichier      : cad/out/hull.glb (${bytes.length.toLocaleString("fr-FR")} octets)`);
console.log(`générateur   : ${gltf.asset?.generator ?? "?"}`);
console.log(`maillages    : ${meshes}`);
console.log(`triangles    : ${Math.round(triangles).toLocaleString("fr-FR")}`);
console.log(
  `bornes (X,Y,Z) : ${bounds.loa.toFixed(4)} × ${bounds.height.toFixed(4)} × ${bounds.beam.toFixed(4)} m`
);
console.log(`quille / livet : ${bounds.keelY.toFixed(4)} / ${bounds.deckY.toFixed(4)} m`);
console.log();

let failed = 0;
for (const [label, ok, detail] of checks) {
  console.log(`  [${ok ? "OK" : "!!"}] ${label.padEnd(30)} ${detail}`);
  if (!ok) failed += 1;
}

console.log();
if (failed > 0) {
  console.log(`RÉSULTAT : ÉCHEC — ${failed} contrôle(s)`);
  process.exitCode = 1;
} else {
  console.log(`RÉSULTAT : OK — ${checks.length} contrôles, la coque se charge dans le bon repère`);
}
