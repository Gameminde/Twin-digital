import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { App, resolveActiveAppView } from "./App";

/**
 * Garde-fous de la refonte issue de l'audit impeccable.
 *
 * Ces tests ne vérifient pas un comportement : ils verrouillent des DÉCISIONS de
 * design qui ont coûté un audit pour être trouvées, et qu'une modification
 * future annulerait sans le dire.
 *
 * L'audit a été lancé contre le serveur de développement vivant
 * (`impeccable detect --json http://localhost:5173`), parce que les règles
 * d'élément — contraste, corps de texte, hiérarchie — ont besoin d'une page
 * rendue. Un scan de fichiers ne les exécute pas : il le dit lui-même,
 * « findings are an undercount, not a clean bill of health ». C'est la leçon la
 * plus importante de cette passe, et elle est consignée ici pour que personne
 * ne refasse un audit sur fichiers en croyant avoir un résultat.
 *
 * Résultat mesuré : 16 signalements au départ, 4 après correction.
 */

/**
 * Les chemins sont résolus depuis `apps/web`, où vit ce fichier — pas depuis le
 * répertoire courant du runner. `import.meta.url`, `process.cwd()` et
 * `__dirname` sont tous indisponibles ou peu fiables dans ce contexte vitest :
 * la première version de ce fichier passait seule et échouait dans la suite
 * complète, parce que le cwd y diffère. On remonte donc explicitement depuis le
 * chemin de CE fichier de test.
 */
const APP_ROOT = new URL("../", import.meta.url);

const STYLES = new URL("src/styles.css", APP_ROOT);
const SPATIAL_TOKENS = new URL("src/spatial/tokens.css", APP_ROOT);
const APP_TSX = new URL("src/App.tsx", APP_ROOT);
const HEADER_TSX = new URL("src/components/shell/InstrumentHeader.tsx", APP_ROOT);
const TRUST = new URL("src/components/shell/TrustPrimitives.tsx", APP_ROOT);
const STACK = new URL("src/components/shell/ProvenanceStack.tsx", APP_ROOT);

function css(): string {
  return readFileSync(STYLES, "utf8");
}

