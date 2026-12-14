// Schematic files → block list → fill/setblock commands.
// Reads Litematica (.litematic), Sponge/WorldEdit (.schem v2/v3) and vanilla structures (.nbt). Pure, no server access.
import zlib from 'node:zlib';
import nbt from 'prismarine-nbt';
import { FILL_LIMIT, Rotation, rotateBlockState } from './builder.js';

export interface Schematic {
  format: 'litematic' | 'schem' | 'structure';
  name?: string;
  author?: string;
  dataVersion?: number;
  size: [number, number, number]; // x, y, z
  palette: string[];              // block states, "minecraft:stone_stairs[facing=east,half=bottom]"
  blocks: Uint32Array;            // palette index at x + z*sx + y*sx*sz
  entities: number;
  blockEntities: number;
}

type Any = Record<string, unknown> & { [k: string]: any };

function stateString(name: string, props?: Record<string, unknown>): string {
  const p = props ? Object.entries(props).map(([k, v]) => `${k}=${v}`) : [];
  return p.length ? `${name}[${p.join(',')}]` : name;
}

function longsToBig(arr: unknown): bigint[] {
  // prismarine-nbt simplifies longArray to [hi, lo] pairs
  return (arr as Array<[number, number] | bigint>).map((v) => (typeof v === 'bigint' ? BigInt.asUintN(64, v)
    : (BigInt.asUintN(32, BigInt(v[0])) << 32n) | BigInt.asUintN(32, BigInt(v[1]))));
}

/** Litematica packs entries tightly; an entry may span two longs. */
export function unpackSpanning(longs: bigint[], bits: number, count: number): Uint32Array {
  const out = new Uint32Array(count);
  const mask = (1n << BigInt(bits)) - 1n;
  for (let i = 0; i < count; i++) {
    const bit = i * bits;
    const li = Math.floor(bit / 64);
    const off = BigInt(bit % 64);
    let v = longs[li] >> off;
    if (Number(off) + bits > 64) v |= longs[li + 1] << (64n - off);
    out[i] = Number(v & mask);
  }
  return out;
}

function readVarints(bytes: Int8Array | number[], count: number): Uint32Array {
  const out = new Uint32Array(count);
  let p = 0;
  for (let i = 0; i < count; i++) {
    let v = 0; let shift = 0; let b: number;
    do { b = bytes[p++] & 0xff; v |= (b & 0x7f) << shift; shift += 7; } while (b & 0x80);
    out[i] = v;
  }
  return out;
}

