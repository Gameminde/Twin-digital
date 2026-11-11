import { describe, expect, it } from "vitest";
import {
  CONTAINER_SHIP_OPERATION,
  CONTAINER_SHIP_PERMANENCE,
  PLEASURE_CRAFT_CALM_Hs_M,
  evaluateAgainstLimits,
  modelLimits,
  overallVerdict,
  toModelLimit,
  type MotionAxis,
  type MotionLimit
} from "./mooringCriteria";

/**
 * Ces tests verrouillent deux choses que rien d'autre ne protège :
 * la valeur des seuils ROM, et le fait qu'un angle ne se met PAS à l'échelle.
 */

describe("seuils ROM 2.0-11", () => {
  it("reprend les valeurs de la table 4.6.4.22 pour un porte-conteneurs", () => {
    const byAxis = Object.fromEntries(
      CONTAINER_SHIP_OPERATION.map((l) => [l.axis, l])
    ) as Record<MotionAxis, MotionLimit>;

    // Valeurs extraites du PDF officiel, section 4.6.4.
    expect(byAxis.surge.value).toBe(0.5);
    expect(byAxis.sway.value).toBe(0.6);
    expect(byAxis.heave.value).toBe(0.4);
    expect(byAxis.roll.value).toBe(0.5);
    expect(byAxis.pitch.value).toBe(0.5);
    expect(byAxis.yaw.value).toBe(0.5);
  });

  it("nomme sa source pour chaque seuil, jamais une valeur nue", () => {
    for (const limit of [...CONTAINER_SHIP_OPERATION, ...CONTAINER_SHIP_PERMANENCE]) {
      expect(limit.source).toContain("ROM 2.0-11");
      expect(limit.condition.length).toBeGreaterThan(0);
    }
  });

  it("donne des unités cohérentes avec l'axe", () => {
    for (const limit of CONTAINER_SHIP_OPERATION) {
      const rotational = limit.axis === "roll" || limit.axis === "pitch" || limit.axis === "yaw";
      expect(limit.unit).toBe(rotational ? "deg" : "m");
    }
  });

  it("est plus tolérant à l'arrêt qu'en opération, sur chaque axe", () => {
    const op = modelLimits(CONTAINER_SHIP_OPERATION);
    const perm = modelLimits(CONTAINER_SHIP_PERMANENCE);
    for (const axis of Object.keys(op) as MotionAxis[]) {
      expect(perm[axis]).toBeGreaterThanOrEqual(op[axis]);
    }
  });
});

describe("mise à l'échelle de Froude", () => {
  it("divise les translations par le rapport d'échelle", () => {
    expect(toModelLimit({ axis: "surge", value: 0.5, unit: "m", source: "x", condition: "y" }, 100)).toBeCloseTo(
      0.005,
      12
    );
    expect(toModelLimit({ axis: "heave", value: 0.4, unit: "m", source: "x", condition: "y" }, 100)).toBeCloseTo(
      0.004,
      12
    );
  });

  it("laisse les rotations INCHANGÉES — le piège de ce module", () => {
    // Un angle est sans dimension. Sous similitude de Froude il ne se divise pas.
    // Si quelqu'un « corrige » ce comportement en divisant aussi les degrés, le
    // critère de roulis devient 100 fois trop permissif et plus rien ne bloque.
    expect(toModelLimit({ axis: "roll", value: 0.5, unit: "deg", source: "x", condition: "y" }, 100)).toBe(0.5);
    expect(toModelLimit({ axis: "roll", value: 0.5, unit: "deg", source: "x", condition: "y" }, 1)).toBe(0.5);
  });

  it("donne les seuils modèle attendus pour le porte-conteneurs", () => {
    const limits = modelLimits(CONTAINER_SHIP_OPERATION);
    expect(limits.surge).toBeCloseTo(0.005, 12); // 5 mm
    expect(limits.sway).toBeCloseTo(0.006, 12); // 6 mm
    expect(limits.heave).toBeCloseTo(0.004, 12); // 4 mm
    expect(limits.roll).toBeCloseTo(0.5, 12); // 0.5°
  });
});

