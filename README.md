<p align="center">
  <img src="assets/banner/banner-1280x400.png" alt="Minecraft Server MCP Universal: habla con Claude y él administra, construye, programa plugins y monta shows en tu server de Minecraft" width="100%">
</p>

<p align="center">
  <b>Tu server de Minecraft, manejado con lenguaje natural.</b><br>
  Creado por <b>Renzuky</b> (<a href="https://github.com/RXDG2908">@RXDG2908</a>) · Hecho de fans para fans 💚
</p>

<p align="center">
  <img alt="Herramientas" src="https://img.shields.io/badge/herramientas-89-5fbf3b">
  <img alt="Versiones" src="https://img.shields.io/badge/Minecraft-1.8%20→%2026.x-3a4fa0">
  <img alt="Paper" src="https://img.shields.io/badge/Paper-RCON-d97757">
  <img alt="Licencia" src="https://img.shields.io/badge/licencia-Apache%202.0-lightgrey">
</p>

---

**Minecraft Server MCP Universal** es un servidor [MCP](https://modelcontextprotocol.io) que le da a Claude (o a cualquier cliente MCP) control total de **tu propio servidor de Minecraft Java**. Le dices lo que quieres, en español, y Claude elige las herramientas y los comandos correctos para la versión de tu server.

> *"Instala un server 1.21.11, ponle reglas, construye un spawn medieval y organiza un show para mis 3 amigos."*

## ¿Qué puede hacer?

| | |
|---|---|
| 🖥️ **Administrar** | Instala Paper oficial, lo arranca y lo detiene, hace backups, edita `server.properties` y configs de plugins, modera jugadores y maneja varios servers (locales o remotos por RCON). |
| ✨ **Presentar** | Títulos, chat con colores, sonidos, partículas, efectos, bossbars y scoreboards. |
| 🤖 **Automatizar 24/7** | Bienvenida, reglas con `!reglas`, comandos de chat, anuncios, filtro de malas palabras y reglas del tipo *"cuando pase X, haz Y"*. Con el plugin **McpBridge** todo sigue funcionando aunque cierres Claude. |
| 🏰 **Construir** | Formas, edificios listos, letras gigantes, planos diseñados por Claude (incluso desde una imagen), estructuras vanilla, copiar y deshacer. |
| 🗺️ **Mapas reales** | Construye cualquier lugar del mundo desde OpenStreetMap: cada edificio con su altura real, parques y agua. Nueva York, tu barrio o tu colegio en minutos. También instala mapas descargados (.zip) y pega construcciones de la comunidad (.litematic, .schem, .nbt) sin WorldEdit. |
| 🧩 **Taller de plugins** | Una biblioteca de 41 plugins confiables con descripción en español. Claude te recomienda los que le sirven a *tu* server, instala el pack esencial con cada server nuevo, revisa actualizaciones y solo elige versiones que de verdad cargan en tu Minecraft y tu Java. |
| ☕ **Programar plugins** | Claude escribe plugins en Java, los compila contra los jars de tu propio server, los instala y los prueba. |
| 📚 **Saber comandos exactos** | La sintaxis oficial de **52 versiones** (1.13 → 26.4), más una referencia de 1.8–1.12. Adapta cada comando a tu versión y elige el Java correcto. |
| 🎹 **Convertir tu música** | Pasa tu MP3, MP4, video musical, MIDI o tu propia voz cantando a notas de piano, y de ahí a note blocks de Minecraft. Se toca en vivo con letras, partículas y efectos, o como datapack que funciona sin Claude. |
| 🎭 **Montar shows en vivo** | Un ejemplo completo de 14 actos con minijuegos, puntajes, música por emociones y un jefe final. |

## Instalación

**Necesitas:** Git, Node.js 20.10 o más nuevo, un **JDK de Java 21** (`winget install Microsoft.OpenJDK.21`; las versiones 26.x piden Java 25) y [Claude Code](https://claude.com/claude-code) o [Claude Desktop](https://claude.ai/download).

```bash
git clone https://github.com/RXDG2908/Minecraft-Server-MCP-Universal.git
cd Minecraft-Server-MCP-Universal
npm install
npm run install-global
```

`install-global` compila el proyecto, registra el MCP `minecraft-admin` en Claude Code (para todos tus proyectos) y en Claude Desktop, y copia las skills a `~/.claude/skills`. Reinicia Claude y pídele:

> *"Instala un server de Minecraft 1.21.11 y arráncalo."*

Antes de instalar, Claude te va a pedir que aceptes el [EULA de Minecraft](https://aka.ms/MinecraftEULA). El server queda en la carpeta `server/` del repo.

**Opciones útiles:**
- `npm run install-global -- --with-bot`: conecta también el bot que juega en tu mundo.
- `--server-dir <carpeta>`: usa un server que ya tengas.
- Para un server remoto, basta con el RCON: `--rcon-host`, `--rcon-port` y la variable `MC_RCON_PASSWORD`. También puedes pedirle a Claude *"agrega mi server remoto"* (`server-profiles`).

## Ideas para pedirle a Claude

- *"Pon una bienvenida con título dorado y un kit para los que entran por primera vez."*
- *"Crea reglas del server y que se vean con !reglas."*
- *"Si alguien escribe groserías, avísale; a la tercera, kick."*
- *"Cada 30 minutos anuncia nuestro Discord."*
- *"Construye un castillo medieval donde estoy parado."* o *"Hazme esta casa"* (con una imagen).
- *"Escribe SUPER SHOW con letras gigantes sobre el spawn."*
- *"Instala LuckPerms y EssentialsX y configúralos."*
- *"¿Qué plugins me recomiendas para un server público?"* o *"¿Hay actualizaciones de mis plugins?"*
- *"Haz un plugin que bloquee el PvP cerca del spawn."*
- *"¿Cómo era el comando de encantar en la 1.8 y cómo es en la 1.21?"*
- *"Convierte mi cover de `micancion.mp3` en note blocks y tócalo en el escenario con la letra."*
- *"Pasa estas notas a Minecraft: C4 E4 G4/2 C5."*
- *"Organiza un show para mis amigos con minijuegos y un jefe final."*
- *"Construye Times Square y el Empire State, y monta una pelea épica en la azotea."*

## Herramientas (89)

| Área | Herramientas |
|---|---|
| Ciclo de vida | `server-install`, `server-start`, `server-stop`, `server-restart`, `server-status`, `server-backup`, `server-profiles`, `server-versions`, `server-java` |
| Comandos y diagnóstico | `server-command`, `server-commands-batch`, `server-logs`, `server-snapshot`, `player-info`, `server-notes` |
| Presentación | `show-title`, `broadcast`, `give-effect`, `play-sound`, `spawn-particles`, `bossbar-manage`, `scoreboard-manage` |
| Automatización | `welcome-configure`, `welcome-preview`, `rules-set`, `rules-show`, `trigger-set`, `trigger-list`, `trigger-remove`, `chat-filter-set`, `chat-command-set`, `announcement-add`, `announcement-remove`, `automation-get` |
| Jugadores y mundo | `manage-player`, `world-settings`, `entity-manage`, `server-properties`, `server-file-list`, `server-file-read`, `server-file-write` |
| Construcción | `build-shape`, `build-prefab`, `build-blueprint`, `build-text`, `build-fill`, `build-clone`, `build-commands`, `build-undo`, `build-history`, `build-capture`, `blueprint-list`, `place-structure`, `structure-save` |
| Plugins | `plugin-library`, `plugin-recommend`, `plugin-library-install`, `plugin-updates`, `plugin-search`, `plugin-install`, `plugin-list`, `plugin-remove`, `plugin-inspect`, `bridge-install`, `resource-pack-host` |
| Desarrollo de plugins | `plugin-dev-create`, `plugin-dev-write`, `plugin-dev-read`, `plugin-dev-list`, `plugin-dev-build`, `plugin-dev-addon` |
| Música | `music-import`, `music-notes`, `music-list`, `music-scene-set`, `music-play`, `music-stop`, `music-export-datapack` |
| Comandos por versión | `mc-version`, `commands-search`, `commands-list`, `commands-diff`, `commands-history`, `commands-validate`, `registry-search`, `gamerules-list` |

La guía detallada de cada herramienta está en [`docs/ia/herramientas.md`](docs/ia/herramientas.md).

## Skills de Claude incluidas

Están en `skills/` y se instalan solas con `install-global`. Le enseñan a Claude a usar bien el MCP:

| Skill | Para qué |
|---|---|
| `minecraft-admin` | Administrar el server, automatizar, plugins, música y skins |
| `minecraft-builder` | Construir: planos, paletas que se ven bien, deshacer |
| `minecraft-plugin-dev` | Escribir, compilar y depurar plugins de Paper |
| `minecraft-versions` | Usar la sintaxis exacta de cada versión |
| `minecraft-shows` | Planear, ensayar y dirigir shows en vivo |

## Taller de plugins

Una biblioteca curada (`knowledge/plugin-catalog.json`) de 41 plugins conocidos y mantenidos, en 11 categorías: esenciales, protección, administración, versiones y Bedrock, chat y hologramas, mapas web, economía, mundos, diversión, comunidad y seguridad. Cada uno trae una descripción en español pensada para quien arma su primer server, un tip de primeros pasos, y sus dependencias y conflictos.

- **Pack esencial por defecto.** `server-install` ya deja instalados LuckPerms, EssentialsX, VaultUnlocked, CoreProtect, WorldEdit, WorldGuard y Chunky, más SkinsRestorer si el server es `online-mode=false`. Si no los quieres: `essentials:false`.
- **Recomendaciones.** `plugin-recommend` mira tu server (qué tiene, `online-mode`, cupos) y un perfil (`amigos`, `publico`, `minijuegos`, `creativo`, `shows`, `comunidad`), y explica por qué sugiere cada plugin. Por ejemplo, con `online-mode=false` y gente desconocida propone AuthMe primero.
- **Siempre al día.** `plugin-library` consulta en vivo Modrinth y Hangar. `plugin-updates` revisa *todos* tus jars por su huella en Modrinth, actualiza con `apply:true` y guarda los viejos en `plugins/.mcp-old/`.
- **Que sí carguen.** Antes de instalar, abre el jar y lee para qué Java está compilado. Si una versión no corre en tu server (pasa: hay builds marcadas como 1.21.11 que piden Java 25), baja a la más nueva que sí funciona. Tampoco te "actualiza" a builds hechas para otra versión de Minecraft.

¿Falta un plugin bueno? Agrega una entrada al catálogo y abre un PR.

## Tu música en note blocks

1. Pon tu pista en `server/music/input`: MP3, MP4, WAV, un video musical, un `.mid`, tu voz cantando, o una tabla de notas en `.txt` (`0:01.04 | Sol1 (G1) Sol2 (G2)`), como las que exportan las apps de transcripción. Si quieres la letra, agrega un `.lrc` o `.srt`.
2. Pídele a Claude: *"importa `micover.mp3` y conviértelo a note blocks"*. Se generan:
   - las notas de piano (`.notes.txt`);
   - un `.mid` que abre en cualquier piano roll (MuseScore, FL Studio…);
   - la canción lista para Minecraft.
3. Arma tu escena: instrumentos por pista, transposición, velocidad, escenario, partículas, bossbar, letra sincronizada, rayos o fuegos artificiales en el segundo exacto.
4. Tócala en vivo (`music-play`) o expórtala como datapack (`/function mcp_music:<cancion>/play`), que funciona aunque Claude esté cerrado.

Funciona mejor con una sola voz o un instrumento. Para canciones completas, `separate:true` separa la voz con [demucs](https://github.com/facebookresearch/demucs), y `mode:"poly"` saca acordes con [basic-pitch](https://github.com/spotify/basic-pitch); los dos son opcionales y corren en tu PC. Necesitas [ffmpeg](https://ffmpeg.org) (`winget install Gyan.FFmpeg`). Usa música propia, tus covers o canciones que tengas derecho a usar.

## Mapas reales

`map-import {place:"Times Square, New York", radius:400, at:"5000 -60 5000", scale:0.5, rotate:29}` descarga los edificios de [OpenStreetMap](https://www.openstreetmap.org) y los construye con su altura real. Si el edificio está mapeado por partes, también salen sus terrazas escalonadas y la aguja. Con `rotate` la cuadrícula de calles queda alineada con los bloques (Manhattan: 29°). `world-install` instala un mapa ya hecho desde un `.zip`.

El ejemplo [`examples/torre-heroica`](examples/torre-heroica) usa Midtown para un mini show de 1:50 sobre el Empire State: tormenta, oleadas de zombis y esqueletos de netherite, un jefe y la victoria al amanecer, todo sincronizado con un tema original.

## Ejemplo: un show en vivo dirigido por IA

En [`examples/supershow`](examples/supershow/README.md) hay un show completo de 14 actos para 3 o más jugadores, hecho solo con este MCP:
- Saluda a cada jugador por su nombre y muestra puntos en vivo: hologramas sobre la cabeza, barra lateral, bossbar y ranking.
- Efectos y mascotas que siguen a cada jugador.
- Minijuegos con puntaje automático: saltos, lluvia de diamantes, caza de zombis, piano de piso con "Simón dice" y trivia en el chat.
- Escena musical por emociones (alegre, suspenso, terror, heroica) y una batalla final contra un jefe gigante.
- Podio con corona, fuegos artificiales y élitros para todos.

Incluye el código del plugin **SuperShow**, los constructores del escenario, el guion y ensayos con bots. La música usa solo los discos del juego y composiciones originales; la batalla final usa el «Tema heroico», una melodía escrita por un fan.

## Para otros Claude y agentes de IA

Si eres una IA trabajando con este repo, empieza por [`CLAUDE.md`](CLAUDE.md). Las guías completas están en [`docs/ia/`](docs/ia/README.md):

- [Cómo usar el MCP](docs/ia/usar-el-mcp.md): flujo de trabajo, recetas y buenas prácticas
- [Catálogo de herramientas](docs/ia/herramientas.md): las 89 herramientas con sus parámetros
- [Límites y problemas conocidos](docs/ia/limites-y-problemas.md): lo que aprendimos rompiéndolo
- [Desarrollar el repo](docs/ia/desarrollar.md): arquitectura, agregar herramientas, tests y versiones nuevas

## Seguridad

- La contraseña de RCON y cualquier clave con `password` o `secret` nunca se muestran.
- Con `online-mode=false` puede entrar cualquier nombre. Úsalo solo en tu red local; antes de abrir el server al público, activa `online-mode=true` y la whitelist.
- Para que cada jugador vea su skin en modo offline, instala **SkinsRestorer**.
- Claude pide confirmación antes de banear, borrar mundos o quitar plugins.

## El bot Mineflayer (opcional)

Además de administrar el server, el MCP puede conectar un bot que juega dentro de tu mundo: se mueve, vuela, pone y rompe bloques, usa el inventario, fabrica objetos, usa el horno, busca entidades y chatea.

1. Abre un mundo en Minecraft Java y ábrelo en LAN (`ESC → Abrir en LAN`), o usa tu server.
2. Agrega esto a `claude_desktop_config.json` (Claude Desktop → `Settings → Developer → Edit Config`):

```json
{
  "mcpServers": {
    "minecraft": {
      "command": "npx",
      "args": ["-y", "github:RXDG2908/Minecraft-Server-MCP-Universal", "--host", "localhost", "--port", "25565", "--username", "ClaudeBot"]
    }
  }
}
```

3. Reinicia Claude Desktop por completo (también desde la bandeja del sistema). Puede tardar un poco en arrancar la primera vez.

Comandos del bot: `get-position`, `move-to-position`, `look-at`, `jump`, `move-in-direction`, `fly-to`, `list-inventory`, `find-item`, `equip-item`, `place-block`, `dig-block`, `get-block-info`, `find-blocks`, `smelt-item`, `list-recipes`, `get-recipe`, `can-craft`, `craft-item`, `find-entity`, `send-chat`, `read-chat`, `detect-gamemode`.

## Contribuir

¡Los pull requests y los issues son bienvenidos! Se agradece todo: funciones nuevas, arreglos, tests, traducciones y reportes. Mira [CONTRIBUTING.md](CONTRIBUTING.md) y [`docs/ia/desarrollar.md`](docs/ia/desarrollar.md).

## Créditos

- Creado por **Renzuky** ([@RXDG2908](https://github.com/RXDG2908)).
- Basado en [yuniko-software/minecraft-mcp-server](https://github.com/yuniko-software/minecraft-mcp-server) (Apache 2.0), que aportó el bot Mineflayer. Este proyecto agrega la administración del server, la construcción, el desarrollo de plugins, el conocimiento por versión y los shows.
- Proyecto de fans, sin relación oficial con Mojang ni Microsoft. Minecraft es una marca de Mojang AB.

⭐ Si te sirve, dale una estrella: ayuda a que más fans lo encuentren.
