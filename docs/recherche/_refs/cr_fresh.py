import json, subprocess, sys, time
sys.stdout.reconfigure(encoding="utf-8")
crates = ["egui","eframe","wgpu","egui-wgpu","glam","bytemuck","serialport","tract",
          "egui_plot","egui_taffy","egui_flex","kiss3d","bevy","cargo-mutants"]
rows=[]
for c in crates:
    url = "https://crates.io/api/v1/crates/" + c
    out = subprocess.run(["curl.exe","-s","-L","--max-time","45",
        "-A","sbg-ops-research/1.0 (freshness audit)","-H","Accept: application/json", url],
        capture_output=True)
    body = out.stdout
    try:
        j = json.loads(body.decode("utf-8", errors="ignore"))
    except Exception as e:
        rows.append((c, "API-FAIL", "", "", str(len(body)))); continue
    cr = j.get("crate", {})
    maxv = cr.get("max_version","?"); maxs = cr.get("max_stable_version","")
    upd  = cr.get("updated_at","?")
    # last version date (most recent published, any)
    vs = j.get("versions",[]) or []
    latest = None
    for v in vs:
        if v.get("num") == maxv:
            latest = v.get("created_at"); break
    if latest is None and vs:
        latest = vs[0].get("created_at")
    rows.append((c, maxv, maxs, latest or upd, cr.get("downloads","")))
    time.sleep(0.6)
print("%-16s %-12s %-12s %s" % ("CRATE","max_version","max_stable","latest_publish"))
for r in rows:
    print("%-16s %-12s %-12s %s" % (r[0], r[1], r[2], (r[3] or "")[:19]))
json.dump(rows, open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\crates_fresh.json","w"), indent=1)
