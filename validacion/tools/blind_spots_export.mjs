// Exports the static data for site/blind-spots.html (layer comparison demo).
// For each fire and snapshot time it computes, on the 30 m case grid:
//   official = final Generalitat perimeter (mapped after the fire, NOT the extent at that hour)
//   satellite = union of VIIRS detection footprints acquired up to that time (scan x track km, axis-aligned approx.)
//   model    = cells burned by the calibrated v0.2.1 single run up to that time
// and the area (ha) of each agree/disagree combination. Usage: node validacion/tools/blind_spots_export.mjs
import fs from "node:fs";
import path from "node:path";
import { loadCase, run, metrics, OUT, D, here } from "./valcore.mjs";

const SITE = path.join(here, "..", "..", "site", "blind-spots");
const top = JSON.parse(fs.readFileSync(path.join(OUT, "calibracion_conjunta.json"))).top[0].cal;
const CAL = { ...top, r0: { 5: top.cropR0 * top.r0mul } }; // same parameters as calibrar2.mjs / prueba_ciega2.mjs

function nearestBurned(C, lat, lon) {
  const v = C.toCell(lat, lon); let best, dmin = Infinity;
  for (let y = 0; y < C.ny; y++) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) {
    const d = (x - v.x) ** 2 + (y - v.y) ** 2; if (d < dmin) { dmin = d; best = { x, y }; }
  }
  return best;
}
function southmost(C) { for (let y = C.ny - 1; y >= 0; y--) for (let x = 0; x < C.nx; x++) if (C.obs[y * C.nx + x]) return { x, y }; }

const FIRES = [
  { id: "pv22", file: "pont_vilomara_2022.geojson", name: "Pont de Vilomara", date: "17 July 2022", role: "calibration fire",
    ign: (C) => southmost(C), ignNote: "southernmost burned cell of the official final perimeter (uses the answer)",
    snaps: [{ min: Math.round(4.53 * 60), why: "press report: 977 ha at 17:32" }, { min: null, why: "after the night VIIRS overpasses" }] },
  { id: "cor22", file: "corbera_2022.geojson", name: "Corbera d'Ebre", date: "15 June 2022", role: "blind parameter test",
    ign: (C) => nearestBurned(C, 41.1110824, 0.5320719), ignNote: "burned cell nearest to “les Camposines”, 3.4 km from the place named in the press (uses the answer)",
    snaps: [{ min: 6 * 60, why: "press report: about 250 ha at 21:00" }, { min: null, why: "after the night VIIRS overpasses" }] },
];

function firms(C) {
  const startUTC = Date.parse(C.meta.start + ":00+02:00"); // local time CEST, as in asimilacion.mjs
  const raw = path.join(D, "raw", "firms"), pts = [];
  for (const f of fs.readdirSync(raw).filter((f) => f.endsWith(".csv"))) {
    const L = fs.readFileSync(path.join(raw, f), "utf8").trim().split(/\r?\n/); const hd = L[0].split(","); const ix = (k) => hd.indexOf(k);
    for (const l of L.slice(1)) {
      const c = l.split(","); if (c.length < 10) continue;
      const lat = +c[ix("latitude")], lon = +c[ix("longitude")];
      if (lat < C.spec.south || lat > C.spec.north || lon < C.spec.west || lon > C.spec.east) continue;
      const tt = c[ix("acq_time")].padStart(4, "0");
      const ms = Date.parse(`${c[ix("acq_date")]}T${tt.slice(0, 2)}:${tt.slice(2)}:00Z`);
      const min = Math.round((ms - startUTC) / 6e4); if (min < 0 || min > C.meta.weather.hours.length * 60) continue;
      pts.push({ lat, lon, min, utc: new Date(ms).toISOString().slice(0, 16) + "Z", inst: c[ix("instrument")], sat: c[ix("satellite")],
        scan: +c[ix("scan")], track: +c[ix("track")], conf: c[ix("confidence")], frp: +c[ix("frp")] });
    }
  }
  return pts.sort((a, b) => a.min - b.min);
}

// footprint rectangle (scan along longitude, track along latitude) in degrees
const rect = (p) => { const hLat = (p.track * 500) / 111320, hLon = (p.scan * 500) / (111320 * Math.cos((p.lat * Math.PI) / 180)); return [p.lat - hLat, p.lat + hLat, p.lon - hLon, p.lon + hLon]; };
const localTime = (C, min) => { const d = new Date(Date.parse(C.meta.start + ":00Z") + min * 6e4); return d.toISOString().slice(0, 16).replace("T", " "); };

