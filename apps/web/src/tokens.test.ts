import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DARK_TOKENS,
  FILL_ONLY_TOKEN_NAMES,
  LIGHT_TOKENS,
  MIN_AAA_TEXT_CONTRAST,
  MIN_TEXT_CONTRAST,
  STATE_TOKEN_NAMES,
  SURFACE_TOKEN_NAMES,
  TEXT_STATE_TOKEN_NAMES,
  composite,
  contrast,
  contrastOnSurface,
  luminance
} from "./designTokens";

/**
 * Contrat des couleurs d'état et hiérarchie de contraste, dans les deux thèmes.
 */

describe("les deux thèmes définissent le même jeu d'états", () => {
  it("aucun jeton d'état ne manque au thème clair", () => {
    const missing = STATE_TOKEN_NAMES.filter((name) => !(name in LIGHT_TOKENS));
    expect(missing, `absents du thème clair : ${missing.join(", ")}`).toEqual([]);
  });

  it("aucun jeton d'état ne manque au thème sombre", () => {
    const missing = STATE_TOKEN_NAMES.filter((name) => !(name in DARK_TOKENS));
    expect(missing, `absents du thème sombre : ${missing.join(", ")}`).toEqual([]);
  });

  it("le thème clair redéfinit l'encre des surfaces teintées", () => {
    expect(LIGHT_TOKENS["--text-on-tinted-surface"]).toBeDefined();
  });

  it("les deux thèmes déclarent la même liste de surfaces", () => {
    for (const surface of SURFACE_TOKEN_NAMES) {
      expect(DARK_TOKENS[surface], `sombre : ${surface}`).toBeDefined();
      expect(LIGHT_TOKENS[surface], `clair : ${surface}`).toBeDefined();
    }
  });
});

describe("contraste — aucun état ni texte ne devient illisible (WCAG AA/AAA)", () => {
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

    it(`${themeName} — le texte principal atteint WCAG AAA (>= 7:1) sur chaque surface`, () => {
      for (const surface of SURFACE_TOKEN_NAMES) {
        const ratio = contrastOnSurface(tokens, "--text-primary", surface);
        expect(
          ratio,
          `${themeName} : --text-primary sur ${surface} = ${ratio.toFixed(2)}:1`
        ).toBeGreaterThanOrEqual(MIN_AAA_TEXT_CONTRAST);
      }
    });

    it(`${themeName} — les encres secondaire et atténuée passent WCAG AA sur chaque surface`, () => {
      for (const ink of ["--text-secondary", "--text-muted"] as const) {
        for (const surface of SURFACE_TOKEN_NAMES) {
          const ratio = contrastOnSurface(tokens, ink, surface);
          expect(
            ratio,
            `${themeName} : ${ink} sur ${surface} = ${ratio.toFixed(2)}:1`
          ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
        }
      }
    });
  }

  it("les jetons d'aplat ne sont pas soumis au seuil de texte", () => {
    expect([...FILL_ONLY_TOKEN_NAMES]).toEqual(
      expect.arrayContaining(["--status-critical-strong", "--status-recording-strong"])
    );
    for (const name of FILL_ONLY_TOKEN_NAMES) {
      expect(TEXT_STATE_TOKEN_NAMES as readonly string[]).not.toContain(name);
    }
  });

  it("chaque jeton d'aplat reste visible comme forme sur la carte (>= 3:1)", () => {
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

describe("la composition des transparences et les surfaces du laboratoire naval", () => {
  it("un gris à 50 % sur du blanc donne un gris moyen", () => {
    expect(composite("rgba(0, 0, 0, 0.5)", "#ffffff")).toBe("#808080");
  });

  it("une couleur opaque ignore son fond", () => {
    expect(composite("#123456", "#ffffff")).toBe("#123456");
    expect(composite("#123456", "#000000")).toBe("#123456");
  });

  it("un alpha nul rend exactement le fond", () => {
    expect(composite("rgba(255, 0, 0, 0)", "#00ff00")).toBe("#00ff00");
  });

  it("le thème sombre élimine le beige boueux #ded7cd au profit d'une toile marine cohérente", () => {
    expect(DARK_TOKENS["--bg-canvas"].toLowerCase()).not.toBe("#ded7cd");
    expect(luminance(DARK_TOKENS["--bg-canvas"])).toBeLessThan(0.05);
    const card = composite(DARK_TOKENS["--bg-card"], DARK_TOKENS["--bg-canvas"]);
    const header = composite(DARK_TOKENS["--bg-card-header"], DARK_TOKENS["--bg-canvas"]);
    expect(luminance(card)).toBeGreaterThan(luminance(DARK_TOKENS["--bg-canvas"]));
    expect(luminance(header)).toBeGreaterThan(luminance(card));
    expect(contrast(DARK_TOKENS["--text-primary"], card)).toBeGreaterThanOrEqual(MIN_AAA_TEXT_CONTRAST);
  });
});

describe("hiérarchie — l'alarme domine", () => {
  for (const [themeName, tokens] of [
    ["sombre", DARK_TOKENS],
    ["clair", LIGHT_TOKENS]
  ] as const) {
    it(`${themeName} — le critique est plus contrasté que l'avertissement`, () => {
      const critical = contrastOnSurface(tokens, "--status-critical", "--bg-card");
      const warning = contrastOnSurface(tokens, "--status-warning", "--bg-card");
      expect(critical).toBeGreaterThan(warning);
    });
  }
});

describe("les couleurs d'état gardent leur famille de teinte", () => {
  const isWarm = (hex: string) => {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return r > b;
  };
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
      expect(isWarm(tokens["--status-critical"]), "critique devrait être chaud").toBe(true);
      expect(isWarm(tokens["--status-warning"]), "avertissement devrait être chaud").toBe(true);
      expect(isCool(tokens["--state-live"]), "vivant devrait être froid").toBe(true);
    });
  }

  it("le critique et l'avertissement restent distinguables", () => {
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
      expect(
        separation,
        `${themeName} : critique ${critical.toFixed(0)}° vs avertissement ${warning.toFixed(0)}°`
      ).toBeGreaterThan(10);
    }
  });
});

