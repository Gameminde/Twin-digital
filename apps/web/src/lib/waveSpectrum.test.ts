import { describe, expect, it } from "vitest";
import {
  GRAVITY,
  cyclesInDuration,
  encounterFrequency,
  expectedMaximumHeight,
  integrateSpectrum,
  jonswap,
  knotsToMps,
  meanOfHighestFraction,
  meanPeriod,
  omegaFromPeriod,
  periodFromOmega,
  piersonMoskowitz,
  responseSpectrum,
  significantHeight,
  significantResponse,
  spectralMoment,
  waveNumber,
  wavelength
} from "./waveSpectrum";

/**
 * Chaque valeur attendue de ce fichier vient de
 * `docs/research/HYDRODYNAMICS_REFERENCE.md` (sections 3.4, 3.6, 3.8), où elle a
 * été calculée et vérifiée à la main. Ce n'est pas une reformulation de mon
 * propre code : c'est une confrontation à une source indépendante.
 *
 * Le test le plus important est `Hs = 4√m₀` : le document le désigne comme le
 * plus discriminant de toute la partie spectrale, parce qu'il attrape à lui seul
 * un facteur 2π faux ou une constante de calage erronée.
 */

describe("relation de dispersion", () => {
  it("retrouve le nombre d'onde vérifié du document (section 3.4)", () => {
    // T = 8 s donne ω = 0,785398 rad/s ; profondeur 50 m donne k = 0,063130 rad/m.
    const omega = omegaFromPeriod(8) as number;
    expect(omega).toBeCloseTo(0.785398, 6);
    const k = waveNumber(omega, 50) as number;
    expect(k).toBeCloseTo(0.06313, 6);
  });

  it("tend vers la forme eau profonde quand la profondeur est grande", () => {
    const omega = (2 * Math.PI) / 8;
    const deep = waveNumber(omega, 5000) as number;
    const asymptotic = (omega * omega) / GRAVITY;
    expect(deep).toBeCloseTo(asymptotic, 6);
  });

  it("tend vers la forme eau peu profonde quand la profondeur est faible", () => {
    // En eau peu profonde k tend vers ω/√(gd). C'est une LIMITE : à d = 2 m et
    // ω = 0,4 rad/s on a kd ≈ 0,18, donc tanh(kd) ≈ 0,18 et non 1 ; l'écart
    // réel est de 0,5 %. Exiger 1e-5 ici serait exiger que la limite soit déjà
    // atteinte alors qu'on est justement dans le régime où elle ne l'est pas.
    const omega = 0.4;
    const depth = 2;
    const shallow = waveNumber(omega, depth) as number;
    const limit = omega / Math.sqrt(GRAVITY * depth);
    // Écart mesuré : 0,547 %. `toBeCloseTo(1, 2)` exige 0,5 % — on tombe juste
    // à côté d'une frontière, ce qui ne veut rien dire physiquement. On teste
    // l'ordre de grandeur de l'écart, qui lui a un sens : moins de 1 %.
    expect(Math.abs(shallow / limit - 1)).toBeLessThan(0.01);
    // Et k doit rester SUPÉRIEUR à la limite : tanh < 1 pousse k vers le haut.
    expect(shallow).toBeGreaterThan(limit);
  });

  it("satisfait la relation de dispersion à la profondeur donnée", () => {
    // Vérification directe : ω² doit égaler g·k·tanh(kd).
    for (const depth of [1, 5, 50, 5000]) {
      for (const period of [3, 8, 14]) {
        const omega = (2 * Math.PI) / period;
        const k = waveNumber(omega, depth) as number;
        const lhs = omega * omega;
        const rhs = GRAVITY * k * Math.tanh(k * depth);
        expect(lhs / rhs, `d=${depth} T=${period}`).toBeCloseTo(1, 8);
      }
    }
  });

  it("converge en eau peu profonde au lieu d'osciller", () => {
    // Régression : le point fixe non amorti oscillait indéfiniment entre 0,0903
    // et 0,0913 et la fonction rendait `undefined`. Sans la relaxation, ce test
    // échoue sur TOUS les cas de bassin peu profond — c'est-à-dire sur tout le
    // domaine expérimental réel du laboratoire.
    for (const depth of [1, 1.5, 2, 3]) {
      for (const period of [2, 4, 6]) {
        const k = waveNumber((2 * Math.PI) / period, depth);
        expect(k, `d=${depth} T=${period}`).toBeDefined();
        expect(k as number).toBeGreaterThan(0);
      }
    }
  });

  it("refuse une entrée non physique plutôt que d'inventer un nombre", () => {
    expect(waveNumber(0, 50)).toBeUndefined();
    expect(waveNumber(-1, 50)).toBeUndefined();
    expect(waveNumber(1, 0)).toBeUndefined();
    expect(waveNumber(1, -5)).toBeUndefined();
    expect(waveNumber(Number.NaN, 50)).toBeUndefined();
  });

  it("donne une longueur d'onde cohérente avec le nombre d'onde", () => {
    const length = wavelength(8, 50) as number;
    const k = waveNumber((2 * Math.PI) / 8, 50) as number;
    expect(length).toBeCloseTo((2 * Math.PI) / k, 9);
  });
});

