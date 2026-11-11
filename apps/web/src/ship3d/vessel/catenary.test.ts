import { describe, expect, it } from "vitest";
import {
  CatenaryError,
  clearsSeabed,
  seabedMarginM,
  solveAsymmetricCatenary,
  solveSymmetricCatenary,
  solveTwoZoneCatenary
} from "./catenary";

/**
 * Fixtures caténaire — vérifiées indépendamment avant d'être testées.
 *
 * Les valeurs T1 et T2 de `docs/research/AMARRAGE_ET_CATHENAIRE.md` §9.3 ont été
 * recalculées par un solveur séparé (Newton pour T1, système 3-équations pour T2)
 * et concordent à six chiffres significatifs. Ce ne sont donc pas des nombres
 * recopiés d'un document : ce sont deux points de contrôle.
 *
 * CE FICHIER NE CONTIENT PLUS LE SOLVEUR. Il l'a contenu : l'implémentation et
 * ses assertions vivaient dans le même fichier, ce qui signifie que la production
 * n'avait aucune caténaire alors que huit tests passaient au vert. Un test qui
 * porte l'implémentation ne teste pas l'implémentation — il la contient.
 *
 * Le solveur est désormais dans `catenary.ts`, et ce fichier ne fait que
 * l'appeler.
 */

describe("caténaire — fixture T1 du document", () => {
  // X = 400 m, L = 430 m, q = 1200 N/m
  const solution = solveSymmetricCatenary({ X: 400, L: 430, q: 1200 });

  it("retrouve a = 301,4399 m", () => {
    expect(solution.a).toBeCloseTo(301.4399, 3);
  });

  it("retrouve H = 361,728 kN", () => {
    expect(solution.H / 1000).toBeCloseTo(361.728, 2);
  });

  it("retrouve T = 444,310 kN", () => {
    expect(solution.T / 1000).toBeCloseTo(444.31, 2);
  });

  it("respecte l'équilibre vertical T = q·sqrt(a² + (L/2)²)", () => {
    const expected = 1200 * Math.hypot(solution.a, 215);
    expect(solution.T).toBeCloseTo(expected, 6);
  });

  it("vérifie la fermeture géométrique a·sinh(X/2a) = L/2", () => {
    // C'est l'équation que le solveur résout. La vérifier directement plutôt que
    // seulement via des valeurs tabulées rend le test indépendant de la fixture :
    // une erreur de signe dans `f` passerait les trois constantes si les
    // constantes avaient été produites par le même bug.
    const residual = solution.a * Math.sinh(200 / solution.a) - 215;
    expect(Math.abs(residual)).toBeLessThan(1e-6);
  });
});

