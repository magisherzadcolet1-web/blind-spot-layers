import numpy as np
D=r"C:\Users\user\Documents\Codex\2026-10-17\que-d\outputs\ponis\mozilla-2027\repo-blind-spot-layers\validacion\datos"
e=np.fromfile(D+r"\pv22_elev.f32",dtype=np.float32).reshape(467,467)
N=41.77792669780813; W=1.8107002912064014; dLat=0.00026949335249730504; dLon=0.0003610265901224781
y0=int((N-41.735)/dLat); y1=int((N-41.665)/dLat); x0=int((1.845-W)/dLon); x1=int((1.915-W)/dLon)
print(y0,y1,x0,x1)
for y in range(y0,y1,4):
    row=""
    for x in range(x0,x1,3):
        v=e[y,x]; row+= "#" if v<185 else ("+" if v<200 else ("." if v<230 else " "))
    print("%.4f %s"%(N-y*dLat,row))
print("lon step per char", 3*dLon, "start", W+x0*dLon)
