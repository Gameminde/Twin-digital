import re, json
FILES = ["crates/app/src/vues.rs","crates/app/src/theme.rs","crates/app/src/rendu.rs",
         "crates/app/src/main.rs","crates/app/src/apercu.rs","crates/app/src/mer.rs",
         "crates/app/src/scene.rs"]
pat = re.compile(r'"((?:[^"\\]|\\.)*)"')
def code_only(path):
    """Rend [(ligne, texte)] du code de PRODUCTION, modules de test exclus."""
    src = open(path, encoding="utf-8").read().split("\n")
    out=[]; intests=False; brace=0
    for i,line in enumerate(src,1):
        s=line.strip()
        if "#[cfg(test)]" in s:
            intests=True; brace=0; continue
        if intests:
            brace += line.count("{") - line.count("}")
            if brace<=0 and "}" in line and re.search(r"^\s*\}", line):
                # on sort quand le module de test se referme
                if brace<=0: intests=False
            continue
        out.append((i,line))
    return out
total=0; trouve=[]
for f in FILES:
    for i,line in code_only(f):
        s=line.strip()
        if s.startswith("//"): continue
        for m in pat.finditer(line):
            v=m.group(1); total+=1
            trouve.append((f,i,v))
print(f"Chaines de PRODUCTION (hors tests) : {total}")
print()
# classification: francais vs anglais vs technique vs code
FR_ACC = set("àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇœæ")
# mots francais frequents
FR = set("de la le les un une des du au aux et ou ou en dans sur pour par avec sans est sont "
 "pas plus moins que qui quoi dont ce cette ces son sa ses leur leurs il elle on nous vous "
 "type structure revanche pente houle ouvrage talus digue mur materiau essai seuil saisi "
 "saisie non renseigne calcul calcule resultat resultats valeur plage biais manque manques "
 "donnee donnees source origine niveau surete cas moyen design charge effort debit "
 "depassement stabilite bloc blocs vagues nombre periode profondeur densite rocher eau "
 "fichier exporte rapport champ bouton note incidence normale suppose renseigner "
 "doit avec sans jamais toujours proche quatre cinquante cent moyenne reel mesure "
 "coque scene cote plan rendu cadre cage cadre".split())
def langue(v):
    toks=re.findall(r"[A-Za-zÀ-ÿ]{2,}", v)
    if not toks: return "symbole"
    has_acc = any(c in FR_ACC for c in v)
    fr=sum(1 for t in toks if t.lower() in FR)
    if has_acc or fr > len(toks)*0.5: return "francais"
    return "SANS-ACCENT"
buckets={}
for f,i,v in trouve:
    k=langue(v).__repr__() if False else langue(v)
    buckets.setdefault(k,[]).append((f,i,v))
for k in buckets: print(f"  {k}: {len(buckets[k])}")
print()
print("=== chaines SANS ACCENT ni mot francais (a examiner) ===")
for f,i,v in buckets.get("SANS-ACCENT",[]):
    print(f'  {f.split("/")[-1]}:{i:<5} {v[:95]!r}')
