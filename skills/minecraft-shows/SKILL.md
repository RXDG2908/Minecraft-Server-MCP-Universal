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

## Making it personal
- Read player names from `ss status` and use them everywhere: the greeting, titles, "Fan de <name>" mobs, giant block letters (`build-text`, A-Z and 0-9 only), and each player's own armor color.
- Live counters: sidebar points, actionbar (points, rank, players online, time left), a bossbar with the countdown and the leader, a leaderboard hologram, and a spinning stage display with the show's elapsed time.
