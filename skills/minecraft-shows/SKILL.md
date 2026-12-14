---
name: minecraft-shows
description: Run big live in-game shows and events on a Minecraft server with the minecraft-admin MCP - multi-player shows with intros by player name, live scoreboards/holograms/bossbars, particle effects that follow players, minigames (jumps, item rain, mob hunt, boss fight), chat trivia, floor piano and "Simon says", music scenes by mood (happy, suspense, horror, heroic, villain), podium and fireworks. Use when the user asks for "un show", "un evento", "un espectáculo", a party for their friends, a music scene or a minigame night in their server.
---

# Live shows in Minecraft

These shows are built with the **minecraft-admin** MCP plus a small engine plugin. A full working example is in `examples/supershow/` (the SuperShow plugin, the stage builder and a 14-act show script). Use the **minecraft-admin**, **minecraft-builder** and **minecraft-plugin-dev** skills for the pieces.

## Architecture that works
1. **The engine plugin** (SuperShow, `/ss ...`) does what must react within a tick: player colors and teams, head holograms with points, effects that follow players, pets, minigame scoring, trivia, floor piano, podium. Build it with `plugin-dev-build`.
2. **The show script** (Node) is the director. It runs the acts in order: it speaks (`ss say`), shows titles, spawns mobs and plays music. It must use **one persistent RCON connection** (`dist/admin/rcon.js` `RconClient`). Starting an MCP process for every command takes about 1 s each, which makes the show stutter.
3. **A chat reactor** inside the script tails `logs/latest.log` (the plugin logs `SUPERSHOW CHAT <name>: <text>`) and reacts live: "gg" gives totem particles, "jaja" gives notes, and saying "claude" gets a reply.

## Workflow
1. Back up the world (`server-backup`). Use a separate flat world for the show: change `level-name` and set `level-type=minecraft:flat`; the old world is not deleted.
2. Build the stage with `examples/supershow/venue.mjs` (plaza, player pads, podium, arena, giant title) and `musicbox-build.mjs`. Then run `forceload add` on the stage.
3. Build and install the plugin, restart the server, and run `ss-setup.mjs`, which places positions, the leaderboard, the stage display and the piano. **Run it again after every restart.**
4. **Rehearse with 3 bots** (`ss-e2e.mjs`, `ss-dress.mjs`): every act, and no `CMD-ERROR` lines. Then clean up with `ss-reset.mjs`.
5. Wait for the user's go ("ya entramos"). Check `list` and `ss status`, then run `node show3.mjs 1` in the background and report progress from the log (`SUPERSHOW RESULT`, `QUIZ WIN`, `SIMON WIN`).
6. If you stop early, note which act was running. `node show3.mjs <act>` resumes from there.

