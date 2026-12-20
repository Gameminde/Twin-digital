"""Non-destructive inventory of all physical, tank, and experimental datasets for V2 audit.

Covers:
1. CLASH raw (`data/clash/Database_20050101.xls`, 10,532 rows) and clean (`data/clash/clash_clean.csv`, 8,864 rows)
2. `docs/recherche/_refs/` and `.books/08_Ouvrages_de_reference_complementaires/EurOtop_2018.pdf` lab mentions
3. `.temp/` dataset/report census
4. `D:\\TENUE DE NAVIRE\\` OOXML workbook inspection
5. `data/houle/` file census (30 decade NetCDFs + bouismail_2024_01.nc + JSONs)
"""

from __future__ import annotations

import collections
import glob
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

import fitz
import numpy as np
import pandas as pd
import xlrd

ROOT = Path(__file__).resolve().parents[2]
OUT_JSON = ROOT / "scripts" / "analysis" / "v2_inventory_summary.json"


def inspect_clash() -> dict:
    xls_path = ROOT / "data" / "clash" / "Database_20050101.xls"
    csv_path = ROOT / "data" / "clash" / "clash_clean.csv"
    wb = xlrd.open_workbook(str(xls_path))
    sh = wb.sheet_by_name("20050101")

    headers = [str(sh.cell_value(0, c)).strip() for c in range(sh.ncols)]
    units = [str(sh.cell_value(1, c)).strip() for c in range(sh.ncols)]

    raw_rows = []
    for r in range(2, sh.nrows):
        row = {}
        for c in range(sh.ncols):
            t = sh.cell_type(r, c)
            v = sh.cell_value(r, c)
            if t == xlrd.XL_CELL_NUMBER:
                row[headers[c]] = float(v)
            elif t == xlrd.XL_CELL_TEXT:
                row[headers[c]] = str(v)
            else:
                row[headers[c]] = None
        raw_rows.append(row)
    raw_df = pd.DataFrame(raw_rows)

    # Check if Excel sheet 2 ('cross-section') or any cell comments/formulas reveal lab names
    sh2 = wb.sheet_by_name("cross-section")
    sh2_text = [
        str(sh2.cell_value(r, c)).strip()
        for r in range(sh2.nrows)
        for c in range(sh2.ncols)
        if isinstance(sh2.cell_value(r, c), str) and str(sh2.cell_value(r, c)).strip()
    ]

    # Reference text citations in raw (.xls stores full bibliographic strings, NOT numeric IDs!)
    ref_raw_text = raw_df["Reference"].apply(
        lambda v: str(v).strip() if v is not None and not pd.isna(v) and str(v).strip() else None
    )
    prefixes_raw = raw_df["Name"].astype(str).str.split("-").str[0].str.strip()
    non_null_mask = ref_raw_text.notna()
    prefixes_with_ref = set(prefixes_raw[non_null_mask])
    prefix_to_ref = {}
    for pref, ref_str in zip(prefixes_raw[non_null_mask], ref_raw_text[non_null_mask]):
        prefix_to_ref.setdefault(pref, ref_str)

    lab_patterns = {
        "hr_wallingford": ("wallingford", "hydraulic research institute", "hr wallingford"),
        "aalborg": ("aalborg",),
        "lwi_braunschweig": ("lwi", "braunschweig", "leichtwei"),
        "edinburgh": ("edinburgh",),
        "cerc_wes": ("cerc", "wes", "vicksburg"),
        "wl_delft": ("delft", "waterloopkundig"),
        "ghent": ("ghent",),
        "upv_valencia": ("upv",),
        "modimar": ("modimar",),
        "flanders_borgerhout": ("waterbouwkundig", "borgerhout"),
        "sintef": ("sintef", "trondheim"),
        "phri_japan": ("port and harbour research institute", "sakakiyama"),
        "french_sogreah_edf_cetmef_cerema": ("sogreah", "artelia", "lnhe", "edf", "cetmef", "cerema", "chatou", "grenoble", "france", "french"),
        "dhi_pari_upc": ("dhi", "pari", "upc"),
    }
    non_null_refs_list = [s.lower() for s in ref_raw_text[non_null_mask]]
    raw_ref_institution_rows = {
        k: int(sum(any(pat in s for pat in pats) for s in non_null_refs_list))
        for k, pats in lab_patterns.items()
    }

    # Check oblique b in raw and clean
    clean_df = pd.read_csv(csv_path)
    b_raw = pd.to_numeric(raw_df["b"], errors="coerce")
    b_clean = pd.to_numeric(clean_df["b"], errors="coerce")

    cotad_clean = pd.to_numeric(clean_df["cotad"], errors="coerce")
    cotau_clean = pd.to_numeric(clean_df["cotau"], errors="coerce")
    cotaincl_clean = pd.to_numeric(clean_df["cotaincl"], errors="coerce")
    ht_clean = pd.to_numeric(clean_df["ht"], errors="coerce")
    hm0_clean = pd.to_numeric(clean_df["Hm0_toe"], errors="coerce")
    gf_clean = pd.to_numeric(clean_df["gf"], errors="coerce")
    rf_clean = pd.to_numeric(clean_df["RF"], errors="coerce")
    cf_clean = pd.to_numeric(clean_df["CF"], errors="coerce")

    # Reference breakdown in clean
    top_refs = clean_df["Reference"].value_counts().head(20).to_dict()
    oblique_mask = b_clean > 0.0
    oblique_refs = clean_df.loc[oblique_mask, "Reference"].value_counts().to_dict()

    # Check missingness in clean_df
    missing_clean = {col: int(clean_df[col].isna().sum()) for col in clean_df.columns}

    # Check non-null counts in raw_df (keep string columns uncoerced!)
    missing_raw = {}
    for col in headers:
        if col in ("Name", "Reference", "Remark"):
            s = raw_df[col].apply(lambda v: None if v is None or pd.isna(v) or not str(v).strip() else str(v).strip())
        else:
            s = pd.to_numeric(raw_df[col], errors="coerce")
        missing_raw[col] = int(s.isna().sum())

    # Remark categories in raw
    rem_counts = collections.Counter()
    for val in raw_df["Remark"].dropna().astype(str):
        k = re.sub(r"[-+\d.,]+", "#", val.strip())
        if k:
            rem_counts[k] += 1

    return {
        "xls_sheets": wb.sheet_names(),
        "xls_nrows_total": int(sh.nrows),
        "xls_data_rows": int(len(raw_df)),
        "xls_ncols": int(sh.ncols),
        "xls_schema": [{"index": i, "header": h, "unit": u} for i, (h, u) in enumerate(zip(headers, units))],
        "cross_section_text_sample": sh2_text[:30],
        "raw_unique_name_prefixes": int(prefixes_raw.nunique()),
        "raw_reference_non_null_rows": int(non_null_mask.sum()),
        "raw_reference_null_rows": int((~non_null_mask).sum()),
        "raw_reference_unique_strings": int(ref_raw_text.dropna().nunique()),
        "raw_prefixes_with_reference": int(len(prefixes_with_ref)),
        "raw_prefixes_without_reference": int(prefixes_raw.nunique() - len(prefixes_with_ref)),
        "raw_reference_institution_row_counts": raw_ref_institution_rows,
        "raw_prefix_to_reference_sample": dict(sorted(prefix_to_ref.items())),
        "raw_missing_per_col": missing_raw,
        "raw_remark_top20": rem_counts.most_common(20),
        "raw_oblique_stats": {
            "non_null": int(b_raw.notna().sum()),
            "missing": int(b_raw.isna().sum()),
            "eq_0": int((b_raw == 0).sum()),
            "gt_0": int((b_raw > 0).sum()),
            "lt_0": int((b_raw < 0).sum()),
            "min": float(b_raw.min()),
            "max": float(b_raw.max()),
        },
        "clean_rows": int(len(clean_df)),
        "clean_cols": list(clean_df.columns),
        "clean_unique_references": int(clean_df["Reference"].nunique()),
        "clean_missing_per_col": missing_clean,
        "clean_oblique_coverage": {
            "missing_b": int(b_clean.isna().sum()),
            "b_eq_0": int((b_clean == 0).sum()),
            "b_gt_0": int((b_clean > 0).sum()),
            "b_0_15": int(((b_clean > 0) & (b_clean <= 15)).sum()),
            "b_15_30": int(((b_clean > 15) & (b_clean <= 30)).sum()),
            "b_30_45": int(((b_clean > 30) & (b_clean <= 45)).sum()),
            "b_45_60": int(((b_clean > 45) & (b_clean <= 60)).sum()),
            "b_gt_60": int((b_clean > 60).sum()),
            "b_max": float(b_clean.max()),
            "b_gt_0_pct": float(100.0 * (b_clean > 0).mean()),
            "n_refs_with_b_gt_0": int(len(oblique_refs)),
            "refs_with_b_gt_0": {str(k): int(v) for k, v in oblique_refs.items()},
        },
        "clean_structure_families": {
            "vertical_cotad_le_0p05": int((cotad_clean <= 0.05).sum()),
            "vertical_cotad_eq_0": int((cotad_clean == 0.0).sum()),
            "steep_0p05_to_0p5": int(((cotad_clean > 0.05) & (cotad_clean <= 0.5)).sum()),
            "smooth_gf_ge_0p95_slope": int(((gf_clean >= 0.95) & (cotad_clean > 0.5)).sum()),
            "rubble_gf_lt_0p95_slope": int(((gf_clean < 0.95) & (cotad_clean > 0.5)).sum()),
            "gf_na": int(gf_clean.isna().sum()),
            "shallow_ht_hm0_le_1p5": int((ht_clean / hm0_clean <= 1.5).sum()),
            "shallow_ht_hm0_1p5_to_3": int(((ht_clean / hm0_clean > 1.5) & (ht_clean / hm0_clean <= 3.0)).sum()),
            "deep_ht_hm0_gt_3": int((ht_clean / hm0_clean > 3.0).sum()),
            "rf_4_or_cf_4_excluded_by_WF": int(((rf_clean == 4) | (cf_clean == 4)).sum()),
            "wf_gt_0_count": int(((4 - rf_clean) * (4 - cf_clean) > 0).sum()),
            "berm_B_gt_0": int((pd.to_numeric(clean_df["B"], errors="coerce") > 0).sum()),
            "cotaincl_le_0p01": int((cotaincl_clean <= 0.01).sum()),
            "cotaincl_lt_0": int((cotaincl_clean < 0).sum()),
        },
        "top_20_refs_clean": {str(k): int(v) for k, v in top_refs.items()},
    }


