import { describe, expect, it } from "vitest";
import {
  DARK_TOKENS,
  FILL_ONLY_TOKEN_NAMES,
  LIGHT_TOKENS,
  MIN_TEXT_CONTRAST,
  STATE_TOKEN_NAMES,
  SURFACE_TOKEN_NAMES,
  TEXT_STATE_TOKEN_NAMES,
  composite,
  contrast,
  contrastOnSurface
} from "./designTokens";

/**
 * Contrat des couleurs d'état, dans les deux thèmes.
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * Le thème clair ne redéfinissait pas les couleurs d'état. Elles héritaient donc
 * de leurs valeurs sombres, calibrées pour un fond `#202329` :
 *
 *     --status-warning  #fab219  sur blanc → 1,83:1
 *     --status-critical #ff8f97  sur blanc → 2,18:1
 *     --status-nominal  #c2c6cf  sur blanc → 1,71:1
 *
 * Le minimum pour du texte est 4,5:1. L'instrument affichait donc ses alarmes
 * dans une couleur quasi illisible dès que l'opérateur passait en thème clair.
 * Ce n'est pas un défaut esthétique : c'est une alarme qu'on ne voit pas.
 *
 * Aucun test ne l'attrapait, parce qu'une feuille de style n'était vérifiable
 * par rien. Ce fichier mesure les contrastes réels, dans les deux thèmes.
 *
 * Ce n'est pas un test d'esthétique — il ne prouve pas que l'écran est beau. Il
 * prouve qu'aucun état ne devient invisible, ce qui est le seul point où une
 * refonte peut mentir sans qu'on s'en aperçoive.
 */

describe("les deux thèmes définissent le même jeu d'états", () => {
  it("aucun jeton d'état ne manque au thème clair", () => {
    // Cause racine du défaut : un jeton absent du thème clair hérite
    // silencieusement de sa valeur sombre. Un héritage de couleur n'est pas un
    // repli inoffensif — c'est une couleur pensée pour un autre fond.
    const missing = STATE_TOKEN_NAMES.filter((name) => !(name in LIGHT_TOKENS));
    expect(missing, `absents du thème clair : ${missing.join(", ")}`).toEqual([]);
  });

  it("aucun jeton d'état ne manque au thème sombre", () => {
    const missing = STATE_TOKEN_NAMES.filter((name) => !(name in DARK_TOKENS));
    expect(missing, `absents du thème sombre : ${missing.join(", ")}`).toEqual([]);
  });

  it("le thème clair redéfinit l'encre des surfaces teintées", () => {
    // Ce jeton n'existait que dans le thème sombre : un texte posé sur un
    // bandeau de statut gardait alors une encre claire sur un fond clair.
    expect(LIGHT_TOKENS["--text-on-tinted-surface"]).toBeDefined();
  });

  it("les deux thèmes déclarent la même liste de surfaces", () => {
    for (const surface of SURFACE_TOKEN_NAMES) {
      expect(DARK_TOKENS[surface], `sombre : ${surface}`).toBeDefined();
      expect(LIGHT_TOKENS[surface], `clair : ${surface}`).toBeDefined();
    }
  });
});

