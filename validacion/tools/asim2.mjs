// Prueba con incendios NUEVOS (no usados para calibrar): ¿filtrar el conjunto con los puntos FIRMS de las primeras horas
// mejora la forma Y el ritmo? Uso: node tools/asim2.mjs <id> [WIN=180] [huella=hull|pix] [N=300]
// Casos en datos/casos.json: { id: { file, start, ign:[lat,lon]|null, pace:[[h,ha],...], name } }
import fs from "node:fs";
import path from "node:path";
import { loadCase, run, timeToArea, metrics, png, OUT, D } from "./valcore.mjs";
import { perturbHours, rng } from "../../site/sim.js";

const V02 = { windK: 0.07, crown: 2, crownCrit: 8, r0: { 5: 0.5 }, terrain: 0 };
const [id, WINs = "180", FOOT = "hull", Ns = "300"] = process.argv.slice(2);
const WIN = +WINs, N = +Ns;
const K = JSON.parse(fs.readFileSync(path.join(D, "casos.json")))[id];
const C = loadCase(id, path.join(D, K.file));
const H = C.meta.weather.hours;
const startUTC = Date.parse(C.meta.start + ":00" + (K.tz || "+02:00"));

// --- puntos FIRMS de la malla y la ventana del incendio ---
const raw = path.join(D, "raw", "firms"), pts = [];
for (const f of fs.readdirSync(raw).filter((f) => f.endsWith(".csv"))) {
  const L = fs.readFileSync(path.join(raw, f), "utf8").split("\n"), hd = L[0].split(","), ix = (k) => hd.indexOf(k);
  for (const l of L.slice(1)) {
    const c = l.split(","); if (c.length < 10) continue;
    const lat = +c[ix("latitude")], lon = +c[ix("longitude")];
    if (lat < C.spec.south || lat > C.spec.north || lon < C.spec.west || lon > C.spec.east) continue;
    const tt = c[ix("acq_time")].padStart(4, "0");
    const min = (Date.parse(`${c[ix("acq_date")]}T${tt.slice(0, 2)}:${tt.slice(2)}:00Z`) - startUTC) / 6e4;
    if (min < -30 || min > H.length * 60) continue; // admite pasadas hasta 30 min antes de la hora de prensa
    const cell = C.toCell(lat, lon), size = Math.max(+c[ix("scan")], +c[ix("track")]) * 1000;
    pts.push({ ...cell, min: Math.max(0, Math.round(min)), inst: c[ix("instrument")], rad: Math.ceil(size / 2 / C.cell), inside: !!C.obs[cell.y * C.nx + cell.x] });
  }
}
// quedarse con los puntos cercanos al perímetro (descarta otros incendios de la malla): a menos de 1,5 km de una celda quemada
const near = (p) => { const R = Math.ceil(1500 / C.cell); for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) { const x = p.x + dx, y = p.y + dy; if (x >= 0 && y >= 0 && x < C.nx && y < C.ny && C.obs[y * C.nx + x]) return true; } return false; };
const P = pts.filter(near);
const passes = [...new Set(P.map((p) => p.min))].sort((a, b) => a - b);
const use = passes.filter((m) => m <= WIN);
const log = (...a) => process.stderr.write(a.join(" ") + "\n");
log(`${K.name}: pasadas`, passes.map((m) => `${m}(${P.filter((p) => p.min === m).length})`).join(" "), `| dentro ${P.filter((p) => p.inside).length}/${P.length}`);

// foco: el de prensa si hay coordenadas; si no, el centro de los puntos de la primera pasada. Se lleva a la celda quemada más cercana.
function nearestBurned(v) { let b, dm = Infinity; for (let y = 0; y < C.ny; y++) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) { const d = (x - v.x) ** 2 + (y - v.y) ** 2; if (d < dm) { dm = d; b = { x, y }; } } return b; }
let ignSrc = "prensa", v;
if (K.ign) v = C.toCell(K.ign[0], K.ign[1]);
else { const f = P.filter((p) => p.min === passes[0]); v = { x: Math.round(f.reduce((s, p) => s + p.x, 0) / f.length), y: Math.round(f.reduce((s, p) => s + p.y, 0) / f.length) }; ignSrc = "satélite"; }
const ign = nearestBurned(v);

// huella observada en cada pasada usada: "pix" = cuadrado de medio píxel alrededor de cada punto (se infla);
// "hull" = envolvente convexa de los centros de los puntos + 2 celdas (no se infla; con 1-2 puntos, un disco de 200 m)
function hull(ps) {
  const a = [...ps].sort((p, q) => p.x - q.x || p.y - q.y); if (a.length < 3) return a;
  const cr = (o, p, q) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x), lo = [], up = [];
  for (const p of a) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (const p of a.reverse()) { while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const foot = use.map((m) => {
  const ps = P.filter((p) => p.min <= m), s = new Uint8Array(C.nx * C.ny);
  const mark = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < C.nx && Y < C.ny && dx * dx + dy * dy <= r * r) s[Y * C.nx + X] = 1; } };
  if (FOOT === "pix") for (const p of ps) mark(p.x, p.y, p.rad);
  else {
    const h = hull(ps);
    if (h.length >= 3) {
      const xs = h.map((p) => p.x), ys = h.map((p) => p.y);
      for (let y = Math.min(...ys); y <= Math.max(...ys); y++) for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
        let ok = true; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; if ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) < 0) { ok = false; break; } }
        if (ok) s[y * C.nx + x] = 1;
      }
      for (const p of h) mark(p.x, p.y, 2);
    } else for (const p of ps) mark(p.x, p.y, Math.round(200 / C.cell));
  }
  let n = 0; for (const q of s) n += q;
  return { m, s, n, ctr: ps.map((p) => p.y * C.nx + p.x) };
});
foot.forEach((f) => log(`  huella ${FOOT} a ${f.m} min: ${Math.round(f.n * C.haCell)} ha (${f.ctr.length} puntos)`));

