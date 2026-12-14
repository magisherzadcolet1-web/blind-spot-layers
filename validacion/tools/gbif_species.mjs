// Small species records (GBIF) layer for site/blind-spots.html.
//
//   node validacion/tools/gbif_species.mjs           fetch from api.gbif.org (public API, no key) and rebuild
//   node validacion/tools/gbif_species.mjs --offline rebuild site/blind-spots/species.js from the stored snapshot
//
// Per fire and period (before = 2017-01-01 to the day before the fire; after = fire day to 2026-12-31) it asks GBIF
// for CC0 / CC BY records in the bounding box of the official perimeter grown by 2 km (300 per page, pause between
// pages, at most CAP records per period), plus a licence facet count (limit=0) to know how many CC BY-NC records exist.
// Records are classified locally: inside = within the full official perimeter (even-odd rule over all rings),
// ring = outside it and at most 2 km from its edge. A first version sent the simplified perimeter to GBIF as WKT,
// but GBIF rejected some simplified shapes (self-intersections) and deep paging was too slow, hence the box + cap.
// The snapshot data/gbif/<id>.json keeps query URLs, fetch date, counts, records with their licence and datasets.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, "..", "..");
const DATOS = path.join(ROOT, "validacion", "datos");
const SNAP = path.join(ROOT, "data", "gbif");
const SITE = path.join(ROOT, "site", "blind-spots");
const API = "https://api.gbif.org/v1";
const OFFLINE = process.argv.includes("--offline");
const RING_M = 2000, FROM = "2017-01-01", TO = "2026-12-31", PAGE = 300, CAP = 3000, MAX_POINTS = 2500, PAUSE_MS = 300, TOP_DS = 10;

const FIRES = [
  { id: "pv22", file: "pont_vilomara_2022.geojson", name: "Pont de Vilomara", fireDate: "2022-07-17" },
  { id: "cor22", file: "corbera_2022.geojson", name: "Corbera d'Ebre", fireDate: "2022-06-15" },
];
const GROUPS = ["insects", "plants", "fungi", "birds", "other"];
// GBIF backbone keys: class Insecta 216, class Aves 212, kingdom Plantae 6, kingdom Fungi 5 (lichens are fungi)
const groupOf = (r) => r.class === "Insecta" ? "insects" : r.class === "Aves" ? "birds" : r.kingdom === "Plantae" ? "plants" : r.kingdom === "Fungi" ? "fungi" : "other";
const licOf = (u = "") => /by-nc|BY_NC/i.test(u) ? "CC BY-NC" : /zero|CC0/i.test(u) ? "CC0" : /\/by\/|CC_BY/i.test(u) ? "CC BY" : "unknown";
const OPEN = "license=CC0_1_0&license=CC_BY_4_0";
const COMMON = "hasCoordinate=true&hasGeospatialIssue=false&occurrenceStatus=PRESENT";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJSON(url) {
  for (let i = 0; i < 5; i++) {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 60000);
      const r = await fetch(url, { signal: ac.signal, headers: { "User-Agent": "blind-spot-layers-demo/0.2.1 (research demo)" } });
      clearTimeout(t);
      if (r.ok) return await r.json();
      if (r.status !== 429 && r.status < 500) throw new Error(`${r.status} ${url}`);
    } catch (e) { if (/^\d{3} /.test(e.message)) throw e; }
    await sleep(2000 * (i + 1));
  }
  throw new Error("GBIF not responding: " + url);
}
const dayBefore = (d) => new Date(Date.parse(d + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);

// ---- geometry
const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a / 2; }; // >0 = CCW
function inside(rings, x, y) { let c = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
const trim = (r) => ({ key: r.key, datasetKey: r.datasetKey, license: r.license, lat: r.decimalLatitude, lon: r.decimalLongitude, eventDate: r.eventDate ?? null, year: r.year ?? null,
  kingdom: r.kingdom ?? null, class: r.class ?? null, family: r.family ?? null, species: r.species ?? null, scientificName: r.scientificName ?? null, basisOfRecord: r.basisOfRecord ?? null });

function distToEdge(rings, x, y, cap) { let best = Infinity;
  for (const r of rings) for (let i = 1; i < r.length; i++) { const [ax, ay] = r[i - 1], [bx, by] = r[i];
    if (Math.min(ax, bx) - cap > x || Math.max(ax, bx) + cap < x || Math.min(ay, by) - cap > y || Math.max(ay, by) + cap < y) continue;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy)); }
  return best; }
