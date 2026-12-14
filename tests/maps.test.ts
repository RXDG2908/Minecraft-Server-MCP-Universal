import test from 'ava';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { rasterize, pointInPolygon, colourBlock, planCity, extractWorld, bboxAround } from '../src/admin/maps.js';
import { parseNoteTable, looksLikeNoteTable } from '../src/admin/music.js';
import { unpackSpanning, schematicCommands, upgradeBlockIds } from '../src/admin/schematic.js';

test('rasterize fills a square by cell centers', (t) => {
  const runs = rasterize([[0, 0], [4, 0], [4, 3], [0, 3]]);
  t.deepEqual(runs, [[0, 0, 3], [1, 0, 3], [2, 0, 3]]);
});

test('rasterize handles a concave L shape', (t) => {
  const runs = rasterize([[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]);
  t.deepEqual(runs, [[0, 0, 3], [1, 0, 3], [2, 0, 1], [3, 0, 1]]);
  t.true(pointInPolygon([1, 3], [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]));
  t.false(pointInPolygon([3, 3], [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]));
});

test('building colours map to the nearest block', (t) => {
  t.is(colourBlock('white'), 'quartz_block');
  t.is(colourBlock('#cfd5d6'), 'white_concrete');
  t.is(colourBlock('#966153'), 'bricks');
  t.is(colourBlock('#3355bb'), 'blue_stained_glass');
  t.is(colourBlock('not a colour'), undefined);
});

test('planCity: heights, parts replace their outline, rotation lines a tilted grid up', (t) => {
  const center = { lat: 40.75, lon: -73.98 };
  const m = (dx: number, dz: number) => ({ lat: center.lat - dz / 110540, lon: center.lon + dx / (111320 * Math.cos((center.lat * Math.PI) / 180)) });
  // a 20×20 m square tower, turned 29° like Manhattan, with a 100 m part and a 40 m part inside
  const rot = (x: number, z: number) => { const a = (29 * Math.PI) / 180; return m(x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)); };
  const sq = (x0: number, z0: number, s: number) => [rot(x0, z0), rot(x0 + s, z0), rot(x0 + s, z0 + s), rot(x0, z0 + s), rot(x0, z0)];
  const ways = [
    { type: 'way', id: 1, tags: { building: 'yes', name: 'Torre', height: '100' }, geometry: sq(0, 0, 20) },
    { type: 'way', id: 2, tags: { 'building:part': 'yes', height: '100' }, geometry: sq(5, 5, 10) },
    { type: 'way', id: 3, tags: { 'building:part': 'yes', height: '40' }, geometry: sq(0, 0, 20) },
    { type: 'way', id: 4, tags: { leisure: 'park' }, geometry: sq(30, 0, 10) },
  ];
  const plan = planCity(ways, { origin: { x: 0, y: -60, z: 0 }, center, scale: 1, rotate: 29 });
  const all = [...plan.tiles.values()].flatMap((x) => x.commands);
  t.is(plan.buildings, 2, 'the outline is skipped because it has parts');
  t.true(all.some((c) => / 39 /.test(c) && c.startsWith('fill')), 'top of the tall part at y=-60+100-1');
  t.true(all.some((c) => c.endsWith('grass_block')));
  t.true(all.some((c) => c.endsWith('sea_lantern')), 'roof lights on tall buildings');
  t.is(plan.landmarks[0].name, 'Torre');
  t.is(plan.landmarks[0].top.y, 40);
  // aligned: the 40 m part becomes a clean 20×20 square of runs
  const rows = all.filter((c) => c.startsWith('fill') && c.includes(' -60 ') && c.includes(' -21 ') && !c.endsWith('gray_concrete'));
  t.true(rows.length >= 18 && rows.length <= 22, `rows ${rows.length}`);
});

test('bboxAround is about the requested size', (t) => {
  const b = bboxAround({ lat: 40.75, lon: -73.98 }, 500);
  t.true(Math.abs((b.north - b.south) * 110540 - 1000) < 1);
});

