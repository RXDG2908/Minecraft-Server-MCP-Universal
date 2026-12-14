#!/usr/bin/env node
/**
 * Call minecraft-mcp tools from a terminal (testing / scripting).
 * Usage: node scripts/mcp-call.mjs <tool> '<json args>' [<tool> '<json args>' ...]
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pairs = process.argv.slice(2);
const calls = [];
for (let i = 0; i < pairs.length; i += 2) calls.push({ name: pairs[i], arguments: JSON.parse(pairs[i + 1] ?? '{}') });

const child = spawn(process.execPath, [path.join(root, 'dist', 'main.js'), '--no-bot', ...(process.env.MCP_ARGS ? process.env.MCP_ARGS.split(' ') : [])], { stdio: ['pipe', 'pipe', 'inherit'] });
let buf = '';
const waiting = new Map();
child.stdout.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    waiting.get(msg.id)?.(msg);
  }
});
let id = 0;
const rpc = (method, params) => new Promise((resolve) => {
  const n = ++id;
  waiting.set(n, resolve);
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
});

await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'cli', version: '1' } });
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
let failed = false;
for (const c of calls) {
  const res = await rpc('tools/call', c);
  const r = res.result ?? { content: [{ text: JSON.stringify(res.error) }], isError: true };
  if (r.isError) failed = true;
  console.log(`=== ${c.name}${r.isError ? ' [ERROR]' : ''}\n${r.content.map((x) => x.text).join('\n')}`);
}
child.kill();
process.exit(failed ? 1 : 0);
