# Minecraft Server MCP - Universal

An MCP server that gives Claude (or any MCP client) **full control of a self-hosted Minecraft Java server**: install and run Paper, run any console command over RCON, titles/effects/sounds/particles, welcome messages, server rules, triggers ("when X happens do Y"), chat filter, plugins from Modrinth/Hangar, building structures, writing and compiling your own plugins — and the **exact command syntax of every Minecraft version from 1.8 to 26.x**, so the right command is always used.

- 73 tools: server admin, automation, building, plugin development, multi-version command knowledge, plus the optional Mineflayer bot.
- Version aware: generates commands for the server's version (gamerule renames, `effect` vs `effect give`, item components, `place` vs `placefeature`…) and picks the right Java (8/16/17/21/25).
- Knowledge base generated from Mojang's official server jars for 52 releases (1.13 → 26.4).
- Automation runs 24/7 inside the server through the McpBridge companion plugin (welcome, rules, triggers, chat filter that blocks messages, announcements), even with Claude closed.
- Claude Code skills included in `skills/` (admin, builder, plugin-dev, versions).

> Based on [yuniko-software/minecraft-mcp-server](https://github.com/yuniko-software/minecraft-mcp-server) (Apache 2.0), extended with the server-admin, building, plugin-dev and version-knowledge layers. The original Mineflayer bot tools are still available with `--bot`.

## Prerequisites

- Git
- Node.js (>= 20.10.0)
- A running Minecraft game (the setup below was tested with Minecraft 1.21.8 Java Edition included in Microsoft Game Pass)
- An MCP-compatible client. Claude Desktop will be used as an example, but other MCP clients are also supported

## Getting started

This bot is designed to be used with Claude Desktop through the Model Context Protocol (MCP).

### Run Minecraft

Create a singleplayer world and open it to LAN (`ESC -> Open to LAN`). Bot will try to connect using port `25565` and hostname `localhost`. These parameters could be configured in `claude_desktop_config.json` on a next step. 

### MCP Configuration

Make sure that [Claude Desktop](https://claude.ai/download) is installed. Open `File -> Settings -> Developer -> Edit Config`. It should open installation directory. Find file with a name `claude_desktop_config.json` and insert the following code:

```json
{
  "mcpServers": {
    "minecraft": {
      "command": "npx",
      "args": [
        "-y",
        "github:yuniko-software/minecraft-mcp-server",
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

Double-check that right `--port` and `--host` parameters were used. Make sure to completely reboot the Claude Desktop application (should be closed in OS tray). 

## Running

Make sure Minecraft game is running and the world is opened to LAN. Then start Claude Desktop application and the bot should join the game. 

**It could take some time for Claude Desktop to boot the MCP server**. The marker that the server has booted successfully:

<img width="885" height="670" alt="image" src="https://github.com/user-attachments/assets/ccbb42f8-6544-462c-8ac1-8af13ddfcddd" />

You can give bot any commands through any active Claude Desktop chat. You can also upload images of buildings and ask bot to build them 😁

Don't forget to mention that bot should do something in Minecraft in your prompt. Because saying this is a trigger to run MCP server. It will ask for your permissions.

Using Claude Sonnet could give you some interesting results. The bot-agent would be really smart 🫡

Example usage: [shared Claude chat](https://claude.ai/share/535d5f69-f102-4cdb-9801-f74ea5709c0b)

## Self-hosted server admin — full control (global MCP)

Besides the bot, this MCP can **host and fully administer Paper servers** (local folder or remote RCON). Install it globally for Claude Code (every project) + Claude Desktop + skills:

```
npm install
npm run install-global            # admin-only; add -- --with-bot to also connect the bot
```

Requires Java 21+ JDK (`winget install Microsoft.OpenJDK.21`).

| Area | Tools |
|---|---|
| Lifecycle | `server-install` (official Paper, SHA-256 verified, RCON auto-setup), `server-start/stop/restart`, `server-status`, `server-backup`, `server-profiles` (several servers, local or remote) |
| Commands & insight | `server-command` (+ log capture), `server-commands-batch`, `server-logs` (filter, incremental cursor), `server-snapshot`, `player-info`, `server-notes` (persistent memory) |
| Presentation | `show-title`, `broadcast`, `give-effect`, `play-sound`, `spawn-particles`, `bossbar-manage`, `scoreboard-manage` |
| Automation & rules | `welcome-configure/preview`, `rules-set/show` (`!reglas`), `trigger-set/list/remove` (WHEN join/first-join/leave/chat/death/advancement/log/interval THEN commands, regex, cooldowns), `chat-filter-set`, `chat-command-set`, `announcement-add/remove` |
| Players & world | `manage-player`, `world-settings`, `entity-manage`, `server-properties`, `server-file-list/read/write` |
| Building | `build-shape` (14 shapes), `build-prefab` (house, tower, spawn-hub, arena, pvp-arena, bridge, maze, stage, portal-frame), `build-blueprint`, `build-text`, `build-fill`, `build-clone`, `build-commands`, `build-undo/history`, `place-structure` (vanilla structures/features/templates), `structure-save` |
| Plugins | `plugin-search` (Modrinth + Hangar), `plugin-install/list/remove`, `plugin-inspect` |
| Commands per version | `mc-version`, `commands-search`, `commands-list`, `commands-diff`, `commands-history`, `commands-validate`, `registry-search`, `gamerules-list`, `server-versions` |
| Companion plugin | `bridge-install` (McpBridge: runs welcome/rules/triggers/chat filter/announcements **24/7 inside the server** without Claude, persistent `structure-save`), `build-capture` (existing build → blueprint), `blueprint-list` |
| Plugin development | `plugin-dev-create/write/read/list/build/addon` — write Java plugins, compile with the JDK against the server's Paper jars, install and reload |

Skills in `skills/` (installed to `~/.claude/skills`): `minecraft-admin`, `minecraft-builder`, `minecraft-plugin-dev`, `minecraft-versions`, `minecraft-shows`.

Options: `--server-dir`, `--java`, `--memory 2G`, `--rcon-host`, `--rcon-port`, `--rcon-password` (or env `MC_RCON_PASSWORD`), `--no-bot`, `--no-admin`. Profiles live in `~/.minecraft-mcp/profiles.json`.

### Example: a live show run by AI (`examples/supershow`)

A 14-act show for 3+ players, built and run entirely through this MCP. It greets each player by name and keeps live counters (holograms over heads, sidebar, actionbar, bossbar, leaderboard). Effects and pets follow each player. Minigames are scored automatically: jumps, item rain, zombie hunt, a floor piano with "Simon says", and chat trivia. There is a music scene by mood (happy, suspense, horror, heroic, and a boss fight), plus a podium and fireworks. Includes the **SuperShow** engine plugin source, the stage builders, the show script and rehearsals with bots. See [`examples/supershow/README.md`](examples/supershow/README.md). Players in offline mode get their own skins through SkinsRestorer.

Music in the example uses only the game's own discs and original compositions. No copyrighted soundtracks are transcribed.

### Multi-version command knowledge

`knowledge/` holds the exact Brigadier command tree, gamerules and registries (items, blocks, effects, particles, sounds, structures…) for **every release from 1.13 to 26.4** (52 versions), generated from Mojang's official server jars (`--reports`), plus a curated reference for 1.8–1.12 (`knowledge/legacy.json`). Admin tools adapt their syntax to the server's version (e.g. `effect give` vs `effect`, `keep_inventory` vs `keepInventory`, `place` vs `placefeature`), and pick the right Java (8/16/17/21/25) automatically.

Updating the knowledge base after a new Minecraft release:

```bash
npm run build && npm run sync-commands -- --from 26.4
```

## Available Commands

Once connected to a Minecraft server, Claude can use these commands:

### Movement
- `get-position` - Get the current position of the bot
- `move-to-position` - Move to specific coordinates
- `look-at` - Make the bot look at specific coordinates
- `jump` - Make the bot jump
- `move-in-direction` - Move in a specific direction for a duration

### Flight
- `fly-to` - Make the bot fly directly to specific coordinates

### Inventory
- `list-inventory` - List all items in the bot's inventory
- `find-item` - Find a specific item in inventory
- `equip-item` - Equip a specific item

### Block Interaction
- `place-block` - Place a block at specified coordinates
- `dig-block` - Dig a block at specified coordinates
- `get-block-info` - Get information about a block
- `find-blocks` - Find one or more nearby blocks of a specific type

### Furnace
- `smelt-item` - Smelt items using a furnace-like block

### Entity Interaction
- `find-entity` - Find the nearest entity of a specific type

### Communication
- `send-chat` - Send a chat message in-game
- `read-chat` - Get recent chat messages from players

### Game State
- `detect-gamemode` - Detect the gamemode on game

## Contributing

Feel free to submit pull requests or open issues for improvements. All refactoring commits, functional and test contributions, issues and discussion are greatly appreciated!

To get started with contributing, please see [CONTRIBUTING.md](CONTRIBUTING.md).

---

⭐ If you find this project useful, please consider giving it a star on GitHub! ⭐

Your support helps make this project more visible to other people who might benefit from it.
