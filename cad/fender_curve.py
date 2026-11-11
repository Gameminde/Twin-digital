"""Courbes effort-déflexion et énergie des défenses — les données de la couche physique.

Référence : ``docs/research/MATERIEL_AMARRAGE.md`` §3.2 et §3.3.

Ce module calcule, pour une défense **cylindrique** et une défense **conique**,
la réaction ``R(δ)`` et l'énergie absorbée ``E(δ)`` sur la plage de déflexion
5 % à 60 %, puis écrit un CSV. C'est la donnée dont le solveur de contact a
besoin : le document est explicite là-dessus (§3.2, consigne 1) — il faut
**stocker la courbe, pas deux points**.

LES DEUX LOIS DE FORME (§3.2)
-----------------------------
(a) **Linéaire** — défenses massives à faible déformation, défense cylindrique :

        R(δ) = R_ref · (δ / δ_ref)
        E(δ) = ½ · R(δ) · δ

    γ : l'intégrale d'une droite est la moitié du rectangle, donc η proche de 1.

(b) **Concave / raidissante** (``R ∝ δ^n``, ``n > 1``) — corps creux, et c'est la
    loi qu'on applique ici à la défense **conique** (même famille que les
    cellulaires : quasi-droite puis raidissement final) :

        R(δ) = R_ref · (δ / δ_ref)^n
        E(δ) = R_ref · δ_ref / (n + 1) · (δ / δ_ref)^(n + 1)

    À ``δ = δ_ref`` la seconde expression redonne bien ``R_ref · δ_ref / (n+1)``,
    ce qui est cohérent avec l'intégrale de la première : les deux formes de
    l'énoncé sont la même chose sous deux écritures.

VÉRIFICATION NUMÉRIQUE INTÉGRÉE
-------------------------------
La relation fondamentale ``E(δ) = ∫₀^δ R(x) dx`` est une **identité**, pas une
convention de catalogue. Le script la vérifie donc par intégration trapézoïdale
de la courbe analytique de ``R`` et compare à la formule fermée de ``E``. Si
l'écart dépasse la tolérance, c'est que les deux formes ne décrivent pas la même
courbe — exactement le piège que le document signale.

STATUT DES VALEURS
------------------
Aucune valeur ``R_ref`` / ``E_ref`` n'est normative : les vraies courbes sont
**propriétaires** (fiches fabricant Trelleborg / Yokohama / Shibata, §8 point 4).
Les valeurs par défaut ci-dessous sont ``[ILLUSTRATIF]`` : elles servent à faire
tourner le code, jamais à dimensionner. Le champ ``provenance`` est écrit dans
le CSV pour que personne ne s'y trompe.

Usage :
    python fender_curve.py
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"


# ---------------------------------------------------------------------------
# Définition d'une défense et de sa loi de forme
# ---------------------------------------------------------------------------


@dataclass
class Fender:
    """Une défense et sa loi ``R(δ)``.

    ``deflexion_reference`` est un **champ obligatoire** (§3.2) : les catalogues ne
    publient pas tous ``R`` et ``E`` à la même déflexion, et comparer deux
    défenses données à des déflexions différentes est une faute de conception.
    """

    id_defense: str
    type: str
    longueur: float          # m
    hauteur: float           # m (diamètre pour une cylindrique, base pour un cône)
    r_reference: float       # kN, réaction à la déflexion de référence
    deflexion_reference: float  # fraction (0,60 = 60 %)
    n_forme: float           # exposant de forme (loi b), ignoré si linéaire
    eta: float               # facteur d'efficacité [O]
    loi: str                 # "lineaire" ou "puissance"
    pression_admissible_coque: float = 0.0  # kPa [ILLUSTRATIF]
    provenance: str = "ILLUSTRATIF - non normatif"

    # --- réaction R(δ), δ en fraction (0..1)
    def reaction(self, delta: float) -> float:
        """Réaction en kN à la déflexion relative ``delta``."""
        if delta <= 0.0:
            return 0.0
        ratio = delta / self.deflexion_reference
        if self.loi == "lineaire":
            return self.r_reference * ratio
        return self.r_reference * (ratio ** self.n_forme)

    # --- énergie E(δ) en kN·m (= kJ), formule fermée
    def energie(self, delta: float) -> float:
        """Énergie absorbée en kN·m à la déflexion relative ``delta``."""
        if delta <= 0.0:
            return 0.0
        ratio = delta / self.deflexion_reference
        if self.loi == "lineaire":
            return 0.5 * self.reaction(delta) * delta
        return (
            self.r_reference
            * self.deflexion_reference
            / (self.n_forme + 1.0)
            * (ratio ** (self.n_forme + 1.0))
        )

    # --- énergie par intégration numérique de R (contrôle de cohérence)
    def energie_integrale(self, delta: float, n_pas: int = 20000) -> float:
        """``∫₀^δ R(x) dx`` par trapèzes — doit coller à ``energie()``."""
        if delta <= 0.0:
            return 0.0
        h = delta / n_pas
        total = 0.5 * (self.reaction(0.0) + self.reaction(delta))
        for i in range(1, n_pas):
            total += self.reaction(i * h)
        return total * h

    # --- déflection absolue (m) pour une fraction
    def deflexion_absolue(self, delta: float) -> float:
        return delta * self.hauteur


# ---------------------------------------------------------------------------
# Les deux défenses du projet — valeurs [ILLUSTRATIF], voir docstring du module
# ---------------------------------------------------------------------------

# Défense cylindrique : loi linéaire (forme (a) du §3.2), η élevé.
FENDER_CYLINDRIQUE = Fender(
    id_defense="DEF_QUE_C_Q2_01_024_R01",
    type="cylindrical",
    longueur=0.60,
    hauteur=0.24,
    r_reference=180.0,       # kN à 60 %  [ILLUSTRATIF]
    deflexion_reference=0.60,
    n_forme=1.0,
    eta=0.90,                # [O] quasi-linéaire, peu d'hystérésis
    loi="lineaire",
    pression_admissible_coque=350.0,
)

# Défense conique : loi de puissance (forme (b)/(c)), raidissement final.
FENDER_CONE = Fender(
    id_defense="DEF_QUE_C_Q2_02_034_R01",
    type="cone",
    longueur=0.34,
    hauteur=0.30,
    r_reference=260.0,       # kN à 60 %  [ILLUSTRATIF]
    deflexion_reference=0.60,
    n_forme=1.45,            # [O] plage 1,3 à 1,8
    eta=0.82,                # [O] famille cellulaire, 0,7–0,85
    loi="puissance",
    pression_admissible_coque=400.0,
)

DEFENSES: tuple[Fender, ...] = (FENDER_CYLINDRIQUE, FENDER_CONE)

# plage de déflexion demandée
DELTA_MIN = 0.05
DELTA_MAX = 0.60
DELTA_PAS = 0.05


def pas_de_deflexion(
    dmin: float = DELTA_MIN, dmax: float = DELTA_MAX, pas: float = DELTA_PAS
) -> list[float]:
    """Échantillonne la plage 5 %..60 % inclus, en évitant le bruit flottant."""
    n = int(round((dmax - dmin) / pas))
    return [round(dmin + i * pas, 6) for i in range(n + 1)]


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    deltas = pas_de_deflexion()

    print("=" * 92)
    print("COURBES EFFORT-DÉFLEXION DES DÉFENSES")
    print("R(δ) = réaction (kN)   E(δ) = énergie absorbée (kN·m)   δ = déflexion relative")
    print("Valeurs R_ref et E_ref : [ILLUSTRATIF] — non normatives, voir fiches fabricant.")
    print("=" * 92)

    for f in DEFENSES:
        print()
        print(f"— {f.id_defense}   type={f.type}")
        print(
            f"  loi={f.loi}"
            + (f", n={f.n_forme}" if f.loi == "puissance" else "")
            + f", δ_ref={f.deflexion_reference:.0%}, R_ref={f.r_reference:.1f} kN, "
            f"η={f.eta:.2f}"
        )
        print(
            f"  {'δ':>6} {'δ abs (m)':>10} {'R (kN)':>10} {'E (kN·m)':>11} "
            f"{'E_intégrée':>11} {'écart':>8}"
        )
        print("  " + "-" * 66)
        for d in deltas:
            r = f.reaction(d)
            e = f.energie(d)
            e_int = f.energie_integrale(d, n_pas=4000)
            ecart = abs(e - e_int)
            print(
                f"  {d:>6.0%} {f.deflexion_absolue(d):>10.4f} {r:>10.2f} "
                f"{e:>11.3f} {e_int:>11.3f} {ecart:>8.5f}"
            )
        # contrôle de l'identité E = ∫R
        e_a = f.energie(f.deflexion_reference)
        e_b = f.energie_integrale(f.deflexion_reference, n_pas=20000)
        rel = abs(e_a - e_b) / e_b if e_b else 0.0
        statut = "OK" if rel < 5e-3 else "ÉCART"
        print(
            f"  contrôle ∫R = E à δ_ref : formule={e_a:.4f}  intégrale={e_b:.4f}  "
            f"écart relatif={rel:.2%}  -> {statut}"
        )

    # --- écriture du CSV
    csv_path = OUT / "fender_curves.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(
            [
                "id_defense",
                "type",
                "loi",
                "deflexion_relative",
                "deflexion_absolue_m",
                "reaction_kN",
                "energie_kNm",
                "deflexion_reference",
                "r_reference_kN",
                "n_forme",
                "eta",
                "provenance",
            ]
        )
        for f in DEFENSES:
            for d in deltas:
                w.writerow(
                    [
                        f.id_defense,
                        f.type,
                        f.loi,
                        f"{d:.4f}",
                        f"{f.deflexion_absolue(d):.5f}",
                        f"{f.reaction(d):.4f}",
                        f"{f.energie(d):.5f}",
                        f"{f.deflexion_reference:.4f}",
                        f"{f.r_reference:.4f}",
                        f"{f.n_forme:.3f}",
                        f"{f.eta:.3f}",
                        f.provenance,
                    ]
                )

    print()
    print(f"CSV écrit : {csv_path}  ({csv_path.stat().st_size / 1024:.1f} kio, "
          f"{len(DEFENSES) * len(deltas)} lignes de données)")

    # --- récapitulatif des pics
    print()
    print("PICS À δ = 60 % (déflexion de référence) :")
    for f in DEFENSES:
        d = 0.60
        print(
            f"  {f.type:<12} R = {f.reaction(d):7.1f} kN   "
            f"E = {f.energie(d):8.2f} kN·m   "
            f"(E utile côté navire = E/η ? non : E_req = E_cin/η)"
        )

    # --- vérification de la chaîne de sécurité du §3.1, pour rendre le lien explicite
    print()
    print("RAPPEL DE LA CHAÎNE DE SÉCURITÉ (§3.1) :")
    print("  LDBF (conception) < F_brake (treuil) < MBL (amarre) ≈ résistance_bitte")
    print("  La ligne doit filer ou casser AVANT que le matériel ne casse.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
