import numpy as np
print("="*70)
print("TEST 1 : Larhat 'Tp = a*Hs^b' — quel fit reproduit les Tp du xlsx ?")
print("="*70)
rows = [(1,4.729,10.684370660068641),(2,5.359,11.375490538794741),(5,6.178,12.180809844040635),
        (10,6.788,12.721864546202358),(20,7.393,13.21557032844073),(50,8.185,13.805392555520802)]
hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
A = np.vstack([np.log(hs), np.ones_like(hs)]).T
(b,lna),*_ = np.linalg.lstsq(A, np.log(tp), rcond=None)
a = np.exp(lna)
print(f"  Fit log-log sur 6 points Ouest : a={a:.10f}  b={b:.10f}")
print(f"  Formule annoncee par Beni Haoua : Tp = 6.3786*Hs^0.3208")
print()
print("  Test de la formule BENI HAOUA appliquee aux Hs de LARHAT :")
for nm,(A_,B_) in {"BH 6.3786/0.3208":(6.3786,0.3208),f"fit Larhat {a:.4f}/{b:.4f}":(a,b)}.items():
    pred = A_*hs**B_
    print(f"    {nm:24s}: pred={np.round(pred,4)}")
    print(f"    {'':24s}  reel={np.round(tp,4)}  ecart max={np.max(np.abs(pred-tp)):.4f}")
print()
print("="*70)
print("TEST 2 : Beni Haoua — les Tp du tableau sont-ils Tp = 6.3786*Hs^0.3208 ?")
print("="*70)
bh = {
 "Nord":[(3.40,8.77),(4.05,9.19),(4.90,9.68),(5.55,10.01),(6.20,10.31),(7.05,10.67),(7.70,10.93)],
 "Nord-Est":[(3.40,8.77),(3.88,9.09),(4.52,9.47),(5.00,9.73),(5.48,9.97),(6.11,10.27),(6.59,10.48)],
 "Nord-Ouest":[(3.01,8.48),(3.53,8.85),(4.21,9.29),(4.73,9.59),(5.25,9.86),(5.94,10.19),(6.46,10.43)],
 "Toutes dir.":[(4.30,9.34),(4.99,9.72),(5.90,10.17),(6.58,10.48),(7.27,10.76),(8.18,11.11),(8.87,11.36)],
}
for k,rows in bh.items():
    h = np.array([r[0] for r in rows]); t = np.array([r[1] for r in rows])
    pred = 6.3786*h**0.3208
    print(f"  {k:12s}: ecart max = {np.max(np.abs(pred-t)):.4f} s")
    print(f"     pred={np.round(pred,3)}")
    print(f"     tabl={np.round(t,3)}")
print()
print("="*70)
print("TEST 3 : coherence Hs du tableau 13 vs tableau 14 (Beni Haoua)")
print("="*70)
t13 = {"Ouest":[3.93,4.57,5.43,6.07,6.71,7.56,8.21],"Nord":[3.40,4.05,4.90,5.55,6.20,7.05,7.70],
       "NE":[3.40,3.88,4.52,5.00,5.48,6.11,6.59],"NO":[3.01,3.53,4.21,4.73,5.25,5.94,6.46],
       "Toutes":[4.30,4.99,5.90,6.58,7.27,8.18,8.87]}
t14 = {"Nord":[r[0] for r in bh["Nord"]],"NE":[r[0] for r in bh["Nord-Est"]],
       "NO":[r[0] for r in bh["Nord-Ouest"]],"Toutes":[r[0] for r in bh["Toutes dir."]]}
for k in t14:
    a2 = np.array(t13[k]); b2 = np.array(t14[k])
    print(f"  {k:8s}: identiques ? {np.allclose(a2,b2)}   max ecart {np.max(np.abs(a2-b2)):.4f}")
print()
print("  ATTENTION : le tableau 13 donne Ouest Cinquantennale = 7.56 m")
print("              le texte p.15 dit 'houle centennale du secteur N = 7,77 m'")
print("              le tableau 14 donne N centennale = 7.70 m  -> CONTRADICTION")
