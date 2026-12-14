// Runs big command lists as temporary datapack functions: a whole 128×128 tile per tick instead of ~20 RCON commands/s.
import fs from 'node:fs';
import path from 'node:path';
import { atLeast } from './knowledge.js';

export interface Tile { box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }; commands: string[] }
export interface PackVersion { data: number; minor?: number }
interface Server {
  isRemote: boolean;
  serverDir: string;
  readProperties(): Map<string, string>;
  command(c: string): Promise<string>;
}

/** maxCommandChainLength is 65536 by default; stay well below it. */
export const FUNCTION_CHUNK = 50000;

export function canBuildFast(server: Server, version: string): boolean {
  return !server.isRemote && !!version && atLeast(version, '1.19.4');
}

export async function runTilesFast(server: Server, version: string, pack: PackVersion, ns: string, tiles: Tile[], onProgress?: (done: number, total: number) => void): Promise<string[]> {
  const errors: string[] = [];
  const world = server.readProperties().get('level-name') || 'world';
  const dir = path.join(server.serverDir, world, 'datapacks', 'mcp_build');
  const id = ns.toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'build';
  const fdir = path.join(dir, 'data', 'mcp_build', atLeast(version, '1.21') ? 'function' : 'functions', id);
  fs.rmSync(fdir, { recursive: true, force: true });
  fs.mkdirSync(fdir, { recursive: true });
  const meta = pack.data >= 82
    ? { pack: { description: 'MCP fast builds (temporary)', min_format: [pack.data, pack.minor ?? 0], max_format: [pack.data, pack.minor ?? 0] } }
    : { pack: { pack_format: pack.data, description: 'MCP fast builds (temporary)' } };
  fs.writeFileSync(path.join(dir, 'pack.mcmeta'), JSON.stringify(meta, null, 2));
  const parts: string[][] = tiles.map((t, i) => {
    const names: string[] = [];
    for (let p = 0; p * FUNCTION_CHUNK < t.commands.length; p++) {
      const name = `t${i}_${p}`;
      fs.writeFileSync(path.join(fdir, `${name}.mcfunction`), t.commands.slice(p * FUNCTION_CHUNK, (p + 1) * FUNCTION_CHUNK).join('\n') + '\n');
      names.push(name);
    }
    return names;
  });
  try {
    await server.command('reload');
    await server.command('datapack enable "file/mcp_build"').catch(() => '');
    for (let i = 0; i < tiles.length; i++) {
      const bx = tiles[i].box;
      await server.command(`forceload add ${bx.min.x} ${bx.min.z} ${bx.max.x} ${bx.max.z}`);
      const probes = [[bx.min.x, bx.min.z], [bx.max.x, bx.min.z], [bx.min.x, bx.max.z], [bx.max.x, bx.max.z], [(bx.min.x + bx.max.x) >> 1, (bx.min.z + bx.max.z) >> 1]];
      for (let tries = 0; tries < 60; tries++) {
        const outs = await Promise.all(probes.map(([x, z]) => server.command(`execute if loaded ${x} 0 ${z}`).catch(() => '')));
        if (outs.every((o) => /passed/i.test(o))) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      for (const name of parts[i]) {
        const out = await server.command(`function mcp_build:${id}/${name}`).catch((e) => String(e));
        if (!/Executed|Running function/i.test(out)) errors.push(`${name}: ${out.slice(0, 160)}`);
      }
      await server.command(`forceload remove ${bx.min.x} ${bx.min.z} ${bx.max.x} ${bx.max.z}`).catch(() => '');
      onProgress?.(i + 1, tiles.length);
    }
  } finally {
    fs.rmSync(fdir, { recursive: true, force: true });
    await server.command('reload').catch(() => '');
  }
  return errors;
}
