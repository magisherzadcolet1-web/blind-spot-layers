# Maqueta tactil del incendio de Pont de Vilomara (17/07/2022) para Blind Spot Layers.
# Uso: blender -b --python build_maqueta.py
# Genera un STL estanco (campo de alturas cerrado) + legend.txt + preview.png en ..\
import json, math, os, struct
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(HERE)
DAT = os.path.join(OUT, "..", "repo-blind-spot-layers", "validacion", "datos")

# ---------------- parametros ----------------
SIDE_X = 180.0          # mm (E-O)
SIDE_Y = 180.0          # mm (N-S), incluye la franja frontal
STRIP = 14.0            # franja sur plana con flecha norte y escala
STEP = 0.25             # mm, paso de la malla
BASE = 4.0              # mm, zocalo
TERR_OFF = 1.5          # mm, escalon entre franja y terreno
EXAG = 2.5              # exageracion vertical
GROOVE_W, GROOVE_D = 0.8, 0.8
EMB = 1.0               # mm, relieve de flecha y escala
HOLE_R, HOLE_DEPTH = 1.0, 5.0
EXTENT_M = 11000.0      # metros que cubren los 180 mm (E-O)
CLAT, CLON = 41.7175, 1.9015

scale = SIDE_X / EXTENT_M            # mm por metro
terr_y = SIDE_Y - STRIP              # mm de terreno N-S
mlat = 111132.0; mlon = 111320.0 * math.cos(math.radians(CLAT))
lon0 = CLON - (EXTENT_M / 2) / mlon; lon1 = CLON + (EXTENT_M / 2) / mlon
lat_span_m = terr_y / scale
lat0 = CLAT - lat_span_m / 2 / mlat; lat1 = CLAT + lat_span_m / 2 / mlat

def ll2mm(lat, lon):
    return (lon - lon0) * mlon * scale, STRIP + (lat - lat0) * mlat * scale

