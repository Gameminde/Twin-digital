import json, sys
sys.stdout.reconfigure(encoding="utf-8")
j = json.load(open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\clash_model_v2.json", encoding="utf-8"))
print("FORMULE seule, validation :")
print("  R2_log10 = %+.4f  <-- NEGATIF" % j["formule_seule_validation"]["r2_log10"])
print("  within_factor_2 = %.2f%%" % (j["formule_seule_validation"]["within_factor_2"]*100))
print()
print("Poids couche 1 (14 lignes x 20 neurones), norme moyenne par neurone :")
import math
w = j["poids"]["coefs"][0]
for n in range(len(w)):
    norm = math.sqrt(sum(x*x for x in w[n]))
    print("  neurone %2d : ||w|| = %.2f" % (n, norm))
print()
print("Scaler mean / scale (14 features) :")
print("  mean :", [round(x,4) for x in j["poids"]["scaler_mean"]])
print("  scale:", [round(x,4) for x in j["poids"]["scaler_scale"]])
