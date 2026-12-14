import { FUELS, simulate, prepareWeather, perturbHours, rng } from "./sim.js";
import { fetchWeather, makeGridSpec, fetchElevation, fetchLandCover } from "./data.js";

const $ = (id) => document.getElementById(id);
const S = { ign: null, marker: null, spec: null, grid: null, hours: null, weather: null, t: null, prob: null, nEns: 0, overlay: null, playing: false };

// ---------- mapa ----------
const map = L.map("map", { zoomControl: true }).setView([41.6, 1.8], 9);
const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community | Elevation: Terrarium tiles (Mapzen/Tilezen on AWS; includes EU-DEM, produced using Copernicus data and information funded by the European Union, SRTM and others) | Land cover: Esri / Impact Observatory / Microsoft Sentinel-2 10 m (CC BY 4.0) | Weather: <a href=\"https://open-meteo.com/\">Open-Meteo</a> (CC BY 4.0)" });
const topo = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "Map data &copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap contributors</a>, SRTM | Map style &copy; <a href=\"https://opentopomap.org\">OpenTopoMap</a> (CC BY-SA)" });
const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap contributors</a>" });
sat.addTo(map);
L.control.layers({ "Satélite": sat, "Topográfico": topo, "Calles": osm }, null, { position: "topright" }).addTo(map);
L.control.scale({ imperial: false }).addTo(map);

let domainRect = null;
map.on("click", (e) => setIgnition(e.latlng.lat, e.latlng.lng));

function setIgnition(lat, lon) {
  S.ign = { lat, lon };
  if (S.marker) S.marker.setLatLng([lat, lon]);
  else S.marker = L.marker([lat, lon], { title: "Foco", icon: L.divIcon({ className: "", html: '<div style="font-size:24px;line-height:24px;transform:translate(-6px,-12px)">🔥</div>' }) }).addTo(map);
  $("ignTxt").textContent = `Foco: ${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  $("run").disabled = false;
  $("hint").hidden = true;
  drawDomain();
}
function drawDomain() {
  if (!S.ign) return;
  const sp = makeGridSpec(S.ign.lat, S.ign.lon, +$("half").value, 30);
  if (domainRect) domainRect.remove();
  domainRect = L.rectangle([[sp.south, sp.west], [sp.north, sp.east]], { color: "#f97316", weight: 1, fill: false, dashArray: "4 4", interactive: false }).addTo(map);
}
$("half").addEventListener("change", drawDomain);

// búsqueda de lugar (geocodificador de Open-Meteo)
$("q").addEventListener("keydown", async (e) => {
  if (e.key !== "Enter" || !e.target.value.trim()) return;
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=es&name=${encodeURIComponent(e.target.value.trim())}`);
    const j = await r.json();
    if (!j.results?.length) return status("Lugar no encontrado", true);
    const p = j.results[0];
    map.setView([p.latitude, p.longitude], 12);
    status(`${p.name}${p.admin1 ? ", " + p.admin1 : ""} — haz clic en el punto exacto del foco`);
  } catch (err) { status("Error de búsqueda: " + err.message, true); }
});

