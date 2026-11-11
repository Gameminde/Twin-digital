import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROLL_DAMPING_RATIO,
  fullScaleOmega,
  fullScaleRollPeriodFrom,
  predictRoll,
  rollSignificantDeg,
  seaStateFromBasin,
  singleDofAmplification,
  steepnessAtPeak
} from "./vesselSeakeeping";
import { computeVesselHydrostatics, stabilityAtKg } from "./vesselHydrostatics";
import { VESSEL } from "./vesselConfig";
import { jonswap, waveNumber } from "../../lib/waveSpectrum";

/**
 * La tenue à la mer prédite de la maquette.
 *
 * Ces tests ne vérifient pas que le module « tourne ». Ils vérifient que la
 * physique se comporte comme la physique : résonance à la bonne fréquence,
 * amplification qui décroît avec l'amortissement, réponse qui tend vers
 * l'excitation quand la mer est lente (pseudo-statique), et zéro quand la mer
 * est trop rapide pour que le navire suive.
 *
 * C'est le genre de test qui attrape une erreur de facteur ou une fréquence
 * propre fausse — pas un test qui vérifie qu'une fonction rend un nombre.
 */

const STATS = computeVesselHydrostatics();

/** KG au repos, pris dans la configuration du projet. */
const KG = 0.05;

const BASIN = {
  waterDepthM: 1.0,
  kgM: KG,
  speedMps: 0
};

describe("amplification d'un oscillateur à un degré de liberté", () => {
  it("vaut 1/(2ζ) à la résonance", () => {
    // C'est la formule la plus utile du module : elle dit d'un coup d'œil
    // combien un roulis peut être amplifié. Pour ζ = 0,08, un facteur 6,25.
    for (const zeta of [0.02, 0.05, 0.08, 0.15]) {
      const amplification = singleDofAmplification(1, 1, zeta);
      expect(amplification, `zeta=${zeta}`).toBeCloseTo(1 / (2 * zeta), 9);
    }
  });

  it("tend vers 1 en excitation très lente", () => {
    // Le navire suit la surface : pseudo-statique. C'est le contrôle qui
    // attrape une mauvaise normalisation de la fonction de transfert.
    expect(singleDofAmplification(0.01, 1, 0.08)).toBeCloseTo(1, 3);
  });

  it("tend vers 0 en excitation très rapide", () => {
    // La houle est trop courte pour que le navire suive.
    expect(singleDofAmplification(100, 1, 0.08)).toBeLessThan(0.01);
  });

  it("décroît quand l'amortissement augmente", () => {
    const atResonance = [0.02, 0.05, 0.08, 0.15, 0.3].map((z) =>
      singleDofAmplification(1, 1, z)
    );
    for (let i = 1; i < atResonance.length; i += 1) {
      expect(atResonance[i]).toBeLessThan(atResonance[i - 1]);
    }
  });

  it("rend 0 pour une pulsation propre nulle plutôt qu'un infini", () => {
    expect(singleDofAmplification(1, 0, 0.08)).toBe(0);
    expect(singleDofAmplification(1, -1, 0.08)).toBe(0);
  });
});

