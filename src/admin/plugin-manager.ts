import fs from 'node:fs';
import path from 'node:path';
import { USER_AGENT, ServerManager } from './server-manager.js';
import { readZipBuffer } from './plugin-dev.js';

export interface PluginSearchResult {
  source: 'modrinth' | 'hangar';
  id: string;
  name: string;
  description: string;
  downloads: number;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

function safeJarName(name: string): string {
  const base = path.basename(name).replace(/[^A-Za-z0-9._+-]/g, '_');
  return base.toLowerCase().endsWith('.jar') ? base : `${base}.jar`;
}

/**
 * Java major a plugin jar needs, from the class-file version of its main class
 * (class major 52 = Java 8, 65 = Java 21, 69 = Java 25). 0 when it can't tell.
 */
export function jarJavaVersion(jar: Buffer): number {
  try {
    const zip = readZipBuffer(jar);
    const yml = (zip.get('paper-plugin.yml') ?? zip.get('plugin.yml'))?.().toString('utf8') ?? '';
    const main = /^main:\s*['"]?([\w.$]+)/m.exec(yml)?.[1];
    const entry = main ? zip.get(`${main.replace(/\./g, '/')}.class`) : undefined;
    const cls = entry?.();
    if (!cls || cls.readUInt32BE(0) !== 0xcafebabe) return 0;
    return cls.readUInt16BE(6) - 44;
  } catch {
    return 0;
  }
}

export class PluginManager {
  constructor(private server: ServerManager) {}

  private gameVersion(): Promise<string> {
    return this.server.mcVersion();
  }

  list(): { file: string; sizeKb: number }[] {
    const dir = this.server.pluginsDir;
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((f) => f.toLowerCase().endsWith('.jar'))
      .map((f) => ({ file: f, sizeKb: Math.round(fs.statSync(path.join(dir, f)).size / 1024) }));
  }

  remove(file: string): string {
    const target = this.server.resolveInside(path.join('plugins', path.basename(file)));
    if (!fs.existsSync(target)) throw new Error(`Plugin file not found: ${file}`);
    fs.unlinkSync(target);
    return `Removed plugins/${path.basename(file)}. Restart the server to unload it.`;
  }

  async search(query: string, gameVersion?: string, limit = 10): Promise<PluginSearchResult[]> {
    const version = gameVersion ?? await this.gameVersion();
    const facets: string[][] = [['project_type:plugin'], ['categories:paper', 'categories:spigot', 'categories:bukkit']];
    if (version) facets.push([`versions:${version}`]);
    const modrinth = getJson<{ hits: { slug: string; title: string; description: string; downloads: number }[] }>(
      `https://api.modrinth.com/v2/search?limit=${limit}&query=${encodeURIComponent(query)}&facets=${encodeURIComponent(JSON.stringify(facets))}`
    ).then((r) => r.hits.map((h) => ({ source: 'modrinth' as const, id: h.slug, name: h.title, description: h.description, downloads: h.downloads })))
      .catch(() => [] as PluginSearchResult[]);

    const hangar = getJson<{ result: { name: string; namespace: { owner: string; slug: string }; description: string; stats: { downloads: number } }[] }>(
      `https://hangar.papermc.io/api/v1/projects?limit=${limit}&query=${encodeURIComponent(query)}&platform=PAPER`
    ).then((r) => r.result.map((p) => ({ source: 'hangar' as const, id: p.namespace.slug, name: p.name, description: p.description, downloads: p.stats.downloads })))
      .catch(() => [] as PluginSearchResult[]);

    const all = (await Promise.all([modrinth, hangar])).flat();
    return all.sort((a, b) => b.downloads - a.downloads);
  }

  /** Java major the server runs on (the JDK the MCP starts it with), or the minimum for its version. */
  async serverJava(gameVersion?: string): Promise<number> {
    const mc = gameVersion ?? await this.gameVersion();
    const need = mc ? ServerManager.requiredJava(mc) : 0;
    if (this.server.isRemote) return need || 21;
    try {
      const chosen = this.server.findJava(mc || undefined);
      const major = this.server.listJavas().find((j) => j.path === chosen)?.major;
      if (major) return major;
    } catch { /* no java found: fall back */ }
    return need || 21;
  }

  private async download(url: string): Promise<Buffer> {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    // A jar is a zip: check the PK magic so we never drop an HTML error page into plugins/.
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('Downloaded file is not a .jar');
    return bytes;
  }

  private save(bytes: Buffer, fileName: string): string {
    fs.mkdirSync(this.server.pluginsDir, { recursive: true });
    const target = path.join(this.server.pluginsDir, safeJarName(fileName));
    fs.writeFileSync(target, bytes);
    return target;
  }

  async install(params: { source: 'modrinth' | 'hangar' | 'url'; id: string; gameVersion?: string; fileName?: string }): Promise<string> {
    const version = params.gameVersion ?? await this.gameVersion();
    const java = await this.serverJava(version);
    const tooNew = (bytes: Buffer) => {
      const needs = jarJavaVersion(bytes);
      return needs && needs > java ? needs : 0;
    };

    if (params.source === 'modrinth') {
      const qs = `loaders=${encodeURIComponent(JSON.stringify(['paper', 'spigot', 'bukkit', 'purpur']))}` +
        (version ? `&game_versions=${encodeURIComponent(JSON.stringify([version]))}` : '');
      const versions = await getJson<{ version_number: string; version_type?: string; loaders?: string[]; files: { url: string; filename: string; primary: boolean }[] }[]>(
        `https://api.modrinth.com/v2/project/${encodeURIComponent(params.id)}/version?${qs}`
      );
      if (versions.length === 0) throw new Error(`No Modrinth release of "${params.id}" for Paper${version ? ` ${version}` : ''}`);
      // Newest stable first, then betas. Some builds are tagged for this Minecraft but compiled for a newer Java:
      // open each jar and step back until one runs on the server's Java.
      // A project may publish separate Paper and Spigot builds of the same version: a Paper build goes first.
      const paperFirst = (list: typeof versions) => [...list.filter((v) => v.loaders?.includes('paper')), ...list.filter((v) => !v.loaders?.includes('paper'))];
      const ordered = [...paperFirst(versions.filter((v) => v.version_type === 'release')), ...paperFirst(versions.filter((v) => v.version_type !== 'release'))];
      const skipped: string[] = [];
      for (const v of ordered.slice(0, 8)) {
        // Some projects ship one version with several jars (paper / spigot / javadoc): prefer the Paper one.
        const jars = v.files.filter((f) => f.filename.endsWith('.jar') && !/-(javadoc|sources)\.jar$/i.test(f.filename));
        const file = jars.find((f) => /paper/i.test(f.filename)) ?? jars.find((f) => f.primary) ?? jars[0] ?? v.files[0];
        const bytes = await this.download(file.url);
        const needs = tooNew(bytes);
        if (needs) { skipped.push(`${v.version_number} (Java ${needs})`); continue; }
        const target = this.save(bytes, file.filename);
        const tag = v.version_type && v.version_type !== 'release' ? ` (${v.version_type})` : '';
        const note = skipped.length ? ` Skipped builds that need a newer Java than the server's ${java}: ${skipped.join(', ')}.` : '';
        return `Installed ${params.id} ${v.version_number}${tag} (Modrinth) -> plugins/${path.basename(target)} (${Math.round(bytes.length / 1024)} KB).${note} Restart the server to load it.`;
      }
      const needMax = Math.min(...skipped.map((x) => parseInt(/Java (\d+)/.exec(x)?.[1] ?? '99', 10)));
      const have = this.server.isRemote ? [] : this.server.listJavas().filter((j) => j.major >= needMax);
      const hint = have.length
        ? ` Java ${have[0].major} is installed here: run server-java {major:${needMax}} and restart (Paper runs fine on newer Java), then install again.`
        : ` Install a JDK ${needMax}+ (e.g. winget install Microsoft.OpenJDK.${needMax}), then server-java {major:${needMax}}, or use another plugin.`;
      throw new Error(`Every recent build of "${params.id}" for ${version} needs a newer Java than the server's Java ${java} (${skipped.join(', ')}).${hint}`);
    }

    let url: string;
    let fileName: string;
    let label: string;
    if (params.source === 'hangar') {
      const latest = await fetch(`https://hangar.papermc.io/api/v1/projects/${encodeURIComponent(params.id)}/latestrelease`, {
        headers: { 'User-Agent': USER_AGENT }
      });
      if (!latest.ok) throw new Error(`Hangar project "${params.id}" not found (HTTP ${latest.status})`);
      const ver = (await latest.text()).trim();
      url = `https://hangar.papermc.io/api/v1/projects/${encodeURIComponent(params.id)}/versions/${encodeURIComponent(ver)}/PAPER/download`;
      fileName = `${params.id}-${ver}.jar`;
      label = `${params.id} ${ver} (Hangar)`;
    } else {
      if (!/^https:\/\//i.test(params.id)) throw new Error('URL installs must use https://');
      url = params.id;
      fileName = params.fileName ?? (new URL(url).pathname.split('/').pop() || 'plugin.jar');
      label = url;
    }
    const bytes = await this.download(url);
    const needs = tooNew(bytes);
    if (needs) throw new Error(`${label} is compiled for Java ${needs}, but the server runs Java ${java}. It would not load.`);
    const target = this.save(bytes, fileName);
    return `Installed ${label} -> plugins/${path.basename(target)} (${Math.round(bytes.length / 1024)} KB). Restart the server to load it.`;
  }
}