## Music
- Note block pitch for note n (0..24, from F#3 to F#5) is `2^((n-12)/12)`. Play it to every player at full volume with `playsound block.note_block.<instrument> record @a 0 -60 0 1 <pitch> 1`.
- Play on an 8th-note grid with an absolute schedule (`t0 + i*step`) so the timing does not drift. Layer the lead (pling, bit or bell), a bass line, and drums (basedrum, snare, hat).
- Background music comes from the game's discs (see minecraft-admin). For a mood ("like a superhero film"), **compose an original** piece. Never transcribe a copyrighted theme. If the user gives their own melody, use it and credit it by the name they chose.

## Music from the players' own tracks (music-* tools)
Players can bring their own songs: a cover, themselves singing, a music video, a MIDI, or notes they wrote. The MCP turns them into piano notes and then note blocks.
1. They drop the file in `<server>/music/input` (mp3, mp4, wav, ogg, m4a, webm, mid, plus an optional `.lrc`/`.srt` for lyrics).
2. `music-import {file, name}`. Defaults: `mode:"melody+bass"`, `focus:"voice"`.
   - For a whistle or a solo instrument: `focus:"instrument"`.
   - For a full song or music video: `separate:true` isolates the voice with demucs, if installed.
   - For chords or piano: `mode:"poly"` uses basic-pitch, if installed, or import a `.mid`.
   - To add the beat: `drums:true`.
   - Hand-written notes: `notes:"C4 E4 G4/2 R C4+E4+G4"` with `bpm`.
   It writes the song JSON, a `.mid` and a `.notes.txt`. Show the notes with `music-notes`.
3. `music-scene-set` stores how to stage it:
   - `instruments` per track (`melody:"flute"`, `drums:"off"`), `transpose`, `speed`
   - `at` to play from a stage, `particles`, `bossbar`, `title`
   - `lyricsFile` (lyrics in the actionbar), `cues` (commands at exact milliseconds), `startCommands` and `endCommands`, `loop`
4. `music-play {scene}` plays it live and returns an id; stop it with `music-stop`. For playback without Claude: `music-export-datapack`, then `/function mcp_music:<song>/play`.
- Note blocks cover F#1–F#7 with different instruments (bass, guitar, harp/pling, flute, bell). `arrange` moves each note to the instrument where it sits best and folds octaves otherwise.
- Transcription from audio follows one voice well. Full mixes are rough: prefer the vocal stem, a clean recording or a MIDI. A sharp or shaky voice improves with a higher `minNoteMs` (120–200).
- Only use tracks the user has the right to use: their own covers and recordings, or music they're allowed to play. Don't transcribe copyrighted songs on your own initiative.

## Shows in real places
`examples/torre-heroica` is a complete mini show: `map-import` builds Midtown New York, an arena goes on the Empire State's 320 m roof, and a **music scene whose cues are the whole script** (weather, lightning, netherite mob waves, a boss with a health bar, victory fireworks) keeps everything in sync with the song. Pattern: compose (or import) the song with clear sections → place the cues on those seconds → rehearse with `show.mjs --bots 2` (no `CMD-ERROR`) → play with `music-play {scene}`. A note table the user pastes ("0:01.04 | G1 G2 A#2") imports with `music-import {file:"x.txt"}`, but only if they have the right to use that music.

## Custom-skinned enemies, clean sky
- Mobs with a player skin: LibsDisguises (+ PacketEvents). Summon with a fixed `UUID:[I;...]`, then `disguiseplayer <uuid> player Name setSkin skin1 setNameVisible false` (selectors don't work from console). Load the PNG with `grabskin <file>` → `skin1`; show the user `scripts/skin-render.mjs` output first, and check with a bot that the disguise carries that texture.
- Only show mobs: `gamerule spawn_monsters false` AND `spawn_mobs false` (animals are separate in 1.21.11) + `spawn_wandering_traders`, phantoms, patrols, spawners; kill the wild ones (hostiles and animals, `tag=!<show tag>`) at show start. Downloaded maps may be in Peaceful: `difficulty hard`.
- No clouds: datapack overriding the overworld dimension type with `minecraft:visual/cloud_color` `#00ffffff` (1.21.11+), then restart.

## Portals and big particle effects
- Never stream hundreds of `particle` commands over RCON. `examples/fx/portal.mjs` writes a datapack (`mcp_fx`) with one function per frame (60 frames, 10 fps, `~` coordinates): `portalCues(pos, {name, at})` gives the cues, `boomCue` the burst. `orient:'floor'` = rift on the ground (a boss rises out of it), `'wall'` = upright ring in the sky. Fully open at frame `OPEN_AT` (1.5 s): time the boss there.
- Try effects first in a flat test world (`examples/fx/test-portal.mjs --at "x y z" [--orient wall] [--model titan]`), then put them in the show.

## Bosses with custom bodies (BetterModel)
- Giant / non-player proportions (a titan, an ogre): BetterModel + `examples/bettermodel`. Needs Java 25 on 1.21.11 (`server-java {major:25}`), the Paper jar, `resource-pack-host` so clients get the pack, and the `ModelCommands` addon so the console can do `mcpmodel attach <model> <uuid> [scale]` / `mcpmodel anim <uuid> <anim> once`.
- `scripts/bbmodel-humanoid.mjs spec.json out.bbmodel preview.png` builds a humanoid with any proportions, a painted texture and idle/walk/attack/roar/snap/spawn/death. Show the preview PNG to the user before the show.
- Characters from films or comics stay on the user's server (models, skins); only generic examples go into the repo.

## Making it personal
- Read player names from `ss status` and use them everywhere: the greeting, titles, "Fan de <name>" mobs, giant block letters (`build-text`, A-Z and 0-9 only), and each player's own armor color.
- Live counters: sidebar points, actionbar (points, rank, players online, time left), a bossbar with the countdown and the leader, a leaderboard hologram, and a spinning stage display with the show's elapsed time.
