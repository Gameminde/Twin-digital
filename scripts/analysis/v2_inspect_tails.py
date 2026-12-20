"""Inspect remaining dataset tails: EurOtop 2018 CLASH lab mentions, D:\\TENUE DE NAVIRE tail rows, and extremes_results.json."""
from __future__ import annotations

import json
import os
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
import fitz

ROOT = Path(r"c:\Users\youcefcheriet\D\sbg-ops-dashboard")


def inspect_eurotop_pdf() -> dict:
    pdf_path = ROOT / "docs" / "recherche" / "_refs" / "EurOtop_2018.pdf"
    if not pdf_path.exists():
        # Search for any EurOtop pdf under docs
        candidates = list((ROOT / "docs").rglob("*EurOtop*.pdf")) + list((ROOT / "docs").rglob("*eurotop*.pdf"))
        if candidates:
            pdf_path = candidates[0]
        else:
            return {"error": f"PDF not found at {pdf_path}"}
    doc = fitz.open(pdf_path)
    keywords = ["CLASH", "CETMEF", "Cerema", "SOGREAH", "Artelia", "LNHE", "EDF", "Chatou", "Delft", "Wallingford", "Ghent", "Aalborg", "LWI", "DHI", "Modimar", "UPV", "Edinburgh", "PARI", "Steendam", "Van der Meer"]
    hits: dict[str, list[int]] = {k: [] for k in keywords}
    for i, page in enumerate(doc, start=1):
        txt = page.get_text("text")
        low = txt.lower()
        for k in keywords:
            if k.lower() in low:
                hits[k].append(i)
    target_pages = {}
    for pno in [5, 6, 73, 316, 317]:
        if 1 <= pno <= len(doc):
            target_pages[pno] = doc[pno - 1].get_text("text")[:3500]
    return {
        "pdf_path": str(pdf_path),
        "n_pages": len(doc),
        "keyword_pages": hits,
        "target_pages": target_pages,
    }


def read_xlsx_tail(xlsx_path: Path, tail_start: int = 138238) -> dict:
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(xlsx_path, "r") as zf:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.findall("s:si", ns):
                parts = [t.text or "" for t in si.findall(".//s:t", ns)]
                shared.append("".join(parts))
        sheet_names = [n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")]
        rows_out = {}
        headers = []
        total_rows = 0
        for sname in sorted(sheet_names):
            # Stream parse to stay fast on 138k rows
            with zf.open(sname) as f:
                for event, elem in ET.iterparse(f, events=("end",)):
                    if elem.tag.endswith("}row"):
                        r_idx = int(elem.attrib.get("r", "0"))
                        total_rows = max(total_rows, r_idx)
                        if r_idx <= 3 or r_idx >= tail_start:
                            vals = []
                            for c in elem:
                                ctype = c.attrib.get("t", "")
                                ref = c.attrib.get("r", "")
                                v_el = c.find("s:v", ns)
                                val = v_el.text if v_el is not None else None
                                if ctype == "s" and val is not None:
                                    val = shared[int(val)]
                                elif ctype == "inlineStr":
                                    t_el = c.find(".//s:t", ns)
                                    val = t_el.text if t_el is not None else None
                                vals.append((ref, val))
                            if r_idx <= 3:
                                headers.append((r_idx, vals[:10]))
                            else:
                                rows_out[r_idx] = vals
                        elem.clear()
        return {"file": str(xlsx_path), "sheets": sheet_names, "max_row": total_rows, "head": headers, "tail": rows_out}


def inspect_tenue_de_navire() -> dict:
    out = {}
    dir1 = Path(r"D:\TENUE DE NAVIRE")
    dir2 = Path(r"D:\tenu de navir")
    out["dir1_files"] = sorted([f.name for f in dir1.iterdir()]) if dir1.exists() else None
    out["dir2_files"] = sorted([f.name for f in dir2.iterdir()]) if dir2.exists() else None
    vent = dir1 / "RESULTAT BRUT DES HOULE ANNUELE AVEC VENT.xlsx"
    seule = dir1 / "RESULTAT BRUT DES HOULE ANNUELE HOULE SEULE.xlsx"
    if not seule.exists() and dir1.exists():
        for f in dir1.iterdir():
            if "SEULE" in f.name.upper() and f.suffix.lower() == ".xlsx":
                seule = f
    if vent.exists():
        out["avec_vent_tail"] = read_xlsx_tail(vent, 138239)
    if seule.exists():
        out["houle_seule_tail"] = read_xlsx_tail(seule, 138239)
    return out


def inspect_extremes_json() -> dict:
    p = ROOT / "data" / "houle" / "extremes_results.json"
    with p.open("r", encoding="utf-8") as f:
        data = json.load(f)
    summary = {}
    for k, v in data.items():
        if isinstance(v, dict):
            summary[k] = {
                sk: sv for sk, sv in v.items() if sk not in {"tp_scatter", "monthly_counts", "annual_max"}
            }
        else:
            summary[k] = v
    return summary


if __name__ == "__main__":
    res = {
        "eurotop_pdf": inspect_eurotop_pdf(),
        "tenue_de_navire": inspect_tenue_de_navire(),
        "extremes_results": inspect_extremes_json(),
    }
    out_path = ROOT / "scripts" / "analysis" / "v2_tails_summary.json"
    out_path.write_text(json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")
    print("WROTE", out_path)
