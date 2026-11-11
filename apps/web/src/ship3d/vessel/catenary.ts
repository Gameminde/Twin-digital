/**
 * Solveur de caténaire inextensible symétrique.
 *
 * POURQUOI CE MODULE EXISTE
 * -------------------------
 * La physique de l'aussière au repos était écrite **dans un fichier de test** :
 * `catenary.test.ts` contenait le solveur ET ses assertions. Le code marchait, les
 * fixtures passaient, et la production n'en avait rien — aucune ausière ne pouvait
 * être calculée nulle part dans l'application.
 *
 * Un test qui porte l'implémentation ne teste pas l'implémentation : il la
 * contient. Le solveur est donc extrait ici, et le fichier de test ne garde que
 * ses assertions.
 *
 * LE MODÈLE
 * ---------
 * Une ligne inextensible, homogène, de charge linéique `q`, suspendue entre deux
 * points à la MÊME hauteur, distants de `X`, avec une longueur développée `L > X`.
 * L'équilibre donne la caténaire d'équation `z = a·cosh(x/a)`, où `a = H/q` est le
 * paramètre et `H` la composante horizontale de tension — constante le long de la
 * ligne.
 *
 * La fermeture géométrique est :
 *
 *     a · sinh(X / 2a) = L / 2
 *
 * Une équation scalaire en `a`, résolue par Newton avec recherche linéaire.
 *
 * CE QUE CE MODÈLE NE COUVRE PAS, ET QU'IL FAUT SAVOIR
 * ----------------------------------------------------
 * 1. **Il n'est valide que sur une plage étroite.** Sur une portée de 400 m et
 *    35 m de fond, 25 m de mou (6 %) posent déjà la ligne sur le fond : le
 *    régime normal d'une aussière est en DEUX zones (suspendue + posée), pas en
 *    une. Ce solveur-ci ne traite que la zone suspendue ; il ne prétend pas
 *    décrire une ligne qui touche le fond, et l'appelant doit le vérifier avec
 *    `clearsSeabed()`.
 * 2. **Il suppose les points d'attache à la même hauteur.** Une aussière de quai
 *    est attachée à la bitte du navire et au chaumard du quai, à des cotes
 *    différentes. Le cas dissymétrique n'est pas traité ici.
 * 3. **Il suppose la ligne inextensible.** L'élasticité (EA) est traitée
 *    séparément — une ligne qui s'allonge sous tension change sa flèche et sa
 *    longueur développée.
 *
 * Ces trois limites sont réelles, documentées, et aucune n'est contournée par un
 * `?? 0` : un domaine non couvert lève une erreur explicite.
 */

/** Charge linéique q [N/m], portée horizontale X et longueur L [m]. */
export interface CatenaryInput {
  readonly X: number;
  readonly L: number;
  readonly q: number;
}

/** Solution d'une caténaire inextensible symétrique, points à la même hauteur. */
export interface CatenarySolution {
  /** Paramètre de la caténaire : a = H/q [m]. */
  readonly a: number;
  /** Composante horizontale de tension, constante le long de la ligne [N]. */
  readonly H: number;
  /** Tension au point d'attache [N]. */
  readonly T: number;
  /** Flèche au point bas [m]. */
  readonly sag: number;
}

export type CatenaryErrorCode =
  | "OUT_OF_DOMAIN"
  | "TAUT"
  | "CONVERGENCE_FAILED"
  /** Le régime à deux zones ne couvre pas cette configuration. */
  | "NO_TWO_ZONE_SOLUTION";

export class CatenaryError extends Error {
  constructor(
    message: string,
    readonly code: CatenaryErrorCode
  ) {
    super(message);
    this.name = "CatenaryError";
  }
}

