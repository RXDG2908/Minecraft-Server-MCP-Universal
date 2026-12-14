// SUPER SHOW for 3 players — driven by Claude through the minecraft-admin MCP + the SuperShow plugin.
// Usage: node show3.mjs [fromAct]   (acts 1..12)
import fs from 'node:fs';
import { musicScene } from './musicscene.mjs';
import { mcp, cmd, cmds, wait, players, gradient, closeRcon, ROOT, SERVER } from './ss-lib.mjs';

const FROM = Number(process.argv[2] ?? 1);
const LOG = `${SERVER}/logs/latest.log`;
const say = (t) => cmd(`ss say ${t}`);
const title = (who, t, sub = '', fi = 5, st = 50, fo = 10) => cmds([`title ${who} times ${fi} ${st} ${fo}`, `title ${who} subtitle ${sub || '""'}`, `title ${who} title ${t}`]);
const COLORS = { rojo: [0xff3c3c, 'red', 'Rojo'], verde: [0x3cff5a, 'lime', 'Verde'], azul: [0x3caaff, 'light_blue', 'Azul'], oro: [0xffc828, 'yellow', 'Oro'], rosa: [0xff5adc, 'magenta', 'Rosa'], blanco: [0xf0f0f0, 'white', 'Blanco'] };
let P = await players();
const names = () => P.map((p) => p.name);
const fmtList = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} y ${a.at(-1)}`);
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

// ---------- live chat reactor: Claude reacts to what players write, during the whole show ----------
let logPos = fs.statSync(LOG).size;
let lastQuizWin = '';
let lastSimonWin = '';
const reactor = setInterval(() => {
  const size = fs.statSync(LOG).size;
  if (size <= logPos) return;
  const fd = fs.openSync(LOG, 'r');
  const buf = Buffer.alloc(size - logPos);
  fs.readSync(fd, buf, 0, buf.length, logPos);
  fs.closeSync(fd);
  logPos = size;
  for (const line of buf.toString('utf8').split('\n')) {
    const win = line.match(/SUPERSHOW QUIZ WIN (\S+)/);
    if (win) lastQuizWin = win[1];
    const sw = line.match(/SUPERSHOW SIMON WIN (\S+)/);
    if (sw) lastSimonWin = sw[1];
    const m = line.match(/SUPERSHOW CHAT (\S+): (.*)/);
    if (!m) continue;
    const [, who, text] = m;
    const t = text.toLowerCase();
    try {
      if (/\bgg\b|genial|incre[ií]ble|wow|uff|god/.test(t)) cmds([`execute at ${who} run particle totem_of_undying ~ ~1 ~ 0.5 1 0.5 0.4 60`, `execute at ${who} run playsound entity.player.levelup master @a ~ ~ ~ 1 1.5`]);
      else if (/ja(ja)+|xd|lol|jsjs/.test(t)) cmds([`execute at ${who} run particle note ~ ~2.2 ~ 0.6 0.3 0.6 1 12`]);
      else if (/te quiero|<3|amor|love/.test(t)) cmds([`execute at ${who} run particle heart ~ ~2 ~ 0.6 0.4 0.6 0 12`]);
      if (/claude|\bia\b/.test(t)) say(`&f¡Te leo, &e${who}&f! 👀 Sigo aquí dirigiendo el show en tiempo real.`);
      if (/fuego|explosi/.test(t)) cmd(`ss firework ${who}`);
    } catch { /* ignore */ }
  }
}, 700);

async function quiz(answer, pts, question, hint) {
  lastQuizWin = '';
  await cmd(`ss quiz ${answer} ${pts} ${question}`);
  for (let i = 0; i < 45 && !lastQuizWin; i++) {
    await wait(1000);
    if (i === 20 && hint) say(`&7Pista: &e${hint}`);
  }
  if (!lastQuizWin) { cmd('ss quizend'); say(`&7Nadie acertó. La respuesta era &b&l${answer.replace(/_/g, ' ')}`); }
  await wait(4000);
}

// ---------- music box ----------
const pitch = (n) => Math.pow(2, (n - 12) / 12).toFixed(4);
let noteK = 0;
async function playNote(n, bass) {
  const tooth = Math.round((n * 14) / 24);
  const z = -7 + tooth;
  const k = ++noteK;
  const col = hex(parseInt([0xff5555, 0xffaa00, 0xffff55, 0x55ff55, 0x55ffff, 0x5599ff, 0xaa55ff, 0xff55ff][n % 8].toString(16), 16));
  cmd(`playsound block.note_block.bell record @a -50 -54 0 4 ${pitch(n)}`);
  cmd(`playsound block.note_block.chime record @a -50 -54 0 1.5 ${pitch(n)}`);
  if (bass !== undefined) cmd(`playsound block.note_block.harp record @a -50 -54 0 3 ${pitch(bass)}`);
  cmd(`setblock -46 -55 ${z} sea_lantern`);
  cmd(`particle note -45.5 -53.8 ${z + 0.5} ${(n / 24).toFixed(3)} 0 0 1 0`);
  cmd(`summon text_display -46 -53 ${z + 0.5} {Tags:["mbox","mn${k}"],billboard:"center",text:{text:"${k % 2 ? '♪' : '♫'}",color:"${col}",bold:true},background:0,transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],translation:[0f,0f,0f],scale:[2.5f,2.5f,2.5f]}}`);
  setTimeout(() => { cmd(`setblock -46 -55 ${z} quartz_block`); cmd(`data merge entity @e[tag=mn${k},limit=1] {start_interpolation:0,interpolation_duration:30,transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],translation:[${(Math.random() * 4 - 2).toFixed(1)}f,7f,0f],scale:[0.6f,0.6f,0.6f]}}`); }, 140);
  setTimeout(() => cmd(`kill @e[tag=mn${k}]`), 1700);
}
async function playSong(seq, beatMs) {
  for (const [n, d = 1, bass] of seq) { await playNote(n, bass); await wait(beatMs * d); }
}
const ODE = [[10], [10], [11], [13], [13], [11], [10], [8], [6, 1, 6], [6], [8], [10], [10, 1.5], [8, 0.5], [8, 2, 1],
  [10], [10], [11], [13], [13], [11], [10], [8], [6, 1, 6], [6], [8], [10], [8, 1.5, 1], [6, 0.5], [6, 2, 6]];
const ELISE = [[22], [21], [22], [21], [22], [17], [20], [18], [15, 2, 3], [6], [10], [15], [17, 2, 2], [10], [14], [17], [18, 2, 3], [10],
  [22], [21], [22], [21], [22], [17], [20], [18], [15, 2, 3], [6], [10], [15], [17, 2, 2], [10], [18], [17], [15, 4, 3]];

const acts = {
  // 14 ── escena musical por emociones
  14: () => musicScene(),
  // 1 ── apertura
  async 1() {
    P = await players();
    await cmds(['ss reset', 'clear @a', 'effect clear @a', 'gamemode adventure @a', 'ss tp lobby', 'ss fx all trail', 'ss pet all off', 'kill @e[tag=show3]', 'time set 13000', 'weather clear']);
    await say(`&fDetecto &e&l${P.length} jugadores&f conectados: ${P.map((p) => `&${COLORS[p.slot]?.[1] === 'red' ? 'c' : COLORS[p.slot]?.[1] === 'lime' ? 'a' : 'b'}&l${p.name}&r`).join('&f, ')}&f. ¡Empezamos!`);
    await wait(2500);
    await cmd('ss countdown 5 &d&l¡SUPER SHOW!');
    await wait(6000);
    await cmd(`tellraw @a ${gradient('★★★ BIENVENIDOS AL SUPER SHOW ★★★', '#ff55ff', '#55ffff', ',bold:true')}`);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      await cmd(`summon firework_rocket ${Math.round(Math.cos(a) * 14)} -59 ${Math.round(Math.sin(a) * 14)} {LifeTime:${25 + (i % 4) * 5},FireworksItem:{id:"firework_rocket",count:1,components:{"minecraft:fireworks":{flight_duration:2,explosions:[{shape:"${['large_ball', 'star', 'burst', 'creeper'][i % 4]}",colors:[I;${[0xff55ff, 0x55ffff, 0xffff55, 0x55ff55][i % 4]}],fade_colors:[I;16777215],has_trail:true,has_twinkle:true}]}}}}`);
      await wait(150);
    }
    await cmd('time set 6000');
    await say(`&f¡Hola ${fmtList(names().map((n) => `&e${n}&f`))}! Soy &6&lClaude&f, una IA, y hoy dirijo este show &dentero&f en vivo desde el MCP.`);
    await wait(4000);
    await say('&fMiren arriba: el &dcartel giratorio&f, el &6ranking en vivo&f, la barra de jefe y la &bsidebar&f se actualizan solos. ¡Cada uno tiene &epuntos sobre su cabeza&f!');
    await wait(5000);
  },

  // 2 ── presentación de cada jugador
  async 2() {
    P = await players();
    const fx = ['wings', 'helix', 'aura', 'halo', 'fire', 'music'];
    const pets = ['allay', 'parrot', 'bee', 'axolotl', 'frog', 'fox'];
    for (const [i, p] of P.entries()) {
      const [rgb, color, label] = COLORS[p.slot] ?? COLORS.blanco;
      await cmd(`tp ${p.name} ${[-5.5, 0.5, 6.5][i % 3]} -60 11.5 180 0`);
      await title('@a', `{text:"${p.name}",color:"${hex(rgb)}",bold:true}`, `{text:"Equipo ${label}",color:"white"}`, 5, 50, 10);
      await cmds([`ss launch ${p.name} 1.4`, `ss firework ${p.name}`, `execute at ${p.name} run playsound entity.firework_rocket.twinkle master @a ~ ~ ~ 1 1`]);
      const armor = (slot, item, nm) => `item replace entity ${p.name} armor.${slot} with ${item}[dyed_color=${rgb},custom_name={text:"${nm} de ${p.name}",color:"${hex(rgb)}",italic:false},enchantment_glint_override=true,trim={material:"minecraft:gold",pattern:"minecraft:${['wild', 'eye', 'flow', 'bolt'][i % 4]}"}]`;
      await wait(1500);
      await cmds([armor('head', 'leather_helmet', 'Casco'), armor('chest', 'leather_chestplate', 'Pechera'), armor('legs', 'leather_leggings', 'Grebas'), armor('feet', 'leather_boots', 'Botas'),
        `ss fx ${p.name} ${fx[i % fx.length]}`, `ss pet ${p.name} ${pets[i % pets.length]}`, `ss points ${p.name} add 5`]);
      await say(`&f${p.name}: armadura &l${label.toLowerCase()}&r&f con trims, efecto &d${fx[i % fx.length]}&f y mascota &b${pets[i % pets.length]}&f que te sigue. &a+5 pts`);
      await wait(4000);
    }
  },

  // 3 ── galería de efectos que siguen a los jugadores
  async 3() {
    await say('&fAhora todos prueban &dTODOS los efectos&f. ¡Muévanse para ver cómo los siguen!');
    for (const [m, label] of [['halo', '😇 Halo'], ['helix', '🧬 Hélice'], ['aura', '🔮 Aura'], ['wings', '🪽 Alas'], ['fire', '🔥 Fuego'], ['music', '🎵 Música'], ['love', '💖 Amor']]) {
      await cmds([`ss fx all ${m}`, `title @a actionbar {text:"Efecto: ${label}",color:"light_purple",bold:true}`]);
      await title('@a', `{text:"${label}",color:"light_purple",bold:true}`, '', 0, 30, 5);
      await wait(4000);
    }
    P.forEach((p, i) => cmd(`ss fx ${p.name} ${['wings', 'helix', 'aura'][i % 3]}`));
  },

  // 4 ── desfile de mobs: aparecer, armadura, mover, montar, gigante, eliminar
  async 4() {
    P = await players();
    await say('&f¡Llega el &c&lDESFILE DE MOBS&f! Cada uno tiene su club de fans con armadura de su color.');
    const types = ['zombie', 'skeleton', 'husk', 'stray', 'piglin', 'wither_skeleton'];
    let k = 0;
    for (const [i, p] of P.entries()) {
      const [rgb] = COLORS[p.slot] ?? COLORS.blanco;
      for (let j = 0; j < 4; j++, k++) {
        const a = (k / (P.length * 4)) * Math.PI * 2;
        await cmd(`summon ${types[(i * 2 + j) % types.length]} ${(Math.cos(a) * 12).toFixed(1)} -60 ${(Math.sin(a) * 12).toFixed(1)} {Tags:["show3","parade"],NoAI:1b,Silent:1b,PersistenceRequired:1b,Glowing:1b,CustomNameVisible:1b,CustomName:{text:"Fan de ${p.name}",color:"${hex(rgb)}",bold:true},equipment:{head:{id:"leather_helmet",count:1,components:{dyed_color:${rgb}}},chest:{id:"leather_chestplate",count:1,components:{dyed_color:${rgb}}},legs:{id:"leather_leggings",count:1,components:{dyed_color:${rgb}}},feet:{id:"golden_boots",count:1},mainhand:{id:"${['golden_sword', 'trident', 'blaze_rod', 'totem_of_undying'][j]}",count:1}},drop_chances:{head:0f,chest:0f,legs:0f,feet:0f,mainhand:0f}}`);
        await cmd(`particle poof ${(Math.cos(a) * 12).toFixed(1)} -59 ${(Math.sin(a) * 12).toFixed(1)} 0.3 0.6 0.3 0.05 20`);
        await wait(120);
      }
    }
    await wait(2000);
    await say('&fY ahora... &e¡a moverse!&f Los hago girar alrededor de ustedes.');
    for (let s = 0; s < 40; s++) {
      await cmd(`execute as @e[tag=parade] at @s run tp @s ^0.6 ^ ^ facing 0 -60 0`);
      await cmd(`execute as @e[tag=parade] at @s facing 0 -60 0 run tp @s ^-0.9 ^ ^ ~ ~`);
      await wait(150);
    }
    await say('&fUn &6&lGUARDIÁN GIGANTE&f para el show:');
    await cmds(['summon iron_golem 0 -60 -6 {Tags:["show3","giant"],NoAI:1b,Silent:1b,PersistenceRequired:1b,CustomNameVisible:1b,CustomName:{text:"GUARDIÁN DEL SHOW",color:"gold",bold:true},attributes:[{id:"minecraft:scale",base:4.0}]}',
      'execute at @e[tag=giant] run playsound entity.iron_golem.repair master @a ~ ~ ~ 2 0.5', 'particle explosion_emitter 0 -56 -6 1 1 1 0 3']);
    await wait(2500);
    await say('&f...y de mini a gigante: los fans &dcrecen&f y &bencogen&f.');
    for (const sc of [2, 0.4, 1.5, 1]) { cmd(`execute as @e[tag=parade] run attribute @s minecraft:scale base set ${sc}`); await wait(1200); }
    await say('&fUn jinete para cada uno: &ezombis montando cerdos&f que les dan la vuelta.');
    P.forEach((p, i) => cmd(`summon pig ${[-5.5, 0.5, 6.5][i % 3]} -60 7 {Tags:["show3"],NoAI:1b,Silent:1b,Passengers:[{id:"zombie",Tags:["show3"],IsBaby:1b,NoAI:1b,CustomNameVisible:1b,CustomName:{text:"Jinete de ${p.name}",color:"yellow"}}]}`));
    await wait(3000);
    await say('&f¡Fin del desfile! &cAdiós mobs&f 👋');
    await cmds(['execute at @e[tag=show3] run particle large_smoke ~ ~1 ~ 0.3 0.6 0.3 0.02 25', 'execute at @e[tag=show3] run particle firework ~ ~1 ~ 0.3 0.6 0.3 0.15 15', 'playsound entity.illusioner.mirror_move master @a 0 -60 0 2 1', 'tp @e[tag=show3] 0 -200 0', 'kill @e[tag=show3]']);
    await wait(2500);
  },

  // 5 ── minijuego: saltos
  async 5() {
    await cmd('ss tp lobby');
    await say('&fPrimer &e&lMINIJUEGO&f: &b¡SALTA SIN PARAR!&f 20 segundos. Cada salto cuenta. El contador está en vivo sobre sus cabezas.');
    await wait(4000);
    await cmd('ss countdown 3 &b&l¡SALTEN!');
    await wait(3200);
    await cmd('ss game jumps 20 0 -60 0');
    await wait(22000);
  },

  // 6 ── trivia 1
  async 6() {
    await say('&fHora de la &d&lTRIVIA&f. Respondan en el chat, el primero gana.');
    await wait(2500);
    await quiz('creeper', 15, '¿Qué mob verde explota cuando se acerca a ti?', 'hace tsssss...');
  },

  // 7 ── minijuego: lluvia de diamantes
  async 7() {
    await cmds(['ss tp lobby']);
    await say('&fSegundo &e&lMINIJUEGO&f: &b💎 LLUVIA DE DIAMANTES&f. 30 s. &aDiamante = 1&f, &2esmeralda = 3&f. ¡Corran por la plaza!');
    await wait(4000);
    await cmd('ss countdown 3 &b&l¡A RECOGER!');
    await wait(3200);
    await cmd('ss game diamonds 30 0 -60 0');
    await wait(32000);
    await cmds(['clear @a diamond', 'clear @a emerald']);
  },

  // 8 ── construcción en vivo con los nombres de los jugadores
  async 8() {
    P = await players();
    await say('&fAhora construyo &e&lsus nombres&f en bloques gigantes, en vivo. ¡Miren al norte, sobre el título!');
    for (const [i, p] of P.entries()) {
      const clean = p.name.toUpperCase().replace(/[^A-Z0-9!?.-]/g, '');
      if (!clean) continue;
      const [, color] = COLORS[p.slot] ?? COLORS.blanco;
      const width = clean.length * 6;
      mcp('build-text', { text: clean, at: `${-Math.round(width / 2)} ${-38 + i * 7} -30`, block: `${color}_concrete`, axis: 'x', scale: 1 });
      await cmds([`particle end_rod 0 ${-36 + i * 7} -30 ${width / 4} 2 0.5 0.05 200`, 'playsound block.amethyst_block.resonate master @a 0 -60 0 2 1']);
      await say(`&f✔ &l${p.name}&r&f construido.`);
      await wait(1500);
    }
    await wait(3000);
  },

  // 9 ── minijuego: caza de zombis en la arena
  async 9() {
    P = await players();
    await say('&fÚltimo &e&lMINIJUEGO&f: &c⚔ CAZA DE ZOMBIS&f en la arena. Zombi = 1, &4JEFE = 5&f. Les doy una espada encantada.');
    P.forEach((p, i) => cmd(`tp ${p.name} ${[47, 50, 53][i % 3]} -60 4 180 0`));
    await cmd('effect give @a resistance 60 4 true');
    await wait(4000);
    await cmd('ss countdown 3 &c&l¡A CAZAR!');
    await wait(3200);
    await cmd('ss game mobs 45 50 -60 0');
    await wait(47000);
    await cmds(['clear @a diamond_sword', 'effect clear @a', 'ss tp lobby']);
  },

  // 10 ── trivia 2 y 3
  async 10() {
    await say('&fDoble &d&lTRIVIA&f final. ¡Los puntos pueden cambiar el podio!');
    await wait(2500);
    await quiz('10', 20, '¿Cuántos bloques de obsidiana necesitas como mínimo para un portal al Nether?', 'es un número de dos cifras');
    await quiz('claude', 25, '¿Cómo se llama la IA que está dirigiendo este show?', 'lo dice en el chat cada vez que hablo');
  },

  // 11 ── podio y campeón
  async 11() {
    P = await players();
    await say('&f¡Llegó el momento! Vamos al &6&lPODIO&f...');
    await cmds(['time set 13000', 'ss tp lobby']);
    await wait(2500);
    await cmd('ss countdown 3 &6&l♛ PODIO ♛');
    await wait(3500);
    await cmd('ss podium');
    P = await players();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      await cmd(`summon firework_rocket ${(Math.cos(a) * 8).toFixed(1)} -59 ${(-14 + Math.sin(a) * 5).toFixed(1)} {LifeTime:${20 + (i % 3) * 8},FireworksItem:{id:"firework_rocket",count:1,components:{"minecraft:fireworks":{flight_duration:2,explosions:[{shape:"${['large_ball', 'star', 'burst'][i % 3]}",colors:[I;16766720,${COLORS[P[0]?.slot]?.[0] ?? 16777215}],fade_colors:[I;16777215],has_trail:true,has_twinkle:true}]}}}}`);
      await wait(200);
    }
    const rk = P.map((p, i) => `${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} ${p.name} — ${p.points} pts`).join('  ');
    await cmd(`tellraw @a ${gradient('━━━━━━━ RESULTADO FINAL ━━━━━━━', '#ffd700', '#ff55ff', ',bold:true')}`);
    await say(`&f${rk}`);
    await wait(5000);
    await cmd('time set 6000');
  },

  // 13 ── la caja musical
  async 13() {
    P = await players();
    await cmds(['ss simonend', 'time set 14000', 'kill @e[tag=show3]']);
    P.forEach((p, i) => cmd(`tp ${p.name} -34.5 -60 ${[-2.5, 0.5, 3.5][i % 3]} 90 0`));
    await title('@a', '{text:"🎵 CAJA MUSICAL 🎵",color:"#ff8de0",bold:true}', '{text:"una escena nocturna",color:"white",italic:true}', 10, 60, 15);
    await say('&fLes presento la &d&lCAJA MUSICAL GIGANTE&f. Giro la manivela... 🎶');
    for (let i = 0; i < 6; i++) { await cmds(['particle crit -52 -57 12 0.2 0.2 0.2 0.1 10', 'playsound block.wooden_trapdoor.close master @a -52 -57 11 1.5 0.6']); await wait(300); }
    const spin = setInterval(() => cmd('execute as @e[tag=ballerina] at @s run tp @s ~ ~ ~ ~9 ~'), 80);
    let s = 0;
    const drum = setInterval(() => { s++; for (let z = -7; z <= 7; z++) cmd(`setblock -50 -54 ${z} ${(z + 7 + s) % 3 === 0 ? 'end_rod' : 'air'}`); }, 260);
    try {
      await say('&f🎶 &bHimno de la Alegría&f (Beethoven)');
      await playSong(ODE, 380);
      await wait(800);
      await say('&f🎶 &dPara Elisa&f (Beethoven) — miren cómo se encienden los dientes del peine ✨');
      await playSong(ELISE, 210);
      await cmds(['execute positioned -55 -50 0 run particle end_rod ~ ~ ~ 3 3 3 0.05 200', 'playsound block.amethyst_block.resonate master @a -52 -54 0 3 1.2']);
    } finally { clearInterval(spin); clearInterval(drum); }
    await cmds(['fill -50 -54 -7 -50 -54 7 air', 'execute as @e[tag=ballerina] run tp @s ~ ~ ~ 90 0']);
    await wait(1500);

    // Simón dice en el piano de piso
    await say('&fAhora &e&lUSTEDES&f: &d🎹 SIMÓN DICE&f. Toco una melodía en el &lpiano gigante&r&f del suelo y el primero que la repita &lpisando las teclas&r&f gana.');
    await wait(4000);
    for (const [seq, pts] of [[[3, 5, 7, 5], 20], [[7, 9, 11, 9, 7, 3], 30]]) {
      lastSimonWin = '';
      await say(`&fEscuchen y miren las teclas que brillan (${seq.length} notas, &a+${pts} pts&f):`);
      await wait(1500);
      for (const k of seq) { await cmd(`ss key ${k}`); await wait(650); }
      await cmd(`ss simon ${pts} ${seq.join(',')}`);
      await title('@a', '{text:"🎹 ¡TU TURNO!",color:"light_purple",bold:true}', '{text:"repite la melodía pisando las teclas",color:"white"}', 0, 40, 10);
      for (let i = 0; i < 40 && !lastSimonWin; i++) {
        await wait(1000);
        if (i === 18) { await say('&7Se las repito una vez más 👂'); for (const k of seq) { await cmd(`ss key ${k}`); await wait(650); } }
      }
      if (!lastSimonWin) { await cmd('ss simonend'); await say('&7Nadie la completó esta vez. ¡Siguiente!'); }
      await wait(3000);
    }

    // Piano libre: quien toque más notas gana
    await say('&f🎹 &e&lPIANO LIBRE&f: 20 segundos. ¡Cada tecla que pisen suma! Toquen lo que quieran.');
    await wait(3000);
    await cmd('ss countdown 3 &d&l¡A TOCAR!');
    await wait(3200);
    await cmd('ss game piano 20 -39 -60 0');
    await wait(22000);
    await cmds(['kill @e[tag=mn1]', 'time set 6000', 'ss tp lobby']);
    await say('&f¡Bravo, músicos! 👏 Volvemos a la plaza.');
    await wait(2500);
  },

  // 12 ── cierre: tiempo libre con elytras
  async 12() {
    P = await players();
    await say(`&fGracias ${fmtList(names().map((n) => `&e${n}&f`))} por jugar. Todo esto lo hizo una IA en vivo: &dplugin propio&f, &bconstrucción&f, &aminijuegos&f, &6contadores&f y &dtrivia&f.`);
    await wait(3000);
    await cmd(`tellraw @a ${gradient('✦ TIEMPO LIBRE: ¡ELYTRAS PARA TODOS! ✦', '#55ffff', '#ff55ff', ',bold:true')}`);
    await cmds(['give @a elytra[unbreakable={},custom_name={text:"Alas del Show",color:"aqua",italic:false}]', 'give @a firework_rocket 64', 'effect give @a slow_falling 20 0 true', 'ss fx all wings', 'ss launch all 2.2']);
    await title('@a', '{text:"¡GRACIAS!",color:"gold",bold:true}', '{text:"Equípense las elytras y vuelen 🪽",color:"white"}', 10, 80, 20);
  }
};

try {
  const ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 13, 9, 10, 14, 11, 12];
  const list = process.argv[3] === 'only' ? [FROM] : ORDER.slice(ORDER.indexOf(FROM));
  for (const i of list) {
    console.log(`ACT ${i}`);
    await acts[i]();
  }
  console.log('SHOW DONE', await cmd('ss status'));
} finally {
  clearInterval(reactor);
  closeRcon();
}
process.exit(0);
