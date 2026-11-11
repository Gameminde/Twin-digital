/**
 * La palette, comme donnée importable.
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * `styles.css` reste la source d'exécution — c'est lui que le navigateur lit.
 * Mais une feuille de style n'est vérifiable par aucun test : on ne peut pas
 * importer du CSS et calculer dessus. C'est exactement pour ça que le défaut
 * suivant a survécu si longtemps sans que rien ne le signale :
 *
 *     le thème clair ne redéfinissait pas les couleurs d'état, donc
 *     --status-warning (#fab219) s'affichait à 1,83:1 sur du blanc,
 *     et --status-critical (#ff8f97) à 2,18:1.
 *
 * Une alarme qu'on ne voit pas. Ce module donne à `tokens.test.ts` de quoi
 * mesurer les contrastes réels des deux thèmes.
 *
 * LA RÈGLE
 * --------
 * Ce fichier ne remplace pas `styles.css`. Il en est le **reflet vérifiable**,
 * et le test échoue si les deux divergent sur un jeton de la liste ci-dessous.
 * Ajouter une couleur d'état dans le CSS sans l'ajouter ici est une erreur que
 * le test attrape — c'est le seul moyen de garantir qu'aucun état futur ne
 * retombe dans l'héritage silencieux du thème sombre.
 */

export interface ThemeTokens {
  readonly [token: string]: string;
}

/** Thème sombre — la valeur de référence, calibrée pour un fond #202329. */
export const DARK_TOKENS: ThemeTokens = {
  // La toile du thème sombre est un clay-stone clair, et les cartes sont des
  // voiles sombres posés dessus en rgba. Le contraste réel se calcule donc
  // sur la couleur COMPOSÉE, pas sur le rgba déclaré.
  "--bg-canvas": "#ded7cd",
  "--bg-card": "rgba(32, 35, 41, 0.92)",
  "--bg-card-header": "rgba(38, 42, 49, 0.95)",
  "--bg-inset": "rgba(22, 24, 28, 0.85)",

  "--text-primary": "#ffffff",
  "--text-secondary": "#c2c6cf",
  "--text-muted": "#adb3c0",
  "--text-muted-on-canvas": "#575b65",
  "--text-on-tinted-surface": "#c2c6cf",

  "--accent-primary": "#ff9e3b",

  // ── Les états, et la hiérarchie qu'ils doivent respecter ───────────────
  //
  // En thème sombre, `--status-warning` (#fab219) sortait à 7,09:1 sur la carte
  // et `--status-critical` (#ff8f97) à 5,97:1. L'avertissement dominait donc
  // l'alarme. Ce n'est pas un détail de goût : dans un instrument, une pastille
  // ambre « attention » qui attire plus l'œil que le rouge « critique » détourne
  // le regard au moment précis où il faut qu'il aille au bon endroit.
  //
  // Le critique est donc éclairci (#ff8f97 → #ffb3b8) et l'avertissement
  // légèrement assombri (#fab219 → #f0a80f), jusqu'à ce que l'ordre soit
  // respecté. `tokens.test.ts` verrouille la relation.
  "--status-warning": "#f0a80f",
  "--status-critical": "#ffb3b8",
  // Aplat : la teinte saturée d'origine, pour les points et les barres. Ne
  // passe pas AA en texte et n'a pas à le faire — voir FILL_ONLY_TOKEN_NAMES.
  "--status-critical-strong": "#ff4d5a",
  "--status-nominal": "#c2c6cf",
  "--status-recording": "#ffb3b8",
  "--status-recording-strong": "#ff4d5a",
  "--state-live": "#6ee7b7"
};

/**
 * Thème clair.
 *
 * Les couleurs d'état sont **assombries**, pas éclaircies : sur un fond blanc il
 * faut du contraste, et la teinte seule ne suffit pas. Elles gardent leur famille
 * (ambre pour l'avertissement, rouge pour le critique, vert pour le vivant) pour
 * que l'état reste reconnaissable au premier coup d'œil.
 */
