// Full dress rehearsal: 3 bots join, then show3.mjs runs every act; bots answer trivia, jump, chat and fight.
import { spawn } from 'node:child_process';
import { wait } from './ss-lib.mjs';
const mineflayer = (await import('mineflayer')).default;
const answers = [['mob verde', 'creo que es el creeper'], ['obsidiana', 'son 10'], ['IA', 'claude!']];
const mk = (name) => new Promise((r) => {
  const b = mineflayer.createBot({ host: 'localhost', port: 25565, username: name, auth: 'offline', version: '1.21.11' });
  b.on('error', () => undefined);
  b.on('messagestr', (m) => {
    const a = answers.find(([k]) => m.includes(k) && m.includes('?'));
    if (a && name === 'ShowBotB') setTimeout(() => b.chat(a[1]), 2500);
    if (m.includes('SALTEN')) { b.setControlState('jump', true); setTimeout(() => b.setControlState('jump', false), 21000); }
  });
  b.once('spawn', () => r(b));
});
const bots = [];
for (const n of ['ShowBotA', 'ShowBotB', 'ShowBotC']) { bots.push(await mk(n)); await wait(1200); }
await wait(3000);
const fight = setInterval(() => {
  for (const b of bots) {
    const z = b.nearestEntity((e) => e.name === 'zombie' && e.position.distanceTo(b.entity.position) < 4.5);
    if (z) { b.lookAt(z.position.offset(0, 1.5, 0), true); b.attack(z); }
  }
}, 300);
setTimeout(() => bots[0].chat('gg esto es increible'), 20000);
setTimeout(() => bots[2].chat('jajaja hola claude'), 45000);
const show = spawn(process.execPath, ['show3.mjs', process.argv[2] ?? '1'], { stdio: ['ignore', 'pipe', 'inherit'] });
show.stdout.on('data', (d) => process.stdout.write(d));
await new Promise((r) => show.on('exit', r));
clearInterval(fight);
await wait(2000);
for (const b of bots) b.quit();
await wait(1000);
process.exit(0);
