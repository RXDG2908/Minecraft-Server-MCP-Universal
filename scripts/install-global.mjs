#!/usr/bin/env node
/**
 * Installs minecraft-mcp-server globally:
 *  - builds dist/
 *  - registers the MCP "minecraft-admin" in Claude Code at user scope (all projects)
 *  - registers it in Claude Desktop if its config exists
 *  - copies the skills in ./skills to ~/.claude/skills
 *
 * Usage: node scripts/install-global.mjs [--with-bot] [--server-dir <path>] [--name minecraft-admin]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : def;
};

const name = opt('--name', 'minecraft-admin');
const customDir = opt('--server-dir');
const serverDir = path.resolve(customDir ?? path.join(root, 'server'));
const entry = path.join(root, 'dist', 'main.js');
// Only pin --server-dir when asked: otherwise the active profile (server-profiles) is restored on start.
const args = customDir ? [entry, '--server-dir', serverDir] : [entry];
if (!flag('--with-bot')) args.push('--no-bot');

const shell = process.platform === 'win32';
console.log('> building');
execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell });

// Claude Code (user scope = available in every project)
console.log(`> registering "${name}" in Claude Code (user scope)`);
spawnSync('claude', ['mcp', 'remove', name, '-s', 'user'], { stdio: 'ignore', shell });
const add = spawnSync('claude', ['mcp', 'add', name, '-s', 'user', '--', 'node', ...args], { stdio: 'inherit', shell });
if (add.status !== 0) console.warn('  could not run `claude mcp add` (is Claude Code installed?)');

// Claude Desktop (classic and Microsoft Store installs)
const desktopConfigs = [
  process.env.APPDATA && path.join(process.env.APPDATA, 'Claude', 'claude_desktop_config.json'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json'),
  path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
  path.join(os.homedir(), '.config', 'Claude', 'claude_desktop_config.json')
].filter(Boolean);
for (const file of desktopConfigs) {
  if (!fs.existsSync(file)) continue;
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  json.mcpServers = json.mcpServers ?? {};
  json.mcpServers[name] = { command: 'node', args };
  fs.copyFileSync(file, file + '.bak');
  fs.writeFileSync(file, JSON.stringify(json, null, 2));
  console.log(`> registered in Claude Desktop: ${file} (restart Claude Desktop)`);
}

// Skills
const skillsSrc = path.join(root, 'skills');
const skillsDst = path.join(os.homedir(), '.claude', 'skills');
for (const s of fs.readdirSync(skillsSrc)) {
  const src = path.join(skillsSrc, s);
  if (!fs.statSync(src).isDirectory()) continue;
  fs.cpSync(src, path.join(skillsDst, s), { recursive: true, force: true });
  console.log(`> skill installed: ~/.claude/skills/${s}`);
}

console.log(`\nDone. Server folder: ${serverDir}\nRestart Claude Code / Claude Desktop to load "${name}".`);
