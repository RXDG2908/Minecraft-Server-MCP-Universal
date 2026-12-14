#!/usr/bin/env node
// Builds a Blockbench (.bbmodel) humanoid with custom proportions, a painted texture and ready animations,
// for BetterModel (plugins/BetterModel/models). Ideal for bosses with non-Minecraft bodies (giants, brutes, titans).
//
//   node scripts/bbmodel-humanoid.mjs <spec.json> <out.bbmodel> [preview.png]
//
// spec.json (all sizes in pixels, 16 px = 1 block; any field can be left out):
// {
//   "name": "titan",
//   "materials": { "skin": "#7b4f9c", "suit": "#24356e", "gold": "#d4a72c" },
//   "parts": {            // [width, height, depth, material]
//     "foreleg": [6, 8, 6, "gold"], "leg": [6, 8, 6, "suit"], "hip": [16, 5, 8, "gold"],
//     "torso": [20, 14, 10, "suit"], "chest": [21, 8, 11, "gold"], "shoulder": [7, 5, 9, "gold"],
//     "arm": [6, 10, 6, "suit"], "forearm": [7, 10, 7, "gold"], "hand": [6, 4, 6, "skin"],
//     "neck": [6, 2, 6, "skin"], "head": [10, 11, 10, "skin"]
//   },
//   "face": { "eyes": "#e8e8ff", "mouth": "#3a2246", "chin": true },
//   "leftHandGems": ["#ffd23f", "#e63946", "#3a86ff", "#7b2cbf", "#2a9d8f", "#f77f00"]
// }
// Bones: body > hip > torso > h_head, right_arm > right_forearm > right_hand, left_arm > …; hip > right_leg > right_foreleg, …
// Animations: idle, walk (auto-played by BetterModel), attack, roar, snap, spawn (rises from below), death.
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import console from 'node:console';

const [specFile, outFile, previewFile] = process.argv.slice(2);
if (!specFile || !outFile) { console.error('usage: node scripts/bbmodel-humanoid.mjs <spec.json> <out.bbmodel> [preview.png]'); process.exit(1); }
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const M = { skin: '#c69c7b', suit: '#3b5ba5', gold: '#d4a72c', dark: '#2b2b2b', ...spec.materials };
const P = {
  foreleg: [6, 8, 6, 'suit'], leg: [6, 8, 6, 'suit'], hip: [14, 4, 7, 'dark'],
  torso: [16, 12, 8, 'suit'], chest: [0, 0, 0, 'suit'], shoulder: [0, 0, 0, 'suit'],
  arm: [5, 8, 5, 'suit'], forearm: [5, 8, 5, 'suit'], hand: [5, 3, 5, 'skin'],
  neck: [4, 1, 4, 'skin'], head: [8, 8, 8, 'skin'], ...spec.parts,
};
const face = { eyes: '#ffffff', mouth: '#4a2a2a', chin: false, ...spec.face };
const uuid = () => crypto.randomUUID();

// ---- layout (y up, model faces north / -z, its right side is +x) ----
const [flW, flH, flD] = P.foreleg; const [lW, lH] = P.leg; const legTop = flH + lH;
const [hW, hH, hD] = P.hip; const [tW, tH, tD] = P.torso; const tTop = legTop + hH + tH;
const [aW, aH, aD] = P.arm; const [faW, faH, faD] = P.forearm; const [hdW, hdH, hdD] = P.hand;
const [nW, nH, nD] = P.neck; const [heW, heH, heD] = P.head;
const legX = Math.max(lW, flW) / 2 + 0.5; // leg centre offset
const armX = tW / 2 + aW / 2;              // arm centre offset
const box = (cx, y0, cz, w, h, d) => ({ from: [cx - w / 2, y0, cz - d / 2], to: [cx + w / 2, y0 + h, cz + d / 2] });

const groups = {}; // name -> group
const group = (name, origin, parent) => { const g = { name, origin, rotation: [0, 0, 0], uuid: uuid(), children: [], export: true, isOpen: true }; groups[name] = g; (parent ? groups[parent].children : roots).push(g); return g; };
const roots = [];
const elements = [];
const cube = (name, g, b, mat, extra = {}) => { const e = { name, box_uv: false, rescale: false, locked: false, ...b, origin: groups[g].origin, faces: {}, type: 'cube', uuid: uuid(), mat, ...extra }; elements.push(e); groups[g].children.push(e.uuid); return e; };

