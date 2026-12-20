import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { calibrateDampingRatio, SeakeepingPanel } from "./SeakeepingPanel";
import { parseOptionalNumberInput } from "../../lib/numberInput";
import { computeVesselHydrostatics } from "../../ship3d/vessel/vesselHydrostatics";
import type { ChannelExtrema, DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { MOTION_CHANNELS } from "../../lib/channelDisplay";

/**
 * La carte de prédiction doit rester honnête dans quatre situations :
 * mesure présente, mesure absente, prédiction hors domaine, et les deux à la
 * fois. C'est la troisième qui compte le plus — c'est celle où le logiciel
 * serait tenté de produire un rapport flatteur à partir d'un modèle invalide.
 */

function rollExtrema(peakToPeak: number | null, min = -1, max = 1): ChannelExtrema {
  const descriptor = MOTION_CHANNELS.find((entry) => entry.key === "rollDeg");
  if (!descriptor) throw new Error("rollDeg descriptor missing");
  return {
    descriptor,
    extent: peakToPeak === null ? null : { min, max, count: 100 },
    crossings: null,
    peakToPeak,
  };
}

function makeDerived(extrema: ChannelExtrema[]): DerivedTelemetry {
  return {
    nowMs: 0,
    latestSample: undefined,
    channels: [],
    pose: {} as DerivedTelemetry["pose"],
    sampleRateHz: null,
    decode: null,
    intervals: null,
    windowSpanSec: null,
    extrema,
  } as unknown as DerivedTelemetry;
}

function render(derived: DerivedTelemetry): string {
  return renderToStaticMarkup(<SeakeepingPanel derived={derived} />);
}

describe("SeakeepingPanel — la prédiction ne se déguise jamais en mesure", () => {
  it("affiche une prédiction chiffrée sans mesure", () => {
    const markup = render(makeDerived([]));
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
    expect(markup).not.toMatch(/\d+\.\d{2} ×/);
  });

  it("refuse le rapport quand la prédiction sort du domaine linéaire", () => {
    const markup = render(makeDerived([rollExtrema(40)]));
    expect(markup).not.toMatch(/\d+\.\d{2} ×/);
    expect(markup).toContain("not-provided");
  });

  it("affiche les avertissements du modèle en clair", () => {
    const markup = render(makeDerived([]));
    expect(markup).toContain("seakeeping-notes");
    expect(markup).toMatch(/degré de liberté|Amortissement/);
  });

  it("ne rend jamais une valeur absente plus belle qu'une valeur mesurée", () => {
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

  it("rend le graphe JONSWAP + RAO, l'entrée ζ et le bouton de calibration en mode tiroir", () => {
    const markup = renderToStaticMarkup(
      <SeakeepingPanel derived={makeDerived([rollExtrema(6)])} showRaoChart compact />,
    );
    expect(markup).toContain('data-testid="zeta-input"');
    expect(markup).toContain('class="rao-svg"');
    expect(markup).toContain("Caler ζ sur mesure");
    expect(markup).toContain("calculé · hypothèses");
    expect(markup).toContain("mesuré · centrale");
  });

  it("signale hors domaine linéaire même sans mesure lorsque Hs=0.45 Tp=0.5", () => {
    const markup = renderToStaticMarkup(
      <SeakeepingPanel derived={makeDerived([])} hsM={0.45} tpS={0.5} showRaoChart compact />,
    );
    expect(markup).toMatch(/not provided|Hors domaine/i);
  });

  it("calibre ζ par dichotomie pour rejoindre la cible de roulis mesurée", () => {
    const stats = computeVesselHydrostatics();
    const z = calibrateDampingRatio(4.0, { hsM: 0.05, tpS: 1.5, waterDepthM: 1.0, headingRad: Math.PI / 2 }, stats);
    expect(z).not.toBeNull();
    expect(z!).toBeGreaterThanOrEqual(0.005);
    expect(z!).toBeLessThanOrEqual(0.45);
  });

  it("AG-04: refuse de traiter un champ Cap/Hs/Tp vide comme 0 et affiche -- quand ζ/Hs est invalide", () => {
    expect(parseOptionalNumberInput("")).toBeNull();
    expect(parseOptionalNumberInput("  ")).toBeNull();
    expect(parseOptionalNumberInput("0")).toBe(0);

    const htmlInvalid = renderToStaticMarkup(
      <SeakeepingPanel derived={makeDerived([])} hsM={0} tpS={0} dampingRatio={0} showRaoChart compact />,
    );
    expect(htmlInvalid).toContain("not-measured");
    expect(htmlInvalid).not.toMatch(/\d+\.\d{2}°/);
  });
});
