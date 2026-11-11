/**
 * Critères d'amarrage ROM 2.0-11 — les seuls seuils chiffrés du projet.
 *
 * POURQUOI CE MODULE EXISTE
 * -------------------------
 * Tout le reste du laboratoire dit « voici où est le navire ». Ce module dit
 * « et voici à partir de quand c'est trop ». Sans lui, l'interface affiche des
 * mouvements corrects sans jamais pouvoir répondre à la seule question qu'un
 * opérateur de quai se pose : est-ce que ça passe, oui ou non.
 *
 * D'où viennent les nombres, exactement
 * -------------------------------------
 * ROM 2.0-11 (Puertos del Estado, « Recomendaciones para Obras Marítimas —
 * Acciones en el proyecto de obras marítimas y portuarias »), section 4.6.4,
 * tableaux 4.6.4.22 (conditions d'exploitation) et 4.6.4.48 (permanence à
 * quai). Les valeurs ci-dessous ont été extraites mot pour mot du PDF officiel.
 *
 * Ce qui était faux ailleurs dans le corpus : l'amarrage N'EST PAS traité par
 * ROM 3.1-99 — celui-là s'intitule « Configuración marítima de los puertos:
 * Canales de acceso y áreas de flotación » et ne parle pas d'amarrage. Toute
 * citation de ROM 3.1 pour un critère de mouvement est une erreur.
 *
 * L'unité de mesure, et le piège qu'elle contient
 * ----------------------------------------------
 * Les translations sont en MÈTRES au navire réel ; les rotations en DEGRÉS.
 * Sous similitude de Froude, les longueurs se divisent par λ mais les ANGLES NE
 * SE SCALENT PAS. Un critère de ±0,5° reste ±0,5° sur la maquette ; un critère
 * de ±0,5 m devient ±5 mm à 1:100. Confondre les deux produit des seuils faux
 * d'un facteur 100 dans un sens et parfaitement corrects dans l'autre.
 *
 * Le navire de ce projet est un porte-conteneurs 1:100 — donc la colonne la
 * plus sévère du tableau, celle où le portique impose ±0,5 m de surge. Ce n'est
 * pas un cas confortable, c'est le pire.
 */

import { VESSEL } from "./vesselConfig";

const scaleRatio = VESSEL.scaleRatio;

/** Axes canoniques du repère SBG, tels que le reste de l'app les nomme. */
export type MotionAxis = "surge" | "sway" | "heave" | "roll" | "pitch" | "yaw";

/** Un seuil admissible, avec son unité explicite et sa provenance. */
export interface MotionLimit {
  readonly axis: MotionAxis;
  /** Valeur au NAVIRE RÉEL, dans l'unité de `unit`. */
  readonly value: number;
  readonly unit: "m" | "deg";
  /** Table ROM d'origine. Jamais un seuil sans provenance. */
  readonly source: string;
  /** Condition d'exploitation à laquelle ce seuil s'applique. */
  readonly condition: string;
}

const ROM_TABLE_OPERATION = "ROM 2.0-11 table 4.6.4.22";
const ROM_TABLE_PERMANENCE = "ROM 2.0-11 table 4.6.4.48";

/**
 * Porte-conteneurs, conditions d'exploitation (chargement/déchargement).
 *
 * Table 4.6.4.22, ligne « Porte-conteneurs — Discontinu : levage ». C'est la
 * ligne la plus contraignante du tableau toutes catégories confondues, parce
 * qu'un portique qui travaille exige un navire quasi immobile sous lui.
 *
 * `sway` est donné par la ROM en valeur absolue (0,6) et non en ±, ce qui
 * revient au même pour un seuil bilatéral : on l'écrit ici en valeur absolue
 * pour ne pas inventer un signe que la table ne donne pas.
 */
export const CONTAINER_SHIP_OPERATION: readonly MotionLimit[] = [
  { axis: "surge", value: 0.5, unit: "m", source: ROM_TABLE_OPERATION, condition: "portique en opération" },
  { axis: "sway", value: 0.6, unit: "m", source: ROM_TABLE_OPERATION, condition: "portique en opération" },
  { axis: "heave", value: 0.4, unit: "m", source: ROM_TABLE_OPERATION, condition: "portique en opération" },
  { axis: "roll", value: 0.5, unit: "deg", source: ROM_TABLE_OPERATION, condition: "portique en opération" },
  { axis: "pitch", value: 0.5, unit: "deg", source: ROM_TABLE_OPERATION, condition: "portique en opération" },
  { axis: "yaw", value: 0.5, unit: "deg", source: ROM_TABLE_OPERATION, condition: "portique en opération" }
];

/**
 * Porte-conteneurs, permanence à quai (navire amarré, sans opération).
 *
 * Table 4.6.4.48. Plus tolérant que l'exploitation, logiquement : à l'arrêt on
 * accepte ce qu'on refuse pendant la manutention.
 *
 * Les valeurs de cette table pour le pétrolier (±4,00 m / ±4°) sont parfois
 * citées comme si elles valaient pour tous les navires. Elles ne valent que
 * pour le pétrolier en bras articulé.
 */
