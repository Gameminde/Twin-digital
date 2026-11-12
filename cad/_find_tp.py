import numpy as np
rows = [(1,4.729,10.684370660068641),(2,5.359,11.375490538794741),(5,6.178,12.180809844040635),
        (10,6.788,12.721864546202358),(20,7.393,13.21557032844073),(50,8.185,13.805392555520802)]
hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
g = 9.81
print("=== recherches de la forme exacte ===")
# A) Tp = a*sqrt(Hs)
a = tp/np.sqrt(hs)
print(f"A) Tp/sqrt(Hs) = {a}   (cv={np.std(a)/np.mean(a):.2e})")
# B) quel Hs dans L0 = gT^2/(2pi) si on impose s=const
for s in (0.0265,0.0265125,0.0265,0.027,0.0272):
    pred = np.sqrt(2*np.pi*hs/(s*g))
    print(f"B) s={s}: Tp_pred = sqrt(2pi*Hs/(s*g)) -> ecart max = {np.max(np.abs(pred-tp)):.3e}   -> {np.round(pred,4)}")
# C) quel g ?
print()
print("C) g implicite si Tp = sqrt(2*pi*Hs/(s*g)) avec s choisi :")
for s in (0.0265, 0.0265125, 0.027):
    gimp = 2*np.pi*hs/(s*tp**2)
    print(f"   s={s}: g_implique = {np.round(gimp,5)}")
print()
# D) vérif : Tp = C * sqrt(Hs) exactement, calibré sur le point médian
C = tp[2]/np.sqrt(hs[2])
print(f"D) C = Tp/Hs^0.5 (calé sur T=5) = {C:.12f}")
print(f"   Tp_pred = {np.round(C*np.sqrt(hs),6)}")
print(f"   Tp_reel = {tp}")
print(f"   ecart relatif = {np.round((C*np.sqrt(hs)-tp)/tp*100,6)} %")
print()
# E) Hs correspondant a Tp=10s etc
print("E) cambrure Hs/L0 en eau profonde pour chaque ligne (g=9.81):")
L0 = g*tp**2/(2*np.pi)
print(f"   L0 = {np.round(L0,2)}")
print(f"   Hs/L0 = {np.round(hs/L0,6)}")
print(f"   moyenne Hs/L0 = {(hs/L0).mean():.8f}")
print()
# F) si Tp = a*sqrt(Hs) ou a = 1/sqrt(b*g/(2pi)) ?
gv = 2*np.pi/(C**2)
print(f"F) si Tp = sqrt(2*pi*Hs/(s*g)) et g=9.81 : s = {2*np.pi/(C**2*9.81):.8f}")
print(f"   et Tp = sqrt(Hs) * {C:.8f}  => Tp = {C:.6f}*Hs^0.5")
print(f"   => equivalent a Hs/L0 = s = {2*np.pi/(C**2*9.81):.6f}")
