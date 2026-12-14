// Shared helpers: one persistent RCON connection (the MCP's own client) and the arena geometry.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SERVER = process.env.SERVER ?? path.join(ROOT, 'server');
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const dist = (f) => import(new URL(`file:///${path.join(ROOT, 'dist', f).replace(/\\/g, '/')}`));

const { RconClient } = await dist('admin/rcon.js');
const props = Object.fromEntries(fs.readFileSync(path.join(SERVER, 'server.properties'), 'utf8').split(/\r?\n/)
  .filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const rcon = new RconClient('127.0.0.1', Number(props['rcon.port'] || 25575), props['rcon.password'] ?? '', 8000);
const BAD = /Unknown or incomplete|Incorrect argument|Invalid|Expected |Malformed|<--\[HERE\]/;
export let errors = 0;
export async function cmd(c) {
  try {
    const out = await rcon.send(c);
    if (BAD.test(out)) { errors++; console.log('CMD-ERROR', c.slice(0, 160), '\n   ', out.replace(/\n/g, ' ').slice(0, 240)); }
    return out;
  } catch (e) {
    errors++;
    console.log('CMD-FAIL', c.slice(0, 120), String(e.message ?? e));
    return '';
  }
}
export const closeRcon = () => rcon.close();
export const music = () => dist('admin/music.js');

/**
 * The arena sits on the Empire State Building's main roof (320 m) of the imported map (map-import name "nyc").
 * Falls back to ARENA="x y z" (floor block) if there is no map.
 */
export function arena() {
  if (process.env.ARENA) {
    const [x, y, z] = process.env.ARENA.split(/\s+/).map(Number);
    return { x, z, floor: y, spireTop: y + 60 };
  }
  const map = JSON.parse(fs.readFileSync(path.join(SERVER, 'maps', 'nyc.json'), 'utf8'));
  const esb = map.landmarks.find((l) => l.name === 'Empire State Building');
  if (!esb) throw new Error('Empire State Building not in maps/nyc.json. Import Midtown first (see README).');
  const groundY = map.at[1];
  return { x: esb.top.x, z: esb.top.z, floor: groundY + Math.round(320 * map.scale) - 1, spireTop: esb.top.y };
}

/** Points on a circle around the arena center, at standing height. */
export function ring(a, radius, n, y = a.floor + 1, phase = 0) {
  return Array.from({ length: n }, (_, i) => {
    const ang = phase + (i / n) * Math.PI * 2;
    return { x: Math.round(a.x + Math.cos(ang) * radius), y, z: Math.round(a.z + Math.sin(ang) * radius) };
  });
}
