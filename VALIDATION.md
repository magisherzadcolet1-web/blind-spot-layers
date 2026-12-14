# Validation summary (model v0.2.1)

This is a short English summary. All numbers come from the result files linked below. The original, more detailed
lab notes are in Spanish: [`validacion/VALIDACION.md`](validacion/VALIDACION.md) (calibration and blind test),
[`validacion/VIENTO.md`](validacion/VIENTO.md) (terrain wind, the 1-hour weather bug, wind sources) and
[`validacion/ASIMILACION.md`](validacion/ASIMILACION.md) (satellite filtering).

**Bottom line:** in this small test the model gets the *direction* of spread roughly right. It does *not* get the
*timing* right (how many hectares at a given hour). It is not a validated or operational tool.

## What is measured

- **Shape score (Sørensen / Dice index, 0 = no overlap, 1 = perfect).** The simulation runs until it has burned
  the same area as the official final perimeter, then the two shapes are compared. This measures *where* the fire
  goes, not *when*. It uses the final area, which nobody knows while a fire is burning.
- **Pace.** Simulated area at a time for which a press report gives a figure (for example "977 ha at 17:32").
  Reported as a ratio, simulated ÷ reported.
- Perimeters: official Generalitat de Catalunya shapefiles. Start times and partial areas: press reports.

## How ignition points were placed (important)

None of these tests is blind to the ignition point. The ignition was always snapped to a cell **inside the
official final perimeter**, so it already uses the answer:

| Fire | Ignition placement |
|---|---|
| Pont de Vilomara | the southernmost burned cell of the final perimeter |
| Baldomar | burned cell nearest to the village named in the press (661 m away) |
| Corbera d'Ebre | burned cell nearest to the place named in the press, "les Camposines" (**3.4 km away**) |
| 7 newer fires | centre of the first satellite (FIRMS) detections, then snapped to the nearest burned cell |

## 1. Calibration (2 fires) and blind parameter test (1 fire)

Parameters were chosen with a grid search of 72 combinations on two fires
([`calibracion_conjunta.json`](validacion/resultados/calibracion_conjunta.json)), then applied unchanged to a third
fire ([`cor22_prueba_ciega.json`](validacion/resultados/cor22_prueba_ciega.json)). Weather: Open-Meteo historical
forecast, after fixing the 1-hour daylight-saving bug ([`fuentes_viento.json`](validacion/resultados/fuentes_viento.json), "meteo corregida").

| | Pont de Vilomara, 17/07/2022 | Baldomar (Artesa de Segre), 15/06/2022 | **Corbera d'Ebre, 15/06/2022** |
|---|---|---|---|
| Role | calibration | calibration | **blind parameter test** |
| Official perimeter | ≈1,580 ha | ≈2,684 ha | ≈375 ha |
| **Shape score v0.2.1** | **0.49** | **0.79** | **0.44** |
| Shape score v0.1 (before calibration) | 0.44 | 0.39 | 0.41 |
| Reported area at time T | 977 ha at 17:32 | ≈520 ha at 20:30 | ≈250 ha at 21:00 |
| Modelled area at time T | 382 ha | 570 ha | **2,686 ha** |
| Pace ratio | **×0.4** | ×1.1 | **×10.7** |

- Speed error across these three fires: **×0.4 to ×11**.
- Corbera, the only blind test, is the worst case. At 21:00 the model has burned 2,686 ha against about 250 reported,
  and the shape score at that hour drops to **0.25**. The model has no fire suppression: the real fire was stopped
  by firefighters.
- Before the daylight-saving fix the scores were 0.47 / 0.82 / 0.52 (kept in
  [`validacion/resultados/v02/`](validacion/resultados/v02/)). Corbera fell from 0.52 to 0.44 just by correcting one
  hour of weather, which shows how fragile three-fire results are.
- Ablation of the three v0.2 changes (crops burn slowly, crown-fire boost, lower wind sensitivity): no single change
  improves all three fires; only the combination does. See the table in `validacion/VALIDACION.md`.

Maps (orange = both, red = model only, blue = real only, white square = ignition):
[`pv22_conjunto.png`](validacion/resultados/pv22_conjunto.png),
[`bal22_conjunto.png`](validacion/resultados/bal22_conjunto.png),
[`cor22_calibrado.png`](validacion/resultados/cor22_calibrado.png).

