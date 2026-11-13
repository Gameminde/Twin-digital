import re, json
FILES=["crates/app/src/vues.rs","crates/app/src/theme.rs","crates/app/src/rendu.rs","crates/app/src/main.rs"]
pat=re.compile(r'"((?:[^"\\]|\\.)*)"')
snake=re.compile(r'\b[a-z]+_[a-z_]+\b')
camel=re.compile(r'\b[a-z]+[A-Z][a-zA-Z]+\b')
print("=== identifiants snake_case dans des chaines de production ===")
for f in FILES:
    src=open(f,encoding="utf-8").read().split("\n")
    intest=False
    for i,line in enumerate(src,1):
        s=line.strip()
        if "#[cfg(test)]" in s: intest=True
        if intest: continue
        if s.startswith("//"): continue
        for m in pat.finditer(line):
            v=m.group(1)
            for id_ in snake.findall(v):
                print(f'  {f.split("/")[-1]}:{i:<5} {id_!r}   dans {v[:70]!r}')
