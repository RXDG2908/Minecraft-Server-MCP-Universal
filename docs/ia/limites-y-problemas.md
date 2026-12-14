# Límites y problemas conocidos

Todo esto se aprendió usando el MCP con servers y jugadores reales. Si encuentras algo nuevo, agrégalo aquí.

## RCON

| Problema | Qué pasa | Solución |
|---|---|---|
| Comandos de más de **1446 bytes** | El server corta o rechaza el paquete | En un server local el MCP los manda solo por McpBridge (`bridge-install`). Sin el puente, acorta el comando: menos degradados en `tellraw` o menos componentes en `summon`/`give` |
| Muchos comandos seguidos desde scripts | Lanzar `mcp-call` por cada comando tarda cerca de 1 s | Abre una sola conexión con `RconClient` de `dist/admin/rcon.js` y reutilízala |
| Respuesta vacía de un plugin | Algunos plugins responden de forma asíncrona, fuera de RCON (por ejemplo SkinsRestorer) | `server-command {captureLogMs:1500}` o `server-logs {filter}` |
| Contraseña | Está en `server.properties` | Nunca la imprimas. `server-properties` oculta todo lo que contenga `password` o `secret` |

## Versiones y sintaxis

- **1.21.11 renombró las gamerules** a snake_case: `keepInventory`→`keep_inventory`, `doDaylightCycle`→`advance_time`, `doMobSpawning`→`spawn_mobs`, `spawnRadius`→`respawn_radius`. `disableRaids`→`raids` **se invierte**, y `doFireTick`→`fire_spread_radius_around_player` **ahora es un número** (0 = el fuego no se propaga). `world-settings` traduce los nombres viejos; en `server-command` usa `gamerules-list`.
- **1.20.5+:** los ítems usan componentes (`diamond_sword[enchantments={sharpness:5}]`). El NBT `{Enchantments:[...]}` ya no funciona.
- **1.21.5+:** los componentes de texto van en SNBT y con snake_case (`click_event`, `hover_event`).
- **summon en 1.21.x:** equipo con `equipment:{head:{id:"..."}}` y `drop_chances`; tamaño con `attributes:[{id:"minecraft:scale",base:3}]`.
- **Partícula de polvo:** `particle dust{color:[1.0,0.2,0.2],scale:2}`.
- **26.x** necesita Java 25. El MCP elige el Java según la versión; si falta: `winget install Microsoft.OpenJDK.25`.
- Ante la duda: `commands-search`, `commands-validate` y `registry-search`. No escribas de memoria.

## Mundo y entidades

- **Chunks descargados:** las entidades (hologramas, displays) que aparecen donde no hay jugadores pueden no aparecer o desaparecer. Haz `forceload add x1 z1 x2 z2` sobre el escenario.
- **`/fill` tiene un límite de 32768 bloques.** `build-fill` y `build-shape` dividen solos; en `server-command` hazlo tú.
- **El undo** guarda las últimas 8 construcciones y necesita 1.14+ (usa `forceload`). El historial vive en el proceso del MCP: si el MCP se reinicia, se pierde. Para borrar después, usa `build-fill` con aire.
- **`structure-save` sin McpBridge** solo guarda hasta 48³ y en memoria. Con McpBridge guarda cualquier tamaño en disco. `build-capture` necesita McpBridge.
- **Mundo plano:** el suelo por defecto está en y = -61, y el spawn en y = -60.

## Plugins (Paper)