export const CONTAINER_SHIP_PERMANENCE: readonly MotionLimit[] = [
  { axis: "surge", value: 1.0, unit: "m", source: ROM_TABLE_PERMANENCE, condition: "navire amarré, hors opération" },
  { axis: "sway", value: 1.0, unit: "m", source: ROM_TABLE_PERMANENCE, condition: "navire amarré, hors opération" },
  { axis: "heave", value: 1.0, unit: "m", source: ROM_TABLE_PERMANENCE, condition: "navire amarré, hors opération" },
  { axis: "roll", value: 2.0, unit: "deg", source: ROM_TABLE_PERMANENCE, condition: "navire amarré, hors opération" },
  { axis: "pitch", value: 2.0, unit: "deg", source: ROM_TABLE_PERMANENCE, condition: "navire amarré, hors opération" },
  { axis: "yaw", value: 2.0, unit: "deg", source: ROM_TABLE_PERMANENCE, condition: "navire amarré, hors opération" }
];

/**
 * Le même seuil, ramené à l'échelle du modèle.
 *
 * Les translations se divisent par λ. Les rotations ne changent pas — c'est
 * l'invariance angulaire de la similitude de Froude, et c'est contre-intuitif
 * assez souvent pour mériter une fonction dédiée plutôt qu'un `/ scaleRatio`
 * dispersé dans du JSX.
 */
export function toModelLimit(limit: MotionLimit, ratio: number = scaleRatio): number {
  if (limit.unit === "deg") return limit.value;
  return limit.value / ratio;
}

/** Tous les seuils ramenés au modèle, indexés par axe. */
export function modelLimits(
  limits: readonly MotionLimit[],
  ratio: number = scaleRatio
): Readonly<Record<MotionAxis, number>> {
  const out = {} as Record<MotionAxis, number>;
  for (const limit of limits) {
    out[limit.axis] = toModelLimit(limit, ratio);
  }
  return out;
}

export type LimitVerdict = "within" | "exceeded" | "unknown";

export interface AxisVerdict {
  readonly axis: MotionAxis;
  /** Mesure au modèle, ou `null` si la mesure est absente. */
  readonly measured: number | null;
  /** Seuil au modèle, dans la même unité que `measured`. */
  readonly limit: number;
  readonly unit: "m" | "deg";
  readonly verdict: LimitVerdict;
  /** Dépassement relatif (mesure/seuil), `null` si non mesurable. */
  readonly ratio: number | null;
}

/**
 * Confronte une mesure aux seuils.
 *
 * `unknown` est un verdict à part entière, et c'est le point important : une
 * mesure absente ne doit JAMAIS être traitée comme un zéro, qui passerait le
 * critère avec les honneurs. Le laboratoire ne peut pas dire « conforme » sur
 * une donnée qu'il n'a pas. `measured === null` ou une valeur non finie donne
 * `unknown`, jamais `within`.
 */
export function evaluateAgainstLimits(
  measured: Partial<Record<MotionAxis, number | null>>,
  limits: readonly MotionLimit[],
  ratio: number = scaleRatio
): readonly AxisVerdict[] {
  return limits.map((limit) => {
    const limitAtModel = toModelLimit(limit, ratio);
    const raw = measured[limit.axis];
    const value = raw === null || raw === undefined || !Number.isFinite(raw) ? null : raw;
    if (value === null) {
      return {
        axis: limit.axis,
        measured: null,
        limit: limitAtModel,
        unit: limit.unit,
        verdict: "unknown" as const,
        ratio: null
      };
    }
    // Comparaison en valeur absolue : les seuils ROM sont bilatéraux, et un
    // roulis de −0,7° viole un seuil de ±0,5° exactement autant que +0,7°.
    const magnitude = Math.abs(value);
    return {
      axis: limit.axis,
      measured: value,
      limit: limitAtModel,
      unit: limit.unit,
      verdict: magnitude > limitAtModel ? ("exceeded" as const) : ("within" as const),
      ratio: limitAtModel > 0 ? magnitude / limitAtModel : null
    };
  });
}

/**
 * Verdict global : le pire des axes mesurés.
 *
 * `exceeded` s'il y en a un, sinon `unknown` s'il reste un axe non mesuré,
 * sinon `within`. Un seul axe hors critère suffit à refuser l'opération — c'est
 * la sémantique d'un critère d'acceptation, pas d'une moyenne.
 */
export function overallVerdict(verdicts: readonly AxisVerdict[]): LimitVerdict {
  if (verdicts.some((v) => v.verdict === "exceeded")) return "exceeded";
  if (verdicts.some((v) => v.verdict === "unknown")) return "unknown";
  return "within";
}

/**
 * Taille de houle sous laquelle une embarcation de plaisance de moins de 20 m
 * est considérée à l'abri — table 4.6.4.48, note 4.
 *
 * Inclus ici parce que c'est un chiffre rare : une limite d'agitation exprimée
 * en Hs et non en mouvement. Elle ne s'applique PAS à notre porte-conteneurs,
 * et le fait de la garder nommée évite qu'on l'applique par confusion.
 */
export const PLEASURE_CRAFT_CALM_Hs_M = 0.30;

/**
 * L'échelle du projet, exposée pour que les tests et l'UI n'aient pas à
 * importer `vesselConfig` en douce.
 */
export const PROJECT_SCALE_RATIO = scaleRatio;
export const PROJECT_LOA_M = VESSEL.modelScale.loa;