# ---------------- DEM ----------------
meta = json.load(open(os.path.join(DAT, "pv22_meta.json"), encoding="utf-8"))["spec"]
nx, ny = meta["nx"], meta["ny"]
dem = np.fromfile(os.path.join(DAT, "pv22_elev.f32"), dtype=np.float32).reshape(ny, nx).astype(np.float64)
# suavizado ligero 3x3 para quitar escalones de las teselas
p = np.pad(dem, 1, mode="edge")
dem = sum(p[1 + dy:1 + dy + ny, 1 + dx:1 + dx + nx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9.0

NX = int(round(SIDE_X / STEP)) + 1
NY = int(round(SIDE_Y / STEP)) + 1
xs = np.linspace(0, SIDE_X, NX); ys = np.linspace(0, SIDE_Y, NY)
X, Y = np.meshgrid(xs, ys)          # [iy, ix]

def sample(lat, lon):
    fx = (lon - meta["west"]) / meta["dLon"] - 0.5
    fy = (meta["north"] - lat) / meta["dLat"] - 0.5
    fx = np.clip(fx, 0, nx - 1.001); fy = np.clip(fy, 0, ny - 1.001)
    x0 = np.floor(fx).astype(int); y0 = np.floor(fy).astype(int); tx = fx - x0; ty = fy - y0
    return (dem[y0, x0] * (1 - tx) * (1 - ty) + dem[y0, x0 + 1] * tx * (1 - ty)
            + dem[y0 + 1, x0] * (1 - tx) * ty + dem[y0 + 1, x0 + 1] * tx * ty)

lon_g = lon0 + X / scale / mlon
lat_g = lat0 + (Y - STRIP) / scale / mlat
H = sample(lat_g, lon_g)
terr = Y >= STRIP - 1e-9
hmin = H[terr].min(); hmax = H[terr].max()
kz = scale * EXAG
Z = np.where(terr, BASE + TERR_OFF + (H - hmin) * kz, BASE)

# ---------------- surco del perimetro ----------------
def seg_dist_field(pts, w):
    """devuelve mascara de puntos a distancia <= w de la polilinea cerrada pts (mm)"""
    m = np.zeros(Z.shape, bool)
    for i in range(len(pts) - 1):
        (ax, ay), (bx, by) = pts[i], pts[i + 1]
        x0i = max(0, int((min(ax, bx) - w) / STEP) - 1); x1i = min(NX, int((max(ax, bx) + w) / STEP) + 2)
        y0i = max(0, int((min(ay, by) - w) / STEP) - 1); y1i = min(NY, int((max(ay, by) + w) / STEP) + 2)
        if x0i >= x1i or y0i >= y1i: continue
        px = X[y0i:y1i, x0i:x1i]; py = Y[y0i:y1i, x0i:x1i]
        dx, dy = bx - ax, by - ay; L2 = dx * dx + dy * dy
        t = np.zeros_like(px) if L2 == 0 else np.clip(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1)
        d2 = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
        m[y0i:y1i, x0i:x1i] |= d2 <= w * w
    return m

g = json.load(open(os.path.join(DAT, "pont_vilomara_2022.geojson"), encoding="utf-8"))
geom = g["geometry"] if "geometry" in g else g["features"][0]["geometry"]
rings = geom["coordinates"] if geom["type"] == "Polygon" else [r for poly in geom["coordinates"] for r in poly]
def dp(pts, tol):
    # Douglas-Peucker: quita la escalera del raster original del perimetro
    if len(pts) < 3: return pts
    a, b = np.array(pts[0]), np.array(pts[-1]); P = np.array(pts)
    ab = b - a; L = np.hypot(*ab)
    d = np.abs(np.cross(ab, P - a)) / L if L > 0 else np.hypot(*(P - a).T)
    i = int(d.argmax())
    if d[i] <= tol: return [pts[0], pts[-1]]
    return dp(pts[: i + 1], tol)[:-1] + dp(pts[i:], tol)

groove = np.zeros(Z.shape, bool); kept = 0; skipped = 0
for r in rings:
    pts = [ll2mm(lat, lon) for lon, lat in r]
    L = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
    if L < 12.0:            # islas/huecos de < ~200 m: no se notan al tacto, solo ensucian
        skipped += 1; continue
    kept += 1
    half = len(pts) // 2
    pts = dp(pts[: half + 1], 0.5)[:-1] + dp(pts[half:], 0.5)
    groove |= seg_dist_field(pts, GROOVE_W / 2)
groove &= terr
Z = np.where(groove, Z - GROOVE_D, Z)

# ---------------- flecha norte + barra de escala (franja sur) ----------------
def poly_mask(poly):
    # punto en poligono (pares/impares) vectorizado
    inside = np.zeros(Z.shape, bool)
    n = len(poly)
    for i in range(n):
        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % n]
        cond = (y1 > Y) != (y2 > Y)
        xint = (x2 - x1) * (Y - y1) / ((y2 - y1) if y2 != y1 else 1e-12) + x1
        inside ^= cond & (X < xint)
    return inside

emb = np.zeros(Z.shape, bool)
ax_, ay_ = 12.0, 2.0   # flecha: astil + punta, apunta a +Y (norte)
emb |= poly_mask([(ax_ - 0.9, ay_), (ax_ + 0.9, ay_), (ax_ + 0.9, ay_ + 5.5), (ax_ - 0.9, ay_ + 5.5)])
emb |= poly_mask([(ax_ - 3.2, ay_ + 5.5), (ax_ + 3.2, ay_ + 5.5), (ax_, ay_ + 10.5)])
# letra N junto a la flecha (trazos de 1 mm)
nx0, ny0, nh, nw = 18.0, 3.5, 7.0, 5.0
emb |= poly_mask([(nx0, ny0), (nx0 + 1, ny0), (nx0 + 1, ny0 + nh), (nx0, ny0 + nh)])
emb |= poly_mask([(nx0 + nw - 1, ny0), (nx0 + nw, ny0), (nx0 + nw, ny0 + nh), (nx0 + nw - 1, ny0 + nh)])
emb |= poly_mask([(nx0, ny0 + nh), (nx0 + 1.3, ny0 + nh), (nx0 + nw, ny0), (nx0 + nw - 1.3, ny0)])
# barra de escala de 2 km con marcas a 0, 1 y 2 km
bar_km = 2.0; bar_len = bar_km * 1000 * scale
bx0, by0 = SIDE_X - 12.0 - bar_len, 5.0
emb |= poly_mask([(bx0, by0), (bx0 + bar_len, by0), (bx0 + bar_len, by0 + 1.6), (bx0, by0 + 1.6)])
for k in range(int(bar_km) + 1):
    tx = bx0 + k * 1000 * scale
    hgt = 6.0 if k in (0, int(bar_km)) else 4.0
    emb |= poly_mask([(tx - 0.6, by0), (tx + 0.6, by0), (tx + 0.6, by0 + hgt), (tx - 0.6, by0 + hgt)])
emb &= (Y < STRIP - 1.0)
Z = np.where(emb, Z + EMB, Z)

# ---------------- agujeros de anotacion ----------------
LANDMARKS = [
    ("A", "El Pont de Vilomara (nucleo)", 41.7015043, 1.8726147, "OSM Nominatim, nodo del pueblo"),
    ("B", "Rocafort (nucleo)", 41.7155610, 1.9346416, "OSM Nominatim, hamlet"),
    ("C", "Meandro del Llobregat (curva cerrada al S del pueblo)", 41.6885, 1.8720, "vertice del eje del rio, OSM way 284321072"),
]
holes = []
for code, name, lat, lon, src in LANDMARKS:
    hx, hy = ll2mm(lat, lon)
    ix, iy = int(round(hx / STEP)), int(round(hy / STEP))
    rad = HOLE_R + STEP / 2
    m = (X - hx) ** 2 + (Y - hy) ** 2 <= rad * rad
    ztop = Z[m].max()
    zfloor = max(BASE - 1.0, ztop - HOLE_DEPTH)
    Z = np.where(m, np.minimum(Z, zfloor), Z)
    holes.append((code, name, lat, lon, hx, hy, ztop, ztop - zfloor, src))

# ---------------- malla cerrada ----------------
top = np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1)
idx = np.arange(NX * NY).reshape(NY, NX)
a = idx[:-1, :-1].ravel(); b = idx[:-1, 1:].ravel(); c = idx[1:, 1:].ravel(); d = idx[1:, :-1].ravel()
# diagonal elegida por menor diferencia de altura (mejor surco)
zr = Z.ravel()
diagAC = np.abs(zr[a] - zr[c]) <= np.abs(zr[b] - zr[d])
t1 = np.where(diagAC[:, None], np.stack([a, b, c], 1), np.stack([a, b, d], 1))
t2 = np.where(diagAC[:, None], np.stack([a, c, d], 1), np.stack([b, c, d], 1))
tris = [t1, t2]
# contorno en sentido antihorario visto desde arriba
ring = list(idx[0, :]) + list(idx[1:, -1]) + list(idx[-1, -2::-1]) + list(idx[-2:0:-1, 0])
ring = np.array(ring)
nb = len(ring); off = len(top)
bot = top[ring].copy(); bot[:, 2] = 0.0
center = np.array([[SIDE_X / 2, SIDE_Y / 2, 0.0]])
verts = np.vstack([top, bot, center]); ci = len(verts) - 1
i0 = np.arange(nb); i1 = (i0 + 1) % nb
walls1 = np.stack([ring[i0], off + i0, off + i1], 1)
walls2 = np.stack([ring[i0], off + i1, ring[i1]], 1)
botf = np.stack([np.full(nb, ci), off + i1, off + i0], 1)
F = np.vstack(tris + [walls1, walls2, botf]).astype(np.int64)

