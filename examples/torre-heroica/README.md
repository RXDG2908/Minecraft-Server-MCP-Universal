# La Torre Heroica: mini show en Nueva York

Un mini show de 1:50 sobre el Empire State de un Midtown de Nueva York construido con datos reales de OpenStreetMap. Hay una tormenta a medianoche, tres oleadas de zombis y esqueletos con armadura y espada de netherite, un puente en el que amanece, un jefe gigante y la victoria con fuegos artificiales. Todo va sincronizado con la música: la escena es un `music-scene` y sus *cues* son el guion.

| Tiempo | Música | Qué pasa |
|---|---|---|
| 0:00 | Intro en Sol menor | Medianoche, tormenta, rayos en la antena del Empire State |
| 0:08 | Llamada | "¡Defiendan la torre!": armadura y espada de netherite para todos |
| 0:16 | Tema | Oleada 1: zombis de netherite |
| 0:24 | Tema | Oleada 2: esqueletos espadachines |
| 0:32 | Tema una octava arriba | Clímax: explosión en la antena, oleada 3 |
| 0:48 | Puente en Do mayor | Los mobs huyen, sale el sol, corazones. "¿Se acabó…?" |
| 1:00 | | Vuelve la tormenta |
| 1:02 | Mi menor | El jefe: Señor de la Torre (wither skeleton ×2.5, 200 de vida, con barra) |
| 1:18 | Clímax | Más refuerzos y rayos |
| 1:34 | Final | Fuerza para los héroes |
| 1:46–1:48 | Último acorde | La torre remata con rayos y llega la VICTORIA con amanecer y fuegos artificiales |

## Montarlo

```bash
# 1. Midtown (Times Square → Empire State), escala 0.5, calles alineadas. Unos 39 000 comandos.
node scripts/mcp-call.mjs map-import '{"bbox":{"south":40.7470,"west":-73.9915,"north":40.7595,"east":-73.9800},"at":"5000 -60 5000","scale":0.5,"rotate":29,"name":"nyc"}'
# 2. La música (tema original) y la arena + escena
node examples/torre-heroica/compose.mjs
node examples/torre-heroica/setup.mjs
# 3. Ensayo con 2 bots, y luego el show de verdad
node examples/torre-heroica/show.mjs --bots 2
node examples/torre-heroica/show.mjs
```

Desde Claude basta con `music-play {scene:"torre-heroica"}`.

## Tu propia música

La escena usa **La Torre Heroica**, un tema original compuesto en `compose.mjs` cuyas secciones caen en los segundos de la tabla. Para usar tu pista (un cover, algo que compusiste, música que tengas derecho a usar):

- un audio o MIDI: `music-import {file:"mi-tema.mp3", name:"Mi Tema"}`;
- o una tabla de notas como la que exportan muchas apps de transcripción (`0:01.04 | Sol1 (G1) Sol2 (G2)`): `music-import {file:"mi-tema.txt"}`.

Después escribe en un JSON el momento (en milisegundos) en que empieza cada sección de tu tema y vuelve a armar la escena:

```bash
# claves: call wave1 wave2 run climax bridge doubt storm boss reinforce climax2 finale finish victory
echo '{"call":7920,"wave1":16850,"boss":62880,"victory":108190}' > mis-secciones.json
SONG="Mi Tema" SECTIONS=mis-secciones.json node examples/torre-heroica/setup.mjs
```

Las claves que no pongas toman el valor del tema original.

## Notas

- La arena está en la terraza de 320 m del Empire State (y = 99 a escala 0.5), alrededor de la aguja, con baranda de dos bloques. Sin el mapa, pásale `ARENA="x y z"` a `setup.mjs`.
- `keep_inventory` y `immediate_respawn` se activan al empezar, y el punto de reaparición queda en la arena.
- Datos del mapa: © colaboradores de OpenStreetMap (ODbL).
