import * as THREE from "three";
import { solveAsymmetricCatenary } from "./catenary";

/**
 * Géométrie d'une aussière, échantillonnée depuis la caténaire résolue.
 *
 * POURQUOI CE DESSIN N'EST PAS DÉCORATIF
 * --------------------------------------
 * Une aussière dont la courbure serait peinte « à l'œil » mentirait sur la
 * tension : c'est la flèche qui porte l'information. Une ligne tendue est
 * presque droite, une ligne molle plonge. Un ingénieur lit le mou d'un coup
 * d'œil, et si le dessin ne vient pas du même solveur que le chiffre affiché à
 * côté, alors le dessin devient une illustration indépendante du calcul — donc
 * une source de contradiction visuelle.
 *
 * On échantillonne donc la vraie solution, avec la paramétrisation de la
 * caténaire : pour une abscisse curviligne réduite u, la position vaut
 * (a·u, a·cosh(u)), décalée du sommet.
 *
 * L'ÉCHELLE
 * ---------
 * Les longueurs de cetaines sont en MÈTRES RÉELS : une aussière qui joint le
 * navire au quai peut faire 130 m. La scène, elle, est à l'échelle de la
 * maquette (1:100). Le facteur est appliqué ici, une fois, explicitement.
 */

export interface MooringLineSpec {
  /** Portée horizontale, en mètres réels. */
  readonly spanM: number;
  /** Élévation du point 2 au-dessus du point 1, en mètres réels. */
  readonly riseM: number;
  /** Longueur développée, en mètres réels. */
  readonly lengthM: number;
  /** Charge linéique, en N/m. */
  readonly lineWeightNPerM: number;
}

export interface MooringLineHandle {
  readonly mesh: THREE.Line;
  /** Tension maximale aux attaches, en newtons réels. */
  readonly tensionN: number;
  /** Flèche du sommet sous le point bas, en mètres réels. */
  readonly sagM: number;
  dispose(): void;
}

/** Nombre de points d'échantillonnage : 96 donne une courbe lisse sans surcoût. */
const SAMPLES = 96;

/**
 * Construit une aussière comme `THREE.Line` positionnée dans le repère local du
 * navire.
 *
 * Le premier point est posé à l'origine et le second à `(spanM, riseM)`, tous
 * deux à l'échelle de la maquette. L'appelant place le groupe à la bitte.
 *
 * Renvoie `null` quand la géométrie n'admet pas de caténaire (ligne plus courte
 * que sa corde). Ce n'est pas une erreur : c'est une configuration impossible,
 * et dessiner une ligne droite à la place serait un mensonge sur la tension.
 */
export function buildMooringLine(
  spec: MooringLineSpec,
  scaleRatio: number,
  material: THREE.LineBasicMaterial
): MooringLineHandle | null {
  let solution;
  try {
    solution = solveAsymmetricCatenary({
      X: spec.spanM,
      Y: spec.riseM,
      L: spec.lengthM,
      q: spec.lineWeightNPerM
    });
  } catch {
    return null;
  }

  const points: THREE.Vector3[] = [];
  const u1 = solution.m - solution.h;
  const u2 = solution.m + solution.h;

  for (let i = 0; i < SAMPLES; i += 1) {
    const u = u1 + ((u2 - u1) * i) / (SAMPLES - 1);
    // Position dans le plan vertical de la ligne, origine au sommet de la
    // chaînette : x = a·u, y = a·cosh(u). On décale pour que le point 1 tombe en
    // (0, 0) — c'est le repère que l'appelant attend.
    const xReal = solution.a * u - solution.a * u1;
    const yReal = solution.a * Math.cosh(u) - solution.a * Math.cosh(u1);
    // γ : passage du réel à la maquette. Le signe de Y est déjà porté par u.
    points.push(new THREE.Vector3(xReal / scaleRatio, yReal / scaleRatio, 0));
  }

  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const mesh = new THREE.Line(geometry, material);
  mesh.name = "mooringLine";

  return {
    mesh,
    tensionN: solution.Tmax,
    sagM: solution.y1,
    dispose() {
      geometry.dispose();
      mesh.removeFromParent();
    }
  };
}

/**
 * Matériau de trait pour les aussières.
 *
 * Un `LineBasicMaterial` plutôt qu'un tube : une aussière de maquette fait moins
 * d'un millimètre de diamètre à l'échelle 1:100, donc un tube serait invisible et
 * coûterait des milliers de triangles pour rien. Le trait porte l'information —
 * la courbure — sans simuler une épaisseur qu'on ne verrait pas.
 */
export function createMooringLineMaterial(color: number): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
    linewidth: 1
  });
}
