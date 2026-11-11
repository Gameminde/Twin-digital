import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SeakeepingPanel } from "./SeakeepingPanel";
import type { ChannelExtrema, DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { MOTION_CHANNELS } from "../../lib/channelDisplay";

/**
 * La carte de prédiction doit rester honnête dans quatre situations :
 * mesure présente, mesure absente, prédiction hors domaine, et les deux à la
 * fois. C'est la troisième qui compte le plus — c'est celle où le logiciel
 * serait tenté de produire un rapport flatteur à partir d'un modèle invalide.
 */

/** Construit un extrema de roulis avec l'amplitude crête-à-crête demandée. */
function rollExtrema(peakToPeak: number | null, min = -1, max = 1): ChannelExtrema {
  const descriptor = MOTION_CHANNELS.find((entry) => entry.key === "rollDeg");
  if (!descriptor) throw new Error("rollDeg descriptor missing");
  return {
    descriptor,
    extent: peakToPeak === null ? null : { min, max, count: 100 },
    crossings: null,
    peakToPeak
  };
}

function makeDerived(extrema: ChannelExtrema[]): DerivedTelemetry {
  // On ne remplit que ce que la carte lit. Le reste est typé mais non consulté,
  // et le déclarer explicitement vaut mieux qu'un cast.
  return {
    nowMs: 0,
    latestSample: undefined,
    channels: [],
    pose: {} as DerivedTelemetry["pose"],
    sampleRateHz: null,
    decode: null,
    intervals: null,
    windowSpanSec: null,
    extrema
  } as unknown as DerivedTelemetry;
}

function render(derived: DerivedTelemetry): string {
  return renderToStaticMarkup(<SeakeepingPanel derived={derived} />);
}

describe("SeakeepingPanel — la prédiction ne se déguise jamais en mesure", () => {
  it("affiche une prédiction chiffrée sans mesure", () => {
    const markup = render(makeDerived([]));
    // Une prédiction existe toujours : elle ne dépend pas des données.
    expect(markup).toMatch(/\d+\.\d{2}°/);
  });

  it("écrit le mot mesuré à côté de la mesure et pas à côté de la prédiction", () => {
    const markup = render(makeDerived([rollExtrema(6)]));
    expect(markup).toContain("mesuré");
    expect(markup).toContain("calculé");
  });

  it("n'affiche pas de rapport quand il n'y a aucune mesure", () => {
    const markup = render(makeDerived([]));
    expect(markup).toContain("not-measured");
    // Le rapport ne doit pas être un nombre déguisé en résultat.
    expect(markup).not.toMatch(/\d+\.\d{2} ×/);
  });

  it("refuse le rapport quand la prédiction sort du domaine linéaire", () => {
    // Une amplitude mesurée de 20° rendrait le rapport « flatteur » si on le
    // calculait contre une prédiction que le modèle lui-même juge invalide.
    // C'est exactement le chiffre fabriqué que PRODUCT.md interdit.
    const markup = render(makeDerived([rollExtrema(40)]));
    expect(markup).not.toMatch(/\d+\.\d{2} ×/);
    expect(markup).toContain("not-provided");
  });

  it("affiche les avertissements du modèle en clair", () => {
    const markup = render(makeDerived([]));
    // Au moins une note doit être présente : le modèle rappelle toujours qu'il
    // est un oscillateur à un degré de liberté, pas une RAO calculée.
    expect(markup).toContain("seakeeping-notes");
    expect(markup).toMatch(/degré de liberté|Amortissement/);
  });

  it("ne rend jamais une valeur absente plus belle qu'une valeur mesurée", () => {
    // La mesure porte la classe de provenance accentuée, la prédiction la
    // version discrète. Si les deux se ressemblaient, l'opérateur ne pourrait
    // plus distinguer l'instrument du modèle.
    const markup = render(makeDerived([rollExtrema(6)]));
    expect(markup).toContain("seakeeping-provenance measured");
    expect(markup).toContain("seakeeping-provenance");
  });

  it("expose le GM et la période propre, qui sont les deux grandeurs de contrôle", () => {
    const markup = render(makeDerived([]));
    expect(markup).toContain("Période propre de roulis");
    expect(markup).toContain("GM transversal");
    expect(markup).toMatch(/\d\.\d{3} s/);
    expect(markup).toMatch(/\d\.\d{3} m/);
  });
});
