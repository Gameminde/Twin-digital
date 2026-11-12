import numpy as np
sites = {
 "Ouest":  [(1,4.729,10.684370660068641),(2,5.359,11.375490538794741),(5,6.178,12.180809844040635),(10,6.788,12.721864546202358),(20,7.393,13.21557032844073),(50,8.185,13.805392555520802)],
 "Nord Ouest": [(1,3.005,8.381082832022212),(2,3.58,9.226854130052724),(5,4.257,10.119253545658124),(10,4.737,10.693582196697774),(20,5.199,11.206314331871681),(50,5.787,11.80845219695297)],
 "Nord Est": [(1,3.659,9.336423771707828),(2,4.138,9.969723571787569),(5,4.766,10.726875696323415),(10,5.238,11.24793373216751),(20,5.707,11.729609831938994),(50,6.325,12.315469026548673)],
 "Nord":   [(1,3.242,8.740358630682847),(2,3.86,9.608507718696398),(5,4.618,10.555335802866805),(10,5.162,11.166597747261225),(20,5.687,11.709753095573516),(50,6.357,12.344411951684679)],
 "Est":    [(1,2.635,7.787561092477239),(2,2.946,8.289179229480737),(5,3.344,8.890279971284995),(10,3.639,9.30882769472856),(20,3.93,9.701074168797954),(50,4.308,10.182438057482656)],
}
print("=== TEST EXPONENTIEL : Tp = A*exp(-B/Hs)  ou 1/Tp vs 1/Hs ===")
for k, rows in sites.items():
    hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
    A = np.vstack([1/hs, np.ones_like(hs)]).T
    c, *_ = np.linalg.lstsq(A, tp, rcond=None)   # Tp = c0/Hs + c1
    pred = A@c
    r1 = np.max(np.abs(pred-tp))
    c2, *_ = np.linalg.lstsq(A, np.log(tp), rcond=None)
    pred2 = np.exp(A@c2); r2 = np.max(np.abs(pred2-tp))
    print(f"  {k:11s}: Tp=a/Hs+b -> res={r1:.3e} | log(Tp)=a/Hs+b -> res={r2:.3e}")
print()
print("=== TEST : Tp via L0 imposee telle que L0 = a + b*Hs ? ===")
for k, rows in sites.items():
    hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
    L0 = 9.81*tp**2/(2*np.pi)
    A = np.vstack([hs, np.ones_like(hs)]).T
    c, *_ = np.linalg.lstsq(A, L0, rcond=None)
    pred = A@c
    print(f"  {k:11s}: L0 = {c[0]:.6f}*Hs + {c[1]:.4f}  | residu max = {np.max(np.abs(pred-L0)):.3e}  | s=Hs/L0 moy={np.mean(hs/L0):.6f}")
print()
print("=== TEST : Tp = sqrt(2*pi*Hs/(g*s)) avec s = cambrure VARIABLE en f(Hs) ? ===")
# regardons si s = a + b/Hs
for k, rows in sites.items():
    hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
    s = hs/(9.81*tp**2/(2*np.pi))
    A = np.vstack([1/hs, np.ones_like(hs)]).T
    c, *_ = np.linalg.lstsq(A, s, rcond=None)
    print(f"  {k:11s}: s = {c[0]:.8f}/Hs + {c[1]:.8f}  | s reel = {np.round(s,6)}")
print()
print("=== TEST GRAND : la formule depend-elle de T elle-meme (recherche d racine) ? ===")
# si Tp satisfait a  L = L0*tanh(2pi*d/L)  avec H/L = c et d inconnu, alors pour un meme d:
# L0 = L/tanh(kd). On teste si L0/L = constante
for k, rows in sites.items():
    hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
    L0 = 9.81*tp**2/(2*np.pi)
    print(f"  {k:11s}: L0 = {np.round(L0,3)}  L0/Hs = {np.round(L0/hs,4)}")
