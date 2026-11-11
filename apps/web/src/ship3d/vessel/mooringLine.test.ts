import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildMooringLine, createMooringLineMaterial } from "./mooringLine";
import { solveAsymmetricCatenary } from "./catenary";

/**
 * Le dessin doit sortir du même solveur que le chiffre.
 *
 * Ces tests ne vérifient pas « ça ressemble à une ligne » : ils vérifient que la
 * géométrie tracée EST la catégorne résolue, aux deux extrémités et en son
 * milieu. Une courbe dessinée à part finirait par diverger du calcul, et
 * l'opérateur verrait une ligne tendue à côté d'un chiffre de ligne molle.
 */

const SPEC = { spanM: 130, riseM: 20, lengthM: 140, lineWeightNPerM: 1200 };
const SCALE = 100;

function build() {
  const handle = buildMooringLine(SPEC, SCALE, createMooringLineMaterial(0xff9e3b));
  expect(handle).not.toBeNull();
  return handle!;
}

function positions(handle: ReturnType<typeof build>): THREE.Vector3[] {
  const attr = handle.mesh.geometry.getAttribute("position");
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < attr.count; i += 1) {
    out.push(new THREE.Vector3(attr.getX(i), attr.getY(i), attr.getZ(i)));
  }
  return out;
}

describe("mooringLine — la courbe tracée est la caténaire résolue", () => {
  it("le premier point tombe sur l'attache 1, à l'échelle maquette", () => {
    const [first] = positions(build());
    expect(first.x).toBeCloseTo(0, 9);
    expect(first.y).toBeCloseTo(0, 9);
    expect(first.z).toBeCloseTo(0, 9);
  });

  it("le dernier point tombe sur l'attache 2, à l'échelle maquette", () => {
    const pts = positions(build());
    const last = pts[pts.length - 1];
    // Portée 130 m à 1:100 → 1,30 m ; élévation 20 m → 0,20 m.
    expect(last.x).toBeCloseTo(130 / SCALE, 6);
    expect(last.y).toBeCloseTo(20 / SCALE, 6);
  });

  it("le point bas approche la flèche analytique sans la dépasser", () => {
    const pts = positions(build());
    const minY = Math.min(...pts.map((p) => p.y));
    const solution = solveAsymmetricCatenary({ X: SPEC.spanM, Y: SPEC.riseM, L: SPEC.lengthM, q: SPEC.lineWeightNPerM });
    const analytic = solution.y1 / SCALE;

    // Le minimum ÉCHANTILLONNÉ ne tombe pas exactement sur le sommet analytique :
    // 96 points ne placent pas forcément un nœud au point le plus bas. L'écart est
    // borné par la courbure et le pas, et il est TOUJOURS du côté positif (le
    // minimum échantillonné est au-dessus du sommet vrai). Exiger l'égalité
    // exacte, comme je l'avais fait, testait la chance de l'échantillonnage et
    // non le code.
    expect(minY).toBeGreaterThan(-analytic);
    expect(minY).toBeLessThan(-analytic + 0.002);
    expect(minY).toBeLessThan(-0.01);
  });

  it("chaque point échantillonné est exactement sur la courbe a·cosh(u)", () => {
    // Vérification point par point plutôt que sur « le milieu » : le milieu de
    // 96 points est l'indice 47,5, pas l'indice 48. J'avais écrit floor(n/2) et
    // testé le mauvais nœud — le code était juste, l'assertion non.
    const pts = positions(build());
    const solution = solveAsymmetricCatenary({ X: SPEC.spanM, Y: SPEC.riseM, L: SPEC.lengthM, q: SPEC.lineWeightNPerM });
    const u1 = solution.m - solution.h;
    const u2 = solution.m + solution.h;
    const x0 = solution.a * u1;
    const y0 = solution.a * Math.cosh(u1);

    for (let i = 0; i < pts.length; i += 1) {
      const u = u1 + ((u2 - u1) * i) / (pts.length - 1);
      const xReal = solution.a * u - x0;
      const yReal = solution.a * Math.cosh(u) - y0;
      // `BufferGeometry` stocke ses positions en float32, soit ~7 chiffres
      // significatifs. Exiger 9 décimales testait la précision du GPU, pas la
      // justesse de la courbe. On tolère une fois et demie l'epsilon float32
      // relatif, ce qui attrape toujours une vraie erreur de formule.
      const tol = 1e-6 * Math.max(1, Math.abs(xReal / SCALE));
      expect(Math.abs(pts[i].x - xReal / SCALE)).toBeLessThan(tol);
      const tolY = 1e-6 * Math.max(1, Math.abs(yReal / SCALE));
      expect(Math.abs(pts[i].y - yReal / SCALE)).toBeLessThan(tolY);
    }
  });

  it("rapporte la tension maximale résolue et la flèche", () => {
    const handle = build();
    const solution = solveAsymmetricCatenary({ X: SPEC.spanM, Y: SPEC.riseM, L: SPEC.lengthM, q: SPEC.lineWeightNPerM });
    expect(handle.tensionN).toBeCloseTo(solution.Tmax, 6);
    expect(handle.sagM).toBeCloseTo(solution.y1, 9);
  });

  it("la ligne reste dans un budget de triangles négligeable", () => {
    // Un trait, pas un tube : 96 segments, aucun triangle. C'est ce qui permet
    // d'afficher des dizaines d'aussières sans peser sur la scène.
    const handle = build();
    const index = handle.mesh.geometry.getIndex();
    expect(index).toBeNull();
    expect(handle.mesh.geometry.getAttribute("position").count).toBe(96);
  });
});

describe("mooringLine — une configuration impossible ne se dessine pas", () => {
  it("renvoie null quand la ligne est plus courte que sa corde", () => {
    // Dessiner une ligne droite à la place serait un mensonge : une ligne
    // parfaitement droite n'existe pas physiquement, elle serait sous tension
    // infinie. Mieux vaut ne rien tracer.
    const handle = buildMooringLine(
      { spanM: 130, riseM: 20, lengthM: 131, lineWeightNPerM: 1200 },
      SCALE,
      createMooringLineMaterial(0xff9e3b)
    );
    expect(handle).toBeNull();
  });
});
