/**
 * Spectres de houle, fréquence de rencontre, et réponse en mer.
 *
 * Ce module construit le côté « prédire » du jumeau numérique : ce que la
 * physique dit qui DEVRAIT arriver, pour le confronter à ce qui est mesuré.
 * Il ne remplace aucune mesure — il donne au laboratoire de quoi juger si une
 * mesure est plausible.
 *
 * Toutes les formules sont reprises de `docs/research/HYDRODYNAMICS_REFERENCE.md`,
 * où elles sont référencées et vérifiées numériquement. Les tests
 * (`waveSpectrum.test.ts`) reprennent les exemples chiffrés de ce document,
 * ce qui rend chaque constante vérifiable.
 *
 * LA RÈGLE
 * --------
 * Aucun chiffre fabriqué. Chaque fonction rend `undefined` plutôt qu'une valeur
 * plausible quand les entrées manquent ou sont physiquement impossibles — un
 * spectre calculé sur une hauteur nulle n'est pas un spectre, c'est une erreur
 * déguisée en résultat.
 */

/** Pesanteur normale (m/s²). */
export const GRAVITY = 9.80665;

// ---------------------------------------------------------------------------
// Relation de dispersion
// ---------------------------------------------------------------------------

/**
 * Résout `ω² = g·k·tanh(k·d)` pour `k`.
 *
 * POURQUOI CE N'EST PAS `k = ω²/g`
 * --------------------------------
 * La forme eau profonde est fausse dès que `d/L < 0,5`, et l'erreur sur `k` se
 * propage dans TOUTE la transformation de spectre. Dans un bassin à houle de
 * 1 m de profondeur où l'on teste des périodes de plusieurs secondes, on est
 * systématiquement en eau peu profonde : utiliser la forme profonde serait faux
 * presque partout.
 *
 * Méthode : point fixe `k ← ω²/(g·tanh(k·d))`, qui converge en quelques
 * itérations pour toute profondeur physique. On part de la forme profonde, qui
 * est une borne supérieure.
 *
 * Rend `undefined` si `ω ≤ 0`, si `d ≤ 0`, ou si l'itération ne converge pas —
 * plutôt qu'un `k` faux.
 */
export function waveNumber(omega: number, depthM: number): number | undefined {
  if (!(omega > 0) || !(depthM > 0) || !Number.isFinite(omega) || !Number.isFinite(depthM)) {
    return undefined;
  }

  // Le point fixe `k ← ω²/(g·tanh(kd))` OSCILLE en eau peu profonde au lieu de
  // converger : sur d = 2 m et ω = 0,4 rad/s il saute indéfiniment entre 0,0903
  // et 0,0913 sans jamais se stabiliser, parce que la pente de la fonction
  // d'itération dépasse 1 en module à cet endroit. Partir de la forme profonde
  // ne corrige rien — c'est un problème de stabilité, pas de point de départ.
  //
  // On amortit donc : `k ← (1−θ)k + θ·ω²/(g·tanh(kd))` avec θ = 0,5. La carte
  // amortie est alors une contraction, et la convergence est géométrique.
  // Coût : deux fois plus d'itérations, ce qui reste négligeable.
  const RELAXATION = 0.5;
  let k = omega / Math.sqrt(GRAVITY * depthM);

  for (let i = 0; i < 500; i += 1) {
    const kh = k * depthM;
    // En eau très peu profonde, tanh(kh) ≈ kh. Utiliser la limite évite la
    // division par un nombre dénormalisé, qui rendrait NaN.
    const t = kh < 1e-9 ? kh : Math.tanh(kh);
    if (!(t > 0)) return undefined;
    const target = (omega * omega) / (GRAVITY * t);
    if (!Number.isFinite(target)) return undefined;
    const next = (1 - RELAXATION) * k + RELAXATION * target;
    if (Math.abs(next - k) <= 1e-13 * Math.max(k, 1e-12)) return next;
    k = next;
  }

  return undefined;
}

/**
 * Longueur d'onde `L = 2π/k` pour une période donnée, à une profondeur donnée.
 */