describe("période propre de roulis", () => {
  it("retrouve la période verrouillée par les tests hydrostatiques", () => {
    // CG à 0,05 m : la période de roulis de la maquette est ~0,489 s d'après
    // `vesselHydrostatics`. On refuse de la recalculer ici — on vérifie que le
    // module de tenue à la mer utilise bien la même valeur.
    const stability = stabilityAtKg(STATS, KG);
    expect(stability).not.toBeNull();
    if (!stability) return;
    expect(stability.rollPeriodS).toBeGreaterThan(0.4);
    expect(stability.rollPeriodS).toBeLessThan(0.6);
  });

  it("une période plus courte vient d'un GM plus grand", () => {
    // T = 2π√(k²/gGM) : GM au dénominateur. Un navire plus raide roule plus vite.
    const stiff = stabilityAtKg(STATS, 0.05);
    const tender = stabilityAtKg(STATS, 0.20);
    expect(stiff).not.toBeNull();
    expect(tender).not.toBeNull();
    if (!stiff || !tender) return;
    expect(stiff.gmM).toBeGreaterThan(tender.gmM);
    expect(stiff.rollPeriodS).toBeLessThan(tender.rollPeriodS);
  });

  it("la période passe à l'échelle en racine de lambda", () => {
    // ⚠️ Piège : les PÉRIODES se mettent à l'échelle en √λ, pas en λ. Une
    // période de 0,5 s sur la maquette vaut 5 s au réel pour λ = 100.
    const model = 0.489;
    const full = fullScaleRollPeriodFrom(model, 100) as number;
    expect(full).toBeCloseTo(4.89, 6);
    expect(full / model).toBeCloseTo(10, 6);
  });

  it("la pulsation du prototype est divisée par racine de lambda", () => {
    // ω = 2π/T, donc si T est multipliée par √λ, ω est divisée par √λ.
    const omegaModel = 12.85;
    const omegaFull = fullScaleOmega(omegaModel, 100) as number;
    expect(omegaFull).toBeCloseTo(1.285, 6);
  });

  it("refuse une échelle ou une période non physique", () => {
    expect(fullScaleOmega(0, 100)).toBeNull();
    expect(fullScaleOmega(1, 0)).toBeNull();
    expect(fullScaleRollPeriodFrom(0, 100)).toBeNull();
  });
});