/**
 * Résout `a · sinh(X/(2a)) = L/2` par Newton avec recherche de pas.
 *
 * Une ligne dont la longueur est inférieure à sa corde n'a pas de solution
 * caténaire : c'est `TAUT`, pas une erreur numérique. La distinction compte,
 * parce que `TAUT` est un état physique normal (ligne raide) tandis que
 * `CONVERGENCE_FAILED` est un défaut du solveur. Les confondre ferait afficher
 * « erreur de calcul » sur une aussière simplement tendue.
 */
export function solveSymmetricCatenary({ X, L, q }: CatenaryInput): CatenarySolution {
  if (!(X > 0) || !(L > 0) || !(q > 0)) {
    throw new CatenaryError(
      "X, L et q doivent être strictement positifs",
      "OUT_OF_DOMAIN"
    );
  }
  if (L <= X) {
    throw new CatenaryError("longueur <= corde : pas de solution caténaire", "TAUT");
  }

  const halfSpan = X / 2;
  const halfLength = L / 2;

  // La graine analytique évite de converger vers la mauvaise racine pour les cas
  // tendus. a·sinh(X/2a) tend vers X/2 quand a→0, donc a doit dépasser
  // L·X/(2(L−X)) pour que la longueur soit atteignable.
  let a = Math.max((L * L - X * X) / (8 * Math.max(halfSpan, 1e-12)), halfLength);

  const f = (v: number): number => v * Math.sinh(halfSpan / v) - halfLength;
  const df = (v: number): number =>
    Math.sinh(halfSpan / v) - (halfSpan / v) * Math.cosh(halfSpan / v);

  for (let i = 0; i < 200; i += 1) {
    const value = f(a);
    const slope = df(a);
    if (!Number.isFinite(value) || !Number.isFinite(slope) || slope === 0) break;
    let step = value / slope;
    // Recherche linéaire : on n'accepte pas un pas qui sort du domaine a > 0 ou
    // qui aggrave le résidu.
    let candidate = a - step;
    let guard = 0;
    while ((candidate <= 0 || Math.abs(f(candidate)) > Math.abs(value)) && guard < 60) {
      step /= 2;
      candidate = a - step;
      guard += 1;
    }
    if (step === 0) break;
    a = candidate;
    if (Math.abs(step) < 1e-14 * Math.abs(a)) break;
  }

  if (!Number.isFinite(a) || a <= 0 || Math.abs(f(a)) > 1e-6) {
    throw new CatenaryError(`convergence échouée (résidu ${f(a)})`, "CONVERGENCE_FAILED");
  }

  return {
    a,
    H: q * a,
    T: q * Math.hypot(a, halfLength),
    sag: a * (Math.cosh(halfSpan / a) - 1)
  };
}

/**
 * La ligne reste-t-elle au-dessus du fond ?
 *
 * Renvoie `true` si la flèche tient dans la hauteur d'eau disponible. C'est le
 * contrôle qui décide si le modèle à une zone est applicable : au-delà, la ligne
 * repose sur le fond et il faut le modèle à deux zones, que ce module ne
 * fournit pas.
 *
 * Ne PAS se contenter de comparer `sag < depth` sans le dire : une ligne posée
 * sur le fond a une tension qui dépend du frottement du fond, pas de la
 * caténaire. Utiliser la solution à une zone dans ce cas donne une tension
 * fausse, et c'est l'erreur classique de ce calcul.
 */
export function clearsSeabed(solution: CatenarySolution, waterDepthM: number): boolean {
  if (!Number.isFinite(waterDepthM) || waterDepthM < 0) {
    throw new CatenaryError(
      "la hauteur d'eau doit être finie et positive",
      "OUT_OF_DOMAIN"
    );
  }
  return solution.sag < waterDepthM;
}

/**
 * Marge avant que la ligne ne touche le fond, en mètres.
 *
 * Négative quand la ligne repose déjà sur le fond — auquel cas le résultat du
 * modèle à une zone ne vaut plus rien. Renvoyer la marge plutôt qu'un booléen
 * permet à l'appelant d'afficher *de combien* la ligne déborde, ce qui est
 * l'information dont l'opérateur a besoin pour choisir un mou.
 */
