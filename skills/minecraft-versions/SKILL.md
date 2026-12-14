---
name: minecraft-versions
description: Use the right Minecraft command syntax for each version (1.8 to 26.x) with the minecraft-admin MCP knowledge base, built from Mojang's own command trees for every release since 1.13 plus a curated reference for 1.8-1.12. Use whenever you write, fix or explain a Minecraft command, gamerule, item/NBT/component, selector, text component, datapack function or command block, when the user mentions a version ("en 1.16", "1.20.4", "1.8 pvp server"), when a command fails with "Unknown or incomplete command"/"Incorrect argument", or when installing/switching server versions.
---

# Commands by version

Command syntax changes a lot between Minecraft versions. **Don't write commands from memory**: check them against the version actually in use.

## Always
1. Call `mc-version` to get the server's version, the Java it needs, and which command features exist in it. Pass `version` to ask about any other version.
2. If you're not 100% sure of a command's syntax, call `commands-search {query}`. It returns the exact syntax from Mojang's command tree for that version.
3. Before running a long or risky command, call `commands-validate {command}`.
4. Exact ids (items, blocks, effects, particles, sounds, entities, structures, enchantments): `registry-search {registry, query}`.
5. Gamerules: `gamerules-list`. `world-settings` translates old names to new ones on its own.

## Knowledge tools
| Tool | Use |
|---|---|
| `mc-version` | version, required Java, available features |
| `commands-search` | exact syntax (1.13+ from Mojang data; 1.8–1.12 from the curated reference) |
| `commands-list` | every command in a version |
| `commands-diff {from,to,command?}` | what changed between two versions |
| `commands-history {command}` | when a command appeared, was removed, or changed |
| `commands-validate` | checks a command against the version's syntax |
| `registry-search` | valid ids per version (Mojang reports; minecraft-data for old versions) |
| `gamerules-list` | gamerule names for the version |
| `server-versions` | Paper versions available to install, with the Java each needs |

How to read the syntax: `<name:type>`. `entities` / `players` are selectors (`@a`, `@p`, `@e[type=zombie,distance=..10]`). `vec3` is `x y z`, and `~` (relative) and `^` (local) work. `→` means it continues as another command (`execute ... run → any command`).

## Big changes (keep in mind)
| Version | Change |
|---|---|
| ≤1.12 | `effect <p> <effect> <s>`, `execute <e> ~ ~ ~ <cmd>`, numeric data values (`wool 14`), `xp 5L`, `scoreboard teams`, `testfor`, no bossbar/data/team |
| 1.13 | "The Flattening": ids such as `red_wool`, block states `[facing=north]`, `execute as/at/if/store/run`, `effect give/clear`, `data`, `team`, `bossbar` |
| 1.14 | `forceload`, `schedule`, `loot` |
| 1.17 | `item replace` replaces `replaceitem` |
| 1.19 | `place feature/structure/template`, `locate structure|biome|poi` (1.18.2 has `placefeature`) |
| 1.19.4 | `damage`, `ride`, `fillbiome` |
| 1.20.3 | `tick` |
| **1.20.5** | **items use components**: `give @p diamond_sword[enchantments={sharpness:5},custom_name='"Excalibur"']`. The `{Enchantments:[...]}` NBT form no longer works. `transfer` |
| 1.21.2 | `rotate` |
| **1.21.5** | text components in SNBT: `click_event`/`hover_event` (snake_case), `{text:"hi",color:"gold"}` |
| 1.21.6 | `dialog`, `waypoint`, `version` |
| **1.21.11** | **gamerules renamed**: `keepInventory`→`keep_inventory`, `doDaylightCycle`→`advance_time`, `doMobSpawning`→`spawn_mobs`, `disableRaids`→`raids` (**inverted**), `spawnRadius`→`respawn_radius`, `doFireTick`→`fire_spread_radius_around_player` (**now a number**: 0 = fire does not spread; `world-settings` maps `false`→0, `true`→128)… |
| 26.x | new numbering (26.1…26.4), needs **Java 25** |

The command tree shows **syntax**. The *format* inside an argument (item components vs NBT, text JSON vs SNBT) appears in `mc-version`/features and in the table above. Check both.

## Multi-version servers
- `server-install {version}` downloads Paper for any version (`server-versions` lists them). The right Java is picked automatically: 8/16/17/21/25. If it's missing: `winget install Microsoft.OpenJDK.<n>`.
- Several servers on different versions: `server-profiles add/use`. Remote vanilla servers: pass `version` in the profile.
- Building tools need 1.13+ (block states). Undo needs 1.14+ (forceload). `place-structure` needs 1.19+.
- Plugins: `plugin-dev-build` compiles with `--release` and `api-version` to match the server version. `plugin-install` searches for the right version on Modrinth/Hangar.

## Updating the knowledge base
When a new Minecraft version comes out: `node scripts/sync-commands.mjs --from <version>` in the minecraft-mcp-server repo. It downloads the official jar, runs `--reports` and regenerates `knowledge/` (commands, trees, gamerules, registries, index).
