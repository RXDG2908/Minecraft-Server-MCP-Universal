# Catálogo de herramientas (89)

> Archivo generado con `node scripts/gen-tools-doc.mjs` desde las herramientas reales del MCP. No lo edites a mano: cambia la descripción en `src/tools/` y vuelve a generarlo.

Las herramientas se llaman `mcp__minecraft-admin__<nombre>`. Las descripciones están en inglés porque son las mismas que ve el modelo.

## Índice

- **Ciclo de vida del server:** [`server-status`](#server-status), [`server-install`](#server-install), [`server-start`](#server-start), [`server-stop`](#server-stop), [`server-restart`](#server-restart), [`server-backup`](#server-backup), [`server-profiles`](#server-profiles), [`server-versions`](#server-versions)
- **Comandos y diagnóstico:** [`server-command`](#server-command), [`server-commands-batch`](#server-commands-batch), [`server-logs`](#server-logs), [`server-snapshot`](#server-snapshot), [`player-info`](#player-info), [`server-notes`](#server-notes)
- **Presentación:** [`broadcast`](#broadcast), [`show-title`](#show-title), [`give-effect`](#give-effect), [`play-sound`](#play-sound), [`spawn-particles`](#spawn-particles), [`bossbar-manage`](#bossbar-manage), [`scoreboard-manage`](#scoreboard-manage)
- **Automatización:** [`welcome-configure`](#welcome-configure), [`welcome-preview`](#welcome-preview), [`rules-set`](#rules-set), [`rules-show`](#rules-show), [`chat-command-set`](#chat-command-set), [`announcement-add`](#announcement-add), [`announcement-remove`](#announcement-remove), [`automation-get`](#automation-get), [`trigger-set`](#trigger-set), [`trigger-list`](#trigger-list), [`trigger-remove`](#trigger-remove), [`chat-filter-set`](#chat-filter-set)
- **Jugadores, mundo y archivos:** [`manage-player`](#manage-player), [`world-settings`](#world-settings), [`entity-manage`](#entity-manage), [`server-properties`](#server-properties), [`server-file-list`](#server-file-list), [`server-file-read`](#server-file-read), [`server-file-write`](#server-file-write)
- **Construcción:** [`build-shape`](#build-shape), [`build-prefab`](#build-prefab), [`build-blueprint`](#build-blueprint), [`build-text`](#build-text), [`build-fill`](#build-fill), [`build-clone`](#build-clone), [`build-commands`](#build-commands), [`build-undo`](#build-undo), [`build-history`](#build-history), [`build-capture`](#build-capture), [`blueprint-list`](#blueprint-list), [`place-structure`](#place-structure), [`structure-save`](#structure-save)
- **Plugins:** [`plugin-search`](#plugin-search), [`plugin-install`](#plugin-install), [`plugin-list`](#plugin-list), [`plugin-remove`](#plugin-remove), [`plugin-inspect`](#plugin-inspect), [`bridge-install`](#bridge-install)
- **Desarrollo de plugins:** [`plugin-dev-create`](#plugin-dev-create), [`plugin-dev-write`](#plugin-dev-write), [`plugin-dev-read`](#plugin-dev-read), [`plugin-dev-list`](#plugin-dev-list), [`plugin-dev-build`](#plugin-dev-build), [`plugin-dev-addon`](#plugin-dev-addon)
- **Música:** [`music-import`](#music-import), [`music-notes`](#music-notes), [`music-list`](#music-list), [`music-scene-set`](#music-scene-set), [`music-play`](#music-play), [`music-stop`](#music-stop), [`music-export-datapack`](#music-export-datapack)
- **Comandos por versión:** [`mc-version`](#mc-version), [`commands-search`](#commands-search), [`commands-list`](#commands-list), [`commands-diff`](#commands-diff), [`commands-history`](#commands-history), [`commands-validate`](#commands-validate), [`registry-search`](#registry-search), [`gamerules-list`](#gamerules-list)
- **Otras:** [`server-java`](#server-java), [`resource-pack-host`](#resource-pack-host), [`plugin-library`](#plugin-library), [`plugin-recommend`](#plugin-recommend), [`plugin-library-install`](#plugin-library-install), [`plugin-updates`](#plugin-updates), [`map-import`](#map-import), [`world-install`](#world-install), [`schematic-place`](#schematic-place)

## Ciclo de vida del server

### server-status

Show the Minecraft server status: installed, running, players online, TPS, key server.properties values

_Sin parámetros._

### server-install

Download the official Paper server jar (papermc.io) into the server folder and enable RCON. Requires the user to accept the Minecraft EULA (https://aka.ms/MinecraftEULA) - ask them first.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `version` | string |  | Minecraft version (1.21.11 is the one the bot supports) |
| `acceptEula` | boolean | sí | Must be true: the user has explicitly accepted the Minecraft EULA |
| `motd` | string |  | Server list message |
| `port` | integer |  | Game port (default 25565) |
| `onlineMode` | boolean |  | false allows offline/cracked accounts (needed for the offline LLM bot). true = only premium accounts |
| `maxPlayers` | integer |  |  |
| `essentials` | boolean |  | Also install the essential plugin pack (LuckPerms, EssentialsX, VaultUnlocked, CoreProtect, WorldEdit, WorldGuard, Chunky; SkinsRestorer when onlineMode=false). false = bare server |

### server-start

Start the Minecraft server (runs detached; survives MCP restarts). Waits until RCON answers.

_Sin parámetros._

### server-stop

Gracefully stop the Minecraft server (saves worlds).

_Sin parámetros._

### server-restart

Stop and start the Minecraft server (needed after installing plugins or editing server.properties).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `warnSeconds` | integer |  | Countdown shown to players before restarting |

### server-backup

Create a zip backup of the world folders in <server>/backups (flushes saves first if running).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `name` | string |  |  |

### server-profiles

Manage several servers from one MCP: list profiles, add a local server folder or a REMOTE server by RCON (host/port/password), and switch the active one. Stored in ~/.minecraft-mcp/profiles.json.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `action` | `list` \| `add` \| `use` \| `remove` | sí |  |
| `name` | string |  |  |
| `serverDir` | string |  | Local folder (also used for automation data of remote servers) |
| `rconHost` | string |  |  |
| `rconPort` | integer |  |  |
| `rconPassword` | string |  |  |
| `memory` | string |  |  |
| `version` | string |  | Minecraft version of a remote server (else auto-detected) |

### server-versions

List Minecraft versions available to install with Paper (server-install), newest first, with the Java each one needs.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `limit` | integer |  |  |


## Comandos y diagnóstico

### server-command

Run ANY console command on the server via RCON (vanilla or plugin commands, without the leading slash) and return the output. Full control.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `command` | string | sí |  |
| `captureLogMs` | integer |  | Also wait this long and return console log lines produced (plugin output, errors) |

### server-commands-batch

Run several console commands in order (e.g. to build a scene or set up an event). Stops on first error unless continueOnError.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `commands` | string[] | sí |  |
| `continueOnError` | boolean |  |  |

### server-logs

Read the latest server console log lines (joins, chat, errors, plugin output).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `lines` | integer |  |  |
| `filter` | string |  | Only lines containing this text (case-insensitive) |
| `sinceCursor` | integer |  | Return only lines after this cursor (from a previous call) - incremental reading |

### server-snapshot

Live overview: players online with position/health/gamemode, world time, day count, TPS, entity counts. Use it to understand the current situation before acting.

_Sin parámetros._

### player-info

Detailed info for a player: position, dimension, health, food, XP level, gamemode, held item.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `player` | string | sí |  |

### server-notes

Persistent memory for this server (survives restarts and new chats): coordinates of builds, decisions, player info, TODOs. Set value to remember, value=null to forget, omit key to list all.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `key` | string |  |  |
| `value` | string,null |  |  |


## Presentación

### broadcast

Send a formatted chat message to players (tellraw). Supports &-color codes (&a green, &6 gold, &l bold, &o italic, &r reset) and {player}/{online} placeholders.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `message` | string | sí |  |
| `target` | string |  | Player name or selector (@a, @p, @r, @s, @e[...]) |

### show-title

Show a big on-screen title, subtitle and/or actionbar to players. Supports &-color codes (&a green, &6 gold, &l bold, &o italic, &r reset) and {player}/{online} placeholders.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `target` | string |  | Player name or selector (@a, @p, @r, @s, @e[...]) |
| `title` | string |  |  |
| `subtitle` | string |  |  |
| `actionbar` | string |  |  |
| `fadeIn` | integer |  | ticks |
| `stay` | integer |  | ticks |
| `fadeOut` | integer |  | ticks |

### give-effect

Give or clear potion effects (speed, jump_boost, night_vision, regeneration, levitation, glowing, invisibility, resistance, haste...).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `target` | string |  | Player name or selector (@a, @p, @r, @s, @e[...]) |
| `effects` | object[] |  |  |
| `clear` | boolean |  | Clear all effects first |
| `hideParticles` | boolean |  |  |

### play-sound

Play a sound to players at their position (e.g. entity.player.levelup, ui.toast.challenge_complete, entity.ender_dragon.growl, block.note_block.pling).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `sound` | string | sí |  |
| `target` | string |  | Player name or selector (@a, @p, @r, @s, @e[...]) |
| `volume` | number |  |  |
| `pitch` | number |  |  |

### spawn-particles

Spawn particles around players (e.g. firework, heart, totem_of_undying, end_rod, happy_villager, flame).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `particle` | string | sí |  |
| `target` | string |  | Player name or selector (@a, @p, @r, @s, @e[...]) |
| `count` | integer |  |  |
| `spread` | number |  |  |

### bossbar-manage

Boss bars on top of the screen: create, set text/color/style/progress/max/players, show/hide, remove. Great for events, countdowns, goals.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `action` | `create` \| `set` \| `remove` \| `list` | sí |  |
| `id` | string |  | e.g. mcp:evento |
| `text` | string |  |  |
| `color` | `blue` \| `green` \| `pink` \| `purple` \| `red` \| `white` \| `yellow` |  |  |
| `style` | `progress` \| `notched_6` \| `notched_10` \| `notched_12` \| `notched_20` |  |  |
| `value` | integer |  |  |
| `max` | integer |  |  |
| `players` | string |  | Selector, default @a |
| `visible` | boolean |  |  |

### scoreboard-manage

Scoreboards & teams: create objectives (kills, deaths, custom points, health), show in sidebar/list/below_name, set/add scores, create teams with colors and prefixes.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `action` | `objective-create` \| `objective-remove` \| `display` \| `score-set` \| `score-add` \| `scores-list` \| `team-create` \| `team-join` \| `team-modify` \| `team-remove` | sí |  |
| `name` | string |  | Objective or team name |
| `criteria` | string |  | dummy, playerKillCount, deathCount, health, minecraft.mined:minecraft.diamond_ore, ... |
| `displayName` | string |  | &-colors supported |
| `slot` | `sidebar` \| `list` \| `below_name` |  |  |
| `player` | string |  |  |
| `value` | integer |  |  |
| `option` | string |  | team-modify option: color, prefix, suffix, friendlyFire, nametagVisibility, collisionRule |
| `optionValue` | string |  |  |


## Automatización

### welcome-configure

Configure the automatic welcome when a player joins: title, subtitle, actionbar, private chat lines, public broadcast, sound, effects, extra commands (first join kit etc.). Supports &-color codes (&a green, &6 gold, &l bold, &o italic, &r reset) and {player}/{online} placeholders. Runs while this MCP server is running.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `enabled` | boolean |  |  |
| `firstJoinOnly` | boolean |  |  |
| `title` | string |  |  |
| `subtitle` | string |  |  |
| `actionbar` | string |  |  |
| `chat` | string[] |  | Lines sent privately to the player |
| `broadcast` | string |  | Line sent to everyone else, e.g. "&e{player} &7se unió" |
| `sound` | string |  |  |
| `effects` | object[] |  |  |
| `commands` | string[] |  | Console commands run on every join, with {player} |
| `firstJoinCommands` | string[] |  | Console commands only on first join, e.g. "give {player} bread 16" |
| `goodbye` | string |  | Message broadcast when a player leaves ("" to disable) |

### welcome-preview

Run the configured welcome sequence on a player right now to test it.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `player` | string | sí |  |
| `asFirstJoin` | boolean |  |  |

### rules-set

Set the server rules. Players see them by typing a trigger in chat (default !reglas / !rules) and on their first join.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `lines` | string[] |  |  |
| `header` | string |  |  |
| `triggers` | string[] |  |  |
| `showOnFirstJoin` | boolean |  |  |
| `enabled` | boolean |  |  |

### rules-show

Show the rules in chat to a player or everyone now.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `target` | string |  | Player name or selector (@a, @p, @r, @s, @e[...]) |

### chat-command-set

Create a custom chat command without plugins: when a player types the trigger (e.g. "!discord", "!spawn", "!info") they get these lines. Pass lines=[] to delete. Supports &-color codes (&a green, &6 gold, &l bold, &o italic, &r reset) and {player}/{online} placeholders.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `trigger` | string | sí |  |
| `lines` | string[] | sí |  |

### announcement-add

Add or replace a repeating announcement (chat + optional title + sound) every N minutes. Supports &-color codes (&a green, &6 gold, &l bold, &o italic, &r reset) and {player}/{online} placeholders.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `id` | string | sí |  |
| `intervalMinutes` | number | sí |  |
| `message` | string | sí |  |
| `title` | string |  |  |
| `sound` | string |  |  |
| `sendNow` | boolean |  |  |

### announcement-remove

Remove a repeating announcement by id.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `id` | string | sí |  |

### automation-get

Show the whole automation config (welcome, goodbye, rules, chat commands, announcements).

_Sin parámetros._

### trigger-set

Create/replace a custom server rule: WHEN event (join, first-join, leave, chat, death, advancement, log, interval) [AND text matches regex] THEN run console commands. Placeholders: {player}, {message}, {advancement}, {line}, {1}..{9} regex groups, &-colors. Cooldowns global or per player. Examples: chat "^!kit$" -> give kit (cooldown 600 perPlayer); death -> tellraw + effect; log "Can't keep up" -> alert ops.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `id` | string | sí |  |
| `event` | `join` \| `first-join` \| `leave` \| `chat` \| `death` \| `advancement` \| `log` \| `interval` | sí |  |
| `match` | string |  | Case-insensitive regex |
| `commands` | string[] | sí |  |
| `cooldownSeconds` | number |  |  |
| `perPlayer` | boolean |  |  |
| `intervalMinutes` | number |  | For event=interval |
| `enabled` | boolean |  |  |
| `description` | string |  |  |

### trigger-list

List custom rules/triggers.

_Sin parámetros._

### trigger-remove

Delete a custom rule/trigger by id.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `id` | string | sí |  |

### chat-filter-set

Moderate chat: banned words -> private warning, after maxWarnings kick or ban. Messages support {player} {count} {max} and &-colors.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `enabled` | boolean |  |  |
| `words` | string[] |  |  |
| `addWords` | string[] |  |  |
| `warnMessage` | string |  |  |
| `maxWarnings` | integer |  |  |
| `action` | `kick` \| `ban` \| `none` |  |  |
| `actionReason` | string |  |  |


## Jugadores, mundo y archivos

### manage-player

Moderate and manage players: op, deop, kick, ban, pardon, whitelist-add, whitelist-remove, gamemode, teleport, give, heal, clear-inventory, xp.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `action` | `op` \| `deop` \| `kick` \| `ban` \| `pardon` \| `whitelist-add` \| `whitelist-remove` \| `gamemode` \| `teleport` \| `give` \| `heal` \| `clear-inventory` \| `xp` | sí |  |
| `player` | string | sí | Player name or selector |
| `reason` | string |  | kick/ban reason |
| `gamemode` | `survival` \| `creative` \| `adventure` \| `spectator` |  |  |
| `destination` | string |  | teleport: "x y z" or another player name |
| `item` | string |  | give: item id, e.g. diamond_sword or diamond_sword[enchantments={sharpness:5}] |
| `amount` | integer |  |  |

### world-settings

Change world state: time, weather, difficulty, gamerules, world spawn, world border.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `time` | string |  | day, night, noon, midnight or ticks |
| `weather` | `clear` \| `rain` \| `thunder` |  |  |
| `difficulty` | `peaceful` \| `easy` \| `normal` \| `hard` |  |  |
| `gamerules` | object |  | Any spelling/version: {"keepInventory":true,"doDaylightCycle":false} is translated to the server version (1.21.11+: keep_inventory, advance_time...) |
| `worldSpawn` | string |  | "x y z" |
| `worldBorder` | number |  | Border diameter in blocks |

### entity-manage

Entities: summon (with NBT, e.g. a named villager NPC that never moves), kill/remove by selector (clear lag: items, xp orbs, hostile mobs), or count by selector.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `action` | `summon` \| `kill` \| `count` | sí |  |
| `type` | string |  | summon: entity id, e.g. villager, zombie, armor_stand, lightning_bolt, firework_rocket |
| `at` | string |  | summon: "x y z" or player name |
| `nbt` | string |  | summon: NBT, e.g. {CustomName:'"Guía"',NoAI:1b,Invulnerable:1b,PersistenceRequired:1b} |
| `count` | integer |  |  |
| `selector` | string |  | kill/count: e.g. @e[type=item], @e[type=!player,distance=..50] |

### server-properties

Read or change server.properties (motd, max-players, difficulty, gamemode, pvp, online-mode, white-list, spawn-protection, view-distance, level-seed...). Most changes need a restart.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `set` | object |  | Keys to set, e.g. {"motd":"&6Mi server","pvp":false} |
| `keys` | string[] |  | Only return these keys |

### server-file-list

List files in a folder inside the server directory (e.g. "plugins", "plugins/EssentialsX").

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `dir` | string |  |  |

### server-file-read

Read a text file inside the server directory (plugin config.yml, messages, bukkit.yml, paper configs...).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `file` | string | sí |  |

### server-file-write

Write (overwrite) a text file inside the server directory, e.g. to edit a plugin config. A .bak copy of the old file is kept. Reload/restart afterwards.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `file` | string | sí |  |
| `content` | string | sí |  |


## Construcción

### build-shape

Build a geometric shape with any block: box, hollow-box, walls, floor, sphere, hollow-sphere, dome, cylinder, hollow-cylinder, cone, pyramid, hollow-pyramid, line, ring. Large shapes are split automatically; area is snapshotted for build-undo.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `shape` | `box` \| `hollow-box` \| `walls` \| `floor` \| `sphere` \| `hollow-sphere` \| `dome` \| `cylinder` \| `hollow-cylinder` \| `cone` \| `pyramid` \| `hollow-pyramid` \| `line` \| `ring` | sí |  |
| `at` | string | sí | Corner for box-like shapes, base center for round shapes/pyramids, start for line |
| `block` | string | sí | Block id with optional state, e.g. stone_bricks, glass, oak_stairs[facing=north] |
| `size` | object |  |  |
| `radius` | integer |  |  |
| `height` | integer |  |  |
| `to` | string |  | line end "x y z" |
| `dimension` | `minecraft:overworld` \| `minecraft:the_nether` \| `minecraft:the_end` |  |  |

### build-prefab

Build a ready-made structure: house, tower, spawn-hub, arena, pvp-arena, bridge, maze, stage, portal-frame. Customize size and materials.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `prefab` | `house` \| `tower` \| `spawn-hub` \| `arena` \| `pvp-arena` \| `bridge` \| `maze` \| `stage` \| `portal-frame` | sí |  |
| `at` | string | sí | "x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3" |
| `width` | integer |  |  |
| `depth` | integer |  |  |
| `height` | integer |  |  |
| `material` | string |  | Main wall block |
| `roof` | string |  |  |
| `floor` | string |  |  |
| `accent` | string |  | Pillars/corners |
| `glass` | string |  |  |
| `light` | string |  |  |
| `rotation` | `0` \| `90` \| `180` \| `270` |  |  |
| `dimension` | `minecraft:overworld` \| `minecraft:the_nether` \| `minecraft:the_end` |  |  |

### build-blueprint

Build any custom structure from a layered blueprint (Claude designs it). layers[0] is the ground layer; each layer is rows along z, each char a block along x. Palette maps chars to blocks; " " or "." = skip, map a char to "air" to carve. Supports rotation.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `at` | string | sí | "x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3" |
| `layers` | string[][] |  |  |
| `palette` | object |  |  |
| `file` | string |  | Use a saved blueprint (blueprint-list) instead of layers/palette |
| `saveAs` | string |  | Also save this design as a named blueprint |
| `rotation` | `0` \| `90` \| `180` \| `270` |  |  |
| `clearFirst` | boolean |  | Fill the bounding box with air before building |
| `dimension` | `minecraft:overworld` \| `minecraft:the_nether` \| `minecraft:the_end` |  |  |

### build-text

Write giant block letters (A-Z, 0-9, ! ? - .) e.g. the server name over spawn. Letters stand vertically along +x or +z.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `text` | string | sí |  |
| `at` | string | sí | "x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3" |
| `block` | string |  |  |
| `axis` | `x` \| `z` |  |  |
| `scale` | integer |  |  |
| `dimension` | `minecraft:overworld` \| `minecraft:the_nether` \| `minecraft:the_end` |  |  |

### build-fill

Fill, replace or clear a cuboid region of any size (auto-split past the 32768 /fill limit). mode: replace (default), hollow, outline, keep, destroy, or replace-only to swap one block for another.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `from` | string | sí | "x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3" |
| `to` | object | sí |  |
| `block` | string | sí |  |
| `mode` | `replace` \| `hollow` \| `outline` \| `keep` \| `destroy` \| `replace-only` |  |  |
| `replaceBlock` | string |  | With mode=replace-only: only this block is replaced |
| `dimension` | `minecraft:overworld` \| `minecraft:the_nether` \| `minecraft:the_end` |  |  |

### build-clone

Copy a region to another place (duplicate buildings). Destination is the new min corner.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `from` | string | sí | "x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3" |
| `to` | object | sí |  |
| `destination` | object | sí |  |
| `mode` | `replace` \| `masked` |  |  |
| `dimension` | `minecraft:overworld` \| `minecraft:the_nether` \| `minecraft:the_end` |  |  |

### build-commands

Run your own list of setblock/fill/summon/etc commands as one undoable build over a known area (for fully custom builds, redstone, decorations).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `commands` | string[] | sí |  |
| `areaFrom` | string |  | Area corner for undo snapshot |
| `areaTo` | object |  | "x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3" |
| `dimension` | `minecraft:overworld` \| `minecraft:the_nether` \| `minecraft:the_end` |  |  |

### build-undo

Undo a previous build (restores the snapshot). Without id: the latest.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `id` | string |  |  |

### build-history

List builds that can still be undone.

_Sin parámetros._

### build-capture

Capture an existing build (any region up to 65536 blocks) as a named blueprint saved in <server>/blueprints/<name>.json - to copy it to another place/rotation, back it up, edit it, or study it. Needs McpBridge (bridge-install).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `name` | string | sí |  |
| `from` | string | sí | "x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3" |
| `to` | object | sí |  |
| `includeAir` | boolean |  | Keep air so rebuilding carves the space |

### blueprint-list

List saved blueprints (from build-capture or saved designs).

_Sin parámetros._

### place-structure

Generate vanilla content: structure (village_plains, desert_pyramid, ancient_city, trial_chambers, stronghold, mansion, igloo, shipwreck...), feature (oak, fancy_oak, huge_red_mushroom, ore_diamond...), or a saved template (namespace:name, e.g. from structure-save).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `kind` | `structure` \| `feature` \| `template` | sí |  |
| `id` | string | sí | e.g. village_plains, fancy_oak, mcp:my_house |
| `at` | string | sí | "x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3" |
| `rotation` | `none` \| `clockwise_90` \| `180` \| `counterclockwise_90` |  |  |
| `dimension` | `minecraft:overworld` \| `minecraft:the_nether` \| `minecraft:the_end` |  |  |

### structure-save

Save a region as a reusable NBT template (with McpBridge: any size, persisted to disk; without: structure block, max 48³, in memory only). Re-place it anywhere with place-structure kind=template id=mcp:<name>. Saved in world/generated/mcp/structures/<name>.nbt

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `name` | string | sí |  |
| `from` | string | sí | "x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3" |
| `to` | object | sí |  |
| `includeEntities` | boolean |  |  |


## Plugins

### plugin-search

Search Paper plugins on Modrinth and Hangar (PaperMC). Returns source + id to use with plugin-install.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `query` | string | sí |  |
| `gameVersion` | string |  |  |
| `limit` | integer |  |  |

### plugin-install

Install a plugin jar into plugins/ from Modrinth (id=slug), Hangar (id=project slug) or a direct https URL. Restart the server afterwards.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `source` | `modrinth` \| `hangar` \| `url` | sí |  |
| `id` | string | sí |  |
| `gameVersion` | string |  | Defaults to the installed server version |

### plugin-list

List installed plugin jars (and loaded plugins if the server is running).

_Sin parámetros._

### plugin-remove

Delete a plugin jar from plugins/ (restart to unload).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `file` | string | sí |  |

### plugin-inspect

Inspect an installed plugin jar (any third-party plugin): plugin.yml (commands, permissions, dependencies), bundled resources, packages. Pass entry to read one resource file (e.g. config.yml, messages_es.yml) from inside the jar.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `file` | string | sí | Jar name in plugins/ |
| `entry` | string |  |  |

### bridge-install

Compile and install the McpBridge companion plugin (from this repo) into the server: runs welcome/rules/triggers/chat filter/announcements 24/7 inside the server (no Claude needed, chat filter blocks messages), enables persistent structure-save to disk and build-capture (read blocks of an existing build into a blueprint). Needs a Paper/Spigot server started once.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `restart` | boolean |  |  |


## Desarrollo de plugins

### plugin-dev-create

Create a NEW custom Paper plugin project (Java 21, Bukkit/Paper API) in <server>/plugin-dev/<Name>: plugin.yml, config.yml and a main class with the declared commands and a join listener. Then write real logic with plugin-dev-write and compile with plugin-dev-build.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `name` | string | sí | PascalCase, e.g. SpawnRules |
| `description` | string |  |  |
| `author` | string |  |  |
| `commands` | object[] |  |  |
| `depend` | string[] |  | Hard dependencies (plugin names), e.g. ["Vault"] |
| `softdepend` | string[] |  |  |
| `mainSource` | string |  | Full Java source of the main class (package com.mcpserver.<lowercasename>; class <Name> extends JavaPlugin). Omit to get a template. |

### plugin-dev-write

Write/overwrite a file of a custom plugin project. "Foo.java" or "listeners/Foo.java" go into the plugin package (src/main/java/com/mcpserver/<name>/); "plugin.yml", "config.yml" go to resources; paths starting with src/ are literal.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `project` | string | sí |  |
| `file` | string | sí |  |
| `content` | string | sí |  |

### plugin-dev-read

Read a file of a custom plugin project (same path rules as plugin-dev-write).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `project` | string | sí |  |
| `file` | string | sí |  |

### plugin-dev-list

List custom plugin projects and their files.

_Sin parámetros._

### plugin-dev-build

Compile a custom plugin with the JDK against the server's own Paper jars (+ other plugins in plugins/ for dependencies), package the .jar and install it in plugins/. Returns compiler errors to fix. Optionally restarts the server and reports the plugin's load log.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `project` | string | sí |  |
| `install` | boolean |  |  |
| `restart` | boolean |  | Restart the server after installing and return the load log |

### plugin-dev-addon

Create an addon plugin project that extends an existing third-party plugin (softdepends on it), to "improve" plugins without their source: add commands, listeners, integrations.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `target` | string | sí | Name of the plugin to extend (as in plugin.yml) |
| `name` | string | sí |  |


## Música

### music-import

Turn a track into piano notes and note blocks. Input: any audio or video ffmpeg reads (mp3, mp4, wav, ogg, m4a, webm: covers, the user singing, a music video), a MIDI file (.mid, exact notes), or hand-written notes ("C4 E4 G4/2 R C4+E4+G4"). Audio: YIN pitch tracking for the melody (best on voice or one instrument), plus bass line and drums. separate=true isolates the voice first with demucs; mode=poly transcribes chords with basic-pitch (both optional, if installed). Saves <server>/music/songs/<name>.json, a .mid (opens in any piano roll) and a .notes.txt piano note list. Then use music-play.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `file` | string |  | Path (absolute, or a file name inside <server>/music/input): audio/video, .mid, or a .txt note table ("0:01.04 \| G1 G2 A#2" per line) |
| `notes` | string |  | Instead of a file: notes like "C4 D4 E4/8 E4/8 F4/2 R/4 C4+E4+G4". Length after / (4 = quarter, 8 = eighth, 2 = half, 4. = dotted) |
| `bpm` | number |  | Tempo for written notes (default 100) |
| `name` | string |  | Song name (default: file name) |
| `mode` | `melody` \| `melody+bass` \| `full` \| `poly` |  | Audio: melody only; melody+bass (default); full = melody+bass+drums; poly = chords via basic-pitch |
| `focus` | `voice` \| `instrument` |  | voice (default: singing, covers) or instrument (whistle, flute, guitar solo, piano melody) |
| `drums` | boolean |  | Add drums from the beat (kick, snare, hi-hat) |
| `separate` | boolean |  | Isolate vocals from the music first with demucs (pip install demucs). Best for full songs and music videos |
| `start` | number |  | Start at this second of the file |
| `duration` | number |  | Seconds to take (default whole file) |
| `minNoteMs` | number |  | Shortest note kept (default 80 ms). Raise it to clean up fast, wobbly singing |

### music-notes

Show the piano notes of an imported song (time, note name like C4/F#3, length), per track.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `song` | string | sí |  |
| `track` | string |  |  |
| `from` | number |  | Start second |
| `count` | number |  |  |

### music-list

List imported songs, saved scenes, tracks waiting in <server>/music/input, and what is playing now.

_Sin parámetros._

### music-scene-set

Save a music scene: a song plus how to stage it (instruments, transpose, speed, stage position, particles, bossbar, title, lyrics file, timed cues like lightning/fireworks, start/end commands, loop). Play it with music-play {scene} or export it with music-export-datapack.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `name` | string | sí |  |
| `song` | string | sí |  |
| `instruments` | object |  | Instrument per track name or role, e.g. {"melody":"flute","bass":"bass","drums":"off"}. Melodic: harp, pling, bit, banjo, iron_xylophone, bell, chime, xylophone, flute, cow_bell, guitar, bass, didgeridoo. "off" mutes a track. |
| `transpose` | integer |  | Semitones up/down |
| `tracks` | string[] |  | Only these tracks |
| `autoRange` | boolean |  | Send notes out of range to a lower/higher instrument before folding octaves (default true) |
| `target` | string |  | Who hears it (selector or name). Default @a |
| `at` | string |  | "x y z" stage position (directional sound). Omit to play at each listener |
| `speed` | number |  |  |
| `volume` | number |  |  |
| `minVolume` | number |  | Stage mode: 1 = everyone hears it at full volume (default), 0 = fades with distance |
| `particles` | `players` \| `stage` \| `none` |  | Note particles over players (default) or over the stage |
| `bossbar` | boolean |  | Progress bar with the song name |
| `title` | string |  |  |
| `subtitle` | string |  |  |
| `lyricsFile` | string |  | .lrc or .srt file (in music/input or absolute): lines appear in the actionbar on time |
| `cues` | object[] |  | Commands at exact moments (lightning, fireworks, time set, titles). {song} and {target} placeholders |
| `startCommands` | string[] |  |  |
| `endCommands` | string[] |  |  |
| `loop` | boolean |  |  |

### music-play

Play an imported song (or a saved scene) live in the server with note block sounds, in sync, with note particles, optional bossbar, title, lyrics in the actionbar and timed cues. Returns at once with a playback id; use music-stop to stop. Options passed here override the scene.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `song` | string |  |  |
| `scene` | string |  |  |
| `instruments` | object |  | Instrument per track name or role, e.g. {"melody":"flute","bass":"bass","drums":"off"}. Melodic: harp, pling, bit, banjo, iron_xylophone, bell, chime, xylophone, flute, cow_bell, guitar, bass, didgeridoo. "off" mutes a track. |
| `transpose` | integer |  | Semitones up/down |
| `tracks` | string[] |  | Only these tracks |
| `autoRange` | boolean |  | Send notes out of range to a lower/higher instrument before folding octaves (default true) |
| `target` | string |  | Who hears it (selector or name). Default @a |
| `at` | string |  | "x y z" stage position (directional sound). Omit to play at each listener |
| `speed` | number |  |  |
| `volume` | number |  |  |
| `minVolume` | number |  | Stage mode: 1 = everyone hears it at full volume (default), 0 = fades with distance |
| `particles` | `players` \| `stage` \| `none` |  | Note particles over players (default) or over the stage |
| `bossbar` | boolean |  | Progress bar with the song name |
| `title` | string |  |  |
| `subtitle` | string |  |  |
| `lyricsFile` | string |  | .lrc or .srt file (in music/input or absolute): lines appear in the actionbar on time |
| `cues` | object[] |  | Commands at exact moments (lightning, fireworks, time set, titles). {song} and {target} placeholders |
| `startCommands` | string[] |  |  |
| `endCommands` | string[] |  |  |
| `loop` | boolean |  |  |

### music-stop

Stop music playing from music-play (one id, or all).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `id` | string |  |  |

### music-export-datapack

Export a song or scene as a datapack in the world, so it plays with /function mcp_music:<song>/play even without the MCP or Claude (command blocks, triggers, other plugins). Stop with /function mcp_music:<song>/stop. Needs a local server, 1.13+.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `song` | string |  |  |
| `scene` | string |  |  |
| `instruments` | object |  | Instrument per track name or role, e.g. {"melody":"flute","bass":"bass","drums":"off"}. Melodic: harp, pling, bit, banjo, iron_xylophone, bell, chime, xylophone, flute, cow_bell, guitar, bass, didgeridoo. "off" mutes a track. |
| `transpose` | integer |  | Semitones up/down |
| `tracks` | string[] |  | Only these tracks |
| `autoRange` | boolean |  | Send notes out of range to a lower/higher instrument before folding octaves (default true) |
| `target` | string |  | Who hears it (selector or name). Default @a |
| `at` | string |  | "x y z" stage position (directional sound). Omit to play at each listener |
| `speed` | number |  |  |
| `volume` | number |  |  |
| `minVolume` | number |  | Stage mode: 1 = everyone hears it at full volume (default), 0 = fades with distance |
| `particles` | `players` \| `stage` \| `none` |  | Note particles over players (default) or over the stage |


## Comandos por versión

### mc-version

Which Minecraft version the managed server runs, the Java it needs, and which command features exist in it (with what changed in later versions). Call this before writing commands for an unfamiliar server.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `version` | string |  | Check another version instead of the server's |

### commands-search

Exact syntax of Minecraft commands for a specific version (defaults to the server's version), from Mojang's own command tree. Search by command ("give", "execute if", "gamerule") or keyword ("bossbar set"). Always check here before using a command you are not 100% sure about for that version.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `query` | string | sí | Command or words, e.g. "effect give", "execute store", "particle" |
| `version` | string |  |  |
| `limit` | integer |  |  |

### commands-list

All top-level commands that exist in a Minecraft version.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `version` | string |  |  |

### commands-diff

What changed in commands between two Minecraft versions (new/removed commands, added/removed syntaxes). Optionally only one command.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `from` | string | sí |  |
| `to` | string | sí |  |
| `command` | string |  |  |
| `limit` | integer |  |  |

### commands-history

History of one command across all versions: when it appeared, when removed, and every version where its syntax changed.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `command` | string | sí |  |

### commands-validate

Check a command against the exact syntax of a version BEFORE running it (heuristic token match). Returns the matching syntax or the closest ones.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `command` | string | sí |  |
| `version` | string |  |  |

### registry-search

Valid ids for a version: items, blocks, entities, effects, enchantments, particles, sounds, biomes, structures, features... (registry examples: item, block, entity_type, mob_effect, enchantment, particle_type, sound_event, worldgen/structure, worldgen/configured_feature, game_event). Use it to get exact names (they change between versions).

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `registry` | string | sí | e.g. item, block, entity_type, mob_effect, particle_type, sound_event, enchantment, worldgen/structure |
| `query` | string |  |  |
| `version` | string |  |  |
| `limit` | integer |  |  |

### gamerules-list

Gamerule names exactly as a version spells them (1.21.11 renamed them to snake_case). world-settings translates old names automatically.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `version` | string |  |  |


## Otras

### server-java

Show the installed JDKs and which one starts the server; with major, require at least that Java for this server (saved in <server>/.mcp-java). Use it when a plugin needs a newer Java than the version minimum (e.g. BetterModel needs 25 on 1.21.11; Paper runs fine on newer Java). Restart after changing. major 0 clears it.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `major` | integer |  |  |

### resource-pack-host

Serve a resource pack zip to players from this PC (local HTTP host that survives the MCP) and point server.properties at it. Default file: the pack BetterModel builds (BetterModel/build.zip), so custom models show up. Without sha1 the client downloads it fresh on each join, so a rebuilt pack needs no new setup. publicHost: the LAN/public IP players use (default 127.0.0.1 = only this PC). Restart the server after the first setup.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `file` | string |  | Zip relative to the server folder or absolute. Default plugins/BetterModel/build.zip |
| `port` | integer |  | Default 8765 |
| `publicHost` | string |  | Host/IP in the URL clients get. Default 127.0.0.1 |
| `require` | boolean |  | Kick players who decline the pack (require-resource-pack). Default false |
| `pinHash` | boolean |  | Also set resource-pack-sha1 (client caches it, but you must run this again after every rebuild). Default false |
| `prompt` | string |  | Message shown when asking players to accept the pack |

### plugin-library

Plugin workshop: browse a curated library of trusted Paper plugins with descriptions for the person building the server (Spanish), grouped by category (esenciales, proteccion, admin, versiones, chat, mapas, economia, mundos, diversion, comunidad, seguridad). Shows which are installed and the latest build compatible with the server version (live from Modrinth/Hangar, cached 6 h). Use it to propose plugins; install with plugin-library-install.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `category` | string |  | Only one category |
| `query` | string |  | Filter by text in name/description/tags |
| `live` | boolean |  | Check latest versions online (default true) |
| `refresh` | boolean |  | Ignore the 6 h cache |

### plugin-recommend

Suggest plugins for this server from the curated library, based on its state (installed plugins, online-mode, slots) and a profile: amigos (friends survival), publico (public server), minijuegos, creativo, shows, comunidad. Returns reasons in Spanish to present to the user; nothing is installed. Ask which ones they want, then plugin-library-install.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `profile` | `amigos` \| `publico` \| `minijuegos` \| `creativo` \| `shows` \| `comunidad` |  |  |
| `limit` | integer |  |  |

### plugin-library-install

Install plugins from the library by id (dependencies are added, conflicts and already-installed ones skipped), or the essentials pack (LuckPerms, EssentialsX, VaultUnlocked, CoreProtect, WorldEdit, WorldGuard, Chunky, plus SkinsRestorer when online-mode=false). Picks the newest stable build for the server version. Show the list to the user and get their OK first. dryRun shows the plan without installing.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `ids` | string[] |  |  |
| `essentials` | boolean |  | Install the essentials pack |
| `exclude` | string[] |  |  |
| `dryRun` | boolean |  |  |
| `restart` | boolean |  | Restart the server afterwards to load them (default false) |

### plugin-updates

Check every installed plugin jar for a newer build compatible with the server version (identified by file hash on Modrinth, so it works for any Modrinth plugin, not only the library). apply=true downloads the updates and keeps the old jars in plugins/.mcp-old/<date>/ as backup; restart to load them. Pre-releases are skipped unless allowPrerelease.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `apply` | boolean |  |  |
| `only` | string[] |  | Only these jar files or plugin names |
| `allowPrerelease` | boolean |  |  |
| `allowDowngrade` | boolean |  | Also replace jars built for a newer Minecraft with the newest build made for this version |
| `restart` | boolean |  |  |

### map-import

Build a real place from OpenStreetMap: every building with its real height (and setbacks/spires when mapped as parts), parks, plazas and water, on asphalt ground. Give a place name ("Times Square, New York") or a center lat/lon, plus a radius in meters. scale = blocks per meter (0.5 keeps 400 m towers under the build limit). rotate = street grid angle in degrees clockwise from north, to line streets up with the blocks (Manhattan 29). Builds tile by tile with forceload; big areas take a few minutes. Returns the tallest landmarks with their roof coordinates. Use a far empty spot of a flat world, and server-backup first.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `place` | string |  | Place name to geocode, e.g. "Empire State Building, New York" |
| `lat` | number |  |  |
| `lon` | number |  |  |
| `radius` | number |  | Meters around the center (default 400) |
| `bbox` | object |  | Exact area instead of center+radius |
| `at` | string | sí | "x y z": where the center of the area goes; y = first block above the ground (flat world: -60) |
| `scale` | number |  | Blocks per meter (default 1) |
| `rotate` | number |  | Street grid angle clockwise from north (Manhattan: 29) |
| `name` | string |  | Name to remember it by (server-notes map:<name>) |
| `roofLights` | boolean |  | Sea lanterns on the roofs of tall buildings, nice at night (default true) |
| `dryRun` | boolean |  | Only download and plan: counts, bounds and landmarks |

### world-install

Install a ready-made Minecraft world/map from a .zip (an https URL the user gave you, or a file already on disk): finds the folder with level.dat and extracts it into the server folder under a new name. activate=true points level-name at it (restart to load). Never overwrites an existing folder. Only download maps the user asked for, from sites they trust.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `url` | string |  | https:// link to the .zip |
| `file` | string |  | Path to a .zip on disk |
| `name` | string | sí | Folder name for the world |
| `activate` | boolean |  | Set level-name to this world (default false). Restart afterwards |

### schematic-place

Paste a schematic file into the world without WorldEdit: Litematica (.litematic), Sponge/WorldEdit (.schem) or vanilla structure (.nbt). Reads the file, rotates it (stairs, doors and signs too) and builds it bottom-up; torches, doors, panes and plants go after the solid blocks. On a local 1.19.4+ server it runs as temporary datapack functions (hundreds of thousands of blocks in seconds); otherwise over RCON. Block-entity contents (sign text, chest items) and entities are not copied. Use dryRun first to see size and block count.

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `file` | string | sí | Path to the schematic (absolute, or inside <server>/schematics) |
| `at` | string |  | "x y z" of the lowest north-west corner. Required unless dryRun |
| `rotation` | `0` \| `90` \| `180` \| `270` |  | Clockwise rotation (default 0) |
| `replaceAir` | boolean |  | Also clear the air inside the box (default false) |
| `dryRun` | boolean |  |  |

