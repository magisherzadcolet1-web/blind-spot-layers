// Prueba ciega: los parámetros ajustados con Pont de Vilomara se aplican, sin tocarlos, a Baldomar (Artesa de Segre, 15/06/2022)
import fs from "node:fs";
import path from "node:path";
import { loadCase, run, metrics, timeToArea, png, OUT, D } from "./valcore.mjs";

const C = loadCase("bal22", path.join(D, "baldomar_2022.geojson"));
// foco: celda quemada más cercana al pueblo de Baldomar (41.91667, 1.01667); el fuego se declaró allí hacia las 13:30
const v = C.toCell(41.91667, 1.01667);
let ign, dmin = Infinity;
for (let y = 0; y < C.ny; y++) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) {
  const d = (x - v.x) ** 2 + (y - v.y) ** 2; if (d < dmin) { dmin = d; ign = { x, y }; }
}
const cases = {
  "v0.1 (sin calibrar)": { windK: 0.1, crown: 1, crownCrit: 1e9, r0: { 5: 4 } },
  "calibrado con Pont de Vilomara": { windK: 0.1, crown: 2, crownCrit: 8, r0: { 5: 4 } },
};
const out = { foco: C.toLL(ign), distanciaAlPuebloM: Math.round(Math.sqrt(dmin) * C.cell), realHa: Math.round(C.obsN * C.haCell), meteo: C.meta.weather.hours.slice(0, 10).map((h) => `${h.time.slice(11)} ${h.wind}km/h de ${h.dir}° HR${h.rh}%`), res: {} };
for (const [name, cal] of Object.entries(cases)) {
  const t = run(C, ign, cal);
  const tEq = timeToArea(C, t, C.obsN * C.haCell);
  out.res[name] = {
    a_las_20h30: metrics(C, t, 7.5 * 60), // real: algo más de 500 ha
    forma_a_igual_area: Number.isFinite(tEq) ? metrics(C, t, tEq) : "no alcanza el área en 48 h",
  };
  png(C, t, Number.isFinite(tEq) ? tEq : 48 * 60, ign, "bal22_" + (cal.crown ? "calibrado" : "base"));
}
console.log(JSON.stringify(out, null, 1));
fs.writeFileSync(path.join(OUT, "bal22_prueba_ciega.json"), JSON.stringify(out, null, 1));
