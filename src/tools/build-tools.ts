import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ToolFactory } from '../tool-factory.js';
import { ServerContext } from '../admin/context.js';
import { shapeVoxels, blueprintVoxels, prefab, PREFABS, textVoxels, Vec, boxOf, fillCommands, Rotation, splitBox } from '../admin/builder.js';
import { BuildResult } from '../admin/build-runner.js';

const dimension = z.enum(['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end']).default('minecraft:overworld');

const position = z.string().describe('"x y z" absolute coords, or a player name to build at their feet (e.g. "Steve"), optionally with offset "Steve ~5 ~0 ~-3"');

const SHAPES = ['box', 'hollow-box', 'walls', 'floor', 'sphere', 'hollow-sphere', 'dome', 'cylinder', 'hollow-cylinder', 'cone', 'pyramid', 'hollow-pyramid', 'line', 'ring'] as const;

function describe(r: BuildResult): string {
  const b = r.box ? `${r.box.min.x} ${r.box.min.y} ${r.box.min.z} -> ${r.box.max.x} ${r.box.max.y} ${r.box.max.z}` : 'n/a';
  return `Build ${r.id}: ${r.commands} commands, area ${b}. Undo: ${r.undo ? `yes (build-undo id=${r.id})` : 'no'}` +
    (r.errors.length ? `\nIssues:\n${r.errors.slice(0, 10).join('\n')}` : '');
}

