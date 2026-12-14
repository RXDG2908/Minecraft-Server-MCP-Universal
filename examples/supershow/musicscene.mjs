// SUPER SHOW — "Escena musical": 5 moods with background music, sounds, effects and staging.
// Music: Minecraft's own discs/sounds + 2 ORIGINAL compositions (heroic fanfare, dark march) played on note-block sounds.
import { cmd, cmds, wait, players, gradient } from './ss-lib.mjs';

const say = (t) => cmd(`ss say ${t}`);
const title = (t, sub = '""', fi = 5, st = 50, fo = 10) => cmds([`title @a times ${fi} ${st} ${fo}`, `title @a subtitle ${sub}`, `title @a title ${t}`]);
const pitch = (n) => Math.pow(2, (n - 12) / 12).toFixed(4);
const nb = (inst, n, vol = 1) => cmd(`playsound block.note_block.${inst} record @a 0 -60 0 ${vol} ${pitch(n)} 1`);
const bg = (disc, vol = 1) => cmd(`playsound music_disc.${disc} record @a 0 -60 0 ${vol} 1 1`);
const rnd = (a, b) => a + Math.random() * (b - a);

/** Plays a song on an 8th-note grid. lead: [[note, len8], ...]; bass(bar, step) -> note|null; drums: 8-char pattern per bar (K kick, S snare, H hat). */
async function playGrid({ lead, leadInst, bass, bassInst = 'bass', drums, step, onStep }) {
  const grid = [];
  for (const [n, len] of lead) { grid.push(n); for (let i = 1; i < len; i++) grid.push(null); }
  const t0 = Date.now();
  for (let i = 0; i < grid.length; i++) {
    const bar = Math.floor(i / 8), s = i % 8;
    if (grid[i] !== null) for (const inst of leadInst) nb(inst, grid[i], inst === leadInst[0] ? 1 : 0.6);
    const b = bass?.(bar, s);
    if (b !== null && b !== undefined) nb(bassInst, b, 0.9);
    const d = drums?.[s];
    if (d === 'K') nb('basedrum', 6, 1); else if (d === 'S') nb('snare', 12, 0.8); else if (d === 'H') nb('hat', 18, 0.5);
    onStep?.(bar, s, i);
    const wait_ = t0 + (i + 1) * step - Date.now();
    if (wait_ > 0) await wait(wait_);
  }
}

// ── ORIGINAL heroic fanfare (C major) ──
const HERO = [[13, 2], [18, 3], [13, 1], [18, 2], [22, 6], [20, 1], [18, 1], [20, 4], [17, 2], [13, 2], [15, 8],
  [13, 2], [18, 3], [13, 1], [18, 2], [22, 4], [23, 2], [24, 2], [22, 3], [20, 1], [18, 4], [18, 8]];
const HERO_BASS = [6, 6, 1, 3, 6, 11, 1, 6];
// ── ORIGINAL dark march (D minor) ──
const DOOM = [[20, 3], [18, 1], [17, 2], [15, 2], [13, 3], [15, 1], [17, 4], [18, 3], [17, 1], [15, 2], [13, 2], [10, 8],
  [20, 3], [22, 1], [23, 2], [22, 2], [20, 3], [18, 1], [17, 4], [15, 2], [17, 2], [18, 2], [20, 2], [8, 8]];
const DOOM_OSTINATO = [8, 8, 8, 11, 10, 10, 6, 8];
// ── «Tema heroico» de Renzuky (fanfarria original, de su guía): arpa de note block, 12 notas ──
const TEMA_HEROICO = [0.5, 0.63, 0.75, 1.0, 0.75, 0.63, 0.667, 0.84, 1.0, 1.122, 1.0, 0.75];
const tema = (i, vol = 1) => cmd(`playsound minecraft:block.note_block.harp record @a 0 -60 0 ${vol} ${TEMA_HEROICO[i % 12]} 1`);

