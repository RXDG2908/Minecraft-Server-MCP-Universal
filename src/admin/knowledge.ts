import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Versioned command knowledge.
 * - knowledge/commands/<version>.txt : one executable syntax per line, generated from Mojang's official
 *   data generator (`--reports` -> commands.json) for every release >= 1.13.
 * - knowledge/registries/<version>.json : registry entries (items, blocks, effects, particles, sounds, entities...)
 * - knowledge/legacy.json : curated syntax for 1.8 - 1.12 (pre-Brigadier).
 */

export const KNOWLEDGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'knowledge');

export interface BrigadierNode {
  type: 'root' | 'literal' | 'argument';
  children?: Record<string, BrigadierNode>;
  executable?: boolean;
  redirect?: string[];
  parser?: string;
  properties?: Record<string, unknown>;
  /** 26.4+ report format: argument type + its properties live here. */
  argument?: { type: string; players_only?: boolean; single_result?: boolean; [k: string]: unknown };
}

// ---------------- versions ----------------

export function parseVersion(v: string): number[] {
  return v.split(/[.-]/).map((p) => (/^\d+$/.test(p) ? parseInt(p, 10) : 0));
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a), pb = parseVersion(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export const atLeast = (v: string, min: string) => compareVersions(v, min) >= 0;

// ---------------- flatten ----------------

function argLabel(name: string, node: BrigadierNode): string {
  const arg = node.argument;
  const parser = (node.parser ?? arg?.type ?? '').replace(/^(minecraft|brigadier):/, '');
  const props: Record<string, unknown> = { ...(node.properties ?? {}), ...(arg ?? {}) };
  if (arg && 'players_only' in arg) props.type = arg.players_only ? 'players' : 'entities';
  if (arg && 'single_result' in arg) props.amount = arg.single_result ? 'single' : 'multiple';
  let extra = '';
  if (parser === 'entity') extra = props.amount === 'single' ? (props.type === 'players' ? ':player' : ':entity') : (props.type === 'players' ? ':players' : ':entities');
  else if (parser === 'resource' || parser === 'resource_or_tag' || parser === 'resource_key' || parser === 'resource_selector' || parser === 'resource_or_tag_key') {
    extra = `:${String(props.registry ?? 'resource').replace(/^minecraft:/, '')}`;
  } else if (parser === 'integer' || parser === 'float' || parser === 'double' || parser === 'long') {
    const min = props.min !== undefined ? props.min : '';
    const max = props.max !== undefined ? props.max : '';
    extra = `:${parser}${min !== '' || max !== '' ? `(${min}..${max})` : ''}`;
  } else if (parser === 'string') extra = `:${props.type === 'greedy' ? 'text…' : props.type === 'phrase' ? '"string"' : 'word'}`;
  else if (parser) extra = `:${parser}`;
  return `<${name}${extra}>`;
}

/** Flatten a Brigadier tree into one line per executable path. Redirects are shown as "→ <target>". */
export function flattenTree(root: BrigadierNode, maxLines = 200000): string[] {
  const out: string[] = [];
  const walk = (node: BrigadierNode, parts: string[], depth: number) => {
    if (out.length >= maxLines || depth > 40) return;
    if (node.executable && parts.length) out.push(parts.join(' '));
    if (node.redirect) {
      out.push(`${parts.join(' ')} → ${node.redirect.length ? node.redirect.join(' ') : '(root: any command)'}`);
      return;
    }
    if (!node.children && !node.executable && parts.length && node.type !== 'root') {
      // e.g. "execute run" redirects to root without a redirect field in some versions
      out.push(`${parts.join(' ')} → (any command)`);
      return;
    }
    for (const [name, child] of Object.entries(node.children ?? {})) {
      walk(child, [...parts, child.type === 'literal' ? name : argLabel(name, child)], depth + 1);
    }
  };
  walk(root, [], 0);
  return out;
}

/** Gamerule names as the version expects them (taken from the gamerule command subtree). */
export function gamerulesFromTree(root: BrigadierNode): string[] {
  const g = root.children?.gamerule?.children ?? {};
  return Object.keys(g).filter((k) => !k.startsWith('minecraft:')).sort();
}

// ---------------- loading ----------------

const cache = new Map<string, string[]>();

export function availableVersions(): string[] {
  const dir = path.join(KNOWLEDGE_DIR, 'commands');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).sort(compareVersions);
}

