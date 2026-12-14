import test from 'ava';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { execFileSync } from 'node:child_process';
import { rotateBlockState, splitBox, volume, boxOf, shapeVoxels, blueprintVoxels, prefab, PREFABS, textVoxels, FILL_LIMIT } from '../src/admin/builder.js';
import { readZip, PluginDev } from '../src/admin/plugin-dev.js';
import { Automation } from '../src/admin/automation.js';
import { Bridge } from '../src/admin/bridge.js';
import { ServerManager } from '../src/admin/server-manager.js';

test('splitBox keeps every part under the fill limit and covers the volume', (t) => {
  const b = boxOf({ x: 0, y: -10, z: 0 }, { x: 99, y: 90, z: 99 });
  const parts = splitBox(b);
  t.true(parts.every((p) => volume(p) <= FILL_LIMIT));
  t.is(parts.reduce((s, p) => s + volume(p), 0), volume(b));
});

test('hollow box has fewer blocks than solid and commands render', (t) => {
  const solid = shapeVoxels({ shape: 'box', origin: { x: 0, y: 0, z: 0 }, size: { x: 5, y: 5, z: 5 }, block: 'stone' });
  const hollow = shapeVoxels({ shape: 'hollow-box', origin: { x: 0, y: 0, z: 0 }, size: { x: 5, y: 5, z: 5 }, block: 'stone' });
  t.is(solid.size, 125);
  t.is(hollow.size, 125 - 27);
  t.deepEqual(solid.toCommands(), ['fill 0 0 0 4 0 4 stone', 'fill 0 1 0 4 1 4 stone', 'fill 0 2 0 4 2 4 stone', 'fill 0 3 0 4 3 4 stone', 'fill 0 4 0 4 4 4 stone']);
});

test('sphere is symmetric and bounded by radius', (t) => {
  const v = shapeVoxels({ shape: 'sphere', origin: { x: 0, y: 64, z: 0 }, radius: 6, block: 'glass' });
  const b = v.bounds()!;
  t.deepEqual([b.min.x, b.max.x, b.min.y, b.max.y], [-6, 6, 58, 70]);
});

test('blueprint rotation swaps axes', (t) => {
  const bp = { layers: [['AB']], palette: { A: 'stone', B: 'dirt' } };
  const r0 = blueprintVoxels(bp, { x: 0, y: 0, z: 0 }, 0).bounds()!;
  const r90 = blueprintVoxels(bp, { x: 0, y: 0, z: 0 }, 90).bounds()!;
  t.is(r0.max.x, 1);
  t.is(r90.max.z, 1);
  t.throws(() => blueprintVoxels({ layers: [['X']], palette: {} }, { x: 0, y: 0, z: 0 }));
});

test('every prefab renders without missing palette entries', (t) => {
  for (const p of PREFABS) {
    const v = blueprintVoxels(prefab(p, {}, 42), { x: 0, y: 64, z: 0 });
    t.true(v.size > 0, p);
    t.true(v.toCommands().length > 0, p);
  }
});

test('block text renders letters', (t) => {
  const v = textVoxels('Hola!', { x: 0, y: 70, z: 0 }, 'gold_block');
  const b = v.bounds()!;
  t.is(b.max.y, 76);
  t.true(b.max.x >= 24);
});

test('readZip reads files from a jar/zip', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-'));
  fs.writeFileSync(path.join(dir, 'plugin.yml'), 'name: Demo\n');
  const zip = path.join(dir, 'demo.zip');
  execFileSync(ServerManager.tarPath(), ['-a', '-c', '-f', zip, 'plugin.yml'], { cwd: dir });
  const entries = readZip(zip);
  t.is(entries.get('plugin.yml')!().toString(), 'name: Demo\n');
  fs.rmSync(dir, { recursive: true });
});

test('PluginDev scaffolds a project with plugin.yml and main class', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdev-'));
  const dev = new PluginDev(new ServerManager({ serverDir: dir, memory: '1G', rconHost: '127.0.0.1' }));
  dev.create({ name: 'SpawnRules', commands: [{ name: 'reglas' }] });
  t.regex(dev.read('SpawnRules', 'plugin.yml'), /main: com\.mcpserver\.spawnrules\.SpawnRules/);
  t.regex(dev.read('SpawnRules', 'SpawnRules.java'), /case "reglas"/);
  dev.write('SpawnRules', 'listeners/Foo.java', 'class Foo {}');
  t.true(dev.listProjects()[0].files.some((f) => f.endsWith('spawnrules/listeners/Foo.java')));
  t.throws(() => dev.write('SpawnRules', '../../../../../../evil.txt', 'x'));
  fs.rmSync(dir, { recursive: true });
});

