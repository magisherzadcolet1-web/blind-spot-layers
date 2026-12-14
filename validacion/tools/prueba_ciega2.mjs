// Prueba ciega con Corbera d'Ebre (15/06/2022, inicio ≈15:00 en el paraje de Camposines; ≈250 ha por la noche; 374 ha cartografiadas)
// Los parámetros salen de calibrar2.mjs (Pont de Vilomara + Baldomar) y NO se tocan aquí.
import fs from "node:fs";
import path from "node:path";
import { loadCase, run, metrics, timeToArea, png, OUT, D } from "./valcore.mjs";

const C = loadCase("cor22", path.join(D, "corbera_2022.geojson"));
const v = C.toCell(41.1110824, 0.5320719); // «les Camposines» (OSM)
let ign, dmin = Infinity;
for (let y = 0; y < C.ny; y++) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) {
  const d = (x - v.x) ** 2 + (y - v.y) ** 2; if (d < dmin) { dmin = d; ign = { x, y }; }
}
const top = JSON.parse(fs.readFileSync(path.join(OUT, "calibracion_conjunta.json"))).top[0].cal;
const cases = {
  "v0.1": { windK: 0.1, crown: 1, crownCrit: 1e9, r0: { 5: 4 } },
  "calibrado (2 incendios)": { ...top, r0: { 5: top.cropR0 * top.r0mul } },
};
const out = { foco: C.toLL(ign), distanciaAlPuntoM: Math.round(Math.sqrt(dmin) * C.cell), realHa: Math.round(C.obsN * C.haCell), parametros: top,
  meteo: C.meta.weather.hours.slice(0, 8).map((h) => `${h.time.slice(11)} ${h.wind}km/h de ${h.dir}° HR${h.rh}%`), res: {} };
for (const [name, cal] of Object.entries(cases)) {
  const t = run(C, ign, cal);
  const tEq = timeToArea(C, t, C.obsN * C.haCell);
  out.res[name] = {
    a_las_21h: metrics(C, t, 6 * 60), // real ≈250 ha (ACN, 15/06 por la noche)
    forma_a_igual_area: Number.isFinite(tEq) ? metrics(C, t, tEq) : "no alcanza el área",
  };
  png(C, t, Number.isFinite(tEq) ? tEq : 36 * 60, ign, "cor22_" + (cal.crown ? "calibrado" : "base"));
}
console.log(JSON.stringify(out, null, 1));
fs.writeFileSync(path.join(OUT, "cor22_prueba_ciega.json"), JSON.stringify(out, null, 1));