group('body', [0, 0, 0]);
group('hip', [0, legTop, 0], 'body');
cube('hip', 'hip', box(0, legTop, 0, hW, hH, hD), P.hip[3]);
group('torso', [0, legTop + hH, 0], 'hip');
cube('torso', 'torso', box(0, legTop + hH, 0, tW, tH, tD), P.torso[3]);
if (P.chest[0]) cube('chest', 'torso', box(0, tTop - P.chest[1], 0, P.chest[0], P.chest[1], P.chest[2]), P.chest[3]);
cube('neck', 'torso', box(0, tTop, 0, nW, nH, nD), P.neck[3]);
group('h_head', [0, tTop + nH, 0], 'torso');
cube('head', 'h_head', box(0, tTop + nH, -0.5, heW, heH, heD), P.head[3], { face: true });
for (const [side, sx] of [['right', 1], ['left', -1]]) {
  const shoulderY = tTop - 1;
  group(`${side}_arm`, [sx * armX, shoulderY, 0], 'torso');
  cube(`${side}_arm`, `${side}_arm`, box(sx * armX, shoulderY - aH, 0, aW, aH, aD), P.arm[3]);
  if (P.shoulder[0]) cube(`${side}_shoulder`, `${side}_arm`, box(sx * (armX + 0.5), shoulderY - P.shoulder[1] + 3, 0, P.shoulder[0], P.shoulder[1], P.shoulder[2]), P.shoulder[3]);
  group(`${side}_forearm`, [sx * armX, shoulderY - aH, 0], `${side}_arm`);
  cube(`${side}_forearm`, `${side}_forearm`, box(sx * armX, shoulderY - aH - faH, 0, faW, faH, faD), P.forearm[3]);
  cube(`${side}_hand`, `${side}_forearm`, box(sx * armX, shoulderY - aH - faH - hdH, 0, hdW, hdH, hdD), P.hand[3], side === 'left' && spec.leftHandGems ? { gems: spec.leftHandGems } : {});
  group(`${side}_leg`, [sx * legX, legTop, 0], 'hip');
  cube(`${side}_leg`, `${side}_leg`, box(sx * legX, flH, 0, lW, lH, P.leg[2]), P.leg[3]);
  group(`${side}_foreleg`, [sx * legX, flH, 0], `${side}_leg`);
  cube(`${side}_foreleg`, `${side}_foreleg`, box(sx * legX, 0, -0.5, flW, flH, flD), P.foreleg[3]);
}

// ---- texture atlas: one rectangle per face, shelf-packed ----
const FACES = { north: [0, 1], south: [0, 1], east: [2, 1], west: [2, 1], up: [0, 2], down: [0, 2] };
let TEX = 64; let placed;
const pack = () => {
  let x = 0; let y = 0; let rowH = 0; placed = [];
  for (const e of elements) for (const [f, [a, b]] of Object.entries(FACES)) {
    const w = Math.max(1, Math.ceil(e.to[a] - e.from[a])); const h = Math.max(1, Math.ceil(e.to[b] - e.from[b]));
    if (x + w > TEX) { x = 0; y += rowH; rowH = 0; }
    if (y + h > TEX) return false;
    placed.push({ e, f, x, y, w, h }); x += w; rowH = Math.max(rowH, h);
  }
  return true;
};
while (!pack()) TEX *= 2;
const img = Buffer.alloc(TEX * TEX * 4);
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const set = (x, y, [r, g, b]) => { const o = (y * TEX + x) * 4; img[o] = r; img[o + 1] = g; img[o + 2] = b; img[o + 3] = 255; };
const shade = ([r, g, b], k) => [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const { e, f, x, y, w, h } of placed) {
  const base = hex(M[e.mat] ?? M.suit); const light = { up: 1.12, down: 0.7, north: 1, south: 0.92, east: 0.85, west: 0.85 }[f];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let k = light * (0.94 + rnd() * 0.1);
    if (i === 0 || j === 0 || i === w - 1 || j === h - 1) k *= 0.8;           // outline
    if (e.mat === 'gold' && (j % 4 === 1)) k *= 1.12;                          // plate highlights
    set(x + i, y + j, shade(base, k));
  }
  e.faces[f] = { uv: [x, y, x + (e.to[FACES[f][0]] - e.from[FACES[f][0]]), y + (e.to[FACES[f][1]] - e.from[FACES[f][1]])], texture: 0 };
  if (e.face && f === 'north') { // face: eyes, brow, mouth and chin ridges
    const ey = Math.round(h * 0.42); const ex = Math.max(1, Math.round(w * 0.22));
    for (const cx of [ex, w - 1 - ex]) { set(x + cx, y + ey, hex(face.eyes)); set(x + cx, y + ey - 1, shade(base, 0.6)); }
    for (let i = Math.round(w * 0.3); i < w - Math.round(w * 0.3); i++) set(x + i, y + Math.round(h * 0.72), hex(face.mouth));
    if (face.chin) for (let r = 0; r < 3; r++) for (let i = 2 + r; i < w - 2 - r; i += 2) set(x + i, y + h - 2 - r, shade(base, 0.7));
  }
  if (e.gems && (f === 'north' || f === 'east' || f === 'west')) e.gems.forEach((g, n) => set(x + 1 + (n % Math.max(1, w - 2)), y + 1 + Math.floor(n / Math.max(1, w - 2)), hex(g)));
}
function png(w, h, rgba) {
  const rows = []; for (let y = 0; y < h; y++) rows.push(Buffer.concat([Buffer.from([0]), rgba.subarray(y * w * 4, (y + 1) * w * 4)]));
  const T = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}