# orientar todo hacia fuera: comprobar con el volumen firmado
v0, v1, v2 = verts[F[:, 0]], verts[F[:, 1]], verts[F[:, 2]]
vol = np.einsum("ij,ij->i", v0, np.cross(v1, v2)).sum() / 6.0
if vol < 0:
    F = F[:, ::-1]; vol = -vol

# comprobacion de estanqueidad: cada arista no dirigida exactamente 2 veces y aristas dirigidas unicas
e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
key_dir = e[:, 0] * len(verts) + e[:, 1]
und = np.sort(e, 1); key_und = und[:, 0] * len(verts) + und[:, 1]
_, cnt = np.unique(key_und, return_counts=True)
manifold = bool((cnt == 2).all()) and len(np.unique(key_dir)) == len(key_dir)
v0, v1, v2 = verts[F[:, 0]], verts[F[:, 1]], verts[F[:, 2]]
nrm = np.cross(v1 - v0, v2 - v0); area = np.linalg.norm(nrm, axis=1)
degenerate = int((area < 1e-10).sum())

# ---------------- STL binario ----------------
stl_path = os.path.join(OUT, "pont_vilomara_2022_tactil.stl")
n_unit = nrm / np.maximum(area[:, None], 1e-12)
rec = np.zeros(len(F), dtype=[("n", "<f4", 3), ("v", "<f4", 9), ("a", "<u2")])
rec["n"] = n_unit; rec["v"] = np.hstack([v0, v1, v2])
with open(stl_path, "wb") as f:
    f.write(b"Pont de Vilomara 2022 - Blind Spot Layers".ljust(80, b" "))
    f.write(struct.pack("<I", len(F))); f.write(rec.tobytes())

