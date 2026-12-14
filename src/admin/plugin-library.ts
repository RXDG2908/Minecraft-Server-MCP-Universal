/**
 * Plugin workshop: a curated catalog (knowledge/plugin-catalog.json) with live data from Modrinth/Hangar,
 * detection of installed plugins, recommendations for the server, an essentials pack and safe updates.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { KNOWLEDGE_DIR } from './knowledge.js';
import { readZip } from './plugin-dev.js';
import { jarJavaVersion } from './plugin-manager.js';
import { USER_AGENT } from './server-manager.js';

export interface CatalogSource { source: 'modrinth' | 'hangar' | 'url'; id: string; file?: string }
export interface CatalogEntry {
  id: string;
  name: string;
  category: string;
  /** true = always in the essentials pack; "offline" = only when online-mode=false. */
  essential?: boolean | 'offline';
  pluginName: string;
  sources: CatalogSource[];
  tags: string[];
  description: string;
  tip?: string;
  requires?: string[];
  conflicts?: string[];
  recommendWhen?: 'offline-public';
}
export interface Catalog {
  updated: string;
  categories: Record<string, string>;
  profiles: Record<string, { label: string; tags: string[] }>;
  plugins: CatalogEntry[];
}

export function loadCatalog(file = path.join(KNOWLEDGE_DIR, 'plugin-catalog.json')): Catalog {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Catalog;
}

// ───────── installed plugins ─────────

export interface InstalledPlugin { file: string; name: string; version: string; catalogId?: string; sha1: string; javaNeeded: number }

