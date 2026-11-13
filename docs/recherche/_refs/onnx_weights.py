import sys, hashlib
sys.stdout.reconfigure(encoding="utf-8")
import onnx
from onnx import numpy_helper
m = onnx.load(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\clash_residual.onnx")
inits = {t.name: numpy_helper.to_array(t) for t in m.graph.initializer}
for k in ("mean","scale"):
    print(k, "=", [round(float(v),6) for v in inits[k]])
print("W2 =", [round(float(v),6) for v in inits["W2"].flatten()])
print("b2 =", float(inits["b2"][0]))
import numpy as np
W1 = inits["W1"]; b1 = inits["b1"]
print("W1 shape", W1.shape, "b1 shape", b1.shape)
np.save(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\W1.npy", W1)
np.save(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\b1.npy", b1)
print("sha256 onnx:", hashlib.sha256(open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\clash_residual.onnx","rb").read()).hexdigest())
