// Viento ajustado al relieve (v0.3): efecto sobre los 3 incendios con el resto de parámetros de v0.2 fijos.
// Se eligen chan y gamma solo con Pont de Vilomara + Baldomar; Corbera sigue siendo la prueba ciega.
import fs from "node:fs";
import path from "node:path";
import { loadCase, run, metrics, timeToArea, png, OUT, D } from "./valcore.mjs";
function nearest(C, lat, lon) { const v = C.toCell(lat, lon); let b, dm = Infinity; for (let y = 0; y < C.ny; y++) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) { const d = (x - v.x) ** 2 + (y - v.y) ** 2; if (d < dm) { dm = d; b = { x, y }; } } return b; }
function south(C) { for (let y = C.ny - 1; y >= 0; y--) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) return { x, y }; }
const PV = loadCase("pv22", path.join(D, "pont_vilomara_2022.geojson")), BA = loadCase("bal22", path.join(D, "baldomar_2022.geojson")), CO = loadCase("cor22", path.join(D, "corbera_2022.geojson"));
const F = [
  { C: PV, ign: south(PV), pace: [4.53, 977], name: "Pont de Vilomara" },
  { C: BA, ign: nearest(BA, 41.91667, 1.01667), pace: [7.5, 520], name: "Baldomar" },
  { C: CO, ign: nearest(CO, 41.1110824, 0.5320719), pace: [6, 250], name: "Corbera" },
];
const V02 = { windK: 0.07, crown: 2, crownCrit: 8, r0: { 5: 0.5 } };
function ev(Fi, cal) {
  const t = run(Fi.C, Fi.ign, cal), te = timeToArea(Fi.C, t, Fi.C.obsN * Fi.C.haCell);
  return { forma: Number.isFinite(te) ? metrics(Fi.C, t, te).sorensen : 0, ritmoHa: metrics(Fi.C, t, Fi.pace[0] * 60).simHa, t, te };
}
const grid = [];
for (const chan of [0, 0.4, 0.7, 1]) for (const gamma of [0, 0.25, 0.5]) grid.push({ chan, gamma });
const rows = [];
for (const g of grid) {
  const cal = { ...V02, terrain: g.chan || g.gamma ? 1 : 0, ...g };
  const r = F.map((Fi) => { const e = ev(Fi, cal); return { forma: e.forma, ritmoHa: e.ritmoHa }; });
  rows.push({ ...g, calib: +((r[0].forma + r[1].forma) / 2).toFixed(3), r });
  console.log(`chan ${g.chan} gamma ${g.gamma}  PV ${r[0].forma}  BA ${r[1].forma}  | CO ${r[2].forma}   ritmo ${r.map((x) => x.ritmoHa).join("/")}`);
}
const best = [...rows].sort((a, b) => b.calib - a.calib)[0];
console.log("elegido con PV+BA:", JSON.stringify(best));
// ¿sigue haciendo falta girar el viento en PV?
const sens = {};
for (const [name, cal] of [["v0.2", { ...V02, terrain: 0 }], ["v0.3", { ...V02, terrain: 1, chan: best.chan, gamma: best.gamma }]]) {
  sens[name] = [-30, -15, 0, 15, 30, 45].map((d) => [d, ev(F[0], { ...cal, dirShift: d }).forma]);
}
console.log("giro del viento en PV:", JSON.stringify(sens));
const cal3 = { ...V02, terrain: 1, chan: best.chan, gamma: best.gamma };
for (const Fi of F) { const e = ev(Fi, cal3); png(Fi.C, e.t, e.te, Fi.ign, `${Fi.C.id}_relieve`); }
fs.writeFileSync(path.join(OUT, "relieve.json"), JSON.stringify({ rows, elegido: best, giroPV: sens }, null, 1));