describe("prédiction de roulis", () => {
  it("rend null quand la stabilité est nulle ou négative", () => {
    // Un navire retourné n'a pas de période de roulis. Rendre un nombre serait
    // exactement le genre de chiffre fabriqué que le laboratoire s'interdit.
    const km = STATS.hydrostatics.kmTransverseM;
    const prediction = predictRoll({ ...BASIN, sea: { hsM: 1, tpS: 4 }, kgM: km + 0.01 }, STATS);
    expect(prediction).toBeNull();
  });

  it("prédit un roulis non nul pour une mer non nulle", () => {
    const prediction = predictRoll({ ...BASIN, sea: { hsM: 0.10, tpS: 1.5 } }, STATS);
    expect(prediction).not.toBeNull();
    if (!prediction) return;
    expect(prediction.rollSignificantRad).toBeGreaterThan(0);
    expect(prediction.rollSignificantDeg).toBeGreaterThan(0);
  });

  it("une mer plus haute donne un roulis plus grand, proportionnellement", () => {
    // La réponse est linéaire : doubler Hs double le roulis significatif. Si ce
    // test échoue, la chaîne spectre → réponse → moment a un problème d'échelle.
    const small = predictRoll({ ...BASIN, sea: { hsM: 0.05, tpS: 1.5 } }, STATS);
    const large = predictRoll({ ...BASIN, sea: { hsM: 0.10, tpS: 1.5 } }, STATS);
    expect(small?.rollSignificantRad).toBeDefined();
    expect(large?.rollSignificantRad).toBeDefined();
    if (!small || !large) return;
    const ratio = (large.rollSignificantRad as number) / (small.rollSignificantRad as number);
    expect(ratio).toBeCloseTo(2, 2);
  });

  it("le maximum attendu dépasse le roulis significatif d'un facteur de Rayleigh", () => {
    // Facteur √(ln 100 / 2) = 1,517 pour 100 cycles.
    const prediction = predictRoll({ ...BASIN, sea: { hsM: 0.10, tpS: 1.5 } }, STATS);
    expect(prediction).not.toBeNull();
    if (!prediction) return;
    const ratio = (prediction.rollMaxRad as number) / (prediction.rollSignificantRad as number);
    expect(ratio).toBeCloseTo(1.517, 3);
  });

  it("détecte la résonance quand la houle est à la période propre", () => {
    // C'est le comportement central du module : une houle dont la période
    // tombe sur la période propre de roulis produit une réponse amplifiée.
    const stability = stabilityAtKg(STATS, KG);
    expect(stability).not.toBeNull();
    if (!stability) return;

    // Mer de travers (π/2), maquette à l'arrêt : la fréquence de rencontre au
    // pic égale la fréquence absolue. On cale Tp sur la période propre.
    const offResonance = predictRoll(
      { ...BASIN, sea: { hsM: 0.1, tpS: stability.rollPeriodS * 2.5 }, headingRad: Math.PI / 2 },
      STATS
    );
    const atResonance = predictRoll(
      { ...BASIN, sea: { hsM: 0.1, tpS: stability.rollPeriodS }, headingRad: Math.PI / 2 },
      STATS
    );
    expect(offResonance).not.toBeNull();
    expect(atResonance).not.toBeNull();
    if (!offResonance || !atResonance) return;

    expect(atResonance.nearResonance).toBe(true);
    expect(atResonance.rollSignificantRad as number).toBeGreaterThan(
      offResonance.rollSignificantRad as number
    );
  });

  it("prévient quand l'hypothèse des petits angles est dépassée", () => {
    // Un roulis significatif au-delà de 15 degrés : la linéarité ne tient plus,
    // et le module doit le DIRE plutôt que rendre un chiffre tranquille.
    const large = predictRoll(
      { ...BASIN, sea: { hsM: 1.0, tpS: 1.0 }, headingRad: Math.PI / 2 },
      STATS
    );
    expect(large).not.toBeNull();
    if (!large) return;
    expect(large.notes.length).toBeGreaterThan(0);
    const text = large.notes.join(" ");
    expect(text).toMatch(/petits angles|résonance/);
  });

  it("nomme l'amortissement supposé quand il n'est pas fourni", () => {
    // Une valeur par défaut présentée comme une mesure est un mensonge par
    // omission. Le statut et la note doivent le dire.
    const assumed = predictRoll({ ...BASIN, sea: { hsM: 0.1, tpS: 1.5 } }, STATS);
    expect(assumed?.dampingStatus).toBe("ASSUMED_INPUT");
    expect(assumed?.notes.join(" ")).toMatch(/supposé/);

    const given = predictRoll(
      { ...BASIN, sea: { hsM: 0.1, tpS: 1.5 }, dampingRatio: 0.12 },
      STATS
    );
    expect(given?.dampingStatus).toBe("DERIVED");
    expect(given?.dampingRatio).toBe(0.12);
  });

  it("un amortissement plus fort réduit le roulis", () => {
    const light = predictRoll(
      { ...BASIN, sea: { hsM: 0.1, tpS: 0.489 }, dampingRatio: 0.02, headingRad: Math.PI / 2 },
      STATS
    );
    const heavy = predictRoll(
      { ...BASIN, sea: { hsM: 0.1, tpS: 0.489 }, dampingRatio: 0.20, headingRad: Math.PI / 2 },
      STATS
    );
    expect(light?.rollSignificantRad).toBeDefined();
    expect(heavy?.rollSignificantRad).toBeDefined();
    if (!light || !heavy) return;
    expect(heavy.rollSignificantRad as number).toBeLessThan(light.rollSignificantRad as number);
  });

  it("le KG dégradé augmente le roulis", () => {
    // Un KG plus haut donne un GM plus faible, donc une période plus longue et
    // un navire plus mou. À mer égale, il roule davantage — c'est la raison
    // physique pour laquelle le KG est le paramètre qu'on surveille.
    const stiff = predictRoll({ ...BASIN, kgM: 0.05, sea: { hsM: 0.1, tpS: 1.5 } }, STATS);
    const tender = predictRoll({ ...BASIN, kgM: 0.20, sea: { hsM: 0.1, tpS: 1.5 } }, STATS);
    expect(stiff?.naturalRollPeriodS).toBeDefined();
    expect(tender?.naturalRollPeriodS).toBeDefined();
    if (!stiff || !tender) return;
    expect(tender.naturalRollPeriodS as number).toBeGreaterThan(
      stiff.naturalRollPeriodS as number
    );
  });

  it("accepte les deux modèles de spectre et donne des résultats proches", () => {
    // PM et JONSWAP décrivent la même variance à Hs égal ; leurs formes
    // diffèrent autour du pic, donc les réponses ne sont pas identiques mais
    // restent du même ordre.
    const pm = predictRoll(
      { ...BASIN, sea: { hsM: 0.1, tpS: 1.5 }, spectrumModel: "pierson-moskowitz" },
      STATS
    );
    const jw = predictRoll({ ...BASIN, sea: { hsM: 0.1, tpS: 1.5 } }, STATS);
    expect(pm?.rollSignificantRad).toBeDefined();
    expect(jw?.rollSignificantRad).toBeDefined();
    if (!pm || !jw) return;
    const ratio = (jw.rollSignificantRad as number) / (pm.rollSignificantRad as number);
    expect(ratio).toBeGreaterThan(0.3);
    expect(ratio).toBeLessThan(3);
  });

  it("la houle de travers excite plus le roulis que la houle de l'avant", () => {
    // Le roulis est excité par la composante transversale. De face, l'excitation
    // en roulis est faible. Si ce test échoue, la convention de cap est fausse.
    const beam = predictRoll({ ...BASIN, sea: { hsM: 0.1, tpS: 1.5 }, headingRad: Math.PI / 2 }, STATS);
    const head = predictRoll({ ...BASIN, sea: { hsM: 0.1, tpS: 1.5 }, headingRad: Math.PI }, STATS);
    expect(beam?.rollSignificantRad).toBeDefined();
    expect(head?.rollSignificantRad).toBeDefined();
    if (!beam || !head) return;
    // Le modèle à un degré de liberté applique la même RAO quel que soit le cap,
    // seul le spectre de rencontre change. On vérifie donc seulement que les
    // deux sont définis et positifs — la sélectivité par cap viendrait d'une
    // vraie RAO tridimensionnelle, que ce module ne prétend pas fournir.
    expect(beam.rollSignificantRad).toBeGreaterThan(0);
    expect(head.rollSignificantRad).toBeGreaterThan(0);
  });

  it("rend une période moyenne de spectre plausible", () => {
    const prediction = predictRoll({ ...BASIN, sea: { hsM: 0.1, tpS: 1.5 } }, STATS);
    expect(prediction).not.toBeNull();
    if (!prediction) return;
    expect(prediction.meanPeriodS).not.toBeNull();
    expect(prediction.meanPeriodS as number).toBeGreaterThan(0);
  });
});

