import sys
sys.stdout.reconfigure(encoding="utf-8")
import onnx
from onnx import numpy_helper
m = onnx.load(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\clash_residual.onnx")
g = m.graph
print("ir_version:", m.ir_version, "| opset:", [(o.domain or "ai.onnx", o.version) for o in m.opset_import])
print("producer:", m.producer_name, m.producer_version)
print("\n=== INPUTS ===")
for i in g.input:
    dims = [d.dim_value if d.HasField('dim_value') else (d.dim_param or '?') for d in i.type.tensor_type.shape.dim]
    print(f"  {i.name}: elem={i.type.tensor_type.elem_type} shape={dims}")
print("=== OUTPUTS ===")
for o in g.output:
    dims = [d.dim_value if d.HasField('dim_value') else (d.dim_param or '?') for d in o.type.tensor_type.shape.dim]
    print(f"  {o.name}: elem={o.type.tensor_type.elem_type} shape={dims}")
print("\n=== NODES ===")
for n in g.node:
    print(f"  {n.op_type} name={n.name!r} inputs={list(n.input)} outputs={list(n.output)}")
print("\n=== INITIALIZERS ===")
for t in g.initializer:
    a = numpy_helper.to_array(t)
    print(f"  {t.name}: shape={list(a.shape)} dtype={a.dtype}")
print("\n=== METADATA ===")
for p in m.metadata_props:
    print(f"  {p.key} = {p.value[:300]}")
