// Plays the "torre-heroica" scene live over one persistent RCON connection (same engine as music-play).
// Usage: node examples/torre-heroica/show.mjs            (the real show, for the players online)
//        node examples/torre-heroica/show.mjs --scene <name>  (any scene in music/scenes)
//        node examples/torre-heroica/show.mjs --bots 2   (rehearsal: bots join, fight, and the log is checked)
import fs from 'node:fs';
import path from 'node:path';
import { cmd, closeRcon, music, SERVER, wait, errors } from './lib.mjs';

const { arrange, MusicPlayer } = await music();
const sceneArg = process.argv.indexOf('--scene');
const sceneName = sceneArg > 0 ? process.argv[sceneArg + 1] : 'torre-heroica';
const scene = JSON.parse(fs.readFileSync(path.join(SERVER, 'music', 'scenes', `${sceneName}.json`), 'utf8'));
const songsDir = path.join(SERVER, 'music', 'songs');
const song = fs.readdirSync(songsDir).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(fs.readFileSync(path.join(songsDir, f), 'utf8'))).find((x) => x.name === scene.song);
if (!song) throw new Error(`Song "${scene.song}" not found in music/songs (run compose.mjs or music-import)`);
const botsArg = process.argv.indexOf('--bots');
const nBots = botsArg > 0 ? Number(process.argv[botsArg + 1] ?? 2) : 0;

const bots = [];
if (nBots) {
  const mineflayer = (await import('mineflayer')).default;
  const port = Number(/server-port=(\d+)/.exec(fs.readFileSync(path.join(SERVER, 'server.properties'), 'utf8'))?.[1] ?? 25565);
  for (let i = 0; i < nBots; i++) {
    bots.push(await new Promise((resolve, reject) => {
      const b = mineflayer.createBot({ host: '127.0.0.1', port, username: `Heroe${i + 1}`, auth: 'offline', version: '1.21.11' });
      b.once('spawn', () => resolve(b));
      b.once('error', reject);
    }));
    await wait(1000);
  }
  // simple AI: look at and hit the nearest show mob within reach
  setInterval(() => {
    for (const b of bots) {
      const e = b.nearestEntity((x) => ['zombie', 'skeleton', 'wither_skeleton'].includes(x.name) && x.position.distanceTo(b.entity.position) < 5);
      if (e) { b.lookAt(e.position.offset(0, e.height * 0.8, 0), true); b.attack(e); }
    }
  }, 600).unref();
}

const logFile = path.join(SERVER, 'logs', 'latest.log');
const logFrom = fs.statSync(logFile).size;
const version = /"name"\s*:\s*"([\d.]+)"/.exec(fs.readFileSync(path.join(SERVER, 'version_history.json'), 'utf8'))?.[1] ?? '1.21.11';
const events = arrange(song, scene);
const player = new MusicPlayer(cmd, (level, msg) => console.log(`[music:${level}] ${msg}`));
console.log(`▶ ${song.name}: ${events.length} sonidos, ${scene.cues.length} cues, ${(song.durationMs / 1000).toFixed(1)} s`);
const t0 = Date.now();
const pb = player.play(song.name, events, { ...scene, version });
await pb.done;
console.log(`■ Terminó en ${((Date.now() - t0) / 1000).toFixed(1)} s. Comandos con error: ${errors}.`);

if (nBots) {
  const log = fs.readFileSync(logFile, 'utf8').slice(logFrom);
  const kills = (log.match(/(Zombi de Netherite|Esqueleto Espadachín|Señor de la Torre|Chitauri|Líder Chitauri)'?.*? (was slain by|died)/g) ?? []).length;
  console.log(`Mobs derrotados en el log: ${kills}. Jefe derrotado por un héroe: ${/Señor de la Torre was slain by Heroe/.test(log)}.`);
  for (const b of bots) b.quit();
  await wait(800);
}
closeRcon();
process.exit(0);
