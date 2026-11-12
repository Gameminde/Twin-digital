import openpyxl, os, re, json
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
ws = openpyxl.load_workbook(os.path.join(base,"Resultat de l'etude de la propagation de la houle.xlsx"), data_only=True)["Feuil1"]
mapping = {"Nord":"N360","Nord Ouest":"N315","Ouest":"N280","Nord Est":"N30","Est":"N50"}
ext = {
 "Ouest":{1:(4.729,10.684370660068641),2:(5.359,11.375490538794741),5:(6.178,12.180809844040635),10:(6.788,12.721864546202358),20:(7.393,13.21557032844073),50:(8.185,13.805392555520802)},
 "Nord Ouest":{1:(3.005,8.381082832022212),2:(3.58,9.226854130052724),5:(4.257,10.119253545658124),10:(4.737,10.693582196697774),20:(5.199,11.206314331871681),50:(5.787,11.80845219695297)},
 "Nord Est":{1:(3.659,9.336423771707828),2:(4.138,9.969723571787569),5:(4.766,10.726875696323415),10:(5.238,11.24793373216751),20:(5.707,11.729609831938994),50:(6.325,12.315469026548673)},
 "Nord":{1:(3.242,8.740358630682847),2:(3.86,9.608507718696398),5:(4.618,10.555335802866805),10:(5.162,11.166597747261225),20:(5.687,11.709753095573516),50:(6.357,12.344411951684679)},
 "Est":{1:(2.635,7.787561092477239),2:(2.946,8.289179229480737),5:(3.344,8.890279971284995),10:(3.639,9.30882769472856),20:(3.93,9.701074168797954),50:(4.308,10.182438057482656)},
}
head={}
for i in range(1, ws.max_row+1):
    v = ws.cell(row=i, column=1).value
    if not isinstance(v,str): continue
    m = re.match(r"^N(\d+)°\s*Tp\s*=\s*([\d,\.]+)\s*s\s*Hs\s*=\s*([\d,\.]+)\s*m", v.strip())
    if m: head[i] = (int(m.group(1)), float(m.group(2).replace(",",".")), float(m.group(3).replace(",",".")))
print("=== entetes trouves (ligne -> (azimut, Tp, Hs)) ===")
for i,(az,tp,hs) in head.items(): print(f"  L{i}: N{az}  Tp={tp}  Hs={hs}")
print()
# association : chaque bloc = en-tete puis 5 secteurs x radiales
# on retrouve le T de chaque bloc par la liste des T connus
T_OF_BLOCK = {}
for i in head:
    T_OF_BLOCK[i] = None
# les T apparaissent en ordre decroissant : 50,20,10,5,2,1 pour les 6 premiers blocs
Ts = [50,20,10,5,2,1]
blocks = sorted(head.keys())
print("=== RACCORD ===")
print(f"  {'bloc':>5s} {'T':>3s} {'az':>5s} | {'Hs_ext':>8s} {'Hs_prop':>8s} {'dHs':>7s} | {'Tp_ext':>8s} {'Tp_prop':>8s} {'dTp':>7s}")
nom_of = {360:"Nord",315:"Nord Ouest",280:"Ouest",30:"Nord Est",50:"Est"}
dH=[];dT=[];k=0
for bi, bline in enumerate(blocks):
    az,tp,hs = head[bline]
    T = Ts[bi//5] if bi//5 < len(Ts) else None
    if T is None or az not in nom_of: continue
    nom = nom_of[az]
    if T not in ext[nom]: 
        print(f"  {bline:>5d} {T:>3d} N{az:>4d} | (pas de T={T} dans le 1er xlsx pour {nom})")
        continue
    a = ext[nom][T]
    dH.append(abs(hs-a[0])); dT.append(abs(tp-a[1]))
    print(f"  {bline:>5d} {T:>3d} N{az:>4d} | {a[0]:8.3f} {hs:8.2f} {hs-a[0]:+7.3f} | {a[1]:8.3f} {tp:8.2f} {tp-a[1]:+7.3f}")
print(f"\n  ecart max Hs={max(dH):.4f} m, max Tp={max(dT):.4f} s -> {'MEME SOURCE (arrondi 2 dec.)' if max(dH)<0.01 and max(dT)<0.01 else 'DIVERGENCE'}")
