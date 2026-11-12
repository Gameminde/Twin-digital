import numpy as np
print("=== COHERENCE tableau 2 docx vs xlsx extremes ===")
t2 = {
"Ouest":{1:4.73,2:5.36,5:6.18,10:6.79,20:7.39,50:8.19},
"NO":{1:3.01,2:3.58,5:4.26,10:4.74,20:5.2,50:5.79},
"N":{1:3.24,2:3.86,5:4.62,10:5.16,20:5.69,50:6.36},
"NE":{1:3.66,2:4.14,5:4.77,10:5.24,20:5.71,50:6.33},
"Omni":{1:5.0,2:5.6,5:6.39,10:6.98,20:7.58,50:8.36},
}
xls = {
"Ouest":{1:4.729,2:5.359,5:6.178,10:6.788,20:7.393,50:8.185},
"NO":{1:3.005,2:3.58,5:4.257,10:4.737,20:5.199,50:5.787},
"N":{1:3.242,2:3.86,5:4.618,10:5.162,20:5.687,50:6.357},
"NE":{1:3.659,2:4.138,5:4.766,10:5.238,20:5.707,50:6.325},
}
print(f"  {'secteur':8s} {'T':>3s} | {'docx T2':>8s} {'xlsx':>8s} {'delta':>8s}")
mx=0
for k in xls:
    for T in (1,2,5,10,20,50):
        d = xls[k][T]-t2[k][T]; mx=max(mx,abs(d))
        print(f"  {k:8s} {T:>3d} | {t2[k][T]:8.2f} {xls[k][T]:8.3f} {d:+8.4f}")
print(f"\n  ecart max secteurs = {mx:.4f} m  -> {'COHERENT (arrondi 2 dec)' if mx<0.01 else 'DIVERGENCE'}")
print()
print("=== Omni vs max des secteurs ===")
for T in (1,2,5,10,20,50):
    om = t2["Omni"][T]; ou = t2["Ouest"][T]
    print(f"  T={T:>2d}: Omni={om:.2f}  Ouest={ou:.2f}  ratio Omni/Ouest={om/ou:.4f}  Omni>tous secteurs? {om>max(t2[k][T] for k in ('Ouest','NO','N','NE'))}")
print()
print("=== SOMBRE : les frequences du docx ===")
print("  Nord-Est a Est-Nord-Est : 61.51 %")
print("  Ouest                   : 50.44 %")
print("  Nord                    : 11.92 %")
print("  Nord-Ouest              :  8.24 %")
print("  SOMME                   : 61.51+50.44+11.92+8.24 =", 61.51+50.44+11.92+8.24, "%")
print("  Un jeu de frequences DIRECTIONNELLES ne peut pas depasser 100 %.")
