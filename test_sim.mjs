// Prueba rápida del motor: terreno plano de pasto, viento del oeste 20 km/h
import { simulate, prepareWeather, ensemble } from "./site/sim.js";
const nx = 201, ny = 201, cell = 30;
const grid = { nx, ny, cell, fuel: new Uint8Array(nx * ny).fill(11), elev: new Float32Array(nx * ny) };
const hours = Array.from({ length: 6 }, () => ({ temp: 28, rh: 25, wind: 20, dir: 270, precip: 0 }));
let t0 = performance.now();
const t = simulate(grid, prepareWeather(hours), [{ x: 100, y: 100 }], { maxMin: 180 });
console.log("tiempo sim ms", (performance.now() - t0).toFixed(0));
const reach = (dx, dy) => { let k = 1; while (true) { const x = 100 + dx * k, y = 100 + dy * k; if (x < 0 || y < 0 || x >= nx || y >= ny || t[y * nx + x] > 180) return (k - 1) * cell; k++; } };
console.log("3 h: este (a favor)", reach(1, 0), "m · oeste (en contra)", reach(-1, 0), "m · norte", reach(0, -1), "m");
let burned = 0; for (const v of t) if (v <= 180) burned++;
console.log("área ha", (burned * cell * cell / 1e4).toFixed(1));
// pendiente: rampa que sube hacia el norte 20°
const g2 = { ...grid, elev: Float32Array.from({ length: nx * ny }, (_, i) => -Math.floor(i / nx) * cell * Math.tan(20 * Math.PI / 180)) };
const calm = hours.map((h) => ({ ...h, wind: 0 }));
const t2 = simulate(g2, prepareWeather(calm), [{ x: 100, y: 100 }], { maxMin: 180 });
const r2 = (dy) => { let k = 1; while (100 + dy * k >= 0 && 100 + dy * k < ny && t2[(100 + dy * k) * nx + 100] <= 180) k++; return (k - 1) * cell; };
console.log("sin viento, pendiente 20°: cuesta arriba", r2(-1), "m · cuesta abajo", r2(1), "m");
t0 = performance.now();
const c = ensemble(grid, hours, [{ x: 100, y: 100 }], 10, 180);
console.log("10 escenarios ms", (performance.now() - t0).toFixed(0), "celdas con p>0", c.filter((v) => v > 0).length);
// barrera de agua de una celda: no debe cruzarla
const g3 = { ...grid, fuel: Uint8Array.from({ length: nx * ny }, (_, i) => (i % nx) === 130 ? 1 : 11) };
const t3 = simulate(g3, prepareWeather(hours), [{ x: 100, y: 100 }], { maxMin: 360 });
let crossed = 0; for (let i = 0; i < t3.length; i++) if ((i % nx) > 130 && t3[i] < Infinity) crossed++;
console.log("celdas al otro lado de la barrera de agua:", crossed);
// lluvia de la hora 1 a la 3: no avanza y luego reanuda
const rainy = hours.map((h, k) => ({ ...h, precip: k >= 1 && k < 3 ? 2 : 0 }));
const t4 = simulate(grid, prepareWeather(rainy), [{ x: 100, y: 100 }], { maxMin: 360 });
const cnt = (lim) => t4.filter((v) => v <= lim).length;
console.log("celdas ardidas a 60/120/180/360 min con lluvia 60-180:", cnt(60), cnt(120), cnt(180), cnt(360));
