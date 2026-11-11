import { describe, expect, it } from "vitest";
import {
  createPremiumWaterUniforms,
  premiumWaterFragmentShader,
  premiumWaterVertexShader,
} from "./waterShader";

/**
 * Garde-fous sur le shader d'eau.
 *
 * POURQUOI CES TESTS EXISTENT
 * ---------------------------
 * Trois défauts réels de cette scène ont tous été des erreurs silencieuses dans
 * ce fichier, et aucun n'était attrapé par un test :
 *
 * 1. Les `#include` de tone mapping et d'espace colorimétrique étaient du TEXTE
 *    MORT — Three ne les substitue pas dans un ShaderMaterial. L'eau sortait
 *    sans conversion ni compression des hautes lumières.
 * 2. Déclarer `uniform float toneMappingExposure` fait échouer la compilation
 *    (`ERROR: redefinition`, l'uniforme étant injecté par le renderer) : le plan
 *    d'eau rendait NOIR.
 * 3. Les couleurs passaient par `new THREE.Color("#…").convertSRGBToLinear()`,
 *    une DOUBLE conversion : luminance relative divisée par 12,9, l'eau rendait
 *    quasi-noire.
 *
 * Le point commun : rien ne compilait, rien ne plantait côté TypeScript, et le
 * défaut n'apparaissait qu'à l'image. Ces assertions verrouillent les règles qui
 * ont été payées.
 */
describe("premiumWaterShader — invariants de compilation", () => {
  const shaders = {
    vertex: premiumWaterVertexShader,
    fragment: premiumWaterFragmentShader,
  } as const;

  it.each(Object.entries(shaders))("%s : aucun backtick (il refermerait le template)", (_name, source) => {
    // Un backtick dans un commentaire français ferme le littéral `/* glsl */ \`…\`
    // et casse la compilation TypeScript. C'est arrivé trois fois de suite sur
    // des commentaires en français ; cette assertion est la fixation.
    expect(source.includes("`")).toBe(false);
  });

  it.each(Object.entries(shaders))("%s : aucun #include (texte mort dans un ShaderMaterial)", (_name, source) => {
    expect(source).not.toContain("#include");
  });

  it("ne redéclare pas toneMappingExposure (ERROR: redefinition)", () => {
    expect(premiumWaterFragmentShader).not.toMatch(/uniform\s+float\s+toneMappingExposure/);
  });

  it("appelle linearToOutputTexel une seule fois, en fin de chaîne", () => {
    // On compte les APPELS (nom suivi d'une parenthèse), pas les mentions en
    // commentaire : le shader documente ce helper à plusieurs endroits.
    const occurrences = premiumWaterFragmentShader.match(/linearToOutputTexel\s*\(/g) ?? [];
    expect(occurrences).toHaveLength(1);
    // La sortie doit être la toute dernière écriture de gl_FragColor.
    const assignments = premiumWaterFragmentShader.match(/gl_FragColor\s*=[^;]+;/g) ?? [];
    expect(assignments.length).toBeGreaterThan(0);
    expect(assignments[assignments.length - 1]).toContain("linearToOutputTexel");
  });
});

describe("createPremiumWaterUniforms — couleurs linéaires", () => {
  const uniforms = createPremiumWaterUniforms();

  /**
   * `THREE.Color('#0a3440')` convertit DÉJÀ sRGB → linéaire (colorManagement).
   * La luminance relative attendue se calcule donc directement sur les
   * composantes produites par le constructeur, sans seconde conversion.
   */
  const luminance = (c: { r: number; g: number; b: number }) =>
    0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

  it("le bleu de mi-profondeur n'est pas doublement converti", () => {
    // #0a3440 : luminance linéaire ≈ 0,0289 après la SEULE conversion normale.
    // Une double conversion donnerait ≈ 0,0022 — mesuré avant correction.
    const lum = luminance(uniforms.uMidColor.value);
    expect(lum).toBeGreaterThan(0.015);
    expect(lum).toBeLessThan(0.05);
  });

  it("reste moins lumineux que le quai en béton, pour que le sujet se détache", () => {
    // Le quai vaut 0x8d99a0 (~0,30 linéaire). L'eau doit rester plus sombre.
    expect(luminance(uniforms.uMidColor.value)).toBeLessThan(0.3);
  });

  it("expose deux emplacements d'occlusion, désactivés par défaut", () => {
    expect(uniforms.uObstacles.value).toHaveLength(2);
    expect(uniforms.uObstacleCount.value).toBe(0);
  });
});
