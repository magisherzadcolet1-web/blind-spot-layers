// Validación del motor contra un perímetro real.
// uso: node validar.mjs <id> <perimetro.geojson> [lat lon del foco] [--hours 8,12] [--png nombre] [--r0 11=6,2=4] [--wf 0.1]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { simulate, prepareWeather, FUELS } from "../../site/sim.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const D = path.join(here, "..", "datos");
const OUT = path.join(here, "..", "resultados");
fs.mkdirSync(OUT, { recursive: true });

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const [id, perimFile] = args;
const meta = JSON.parse(fs.readFileSync(path.join(D, `${id}_meta.json`)));
const { spec, cell } = meta;
const { nx, ny } = spec;
const elev = new Float32Array(fs.readFileSync(path.join(D, `${id}_elev.f32`)).buffer.slice(0));
const fuel = new Uint8Array(fs.readFileSync(path.join(D, `${id}_fuel.u8`)));
const grid = { nx, ny, cell, elev, fuel };

// sobrescribir velocidades base para calibrar (p. ej. --r0 11=8,2=5)
const r0arg = flag("--r0");
if (r0arg) for (const kv of r0arg.split(",")) { const [k, v] = kv.split("="); FUELS[k].r0 = +v; }

// ---------- perímetro observado rasterizado (par-impar, por filas) ----------
const gj = JSON.parse(fs.readFileSync(perimFile));
const rings = gj.geometry.coordinates;
const obs = new Uint8Array(nx * ny);
for (let y = 0; y < ny; y++) {
  const lat = spec.north - (y + 0.5) * spec.dLat;
  const xs = [];
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [x1, y1] = r[i], [x2, y2] = r[j];
    if ((y1 > lat) !== (y2 > lat)) xs.push(x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1));
  }
  xs.sort((a, b) => a - b);
  for (let k = 0; k + 1 < xs.length; k += 2) {
    const a = Math.ceil((xs[k] - spec.west) / spec.dLon - 0.5), b = Math.floor((xs[k + 1] - spec.west) / spec.dLon - 0.5);
    for (let x = Math.max(0, a); x <= Math.min(nx - 1, b); x++) obs[y * nx + x] = 1;
  }
}
const haCell = (cell * cell) / 1e4;
let obsN = 0; for (const v of obs) obsN += v;

// ---------- foco ----------
const toCell = (lat, lon) => ({ x: Math.floor((lon - spec.west) / spec.dLon), y: Math.floor((spec.north - lat) / spec.dLat) });
let ign;
if (args[2] && !args[2].startsWith("--")) ign = toCell(+args[2], +args[3]);
else { // por defecto: la celda quemada más al sur
  for (let y = ny - 1; y >= 0 && !ign; y--) for (let x = 0; x < nx; x++) if (obs[y * nx + x]) { ign = { x, y }; break; }
}
const ignLat = spec.north - (ign.y + 0.5) * spec.dLat, ignLon = spec.west + (ign.x + 0.5) * spec.dLon;

// ---------- meteo (opcional: factor de viento para análisis de sensibilidad) ----------
const wf = +flag("--wf", 1);
const hours = meta.weather.hours.map((h) => ({ ...h, wind: h.wind * wf }));
const W = prepareWeather(hours);
const maxMin = hours.length * 60;
const t = simulate(grid, W, [ign], { maxMin });

function metrics(T) {
  let sim = 0, both = 0;
  for (let i = 0; i < t.length; i++) if (t[i] <= T) { sim++; if (obs[i]) both++; }
  return {
    h: +(T / 60).toFixed(2), simHa: +(sim * haCell).toFixed(0), obsHa: +(obsN * haCell).toFixed(0),
    sorensen: +((2 * both) / (sim + obsN)).toFixed(3), jaccard: +(both / (sim + obsN - both)).toFixed(3),
    acierto: +(both / obsN).toFixed(3), // fracción del real que el modelo quema
    sobra: +(sim ? (sim - both) / sim : 0).toFixed(3), // fracción de lo simulado fuera del real
  };
}
// curva área-tiempo y mejor Sørensen
const curve = [];
let best = null;
for (let m = 30; m <= maxMin; m += 30) {
  const k = metrics(m); curve.push(k);
  if (!best || k.sorensen > best.sorensen) best = k;
}
const at = (h) => metrics(h * 60);
const report = {
  id, foco: { lat: +ignLat.toFixed(5), lon: +ignLon.toFixed(5), fuel: FUELS[fuel[ign.y * nx + ign.x]]?.name },
  r0: Object.fromEntries(Object.entries(FUELS).map(([k, v]) => [k, v.r0])), wf,
  obsHa: +(obsN * haCell).toFixed(0),
  en_4h30: at(4.53), en_8h: at(8), en_12h: at(12), en_24h: at(24),
  mejor: best,
  curva: curve.filter((_, i) => i % 2 === 1).map((k) => [k.h, k.simHa, k.sorensen]),
};
// combustible dentro del perímetro real
const fc = {}; for (let i = 0; i < obs.length; i++) if (obs[i]) fc[FUELS[fuel[i]]?.name || fuel[i]] = (fc[FUELS[fuel[i]]?.name || fuel[i]] || 0) + 1;
report.combustible_real = Object.fromEntries(Object.entries(fc).map(([k, v]) => [k, `${((100 * v) / obsN).toFixed(0)} %`]));

const tag = flag("--png");
if (tag) {
  // mapa: relieve sombreado + real (azul) + simulado (rojo) + coincidencia (naranja)
  const T = +flag("--at", best.h) * 60;
  const img = Buffer.alloc(nx * ny * 3);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const i = y * nx + x;
    const dzx = (elev[y * nx + Math.min(nx - 1, x + 1)] - elev[y * nx + Math.max(0, x - 1)]) / (2 * cell);
    const dzy = (elev[Math.min(ny - 1, y + 1) * nx + x] - elev[Math.max(0, y - 1) * nx + x]) / (2 * cell);
    let sh = 0.75 + 0.9 * (-dzx * 0.7 + dzy * 0.7) / Math.sqrt(1 + dzx * dzx + dzy * dzy);
    sh = Math.max(0.35, Math.min(1.1, sh));
    const c = FUELS[fuel[i]]?.color || [128, 128, 128];
    let col = c.map((v) => (v * 0.35 + 150 * 0.65) * sh);
    const s = t[i] <= T, o = obs[i];
    if (s && o) col = [245, 150, 30]; else if (s) col = [215, 40, 40]; else if (o) col = [40, 110, 230];
    img[3 * i] = Math.min(255, col[0]); img[3 * i + 1] = Math.min(255, col[1]); img[3 * i + 2] = Math.min(255, col[2]);
  }
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { // foco
    const i = (ign.y + dy) * nx + ign.x + dx; if (i >= 0 && i < nx * ny) img.set([255, 255, 255], 3 * i);
  }
  const ppm = path.join(OUT, `${tag}.ppm`);
  fs.writeFileSync(ppm, Buffer.concat([Buffer.from(`P6 ${nx} ${ny} 255\n`), img]));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", ppm, "-vf", "scale=934:934:flags=neighbor", path.join(OUT, `${tag}.png`)]);
  fs.unlinkSync(ppm);
  report.png = `${tag}.png @ ${T / 60} h`;
}
console.log(JSON.stringify(report, null, 1));
if (flag("--save")) fs.writeFileSync(path.join(OUT, `${flag("--save")}.json`), JSON.stringify(report, null, 1));
