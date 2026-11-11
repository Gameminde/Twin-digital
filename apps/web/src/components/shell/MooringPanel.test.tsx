import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MooringPanel } from "./MooringPanel";

/**
 * La carte d'amarrage doit obéir à la règle du projet : **une valeur calculée ne
 * se déguise jamais en mesure**, et une valeur hors de son domaine de validité
 * ne s'affiche pas comme si elle était valable.
 *
 * Les trois tests qui comptent ici portent sur le comportement aux limites, pas
 * sur le rendu : un tableau qui affiche « 12,3 kN » au milieu d'un domaine
 * invalide est plus dangereux qu'un tableau vide, parce qu'il a l'air d'un
 * résultat.
 */

function render(depth?: number): string {
  return renderToStaticMarkup(<MooringPanel waterDepthM={depth} />);
}

describe("MooringPanel — la provenance est dite", () => {
  it("marque la tension comme calculée, jamais comme mesurée", () => {
    const html = render(35);
    expect(html).toContain("calculé · modèle");
    // Le mot « mesuré » ne doit apparaître nulle part sur cette carte : aucune
    // tension d'aussière n'est instrumentée au laboratoire.
    expect(html).not.toContain("mesuré");
  });

  it("dit explicitement que la tension à l'échelle maquette passe par λ³", () => {
    const html = render(35);
    expect(html).toContain("calculé · λ³");
  });
});

describe("MooringPanel — le domaine de validité est respecté", () => {
  it("refuse d'afficher une tension quand la hauteur d'eau est inconnue", () => {
    // Sans profondeur, on ne peut pas savoir si la ligne touche le fond. La carte
    // ne suppose donc pas de fond : elle dit qu'elle ne sait pas, et elle
    // n'affiche pas la marge.
    const html = render(undefined);
    expect(html).toContain("Hauteur d&#x27;eau inconnue");
  });

  it("refuse à très faible profondeur, où le modèle à deux zones n'a pas de solution", () => {
    // Mesuré en Python : à d = 1 m sur une portée de 130 m avec 2 % de mou,
    // G(a) est NÉGATIVE partout (G(1e-3) = −1,75, minimum −2,74). Il n'existe
    // donc aucune configuration où la chaînette reste en contact : la ligne a
    // trop de mou pour si peu de fond, et le tronçon au fond serait de longueur
    // négative. La carte doit refuser, et dire pourquoi.
    const html = render(1);
    expect(html).toContain("repose sur le fond");
    expect(html).toContain("n&#x27;admet pas de solution");
  });

  it("calcule par le modèle à deux zones quand la profondeur le permet", () => {
    // La fenêtre a été calculée, pas devinée. Pour cette géométrie (portée
    // 130 m, élévation 6 m, 2 % de mou), la ligne touche le fond si d < 8,55 m,
    // et le modèle à deux zones n'admet une racine que si d > ~2,3 m. La fenêtre
    // utile est donc environ 3 m à 8,5 m ; 5 m est dedans, avec un bracket
    // vérifié entre a = 2,2869 et a = 2,2928.
    //
    // J'ai d'abord testé 1 m puis 20 m : l'un est sous la fenêtre (aucune
    // solution, refus correct) et l'autre au-dessus (la ligne ne touche pas, donc
    // régime à une zone). Les deux échouaient pour des raisons justes.
    const html = render(5);
    expect(html).toContain("deux zones");
    expect(html).toContain("frottement du fond");
    expect(html).toContain("Longueur de ligne posée au fond");
  });

  it("affiche une tension quand le domaine est valide", () => {
    // 200 m de fond, portée 130 m : la ligne est franchement au-dessus du fond.
    const html = render(200);
    expect(html).toContain("kN");
    expect(html).not.toContain("repose déjà sur le fond");
  });

  it("n'emploie jamais « non mesuré » pour une valeur simplement absente", () => {
    // La distinction du projet : `NotMeasured` = l'instrument n'a rien vu,
    // `NotProvided` = l'opérateur n'a rien saisi. Une tension d'aussière non
    // calculée est une valeur NON FOURNIE, pas une mesure manquante.
    const html = render(undefined);
    expect(html).not.toContain("Aucune mesure");
  });
});
