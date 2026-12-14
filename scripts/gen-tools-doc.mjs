#!/usr/bin/env node
/**
 * Genera docs/ia/herramientas.md a partir de las herramientas reales del MCP (tools/list),
 * para que el catálogo nunca quede desactualizado.
 * Uso: npm run build && node scripts/gen-tools-doc.mjs
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AREAS = [
  ['Ciclo de vida del server', ['server-status', 'server-install', 'server-start', 'server-stop', 'server-restart', 'server-backup', 'server-profiles', 'server-versions']],
  ['Comandos y diagnóstico', ['server-command', 'server-commands-batch', 'server-logs', 'server-snapshot', 'player-info', 'server-notes']],
  ['Presentación', ['broadcast', 'show-title', 'give-effect', 'play-sound', 'spawn-particles', 'bossbar-manage', 'scoreboard-manage']],
  ['Automatización', ['welcome-configure', 'welcome-preview', 'rules-set', 'rules-show', 'chat-command-set', 'announcement-add', 'announcement-remove', 'automation-get', 'trigger-set', 'trigger-list', 'trigger-remove', 'chat-filter-set']],
  ['Jugadores, mundo y archivos', ['manage-player', 'world-settings', 'entity-manage', 'server-properties', 'server-file-list', 'server-file-read', 'server-file-write']],
  ['Construcción', ['build-shape', 'build-prefab', 'build-blueprint', 'build-text', 'build-fill', 'build-clone', 'build-commands', 'build-undo', 'build-history', 'build-capture', 'blueprint-list', 'place-structure', 'structure-save']],
  ['Plugins', ['plugin-search', 'plugin-install', 'plugin-list', 'plugin-remove', 'plugin-inspect', 'bridge-install']],
  ['Desarrollo de plugins', ['plugin-dev-create', 'plugin-dev-write', 'plugin-dev-read', 'plugin-dev-list', 'plugin-dev-build', 'plugin-dev-addon']],
  ['Música', ['music-import', 'music-notes', 'music-list', 'music-scene-set', 'music-play', 'music-stop', 'music-export-datapack']],
  ['Comandos por versión', ['mc-version', 'commands-search', 'commands-list', 'commands-diff', 'commands-history', 'commands-validate', 'registry-search', 'gamerules-list']],
];

const tools = await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [path.join(root, 'dist', 'main.js'), '--no-bot'], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    for (const line of buf.split('\n')) {
      try {
        const msg = JSON.parse(line);
        if (msg.id === 2) { child.kill(); resolve(msg.result.tools); }
      } catch { /* partial line */ }
    }
  });
  child.on('error', reject);
  const send = (o) => child.stdin.write(JSON.stringify(o) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'gen-tools-doc', version: '1' } } });
  setTimeout(() => { send({ jsonrpc: '2.0', method: 'notifications/initialized' }); send({ jsonrpc: '2.0', id: 2, method: 'tools/list' }); }, 1500);
});

const byName = new Map(tools.map((t) => [t.name, t]));
const typeOf = (s) => {
  if (!s) return 'any';
  if (s.enum) return s.enum.map((v) => `\`${v}\``).join(' | ');
  if (s.anyOf) return s.anyOf.map(typeOf).join(' | ');
  if (s.type === 'array') return `${typeOf(s.items)}[]`;
  return s.type ?? 'object';
};
const cell = (t) => String(t ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ');

let md = `# Catálogo de herramientas (${tools.length})\n\n`;
md += '> Archivo generado con `node scripts/gen-tools-doc.mjs` desde las herramientas reales del MCP. No lo edites a mano: cambia la descripción en `src/tools/` y vuelve a generarlo.\n\n';
md += 'Las herramientas se llaman `mcp__minecraft-admin__<nombre>`. Las descripciones están en inglés porque son las mismas que ve el modelo.\n\n';
md += '## Índice\n\n';
for (const [area, names] of AREAS) md += `- **${area}:** ${names.filter((n) => byName.has(n)).map((n) => `[\`${n}\`](#${n})`).join(', ')}\n`;
const listed = new Set(AREAS.flatMap(([, n]) => n));
const extra = tools.filter((t) => !listed.has(t.name));
if (extra.length) md += `- **Otras:** ${extra.map((t) => `[\`${t.name}\`](#${t.name})`).join(', ')}\n`;

const render = (t) => {
  let s = `### ${t.name}\n\n${t.description}\n\n`;
  const props = t.inputSchema?.properties ?? {};
  const req = new Set(t.inputSchema?.required ?? []);
  const keys = Object.keys(props);
  if (!keys.length) return s + '_Sin parámetros._\n\n';
  s += '| Parámetro | Tipo | Requerido | Descripción |\n|---|---|---|---|\n';
  for (const k of keys) s += `| \`${k}\` | ${cell(typeOf(props[k]))} | ${req.has(k) ? 'sí' : ''} | ${cell(props[k].description)} |\n`;
  return s + '\n';
};
for (const [area, names] of AREAS) {
  md += `\n## ${area}\n\n`;
  for (const n of names) if (byName.has(n)) md += render(byName.get(n));
}
if (extra.length) { md += '\n## Otras\n\n'; for (const t of extra) md += render(t); }

writeFileSync(path.join(root, 'docs', 'ia', 'herramientas.md'), md);
console.log(`docs/ia/herramientas.md: ${tools.length} herramientas`);