## 2. Wind: terrain adjustment and five wind sources

([`fuentes_viento.json`](validacion/resultados/fuentes_viento.json), [`conjunto_fuentes.json`](validacion/resultados/conjunto_fuentes.json))

- A simple terrain wind model (valley channelling + MicroMet) changed the mean shape score by about +0.01. It is
  switched **off** by default (`CAL.terrain = 0` in `site/sim.js`).
- Shape score by wind source (Pont de Vilomara / Baldomar / Corbera):

| Wind source | PV | BAL | COR |
|---|---|---|---|
| Open-Meteo best-match (default) | 0.49 | 0.79 | 0.44 |
| Meteocat stations, direction only | 0.51 | 0.76 | 0.29 |
| Meteocat stations, direction + speed | 0.30 | 0.69 | 0.38 |
| GFS | 0.54 | 0.67 | 0.45 |
| UKMO | 0.61 | 0.64 | 0.33 |
| ERA5 | 0.35 | 0.64 | 0.42 |

- Changing the wind source moves the score by up to about ±0.15, and **no source wins on all three fires**.

## 3. Satellite filtering (NASA FIRMS)

300 perturbed scenarios per fire (wind turned up to ±45°, speed ×0.25-4). Each scenario is scored against the
satellite detections of the first hours, and the best 10 % are kept.

**On the three original fires** (`*_asimilacion_*.json`):

| Fire | Unfiltered ensemble | Filtered | Note |
|---|---|---|---|
| Pont de Vilomara | 0.52 | **0.74** | calibration fire, so not independent |
| Baldomar | 0.71 | 0.76 | calibration fire |
| Corbera d'Ebre | 0.41 | 0.48 | very few detections |

On Pont de Vilomara the filtered scenarios ran about 4 times too fast (median ≈3,860 ha at 4.5 h against 977 ha).

**On 7 newer fires not used for calibration** ([`asim2_nuevos.jsonl`](validacion/resultados/asim2_nuevos.jsonl),
4-hour window). Pace ratios are shown as a factor (over or under, the file stores only |log|):

| Fire | Detections used | Single run: shape / pace | Ensemble: shape | Filtered: shape / pace |
|---|---|---|---|---|
| El Perelló 2019 | 32 | 0.68 / ×27 | 0.64 | **0.75** / ×23 |
| Santa Coloma de Queralt 2021 | 4 | 0.00* / ×47 | 0.33 | 0.22 / ×40 |
| Llançà 2021 | 30 | 0.68 / ×16 | 0.70 | 0.68 / ×19 |
| Ciutadilla 2024 | 11 | 0.56 / ×3.2 | 0.53 | 0.55 / **×1.6** |
| Torre de l'Espanyol 2019 | 39 | 0.50 / ×3.5 | 0.43 | 0.45 / **×1.7** |
| Roses 2022 (February, night) | 0 | 0.36 / ×4.1 | 0.35 | no detections in window |
| Portbou August 2023 | 0 | 0.07 / ×7.0 | 0.09 | **discarded**: no detections inside the perimeter, data do not match |

\* the single run never reached the final area.

- Across the 5 fires that had detections, the mean ensemble shape score goes from **0.52 to 0.53**: no real gain.
  Filtering helped clearly in 1 fire (El Perelló), hurt in 1 (Santa Coloma) and fixed pace in 2 (Ciutadilla and
  Torre de l'Espanyol).
- On these newer fires the single-run pace error is **×3 to ×47**, much worse than the ×0.4-×11 of the three
  original fires.
- Maps: `*_asim2_hull.png` in [`validacion/resultados/`](validacion/resultados/).

## How many fires?

**10 fires were processed**: 3 original (2 calibration + 1 blind parameter test) and 7 newer ones, of which 1
(Portbou) was discarded. This is a first signal, not a statistical validation.

## Reproduce

See "How to run" in [`README.md`](README.md). From this folder, with Node 18+ and `ffmpeg` on the PATH (used only to
write PNG maps), `npm run calibrate`, `npm run blind-test` and `npm run satellite-new-fires` reproduce
`calibracion_conjunta.json`, `cor22_prueba_ciega.json` and `per19_asim2_240_hull.json` exactly (checked on 14/12/2026).
