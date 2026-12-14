# Viento ajustado al relieve y fuentes de viento · 16/11/2026

Pregunta: en Pont de Vilomara, girar el viento entre 15° y 30° mejoraba mucho la forma de la mancha simulada. ¿Se arregla teniendo en cuenta el relieve?

## Respuesta corta
- **El viento ajustado al relieve aporta poco y de forma desigual.** Mejora Baldomar y empeora Pont de Vilomara; de media, la forma sube 0,01. Queda programado pero **apagado por defecto** (`CAL.terrain = 0`).
- **Había un fallo:** la meteo de los incendios de verano iba **una hora adelantada**. Ya está corregido. Al recalibrar salen los mismos parámetros.
- **La fuente del viento también pesa.** Con el mismo motor, cambiar de modelo meteorológico mueve la forma hasta unos ±0,15 y ninguna fuente gana en los tres incendios. La de siempre (Open-Meteo) es la mejor o casi la mejor en Baldomar y Corbera.
- Todo esto mide la **forma a igual superficie**, es decir, hacia dónde va el fuego; no si acierta la superficie a una hora dada. Y solo son **3 incendios**.

## 1. Viento ajustado al relieve (`site/sim.js`: `terrainWind`, `localWind`)
Es un modelo sencillo, calculado celda a celda; no resuelve el flujo del aire como WindNinja.
- **Canalización:** dentro de un valle (zona más baja que su entorno de unos 2 km), el viento gira hacia el eje del valle y pierde la parte que lo cruza.
- **MicroMet** (Liston y Elder, 2006): el viento acelera en las crestas y en las laderas de cara al viento, frena en las laderas de detrás y en las hondonadas, y se desvía a lo largo de las laderas.

Forma a igual superficie con la meteo corregida y los parámetros de v0.2.1:

| Canalización | MicroMet | Pont de Vilomara | Baldomar | Corbera |
|---|---|---|---|---|
| no | no | 0,49 | 0,79 | 0,44 |
| 0,4 | no | 0,49 | 0,80 | 0,44 |
| 1 | no | 0,48 | 0,83 | 0,44 |
| no | 0,5 | 0,45 | 0,81 | 0,46 |
| 0,7 | 0,5 | 0,45 | 0,84 | 0,46 |

Por qué cambia tan poco:
- Las tres zonas quemadas no están en el fondo de valles marcados: el índice medio de valle va de 0,02 a 0,09 sobre 1.
- De media, el viento gira solo 2 o 3°.
- Con relieve, en Pont de Vilomara sigue haciendo falta girar el viento unos 30°: sin girarlo da 0,48 y girado, 0,69.

Por tanto, ese error **no lo explica este modelo de relieve**. O viene de la dirección que da la meteo, o haría falta un modelo de flujo de verdad.

## 2. Fallo de una hora en la meteo de verano (corregido en `site/data.js`)
- **Causa:** Open-Meteo aplica un solo desfase horario a toda la serie, el del día en que se hace la consulta.
  - Un histórico de julio consultado en noviembre (UTC+1) salía con las horas corridas una hora.
  - Así, el simulador usaba la meteo de las 14:00 como si fuera la de las 13:00.
  - Comprobado en las tres series: cada hora antigua coincide con la siguiente de la serie corregida.
- **Corrección:** ahora la meteo se pide en tiempo Unix y se pasa a hora local con la zona horaria real, con horario de verano.
  - Probado en la web: el histórico de verano y la meteo de hoy salen bien.
  - En la web, el fallo solo afectaba a fechas pasadas consultadas desde otra estación del año.
- **Casos de validación:** los tres se han rehecho con `tools/rehacer_meteo.mjs`. La meteo antigua queda en `weather_v1`.
- **Recalibración:** la calibración conjunta da el mismo ajuste: cultivos 0,5, copas ×2 y viento 0,07.

| | Pont de Vilomara | Baldomar | Corbera (prueba ciega) |
|---|---|---|---|
| Forma v0.2, meteo antigua | 0,47 | 0,82 | 0,52 |
| **Forma v0.2.1, meteo corregida** | **0,49** | **0,79** | **0,44** |
| Forma v0.1, meteo corregida | 0,44 | 0,39 | 0,41 |
| Superficie simulada a la hora de la prensa (v0.2.1) | 382 ha (real 977) | 570 ha (real ≈520) | 2.686 ha (real ≈250) |

Corbera empeora con la meteo buena: baja de 0,52 a 0,44. Parte de su resultado anterior era casualidad.

## 3. ¿De dónde sacar el viento? (`tools/fetch_viento.mjs`, `tools/viento.mjs`)
Con el motor fijo (v0.2.1) y todas las fuentes en el mismo punto se han comparado:
- la meteo de siempre (Open-Meteo, mejor modelo disponible);
- las **estaciones de Meteocat** a menos de 25 km (datos abiertos de la XEMA);
- los modelos **GFS** y **UKMO**;
- el reanálisis **ERA5**.

