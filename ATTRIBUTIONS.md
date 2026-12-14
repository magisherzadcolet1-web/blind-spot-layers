# Data sources and attributions

The code in this repository is Apache-2.0 and the project's own docs/results are CC BY 4.0
(see [`LICENSE-docs.md`](LICENSE-docs.md)). **Everything listed here belongs to third parties and keeps its
own licence.** If you reuse the data, the maps or the web demo, keep these credits.

Items marked **(to verify)** were not checked against the provider's current terms when this repository
was prepared. Check them before any public or commercial use.

## Used by the web demo (`site/`) at run time

| Source | What it gives | Where | Required credit / terms |
|---|---|---|---|
| **Open-Meteo** (forecast, historical-forecast and geocoding APIs) | Hourly weather (wind, temperature, humidity, rain) and place search | `site/data.js`, `site/app.js` | Data under **CC BY 4.0**: "Weather data by [Open-Meteo.com](https://open-meteo.com/)". **The free API is for non-commercial use only** (fair-use limit of about 10,000 calls/day). Any commercial use needs a paid Open-Meteo plan. Terms: https://open-meteo.com/en/terms |
| **Copernicus ERA5** (via Open-Meteo archive API) | Reanalysis wind, used only in the wind-source comparison | `validacion/tools/fetch_viento.mjs` | "**Contains modified Copernicus Climate Change Service information [2022]**. Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains." |
| **NOAA GFS** (via Open-Meteo) | Model wind, wind-source comparison only | `validacion/tools/fetch_viento.mjs` | US public domain (NOAA/NCEP). Credit as good practice |
| **UK Met Office UKMO** (via Open-Meteo) | Model wind, wind-source comparison only | `validacion/tools/fetch_viento.mjs` | Met Office licence **(to verify)**. For that reason the raw wind time series are **not** included in this repository; only derived scores are |
| **Terrarium elevation tiles** (Mapzen / Tilezen "joerd", hosted on AWS Open Data) | Elevation grid | `site/data.js` | Attribution per source, see https://github.com/tilezen/joerd/blob/master/docs/attribution.md. For Europe this includes **EU-DEM**: "Produced using Copernicus data and information funded by the European Union - EU-DEM layers", plus SRTM (NASA/USGS, public domain) and other sources listed there |
| **Esri Sentinel-2 10 m Land Use/Land Cover** (Impact Observatory, Microsoft and Esri) | Vegetation / land-cover classes, mapped to fuel types | `site/data.js` | **CC BY 4.0 (to verify on the Esri item page)**: "Esri Land Cover, Sentinel-2 10 m, © Impact Observatory, Microsoft and Esri". Contains modified Copernicus Sentinel data |
| **Esri World Imagery** basemap | Satellite background map | `site/app.js` | Display only, with full attribution: "Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community". Tiles may **not** be downloaded or redistributed. Esri terms apply |
| **OpenStreetMap** tiles | Street basemap | `site/app.js` | "© OpenStreetMap contributors" (ODbL, https://www.openstreetmap.org/copyright). Heavy use must follow the OSM tile usage policy: https://operations.osmfoundation.org/policies/tiles/ |
| **OpenTopoMap** tiles | Topographic basemap | `site/app.js` | "Map data: © OpenStreetMap contributors, SRTM. Map style: © OpenTopoMap (CC BY-SA)" |
| **Leaflet** 1.9.4 (loaded from cdnjs) | Web map library | `site/index.html` | BSD-2-Clause, © Volodymyr Agafonkin and contributors |

The attribution strings in `site/app.js` were updated for this repository to include the Esri, OpenStreetMap,
OpenTopoMap, Terrarium/EU-DEM, Esri Land Cover and Open-Meteo credits above.

## Used by the validation (`validacion/`)

| Source | What it gives | Where | Required credit / terms |
|---|---|---|---|
| **Generalitat de Catalunya**, Departament d'Agricultura / Agents Rurals: official burned-area perimeters (SHP, 1986-2024, ETRS89 UTM 31N) | Final perimeter of each test fire | `validacion/datos/*.geojson` (single-fire extracts) | Open data with attribution **(exact licence to verify)**. Source: https://agricultura.gencat.cat/ca/serveis/cartografia-sig/bases-cartografiques/boscos/incendis-forestals/incendis-forestals-format-shp/ . The full yearly shapefiles are **not** redistributed here; download them from that page |
| **NASA FIRMS** (MODIS Collection 6.1 and VIIRS 375 m from Suomi-NPP and NOAA-20) | Active-fire detections | `validacion/datos/raw/firms/*.csv` | "We acknowledge the use of data and imagery from LANCE FIRMS operated by NASA's Earth Science Data and Information System (ESDIS) with funding provided by NASA Headquarters." Cite the product DOIs, e.g. MODIS MCD14DL `10.5067/FIRMS/MODIS/MCD14DL.NRT.0061`, VIIRS S-NPP `10.5067/FIRMS/VIIRS/VNP14IMGT_NRT.002`, VIIRS NOAA-20 `10.5067/FIRMS/VIIRS/VJ114IMGT_NRT.002` (**to verify** which DOI applies to the yearly archive files). Source: https://firms.modaps.eosdis.nasa.gov/download/ . The CSVs here are **subsets**: only rows inside the 10 study grids are kept (about 1,400 of 190,000 rows) |
| **Servei Meteorològic de Catalunya (Meteocat)**, XEMA station network, via the Generalitat open-data portal | Measured wind at stations within 25 km, wind-source comparison only | `validacion/tools/fetch_viento.mjs` | "Font: Servei Meteorològic de Catalunya" **(licence to verify)**. Portal: https://analisi.transparenciacatalunya.cat/ . Raw series are not included; re-download with the script |
| Open-Meteo, Terrarium/EU-DEM and Esri Land Cover (see above) | Weather, elevation and fuel grids stored for each case | `validacion/datos/*_meta.json`, `*_elev.f32`, `*_fuel.u8` | Same credits as above. These files are derived copies saved by `site/exportar.html` |
| **GBIF.org** occurrence records (many publishers: iNaturalist, eBird/Cornell Lab, national and regional collections; list per fire in the snapshot) | Small species records for the fifth layer of `site/blind-spots.html` | `data/gbif/*.json` (trimmed records, query URLs, fetch date, dataset list), `site/blind-spots/species.js` | Licence is set **per dataset / record**: CC0 1.0, CC BY 4.0 or CC BY-NC 4.0 (stored per record in `license`). Cite as "GBIF.org (<fetch date>) GBIF Occurrence Search" and credit the datasets listed in the snapshot. For a formal publication, make a GBIF download to get a citable DOI (not done here). **CC BY-NC records are not shown on the page** because a non-commercial licence may not fit every reuse of this repository; they remain in the snapshot only so the counts are transparent (**to verify** whether even that is wanted before publishing). Source: https://www.gbif.org/developer/occurrence |
| Press reports (Nació Digital, Catalan News, 3Cat and others) | Ignition times and a few "X ha at time T" figures | `validacion/datos/casos.json`, comments in `validacion/tools/` | Facts only, no text copied. Links are in `validacion/VALIDACION.md` |

## Scientific methods referenced in the code
- Anderson (1983) elliptical fire shape; McArthur slope factor; Rothermel / Simard moisture effects (see comments in `site/sim.js`).
- MicroMet terrain wind adjustment: Liston, G. E. and Elder, K. (2006), *Journal of Hydrometeorology* 7.
