import fs from 'node:fs';
import { cmd, wait, ROOT, SERVER, closeRcon } from './ss-lib.mjs';
const mineflayer = (await import('mineflayer')).default;
const LOG = `${SERVER}/logs/latest.log`; const from = fs.statSync(LOG).size;
const mk = (n) => new Promise((r) => { const b = mineflayer.createBot({ host: 'localhost', port: 25565, username: n, auth: 'offline', version: '1.21.11' }); b.on('error', () => {}); b.once('spawn', () => r(b)); });
const bots = []; for (const n of ['ShowBotA', 'ShowBotB', 'ShowBotC']) { bots.push(await mk(n)); await wait(1200); }
await wait(2000);
let fighting = false;
bots[0].on('messagestr', (m) => { if (m.includes('GOLPÉENLO')) { fighting = true; ['ShowBotA', 'ShowBotB', 'ShowBotC'].forEach((n, i) => cmd(`tp ${n} ${-2 + i * 2} -60 -2.5 180 0`)); } });
const fight = setInterval(() => { if (!fighting) return; for (const b of bots) { const z = b.nearestEntity((e) => e.name === 'wither_skeleton'); if (z) { b.lookAt(z.position.offset(0, 3, 0), true); b.attack(z); } } }, 650);
const t0 = Date.now();
const { musicScene } = await import('./musicscene.mjs');
await musicScene();
clearInterval(fight);
const log = fs.readFileSync(LOG, 'utf8').slice(from);
console.log('duration s', Math.round((Date.now() - t0) / 1000));
console.log('boss killed by players:', /SEÑOR DEL JUICIO.*died.*slain by/.test(log), (log.match(/SEÑOR DEL JUICIO.*died: .*/) ?? [''])[0].slice(-80));
for (const b of bots) b.quit(); await wait(800); closeRcon(); process.exit(0);
