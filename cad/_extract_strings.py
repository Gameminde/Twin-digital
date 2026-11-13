import re, os, json
# Extrait TOUTES les chaines litterales des fichiers UI de crates/app,
# avec fichier:ligne, en ignorant les commentaires.
FILES = ["crates/app/src/vues.rs","crates/app/src/theme.rs","crates/app/src/rendu.rs",
         "crates/app/src/main.rs","crates/app/src/apercu.rs","crates/app/src/mer.rs",
         "crates/app/src/scene.rs"]
pat = re.compile(r'"((?:[^"\\]|\\.)*)"')
out = []
for f in FILES:
    if not os.path.exists(f): continue
    lines = open(f, encoding="utf-8").read().split("\n")
    for i, line in enumerate(lines, 1):
        # ignorer ligne de commentaire pure
        s = line.strip()
        if s.startswith("//"): continue
        for m in pat.finditer(line):
            val = m.group(1)
            if len(val) < 2: continue
            col = m.start()+1
            out.append((f, i, col, val, s))
print(f"TOTAL chaines extraites : {len(out)}")
json.dump(out, open("data/_app_strings.json","w",encoding="utf-8"), ensure_ascii=False, indent=1)
# --- heuristique de detection d'anglais ---
MOTS_ANG = set("""the a an is are was were be been being of to in on at for with from by and or not no
yes this that these those it its as if then else when where which who whom what how why
select choose click press enter type fill set get put add remove delete edit save load
open close cancel ok apply reset clear start stop run compute calculate result value values
wave height period direction depth water sea ocean structure port quay berth ship vessel
missing error warning failure success none null unknown required invalid valid input output
case site data file export report label button title text field list table row column
head tail left right top bottom center centre width high low max min mean total sum avg
above below over under before after during through between within without about into onto
run up overtopping stability load force coefficient slope crest wall mound rock concrete
note hint tooltip message panel tab menu item chart plot axis length angle
of the and not""".split())
MOTS_TECH_OK = {"hs","tp","tm","hm0","rc","dn50","sd","cot","alpha","beta","gamma","delta","xi",
  "l","t","d","k","q","n","p","g","c","kr","ks","cad","utm","zh","cm","ign69","iso","onnx",
  "egui","eframe","wgpu","dx12","gl","gpu","cpu","uuid","bref"}
def score_anglais(val):
    toks = re.findall(r"[A-Za-z]+", val.lower())
    if not toks: return 0.0, []
    hits = [t for t in toks if t in MOTS_ANG and t not in MOTS_TECH_OK]
    return len(hits)/len(toks), hits
res=[]
for f,i,col,val,ctx in out:
    s,hits = score_anglais(val)
    if s >= 0.5 and len(hits)>=1:
        res.append(dict(fichier=f,ligne=i,score=round(s,2),mots=hits,chaine=val))
print(f"CANDIDATES ANGLAISES (heuristique) : {len(res)}")
json.dump(res, open("data/_app_english.json","w",encoding="utf-8"), ensure_ascii=False, indent=1)
for r in res[:80]:
    print(f'  {r["fichier"].split("/")[-1]}:{r["ligne"]:<5} [{r["score"]}] {r["chaine"][:70]!r}')