function frame(geo) { // local metres; bbox grown by RING_M
  const all = geo.geometry.coordinates, lat0 = all[0][0][1], kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 111320, P = ([lon, lat]) => [lon * kx, lat * ky];
  let n = -90, s = 90, w = 180, e = -180; for (const r of all) for (const [x, y] of r) { n = Math.max(n, y); s = Math.min(s, y); w = Math.min(w, x); e = Math.max(e, x); }
  return { P, rings: all.map((r) => r.map(P)), bbox: { south: +(s - RING_M / ky).toFixed(5), north: +(n + RING_M / ky).toFixed(5), west: +(w - RING_M / kx).toFixed(5), east: +(e + RING_M / kx).toFixed(5) } };
}
const zoneOf = (Fr, lat, lon) => { const [x, y] = Fr.P([lon, lat]); return inside(Fr.rings, x, y) ? "inside" : distToEdge(Fr.rings, x, y, RING_M) <= RING_M ? "ring" : null; };

async function fetchFire(F) {
  const geo = JSON.parse(fs.readFileSync(path.join(DATOS, F.file))), Fr = frame(geo), b = Fr.bbox;
  const periods = { before: `${FROM},${dayBefore(F.fireDate)}`, after: `${F.fireDate},${TO}` };
  const queries = {}, boxCounts = {}, records = [], dsCount = new Map();
  for (const [p, range] of Object.entries(periods)) {
    const base = `${API}/occurrence/search?decimalLatitude=${b.south},${b.north}&decimalLongitude=${b.west},${b.east}&eventDate=${range}&${COMMON}`;
    const lic = await getJSON(base + "&limit=0&facet=license"); await sleep(PAUSE_MS);
    boxCounts[p] = { all: lic.count, licences: Object.fromEntries((lic.facets[0]?.counts || []).map((c) => [c.name, c.count])) };
    let total = null;
    for (let off = 0; off < CAP && (total === null || off < total); off += PAGE) {
      const j = await getJSON(`${base}&${OPEN}&limit=${PAGE}&offset=${off}`); total = j.count;
      records.push(...j.results.map((r) => ({ ...trim(r), period: p }))); await sleep(PAUSE_MS);
      process.stdout.write(`\r${F.id} ${p} ${Math.min(off + PAGE, total)}/${total}   `);
    }
    boxCounts[p].open = total;
    queries[p] = { licenceCounts: base + "&limit=0&facet=license", records: `${base}&${OPEN}&limit=${PAGE}&offset=0..${Math.min(CAP, total) - 1}` };
    console.log();
  }
  for (const r of records) dsCount.set(r.datasetKey, (dsCount.get(r.datasetKey) || 0) + 1);
  const datasets = [];
  for (const [k, n] of [...dsCount.entries()].sort((x, y) => y[1] - x[1]).slice(0, TOP_DS)) {
    try { const d = await getJSON(`${API}/dataset/${k}`); let publisher = null;
      if (d.publishingOrganizationKey) { try { publisher = (await getJSON(`${API}/organization/${d.publishingOrganizationKey}`)).title; } catch { /* keep null */ } }
      datasets.push({ key: k, title: d.title, publisher, licence: licOf(d.license), doi: d.doi ?? null, records: n }); } catch { datasets.push({ key: k, title: null, records: n }); }
    await sleep(150);
  }
  return {
    fire: { id: F.id, name: F.name, fireDate: F.fireDate, perimeterFile: `validacion/datos/${F.file}` },
    fetched: new Date().toISOString(),
    source: "GBIF.org occurrence search API (public, no key): https://techdocs.gbif.org/en/openapi/v1/occurrence",
    citation: `GBIF.org (${new Date().toISOString().slice(0, 10)}) GBIF Occurrence Search, records retrieved through the API with the queries below. https://www.gbif.org`,
    licenceNote: "Licences are set per dataset/record by the publishers: CC0 1.0, CC BY 4.0 or CC BY-NC 4.0. Only CC0 and CC BY records were downloaded (license filter in the queries); CC BY-NC records were excluded: none is stored here or shown, only GBIF's licence count for the search box is kept (boxCounts.*.licences). Each stored record keeps its 'license'. Credit the datasets in 'datasets' (top ones by record count; 'otherDatasets' = how many more).",
    method: `Bounding box of the official perimeter grown by ${RING_M} m, one query per period, at most ${CAP} CC0/CC BY records per period in GBIF's default order (not random). Records are classified locally: inside = within the full official perimeter (even-odd over all rings); ring = outside it and at most ${RING_M} m from its edge; others dropped.`,
    bbox: b, periods: { before: periods.before.replace(",", " to "), after: periods.after.replace(",", " to ") }, cap: CAP,
    queries, boxCounts, datasets, otherDatasets: Math.max(0, dsCount.size - TOP_DS), records,
  };
}

