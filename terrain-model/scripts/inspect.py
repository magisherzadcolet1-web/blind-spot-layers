import json, numpy as np
D=r"C:\Users\user\Documents\Codex\2026-10-17\que-d\outputs\ponis\mozilla-2027\repo-blind-spot-layers\validacion\datos"
g=json.load(open(D+r"\pont_vilomara_2022.geojson",encoding="utf-8"))
geom=g["geometry"] if "geometry" in g else g["features"][0]["geometry"]
print(g.get("properties"), geom["type"])
polys=geom["coordinates"] if geom["type"]=="MultiPolygon" else [geom["coordinates"]]
for p in polys:
    for i,r in enumerate(p):
        a=np.array(r); print(len(r), a[:,0].min(),a[:,0].max(),a[:,1].min(),a[:,1].max())
e=np.fromfile(D+r"\pv22_elev.f32",dtype=np.float32).reshape(467,467)
print(e.min(),e.max(),e.mean())
# river: low points per row
for y in range(0,467,30):
    x=int(e[y].argmin()); print(y, x, e[y,x])