// --- conjunto ---
const r = rng(7), M = [], eqHa = C.obsN * C.haCell;
const pace = K.pace || [];
for (let k = 0; k < N; k++) {
  const shift = (r() * 2 - 1) * 45, speed = Math.exp(Math.log(0.25) + r() * Math.log(16)); // giro ±45°, velocidad ×0,25–4
  const hrs = (k === 0 ? H : perturbHours(H, r)).map((h) => ({ ...h, dir: (h.dir + (k === 0 ? 0 : shift) + 360) % 360 }));
  const t = Float32Array.from(run(C, ign, { ...V02, r0mul: k === 0 ? 1 : speed }, hrs));
  let sc = 0;
  for (const f of foot) { // ¿quema el centro de cada punto (±5 celdas)? × ¿lo quemado cae dentro de la huella?
    let a = 0, both = 0; for (let i = 0; i < t.length; i++) if (t[i] <= f.m) { a++; if (f.s[i]) both++; }
    let hit = 0;
    for (const c of f.ctr) { const cx = c % C.nx, cy = (c / C.nx) | 0; let ok = 0;
      for (let dy = -5; dy <= 5 && !ok; dy++) for (let dx = -5; dx <= 5; dx++) { const j = (cy + dy) * C.nx + cx + dx; if (j >= 0 && j < t.length && t[j] <= f.m) { ok = 1; break; } }
      hit += ok; }
    sc += (hit / f.ctr.length) * (a ? both / a : 0);
  }
  sc = foot.length ? sc / foot.length : 0;
  const te = timeToArea(C, t, eqHa);
  const forma = Number.isFinite(te) ? metrics(C, t, te).sorensen : 0;
  const ritmo = pace.map(([h]) => metrics(C, t, h * 60).simHa);
  M.push({ k, shift: k ? +shift.toFixed(1) : 0, speed: k ? +speed.toFixed(2) : 1, sc, forma, ritmo, t, te });
}

function vote(list, file) {
  const cnt = new Uint16Array(C.nx * C.ny);
  for (const m of list) { const T = Number.isFinite(m.te) ? m.te : Infinity; for (let i = 0; i < cnt.length; i++) if (Number.isFinite(m.t[i]) && m.t[i] <= T) cnt[i]++; }
  const order = Array.from(cnt.keys()).filter((i) => cnt[i] > 0).sort((a, b) => cnt[b] - cnt[a]).slice(0, C.obsN);
  const sel = new Uint8Array(cnt.length); for (const i of order) sel[i] = 1;
  let both = 0; for (const i of order) if (C.obs[i]) both++;
  if (file) png(C, Float64Array.from(sel, (q) => (q ? 0 : Infinity)), 0, ign, file);
  return +((2 * both) / (order.length + C.obsN)).toFixed(3);
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
// error de ritmo: media del |log(sim/real)| en las cifras de prensa (0 = perfecto; 0,69 = ×2)
const lerr = (m) => pace.length ? pace.reduce((s, [, ha], j) => s + Math.abs(Math.log(Math.max(1, m.ritmo[j]) / ha)), 0) / pace.length : null;
const top = [...M].sort((a, b) => b.sc - a.sc).slice(0, Math.max(5, Math.round(N * 0.1)));
const res = {
  id, incendio: K.name, huella: FOOT, ventanaMin: WIN, foco: ignSrc, pasadas: use, puntos: P.filter((p) => p.min <= WIN).length,
  base: { forma: +M[0].forma.toFixed(3), errRitmo: lerr(M[0]) },
  sinFiltrar: { formaMapa: vote(M, process.env.PNG_SIN ? `${id}_asim2_${FOOT}_sinfiltrar` : null), formaMediana: +med(M.map((m) => m.forma)).toFixed(3), errRitmoMediana: med(M.map(lerr)) },
  filtrado: use.length ? { formaMapa: vote(top, `${id}_asim2_${FOOT}`), formaMediana: +med(top.map((m) => m.forma)).toFixed(3), errRitmoMediana: med(top.map(lerr)), giro: med(top.map((m) => m.shift)), velocidad: med(top.map((m) => m.speed)) } : null,
  techo: +Math.max(...M.map((m) => m.forma)).toFixed(3), pace,
};
fs.writeFileSync(path.join(OUT, `${id}_asim2_${WIN}_${FOOT}.json`), JSON.stringify(res, null, 1));
console.log(JSON.stringify(res));
