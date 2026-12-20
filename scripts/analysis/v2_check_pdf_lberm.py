"""Quick check of EurOtop 2018 PDF (French/European labs + LBerm Eq 5.41) and AVEC VENT.xlsx first rows."""
from __future__ import annotations
import json, zipfile, xml.etree.ElementTree as ET
from pathlib import Path
import pymupdf

ROOT = Path(r"c:\Users\youcefcheriet\D\sbg-ops-dashboard")
pdf_path = ROOT / ".refs" / "eurotop2018.pdf"
doc = pymupdf.open(pdf_path)

keywords = ["CLASH", "CETMEF", "Cerema", "SOGREAH", "Artelia", "LNHE", "EDF", "Chatou", "Delft", "Wallingford", "Ghent", "Aalborg", "LWI", "DHI", "Modimar", "UPV", "Edinburgh", "PARI", "Steendam", "Lberm", "LBerm", "5.41", "5.40", "5.42"]
hits = {k: [] for k in keywords}
for i, page in enumerate(doc, start=1):
    txt = page.get_text("text")
    low = txt.lower()
    for k in keywords:
        if k.lower() in low:
            hits[k].append(i)

pages_dump = {}
for pno in [5, 6, 17, 73, 139, 140, 149, 150, 151, 316, 317]:
    if 1 <= pno <= len(doc):
        pages_dump[pno] = doc[pno - 1].get_text("text")

# Also check AVEC VENT.xlsx sheet1 rows 1..10
vent = Path(r"D:\TENUE DE NAVIRE\RESULTAT BRUT DES HOULE ANNUELE AVEC VENT.xlsx")
ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
vent_head = {}
with zipfile.ZipFile(vent, "r") as zf:
    shared = []
    if "xl/sharedStrings.xml" in zf.namelist():
        r_ss = ET.fromstring(zf.read("xl/sharedStrings.xml"))
        for si in r_ss.findall("s:si", ns):
            shared.append("".join(t.text or "" for t in si.findall(".//s:t", ns)))
    for sname in sorted(n for n in zf.namelist() if n.startswith("xl/worksheets/sheet")):
        rows = []
        with zf.open(sname) as f:
            for ev, el in ET.iterparse(f, events=("end",)):
                if el.tag.endswith("}row"):
                    r_idx = int(el.attrib.get("r", "0"))
                    if r_idx <= 10:
                        vals = []
                        for c in el:
                            ct = c.attrib.get("t", "")
                            ref = c.attrib.get("r", "")
                            v_el = c.find("s:v", ns)
                            v = v_el.text if v_el is not None else None
                            if ct == "s" and v is not None:
                                v = shared[int(v)]
                            vals.append((ref, v))
                        rows.append((r_idx, vals))
                    else:
                        break
                    el.clear()
        vent_head[sname] = rows

out = {"n_pages": len(doc), "hits": hits, "pages_dump": pages_dump, "vent_head": vent_head}
out_p = ROOT / "scripts" / "analysis" / "v2_eurotop_lberm_dump.json"
out_p.write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
print("WROTE", out_p)
