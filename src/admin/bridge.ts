import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ServerManager } from './server-manager.js';
import { PluginDev } from './plugin-dev.js';
import { Blueprint } from './builder.js';

const SOURCE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bridge');
const SOURCE = path.join(SOURCE_DIR, 'McpBridge.java');
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#$%&*+-=?@^~!<>/|()[]{}:;,\'"`';

/** Companion plugin: persistent structure templates + reading blocks (capture builds as blueprints). */
export class Bridge {
  constructor(private server: ServerManager, private dev: PluginDev) {}

  async status(): Promise<string> {
    return this.server.command('mcpbridge').catch(() => '');
  }

  async isLoaded(): Promise<boolean> {
    return (await this.status()).includes('McpBridge ok');
  }

  /** True when the installed McpBridge runs the automation engine in-server (24/7). */
  async hasAutomation(): Promise<boolean> {
    return /McpBridge ok .*automation/.test(await this.status());
  }

  async install(restart: boolean): Promise<string> {
    const projects = this.dev.listProjects().map((p) => p.name);
    if (!projects.includes('McpBridge')) {
      this.dev.create({
        name: 'McpBridge',
        description: 'Companion plugin for minecraft-mcp-server (24/7 automation, structures, block capture)',
        commands: [{ name: 'mcpbridge', description: 'minecraft-mcp bridge', permission: 'mcpbridge.use' }]
      }, fs.readFileSync(SOURCE, 'utf8'), await this.server.mcVersion());
    }
    for (const f of fs.readdirSync(SOURCE_DIR).filter((x) => x.endsWith('.java'))) {
      this.dev.write('McpBridge', f, fs.readFileSync(path.join(SOURCE_DIR, f), 'utf8'));
    }
    const r = await this.dev.build('McpBridge', true);
    if (!r.ok) throw new Error(`McpBridge build failed:\n${r.output}`);
    if (restart && !this.server.isRemote) {
      await this.server.stop();
      await this.server.start();
      return `McpBridge built and loaded: ${(await this.isLoaded()) ? 'OK' : 'not answering yet'}`;
    }
    return 'McpBridge built into plugins/. Restart the server to load it.';
  }

  async saveStructure(id: string, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, entities: boolean): Promise<string> {
    const world = this.server.readProperties().get('level-name') ?? 'world';
    return this.server.command(`mcpbridge structure-save ${id} ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${world} ${entities}`);
  }

  /** Read a region and turn it into a blueprint (air -> skipped unless includeAir). */
  async capture(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, includeAir: boolean): Promise<Blueprint & { size: number[]; blocks: number }> {
    const out = (await this.server.command(`mcpbridge blocks ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z}`)).replace(/§./g, '');
    if (!out.includes('SIZE|')) throw new Error(out || 'No answer from McpBridge (run bridge-install)');
    return Bridge.decode(out, includeAir);
  }

  static decode(out: string, includeAir: boolean): Blueprint & { size: number[]; blocks: number } {
    const get = (k: string) => (out.match(new RegExp(`${k}\\|([^\\n]*)`)) ?? [])[1] ?? '';
    const [sx, sy, sz] = get('SIZE').split(',').map(Number);
    const states = get('PAL').split(';');
    const seq: number[] = [];
    for (const part of get('RLE').split(',').filter(Boolean)) {
      const [idx, count] = part.split('*').map(Number);
      for (let i = 0; i < count; i++) seq.push(idx);
    }
    const palette: Record<string, string> = {};
    const charOf = new Map<number, string>();
    let next = 0;
    states.forEach((st, i) => {
      if (st === 'air' || st === 'cave_air' || st === 'void_air') {
        if (includeAir) { charOf.set(i, '_'); palette['_'] = 'air'; } else charOf.set(i, '.');
        return;
      }
      if (next >= CHARS.length) throw new Error(`Too many distinct block states (${states.length}); capture a smaller area`);
      const c = CHARS[next++];
      charOf.set(i, c);
      palette[c] = st;
    });
    const layers: string[][] = [];
    let p = 0, blocks = 0;
    for (let y = 0; y < sy; y++) {
      const layer: string[] = [];
      for (let z = 0; z < sz; z++) {
        let row = '';
        for (let x = 0; x < sx; x++) {
          const ch = charOf.get(seq[p++]) ?? '.';
          if (ch !== '.') blocks++;
          row += ch;
        }
        layer.push(row);
      }
      layers.push(layer);
    }
    return { layers, palette, size: [sx, sy, sz], blocks };
  }
}