describe("caténaire — comportements limites", () => {
  it("refuse une ligne plus courte que sa corde avec TAUT", () => {
    // Ce n'est pas une erreur de convergence : c'est un état physique.
    expect(() => solveSymmetricCatenary({ X: 140, L: 141, q: 1200 })).not.toThrow();
    try {
      solveSymmetricCatenary({ X: 400, L: 400, q: 1200 });
      expect.unreachable("aurait dû lever");
    } catch (error) {
      expect(error).toBeInstanceOf(CatenaryError);
      expect((error as CatenaryError).code).toBe("TAUT");
    }
  });

  it("refuse un domaine invalide avec OUT_OF_DOMAIN", () => {
    // Ce code existait dans le type mais n'était jamais produit : l'ancienne
    // implémentation forçait `"OUT_OF_DOMAIN" as never`, c'est-à-dire qu'elle
    // contournait le type au lieu de l'étendre. Le code est maintenant dans
    // l'union, et ce test prouve qu'il est réellement émis.
    for (const bad of [
      { X: 0, L: 430, q: 1200 },
      { X: -400, L: 430, q: 1200 },
      { X: 400, L: 0, q: 1200 },
      { X: 400, L: 430, q: 0 },
      { X: Number.NaN, L: 430, q: 1200 }
    ]) {
      try {
        solveSymmetricCatenary(bad);
        expect.unreachable(`aurait dû lever pour ${JSON.stringify(bad)}`);
      } catch (error) {
        expect(error).toBeInstanceOf(CatenaryError);
        expect((error as CatenaryError).code).toBe("OUT_OF_DOMAIN");
      }
    }
  });

  it("le paramètre a DÉCROÎT quand la ligne se détend", () => {
    // a = H/q : une ligne détendue tire moins horizontalement, donc a diminue.
    // J'avais d'abord écrit l'inverse, en confondant a avec la flèche. C'est la
    // flèche qui grandit ; le paramètre de forme, lui, rétrécit. Une assertion
    // inversée sur ce point passerait un code faux.
    const taut = solveSymmetricCatenary({ X: 400, L: 410, q: 1200 });
    const slack = solveSymmetricCatenary({ X: 400, L: 460, q: 1200 });
    expect(slack.a).toBeLessThan(taut.a);
    expect(slack.sag).toBeGreaterThan(taut.sag);
    expect(slack.H).toBeLessThan(taut.H);
  });

  it("la tension horizontale décroît de façon monotone avec le mou", () => {
    // La séquence complète, du plus tendu au plus détendu.
    let previous = Number.POSITIVE_INFINITY;
    for (const L of [401, 410, 430, 460, 500, 800, 2000]) {
      const { H } = solveSymmetricCatenary({ X: 400, L, q: 1200 });
      expect(H).toBeLessThan(previous);
      expect(H).toBeGreaterThan(0);
      previous = H;
    }
  });

  it("ne renvoie jamais NaN sur une entrée valide", () => {
    for (const L of [401, 420, 450, 500, 800]) {
      const solution = solveSymmetricCatenary({ X: 400, L, q: 1200 });
      expect(Number.isFinite(solution.a)).toBe(true);
      expect(Number.isFinite(solution.H)).toBe(true);
      expect(Number.isFinite(solution.T)).toBe(true);
      expect(Number.isFinite(solution.sag)).toBe(true);
    }
  });

  it("émet une flèche qui dépasse le tirant d'eau dès un peu de mou", () => {
    // CONSTAT IMPORTANT, découvert en testant : la formule à une zone n'est
    // valable que sur une bande étroite. Sur une portée de 400 m et 35 m de fond,
    // il suffit de 25 m de mou pour que la flèche dépasse le fond — la ligne
    // touche, et le modèle à deux zones devient obligatoire, pas optionnel.
    const depth = 35;
    const slightlySlack = solveSymmetricCatenary({ X: 400, L: 405, q: 1200 });
    expect(slightlySlack.sag).toBeLessThan(depth); // 27,5 m : encore au-dessus

    const t1 = solveSymmetricCatenary({ X: 400, L: 430, q: 1200 });
    expect(t1.sag).toBeGreaterThan(depth); // 68,8 m : touche le fond
  });
});

describe("caténaire — validité du domaine à une zone", () => {
  it("clearsSeabed distingue les deux régimes sur la fixture réelle", () => {
    // Le contrôle qui décide si le résultat a un sens. Sans lui, une ligne posée
    // sur le fond renvoie une tension calculée comme si elle était suspendue —
    // c'est-à-dire une tension fausse, et rien ne le signale.
    const slightlySlack = solveSymmetricCatenary({ X: 400, L: 405, q: 1200 });
    const t1 = solveSymmetricCatenary({ X: 400, L: 430, q: 1200 });

    expect(clearsSeabed(slightlySlack, 35)).toBe(true);
    expect(clearsSeabed(t1, 35)).toBe(false);
  });

  it("seabedMarginM donne la marge signée, pas seulement un booléen", () => {
    // L'opérateur a besoin de savoir DE COMBIEN la ligne déborde pour choisir un
    // mou, pas seulement qu'elle déborde. Un booléen serait une information
    // perdue.
    const t1 = solveSymmetricCatenary({ X: 400, L: 430, q: 1200 });
    const margin = seabedMarginM(t1, 35);
    expect(margin).toBeLessThan(0);
    // Marge = fond − flèche, exactement.
    expect(margin).toBeCloseTo(35 - t1.sag, 9);
  });

  it("refuse une hauteur d'eau invalide plutôt que de renvoyer un faux verdict", () => {
    const solution = solveSymmetricCatenary({ X: 400, L: 430, q: 1200 });
    for (const bad of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      try {
        clearsSeabed(solution, bad);
        expect.unreachable(`aurait dû lever pour ${bad}`);
      } catch (error) {
        expect(error).toBeInstanceOf(CatenaryError);
        expect((error as CatenaryError).code).toBe("OUT_OF_DOMAIN");
      }
    }
  });

  it("la profondeur d'eau à laquelle la ligne touche est exactement la flèche", () => {
    // Point de bascule : c'est la borne du domaine du modèle. La trouver par
    // dichotomie plutôt que de la lire rend le test indépendant du solveur.
    const solution = solveSymmetricCatenary({ X: 400, L: 420, q: 1200 });
    let lo = 0;
    let hi = 200;
    for (let i = 0; i < 200; i += 1) {
      const mid = (lo + hi) / 2;
      if (clearsSeabed(solution, mid)) hi = mid;
      else lo = mid;
    }
    expect((lo + hi) / 2).toBeCloseTo(solution.sag, 6);
  });
});

