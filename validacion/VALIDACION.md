# Validación del simulador con incendios reales · 15/11/2026

> **Corrección del 16/11:** la meteo de estos tres incendios iba una hora adelantada, por un fallo de horario de verano. Con la meteo corregida, la forma con v0.2.1 es **0,49 / 0,79 / 0,44** (Corbera, prueba ciega, baja de 0,52 a 0,44) y la calibración da los mismos parámetros. Las tablas de abajo son las originales, con la meteo antigua; los resultados de entonces están en `resultados/v02/`. Detalles y pruebas del viento en [VIENTO.md](VIENTO.md).

Primera comparación del motor con incendios reales. Los perímetros finales son los oficiales de la Generalitat (Agents Rurals, `incendis22.zip`). Las horas de inicio y las superficies parciales salen de la prensa.

## Qué se ha medido
- **Forma**: se deja correr la simulación hasta que quema la misma superficie que el incendio real y se calcula el **índice de Sørensen** (0 = no coinciden en nada, 1 = coinciden perfectamente). Así se mide **hacia dónde va** el fuego, sin depender de la velocidad.
- **Ritmo**: superficie simulada a la hora en que la prensa da una cifra (por ejemplo, 977 ha a las 17:32 en Pont de Vilomara).
- Método: se **calibra con 2 incendios** y se hace **una prueba ciega con un tercero**, sin tocar nada. Un solo incendio no basta: lo que se ajustó primero con Pont de Vilomara empeoró Baldomar.

## Incendios
| Incendio | Fecha e inicio | Perímetro oficial | Uso |
|---|---|---|---|
| Pont de Vilomara (Bages) | 17/07/2022, ≈13:00, Vallhonesta | 1.580 ha | calibración |
| Baldomar, Artesa de Segre (Noguera) | 15/06/2022, ≈13:30 | 2.683 ha (varios días) | calibración |
| Corbera d'Ebre (Terra Alta) | 15/06/2022, ≈15:00, Camposines | 374 ha | **prueba ciega** |

## Resultados
| | Pont de Vilomara | Baldomar | Corbera (ciega) |
|---|---|---|---|
| Forma v0.1 | 0,44 | 0,42 | 0,48 |
| **Forma v0.2** | **0,47** | **0,82** | **0,52** |
| Ritmo real | 977 ha a las 4,5 h | ≈500 ha a las 7,5 h | ≈250 ha a las 6 h |
| Ritmo v0.1 | 386 ha (×0,4) | 4.810 ha (×9) | 4.731 ha (×19) |
| Ritmo v0.2 | 370 ha (×0,4) | 773 ha (×1,5) | 2.655 ha (×11) |

Mapas en `resultados/` (naranja: coinciden · rojo: el modelo quema de más · azul: el modelo no llega · cuadrado blanco: foco):
- Pont de Vilomara: `pv22_conjunto.png`
- Baldomar: `bal22_conjunto.png`
- Corbera: `cor22_calibrado.png`

## Qué ha cambiado en el motor (v0.2)
1. **Los cultivos casi no propagan**: velocidad base de 4 → 0,5 m/min. En Baldomar el fuego real esquivó los campos y el modelo los quemaba como si fueran matorral.
2. **Fuego de copas en bosque**: cuando la cabeza supera los 8 m/min en superficie, la parte delantera va ×2.
3. **Menos sensibilidad al viento**: factor exp(0,07·U) en lugar de exp(0,1·U).

Efecto de cada cambio por separado (forma a igual área; `tools/ablacion.mjs`):

| | Pont de Vilomara | Baldomar | Corbera |
|---|---|---|---|
| v0.1 | 0,44 | 0,42 | 0,48 |
| solo cultivos 0,5 | 0,45 | 0,70 | 0,48 |
| solo copas ×2 | 0,54 | 0,27 | 0,51 |
| solo viento 0,07 | 0,34 | 0,53 | 0,48 |
| v0.2 (los tres) | 0,47 | 0,82 | 0,52 |

No hay un cambio que mejore todos los casos: los cultivos ayudan sobre todo en Baldomar, y el fuego de copas ayuda en Pont de Vilomara y en Corbera pero, solo, empeora Baldomar. La combinación es la única que mejora los tres.

