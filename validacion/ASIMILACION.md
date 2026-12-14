# Experimento: corregir el simulador con puntos de fuego del satélite · 18/11/2026

**Qué hizo cada agente:** Claude preparó los datos, escribió `tools/asimilacion.mjs` y lanzó las simulaciones. Codex revisó el código y los resultados en solo lectura. Encontró un fallo en el recuento de votos, ya corregido, y pidió que la conclusión se dijera con más cuidado.

## Qué se hizo
1. **Datos de satélite:** puntos de fuego de NASA FIRMS (VIIRS a 375 m y MODIS a 1 km), sacados de los archivos anuales públicos de España de 2022, sin registro.
2. **Escenarios:** 300 por incendio. A cada uno se le gira el viento hasta ±45° y se le cambia la fuerza del viento y la velocidad del fuego (de ×0,5 a ×4).
3. **Puntuación:** cada escenario se compara con los puntos de las pasadas de las **primeras 3 horas**, que es lo que se habría visto en directo. Se guarda el 10 % que mejor coincide.
4. **Medida:** forma a igual superficie (Sørensen) frente al perímetro final oficial, comparando el conjunto completo con el conjunto filtrado.

## Resultados (forma; 0 = nada, 1 = perfecto)
| Incendio | Puntos usados | Sin filtrar | **Filtrado con satélite** | ¿Ayuda? |
|---|---|---|---|---|
| **Pont de Vilomara** | 100–115 (4 pasadas) | 0,52 (mediana de escenarios 0,47) | **0,74 (mediana 0,72)** | **Sí, mucho** |
| Baldomar | 44–49 | 0,71 | 0,76 | Un poco. El modelo sin perturbar ya daba 0,79 |
| Corbera d'Ebre | 4–8 (ventana de 12 h) | 0,41 | 0,48 | Poco: casi no hay puntos |

- **En Pont de Vilomara el satélite descubre solo el error del viento.** Los escenarios elegidos giran el viento entre +22 y +28°. Coincide con lo que encontramos a mano el 16/11: girar el viento 15–30° hacia el sur mejora la forma.
- **Relación entre puntuación y forma final:** 0,67–0,82 en Pont de Vilomara. Es decir, en ese incendio los puntos de las primeras 3 horas ya dicen qué escenarios van a acertar.
- **La velocidad no se arregla.** En Pont de Vilomara los escenarios elegidos van unas 4 veces más rápido de lo real: 3.800 ha a las 4,5 h frente a 977 ha. El motivo es que cada píxel de satélite (375 m o 1 km) aparece como si estuviera quemado entero, así que el fuego parece más grande de lo que es.

## Lo que se puede decir con honestidad (corregido por Codex)
- **Frase justa:** «En una reconstrucción a posteriori de Pont de Vilomara, conociendo el área final, elegir escenarios con los puntos de satélite de las primeras 3 horas sube la forma del conjunto de 0,52 a 0,74».
- **Frase no justa:** «de 0,49 a 0,74». El 0,49 es el escenario único, sin conjunto; la comparación correcta es contra el conjunto sin filtrar.
- **Límites:**
  - El foco se coloca usando el perímetro final.
  - Pont de Vilomara y Baldomar sirvieron para calibrar el motor, así que no son pruebas independientes.
  - Comparar «a igual área» usa el área final, que en directo no se conoce.
- **Dónde funciona:** en incendios grandes y rápidos, que el satélite ve con muchos puntos en las primeras horas. Son justo los peligrosos. En incendios pequeños o apagados pronto (como Corbera) casi no aporta.

## Veredicto sobre la idea
Se cumple la condición que fijamos: forma por encima de 0,65 en Pont de Vilomara. Pero solo en 1 de 3 incendios y sin arreglar la velocidad, así que **todavía no se gana el 🔥**. La idea sube de unos 6 a **7/10**: ahora hay una prueba real que se puede enseñar.

**Para llegar al 🔥:**
1. Probar con 10–20 incendios nuevos que no se hayan usado para calibrar. Hay perímetros de la Generalitat de 1986 a 2024 y puntos FIRMS desde 2012.
2. Medir la predicción a una hora fija, no a igual área.
3. Corregir también la velocidad. Para eso, contar los puntos de fuego en sí y no la superficie de cada píxel, o usar el Meteosat MTG, que pasa cada 10 minutos.

## Cómo repetirlo
```
node validacion/tools/asimilacion.mjs 300 180 0 precision   # Pont de Vilomara (1 = Baldomar, 2 = Corbera)
SOLO_VIIRS=1 node validacion/tools/asimilacion.mjs 300 180 0 precision
```
- Resultados: `resultados/*_asimilacion_*.json`
- Mapas: `resultados/pv22_asim_antes.png` y `pv22_asim_despues_precision.png`
- Colores de los mapas: naranja = coincide · rojo = sobra · azul = falta