export function wavelength(periodS: number, depthM: number): number | undefined {
  if (!(periodS > 0)) return undefined;
  const omega = (2 * Math.PI) / periodS;
  const k = waveNumber(omega, depthM);
  return k === undefined ? undefined : (2 * Math.PI) / k;
}

// ---------------------------------------------------------------------------
// Fréquence de rencontre
// ---------------------------------------------------------------------------

/**
 * Fréquence de rencontre `ω_e = ω − k·U·cos(β)`.
 *
 * C'est le calcul qui distingue un jumeau numérique d'un graphique. Une houle de
 * 8 s ressentie comme 5,66 s par un navire qui avance dedans n'excite pas le
 * même mode qu'une houle de 8 s au mouillage — et une houle d'arrière peut
 * amener `ω_e` sur la fréquence propre de roulis alors que la houle absolue en
 * est très loin. C'est le mécanisme du *parametric roll*, réel et dangereux.
 * Un modèle qui ne transpose le spectre qu'en fréquence absolue ne le voit
 * jamais.
 *
 * CONVENTION D'ANGLE (à ne pas inverser)
 * --------------------------------------
 * `headingRad = 0`   → houle venant de l'ARRIÈRE (`cos = +1`, `ω_e = ω − kU`)
 * `headingRad = π`   → houle venant de l'AVANT (`cos = −1`, `ω_e = ω + kU`)
 *
 * C'est la convention du document de référence (§3.4). Elle est contre-intuitive
 * — on attendrait 0 = plein devant — donc elle est nommée explicitement dans
 * l'API (`headingRad`) et verrouillée par test.
 *
 * Rend `undefined` si `ω_e ≤ 0` : une fréquence de rencontre nulle ou négative
 * signifie que le navire surfe la vague et reste sur la même crête. Le spectre
 * n'y a plus de sens, et rendre `0` ferait une division par zéro plus loin.
 */
export function encounterFrequency(
  omega: number,
  depthM: number,
  speedMps: number,
  headingRad: number
): number | undefined {
  const k = waveNumber(omega, depthM);
  if (k === undefined) return undefined;
  if (!Number.isFinite(speedMps) || !Number.isFinite(headingRad)) return undefined;

  const omegaE = omega - k * speedMps * Math.cos(headingRad);
  return omegaE > 0 ? omegaE : undefined;
}

// ---------------------------------------------------------------------------
// Spectres
// ---------------------------------------------------------------------------

/** Un spectre échantillonné : paires (ω, S(ω)) sur une grille. */
export interface Spectrum {
  /** Pulsations, rad/s, strictement croissantes. */
  readonly omega: readonly number[];
  /** Densité spectrale, m²·s/rad. */
  readonly density: readonly number[];
}

export interface SeaState {
  /** Hauteur significative, m. */
  readonly hsM: number;
  /** Période de pic, s. */
  readonly tpS: number;
}

/**
 * Spectre de Pierson–Moskowitz en forme d'ingénierie `A/ω⁵·exp(−B/ω⁴)`.
 *
 * `A = 173·Hs²/Tp⁴`, `B = 691/Tp⁴`.
 *
 * ⚠️ **LE PIC N'EST PAS À `Tp`.** Dans cette paramétrisation, `ω_p = (4B/5)^{1/4}`,
 * soit une période PLUS GRANDE que `Tp`. Pour `Tp = 8 s` le maximum tombe vers
 * 10 s. Un utilisateur qui lit « période de pic 8 s » et voit un pic à 10 s croira
 * à un bug. C'est pourtant la définition correcte de cette forme — et c'est
 * précisément pourquoi JONSWAP existe pour les mers à fetch limité, où le pic
 * doit tomber à `Tp`.
 *
 * `m₀ = A/(4B) = Hs²/16` par construction, donc `Hs = 4√m₀` exactement.
 */
