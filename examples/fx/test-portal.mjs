#!/usr/bin/env node
// Try the particle portal (and optionally a BetterModel boss coming out of it) in the running server.
//   node examples/fx/test-portal.mjs --at "0 -59 12" [--orient floor|wall] [--radius 5] [--model titan --scale 1 --mob wither_skeleton]
// Needs: a running server with RCON (examples/torre-heroica/lib.mjs reads the connection), and for --model
// the BetterModel plugin plus the ModelCommands addon (/mcpmodel).
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { setTimeout } from 'node:timers';
import { cmd, closeRcon, SERVER, errors } from '../torre-heroica/lib.mjs';
import { writePortalPack, portalCues, boomCue, OPEN_AT } from './portal.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const [x, y, z] = arg('at', '0 -59 12').split(/\s+/).map(Number);
const orient = arg('orient', 'floor'); const radius = Number(arg('radius', 5));
const model = arg('model'); const scale = arg('scale', '1'); const mob = arg('mob', 'wither_skeleton');
const name = `portal_${orient}`;

const level = /^level-name=(.*)$/m.exec(fs.readFileSync(path.join(SERVER, 'server.properties'), 'utf8'))[1].trim();
const info = writePortalPack(path.join(SERVER, level), { orient, radius, name });
console.log(`datapack mcp_fx/${info.name}: ${info.frames} frames, ${info.commands} commands`);
await cmd('reload');
await new Promise((r) => setTimeout(r, 2500));

// fixed UUID so console plugins (/mcpmodel, disguises) can target it
const U = [1347571796, 1, 1937010273, Date.now() % 100000];
const uuidStr = U.map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const cues = portalCues({ x, y, z }, { name });
const openMs = OPEN_AT * 100;
cues.push({ t: openMs + 200, cmd: 'kill @e[tag=fx_test]' });
if (model) {
  const by = orient === 'floor' ? y : y + 1;
  cues.push({ t: openMs + 400, cmd: `summon ${mob} ${x} ${by} ${z} {UUID:[I;${U.join(',')}],Tags:["fx_test"],PersistenceRequired:1b,Silent:1b,NoAI:1b,Rotation:[180f,0f],equipment:{mainhand:{id:"minecraft:air",count:1}}}` });
  cues.push({ t: openMs + 500, cmd: `mcpmodel attach ${model} ${uuidStr} ${scale}` });
  cues.push({ t: openMs + 550, cmd: `mcpmodel anim ${uuidStr} spawn once` });
  cues.push(boomCue({ x, y, z }, { name, at: openMs + 1700 }));
  cues.push({ t: openMs + 2600, cmd: `mcpmodel anim ${uuidStr} roar once` });
  cues.push({ t: openMs + 2600, cmd: `playsound entity.ravager.roar hostile @a ${x} ${by} ${z} 4 0.6` });
  cues.push({ t: openMs + 4800, cmd: `mcpmodel anim ${uuidStr} snap once` });
  cues.push({ t: openMs + 6000, cmd: `data merge entity ${uuidStr} {NoAI:0b}` });
} else {
  cues.push(boomCue({ x, y, z }, { name, at: openMs + 1000 }));
}
cues.sort((a, b) => a.t - b.t);

const t0 = Date.now();
for (const c of cues) {
  const wait = t0 + c.t - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  await cmd(c.cmd);
}
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${cues.length} cues, errors: ${errors}`);
if (model) console.log(`boss uuid ${uuidStr} (tag fx_test). Remove: kill @e[tag=fx_test]`);
closeRcon();