// hora de inicio por defecto: la hora actual en punto
const now = new Date(); now.setMinutes(0, 0, 0);
const pad = (n) => String(n).padStart(2, "0");
$("start").value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:00`;

function status(msg, err = false) { $("status").textContent = msg; $("status").classList.toggle("err", err); }
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------- simulación ----------
$("run").addEventListener("click", run);
async function run() {
  if (!S.ign) return;
  $("run").disabled = true;
  stopPlay();
  try {
    const half = +$("half").value;
    const cell = Math.max(30, Math.round((2 * half * 1000) / 360 / 10) * 10); // ≤ ~360 celdas por lado
    const hoursN = Math.min(72, Math.max(1, +$("hours").value || 12));
    const start = new Date($("start").value);
    const spec = makeGridSpec(S.ign.lat, S.ign.lon, half, cell);
    status(`Descargando meteo, relieve y vegetación (malla ${spec.nx}×${spec.ny}, celda ${cell} m)…`);
    const [wx, elev, lc] = await Promise.all([
      fetchWeather(S.ign.lat, S.ign.lon, start, hoursN),
      fetchElevation(spec),
      fetchLandCover(spec, start.getFullYear() - 1), // año anterior: evita ver la cicatriz del propio incendio
    ]);
    S.spec = spec;
    const fuel = lc.fuel;
    S.lc = lc;
    S.grid = { nx: spec.nx, ny: spec.ny, cell, elev, fuel };
    S.hours = wx.hours;
    S.wxSource = wx.source;
    S.weather = prepareWeather(wx.hours);
    const maxMin = wx.hours.length * 60;
    // si el foco cae en agua o suelo sin combustible, busca la celda combustible más cercana
    const ignCell = nearestBurnable(S.grid, Math.floor(spec.nx / 2), Math.floor(spec.ny / 2));
    if (!ignCell) throw new Error("El foco no tiene vegetación combustible alrededor (agua, roca o nieve).");
    S.ignCell = ignCell;
    status("Simulando escenario principal…"); await tick();
    let t0 = performance.now();
    S.t = simulate(S.grid, S.weather, [ignCell], { maxMin });
    const tMain = performance.now() - t0;

    S.nEns = +$("ens").value;
    S.prob = null;
    if (S.nEns) {
      const r = rng(Math.floor(S.ign.lat * 1e5) ^ Math.floor(S.ign.lon * 1e5));
      const count = new Uint16Array(spec.nx * spec.ny);
      for (let k = 0; k < S.nEns; k++) {
        if (k % 2 === 0) { status(`Escenarios de incertidumbre ${k}/${S.nEns}…`); await tick(); }
        const t = simulate(S.grid, prepareWeather(perturbHours(wx.hours, r)), [ignCell], { maxMin });
        for (let i = 0; i < t.length; i++) if (t[i] <= maxMin) count[i]++;
      }
      S.prob = count;
    }
    status(`Listo · meteo: ${wx.source} Open-Meteo (${wx.hours.length} h) · vegetación ${lc.year}${lc.filledPct > 1 ? ` (${lc.filledPct.toFixed(0)} % sin dato rellenado)` : ""} · simulación ${tMain.toFixed(0)} ms` + (S.nEns ? ` + ${S.nEns} escenarios` : ""));
    $("slider").max = wx.hours.length;
    $("slider").value = wx.hours.length;
    $("legEnd").textContent = `${wx.hours.length} h`;
    $("timebar").hidden = false; $("wxBox").hidden = false; $("resBox").hidden = false;
    $("layer").querySelector('[value="prob"]').disabled = !S.nEns;
    if (!S.nEns && $("layer").value === "prob") $("layer").value = "arrival";
    map.fitBounds([[spec.south, spec.west], [spec.north, spec.east]], { padding: [20, 20] });
    render();
  } catch (err) {
    console.error(err);
    status("Error: " + err.message, true);
  } finally { $("run").disabled = false; }
}

function nearestBurnable(g, cx, cy) {
  for (let r = 0; r < 15; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = cx + dx, y = cy + dy;
    if (x < 0 || y < 0 || x >= g.nx || y >= g.ny) continue;
    if ((FUELS[g.fuel[y * g.nx + x]]?.r0 ?? 1) > 0) return { x, y };
  }
  return null;
}

// ---------- dibujo ----------
const RAMP = [[253, 224, 71], [249, 115, 22], [220, 38, 38], [127, 29, 29], [59, 7, 100]];
function ramp(f) {
  f = Math.min(1, Math.max(0, f)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(f)), u = f - i, a = RAMP[i], b = RAMP[i + 1];
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}
const canvas = document.createElement("canvas");

function render() {
  if (!S.t) return;
  const { nx, ny } = S.grid;
  const hNow = +$("slider").value, tMax = hNow * 60, H = S.hours.length;
  canvas.width = nx; canvas.height = ny;
  const g = canvas.getContext("2d");
  const img = g.createImageData(nx, ny), d = img.data;
  const layer = $("layer").value;
  let burned = 0, prob50 = 0, maxD2 = 0, burnedPrev = 0;
  const cx = S.ignCell.x, cy = S.ignCell.y;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const i = y * nx + x, k = i * 4, ti = S.t[i];
    if (ti <= tMax) {
      burned++;
      const d2 = (x - cx) ** 2 + (y - cy) ** 2; if (d2 > maxD2) maxD2 = d2;
    }
    if (ti <= tMax - 60) burnedPrev++;
    if (S.prob && S.prob[i] * 2 >= S.nEns) prob50++;
    if (layer === "arrival" && ti <= tMax) {
      const front = tMax - ti < 20;
      const [r, gg, b] = front ? [255, 255, 200] : ramp(ti / (H * 60));
      d[k] = r; d[k + 1] = gg; d[k + 2] = b; d[k + 3] = front ? 255 : 200;
    } else if (layer === "prob" && S.prob && S.prob[i]) {
      const p = S.prob[i] / S.nEns;
      const [r, gg, b] = ramp(1 - p);
      d[k] = r; d[k + 1] = gg; d[k + 2] = b; d[k + 3] = 60 + 170 * p;
    } else if (layer === "fuel") {
      const c = (FUELS[S.grid.fuel[i]] || FUELS[11]).color;
      d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 170;
    }
  }
  g.putImageData(img, 0, 0);
  const url = canvas.toDataURL();
  const b = [[S.spec.south, S.spec.west], [S.spec.north, S.spec.east]];
  if (!S.overlay) S.overlay = L.imageOverlay(url, b, { opacity: 1, className: "fire-ov" }).addTo(map);
  else { S.overlay.setUrl(url); S.overlay.setBounds(L.latLngBounds(b)); }
  const ha = (n) => (n * S.grid.cell * S.grid.cell) / 1e4;
  $("sArea").textContent = fmt(ha(burned));
  $("sDist").textContent = (Math.sqrt(maxD2) * S.grid.cell / 1000).toFixed(2);
  const areaNow = ha(burned) * 1e4, areaPrev = ha(burnedPrev) * 1e4;
  $("sRos").textContent = hNow >= 1 ? ((Math.sqrt(areaNow / Math.PI) - Math.sqrt(areaPrev / Math.PI)) / 1000).toFixed(2) : "–";
  $("sProb").textContent = S.prob ? fmt(ha(prob50)) : "–";
  // meteo de la hora mostrada
  const w = S.hours[Math.min(H - 1, Math.floor(Math.max(0, hNow - 1e-6)))];
  $("arrow").setAttribute("transform", `rotate(${(w.dir + 180) % 360})`);
  $("wxTxt").innerHTML = `<b>${w.wind.toFixed(0)} km/h</b> del ${card(w.dir)} (rachas ${w.gust?.toFixed(0) ?? "–"})<br>${w.temp.toFixed(1)} °C · HR ${w.rh.toFixed(0)} %${w.precip ? ` · 🌧 ${w.precip} mm` : ""}<br><span style="color:var(--muted)">humedad combustible fino ${(S.weather[S.hours.indexOf(w)].m * 100).toFixed(1)} %</span>`;
  const when = new Date(new Date($("start").value).getTime() + hNow * 3600e3);
  $("tLabel").textContent = `+${hNow.toFixed(hNow % 1 ? 2 : 0)} h · ${when.toLocaleString("es-ES", { weekday: "short", hour: "2-digit", minute: "2-digit" })}`;
  $("fuelLegend").hidden = layer !== "fuel";
}
const fmt = (v) => v >= 100 ? Math.round(v).toLocaleString("es-ES") : v.toFixed(1);
const card = (deg) => ["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round(deg / 45) % 8];

$("fuelLegend").innerHTML = Object.values(FUELS).map((f) => `<div><i style="background:rgb(${f.color})"></i>${f.name}</div>`).join("");
$("slider").addEventListener("input", render);
$("layer").addEventListener("change", render);

// ---------- reproducción ----------
$("play").addEventListener("click", () => (S.playing ? stopPlay() : startPlay()));
function startPlay() {
  if (+$("slider").value >= +$("slider").max) $("slider").value = 0;
  if ($("layer").value !== "arrival") $("layer").value = "arrival";
  S.playing = true; $("play").textContent = "⏸";
  const step = () => {
    if (!S.playing) return;
    const v = +$("slider").value + 0.25;
    $("slider").value = Math.min(v, +$("slider").max);
    render();
    if (v >= +$("slider").max) return stopPlay();
    S.timer = setTimeout(step, 120);
  };
  step();
}
function stopPlay() { S.playing = false; clearTimeout(S.timer); $("play").textContent = "▶"; }

// acceso para depuración
window.__sim = S; window.__map = map;