- **Hereda estilo en Adventure:** `Component.text("x", BOLD).append(msg)` pone en negrita también `msg`. Empieza con `Component.empty().append(a).append(b)`.
- **Teletransportar no dispara `PlayerMoveEvent`.** Las mecánicas de "pisar un bloque" solo reaccionan al caminar.
- **Estado en memoria:** posiciones y puntajes se pierden al reiniciar. Usa un script de setup o guarda en `config.yml`.
- **Instalar un plugin** requiere `server-restart`. Revisa después con `plugin-list` y `server-logs {filter}`.
- Un 403 de GitHub en el log de un plugin suele ser su chequeo de actualizaciones: no es grave.
- **"Para 1.21.11" en Modrinth no garantiza que cargue.** WorldEdit 7.4.3–7.4.6 están marcadas para 1.21.11 pero compiladas para Java 25, y en un server con Java 21 fallan con `UnsupportedClassVersionError (class file version 69.0)`. Un error así también tumba a WorldGuard. Los instaladores del MCP leen la versión de la clase principal del jar (69 = Java 25, 65 = Java 21) y bajan a la build más nueva que corre. `plugin-updates` avisa de los jars que no van a cargar.
- **La "actualización" que propone Modrinth puede ser más vieja.** Si el jar instalado es de una versión más nueva de Minecraft, Modrinth responde con la última build para tu versión, que es anterior. `plugin-updates` lo marca como cambio a la versión compatible y no lo aplica sin `allowDowngrade`.
- **Floodgate** ya no publica la build de Spigot/Paper en Modrinth (solo Fabric/NeoForge). El catálogo la baja de `download.geysermc.org`, y por eso `plugin-updates` dice "sin datos" para ese jar. Para actualizarla, reinstálala con `plugin-library-install {ids:["floodgate"]}`.
- **spark** y **Dynmap** no tienen build de Paper para 1.21.11 en Modrinth, así que no están en el catálogo (Paper ya trae spark incluido: `/spark`).

## Mapas reales (OpenStreetMap)

- **Overpass a veces responde 502/504 o "osm3s_osm_base"** (espejo roto). `map-import` prueba cuatro servidores. Si todos fallan, espera un minuto o achica el área.
- **Edificios por partes:** si un edificio tiene `building:part` adentro, se dibujan las partes y no el contorno, que si no taparía las terrazas. El techo que devuelve `map-import` es el de la parte más alta con al menos 4 bloques, y en el Empire State eso es la antena (443 m). La terraza principal está a 320 m.
- **RCON es lento para ciudades:** corre unos 20 comandos por segundo, así que Midtown (39 000 comandos) tarda media hora. Desde 1.19.4, en un server local, `map-import` escribe cada zona como función de un datapack temporal (`mcp_maps`) y la corre en un tick. Así tarda segundos por zona y después borra las funciones.
- **Límite de altura:** de y = -64 a 319. A escala 1 el Empire State no entra: usa `scale:0.5`.
- **Sin `rotate`, Manhattan sale en serrucho:** su cuadrícula está girada 29°. Con `rotate:29` los edificios llenan el 87 % de su caja, contra el 49 % sin rotar.
- Los multipolígonos (edificios con patio, mapeados como relación) no se importan todavía. Algunos edificios grandes pueden faltar.

## Schematics y mapas descargados

- **`schematic-place` pega .litematic, .schem y .nbt sin WorldEdit.** WorldEdit no lee .litematic, y muchas construcciones de la comunidad vienen así. Corre como funciones de datapack temporales: 337 mil bloques en 3 segundos.
- **Si una línea de una función de datapack es inválida, el server descarta la función entera** ("Failed to load function"). Por eso `schematic-place` traduce ids viejos (`chain`→`iron_chain` en 1.21.9, `grass`→`short_grass` en 1.20.3) y omite los bloques que la versión no tiene, comparando contra `knowledge/registries`.
- **Una función de datapack corre como máximo 65 536 comandos por llamada** (`maxCommandChainLength`). `fast-build.ts` las parte en bloques de 50 000.
- **No se copian** el contenido de carteles y cofres ni las entidades del schematic.
- **Los mapas de la comunidad no siempre son de la versión que dice la página.** MetroManhattan decía 1.21.11 y su `level.dat` era de 1.20.1 (DataVersion 3465), guardado con Forge. Antes de instalar, revisa el `level.dat` y busca en las regiones bloques de otros namespaces (mods), porque esos se pierden. Paper actualiza los chunks vanilla al cargarlos.
- **Un mundo descargado puede venir en dificultad Pacífica**, y ahí `summon` de monstruos falla ("cannot be summoned in Peaceful"). Pon `difficulty hard` en los `startCommands` del show.
- Los mapas y construcciones de terceros ("All Rights Reserved") se usan en el server del usuario, pero **no se suben al repo**. Los scripts de shows que dependen de ellos van en `server/shows/`, que está en .gitignore.