export async function readSchematic(buf: Buffer, fileName = ''): Promise<Schematic> {
  const raw = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf;
  const { parsed } = await nbt.parse(raw);
  const s = nbt.simplify(parsed) as Any;
  const root: Any = s.Schematic ?? s;

  if (s.Regions) {
    // Litematica: merge all regions into one enclosing box.
    const regions = Object.values(s.Regions as Any) as Any[];
    const boxes = regions.map((r) => {
      const min = ['x', 'y', 'z'].map((k) => r.Position[k] + (r.Size[k] < 0 ? r.Size[k] + 1 : 0));
      const size = ['x', 'y', 'z'].map((k) => Math.abs(r.Size[k]));
      return { r, min, size };
    });
    const lo = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i])));
    const hi = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.min[i] + b.size[i])));
    const size: [number, number, number] = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const palette: string[] = ['minecraft:air'];
    const index = new Map<string, number>([['minecraft:air', 0]]);
    const blocks = new Uint32Array(size[0] * size[1] * size[2]);
    let blockEntities = 0; let entities = 0;
    for (const { r, min, size: rs } of boxes) {
      const pal: number[] = (r.BlockStatePalette as Any[]).map((p) => {
        const st = stateString(p.Name, p.Properties);
        if (!index.has(st)) { index.set(st, palette.length); palette.push(st); }
        return index.get(st)!;
      });
      const bits = Math.max(2, Math.ceil(Math.log2(pal.length)));
      const n = rs[0] * rs[1] * rs[2];
      const ids = unpackSpanning(longsToBig(r.BlockStates), bits, n);
      for (let y = 0; y < rs[1]; y++) for (let z = 0; z < rs[2]; z++) for (let x = 0; x < rs[0]; x++) {
        const v = pal[ids[x + z * rs[0] + y * rs[0] * rs[2]]] ?? 0;
        if (!v) continue;
        const gx = min[0] - lo[0] + x; const gy = min[1] - lo[1] + y; const gz = min[2] - lo[2] + z;
        blocks[gx + gz * size[0] + gy * size[0] * size[2]] = v;
      }
      blockEntities += (r.TileEntities ?? []).length;
      entities += (r.Entities ?? []).length;
    }
    return { format: 'litematic', name: s.Metadata?.Name, author: s.Metadata?.Author, dataVersion: s.MinecraftDataVersion, size, palette, blocks, entities, blockEntities };
  }

  if (root.Width !== undefined && (root.Palette || root.Blocks)) {
    // Sponge v2 (Palette + BlockData) or v3 (Blocks.{Palette,Data})
    const W = root.Width; const H = root.Height; const L = root.Length;
    const palObj: Record<string, number> = root.Blocks?.Palette ?? root.Palette;
    const data = root.Blocks?.Data ?? root.BlockData;
    const palette: string[] = [];
    for (const [st, id] of Object.entries(palObj)) palette[id] = st.startsWith('minecraft:') || st.includes(':') ? st : `minecraft:${st}`;
    const ids = readVarints(data, W * H * L);
    const airIdx = palette.findIndex((p) => p === 'minecraft:air');
    // normalize so index 0 is air
    const remap = new Map<number, number>();
    const pal2 = ['minecraft:air'];
    palette.forEach((p, i) => { if (i === airIdx) remap.set(i, 0); else { remap.set(i, pal2.length); pal2.push(p); } });
    const blocks = new Uint32Array(W * H * L);
    for (let i = 0; i < ids.length; i++) blocks[i] = remap.get(ids[i]) ?? 0; // same x + z*W + y*W*L order
    return { format: 'schem', name: root.Metadata?.Name, author: root.Metadata?.Author, dataVersion: root.DataVersion, size: [W, H, L], palette: pal2, blocks,
      entities: (root.Entities ?? []).length, blockEntities: (root.Blocks?.BlockEntities ?? root.BlockEntities ?? []).length };
  }

  if (Array.isArray(s.size) && Array.isArray(s.palette ?? s.palettes)) {
    const [X, Y, Z] = s.size as number[];
    const pal = ((s.palette ?? s.palettes[0]) as Any[]).map((p) => stateString(p.Name, p.Properties));
    const palette = ['minecraft:air'];
    const map = pal.map((p) => (p === 'minecraft:air' ? 0 : palette.push(p) - 1));
    const blocks = new Uint32Array(X * Y * Z);
    let be = 0;
    for (const b of s.blocks as Any[]) {
      const [x, y, z] = b.pos;
      blocks[x + z * X + y * X * Z] = map[b.state];
      if (b.nbt) be++;
    }
    return { format: 'structure', dataVersion: s.DataVersion, size: [X, Y, Z], palette, blocks, entities: (s.entities ?? []).length, blockEntities: be };
  }
  throw new Error(`${fileName || 'File'} is not a .litematic, .schem or structure .nbt`);
}

/** Blocks that need a neighbour to survive: placed after the solid blocks of their tile. */
export const ATTACHED = /torch|lantern|vine|ladder|button|lever|sign|banner|carpet|door|bed\b|_bed|rail|pressure_plate|flower|sapling|tulip|orchid|allium|poppy|dandelion|bluet|daisy|lily|rose|peony|lilac|_grass\b|short_grass|tall_grass|fern|bush|candle|chain|bell|head|skull|tripwire|redstone_wire|repeater|comparator|scaffolding|lichen|pointed_dripstone|amethyst_cluster|bud\b|kelp|seagrass|coral|cocoa|snow\b|lily_pad|frogspawn|hanging_roots|spore_blossom|azalea\b|mushroom\b|fungus|roots|sprouts|_pane|iron_bars|cobweb|string|lightning_rod|end_rod|pot\b|potted|item_frame|painting|campfire/;

/** Block ids renamed by Mojang (old → new). */
export const BLOCK_RENAMES: Record<string, string> = {
  'minecraft:grass': 'minecraft:short_grass', // 1.20.3
  'minecraft:chain': 'minecraft:iron_chain', // 1.21.9
};

