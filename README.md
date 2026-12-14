# Blind Spot Layers: an experimental wildfire spread model

> **NOT an operational tool. Do not use it for emergencies, evacuations or any safety decision.**
> It is a research and learning project. Its speed predictions are wrong by large factors (see below).
> In an emergency, follow your local fire service and civil protection.

This is a small wildfire spread simulator that runs in the browser, plus the scripts and data used to test it
against real fires in Catalonia (Spain). You click an ignition point on a map and pick a start time. It downloads real
hourly weather, elevation and land cover for the area and shows how far the fire could spread hour by hour, with a
set of perturbed scenarios to show uncertainty.

It was built in November 2026 by Magí Sherzad Colet, then 18, working with AI coding agents that he directed
(see [How this was built](#how-this-was-built)). The point of publishing it is the testing, not the model: what it
gets right, what it gets wrong, and where the data have blind spots.

## What was tested, in short

Full summary with links to every result file: **[VALIDATION.md](VALIDATION.md)**.

- **10 historical fires processed** (Catalonia, 2019-2024), compared with the official burned-area perimeters of the
  Generalitat de Catalunya.
- **2 fires used for calibration** (Pont de Vilomara 2022, Baldomar 2022) and **1 blind parameter test** (Corbera d'Ebre 2022).
  The other 7 fires were used for a satellite-filtering experiment; 1 of them (Portbou 2023) was discarded because
  the data did not match.
- **Shape** (Sørensen score at equal burned area, 0-1): **0.49** Pont de Vilomara, **0.79** Baldomar, **0.44** Corbera
  d'Ebre. Corbera, the only blind test, is the worst of the three.
- **Speed** (modelled ÷ reported area at a given hour): wrong by **×0.4 to ×11** on those three fires. In Corbera the
  model had burned **2,686 ha at 21:00 against about 250 ha reported**. On the 7 newer fires the error was ×3 to ×47.
- **The blind test is blind for the parameters, not for the ignition point.** In every case the ignition was placed
  inside the official final perimeter, so it already uses the answer. In Corbera it ended up 3.4 km from the place
  named in the press.
- The shape score uses the *final* burned area, which nobody knows during a real fire. It measures the direction of
  spread, not a real-time prediction.
- Filtering scenarios with NASA FIRMS satellite detections raised the shape score clearly in 1 of the 5 newer fires
  that had detections (El Perelló, 0.64 to 0.75), made 1 worse, and did not change the average (0.52 to 0.53).

Fair one-line summary: *evaluated against 10 historical Catalan fires; direction roughly acceptable, timing not.*

## How to run

Requirements: **Node.js 18 or newer**. No npm packages are needed. `ffmpeg` on the PATH is needed only by the
validation scripts that write PNG maps.

```bash
npm test                      # quick engine check on a flat synthetic grid (prints numbers, < 1 s)
npm run serve                 # web demo at http://127.0.0.1:4330 (needs internet for weather, elevation, tiles)
npm run calibrate             # grid search on the 2 calibration fires (72 combinations, about 40 s)
npm run blind-test            # applies the calibrated parameters to Corbera d'Ebre
npm run satellite-new-fires   # satellite filtering on El Perelló 2019 (300 scenarios, about 35 s)
npm run blind-spots-data      # rebuilds the data for the layer-comparison page site/blind-spots.html (< 1 s)
```

Other experiments (run from the repository root):

```bash
node validacion/tools/asim2.mjs <id> 240 hull 300           # any newer fire; ids in validacion/datos/casos.json
node validacion/tools/asimilacion.mjs 300 180 0 precision   # satellite filtering, original fires (0 = PV, 1 = Baldomar, 2 = Corbera)
node validacion/tools/ablacion.mjs                          # effect of each v0.2 change on its own
node validacion/tools/fetch_viento.mjs                      # re-download station and model winds (needs internet)
node validacion/tools/viento.mjs                            # wind-source comparison (run fetch_viento.mjs first)
```

On 14/12/2026 `npm run calibrate`, `npm run blind-test` and `npm run satellite-new-fires` were run from a clean copy
of this folder. They reproduced the stored result files exactly. Running them overwrites the files in
`validacion/resultados/`.

### Data included and data you re-download

Included (about 25 MB): for each of the 10 fires, a 30 m grid of elevation (`*_elev.f32`), fuel class
(`*_fuel.u8`), hourly weather and grid geometry (`*_meta.json`), and the official final perimeter (`*.geojson`).
Also a small subset of NASA FIRMS detections (only the rows inside the 10 study areas).

Not included, and how to get them:
- **Full perimeter shapefiles** (Generalitat de Catalunya, 1986-2024): download from the
  [Generalitat SHP page](https://agricultura.gencat.cat/ca/serveis/cartografia-sig/bases-cartografiques/boscos/incendis-forestals/incendis-forestals-format-shp/),
  unzip into `validacion/datos/raw/`, then extract one fire with
  `node validacion/tools/shp2geojson.js validacion/datos/raw/incendis <record index> validacion/datos/<name>.geojson`.
- **Full FIRMS country files**: [FIRMS archive download](https://firms.modaps.eosdis.nasa.gov/download/)
  (Spain, MODIS and VIIRS, yearly CSV). Put the CSVs in `validacion/datos/raw/firms/`.
- **Station and model wind series** (Meteocat XEMA, GFS, UKMO, ERA5): `node validacion/tools/fetch_viento.mjs`.
  They are not redistributed because some of their licences were not verified.
- **A new case grid**: start `npm run serve`, then open `site/exportar.html` with parameters, for example
  `http://127.0.0.1:4330/exportar.html?id=pv22&lat=41.715&lon=1.895&half=7&cell=30&start=2022-07-17T13:00&hours=30&wlat=41.69&wlon=1.90`.
  It downloads the grid and weather and saves them into `validacion/datos/` through the local server.

### Layer-comparison page

`site/blind-spots.html` is a static page (no server code, no API keys) that overlays, for Pont de Vilomara 2022 and
Corbera d'Ebre 2022, the official final perimeter, VIIRS satellite detections and the model output at the same hour,
with an agreement map, the areas of each agree/disagree combination, a provenance panel and one clearly labelled
*fictional* example annotation. Its data (`site/blind-spots/data.js`) are computed by
`validacion/tools/blind_spots_export.mjs`. A fifth layer shows small species records from GBIF (insects, plants,
fungi and lichens, birds, other) inside each official perimeter and in a ring 0-2 km outside it, before and after the
fire, with a count table. Absence of records is not absence of species: the layer shows where nobody has published
observations. The GBIF snapshot (query URLs, fetch date, licence per record, dataset list) is stored in `data/gbif/`;
`npm run species-data` re-fetches it from the public GBIF API (no key, a few minutes) and
`node validacion/tools/gbif_species.mjs --offline` rebuilds `site/blind-spots/species.js` from the stored snapshot.
Only CC0 and CC BY records were downloaded and are shown; CC BY-NC records were excluded (not downloaded, not stored; only GBIF's licence count for the search box is kept). Serve the repository root with any static server and open
`/site/blind-spots.html` (the links to VALIDATION.md and ATTRIBUTIONS.md are relative to the root). It needs internet
only for the basemap tiles and Leaflet.

## How the model works (short)

- Grid of 30 m cells. The fire arrival time is computed with a shortest-path method (Dijkstra) over 16 neighbours,
  updated with hourly weather.
- Spread rate per cell from a base rate per fuel class, an elliptical wind shape (Anderson 1983, as used in FARSITE),
  a slope factor (McArthur), fuel moisture from temperature and humidity (Simard 1968) with Rothermel-style damping, and
  rain stopping spread.
- v0.2 calibration: crops burn slowly (0.5 m/min), crown-fire boost ×2 in forest above 8 m/min, wind factor exp(0.07·U).
- Uncertainty: a set of scenarios with perturbed wind speed and direction, shown as a probability map.
- Engine: [`site/sim.js`](site/sim.js). Data download: [`site/data.js`](site/data.js). Map UI: [`site/app.js`](site/app.js).

## Blind spots (known limitations)

These are the things the model does not see, or that the testing cannot show yet.

1. **No firefighting.** Suppression is not modelled at all, which is the main reason the area at a given hour is so
   wrong (Corbera: ×10.7).
2. **No spotting.** Embers that start new fires ahead of the front are ignored.
3. **One wind for the whole area.** Weather is taken from one point. The terrain-wind option is off because it did not
   help, and no wind source (model, reanalysis or stations) was best on all fires.
4. **Generic fuels.** Fuel comes from a global 10 m land-cover map with a handful of classes, not from Catalan fuel models.
5. **The ignition point uses the answer.** It is always snapped into the final official perimeter.
6. **The main score uses the final area,** which is not known during a real fire.
7. **Very few fires, one region.** 10 fires, all in Catalonia, almost all in summer. One blind test. Nothing here is
   statistically meaningful.
8. **Base spread rates were first tuned by eye** on a hypothetical case, before any real validation.
9. **Satellite pixels are coarse** (375 m to 1 km). Treating every detection pixel as burned makes the fire look
   bigger than it is, so satellite filtering does not fix speed.
10. **Rain.** The built-in check (`npm test`) shows that after two hours of rain the fire does not restart within
    the 6-hour test, although the test comment and the engine comments expect it to resume. Possibly the wetness
    memory is too strong; this is an open issue, not yet investigated.
11. **Time zone.** The web demo reads the start time in the browser's time zone, not the fire's.
12. **No automated pass/fail tests.** `test_sim.mjs` prints numbers for a human to check.
13. **Language.** The web interface, code comments and the original lab notes in `validacion/*.md` are in Spanish.
    The README, VALIDATION and ATTRIBUTIONS files are in English.
14. **Free weather API.** The demo uses the free Open-Meteo API, which is for non-commercial use only. If this
    project is ever run with paid funding or by a company, check with Open-Meteo whether a paid plan is needed.

## How this was built

Most of the code was written by AI coding agents (Anthropic's Claude Code and OpenAI's Codex) working under
Magí's direction. Magí defined the goal and the questions, chose the historical fires, gathered and checked the
official perimeters, ignition times and press figures, ran the tests, compared the results with what really
happened, and decided what could honestly be claimed. One agent's work was regularly reviewed by the other in
read-only mode. Those reviews caught real bugs: a one-hour daylight-saving shift in the historical weather, a sign
error in the terrain-wind code, a vote-counting error in the satellite experiment and several others. They also
made several claims more modest. The bugs and corrections are documented in the lab notes in `validacion/`.

## Repository layout

```
site/                 web demo: sim.js (engine), data.js (downloads), app.js (map UI), index.html, exportar.html
serve.mjs             local static server (127.0.0.1 only)
test_sim.mjs          quick engine check
validacion/tools/     validation scripts (valcore.mjs is the shared core)
validacion/datos/     case grids, perimeters, casos.json, FIRMS subset   ("datos" = data)
validacion/resultados/ result JSON, logs and PNG maps                    ("resultados" = results)
validacion/*.md       original lab notes (Spanish)
```

## Licence and attribution

- Code: **Apache License 2.0** ([LICENSE](LICENSE)). This is an assumption made when preparing the repository; the
  author may switch to MIT or another OSI licence.
- Documentation and result files: **CC BY 4.0** ([LICENSE-docs.md](LICENSE-docs.md)).
- Third-party data keep their own licences. **Required credits are in [ATTRIBUTIONS.md](ATTRIBUTIONS.md)**, including:
  Open-Meteo (CC BY 4.0; free API non-commercial only); "Contains modified Copernicus Climate Change Service
  information" (ERA5); EU-DEM ("Produced using Copernicus data and information funded by the European Union - EU-DEM
  layers") via Terrarium/Tilezen elevation tiles; Esri Sentinel-2 Land Cover (Impact Observatory, Microsoft, Esri);
  Esri World Imagery and © OpenStreetMap contributors basemaps; NASA LANCE FIRMS; Generalitat de Catalunya fire
  perimeters and Servei Meteorològic de Catalunya (both under the Llicència oberta d'ús d'informació - Catalunya:
  cite the source and the date of last update, do not alter the content); GBIF.org occurrence records (CC0 / CC BY
  only; CC BY-NC records excluded; licence per record).
- Third-party data stored in this repository: Open-Meteo hourly weather in `validacion/datos/*_meta.json`;
  derived elevation and fuel grids (`*_elev.f32`, `*_fuel.u8`); one-fire perimeter extracts (`*.geojson`); a FIRMS
  subset (`validacion/datos/raw/firms/`); GBIF snapshots (`data/gbif/`). Raw Meteocat, GFS, UKMO and ERA5 series are
  not stored. The changes made to them are listed at the top of ATTRIBUTIONS.md.

## Printable terrain model

`terrain-model/` holds a tactile model of the 2022 Pont de Vilomara burn scar. It is 180 × 180 mm, with a vertical exaggeration of ×2.5. The official perimeter is engraved as a groove, and there are three pin holes for annotations (see `legend.txt`). `preview.png` is a render, not a photo. The STL is about 52 MB and is regenerated with `blender -b --python terrain-model/scripts/build_maqueta.py`. Elevation data: Copernicus EU-DEM / SRTM via Terrarium tiles. Perimeter: Generalitat de Catalunya. Landmarks: © OpenStreetMap contributors (ODbL).