export interface LegacyCommand { name: string; syntax: string[]; since?: string; notes?: string }

export function legacyCommands(): LegacyCommand[] {
  const file = path.join(KNOWLEDGE_DIR, 'legacy.json');
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as { commands: LegacyCommand[] }).commands : [];
}

/** Closest known version <= requested (or the oldest known if older). */
export function resolveVersion(version: string): string | null {
  const all = availableVersions();
  if (all.length === 0) return null;
  if (all.includes(version)) return version;
  const lower = all.filter((v) => compareVersions(v, version) <= 0);
  return lower.length ? lower[lower.length - 1] : all[0];
}

export function commandLines(version: string): string[] {
  const v = resolveVersion(version);
  if (!v) return [];
  if (!cache.has(v)) {
    cache.set(v, fs.readFileSync(path.join(KNOWLEDGE_DIR, 'commands', `${v}.txt`), 'utf8').split('\n').filter(Boolean));
  }
  return cache.get(v)!;
}

export function topLevelCommands(version: string): string[] {
  return [...new Set(commandLines(version).map((l) => l.split(' ')[0]))].sort();
}

export function searchCommands(version: string, query: string, limit = 60): string[] {
  const q = query.trim().replace(/^\//, '').toLowerCase();
  const lines = commandLines(version);
  const exactRoot = lines.filter((l) => l.split(' ')[0] === q.split(' ')[0] && l.toLowerCase().startsWith(q));
  const pool = exactRoot.length ? exactRoot : lines.filter((l) => l.toLowerCase().includes(q));
  return pool.slice(0, limit);
}

export function diffVersions(from: string, to: string, command?: string): { added: string[]; removed: string[]; newCommands: string[]; removedCommands: string[] } {
  const filter = (ls: string[]) => (command ? ls.filter((l) => l.split(' ')[0] === command) : ls);
  const a = new Set(filter(commandLines(from)));
  const b = new Set(filter(commandLines(to)));
  const ca = new Set([...a].map((l) => l.split(' ')[0]));
  const cb = new Set([...b].map((l) => l.split(' ')[0]));
  return {
    added: [...b].filter((l) => !a.has(l)),
    removed: [...a].filter((l) => !b.has(l)),
    newCommands: [...cb].filter((c) => !ca.has(c)),
    removedCommands: [...ca].filter((c) => !cb.has(c))
  };
}

export function registries(version: string): Record<string, string[]> {
  const v = resolveVersion(version);
  if (!v) return {};
  const file = path.join(KNOWLEDGE_DIR, 'registries', `${v}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

export function gamerules(version: string): string[] {
  const v = resolveVersion(version);
  if (!v) return [];
  const file = path.join(KNOWLEDGE_DIR, 'gamerules', `${v}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
}

/** Map any gamerule spelling (keepInventory, keep_inventory, minecraft:keep_inventory) to this version's name. */
export function normalizeGamerule(version: string, name: string): string {
  const rules = gamerules(version);
  if (rules.length === 0 || rules.includes(name)) return name;
  const key = (s: string) => s.replace(/^minecraft:/, '').replace(/[_\s]/g, '').toLowerCase();
  return rules.find((r) => key(r) === key(name)) ?? name;
}

/** Index of when each top-level command appeared/disappeared and in which versions its syntax changed. */
export function buildIndex(): Record<string, { since: string; until?: string; changedIn: string[] }> {
  const versions = availableVersions();
  const idx: Record<string, { since: string; until?: string; changedIn: string[] }> = {};
  let prev: Map<string, string> = new Map();
  for (const v of versions) {
    const byCmd = new Map<string, string[]>();
    for (const l of commandLines(v)) {
      const c = l.split(' ')[0];
      if (!byCmd.has(c)) byCmd.set(c, []);
      byCmd.get(c)!.push(l);
    }
    const sig = new Map([...byCmd].map(([c, ls]) => [c, ls.join('\n')]));
    for (const [c, s] of sig) {
      if (!idx[c]) idx[c] = { since: v, changedIn: [] };
      else if (prev.has(c) && prev.get(c) !== s) idx[c].changedIn.push(v);
      else if (!prev.has(c)) idx[c].changedIn.push(`${v} (re-added)`);
      delete idx[c].until;
    }
    for (const c of prev.keys()) if (!sig.has(c) && idx[c] && !idx[c].until) idx[c].until = v;
    prev = sig;
  }
  return idx;
}
