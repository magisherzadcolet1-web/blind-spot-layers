// Calibración conjunta con 2 incendios (Pont de Vilomara 17/07/2022 y Baldomar 15/06/2022)
// Se guarda un tercero (Corbera d'Ebre) para la prueba ciega.
import fs from "node:fs";
import path from "node:path";
import { loadCase, run, metrics, timeToArea, png, OUT, D } from "./valcore.mjs";

function nearestBurned(C, lat, lon) {
  const v = C.toCell(lat, lon); let best, dmin = Infinity;
  for (let y = 0; y < C.ny; y++) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) {
    const d = (x - v.x) ** 2 + (y - v.y) ** 2; if (d < dmin) { dmin = d; best = { x, y }; }
  }
  return best;
}
function southmost(C) { for (let y = C.ny - 1; y >= 0; y--) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) return { x, y }; }

const PV = loadCase("pv22", path.join(D, "pont_vilomara_2022.geojson"));
const BA = loadCase("bal22", path.join(D, "baldomar_2022.geojson"));
export const FIRES = [
  { C: PV, ign: southmost(PV), pace: [4.53, 977], name: "Pont de Vilomara" },   // 977 ha a las 17:32
  { C: BA, ign: nearestBurned(BA, 41.91667, 1.01667), pace: [7.5, 520], name: "Baldomar" }, // >500 ha a las 20:30
];

export function evalFire(F, cal) {
  const t = run(F.C, F.ign, cal);
  const tEq = timeToArea(F.C, t, F.C.obsN * F.C.haCell);
  const shape = Number.isFinite(tEq) ? metrics(F.C, t, tEq).sorensen : 0;
  const a = metrics(F.C, t, F.pace[0] * 60).simHa;
  const paceErr = Math.log(Math.max(1, a) / F.pace[1]);
  return { shape, area: a, paceErr: +paceErr.toFixed(2), t, tEq };
}

if (process.argv[1].endsWith("calibrar2.mjs")) {
  const grid = [];
  for (const crop of [4, 2, 1, 0.5])
    for (const r0mul of [0.5, 0.75, 1])
      for (const windK of [0.07, 0.1, 0.13])
        for (const [crown, crownCrit] of [[1, 1e9], [2, 8]])
          grid.push({ r0mul, windK, crown, crownCrit, cropR0: crop });
  const t0 = Date.now();
  const res = grid.map((g) => {
    const cal = { ...g, r0: { 5: g.cropR0 * g.r0mul } };
    const per = FIRES.map((F) => { const r = evalFire(F, cal); return { shape: r.shape, area: r.area, paceErr: r.paceErr }; });
    const score = per.reduce((s, p) => s + p.shape - 0.25 * Math.abs(p.paceErr), 0) / per.length;
    return { cal: g, score: +score.toFixed(3), per };
  }).sort((a, b) => b.score - a.score);
  console.log(`${grid.length} combinaciones en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const r of res.slice(0, 8)) console.log(JSON.stringify(r));
  const base = res.find((r) => r.cal.cropR0 === 4 && r.cal.r0mul === 1 && r.cal.windK === 0.1 && r.cal.crown === 1);
  console.log("v0.1:", JSON.stringify(base));
  const best = res[0];
  fs.writeFileSync(path.join(OUT, "calibracion_conjunta.json"), JSON.stringify({ top: res.slice(0, 15), v01: base }, null, 1));
  const cal = { ...best.cal, r0: { 5: best.cal.cropR0 * best.cal.r0mul } };
  for (const F of FIRES) { const r = evalFire(F, cal); png(F.C, r.t, r.tEq, F.ign, `${F.C.id}_conjunto`); }
}