/** Minimal deflate zip writer for the extract test. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = []; const centrals: Buffer[] = []; let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text); const data = zlib.deflateRawSync(raw); const n = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data); centrals.push(ch, n); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('extractWorld takes the folder with level.dat and refuses zip-slip', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-world-'));
  const r = extractWorld(zip({ 'My Map/level.dat': 'L', 'My Map/region/r.0.0.mca': 'R', 'readme.txt': 'x' }), path.join(dir, 'map'));
  t.is(r.files, 2);
  t.true(fs.existsSync(path.join(dir, 'map', 'level.dat')));
  t.true(fs.existsSync(path.join(dir, 'map', 'region', 'r.0.0.mca')));
  t.throws(() => extractWorld(zip({ 'level.dat': 'L', '../evil.txt': 'x' }), path.join(dir, 'bad')), { message: /Unsafe/ });
  t.throws(() => extractWorld(zip({ 'a.txt': 'x' }), path.join(dir, 'none')), { message: /level\.dat/ });
});

test('note tables (time | notes) become bass, chords and melody tracks', (t) => {
  const text = 'tiempo | notas\n---\n0:01.00  | Sol1 (G1)  Re3 (D3)  Sol4 (G4)\n0:01.50  | La#4 (A#4)\n1:00.25  | Do5 (C5)\n';
  t.true(looksLikeNoteTable(text));
  const tracks = parseNoteTable(text);
  const by = Object.fromEntries(tracks.map((tr) => [tr.name, tr.notes]));
  t.is(by.bass[0].midi, 31);
  t.is(by.chords[0].midi, 50);
  t.deepEqual(by.melody.map((n) => n.midi), [67, 70, 72]);
  t.is(by.melody[0].d, 500);
  t.is(by.melody[2].t, 60250);
  t.false(looksLikeNoteTable('C4 E4 G4'));
});

test('litematic spanning bit unpack reads entries across long boundaries', (t) => {
  // 5 bits per entry: values 0..24 packed tightly into longs
  const vals = Array.from({ length: 25 }, (_, i) => i);
  let big = 0n; vals.forEach((v, i) => { big |= BigInt(v) << BigInt(i * 5); });
  const longs = [big & ((1n << 64n) - 1n), (big >> 64n) & ((1n << 64n) - 1n)];
  t.deepEqual([...unpackSpanning(longs, 5, 25)], vals);
});

test('schematic placement: runs, rotation, renamed ids, attached blocks last', (t) => {
  // 3×2×2: bottom layer stone, top layer a torch and an old chain
  const s = { format: 'structure' as const, size: [3, 2, 2] as [number, number, number],
    palette: ['minecraft:air', 'minecraft:stone', 'minecraft:torch', 'minecraft:chain[axis=x]', 'minecraft:oak_stairs[facing=north,half=bottom]'],
    blocks: new Uint32Array([1, 1, 1, 1, 1, 4, 2, 0, 0, 3, 0, 0]), entities: 0, blockEntities: 0 };
  t.deepEqual(upgradeBlockIds(s, new Set(['iron_chain'])), ['chain→iron_chain']);
  t.is(s.palette[3], 'minecraft:iron_chain[axis=x]');
  const plan = schematicCommands(s, { origin: { x: 0, y: 0, z: 0 } });
  const cmds = [...plan.tiles.values()].flatMap((x) => x.commands);
  t.true(cmds.includes('fill 0 0 0 2 0 0 stone'));
  t.is(cmds[cmds.length - 1].endsWith('iron_chain[axis=x]') || cmds[cmds.length - 1].endsWith('torch'), true, 'attached blocks go last');
  t.is(plan.blocks, 8);
  const r = schematicCommands(s, { origin: { x: 0, y: 0, z: 0 }, rotation: 90 });
  const rc = [...r.tiles.values()].flatMap((x) => x.commands);
  t.true(rc.some((c) => c.includes('oak_stairs[facing=east')), 'stairs turn with the build');
  t.deepEqual(r.bounds.max, { x: 1, y: 1, z: 2 });
});
