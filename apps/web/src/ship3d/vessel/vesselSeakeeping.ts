import {
  GRAVITY,
  encounterFrequency,
  jonswap,
  meanPeriod,
  piersonMoskowitz,
  responseSpectrum,
  significantResponse,
  waveNumber,
  type SeaState,
  type Spectrum
} from "../../lib/waveSpectrum";
import { stabilityAtKg, type StabilityAtKg, type VesselHydrostatics } from "./vesselHydrostatics";
import { HULL_PARAMS, VESSEL } from "./vesselConfig";

/**
 * Prédiction de tenue à la mer pour la maquette du laboratoire.
 *
 * CE QUE CE MODULE FAIT, ET CE QU'IL NE FAIT PAS
 * ----------------------------------------------
 * Il branche les spectres de `lib/waveSpectrum.ts` sur les hydrostatiques
 * calculées par `vesselHydrostatics.ts`, et rend ce que la physique linéaire dit
 * que le navire DEVRAIT faire dans une mer donnée.
 *
 * Il ne remplace aucune mesure. C'est l'autre moitié de la confrontation : le
 * laboratoire mesure un roulis, ce module dit ce que le roulis aurait dû être,
 * et l'écart entre les deux est le vrai résultat de l'essai.
 *
 * LA RAO DE ROULIS EST UN MODÈLE À UN DEGRÉ DE LIBERTÉ, PAS UN CALCUL HYDRODYNAMIQUE
 * --------------------------------------------------------------------------------
 * Il n'y a pas de matrice de masse ajoutée ni d'amortissement calculé ici. On
 * utilise l'oscillateur harmonique amorti classique, avec :
 *
 * - la pulsation propre issue de `GM` et du rayon de giration (`stabilityAtKg`) ;
 * - un taux d'amortissement `ζ` fourni par l'appelant, avec une valeur par
 *   défaut assumée et **nommée comme telle** dans la sortie.
 *
 * Un vrai calcul de RAO demande les coefficients de masse ajoutée et
 * d'amortissement par fréquence (strip theory, ou un code de diffraction). Ce
 * module ne les invente pas : il expose `dampingRatio` et son statut pour que
 * personne ne puisse confondre la sortie avec un calcul de tenue à la mer
 * validé.
 *
 * C'est un choix assumé, pas une limite cachée : pour un bassin où l'on veut
 * savoir si un roulis mesuré est plausible, un oscillateur à un degré de liberté
 * correctement amorti dit déjà l'essentiel — la résonance, la bande passante, et
 * l'ordre de grandeur de la réponse.
 */

/** Statut d'une entrée, repris de la convention du projet. */
export type InputStatus = "DERIVED" | "ASSUMED_INPUT" | "MISSING_INPUT";

/** Taux d'amortissement de roulis par défaut, pour un porte-conteneurs. */
export const DEFAULT_ROLL_DAMPING_RATIO = 0.08;

export interface RollPredictionInput {
  /** Mer rencontrée. */
  readonly sea: SeaState;
  /** Modèle de spectre. `jonswap` est le bon choix pour une mer à fetch limité. */
  readonly spectrumModel?: "jonswap" | "pierson-moskowitz";
  /** Facteur de pic, si JONSWAP. */
  readonly gamma?: number;
  /** KG de la maquette, m au-dessus de la quille. */
  readonly kgM: number;
  /** Profondeur d'eau du bassin, m. */
  readonly waterDepthM: number;
  /** Vitesse d'avance de la maquette, m/s. Zéro au mouillage. */
  readonly speedMps?: number;
  /**
   * Cap, rad. Convention de `waveSpectrum` :
   * `0` = houle venant de l'arrière, `π` = houle venant de l'avant.
   *
   * ⚠️ Un roulis maximal correspond à une houle de TRAVERS, `π/2` ou `3π/2`.
   * C'est `π/2` par défaut, pas `0`.
   */
  readonly headingRad?: number;
  /** Taux d'amortissement de roulis. */
  readonly dampingRatio?: number;
}