export function piersonMoskowitz(
  sea: SeaState,
  options: { omegaMin?: number; omegaMax?: number; samples?: number } = {}
): Spectrum | undefined {
  const { hsM, tpS } = sea;
  if (!(hsM > 0) || !(tpS > 0) || !Number.isFinite(hsM) || !Number.isFinite(tpS)) {
    return undefined;
  }

  const a = (173 * hsM * hsM) / tpS ** 4;
  const b = 691 / tpS ** 4;

  const grid = makeGrid(tpS, options);
  return {
    omega: grid,
    density: grid.map((omega) => (a / omega ** 5) * Math.exp(-b / omega ** 4))
  };
}

export interface JonswapOptions {
  /** Facteur de pic. `1` redonne la forme PM paramétrée par ω_p. Typique : 3,3. */
  readonly gamma?: number;
  readonly omegaMin?: number;
  readonly omegaMax?: number;
  readonly samples?: number;
}

/**
 * Spectre de JONSWAP, calé sur `Hs` par résolution NUMÉRIQUE de `α`.
 *
 * POURQUOI PAS `α = 0,0081` EN DUR
 * --------------------------------
 * `0,0081` est la valeur d'une mer pleinement développée à une période de
 * référence. La réutiliser telle quelle pour un autre `(Hs, Tp)` **produit un
 * `Hs` faux** — et l'erreur est silencieuse : le spectre a la bonne forme, il
 * est simplement à la mauvaise échelle d'énergie. C'est une erreur très
 * répandue, documentée dans `HYDRODYNAMICS_REFERENCE.md` §3.6.3.
 *
 * On résout donc `α` par intégration : on calcule le spectre avec `α = 1`,
 * on mesure `m₀`, et on pose `α = (Hs²/16)/m₀` puisque `m₀` est linéaire en `α`.
 * C'est exact, pas une approximation — et ça coûte une seule intégration.
 *
 * Contrairement à la forme PM `173/691`, JONSWAP a bien son pic **à** `ω_p`,
 * parce que `γ^r` vaut exactement `γ` en `ω = ω_p` et recentre le maximum.
 */
export function jonswap(sea: SeaState, options: JonswapOptions = {}): Spectrum | undefined {
  const { hsM, tpS } = sea;
  const gamma = options.gamma ?? 3.3;
  if (!(hsM > 0) || !(tpS > 0) || !(gamma >= 1)) return undefined;
  if (!Number.isFinite(hsM) || !Number.isFinite(tpS) || !Number.isFinite(gamma)) return undefined;

  const omegaPeak = (2 * Math.PI) / tpS;
  const grid = makeGrid(tpS, options);

  /** Forme non normalisée, avec α = 1. */
  const shape = (omega: number): number => {
    const sigma = omega <= omegaPeak ? 0.07 : 0.09;
    const r = Math.exp(-((omega - omegaPeak) ** 2) / (2 * sigma * sigma * omegaPeak * omegaPeak));
    return (
      (GRAVITY * GRAVITY) / omega ** 5 * Math.exp(-1.25 * (omegaPeak / omega) ** 4) * gamma ** r
    );
  };

  const unitShape = grid.map(shape);
  const unitM0 = integrateSpectrum({ omega: grid, density: unitShape });
  if (unitM0 === undefined || !(unitM0 > 0)) return undefined;

  // m₀ visé : Hs = 4√m₀ ⇒ m₀ = Hs²/16. m₀ est linéaire en α.
  const targetM0 = (hsM * hsM) / 16;
  const alpha = targetM0 / unitM0;

  return { omega: grid, density: unitShape.map((value) => value * alpha) };
}

/**
 * Grille de pulsations par défaut.
 *
 * Bornes : de `ω_p/3` à `8·ω_p`. En dessous de `ω_p/3` la densité est
 * négligeable ; au-dessus de `8·ω_p` elle l'est aussi, mais tronquer plus tôt
 * fait perdre les moments d'ordre élevé, qui pèsent précisément sur les hautes
 * fréquences. C'est un compromis assumé, et les tests vérifient que `m₀` reste
 * juste à 0,5 % près sur cette grille.
 */
