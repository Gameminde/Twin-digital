import re, json
# Candidats techniques/anglais REELLEMENT suspects, cherches explicitement.
CIBLES = [
 "Vessel","Overtopping","Run","Up","table","Table","figure","Figure","Figure n","Note:","note:",
 "Warning","Error","Error:","Warning:","Loading","Loaded","Save","Load","Export","Import",
 "Cancel","Reset","Apply","Clear","Delete","Edit","Add","Remove","Select","Choose","OK","ok",
 "Result","Results","Output","Input","Data","data","File","Report","Status","State","Value",
 "Name","Type","Case","Site","Structure","Wave","Height","Period","Direction","Depth","Sea",
 "Port","Quay","Ship","Missing","Unknown","Required","Invalid","Valid","None","True","False",
 "yes","no","not","the","and","with","from","this","that","click","press","button","label",
 "hint","tooltip","panel","tab","grid","chart","plot","axis","legend","max","min","mean","avg",
 "Total","Sum","Count","Level","Phase","Stage","step","Step","Run","Start","Stop","Exit","Close",
 "Help","About","Settings","Options","Preferences","Tools","View","Window","Menu",
 "Here","Now","Today","Date","Time","User","Mode","Model","Version","Build","Debug","Release",
]

# On relit brut toutes les chaines affichees (hors commentaires, hors tests)
FILES = ["crates/app/src/vues.rs","crates/app/src/theme.rs","crates/app/src/rendu.rs",
         "crates/app/src/main.rs","crates/app/src/apercu.rs","crates/app/src/mer.rs",
         "crates/app/src/scene.rs"]
pat = re.compile(r'"((?:[^"\\]|\\.)*)"')
trouves=[]
for f in FILES:
    src=open(f,encoding="utf-8").read().split("\n")
    intest=False; depth=0
    for i,line in enumerate(src,1):
        s=line.strip()
        if "#[cfg(test)]" in s: intest=True
        if intest and re.match(r'^mod tests', s): depth=1
        if s.startswith("//"): continue
        # on veut les chaines qui ressemblent a du TEXTE AFFICHE
        for m in pat.finditer(line):
            v=m.group(1)
            if len(v)<3: continue
            toks=re.findall(r"[A-Za-z]{2,}", v)
            if not toks: continue
            exact=[t for t in toks if t in CIBLES]
            if exact:
                trouves.append((f,i,",".join(sorted(set(exact))),v))
print(f"Chaines contenant un mot de la liste de cibles : {len(trouves)}")
for f,i,mots,v in trouves:
    print(f'  {f.split("/")[-1]}:{i:<5} [{mots}] {v[:88]!r}')
