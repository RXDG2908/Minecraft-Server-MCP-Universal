# Cómo usar el MCP

Guía práctica para manejar un server de Minecraft con el MCP `minecraft-admin`. Las herramientas se llaman `mcp__minecraft-admin__<nombre>`.

## 1. Al empezar cualquier conversación

1. **`server-status`**: ¿está instalado?, ¿corriendo?, ¿quién está conectado?, ¿qué plugins hay?
2. **`server-notes`** sin argumentos: qué se hizo antes (coordenadas, decisiones, pendientes).
3. **`mc-version`**: versión, Java que necesita y qué funciones de comandos existen en ella.
4. Si manejas varios servers: **`server-profiles {action:"list"}`** y `use` para cambiar el activo.

**Si no está instalado:**
1. Muestra el [EULA](https://aka.ms/MinecraftEULA) y espera a que el usuario lo acepte.
2. `server-versions` para elegir versión.
3. `server-install {version, acceptEula:true}`.
4. `server-start`.

## 2. Elegir la herramienta correcta

| Quiero… | Usa |
|---|---|
| Ejecutar cualquier comando | `server-command` (`captureLogMs` para leer lo que responde un plugin), `server-commands-batch` |
| Ver qué pasa | `server-snapshot`, `player-info`, `server-logs {filter, sinceCursor}` |
| Mensajes y efectos | `broadcast`, `show-title`, `play-sound`, `spawn-particles`, `give-effect` |
| Contadores y metas | `bossbar-manage`, `scoreboard-manage` |
| Cambiar el mundo | `world-settings` (hora, clima, dificultad, gamerules, borde, spawn) |
| Moderar | `manage-player`, `chat-filter-set` |
| Bienvenida y reglas | `welcome-configure` → `welcome-preview`; `rules-set` |
| "Cuando pase X, haz Y" | `trigger-set` |
| Comandos de chat (`!discord`) | `chat-command-set` |
| Anuncios repetidos | `announcement-add` |
| Que todo funcione sin Claude | `bridge-install`, una vez por server |
| Taller de plugins | `plugin-recommend {profile}` → `plugin-library-install {ids}`; `plugin-library` para explorar; `plugin-updates` para actualizar |
| Cualquier otro plugin | `plugin-search` → `plugin-install` → `server-restart` → `plugin-list` → `server-logs {filter}` |
| Configurar un plugin | `plugin-inspect`, `server-file-read`, `server-file-write`, luego reload o restart |
| Plugin propio | `plugin-dev-create` → `plugin-dev-write` → `plugin-dev-build {restart:true}` |
| Construir | `build-prefab`, `build-shape`, `build-blueprint`, `build-text`, `build-fill`, `place-structure` |
| Deshacer una construcción | `build-history`, `build-undo` |
| Copiar una construcción | `build-capture` → `build-blueprint {file, rotation}`, o `build-clone` |
| Sintaxis exacta | `commands-search`, `commands-validate`, `registry-search`, `gamerules-list`, `commands-diff` |
| Música de los jugadores | `music-import`, `music-notes`, `music-scene-set`, `music-play`, `music-stop`, `music-export-datapack` |
| Respaldo | `server-backup` (funciona con el server prendido) |

## 3. Recetas

### Server nuevo listo para amigos
1. `server-install` con el EULA aceptado por el usuario, luego `server-start` y `bridge-install {restart:true}`.
2. `server-properties {set:{motd:"&6Mi server", "max-players":"10", difficulty:"normal"}}` y `server-restart`.
3. `welcome-configure` con título, sonido y kit en `firstJoinCommands`.
4. `rules-set` con las reglas y `chat-filter-set` con las palabras prohibidas.
5. `build-prefab {prefab:"spawn-hub", at:"0 64 0"}` y `world-settings {worldSpawn:"0 65 0"}`.
6. Guarda las coordenadas con `server-notes {key:"build:spawn", value:"0 64 0"}`.

### Kit con cooldown
`trigger-set {id:"kit", event:"chat", match:"^!kit$", commands:["give {player} bread 16","give {player} stone_sword"], cooldownSeconds:600, perPlayer:true}`

### Evento cada hora
`trigger-set {id:"hora", event:"interval", intervalMinutes:60, commands:["title @a title {\"text\":\"¡Regalo!\",\"color\":\"gold\"}","give @a diamond 1"]}`

### Construcción desde una imagen
1. Mira la imagen y decide el estilo, el tamaño y una paleta de 3 o 4 bloques más 1 de acento.
2. Arma un plano por capas: `layers[y][z]`, donde cada carácter es un bloque en x. `layers[0]` es el suelo.
3. `build-blueprint {at:"<jugador>", layers, palette, clearFirst:true}`. Si no quedó bien, `build-undo` y vuelve a intentar.
4. Decora con `place-structure kind=feature` (árboles), ilumina y escribe el nombre con `build-text`.

### Construir un lugar real
1. Elige un sitio lejano y vacío de un mundo plano, y haz `server-backup`.
2. `map-import {place:"Times Square, New York", radius:400, at:"5000 -60 5000", scale:0.5, rotate:29, dryRun:true}` para ver cuántos edificios y comandos son.
3. Sin `dryRun` lo construye por zonas de 128×128 (Midtown: unos 39 000 comandos, varios minutos). Devuelve los edificios más altos con las coordenadas de su techo y lo guarda en `server-notes` (`map:<name>`).
4. Para un mapa ya hecho que el usuario descargó: `world-install {url, name, activate:true}` y `server-restart`. Revisa antes la versión real del `level.dat` (ver limites-y-problemas).
5. Para una construcción suelta (.litematic, .schem, .nbt): `schematic-place {file, dryRun:true}` para ver tamaño y bloques, y luego `{file, at, replaceAir:true}`.

### Armar el server con el taller de plugins
1. Un server nuevo con `server-install` ya trae el pack esencial (a menos que pases `essentials:false`).
2. Pregunta qué tipo de server es y llama `plugin-recommend {profile:"publico"}` (o `amigos`, `minijuegos`, `creativo`, `shows`, `comunidad`).
3. Muestra la lista con su "Por qué" y deja elegir. Instala con `plugin-library-install {ids:[...], restart:true}`: agrega dependencias y salta los que chocan.
4. De vez en cuando: `plugin-updates`, y si hay algo, `server-backup` → `plugin-updates {apply:true, restart:true}`.

### Agregar un plugin y configurarlo
1. `plugin-search {query:"essentials"}` → `plugin-install {source:"modrinth", id:"essentialsx"}` → `server-restart`.
2. `plugin-list` para confirmar que cargó. Si no, `server-logs {filter:"Essentials"}`.
3. `plugin-inspect {file:"EssentialsX.jar"}` para ver comandos y permisos.
4. `server-file-read plugins/Essentials/config.yml`, editar, `server-file-write`, y `essentials reload` (o restart).

### Plugin propio
1. `mc-version` para saber qué API tienes (Adventure existe desde Paper 1.16.5).
2. `plugin-dev-create {name, commands:[...]}`.
3. `plugin-dev-write` para cada archivo, reescribiendo archivos completos.
4. `plugin-dev-build {project, restart:true}`. Si falla, lee los errores de javac, corrige y vuelve a compilar.
5. Pruébalo en el juego con `server-command` y `server-logs`.

### Tu canción en note blocks
1. Pide al usuario que deje el archivo en `<server>/music/input`: mp3, mp4, wav, mid, más un `.lrc`/`.srt` opcional.
2. `music-import {file:"cover.mp3", name:"Mi cover"}`. Para voz va bien el valor por defecto. Para un instrumento solo: `focus:"instrument"`. Para una canción completa: `separate:true` (necesita demucs). Para acordes: `mode:"poly"` (necesita basic-pitch) o un `.mid`.
3. Muestra las notas con `music-notes` y comenta el rango y la cantidad.
4. `music-scene-set {name:"cover", song:"Mi cover", instruments:{melody:"flute"}, at:"0 -60 0", bossbar:true, title:"&6Mi cover", lyricsFile:"cover.lrc", cues:[{at:30000, commands:["summon lightning_bolt 0 -60 10"]}]}`.
5. `music-play {scene:"cover"}` y `music-stop` para detenerla. Para que suene sin Claude: `music-export-datapack {scene:"cover"}`.
6. Notas escritas a mano: `music-import {notes:"C4 E4 G4/2 R/4 C4+E4+G4", bpm:90, name:"acordes"}`.

### Show o evento en vivo
Sigue la skill `minecraft-shows` y el ejemplo `examples/supershow`. En resumen:
1. Mundo plano aparte y `forceload` del escenario.
2. Un plugin motor para lo que debe reaccionar en el mismo tick: puntos, efectos que siguen a jugadores, minijuegos.
3. Un script Node con **una sola conexión RCON persistente** que dirige los actos.
4. Ensayo con 3 bots y limpieza antes de que entren los jugadores.
5. Empieza solo cuando el usuario diga que todos entraron.

## 4. Buenas prácticas

- **Texto:** los códigos `&` funcionan en todas las herramientas de presentación (`&a` verde, `&6` dorado, `&c` rojo, `&l` negrita, `&r` reset). Placeholders: `{player}` y `{online}`; en los triggers también `{message}`, `{advancement}`, `{line}` y `{1}`…`{9}`.
- **Tiempos:** los títulos se miden en ticks (20 = 1 s). Usa títulos cortos, de 20 caracteres o menos.
- **Posiciones:** `at` acepta `"x y z"`, un nombre de jugador o `"Steve ~3 ~0 ~3"`.
- **Lotes:** varios comandos seguidos van en `server-commands-batch`, no en muchas llamadas sueltas.
- **Scripts largos:** para shows o animaciones, abre una conexión RCON persistente con `dist/admin/rcon.js` (`RconClient`). Llamar a `mcp-call` por cada comando tarda cerca de 1 s.
- **Memoria:** todo lo importante va a `server-notes`, porque sobrevive a reinicios y a conversaciones nuevas.
- **Antes de lo grande:** haz `server-backup`. Las construcciones se pueden deshacer: se guardan las últimas 8.
- **Verifica:** después de instalar o compilar, revisa `plugin-list` y `server-logs`. No des algo por hecho sin mirarlo.
