import numpy as np
from itertools import product
bh = {
 "Nord":     [(3.40,8.77),(4.05,9.19),(4.90,9.68),(5.55,10.01),(6.20,10.31),(7.05,10.67),(7.70,10.93)],
 "Nord-Est": [(3.40,8.77),(3.88,9.09),(4.52,9.47),(5.00,9.73),(5.48,9.97),(6.11,10.27),(6.59,10.48)],
 "Nord-Ouest":[(3.01,8.48),(3.53,8.85),(4.21,9.29),(4.73,9.59),(5.25,9.86),(5.94,10.19),(6.46,10.43)],
 "Toutes":   [(4.30,9.34),(4.99,9.72),(5.90,10.17),(6.58,10.48),(7.27,10.76),(8.18,11.11),(8.87,11.36)],
}
print("=== 1) fit log-log par secteur ===")
for k,rows in bh.items():
    h = np.array([r[0] for r in rows]); t = np.array([r[1] for r in rows])
    A = np.vstack([np.log(h), np.ones_like(h)]).T
    (b,lna),*_ = np.linalg.lstsq(A, np.log(t), rcond=None)
    pred = np.exp(lna)*h**b
    print(f"  {k:12s}: Tp = {np.exp(lna):.6f} * Hs^{b:.6f}   residu max={np.max(np.abs(pred-t)):.4f}")
print()
print("=== 2) fit log-log GLOBAL (28 points) ===")
H = np.concatenate([np.array([r[0] for r in v]) for v in bh.values()])
T = np.concatenate([np.array([r[1] for r in v]) for v in bh.values()])
A = np.vstack([np.log(H), np.ones_like(H)]).T
(b,lna),*_ = np.linalg.lstsq(A, np.log(T), rcond=None)
pred = np.exp(lna)*H**b
print(f"  Tp = {np.exp(lna):.6f} * Hs^{b:.6f}   residu max={np.max(np.abs(pred-T)):.4f} s  | residu moyen={np.mean(np.abs(pred-T)):.4f}")
print(f"  -> compare a la formule annoncee 6.3786 * Hs^0.3208")
print()
print("=== 3) le tableau est-il construit a partir de Hs arrondi a 0.01 et Tp derive ? ===")
print("  ecart entre Tp(3,40)=8,77 pour Nord et NE -> meme Hs, meme Tp : coherent")
print("  mais Tp(3,40) sort de la MEME formule que Tp(3,01)=8,48 et Tp(4,30)=9,34 ?")
for (h1,t1),(h2,t2) in [((3.01,8.48),(3.40,8.77)),((3.40,8.77),(3.88,9.09)),((3.40,8.77),(4.30,9.34)),((8.18,11.11),(8.87,11.36))]:
    b_ = np.log(t2/t1)/np.log(h2/h1) if abs(h2-h1)>1e-9 else float('nan')
    print(f"  ({h1},{t1}) -> ({h2},{t2}) : exposant local b = {b_:.4f}")
print()
print("=== 4) test : Tp = a * ln(Hs) + c ? ===")
A2 = np.vstack([np.log(H), np.ones_like(H)]).T   # deja fait
A3 = np.vstack([H, np.ones_like(H)]).T
c3,*_ = np.linalg.lstsq(A3, T, rcond=None)
print(f"  Tp = {c3[0]:.6f}*Hs + {c3[1]:.6f}  residu max = {np.max(np.abs(A3@c3-T)):.4f}")
A4 = np.vstack([np.log(H), np.ones_like(H)]).T
c4,*_ = np.linalg.lstsq(A4, T, rcond=None)
print(f"  Tp = {c4[0]:.6f}*ln(Hs) + {c4[1]:.6f}  residu max = {np.max(np.abs(A4@c4-T)):.4f}")
