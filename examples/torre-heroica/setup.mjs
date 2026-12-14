// Builds the arena on top of the Empire State Building and saves the music scene "torre-heroica"
// (its cues ARE the show: weather, lightning, waves of netherite mobs, the boss, the victory).
// Usage: node examples/torre-heroica/setup.mjs
import fs from 'node:fs';
import path from 'node:path';
import { cmd, closeRcon, arena, ring, SERVER, errors } from './lib.mjs';

const A = arena();
const F = A.floor;
const at = (p, dy = 0) => `${p.x} ${p.y + dy} ${p.z}`;
console.log(`Arena: centro ${A.x} ${F} ${A.z}, punta de la antena y=${A.spireTop}`);

// ───────── arena ─────────
const R = 13;
await cmd(`forceload add ${A.x - 24} ${A.z - 24} ${A.x + 24} ${A.z + 24}`);
await new Promise((r) => setTimeout(r, 1500));
for (let dz = -R; dz <= R; dz++) {
  const h = Math.floor(Math.sqrt((R + 0.5) ** 2 - dz * dz));
  await cmd(`fill ${A.x - h} ${F} ${A.z + dz} ${A.x + h} ${F} ${A.z + dz} polished_blackstone_bricks`);
}
for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
  const r = Math.hypot(dx, dz);
  const x = A.x + dx; const z = A.z + dz;
  if (r >= 8.5 && r < 9.5) await cmd(`setblock ${x} ${F} ${z} gilded_blackstone`);
  if (r >= 12.5 && r < 13.5) {
    await cmd(`setblock ${x} ${F + 1} ${z} polished_blackstone_brick_wall`);
    await cmd(`setblock ${x} ${F + 2} ${z} polished_blackstone_brick_wall`);
  }
}
for (const p of ring(A, 6, 8, F, Math.PI / 8)) await cmd(`setblock ${p.x} ${p.y} ${p.z} shroomlight`);
for (const p of ring(A, 11, 4, F + 1, Math.PI / 4)) await cmd(`setblock ${p.x} ${p.y} ${p.z} soul_campfire`);
for (const p of ring(A, 13, 8, F + 3)) await cmd(`setblock ${p.x} ${p.y} ${p.z} soul_lantern`);
for (const p of ring(A, 13, 4, F + 3, Math.PI / 4)) await cmd(`setblock ${p.x} ${p.y} ${p.z} gold_block`);

// ───────── scene ─────────
// The cues follow the song's sections (ms). Default: the original theme from compose.mjs.
// Your own song: SONG="My Song" SECTIONS=my-sections.json (same keys, your times) node setup.mjs
const SONG = process.env.SONG ?? 'La Torre Heroica';
const T = {
  call: 8000, wave1: 16000, wave2: 24000, run: 31000, climax: 32000, bridge: 48000, doubt: 57000, storm: 60000,
  boss: 62000, reinforce: 70000, climax2: 78000, finale: 94000, finish: 106000, victory: 108000,
  ...(process.env.SECTIONS ? JSON.parse(fs.readFileSync(process.env.SECTIONS, 'utf8')) : {}),
};
const S = ring(A, 8, 8);           // mob spawn points
const sky = ring(A, 24, 10, F - 6); // lightning in the air beside the tower
const antenna = { x: A.x, y: A.spireTop + 1, z: A.z };
const start = { x: A.x, y: F + 1, z: A.z + 6 };
const ARMOR = (pieces) => `equipment:{${pieces.map((p) => `${p}:{id:"minecraft:netherite_${{ head: 'helmet', chest: 'chestplate', legs: 'leggings', feet: 'boots' }[p]}"}`).join(',')},mainhand:{id:"minecraft:netherite_sword"}},drop_chances:{${[...pieces, 'mainhand'].map((p) => `${p}:0f`).join(',')}}`;
const zombie = (p) => `summon zombie ${at(p)} {Tags:["torre"],PersistenceRequired:1b,CustomName:{text:"Zombi de Netherite",color:"dark_green"},${ARMOR(['head', 'chest', 'legs', 'feet'])}}`;
const skeleton = (p) => `summon skeleton ${at(p)} {Tags:["torre"],PersistenceRequired:1b,CustomName:{text:"Esqueleto Espadachín",color:"gray"},${ARMOR(['head', 'chest', 'legs', 'feet'])}}`;
const boss = (p) => `summon wither_skeleton ${at(p)} {Tags:["torre","jefe"],PersistenceRequired:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200},{id:"minecraft:scale",base:2.5},{id:"minecraft:attack_damage",base:8}],CustomName:{text:"Señor de la Torre",color:"dark_red",bold:true},${ARMOR(['head', 'chest', 'legs', 'feet'])}}`;
const poof = (p) => `particle large_smoke ${at(p, 1)} 0.4 0.8 0.4 0.02 40 force @a`;
const bolt = (p) => `summon lightning_bolt ${at(p)}`;
const actionbar = (text, color = 'gold') => `title @a actionbar {text:"${text}",color:"${color}",bold:true}`;
const title = (t, sub, color = 'gold') => [`title @a times 5 40 10`, `title @a subtitle {text:"${sub}",color:"white"}`, `title @a title {text:"${t}",color:"${color}",bold:true}`];
const wave = (spawns, kinds) => spawns.flatMap((p, i) => [poof(p), kinds[i % kinds.length](p)]);
const firework = (p, colors) => `summon firework_rocket ${at(p)} {LifeTime:30,FireworksItem:{id:"minecraft:firework_rocket",count:1,components:{"minecraft:fireworks":{flight_duration:1,explosions:[{shape:"large_ball",colors:[I;${colors}],has_trail:true,has_twinkle:true}]}}}}`;

