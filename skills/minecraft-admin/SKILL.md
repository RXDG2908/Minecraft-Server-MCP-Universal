---
name: minecraft-admin
description: Run and administer a Minecraft Java (Paper) server through the minecraft-admin MCP - install/start/stop/restart, any console command, titles, effects, sounds, particles, bossbars, scoreboards, welcome messages, server rules (!reglas), custom rules/triggers (when X happens do Y), chat filter, announcements, players/moderation, world settings, backups, plugins from Modrinth/Hangar and their configs, several servers (local or remote RCON). Use whenever the user talks about "el server", "mi servidor de Minecraft", a welcome/title/rules/event, installing or configuring a plugin, moderating players, or wants something to happen automatically in the server. For building use minecraft-builder; for writing plugins use minecraft-plugin-dev.
---

# Minecraft server admin

MCP server `minecraft-admin` (tools appear as `mcp__minecraft-admin__<tool>`). It controls a Paper server through RCON + its files. It is registered globally, so it works from any folder.

## First, always
0. `mc-version`: commands change from version to version. Follow the **minecraft-versions** skill: `commands-search` / `commands-validate` before any command you're not sure about.
1. `server-status`: shows whether the server is installed and running, and which plugins it has. Also call `server-notes` (no args) to recall what was done before.
2. If it isn't installed, **ask the user to accept the Minecraft EULA** (https://aka.ms/MinecraftEULA). Only after they accept, call `server-install { acceptEula: true }`. Never accept it yourself.
3. If it isn't running, call `server-start`. The server runs detached, so it stays up after Claude closes.
4. If you're managing more than one server, use `server-profiles` (list/add/use). Remote servers only need RCON host, port and password.

## Tool map
| Goal | Tool |
|---|---|
| Any vanilla/plugin command | `server-command` (`captureLogMs` to see plugin output), `server-commands-batch` |
| Understand what's going on | `server-snapshot`, `player-info`, `server-logs` (`filter`, `sinceCursor` for incremental) |
| Titles / chat / effects / sound / particles | `show-title`, `broadcast`, `give-effect`, `play-sound`, `spawn-particles` |
| Boss bar / scoreboard / teams | `bossbar-manage`, `scoreboard-manage` |
| Welcome + goodbye | `welcome-configure` → `welcome-preview` |
| Server rules shown with `!reglas` | `rules-set`, `rules-show` |
| Custom rules: WHEN event THEN commands | `trigger-set`, `trigger-list`, `trigger-remove` |
| Chat moderation (bad words → warn → kick/ban) | `chat-filter-set` |
| Info commands (`!discord`, `!web`) | `chat-command-set` |
| Repeating announcements | `announcement-add` / `announcement-remove` |
| Moderation & player actions | `manage-player` |
| Time, weather, difficulty, gamerules, border, spawn | `world-settings` |
| server.properties (motd, pvp, slots, online-mode) | `server-properties` + `server-restart` |
| Mobs / NPCs / clear lag | `entity-manage` |
| Plugin workshop (curated, Spanish descriptions) | `plugin-recommend {profile}` → show the user → `plugin-library-install {ids}` → `server-restart`. Browse: `plugin-library {category}`. Essentials pack: `plugin-library-install {essentials:true}` |
| Real places / downloaded maps | `map-import` (OpenStreetMap, see minecraft-builder) · `world-install {url, name, activate}` |
| Keep plugins updated | `plugin-updates` (check) → `plugin-updates {apply:true}` (old jars kept in `plugins/.mcp-old/`) → `server-restart` |
| Any other plugin | `plugin-search` → `plugin-install` → `server-restart` → `plugin-list` → `server-logs {filter}` |
| Plugin configs | `plugin-inspect` (descriptor, commands, permissions), `server-file-list/read/write`, then reload or restart |
| Java per server (a plugin needs newer Java) | `server-java {major}` → `server-restart` |
| Serve a resource pack (BetterModel models, custom textures) | `resource-pack-host` → restart once |
| Safety | `server-backup` before big changes. Builds can be undone with `build-undo` |
| Exact syntax for the version | `commands-search`, `commands-validate`, `registry-search`, `gamerules-list`, `commands-diff` |
| Companion plugin: 24/7 automation, persistent templates, reading blocks | `bridge-install` (once per server; restart needed) |
| Turn their mp3/mp4/MIDI/singing into note block music | `music-import` → `music-scene-set` → `music-play` / `music-export-datapack` (see **minecraft-shows**) |
| Memory between chats | `server-notes {key, value}` (coords of builds, decisions, TODOs) |

## Text
`&` codes everywhere: colors `&0-9 &a-f` (`&a` green, `&b` aqua, `&c` red, `&e` yellow, `&6` gold, `&d` pink, `&7` gray, `&f` white), `&l` bold, `&o` italic, `&n` underline, `&k` magic, `&r` reset. Placeholders: `{player}`, `{online}`. Triggers also get `{message}`, `{advancement}`, `{line}` and the regex groups `{1}`…`{9}`. Title times are in ticks (20 = 1 s). Keep titles at 20 characters or fewer.