const out = { generated: new Date().toISOString().slice(0, 10), model: "v0.2.1 single run, calibrated parameters", params: top, fires: [] };
for (const F of FIRES) {
  const C = loadCase(F.id, path.join(D, F.file));
  const ign = F.ign(C);
  const t = run(C, ign, CAL);
  const pts = firms(C);
  const viirs = pts.filter((p) => p.inst === "VIIRS");
  const passes = [...new Set(viirs.map((p) => p.min))];
  const N = C.nx * C.ny, ha = C.haCell;
  const snaps = F.snaps.map((s) => ({ ...s, min: s.min ?? Math.max(...passes.filter((m) => m <= 16 * 60)) }));
  const fire = { id: F.id, name: F.name, date: F.date, role: F.role, start: C.meta.start.replace("T", " "), ignNote: F.ignNote,
    ign: C.toLL(ign), grid: { nx: C.nx, ny: C.ny, cell: C.cell, north: C.spec.north, south: C.spec.south, west: C.spec.west, east: C.spec.east },
    officialHa: Math.round(C.obsN * ha), detections: pts.map(({ lat, lon, min, utc, inst, sat, scan, track, conf, frp }) => ({ lat, lon, min, utc, inst, sat, scan, track, conf, frp })), snaps: [] };
  for (const s of snaps) {
    const sat = new Uint8Array(N);
    const used = viirs.filter((p) => p.min <= s.min);
    for (const p of used) {
      const [s0, n0, w0, e0] = rect(p);
      const y0 = Math.max(0, Math.floor((C.spec.north - n0) / C.spec.dLat)), y1 = Math.min(C.ny - 1, Math.floor((C.spec.north - s0) / C.spec.dLat));
      const x0 = Math.max(0, Math.floor((w0 - C.spec.west) / C.spec.dLon)), x1 = Math.min(C.nx - 1, Math.floor((e0 - C.spec.west) / C.spec.dLon));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const la = C.spec.north - (y + 0.5) * C.spec.dLat, lo = C.spec.west + (x + 0.5) * C.spec.dLon; // cell centre inside rectangle
        if (la >= s0 && la <= n0 && lo >= w0 && lo <= e0) sat[y * C.nx + x] = 1;
      }
    }
    const cls = new Uint8Array(N); const count = new Array(8).fill(0);
    let x0 = C.nx, x1 = -1, y0 = C.ny, y1 = -1;
    for (let i = 0; i < N; i++) {
      const k = (C.obs[i] ? 1 : 0) | (sat[i] ? 2 : 0) | (t[i] <= s.min ? 4 : 0);
      cls[i] = k; count[k]++;
      if (k) { const x = i % C.nx, y = (i / C.nx) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, crop = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) crop.set(cls.subarray((y0 + y) * C.nx + x0, (y0 + y) * C.nx + x0 + w), y * w);
    const sum = (mask) => Math.round(count.reduce((a, n, k) => a + ((k & mask) === mask ? n : 0), 0) * ha);
    const m = metrics(C, t, s.min); // cross-check with the validation core
    const areas = { official: sum(1), satellite: sum(2), model: sum(4) };
    if (areas.model !== m.simHa) throw new Error("model area mismatch");
    fire.snaps.push({ min: s.min, h: +(s.min / 60).toFixed(2), local: localTime(C, s.min), why: s.why, viirsUsed: used.length,
      passesUsed: [...new Set(used.map((p) => p.utc))],
      areas, combos: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((k) => [k, Math.round(count[k] * ha * 10) / 10])),
      sorensenModelOfficial: m.sorensen,
      crop: { x0, y0, w, h, b64: Buffer.from(crop).toString("base64") } });
  }
  fire.perimeter = JSON.parse(fs.readFileSync(path.join(D, F.file)));
  out.fires.push(fire);
  console.log(F.id, fire.officialHa, "ha official;", fire.snaps.map((s) => `${s.local}: ${JSON.stringify(s.areas)} combos ${JSON.stringify(s.combos)} (VIIRS ${s.viirsUsed})`).join(" | "));
}
fs.mkdirSync(SITE, { recursive: true });
fs.writeFileSync(path.join(SITE, "data.js"), "// Generated by validacion/tools/blind_spots_export.mjs. Do not edit by hand.\nwindow.BSL_DATA = " + JSON.stringify(out) + ";\n");
