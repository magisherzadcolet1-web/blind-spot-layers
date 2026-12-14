// Corrige la meteo de los casos: antes salía 1 h corrida en verano (desfase único de Open-Meteo). Guarda la antigua en weather_v1.
import fs from "node:fs";
import path from "node:path";
import { fetchWeather } from "../../site/data.js";
import { D } from "./valcore.mjs";
const CASES = { pv22: ["2022-07-17T13:00", 30, 41.69, 1.90], bal22: ["2022-06-15T13:00", 48, 41.917, 1.017], cor22: ["2022-06-15T15:00", 36, 41.115, 0.49] };
for (const [id, [start, hours, wlat, wlon]] of Object.entries(CASES)) {
  const f = path.join(D, `${id}_meta.json`), meta = JSON.parse(fs.readFileSync(f));
  meta.weather_v1 ??= meta.weather;
  meta.weather = await fetchWeather(wlat, wlon, new Date(start + ":00+02:00"), hours);
  fs.writeFileSync(f, JSON.stringify(meta));
  const a = meta.weather_v1.hours, b = meta.weather.hours;
  console.log(id, b[0].time, "antes:", a.slice(0, 4).map((h) => h.wind + "@" + h.dir).join(" "), "| ahora:", b.slice(0, 4).map((h) => h.wind + "@" + h.dir).join(" "), "| ¿ahora[1]==antes[0]?", b[1].dir === a[0].dir);
}