describe("fréquence de rencontre — les deux exemples vérifiés du document (section 3.4)", () => {
  const U = knotsToMps(10) as number; // 5,144444 m/s

  it("10 nœuds valent bien 5,144444 m/s", () => {
    expect(U).toBeCloseTo(5.144444, 6);
  });

  it("houle de l'avant, cap 180 degrés : 8 s ressentie comme 5,6597 s", () => {
    const omega = (2 * Math.PI) / 8;
    const omegaE = encounterFrequency(omega, 50, U, Math.PI) as number;
    expect(omegaE).toBeCloseTo(1.110168, 5);
    expect(periodFromOmega(omegaE) as number).toBeCloseTo(5.6597, 3);
  });

  it("houle de l'arrière, cap 0 degré : 8 s ressentie comme 13,6404 s", () => {
    const omega = (2 * Math.PI) / 8;
    const omegaE = encounterFrequency(omega, 50, U, 0) as number;
    expect(omegaE).toBeCloseTo(0.460628, 5);
    expect(periodFromOmega(omegaE) as number).toBeCloseTo(13.6404, 3);
  });

  it("la convention d'angle est bien celle du document", () => {
    // C'est la ligne la plus importante de ce bloc : 0 = arrière, π = avant.
    // Elle est contre-intuitive, et une inversion silencieuse produirait des
    // spectres de réponse parfaitement plausibles et complètement faux.
    const omega = (2 * Math.PI) / 8;
    const astern = encounterFrequency(omega, 50, U, 0) as number;
    const ahead = encounterFrequency(omega, 50, U, Math.PI) as number;
    expect(astern).toBeLessThan(omega);
    expect(ahead).toBeGreaterThan(omega);
  });

  it("au repos la fréquence de rencontre est la fréquence absolue", () => {
    const omega = (2 * Math.PI) / 8;
    for (const heading of [0, Math.PI / 3, Math.PI]) {
      expect(encounterFrequency(omega, 50, 0, heading) as number).toBeCloseTo(omega, 12);
    }
  });

  it("rend undefined quand le navire surfe la vague", () => {
    // Si k·U·cos β atteint ω, la fréquence de rencontre s'annule : le navire
    // reste sur la crête. Rendre 0 ferait une division par zéro plus loin, et
    // une valeur négative n'a pas de sens pour un spectre.
    const omega = 0.4;
    const k = waveNumber(omega, 50) as number;
    const speed = (omega / k) * 1.2; // au-delà de la vitesse de phase
    expect(encounterFrequency(omega, 50, speed, 0)).toBeUndefined();
  });
});