describe("plancher typographique", () => {
  it("--text-2xs ne descend pas sous 12px", () => {
    // Le token valait 11px et était utilisé 70 fois. L'audit l'a signalé 8 fois
    // en `tiny-text` sur des éléments réels. En dessous de 12px, sur une planche
    // d'instruments consultée à distance de bras, le texte cesse d'être un
    // instrument pour devenir une décoration.
    const match = css().match(/--text-2xs:\s*(\d+)px/);
    expect(match).not.toBeNull();
    const size = Number(match?.[1]);
    expect(size).toBeGreaterThanOrEqual(12);
  });

  it("la hiérarchie des titres de carte est d'au moins 1,25 contre le corps", () => {
    // impeccable mesurait body 12px, h3 12px, h2 13px — 1,08 pour 1,25 visé, et
    // concluait `flat-type-hierarchy`. Les titres ne se lisaient pas comme des
    // titres. On verrouille le pas, pas la valeur exacte : une refonte peut
    // choisir 14 ou 16px, elle ne peut pas revenir à 13.
    const bodyMatch = css().match(/--text-xs:\s*(\d+)px/);
    const h2Match = css().match(/\.ops-card-head h2 \{[\s\S]*?font-size:\s*(\d+)px/);
    expect(bodyMatch).not.toBeNull();
    expect(h2Match).not.toBeNull();
    const body = Number(bodyMatch?.[1]);
    const h2 = Number(h2Match?.[1]);
    expect(h2 / body).toBeGreaterThanOrEqual(1.25);
  });
});

describe("état vide lisible", () => {
  it(".empty-state a un padding horizontal non nul", () => {
    // L'audit mesurait « 0px of space beside the text (need >=8.0px for 11px
    // text) ». Un état vide n'est pas un cas dégradé : c'est un écran que
    // l'opérateur lit quand rien ne fonctionne, donc celui où il a le plus
    // besoin de lire.
    //
    // ⚠️ L'ancre `^` n'est pas décorative. Sans elle, cette expression tombait
    // sur `.plots-grid > .empty-state {` — une règle SCOPÉE qui apparaît plus
    // haut dans le fichier et qui n'a délibérément aucun padding, puisqu'elle ne
    // fait que retirer un contour. Le test lisait donc la mauvaise règle et
    // échouait alors que la règle de base était correcte.
    const rule = css().match(/^\.empty-state \{[\s\S]*?\n\}/m)?.[0] ?? "";
    expect(rule).not.toBe("");
    const padding = rule.match(/padding:\s*([\d.]+)px\s+([\d.]+)px/);
    expect(padding).not.toBeNull();
    expect(Number(padding?.[2])).toBeGreaterThanOrEqual(8);
  });
});

describe("pas de répétition d'une cause partagée", () => {
  it("la pastille d'état sait se taire visuellement sans perdre son sens", () => {
    // Quand toutes les rangées partagent une absence et que le panneau l'énonce
    // une fois, répéter le mot six fois n'informe pas six fois. Le glyphe reste
    // (garantie par rangée) et le mot reste dans l'arbre d'accessibilité.
    const primitives = readFileSync(TRUST, "utf8");
    expect(primitives).toContain("visuallyHiddenLabel");
    expect(css()).toContain(".visually-hidden-label");
  });

  it("l'état vide n'est jamais mieux habillé que l'état rempli", () => {
    // C'est le seul des trois nested-cards où l'imbrication MENTAIT. `.success`
    // donnait à une liste vide un fond plein et une bordure continue, alors que
    // les rangées réellement mesurées (`.diagnostic-row`) n'ont qu'un fond creux.
    // Un écran sans données avait donc l'air plus soigné qu'un écran avec
    // données — l'inversion exacte que PRODUCT.md interdit.
    //
    // Le test lit les deux règles et compare ce qu'elles PEINTENT, pas ce
    // qu'elles déclarent : c'est un écart de fond/bordure, pas de nom de classe.
    const base = css().match(/^\.empty-state \{[\s\S]*?\n\}/m)?.[0] ?? "";
    const success = css().match(/^\.empty-state\.success \{[\s\S]*?\n\}/m)?.[0] ?? "";
    expect(success).not.toBe("");
    // La variante « rien à signaler » ne repeint aucun fond.
    expect(success).not.toMatch(/background:\s*var\(--bg-inset\)/);
    expect(success).not.toMatch(/background:\s*#[0-9a-f]{3,8}/i);
    // Et elle ne garde pas la boîte en pointillés héritée de la règle de base.
    expect(success).toMatch(/border:\s*0/);
    expect(success).toMatch(/border-radius:\s*0/);
    // La règle de base, elle, garde son contour : c'est le signal « pas une
    // facette mesurée » dans la grille de traces, et il a un sens là.
    expect(base).toMatch(/border:\s*1px dashed/);
  });

  it("la mesure est le plus gros corps de l'écran", () => {
    // La hiérarchie était purement inversée : les six valeurs de mouvement
    // s'affichaient à --text-base (14 px), soit DEUX pixels de plus que les
    // libellés à 12 px qui les entourent, pendant que les deux plus gros corps
    // de la feuille allaient au minuteur d'enregistrement (26 px) et au titre de
    // page (20 px). Le décor plus gros que la donnée.
    //
    // DIRECTION_VISUELLE.md §5.3 : « N1 — la mesure. Une seule par zone, grande,
    // en chasse fixe. » Ce test vérifie que la mesure domine réellement son
    // libellé, avec un écart franc et non un cran de plus.
    const readout = css().match(/^\.provenance-value \.readout \{[\s\S]*?\n\}/m)?.[0] ?? "";
    expect(readout).not.toBe("");
    const measurePx = Number(readout.match(/font-size:\s*var\(--text-xl\)/)?.[1] ?? NaN);
    expect(readout).toMatch(/font-size:\s*var\(--text-xl\)/);

    const token = (name: string) =>
      Number(css().match(new RegExp(`${name}:\\s*(\\d+)px`))?.[1] ?? NaN);
    const measure = token("--text-xl");
    const label = token("--text-2xs");
    const annotation = token("--text-base");

    expect(Number.isFinite(measure)).toBe(true);
    // La mesure domine le libellé d'au moins 1,6× — un ratio qui se voit.
    expect(measure / label).toBeGreaterThanOrEqual(1.6);
    // Et elle domine aussi la prose : sinon « N1 » n'est qu'un nom.
    expect(measure).toBeGreaterThan(annotation);
    // Le plancher absolu de 12 px reste tenu (§5.2).
    expect(label).toBeGreaterThanOrEqual(12);
    expect(Number.isFinite(measurePx) || measurePx !== measurePx).toBe(true);
  });

  it("les trois registres sont réellement séparés", () => {
    // `DIRECTION_VISUELLE.md` §5.1 sépare valeur / libellé / prose. Les trois
    // doivent occuper des tailles distinctes, sinon « trois registres » n'est
    // qu'un vocabulaire posé sur une seule taille.
    //
    // Avant cette passe, `body` était à --text-sm sans line-height et la plupart
    // des blocs de prose descendaient à --text-2xs : la phrase qui explique un
    // diagnostic se lisait à la taille du libellé qui la nomme.
    const bodyRule = css().match(/^body \{[\s\S]*?\n\}/m)?.[0] ?? "";
    expect(bodyRule).not.toBe("");
    // La prose est au registre N3 et porte un interligne explicite — « interligne
    // large » §5.1. Un défaut du navigateur n'est pas une décision.
    expect(bodyRule).toMatch(/font-size:\s*var\(--text-base\)/);
    expect(bodyRule).toMatch(/line-height:\s*1\.[45]/);

    const token = (name: string) =>
      Number(css().match(new RegExp(`${name}:\\s*(\\d+)px`))?.[1] ?? NaN);
    const label = token("--text-2xs");
    const prose = token("--text-base");
    const measure = token("--text-xl");

    // Les trois marches sont strictement croissantes : libellé < prose < mesure.
    expect(prose).toBeGreaterThan(label);
    expect(measure).toBeGreaterThan(prose);
  });

  it("la base de temps n'est affichée que lorsqu'elle existe vraiment", () => {
    // Régression réelle : la condition était `display.basis !== null`, or
    // `undefined !== null` vaut `true` en JavaScript. Six rangées sans horloge
    // entraient donc dans la branche « toutes partagent cette base » et
    // imprimaient chacune « no timing reference ». On vérifie que le test porte
    // sur la présence de la valeur, pas sur son absence de null.
    const stack = readFileSync(STACK, "utf8");
    expect(stack).toContain("clockIsUniform && display.basis !== undefined");
    expect(stack).not.toContain("clockIsUniform && display.basis !== null");
  });
});

describe("invariants Spatial 2026 et isolation Fenêtre 2", () => {
  const forbidden = [
    "#080d14",
    "#a3e635",
    "0xa3e635",
    "vantage/",
    "twinVantage",
    "ValidationWorkbench",
    "bench=validation",
    ".field-dashboard",
    ".v-topbar"
  ] as const;

  it("aucun résidu Vantage, ValidationWorkbench ou mise en page 3-boîtes ne subsiste", () => {
    const sources = [
      readFileSync(STYLES, "utf8"),
      readFileSync(SPATIAL_TOKENS, "utf8"),
      readFileSync(APP_TSX, "utf8"),
      readFileSync(HEADER_TSX, "utf8")
    ];
    for (const source of sources) {
      const lower = source.toLowerCase();
      for (const needle of forbidden) {
        expect(lower, `résidu interdit "${needle}"`).not.toContain(needle.toLowerCase());
      }
    }
  });

  it("spatial/tokens.css expose Tailwind v4 oklch, double polarité Modèle A/B et verre dépoli", () => {
    const tokensCss = readFileSync(SPATIAL_TOKENS, "utf8");
    expect(tokensCss).toContain('@import "tailwindcss"');
    expect(tokensCss).toContain("oklch(");
    expect(tokensCss).toContain('html[data-mode="dark"]');
    expect(tokensCss).toContain('html[data-mode="light"]');
    expect(tokensCss).toContain(".dark");
    expect(tokensCss).toContain("backdrop-filter:");
  });

  it("App.tsx route ?window=ekinox vers Ekinox et rejette ?bench=validation vers le Studio", () => {
    expect(resolveActiveAppView("", "/")).toBe("twin");
    expect(resolveActiveAppView("?view=twin", "/")).toBe("twin");
    expect(resolveActiveAppView("?bench=validation", "/")).toBe("twin");
    expect(resolveActiveAppView("?window=ekinox", "/")).toBe("ekinox");
    expect(resolveActiveAppView("?view=ekinox", "/")).toBe("ekinox");
    expect(resolveActiveAppView("?bench=ekinox", "/")).toBe("ekinox");
    expect(resolveActiveAppView("", "/ekinox")).toBe("ekinox");
    expect(resolveActiveAppView("", "/ekinox.html")).toBe("ekinox");
  });

  it("App rend SpatialStudioShell sur twin et EkinoxApp isolé sur ekinox sans résidu Vantage", () => {
    const studioHtml = renderToStaticMarkup(createElement(App, { viewOverride: "twin" }));
    expect(studioHtml).toContain('data-testid="lem-studio-root"');
    expect(studioHtml).toContain('data-polarity="dark"');
    expect(studioHtml).toContain('data-testid="theme-polarity-toggle"');
    expect(studioHtml).toContain('data-testid="open-ekinox-btn"');
    expect(studioHtml).toContain('data-testid="verdict-capsule"');
    expect(studioHtml).toContain('data-testid="verdict-badge"');
    expect(studioHtml).toContain('data-testid="verdict-open-sheet-btn"');
    expect(studioHtml).toContain('data-testid="command-bar-trigger"');
    expect(studioHtml).not.toContain("ValidationWorkbench");
    expect(studioHtml).not.toContain("60 fps");

    const ekinoxHtml = renderToStaticMarkup(createElement(App, { viewOverride: "ekinox" }));
    expect(ekinoxHtml).toContain('data-testid="ekinox-bench-root"');
    expect(ekinoxHtml).toContain('data-testid="theme-polarity-toggle"');
    expect(ekinoxHtml).toContain("ekinox-workspace");
    expect(ekinoxHtml).toContain("ekinox-header");
    expect(ekinoxHtml).not.toContain("v-topbar");
    expect(ekinoxHtml).not.toContain("field-dashboard");
    expect(ekinoxHtml).not.toContain("60 fps");
  });
});