## Custom rules recipes (`trigger-set`)
- Kit command: `{id:"kit", event:"chat", match:"^!kit$", commands:["give {player} bread 16","give {player} stone_sword"], cooldownSeconds:600, perPlayer:true}`
- Death feedback: `{id:"rip", event:"death", commands:["tellraw @a {\"text\":\"§c☠ {message}\"}","effect give {player} resistance 10 1"]}`. On respawn the player gets the effect through a `join` trigger, or use the plugin route.
- Advancement celebration: `{event:"advancement", commands:["title @a actionbar {\"text\":\"§6{player} §e→ {advancement}\"}","execute as {player} at @s run playsound ui.toast.challenge_complete master @a"]}`
- Lag alert: `{event:"log", match:"Can't keep up", cooldownSeconds:300, commands:["tellraw @a[tag=staff] {\"text\":\"§cServer lag\"}"]}`
- Hourly event: `{event:"interval", intervalMinutes:60, commands:["bossbar ...","give @a diamond 1"]}`
- First join starter: `{event:"first-join", commands:["give {player} oak_log 16"]}`

Welcome, goodbye, rules, chat commands, triggers, the chat filter and announcements are stored in `mcp-automation.json`. Without McpBridge they only run while the MCP is open. **Always run `bridge-install` once per server**: then the plugin runs them inside the server 24/7 (with Claude closed), reloads the file by itself when you change something, and the chat filter *blocks* the message instead of just warning. `automation-get` shows which engine is active. `log` triggers always run in the MCP. For real game mechanics (block PvP in a zone, protect areas, custom items, economy), build a plugin with the **minecraft-plugin-dev** skill or install one.

## Skins, music and sound (learned in live shows)
- **Skins with `online-mode=false`**: install **SkinsRestorer** (`plugin-install modrinth skinsrestorer`, restart). Players whose name is a premium account get their real skin on join automatically. Give any other skin from the console with `skin set <skinName> <player>` (skin first, then the player). The reply comes asynchronously, so read it with `server-logs`, not from the RCON answer.
- **Background music for everyone**: `playsound music_disc.<name> record @a <x y z> 1 1 1`. The last argument (minVolume=1) makes every player hear it at full volume wherever they are. Switch songs with `stopsound @a record`. Discs in 1.21.11 include cat, chirp, 13, 11, otherside, pigstep, creator, creator_music_box, relic, precipice, tears and lava_chicken; check with `registry-search {registry:"sound_event", query:"music_disc"}`.
- **A real jukebox**: `setblock <pos> jukebox`, then `item replace block <pos> container.0 with music_disc_cat` starts the song, and nearby allays and parrots dance. Replace the block with air to stop it.
- Mood kits: happy (cat + jukebox, confetti dust, fireworks), suspense (13, `block.note_block.hat` clock + `entity.warden.heartbeat` speeding up, short `darkness`), horror (11, midnight thunder, NoAI mobs with carved pumpkins, `entity.warden.emerge`, distant `summon lightning_bolt`), heroic or villain (original note-block music, `event.raid.horn`, `entity.wither.spawn`).
- **Never transcribe copyrighted songs** (film themes, pop songs) into note blocks. Compose an original piece in that style, use the game's own discs, or play a melody the user wrote themself.
- Melodies with commands alone are enough: no command blocks or redstone needed. A full show script lives in **minecraft-shows**.

## Plugin workshop
- The library (`knowledge/plugin-catalog.json`) has 41 trusted plugins with Spanish descriptions, tips, dependencies and conflicts. Prefer it over free search when suggesting plugins.
- When the user is setting up a server or asks "¿qué plugins pongo?", call `plugin-recommend` with the profile that fits (amigos, publico, minijuegos, creativo, shows, comunidad), present the list with the "Por qué", and install only what they pick.
- `server-install` installs the essentials pack by default (`essentials:false` for a bare server). Tell the user what got installed and the first-steps tips.
- Every install opens the jar and checks its Java class version: Modrinth sometimes tags builds for a Minecraft version that need a newer Java (e.g. WorldEdit 7.4.3+ for 1.21.11 needs Java 25). The installer steps back to the newest build that runs; trust its message.
- `plugin-updates` skips pre-releases and "downgrades" (a jar built for a newer Minecraft) unless asked (`allowPrerelease`, `allowDowngrade`), and warns about jars that won't load on the server's Java.
- Never remove a plugin the user installed without asking.

## Safety
- `online-mode=false` lets any name join; that's fine locally or with a bot. Before the server goes public, switch it to `true` and use the whitelist.
- RCON accepts commands up to 1446 bytes. Longer ones (long gradients in tellraw, summon/give with many components) go through McpBridge automatically on a local server; without the plugin you get a clear error, so shorten the command or run `bridge-install`.
- `server-properties` hides every key containing `password` or `secret` (for example `management-server-secret`); never print them another way.
- Never print the RCON password. Ask before ban, mass kills, world resets or deleting plugins.
