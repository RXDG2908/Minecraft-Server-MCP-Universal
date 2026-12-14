#!/usr/bin/env node
// Renders a Minecraft skin (64×64 or legacy 64×32) as front + back views with the overlay layer, plus the raw texture.
// Usage: node scripts/skin-render.mjs <skin.png> <out.png> [scale=12] [--slim]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import console from 'node:console';

const [inp, out, scaleArg] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const slim = process.argv.includes('--slim');
const S = Number(scaleArg ?? 12);

function decodePng(buf) {
  let p = 8; let w = 0; let h = 0; let bitDepth = 8; let colorType = 6; let palette = null; let trns = null; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p); const type = buf.toString('ascii', p + 4, p + 8); const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; if (data[12]) throw new Error('interlaced PNG not supported'); }
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`bit depth ${bitDepth} not supported`);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  const raw = zlib.inflateSync(Buffer.concat(idat)); const stride = w * ch;
  const px = Buffer.alloc(w * h * 4); let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]; const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch] : 0; const b = prev[i]; const c = i >= ch ? prev[i - ch] : 0;
      const pa = Math.abs(b - c); const pb = Math.abs(a - c); const pc = Math.abs(a + b - 2 * c);
      line[i] = (line[i] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4; const i = x * ch;
      if (colorType === 3) { const k = line[i]; px[o] = palette[k * 3]; px[o + 1] = palette[k * 3 + 1]; px[o + 2] = palette[k * 3 + 2]; px[o + 3] = trns && k < trns.length ? trns[k] : 255; }
      else if (colorType === 6) { line.copy(px, o, i, i + 4); }
      else if (colorType === 2) { px[o] = line[i]; px[o + 1] = line[i + 1]; px[o + 2] = line[i + 2]; px[o + 3] = 255; }
      else if (colorType === 4) { px[o] = px[o + 1] = px[o + 2] = line[i]; px[o + 3] = line[i + 1]; }
      else { px[o] = px[o + 1] = px[o + 2] = line[i]; px[o + 3] = 255; }
    }
    prev = line;
  }
  return { w, h, px };
}
function encodePng(w, h, rgba) {
  const rows = []; for (let y = 0; y < h; y++) rows.push(Buffer.concat([Buffer.from([0]), rgba.subarray(y * w * 4, (y + 1) * w * 4)]));
  const T = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

const skin = decodePng(fs.readFileSync(inp));
const legacy = skin.h === 32;
const A = slim ? 3 : 4;
// [srcX, srcY, w, h] for each part face; legacy skins mirror the right limbs for the left side
const front = [
  { base: [8, 8, 8, 8], over: [40, 8], at: [A, 0] },                                   // head
  { base: [20, 20, 8, 12], over: [20, 36], at: [A, 8] },                              // body
  { base: [44, 20, A, 12], over: [44, 36], at: [0, 8] },                              // right arm
  { base: legacy ? [44, 20, A, 12] : [36, 52, A, 12], over: legacy ? null : [52, 52], at: [A + 8, 8], mirror: legacy }, // left arm
  { base: [4, 20, 4, 12], over: [4, 36], at: [A, 20] },                               // right leg
  { base: legacy ? [4, 20, 4, 12] : [20, 52, 4, 12], over: legacy ? null : [4, 52], at: [A + 4, 20], mirror: legacy }, // left leg
];
const back = [
  { base: [24, 8, 8, 8], over: [56, 8], at: [A, 0] },
  { base: [32, 20, 8, 12], over: [32, 36], at: [A, 8] },
  { base: legacy ? [52, 20, A, 12] : [44, 52, A, 12], over: legacy ? null : [60, 52], at: [0, 8], mirror: legacy }, // left arm on the viewer's left
  { base: [44 + A + 4, 20, A, 12], over: [44 + A + 4, 36], at: [A + 8, 8] },          // right arm back face
  { base: legacy ? [12, 20, 4, 12] : [28, 52, 4, 12], over: legacy ? null : [12, 52], at: [A, 20], mirror: legacy },
  { base: [12, 20, 4, 12], over: [12, 36], at: [A + 4, 20] },
];
const W0 = 2 * A + 8; const H0 = 32; const gap = 6; const pad = 4;
const texW = 64; const texH = skin.h;
const outW = (pad + W0 + gap + W0 + gap + texW + pad) * S; const outH = (pad + Math.max(H0, texH) + pad) * S;
const img = Buffer.alloc(outW * outH * 4);
for (let i = 0; i < outW * outH; i++) { const y = Math.floor(i / outW); const t = y / outH; img[i * 4] = 28 + 20 * t; img[i * 4 + 1] = 30 + 16 * t; img[i * 4 + 2] = 46 + 30 * t; img[i * 4 + 3] = 255; }
const get = (x, y) => { const o = (y * skin.w + x) * 4; return [skin.px[o], skin.px[o + 1], skin.px[o + 2], skin.px[o + 3]]; };
const put = (X, Y, c, scale = S) => {
  if (!c[3]) return;
  for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
    const o = ((Y * scale + dy) * outW + X * scale + dx) * 4; const a = c[3] / 255;
    img[o] = c[0] * a + img[o] * (1 - a); img[o + 1] = c[1] * a + img[o + 1] * (1 - a); img[o + 2] = c[2] * a + img[o + 2] * (1 - a);
  }
};
function draw(parts, ox, oy) {
  for (const layer of ['base', 'over']) for (const p of parts) {
    const src = layer === 'base' ? p.base.slice(0, 2) : p.over; if (!src) continue;
    const [, , w, h] = p.base;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(ox + p.at[0] + x, oy + p.at[1] + y, get(src[0] + (p.mirror ? w - 1 - x : x), src[1] + y));
  }
}
draw(front, pad, pad);
draw(back, pad + W0 + gap, pad);
for (let y = 0; y < texH; y++) for (let x = 0; x < texW; x++) put(pad + 2 * W0 + 2 * gap + x, pad + y, get(x, y));
fs.writeFileSync(out, encodePng(outW, outH, img));
console.log(`${inp} → ${out} (${skin.w}×${skin.h}${legacy ? ' legacy' : ''}${slim ? ', slim' : ''})`);
