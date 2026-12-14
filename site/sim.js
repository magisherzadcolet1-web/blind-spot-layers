// Motor de propagación (sin dependencias del navegador). v0.2.1: calibrado con 2 incendios reales de 2022 (meteo con la hora corregida); viento ajustado al relieve opcional
// Tiempo mínimo de llegada sobre malla con 16 vecinos y meteo horaria.

// Clases de Esri Sentinel-2 Land Cover -> combustible
// 1 agua, 2 árboles, 4 vegetación inundada, 5 cultivos, 7 urbano, 8 suelo desnudo,
// 9 nieve/hielo, 10 nubes, 11 pastizal/matorral (rangeland)
export const FUELS = {
  1: { name: "Agua", r0: 0, mx: 1, color: [70, 130, 200] },
  2: { name: "Bosque", r0: 4.0, mx: 0.25, color: [30, 110, 50] },
  4: { name: "Veg. inundada", r0: 0.5, mx: 0.4, color: [100, 160, 140] },
  5: { name: "Cultivo", r0: 0.5, mx: 0.15, color: [220, 200, 90] },
  7: { name: "Urbano", r0: 0.3, mx: 0.25, color: [180, 70, 70] },
  8: { name: "Suelo desnudo", r0: 0, mx: 1, color: [190, 175, 150] },
  9: { name: "Nieve/hielo", r0: 0, mx: 1, color: [240, 240, 250] },
  10: { name: "Nubes (sin dato)", r0: 4.0, mx: 0.2, color: [200, 200, 200] },
  11: { name: "Pasto/matorral", r0: 6.0, mx: 0.2, color: [170, 190, 100] },
};
// r0: velocidad (m/min) sin viento, sin pendiente y con combustible seco (amortiguación = 1)

// Parámetros de calibración v0.2 (Pont de Vilomara + Baldomar 2022). v0.1 era: windK 0.1, crown 1, cultivo r0 4
export const CAL = {
  gustW: 0,        // peso de las rachas: viento efectivo = medio + gustW·(racha − medio)
  windK: 0.07,     // sensibilidad al viento del factor de cabeza: exp(windK·U km/h)
  crown: 2,        // multiplicador de fuego de copas en bosque
  crownCrit: 8,    // velocidad de cabeza en superficie (m/min) a partir de la que hay copas
  dirShift: 0,     // giro del viento (grados) para análisis de sensibilidad
  // viento ajustado al relieve (v0.3, ver terrainWind)
  terrain: 0,      // 1 = activar. Probado con 3 incendios (16/11): no mejora (ver validacion/VIENTO.md), así que va apagado
  chan: 0.4,       // fuerza de la canalización por valles (0–1)
  gamma: 0.5,      // pesos de pendiente y curvatura de MicroMet (Liston y Elder 2006)
};

// Humedad de equilibrio del combustible fino muerto (Simard 1968), T en °C, HR en %
export function emc(tC, rh) {
  const tF = tC * 9 / 5 + 32;
  let m;
  if (rh < 10) m = 0.03229 + 0.281073 * rh - 0.000578 * rh * tF;
  else if (rh < 50) m = 2.22749 + 0.160107 * rh - 0.01478 * tF;
  else m = 21.0606 + 0.005565 * rh * rh - 0.00035 * rh * tF - 0.483199 * rh;
  return Math.max(0.02, m / 100);
}

// Amortiguación por humedad de Rothermel
export function moistureDamping(m, mx) {
  const r = Math.min(1, m / mx);
  return Math.max(0, 1 - 2.59 * r + 5.11 * r * r - 3.52 * r * r * r);
}

// Relación longitud/anchura de la elipse (Anderson 1983 en la forma de FARSITE, viento a media llama en m/s)
export function lengthToBreadth(uKmh) {
  const ms = uKmh / 3.6;
  const lb = 0.936 * Math.exp(0.2566 * ms) + 0.461 * Math.exp(-0.1548 * ms) - 0.397;
  return Math.min(8, Math.max(1, lb));
}

