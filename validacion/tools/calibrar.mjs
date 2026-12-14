// Búsqueda en rejilla de parámetros con el incendio de Pont de Vilomara (17/07/2022)
// Objetivo: (1) forma: Sørensen cuando el área simulada iguala la real (1.582 ha cartografiadas)
//           (2) ritmo: ≈977 ha a las 17:32 (4,53 h tras las 13:00), según Bombers
import fs from "node:fs";
import path from "node:path";
import { loadCase, run, metrics, timeToArea, png, OUT } from "./valcore.mjs";

const C = loadCase("pv22", path.join(path.dirname(new URL(import.meta.url).pathname.slice(1)), "..", "datos", "pont_vilomara_2022.geojson"));
let ign; // celda quemada más al sur (Vallhonesta)
for (let y = C.ny - 1; y >= 0 && !ign; y--) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) { ign = { x, y }; break; }

function score(cal) {
  const t = run(C, ign, { ...V01, ...cal });
  const tEq = timeToArea(C, t, C.obsN * C.haCell);
  const shape = Number.isFinite(tEq) ? metrics(C, t, tEq).sorensen : 0;
  const a453 = metrics(C, t, 4.53 * 60).simHa;
  const pace = Math.abs(Math.log(Math.max(1, a453) / 977));
  return { cal, shape, a453, tEqH: +(tEq / 60).toFixed(2), score: +(shape - 0.25 * pace).toFixed(3), t };
}

// histórico: se hizo con v0.1 (cultivo r0 4); se fija aquí para poder repetirlo
const V01 = { r0: { 5: 4 } };
const grid = [];
for (const gustW of [0, 0.3, 0.6, 1])
  for (const windK of [0.1, 0.13])
    for (const [crown, crownCrit] of [[1, 1e9], [2, 8], [3.34, 8], [3.34, 12]])
      for (const r0mul of [1, 1.5])
        grid.push({ gustW, windK, crown, crownCrit, r0mul });

const t0 = Date.now();
const res = [];
for (const cal of grid) { const r = score(cal); delete r.t; res.push(r); }
res.sort((a, b) => b.score - a.score);
console.log(`${grid.length} combinaciones en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (const r of res.slice(0, 10)) console.log(JSON.stringify(r));
console.log("base:", JSON.stringify(res.find((r) => r.cal.gustW === 0 && r.cal.windK === 0.1 && r.cal.crown === 1 && r.cal.r0mul === 1)));

// sensibilidad a la dirección del viento con el mejor ajuste (no se calibra: es error de la meteo de entrada)
const best = res[0].cal;
const sens = [];
for (const dirShift of [-30, -15, 0, 15, 30, 45]) { const r = score({ ...best, dirShift }); delete r.t; sens.push({ dirShift, shape: r.shape, a453: r.a453 }); }
console.log("giro del viento:", JSON.stringify(sens));

const tb = run(C, ign, { ...V01, ...best });
const tEq = timeToArea(C, tb, C.obsN * C.haCell);
png(C, tb, tEq, ign, "pv22_calibrado");
fs.writeFileSync(path.join(OUT, "pv22_calibracion.json"), JSON.stringify({ foco: C.toLL(ign), top: res.slice(0, 15), sensibilidadDireccion: sens }, null, 1));