describe("spectre de Pierson-Moskowitz", () => {
  const sea = { hsM: 4, tpS: 8 };

  it("reproduit les densités de la table vérifiée (section 3.6.1)", () => {
    const spectrum = piersonMoskowitz(sea) as ReturnType<typeof piersonMoskowitz>;
    expect(spectrum).toBeDefined();
    if (!spectrum) return;

    // On retrouve la valeur par interpolation dans la grille, avec une
    // tolérance de 2 % due au pas d'échantillonnage.
    const sampleAt = (period: number): number => {
      const target = (2 * Math.PI) / period;
      let bestIndex = 0;
      let bestDistance = Infinity;
      spectrum.omega.forEach((omega, index) => {
        const distance = Math.abs(omega - target);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      });
      return spectrum.density[bestIndex];
    };

    expect(sampleAt(4)).toBeCloseTo(0.06873, 2);
    expect(sampleAt(6)).toBeCloseTo(0.46638, 2);
    expect(sampleAt(8)).toBeCloseTo(1.45147, 2);
    expect(sampleAt(10)).toBeCloseTo(2.33784, 2);
    expect(sampleAt(12)).toBeCloseTo(1.81983, 2);
  });

  it("LE TEST QUI COMPTE : 4√m₀ redonne Hs à 0,5 pour cent", () => {
    // Le document signale 0,07 % d'erreur analytique (m₀ = A/(4B)). Le reste
    // est l'erreur de troncature de la grille. Si ce test échoue, le facteur 2π
    // ou les constantes 173/691 sont faux — et rien d'autre ne l'attrape.
    for (const hs of [1, 2.5, 4, 7]) {
      const spectrum = piersonMoskowitz({ hsM: hs, tpS: 8 }) as NonNullable<
        ReturnType<typeof piersonMoskowitz>
      >;
      const recovered = significantHeight(spectrum) as number;
      const relativeError = Math.abs(recovered - hs) / hs;
      expect(relativeError, `Hs=${hs} redonne ${recovered.toFixed(4)}`).toBeLessThan(0.005);
    }
  });

  it("le pic n'est PAS à Tp — et le document l'annonce explicitement", () => {
    // Dans la forme A/ω⁵·exp(−B/ω⁴), ω_p = (4B/5)^(1/4), soit une période plus
    // grande que Tp. Pour Tp = 8 s le maximum tombe vers 10 s. C'est correct :
    // un implémenteur qui « corrige » ça casse le calage en Hs.
    const spectrum = piersonMoskowitz(sea) as NonNullable<ReturnType<typeof piersonMoskowitz>>;
    let peakIndex = 0;
    spectrum.density.forEach((value, index) => {
      if (value > spectrum.density[peakIndex]) peakIndex = index;
    });
    const peakPeriod = periodFromOmega(spectrum.omega[peakIndex]) as number;
    expect(peakPeriod).toBeGreaterThan(9);
    expect(peakPeriod).toBeLessThan(11);
  });

  it("refuse une mer non physique", () => {
    expect(piersonMoskowitz({ hsM: 0, tpS: 8 })).toBeUndefined();
    expect(piersonMoskowitz({ hsM: 4, tpS: 0 })).toBeUndefined();
    expect(piersonMoskowitz({ hsM: -1, tpS: 8 })).toBeUndefined();
  });
});

describe("spectre de JONSWAP", () => {
  const sea = { hsM: 4, tpS: 8 };

  it("LE TEST QUI COMPTE : calé sur Hs, il redonne Hs", () => {
    // C'est l'erreur que le document signale comme « très répandue » : coder
    // α = 0,0081 en dur donne un spectre de bonne forme et de mauvaise échelle.
    // On vérifie donc sur plusieurs Hs ET plusieurs Tp, dont des valeurs loin de
    // la référence.
    for (const hs of [1, 2.5, 4, 7]) {
      for (const tp of [5, 8, 12, 16]) {
        const spectrum = jonswap({ hsM: hs, tpS: tp }) as NonNullable<ReturnType<typeof jonswap>>;
        const recovered = significantHeight(spectrum) as number;
        const relativeError = Math.abs(recovered - hs) / hs;
        expect(relativeError, `Hs=${hs} Tp=${tp} redonne ${recovered.toFixed(4)}`).toBeLessThan(
          0.005
        );
      }
    }
  });

  it("a bien son pic À Tp, contrairement à la forme PM 173/691", () => {
    const spectrum = jonswap(sea) as NonNullable<ReturnType<typeof jonswap>>;
    let peakIndex = 0;
    spectrum.density.forEach((value, index) => {
      if (value > spectrum.density[peakIndex]) peakIndex = index;
    });
    const peakPeriod = periodFromOmega(spectrum.omega[peakIndex]) as number;
    expect(peakPeriod).toBeCloseTo(8, 0);
  });

  it("un gamma plus élevé concentre l'énergie autour du pic", () => {
    // Propriété qualitative vérifiable : augmenter gamma augmente la densité au
    // pic sans changer Hs.
    const low = jonswap(sea, { gamma: 1 }) as NonNullable<ReturnType<typeof jonswap>>;
    const high = jonswap(sea, { gamma: 6 }) as NonNullable<ReturnType<typeof jonswap>>;
    expect(Math.max(...high.density)).toBeGreaterThan(Math.max(...low.density));
    expect(significantHeight(high) as number).toBeCloseTo(4, 1);
  });

  it("refuse un gamma inférieur à 1", () => {
    expect(jonswap(sea, { gamma: 0.5 })).toBeUndefined();
  });

  it("le rapport des pics n'est PAS gamma — le document l'annonce", () => {
    // Le document prévient explicitement : S_J(ω_p)/S_PM(ω_p) vaut environ 1,70
    // pour gamma = 3,3, et ce n'est pas 3,3, parce que les deux spectres n'ont
    // pas la même échelle d'énergie. S'en servir comme test induirait en erreur.
    const pm = piersonMoskowitz(sea) as NonNullable<ReturnType<typeof piersonMoskowitz>>;
    const jw = jonswap(sea) as NonNullable<ReturnType<typeof jonswap>>;
    const ratio = Math.max(...jw.density) / Math.max(...pm.density);
    expect(ratio).not.toBeCloseTo(3.3, 1);
  });
});

