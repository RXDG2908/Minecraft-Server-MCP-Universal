import test from 'ava';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RconClient } from '../src/admin/rcon.js';
import { ServerManager, PropertiesFile } from '../src/admin/server-manager.js';
import { formatText, component } from '../src/admin/automation.js';

function fakeRconServer(password: string, reply: (cmd: string) => string): Promise<{ port: number; close: () => void }> {
  return new Promise((resolve) => {
    const srv = net.createServer((sock) => {
      let buf = Buffer.alloc(0);
      sock.on('data', (d) => {
        buf = Buffer.concat([buf, d]);
        while (buf.length >= 4) {
          const len = buf.readInt32LE(0);
          if (buf.length < 4 + len) break;
          const id = buf.readInt32LE(4);
          const type = buf.readInt32LE(8);
          const body = buf.subarray(12, 4 + len - 2).toString('utf8');
          buf = buf.subarray(4 + len);
          if (type === 3) sock.write(RconClient.encode(body === password ? id : -1, 2, ''));
          else sock.write(RconClient.encode(id, 0, reply(body)));
        }
      });
    });
    srv.listen(0, '127.0.0.1', () => {
      resolve({ port: (srv.address() as net.AddressInfo).port, close: () => srv.close() });
    });
  });
}

test('RconClient authenticates and runs commands', async (t) => {
  const fake = await fakeRconServer('secret', (c) => `echo:${c}`);
  const client = new RconClient('127.0.0.1', fake.port, 'secret');
  t.is(await client.send('/list'), 'echo:list');
  t.is(await client.send('say hi'), 'echo:say hi');
  client.close();
  fake.close();
});

test('RconClient rejects wrong password', async (t) => {
  const fake = await fakeRconServer('secret', () => '');
  const client = new RconClient('127.0.0.1', fake.port, 'nope');
  await t.throwsAsync(() => client.send('list'), { message: /authentication failed/ });
  fake.close();
});

test('parseEvent detects join, leave and chat in Paper log lines', (t) => {
  t.deepEqual(ServerManager.parseEvent('[19:24:53] [Server thread/INFO]: Steve joined the game'), { type: 'join', player: 'Steve' });
  t.deepEqual(ServerManager.parseEvent('[19:24:53] [Server thread/INFO]: Alex_2 left the game'), { type: 'leave', player: 'Alex_2' });
  t.deepEqual(ServerManager.parseEvent('[19:25:01] [Async Chat Thread - #0/INFO]: <Steve> !reglas por favor'),
    { type: 'chat', player: 'Steve', message: '!reglas por favor' });
  t.deepEqual(ServerManager.parseEvent('[19:25:01] [Async Chat Thread - #0/INFO]: [Not Secure] <Bob> hola'),
    { type: 'chat', player: 'Bob', message: 'hola' });
  t.is(ServerManager.parseEvent('[19:25:01] [Server thread/INFO]: Done (3.2s)! For help, type "help"'), null);
});

test('PropertiesFile keeps comments and updates/appends keys', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcprops-'));
  const file = path.join(dir, 'server.properties');
  fs.writeFileSync(file, '#header\nmotd=A Minecraft Server\npvp=true\n');
  PropertiesFile.write(file, { pvp: 'false', 'enable-rcon': 'true', motd: '§6Hola ñ' });
  const text = fs.readFileSync(file, 'utf8');
  t.true(text.startsWith('#header\n'));
  t.true(text.includes('pvp=false'));
  t.true(text.includes('enable-rcon=true'));
  const props = PropertiesFile.read(file);
  t.is(props.get('motd'), '§6Hola ñ');
  fs.rmSync(dir, { recursive: true });
});

test('resolveInside blocks path traversal', (t) => {
  const sm = new ServerManager({ serverDir: path.join(os.tmpdir(), 'srv'), memory: '1G', rconHost: '127.0.0.1' });
  t.notThrows(() => sm.resolveInside('plugins/x/config.yml'));
  t.throws(() => sm.resolveInside('../outside.txt'));
});

test('formatText converts color codes and placeholders', (t) => {
  t.is(formatText('&aHola {player}&r!', { player: 'Steve' }), '§aHola Steve§r!');
  t.is(component('&6Hi'), JSON.stringify({ text: '§6Hi' }));
});

test('commands over the RCON size limit get a clear error instead of a dropped connection', async (t) => {
  const rcon = new RconClient('127.0.0.1', 1, 'x');
  const long = 'say ' + 'x'.repeat(RconClient.MAX_COMMAND_BYTES);
  await t.throwsAsync(() => rcon.send(long), { message: /at most 1446/ });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'long-'));
  const sm = new ServerManager({ serverDir: dir, memory: '1G', rconHost: '127.0.0.1' });
  await t.throwsAsync(() => sm.command(long), { message: /bridge-install/ });
  fs.rmSync(dir, { recursive: true });
});