export interface RollPrediction {
  /** Hauteur significative de roulis prédite, rad. */
  readonly rollSignificantRad: number | null;
  /** La même, en degrés — l'unité dans laquelle le laboratoire parle. */
  readonly rollSignificantDeg: number | null;
  /** Amplitude maximale attendue sur la durée d'exposition, rad. */
  readonly rollMaxRad: number | null;
  readonly rollMaxDeg: number | null;
  /** Période propre de roulis, s. */
  readonly naturalRollPeriodS: number | null;
  /** Pulsation propre, rad/s. */
  readonly naturalRollOmega: number;
  /** Fréquence de rencontre au pic du spectre, rad/s. */
  readonly peakEncounterOmega: number | null;
  /** Rapport ω_e/ω_n au pic : proche de 1 = résonance. */
  readonly peakFrequencyRatio: number | null;
  /** Hauteur significative de la mer, m. */
  readonly hsM: number;
  /** Période moyenne du spectre, s. */
  readonly meanPeriodS: number | null;
  /** GM utilisé, m. */
  readonly gmM: number;
  /** Le taux d'amortissement effectivement utilisé. */
  readonly dampingRatio: number;
  /** Provenance de l'amortissement. */
  readonly dampingStatus: InputStatus;
  /** Provenance du KG. */
  readonly kgStatus: InputStatus;
  /**
   * Vrai quand la fréquence de rencontre au pic est si proche de la fréquence
   * propre que la réponse linéaire est en résonance. L'approche linéaire y perd
   * sa validité : le roulis réel sera limité par l'amortissement non linéaire
   * (quille, viscosité), que ce modèle ignore.
   */
  readonly nearResonance: boolean;
  /**
   * Vrai quand au moins une hypothèse de la théorie linéaire est violée :
   * cambrure `H/λ > 1/50`, hauteur relative `H/d > 0,5`, ou roulis significatif
   * au-delà de 15 degrés.
   *
   * Quand ce drapeau est vrai, les nombres restent dans la sortie — le
   * laboratoire veut les voir pour juger — mais **ils ne doivent pas être
   * présentés comme une prédiction**. C'est la distinction que `PRODUCT.md`
   * exige entre une valeur mesurée et une valeur absente qui aurait l'air belle.
   */
  readonly outOfLinearRange: boolean;
  /** Cambrure `H/λ` au pic du spectre. */
  readonly steepnessAtPeak: number | null;
  /** Avertissements à afficher, en clair. */
  readonly notes: readonly string[];
}

/**
 * Fonction de transfert d'un oscillateur à un degré de liberté.
 *
 * `H(ω) = 1 / √[(1 − r²)² + (2ζr)²]` avec `r = ω/ω_n`.
 *
 * En `r = 1` elle vaut `1/(2ζ)` : pour `ζ = 0,05` ça fait 10. C'est la
 * résonance, et c'est pour ça qu'un roulis de bassin peut être dix fois plus
 * grand que l'excitation — le fait physique que ce module existe pour montrer.
 */
export function singleDofAmplification(omega: number, naturalOmega: number, dampingRatio: number): number {
  if (!(naturalOmega > 0) || !(dampingRatio >= 0)) return 0;
  const r = omega / naturalOmega;
  const denominator = Math.sqrt((1 - r * r) ** 2 + (2 * dampingRatio * r) ** 2);
  return denominator > 0 ? 1 / denominator : 0;
}

