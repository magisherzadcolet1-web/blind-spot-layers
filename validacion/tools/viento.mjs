// ¿De dónde sale el error de dirección? Compara fuentes de viento con los parámetros de v0.2 fijos.
//  meteo v1 (1 h corrida) · meteo corregida · corregida con estaciones Meteocat · otros modelos · viento ajustado al relieve
import fs from "node:fs";
import path from "node:path";
import { loadCase, run, metrics, timeToArea, png, OUT, D } from "./valcore.mjs";
function nearest(C, lat, lon) { const v = C.toCell(lat, lon); let b, dm = Infinity; for (let y = 0; y < C.ny; y++) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) { const d = (x - v.x) ** 2 + (y - v.y) ** 2; if (d < dm) { dm = d; b = { x, y }; } } return b; }
function south(C) { for (let y = C.ny - 1; y >= 0; y--) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) return { x, y }; }
const mk = (id, f) => { const C = loadCase(id, path.join(D, f + ".geojson")); C.wind = JSON.parse(fs.readFileSync(path.join(D, id + "_viento.json"))); return C; };
const PV = mk("pv22", "pont_vilomara_2022"), BA = mk("bal22", "baldomar_2022"), CO = mk("cor22", "corbera_2022");
export const F = [
  { C: PV, ign: south(PV), pace: [4.53, 977], name: "Pont de Vilomara" },
  { C: BA, ign: nearest(BA, 41.91667, 1.01667), pace: [7.5, 520], name: "Baldomar" },
  { C: CO, ign: nearest(CO, 41.1110824, 0.5320719), pace: [6, 250], name: "Corbera" },
];
export const V02 = { windK: 0.07, crown: 2, crownCrit: 8, r0: { 5: 0.5 }, terrain: 0 };

const vec = (u, d) => { const r = d * Math.PI / 180; return [u * Math.sin(r), u * Math.cos(r)]; };
const unvec = (x, y) => [Math.hypot(x, y), (Math.atan2(x, y) * 180 / Math.PI + 360) % 360];
// Dirección observada: media vectorial de las estaciones (peso 1/d² · velocidad, descarta calmas < 3 km/h)
export function stationHours(C, { keepSpeed = true, maxKm = 25 } = {}) {
  return C.meta.weather.hours.map((h, k) => {
    let x = 0, y = 0, wu = 0, ws = 0;
    for (const s of C.wind.estaciones) {
      const o = s.series[k]; if (!o || s.km > maxKm || o.wind < 3) continue;
      const w = 1 / (s.km * s.km); const [a, b] = vec(o.wind, o.dir); x += w * a; y += w * b; wu += w * o.wind; ws += w;
    }
    if (!ws) return h;
    const [m, dir] = unvec(x, y);
    return { ...h, dir: Math.round(dir), wind: keepSpeed ? h.wind : +(m / ws).toFixed(1) }; // fuerza = resultante vectorial
  });
}
const modelHours = (C, m) => C.meta.weather.hours.map((h, k) => { const o = C.wind.modelos[m]?.[k]; return o ? { ...h, wind: o.wind, dir: o.dir } : h; });

function ev(Fi, cal, hours) {
  const t = run(Fi.C, Fi.ign, cal, hours), te = timeToArea(Fi.C, t, Fi.C.obsN * Fi.C.haCell);
  return { forma: Number.isFinite(te) ? metrics(Fi.C, t, te).sorensen : 0, ritmoHa: metrics(Fi.C, t, Fi.pace[0] * 60).simHa, t, te };
}
if (process.argv[1].endsWith("viento.mjs")) {
  const variants = {
    "meteo v1 (1 h corrida)": (C) => [V02, C.meta.weather_v1.hours],
    "meteo corregida": (C) => [V02, null],
    "corregida + relieve (canal 0,4)": (C) => [{ ...V02, terrain: 1, chan: 0.4, gamma: 0 }, null],
    "corregida + relieve completo (0,7 + MicroMet 0,5)": (C) => [{ ...V02, terrain: 1, chan: 0.7, gamma: 0.5 }, null],
    "dirección de estaciones": (C) => [V02, stationHours(C)],
    "dirección y fuerza de estaciones": (C) => [V02, stationHours(C, { keepSpeed: false })],
    "modelo GFS": (C) => [V02, modelHours(C, "gfs")],
    "modelo UKMO": (C) => [V02, modelHours(C, "ukmo")],
    "reanálisis ERA5": (C) => [V02, modelHours(C, "era5")],
  };
  const out = {};
  for (const [name, f] of Object.entries(variants)) {
    out[name] = F.map((Fi) => { const [cal, hrs] = f(Fi.C); const e = ev(Fi, cal, hrs); return { forma: e.forma, ritmoHa: e.ritmoHa }; });
    console.log(name.padEnd(34), out[name].map((r) => `${r.forma.toFixed(2)} (${r.ritmoHa} ha)`).join("   "));
  }
  for (const Fi of F) console.log(Fi.name, "dir. modelo vs estaciones (primeras 6 h):", Fi.C.meta.weather.hours.slice(0, 6).map((h, k) => `${h.dir}/${stationHours(Fi.C)[k].dir}`).join(" "));
  fs.writeFileSync(path.join(OUT, "fuentes_viento.json"), JSON.stringify(out, null, 1));
}
