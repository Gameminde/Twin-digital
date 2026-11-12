import numpy as np
from itertools import product
rows = [(1,4.729,10.684370660068641),(2,5.359,11.375490538794741),(5,6.178,12.180809844040635),
        (10,6.788,12.721864546202358),(20,7.393,13.21557032844073),(50,8.185,13.805392555520802)]
hs = np.array([r[1] for r in rows]); tp = np.array([r[2] for r in rows])
print("=== ecarts Tp: est-ce croissant regulierement ? (signe d'une formule de L, pas de T) ===")
print("  Hs   :", hs)
print("  Tp   :", np.round(tp,6))
print()
print("=== TEST formule de perIode a partir de cambrure en eau INTERMEDIAIRE / peu profonde ===")
print("  si on impose une cambrure H/L = c constante EN EAU FINIE, L depend de d -> testons d variable")
for c in (0.02,0.025,0.03,0.035,0.04,0.05):
    L = hs/c
    # en eau profonde L0 = gT^2/2pi -> T = sqrt(2pi L/g)
    T = np.sqrt(2*np.pi*L/9.81)
    print(f"  H/L={c}: T = {np.round(T,4)}")
print()
print("=== TEST : interpolation d'un tableau (Tp = f(Hs) linéaire par morceaux ?) ===")
# verifie si Tp est affine en Hs
dTp = np.diff(tp); dHs = np.diff(hs)
print("  pentes dTp/dHs :", np.round(dTp/dHs,6))
print("  -> si croissantes/degressives, ce n'est pas affine")
print()
print("=== TEST : Tp = a*Hs^b avec b libre par moindres carres en log ===")
A = np.vstack([np.log(hs), np.ones_like(hs)]).T
(b, lna), res, *_ = np.linalg.lstsq(A, np.log(tp), rcond=None)
pred = np.exp(lna)*hs**b
print(f"  b={b:.8f}  a={np.exp(lna):.8f}")
print(f"  pred={np.round(pred,6)}")
print(f"  reel={tp}")
print(f"  ecart relatif % = {np.round((pred-tp)/tp*100,6)}")
print()
print("=== TEST : la relation est-elle  Tp = a*Hs^b + c  ? (b=0.5, fit de c) ===")
sq = np.sqrt(hs)
A2 = np.vstack([sq, np.ones_like(sq)]).T
(coef), *_ = np.linalg.lstsq(A2, tp, rcond=None)
pred2 = A2@coef
print(f"  Tp = {coef[0]:.6f}*sqrt(Hs) + {coef[1]:.6f}")
print(f"  ecart max = {np.max(np.abs(pred2-tp)):.3e}")
print()
print("=== TEST :  Tp = a*sqrt(Hs) + b*Hs  ? ===")
A3 = np.vstack([sq, hs]).T
c3, *_ = np.linalg.lstsq(A3, tp, rcond=None)
pred3 = A3@c3
print(f"  Tp = {c3[0]:.6f}*sqrt(Hs) + {c3[1]:.6f}*Hs   ecart max = {np.max(np.abs(pred3-tp)):.3e}")
print()
print("=== TEST : Tp = sqrt( 2*pi*Hs / (g * s0) ) avec s0 = cambrure mais en eau PROFONDE et un offset ===")
# 3 parametres: Tp = sqrt( (a*Hs + b) )
A4 = np.vstack([hs, np.ones_like(hs)]).T
c4, *_ = np.linalg.lstsq(A4, tp**2, rcond=None)
pred4 = np.sqrt(A4@c4)
print(f"  Tp^2 = {c4[0]:.8f}*Hs + {c4[1]:.6f}   => Tp = sqrt({c4[0]:.6f}*Hs + {c4[1]:.6f})")
print(f"  ecart max = {np.max(np.abs(pred4-tp)):.3e}")
print(f"  pred={np.round(pred4,8)}")
print(f"  reel={np.round(tp,8)}")