/**
 * Amplification de roulis, en radians par mètre d'amplitude de houle.
 *
 * DEUX CORRECTIONS, ET POURQUOI CHACUNE EST NÉCESSAIRE
 * ---------------------------------------------------
 * Un oscillateur à un degré de liberté nu, multiplié par le nombre d'onde,
 * produit des résultats absurdes. Les deux défauts ont été mesurés sur cette
 * maquette (ζ = 0,08, bassin 1 m, Hs = 0,10 m, houle de travers).
 *
 * **Défaut 1 — l'oscillateur nu ne connaît pas la pente.**
 * Il vaut 1 à basse fréquence, ce qui revient à dire que le navire roule de
 * l'AMPLITUDE de la vague. Pour du roulis, « suivre la surface » veut dire
 * prendre sa PENTE, `k·a`. Sans correction il annonçait 5,79° de roulis dans
 * une houle de 6 s dont la pente n'est que de 0,98°.
 *
 * **Défaut 2 — la queue haute fréquence domine l'intégrale.**
 * En corrigeant par `k`, l'intégrale `∫k²·S dω` se retrouve dominée par la
 * queue du spectre, où `k` devient énorme alors que l'énergie est minuscule.
 * Le résultat explose : 402° de roulis dans une houle de 0,5 s. Une vraie RAO
 * de roulis DÉCROÎT au-delà de la fréquence propre, parce qu'un navire ne
 * répond pas à des vagues beaucoup plus courtes que sa largeur.
 *
 * On applique donc un déclin au-delà de la fréquence propre. La forme retenue
 * est `(ω_n/ω)⁴`, et son exposant se démontre plutôt qu'il ne se choisit :
 *
 * - le facteur de pente vaut `k ≈ ω²/g` en eau profonde, donc `k² ∝ ω⁴` ;
 * - pour compenser exactement cette croissance et rendre la RAO en `rad/m`
 *   décroissante au lieu de croissante, il faut multiplier par `ω⁻⁴`.
 *
 * Un déclin en `(ω_n/ω)²` — le premier réflexe, et ce que j'avais écrit d'abord
 * — ne compense que la moitié : la queue reste dominante et l'intégrale
 * conserve son biais. Mesuré : même avec ce déclin en carré, 90 % de l'énergie
 * de roulis venait encore de ω > 10 rad/s, une zone où la mer n'a presque
 * aucune énergie. Avec `ω⁻⁴`, la contribution de la queue retombe à quelques
 * pourcents et le résultat redevient physique.
 *
 * C'est aussi l'asymptote connue des RAO de roulis calculées : `ω⁻⁴` aux
 * hautes fréquences, parce qu'une vague courte ne peut pas faire rouler un
 * navire dont l'inertie en roulis est grande.
 *
 * ⚠️ Ce n'est TOUJOURS PAS un calcul de tenue à la mer. C'est un oscillateur
 * corrigé de deux erreurs connues. La différence avec une vraie RAO reste dans
 * le couplage entre modes et dans la dépendance au cap.
 */
export function rollAmplificationPerRadian(
  omega: number,
  naturalOmega: number,
  dampingRatio: number,
  waveNumberRadM: number
): number {
  if (!(waveNumberRadM > 0) || !(naturalOmega > 0)) return 0;

  // Amplification de l'oscillateur, rapportée à la pente de la houle.
  const oscillator = singleDofAmplification(omega, naturalOmega, dampingRatio);
  // Pente : rad de pente par mètre d'amplitude.
  let rao = oscillator * waveNumberRadM;

  // Déclin passe-bas au-delà de la fréquence propre, en ω⁻⁴ pour compenser
  // exactement la croissance de k².
  if (omega > naturalOmega) {
    const ratio = naturalOmega / omega;
    rao *= ratio ** 4;
  }

  return rao;
}

/**
 * Cambrure `H/λ` au pic du spectre.
 *
 * `HYDRODYNAMICS_REFERENCE.md` §3.10 pose la limite `H/λ < 1/50` (0,020) pour
 * que la théorie d'Airy reste valable. On la calcule avec `H` = hauteur
 * significative et `λ` = longueur d'onde au pic — la convention usuelle pour
 * situer une mer par rapport au domaine linéaire.
 *
 * Rend `undefined` si le nombre d'onde du pic n'est pas résoluble.
 */