/** Renames old block ids in place (keeps the states). Returns the renames applied. */
export function upgradeBlockIds(s: Schematic, known?: Set<string> | null): string[] {
  const done = new Set<string>();
  s.palette = s.palette.map((p) => {
    const m = /^([^[]+)(\[.*\])?$/.exec(p);
    if (!m) return p;
    const to = BLOCK_RENAMES[m[1]];
    if (!to || (known && known.has(m[1].replace(/^minecraft:/, '')))) return p;
    done.add(`${m[1].replace(/^minecraft:/, '')}→${to.replace(/^minecraft:/, '')}`);
    return to + (m[2] ?? '');
  });
  return [...done];
}

export interface PlaceOptions {
  origin: { x: number; y: number; z: number };
  rotation?: Rotation;
  /** Also write air inside the box (clears what was there). Default false: air is skipped. */
  replaceAir?: boolean;
  /** Blocks to leave out, e.g. ["minecraft:structure_void", "minecraft:barrier"] */
  skip?: string[];
}

/**
 * Commands that rebuild the schematic at origin, grouped in ≤128×128 tiles (x/z) like map-import.
 * Runs of identical blocks along x become one fill.
 */
export function schematicCommands(s: Schematic, o: PlaceOptions): { tiles: Map<string, { box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }; commands: string[] }>; commandCount: number; blocks: number; bounds: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } } {
  const [sx, sy, sz] = s.size;
  const rot = o.rotation ?? 0;
  const skip = new Set(['minecraft:structure_void', ...(o.skip ?? [])]);
  const rw = rot === 90 || rot === 270 ? sz : sx; // rotated width (x)
  const rd = rot === 90 || rot === 270 ? sx : sz; // rotated depth (z)
  const rotated = s.palette.map((p, i) => (i === 0 ? 'minecraft:air' : rotateBlockState(p, rot)));
  const at = (x: number, y: number, z: number) => s.blocks[x + z * sx + y * sx * sz];
  // inverse map: rotated (rx, rz) → source (x, z)
  const src = (rx: number, rz: number): [number, number] => {
    if (rot === 90) return [rz, sz - 1 - rx];
    if (rot === 180) return [sx - 1 - rx, sz - 1 - rz];
    if (rot === 270) return [sx - 1 - rz, rx];
    return [rx, rz];
  };
  const tiles = new Map<string, { box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }; commands: string[]; late: string[] }>();
  let count = 0; let blocks = 0;
  const O = o.origin;
  const short = (b: string) => b.replace(/^minecraft:/, '');
  for (let y = 0; y < sy; y++) for (let rz = 0; rz < rd; rz++) {
    let rx = 0;
    while (rx < rw) {
      const [x, z] = src(rx, rz);
      const v = at(x, y, z);
      let end = rx;
      while (end + 1 < rw) { const [x2, z2] = src(end + 1, rz); if (at(x2, y, z2) !== v) break; end++; }
      const block = rotated[v];
      if ((v !== 0 || o.replaceAir) && !skip.has(s.palette[v])) {
        // split at 128-block tile borders (in world coords) and at FILL_LIMIT
        let a = rx;
        while (a <= end) {
          const wx = O.x + a;
          const tileEnd = Math.min(end, a + (127 - (((wx % 128) + 128) % 128)), a + FILL_LIMIT - 1);
          const wz = O.z + rz; const wy = O.y + y;
          const key = `${Math.floor(wx / 128)},${Math.floor(wz / 128)}`;
          let t = tiles.get(key);
          if (!t) {
            const tx = Math.floor(wx / 128) * 128; const tz = Math.floor(wz / 128) * 128;
            t = { box: { min: { x: tx, y: O.y, z: tz }, max: { x: tx + 127, y: O.y + sy - 1, z: tz + 127 } }, commands: [], late: [] };
            tiles.set(key, t);
          }
          const x1 = O.x + a; const x2 = O.x + tileEnd;
          (ATTACHED.test(block) ? t.late : t.commands).push(x1 === x2 ? `setblock ${x1} ${wy} ${wz} ${short(block)}` : `fill ${x1} ${wy} ${wz} ${x2} ${wy} ${wz} ${short(block)}`);
          count++;
          if (v !== 0) blocks += tileEnd - a + 1;
          a = tileEnd + 1;
        }
      }
      rx = end + 1;
    }
  }
  // things that hang on or stand on other blocks go after everything solid
  for (const t of tiles.values()) { t.commands.push(...t.late); t.late = []; }
  return { tiles, commandCount: count, blocks, bounds: { min: { ...O }, max: { x: O.x + rw - 1, y: O.y + sy - 1, z: O.z + rd - 1 } } };
}