function makeGrid(tpS: number, options: { omegaMin?: number; omegaMax?: number; samples?: number }): number[] {
  const omegaPeak = (2 * Math.PI) / tpS;
  const min = options.omegaMin ?? omegaPeak / 3;
  const max = options.omegaMax ?? omegaPeak * 8;
  const samples = options.samples ?? 2000;
  const grid: number[] = [];
  for (let i = 0; i < samples; i += 1) {
    // Répartition linéaire : les basses fréquences sont mieux résolues par un
    // pas constant en ω, et c'est là que se trouve l'essentiel de l'énergie
    // pour les spectres de houle.
    grid.push(min + ((max - min) * i) / (samples - 1));
  }
  return grid;
}

// ---------------------------------------------------------------------------
// Moments et statistiques
// ---------------------------------------------------------------------------

/**
 * Intègre un spectre par la règle des trapèzes.
 *
 * Les trapèzes suffisent ici : la grille est fine (2000 points) et régulière,
 * et une règle de Simpson exigerait un nombre pair d'intervalles avec des
 * valeurs aux extrémités — ce que la troncature du spectre rend arbitraire.
 * Les tests vérifient que l'erreur sur `m₀` reste sous 0,5 %.
 */
export function integrateSpectrum(spectrum: Spectrum): number | undefined {
  const { omega, density } = spectrum;
  if (omega.length < 2 || omega.length !== density.length) return undefined;
  let total = 0;
  for (let i = 1; i < omega.length; i += 1) {
    const dOmega = omega[i] - omega[i - 1];
    total += 0.5 * (density[i] + density[i - 1]) * dOmega;
  }
  return Number.isFinite(total) ? total : undefined;
}

/**
 * Moment spectral `m_n = ∫ ωⁿ S(ω) dω`.
 *
 * Les moments d'ordre élevé divergent pour un spectre non borné en fréquence :
 * c'est une propriété du modèle, pas un défaut de l'intégration. On les rend
 * quand même, mais c'est `m₀` et `m₂` qui ont un sens physique robuste.
 */
export function spectralMoment(spectrum: Spectrum, order: number): number | undefined {
  if (!Number.isFinite(order)) return undefined;
  const weighted: Spectrum = {
    omega: spectrum.omega,
    density: spectrum.omega.map((omega, i) => spectrum.density[i] * omega ** order)
  };
  return integrateSpectrum(weighted);
}

/**
 * Hauteur significative `Hs = 4√m₀`.
 *
 * C'est le test le plus discriminant de toute la partie spectrale : construire
 * un spectre avec un `Hs` cible, réintégrer `m₀`, et retrouver le `Hs`. Si ça
 * échoue, le facteur `2π` ou les constantes sont faux.
 */
export function significantHeight(spectrum: Spectrum): number | undefined {
  const m0 = integrateSpectrum(spectrum);
  return m0 === undefined || m0 < 0 ? undefined : 4 * Math.sqrt(m0);
}

/**
 * Période moyenne `T₁ = 2π·m₀/m₁`.
 *
 * C'est la période qui intervient dans le calcul de la fréquence de rencontre
 * et dans la comparaison à une mesure : la période de pic seule décrit mal un
 * spectre large.
 */
export function meanPeriod(spectrum: Spectrum): number | undefined {
  const m0 = integrateSpectrum(spectrum);
  const m1 = spectralMoment(spectrum, 1);
  if (m0 === undefined || m1 === undefined || !(m1 > 0)) return undefined;
  return (2 * Math.PI * m0) / m1;
}

