// Ablación: efecto de cada cambio v0.1 → v0.2 por separado (forma a igual área)
import path from "node:path";
import { loadCase, run, metrics, timeToArea, D } from "./valcore.mjs";
function nearest(C, lat, lon) { const v = C.toCell(lat, lon); let b, dm = Infinity; for (let y = 0; y < C.ny; y++) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) { const d = (x - v.x) ** 2 + (y - v.y) ** 2; if (d < dm) { dm = d; b = { x, y }; } } return b; }
function south(C) { for (let y = C.ny - 1; y >= 0; y--) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) return { x, y }; }
const PV = loadCase("pv22", path.join(D, "pont_vilomara_2022.geojson")), BA = loadCase("bal22", path.join(D, "baldomar_2022.geojson")), CO = loadCase("cor22", path.join(D, "corbera_2022.geojson"));
const F = [[PV, south(PV)], [BA, nearest(BA, 41.91667, 1.01667)], [CO, nearest(CO, 41.1110824, 0.5320719)]];
const V01 = { windK: 0.1, crown: 1, crownCrit: 1e9, r0: { 5: 4 } };
const variants = { "v0.1": V01, "solo cultivos 0,5": { ...V01, r0: { 5: 0.5 } }, "solo copas ×2": { ...V01, crown: 2, crownCrit: 8 }, "solo viento 0,07": { ...V01, windK: 0.07 }, "v0.2": { windK: 0.07, crown: 2, crownCrit: 8, r0: { 5: 0.5 } } };
for (const [n, cal] of Object.entries(variants)) console.log(n.padEnd(20), F.map(([C, ign]) => { const t = run(C, ign, cal); const te = timeToArea(C, t, C.obsN * C.haCell); return Number.isFinite(te) ? metrics(C, t, te).sorensen : 0; }).join("  "));