# ---------------- estimacion de impresion ----------------
surf_area = area[: len(t1) * 2].sum() / 2 / 100.0  # cm2 superficie superior
vol_cm3 = vol / 1000.0
shell = (surf_area * 0.12 + (SIDE_X * SIDE_Y / 100.0) * 0.08 + 4 * (SIDE_X / 10) * Z.mean() / 10 * 0.08)  # cm3
infill = max(0.0, vol_cm3 - shell) * 0.15
mass = (shell + infill) * 1.27
hours = mass / 22.0   # ~22 g/h PETG en A1/P1 con perfil 0,2 mm (orden de magnitud)

# ---------------- leyenda ----------------
with open(os.path.join(OUT, "legend.txt"), "w", encoding="utf-8") as f:
    f.write("MAQUETA TACTIL - Incendio de El Pont de Vilomara (Bages), 17-18/07/2022\n")
    f.write("Blind Spot Layers - interfaz de anotacion tactil\n\n")
    f.write(f"Archivo: pont_vilomara_2022_tactil.stl  (mm, origen = esquina SO inferior)\n")
    f.write(f"Huella {SIDE_X:.0f} x {SIDE_Y:.0f} mm; altura max {Z.max():.1f} mm; zocalo {BASE} mm\n")
    f.write(f"Escala horizontal 1:{1/scale*1000:,.0f} ({EXTENT_M/1000:.1f} km E-O x {lat_span_m/1000:.2f} km N-S)\n")
    f.write(f"Exageracion vertical x{EXAG} (1 mm de altura = {1/kz:.1f} m)\n")
    f.write(f"Cotas del terreno en la maqueta: {hmin:.0f} m -> {hmax:.0f} m\n")
    f.write(f"Encuadre WGS84: lat {lat0:.5f}..{lat1:.5f}, lon {lon0:.5f}..{lon1:.5f}\n")
    f.write("Franja sur (14 mm): flecha norte + letra N a la izquierda, barra de 2 km (marcas 0-1-2 km) a la derecha.\n")
    f.write(f"Surco = perimetro oficial (0,8 x 0,8 mm); {kept} anillos grabados, {skipped} islas < 200 m omitidas.\n\n")
    f.write("AGUJEROS PARA ALFILERES (diam 2 mm, ciegos)\n")
    f.write("cod | lugar | lat | lon | X mm | Y mm | prof. mm | fuente\n")
    for code, name, lat, lon, hx, hy, zt, dep, src in holes:
        f.write(f"{code} | {name} | {lat:.5f} | {lon:.5f} | {hx:.1f} | {hy:.1f} | {dep:.1f} | {src}\n")
    f.write("\nFUENTES Y LICENCIAS\n")
    f.write("- Elevacion: teselas Terrarium (Mapzen/Tilezen joerd, AWS Open Data), rejilla de 30 m guardada en el repo\n"
            "  (validacion/datos/pv22_elev.f32). En Europa incluye EU-DEM: 'Produced using Copernicus data and information\n"
            "  funded by the European Union - EU-DEM layers'; ademas SRTM (NASA/USGS, dominio publico).\n")
    f.write("- Perimetro: Generalitat de Catalunya, Dept. d'Agricultura / Agents Rurals, perimetros de incendios forestales\n"
            "  (datos abiertos con atribucion; licencia exacta por verificar).\n")
    f.write("- Puntos de referencia: (c) OpenStreetMap contributors, ODbL.\n\n")
    f.write(f"ESTIMACION DE IMPRESION (sin laminar, orientativa): PETG, capa 0,2 mm, 2 perimetros, relleno 15 %\n")
    f.write(f"  volumen solido {vol_cm3:.0f} cm3 -> ~{mass:.0f} g de filamento, ~{hours:.0f} h en A1/P1\n")
    f.write(f"  Malla: {len(F):,} triangulos, estanca={manifold}, degenerados={degenerate}\n")