export function seabedMarginM(solution: CatenarySolution, waterDepthM: number): number {
  if (!Number.isFinite(waterDepthM) || waterDepthM < 0) {
    throw new CatenaryError(
      "la hauteur d'eau doit être finie et positive",
      "OUT_OF_DOMAIN"
    );
  }
  return waterDepthM - solution.sag;
}

// ---------------------------------------------------------------------------
// Cas général — points d'attache à des hauteurs DIFFÉRENTES
// ---------------------------------------------------------------------------

/**
 * Entrée du cas dissymétrique.
 *
 * `X` portée horizontale, `Y` élévation du point 2 **au-dessus** du point 1
 * (donc négative si l'attache basse est le point 2), `L` longueur développée,
 * `q` charge linéique.
 */
export interface CatenaryAsymmetricInput {
  /** Portée horizontale entre les deux attaches [m]. Doit être > 0. */
  readonly X: number;
  /** Élévation du point 2 au-dessus du point 1 [m]. Peut être négative. */
  readonly Y: number;
  /** Longueur développée de la ligne [m]. Doit dépasser la corde. */
  readonly L: number;
  /** Charge linéique, poids par mètre de ligne dans le fluide [N/m]. */
  readonly q: number;
}

/** Solution du cas dissymétrique, avec les grandeurs aux deux attaches. */
export interface CatenaryAsymmetricSolution {
  /** Paramètre de la caténaire a = H/q [m]. */
  readonly a: number;
  /** Composante horizontale de tension, constante [N]. */
  readonly H: number;
  /** Demi-somme m = artanh(Y/L), sans dimension. */
  readonly m: number;
  /** Demi-différence h = X/(2a), sans dimension. */
  readonly h: number;
  /** Abscisse du sommet de la chaînette, mesurée depuis le point 1 [m]. */
  readonly apexX: number;
  /** Hauteur du point 1 au-dessus du sommet de la chaînette [m]. */
  readonly y1: number;
  /** Hauteur du point 2 au-dessus du sommet de la chaînette [m]. */
  readonly y2: number;
  /** Tension au point 1 [N]. */
  readonly T1: number;
  /** Tension au point 2 [N]. */
  readonly T2: number;
  /** Composante verticale au point 1 [N]. Négative si la ligne monte. */
  readonly V1: number;
  /** Composante verticale au point 2 [N]. */
  readonly V2: number;
  /** Tension maximale des deux attaches [N]. */
  readonly Tmax: number;
}

/**
 * Résout la caténaire inextensible entre deux points de hauteurs différentes.
 *
 * LA FORME RÉSOLUE
 * ----------------
 * On pose `m = artanh(Y/L)` (demi-somme, sans dimension) et `h = X/(2a)`
 * (demi-différence). Les deux abscisses curvilignes réduites valent alors
 * `u₁ = m − h` et `u₂ = m + h`, et la contrainte de longueur s'écrit
 *
 *     G(a) = a·[sinh(m + h) − sinh(m − h)] − L = 0,    h = X/(2a)
 *
 * Une équation scalaire en `a`, résolue par Newton avec recherche linéaire.
 *
 * L'ERREUR À NE PAS COMMETTRE, ET QUE LE DOCUMENT AVAIT DÉJÀ CONSIGNÉE
 * --------------------------------------------------------------------
 * Écrire `h = a·m` est une faute d'homogénéité : `m` est sans dimension, `h`
 * aussi (c'est une demi-différence de variables réduites), tandis que `a` est en
 * mètres. De même, remplacer `m` par `arsinh(Y/2a)`, qui vaut `Y/(2a)` au
 * premier ordre, introduit plusieurs pour cent d'erreur sur `Y`. `h` et `m` n'ont
 * aucune relation entre eux : `h` vient de la géométrie de la portée, `m` de la
 * géométrie de l'élévation.
 *
 * EXISTENCE
 * ---------
 * La corde vaut `√(X² + Y²)`. Une ligne plus courte que sa corde n'a pas de
 * solution : c'est `TAUT`, un état physique, pas une panne du solveur.
 */