const texPng = png(TEX, TEX, img);

// ---- animations ----
const kf = (channel, time, x, y, z, interpolation = 'catmullrom') => ({ channel, data_points: [{ x: String(x), y: String(y), z: String(z) }], uuid: uuid(), time, color: -1, interpolation });
const anim = (name, loop, length, tracks) => {
  const animators = {};
  for (const [bone, keys] of Object.entries(tracks)) animators[groups[bone].uuid] = { name: bone, type: 'bone', keyframes: keys.map((k) => kf(...k)) };
  return { uuid: uuid(), name, loop, override: false, length, snapping: 24, selected: false, anim_time_update: '', blend_weight: '', start_delay: '', loop_delay: '', animators };
};
const R = 'rotation'; const Pn = 'position';
const animations = [
  anim('idle', 'loop', 3, {
    torso: [[R, 0, 0, 0, 0], [R, 1.5, 3, 0, 0], [R, 3, 0, 0, 0]],
    right_arm: [[R, 0, 0, 0, 3], [R, 1.5, -4, 0, 6], [R, 3, 0, 0, 3]],
    left_arm: [[R, 0, 0, 0, -3], [R, 1.5, -4, 0, -6], [R, 3, 0, 0, -3]],
    h_head: [[R, 0, 0, 0, 0], [R, 1.5, -3, 0, 0], [R, 3, 0, 0, 0]],
  }),
  anim('walk', 'loop', 1.2, {
    right_leg: [[R, 0, 25, 0, 0], [R, 0.6, -25, 0, 0], [R, 1.2, 25, 0, 0]],
    left_leg: [[R, 0, -25, 0, 0], [R, 0.6, 25, 0, 0], [R, 1.2, -25, 0, 0]],
    right_foreleg: [[R, 0, 0, 0, 0], [R, 0.3, 20, 0, 0], [R, 0.6, 0, 0, 0], [R, 1.2, 0, 0, 0]],
    left_foreleg: [[R, 0, 0, 0, 0], [R, 0.6, 0, 0, 0], [R, 0.9, 20, 0, 0], [R, 1.2, 0, 0, 0]],
    right_arm: [[R, 0, -20, 0, 4], [R, 0.6, 20, 0, 4], [R, 1.2, -20, 0, 4]],
    left_arm: [[R, 0, 20, 0, -4], [R, 0.6, -20, 0, -4], [R, 1.2, 20, 0, -4]],
    body: [[Pn, 0, 0, 0, 0], [Pn, 0.3, 0, 1, 0], [Pn, 0.6, 0, 0, 0], [Pn, 0.9, 0, 1, 0], [Pn, 1.2, 0, 0, 0]],
  }),
  anim('attack', 'once', 1, {
    right_arm: [[R, 0, 0, 0, 0], [R, 0.35, -160, 0, 10], [R, 0.55, -30, 0, 0], [R, 1, 0, 0, 0]],
    right_forearm: [[R, 0, 0, 0, 0], [R, 0.35, -30, 0, 0], [R, 0.55, 0, 0, 0]],
    torso: [[R, 0, 0, 0, 0], [R, 0.35, -8, 10, 0], [R, 0.55, 15, -5, 0], [R, 1, 0, 0, 0]],
  }),
  anim('roar', 'once', 2, {
    right_arm: [[R, 0, 0, 0, 0], [R, 0.5, -40, 0, 70], [R, 1.6, -40, 0, 75], [R, 2, 0, 0, 0]],
    left_arm: [[R, 0, 0, 0, 0], [R, 0.5, -40, 0, -70], [R, 1.6, -40, 0, -75], [R, 2, 0, 0, 0]],
    torso: [[R, 0, 0, 0, 0], [R, 0.5, -12, 0, 0], [R, 1.6, -14, 0, 0], [R, 2, 0, 0, 0]],
    h_head: [[R, 0, 0, 0, 0], [R, 0.5, -25, 0, 0], [R, 1.6, -25, 0, 0], [R, 2, 0, 0, 0]],
  }),
  anim('snap', 'once', 1.6, {
    left_arm: [[R, 0, 0, 0, 0], [R, 0.4, -95, 15, 0], [R, 1.2, -95, 15, 0], [R, 1.6, 0, 0, 0]],
    left_forearm: [[R, 0, 0, 0, 0], [R, 0.4, -25, 0, 0], [R, 0.8, -25, 0, 0], [R, 0.85, -35, 0, 0], [R, 1.2, -25, 0, 0], [R, 1.6, 0, 0, 0]],
    h_head: [[R, 0, 0, 0, 0], [R, 0.4, 0, -15, 0], [R, 1.2, 0, -15, 0], [R, 1.6, 0, 0, 0]],
  }),
  anim('spawn', 'once', 2, {
    body: [[Pn, 0, 0, -tTop - heH, 0, 'linear'], [Pn, 1.4, 0, 2, 0], [Pn, 2, 0, 0, 0]],
    right_arm: [[R, 0, -170, 0, 0], [R, 1.4, -150, 0, 20], [R, 2, 0, 0, 0]],
    left_arm: [[R, 0, -170, 0, 0], [R, 1.4, -150, 0, -20], [R, 2, 0, 0, 0]],
  }),
  anim('death', 'hold', 2, {
    body: [[R, 0, 0, 0, 0], [R, 0.8, -20, 0, 0], [R, 1.6, 85, 0, 0, 'linear'], [R, 2, 90, 0, 0], [Pn, 0, 0, 0, 0], [Pn, 1.6, 0, 2, 0], [Pn, 2, 0, 0, 0]],
    right_arm: [[R, 0, 0, 0, 0], [R, 1.2, 0, 0, 60]],
    left_arm: [[R, 0, 0, 0, 0], [R, 1.2, 0, 0, -60]],
  }),
];

