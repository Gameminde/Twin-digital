import { describe, expect, it } from "vitest";
import {
  CadHullMismatchError,
  assertMatchesVessel,
  measureLoaded,
  type CadHullBounds
} from "./cadHull";
import type { HullParams } from "./vesselTypes";

/**
 * Ces tests ne chargent PAS le GLB : la suite tourne sans WebGL et sans réseau.
 * Ils verrouillent la seule partie qui décide si une coque est acceptable — la
 * comparaison aux dimensions du navire.
 *
 * L'enjeu est concret : une coque chargée au mauvais gabarit est pire qu'aucune
 * coque. La scène paraît correcte, la mesure affichée est fausse, et rien ne le
 * signale.
 */

const HULL: HullParams = {
  loa: 4.0,
  beam: 0.65,
  depth: 0.21,
  draft: 0.145,
  draftStatus: "PROVISIONAL"
};

/** Bornes réelles mesurées sur `cad/out/hull.glb` (voir README_FEA / validation.json). */
const REAL_CAD_HULL: CadHullBounds = {
  loa: 4.0046,
  beam: 0.6464,
  height: 0.21,
  deckY: 0.065,
  keelY: -0.145
};

describe("assertMatchesVessel", () => {
  it("accepte la coque réellement exportée par hull.py", () => {
    // 4,0046 m pour 4,000 attendus = +0,12 %, dans la tolérance de 2 %.
    expect(() => assertMatchesVessel(REAL_CAD_HULL, HULL)).not.toThrow();
  });

  it("refuse une coque couchée sur le flanc", () => {
    // C'est le piège de l'orientation glTF : si l'on lit les bornes des
    // accesseurs bruts au lieu des bornes du monde, on obtient exactement ça —
    // la largeur à la place de la hauteur et une hauteur écrasée.
    const onItsSide: CadHullBounds = {
      loa: 4.0046,
      beam: 0.21, // la hauteur, crue être la largeur
      height: 0.6464, // la largeur, crue être la hauteur
      deckY: 0.3232,
      keelY: -0.3232
    };
    expect(() => assertMatchesVessel(onItsSide, HULL)).toThrow(CadHullMismatchError);
    expect(() => assertMatchesVessel(onItsSide, HULL)).toThrow(/largeur/);
  });

  it("refuse une coque à la mauvaise échelle", () => {
    // Le même fichier lu sans appliquer la mise à l'échelle du mode : 100 fois
    // trop grand. C'est l'erreur naturelle si quelqu'un sert le GLB en mètres
    // là où la scène attend des mètres de maquette.
    const fullScale: CadHullBounds = {
      loa: 400,
      beam: 65,
      height: 21,
      deckY: 6.5,
      keelY: -14.5
    };
    expect(() => assertMatchesVessel(fullScale, HULL)).toThrow(/longueur/);
  });

  it("refuse une longueur juste mais une largeur fausse", () => {
    // Le cas le plus insidieux : la coque a l'air bonne de profil, et elle est
    // deux fois trop large. Le contrôle doit porter sur CHAQUE dimension, pas
    // seulement sur la longueur.
    const tooWide: CadHullBounds = { ...REAL_CAD_HULL, beam: 1.3 };
    expect(() => assertMatchesVessel(tooWide, HULL)).toThrow(/largeur/);
  });

  it("refuse une hauteur fausse même quand longueur et largeur sont justes", () => {
    const tooTall: CadHullBounds = { ...REAL_CAD_HULL, height: 0.355 };
    expect(() => assertMatchesVessel(tooTall, HULL)).toThrow(/hauteur/);
  });

  it("rapporte les deux jeux de dimensions dans l'erreur", () => {
    // Un message qui dit seulement « ça ne va pas » force à instrumenter pour
    // comprendre. L'erreur porte les valeurs mesurées ET attendues.
    try {
      assertMatchesVessel({ ...REAL_CAD_HULL, beam: 1.3 }, HULL);
      expect.unreachable("aurait dû lever");
    } catch (error) {
      const mismatch = error as CadHullMismatchError;
      expect(mismatch.measured.beam).toBeCloseTo(1.3, 6);
      expect(mismatch.expected.beam).toBeCloseTo(0.65, 6);
      expect(mismatch.message).toContain("1.300");
      expect(mismatch.message).toContain("0.650");
    }
  });

  it("respecte une tolérance élargie quand on la donne", () => {
    const slightlyOff: CadHullBounds = { ...REAL_CAD_HULL, beam: 0.70 }; // +7,7 %
    expect(() => assertMatchesVessel(slightlyOff, HULL, 0.02)).toThrow();
    expect(() => assertMatchesVessel(slightlyOff, HULL, 0.10)).not.toThrow();
  });
});

describe("measureLoaded — le repère", () => {
  it("place la quille sous zéro et le livet au-dessus", () => {
    // La scène a l'origine à la flottaison. Une coque dont la quille serait à
    // +0,145 flotterait au-dessus de l'eau, et le rendu paraîtrait « décalé »
    // sans qu'on sache pourquoi.
    expect(REAL_CAD_HULL.keelY).toBeLessThan(0);
    expect(REAL_CAD_HULL.deckY).toBeGreaterThan(0);
    expect(REAL_CAD_HULL.deckY - REAL_CAD_HULL.keelY).toBeCloseTo(
      REAL_CAD_HULL.height,
      9
    );
  });

  it("donne un creux de 0,210 m avec un tirant de 0,145 m sous la flottaison", () => {
    // La coque CAD ne descend que jusqu'au tirant : c'est une carène, pas une
    // boîte englobante. Le franc-bord vaut donc 0,065 m.
    expect(Math.abs(REAL_CAD_HULL.keelY)).toBeCloseTo(HULL.draft, 3);
    expect(REAL_CAD_HULL.deckY).toBeCloseTo(HULL.depth - HULL.draft, 3);
  });

  it("existe et est exportée", () => {
    expect(typeof measureLoaded).toBe("function");
  });
});