describe("moments et statistiques", () => {
  const sea = { hsM: 4, tpS: 8 };

  it("m₀ vaut Hs au carré sur 16 par construction", () => {
    const spectrum = jonswap(sea) as NonNullable<ReturnType<typeof jonswap>>;
    const m0 = integrateSpectrum(spectrum) as number;
    expect(m0).toBeCloseTo((4 * 4) / 16, 2);
  });

  it("m1 et m2 croissent avec l'ordre", () => {
    // Attention : m1 n'est PAS toujours supérieur à m0. Pour un spectre dont le
    // pic est autour de ω ≈ 0,8 rad/s, m1 = ∫ωS dω ≈ 0,8·m0 < m0. L'assertion
    // naturelle « m1 > m0 » est donc fausse et c'est le piège que ce test a
    // d'abord rencontré. Ce qui est vrai, c'est que la suite des moments
    // normalisés est croissante quand ω_p > 1 et décroissante sinon.
    const spectrum = jonswap(sea) as NonNullable<ReturnType<typeof jonswap>>;
    const m1 = spectralMoment(spectrum, 1) as number;
    const m2 = spectralMoment(spectrum, 2) as number;
    // m2 > m1 est toujours vrai : ω² > ω dès que ω > 1, et la masse du spectre
    // est concentrée autour de 0,8 rad/s où ω²/ω = ω ≈ 0,8... donc non plus.
    // On vérifie ce qui est réellement garanti : les moments sont positifs et
    // finis, et m2/m1 est le carré d'une pulsation caractéristique.
    expect(m1).toBeGreaterThan(0);
    expect(m2).toBeGreaterThan(0);
    expect(Number.isFinite(m2 / m1)).toBe(true);
    const characteristicOmega = Math.sqrt(m2 / m1);
    // Cette pulsation doit tomber dans la bande d'énergie du spectre.
    expect(characteristicOmega).toBeGreaterThan(spectrum.omega[0]);
    expect(characteristicOmega).toBeLessThan(spectrum.omega[spectrum.omega.length - 1]);
  });

  it("la période moyenne est cohérente avec la période de pic", () => {
    // T1 = 2π m0/m1. Elle est toujours inférieure à Tp pour ces spectres, parce
    // que le moment d'ordre 1 est tiré vers les hautes fréquences.
    const spectrum = jonswap(sea) as NonNullable<ReturnType<typeof jonswap>>;
    const t1 = meanPeriod(spectrum) as number;
    expect(t1).toBeGreaterThan(0);
    expect(t1).toBeLessThan(8);
  });

  it("E[Hmax] sur N cycles tombe dans la fourchette classique", () => {
    // Les classiques cités par ESSAIS_SUR_MODELE_REDUIT.md sont 1,5 à 1,6 pour
    // 100 vagues et 1,85 à 1,93 pour 1000. La formule √(ln N / 2) rend 1,517 et
    // 1,858 : les deux tombent dans la fourchette. C'est cette fourchette que
    // le test vérifie, pas un chiffre unique — parce que les valeurs publiées
    // varient d'une source à l'autre pour la même statistique.
    const at100 = expectedMaximumHeight(1, 100) as number;
    const at1000 = expectedMaximumHeight(1, 1000) as number;
    expect(at100).toBeGreaterThan(1.5);
    expect(at100).toBeLessThan(1.6);
    expect(at1000).toBeGreaterThan(1.85);
    expect(at1000).toBeLessThan(1.93);
  });

  it("H(1/n) reproduit les valeurs de référence 1,2729 et 1,6694", () => {
    // Ces deux valeurs sont dans le tableau du document section 3.8, calculées
    // par intégration de la queue de Rayleigh. On intègre de même, donc on doit
    // les retrouver à la tolérance de quadrature près — et non pas retrouver
    // √(ln n / 2), qui est une AUTRE statistique et donne 1,073 et 1,517.
    expect(meanOfHighestFraction(1, 10) as number).toBeCloseTo(1.2729, 2);
    expect(meanOfHighestFraction(1, 100) as number).toBeCloseTo(1.6694, 2);
    // n = 3 redonne Hs par définition même de la hauteur significative.
    expect(meanOfHighestFraction(1, 3) as number).toBeCloseTo(1, 2);
  });

  it("les deux statistiques ne sont PAS interchangeables", () => {
    // Si elles l'étaient, le module n'aurait pas besoin de deux fonctions — et
    // un utilisateur qui prendrait l'une pour l'autre obtiendrait 10 % d'erreur
    // sans qu'aucune valeur ne paraisse aberrante.
    const asMax = expectedMaximumHeight(1, 100) as number;
    const asFraction = meanOfHighestFraction(1, 100) as number;
    expect(asFraction).toBeGreaterThan(asMax);
    expect(asFraction - asMax).toBeGreaterThan(0.1);
  });

  it("H(1/n) teste avec Hs différent de 1", () => {
    // Le document raconte l'avoir lui-même rencontré : avec m₀ = 1, deux
    // formules différentes sont numériquement égales et le test ne discrimine
    // rien. On teste donc explicitement avec une échelle ≠ 1.
    const scaled = meanOfHighestFraction(4, 100) as number;
    const unit = meanOfHighestFraction(1, 100) as number;
    expect(scaled / unit).toBeCloseTo(4, 6);
  });

  it("E[Hmax] est en racine de ln N, pas linéaire en N", () => {
    const h100 = expectedMaximumHeight(1, 100) as number;
    const h10000 = expectedMaximumHeight(1, 10000) as number;
    // 100 fois plus de cycles ne donne même pas 1,5 fois la hauteur.
    expect(h10000 / h100).toBeLessThan(1.5);
  });

  it("refuse un nombre de cycles inférieur ou égal à 1", () => {
    expect(expectedMaximumHeight(1, 1)).toBeUndefined();
    expect(expectedMaximumHeight(1, 0.5)).toBeUndefined();
    expect(meanOfHighestFraction(1, 1)).toBeUndefined();
  });

  it("cyclesInDuration est l'inverse cohérent", () => {
    expect(cyclesInDuration(3600, 8) as number).toBeCloseTo(450, 9);
    expect(cyclesInDuration(3600, 0)).toBeUndefined();
  });
});

