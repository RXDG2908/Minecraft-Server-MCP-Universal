# Minecraft Server MCP - Universal

Un servidor MCP que le da a Claude (o a cualquier cliente MCP) **control total de un servidor propio de Minecraft Java**:

- instalar y arrancar Paper;
- ejecutar cualquier comando de consola por RCON;
- títulos, efectos, sonidos y partículas;
- mensajes de bienvenida, reglas del server y disparadores ("cuando pase X, haz Y");
- filtro de chat;
- plugins de Modrinth y Hangar;
- construir estructuras;
- escribir y compilar tus propios plugins;
- la **sintaxis exacta de los comandos de cada versión de Minecraft, de la 1.8 a la 26.x**, para usar siempre el comando correcto.

Creado por **Renzuky** ([@RXDG2908](https://github.com/RXDG2908)). Hecho de fans para fans. 💚

- **73 herramientas:** administración del server, automatización, construcción, desarrollo de plugins y conocimiento de comandos por versión, más el bot Mineflayer opcional.
- **Sabe en qué versión está el server:** genera los comandos de esa versión (gamerules renombradas, `effect` vs `effect give`, componentes de ítems, `place` vs `placefeature`…) y elige el Java correcto (8/16/17/21/25).
- **Base de conocimiento** generada desde los jars oficiales del servidor de Mojang, para 52 versiones (1.13 → 26.4).
- **Automatización 24/7 dentro del server** con el plugin compañero McpBridge, aunque Claude esté cerrado: bienvenida, reglas, disparadores, un filtro de chat que bloquea mensajes y anuncios.
- **Skills de Claude Code** incluidas en `skills/`: admin, builder, plugin-dev, versions y shows.
- **Ejemplo completo de un show en vivo** dirigido por IA para tus amigos, en `examples/supershow`.

> Basado en [yuniko-software/minecraft-mcp-server](https://github.com/yuniko-software/minecraft-mcp-server) (Apache 2.0). Este proyecto agrega las capas de administración del server, construcción, desarrollo de plugins y conocimiento de versiones. Las herramientas originales del bot Mineflayer siguen disponibles con `--bot`.

## Requisitos

- Git
- Node.js (>= 20.10.0)
- **Java JDK 21 o más nuevo** para el server (`winget install Microsoft.OpenJDK.21`). Para las versiones 26.x se necesita Java 25.
- Un cliente compatible con MCP. Usamos Claude Code o Claude Desktop como ejemplo, pero funciona con otros.
- Solo para el bot: un Minecraft Java abierto (probado con 1.21.8 de Microsoft Game Pass).

## Instalación: administrar tu server (MCP global)

Este MCP puede **alojar y administrar por completo servidores Paper**, en una carpeta local o en un server remoto por RCON. Para instalarlo de forma global en Claude Code (todos los proyectos), en Claude Desktop y con las skills:

```
git clone https://github.com/RXDG2908/Minecraft-Server-MCP-Universal.git
cd Minecraft-Server-MCP-Universal
npm install
npm run install-global            # solo admin; agrega -- --with-bot para conectar también el bot
```

Después reinicia Claude y pídele, por ejemplo: *"instala un server de Minecraft 1.21.11 y arráncalo"*. Antes de instalar, Claude te va a pedir que aceptes el [EULA de Minecraft](https://aka.ms/MinecraftEULA).

| Área | Herramientas |
|---|---|
| Ciclo de vida | `server-install` (Paper oficial, verificado con SHA-256, RCON configurado solo), `server-start/stop/restart`, `server-status`, `server-backup`, `server-profiles` (varios servers, locales o remotos) |
| Comandos y diagnóstico | `server-command` (+ captura del log), `server-commands-batch`, `server-logs` (filtro, cursor incremental), `server-snapshot`, `player-info`, `server-notes` (memoria persistente) |
| Presentación | `show-title`, `broadcast`, `give-effect`, `play-sound`, `spawn-particles`, `bossbar-manage`, `scoreboard-manage` |
| Automatización y reglas | `welcome-configure/preview`, `rules-set/show` (`!reglas`), `trigger-set/list/remove` (CUANDO join/first-join/leave/chat/death/advancement/log/interval ENTONCES comandos, con regex y cooldowns), `chat-filter-set`, `chat-command-set`, `announcement-add/remove` |
| Jugadores y mundo | `manage-player`, `world-settings`, `entity-manage`, `server-properties`, `server-file-list/read/write` |
| Construcción | `build-shape` (14 formas), `build-prefab` (casa, torre, spawn-hub, arena, arena PvP, puente, laberinto, escenario, marco de portal), `build-blueprint`, `build-text`, `build-fill`, `build-clone`, `build-commands`, `build-undo/history`, `place-structure` (estructuras, features y plantillas vanilla), `structure-save` |
| Plugins | `plugin-search` (Modrinth + Hangar), `plugin-install/list/remove`, `plugin-inspect` |
| Comandos por versión | `mc-version`, `commands-search`, `commands-list`, `commands-diff`, `commands-history`, `commands-validate`, `registry-search`, `gamerules-list`, `server-versions` |
| Plugin compañero | `bridge-install` (McpBridge: corre bienvenida, reglas, disparadores, filtro de chat y anuncios **24/7 dentro del server** sin Claude; `structure-save` persistente), `build-capture` (una construcción existente → blueprint), `blueprint-list` |
| Desarrollo de plugins | `plugin-dev-create/write/read/list/build/addon`: escribe plugins en Java, los compila con el JDK contra los jars de Paper del propio server, los instala y los recarga |

Skills en `skills/` (se instalan en `~/.claude/skills`): `minecraft-admin`, `minecraft-builder`, `minecraft-plugin-dev`, `minecraft-versions`, `minecraft-shows`.

Opciones: `--server-dir`, `--java`, `--memory 2G`, `--rcon-host`, `--rcon-port`, `--rcon-password` (o la variable `MC_RCON_PASSWORD`), `--no-bot`, `--no-admin`. Los perfiles se guardan en `~/.minecraft-mcp/profiles.json`.

**Seguridad:**
- La contraseña de RCON y cualquier clave con `password` o `secret` nunca se muestran.
- Con `online-mode=false` puede entrar cualquier nombre, así que antes de abrir el server al público activa `online-mode=true` y la whitelist.
- Para ver las skins de cada jugador en modo offline, instala **SkinsRestorer**.

### Ejemplo: un show en vivo dirigido por IA (`examples/supershow`)

Un show de 14 actos para 3 o más jugadores, armado y dirigido por completo con este MCP:
- **Saluda a cada jugador por su nombre** y lleva contadores en vivo: hologramas sobre la cabeza, barra lateral, barra de acción, barra de jefe y ranking.
- **Efectos y mascotas** que siguen a cada jugador.
- **Minijuegos con puntaje automático:** saltos, lluvia de ítems, caza de zombis, un piano de piso con "Simón dice" y trivia en el chat.
- **Escena musical por emociones:** alegre, suspenso, terror, heroica y una batalla contra un jefe.
- **Final** con podio y fuegos artificiales.

Incluye el código del plugin motor **SuperShow**, los constructores del escenario, el guion del show y ensayos con bots. Mira [`examples/supershow/README.md`](examples/supershow/README.md).

La música del ejemplo usa solo los discos del propio juego y composiciones originales. No se transcribe ninguna banda sonora con derechos de autor.

### Conocimiento de comandos por versión

`knowledge/` tiene, para **cada versión de la 1.13 a la 26.4** (52 versiones):
- el árbol exacto de comandos (Brigadier);
- las gamerules;
- los registros: ítems, bloques, efectos, partículas, sonidos, estructuras…

Todo eso sale de los jars oficiales del servidor de Mojang (`--reports`). Además hay una referencia curada para la 1.8–1.12 (`knowledge/legacy.json`). Las herramientas de admin adaptan la sintaxis a la versión del server (por ejemplo `effect give` vs `effect`, `keep_inventory` vs `keepInventory`, `place` vs `placefeature`) y eligen el Java correcto (8/16/17/21/25) solas.

Para actualizar la base de conocimiento cuando sale una versión nueva de Minecraft:

```bash
npm run build && npm run sync-commands -- --from 26.4
```

## El bot Mineflayer (opcional)

Además del server, el MCP puede conectar un bot que juega dentro de tu mundo.

### Abrir Minecraft

Crea un mundo de un jugador y ábrelo en LAN (`ESC -> Abrir en LAN`). El bot intenta conectarse al puerto `25565` en `localhost`. Puedes cambiar esos datos en `claude_desktop_config.json` en el siguiente paso.

### Configurar el MCP

Asegúrate de tener instalado [Claude Desktop](https://claude.ai/download). Abre `File -> Settings -> Developer -> Edit Config`, busca el archivo `claude_desktop_config.json` y agrega esto:

```json
{
  "mcpServers": {
    "minecraft": {
      "command": "npx",
      "args": [
        "-y",
        "github:RXDG2908/Minecraft-Server-MCP-Universal",
        "--bot",
        "--host",
        "localhost",
        "--port",
        "25565",
        "--username",
        "ClaudeBot"
      ]
    }
  }
}
```

Revisa que `--port` y `--host` sean los correctos y reinicia Claude Desktop por completo (ciérralo también desde la bandeja del sistema).

### Usarlo

Con Minecraft abierto y el mundo en LAN, abre Claude Desktop y el bot entrará al juego. **Claude Desktop puede tardar un poco en arrancar el MCP.** Así se ve cuando arrancó bien:

<img width="885" height="670" alt="image" src="https://github.com/user-attachments/assets/ccbb42f8-6544-462c-8ac1-8af13ddfcddd" />

Puedes darle órdenes al bot desde cualquier chat de Claude Desktop, e incluso subir imágenes de construcciones y pedirle que las construya 😁. Menciona en tu mensaje que quieres que haga algo en Minecraft, porque eso es lo que activa el MCP; te va a pedir permiso.

Ejemplo de uso: [chat compartido de Claude](https://claude.ai/share/535d5f69-f102-4cdb-9801-f74ea5709c0b)

### Comandos del bot

#### Movimiento
- `get-position`: posición actual del bot
- `move-to-position`: ir a unas coordenadas
- `look-at`: mirar hacia unas coordenadas
- `jump`: saltar
- `move-in-direction`: moverse en una dirección durante un tiempo

#### Vuelo
- `fly-to`: volar directo a unas coordenadas

#### Inventario
- `list-inventory`: listar los ítems del inventario
- `find-item`: buscar un ítem en el inventario
- `equip-item`: equipar un ítem

#### Bloques
- `place-block`: poner un bloque en unas coordenadas
- `dig-block`: romper un bloque en unas coordenadas
- `get-block-info`: información de un bloque
- `find-blocks`: buscar bloques cercanos de un tipo

#### Horno
- `smelt-item`: fundir ítems en un horno o bloque similar

#### Entidades
- `find-entity`: buscar la entidad más cercana de un tipo

#### Comunicación
- `send-chat`: enviar un mensaje al chat
- `read-chat`: leer los mensajes recientes de los jugadores

#### Estado del juego
- `detect-gamemode`: ver el modo de juego

## Contribuir

¡Los pull requests y los issues son bienvenidos! Se agradece todo: refactors, funciones nuevas, tests, reportes y discusiones.

Para empezar, mira [CONTRIBUTING.md](CONTRIBUTING.md).

---

⭐ Si este proyecto te sirve, dale una estrella en GitHub ⭐

Tu apoyo ayuda a que más gente lo descubra.
