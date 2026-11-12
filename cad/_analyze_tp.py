import numpy as np
data = {
 "Ouest":  [(1,4.729,10.684370660068641),(2,5.359,11.375490538794741),(5,6.178,12.180809844040635),(10,6.788,12.721864546202358),(20,7.393,13.21557032844073),(50,8.185,13.805392555520802)],
 "Nord Ouest": [(1,3.005,8.381082832022212),(2,3.58,9.226854130052724),(5,4.257,10.119253545658124),(10,4.737,10.693582196697774),(20,5.199,11.206314331871681),(50,5.787,11.80845219695297)],
 "Nord Est": [(1,3.659,9.336423771707828),(2,4.138,9.969723571787569),(5,4.766,10.726875696323415),(10,5.238,11.24793373216751),(20,5.707,11.729609831938994),(50,6.325,12.315469026548673)],
 "Nord":   [(1,3.242,8.740358630682847),(2,3.86,9.608507718696398),(5,4.618,10.555335802866805),(10,5.162,11.166597747261225),(20,5.687,11.709753095573516),(50,6.357,12.344411951684679)],
 "Est":    [(1,2.635,7.787561092477239),(2,2.946,8.289179229480737),(5,3.344,8.890279971284995),(10,3.639,9.30882769472856),(20,3.93,9.701074168797954),(50,4.308,10.182438057482656)],
}
print("=== TEST 1 : Tp = a * Hs^b  (loi de puissance, comme le depot) ===")
for k, rows in data.items():
    hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
    A = np.vstack([np.log(hs), np.ones_like(hs)]).T
    (b, lna), *_ = np.linalg.lstsq(A, np.log(tp), rcond=None)
    pred = np.exp(lna) * hs**b
    print(f"  {k:11s}: Tp = {np.exp(lna):.6f} * Hs^{b:.6f}   residu max = {np.max(np.abs(pred-tp)):.3e}")
print()
print("=== TEST 2 : Tp = a * sqrt(Hs)  (loi d'onde en eau profonde via cambrure constante) ===")
for k, rows in data.items():
    hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
    print(f"  {k:11s}: Tp/sqrt(Hs) = {np.mean(tp/np.sqrt(hs)):.6f}  ecart-type = {np.std(tp/np.sqrt(hs)):.3e}")
print()
print("=== TEST 3 : relation avec Hs/L (cambrure) en eau profonde: L0 = gT^2/(2pi), s = Hs/L0 ===")
g=9.81
for k, rows in data.items():
    hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
    s = hs/(g*tp**2/(2*np.pi))
    print(f"  {k:11s}: s=Hs/L0 = {np.round(s,6)}")
print()
print("=== TEST 4 : Tp/Hs (facteur constant ?) ===")
for k, rows in data.items():
    hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
    print(f"  {k:11s}: Tp/Hs = {np.round(tp/hs,4)}")
