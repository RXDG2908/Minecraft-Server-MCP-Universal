import test from 'ava';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadCatalog, recommend, essentialsFor, withDependencies, scanInstalled, pickVersion } from '../src/admin/plugin-library.js';
import { jarJavaVersion } from '../src/admin/plugin-manager.js';

const catalog = loadCatalog();

/** Minimal stored (uncompressed) zip writer, enough to fake a plugin jar. */
function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
function fakeJar(file: string, entries: Record<string, string | Buffer>) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const data = Buffer.isBuffer(text) ? text : Buffer.from(text);
    const n = Buffer.from(name);
    const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data);
    centrals.push(ch, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  fs.writeFileSync(file, Buffer.concat([...locals, cd, end]));
}

test('catalog is consistent: unique ids, known categories, valid references', (t) => {
  const ids = new Set(catalog.plugins.map((p) => p.id));
  t.is(ids.size, catalog.plugins.length);
  for (const p of catalog.plugins) {
    t.truthy(catalog.categories[p.category], `${p.id} category`);
    t.true(p.description.length > 20, `${p.id} description`);
    t.true(p.sources.length > 0, `${p.id} sources`);
    for (const r of p.requires ?? []) for (const alt of r.split('|')) t.true(ids.has(alt), `${p.id} requires ${alt}`);
    for (const c of p.conflicts ?? []) t.true(ids.has(c), `${p.id} conflicts ${c}`);
  }
  for (const prof of Object.values(catalog.profiles)) t.true(prof.tags.length > 0);
});

test('essentials pack adds SkinsRestorer only in offline mode', (t) => {
  const on = essentialsFor(catalog, { onlineMode: true, installedIds: new Set() }).map((p) => p.id);
  const off = essentialsFor(catalog, { onlineMode: false, installedIds: new Set() }).map((p) => p.id);
  t.true(on.includes('luckperms') && on.includes('essentialsx') && on.includes('coreprotect'));
  t.false(on.includes('skinsrestorer'));
  t.true(off.includes('skinsrestorer'));
});

test('recommendations: skip installed and conflicting, push login on public offline servers', (t) => {
  const recs = recommend(catalog, { onlineMode: false, installedIds: new Set(['luckperms', 'fastasyncworldedit']), maxPlayers: 50 }, 'publico', 40);
  const ids = recs.map((r) => r.entry.id);
  t.false(ids.includes('luckperms'));
  t.false(ids.includes('worldedit'), 'conflicts with installed FAWE');
  t.true(ids.includes('authmereloaded'));
  t.true(ids.indexOf('authmereloaded') < ids.indexOf('discordsrv') || !ids.includes('discordsrv'));
  t.true(recs.every((r) => r.reasons.length > 0));
  const maps = ids.filter((i) => ['bluemap', 'squaremap'].includes(i));
  t.true(maps.length <= 1, 'only one web map');
});

test('dependencies come first and installed ones are skipped', (t) => {
  t.deepEqual(withDependencies(catalog, ['floodgate'], new Set()), ['geyser', 'floodgate']);
  t.deepEqual(withDependencies(catalog, ['worldguard'], new Set()), ['worldedit', 'worldguard']);
  t.deepEqual(withDependencies(catalog, ['worldguard'], new Set(['fastasyncworldedit'])), ['worldguard']);
  t.deepEqual(withDependencies(catalog, ['viabackwards'], new Set(['viaversion'])), ['viabackwards']);
  t.throws(() => withDependencies(catalog, ['no-such-plugin'], new Set()));
});

test('installed jars are identified by their plugin.yml', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-plugins-'));
  fakeJar(path.join(dir, 'LuckPerms-Bukkit-5.5.jar'), { 'plugin.yml': 'name: LuckPerms\nversion: 5.5.0\nmain: x.Y\n' });
  fakeJar(path.join(dir, 'custom.jar'), { 'paper-plugin.yml': "name: 'MyThing'\nversion: '1.0'\n" });
  const found = scanInstalled(dir, catalog).sort((a, b) => (a.file < b.file ? -1 : 1));
  t.deepEqual(found.map((p) => [p.name, p.version, p.catalogId]), [['LuckPerms', '5.5.0', 'luckperms'], ['MyThing', '1.0', undefined]]);
  t.is(found[0].sha1.length, 40);
});

test('newest stable release wins over newer betas', (t) => {
  const v = (n: string, type: string) => ({ id: n, version_number: n, version_type: type, date_published: '', files: [], project_id: 'p' });
  t.is(pickVersion([v('2.0-beta', 'beta'), v('1.9', 'release')])!.version_number, '1.9');
  t.is(pickVersion([v('2.0-beta', 'beta')])!.version_number, '2.0-beta');
});

test('jar Java requirement comes from the main class file version', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-java-'));
  const cls = (major: number) => { const b = Buffer.alloc(16); b.writeUInt32BE(0xcafebabe, 0); b.writeUInt16BE(major, 6); return b; };
  const yml = 'name: X\nversion: 1\nmain: com.example.x.Main\n';
  fakeJar(path.join(dir, 'j21.jar'), { 'plugin.yml': yml, 'com/example/x/Main.class': cls(65) });
  fakeJar(path.join(dir, 'j25.jar'), { 'plugin.yml': yml, 'com/example/x/Main.class': cls(69) });
  fakeJar(path.join(dir, 'none.jar'), { 'plugin.yml': yml });
  t.is(jarJavaVersion(fs.readFileSync(path.join(dir, 'j21.jar'))), 21);
  t.is(jarJavaVersion(fs.readFileSync(path.join(dir, 'j25.jar'))), 25);
  t.is(jarJavaVersion(fs.readFileSync(path.join(dir, 'none.jar'))), 0);
  t.is(scanInstalled(dir, catalog).find((p) => p.file === 'j25.jar')!.javaNeeded, 25);
});
