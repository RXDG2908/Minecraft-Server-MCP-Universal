import fs from 'node:fs';
import path from 'node:path';
import { USER_AGENT, ServerManager } from './server-manager.js';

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

  async install(params: { source: 'modrinth' | 'hangar' | 'url'; id: string; gameVersion?: string }): Promise<string> {
    const version = params.gameVersion ?? await this.gameVersion();
    let url: string;
    let fileName: string;
    let label: string;

    if (params.source === 'modrinth') {
      const qs = `loaders=${encodeURIComponent(JSON.stringify(['paper', 'spigot', 'bukkit', 'purpur']))}` +
        (version ? `&game_versions=${encodeURIComponent(JSON.stringify([version]))}` : '');
      const versions = await getJson<{ version_number: string; files: { url: string; filename: string; primary: boolean }[] }[]>(
        `https://api.modrinth.com/v2/project/${encodeURIComponent(params.id)}/version?${qs}`
      );
      if (versions.length === 0) throw new Error(`No Modrinth release of "${params.id}" for Paper${version ? ` ${version}` : ''}`);
      const file = versions[0].files.find((f) => f.primary) ?? versions[0].files[0];
      url = file.url;
      fileName = file.filename;
      label = `${params.id} ${versions[0].version_number} (Modrinth)`;
    } else if (params.source === 'hangar') {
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
      fileName = new URL(url).pathname.split('/').pop() || 'plugin.jar';
      label = url;
    }

    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    // A jar is a zip: check the PK magic so we never drop an HTML error page into plugins/.
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('Downloaded file is not a .jar');

    fs.mkdirSync(this.server.pluginsDir, { recursive: true });
    const target = path.join(this.server.pluginsDir, safeJarName(fileName));
    fs.writeFileSync(target, bytes);
    return `Installed ${label} -> plugins/${path.basename(target)} (${Math.round(bytes.length / 1024)} KB). Restart the server to load it.`;
  }
}
