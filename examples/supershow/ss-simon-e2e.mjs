import fs from 'node:fs';
import { cmd, wait, ROOT, SERVER, closeRcon } from './ss-lib.mjs';
const mineflayer = (await import('mineflayer')).default;
const LOG = `${SERVER}/logs/latest.log`; const from = fs.statSync(LOG).size;
const b = await new Promise((r) => { const x = mineflayer.createBot({ host: 'localhost', port: 25565, username: 'ShowBotB', auth: 'offline', version: '1.21.11' }); x.on('error', () => {}); x.once('spawn', () => r(x)); });
await wait(2500);
const step = async (k) => {
  await cmd(`tp ShowBotB -35.5 -60 ${-7 + k + 0.5} 90 0`); await wait(400);
  await b.look(Math.PI / 2, 0, true); b.setControlState('forward', true); await wait(700); b.setControlState('forward', false); await wait(300);
};
await cmd('ss simon 20 3,5,7,5');
for (const k of [3, 9]) await step(k);           // wrong note: must restart
for (const k of [3, 5, 7, 5]) await step(k);     // correct melody
await wait(800);
await cmd('ss game piano 6 -39 -60 0');
for (const k of [0, 4, 8, 12, 2]) await step(k);
await wait(5000);
const log = fs.readFileSync(LOG, 'utf8').slice(from);
console.log('notes:', (log.match(/SUPERSHOW PIANO ShowBotB/g) ?? []).length);
console.log((log.match(/SUPERSHOW (SIMON WIN|RESULT piano).*/g) ?? ['NO RESULT']).join('\n'));
b.quit(); await wait(800); await cmd('ss reset'); closeRcon(); process.exit(0);