print(f"RESUMEN manifold={manifold} degen={degenerate} tris={len(F)} vol={vol_cm3:.1f}cm3 mass={mass:.0f}g h={hours:.1f} "
      f"zmax={Z.max():.2f} hmin={hmin:.0f} hmax={hmax:.0f} scale=1:{1/scale*1000:.0f} kept={kept} skipped={skipped}")
for h in holes: print("HOLE", h)

# ---------------- render ----------------
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
me = bpy.data.meshes.new("maqueta")
me.from_pydata(verts.tolist(), [], F.tolist())
me.update()
ob = bpy.data.objects.new("maqueta", me); bpy.context.scene.collection.objects.link(ob)
mat = bpy.data.materials.new("PETG_blanco_mate"); mat.use_nodes = True
bsdf = mat.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.82, 0.82, 0.80, 1)
bsdf.inputs["Roughness"].default_value = 0.55
me.materials.append(mat)
# suelo
bpy.ops.mesh.primitive_plane_add(size=2000, location=(SIDE_X / 2, SIDE_Y / 2, 0))
fl = bpy.context.active_object; fm = bpy.data.materials.new("suelo"); fm.use_nodes = True
fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.08, 0.08, 0.09, 1)
fm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.8
fl.data.materials.append(fm)
sc = bpy.context.scene
# luz rasante del oeste-noroeste
sun = bpy.data.objects.new("sol", bpy.data.lights.new("sol", "SUN"))
sun.data.energy = 4.5; sun.data.angle = math.radians(2)
sun.rotation_euler = (math.radians(90 - 22), 0, math.radians(-55))
sc.collection.objects.link(sun)
world = bpy.data.worlds.new("w"); world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.12
sc.world = world
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam)
cam.data.lens = 50; cam.data.clip_start = 1; cam.data.clip_end = 5000
cam.location = (SIDE_X / 2, -175, 260)
tgt = bpy.data.objects.new("tgt", None); tgt.location = (SIDE_X / 2, SIDE_Y / 2 - 8, 0); sc.collection.objects.link(tgt)
con = cam.constraints.new("TRACK_TO"); con.target = tgt; con.track_axis = "TRACK_NEGATIVE_Z"; con.up_axis = "UP_Y"
sc.camera = cam
sc.render.engine = "CYCLES"; sc.cycles.samples = 96; sc.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"; prefs.get_devices()
    for dv in prefs.devices: dv.use = True
    sc.cycles.device = "GPU"
except Exception as ex:
    print("GPU no disponible:", ex)
sc.render.resolution_x = 1600; sc.render.resolution_y = 1200
sc.view_settings.view_transform = "AgX"
sc.render.filepath = os.path.join(OUT, "preview.png")
bpy.ops.render.render(write_still=True)
print("RENDER OK", sc.render.filepath)
# vista cenital ortografica para comprobar perimetro y agujeros
cam.constraints.clear(); cam.data.type = "ORTHO"; cam.data.ortho_scale = SIDE_X * 1.04
cam.location = (SIDE_X / 2, SIDE_Y / 2, 300); cam.rotation_euler = (0, 0, 0)
sun.rotation_euler = (math.radians(90 - 30), 0, math.radians(-45))
sc.render.resolution_x = 1400; sc.render.resolution_y = 1400
sc.render.filepath = os.path.join(OUT, "preview_cenital.png")
bpy.ops.render.render(write_still=True)
print("RENDER OK", sc.render.filepath)

