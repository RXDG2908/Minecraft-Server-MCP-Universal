import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import minecraftData from 'minecraft-data';
import { ToolFactory } from '../tool-factory.js';
import { ServerContext } from '../admin/context.js';
import { ServerManager, USER_AGENT } from '../admin/server-manager.js';
import {
  availableVersions, resolveVersion, searchCommands, topLevelCommands, diffVersions, registries, gamerules,
  legacyCommands, atLeast, commandLines, KNOWLEDGE_DIR, compareVersions
} from '../admin/knowledge.js';

const FEATURES: [string, string][] = [
  ['1.8', 'title (title/subtitle/times), fill, clone, setblock with data values, tellraw'],
  ['1.9', 'playsound <source>, stopsound, new sound names'],
  ['1.11', 'title actionbar, locate, snake_case entity ids'],
  ['1.12', 'advancement, function, recipe, reload'],
  ['1.13', 'Brigadier: execute as/at/if/store, data, team, bossbar, block states [k=v], flattened ids, effect give/clear'],
  ['1.14', 'forceload, schedule, loot, teammsg'],
  ['1.16', 'attribute, locatebiome, Nether update ids'],
  ['1.17', 'item (replaces replaceitem), perf'],
  ['1.18', 'jfr; 1.18.2: placefeature'],
  ['1.19', 'place feature|structure|template|jigsaw, locate structure|biome|poi'],
  ['1.19.4', 'damage, ride, fillbiome'],
  ['1.20', 'return'],
  ['1.20.2', 'random'],
  ['1.20.3', 'tick, scoreboard display numberformat'],
  ['1.20.5', 'item components: give @p diamond_sword[enchantments={sharpness:5}] (NBT {..} removed), transfer'],
  ['1.21', 'enchantments as registry/data-driven'],
  ['1.21.2', 'rotate'],
  ['1.21.5', 'SNBT text components in commands (click_event/hover_event snake_case), test'],
  ['1.21.6', 'dialog, waypoint, version'],
  ['1.21.11', 'gamerules renamed to snake_case ids (keep_inventory, advance_time, spawn_mobs...), stopwatch, fetchprofile']
];

function registryFallback(version: string): Record<string, string[]> {
  try {
    const d = minecraftData(version);
    if (!d) return {};
    const pick = <T extends { name: string }>(arr?: T[]) => (arr ?? []).map((x) => x.name).sort();
    return {
      item: pick(d.itemsArray), block: pick(d.blocksArray), entity_type: pick(d.entitiesArray), mob_effect: pick(d.effectsArray),
      enchantment: pick(d.enchantmentsArray), particle_type: pick(d.particlesArray), biome: pick(d.biomesArray),
      sound_event: pick((d as unknown as { soundsArray?: { name: string }[] }).soundsArray)
    };
  } catch {
    return {};
  }
}