describe("contraste — aucun état ne devient illisible", () => {
  for (const [themeName, tokens] of [
    ["sombre", DARK_TOKENS],
    ["clair", LIGHT_TOKENS]
  ] as const) {
    for (const state of TEXT_STATE_TOKEN_NAMES) {
      it(`${themeName} — ${state} reste lisible sur chaque surface`, () => {
        for (const surface of SURFACE_TOKEN_NAMES) {
          const ratio = contrastOnSurface(tokens, state, surface);
          expect(
            ratio,
            `${themeName} : ${state} sur ${surface} = ${ratio.toFixed(2)}:1`
          ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        }
      });
    }
  }

  it("les jetons d'aplat ne sont pas soumis au seuil de texte", () => {
    // `-strong` porte la teinte saturée pour les points et les barres. Exiger
    // 4,5:1 d'un aplat est une erreur : le seuil WCAG de contraste de texte ne
    // s'applique pas à une forme pleine. Les assombrir pour « corriger » un
    // contraste de texte aurait affadi les pastilles sans raison.
    expect([...FILL_ONLY_TOKEN_NAMES]).toEqual(
      expect.arrayContaining(["--status-critical-strong", "--status-recording-strong"])
    );
    for (const name of FILL_ONLY_TOKEN_NAMES) {
      expect(TEXT_STATE_TOKEN_NAMES as readonly string[]).not.toContain(name);
    }
  });

  it("chaque jeton d'aplat reste visible comme forme sur la carte", () => {
    // Un aplat n'a pas besoin de lisibilité de TEXTE, mais il doit rester
    // visible comme FORME : 3:1 est le seuil WCAG pour un composant d'interface.
    for (const [themeName, tokens] of [
      ["sombre", DARK_TOKENS],
      ["clair", LIGHT_TOKENS]
    ] as const) {
      for (const name of FILL_ONLY_TOKEN_NAMES) {
        const ratio = contrastOnSurface(tokens, name, "--bg-card");
        expect(ratio, `${themeName} : ${name} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("la composition des transparences est correcte", () => {
  it("un gris à 50 % sur du blanc donne un gris moyen", () => {
    // Vérification de l'outil lui-même : si `composite` se trompait, tous les
    // contrastes ci-dessus seraient faux, dans un sens ou dans l'autre.
    expect(composite("rgba(0, 0, 0, 0.5)", "#ffffff")).toBe("#808080");
  });

  it("une couleur opaque ignore son fond", () => {
    expect(composite("#123456", "#ffffff")).toBe("#123456");
    expect(composite("#123456", "#000000")).toBe("#123456");
  });

  it("un alpha nul rend exactement le fond", () => {
    expect(composite("rgba(255, 0, 0, 0)", "#00ff00")).toBe("#00ff00");
  });

  it("une carte translucide assombrit bien la toile claire du thème sombre", () => {
    // La toile du thème sombre est un clay-stone clair (#ded7cd) et les cartes
    // sont des voiles sombres. Si la composition était ignorée, on croirait
    // que la carte est claire et tous les contrastes seraient inversés.
    //
    // Le seuil est 8:1 et non 10:1 : la carte composée sort à #2f3136, soit
    // 9,12:1 avec la toile. C'est un écart franc — la carte est bien sombre —
    // sans exiger une valeur que le voile à 92 % ne peut pas atteindre.
    const card = composite(DARK_TOKENS["--bg-card"], DARK_TOKENS["--bg-canvas"]);
    expect(contrast(card, DARK_TOKENS["--bg-canvas"])).toBeGreaterThan(8);
  });
});

describe("hiérarchie — l'alarme domine", () => {
  for (const [themeName, tokens] of [
    ["sombre", DARK_TOKENS],
    ["clair", LIGHT_TOKENS]
  ] as const) {
    it(`${themeName} — le critique est plus contrasté que l'avertissement`, () => {
      // Une alarme critique doit dominer. Si un état moins grave devenait plus
      // sombre qu'elle, le regard irait au mauvais endroit — et dans un
      // instrument, le regard qui va au mauvais endroit est un incident.
      const critical = contrastOnSurface(tokens, "--status-critical", "--bg-card");
      const warning = contrastOnSurface(tokens, "--status-warning", "--bg-card");
      expect(critical).toBeGreaterThan(warning);
    });
  }
});

describe("les couleurs d'état gardent leur famille de teinte", () => {
  /** Composante rouge dominante = alarme chaude. */
  const isWarm = (hex: string) => {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return r > b;
  };
  /** Composante verte dominante = état vivant. */
  const isCool = (hex: string) => {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    return g > r;
  };

  for (const [themeName, tokens] of [
    ["sombre", DARK_TOKENS],
    ["clair", LIGHT_TOKENS]
  ] as const) {
    it(`${themeName} — critique et avertissement sont chauds, le vivant est froid`, () => {
      // Assombrir une couleur pour gagner du contraste la fait glisser vers le
      // noir, et il devient facile de perdre la teinte : un rouge et un vert
      // assez sombres se ressemblent. Le statut doit rester lisible par sa
      // COULEUR autant que par son contraste.
      expect(isWarm(tokens["--status-critical"]), "critique devrait être chaud").toBe(true);
      expect(isWarm(tokens["--status-warning"]), "avertissement devrait être chaud").toBe(true);
      expect(isCool(tokens["--state-live"]), "vivant devrait être froid").toBe(true);
    });
  }

  it("le critique et l'avertissement restent distinguables", () => {
    // Deux états indiscernables rendraient « attention » impossible à
    // distinguer de « alarme » : le seul canal restant serait le texte.
    //
    // On mesure la DISTANCE DE TEINTE, pas le rapport de contraste. Le
    // contraste est une mesure de luminance : deux couleurs de même clarté
    // mais de teintes opposées ont un rapport de 1,0 et sont pourtant
    // parfaitement distinctes à l'œil. En thème sombre l'ambre (#f0a80f) et le
    // rose (#ffb3b8) sont dans ce cas — proches en luminance, franchement
    // différents en teinte. Juger là-dessus avec le contraste aurait produit
    // un test faux dans les deux sens.
    const hue = (hex: string) => {
      const clean = hex.replace("#", "");
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max === min) return 0;
      const delta = max - min;
      let value: number;
      if (max === r) value = ((g - b) / delta) % 6;
      else if (max === g) value = (b - r) / delta + 2;
      else value = (r - g) / delta + 4;
      return ((value * 60) % 360 + 360) % 360;
    };

    for (const [themeName, tokens] of [
      ["sombre", DARK_TOKENS],
      ["clair", LIGHT_TOKENS]
    ] as const) {
      const critical = hue(tokens["--status-critical"]);
      const warning = hue(tokens["--status-warning"]);
      const separation = Math.min(
        Math.abs(critical - warning),
        360 - Math.abs(critical - warning)
      );
      // 10° est le seuil en dessous duquel deux teintes cessent d'être
      // nommables séparément. Au-delà, la différence est perceptible même
      // sans comparaison côte à côte.
      expect(
        separation,
        `${themeName} : critique ${critical.toFixed(0)}° vs avertissement ${warning.toFixed(0)}°`
      ).toBeGreaterThan(10);
    }
  });
});

describe("la typographie ne dépend pas du thème", () => {
  it("les tailles de texte ne sont pas redéfinies par thème", () => {
    // Une taille redéfinie par thème rétrécirait le texte en mode clair sans
    // qu'aucune règle visible ne le dise.
    const themeScopedSizes = ["--text-xs", "--text-sm", "--text-base"].filter(
      (size) => size in LIGHT_TOKENS
    );
    expect(themeScopedSizes, "aucune taille ne doit être redéfinie par thème").toEqual([]);
    // Exception admise : l'encre sur surface teintée DOIT changer avec le thème.
    expect(LIGHT_TOKENS["--text-on-tinted-surface"]).not.toBe(
      DARK_TOKENS["--text-on-tinted-surface"]
    );
  });
});
