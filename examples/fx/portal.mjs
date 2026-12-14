// Particle portal as a datapack: every animation frame is one function, so a show plays it with ONE command
// per frame (`execute positioned X Y Z run function mcp_fx:<name>/f<i>`) instead of hundreds of RCON calls.
// Frames use ~ coordinates, so the same portal works anywhere and in any world.
//
//   import { writePortalPack, portalCues } from './portal.mjs';
//   writePortalPack(worldDir, { name: 'portal_floor', orient: 'floor', radius: 5 });
//   cues = portalCues({ x, y, z }, { name: 'portal_floor', at: 3000 })   // [{ t, cmd }], t in ms
//
// Timeline at 10 frames/s (frame = 100 ms): 0-14 opens (radius grows, crackle), 15-49 open (spins, beam),
// 50-59 closes. Plus <name>/boom: burst for when something comes out.
import fs from 'node:fs';
import path from 'node:path';

export const FRAMES = 60;
export const OPEN_AT = 15;   // frame where the portal is fully open (use it to time the boss)
export const CLOSE_AT = 50;  // frame where it starts closing

const f2 = (n) => Number(n.toFixed(2));

/** Commands for one frame. orient 'floor' = ring lying on the ground; 'wall' = upright ring facing ±z. */
function frame(i, { orient = 'floor', radius = 5, colorA = [0.55, 0.1, 1.0], colorB = [0.1, 0.55, 1.0] }) {
  const out = [];
  const open = i < OPEN_AT ? i / OPEN_AT : i < CLOSE_AT ? 1 : Math.max(0, 1 - (i - CLOSE_AT) / (FRAMES - CLOSE_AT));
  const r = Math.max(0.3, radius * (open ** 0.7));
  const spin = i * 0.22;
  // point on the ring plane: (a = along ring, b = radius) -> ~dx ~dy ~dz
  const at = (ang, rad, lift = 0) => {
    const u = Math.cos(ang) * rad; const v = Math.sin(ang) * rad;
    return orient === 'floor' ? `~${f2(u)} ~${f2(0.15 + lift)} ~${f2(v)}` : `~${f2(u)} ~${f2(radius + v)} ~${f2(lift)}`;
  };
  // rim: colour-shifting dust ring
  const N = Math.round(18 + 22 * open);
  for (let k = 0; k < N; k++) {
    const ang = spin + (k / N) * Math.PI * 2;
    const t = (Math.sin(ang * 2 + i * 0.3) + 1) / 2;
    const c = colorA.map((a, j) => f2(a + (colorB[j] - a) * t));
    out.push(`particle dust{color:[${c.join(',')}],scale:${f2(1.6 + open)}} ${at(ang, r)} 0 0 0 0 1 force`);
  }
  // swirl: three spiral arms of portal particles pulled to the centre
  for (let arm = 0; arm < 3; arm++) for (let s = 1; s <= 4; s++) {
    const ang = -spin * 1.6 + arm * (Math.PI * 2 / 3) + s * 0.5;
    out.push(`particle reverse_portal ${at(ang, r * s / 5)} 0.1 0.1 0.1 0.02 3 force`);
  }
  // crackle on the rim while it opens and closes
  if (i < OPEN_AT + 4 || i >= CLOSE_AT) out.push(`particle electric_spark ${at(spin * 3, r)} 0.4 0.4 0.4 0.2 8 force`);
  // beam while open
  if (i >= OPEN_AT && i < CLOSE_AT && i % 2 === 0) {
    out.push(orient === 'floor'
      ? 'particle end_rod ~ ~1 ~ 0.3 4 0.3 0.01 14 force'
      : `particle end_rod ~ ~${radius} ~ ${f2(radius / 3)} ${f2(radius / 3)} 0.2 0.01 14 force`);
  }
  if (i >= OPEN_AT && i < CLOSE_AT && i % 5 === 0) out.push(`particle portal ${at(0, 0)} ${f2(r / 2)} 0.5 ${f2(r / 2)} 1 60 force`);
  // sounds
  const snd = { 0: 'block.beacon.activate master @a ~ ~ ~ 4 0.5', 4: 'entity.warden.sonic_charge master @a ~ ~ ~ 4 0.6', [OPEN_AT]: 'block.end_portal.spawn master @a ~ ~ ~ 3 0.8', 30: 'block.portal.ambient master @a ~ ~ ~ 4 0.5', [CLOSE_AT]: 'block.beacon.deactivate master @a ~ ~ ~ 4 0.5' }[i];
  if (snd) out.push(`playsound ${snd}`);
  return out;
}

function boom({ orient = 'floor', radius = 5 }) {
  const c = orient === 'floor' ? '~ ~1 ~' : `~ ~${radius} ~`;
  return [
    `particle sonic_boom ${c} 0 0 0 0 1 force`,
    `particle explosion_emitter ${c} 0 0 0 0 1 force`,
    `particle flash{color:[0.7,0.4,1.0,1.0]} ${c} 0 0 0 0 1 force`,
    `particle reverse_portal ${c} ${radius / 2} 1 ${radius / 2} 0.6 300 force`,
    `playsound entity.warden.sonic_boom master @a ${c} 4 0.7`,
    `playsound entity.lightning_bolt.thunder master @a ${c} 4 0.8`,
  ];
}

/** Write the portal frames into <world>/datapacks/mcp_fx. Run `reload` (or restart) afterwards. */
export function writePortalPack(worldDir, opts = {}) {
  const name = opts.name ?? `portal_${opts.orient ?? 'floor'}`;
  const root = path.join(worldDir, 'datapacks', 'mcp_fx');
  const dir = path.join(root, 'data', 'mcp_fx', 'function', name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, 'pack.mcmeta'), JSON.stringify({ pack: { description: 'MCP effects (portals)', min_format: [94, 1], max_format: [94, 1] } }));
  let count = 0;
  for (let i = 0; i < FRAMES; i++) { const cmds = frame(i, opts); count += cmds.length; fs.writeFileSync(path.join(dir, `f${i}.mcfunction`), cmds.join('\n') + '\n'); }
  fs.writeFileSync(path.join(dir, 'boom.mcfunction'), boom(opts).join('\n') + '\n');
  return { name, frames: FRAMES, commands: count };
}

/** Timed cues to play a portal at a position: one function call every 100 ms starting at `at` ms. */
export function portalCues({ x, y, z }, { name = 'portal_floor', at = 0, world } = {}) {
  const pos = `${world ? `in ${world} ` : ''}positioned ${x} ${y} ${z}`;
  const cues = [];
  for (let i = 0; i < FRAMES; i++) cues.push({ t: at + i * 100, cmd: `execute ${pos} run function mcp_fx:${name}/f${i}` });
  return cues;
}

export const boomCue = ({ x, y, z }, { name = 'portal_floor', at = 0 } = {}) => ({ t: at, cmd: `execute positioned ${x} ${y} ${z} run function mcp_fx:${name}/boom` });
