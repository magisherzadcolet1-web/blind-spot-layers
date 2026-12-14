// Experimento: ¿corregir el conjunto con los puntos de fuego del satélite (NASA FIRMS) mejora la predicción?
// Pont de Vilomara 17/07/2022. Conjunto de N escenarios (viento girado, fuerza, velocidad del fuego) ->
// se puntúa cada escenario según lo bien que explica los puntos VIIRS/MODIS de las primeras pasadas ->
// se comparan forma (a igual área) y ritmo antes y después de filtrar. Uso: node tools/asimilacion.mjs [N] [ventanaMin]
import fs from "node:fs";
import path from "node:path";
import { run, timeToArea, metrics, png, OUT, D } from "./valcore.mjs";
import { F, V02 } from "./viento.mjs";
import { perturbHours, rng } from "../../site/sim.js";

const N = +(process.argv[2] || 300), WIN = +(process.argv[3] || 180); // asimila pasadas hasta WIN min tras el inicio
const FI = +(process.argv[4] || 0), MODE = process.argv[5] || "huella"; // incendio 0/1/2 · puntuación "huella" o "precision"
const Fi = F[FI], C = Fi.C, H = C.meta.weather.hours;
const startUTC = Date.parse(C.meta.start + ":00+02:00"); // hora local CEST

// --- puntos FIRMS en la malla ---
const raw = path.join(D, "raw", "firms");
const pts = [];
for (const f of fs.readdirSync(raw).filter((f) => f.endsWith(".csv"))) {
  const L = fs.readFileSync(path.join(raw, f), "utf8").split("\n"); const hd = L[0].split(",");
  const ix = (k) => hd.indexOf(k);
  for (const l of L.slice(1)) {
    const c = l.split(","); if (c.length < 10) continue;
    const lat = +c[ix("latitude")], lon = +c[ix("longitude")];
    if (lat < C.spec.south || lat > C.spec.north || lon < C.spec.west || lon > C.spec.east) continue;
    const tt = c[ix("acq_time")].padStart(4, "0");
    const ms = Date.parse(`${c[ix("acq_date")]}T${tt.slice(0, 2)}:${tt.slice(2)}:00Z`);
    const min = (ms - startUTC) / 6e4; if (min < 0 || min > H.length * 60) continue;
    const cell = C.toCell(lat, lon), inst = c[ix("instrument")];
    if (process.env.SOLO_VIIRS && inst !== "VIIRS") continue;
    const size = Math.max(+c[ix("scan")], +c[ix("track")]) * 1000; // m del píxel
    pts.push({ ...cell, min: Math.round(min), sat: c[ix("satellite")], inst, rad: Math.ceil(size / 2 / C.cell), inside: !!C.obs[cell.y * C.nx + cell.x] });
  }
}
const passes = [...new Set(pts.map((p) => p.min))].sort((a, b) => a - b);
console.log("pasadas (min tras el inicio):", passes.map((m) => `${m}(${pts.filter((p) => p.min === m).length})`).join(" "));
console.log("puntos dentro del perímetro final:", pts.filter((p) => p.inside).length, "/", pts.length);
const use = passes.filter((m) => m <= WIN);

// huella acumulada de puntos hasta cada pasada usada (celdas a menos de medio píxel del centro)
const foot = use.map((m) => {
  const s = new Uint8Array(C.nx * C.ny);
  for (const p of pts) if (p.min <= m) for (let dy = -p.rad; dy <= p.rad; dy++) for (let dx = -p.rad; dx <= p.rad; dx++) {
    const x = p.x + dx, y = p.y + dy; if (x >= 0 && y >= 0 && x < C.nx && y < C.ny) s[y * C.nx + x] = 1;
  }
  let n = 0; for (const v of s) n += v;
  const ctr = pts.filter((p) => p.min <= m).map((p) => p.y * C.nx + p.x);
  console.log(`huella a ${m} min: ${Math.round(n * C.haCell)} ha (${ctr.length} puntos)`);
  return { m, s, n, ctr };
});