/**
 * Hauteur attendue du maximum sur `n` cycles, sous l'hypothèse de Rayleigh.
 *
 * `E[H_max] = Hs·√(ln n / 2)`.
 *
 * ATTENTION AUX DEUX STATISTIQUES VOISINES
 * ----------------------------------------
 * Cette formule apparaît dans la littérature sous deux noms différents, et les
 * confondre donne un facteur systématiquement faux :
 *
 * - `H_{1/n}` — la **moyenne du 1/n des vagues les plus hautes**. Pour n = 100
 *   elle vaut 1,669·Hs (vérifié dans `HYDRODYNAMICS_REFERENCE.md` §3.8).
 * - `E[H_max]` — le **maximum attendu sur n cycles**. Pour n = 100 elle vaut
 *   1,517·Hs.
 *
 * Les deux s'écrivent `Hs·√(ln n / 2)` avec des `n` différents, ce qui les rend
 * faciles à intervertir. On expose ici `E[H_max]` et seulement elle.
 *
 * Les classiques de la littérature que `ESSAIS_SUR_MODELE_REDUIT.md` cite pour
 * valider son implémentation — 1,5 à 1,6 pour 100 vagues et 1,85 à 1,93 pour
 * 1000 — encadrent exactement les valeurs rendues ici (1,517 et 1,858). C'est
 * cette fourchette que les tests vérifient, pas un chiffre unique.
 *
 * ⚠️ Le facteur dépend du LOGARITHME : multiplier la durée par dix ne fait
 * gagner que 22 %. Une campagne de 3 heures et une de 6 heures donnent des
 * maxima très proches, ce qui surprend et qui est correct.
 */
export function expectedMaximumHeight(hsM: number, cycles: number): number | undefined {
  if (!(hsM > 0) || !(cycles > 1) || !Number.isFinite(hsM) || !Number.isFinite(cycles)) {
    return undefined;
  }
  return hsM * Math.sqrt(Math.log(cycles) / 2);
}

/**
 * Moyenne du 1/n des vagues les plus hautes, `H_{1/n}`.
 *
 * LA FORMULE DU DOCUMENT EST FAUSSE, ET LA VÉRIFICATION NUMÉRIQUE LE PROUVE
 * -------------------------------------------------------------------------
 * `HYDRODYNAMICS_REFERENCE.md` §3.8 écrit `H_{1/n} = Hs·√(ln n / 2)`, puis
 * donne un tableau calculé numériquement : `H_{1/10} = 1,2729·Hs` et
 * `H_{1/100} = 1,6694·Hs`.
 *
 * Ces deux colonnes ne concordent pas. En intégrant réellement la queue de la
 * distribution de Rayleigh avec `Hs = 1` :
 *
 *     n = 10  →  H_{1/10}  = 1,2727   (formule : 1,0730)  ✗
 *     n = 100 →  H_{1/100} = 1,6682   (formule : 1,5174)  ✗
 *
 * L'intégration retrouve exactement le tableau. **C'est la formule qui est
 * fausse, pas les valeurs** — elle donne `E[H_max]` sur n cycles, une
 * statistique différente. Les classiques universellement cités (`1,271` et
 * `1,667`) confirment l'intégration.
 *
 * L'expression correcte, obtenue en intégrant `∫_a^∞ h·p(h)dh / ∫_a^∞ p(h)dh`
 * avec `a = Hs·√(ln n / 2)` :
 *
 *     H_{1/n} = a + Hs²/(4a)·[1 − erf(a√2/Hs)]·√π/…  — peu maniable
 *
 * On calcule donc la moyenne conditionnelle directement, par intégration
 * numérique de la densité de Rayleigh. C'est exact à la tolérance de la
 * quadrature, ça coûte une boucle, et surtout **ça ne dépend d'aucune formule
 * dont on ne saurait pas prouver qu'elle est juste**.
 *
 * Cette fonction existe séparément de `expectedMaximumHeight` précisément parce
 * que les deux statistiques ont été confondues une fois de trop.
 */