test('triggers run commands with placeholders, regex groups and cooldown', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-'));
  const sent: string[] = [];
  const fake = Object.assign(new EventEmitter(), {
    serverDir: dir,
    command: async (c: string) => { sent.push(c); return 'There are 1 of a max'; }
  }) as unknown as ServerManager;
  const auto = new Automation(fake, () => undefined);
  auto.setTrigger({ id: 'kit', event: 'chat', match: '^!kit (\\w+)$', commands: ['give {player} {1} 1'], cooldownSeconds: 60, perPlayer: true, enabled: true });
  fake.emit('event', { type: 'chat', player: 'Steve', message: '!kit bread' });
  fake.emit('event', { type: 'chat', player: 'Steve', message: '!kit bread' });
  await new Promise((r) => setTimeout(r, 50));
  t.deepEqual(sent, ['give Steve bread 1']);

  auto.setChatFilter({ enabled: true, words: ['tonto'], maxWarnings: 2, action: 'kick' });
  fake.emit('event', { type: 'chat', player: 'Bob', message: 'eres TONTO' });
  await new Promise((r) => setTimeout(r, 20));
  fake.emit('event', { type: 'chat', player: 'Bob', message: 'tonto' });
  await new Promise((r) => setTimeout(r, 20));
  t.true(sent.some((c) => c.startsWith('tellraw Bob')));
  t.true(sent.some((c) => c.startsWith('kick Bob')));
  auto.dispose();
  fs.rmSync(dir, { recursive: true });
});

test('death and advancement lines are parsed', (t) => {
  t.deepEqual(ServerManager.parseEvent('[10:00:00] [Server thread/INFO]: Steve was slain by Zombie'), { type: 'death', player: 'Steve', message: 'Steve was slain by Zombie' });
  t.deepEqual(ServerManager.parseEvent('[10:00:00] [Server thread/INFO]: Steve has made the advancement [Stone Age]'), { type: 'advancement', player: 'Steve', advancement: 'Stone Age' });
});

test('rotateBlockState turns facing, axis and side connections', (t) => {
  t.is(rotateBlockState('oak_stairs[facing=north,half=bottom]', 90), 'oak_stairs[facing=east,half=bottom]');
  t.is(rotateBlockState('oak_log[axis=x]', 90), 'oak_log[axis=z]');
  t.is(rotateBlockState('oak_log[axis=x]', 180), 'oak_log[axis=x]');
  t.is(rotateBlockState('glass_pane[east=true,north=false,south=false,west=true]', 90), 'glass_pane[south=true,east=false,west=false,north=true]');
  t.is(rotateBlockState('oak_sign[rotation=14]', 90), 'oak_sign[rotation=2]');
  t.is(rotateBlockState('stone', 90), 'stone');
});

test('Bridge.decode turns a block dump into a blueprint', (t) => {
  const bp = Bridge.decode('SIZE|2,1,2\nPAL|air;stone;oak_log[axis=y]\nRLE|1*1,0*1,2*2', false);
  t.deepEqual(bp.layers, [['A.', 'BB']]);
  t.deepEqual(bp.palette, { A: 'stone', B: 'oak_log[axis=y]' });
  t.is(bp.blocks, 3);
});

test('automation hands events to McpBridge when the plugin announces it, and takes them back when it stops', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-'));
  const sent: string[] = [];
  const fake = Object.assign(new EventEmitter(), {
    serverDir: dir,
    command: async (c: string) => { sent.push(c); return 'There are 1 of a max'; }
  }) as unknown as ServerManager;
  const auto = new Automation(fake, () => undefined);
  auto.setTrigger({ id: 'hi', event: 'chat', match: '^!hi$', commands: ['say hi {player}'], enabled: true });
  auto.setTrigger({ id: 'err', event: 'log', match: 'ERROR (\\w+)', commands: ['say error {1}'], enabled: true });
  fake.emit('event', { type: 'log', line: '[10:00:00] [Server thread/INFO]: [McpBridge] McpBridge ready (automation loaded triggers=2)' });
  await new Promise((r) => setTimeout(r, 20));
  t.true(auto.isDelegated);
  fake.emit('event', { type: 'chat', player: 'Steve', message: '!hi' });
  fake.emit('event', { type: 'log', line: 'ERROR boom' });
  await new Promise((r) => setTimeout(r, 30));
  t.deepEqual(sent, ['say error boom'], 'chat handled by the plugin, log triggers still here');
  fake.emit('event', { type: 'log', line: '[10:01:00] [Server thread/INFO]: [McpBridge] Disabling McpBridge v1.0.0' });
  fake.emit('event', { type: 'chat', player: 'Steve', message: '!hi' });
  await new Promise((r) => setTimeout(r, 30));
  t.false(auto.isDelegated);
  t.true(sent.includes('say hi Steve'));
  auto.dispose();
  fs.rmSync(dir, { recursive: true });
});
