// Núcleo de validación: carga un caso (malla + perímetro real) y evalúa el motor
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { simulate, prepareWeather, terrainWind, FUELS, CAL } from "../../site/sim.js";

export const here = path.dirname(fileURLToPath(import.meta.url));
export const D = path.join(here, "..", "datos");
export const OUT = path.join(here, "..", "resultados");
export { FUELS, CAL };

const BASE_CAL = { ...CAL };
const BASE_R0 = Object.fromEntries(Object.entries(FUELS).map(([k, v]) => [k, v.r0]));
export function setCal(cal = {}) {
  Object.assign(CAL, BASE_CAL, cal);
  for (const k in FUELS) FUELS[k].r0 = BASE_R0[k] * (cal.r0mul ?? 1);
  if (cal.r0) for (const [k, v] of Object.entries(cal.r0)) FUELS[k].r0 = v;
}

export function loadCase(id, perimFile) {
  const meta = JSON.parse(fs.readFileSync(path.join(D, `${id}_meta.json`)));
  const { spec, cell } = meta;
  const { nx, ny } = spec;
  const elev = new Float32Array(fs.readFileSync(path.join(D, `${id}_elev.f32`)).buffer.slice(0));
  const fuel = new Uint8Array(fs.readFileSync(path.join(D, `${id}_fuel.u8`)));
  const gj = JSON.parse(fs.readFileSync(perimFile));
  const rings = gj.geometry.coordinates;
  const obs = new Uint8Array(nx * ny);
  for (let y = 0; y < ny; y++) { // rasterizado par-impar por filas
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
  let obsN = 0; for (const v of obs) obsN += v;
  const toCell = (lat, lon) => ({ x: Math.floor((lon - spec.west) / spec.dLon), y: Math.floor((spec.north - lat) / spec.dLat) });
  const toLL = (c) => [+(spec.north - (c.y + 0.5) * spec.dLat).toFixed(5), +(spec.west + (c.x + 0.5) * spec.dLon).toFixed(5)];
  return { id, meta, spec, cell, nx, ny, grid: { nx, ny, cell, elev, fuel }, elev, fuel, obs, obsN, haCell: (cell * cell) / 1e4, toCell, toLL };
}

export function run(C, ign, cal, hours0) {
  setCal(cal);
  const hours = hours0 || C.meta.weather.hours;
  const maxMin = hours.length * 60;
  if (CAL.terrain && !C.terrain) C.terrain = terrainWind(C.grid); // depende solo del relieve: se calcula una vez
  return simulate(C.grid, prepareWeather(hours), [ign], { maxMin, terrain: CAL.terrain ? C.terrain : null });
}

export function metrics(C, t, T) {
  let sim = 0, both = 0;
  for (let i = 0; i < t.length; i++) if (t[i] <= T) { sim++; if (C.obs[i]) both++; }
  return {
    h: +(T / 60).toFixed(2), simHa: Math.round(sim * C.haCell),
    sorensen: +((2 * both) / (sim + C.obsN)).toFixed(3),
    acierto: +(both / C.obsN).toFixed(3), sobra: +(sim ? (sim - both) / sim : 0).toFixed(3),
  };
}
// tiempo (min) en que la simulación alcanza un área dada
export function timeToArea(C, t, ha) {
  const n = Math.round(ha / C.haCell);
  const a = Array.from(t).filter(Number.isFinite).sort((x, y) => x - y);
  return a.length >= n ? a[n - 1] : Infinity;
}

export function png(C, t, T, ign, file) {
  const { nx, ny, elev, fuel, obs, cell } = C;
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
  for (const pt of [].concat(ign)) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const i = (pt.y + dy) * nx + pt.x + dx; if (i >= 0 && i < nx * ny) img.set([255, 255, 255], 3 * i);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const ppm = path.join(OUT, `${file}.ppm`);
  fs.writeFileSync(ppm, Buffer.concat([Buffer.from(`P6 ${nx} ${ny} 255\n`), img]));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", ppm, "-vf", "scale=900:-1:flags=neighbor", path.join(OUT, `${file}.png`)]);
  fs.unlinkSync(ppm);
}