export function solveAsymmetricCatenary({
  X,
  Y,
  L,
  q
}: CatenaryAsymmetricInput): CatenaryAsymmetricSolution {
  if (!(X > 0) || !(L > 0) || !(q > 0)) {
    throw new CatenaryError(
      "X, L et q doivent être strictement positifs",
      "OUT_OF_DOMAIN"
    );
  }
  if (!Number.isFinite(Y)) {
    throw new CatenaryError("Y doit être fini", "OUT_OF_DOMAIN");
  }

  const chord = Math.hypot(X, Y);
  if (L <= chord) {
    throw new CatenaryError(
      `longueur ${L} m <= corde ${chord.toFixed(6)} m : pas de solution caténaire`,
      "TAUT"
    );
  }

  // m ne dépend QUE de Y et L, jamais de la portée.
  const m = Math.atanh(Y / L);

  // G(a) est DÉCROISSANTE. Mesuré sur la fixture §1.7.2 :
  //   G(10) = +6,580330e3   G(50) = +3,159827e1   G(104,394) = 0
  //   G(200) = −6,328314e0  G(1e6) = −8,652814e0
  //
  // J'avais d'abord écrit la recherche de bracket dans l'autre sens, en
  // supposant G croissante. Résultat : « impossible d'encadrer la racine » —
  // un message exact pour une hypothèse fausse, levé avant tout calcul faux.
  //
  // Le sens asymptotique n'est pas évident à l'œil (le terme en sinh domine au
  // voisinage de la racine et la fonction s'aplatit vers une limite négative
  // −(L − X) quand a→∞), donc c'est le calcul qui tranche, pas le raisonnement.
  //
  // On borne a loin de zéro : h = X/(2a) devient énorme quand a→0 et sinh
  // déborde (OverflowError dès a = 1e-3 sur la fixture).
  const G = (a: number): number => {
    const h = X / (2 * a);
    return a * (Math.sinh(m + h) - Math.sinh(m - h)) - L;
  };

  let lo = 1e-4;
  let hi = Math.max(L, X, Math.abs(Y)) * 1000;
  let guard = 0;
  // G décroissante : on cherche G(lo) > 0 et G(hi) < 0.
  while (!(G(lo) > 0) && guard < 200) {
    lo /= 2;
    guard += 1;
    if (lo < 1e-12) break;
  }
  while (!(G(hi) < 0) && guard < 400) {
    hi *= 2;
    guard += 1;
  }
  if (!(G(lo) > 0) || !(G(hi) < 0)) {
    throw new CatenaryError(
      "impossible d'encadrer la racine de la caténaire",
      "CONVERGENCE_FAILED"
    );
  }

  // Newton-bissection hybride : on garde le bracket, on tente Newton, on retombe
  // sur la bissection si le pas sort du bracket.
  let a = 0.5 * (lo + hi);
  for (let i = 0; i < 400; i += 1) {
    const g = G(a);
    if (Math.abs(g) < 1e-12 || hi - lo < 1e-14 * Math.max(1, a)) break;
    if (g > 0) lo = a;
    else hi = a;
    const h = X / (2 * a);
    // G'(a) = sinh(m+h) − sinh(m−h) − h·(cosh(m+h) + cosh(m−h))
    const slope =
      Math.sinh(m + h) -
      Math.sinh(m - h) -
      h * (Math.cosh(m + h) + Math.cosh(m - h));
    let next = slope !== 0 && Number.isFinite(slope) ? a - g / slope : Number.NaN;
    if (!(next > lo && next < hi)) next = 0.5 * (lo + hi);
    a = next;
  }

  if (!Number.isFinite(a) || a <= 0 || Math.abs(G(a)) > 1e-6 * Math.max(1, L)) {
    throw new CatenaryError(
      `convergence échouée (résidu ${G(a)})`,
      "CONVERGENCE_FAILED"
    );
  }

  const h = X / (2 * a);
  const u1 = m - h;
  const u2 = m + h;
  const c1 = a * Math.cosh(u1);
  const c2 = a * Math.cosh(u2);
  const y1 = c1 - a;
  const y2 = c2 - a;

  return {
    a,
    H: q * a,
    m,
    h,
    // Le sommet de la chaînette est à l'abscisse où u = 0, soit x = a·u comptée
    // depuis le point 1 : x_sommet = a·(0 − u1) = −a·u1. Positif quand le point 1
    // est à gauche du sommet.
    apexX: -a * u1,
    y1,
    y2,
    // T = q·(y + a) : la tension croît avec la hauteur au-dessus du sommet.
    T1: q * (y1 + a),
    T2: q * (y2 + a),
    V1: q * a * Math.sinh(u1),
    V2: q * a * Math.sinh(u2),
    Tmax: Math.max(q * (y1 + a), q * (y2 + a))
  };
}