describe("évaluation d'une mesure", () => {
  const limits = CONTAINER_SHIP_OPERATION;

  it("accepte une mesure sous le seuil", () => {
    const verdicts = evaluateAgainstLimits({ roll: 0.3 }, [
      { axis: "roll", value: 0.5, unit: "deg", source: "s", condition: "c" }
    ]);
    expect(verdicts[0].verdict).toBe("within");
    expect(verdicts[0].ratio).toBeCloseTo(0.6, 12);
  });

  it("refuse une mesure au-delà, dans les deux sens", () => {
    // Les seuils ROM sont bilatéraux : −0,7° viole ±0,5° autant que +0,7°.
    for (const value of [0.7, -0.7]) {
      const verdicts = evaluateAgainstLimits({ roll: value }, [
        { axis: "roll", value: 0.5, unit: "deg", source: "s", condition: "c" }
      ]);
      expect(verdicts[0].verdict).toBe("exceeded");
    }
  });

  it("ne confond PAS une mesure absente avec un zéro", () => {
    // C'est la règle de tout le laboratoire : une donnée manquante n'est pas une
    // donnée favorable. Un `null` traité comme 0 passerait tous les critères.
    for (const missing of [null, undefined]) {
      const verdicts = evaluateAgainstLimits({ roll: missing }, [
        { axis: "roll", value: 0.5, unit: "deg", source: "s", condition: "c" }
      ]);
      expect(verdicts[0].verdict).toBe("unknown");
      expect(verdicts[0].measured).toBeNull();
      expect(verdicts[0].ratio).toBeNull();
    }
  });

  it("traite NaN et Infinity comme absents, pas comme énormes", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const verdicts = evaluateAgainstLimits({ roll: bad }, [
        { axis: "roll", value: 0.5, unit: "deg", source: "s", condition: "c" }
      ]);
      expect(verdicts[0].verdict).toBe("unknown");
    }
  });

  it("mesure une translation en mètres modèle, pas en mètres réels", () => {
    // 5 mm modèle = 0,5 m réel = exactement le seuil. 6 mm le dépasse.
    const atLimit = evaluateAgainstLimits({ surge: 0.005 }, [
      { axis: "surge", value: 0.5, unit: "m", source: "s", condition: "c" }
    ]);
    expect(atLimit[0].verdict).toBe("within");

    const over = evaluateAgainstLimits({ surge: 0.006 }, [
      { axis: "surge", value: 0.5, unit: "m", source: "s", condition: "c" }
    ]);
    expect(over[0].verdict).toBe("exceeded");
  });

  it("rend un verdict par axe, dans l'ordre des seuils", () => {
    const verdicts = evaluateAgainstLimits({ surge: 0.001, roll: 2.0 }, limits);
    expect(verdicts.map((v) => v.axis)).toEqual(limits.map((l) => l.axis));
    expect(verdicts.length).toBe(6);
  });
});

describe("verdict global", () => {
  it("un seul axe hors critère suffit à refuser", () => {
    const verdicts = evaluateAgainstLimits({ surge: 0.001, roll: 5 }, CONTAINER_SHIP_OPERATION);
    expect(overallVerdict(verdicts)).toBe("exceeded");
  });

  it("reste inconnu tant qu'un axe n'est pas mesuré", () => {
    // Même avec tous les axes mesurés conformes sauf un absent.
    const partial = evaluateAgainstLimits({ surge: 0.001, sway: 0.001, heave: 0.001 }, CONTAINER_SHIP_OPERATION);
    expect(overallVerdict(partial)).toBe("unknown");
  });

  it("ne déclare conforme que si tout est mesuré et sous les seuils", () => {
    const complete = evaluateAgainstLimits(
      { surge: 0.001, sway: 0.001, heave: 0.001, roll: 0.1, pitch: 0.1, yaw: 0.1 },
      CONTAINER_SHIP_OPERATION
    );
    expect(overallVerdict(complete)).toBe("within");
  });

  it("n'est jamais conforme sur une liste vide de mesures", () => {
    expect(overallVerdict(evaluateAgainstLimits({}, CONTAINER_SHIP_OPERATION))).toBe("unknown");
  });
});

describe("constante d'agitation", () => {
  it("vaut 0,30 m et ne s'applique qu'à la plaisance", () => {
    // Gardée nommée pour qu'on ne l'applique pas par confusion au porte-conteneurs.
    expect(PLEASURE_CRAFT_CALM_Hs_M).toBe(0.3);
  });
});
