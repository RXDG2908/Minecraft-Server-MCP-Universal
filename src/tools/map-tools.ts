import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ToolFactory } from '../tool-factory.js';
import { ServerContext } from '../admin/context.js';
import { geocode, bboxAround, fetchOsm, planCity, extractWorld, BBox, LatLon } from '../admin/maps.js';
import { USER_AGENT } from '../admin/server-manager.js';
import { atLeast } from '../admin/knowledge.js';
import { packVersion } from './music-tools.js';

export function registerMapTools(factory: ToolFactory, ctx: ServerContext): void {
  const ok = (t: string) => factory.createResponse(t);

  factory.registerAdminTool(
    'map-import',
    'Build a real place from OpenStreetMap: every building with its real height (and setbacks/spires when mapped as parts), parks, plazas and water, on asphalt ground. Give a place name ("Times Square, New York") or a center lat/lon, plus a radius in meters. scale = blocks per meter (0.5 keeps 400 m towers under the build limit). rotate = street grid angle in degrees clockwise from north, to line streets up with the blocks (Manhattan 29). Builds tile by tile with forceload; big areas take a few minutes. Returns the tallest landmarks with their roof coordinates. Use a far empty spot of a flat world, and server-backup first.',
    {
      place: z.string().optional().describe('Place name to geocode, e.g. "Empire State Building, New York"'),
      lat: z.number().min(-85).max(85).optional(),
      lon: z.number().min(-180).max(180).optional(),
      radius: z.number().min(50).max(1500).optional().describe('Meters around the center (default 400)'),
      bbox: z.object({ south: z.number(), west: z.number(), north: z.number(), east: z.number() }).optional().describe('Exact area instead of center+radius'),
      at: z.string().describe('"x y z": where the center of the area goes; y = first block above the ground (flat world: -60)'),
      scale: z.number().min(0.1).max(2).optional().describe('Blocks per meter (default 1)'),
      rotate: z.number().min(-90).max(90).optional().describe('Street grid angle clockwise from north (Manhattan: 29)'),
      name: z.string().regex(/^[a-z0-9_-]+$/).optional().describe('Name to remember it by (server-notes map:<name>)'),
      roofLights: z.boolean().optional().describe('Sea lanterns on the roofs of tall buildings, nice at night (default true)'),
      dryRun: z.boolean().optional().describe('Only download and plan: counts, bounds and landmarks'),
    },
    async (a) => {
      const p: number[] = String(a.at).trim().split(/\s+/).map(Number);
      if (p.length !== 3 || p.some((n: number) => !Number.isFinite(n))) throw new Error('at must be "x y z"');
      let center: LatLon;
      let bbox: BBox;
      let label: string;
      if (a.bbox) {
        bbox = a.bbox;
        center = { lat: (bbox.south + bbox.north) / 2, lon: (bbox.west + bbox.east) / 2 };
        label = `bbox ${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
      } else if (a.lat !== undefined && a.lon !== undefined) {
        center = { lat: a.lat, lon: a.lon };
        bbox = bboxAround(center, a.radius ?? 400);
        label = `${a.lat},${a.lon}`;
      } else if (a.place) {
        const g = await geocode(a.place);
        center = g.center;
        bbox = bboxAround(center, a.radius ?? 400);
        label = g.name;
      } else {
        throw new Error('Give place, lat+lon or bbox.');
      }
      const ways = await fetchOsm(bbox);
      const plan = planCity(ways, {
        origin: { x: Math.round(p[0]), y: Math.round(p[1]), z: Math.round(p[2]) },
        center, scale: a.scale ?? 1, rotate: a.rotate ?? 0, roofLights: a.roofLights,
      });
      const b = plan.bounds;
      const top = plan.landmarks.slice(0, 8).map((l) => `  ${l.name} (${Math.round(l.heightM)} m): techo en ${l.top.x} ${l.top.y} ${l.top.z}`);
      const head = [
        `🗺 ${label}`,
        `${plan.buildings} edificios, ${plan.tiles.size} zonas de 128×128, ${plan.commandCount} comandos.`,
        `Área: x ${b.minX}..${b.maxX}, z ${b.minZ}..${b.maxZ} (y desde ${p[1]}).`,
        top.length ? `Edificios más altos:\n${top.join('\n')}` : '',
        'Datos © OpenStreetMap contributors (ODbL).',
      ].filter(Boolean);
      if (a.dryRun) return ok(head.join('\n'));

      const errors: string[] = [];
      const t0 = Date.now();
      const version = await ctx.server.mcVersion().catch(() => '');
      let mode = 'RCON';
      if (!ctx.server.isRemote && version && atLeast(version, '1.19.4')) {
        // Fast path: one datapack function per tile runs a whole tile in a single tick
        // (RCON runs ~20 commands/s, which makes a city take half an hour).
        mode = 'datapack';
        const world = ctx.server.readProperties().get('level-name') || 'world';
        const pack = packVersion(ctx.server.serverDir, version);
        const dir = path.join(ctx.server.serverDir, world, 'datapacks', 'mcp_maps');
        const ns = (a.name ?? 'map').toLowerCase();
        const fdir = path.join(dir, 'data', 'mcp_maps', atLeast(version, '1.21') ? 'function' : 'functions', ns);
        fs.rmSync(fdir, { recursive: true, force: true });
        fs.mkdirSync(fdir, { recursive: true });
        const meta = pack.data >= 82
          ? { pack: { description: 'MCP maps', min_format: [pack.data, pack.minor ?? 0], max_format: [pack.data, pack.minor ?? 0] } }
          : { pack: { pack_format: pack.data, description: 'MCP maps' } };
        fs.writeFileSync(path.join(dir, 'pack.mcmeta'), JSON.stringify(meta, null, 2));
        const tiles = [...plan.tiles.values()];
        tiles.forEach((t, i) => fs.writeFileSync(path.join(fdir, `t${i}.mcfunction`), t.commands.join('\n') + '\n'));
        await ctx.server.command('reload');
        await ctx.server.command('datapack enable "file/mcp_maps"').catch(() => '');
        for (let i = 0; i < tiles.length; i++) {
          const bx = tiles[i].box;
          await ctx.server.command(`forceload add ${bx.min.x} ${bx.min.z} ${bx.max.x} ${bx.max.z}`);
          // wait until the corners and the middle are generated and loaded
          const probes = [[bx.min.x, bx.min.z], [bx.max.x, bx.min.z], [bx.min.x, bx.max.z], [bx.max.x, bx.max.z], [(bx.min.x + bx.max.x) >> 1, (bx.min.z + bx.max.z) >> 1]];
          for (let tries = 0; tries < 60; tries++) {
            const outs = await Promise.all(probes.map(([x, z]) => ctx.server.command(`execute if loaded ${x} 0 ${z}`).catch(() => '')));
            if (outs.every((o) => /passed/i.test(o))) break;
            await new Promise((r) => setTimeout(r, 500));
          }
          const out = await ctx.server.command(`function mcp_maps:${ns}/t${i}`).catch((e) => String(e));
          if (!/Executed|Running function/i.test(out)) errors.push(`tile ${i}: ${out.slice(0, 160)}`);
          await ctx.server.command(`forceload remove ${bx.min.x} ${bx.min.z} ${bx.max.x} ${bx.max.z}`).catch(() => '');
        }
        fs.rmSync(fdir, { recursive: true, force: true });
        await ctx.server.command('reload').catch(() => '');
      } else {
        for (const [key, tile] of plan.tiles) {
          const r = await ctx.builder.run({ label: `map ${key}`, commands: tile.commands, box: tile.box, snapshot: false });
          errors.push(...r.errors);
        }
      }
      const secs = Math.round((Date.now() - t0) / 1000);
      if (a.name) {
        const l = plan.landmarks[0];
        ctx.automation.setNote(`map:${a.name}`, `${label}; x ${b.minX}..${b.maxX} z ${b.minZ}..${b.maxZ} y ${p[1]}; escala ${a.scale ?? 1}` +
          (l ? `; más alto: ${l.name} techo ${l.top.x} ${l.top.y} ${l.top.z}` : ''));
      }
      const mapsDir = path.join(ctx.server.serverDir, 'maps');
      fs.mkdirSync(mapsDir, { recursive: true });
      fs.writeFileSync(path.join(mapsDir, `${a.name ?? 'map'}.json`), JSON.stringify({ label, bbox, center, at: p, scale: a.scale ?? 1, rotate: a.rotate ?? 0, bounds: b, landmarks: plan.landmarks }, null, 2));
      return ok([...head, '', `Construido en ${secs} s (${mode}).${errors.length ? `\nProblemas (${errors.length}):\n${errors.slice(0, 8).join('\n')}` : ' Sin errores.'}`,
        `Para ir: tp @p ${p[0]} ${p[1] + 2} ${p[2]}`].join('\n'));
    }
  );

  factory.registerAdminTool(
    'world-install',
    'Install a ready-made Minecraft world/map from a .zip (an https URL the user gave you, or a file already on disk): finds the folder with level.dat and extracts it into the server folder under a new name. activate=true points level-name at it (restart to load). Never overwrites an existing folder. Only download maps the user asked for, from sites they trust.',
    {
      url: z.string().optional().describe('https:// link to the .zip'),
      file: z.string().optional().describe('Path to a .zip on disk'),
      name: z.string().regex(/^[A-Za-z0-9_-]+$/).describe('Folder name for the world'),
      activate: z.boolean().optional().describe('Set level-name to this world (default false). Restart afterwards'),
    },
    async ({ url, file, name, activate }) => {
      if (ctx.server.isRemote) throw new Error('Remote profile: install worlds on its host.');
      const dest = ctx.server.resolveInside(name);
      if (fs.existsSync(dest)) throw new Error(`Folder ${name} already exists in the server. Pick another name.`);
      let zip: Buffer;
      if (url) {
        if (!/^https:\/\//i.test(url)) throw new Error('Only https:// links.');
        const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
        if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
        zip = Buffer.from(await res.arrayBuffer());
      } else if (file) {
        zip = fs.readFileSync(path.resolve(file));
      } else {
        throw new Error('Give url or file.');
      }
      if (zip.length < 4 || zip[0] !== 0x50 || zip[1] !== 0x4b) throw new Error('That is not a .zip file (maybe a web page or a .rar). Download the zip itself.');
      const r = extractWorld(zip, dest);
      const lines = [`🌍 Mundo instalado en ${name}/ (${r.files} archivos, ${Math.round(zip.length / 1048576)} MB).`];
      if (activate) {
        const props = path.join(ctx.server.serverDir, 'server.properties');
        const text = fs.readFileSync(props, 'utf8');
        fs.writeFileSync(props, /^level-name=.*$/m.test(text) ? text.replace(/^level-name=.*$/m, `level-name=${name}`) : `${text}\nlevel-name=${name}\n`);
        lines.push(`level-name=${name}. Reinicia el server (server-restart) para entrar a ese mundo. El mundo anterior no se borra.`);
      } else {
        lines.push(`Para usarlo: server-properties level-name=${name} y server-restart.`);
      }
      return ok(lines.join('\n'));
    }
  );
}
