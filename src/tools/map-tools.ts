import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ToolFactory } from '../tool-factory.js';
import { ServerContext } from '../admin/context.js';
import { geocode, bboxAround, fetchOsm, planCity, extractWorld, BBox, LatLon } from '../admin/maps.js';
import { USER_AGENT } from '../admin/server-manager.js';
import { canBuildFast, runTilesFast } from '../admin/fast-build.js';
import { readSchematic, schematicCommands, upgradeBlockIds } from '../admin/schematic.js';
import { registries } from '../admin/knowledge.js';
import type { Rotation } from '../admin/builder.js';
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
      if (canBuildFast(ctx.server, version)) {
        // Fast path: each tile runs as a datapack function in one tick (RCON does ~20 commands/s).
        mode = 'datapack';
        errors.push(...await runTilesFast(ctx.server, version, packVersion(ctx.server.serverDir, version), `map_${a.name ?? 'map'}`, [...plan.tiles.values()]));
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

  factory.registerAdminTool(
    'schematic-place',
    'Paste a schematic file into the world without WorldEdit: Litematica (.litematic), Sponge/WorldEdit (.schem) or vanilla structure (.nbt). Reads the file, rotates it (stairs, doors and signs too) and builds it bottom-up; torches, doors, panes and plants go after the solid blocks. On a local 1.19.4+ server it runs as temporary datapack functions (hundreds of thousands of blocks in seconds); otherwise over RCON. Block-entity contents (sign text, chest items) and entities are not copied. Use dryRun first to see size and block count.',
    {
      file: z.string().describe('Path to the schematic (absolute, or inside <server>/schematics)'),
      at: z.string().optional().describe('"x y z" of the lowest north-west corner. Required unless dryRun'),
      rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional().describe('Clockwise rotation (default 0)'),
      replaceAir: z.boolean().optional().describe('Also clear the air inside the box (default false)'),
      dryRun: z.boolean().optional(),
    },
    async (a) => {
      const file = path.isAbsolute(a.file) ? a.file : path.join(ctx.server.serverDir, 'schematics', a.file);
      if (!fs.existsSync(file)) throw new Error(`No file at ${file}`);
      const s = await readSchematic(fs.readFileSync(file), path.basename(file));
      // old ids → current ids, and anything the server version does not know is left out
      const version0 = await ctx.server.mcVersion().catch(() => '');
      const known = version0 ? new Set(registries(version0).block ?? []) : null;
      const renamed = upgradeBlockIds(s, known);
      const nonVanilla = s.palette.filter((p, i) => i > 0 && (!p.startsWith('minecraft:') || (known && !known.has(p.replace(/^minecraft:/, '').replace(/\[.*$/, '')))));
      const solid = s.blocks.reduce((n, v) => n + (v ? 1 : 0), 0);
      const rot = (a.rotation ?? 0) as Rotation;
      const [sx, sy, sz] = s.size;
      const head = [
        `🧱 ${path.basename(file)} (${s.format}${s.name ? `, "${s.name}"` : ''}${s.author ? ` de ${s.author}` : ''}${s.dataVersion ? `, DataVersion ${s.dataVersion}` : ''})`,
        `Tamaño ${rot % 180 ? sz : sx}×${sy}×${rot % 180 ? sx : sz} (x×y×z), ${solid} bloques, ${s.palette.length - 1} tipos.`,
        renamed.length ? `Nombres actualizados: ${renamed.join(', ')}` : '',
        nonVanilla.length ? `⚠ Bloques que esta versión no tiene (se omiten): ${[...new Set(nonVanilla.map((x) => x.replace(/\[.*$/, '')))].slice(0, 6).join(', ')}` : '',
        s.blockEntities || s.entities ? `No se copian: contenido de ${s.blockEntities} bloques con datos (carteles, cofres) ni ${s.entities} entidades.` : '',
      ].filter(Boolean);
      if (a.dryRun || !a.at) return ok(head.join('\n') + (a.at ? '' : '\nPasa at:"x y z" para pegarlo.'));
      const p: number[] = a.at.trim().split(/\s+/).map(Number);
      if (p.length !== 3 || p.some((n: number) => !Number.isFinite(n))) throw new Error('at must be "x y z"');
      const origin = { x: p[0], y: p[1], z: p[2] };
      if (origin.y + sy - 1 > 319) throw new Error(`It is ${sy} blocks tall: from y=${origin.y} it would pass the build limit (319). Lower "at".`);
      const plan = schematicCommands(s, { origin, rotation: rot, replaceAir: a.replaceAir, skip: nonVanilla });
      const t0 = Date.now();
      const version = version0;
      const errors: string[] = [];
      let mode = 'RCON';
      if (canBuildFast(ctx.server, version)) {
        mode = 'datapack';
        errors.push(...await runTilesFast(ctx.server, version, packVersion(ctx.server.serverDir, version), `schem_${path.basename(file).replace(/\.\w+$/, '')}`, [...plan.tiles.values()]));
      } else {
        for (const [key, tile] of plan.tiles) {
          const r = await ctx.builder.run({ label: `schematic ${key}`, commands: tile.commands, box: tile.box, snapshot: false });
          errors.push(...r.errors);
        }
      }
      const b = plan.bounds;
      return ok([...head, '',
        `Pegado en ${Math.round((Date.now() - t0) / 1000)} s (${mode}), ${plan.commandCount} comandos. Caja: ${b.min.x} ${b.min.y} ${b.min.z} → ${b.max.x} ${b.max.y} ${b.max.z}.`,
        errors.length ? `Errores (${errors.length}):\n${errors.slice(0, 8).join('\n')}` : 'Sin errores.',
        `Para ir: tp @p ${Math.round((b.min.x + b.max.x) / 2)} ${b.max.y + 2} ${Math.round((b.min.z + b.max.z) / 2)}`].join('\n'));
    },
  );
}
