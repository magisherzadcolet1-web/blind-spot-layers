// Incertidumbre del viento: conjunto de 5 fuentes meteo frente al conjunto perturbado que usa hoy la web (±20 % fuerza, deriva ±8°/h).
// Cada miembro se corta cuando quema la superficie real (forma, no ritmo). Métricas sobre el mapa de votos.
import fs from "node:fs";
import path from "node:path";
import { run, timeToArea, png, OUT } from "./valcore.mjs";
import { perturbHours, rng } from "../../site/sim.js";
import { F, V02, stationHours } from "./viento.mjs";
const modelHours = (C, m) => C.meta.weather.hours.map((h, k) => { const o = C.wind.modelos[m]?.[k]; return o ? { ...h, wind: o.wind, dir: o.dir } : h; });
function votes(Fi, hoursList) {
  const C = Fi.C, cnt = new Uint8Array(C.nx * C.ny);
  for (const hrs of hoursList) {
    const t = run(C, Fi.ign, V02, hrs), te = timeToArea(C, t, C.obsN * C.haCell);
    const T = Number.isFinite(te) ? te : Infinity;
    for (let i = 0; i < t.length; i++) if (Number.isFinite(t[i]) && t[i] <= T) cnt[i]++;
  }
  const n = hoursList.length, res = {};
  for (const [lab, k] of [["alguno", 1], ["mayoría", Math.ceil(n / 2)]]) {
    let sim = 0, both = 0;
    for (let i = 0; i < cnt.length; i++) if (cnt[i] >= k) { sim++; if (C.obs[i]) both++; }
    res[lab] = { sorensen: +(2 * both / (sim + C.obsN)).toFixed(2), cubreReal: +(both / C.obsN).toFixed(2), haMapa: Math.round(sim * C.haCell) };
  }
  return { res, cnt };
}
const out = {};
for (const Fi of F) {
  const C = Fi.C, H = C.meta.weather.hours;
  const fuentes = [H, stationHours(C), modelHours(C, "gfs"), modelHours(C, "ukmo"), modelHours(C, "era5")];
  const a = votes(Fi, fuentes);
  // conjunto perturbado del mismo tamaño (5), repetido con 6 semillas y promediado
  const seeds = [1, 2, 3, 4, 5, 6].map((sd) => { const r = rng(sd); return votes(Fi, Array.from({ length: 5 }, () => perturbHours(H, r))).res; });
  const avg = (lab, k) => +(seeds.reduce((s, x) => s + x[lab][k], 0) / seeds.length).toFixed(2);
  const b = { res: Object.fromEntries(["alguno", "mayoría"].map((lab) => [lab, { sorensen: avg(lab, "sorensen"), cubreReal: avg(lab, "cubreReal"), haMapa: Math.round(avg(lab, "haMapa")) }])) };
  out[Fi.name] = { "5 fuentes": a.res, "perturbado (5 miembros, media de 6 semillas)": b.res };
  console.log(Fi.name.padEnd(17), "5 fuentes:", JSON.stringify(a.res), "\n".padEnd(19), "perturbado:", JSON.stringify(b.res));
  // mapa: votos de las 5 fuentes (≥3 se pinta como «simulado»)
  const t = Float64Array.from(a.cnt, (v) => (v >= 3 ? 0 : Infinity));
  png(C, t, 0, Fi.ign, `${C.id}_5fuentes`);
}
fs.writeFileSync(path.join(OUT, "conjunto_fuentes.json"), JSON.stringify(out, null, 1));