// ---------------------------------------------------------------------------
// Cas général Y ≠ 0 — fixture §1.7.2 du document
// ---------------------------------------------------------------------------

describe("caténaire dissymétrique — fixture §1.7.2", () => {
  // X = 130 m, Y = 20 m, L = 140 m, q = 1200 N/m.
  // C'est le cas d'une aussière entre un orin et un point d'ancrage : les deux
  // attaches ne sont JAMAIS à la même hauteur sur un vrai poste d'amarrage, et
  // le solveur symétrique ne peut donc pas décrire une aussière réelle.
  const sol = solveAsymmetricCatenary({ X: 130, Y: 20, L: 140, q: 1200 });

  it("retrouve a = 104,394 270 296 m", () => {
    expect(sol.a).toBeCloseTo(104.39427029628596, 8);
  });

  it("retrouve m = artanh(Y/L) et tanh(m) = 1/7", () => {
    expect(sol.m).toBeCloseTo(0.14384103622589046, 12);
    // Le contrôle du document : tanh(m) doit redonner exactement Y/L = 1/7.
    expect(Math.tanh(sol.m)).toBeCloseTo(20 / 140, 12);
  });

  it("retrouve la tension horizontale H = 125,273 kN", () => {
    expect(sol.H / 1000).toBeCloseTo(125.2731243555, 6);
  });

  it("retrouve la tension maximale au point haut T2 = 163,909 kN", () => {
    expect(sol.T2 / 1000).toBeCloseTo(163.9088562129, 6);
    expect(sol.T1 / 1000).toBeCloseTo(139.9088562129, 6);
    expect(sol.Tmax).toBe(sol.T2);
  });

  it("retrouve le sommet 12,196 m sous le point bas", () => {
    expect(sol.y1).toBeCloseTo(12.19644321448783, 8);
    expect(sol.y2).toBeCloseTo(32.19644321448783, 8);
  });

  // --- Les cinq invariants indépendants du chemin de calcul ---------------

  it("invariant 1 — la géométrie se referme : y2 − y1 = Y", () => {
    expect(sol.y2 - sol.y1 - 20).toBeLessThan(1e-10);
    expect(Math.abs(sol.y2 - sol.y1 - 20)).toBeLessThan(1e-10);
  });

  it("invariant 2 — la longueur développée est respectée", () => {
    const u1 = sol.m - sol.h;
    const u2 = sol.m + sol.h;
    const length = sol.a * (Math.sinh(u2) - Math.sinh(u1));
    expect(Math.abs(length - 140)).toBeLessThan(1e-10);
  });

  it("invariant 3 — l'équilibre vertical global : V2 − V1 = qL", () => {
    // Le poids total de la ligne doit être porté par les deux attaches. C'est
    // l'invariant qui attrape une erreur de signe dans les composantes verticales.
    expect(Math.abs(sol.V2 - sol.V1 - 1200 * 140)).toBeLessThan(1e-6);
  });

  it("invariant 4 — T² = H² + V² à chaque attache", () => {
    for (const [T, V] of [
      [sol.T1, sol.V1],
      [sol.T2, sol.V2]
    ]) {
      const lhs = T * T;
      const rhs = sol.H * sol.H + V * V;
      expect(Math.abs(lhs - rhs) / lhs).toBeLessThan(1e-9);
    }
  });

  it("invariant 5 — T = q(y + a) à chaque attache", () => {
    expect(Math.abs(sol.T1 - 1200 * (sol.y1 + sol.a)) / sol.T1).toBeLessThan(1e-12);
    expect(Math.abs(sol.T2 - 1200 * (sol.y2 + sol.a)) / sol.T2).toBeLessThan(1e-12);
  });

  it("u2 − u1 = X/a", () => {
    expect(Math.abs(2 * sol.h - 130 / sol.a)).toBeLessThan(1e-12);
  });
});