export const LIGHT_TOKENS: ThemeTokens = {
  "--bg-canvas": "#f9f9f7",
  "--bg-card": "#ffffff",
  "--bg-card-header": "#f4f4f1",
  "--bg-inset": "#f4f4f1",

  "--text-primary": "#0b0b0b",
  "--text-secondary": "#52514e",
  "--text-muted": "#6b6a65",
  "--text-muted-on-canvas": "#6b6a65",
  "--text-on-tinted-surface": "#52514e",

  "--accent-primary": "#2a78d6",

  "--status-warning": "#8a5a06",
  "--status-critical": "#b31b26",
  "--status-critical-strong": "#8f141d",
  "--status-nominal": "#52514e",
  "--status-recording": "#b31b26",
  "--status-recording-strong": "#8f141d",
  "--state-live": "#0f6b46"
};

/**
 * Les jetons porteurs de sens : un état, une alarme, une mesure vivante.
 *
 * Ce sont eux qu'il faut vérifier, et ce sont eux qui doivent exister dans les
 * DEUX thèmes. Un jeton d'état absent d'un thème n'est pas un repli inoffensif :
 * c'est une couleur pensée pour un autre fond.
 */
export const STATE_TOKEN_NAMES = [
  "--status-warning",
  "--status-critical",
  "--status-critical-strong",
  "--status-nominal",
  "--status-recording",
  "--status-recording-strong",
  "--state-live"
] as const;

/**
 * Les jetons qui servent d'APLAT, pas d'encre.
 *
 * `-strong` porte la teinte saturée d'origine (#ff4d5a) et sert aux points, aux
 * barres, aux remplissages pleins — pas au texte. Exiger 4,5:1 d'un aplat est une
 * erreur de ma part : le seuil WCAG de contraste de texte ne s'applique pas à une
 * forme pleine posée sur un fond, et assombrir ces jetons pour « corriger » un
 * contraste de texte aurait affadi les pastilles d'état sans raison.
 *
 * Ces jetons restent vérifiés ailleurs — ils doivent exister dans les deux
 * thèmes — mais pas contre le seuil de texte.
 */
export const FILL_ONLY_TOKEN_NAMES = [
  "--status-critical-strong",
  "--status-recording-strong"
] as const;

/** Les jetons qui portent RÉELLEMENT du texte et doivent passer AA. */
export const TEXT_STATE_TOKEN_NAMES = STATE_TOKEN_NAMES.filter(
  (name) => !(FILL_ONLY_TOKEN_NAMES as readonly string[]).includes(name)
);

/** Surfaces sur lesquelles un état peut être posé. */
export const SURFACE_TOKEN_NAMES = ["--bg-card", "--bg-card-header", "--bg-inset"] as const;

/** Seuil WCAG AA pour du texte courant. */
export const MIN_TEXT_CONTRAST = 4.5;

/** Luminance relative WCAG 2.1. */
export function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Rapport de contraste WCAG entre deux couleurs opaques. */
export function contrast(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  const high = Math.max(first, second);
  const low = Math.min(first, second);
  return (high + 0.05) / (low + 0.05);
}

/**
 * Compose une couleur `rgba(...)` sur un fond opaque, et rend le `#rrggbb`
 * résultant.
 *
 * Indispensable ici : les cartes du thème sombre sont des voiles translucides
 * posés sur une toile claire (`#ded7cd`). Comparer un jeton de texte au `rgba`
 * déclaré n'a aucun sens — il faut la couleur que l'œil voit réellement, sinon
 * le contraste calculé peut être faux dans les deux sens.
 */
export function composite(foreground: string, background: string): string {
  const parse = (value: string): [number, number, number, number] => {
    const rgba = value.match(
      /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/i
    );
    if (rgba) {
      return [
        Number(rgba[1]),
        Number(rgba[2]),
        Number(rgba[3]),
        rgba[4] === undefined ? 1 : Number(rgba[4])
      ];
    }
    const hex = value.replace("#", "");
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
      1
    ];
  };

  const [fr, fg, fb, fa] = parse(foreground);
  const [br, bg, bb] = parse(background);
  const mix = (f: number, b: number) => Math.round(f * fa + b * (1 - fa));
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(mix(fr, br))}${toHex(mix(fg, bg))}${toHex(mix(fb, bb))}`;
}

/**
 * Contraste d'un jeton posé sur une surface de son propre thème, en composant
 * les transparences sur la toile.
 */
export function contrastOnSurface(
  tokens: ThemeTokens,
  foregroundToken: string,
  surfaceToken: string
): number {
  const canvas = tokens["--bg-canvas"];
  const surface = composite(tokens[surfaceToken], canvas);
  const foreground = composite(tokens[foregroundToken], surface);
  return contrast(foreground, surface);
}