/** Reads name/version from plugin.yml (or paper-plugin.yml) inside each jar. */
export function scanInstalled(pluginsDir: string, catalog: Catalog): InstalledPlugin[] {
  if (!fs.existsSync(pluginsDir)) return [];
  const byName = new Map(catalog.plugins.map((p) => [p.pluginName.toLowerCase(), p.id]));
  const out: InstalledPlugin[] = [];
  for (const file of fs.readdirSync(pluginsDir).filter((f) => f.toLowerCase().endsWith('.jar'))) {
    const full = path.join(pluginsDir, file);
    let name = path.parse(file).name;
    let version = '?';
    try {
      const zip = readZip(full);
      const yml = (zip.get('paper-plugin.yml') ?? zip.get('plugin.yml'))?.().toString('utf8') ?? '';
      name = /^name:\s*['"]?([^'"\r\n]+)/m.exec(yml)?.[1]?.trim() ?? name;
      version = /^version:\s*['"]?([^'"\r\n]+)/m.exec(yml)?.[1]?.trim() ?? version;
    } catch { /* not a readable jar */ }
    const bytes = fs.readFileSync(full);
    const sha1 = crypto.createHash('sha1').update(bytes).digest('hex');
    out.push({ file, name, version, catalogId: byName.get(name.toLowerCase()), sha1, javaNeeded: jarJavaVersion(bytes) });
  }
  return out;
}

// ───────── live data (cached) ─────────

export interface LiveInfo { latest?: string; compatible: boolean; downloads?: number; updated?: string; prerelease?: boolean; error?: string }

const cache = new Map<string, { at: number; info: LiveInfo }>();
const TTL = 6 * 3600_000;

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

const LOADERS = ['paper', 'spigot', 'bukkit', 'purpur'];
type MrVersion = { id: string; version_number: string; version_type: string; date_published: string; files: { url: string; filename: string; primary: boolean; hashes: { sha1: string } }[]; project_id: string };

/** Newest Modrinth version for Paper on this game version, preferring stable releases. */
export function pickVersion(versions: MrVersion[]): MrVersion | undefined {
  return versions.find((v) => v.version_type === 'release') ?? versions[0];
}

export async function liveInfo(entry: CatalogEntry, gameVersion: string, refresh = false): Promise<LiveInfo> {
  const key = `${entry.id}@${gameVersion}`;
  const hit = cache.get(key);
  if (hit && !refresh && Date.now() - hit.at < TTL) return hit.info;
  const src = entry.sources[0];
  let info: LiveInfo;
  try {
    if (src.source === 'modrinth') {
      const qs = `loaders=${encodeURIComponent(JSON.stringify(LOADERS))}&game_versions=${encodeURIComponent(JSON.stringify([gameVersion]))}`;
      const [project, versions] = await Promise.all([
        getJson<{ downloads: number; updated: string }>(`https://api.modrinth.com/v2/project/${encodeURIComponent(src.id)}`),
        getJson<MrVersion[]>(`https://api.modrinth.com/v2/project/${encodeURIComponent(src.id)}/version?${qs}`),
      ]);
      const v = pickVersion(versions);
      info = { latest: v?.version_number, compatible: !!v, downloads: project.downloads, updated: project.updated?.slice(0, 10), prerelease: v ? v.version_type !== 'release' : undefined };
    } else if (src.source === 'hangar') {
      const res = await fetch(`https://hangar.papermc.io/api/v1/projects/${encodeURIComponent(src.id)}/latestrelease`, { headers: { 'User-Agent': USER_AGENT } });
      info = res.ok ? { latest: (await res.text()).trim(), compatible: true } : { compatible: false, error: `HTTP ${res.status}` };
    } else {
      info = { latest: 'latest', compatible: true };
    }
  } catch (e) {
    info = { compatible: false, error: e instanceof Error ? e.message : String(e) };
  }
  cache.set(key, { at: Date.now(), info });
  return info;
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

// ───────── recommendations ─────────

export interface ServerState { onlineMode: boolean; installedIds: Set<string>; maxPlayers?: number }
export interface Recommendation { entry: CatalogEntry; score: number; reasons: string[] }

export function essentialsFor(catalog: Catalog, state: ServerState): CatalogEntry[] {
  return catalog.plugins.filter((p) => p.essential === true || (p.essential === 'offline' && !state.onlineMode));
}

/** Ranks catalog plugins for a server profile and its current state. */
export function recommend(catalog: Catalog, state: ServerState, profile?: string, limit = 10): Recommendation[] {
  const tags = new Set(profile && catalog.profiles[profile] ? catalog.profiles[profile].tags : []);
  const installed = state.installedIds;
  const conflictsWithInstalled = (p: CatalogEntry) =>
    (p.conflicts ?? []).some((c) => installed.has(c)) || catalog.plugins.some((o) => installed.has(o.id) && (o.conflicts ?? []).includes(p.id));
  const recs: Recommendation[] = [];
  for (const p of catalog.plugins) {
    if (installed.has(p.id) || conflictsWithInstalled(p)) continue;
    let score = 0;
    const reasons: string[] = [];
    if (p.essential === true) { score += 10; reasons.push('esencial para casi cualquier server'); }
    if (p.essential === 'offline' && !state.onlineMode) { score += 9; reasons.push('tu server usa online-mode=false: sin esto nadie tiene skin'); }
    if (p.recommendWhen === 'offline-public' && !state.onlineMode) {
      const publicish = tags.has('publico') || (state.maxPlayers ?? 0) > 10;
      score += publicish ? 9 : 2;
      reasons.push(publicish ? 'online-mode=false y server abierto: cualquiera podría entrar con tu nombre' : 'útil si abres el server a desconocidos con online-mode=false');
    }
    const matched = p.tags.filter((t) => tags.has(t));
    if (matched.length) { score += 3 * matched.length; reasons.push(`encaja con: ${matched.join(', ')}`); }
    if (p.requires?.length) {
      const missing = p.requires.filter((r) => !r.split('|').some((alt) => installed.has(alt)));
      if (missing.length) { score -= 2; reasons.push(`necesita ${missing.map((m) => m.replace('|', ' o ')).join(', ')}`); }
    }
    if (score > 0) recs.push({ entry: p, score, reasons });
  }
  // only one of each conflicting group: keep the higher score
  const picked: Recommendation[] = [];
  for (const r of recs.sort((a, b) => b.score - a.score)) {
    if (picked.some((x) => (x.entry.conflicts ?? []).includes(r.entry.id) || (r.entry.conflicts ?? []).includes(x.entry.id))) continue;
    picked.push(r);
  }
  return picked.slice(0, limit);
}

/** Adds required plugins (first alternative) and orders dependencies first. */
export function withDependencies(catalog: Catalog, ids: string[], installed: Set<string>): string[] {
  const out: string[] = [];
  const visit = (id: string) => {
    if (out.includes(id) || installed.has(id)) return;
    const e = catalog.plugins.find((p) => p.id === id);
    if (!e) throw new Error(`"${id}" is not in the plugin library. Use plugin-library to see the ids.`);
    for (const req of e.requires ?? []) {
      const alts = req.split('|');
      if (!alts.some((a) => installed.has(a) || out.includes(a) || ids.includes(a))) visit(alts[0]);
    }
    out.push(id);
  };
  ids.forEach(visit);
  return out;
}

// ───────── updates ─────────

/** downgrade = the installed jar is newer than anything published for this game version (e.g. a build for a later Minecraft). */
export interface UpdateInfo { file: string; name: string; current: string; latest: string; url: string; filename: string; prerelease: boolean; downgrade: boolean }

/** Asks Modrinth which installed jars (by SHA-1) have a newer Paper build for this game version. */
export async function checkUpdates(installed: InstalledPlugin[], gameVersion: string): Promise<{ updates: UpdateInfo[]; unknown: InstalledPlugin[]; upToDate: InstalledPlugin[] }> {
  if (!installed.length) return { updates: [], unknown: [], upToDate: [] };
  const hashes = installed.map((p) => p.sha1);
  const known = await getJson<Record<string, MrVersion>>('https://api.modrinth.com/v2/version_files', { method: 'POST', body: JSON.stringify({ hashes, algorithm: 'sha1' }) }).catch(() => ({} as Record<string, MrVersion>));
  const latest = await getJson<Record<string, MrVersion>>('https://api.modrinth.com/v2/version_files/update', {
    method: 'POST', body: JSON.stringify({ hashes, algorithm: 'sha1', loaders: LOADERS, game_versions: [gameVersion] }),
  }).catch(() => ({} as Record<string, MrVersion>));
  const updates: UpdateInfo[] = [];
  const unknown: InstalledPlugin[] = [];
  const upToDate: InstalledPlugin[] = [];
  for (const p of installed) {
    const cur = known[p.sha1];
    const next = latest[p.sha1];
    if (!cur) { unknown.push(p); continue; }
    if (!next || next.id === cur.id) { upToDate.push(p); continue; }
    const f = next.files.find((x) => x.primary) ?? next.files[0];
    updates.push({
      file: p.file, name: p.name, current: cur.version_number, latest: next.version_number, url: f.url, filename: f.filename,
      prerelease: next.version_type !== 'release', downgrade: Date.parse(next.date_published) < Date.parse(cur.date_published),
    });
  }
  return { updates, unknown, upToDate };
}

/** Downloads the new jar, moves the old one to plugins/.mcp-old/<date>/ (kept as backup). */
export async function applyUpdate(pluginsDir: string, u: UpdateInfo, serverJava: number): Promise<string> {
  const res = await fetch(u.url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('Downloaded file is not a .jar');
  const needs = jarJavaVersion(bytes);
  if (needs > serverJava) throw new Error(`${u.latest} needs Java ${needs}, the server runs Java ${serverJava}: kept ${u.current}`);
  const backup = path.join(pluginsDir, '.mcp-old', new Date().toISOString().slice(0, 10));
  fs.mkdirSync(backup, { recursive: true });
  fs.renameSync(path.join(pluginsDir, u.file), path.join(backup, u.file));
  const target = path.join(pluginsDir, path.basename(u.filename).replace(/[^A-Za-z0-9._+-]/g, '_'));
  fs.writeFileSync(target, bytes);
  return `${u.name}: ${u.current} → ${u.latest} (old jar kept in plugins/.mcp-old/)`;
}