// Prepara cada hora: humedad del combustible, factor de cabeza, excentricidad y dirección de avance
export function prepareWeather(hours) {
  let wet = 0;
  return hours.map((h) => {
    wet = wet * Math.exp(-1 / 8) + Math.min(0.35, 0.1 * (h.precip || 0));
    wet = Math.min(0.35, wet);
    const m = emc(h.temp, h.rh) + wet;
    const u = h.wind + CAL.gustW * Math.max(0, (h.gust ?? h.wind) - h.wind); // km/h a 10 m
    const uMid = u * 0.4; // reducción a media llama (aprox. para vegetación abierta/mixta)
    const head = Math.min(60, Math.exp(CAL.windK * u)); // factor de cabeza (empírico, calibración inicial v0.1)
    const lb = lengthToBreadth(uMid);
    const e = Math.sqrt(1 - 1 / (lb * lb));
    // dirección hacia donde va el fuego (el viento meteo indica de dónde viene)
    const toRad = ((h.dir + CAL.dirShift + 180) % 360) * Math.PI / 180; // rumbo desde el norte, horario
    return { ...h, m, u, head, e, sx: Math.sin(toRad), sy: Math.cos(toRad), raining: (h.precip || 0) >= 0.5 };
  });
}

// Velocidad de propagación (m/min) en una dirección dada por un vector unitario (ux este, uy norte)
export function rosDir(fuel, w, ux, uy, tanSlope) {
  const f = FUELS[fuel] || FUELS[11];
  if (f.r0 <= 0 || w.raining) return 0;
  const damp = moistureDamping(w.m, f.mx);
  if (damp <= 0) return 0;
  const cos = ux * w.sx + uy * w.sy;
  const head = f.r0 * damp * w.head;
  // foco en la parte trasera de la elipse
  let r = head * (1 - w.e) / (1 - w.e * cos);
  // sin viento la elipse degenera en círculo con r = r0*damp
  r = Math.max(r, f.r0 * damp * (1 - w.e) / (1 + w.e));
  // paso a fuego de copas en bosque: acelera la cabeza y los flancos delanteros, no la cola
  if (fuel === 2 && head > CAL.crownCrit) r *= 1 + (CAL.crown - 1) * Math.max(0, cos);
  // pendiente (McArthur): ×2 cada 10° subiendo, ÷2 bajando
  const slopeDeg = Math.atan(tanSlope) * 180 / Math.PI;
  const fs = Math.min(8, Math.max(0.3, Math.exp(0.0693 * slopeDeg)));
  return r * fs;
}