def inspect_refs_and_eurotop_labs() -> dict:
    keywords = [
        "sogreah", "artelia", "lnhe", "edf", "chatou", "cetmef", "cerema",
        "delft", "wallingford", "ghent", "gent", "aalborg", "lwi", "leichtweiss",
        "modena", "bologna", "upc", "upv", "franzius", "pari", "dhi", "infram",
        "database_20050101", "clash",
    ]
    refs_dir = ROOT / "docs" / "recherche" / "_refs"
    ref_files = sorted(p.name for p in refs_dir.iterdir() if p.is_file())
    hits_refs = {}
    for p in refs_dir.iterdir():
        if p.suffix.lower() in (".txt", ".html", ".py", ".json"):
            txt = p.read_text(encoding="utf-8", errors="ignore").lower()
            found = [kw for kw in keywords if kw in txt]
            if found:
                hits_refs[p.name] = found

    # Search EurOtop_2018.pdf for CLASH & French/European labs
    euro_pdf = ROOT / ".books" / "08_Ouvrages_de_reference_complementaires" / "EurOtop_2018.pdf"
    euro_hits = collections.defaultdict(list)
    if euro_pdf.exists():
        doc = fitz.open(str(euro_pdf))
        for page_idx in range(len(doc)):
            txt = doc[page_idx].get_text()
            low = txt.lower()
            for kw in ("sogreah", "lnhe", "edf", "cetmef", "cerema", "artelia", "chatou", "delft", "wallingford", "ghent", "aalborg", "leichtweiss", "lwi", "clash"):
                if kw in low:
                    euro_hits[kw].append(page_idx + 1)
        doc.close()

    return {
        "refs_dir_file_count": len(ref_files),
        "refs_dir_files": ref_files,
        "refs_dir_lab_hits": hits_refs,
        "eurotop_2018_lab_pages": {k: v[:20] for k, v in sorted(euro_hits.items())},
    }