// ---------------------------------------------------------------------------
// Régime à deux zones — ligne partiellement posée sur le fond
// ---------------------------------------------------------------------------

/**
 * Entrée du régime à deux zones.
 *
 * `X` distance horizontale entre l'ancre et le point d'attache haut, `depthM`
 * profondeur d'eau au-dessus du fond, `totalLengthM` longueur totale de ligne
 * larguée, `q` charge linéique.
 */
export interface CatenaryTwoZoneInput {
  /** Distance horizontale ancre → attache haute [m]. */
  readonly X: number;
  /** Profondeur d'eau au-dessus du fond [m]. */
  readonly depthM: number;
  /** Longueur totale de la ligne [m]. */
  readonly totalLengthM: number;
  /** Charge linéique dans le fluide [N/m]. */
  readonly q: number;
}

/** Solution du régime à deux zones. */
export interface CatenaryTwoZoneSolution {
  /** Paramètre de la catégorie suspendue a = H/q [m]. */
  readonly a: number;
  /** Composante horizontale de tension, constante, égale à la tension partout au fond [N]. */
  readonly H: number;
  /** Longueur de ligne posée sur le fond [m]. */
  readonly bottomLengthM: number;
  /** Longueur de ligne suspendue [m]. */
  readonly suspendedLengthM: number;
  /** Distance horizontale de l'ancre au point de décollage [m]. */
  readonly liftOffXM: number;
  /** Tension au point d'attache haut [N]. Cette tension inclut la composante verticale. */
  readonly tensionTopN: number;
  /** Paramètre réduit au point de décollage, u = arcosh(1 + d/a). */
  readonly u: number;
}