// ---------- Viento ajustado al relieve ----------
// Modelo diagnóstico sencillo (sin resolver la dinámica como WindNinja):
//  1) Canalización: dentro de un valle el viento se desvía hacia el eje del valle y pierde la componente que lo cruza.
//     Valle = celda más baja que su entorno de ~2 km; eje = curvas de nivel del relieve suavizado a ~1 km.
//  2) MicroMet (Liston y Elder 2006): acelera en crestas y laderas de barlovento, frena a sotavento y en hondonadas,
//     y desvía el viento a lo largo de las laderas: W = 1 + γs·Ωs + γc·Ωc ; θd = −0,5·Ωs·sin(2(aspecto − θ)).
function boxBlur(src, nx, ny, r, passes = 3) {
  let a = Float32Array.from(src), b = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < ny; y++) { // horizontal
      let acc = 0, n = 0; const o = y * nx;
      for (let x = -r; x < nx; x++) {
        const xa = x + r, xr = x - r - 1;
        if (xa < nx) { acc += a[o + xa]; n++; }
        if (xr >= 0) { acc -= a[o + xr]; n--; }
        if (x >= 0) b[o + x] = acc / n;
      }
    }
    for (let x = 0; x < nx; x++) { // vertical
      let acc = 0, n = 0;
      for (let y = -r; y < ny; y++) {
        const ya = y + r, yr = y - r - 1;
        if (ya < ny) { acc += b[ya * nx + x]; n++; }
        if (yr >= 0) { acc -= b[yr * nx + x]; n--; }
        if (y >= 0) a[y * nx + x] = acc / n;
      }
    }
  }
  return a;
}
function gradient(z, nx, ny, cell, x, y) {
  const xl = Math.max(0, x - 1), xr = Math.min(nx - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(ny - 1, y + 1);
  const gx = (z[y * nx + xr] - z[y * nx + xl]) / ((xr - xl) * cell); // hacia el este
  const gy = (z[yu * nx + x] - z[yd * nx + x]) / ((yd - yu) * cell); // hacia el norte
  return [gx, gy];
}
/** Precalcula por celda los rasgos del relieve que modifican el viento. */
export function terrainWind(grid) {
  const { nx, ny, cell, elev } = grid, N = nx * ny;
  const cells = (m) => Math.max(1, Math.round(m / cell / 2)); // 3 pasadas de caja de radio r ≈ gaussiana de σ ≈ r
  const zS = boxBlur(elev, nx, ny, cells(150));   // relieve local (laderas)
  const zM = boxBlur(elev, nx, ny, cells(1000));  // forma de los valles
  const zL = boxBlur(elev, nx, ny, cells(2500));  // entorno regional
  const ax = new Float32Array(N), ay = new Float32Array(N), ch = new Float32Array(N);
  const gx = new Float32Array(N), gy = new Float32Array(N), curv = new Float32Array(N);
  const eta = Math.max(1, Math.round(300 / cell)); // escala de curvatura de MicroMet ≈ 300 m
  let cMax = 1e-9, sMax = 1e-9;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const i = y * nx + x;
    // canalización
    const [mx, my] = gradient(zM, nx, ny, cell, x, y);
    const sm = Math.hypot(mx, my);
    if (sm > 1e-6) { ax[i] = -my / sm; ay[i] = mx / sm; } // dirección de las curvas de nivel
    const depth = Math.min(1, Math.max(0, (zL[i] - zS[i]) / 150)); // hasta 150 m por debajo del entorno
    ch[i] = depth * Math.min(1, sm / 0.08); // valle marcado y con laderas (no llanura)
    // MicroMet
    const [sx, sy] = gradient(zS, nx, ny, cell, x, y);
    gx[i] = sx; gy[i] = sy; sMax = Math.max(sMax, Math.hypot(sx, sy));
    const z = (xx, yy) => zS[Math.min(ny - 1, Math.max(0, yy)) * nx + Math.min(nx - 1, Math.max(0, xx))];
    const d2 = eta * Math.SQRT2 * cell, d1 = eta * cell, h = zS[i];
    const c = ((h - (z(x - eta, y) + z(x + eta, y)) / 2) / (2 * d1) + (h - (z(x, y - eta) + z(x, y + eta)) / 2) / (2 * d1)
      + (h - (z(x - eta, y - eta) + z(x + eta, y + eta)) / 2) / (2 * d2) + (h - (z(x - eta, y + eta) + z(x + eta, y - eta)) / 2) / (2 * d2)) / 4;
    curv[i] = c; cMax = Math.max(cMax, Math.abs(c));
  }
  for (let i = 0; i < N; i++) curv[i] /= 2 * cMax; // Ωc en [−0,5, 0,5]
  return { ax, ay, ch, gx, gy, curv, bMax: Math.atan(sMax) };
}
/** Viento local en la celda i a partir del viento meteo w (km/h y vector hacia donde sopla). Devuelve [u, sx, sy]. */
export function localWind(T, i, w) {
  let sx = w.sx, sy = w.sy, mult = 1;
  // 1) canalización
  const c = CAL.chan * T.ch[i];
  if (c > 0) {
    let a = sx * T.ax[i] + sy * T.ay[i];
    const nxv = -T.ay[i], nyv = T.ax[i], n = sx * nxv + sy * nyv;
    const vx = a * T.ax[i] + (1 - c) * n * nxv, vy = a * T.ay[i] + (1 - c) * n * nyv;
    const m = Math.hypot(vx, vy);
    if (m > 1e-6) { sx = vx / m; sy = vy / m; }
    mult *= Math.max(0.3, m); // viento que cruza un valle cerrado pierde fuerza
  }
  // 2) MicroMet con la dirección ya canalizada
  const g = CAL.gamma, gxv = T.gx[i], gyv = T.gy[i], sl = Math.hypot(gxv, gyv);
  if (g > 0) {
    // Ωs = β·cos(θ − ξ): ángulo de la pendiente proyectado en la dirección del viento (positivo si el viento sube),
    // escalado a [−0,5, 0,5] con la pendiente máxima de la zona
    const os = sl > 1e-6 ? 0.5 * Math.atan(sl) * ((gxv * sx + gyv * sy) / sl) / T.bMax : 0;
    mult *= Math.max(0.3, 1 + g * os + g * T.curv[i]); // la curvatura actúa aunque la pendiente sea nula (crestas)
    // desvío (ec. 18): θd = −0,5·Ωs·sin(2(ξ − θ)), ξ = aspecto (dirección ladera abajo), con Ωs con signo
    const asp = Math.atan2(-gxv, -gyv), th = Math.atan2(sx, sy);
    const d = sl > 1e-6 ? -0.5 * os * Math.sin(2 * (asp - th)) : 0;
    const ca = Math.cos(d), sa = Math.sin(d);
    [sx, sy] = [sx * ca + sy * sa, -sx * sa + sy * ca];
  }
  return [w.u * mult, sx, sy];
}
const _lw = { m: 0, head: 1, e: 0, sx: 0, sy: 0, raining: false };
function localWeather(T, i, w, out) {
  const [u, sx, sy] = localWind(T, i, w);
  out.m = w.m; out.raining = w.raining; out.sx = sx; out.sy = sy;
  out.head = Math.min(60, Math.exp(CAL.windK * u));
  const lb = lengthToBreadth(u * 0.4);
  out.e = Math.sqrt(1 - 1 / (lb * lb));
  return out;
}

