import json, sys
sys.stdout.reconfigure(encoding="utf-8")
p = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\clash_model_v2.json"
j = json.load(open(p, encoding="utf-8"))
def show(k, d=None, depth=0):
    v = d if d is not None else j
    if isinstance(v, dict):
        for kk, vv in v.items():
            if isinstance(vv, (dict, list)):
                print("  "*depth + f"{kk}: <{type(vv).__name__} len={len(vv)}>")
                if depth < 2: show(kk, vv, depth+1)
            else:
                print("  "*depth + f"{kk}: {vv}")
    elif isinstance(v, list):
        print("  "*depth + f"[list of {len(v)}] sample: {v[:3]}")
show(None)