describe("caténaire dissymétrique — cohérence avec le cas symétrique", () => {
  it("Y = 0 redonne exactement le solveur symétrique", () => {
    // Le cas dissymétrique doit DÉGÉNÉRER proprement : deux solveurs qui ne
    // concordent pas sur le cas commun signalent une convention différente, et
    // c'est le genre d'écart qui ne se voit pas dans une interface.
    const asym = solveAsymmetricCatenary({ X: 400, Y: 0, L: 430, q: 1200 });
    const sym = solveSymmetricCatenary({ X: 400, L: 430, q: 1200 });
    expect(asym.a).toBeCloseTo(sym.a, 6);
    expect(asym.H).toBeCloseTo(sym.H, 3);
    expect(asym.T1).toBeCloseTo(sym.T, 3);
    expect(asym.T2).toBeCloseTo(sym.T, 3);
    expect(asym.y1).toBeCloseTo(sym.sag, 6);
    expect(asym.y2).toBeCloseTo(sym.sag, 6);
  });

  it("Y négatif est accepté — une attache plus basse que l'autre", () => {
    // Une aussière descend du navire vers le quai : le cas courant est Y < 0.
    const sol = solveAsymmetricCatenary({ X: 130, Y: -20, L: 140, q: 1200 });
    expect(sol.y2 - sol.y1).toBeCloseTo(-20, 9);
    // La tension maximale est alors à l'attache HAUTE, donc au point 1.
    expect(sol.Tmax).toBe(sol.T1);
  });

  it("refuse une ligne plus courte que sa corde, même en biais", () => {
    // Cordè = √(130² + 20²) = 131,529 m. À 131 m la ligne est trop courte.
    try {
      solveAsymmetricCatenary({ X: 130, Y: 20, L: 131, q: 1200 });
      expect.unreachable("aurait dû lever");
    } catch (error) {
      expect(error).toBeInstanceOf(CatenaryError);
      expect((error as CatenaryError).code).toBe("TAUT");
    }
    // À 132 m elle existe.
    expect(() => solveAsymmetricCatenary({ X: 130, Y: 20, L: 132, q: 1200 })).not.toThrow();
  });

  it("refuse un domaine invalide avec OUT_OF_DOMAIN", () => {
    for (const bad of [
      { X: 0, Y: 20, L: 140, q: 1200 },
      { X: 130, Y: 20, L: 0, q: 1200 },
      { X: 130, Y: 20, L: 140, q: 0 },
      { X: 130, Y: Number.NaN, L: 140, q: 1200 }
    ]) {
      try {
        solveAsymmetricCatenary(bad);
        expect.unreachable(`aurait dû lever pour ${JSON.stringify(bad)}`);
      } catch (error) {
        expect(error).toBeInstanceOf(CatenaryError);
        expect((error as CatenaryError).code).toBe("OUT_OF_DOMAIN");
      }
    }
  });

  it("la tension croît de façon monotone quand la ligne se tend", () => {
    let previous = Number.POSITIVE_INFINITY;
    for (const L of [133, 140, 160, 200, 300, 600]) {
      const { H } = solveAsymmetricCatenary({ X: 130, Y: 20, L, q: 1200 });
      expect(H).toBeLessThan(previous);
      expect(H).toBeGreaterThan(0);
      previous = H;
    }
  });
});
// ---------------------------------------------------------------------------
// Régime à deux zones — fixture §4.5
// ---------------------------------------------------------------------------

