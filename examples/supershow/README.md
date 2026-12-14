# SuperShow: a live show for your friends, run by AI

A complete example of what this MCP can do: a 14-act show for 3 or more players on a flat world. Claude runs it in real time over RCON, and a small engine plugin handles anything that has to react within a tick.

## What it includes
- **Detects players by name:** each one gets a color, a personal welcome and a "1/3 → 3/3" counter.
- **Live counters:**
  - points and rank over each player's head
  - sidebar
  - actionbar (points, rank, players online, time left)
  - bossbar with countdown and leader
  - leaderboard hologram
  - spinning stage display that shows the show's elapsed time
- **Effects that follow players:** trail, halo, helix, aura, wings, fire, music and love. Also orbiting pets.
- **Minigames with automatic scoring:**
  - jumps
  - diamond and emerald rain
  - zombie hunt with bosses
  - free floor piano
  - "Simon says" on the piano
  - chat trivia (ignores accents and capitals)
- **Scenes:**
  - mob parade (armor in each player's color, giant golem, riders)
  - giant block letters with the players' names
  - music box with a spinning ballerina
  - **music scene by mood:**
    1. happy: real jukebox, dancing allays and parrots
    2. suspense
    3. horror
    4. heroic: original fanfare
    5. day of judgment: original march, plus a boss that the players defeat
  - podium with a crown
  - elytras for everyone
- **Live chat reactor:** "gg", "jaja" and "claude" trigger effects and replies.
- **Music:** only the game's own discs and **original** compositions. The final battle uses a melody written by a fan, the «Tema heroico». No copyrighted soundtracks are transcribed.

## Files
| File | What it does |
|---|---|
| `plugin/` | Source of the SuperShow plugin (Paper 1.21.x, `/ss ...` command) |
| `venue.mjs` | Builds the stage: plaza, player pads, podium, arena, title, trees |
| `musicbox-build.mjs` | Builds the giant music box and the floor piano |
| `ss-setup.mjs` | Places positions, leaderboard, stage display and piano. **Run it after every restart** |
| `show3.mjs` | The show. `node show3.mjs 1` runs everything; `node show3.mjs 13` resumes from act 13; `node show3.mjs 14 only` runs just one act |
| `musicscene.mjs` | The music scene by mood (it can also run on its own) |
| `ss-reset.mjs` | Cleans the stage after a rehearsal |
| `ss-cmd.mjs` | Sends commands quickly: `node ss-cmd.mjs "ss status"` |
| `ss-dress.mjs`, `ss-musicscene-e2e.mjs`, `ss-simon-e2e.mjs` | Rehearsals with 3 mineflayer bots |
| `ss-lib.mjs` | One persistent RCON connection (the MCP's own client), plus helpers |

## Run it
Run every command from the repo root after `npm run build`, with the server already installed through the MCP (`server/`).

1. Create a flat world: `server-properties {set:{"level-name":"show","level-type":"minecraft:flat"}}`, then `server-restart`.
2. Install the plugin. Copy `plugin/src` to `server/plugin-dev/SuperShow/src` and run the `plugin-dev-build {project:"SuperShow", restart:true}` tool.
3. Build the stage and set it up:
   ```
   node examples/supershow/venue.mjs
   node examples/supershow/musicbox-build.mjs
   node examples/supershow/ss-setup.mjs
   ```
4. Rehearse with bots (optional): `node examples/supershow/ss-dress.mjs`. Then clean up with `node examples/supershow/ss-reset.mjs`.
5. When everyone is in: `node examples/supershow/show3.mjs 1`.

Environment variables: `MCP_ROOT` (repo path), `MC_SERVER_DIR` (server folder), `RCON_HOST`. The RCON password is read from `server.properties` and never printed.

Coordinates assume the default flat world (ground at y = -61) with the plaza at 0,0.