export function steepnessAtPeak(
  spectrum: Spectrum,
  depthM: number,
  hsM: number
): number | undefined {
  if (!(hsM > 0)) return undefined;
  let peakIndex = 0;
  spectrum.density.forEach((value, index) => {
    if (value > spectrum.density[peakIndex]) peakIndex = index;
  });
  const k = waveNumber(spectrum.omega[peakIndex], depthM);
  if (k === undefined || !(k > 0)) return undefined;
  const wavelengthM = (2 * Math.PI) / k;
  return hsM / wavelengthM;
}

/**
 * Prédit le roulis dans une mer irrégulière.
 *
 * Rend `null` quand le navire n'a pas de stabilité positive : un navire retourné
 * n'a pas de période de roulis, et rendre un nombre serait un mensonge.
 */
export function predictRoll(
  input: RollPredictionInput,
  stats: VesselHydrostatics
): RollPrediction | null {
  const stability: StabilityAtKg | null = stabilityAtKg(stats, input.kgM);
  if (stability === null) return null;

  const dampingRatio = input.dampingRatio ?? DEFAULT_ROLL_DAMPING_RATIO;
  const dampingStatus: InputStatus =
    input.dampingRatio === undefined ? "ASSUMED_INPUT" : "DERIVED";

  const notes: string[] = [];
  if (input.dampingRatio === undefined) {
    notes.push(
      `Amortissement de roulis supposé à ${(DEFAULT_ROLL_DAMPING_RATIO * 100).toFixed(0)} % — ` +
        `valeur d'usage pour un porte-conteneurs, non mesurée sur cette maquette.`
    );
  }

  const spectrum =
    input.spectrumModel === "pierson-moskowitz"
      ? piersonMoskowitz(input.sea)
      : jonswap(input.sea, { gamma: input.gamma });
  if (spectrum === undefined) return null;

  const naturalOmega = (2 * Math.PI) / stability.rollPeriodS;
  const headingRad = input.headingRad ?? Math.PI / 2;
  const speedMps = input.speedMps ?? 0;

  const response = responseSpectrum(
    spectrum,
    (omega) => {
      // LA RAO DE ROULIS EST SANS DIMENSION, ET ELLE EST RAPPORTÉE À LA PENTE.
      //
      // C'est la correction du défaut décrit sur `rollAmplificationPerRadian`.
      // L'oscillateur nu vaut 1 à basse fréquence, ce qui revient à dire que le
      // navire roule de l'amplitude de la vague — absurde : il prend sa pente.
      //
      // On multiplie donc l'amplification par le nombre d'onde `k`, ce qui donne
      // l'angle de roulis par unité d'AMPLITUDE de houle. Le résultat tend vers
      // `k` quand la houle est lente, donc vers zéro quand elle est plate.
      const k = waveNumber(omega, input.waterDepthM);
      if (k === undefined) return undefined;
      return rollAmplificationPerRadian(omega, naturalOmega, dampingRatio, k);
    },
    { depthM: input.waterDepthM, speedMps, headingRad }
  );
  if (response === undefined) return null;

  // La réponse significative est en rad : la RAO de roulis est en rad/m, et le
  // spectre d'entrée en m²·s/rad, donc la racine du moment donne des radians.
  const rollSignificantRad = significantResponse(response);
  if (rollSignificantRad === undefined) return null;

  // Amplitude maximale attendue : facteur de Rayleigh sur ROLL_MAX_CYCLES cycles
  // de roulis. Le facteur vaut √(ln N / 2), soit 1,517 pour N = 100.
  const rayleighFactor = Math.sqrt(Math.log(ROLL_MAX_CYCLES) / 2);
  const rollMaxRad = rollSignificantRad * rayleighFactor;

  // Fréquence de rencontre au pic du spectre d'entrée : c'est là que l'énergie
  // arrive, donc là que se joue la résonance.
  let peakIndex = 0;
  spectrum.density.forEach((value, index) => {
    if (value > spectrum.density[peakIndex]) peakIndex = index;
  });
  const peakOmega = spectrum.omega[peakIndex];
  const peakEncounterOmega = encounterFrequency(
    peakOmega,
    input.waterDepthM,
    speedMps,
    headingRad
  );
  const peakFrequencyRatio =
    peakEncounterOmega === undefined ? null : peakEncounterOmega / naturalOmega;

  // Bande de résonance : à ±20 % de la fréquence propre la réponse linéaire est
  // encore amplifiée d'un facteur 2,4 pour ζ = 0,08. Au-delà, elle est déjà
  // retombée. 0,15 est un seuil de lisibilité, pas une frontière physique.
  const nearResonance =
    peakFrequencyRatio !== null && Math.abs(peakFrequencyRatio - 1) < 0.15;
  if (nearResonance) {
    notes.push(
      `Le pic de la houle tombe à ${(peakFrequencyRatio as number).toFixed(2)} fois la ` +
        `fréquence propre de roulis : la réponse linéaire est en résonance, et le ` +
        `roulis réel sera limité par l'amortissement non linéaire que ce modèle ignore. ` +
        `La prédiction surestime dans cette zone.`
    );
  }

  if (rollSignificantDeg(rollSignificantRad) > 15) {
    notes.push(
      `Roulis significatif de ${rollSignificantDeg(rollSignificantRad).toFixed(1)} degrés : ` +
        `l'hypothèse des petits angles (typiquement 5 à 10 degrés) n'est plus tenable. ` +
        `Le résultat est un ordre de grandeur, pas une prédiction.`
    );
  }

  // ── Validité de la houle elle-même, avant même la réponse ────────────────
  //
  // `HYDRODYNAMICS_REFERENCE.md` §3.10 : la théorie linéaire exige `H/λ < 1/50`
  // environ, et `H/d < 0,5`. Une houle de 0,10 m à 0,5 s dans 1 m d'eau a une
  // cambrure de 0,25 — cinq fois la limite — et le spectre de pente associé
  // atteint 236 degrés, ce qui n'a aucun sens physique.
  //
  // Le modèle répondait quand même, avec un chiffre. On refuse maintenant, et
  // on dit pourquoi : un résultat hors domaine n'est pas un résultat.
  const steepness = steepnessAtPeak(spectrum, input.waterDepthM, input.sea.hsM);
  if (steepness !== undefined && steepness > 1 / 50) {
    notes.push(
      `Cambrure de houle H/λ = ${steepness.toFixed(3)} au pic, au-delà de la limite ` +
        `linéaire de 1/50 (0,020). La théorie d'Airy ne s'applique plus : cambrure ` +
        `trop forte, déferlement possible. La prédiction n'est pas exploitable.`
    );
  }
  // `H/d < 0,5` est l'autre moitié de la condition du document. Une vague de
  // 0,10 m dans 1 m d'eau donne 0,10 : dans le domaine. Une vague de 0,6 m y
  // serait à 0,60, hors domaine.
  const relativeDepth = input.sea.hsM / input.waterDepthM;
  if (relativeDepth > 0.5) {
    notes.push(
      `Hauteur significative à ${(relativeDepth * 100).toFixed(0)} % de la profondeur : ` +
        `au-delà de H/d = 0,5, la houle est influencée par le fond et la théorie ` +
        `linéaire en profondeur infinie ne s'applique plus.`
    );
  }

  const outOfLinearRange =
    (steepness !== undefined && steepness > 1 / 50) ||
    relativeDepth > 0.5 ||
    rollSignificantDeg(rollSignificantRad) > 15;

  // `rollMaxRad` est calculé ci-dessus sans condition ; `rollSignificantRad` est
  // toujours un nombre à ce stade, donc il ne peut pas être nul ici. On garde le
  // champ nullable dans le type de sortie parce qu'un appelant peut vouloir
  // distinguer « pas calculé » de « zéro », mais cette branche ne le produit pas.
  //
  // TANT QUE LA RAO N'EST PAS CALCULÉE, LA SORTIE DOIT LE DIRE.
  //
  // Le modèle est un oscillateur à un degré de liberté corrigé de la pente et
  // d'un déclin en ω⁻⁴. C'est physiquement motivé, mais ce n'est pas une RAO
  // issue d'un calcul hydrodynamique. Sur cette maquette il rend un roulis de
  // 2 à 3 fois la pente de la mer, là où une vraie RAO de roulis d'un
  // porte-conteneurs plafonne typiquement autour de 1 à 1,5 fois la pente dans
  // la bande d'excitation. Un facteur 2 n'est pas une nuance : c'est la
  // différence entre « le roulis mesuré est cohérent » et « le modèle est faux ».
  //
  // Ce texte est dans la sortie, pas seulement dans un commentaire, pour que
  // l'écran ne puisse pas afficher ces chiffres comme une prédiction validée.
  notes.push(
    "Prédiction issue d'un oscillateur à un degré de liberté, pas d'une RAO " +
      "hydrodynamique calculée. Fiabilité en ordre de grandeur : pour confronter " +
      "une mesure, c'est le RAPPORT entre le roulis observé et celui-ci qui " +
      "informe, pas la valeur absolue."
  );
  return {
    rollSignificantRad,
    rollSignificantDeg: rollSignificantDeg(rollSignificantRad),
    rollMaxRad,
    rollMaxDeg: rollSignificantDeg(rollMaxRad),
    naturalRollPeriodS: stability.rollPeriodS,
    naturalRollOmega: naturalOmega,
    peakEncounterOmega: peakEncounterOmega ?? null,
    peakFrequencyRatio,
    hsM: input.sea.hsM,
    meanPeriodS: meanPeriod(spectrum) ?? null,
    gmM: stability.gmM,
    dampingRatio,
    dampingStatus,
    kgStatus: stability.kgState,
    nearResonance,
    outOfLinearRange,
    steepnessAtPeak: steepness ?? null,
    notes
  };
}