/**
 * Résout le régime à deux zones, où une partie de la ligne repose sur le fond.
 *
 * POURQUOI CE RÉGIME EST LE RÉGIME NORMAL
 * ---------------------------------------
 * Sur une portée de 400 m et 35 m de fond, 25 m de mou suffisent à poser la ligne
 * sur le fond. Autrement dit, pour une aussière ou une ligne de mouillage réelle,
 * le régime à une zone est l'exception et celui-ci est la règle. Le module à une
 * zone ne pouvait donc pas décrire un cas réel.
 *
 * LA GÉOMÉTRIE
 * ------------
 * Au point de décollage, la tension est purement horizontale : c'est la condition
 * de raccordement entre le tronçon au fond (tension H partout) et la chaînette
 * suspendue. Conséquence remarquable — et c'est le résultat clé du chapitre 4 du
 * document : **le point de décollage ET le sommet de la chaînette sont le même
 * point.**
 *
 * D'où, avec u = arcosh(1 + d/a) :
 *
 *     d  = a(cosh u − 1)
 *     Xs = a·u            (portée horizontale suspendue)
 *     Ls = a·sinh u       (longueur d'arc suspendue)
 *
 * L'ERREUR À NE PAS COMMETTRE
 * ---------------------------
 * Permuter ces deux dernières formules — écrire Xs = a·sinh u et Ls = a·u — donne
 * une longueur suspendue INFÉRIEURE à sa portée horizontale, ce qui est
 * géométriquement impossible, et fait converger a vers une valeur aberrante. Le
 * contrôle `Ls > Xs` est donc codé ici en vérification explicite, pas supposé.
 *
 * LE CAS DÉGÉNÉRÉ, QUE CE MODULE REFUSE
 * -------------------------------------
 * Pour X = 400 m, d = 35 m, q = 1 200 N/m, il n'existe AUCUNE solution à deux
 * zones dès que la longueur totale atteint ~450 m : la longueur suspendue croît
 * avec a, donc au-delà d'un certain mou la chaînette ne peut plus descendre assez
 * pour rester en contact. Ce module lève alors une erreur typée au lieu de
 * renvoyer le dernier itéré — une solution fausse présentée comme valable serait
 * pire que pas de solution.
 */