## Lo que dice la validación (con franqueza)
- **Forma a igual superficie: aceptable.** Cuando el modelo ha quemado tantas hectáreas como el incendio real, la mancha se parece a la real (Sørensen 0,47–0,82), aunque desplazada. Esto mide **hacia dónde** va, **no cuándo**.
- **A una hora concreta: mala.** En Corbera, a las 21:00 el modelo lleva 2.655 ha frente a unas 250 reales, y el Sørensen a esa hora baja a 0,25. Se equivoca de ×0,4 a ×11 en superficie. El modelo no sabe nada de la **extinción** (Bombers, medios aéreos): Corbera tenía un potencial de 8.000 ha y se quedó en 400. Hoy no sirve para decir «a las 18:00 habrá X ha».
- **El viento de la meteo pesa mucho.** En Pont de Vilomara, girar el viento 15–30° hacia el sur sube la forma de 0,54 a 0,68–0,72 (con el primer ajuste). El viento real seguía el valle del Llobregat y el modelo meteorológico (1–11 km) no lo ve. Aún no está comparado con las otras fuentes de error (focos, combustible, extinción).
- **Los focos dependen del perímetro.** Se han puesto en la celda quemada más cercana al lugar citado por la prensa, así que la posición del foco ya usa el resultado que se quiere comprobar. En Corbera queda a 3,4 km del punto «les Camposines» de OSM. Por eso la «prueba ciega» lo es para los parámetros, no para el foco.
- **3 incendios es muy poco.** Esto es una primera señal, no una validación estadística.

## Próximos pasos técnicos
1. **Viento ajustado al relieve** (canalización por valles, tipo WindNinja simplificado): en Pont de Vilomara es lo que más cambia el resultado.
2. **Modo «con extinción»**: frenar flancos y cola a partir de la llegada de medios. Sin eso, el ritmo nunca cuadrará con la realidad.
3. **Combustibles mejores**: modelos de combustible de Catalunya (un mapa de modelos de combustible de Catalunya, si se puede conseguir) en lugar de la cobertura genérica de Esri.
4. **Más incendios**: los perímetros de 1986–2024 de la Generalitat son públicos. Faltan horas de inicio y evolución horaria: pedirlas al GRAF/Bombers.
5. **Origen probable**: ya hay toda la infraestructura (rasterizar el perímetro y comparar). Basta con probar muchos focos y quedarse con los que mejor reproducen el perímetro.

## Revisión de Codex (solo lectura, 15/11)
No encontró errores en el código ni en las métricas. Objeciones ya incorporadas: el foco se coloca usando el perímetro (la prueba es ciega para los parámetros, no para el foco); la forma a igual área no valida la propagación a una hora concreta; no se había demostrado qué cambio mejoraba más (de ahí la tabla de ablación); y la sensibilidad al viento no prueba que sea la mayor fuente de error.

## Cómo repetirlo
```
node validacion/tools/shp2geojson.js validacion/datos/raw/incendis 35 validacion/datos/pont_vilomara_2022.geojson
# malla + meteo: abrir site/exportar.html?id=pv22&lat=41.715&lon=1.895&half=7&cell=30&start=2022-07-17T13:00&hours=30&wlat=41.69&wlon=1.90 con serve.mjs en marcha
node validacion/tools/calibrar2.mjs      # calibración conjunta (72 combinaciones, ≈40 s)
node validacion/tools/prueba_ciega2.mjs  # prueba ciega en Corbera d'Ebre
```

Fuentes: perímetros de la [Generalitat (SHP)](https://agricultura.gencat.cat/ca/serveis/cartografia-sig/bases-cartografiques/boscos/incendis-forestals/incendis-forestals-format-shp/); horas y superficies de [Nació Digital](https://naciodigital.cat/manresa/societat/el-foc-al-pont-de-vilomara-avanca-sense-control-i-ja-obliga-a-evacuar-poblacio.html), [Catalan News](https://catalannews.com/society-science/item/wildfires-rage-in-artesa-de-segre-and-corbera-d-ebre-amid-extreme-temperatures) y [3Cat](https://www.3cat.cat/3catinfo/setze-dotacions-de-bombers-treballen-en-un-incendi-forestal-a-corbera-debre/noticia-amp/3170208/); meteo del histórico de pronósticos de Open-Meteo.