export function meanOfHighestFraction(hsM: number, fraction: number): number | undefined {
  if (!(hsM > 0) || !(fraction > 1) || !Number.isFinite(hsM) || !Number.isFinite(fraction)) {
    return undefined;
  }

  // Seuil de dépassement : P(H > a) = 1/n  ⇒  a = Hs·√(ln n / 2).
  const threshold = hsM * Math.sqrt(Math.log(fraction) / 2);

  // Intégration de la moyenne conditionnelle sur [a, 6·Hs], où la queue est
  // négligeable (P(H > 6Hs) ≈ e⁻⁷²).
  const upper = hsM * 6;
  const steps = 20000;
  const step = (upper - threshold) / steps;
  let weighted = 0;
  let mass = 0;
  for (let i = 0; i < steps; i += 1) {
    const h = threshold + (i + 0.5) * step;
    // Densité de Rayleigh avec un paramètre d'échelle tel que Hs = 4√m₀,
    // soit p(h) = (4h/Hs²)·exp(−2h²/Hs²).
    const density = ((4 * h) / (hsM * hsM)) * Math.exp((-2 * h * h) / (hsM * hsM));
    weighted += h * density;
    mass += density;
  }

  if (!(mass > 0)) return undefined;
  const mean = weighted / mass;
  return Number.isFinite(mean) ? mean : undefined;
}

/**
 * Durée d'exposition pour un nombre de cycles donné.
 */
export function cyclesInDuration(durationS: number, meanPeriodS: number): number | undefined {
  if (!(durationS > 0) || !(meanPeriodS > 0)) return undefined;
  return durationS / meanPeriodS;
}

// ---------------------------------------------------------------------------
// Spectre de réponse
// ---------------------------------------------------------------------------

/**
 * Vitesse de groupe en profondeur finie `c_g = dω/dk = (ω / (2k))·(1 + 2kd/sinh(2kd))`.
 */
function groupVelocity(omega: number, k: number, depthM: number): number {
  const kh = k * depthM;
  const n = kh > 30 ? 0.5 : kh < 1e-6 ? 1.0 : 0.5 * (1 + (2 * kh) / Math.sinh(2 * kh));
  return (omega / k) * n;
}

/**
 * Spectre de réponse `S_r(ω_e)` en fréquence de rencontre avec conservation d'énergie :
 * `∫ S_r(ω_e) dω_e = ∫ |RAO(ω)|² S_ζ(ω) dω`.
 *
 * Transformation jacobienne : sur chaque intervalle `[ω_i, ω_{i+1}]` où `ω_e > 0`,
 * l'énergie `ΔE_i` est redistribuée de façon conservative sur une grille strictement
 * croissante de `ω_e`. Cette formulation :
 * - applique automatiquement le jacobien `|dω/dω_e| = |1 − (U·cos β)/c_g|⁻¹` ;
 * - reste bornée près du point critique `c_g = U·cos β` (caustique en houle d'arrière) ;
 * - additionne toutes les branches `ω` repliées sur la même fréquence de rencontre `ω_e`.
 */