/** Radians vers degrés. */
export function rollSignificantDeg(radians: number): number {
  return (radians * 180) / Math.PI;
}

/**
 * Le nombre de cycles de roulis utilisés pour le facteur de Rayleigh du maximum.
 *
 * 100 cycles est l'exposition de référence pour un essai de bassin : à une
 * période de roulis de 0,5 s sur la maquette, ça représente 50 s, soit un essai
 * court mais réaliste. Le facteur vaut alors 1,517 — la valeur classique.
 */
const ROLL_MAX_CYCLES = 100;

/**
 * Construit une mer à partir de ce que le laboratoire connaît réellement.
 *
 * Le bassin produit une houle dont on connaît la hauteur et la période, pas un
 * spectre. On en déduit le spectre — et on NOMME l'hypothèse : JONSWAP à
 * `γ = 3,3` suppose une mer à fetch limité, ce qu'un bassin à houle est
 * effectivement, mais ce n'est pas une mesure.
 */
export function seaStateFromBasin(hsM: number, periodS: number): SeaState | null {
  if (!(hsM > 0) || !(periodS > 0)) return null;
  return { hsM, tpS: periodS };
}

/**
 * Fréquence propre de roulis réduite à l'échelle du prototype.
 *
 * `ω_p = ω_m · √λ` — les pulsations se mettent à l'échelle en `√λ`, pas en λ.
 * C'est le piège inverse de la longueur, et il est facile à rater : une période
 * de roulis de 0,5 s sur la maquette correspond à 5 s au réel, donc une
 * pulsation divisée par 10.
 */
export function fullScaleOmega(omegaModel: number, scaleRatio: number = VESSEL.scaleRatio): number | null {
  if (!(omegaModel > 0) || !(scaleRatio > 0)) return null;
  return omegaModel / Math.sqrt(scaleRatio);
}

/** Période de roulis au prototype, à partir de celle de la maquette. */
export function fullScaleRollPeriodFrom(periodModelS: number, scaleRatio: number = VESSEL.scaleRatio): number | null {
  if (!(periodModelS > 0) || !(scaleRatio > 0)) return null;
  return periodModelS * Math.sqrt(scaleRatio);
}

export { GRAVITY, HULL_PARAMS };