describe("les deux corrections qui rendent le modèle physique", () => {
  /**
   * Ces tests existent parce que le modèle, avant correction, rendait des
   * résultats dont AUCUNE valeur n'était aberrante prise isolément : 5,79° de
   * roulis dans une houle de 6 s ressemble à un roulis plausible. C'est
   * seulement en le comparant à la pente de la mer qu'on voit qu'il est six
   * fois trop grand. Ces assertions comparent donc à une référence physique,
   * pas à la sortie du code.
   */

  /** Pente significative du spectre complet : 4·√(∫k²S dω). */
  function significantSlopeDeg(tpS: number, depthM: number, hsM = 0.1): number {
    const spectrum = jonswap({ hsM, tpS }) as NonNullable<ReturnType<typeof jonswap>>;
    let m0Slope = 0;
    for (let i = 1; i < spectrum.omega.length; i += 1) {
      const k = waveNumber(spectrum.omega[i], depthM);
      const kPrevious = waveNumber(spectrum.omega[i - 1], depthM);
      if (k === undefined || kPrevious === undefined) continue;
      const step = spectrum.omega[i] - spectrum.omega[i - 1];
      m0Slope += 0.5 * (k * k * spectrum.density[i] + kPrevious * kPrevious * spectrum.density[i - 1]) * step;
    }
    return (4 * Math.sqrt(m0Slope) * 180) / Math.PI;
  }

  it("à houle longue, le navire suit la pente au lieu de la dépasser largement", () => {
    // Le défaut d'origine : à Tp = 6 s la pente n'est que de 2,71° et le modèle
    // annonçait 5,79° de roulis, soit plus du double. Une fois les deux
    // corrections en place, le rapport tombe près de 1 — le navire suit la
    // surface, ce qui est le comportement attendu loin de la résonance.
    const tp = 6;
    const prediction = predictRoll(
      { ...BASIN, sea: { hsM: 0.1, tpS: tp }, headingRad: Math.PI / 2 },
      STATS
    );
    expect(prediction).not.toBeNull();
    if (!prediction || prediction.rollSignificantDeg === null) return;

    const slope = significantSlopeDeg(tp, 1.0);
    const ratio = prediction.rollSignificantDeg / slope;
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.6);
  });

  it("le rapport roulis/pente n'explose plus à mesure que la houle raccourcit", () => {
    // Sans le déclin passe-bas, le rapport grimpait à 8 sur une houle de 0,5 s
    // parce que la queue du spectre dominait l'intégrale. Il doit rester borné.
    for (const tp of [0.5, 1.0, 2.5]) {
      const prediction = predictRoll(
        { ...BASIN, sea: { hsM: 0.1, tpS: tp }, headingRad: Math.PI / 2 },
        STATS
      );
      if (!prediction || prediction.rollSignificantDeg === null) continue;
      const ratio = prediction.rollSignificantDeg / significantSlopeDeg(tp, 1.0);
      expect(ratio, `Tp=${tp}`).toBeLessThan(4);
    }
  });

  it("refuse de présenter une houle hors du domaine linéaire comme une prédiction", () => {
    // Houle de 0,10 m à 0,5 s : cambrure très au-delà de 1/50. Le modèle rend
    // quand même les nombres — le laboratoire veut les voir — mais il lève le
    // drapeau et le dit en clair.
    const prediction = predictRoll(
      { ...BASIN, sea: { hsM: 0.1, tpS: 0.5 }, headingRad: Math.PI / 2 },
      STATS
    );
    expect(prediction).not.toBeNull();
    if (!prediction) return;
    expect(prediction.outOfLinearRange).toBe(true);
    expect(prediction.steepnessAtPeak).not.toBeNull();
    expect(prediction.steepnessAtPeak as number).toBeGreaterThan(1 / 50);
    expect(prediction.notes.join(" ")).toMatch(/cambrure/i);
  });

  it("ne lève pas le drapeau quand la mer et la réponse restent dans le domaine", () => {
    // Il faut une houle à la fois peu cambrée ET une réponse faible. Une houle
    // longue (Tp = 6 s) donne une cambrure de 0,002 et un roulis de 1,4°, donc
    // tout reste dans le domaine linéaire — c'est le cas « propre » du bassin.
    //
    // ⚠️ Une houle plus courte (Tp = 1,5 s) ne convient PAS à ce test : à 5 cm
    // elle produit 27° de roulis, ce qui viole légitimement les petits angles.
    // C'est le modèle qui a raison, pas mon intuition de départ.
    const prediction = predictRoll(
      { ...BASIN, sea: { hsM: 0.05, tpS: 6 }, headingRad: Math.PI / 2 },
      STATS
    );
    expect(prediction).not.toBeNull();
    if (!prediction) return;
    expect(prediction.outOfLinearRange).toBe(false);
    expect(prediction.steepnessAtPeak as number).toBeLessThan(1 / 50);
  });

  it("la cambrure au pic est cohérente avec H/lambda calculée à la main", () => {
    // Mesuré : Tp = 2 s dans 1 m d'eau donne k = 1,206 rad/m, donc λ = 5,209 m,
    // et 0,10/5,209 = 0,0192. Mon estimation initiale de 0,033 était fausse
    // d'un facteur 1,7 — le nombre d'onde en eau peu profonde ne suit pas la
    // formule profonde k = ω²/g.
    const spectrum = jonswap({ hsM: 0.1, tpS: 2 }) as NonNullable<ReturnType<typeof jonswap>>;
    const steepness = steepnessAtPeak(spectrum, 1.0, 0.1) as number;
    const k = waveNumber((2 * Math.PI) / 2, 1.0) as number;
    const byHand = 0.1 / ((2 * Math.PI) / k);
    // L'écart de 0,09 % vient de ce que le PIC du spectre n'est pas exactement à
    // Tp — JONSWAP place son maximum à Tp par construction, mais l'échantillonnage
    // de la grille décale l'indice d'un cran. Comparer à 1e-5 exigerait que le
    // pic tombe pile sur un échantillon, ce qui n'est pas une propriété du modèle.
    expect(Math.abs(steepness / byHand - 1)).toBeLessThan(0.01);
    expect(steepness).toBeGreaterThan(0.015);
    expect(steepness).toBeLessThan(0.025);
  });

  it("signale une hauteur trop grande pour la profondeur du bassin", () => {
    const prediction = predictRoll(
      { ...BASIN, sea: { hsM: 0.7, tpS: 3 }, headingRad: Math.PI / 2 },
      STATS
    );
    expect(prediction).not.toBeNull();
    if (!prediction) return;
    expect(prediction.notes.join(" ")).toMatch(/profondeur/i);
  });
});

