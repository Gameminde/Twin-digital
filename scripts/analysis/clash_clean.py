"""
Extraction et nettoyage de la base CLASH (Database_20050101.xls).

Ce module produit `data/clash/clash_clean.csv` et un rapport de nettoyage :
combien de lignes lues, combien gardees, combien ecartees et POURQUOI.

Chaque motif d'exclusion est compte separement et trace par nom d'essai, afin
que chaque ligne ecartee soit justifiable devant un relecteur.

Sources :
  - Base CLASH : `data/clash/Database_20050101.xls` (overtopping-manual.com)
  - Documentation des colonnes : EurOtop 2018, annexes de la base CLASH.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd
import xlrd

ROOT = Path(__file__).resolve().parents[2]
XLS_PATH = ROOT / "data" / "clash" / "Database_20050101.xls"
CSV_OUT = ROOT / "data" / "clash" / "clash_clean.csv"
REPORT_OUT = ROOT / "data" / "clash" / "clash_clean_report.json"

# Indices de colonnes (ligne 0 = en-tetes, ligne 1 = unites, donnees des la 2).
COLUMNS = [
    "Name", "Hm0_deep", "Tp_deep", "Tm_deep", "Tmm10_deep", "h_deep",
    "m", "b", "h", "Hm0_toe", "Tp_toe", "Tm_toe", "Tmm10_toe", "ht",
    "Bt", "gf", "cotad", "cotau", "cotaexcl", "cotaincl", "Rc", "B",
    "hb", "tanaB", "Bh", "Ac", "Gc", "RF", "CF", "q", "Pow", "Remark",
    "Reference",
]


def read_raw() -> pd.DataFrame:
    """Lit la feuille principale en respectant les types de cellules."""
    book = xlrd.open_workbook(str(XLS_PATH))
    sheet = book.sheet_by_index(0)
    rows = []
    for r in range(2, sheet.nrows):
        row = {}
        for c in range(sheet.ncols):
            ctype = sheet.cell_type(r, c)
            value = sheet.cell_value(r, c)
            if ctype == xlrd.XL_CELL_NUMBER:
                row[COLUMNS[c]] = float(value)
            elif ctype == xlrd.XL_CELL_TEXT:
                row[COLUMNS[c]] = str(value)
            else:
                row[COLUMNS[c]] = None
        row["_xl_row"] = r
        rows.append(row)
    return pd.DataFrame(rows)


@dataclass
class DropLedger:
    """Comptabilite des lignes ecartees, motif par motif."""

    total_read: int = 0
    kept: int = 0
    reasons: dict[str, int] = field(default_factory=dict)
    examples: dict[str, list[str]] = field(default_factory=dict)
    dropped_flags: list[dict] = field(default_factory=list)

    def drop(self, mask: pd.Series, reason: str, names: pd.Series) -> None:
        n = int(mask.sum())
        if n == 0:
            return
        self.reasons[reason] = self.reasons.get(reason, 0) + n
        sample = names[mask].astype(str).head(6).tolist()
        self.examples.setdefault(reason, []).extend(sample)

    def summary(self) -> dict:
        return {
            "total_read": self.total_read,
            "kept": self.kept,
            "dropped_total": self.total_read - self.kept,
            "reasons": dict(sorted(self.reasons.items(), key=lambda kv: -kv[1])),
            "examples": {k: v[:8] for k, v in self.examples.items()},
        }


def clean() -> tuple[pd.DataFrame, DropLedger]:
    """
    Nettoie la base et renvoie (dataframe propre, registre des exclusions).

    Les regles sont appliquees en cascade : une ligne retiree par la regle 1
    n'est pas recomptee par la regle 2 (chaque ligne n'a qu'un motif).
    """
    df = read_raw()
    ledger = DropLedger(total_read=len(df))

    # --- Coercition de q : la base contient '.', '-', '?' pour les manquants ---
    q_raw = df["q"]
    q_numeric = pd.to_numeric(q_raw, errors="coerce")
    df["q"] = q_numeric

    alive = pd.Series(True, index=df.index)

    # Regle 1 : q absent ou non numerique.
    mask = alive & df["q"].isna()
    ledger.drop(mask, "q absent ou non numerique ('.', '-', '?')", df["Name"])
    alive &= ~mask

    # Regle 2 : q <= 0.
    #
    # q = 0 exact (1069 cas) signifie « aucun depassement mesurable ». Ce sont
    # des censures a gauche : le vrai q est quelque part entre 0 et le seuil de
    # detection. Les garder comme cibles log10(q) est impossible (log de 0 = -inf),
    # et les remplacer par un plancher arbitraire fabriquerait des cibles.
    # On les ecarte, mais on les COMPTE : c'est une information du jeu.
    mask = alive & (df["q"] <= 0)
    ledger.drop(mask, "q <= 0 (censures a gauche, log impossible)", df["Name"])
    alive &= ~mask

    # Regle 3 : exclusions declarees par les auteurs de la base.
    #
    # La colonne Remark contient, pour 509 essais, la consigne explicite
    # « do not use for neural network ». Ce n'est pas un jugement de notre part :
    # c'est la base qui interdit ces essais. Les motifs sont :
    #   - un courant (v = ... m/s) modifie le depassement sans etre une entree ;
    #   - des unites empilees sur l'ouvrage (Shute on top of units) ;
    #   - des essais a l'echelle PROTOTYPE, hors du domaine des formules ;
    #   - des vitesses non representables.
    remark = df["Remark"].fillna("").astype(str)
    mask = alive & remark.str.contains("neural network", case=False, na=False)
    ledger.drop(mask, "Remark: 'do not use for neural network' (auteurs de la base)", df["Name"])
    alive &= ~mask

    # Regle 4 : entrees geometriques et de houle strictement necessaires.
    # On exige Hm0 au pied > 0, Tm-1,0 au pied > 0, Rc >= 0, pente renseignee.
    df["Hm0_toe"] = pd.to_numeric(df["Hm0_toe"], errors="coerce")
    df["Tmm10_toe"] = pd.to_numeric(df["Tmm10_toe"], errors="coerce")
    df["Rc"] = pd.to_numeric(df["Rc"], errors="coerce")
    df["cotad"] = pd.to_numeric(df["cotad"], errors="coerce")
    df["gf"] = pd.to_numeric(df["gf"], errors="coerce")

    mask = alive & (
        df["Hm0_toe"].isna() | (df["Hm0_toe"] <= 0)
        | df["Tmm10_toe"].isna() | (df["Tmm10_toe"] <= 0)
    )
    ledger.drop(mask, "Hm0 ou Tm-1,0 au pied manquant ou <= 0", df["Name"])
    alive &= ~mask

    mask = alive & (df["Rc"].isna() | (df["Rc"] < 0))
    ledger.drop(mask, "Rc manquant ou negatif (submersion, pas depassement)", df["Name"])
    alive &= ~mask

    # ATTENTION : cotad = 0 est une valeur LEGITIME (mur vertical, cot alpha = 0).
    # Dans la base CLASH, `cotad` designe la pente AVAL COTE MER sous la berme
    # (et `cotau` la pente superieure au-dessus de la berme), pas un talus cote terre.
    # Seule l'absence est ecartee. Ecarter cotad <= 0 supprimait 1739 essais
    # valides, dont toute la famille des murs verticaux — c'etait une erreur de
    # la premiere version de ce script.
    #
    # Les pentes NEGATIVES (cotad < 0) correspondent a des géométries non standard
    # (surplombs) qui n'entrent pas dans un talus simple cote mer.
    mask = alive & df["cotad"].isna()
    ledger.drop(mask, "pente cotad absente (et non nulle : 0 = mur vertical)", df["Name"])
    alive &= ~mask

    mask = alive & (df["cotad"] < 0)
    ledger.drop(mask, "pente cotad negative (profil non coté mer)", df["Name"])
    alive &= ~mask

    # Regle 5 : coherence du cote mer. Rc ne peut pas depasser la hauteur d'eau
    # disponible au pied de facon absurde quand ht est renseigne : on ne
    # controle ici que les valeurs negatives de Rc deja traitees, et on exige
    # Hm0 au pied fini.
    mask = alive & ~np.isfinite(df["Hm0_toe"].to_numpy())
    ledger.drop(mask, "Hm0 au pied non fini", df["Name"])
    alive &= ~mask

    df_clean = df[alive].copy()
    ledger.kept = len(df_clean)

    # Colonnes utiles au pipeline, renommees explicitement.
    keep_cols = [
        "Name", "Reference", "Remark",
        "Hm0_deep", "Tp_deep", "Tm_deep", "Tmm10_deep", "h_deep",
        "m", "b", "h",
        "Hm0_toe", "Tp_toe", "Tm_toe", "Tmm10_toe",
        "ht", "Bt", "gf", "cotad", "cotau", "cotaincl",
        "Rc", "B", "hb", "tanaB", "Ac", "Gc",
        "RF", "CF", "q",
    ]
    out = df_clean[keep_cols].copy()
    for c in keep_cols:
        if c not in ("Name", "Reference", "Remark"):
            out[c] = pd.to_numeric(out[c], errors="coerce")

    # Reference : quand elle manque, on la deduit du prefixe du nom (001-001 -> 001).
    ref = out["Reference"].fillna("").astype(str).str.strip()
    prefix = out["Name"].astype(str).str.split("-").str[0]
    out["Reference"] = np.where(ref == "", prefix, ref)
    # Garde une seule reference par essai (certaines cellules sont numeriques).
    out["Reference"] = (
        pd.to_numeric(out["Reference"], errors="coerce")
        .map(lambda v: "" if pd.isna(v) else str(int(v)))
        .where(lambda s: s != "", prefix)
    )

    return out, ledger


def main() -> None:
    df, ledger = clean()
    CSV_OUT.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(CSV_OUT, index=False)

    report = ledger.summary()
    report["references"] = int(df["Reference"].nunique())
    report["q_stats"] = {
        "min": float(df["q"].min()),
        "p50": float(df["q"].median()),
        "max": float(df["q"].max()),
        "mean": float(df["q"].mean()),
    }
    report["output_csv"] = str(CSV_OUT.relative_to(ROOT))
    REPORT_OUT.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