Tratamiento de los datos de estaciones:
- solo se usan los datos válidos;
- para cada hora se hace la media vectorial de los dos intervalos de 30 minutos que la rodean;
- las medidas a 2 m se pasan a 10 m con un perfil logarítmico;
- las estaciones se ponderan por 1/distancia².

| Fuente | Pont de Vilomara | Baldomar | Corbera |
|---|---|---|---|
| Open-Meteo (la de siempre) | 0,49 | **0,79** | 0,44 |
| + relieve completo | 0,45 | 0,84 | 0,46 |
| Dirección de las estaciones | 0,51 | 0,76 | 0,29 |
| Dirección y fuerza de las estaciones | 0,30 | 0,69 | 0,38 |
| GFS | 0,54 | 0,67 | **0,45** |
| UKMO | **0,61** | 0,64 | 0,33 |
| ERA5 | 0,35 | 0,64 | 0,42 |

- **Pont de Vilomara.** UKMO da un viento más del sur (185° frente a 142° al empezar) y la forma sube a 0,61. En Corbera, UKMO es de los peores.
- **Estaciones.**
  - La de El Pont de Vilomara (R1) no tiene datos ese día.
  - Las que quedan a entre 10 y 25 km apuntan a direcciones distintas: Castellnou de Bages, del sur; Sant Salvador de Guardiola, del SSE.
  - Su media se parece mucho al modelo y en Corbera empeora mucho el resultado (0,29).
  - Usar también su fuerza empeora los tres casos: son estaciones bajas y a menudo resguardadas.
- **Conjuntos de incertidumbre** (`tools/conjunto_fuentes.mjs`). Las 5 fuentes se han comparado con 5 escenarios perturbados, el método que usa hoy la web, repetido con 6 semillas.
  - Cada miembro se corta cuando quema la superficie real.
  - El conjunto de 5 fuentes solo es mejor en Pont de Vilomara: 0,52 frente a 0,45 por mayoría.
  - En Baldomar (0,71 frente a 0,79) y en Corbera (0,42 frente a 0,44) es peor.
  - En Corbera, ni sumando todos los miembros se cubre más del 47–50 % de lo quemado. Allí el error principal no es el viento: será el punto de inicio, la vegetación o la extinción.

## Qué cambia en el motor
- `sim.js` v0.2.1: viento ajustado al relieve opcional (`CAL.terrain`, `chan`, `gamma`). Los parámetros de calibración no cambian.
- `data.js`: meteo con la hora local correcta.
- Web: textos actualizados (versión y advertencia).
- Limitación pendiente: la hora de inicio de la web se interpreta en la zona horaria del navegador, no en la del lugar del incendio.

## Revisión de Codex (solo lectura, 16/11)
- Confirmó el fallo de una hora y la corrección.
- Encontró siete problemas, todos corregidos antes de las tablas de arriba:
  1. El desvío de MicroMet tenía el signo cambiado a sotavento.
  2. MicroMet estaba mal normalizado y apagaba la curvatura en las crestas planas.
  3. Las medias horarias de las estaciones mezclaban intervalos y no filtraban la calidad.
  4. Los modelos se consultaban en otro punto que la meteo base.
  5. La primera prueba de relieve usaba la meteo antigua y no probaba MicroMet.
  6. Los conjuntos se comparaban con tamaños distintos, y un miembro que no llegaba a la superficie real votaba toda la malla.
  7. La fuerza de las estaciones no se calculaba como media vectorial.
- Su objeción a las conclusiones también está recogida: no se puede decir que la fuente de viento pese más que todos los ajustes del motor (de v0.1 a v0.2, Baldomar ganó 0,4), y todo esto es forma a igual superficie, no capacidad de predicción completa.

## Próximos pasos que tienen sentido ahora
1. **Más incendios antes de tocar más el motor.** Con tres, cualquier mejora puede ser casualidad: Corbera ha pasado de 0,52 a 0,44 solo por corregir una hora.
2. **Modo «con extinción»**, para que la superficie a cada hora se acerque a la real.
3. **Varios modelos meteorológicos en la web** como capa de incertidumbre, solo si con más incendios se ve que ayudan más que el conjunto perturbado.
4. Para el efecto real del relieve: un modelo de flujo (WindNinja) en lugar del modelo sencillo de aquí.

Fuentes: estaciones de Meteocat ([XEMA, datos abiertos de la Generalitat](https://analisi.transparenciacatalunya.cat/)); modelos y reanálisis de [Open-Meteo](https://open-meteo.com/); MicroMet: Liston y Elder, *Journal of Hydrometeorology* 7 (2006).