const cues = [
  { at: 500, commands: [bolt(antenna), `particle explosion_emitter ${at(antenna)} 0 0 0 0 1 force @a`] },
  { at: 2500, commands: [bolt(sky[0]), bolt(sky[5])] },
  { at: 4500, commands: [bolt(sky[2]), `particle soul_fire_flame ${A.x} ${F + 1} ${A.z} 9 0.3 9 0.01 120 force @a`] },
  { at: 6500, commands: [bolt(sky[7]), bolt(antenna)] },
  // 8 s: the call. Gear up.
  { at: T.call, commands: [...title('¡Defiendan la torre!', 'Zombis y esqueletos suben al Empire State'), 'playsound minecraft:item.goat_horn.sound.1 master @a ~ ~ ~ 1 1 1',
    'item replace entity @a armor.head with netherite_helmet[enchantments={protection:3}]', 'item replace entity @a armor.chest with netherite_chestplate[enchantments={protection:3}]',
    'item replace entity @a armor.legs with netherite_leggings[enchantments={protection:3}]', 'item replace entity @a armor.feet with netherite_boots[enchantments={protection:3,feather_falling:4}]',
    'give @a netherite_sword[enchantments={sharpness:5,fire_aspect:1},unbreakable={},custom_name={text:"Espada del Héroe",color:"gold",italic:false}]',
    'effect give @a resistance 100 0 true', 'execute at @a run particle totem_of_undying ~ ~1 ~ 0.5 1 0.5 0.3 60 force @a'] },
  { at: T.call + 4000, commands: [bolt(sky[3]), bolt(sky[8])] },
  // 16 s: theme. Wave 1.
  { at: T.wave1, commands: [actionbar('Oleada 1: zombis de netherite', 'green'), ...wave([S[0], S[2], S[4], S[6]], [zombie])] },
  { at: T.wave1 + 4000, commands: [bolt(sky[1]), bolt(antenna)] },
  { at: T.wave2, commands: [actionbar('Oleada 2: esqueletos espadachines', 'gray'), ...wave([S[1], S[3], S[5], S[7]], [skeleton])] },
  { at: T.wave2 + 4000, commands: [bolt(sky[4]), bolt(sky[9])] },
  { at: T.run, commands: [`particle end_rod ${A.x} ${F + 3} ${A.z} 6 3 6 0.15 200 force @a`] },
  // 32 s: theme high. Climax and wave 3.
  { at: T.climax, commands: [bolt(antenna), `particle explosion_emitter ${at(antenna, -10)} 0 0 0 0 1 force @a`, bolt(sky[0]), bolt(sky[6]),
    actionbar('Oleada 3: ¡todos a la vez!', 'red'), ...wave(S.slice(0, 6), [zombie, skeleton])] },
  { at: T.climax + 8000, commands: [...wave([S[6], S[7], S[2], S[3]], [skeleton, zombie]), bolt(sky[2])] },
  { at: T.climax + 12000, commands: [bolt(sky[5]), bolt(sky[8])] },
  // 48 s: bridge. The storm opens, the minions flee, a moment of hope.
  { at: T.bridge, commands: ['weather clear', 'time set 22800', 'execute at @e[tag=torre] run particle poof ~ ~1 ~ 0.3 0.6 0.3 0.05 30 force @a', 'kill @e[tag=torre]',
    ...title('¡Lo lograron!', 'Amanece sobre Nueva York', 'aqua'), 'effect give @a regeneration 10 1 true', 'execute at @a run particle heart ~ ~2 ~ 0.6 0.3 0.6 0 8 force @a'] },
  { at: T.bridge + 6000, commands: [`particle end_rod ${A.x} ${F + 2} ${A.z} 10 4 10 0.02 120 force @a`] },
  { at: T.doubt, commands: [...title('¿Se acabó…?', '…no.', 'gray')] },
  { at: T.storm, commands: ['weather thunder 600s', 'time set 18000', 'playsound minecraft:entity.wither.spawn master @a ~ ~ ~ 1 0.8 1', `particle large_smoke ${A.x} ${F + 3} ${A.z} 4 3 4 0.05 300 force @a`] },
  // 62 s: the boss.
  { at: T.boss, commands: [bolt(sky[1]), bolt(sky[4]), bolt(antenna), `particle explosion_emitter ${A.x} ${F + 2} ${A.z - 7} 0 0 0 0 1 force @a`,
    boss({ x: A.x, y: F + 1, z: A.z - 7 }), ...title('EL SEÑOR DE LA TORRE', 'Derrótenlo antes del amanecer', 'dark_red'),
    'bossbar add mcp:jefe {text:"Señor de la Torre",color:"dark_red",bold:true}', 'bossbar set mcp:jefe color red', 'bossbar set mcp:jefe style notched_10',
    'bossbar set mcp:jefe max 200', 'bossbar set mcp:jefe value 200', 'bossbar set mcp:jefe players @a'] },
  { at: T.reinforce, commands: [actionbar('¡Llegan refuerzos!', 'red'), ...wave([S[1], S[5]], [zombie])] },
  { at: T.reinforce + 4000, commands: [bolt(sky[3]), bolt(sky[7])] },
  // 78 s: climax.
  { at: T.climax2, commands: [bolt(antenna), `particle explosion_emitter ${at(antenna, -10)} 0 0 0 0 1 force @a`, bolt(sky[0]), bolt(sky[9]), ...wave([S[0], S[2], S[4], S[6]], [skeleton, zombie])] },
  { at: T.climax2 + 8000, commands: [bolt(sky[2]), bolt(sky[6])] },
  // 94 s: finale.
  { at: T.finale, commands: [actionbar('¡Último esfuerzo, héroes!', 'gold'), 'effect give @a strength 20 1 true', 'effect give @e[tag=jefe] speed 20 0 true',
    'execute at @a run particle flame ~ ~1 ~ 0.4 0.8 0.4 0.02 40 force @a'] },
  { at: T.finale + 6000, commands: [bolt(sky[4]), bolt(sky[8])] },
  // 106 s: the tower answers: lightning finishes whatever is left.
  { at: T.finish, commands: ['execute at @e[tag=torre] run summon lightning_bolt ~ ~ ~', `particle explosion_emitter ${A.x} ${F + 3} ${A.z} 0 0 0 0 1 force @a`] },
  { at: T.finish + 1500, commands: ['execute at @e[tag=torre] run particle poof ~ ~1 ~ 0.4 0.8 0.4 0.05 40 force @a', 'kill @e[tag=torre]', 'bossbar set mcp:jefe value 0'] },
  // 108 s: victory.
  { at: T.victory, commands: ['weather clear', 'time set 23500', ...title('¡VICTORIA!', 'Nueva York está a salvo', 'gold'),
    'playsound minecraft:ui.toast.challenge_complete master @a ~ ~ ~ 1 1 1', 'execute at @a run particle totem_of_undying ~ ~1 ~ 1 1.5 1 0.5 150 force @a',
    ...ring(A, 10, 6, F + 2).map((p, i) => firework(p, ['16766720,16711680', '16711680,16777215', '3949738,16766720'][i % 3]))] },
  { at: T.victory + 700, commands: [...ring(A, 6, 4, F + 2, 0.5).map((p) => firework(p, '16766720,16777215')), 'bossbar remove mcp:jefe'] },
];
// boss health bar, every second while the boss lives
for (let t = T.boss + 1000; t < T.finish + 1500; t += 1000) {
  cues.push({ at: t, commands: ['execute store result bossbar mcp:jefe value run data get entity @e[tag=jefe,limit=1] Health', 'execute unless entity @e[tag=jefe] run bossbar set mcp:jefe value 0'] });
}
cues.sort((a, b) => a.at - b.at);

