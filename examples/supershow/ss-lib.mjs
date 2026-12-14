// Shared helpers for the SUPER SHOW scripts: run commands through the minecraft-admin MCP (mcp-call).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Repo root (two folders up) and the server folder; override with MCP_ROOT / MC_SERVER_DIR.
export const ROOT = process.env.MCP_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SERVER = process.env.MC_SERVER_DIR ?? path.join(ROOT, 'server');
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function mcp(...pairs) {
  const args = [];
  for (let i = 0; i < pairs.length; i += 2) args.push(pairs[i], JSON.stringify(pairs[i + 1]));
  const out = execFileSync(process.execPath, [`${ROOT}/scripts/mcp-call.mjs`, ...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'ignore'] });
  const bad = out.split('\n').filter((l) => /Unknown or incomplete|Incorrect argument|Invalid|Expected |Malformed|<--\[HERE\]|SuperShow error|ERROR/.test(l));
  if (bad.length) console.log('CMD-ERROR', pairs[0], JSON.stringify(pairs[1]).slice(0, 300), '\n   ', bad.join('\n    '));
  return out;
}
// Slow path (one MCP process per call) kept for the rehearsal test.
export const mcpCmds = (commands) => mcp('server-commands-batch', { commands });

// Fast path for the live show: one persistent RCON connection (the MCP's own client), commands queued in order.
import fs from 'node:fs';
const { RconClient } = await import('../../dist/admin/rcon.js');
const props = Object.fromEntries(fs.readFileSync(`${SERVER}/server.properties`, 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const rcon = new RconClient(process.env.RCON_HOST ?? '127.0.0.1', Number(props['rcon.port'] || 25575), props['rcon.password'] ?? '', 8000);
const BAD = /Unknown or incomplete|Incorrect argument|Invalid|Expected |Malformed|<--\[HERE\]|SuperShow error/;
export async function cmd(command) {
  try {
    const out = Buffer.byteLength(command) > 1446 ? mcp('server-command', { command }) : await rcon.send(command);
    if (BAD.test(out)) console.log('CMD-ERROR', command.slice(0, 200), '\n    ', out.replace(/\n/g, ' ').slice(0, 300));
    return out;
  } catch (e) {
    console.log('CMD-FAIL', command.slice(0, 120), String(e.message ?? e));
    return '';
  }
}
export const cmds = async (commands) => { let out = ''; for (const c of commands) out += `${await cmd(c)}\n`; return out; };
export const closeRcon = () => rcon.close();

// SNBT text helpers for tellraw / titles
export const gradient = (text, from, to, extra = '') => {
  const chars = [...text];
  const hex = (n) => n.toString(16).padStart(2, '0');
  const parse = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [parse(from), parse(to)];
  // group characters so the command stays short
  const step = Math.max(1, Math.ceil(chars.length / 16));
  const parts = [];
  for (let i = 0; i < chars.length; i += step) {
    const f = chars.length <= 1 ? 0 : i / (chars.length - 1);
    const c = a.map((v, k) => Math.round(v + (b[k] - v) * f));
    parts.push(`{text:${JSON.stringify(chars.slice(i, i + step).join(''))},color:"#${c.map(hex).join('')}"${extra}}`);
  }
  return `[${parts.join(',')}]`;
};

// Live state read from the plugin
export async function status() {
  return (await cmd('ss status')).split('\n').find((l) => l.startsWith('SuperShow')) ?? '';
}
export async function players() {
  const s = await status();
  return [...s.matchAll(/\| (\S+)\[(\w+)\]=(-?\d+) fx=(\w+)/g)].map((m) => ({ name: m[1], slot: m[2], points: +m[3], fx: m[4] }));
}