export function registerBuildTools(factory: ToolFactory, ctx: ServerContext): void {
  const ok = (t: string) => factory.createResponse(t);

  async function resolvePos(pos: string): Promise<Vec> {
    const parts = pos.trim().split(/\s+/);
    if (parts.length === 3 && parts.every((p) => /^-?\d+(\.\d+)?$/.test(p))) {
      return { x: Math.floor(+parts[0]), y: Math.floor(+parts[1]), z: Math.floor(+parts[2]) };
    }
    if (/^[A-Za-z0-9_]{1,16}$/.test(parts[0])) {
      const base = await ctx.server.playerPos(parts[0]);
      const off = parts.slice(1, 4).map((p) => parseInt(p.replace('~', '') || '0', 10) || 0);
      return { x: base.x + (off[0] ?? 0), y: base.y + (off[1] ?? 0), z: base.z + (off[2] ?? 0) };
    }
    throw new Error(`Bad position "${pos}"`);
  }

  factory.registerAdminTool(
    'build-shape',
    'Build a geometric shape with any block: box, hollow-box, walls, floor, sphere, hollow-sphere, dome, cylinder, hollow-cylinder, cone, pyramid, hollow-pyramid, line, ring. Large shapes are split automatically; area is snapshotted for build-undo.',
    {
      shape: z.enum(SHAPES),
      at: position.describe('Corner for box-like shapes, base center for round shapes/pyramids, start for line'),
      block: z.string().describe('Block id with optional state, e.g. stone_bricks, glass, oak_stairs[facing=north]'),
      size: z.object({ x: z.number().int().min(1).max(512), y: z.number().int().min(1).max(384), z: z.number().int().min(1).max(512) }).optional(),
      radius: z.number().int().min(1).max(100).optional(),
      height: z.number().int().min(1).max(384).optional(),
      to: z.string().optional().describe('line end "x y z"'),
      dimension
    },
    async (a) => {
      const origin = await resolvePos(a.at);
      const v = shapeVoxels({ shape: a.shape, origin, size: a.size, radius: a.radius, height: a.height, block: a.block, to: a.to ? await resolvePos(a.to) : undefined });
      return ok(describe(await ctx.builder.runVoxels(`${a.shape} of ${a.block}`, v, { dimension: a.dimension })));
    }
  );

  const blueprintsDir = () => ctx.server.resolveInside('blueprints');
  const loadBlueprint = (name: string) => {
    const file = path.join(blueprintsDir(), `${name.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
    if (!fs.existsSync(file)) throw new Error(`Blueprint ${name} not found (blueprint-list)`);
    return JSON.parse(fs.readFileSync(file, 'utf8')) as { layers: string[][]; palette: Record<string, string> };
  };

  factory.registerAdminTool(
    'bridge-install',
    'Compile and install the McpBridge companion plugin (from this repo) into the server: runs welcome/rules/triggers/chat filter/announcements 24/7 inside the server (no Claude needed, chat filter blocks messages), enables persistent structure-save to disk and build-capture (read blocks of an existing build into a blueprint). Needs a Paper/Spigot server started once.',
    { restart: z.boolean().default(true) },
    async ({ restart }) => ok(await ctx.bridge.install(restart))
  );

  factory.registerAdminTool(
    'build-capture',
    'Capture an existing build (any region up to 65536 blocks) as a named blueprint saved in <server>/blueprints/<name>.json - to copy it to another place/rotation, back it up, edit it, or study it. Needs McpBridge (bridge-install).',
    { name: z.string().regex(/^[A-Za-z0-9_-]+$/), from: position, to: position, includeAir: z.boolean().default(false).describe('Keep air so rebuilding carves the space') },
    async (a) => {
      const bp = await ctx.bridge.capture(await resolvePos(a.from), await resolvePos(a.to), a.includeAir);
      fs.mkdirSync(blueprintsDir(), { recursive: true });
      fs.writeFileSync(path.join(blueprintsDir(), `${a.name}.json`), JSON.stringify({ layers: bp.layers, palette: bp.palette }, null, 1));
      return ok(`Captured ${a.name}: ${bp.size.join('x')} with ${bp.blocks} blocks, ${Object.keys(bp.palette).length} block types. Rebuild with build-blueprint {file:"${a.name}"}.
Palette: ${Object.entries(bp.palette).slice(0, 40).map(([k, v]) => `${k}=${v}`).join(' ')}`);
    }
  );

  factory.registerAdminTool('blueprint-list', 'List saved blueprints (from build-capture or saved designs).', {},
    async () => {
      const dir = blueprintsDir();
      const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
      return ok(files.map((f) => {
        const bp = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { layers: string[][] };
        return `${f.slice(0, -5)}: ${bp.layers[0]?.[0]?.length ?? 0}x${bp.layers.length}x${bp.layers[0]?.length ?? 0}`;
      }).join('\n') || '(no blueprints)');
    });

  factory.registerAdminTool(
    'build-blueprint',
    'Build any custom structure from a layered blueprint (Claude designs it). layers[0] is the ground layer; each layer is rows along z, each char a block along x. Palette maps chars to blocks; " " or "." = skip, map a char to "air" to carve. Supports rotation.',
    {
      at: position,
      layers: z.array(z.array(z.string())).min(1).optional(),
      palette: z.record(z.string().length(1), z.string()).optional(),
      file: z.string().optional().describe('Use a saved blueprint (blueprint-list) instead of layers/palette'),
      saveAs: z.string().regex(/^[A-Za-z0-9_-]+$/).optional().describe('Also save this design as a named blueprint'),
      rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
      clearFirst: z.boolean().default(false).describe('Fill the bounding box with air before building'),
      dimension
    },
    async (a) => {
      const origin = await resolvePos(a.at);
      const bp = a.file ? loadBlueprint(a.file) : { layers: a.layers ?? [], palette: a.palette ?? {} };
      if (!bp.layers.length) throw new Error('Give layers+palette or file');
      if (a.saveAs) {
        fs.mkdirSync(blueprintsDir(), { recursive: true });
        fs.writeFileSync(path.join(blueprintsDir(), `${a.saveAs}.json`), JSON.stringify(bp, null, 1));
      }
      const v = blueprintVoxels(bp, origin, a.rotation as Rotation);
      return ok(describe(await ctx.builder.runVoxels('blueprint', v, { dimension: a.dimension, clearFirst: a.clearFirst })));
    }
  );

  factory.registerAdminTool(
    'build-prefab',
    `Build a ready-made structure: ${PREFABS.join(', ')}. Customize size and materials.`,
    {
      prefab: z.enum(PREFABS),
      at: position,
      width: z.number().int().min(3).max(101).optional(),
      depth: z.number().int().min(3).max(201).optional(),
      height: z.number().int().min(2).max(64).optional(),
      material: z.string().optional().describe('Main wall block'),
      roof: z.string().optional(),
      floor: z.string().optional(),
      accent: z.string().optional().describe('Pillars/corners'),
      glass: z.string().optional(),
      light: z.string().optional(),
      rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
      dimension
    },
    async (a) => {
      const origin = await resolvePos(a.at);
      const bp = prefab(a.prefab, a);
      const v = blueprintVoxels(bp, origin, a.rotation as Rotation);
      return ok(describe(await ctx.builder.runVoxels(`prefab ${a.prefab}`, v, { dimension: a.dimension })));
    }
  );

  factory.registerAdminTool(
    'build-text',
    'Write giant block letters (A-Z, 0-9, ! ? - .) e.g. the server name over spawn. Letters stand vertically along +x or +z.',
    {
      text: z.string().min(1).max(40),
      at: position,
      block: z.string().default('gold_block'),
      axis: z.enum(['x', 'z']).default('x'),
      scale: z.number().int().min(1).max(5).default(1),
      dimension
    },
    async (a) => {
      const v = textVoxels(a.text, await resolvePos(a.at), a.block, a.axis, a.scale);
      return ok(describe(await ctx.builder.runVoxels(`text "${a.text}"`, v, { dimension: a.dimension })));
    }
  );

  factory.registerAdminTool(
    'build-fill',
    'Fill, replace or clear a cuboid region of any size (auto-split past the 32768 /fill limit). mode: replace (default), hollow, outline, keep, destroy, or replace-only to swap one block for another.',
    {
      from: position,
      to: position,
      block: z.string(),
      mode: z.enum(['replace', 'hollow', 'outline', 'keep', 'destroy', 'replace-only']).default('replace'),
      replaceBlock: z.string().optional().describe('With mode=replace-only: only this block is replaced'),
      dimension
    },
    async (a) => {
      const box = boxOf(await resolvePos(a.from), await resolvePos(a.to));
      if ((a.mode === 'hollow' || a.mode === 'outline') && (box.max.x - box.min.x + 1) * (box.max.y - box.min.y + 1) * (box.max.z - box.min.z + 1) > 32768) {
        throw new Error('hollow/outline only work up to 32768 blocks; use build-shape hollow-box for bigger');
      }
      const mode = a.mode === 'replace-only' ? `replace ${a.replaceBlock ?? 'stone'}` : a.mode === 'replace' ? '' : a.mode;
      const commands = (a.mode === 'hollow' || a.mode === 'outline')
        ? [`fill ${box.min.x} ${box.min.y} ${box.min.z} ${box.max.x} ${box.max.y} ${box.max.z} ${a.block} ${a.mode}`]
        : fillCommands(box, a.block, mode);
      return ok(describe(await ctx.builder.run({ label: `fill ${a.block}`, commands, box, dimension: a.dimension })));
    }
  );

  factory.registerAdminTool(
    'build-clone',
    'Copy a region to another place (duplicate buildings). Destination is the new min corner.',
    { from: position, to: position, destination: position, mode: z.enum(['replace', 'masked']).default('replace'), dimension },
    async (a) => {
      const src = boxOf(await resolvePos(a.from), await resolvePos(a.to));
      const d = await resolvePos(a.destination);
      const dst = boxOf(d, { x: d.x + src.max.x - src.min.x, y: d.y + src.max.y - src.min.y, z: d.z + src.max.z - src.min.z });
      const parts = splitBox(src);
      const commands = parts.map((p) => `clone ${p.min.x} ${p.min.y} ${p.min.z} ${p.max.x} ${p.max.y} ${p.max.z} ${d.x + p.min.x - src.min.x} ${d.y + p.min.y - src.min.y} ${d.z + p.min.z - src.min.z} ${a.mode} force`);
      await ctx.server.command(`forceload add ${src.min.x} ${src.min.z} ${src.max.x} ${src.max.z}`).catch(() => undefined);
      try {
        return ok(describe(await ctx.builder.run({ label: 'clone', commands, box: dst, dimension: a.dimension })));
      } finally {
        await ctx.server.command(`forceload remove ${src.min.x} ${src.min.z} ${src.max.x} ${src.max.z}`).catch(() => undefined);
      }
    }
  );

  factory.registerAdminTool(
    'build-commands',
    'Run your own list of setblock/fill/summon/etc commands as one undoable build over a known area (for fully custom builds, redstone, decorations).',
    {
      commands: z.array(z.string()).min(1).max(20000),
      areaFrom: position.optional().describe('Area corner for undo snapshot'),
      areaTo: position.optional(),
      dimension
    },
    async (a) => {
      const box = a.areaFrom && a.areaTo ? boxOf(await resolvePos(a.areaFrom), await resolvePos(a.areaTo)) : null;
      return ok(describe(await ctx.builder.run({ label: 'custom commands', commands: a.commands, box, dimension: a.dimension })));
    }
  );

  factory.registerAdminTool('build-undo', 'Undo a previous build (restores the snapshot). Without id: the latest.', { id: z.string().optional() },
    async ({ id }) => ok(await ctx.builder.undoBuild(id)));

  factory.registerAdminTool('build-history', 'List builds that can still be undone.', {},
    async () => ok(ctx.builder.listUndo().map((u) => `${u.id}: ${u.label} @ ${u.box.min.x} ${u.box.min.y} ${u.box.min.z}`).join('\n') || '(nothing to undo)'));

  // ---------- vanilla structures & NBT templates ----------

  factory.registerAdminTool(
    'place-structure',
    'Generate vanilla content: structure (village_plains, desert_pyramid, ancient_city, trial_chambers, stronghold, mansion, igloo, shipwreck...), feature (oak, fancy_oak, huge_red_mushroom, ore_diamond...), or a saved template (namespace:name, e.g. from structure-save).',
    {
      kind: z.enum(['structure', 'feature', 'template']),
      id: z.string().describe('e.g. village_plains, fancy_oak, mcp:my_house'),
      at: position,
      rotation: z.enum(['none', 'clockwise_90', '180', 'counterclockwise_90']).default('none'),
      dimension
    },
    async (a) => {
      const p = await resolvePos(a.at);
      const extra = a.kind === 'template' ? ` ${a.rotation}` : '';
      const id = a.id.includes(':') ? a.id : `minecraft:${a.id}`;
      // Load the surrounding chunks (structures like villages span several chunks); no undo snapshot for these.
      const r0 = a.kind === 'structure' ? 112 : 48;
      const loadBox = { min: { x: p.x - r0, y: p.y, z: p.z - r0 }, max: { x: p.x + r0, y: p.y, z: p.z + r0 } };
      const r = await ctx.builder.run({ label: `${a.kind} ${id}`, commands: [(await ctx.server.syntax()).place(a.kind, id, p.x, p.y, p.z, extra)], box: loadBox, snapshot: false, dimension: a.dimension });
      return ok(describe(r));
    }
  );

  factory.registerAdminTool(
    'structure-save',
    'Save a region as a reusable NBT template (with McpBridge: any size, persisted to disk; without: structure block, max 48³, in memory only). Re-place it anywhere with place-structure kind=template id=mcp:<name>. Saved in world/generated/mcp/structures/<name>.nbt',
    { name: z.string().regex(/^[a-z0-9_]+$/), from: position, to: position, includeEntities: z.boolean().default(false) },
    async (a) => {
      const b = boxOf(await resolvePos(a.from), await resolvePos(a.to));
      const size = { x: b.max.x - b.min.x + 1, y: b.max.y - b.min.y + 1, z: b.max.z - b.min.z + 1 };
      if (await ctx.bridge.isLoaded()) {
        const r = await ctx.bridge.saveStructure(`mcp:${a.name}`, b.min, b.max, a.includeEntities);
        return ok(`${r.replace(/§./g, '')}\nPersistent (world/generated/mcp/structures/${a.name}.nbt). Place with place-structure kind=template id=mcp:${a.name}`);
      }
      if (size.x > 48 || size.y > 48 || size.z > 48) throw new Error('Structure blocks save at most 48x48x48. Split it into parts, or run bridge-install for larger persistent saves.');
      // structure block placed just below the region corner, then powered with a redstone block.
      const sx = b.min.x, sy = b.min.y - 1, sz = b.min.z;
      const nbt = `{mode:"SAVE",name:"mcp:${a.name}",posX:0,posY:1,posZ:0,sizeX:${size.x},sizeY:${size.y},sizeZ:${size.z},ignoreEntities:${a.includeEntities ? '0b' : '1b'},showboundingbox:0b}`;
      const BX = 29_100_000, BZ = 29_100_000;
      const c = (x: string) => ctx.server.command(x);
      const out: string[] = [];
      await c(`forceload add ${b.min.x - 1} ${b.min.z} ${b.max.x} ${b.max.z}`);
      await c(`forceload add ${BX} ${BZ} ${BX + 1} ${BZ}`);
      await new Promise((r) => setTimeout(r, 600));
      try {
        // back up the two helper cells, place structure block + redstone trigger, then restore them
        await c(`clone ${sx - 1} ${sy} ${sz} ${sx} ${sy} ${sz} ${BX} ${sy} ${BZ} replace force`);
        out.push(await c(`setblock ${sx} ${sy} ${sz} structure_block${nbt}`));
        out.push(await c(`setblock ${sx - 1} ${sy} ${sz} redstone_block`));
        await new Promise((r) => setTimeout(r, 500));
        await c(`clone ${BX} ${sy} ${BZ} ${BX + 1} ${sy} ${BZ} ${sx - 1} ${sy} ${sz} replace force`);
      } finally {
        await c(`forceload remove ${b.min.x - 1} ${b.min.z} ${b.max.x} ${b.max.z}`);
        await c(`forceload remove ${BX} ${BZ} ${BX + 1} ${BZ}`);
      }
      return ok(`Saved template mcp:${a.name} (${size.x}x${size.y}x${size.z}) IN MEMORY ONLY (vanilla redstone saves are not written to disk; lost on restart). Run bridge-install for persistent saves. Place it with place-structure kind=template id=mcp:${a.name}.\n${out.filter(Boolean).join('\n')}`);
    }
  );
}