// Montículo binario mínimo
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, topV = v[0], topK = k[0];
    const lk = k.pop(), lv = v.pop(), n = k.length;
    if (n > 0) {
      let i = 0;
      while (true) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return [topK, topV];
  }
}

const NEIGH = [];
for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if ((ax || ay) && (Math.max(ax, ay) === 1 || ax + ay === 3)) NEIGH.push([dx, dy]);
}
// 8 vecinos inmediatos + 8 saltos de caballo = 16

/**
 * grid: { nx, ny, cell (m), fuel: Uint8Array, elev: Float32Array } (fila 0 = norte)
 * weather: salida de prepareWeather (una entrada por hora desde t=0)
 * ign: [{x, y}] celdas de ignición
 * opts: { maxMin, weather }
 * Devuelve Float64Array con minuto de llegada (Infinity si no arde)
 */
export function simulate(grid, weather, ign, opts = {}) {
  const { nx, ny, cell, fuel, elev } = grid;
  const W = opts.weather || weather;
  const maxMin = opts.maxMin ?? W.length * 60;
  const lastH = W.length - 1;
  const T = opts.terrain === undefined ? (CAL.terrain ? terrainWind(grid) : null) : opts.terrain;
  const wa = { ..._lw }, wb = { ..._lw };
  const t = new Float64Array(nx * ny).fill(Infinity);
  const done = new Uint8Array(nx * ny);
  const burnable = new Uint8Array(nx * ny);
  for (let i = 0; i < burnable.length; i++) burnable[i] = (FUELS[fuel[i]]?.r0 ?? 0) > 0 ? 1 : 0;
  const heap = new Heap();
  for (const p of ign) { const i = p.y * nx + p.x; t[i] = 0; heap.push(0, i); }

  // Recorre la arista integrando la meteo hora a hora; con lluvia (velocidad 0) espera a la hora siguiente
  function travel(t0, i, j, fi, fj, ux, uy, tan, dist) {
    let tc = t0, rem = dist;
    while (tc < maxMin) {
      const h = Math.min(lastH, Math.floor(tc / 60));
      const tEnd = h < lastH ? (h + 1) * 60 : maxMin;
      const w = W[h];
      const ra = rosDir(fi, T ? localWeather(T, i, w, wa) : w, ux, uy, tan), rb = rosDir(fj, T ? localWeather(T, j, w, wb) : w, ux, uy, tan);
      if (ra > 0.001 && rb > 0.001) {
        const r = 2 / (1 / ra + 1 / rb); // media armónica = mitad del camino en cada celda
        const need = rem / r;
        if (tc + need <= tEnd) return tc + need;
        rem -= r * (tEnd - tc);
      }
      tc = tEnd;
    }
    return Infinity;
  }

  while (heap.size) {
    const [ti, i] = heap.pop();
    if (done[i] || ti > t[i]) continue;
    done[i] = 1;
    if (ti > maxMin) break;
    const x = i % nx, y = (i / nx) | 0;
    for (const [dx, dy] of NEIGH) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) continue;
      const j = yy * nx + xx;
      if (done[j] || !burnable[j]) continue;
      const ax = Math.abs(dx), ay = Math.abs(dy);
      // no atravesar barreras sin combustible (agua, roca, carreteras anchas…)
      if (ax === 1 && ay === 1 && !burnable[y * nx + xx] && !burnable[yy * nx + x]) continue;
      if (ax + ay === 3) {
        const sx = Math.sign(dx), sy = Math.sign(dy);
        const m1 = ax === 2 ? y * nx + (x + sx) : (y + sy) * nx + x; // celda recta intermedia
        const m2 = ax === 2 ? yy * nx + (x + sx) : (y + sy) * nx + xx; // celda diagonal intermedia
        if (!burnable[m1] || !burnable[m2]) continue;
      }
      const len = Math.hypot(dx, dy), dist = cell * len;
      const ux = dx / len, uy = -dy / len; // la fila crece hacia el sur
      const tan = (elev[j] - elev[i]) / dist;
      const tt = travel(ti, i, j, fuel[i], fuel[j], ux, uy, tan, dist);
      if (tt < t[j]) { t[j] = tt; heap.push(tt, j); }
    }
  }
  return t;
}

// Generador pseudoaleatorio reproducible
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()); }

// Escenario perturbado: viento ±20 % y deriva lenta de dirección (±8° por hora), humedad ±15 %
export function perturbHours(rawHours, r) {
  let a = 0, b = 0;
  const sMul = Math.exp(0.2 * gauss(r)), rhMul = 1 + 0.15 * gauss(r);
  return rawHours.map((h) => {
    a = 0.8 * a + 0.6 * gauss(r) * 8;
    b = 0.8 * b + 0.6 * gauss(r) * 0.1;
    return { ...h, wind: Math.max(0, h.wind * sMul * (1 + b)), dir: (h.dir + a + 360) % 360, rh: Math.min(100, Math.max(3, h.rh * rhMul)) };
  });
}

// Conjunto de escenarios -> nº de escenarios en que arde cada celda
export function ensemble(grid, rawHours, ign, n, maxMin, seed = 1) {
  const r = rng(seed);
  const count = new Uint16Array(grid.nx * grid.ny);
  for (let k = 0; k < n; k++) {
    const t = simulate(grid, prepareWeather(perturbHours(rawHours, r)), ign, { maxMin });
    for (let i = 0; i < t.length; i++) if (t[i] <= maxMin) count[i]++;
  }
  return count;
}