describe("la typographie ne dépend pas du thème", () => {
  it("les tailles de texte ne sont pas redéfinies par thème", () => {
    const themeScopedSizes = ["--text-xs", "--text-sm", "--text-base"].filter(
      (size) => size in LIGHT_TOKENS
    );
    expect(themeScopedSizes, "aucune taille ne doit être redéfinie par thème").toEqual([]);
    expect(LIGHT_TOKENS["--text-on-tinted-surface"]).not.toBe(
      DARK_TOKENS["--text-on-tinted-surface"]
    );
  });
});

describe("purge totale des résidus Vantage (#080d14 et #a3e635)", () => {
  it("aucun jeton sombre ou clair ne conserve #080d14 ni #a3e635", () => {
    const serialized = JSON.stringify({ DARK_TOKENS, LIGHT_TOKENS }).toLowerCase();
    expect(serialized).not.toContain("#080d14");
    expect(serialized).not.toContain("#a3e635");
    expect(serialized).not.toContain("0xa3e635");
  });

  it("spatial/tokens.css et styles.css sont exempts de tout résidu Vantage", () => {
    const spatialCss = readFileSync(new URL("./spatial/tokens.css", import.meta.url), "utf8");
    const appCss = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
    for (const content of [spatialCss, appCss]) {
      expect(content.toLowerCase()).not.toContain("#080d14");
      expect(content.toLowerCase()).not.toContain("#a3e635");
      expect(content.toLowerCase()).not.toContain("0xa3e635");
      expect(content).not.toContain("vantage/");
      expect(content).not.toContain("ValidationWorkbench");
    }
  });

  it("spatial/tokens.css définit les jetons Spatial 2026 oklch et Liquid Glass / Mica en Modèle A et Modèle B", () => {
    const spatialCss = readFileSync(new URL("./spatial/tokens.css", import.meta.url), "utf8");
    const requiredTokens = [
      "--glass-bg",
      "--glass-sheet-bg",
      "--glass-border",
      "--glass-blur",
      "--glass-shadow",
      "--cta-pill-bg",
      "--cta-pill-ink",
      "--status-critical-bg",
      "--status-warning-bg",
      "--backdrop-scrim",
    ];
    for (const token of requiredTokens) {
      expect(spatialCss, `jeton manquant dans spatial/tokens.css : ${token}`).toContain(`${token}:`);
    }
    const darkBlock = spatialCss.split('html[data-mode="light"]')[0];
    const lightBlock = spatialCss.split('html[data-mode="light"]')[1]?.split("@media (prefers-color-scheme: light)")[0] ?? "";
    expect(darkBlock).toContain("oklch(");
    expect(lightBlock).toContain("oklch(");
    expect(lightBlock).toContain("--glass-bg:");
    expect(lightBlock).toContain("--glass-sheet-bg:");
    expect(lightBlock).toContain("--cta-pill-bg:");
  });
});