/** Split a command on spaces, keeping [...], {...} and quoted strings (item components, NBT, JSON) as one token. */
export function tokenizeCommand(command: string): string[] {
  const out: string[] = [];
  let cur = '', depth = 0, quote = '';
  for (const ch of command.trim().replace(/^\//, '')) {
    if (quote) {
      cur += ch;
      if (ch === quote && cur[cur.length - 2] !== '\\') quote = '';
    } else if (ch === '"' || ch === "'") { quote = ch; cur += ch; }
    else if (ch === '[' || ch === '{') { depth++; cur += ch; }
    else if (ch === ']' || ch === '}') { depth = Math.max(0, depth - 1); cur += ch; }
    else if (/\s/.test(ch) && depth === 0) { if (cur) out.push(cur); cur = ''; }
    else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

/** Heuristic: match a command string against the known syntax lines of a version. */
export function validateCommand(version: string, command: string): { ok: boolean; matches: string[]; hint?: string } {
  const tokens = tokenizeCommand(command);
  const lines = commandLines(version).filter((l) => l.split(' ')[0] === tokens[0]);
  if (lines.length === 0) return { ok: false, matches: [], hint: `"${tokens[0]}" is not a command in ${version}` };
  // Aliases such as "tp → teleport" or "w → msg": validate against the target command.
  const alias = lines.length === 1 ? lines[0].match(new RegExp(`^${tokens[0]} → (\\S+)$`)) : null;
  if (alias && alias[1] !== tokens[0] && !alias[1].startsWith('(')) {
    return validateCommand(version, [alias[1], ...tokens.slice(1)].join(' '));
  }
  const width = (arg: string) => {
    if (/:(vec3|block_pos)\b/.test(arg)) return 3;
    if (/:(vec2|column_pos|rotation)\b/.test(arg)) return 2;
    if (/text…|:message\b|:component\b|:nbt_compound_tag\b|:style\b/.test(arg)) return Infinity;
    return 1;
  };
  const scored = lines.map((line) => {
    const parts = line.replace(/ → .*$/, '').split(' ');
    let i = 0, ok = true, consumed = 0;
    for (const p of parts) {
      if (i >= tokens.length) { ok = false; break; }
      if (p.startsWith('<')) {
        const w = width(p);
        if (w === Infinity) { i = tokens.length; consumed = parts.length; break; }
        i += w;
      } else if (p !== tokens[i]) { ok = false; break; } else i++;
      consumed++;
    }
    const exact = ok && i === tokens.length && consumed === parts.length;
    return { line, exact, prefix: consumed };
  });
  const exact = scored.filter((s) => s.exact).map((s) => s.line);
  if (exact.length) return { ok: true, matches: exact.slice(0, 5) };
  const best = Math.max(...scored.map((s) => s.prefix));
  return { ok: false, matches: scored.filter((s) => s.prefix === best).map((s) => s.line).slice(0, 8), hint: 'No exact match: closest syntaxes listed' };
}

export function registerKnowledgeTools(factory: ToolFactory, ctx: ServerContext): void {
  const ok = (t: string) => factory.createResponse(t);
  const ver = async (v?: string) => v ?? (await ctx.server.mcVersion());

  factory.registerAdminTool(
    'mc-version',
    'Which Minecraft version the managed server runs, the Java it needs, and which command features exist in it (with what changed in later versions). Call this before writing commands for an unfamiliar server.',
    { version: z.string().optional().describe('Check another version instead of the server\'s') },
    async ({ version }) => {
      const v = await ver(version);
      const have = FEATURES.filter(([min]) => atLeast(v, min)).map(([min, f]) => `  ${min}: ${f}`);
      const missing = FEATURES.filter(([min]) => !atLeast(v, min)).map(([min, f]) => `  ${min}: ${f}`);
      const known = resolveVersion(v);
      return ok([
        `Minecraft ${v}${version ? '' : ` (server ${ctx.server.serverDir})`}`,
        `Java required: ${ServerManager.requiredJava(v)}+`,
        `Command syntax: ${atLeast(v, '1.13') ? 'Brigadier (1.13+)' : 'LEGACY 1.8-1.12 (see commands-search, uses legacy.json)'}`,
        `Knowledge base: ${known ? `exact data for ${known}` : 'none'}; ${availableVersions().length} versions available (${availableVersions()[0]} … ${availableVersions().slice(-1)[0]})`,
        `Available features:\n${have.join('\n')}`,
        missing.length ? `NOT available (newer versions):\n${missing.join('\n')}` : ''
      ].filter(Boolean).join('\n'));
    }
  );

  factory.registerAdminTool(
    'commands-search',
    'Exact syntax of Minecraft commands for a specific version (defaults to the server\'s version), from Mojang\'s own command tree. Search by command ("give", "execute if", "gamerule") or keyword ("bossbar set"). Always check here before using a command you are not 100% sure about for that version.',
    {
      query: z.string().describe('Command or words, e.g. "effect give", "execute store", "particle"'),
      version: z.string().optional(),
      limit: z.number().int().min(1).max(300).default(60)
    },
    async ({ query, version, limit }) => {
      const v = await ver(version);
      if (!atLeast(v, '1.13')) {
        const q = query.toLowerCase().split(' ')[0];
        const hits = legacyCommands().filter((c) => c.name.includes(q) || c.syntax.some((s) => s.includes(q)));
        return ok(`Minecraft ${v} (legacy syntax):\n` + (hits.map((c) => `${c.name}${c.since ? ` (since ${c.since})` : ''}\n  ${c.syntax.join('\n  ')}${c.notes ? `\n  note: ${c.notes}` : ''}`).join('\n') || 'not found'));
      }
      const exact = resolveVersion(v);
      const lines = searchCommands(v, query, limit);
      return ok(`Minecraft ${exact}${exact !== v ? ` (closest data to ${v})` : ''} — ${lines.length} syntax line(s):\n${lines.join('\n') || 'not found'}\nLegend: <name:type>, entities=selector (@a/@p/@e[...]), vec3="x y z" (~ ^ allowed), "→" = continues as another command.`);
    }
  );

  factory.registerAdminTool(
    'commands-list',
    'All top-level commands that exist in a Minecraft version.',
    { version: z.string().optional() },
    async ({ version }) => {
      const v = await ver(version);
      if (!atLeast(v, '1.13')) return ok(`Legacy ${v}: ${legacyCommands().map((c) => c.name).join(', ')}`);
      return ok(`Minecraft ${resolveVersion(v)}: ${topLevelCommands(v).join(', ')}`);
    }
  );

  factory.registerAdminTool(
    'commands-diff',
    'What changed in commands between two Minecraft versions (new/removed commands, added/removed syntaxes). Optionally only one command.',
    { from: z.string(), to: z.string(), command: z.string().optional(), limit: z.number().int().default(120) },
    async ({ from, to, command, limit }) => {
      const d = diffVersions(from, to, command);
      return ok([
        `${resolveVersion(from)} → ${resolveVersion(to)}${command ? ` (${command})` : ''}`,
        `New commands: ${d.newCommands.join(', ') || '-'}`,
        `Removed commands: ${d.removedCommands.join(', ') || '-'}`,
        `+ added syntax (${d.added.length}):\n${d.added.slice(0, limit).map((l) => '+ ' + l).join('\n')}`,
        `- removed syntax (${d.removed.length}):\n${d.removed.slice(0, limit).map((l) => '- ' + l).join('\n')}`
      ].join('\n'));
    }
  );

  factory.registerAdminTool(
    'commands-history',
    'History of one command across all versions: when it appeared, when removed, and every version where its syntax changed.',
    { command: z.string() },
    async ({ command }) => {
      const file = path.join(KNOWLEDGE_DIR, 'index.json');
      const idx = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, { since: string; until?: string; changedIn: string[] }> : {};
      const e = idx[command];
      const legacy = legacyCommands().find((c) => c.name === command);
      if (!e && !legacy) return ok(`No data for "${command}"`);
      return ok([
        legacy ? `Legacy (1.8-1.12): ${legacy.syntax.join(' | ')}${legacy.notes ? ` — ${legacy.notes}` : ''}` : '',
        e ? `Brigadier data: since ${e.since}${e.until ? `, removed in ${e.until}` : ', still present'}` : '',
        e?.changedIn.length ? `Syntax changed in: ${e.changedIn.join(', ')}\nUse commands-diff {from,to,command:"${command}"} to see exactly what changed.` : ''
      ].filter(Boolean).join('\n'));
    }
  );

  factory.registerAdminTool(
    'commands-validate',
    'Check a command against the exact syntax of a version BEFORE running it (heuristic token match). Returns the matching syntax or the closest ones.',
    { command: z.string(), version: z.string().optional() },
    async ({ command, version }) => {
      const v = await ver(version);
      if (!atLeast(v, '1.13')) return ok(`Legacy ${v}: validation not available; see commands-search.`);
      const r = validateCommand(v, command);
      return ok(`${r.ok ? '✔ valid' : '✖ not matched'} for ${resolveVersion(v)}${r.hint ? ` — ${r.hint}` : ''}\n${r.matches.join('\n')}`);
    }
  );

  factory.registerAdminTool(
    'registry-search',
    'Valid ids for a version: items, blocks, entities, effects, enchantments, particles, sounds, biomes, structures, features... (registry examples: item, block, entity_type, mob_effect, enchantment, particle_type, sound_event, worldgen/structure, worldgen/configured_feature, game_event). Use it to get exact names (they change between versions).',
    {
      registry: z.string().describe('e.g. item, block, entity_type, mob_effect, particle_type, sound_event, enchantment, worldgen/structure'),
      query: z.string().optional(),
      version: z.string().optional(),
      limit: z.number().int().min(1).max(500).default(80)
    },
    async ({ registry, query, version, limit }) => {
      const v = await ver(version);
      let reg = registries(v);
      let source = `Mojang reports ${resolveVersion(v)}`;
      if (!reg[registry]) {
        reg = registryFallback(v);
        source = `minecraft-data ${v}`;
      }
      const list = reg[registry];
      if (!list) {
        return ok(`Registry "${registry}" not found for ${v}. Available: ${Object.keys({ ...registries(v), ...registryFallback(v) }).slice(0, 80).join(', ')}`);
      }
      const q = query?.toLowerCase();
      const hits = q ? list.filter((x) => x.toLowerCase().includes(q)) : list;
      return ok(`${registry} (${source}): ${hits.length} match(es)\n${hits.slice(0, limit).join(', ')}`);
    }
  );

  factory.registerAdminTool(
    'gamerules-list',
    'Gamerule names exactly as a version spells them (1.21.11 renamed them to snake_case). world-settings translates old names automatically.',
    { version: z.string().optional() },
    async ({ version }) => {
      const v = await ver(version);
      if (!atLeast(v, '1.13')) return ok(legacyCommands().find((c) => c.name === 'gamerule')?.notes ?? 'n/a');
      return ok(`Gamerules in ${resolveVersion(v)}:\n${gamerules(v).join(', ')}`);
    }
  );

  factory.registerAdminTool(
    'server-versions',
    'List Minecraft versions available to install with Paper (server-install), newest first, with the Java each one needs.',
    { limit: z.number().int().default(40) },
    async ({ limit }) => {
      const res = await fetch('https://fill.papermc.io/v3/projects/paper', { headers: { 'User-Agent': USER_AGENT } });
      const data = await res.json() as { versions: Record<string, string[]> };
      const all = Object.values(data.versions).flat().filter((v) => !/(pre|rc)/i.test(v)).sort((a, b) => compareVersions(b, a));
      return ok(all.slice(0, limit).map((v) => `${v} (Java ${ServerManager.requiredJava(v)}+)`).join('\n'));
    }
  );
}