describe("caténaire à deux zones — fixture §4.5", () => {
  // X = 400 m, d = 35 m, L = 430 m, q = 1200 N/m. C'est le cas NORMAL d'une
  // ligne de mouillage : sur 400 m de portée et 35 m de fond, il suffit de 25 m
  // de mou pour que la ligne repose sur le fond.
  const sol = solveTwoZoneCatenary({ X: 400, depthM: 35, totalLengthM: 430, q: 1200 });

  it("retrouve a = 1,843 154 m", () => {
    expect(sol.a).toBeCloseTo(1.843154, 5);
  });

  it("retrouve la longueur suspendue Ls = 36,797 m", () => {
    expect(sol.suspendedLengthM).toBeCloseTo(36.797, 2);
  });

  it("satisfait l'identité de contrôle Ls² = d² + 2ad", () => {
    // C'est l'identité qui a servi à valider le calcul du document. La vérifier
    // ici rend le test indépendant de la valeur tabulée.
    const expected = Math.sqrt(35 * 35 + 2 * sol.a * 35);
    expect(sol.suspendedLengthM).toBeCloseTo(expected, 9);
  });

  it("la longueur au fond vaut le reste", () => {
    expect(sol.bottomLengthM).toBeCloseTo(430 - sol.suspendedLengthM, 9);
    expect(sol.bottomLengthM).toBeGreaterThan(0);
  });

  it("la ligne suspendue est plus longue que sa portée horizontale", () => {
    // Le contrôle que le document exige en assertion : une longueur d'arc
    // inférieure à sa corde horizontale est géométriquement impossible.
    expect(sol.suspendedLengthM).toBeGreaterThan(sol.liftOffXM);
  });

  it("le point de décollage est le sommet de la chaînette", () => {
    // À u = arcosh(1 + d/a), la composante verticale est nulle par construction.
    // On vérifie que u est bien celui de la profondeur.
    expect(sol.a * (Math.cosh(sol.u) - 1)).toBeCloseTo(35, 6);
  });

  it("la tension au fond est purement horizontale et constante", () => {
    expect(sol.H).toBeCloseTo(1200 * sol.a, 6);
    expect(sol.H).toBeGreaterThan(0);
  });
});

describe("caténaire à deux zones — refus honnêtes", () => {
  it("refuse une ligne trop courte pour atteindre l'ancre", () => {
    // Corde = √(400² + 35²) = 401,53 m.
    try {
      solveTwoZoneCatenary({ X: 400, depthM: 35, totalLengthM: 400, q: 1200 });
      expect.unreachable("aurait dû lever");
    } catch (error) {
      expect(error).toBeInstanceOf(CatenaryError);
      expect((error as CatenaryError).code).toBe("TAUT");
    }
  });

  it("refuse le cas dégénéré du document plutôt que de renvoyer un faux a", () => {
    // Le document signale qu'à X = 400, d = 35, q = 1200, il n'existe AUCUNE
    // solution à deux zones dès que L atteint ~450 m : la longueur suspendue
    // croît avec a, donc au-delà d'un certain mou la chaînette ne peut plus
    // descendre assez pour rester en contact. Ce module doit le dire, pas
    // inventer une racine.
    try {
      solveTwoZoneCatenary({ X: 400, depthM: 35, totalLengthM: 600, q: 1200 });
      expect.unreachable("aurait dû lever — cas sans contact possible");
    } catch (error) {
      expect(error).toBeInstanceOf(CatenaryError);
      expect((error as CatenaryError).code).toBe("NO_TWO_ZONE_SOLUTION");
    }
  });

  it("refuse un domaine invalide", () => {
    for (const bad of [
      { X: 0, depthM: 35, totalLengthM: 430, q: 1200 },
      { X: 400, depthM: 0, totalLengthM: 430, q: 1200 },
      { X: 400, depthM: 35, totalLengthM: 0, q: 1200 },
      { X: 400, depthM: 35, totalLengthM: 430, q: 0 }
    ]) {
      try {
        solveTwoZoneCatenary(bad);
        expect.unreachable(`aurait dû lever pour ${JSON.stringify(bad)}`);
      } catch (error) {
        expect(error).toBeInstanceOf(CatenaryError);
        expect((error as CatenaryError).code).toBe("OUT_OF_DOMAIN");
      }
    }
  });
});