const scene = {
  song: SONG,
  instruments: { melody: 'pling', chords: 'harp', bass: 'bass' },
  target: '@a',
  particles: 'players',
  bossbar: true,
  title: '&6&lLa Torre Heroica',
  subtitle: '&fNueva York · medianoche',
  startCommands: ['kill @e[tag=torre]', 'bossbar remove mcp:jefe', 'time set 18000', 'weather thunder 600s',
    'gamerule keep_inventory true', 'gamerule immediate_respawn true', 'gamerule mob_griefing false',
    `tp @a ${at(start)} facing ${A.x} ${F + 1} ${A.z}`, `spawnpoint @a ${at(start)}`],
  endCommands: ['kill @e[tag=torre]', 'bossbar remove mcp:jefe'],
  cues,
};
const scenes = path.join(SERVER, 'music', 'scenes');
fs.mkdirSync(scenes, { recursive: true });
fs.writeFileSync(path.join(scenes, 'torre-heroica.json'), JSON.stringify(scene, null, 2));
console.log(`Escena "torre-heroica" guardada: ${cues.length} cues. Errores de comandos: ${errors}.`);
console.log(`Para tocarla: music-play {scene:"torre-heroica"}  o  node examples/torre-heroica/show.mjs`);
closeRcon();
process.exit(0);
