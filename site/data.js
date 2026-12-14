// Descarga de datos reales: meteo (Open-Meteo), relieve (Terrarium/AWS), cobertura (Esri Sentinel-2)

const pad = (n) => String(n).padStart(2, "0");
const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
// "AAAA-MM-DDTHH:00" en la hora local de la zona dada (con horario de verano correcto)
function localLabeler(tz) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  return (unix) => { const p = Object.fromEntries(f.formatToParts(new Date(unix * 1000)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:00`; };
}
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Meteo hora a hora desde `start` (Date local) durante `hours` horas.
 * Usa el pronóstico si la fecha es reciente/futura y el histórico de pronósticos si es pasada.
 */
export async function fetchWeather(lat, lon, start, hours) {
  const vars = "temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation";
  const end = new Date(start.getTime() + (hours + 2) * 3600e3);
  const ageDays = (Date.now() - start.getTime()) / 864e5;
  const base = ageDays > 2
    ? "https://historical-forecast-api.open-meteo.com/v1/forecast"
    : "https://api.open-meteo.com/v1/forecast";
  const url = `${base}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=${vars}` +
    `&start_date=${ymd(addDays(start, -1))}&end_date=${ymd(end)}&timezone=auto&timeformat=unixtime&wind_speed_unit=kmh`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Meteo: ${res.status} ${await res.text()}`);
  const j = await res.json();
  const H = j.hourly;
  // Open-Meteo aplica UN solo desfase horario (el de hoy) a toda la serie: en un histórico de verano pedido en invierno
  // las horas salían una hora corridas. Por eso se piden en tiempo Unix y se pasan a hora local con su zona real.
  const t0 = Math.floor(start.getTime() / 3600e3) * 3600;
  const i0 = H.time.indexOf(t0);
  if (i0 < 0) throw new Error(`La meteo no incluye la hora de inicio ${start.toISOString()}`);
  const local = localLabeler(j.timezone);
  const out = [];
  for (let i = i0; i < Math.min(H.time.length, i0 + hours); i++) {
    if (H.wind_speed_10m[i] == null) break;
    out.push({
      time: local(H.time[i]),
      temp: H.temperature_2m[i],
      rh: H.relative_humidity_2m[i],
      wind: H.wind_speed_10m[i],
      dir: H.wind_direction_10m[i],
      gust: H.wind_gusts_10m[i],
      // Open-Meteo da la lluvia acumulada en la hora ANTERIOR: para el intervalo [i, i+1) se usa i+1
      precip: H.precipitation[i + 1] ?? H.precipitation[i] ?? 0,
    });
  }
  if (!out.length) throw new Error("No hay meteo para esa fecha");
  return { hours: out, elevation: j.elevation, tz: j.timezone_abbreviation, source: base.includes("historical") ? "histórico de pronósticos" : "pronóstico" };
}

// Malla en lat/lon con paso constante (aprox. métrico en el centro)
export function makeGridSpec(lat, lon, halfKm, cell) {
  const n = Math.round((2 * halfKm * 1000) / cell);
  const dLat = cell / 111320, dLon = cell / (111320 * Math.cos((lat * Math.PI) / 180));
  return {
    nx: n, ny: n, cell, dLat, dLon,
    north: lat + (n / 2) * dLat, south: lat - (n / 2) * dLat,
    west: lon - (n / 2) * dLon, east: lon + (n / 2) * dLon,
  };
}

async function loadBitmap(url) {
  const r = await fetch(url, { mode: "cors" });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const b = await r.blob();
  return createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}
function pixels(bmp) {
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  return g.getImageData(0, 0, bmp.width, bmp.height).data;
}

// Relieve desde teselas Terrarium (altura = R*256 + G + B/256 - 32768)
export async function fetchElevation(spec, z = 13) {
  const { nx, ny } = spec;
  const lon2x = (lon) => ((lon + 180) / 360) * 2 ** z * 256;
  const lat2y = (lat) => {
    const s = Math.sin((lat * Math.PI) / 180);
    return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z * 256;
  };
  const tx0 = Math.floor(lon2x(spec.west) / 256), tx1 = Math.floor(lon2x(spec.east) / 256);
  const ty0 = Math.floor(lat2y(spec.north) / 256), ty1 = Math.floor(lat2y(spec.south) / 256);
  const tiles = new Map();
  const jobs = [];
  for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
    jobs.push(loadBitmap(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${tx}/${ty}.png`)
      .then((b) => tiles.set(`${tx}/${ty}`, pixels(b))));
  }
  await Promise.all(jobs);
  const elev = new Float32Array(nx * ny);
  for (let y = 0; y < ny; y++) {
    const lat = spec.north - (y + 0.5) * spec.dLat;
    const py = lat2y(lat);
    for (let x = 0; x < nx; x++) {
      const px = lon2x(spec.west + (x + 0.5) * spec.dLon);
      const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
      const d = tiles.get(`${tx}/${ty}`);
      if (!d) continue;
      const k = ((Math.floor(py) - ty * 256) * 256 + (Math.floor(px) - tx * 256)) * 4;
      elev[y * nx + x] = d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768;
    }
  }
  return elev;
}

// Cobertura del suelo (clases Esri) muestreada a la malla
// year: año de la cobertura (para incendios pasados conviene el año anterior al fuego)
export async function fetchLandCover(spec, year) {
  const y = Math.min(2025, Math.max(2017, year));
  const time = `${Date.UTC(y, 0, 1)},${Date.UTC(y, 11, 31, 23, 59, 59)}`;
  const { nx, ny } = spec;
  const rule = encodeURIComponent(JSON.stringify({ rasterFunction: "None" }));
  const url = "https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/exportImage" +
    `?bbox=${spec.west},${spec.south},${spec.east},${spec.north}&bboxSR=4326&imageSR=4326&size=${nx},${ny}` +
    `&adjustAspectRatio=false&time=${time}&format=png&pixelType=U8&interpolation=RSP_NearestNeighbor&renderingRule=${rule}&f=image`;
  const bmp = await loadBitmap(url);
  const d = pixels(bmp);
  const fuel = new Uint8Array(nx * ny);
  const w = bmp.width, h = bmp.height;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const k = (Math.min(h - 1, Math.floor((y * h) / ny)) * w + Math.min(w - 1, Math.floor((x * w) / nx))) * 4;
    fuel[y * nx + x] = d[k + 3] === 0 ? 0 : d[k];
  }
  // celdas sin dato (0) o con nubes (10): se rellenan con la vegetación más frecuente de la zona
  const freq = {};
  for (const v of fuel) if (v === 2 || v === 5 || v === 11) freq[v] = (freq[v] || 0) + 1;
  const mode = +Object.keys(freq).sort((a, b) => freq[b] - freq[a])[0] || 11;
  let filled = 0;
  for (let i = 0; i < fuel.length; i++) if (fuel[i] === 0 || fuel[i] === 10) { fuel[i] = mode; filled++; }
  return { fuel, year: y, filledPct: (100 * filled) / fuel.length };
}
