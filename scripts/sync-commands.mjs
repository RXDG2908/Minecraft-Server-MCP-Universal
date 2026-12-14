#!/usr/bin/env node
/**
 * Downloads the official Mojang server jar of every release (>= 1.13 by default), runs Minecraft's own data
 * generator (--reports) and stores, per version:
 *   knowledge/commands/<v>.txt        flattened command syntax (one executable form per line)
 *   knowledge/trees/<v>.json.gz       raw Brigadier tree (parsers + properties)
 *   knowledge/gamerules/<v>.json      gamerule names as that version spells them
 *   knowledge/registries/<v>.json     registry entries (item, block, mob_effect, particle_type, sound_event, entity_type, enchantment...)
 * then rebuilds knowledge/index.json (since / removed / changed-in for every command).
 *
 * Usage: node scripts/sync-commands.mjs [--from 1.13] [--to 26.4] [--only 1.20.4,1.21.11] [--force] [--jobs 3] [--java <path>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const K = path.join(root, 'knowledge');
const { flattenTree, gamerulesFromTree, compareVersions, buildIndex } = await import(new URL('../dist/admin/knowledge.js', import.meta.url));
const { ServerManager } = await import(new URL('../dist/admin/server-manager.js', import.meta.url));

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const from = opt('--from', '1.13');
const to = opt('--to', '999');
const only = opt('--only')?.split(',');
const force = argv.includes('--force');
const jobs = parseInt(opt('--jobs', '3'), 10);
const UA = 'minecraft-mcp-server/2.2 (+https://github.com/yuniko-software/minecraft-mcp-server)';

const sm = new ServerManager({ serverDir: root, memory: '1G', rconHost: '127.0.0.1' });
const javaFor = (v) => opt('--java') ?? sm.findJava(v);
for (const d of ['commands', 'trees', 'gamerules', 'registries']) fs.mkdirSync(path.join(K, d), { recursive: true });

const getJson = async (u) => {
  const r = await fetch(u, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${u} -> ${r.status}`);
  return r.json();
};

const manifest = await getJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
let versions = manifest.versions.filter((v) => v.type === 'release').filter((v) => compareVersions(v.id, from) >= 0 && compareVersions(v.id, to) <= 0);
if (only) versions = manifest.versions.filter((v) => only.includes(v.id));
versions.sort((a, b) => compareVersions(a.id, b.id));
console.log(`${versions.length} versions: ${versions.map((v) => v.id).join(', ')}`);

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-reports-'));
const results = { ok: [], skipped: [], failed: [] };

async function processVersion(v) {
  const txt = path.join(K, 'commands', `${v.id}.txt`);
  if (!force && fs.existsSync(txt)) { results.skipped.push(v.id); return; }
  const dir = path.join(work, v.id);
  fs.mkdirSync(dir, { recursive: true });
  try {
    const meta = await getJson(v.url);
    const server = meta.downloads?.server;
    if (!server) throw new Error('no server download');
    const res = await fetch(server.url, { headers: { 'User-Agent': UA } });
    const bytes = Buffer.from(await res.arrayBuffer());
    if (crypto.createHash('sha1').update(bytes).digest('hex') !== server.sha1) throw new Error('sha1 mismatch');
    const jar = path.join(dir, 'server.jar');
    fs.writeFileSync(jar, bytes);

    const out = path.join(dir, 'generated');
    const bundled = compareVersions(v.id, '1.18') >= 0;
    const args = bundled
      ? ['-DbundlerMainClass=net.minecraft.data.Main', '-jar', jar, '--reports', '--output', out]
      : ['-cp', jar, 'net.minecraft.data.Main', '--reports', '--output', out];
    await run(javaFor(v.id), args, { cwd: dir, timeout: 600_000, maxBuffer: 64 * 1024 * 1024 });

    const tree = JSON.parse(fs.readFileSync(path.join(out, 'reports', 'commands.json'), 'utf8'));
    fs.writeFileSync(txt, flattenTree(tree).join('\n') + '\n');
    fs.writeFileSync(path.join(K, 'trees', `${v.id}.json.gz`), zlib.gzipSync(JSON.stringify(tree), { level: 9 }));
    fs.writeFileSync(path.join(K, 'gamerules', `${v.id}.json`), JSON.stringify(gamerulesFromTree(tree)));

    const regFile = path.join(out, 'reports', 'registries.json');
    if (fs.existsSync(regFile)) {
      const reg = JSON.parse(fs.readFileSync(regFile, 'utf8'));
      const compact = {};
      for (const [key, val] of Object.entries(reg)) {
        compact[key.replace(/^minecraft:/, '')] = Object.keys(val.entries ?? {}).map((e) => e.replace(/^minecraft:/, '')).sort();
      }
      fs.writeFileSync(path.join(K, 'registries', `${v.id}.json`), JSON.stringify(compact));
    }
    results.ok.push(v.id);
    console.log(`✔ ${v.id}`);
  } catch (err) {
    results.failed.push(`${v.id}: ${(err.stderr || err.message || String(err)).toString().split('\n').slice(-3).join(' ')}`);
    console.log(`✖ ${v.id}: ${err.message}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const queue = [...versions];
await Promise.all(Array.from({ length: jobs }, async () => {
  while (queue.length) await processVersion(queue.shift());
}));
fs.rmSync(work, { recursive: true, force: true });

fs.writeFileSync(path.join(K, 'index.json'), JSON.stringify(buildIndex(), null, 1));
console.log(`\nok ${results.ok.length}, skipped ${results.skipped.length}, failed ${results.failed.length}`);
for (const f of results.failed) console.log('  ' + f);