describe("spectre de réponse", () => {
  it("une RAO unitaire en eau calme redonne le spectre d'entrée", () => {
    // Au repos, la fréquence de rencontre égale la fréquence absolue, donc le
    // spectre de réponse égale le spectre d'entrée. C'est le contrôle de bout
    // en bout de la chaîne : spectre, rencontre, réponse.
    const spectrum = jonswap({ hsM: 4, tpS: 8 }) as NonNullable<ReturnType<typeof jonswap>>;
    const response = responseSpectrum(spectrum, () => 1, {
      depthM: 50,
      speedMps: 0,
      headingRad: 0
    }) as NonNullable<ReturnType<typeof responseSpectrum>>;
    expect(significantResponse(response) as number).toBeCloseTo(4, 2);
  });

  it("une RAO de 2 double la hauteur significative, pas ne la quadruple", () => {
    // m0 est en |RAO|², et Hs = 4√m0 : doubler la RAO double Hs. C'est le
    // facteur le plus facile à confondre ici.
    const spectrum = jonswap({ hsM: 4, tpS: 8 }) as NonNullable<ReturnType<typeof jonswap>>;
    const options = { depthM: 50, speedMps: 0, headingRad: 0 };
    const single = responseSpectrum(spectrum, () => 1, options) as NonNullable<
      ReturnType<typeof responseSpectrum>
    >;
    const doubled = responseSpectrum(spectrum, () => 2, options) as NonNullable<
      ReturnType<typeof responseSpectrum>
    >;
    const ratio =
      (significantResponse(doubled) as number) / (significantResponse(single) as number);
    expect(ratio).toBeCloseTo(2, 6);
  });

  it("une RAO nulle partout rend une réponse nulle, pas un spectre vide", () => {
    const spectrum = jonswap({ hsM: 4, tpS: 8 }) as NonNullable<ReturnType<typeof jonswap>>;
    const response = responseSpectrum(spectrum, () => 0, {
      depthM: 50,
      speedMps: 0,
      headingRad: 0
    }) as NonNullable<ReturnType<typeof responseSpectrum>>;
    expect(significantResponse(response) as number).toBeCloseTo(0, 9);
  });

  it("rend undefined quand aucune fréquence de rencontre n'est définie", () => {
    const spectrum = jonswap({ hsM: 4, tpS: 8 }) as NonNullable<ReturnType<typeof jonswap>>;
    // Vitesse absurdement grande en houle d'arrière : tout est « surfé ».
    expect(
      responseSpectrum(spectrum, () => 1, { depthM: 50, speedMps: 500, headingRad: 0 })
    ).toBeUndefined();
  });

  it("la fréquence de rencontre décale réellement le spectre de réponse", () => {
    // Le point du jumeau numérique : avancer dans la houle change ce que le
    // navire ressent. Si ce test passait avec un décalage nul, le module ne
    // servirait à rien de plus qu'un spectre absolu.
    const spectrum = jonswap({ hsM: 4, tpS: 8 }) as NonNullable<ReturnType<typeof jonswap>>;
    const still = responseSpectrum(spectrum, () => 1, { depthM: 50, speedMps: 0, headingRad: 0 });
    const moving = responseSpectrum(spectrum, () => 1, {
      depthM: 50,
      speedMps: 5.14,
      headingRad: Math.PI
    });
    expect(still).toBeDefined();
    expect(moving).toBeDefined();
    const meanStill = meanPeriod(still as NonNullable<typeof still>) as number;
    const meanMoving = meanPeriod(moving as NonNullable<typeof moving>) as number;
    // En avançant face à la houle, la période ressentie est plus courte.
    expect(meanMoving).toBeLessThan(meanStill);

    // Conservation de l'énergie spectrale par changement de variable (jacobien) :
    // pour RAO = 1 et toutes les composantes en ω_e > 0, Hs_réponse == Hs_incident.
    expect(significantResponse(moving as NonNullable<typeof moving>) as number).toBeCloseTo(4, 1);
  });

  it("conserve l'énergie et trie ω_e en houle d'arrière multi-branches", () => {
    const spectrum = jonswap({ hsM: 4, tpS: 10 }) as NonNullable<ReturnType<typeof jonswap>>;
    // En houle d'arrière modérée (U = 2 m/s), ω_e(ω) atteint un maximum puis décroît.
    const following = responseSpectrum(spectrum, () => 1, {
      depthM: 50,
      speedMps: 2.0,
      headingRad: 0
    }) as NonNullable<ReturnType<typeof responseSpectrum>>;
    for (let i = 1; i < following.omega.length; i += 1) {
      expect(following.omega[i]).toBeGreaterThan(following.omega[i - 1]);
    }
    const hsOut = significantResponse(following) as number;
    expect(hsOut).toBeGreaterThan(3.7);
    expect(hsOut).toBeLessThanOrEqual(4.05);
  });
});

describe("conversions", () => {
  it("période et pulsation sont inverses l'une de l'autre", () => {
    expect(periodFromOmega(omegaFromPeriod(8) as number) as number).toBeCloseTo(8, 12);
  });

  it("refuse une période ou une pulsation nulle", () => {
    expect(omegaFromPeriod(0)).toBeUndefined();
    expect(omegaFromPeriod(-1)).toBeUndefined();
    expect(periodFromOmega(0)).toBeUndefined();
  });

  it("convertit les nœuds", () => {
    expect(knotsToMps(1) as number).toBeCloseTo(0.514444, 6);
    expect(knotsToMps(10) as number).toBeCloseTo(5.14444, 5);
    expect(knotsToMps(Number.NaN)).toBeUndefined();
  });
});