// --- conjunto ---
const r = rng(7), members = [];
const eqHa = C.obsN * C.haCell;
for (let k = 0; k < N; k++) {
  const shift = (r() * 2 - 1) * 45, speed = Math.exp(Math.log(0.5) + r() * Math.log(8)); // giro ±45°, velocidad ×0,5–4
  const hrs = (k === 0 ? H : perturbHours(H, r)).map((h) => ({ ...h, dir: (h.dir + (k === 0 ? 0 : shift) + 360) % 360 }));
  const cal = { ...V02, r0mul: k === 0 ? 1 : speed };
  const t = Float32Array.from(run(C, Fi.ign, cal, hrs));
  // puntuación: Sørensen entre lo quemado por el escenario y la huella de los puntos, media de las pasadas usadas
  let sc = 0;
  for (const f of foot) {
    let a = 0, both = 0;
    for (let i = 0; i < t.length; i++) if (t[i] <= f.m) { a++; if (f.s[i]) both++; }
    if (MODE === "huella") sc += (2 * both) / (a + f.n);
    else { // precisión: ¿quema el centro de cada punto (±5 celdas)? × ¿lo quemado cae dentro de la huella?
      let hit = 0;
      for (const c of f.ctr) { const cx = c % C.nx, cy = (c / C.nx) | 0; let ok = 0;
        for (let dy = -5; dy <= 5 && !ok; dy++) for (let dx = -5; dx <= 5; dx++) { const j = (cy + dy) * C.nx + cx + dx; if (j >= 0 && j < t.length && t[j] <= f.m) { ok = 1; break; } }
        hit += ok; }
      sc += (hit / f.ctr.length) * (a ? both / a : 0);
    }
  }
  sc /= foot.length;
  const te = timeToArea(C, t, eqHa);
  const forma = Number.isFinite(te) ? metrics(C, t, te).sorensen : 0;
  const ritmo = metrics(C, t, Fi.pace[0] * 60).simHa;
  members.push({ k, shift: k ? +shift.toFixed(1) : 0, speed: k ? +speed.toFixed(2) : 1, sc: +sc.toFixed(3), forma, ritmo, t, te });
  if (k % 50 === 0) process.stdout.write(`${k}/${N} `);
}
console.log();

function vote(list, file) { // mapa de mayoría: cada escenario cortado cuando quema el área real
  const cnt = new Uint16Array(C.nx * C.ny);
  for (const m of list) { const T = Number.isFinite(m.te) ? m.te : Infinity; for (let i = 0; i < cnt.length; i++) if (Number.isFinite(m.t[i]) && m.t[i] <= T) cnt[i]++; }
  // umbral: las celdas más votadas hasta igualar el área real (forma a igual área)
  const order = Array.from(cnt.keys()).filter((i) => cnt[i] > 0).sort((a, b) => cnt[b] - cnt[a]).slice(0, C.obsN);
  const sel = new Uint8Array(cnt.length); for (const i of order) sel[i] = 1;
  let both = 0; for (const i of order) if (C.obs[i]) both++;
  if (file) png(C, Float64Array.from(sel, (v) => (v ? 0 : Infinity)), 0, Fi.ign, file);
  return +((2 * both) / (order.length + C.obsN)).toFixed(3);
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const sorted = [...members].sort((a, b) => b.sc - a.sc);
const top = sorted.slice(0, Math.max(5, Math.round(N * 0.1)));
// correlación puntuación satélite ~ forma final (¿el satélite temprano sabe quién acierta?)
const corr = (() => { const xs = members.map((m) => m.sc), ys = members.map((m) => m.forma); const mx = xs.reduce((a, b) => a + b) / N, my = ys.reduce((a, b) => a + b) / N; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < N; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; } return +(sxy / Math.sqrt(sxx * syy)).toFixed(2); })();

const res = { incendio: Fi.name, modo: MODE,
  N, ventanaMin: WIN, pasadasUsadas: use, puntosUsados: pts.filter((p) => p.min <= WIN).length,
  base: { forma: members[0].forma, ritmoHa: members[0].ritmo },
  conjuntoSinFiltrar: { formaMapa: vote(members, `${C.id}_asim_antes`), formaMediana: med(members.map((m) => m.forma)), ritmoMediana: med(members.map((m) => m.ritmo)) },
  conjuntoFiltrado: { n: top.length, formaMapa: vote(top, `${C.id}_asim_despues_${MODE}`), formaMediana: med(top.map((m) => m.forma)), ritmoMediana: med(top.map((m) => m.ritmo)), giroMediana: med(top.map((m) => m.shift)), velocidadMediana: med(top.map((m) => m.speed)) },
  mejorPorSatelite: { forma: sorted[0].forma, giro: sorted[0].shift, velocidad: sorted[0].speed, ritmoHa: sorted[0].ritmo },
  techo_mejorPosible: Math.max(...members.map((m) => m.forma)),
  correlacionSateliteForma: corr,
  ritmoReal: { h: Fi.pace[0], ha: Fi.pace[1] },
};
console.log(JSON.stringify(res, null, 1));
fs.writeFileSync(path.join(OUT, `${C.id}_asimilacion_${WIN}_${MODE}${process.env.SOLO_VIIRS ? "_viirs" : ""}.json`), JSON.stringify(res, null, 1));