export function solveTwoZoneCatenary({
  X,
  depthM,
  totalLengthM,
  q
}: CatenaryTwoZoneInput): CatenaryTwoZoneSolution {
  if (!(X > 0) || !(depthM > 0) || !(totalLengthM > 0) || !(q > 0)) {
    throw new CatenaryError(
      "X, la profondeur, la longueur totale et q doivent être strictement positifs",
      "OUT_OF_DOMAIN"
    );
  }

  // Faisabilité : la ligne doit au moins atteindre l'ancre en ligne droite.
  const chord = Math.hypot(X, depthM);
  if (totalLengthM < chord) {
    throw new CatenaryError(
      `ligne de ${totalLengthM.toFixed(3)} m plus courte que la distance à l'ancre ` +
        `${chord.toFixed(3)} m : la ligne n'atteint pas l'ancre`,
      "TAUT"
    );
  }

  const uOf = (a: number): number => Math.acosh(1 + depthM / a);

  // G(a) = X − Xs(a) + Ls(a) − Ltot. Vérifié numériquement sur la fixture :
  //   G(0,001) = +4,989844e0   G(1) = +1,709635e0   G(1,843154) = −7,04e−7
  //   G(1e6)   = −2,990239e1
  //
  // G n'est PAS monotone sur tout le domaine : elle décroît, traverse zéro, et
  // tend vers −(Ltot − X) sans jamais remonter. Ma première version exigeait
  // G(lo) > 0 ET G(hi) > 0 — c'est-à-dire un changement de signe AUX BORNES —
  // alors que G(hi) est négative par construction. Le contrôle rejetait donc le
  // cas le plus normal qui existe, et levait « pas de solution » sur la fixture
  // même du document.
  //
  // Le bon critère est l'existence d'une traversée de zéro, pas un signe aux
  // bornes.
  const G = (a: number): number => {
    const u = uOf(a);
    return X - a * u + a * Math.sinh(u) - totalLengthM;
  };

  let lo = 1e-3;
  let hi = 1e6;
  const gLo = G(lo);


  if (!(gLo > 0)) {
    throw new CatenaryError(
      `pas de solution à deux zones pour X = ${X} m, d = ${depthM} m, ` +
        `L = ${totalLengthM} m : G ne change pas de signe au voisinage de zéro`,
      "NO_TWO_ZONE_SOLUTION"
    );
  }

  // Balayage logarithmique pour localiser le CHANGEMENT DE SIGNE, puis
  // dichotomie sur l'intervalle qui l'encadre.
  //
  // J'avais d'abord écrit ce bloc comme une recherche du MINIMUM de G, en
  // supposant la racine sur la branche descendante. C'est faux : G décroît puis
  // se stabilise vers son asymptote, donc son minimum est atteint à la borne
  // haute, très loin après la racine. Le balayage renvoyait bestA = 1e6, la
  // dichotomie partait du mauvais côté, et le solveur « convergeait » vers
  // a ≈ 8 000 m — une longueur suspendue de 8 km sur une portée de 400 m.
  //
  // Vérifié sur la fixture : G ne traverse zéro qu'UNE fois, entre a = 1,84315
  // (G = +1,16e−5) et a = 1,84334 (G = −3,29e−4). On cherche ce bracket, rien
  // d'autre.
  const N = 400;
  const logLo = Math.log(lo);
  const logHi = Math.log(hi);
  let bracketLo = Number.NaN;
  let bracketHi = Number.NaN;
  let prevA = lo;
  let prevG = G(lo);
  for (let i = 1; i <= N; i += 1) {
    const a = Math.exp(logLo + ((logHi - logLo) * i) / N);
    const g = G(a);
    if (Number.isFinite(g) && (prevG > 0) !== (g > 0)) {
      bracketLo = prevA;
      bracketHi = a;
      break;
    }
    prevA = a;
    prevG = g;
  }

  let root: number | null = null;
  if (Number.isFinite(bracketLo) && Number.isFinite(bracketHi)) {
    let left = bracketLo;
    let right = bracketHi;
    for (let i = 0; i < 300; i += 1) {
      const mid = 0.5 * (left + right);
      if (G(mid) > 0) left = mid;
      else right = mid;
      if (right - left < 1e-12 * Math.max(1, mid)) break;
    }
    root = 0.5 * (left + right);
  }

  if (root === null || !Number.isFinite(root) || root <= 0) {
    throw new CatenaryError(
      `pas de solution à deux zones : G ne change pas de signe sur [${lo}, ${hi}] ` +
        `pour X = ${X} m, d = ${depthM} m, L = ${totalLengthM} m`,
      "NO_TWO_ZONE_SOLUTION"
    );
  }

  const a = root;
  const u = uOf(a);
  const suspendedLengthM = a * Math.sinh(u);
  const liftOffXM = a * u;
  const bottomLengthM = totalLengthM - suspendedLengthM;

  // Contrôles géométriques : ce sont les deux erreurs classiques, vérifiées ici
  // plutôt que supposées.
  if (!(suspendedLengthM > liftOffXM)) {
    throw new CatenaryError(
      `géométrie incohérente : longueur suspendue ${suspendedLengthM.toFixed(3)} m ` +
        `≤ portée suspendue ${liftOffXM.toFixed(3)} m — u et sinh u ont été permutés`,
      "CONVERGENCE_FAILED"
    );
  }
  if (bottomLengthM < 0) {
    throw new CatenaryError(
      `longueur au fond négative (${bottomLengthM.toFixed(3)} m) : la ligne est trop courte`,
      "NO_TWO_ZONE_SOLUTION"
    );
  }
  // Identité de contrôle du document : Ls² = d² + 2ad.
  const identity = Math.sqrt(depthM * depthM + 2 * a * depthM);
  if (Math.abs(identity - suspendedLengthM) > 1e-6 * Math.max(1, suspendedLengthM)) {
    throw new CatenaryError(
      `l'identité Ls² = d² + 2ad n'est pas satisfaite (${identity} vs ${suspendedLengthM})`,
      "CONVERGENCE_FAILED"
    );
  }

  return {
    a,
    H: q * a,
    bottomLengthM,
    suspendedLengthM,
    liftOffXM,
    // Tension au point haut : la composante verticale au sommet est nulle, mais
    // l'attache haute n'est pas le sommet. On applique T = q(y + a) avec y la
    // hauteur de l'attache au-dessus du point bas, c'est-à-dire la profondeur.
    tensionTopN: q * (depthM + a),
    u
  };
}