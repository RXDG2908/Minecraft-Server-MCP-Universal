---
name: minecraft-builder
description: Build structures in a Minecraft server with the minecraft-admin MCP - houses, towers, spawn hubs, arenas, mazes, stages, bridges, giant block text, spheres/domes/pyramids, custom blueprints designed from a description or an image, vanilla structures (villages, temples, trees), copy/clone and NBT templates, with undo. Use when the user asks to build, construct, decorate, make a lobby/spawn/arena/castle/statue, write text with blocks, generate a village, or copy a build.
---

# Minecraft builder

Everything goes through the `minecraft-admin` MCP. Before you build, check that the server is running (`server-status`).

## Version
Builds use block ids and states from 1.13+. Undo needs 1.14+, and `place-structure` needs 1.19+. Look up exact block names with `registry-search {registry:"block"}`, because they change between versions.

## Pick the position
- `at` takes `"x y z"` or a player name (`"Steve"`), and accepts offsets: `"Steve ~3 ~0 ~3"` (the `~` is optional).
- To find out where someone is, use `player-info` or `server-snapshot`.
- The y value is the floor level. Build at the player's feet, or at `y-1` so the floor replaces the ground.
- To build in another dimension, pass `dimension: minecraft:the_nether` or `minecraft:the_end`.

## Tools
| Need | Tool |
|---|---|
| Geometric primitive | `build-shape` (box, hollow-box, walls, floor, sphere, hollow-sphere, dome, cylinder, hollow-cylinder, cone, pyramid, hollow-pyramid, line, ring) |
| Ready-made building | `build-prefab` (house, tower, spawn-hub, arena, pvp-arena, bridge, maze, stage, portal-frame) with materials/size/rotation |
| Anything custom | `build-blueprint`: you design the layers |
| Big letters | `build-text` (A-Z 0-9 ! ? - .), `scale` 1-5 |
| Fill/replace/clear areas | `build-fill` (any size; `replace-only` swaps one block type) |
| Duplicate | `build-clone` |
| Raw command list (redstone, signs, decorations) | `build-commands`, passing `areaFrom/areaTo` so it can be undone |
| Vanilla generation | `place-structure` kind=structure (village_plains, desert_pyramid, jungle_pyramid, igloo, pillager_outpost, ancient_city, trial_chambers, mansion, shipwreck, ruined_portal…), kind=feature (oak, fancy_oak, birch, jungle_tree, huge_red_mushroom, ore_diamond…) |
| Reusable templates | `structure-save` (≤48³) then `place-structure kind=template id=mcp:<name>` |
| Undo | `build-history`, `build-undo` (keeps the last 8 builds) |
| Copy an existing build | `build-capture` → saves it as a blueprint → `build-blueprint {file, rotation}` (rotates doors/stairs/panes too). `blueprint-list` |
| A real place (city, landmark, the user's neighborhood) | `map-import {place or bbox, radius, at, scale, rotate}`: OpenStreetMap buildings with real heights. Use a far empty spot of a flat world, `server-backup` first, `dryRun:true` to see the size. scale 0.5 keeps 400 m towers under the build limit; `rotate` = the street grid angle (Manhattan 29). It returns the tallest landmarks with roof coordinates |
| A community build (.litematic, .schem, .nbt) | `schematic-place {file, at, rotation, replaceAir, dryRun}`: no WorldEdit needed, renames old block ids, runs as datapack functions (300k blocks in seconds). Sign/chest contents and entities are not copied |
| A downloaded map (.zip) | `world-install {url or file, name, activate}`, then `server-restart`. Only links the user gave you |
| Persistent templates | `bridge-install` once, then `structure-save` (any size, written to disk) |

## Blueprint format
- `layers[y][z]` is a string where each character is one block along x. `layers[0]` is the ground layer.
- `palette` maps each character to a block: `{"S":"stone_bricks","G":"glass","P":"oak_planks","_":"air"}`.
- A space or `.` means "leave as is". Map a character to `air` when you want to carve space out.
- Block states work in the palette: `oak_stairs[facing=east]`, `oak_door[half=lower,facing=south]` + `[half=upper,...]`, `lantern[hanging=true]`, `oak_slab[type=top]`.
- `rotation` 0/90/180/270. `clearFirst` empties the bounding box before building.

Example, a 5×5 hut with a door:
```
layers: [
 ["PPPPP","PPPPP","PPPPP","PPPPP","PPPPP"],
 ["LGGGL","G___G","G___G","G___G","LGDGL"],
 ["LGGGL","G___G","G___G","G___G","LGdGL"],
 ["SSSSS","SSSSS","SSSSS","SSSSS","SSSSS"]
]
palette: {P:"spruce_planks",L:"spruce_log",G:"glass_pane",_:"air",D:"spruce_door[half=lower,facing=south]",d:"spruce_door[half=upper,facing=south]",S:"spruce_slab"}
```

## Design workflow
1. Clarify the style, size and location. If the user sends an image, translate it into layers of blocks.
2. For large builds, compose from parts: foundation (`build-fill`), shell (`build-shape` / a prefab), details (a blueprint, or `build-commands` for torches, signs, banners). Build from the bottom up.
3. Afterwards, decorate: `place-structure feature` for trees, use `build-text` for the name, and light the area so mobs don't spawn.
4. Save the coordinates with `server-notes {key:"build:<name>", value:"x y z ..."}` and offer `structure-save` so the build can be reused.
5. If something looks wrong, call `build-undo` and try again.

## Palettes that look good
- Medieval: stone_bricks, cobblestone, spruce_log, dark_oak_planks, lantern
- Modern: white_concrete, gray_concrete, glass, quartz_block, sea_lantern
- Fantasy: purpur_block, end_stone_bricks, amethyst_block, prismarine
- Nature hub: moss_block, oak_log, azalea_leaves[persistent=true], flowering_azalea, mud_bricks
Keep to 3–4 main blocks plus 1 accent.
