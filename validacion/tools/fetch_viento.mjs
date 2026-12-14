// Descarga, para cada incendio, (1) el viento medido por las estaciones de Meteocat (XEMA, datos abiertos)
// a menos de 25 km y (2) el viento de otros modelos meteorológicos. Guarda datos/{id}_viento.json
import fs from "node:fs";
import path from "node:path";
import { D } from "./valcore.mjs";
const XEMA = "https://analisi.transparenciacatalunya.cat/resource";
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + " " + u); return r.json(); };
const toUTC = (local) => new Date(local + ":00+02:00"); // verano (CEST)
const WPT = { pv22: [41.69, 1.90], bal22: [41.917, 1.017], cor22: [41.115, 0.49] };
const stations = await get(`${XEMA}/yqwd-vj5e.json?$limit=400`);
for (const id of ["pv22", "bal22", "cor22"]) {
  const meta = JSON.parse(fs.readFileSync(path.join(D, `${id}_meta.json`)));
  const H = meta.weather.hours, t0 = toUTC(H[0].time), t1 = toUTC(H.at(-1).time);
  const near = stations.map((s) => ({ codi: s.codi_estacio, nom: s.nom_estacio, lat: +s.latitud, lon: +s.longitud, alt: +s.altitud }))
    .map((s) => ({ ...s, km: Math.hypot((s.lat - meta.lat) * 111.2, (s.lon - meta.lon) * 111.2 * Math.cos(meta.lat * Math.PI / 180)) }))
    .filter((s) => s.km < 25).sort((a, b) => a.km - b.km);
  const iso = (d) => d.toISOString().slice(0, 19);
  const obs = [];
  for (const s of near) {
    const rows = await get(`${XEMA}/nzvn-apee.json?$where=codi_estacio='${s.codi}' and data_lectura between '${iso(t0)}' and '${iso(t1)}' and codi_variable in('30','31','46','47')&$limit=5000`);
    const by = {}; // por marca de tiempo completa (XEMA etiqueta cada intervalo de 30 min por su inicio); solo datos válidos
    for (const r of rows) { if (r.codi_estat && r.codi_estat !== "V") continue; (by[r.data_lectura.slice(0, 16)] ??= {})[r.codi_variable] = +r.valor_lectura; }
    const LOG = Math.log(10 / 0.1) / Math.log(2 / 0.1); // perfil logarítmico 2 m → 10 m (z0 = 0,1 m) ≈ 1,54
    const series = H.map((h) => { // media vectorial de los intervalos [H−30, H) y [H, H+30): centrada en la hora en punto
      const tH = toUTC(h.time).getTime(); let x = 0, y = 0, n = 0, h10 = true;
      for (const dt of [-30, 0]) {
        const v = by[iso(new Date(tH + dt * 60e3)).slice(0, 16)]; if (!v) continue;
        let u, d; if (v[30] != null && v[31] != null) { u = v[30]; d = v[31]; } else if (v[46] != null && v[47] != null) { u = v[46] * LOG; d = v[47]; h10 = false; } else continue;
        x += u * Math.sin(d * Math.PI / 180); y += u * Math.cos(d * Math.PI / 180); n++;
      }
      if (!n) return null;
      return { wind: +(Math.hypot(x, y) / n * 3.6).toFixed(1), dir: Math.round((Math.atan2(x, y) * 180 / Math.PI + 360) % 360), h10 };
    });
    if (series.filter(Boolean).length >= H.length / 2) obs.push({ ...s, km: +s.km.toFixed(1), series });
  }
  const models = {};
  const [wlat, wlon] = WPT[id]; // mismo punto que la meteo base
  const wq = `latitude=${wlat}&longitude=${wlon}&hourly=wind_speed_10m,wind_direction_10m&start_date=${iso(new Date(t0 - 864e5)).slice(0, 10)}&end_date=${H.at(-1).time.slice(0, 10)}&timezone=GMT`; // en GMT: Open-Meteo no aplica bien el horario de verano en históricos
  for (const [name, base] of [["gfs", "https://historical-forecast-api.open-meteo.com/v1/forecast?models=gfs_seamless&"], ["ukmo", "https://historical-forecast-api.open-meteo.com/v1/forecast?models=ukmo_seamless&"], ["era5", "https://archive-api.open-meteo.com/v1/archive?models=era5&"]]) {
    try {
      const j = await get(base + wq);
      models[name] = H.map((h) => { const k = j.hourly.time.indexOf(iso(toUTC(h.time)).slice(0, 16)); const u = j.hourly.wind_speed_10m[k], d = j.hourly.wind_direction_10m[k]; return u == null || d == null ? null : { wind: u, dir: d }; });
    } catch (e) { console.log(id, name, e.message); }
  }
  fs.writeFileSync(path.join(D, `${id}_viento.json`), JSON.stringify({ estaciones: obs, modelos: models }, null, 1));
  console.log(id, "estaciones con viento:", obs.map((s) => `${s.nom} (${s.km} km, ${s.series[0]?.wind}@${s.series[0]?.dir})`).join(" · "));
  console.log("   meteo usada:", H.slice(0, 4).map((h) => h.wind + "@" + h.dir).join(" "), "| modelos h0:", Object.entries(models).map(([k, v]) => k + " " + v[0]?.wind + "@" + v[0]?.dir).join(" "));
}