function build(S) {
  const geo = JSON.parse(fs.readFileSync(path.join(ROOT, S.fire.perimeterFile))), Fr = frame(geo);
  const counts = Object.fromEntries(GROUPS.map((g) => [g, { inside: { before: 0, after: 0 }, ring: { before: 0, after: 0 } }]));
  const cells = new Map(); let dropped = 0;
  for (const r of S.records) {
    if (r.lat == null || !["CC0", "CC BY"].includes(licOf(r.license))) { dropped++; continue; }
    const z = zoneOf(Fr, r.lat, r.lon); if (!z) { dropped++; continue; }
    const g = groupOf(r); counts[g][z][r.period]++;
    const k = `${Math.round(r.lat / 3e-4)}|${Math.round(r.lon / 3e-4)}|${g}|${z}|${r.period}`;
    let c = cells.get(k); if (!c) cells.set(k, (c = { lat: 0, lon: 0, g, s: z === "inside" ? 1 : 0, p: r.period === "after" ? 1 : 0, n: 0, sp: new Map(), lic: new Set(), y0: 9999, y1: 0 }));
    c.lat += r.lat; c.lon += r.lon; c.n++; c.lic.add(licOf(r.license)); if (r.year) { c.y0 = Math.min(c.y0, r.year); c.y1 = Math.max(c.y1, r.year); }
    const nm = r.species || r.scientificName || "unidentified"; c.sp.set(nm, (c.sp.get(nm) || 0) + 1);
  }
  let points = [...cells.values()].map((c) => { const top = [...c.sp.entries()].sort((x, y) => y[1] - x[1]);
    return { lat: +(c.lat / c.n).toFixed(5), lon: +(c.lon / c.n).toFixed(5), g: c.g, s: c.s, p: c.p, n: c.n, ns: top.length, top: top.slice(0, 3).map(([t, k]) => (k > 1 ? `${t} (${k})` : t)), lic: [...c.lic].join(", "), yr: c.y0 === c.y1 ? `${c.y0}` : `${c.y0}–${c.y1}` }; });
  const totalPoints = points.length; if (points.length > MAX_POINTS) points = points.sort((x, y) => y.n - x.n).slice(0, MAX_POINTS);
  // zone areas, sampled on a 25 m grid
  let ai = 0, ar = 0; const st = 25, [wx, sy] = Fr.P([S.bbox.west, S.bbox.south]), [ex, ny] = Fr.P([S.bbox.east, S.bbox.north]);
  for (let y = sy; y <= ny; y += st) for (let x = wx; x <= ex; x += st) { if (inside(Fr.rings, x, y)) ai++; else if (distToEdge(Fr.rings, x, y, RING_M) <= RING_M) ar++; }
  // ring mask for the map (80 m cells, 1 = ring)
  const M = 80, mw = Math.ceil((ex - wx) / M), mh = Math.ceil((ny - sy) / M), mask = new Uint8Array(mw * mh);
  for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) { const x = wx + (i + 0.5) * M, y = ny - (j + 0.5) * M; if (!inside(Fr.rings, x, y) && distToEdge(Fr.rings, x, y, RING_M) <= RING_M) mask[j * mw + i] = 1; }
  const ringMask = { w: mw, h: mh, north: S.bbox.north, south: S.bbox.north - (mh * M) / 111320, west: S.bbox.west, east: S.bbox.west + (mw * M) / (ex - wx) * (S.bbox.east - S.bbox.west), b64: Buffer.from(mask).toString("base64") };
  const truncated = Object.fromEntries(Object.entries(S.boxCounts).map(([p, c]) => [p, c.open > S.cap ? c.open : 0]));
  const nc = Object.values(S.boxCounts).reduce((a, c) => a + (c.licences.CC_BY_NC_4_0 || 0), 0);
  return { id: S.fire.id, fireDate: S.fire.fireDate, fetched: S.fetched.slice(0, 10), periods: S.periods, cap: S.cap, truncated, boxCounts: S.boxCounts,
    areaKm2: { inside: +((ai * st * st) / 1e6).toFixed(2), ring: +((ar * st * st) / 1e6).toFixed(2) }, counts, ncTotal: nc, dropped, ringMask,
    datasets: S.datasets.map(({ title, publisher, licence, records }) => ({ title, publisher, licence, records })), otherDatasets: S.otherDatasets, points, totalPoints };
}

fs.mkdirSync(SNAP, { recursive: true });
const out = { generated: new Date().toISOString().slice(0, 10), ringM: RING_M, fires: [] };
for (const F of FIRES) {
  const file = path.join(SNAP, `${F.id}.json`);
  if (!OFFLINE) fs.writeFileSync(file, JSON.stringify(await fetchFire(F), null, 1));
  const B = build(JSON.parse(fs.readFileSync(file)));
  out.fires.push(B);
  console.log(F.id, JSON.stringify(B.areaKm2), JSON.stringify(B.counts), "BY-NC hidden", B.ncTotal, "points", B.points.length);
}
fs.writeFileSync(path.join(SITE, "species.js"), "// Generated by validacion/tools/gbif_species.mjs from data/gbif/*.json. Do not edit by hand.\nwindow.BSL_SPECIES = " + JSON.stringify(out) + ";\n");
