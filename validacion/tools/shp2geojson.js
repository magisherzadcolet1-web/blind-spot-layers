// Extrae un registro de un shapefile de polígonos (ETRS89 UTM 31N) a GeoJSON en lat/lon
// uso: node shp2geojson.js <base sin extensión> <índice> <salida.geojson>
const fs = require("fs");
const [base, idx, out] = process.argv.slice(2);

function utmToLatLon(E, N, zone = 31) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const x = E - 500000, y = N;
  const M = y / k0;
  const mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2;
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2);
  const R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5;
  const D = x / (N1 * k0);
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6 / 720);
  const lon = (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / Math.cos(p1);
  return [((zone - 1) * 6 - 180 + 3) + lon * 180 / Math.PI, lat * 180 / Math.PI];
}

const shx = fs.readFileSync(base + ".shx"), shp = fs.readFileSync(base + ".shp");
const off = shx.readInt32BE(100 + idx * 8) * 2;
const o = off + 8;
const type = shp.readInt32LE(o);
if (type !== 5 && type !== 15) throw new Error("no es polígono: " + type);
const nParts = shp.readInt32LE(o + 36), nPts = shp.readInt32LE(o + 40);
const parts = []; for (let i = 0; i < nParts; i++) parts.push(shp.readInt32LE(o + 44 + 4 * i));
const p0 = o + 44 + 4 * nParts;
const rings = [];
let areaUTM = 0;
for (let k = 0; k < nParts; k++) {
  const s = parts[k], e = k + 1 < nParts ? parts[k + 1] : nPts;
  const ring = [];
  let a2 = 0, prev = null;
  for (let i = s; i < e; i++) {
    const X = shp.readDoubleLE(p0 + 16 * i), Y = shp.readDoubleLE(p0 + 16 * i + 8);
    if (prev) a2 += prev[0] * Y - X * prev[1];
    prev = [X, Y];
    ring.push(utmToLatLon(X, Y));
  }
  areaUTM += -a2 / 2; // anillos exteriores en sentido horario en shapefile → área positiva
  rings.push(ring);
}
const gj = { type: "Feature", properties: { index: +idx, areaHa: areaUTM / 1e4, rings: nParts }, geometry: { type: "Polygon", coordinates: rings } };
fs.writeFileSync(out, JSON.stringify(gj));
console.log(`partes ${nParts}, puntos ${nPts}, área ${(areaUTM / 1e4).toFixed(1)} ha`);