## Partículas y disfraces (1.21.11)

- `particle flash` pide color: `particle flash{color:[1.0,1.0,1.0,1.0]} x y z 0 0 0 0 1`.
- **LibsDisguises** (con PacketEvents) disfraza mobs de jugador con cualquier skin, y el mob conserva su IA. Desde la consola **no acepta selectores** (`@e[...]`): invoca el mob con un `UUID:[I;a,b,c,d]` fijo y después corre `disguiseplayer <uuid> player Nombre setSkin <skin> setNameVisible false`. `setScale` agranda el disfraz. Las skins se cargan con `grabskin <archivo en plugins/LibsDisguises/Skins> <nombre>`, que las firma con MineSkin.
- **Cuidado con `setSkin <nombre>`:** si ese nombre no es una skin guardada, LibsDisguises busca en Mojang un jugador real con ese nombre y usa su skin. `grabskin <archivo>` (con un solo argumento) sube el PNG a MineSkin y lo guarda como `skin1`, `skin2`, …; con dos argumentos toma el primero como nombre de jugador. Copiar a mano un archivo de `SavedSkins` no lo registra. Verifica con un bot que el paquete `player_info` del disfraz trae `properties.textures` y compara esa textura con el PNG.
- `node scripts/skin-render.mjs skin.png render.png` dibuja la skin de frente y de espaldas, para que el usuario la apruebe antes del show.
- La página de una skin en minecraftskins.com está detrás de Cloudflare, pero el PNG directo (`/uploads/skins/...png`) baja sin problema.

## Cielo y mobs naturales (1.21.11)

- **Quitar las nubes:** desde 1.21.11 el color de las nubes es un atributo del tipo de dimensión (`minecraft:visual/cloud_color`, ARGB). Un datapack que reemplaza `data/minecraft/dimension_type/overworld.json`, copiado del jar con `"#00ffffff"`, las vuelve invisibles para todos. Hace falta reiniciar, porque los tipos de dimensión se cargan al arrancar.
- **Solo los mobs del show:** `gamerule spawn_monsters false` corta los monstruos, pero en 1.21.11 **los animales siguen saliendo** (vacas, ovejas): hace falta también `spawn_mobs false` y `spawn_wandering_traders false`. Se usan más `spawn_phantoms`, `spawn_patrols` y `spawner_blocks_work false`. Mata a los que ya están con `kill @e[type=<tipo>,tag=!<tag del show>]`.

## Jugadores y skins

- Con `online-mode=false`, los jugadores aparecen sin skin. Instala **SkinsRestorer**: aplica solo la skin de la cuenta premium con el mismo nombre, y `skin set <skin> <jugador>` (primero la skin) cambia cualquiera.
- Antes de abrir el server a internet: `online-mode=true` y la whitelist.

## Música y sonido

- `playsound <sonido> record @a <x y z> <vol> <pitch> 1`: con el último argumento (minVolume) en 1, todos lo escuchan al máximo estén donde estén.
- Tono de una nota n (0..24) del note block: `2^((n-12)/12)`.
- Para que el ritmo no se desfase, programa las notas en tiempo absoluto (`t0 + i*paso`), no con esperas encadenadas.
- Discos de 1.21.11: cat, chirp, 13, 11, otherside, pigstep, creator, creator_music_box, relic, precipice, tears, lava_chicken (`registry-search {registry:"sound_event", query:"music_disc"}`).
- **No transcribas canciones con derechos de autor.** Compón en el estilo pedido, usa los discos o una melodía del usuario.

