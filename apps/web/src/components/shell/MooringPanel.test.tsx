import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MooringPanel } from "./MooringPanel";
import { parseOptionalNumberInput } from "../../lib/numberInput";
import type { LiveMooringLineState } from "./mooringLines3d";

/**
 * La carte d'amarrage doit obéir à la règle du projet : **une valeur calculée ne
 * se déguise jamais en mesure**, et une valeur hors de son domaine de validité
 * ne s'affiche pas comme si elle était valable.
 */

function render(depth?: number): string {
  return renderToStaticMarkup(<MooringPanel waterDepthM={depth} />);
}

describe("MooringPanel — la provenance est dite", () => {
  it("marque la tension comme calculée, jamais comme mesurée", () => {
    const html = render(35);
    expect(html).toContain("calculé · modèle");
    expect(html).not.toContain("mesuré");
  });

  it("dit explicitement que la tension à l'échelle maquette passe par λ³", () => {
    const html = render(35);
    expect(html).toContain("calculé · λ³");
  });
});

describe("MooringPanel — le domaine de validité est respecté", () => {
  it("refuse d'afficher une tension quand la hauteur d'eau est inconnue", () => {
    const html = render(undefined);
    expect(html).toContain("Hauteur d&#x27;eau inconnue");
  });

  it("refuse à très faible profondeur, où le modèle à deux zones n'a pas de solution", () => {
    const html = render(1);
    expect(html).toContain("repose sur le fond");
    expect(html).toContain("n&#x27;admet pas de solution");
  });

  it("calcule par le modèle à deux zones quand la profondeur le permet", () => {
    const html = render(5);
    expect(html).toContain("deux zones");
    expect(html).toContain("frottement du fond");
    expect(html).toContain("Longueur de ligne posée au fond");
  });

  it("affiche une tension quand le domaine est valide", () => {
    const html = render(200);
    expect(html).toContain("kN");
    expect(html).not.toContain("repose déjà sur le fond");
  });

  it("n'emploie jamais « non mesuré » pour une valeur simplement absente", () => {
    const html = render(undefined);
    expect(html).not.toContain("Aucune mesure");
  });

  it("affiche les 4 caténaires 3D calculées sans jamais écrire « mesuré »", () => {
    const liveLines: LiveMooringLineState[] = [
      { id: "AV1", label: "AV-1 · Garde avant", spanM: 1.05, riseM: 0.04, tensionKN: 85.2, modelTensionN: 0.09, tensionPct: 7.1, status: "SUSPENDED" },
      { id: "AV2", label: "AV-2 · Traversier AV", spanM: 0.42, riseM: 0.04, tensionKN: 290, modelTensionN: 0.29, tensionPct: 24.2, status: "SEABED" },
      { id: "AR1", label: "AR-1 · Traversier AR", spanM: 0.43, riseM: 0.04, tensionKN: 1020, modelTensionN: 1.02, tensionPct: 85.0, status: "TAUT" },
    ];
    const html = renderToStaticMarkup(
      <MooringPanel waterDepthM={5} liveLines={liveLines} compact />,
    );
    expect(html).toContain("catenary-live-table");
    expect(html).toContain("calculé · géométrie");
    expect(html).toContain("AV-1");
    expect(html).toContain("SUSP.");
    expect(html).toContain("FOND");
    expect(html).toContain("TAUT");
    expect(html).not.toContain("mesuré");
  });

  it("AG-04: parseOptionalNumberInput returns null for blank input instead of 0 while preserving explicit '0'", () => {
    expect(parseOptionalNumberInput("")).toBeNull();
    expect(parseOptionalNumberInput("   ")).toBeNull();
    expect(parseOptionalNumberInput("NaN")).toBeNull();
    expect(parseOptionalNumberInput("0")).toBe(0);
    expect(parseOptionalNumberInput("12.5")).toBe(12.5);
  });
});