for (const e of elements) { delete e.mat; delete e.face; delete e.gems; }
const name = spec.name ?? 'humanoid';
const model = {
  meta: { format_version: '4.10', model_format: 'free', box_uv: false },
  name, model_identifier: name, visible_box: [2, 3, 0], variable_placeholders: '', variable_placeholder_buttons: [], timeline_setups: [], unhandled_root_fields: {},
  resolution: { width: TEX, height: TEX },
  elements, outliner: roots,
  textures: [{ path: '', name: `${name}.png`, folder: '', namespace: '', id: '0', width: TEX, height: TEX, uv_width: TEX, uv_height: TEX, particle: false, render_mode: 'default', render_sides: 'auto', frame_time: 1, frame_order_type: 'loop', frame_order: '', frame_interpolate: false, visible: true, internal: true, saved: true, uuid: uuid(), relative_path: '', mode: 'bitmap', source: `data:image/png;base64,${texPng.toString('base64')}` }],
  animations,
};
fs.writeFileSync(outFile, JSON.stringify(model));
console.log(`${outFile}: ${elements.length} cubes, ${Object.keys(groups).length} bones, ${(tTop + nH + heH) / 16} blocks tall, texture ${TEX}x${TEX}, animations: ${animations.map((a) => a.name).join(', ')}`);

// ---- optional preview: front view of the model, 8 px per model pixel ----
if (previewFile) {
  const S = 8; const W = 64; const H = Math.ceil(tTop + nH + heH + 4); const out = Buffer.alloc(W * S * H * S * 4);
  for (let i = 0; i < out.length; i += 4) { out[i] = 30; out[i + 1] = 32; out[i + 2] = 48; out[i + 3] = 255; }
  const sorted = [...elements].sort((a, b) => b.from[2] - a.from[2]); // back to front (front is -z)
  for (const e of sorted) {
    const [u0, v0] = e.faces.north.uv; const w = e.to[0] - e.from[0]; const h = e.to[1] - e.from[1];
    for (let j = 0; j < h * S; j++) for (let i = 0; i < w * S; i++) {
      // viewer looks at the north face: model +x (its right) appears on the viewer's left
      const px = Math.floor(W / 2 * S - (e.to[0] * S) + i); const py = Math.floor((H - 2 - e.to[1]) * S + j);
      if (px < 0 || py < 0 || px >= W * S || py >= H * S) continue;
      const tu = Math.min(TEX - 1, Math.floor(u0 + (w - 1 - Math.floor(i / S)) * 1)); const tv = Math.min(TEX - 1, Math.floor(v0 + Math.floor(j / S)));
      const so = (tv * TEX + Math.floor(u0 + Math.floor(i / S))) * 4; void tu;
      const o = (py * W * S + px) * 4; out[o] = img[so]; out[o + 1] = img[so + 1]; out[o + 2] = img[so + 2];
    }
  }
  fs.writeFileSync(previewFile, png(W * S, H * S, out));
  console.log(`preview: ${previewFile}`);
}