def inspect_tenue_de_navire() -> dict:
    base = Path(r"D:\TENUE DE NAVIRE")
    alt = Path(r"D:\tenu de navir")
    out = {
        "D_TENUE_DE_NAVIRE_exists": base.exists(),
        "D_tenu_de_navir_exists": alt.exists(),
        "files": [],
    }
    if not base.exists():
        return out
    for p in sorted(base.iterdir()):
        if p.name.startswith("~$"):
            continue
        info = {"name": p.name, "size_bytes": p.stat().st_size}
        if p.suffix.lower() == ".xlsx":
            with zipfile.ZipFile(p) as z:
                wxml = ET.fromstring(z.read("xl/workbook.xml"))
                sheets = [el.attrib.get("name") for el in wxml.iter() if el.tag.endswith("sheet")]
                ss = []
                if "xl/sharedStrings.xml" in z.namelist():
                    sroot = ET.fromstring(z.read("xl/sharedStrings.xml"))
                    for si in sroot:
                        ss.append("".join(t.text or "" for t in si.iter() if t.tag.endswith("t")))
                sh1 = z.read("xl/worksheets/sheet1.xml")
                dim_m = re.search(rb'<dimension ref="([^"]+)"', sh1)
                row_nums = [int(x) for x in re.findall(rb'<row r="(\d+)"', sh1)]
                info["sheets"] = sheets
                info["shared_strings_count"] = len(ss)
                info["shared_strings"] = ss
                info["sheet1_dimension"] = dim_m.group(1).decode() if dim_m else None
                info["sheet1_row_tags_count"] = len(row_nums)
                info["sheet1_last_row_num"] = row_nums[-1] if row_nums else None
                if "calibration" in p.name.lower():
                    # parse all rows of calibration.xlsx
                    root = ET.fromstring(sh1)
                    cal_rows = []
                    for row_el in root.iter():
                        if not row_el.tag.endswith("}row"):
                            continue
                        vals = []
                        for c in row_el:
                            ctype = c.attrib.get("t")
                            v_el = next((ch for ch in c if ch.tag.endswith("}v")), None)
                            if v_el is None or v_el.text is None:
                                vals.append(None)
                            elif ctype == "s":
                                vals.append(ss[int(v_el.text)])
                            else:
                                vals.append(float(v_el.text))
                        cal_rows.append(vals)
                    info["calibration_rows"] = cal_rows
                else:
                    # parse tail 6 rows xml to see what extra rows in AVEC VENT are
                    tail_str = sh1[-8000:].decode("utf-8", errors="ignore")
                    info["tail_row_nums"] = row_nums[-6:] if len(row_nums) >= 6 else row_nums
                    info["has_formulas_in_tail"] = ("<f>" in tail_str) or ("<f " in tail_str)
        out["files"].append(info)
    return out