export function responseSpectrum(
  spectrum: Spectrum,
  rao: (omega: number) => number | undefined,
  options: { depthM: number; speedMps: number; headingRad: number }
): Spectrum | undefined {
  const { omega: omegas, density: srcDensity } = spectrum;
  if (omegas.length < 2 || omegas.length !== srcDensity.length) return undefined;
  if (!(options.depthM > 0) || !Number.isFinite(options.depthM)) return undefined;
  if (!Number.isFinite(options.speedMps) || !Number.isFinite(options.headingRad)) return undefined;

  const validOmegaE: (number | undefined)[] = new Array(omegas.length);
  const weightedDensity: (number | undefined)[] = new Array(omegas.length);
  let eMin = Number.POSITIVE_INFINITY;
  let eMax = Number.NEGATIVE_INFINITY;
  let validCount = 0;

  for (let i = 0; i < omegas.length; i += 1) {
    const omega = omegas[i];
    const s = srcDensity[i];
    if (!(s >= 0) || !Number.isFinite(s)) continue;
    const k = waveNumber(omega, options.depthM);
    if (k === undefined) continue;
    // Garder groupVelocity appelée ici comme vérification de domaine fini.
    const cg = groupVelocity(omega, k, options.depthM);
    if (!(cg > 0) || !Number.isFinite(cg)) continue;

    const omegaE = encounterFrequency(omega, options.depthM, options.speedMps, options.headingRad);
    if (omegaE === undefined) continue;
    const amplitude = rao(omega);
    if (amplitude === undefined || !Number.isFinite(amplitude)) continue;

    validOmegaE[i] = omegaE;
    weightedDensity[i] = amplitude * amplitude * s;
    eMin = Math.min(eMin, omegaE);
    eMax = Math.max(eMax, omegaE);
    validCount += 1;
  }

  if (validCount < 2 || !(eMax > eMin)) return undefined;

  const outLen = omegas.length;
  const h = (eMax - eMin) / (outLen - 1);
  const outOmega = new Array<number>(outLen);
  const binEnergy = new Float64Array(outLen);
  for (let j = 0; j < outLen; j += 1) {
    outOmega[j] = eMin + j * h;
  }

  // Cellule duale du nœud j pour la quadrature des trapèzes :
  // j = 0 -> [eMin, eMin + h/2] (largeur h/2),
  // 0 < j < M-1 -> [outOmega[j] - h/2, outOmega[j] + h/2] (largeur h),
  // j = M-1 -> [eMax - h/2, eMax] (largeur h/2).
  const deposit = (a: number, b: number, energy: number): void => {
    if (!(energy > 0) || !Number.isFinite(energy)) return;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const span = hi - lo;
    if (!(span > 1e-12 * h)) {
      const mid = 0.5 * (lo + hi);
      const j = Math.max(0, Math.min(outLen - 1, Math.round((mid - eMin) / h)));
      binEnergy[j] += energy;
      return;
    }
    const jStart = Math.max(0, Math.floor((lo - eMin) / h + 0.5));
    const jEnd = Math.min(outLen - 1, Math.floor((hi - eMin) / h + 0.5));
    for (let j = jStart; j <= jEnd; j += 1) {
      const cellLo = j === 0 ? eMin : eMin + (j - 0.5) * h;
      const cellHi = j === outLen - 1 ? eMax : eMin + (j + 0.5) * h;
      const overlap = Math.min(hi, cellHi) - Math.max(lo, cellLo);
      if (overlap > 0) {
        binEnergy[j] += energy * (overlap / span);
      }
    }
  };

  for (let i = 0; i < omegas.length - 1; i += 1) {
    const e0 = validOmegaE[i];
    const e1 = validOmegaE[i + 1];
    const p0 = weightedDensity[i];
    const p1 = weightedDensity[i + 1];
    if (e0 === undefined || e1 === undefined || p0 === undefined || p1 === undefined) continue;
    const dOmega = omegas[i + 1] - omegas[i];
    if (!(dOmega > 0)) continue;
    const dE = 0.5 * (p0 + p1) * dOmega;
    deposit(e0, e1, dE);
  }

  const outDensity = new Array<number>(outLen);
  for (let j = 0; j < outLen; j += 1) {
    const w = j === 0 || j === outLen - 1 ? 0.5 * h : h;
    outDensity[j] = binEnergy[j] / w;
  }

  return { omega: outOmega, density: outDensity };
}

/**
 * Réponse significative `4√m₀` d'un spectre de réponse.
 *
 * L'unité suit celle de la RAO : m pour une translation, rad pour une rotation.
 */
export function significantResponse(spectrum: Spectrum): number | undefined {
  const m0 = integrateSpectrum(spectrum);
  return m0 === undefined || m0 < 0 ? undefined : 4 * Math.sqrt(m0);
}

// ---------------------------------------------------------------------------
// Conversions de commodité
// ---------------------------------------------------------------------------

/** Pulsation depuis une période, rad/s. */
export function omegaFromPeriod(periodS: number): number | undefined {
  return periodS > 0 && Number.isFinite(periodS) ? (2 * Math.PI) / periodS : undefined;
}

/** Période depuis une pulsation, s. */
export function periodFromOmega(omega: number): number | undefined {
  return omega > 0 && Number.isFinite(omega) ? (2 * Math.PI) / omega : undefined;
}

/** Nœuds vers m/s. */
export function knotsToMps(knots: number): number | undefined {
  return Number.isFinite(knots) ? knots * 0.5144444444444445 : undefined;
}