## Conversión de música

- Necesita **ffmpeg** (`winget install Gyan.FFmpeg`, o la variable `FFMPEG_PATH`).
- La transcripción de audio (YIN) sigue **una voz**. En mezclas completas sale aproximada: usa `separate:true` (demucs), la pista de voz, o un `.mid`. Para acordes, `mode:"poly"` (basic-pitch).
- Voz desafinada o con mucho vibrato: sube `minNoteMs` (120–200) para menos notas sueltas.
- Los note blocks cubren de F#1 a F#7 repartidos entre instrumentos de 2 octavas. Las notas fuera de rango se mueven de instrumento o de octava.
- Máximo 10 sonidos por tick de 50 ms (se descartan los más suaves) para no saturar RCON.
- La reproducción en vivo vive en el proceso del MCP: si el MCP se cierra, la música se corta. Para que siga sola, usa `music-export-datapack`.
- El datapack lee el pack format del jar del server (`version.json`); 1.21+ usa la carpeta `function` y versiones anteriores `functions`.

## Bots de prueba (Mineflayer)

- Muestran `PartialReadError` con las partículas de polvo. Es inofensivo.
- No reciben de forma confiable el actionbar ni el chat renderizado por plugins. Verifica eso en el juego.
- Para probar mecánicas de "pisar", haz que el bot camine, no lo teletransportes.

## Windows

- Usa `python`, no `python3`.
- Una salida larga pasada por `grep` puede parecer colgada: mejor escríbela a un archivo.
- El server corre desacoplado. `server-stop` lo apaga bien y guarda los mundos.


## Mundos de prueba, Java y modelos propios

- **Mundo extra plano:** `level-type=minecraft:flat` con `generator-settings={}` vacío hace que Paper registre muchas veces "No key layers in MapLike[{}]". Define las capas: `{"layers":[{"block":"minecraft:bedrock","height":1},{"block":"minecraft:stone","height":3},{"block":"minecraft:smooth_stone","height":1}],"biome":"minecraft:the_void","features":false,"lakes":false}`. Con el bioma `the_void` no aparecen mobs naturales. El suelo queda en y=-60, así que te paras en -59.
- **Plugins que piden un Java más nuevo que el de la versión:** BetterModel 3.x (para 1.21.11) está compilado para Java 25. `plugin-install` lo detecta y avisa. Usa `server-java {major:25}` y reinicia: Paper 1.21.11 corre bien con Java 25. La preferencia se guarda en `<server>/.mcp-java`.
- **Jar de Paper o de Spigot:** algunos proyectos de Modrinth publican las dos versiones del mismo número. BetterModel con el jar de Spigot en Paper se apaga solo ("You're using Paper, so you have to use Paper jar!"). `plugin-install` ahora prefiere la de Paper.
- **`/bm spawn` no funciona desde la consola** ("Incorrect argument" aunque esté completo, porque exige que lo ejecute un jugador). Para shows usa el addon `examples/bettermodel/ModelCommands` (`/mcpmodel attach <modelo> <uuid>`).
- **BetterModel no reparte su resource pack.** Genera `plugins/BetterModel/build.zip` y nada más. `resource-pack-host` lo sirve por HTTP y configura `server.properties`. Sin `sha1`, el cliente lo baja de nuevo cada vez que entra, así que un pack reconstruido no requiere más pasos.
- **Efectos con muchas partículas:** no mandes cientos de `particle` por RCON. Genera un datapack con una función por cuadro (`examples/fx/portal.mjs`) y llama una función cada 100 ms. Con coordenadas `~` el mismo efecto sirve en cualquier lugar. Un portal de 60 cuadros son unos 2900 comandos y solo 60 llamadas.