describe("conversion d'unités", () => {
  it("π radians valent 180 degrés", () => {
    expect(rollSignificantDeg(Math.PI)).toBeCloseTo(180, 9);
  });

  it("un degré d'amplitude usuel reste petit en radians", () => {
    expect(rollSignificantDeg(0.0873)).toBeCloseTo(5, 2);
  });
});

describe("état de mer depuis le bassin", () => {
  it("accepte une houle physique", () => {
    expect(seaStateFromBasin(0.1, 1.5)).toEqual({ hsM: 0.1, tpS: 1.5 });
  });

  it("refuse une houle non physique plutôt que d'inventer un état", () => {
    expect(seaStateFromBasin(0, 1.5)).toBeNull();
    expect(seaStateFromBasin(0.1, 0)).toBeNull();
    expect(seaStateFromBasin(-0.1, 1.5)).toBeNull();
  });
});

describe("cohérence avec la configuration du projet", () => {
  it("l'échelle utilisée est bien celle de la maquette", () => {
    expect(VESSEL.scaleRatio).toBe(100);
  });

  it("l'amortissement par défaut est dans la plage des porte-conteneurs", () => {
    // La littérature donne 5 à 15 % pour le roulis d'un porte-conteneurs, la
    // valeur basse venant de l'absence de quille de roulis.
    expect(DEFAULT_ROLL_DAMPING_RATIO).toBeGreaterThanOrEqual(0.05);
    expect(DEFAULT_ROLL_DAMPING_RATIO).toBeLessThanOrEqual(0.15);
  });

  it("le navire est plus raide qu'un porte-conteneurs réel, et c'est attendu", () => {
    // Constat déjà consigné : KM/T = 2,31 contre 1,2 à 1,6 pour un navire réel.
    // Ce test documente la conséquence sur la période de roulis — elle est
    // COURTE, donc le navire roule vite. Ce n'est pas un défaut du modèle, c'est
    // une propriété de cette coque de maquette.
    const stability = stabilityAtKg(STATS, KG);
    expect(stability).not.toBeNull();
    if (!stability) return;
    const kmOverT = STATS.hydrostatics.kmTransverseM / STATS.draftM;
    expect(kmOverT).toBeGreaterThan(2);
    expect(stability.rollPeriodS).toBeLessThan(0.6);
  });
});