export async function musicScene() {
  const P = await players();
  const names = P.map((p) => p.name);
  await cmds(['ss simonend', 'stopsound @a', 'kill @e[tag=mus]', 'ss tp lobby', 'effect clear @a']);
  await title(`${gradient('🎼 ESCENA MUSICAL 🎼', '#ffd36e', '#ff6ec7', ',bold:true')}`, '{text:"5 emociones, 5 músicas",color:"white"}', 10, 60, 15);
  await say('&fAhora la &d&lESCENA MUSICAL&f: les voy a cambiar el ánimo con la música. &eAlegría&f, &7suspenso&f, &4terror&f, &6héroes&f y &cel día del juicio&f. Suban el volumen de &bMúsica/Discos&f 🔊');
  await wait(6000);

  // ═════════ 1. ALEGRE: fiesta con jukebox real (los allays y loros bailan de verdad) ═════════
  await cmds(['time set 6000', 'weather clear', 'setblock 0 -60 -3 jukebox', 'item replace block 0 -60 -3 container.0 with music_disc_cat',
    'ss fx all music', 'effect give @a jump_boost 35 1 true', 'effect give @a speed 35 0 true']);
  await title(`${gradient('🎉 ¡MODO FIESTA! 🎉', '#ffff55', '#55ff55', ',bold:true')}`, '{text:"música: C418 — cat",color:"white",italic:true}', 5, 40, 10);
  for (let i = 0; i < 8; i++) cmd(`summon allay ${rnd(-3, 3).toFixed(1)} -59 ${rnd(-6, 0).toFixed(1)} {Tags:["mus"],PersistenceRequired:1b,Invulnerable:1b}`);
  for (let i = 0; i < 6; i++) cmd(`summon parrot ${rnd(-2, 2).toFixed(1)} -60 ${rnd(-5, -1).toFixed(1)} {Tags:["mus"],Variant:${i % 5},PersistenceRequired:1b,Invulnerable:1b}`);
  await say('&f¡Salten! Los &ballays&f y los &aloros&f bailan con la rocola de verdad 🦜💃');
  const cols = ['1,0.3,0.3', '1,0.8,0.2', '0.3,1,0.4', '0.3,0.7,1', '0.9,0.4,1', '1,0.5,0.8'];
  for (let i = 0; i < 70; i++) {
    cmd(`particle dust{color:[${cols[i % cols.length]}],scale:1.6} ${rnd(-12, 12).toFixed(1)} ${rnd(-56, -52).toFixed(1)} ${rnd(-10, 12).toFixed(1)} 1.5 0.5 1.5 0 25`);
    if (i % 6 === 0) cmd(`summon firework_rocket ${rnd(-14, 14).toFixed(0)} -59 ${rnd(-14, 14).toFixed(0)} {LifeTime:18,FireworksItem:{id:"firework_rocket",count:1,components:{"minecraft:fireworks":{flight_duration:1,explosions:[{shape:"small_ball",colors:[I;${Math.floor(rnd(0, 0xffffff))}],has_twinkle:true}]}}}}`);
    if (i % 10 === 0) cmd('execute at @a run particle note ~ ~2.3 ~ 0.6 0.3 0.6 1 6');
    await wait(400);
  }
  await cmds(['setblock 0 -60 -3 air', 'stopsound @a', 'tp @e[tag=mus] 0 -200 0', 'kill @e[tag=mus]', 'effect clear @a']);
  await wait(1500);

  // ═════════ 2. SUSPENSO: reloj + latido que se aceleran, oscuridad, susto ═════════
  await cmds(['time set 12800', 'ss fx all off', 'effect give @a slowness 30 0 true']);
  bg('13', 0.7);
  await title('{text:"🕵 SUSPENSO",color:"gray",bold:true}', '{text:"música: C418 — 13",color:"dark_gray",italic:true}', 10, 40, 20);
  const msg = 'Algo... se... está... acercando...';
  let tic = 0;
  for (let t = 0, delay = 750; t < 26000; t += delay, delay = Math.max(160, delay * 0.95)) {
    nb('hat', tic++ % 2 ? 10 : 15, 0.9);
    if (tic % 2 === 0) cmd('playsound entity.warden.heartbeat hostile @a 0 -60 0 1 1 1');
    if (tic % 4 === 0) cmd('execute at @a run particle ash ~ ~1 ~ 6 3 6 0 120');
    const shown = msg.slice(0, Math.min(msg.length, Math.floor(t / 600)));
    cmd(`title @a actionbar {text:"${shown}",color:"gray",italic:true}`);
    if (Math.abs(t - 14000) < delay) cmd('effect give @a darkness 5 0 true');
    await wait(delay);
  }
  await cmd('stopsound @a');
  await wait(1800); // silencio...
  for (const n of names) cmd(`execute as ${n} at @s positioned ^ ^ ^2.4 run summon enderman ~ ~ ~ {Tags:["mus","scare"],NoAI:1b,Silent:1b,Invulnerable:1b}`);
  await wait(60);
  await cmds(['execute as @e[tag=scare] at @s run rotate @s facing entity @p[distance=..4] eyes', 'playsound entity.enderman.stare hostile @a 0 -60 0 1 0.8 1', 'playsound entity.enderman.scream hostile @a 0 -60 0 1 0.7 1',
    'title @a title {text:"!!!",color:"dark_red",bold:true}']);
  await wait(1300);
  await cmds(['execute at @e[tag=scare] run particle portal ~ ~1.5 ~ 0.4 1 0.4 0.5 120', 'playsound entity.enderman.teleport hostile @a 0 -60 0 1 1 1', 'tp @e[tag=scare] 0 -200 0', 'kill @e[tag=scare]', 'effect clear @a']);
  await say('&7...¿se asustaron? 😏 Esto recién empieza.');
  await wait(2500);

  // ═════════ 3. TERROR / TÉTRICA: medianoche, tormenta, criaturas en la oscuridad ═════════
  await cmds(['time set 18000', 'weather thunder', 'effect give @a darkness 40 0 true']);
  bg('11', 0.9);
  await title('{text:"☠ TERROR ☠",color:"dark_red",bold:true}', '{text:"música: C418 — 11",color:"dark_gray",italic:true}', 10, 50, 20);
  const horror = ['zombie', 'skeleton', 'husk', 'stray', 'wither_skeleton', 'zombie_villager'];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const [x, z] = [(Math.cos(a) * 9).toFixed(1), (2 + Math.sin(a) * 9).toFixed(1)];
    cmd(`summon ${horror[i % horror.length]} ${x} -60 ${z} {Tags:["mus","creep"],NoAI:1b,Silent:1b,Invulnerable:1b,PersistenceRequired:1b,equipment:{head:{id:"carved_pumpkin",count:1}},drop_chances:{head:0f}}`);
    cmd(`execute as @e[tag=creep,limit=1,sort=nearest] positioned ${x} -60 ${z} run rotate @s facing 0 -59 2`);
    cmd(`particle soul_fire_flame ${x} -60 ${z} 0.3 0.1 0.3 0.02 20`);
    if (i % 3 === 0) cmd(`playsound ambient.cave ambient @a 0 -60 0 1 ${rnd(0.6, 1.2).toFixed(2)} 1`);
    await wait(1100);
  }
  await say('&8&o...los estoy viendo... no miren atrás...');
  await cmds(['summon warden 0.5 -60 -9.5 {Tags:["mus"],NoAI:1b,Invulnerable:1b,PersistenceRequired:1b,Rotation:[0f,0f]}', 'playsound entity.warden.emerge hostile @a 0 -60 0 1 1 1', 'particle sculk_soul 0.5 -59 -9.5 1 2 1 0.05 80',
    'title @a title {text:"NO HAGAN RUIDO",color:"dark_aqua",bold:true}', 'title @a subtitle {text:"el warden escucha...",color:"gray",italic:true}']);
  for (let i = 0; i < 8; i++) {
    const a = rnd(0, Math.PI * 2);
    cmd(`summon lightning_bolt ${(Math.cos(a) * 30).toFixed(0)} -60 ${(Math.sin(a) * 30).toFixed(0)}`);
    if (i % 2) cmd('playsound entity.warden.heartbeat hostile @a 0 -60 0 1 0.9 1');
    cmd('execute at @e[tag=creep] run particle soul ~ ~1.8 ~ 0.2 0.3 0.2 0.02 4');
    await wait(1800);
  }
  await cmds(['playsound entity.ghast.scream hostile @a 0 -60 0 1 0.6 1', 'execute at @e[tag=mus] run particle large_smoke ~ ~1 ~ 0.4 1 0.4 0.03 40', 'summon lightning_bolt 0 -60 -30',
    'tp @e[tag=mus] 0 -200 0', 'kill @e[tag=mus]', 'stopsound @a', 'effect clear @a', 'weather clear']);
  await wait(2500);

  // ═════════ 4. HÉROES: fanfarria épica ORIGINAL, amanecer, guardianes y fuegos ═════════
  await cmds(['time set 23200', 'ss tp pad', 'ss fx all wings', 'effect give @a glowing 40 0 true', 'effect give @a slow_falling 40 0 true']);
  for (const x of [-9, -3, 3, 9]) cmd(`summon iron_golem ${x} -60 -19 {Tags:["mus","guard"],NoAI:1b,Silent:1b,Invulnerable:1b,PersistenceRequired:1b,Rotation:[0f,0f],attributes:[{id:"minecraft:scale",base:2.2}]}`);
  await title(`${gradient('🦸 HÉROES 🦸', '#ffd700', '#3c8cff', ',bold:true')}`, '{text:"fanfarria original compuesta por Claude",color:"white",italic:true}', 5, 50, 10);
  await say(`&6${names.join(', ')}&f: ¡el mundo los necesita! Esta fanfarria la compuse yo, nota por nota 🎺`);
  await wait(1500);
  let morning = 23200;
  await playGrid({
    lead: HERO, leadInst: ['pling', 'bit', 'bell'], step: 170,
    bass: (bar, s) => (s === 0 || s === 4 ? HERO_BASS[bar] : null),
    drums: 'K.HSK.HS',
    onStep: (bar, s) => {
      if (s === 0) { morning = (morning + 220) % 24000; cmd(`time set ${morning}`); }
      if (s === 0 && bar % 2 === 1) {
        for (const x of [-12, 12]) cmd(`summon firework_rocket ${x} -59 -8 {LifeTime:22,FireworksItem:{id:"firework_rocket",count:1,components:{"minecraft:fireworks":{flight_duration:2,explosions:[{shape:"star",colors:[I;16766720,3967231],has_trail:true,has_twinkle:true}]}}}}`);
        cmd('ss launch all 0.9');
      }
      if (s === 4) cmd('execute at @e[tag=guard] run particle end_rod ~ ~6 ~ 0.4 3 0.4 0.05 15');
    }
  });
  await cmds(['time set 1000', 'execute at @a run particle totem_of_undying ~ ~1 ~ 0.6 1 0.6 0.4 80', 'title @a title {text:"¡A LA BATALLA!",color:"gold",bold:true}']);
  await wait(2500);

  // ═════════ 5. EL DÍA DEL JUICIO: marcha oscura ORIGINAL + jefe gigante que ustedes derrotan ═════════
  await cmds(['tp @e[tag=guard] 0 -200 0', 'kill @e[tag=guard]', 'ss tp lobby', 'time set 14000', 'weather thunder', 'playsound event.raid.horn hostile @a 0 -60 0 1 0.8 1', 'playsound entity.wither.spawn hostile @a 0 -60 0 1 0.7 1']);
  await title('{text:"☄ EL DÍA DEL JUICIO ☄",color:"dark_red",bold:true}', '{text:"marcha original compuesta por Claude",color:"gray",italic:true}', 5, 50, 10);
  await wait(2500);
  // vortex of red dust while the march plays; the villain rises in the middle
  let vort = 0;
  await playGrid({
    lead: DOOM, leadInst: ['flute', 'guitar'], step: 190,
    bass: (bar, s) => DOOM_OSTINATO[s], bassInst: 'bass',
    drums: 'K..KK.S.',
    onStep: (bar, s) => {
      vort++;
      for (let k = 0; k < 3; k++) {
        const a = vort * 0.45 + k * 2.09, r = 6 - (vort % 40) / 10;
        cmd(`particle dust{color:[0.8,0,0],scale:2} ${(Math.cos(a) * r).toFixed(2)} ${(-60 + (vort % 40) / 4).toFixed(2)} ${(-6.5 + Math.sin(a) * r).toFixed(2)} 0 0 0 0 3`);
      }
      if (s === 0 && bar % 4 === 0) nb('didgeridoo', 8, 1);
      if (bar === 2 && s === 0) cmd('playsound entity.ender_dragon.growl hostile @a 0 -60 0 1 0.6 1');
      if (bar === 5 && s === 0) {
        cmds(['summon lightning_bolt 0.5 -60 -6.5', 'particle explosion_emitter 0.5 -57 -6.5 2 2 2 0 4',
          'summon wither_skeleton 0.5 -60 -6.5 {Tags:["mus","doom"],NoAI:1b,PersistenceRequired:1b,Glowing:1b,Rotation:[0f,0f],CustomNameVisible:1b,CustomName:{text:"☄ EL SEÑOR DEL JUICIO ☄",color:"dark_red",bold:true},Health:200f,attributes:[{id:"minecraft:scale",base:6.0},{id:"minecraft:max_health",base:200.0},{id:"minecraft:knockback_resistance",base:1.0}],equipment:{head:{id:"netherite_helmet",count:1,components:{trim:{material:"minecraft:redstone",pattern:"minecraft:eye"}}},chest:{id:"netherite_chestplate",count:1,components:{trim:{material:"minecraft:redstone",pattern:"minecraft:rib"}}},mainhand:{id:"netherite_sword",count:1,components:{enchantment_glint_override:true}}},drop_chances:{head:0f,chest:0f,mainhand:0f},DeathLootTable:"minecraft:empty"}',
          'title @a title {text:"¡ÉL HA LLEGADO!",color:"dark_red",bold:true}']);
      }
      if (s === 0 && (bar === 3 || bar === 7)) cmd('playsound entity.lightning_bolt.thunder weather @a 0 -60 0 1 0.8 1');
    }
  });
  await say(`&fSolo los héroes pueden detenerlo. ¡${names.join(', ')}: &c&lGOLPÉENLO&r&f con la espada que les doy! ⚔`);
  await cmds(['give @a diamond_sword[enchantments={sharpness:10},unbreakable={},custom_name={text:"Espada del Héroe",color:"gold",italic:false}]', 'effect give @a strength 40 1 true', 'effect give @a resistance 40 4 true',
    'title @a title {text:"⚔ ¡ATAQUEN! ⚔",color:"red",bold:true}', 'title @a subtitle {text:"🎺 Tema heroico · 40 segundos",color:"gold"}']);
  await say('&6🎺 Suena el &e&l«Tema heroico»&r&6 de Renzuky. ¡A pelear!');
  // battle: the «Tema heroico» loops (0.4 s per note, like 4 redstone ticks) over war drums, until the boss dies or 40 s pass
  let alive = true;
  const tb = Date.now();
  for (let i = 0; i < 100 && alive; i++) {
    tema(i, 1);
    nb(i % 2 ? 'snare' : 'basedrum', 6, 0.8);
    if (i % 12 === 0) { nb('didgeridoo', 8, 0.9); cmd('execute at @a run particle crit ~ ~1 ~ 0.5 0.5 0.5 0.3 15'); }
    if (i % 4 === 0) alive = /Test passed/.test(await cmd('execute if entity @e[tag=doom]'));
    const w = tb + (i + 1) * 400 - Date.now();
    if (w > 0) await wait(w);
  }
  if (alive) {
    await say('&f¡Lo dejaron débil! Le doy el golpe final con un &erayo&f ⚡');
    await cmds(['summon lightning_bolt 0.5 -60 -6.5', 'summon lightning_bolt 1.5 -60 -6.5', 'kill @e[tag=doom]']);
  }
  await cmds(['particle explosion_emitter 0.5 -56 -6.5 2 3 2 0 6', 'playsound entity.wither.death hostile @a 0 -60 0 1 1 1', 'tp @e[tag=mus] 0 -200 0', 'kill @e[tag=mus]',
    'clear @a diamond_sword', 'effect clear @a', 'weather clear', 'ss points all add 15']);
  await wait(1200);
  // victory: heroic theme reprise (last half), daylight returns
  await title(`${gradient('¡SALVARON EL MUNDO!', '#ffd700', '#55ffff', ',bold:true')}`, '{text:"+15 pts para todos los héroes",color:"green"}', 5, 60, 15);
  // victory: the «Tema heroico» once more, slow and grand, with the sky turning to day
  for (let i = 0; i < 12; i++) {
    tema(i, 1);
    if (i === 3 || i === 8 || i === 11) { cmd('ss firework all'); nb('basedrum', 6, 1); }
    if (i % 4 === 0) cmd(`time set ${2000 + i * 350}`);
    await wait(i === 11 ? 1200 : 500);
  }
  await cmd('time set 6000');
  await say('&f🎼 Fin de la escena musical. ¡Todo lo que escucharon salió de Minecraft y del MCP!');
  await wait(2500);
}

if (process.argv[1]?.endsWith('musicscene.mjs')) {
  const { closeRcon } = await import('./ss-lib.mjs');
  await musicScene();
  closeRcon();
  process.exit(0);
}