def inspect_temp_dir() -> dict:
    temp_dir = ROOT / ".temp"
    files = [p for p in temp_dir.rglob("*") if p.is_file()]
    exts = collections.Counter(p.suffix.lower() for p in files)
    notable = [
        str(p.relative_to(ROOT)).replace("\\", "/")
        for p in sorted(files)
        if p.name in (
            "texte.txt", "PREV_HOULE_LARHAT_LEM.md", "methodo.txt",
            "aps_texte.txt", "note_texte.txt", "djen.txt", "djen_tables.txt",
            "ghazaouet.txt", "ghaz_houle.txt", "Houles_extrêmes_Larhat_xlsx.txt",
            "Resultat_de_l_etude_de_la_propagation_de_la_houle_xlsx.txt",
        )
    ]
    return {
        "total_files": len(files),
        "total_bytes": int(sum(p.stat().st_size for p in files)),
        "ext_counts": dict(exts.most_common(15)),
        "notable_physical_extractions": notable,
    }


def main() -> None:
    report = {
        "clash": inspect_clash(),
        "refs_and_eurotop_labs": inspect_refs_and_eurotop_labs(),
        "tenue_de_navire": inspect_tenue_de_navire(),
        "temp_dir": inspect_temp_dir(),
    }
    OUT_JSON.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Wrote", OUT_JSON.relative_to(ROOT))
    print(json.dumps({
        "clash_raw_rows": report["clash"]["xls_data_rows"],
        "clash_clean_rows": report["clash"]["clean_rows"],
        "clash_b_gt_0": report["clash"]["clean_oblique_coverage"]["b_gt_0"],
        "clash_vertical_le_0p05": report["clash"]["clean_structure_families"]["vertical_cotad_le_0p05"],
        "eurotop_lab_pages": report["refs_and_eurotop_labs"]["eurotop_2018_lab_pages"],
        "refs_lab_hits": report["refs_and_eurotop_labs"]["refs_dir_lab_hits"],
        "tenue_files": [(f["name"], f.get("sheet1_dimension"), f.get("sheet1_row_tags_count")) for f in report["tenue_de_navire"]["files"]],
    }, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
