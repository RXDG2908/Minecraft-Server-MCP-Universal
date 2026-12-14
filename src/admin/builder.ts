/**
 * Pure geometry -> Minecraft command generation. No I/O here, so it is easy to test.
 * Everything renders as x-axis runs, then merged into /fill commands (<= 32768 blocks each).
 */

export interface Vec { x: number; y: number; z: number }
export interface Box { min: Vec; max: Vec }

export const FILL_LIMIT = 32768;

export function boxOf(a: Vec, b: Vec): Box {
  return {
    min: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), z: Math.min(a.z, b.z) },
    max: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), z: Math.max(a.z, b.z) }
  };
}

export function volume(b: Box): number {
  return (b.max.x - b.min.x + 1) * (b.max.y - b.min.y + 1) * (b.max.z - b.min.z + 1);
}

/** Split a box into sub-boxes that each fit in one /fill or /clone. */
export function splitBox(b: Box, limit = FILL_LIMIT): Box[] {
  if (volume(b) <= limit) return [b];
  const dx = b.max.x - b.min.x, dy = b.max.y - b.min.y, dz = b.max.z - b.min.z;
  const out: Box[] = [];
  if (dy >= dx && dy >= dz) {
    const mid = b.min.y + Math.floor(dy / 2);
    out.push(...splitBox({ min: b.min, max: { ...b.max, y: mid } }, limit));
    out.push(...splitBox({ min: { ...b.min, y: mid + 1 }, max: b.max }, limit));
  } else if (dx >= dz) {
    const mid = b.min.x + Math.floor(dx / 2);
    out.push(...splitBox({ min: b.min, max: { ...b.max, x: mid } }, limit));
    out.push(...splitBox({ min: { ...b.min, x: mid + 1 }, max: b.max }, limit));
  } else {
    const mid = b.min.z + Math.floor(dz / 2);
    out.push(...splitBox({ min: b.min, max: { ...b.max, z: mid } }, limit));
    out.push(...splitBox({ min: { ...b.min, z: mid + 1 }, max: b.max }, limit));
  }
  return out;
}

export function fillCommands(b: Box, block: string, mode = ''): string[] {
  return splitBox(b).map((s) => `fill ${s.min.x} ${s.min.y} ${s.min.z} ${s.max.x} ${s.max.y} ${s.max.z} ${block}${mode ? ' ' + mode : ''}`);
}

/** A voxel map: key "x,y,z" -> block id. */
export class VoxelSet {
  private map = new Map<string, string>();

  set(x: number, y: number, z: number, block: string): void {
    this.map.set(`${x},${y},${z}`, block);
  }

  get size(): number {
    return this.map.size;
  }

  bounds(): Box | null {
    let b: Box | null = null;
    for (const key of this.map.keys()) {
      const [x, y, z] = key.split(',').map(Number);
      if (!b) b = { min: { x, y, z }, max: { x, y, z } };
      else {
        b.min = { x: Math.min(b.min.x, x), y: Math.min(b.min.y, y), z: Math.min(b.min.z, z) };
        b.max = { x: Math.max(b.max.x, x), y: Math.max(b.max.y, y), z: Math.max(b.max.z, z) };
      }
    }
    return b;
  }

  /** Render as x-runs of identical blocks, then merge identical runs stacked along z into rectangles. */
  toCommands(): string[] {
    const rows = new Map<string, { x: number; block: string }[]>();
    for (const [key, block] of this.map) {
      const [x, y, z] = key.split(',').map(Number);
      const rk = `${y},${z}`;
      if (!rows.has(rk)) rows.set(rk, []);
      rows.get(rk)!.push({ x, block });
    }
    // runs keyed by y|x1|x2|block -> sorted z list
    const runs = new Map<string, number[]>();
    for (const [rk, cells] of rows) {
      const [y, z] = rk.split(',').map(Number);
      cells.sort((a, b) => a.x - b.x);
      let start = cells[0];
      let prev = cells[0];
      const flush = (end: { x: number }) => {
        const k = `${y}|${start.x}|${end.x}|${start.block}`;
        if (!runs.has(k)) runs.set(k, []);
        runs.get(k)!.push(z);
      };
      for (let i = 1; i < cells.length; i++) {
        const c = cells[i];
        if (c.x === prev.x + 1 && c.block === prev.block) {
          prev = c;
          continue;
        }
        flush(prev);
        start = c;
        prev = c;
      }
      flush(prev);
    }
    const cmds: string[] = [];
    for (const [k, zs] of runs) {
      const [y, x1, x2, block] = k.split('|');
      zs.sort((a, b) => a - b);
      let z0 = zs[0];
      let zp = zs[0];
      const emit = () => {
        if (x1 === x2 && z0 === zp) cmds.push(`setblock ${x1} ${y} ${z0} ${block}`);
        else cmds.push(...fillCommands(boxOf({ x: +x1, y: +y, z: z0 }, { x: +x2, y: +y, z: zp }), block));
      };
      for (let i = 1; i < zs.length; i++) {
        if (zs[i] === zp + 1) {
          zp = zs[i];
          continue;
        }
        emit();
        z0 = zs[i];
        zp = zs[i];
      }
      emit();
    }
    // Build bottom-up so gravity blocks / torches have support.
    return cmds.sort((a, b) => Number(a.split(' ')[2]) - Number(b.split(' ')[2]));
  }
}

export type ShapeKind = 'box' | 'hollow-box' | 'walls' | 'floor' | 'sphere' | 'hollow-sphere' | 'dome'
  | 'cylinder' | 'hollow-cylinder' | 'cone' | 'pyramid' | 'hollow-pyramid' | 'line' | 'ring';

export interface ShapeParams {
  shape: ShapeKind;
  origin: Vec;           // box-like: one corner; round shapes: center of the base
  size?: Vec;            // box-like shapes: dimensions
  radius?: number;       // round shapes
  height?: number;       // cylinder/cone/pyramid
  to?: Vec;              // line end
  block: string;
}

export function shapeVoxels(p: ShapeParams): VoxelSet {
  const v = new VoxelSet();
  const o = p.origin;
  const r = p.radius ?? 5;
  const h = p.height ?? r;
  const put = (x: number, y: number, z: number) => v.set(x, y, z, p.block);

  switch (p.shape) {
    case 'box': case 'hollow-box': case 'walls': case 'floor': {
      const s = p.size ?? { x: 5, y: p.shape === 'floor' ? 1 : 5, z: 5 };
      const sy = p.shape === 'floor' ? 1 : s.y;
      for (let x = 0; x < s.x; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < s.z; z++) {
        const edgeX = x === 0 || x === s.x - 1, edgeZ = z === 0 || z === s.z - 1, edgeY = y === 0 || y === sy - 1;
        if (p.shape === 'hollow-box' && !(edgeX || edgeZ || edgeY)) continue;
        if (p.shape === 'walls' && !(edgeX || edgeZ)) continue;
        put(o.x + x, o.y + y, o.z + z);
      }
      break;
    }
    case 'sphere': case 'hollow-sphere': case 'dome': {
      const inside = (x: number, y: number, z: number) => x * x + y * y + z * z <= r * r + r * 0.5;
      for (let x = -r; x <= r; x++) for (let y = p.shape === 'dome' ? 0 : -r; y <= r; y++) for (let z = -r; z <= r; z++) {
        if (!inside(x, y, z)) continue;
        if (p.shape !== 'sphere' && inside(x + 1, y, z) && inside(x - 1, y, z) && inside(x, y + 1, z) && inside(x, y - 1, z) && inside(x, y, z + 1) && inside(x, y, z - 1)) continue;
        put(o.x + x, o.y + y, o.z + z);
      }
      break;
    }
    case 'cylinder': case 'hollow-cylinder': case 'ring': {
      const hh = p.shape === 'ring' ? 1 : h;
      const inside = (x: number, z: number) => x * x + z * z <= r * r + r * 0.5;
      for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
        if (!inside(x, z)) continue;
        const edge = !(inside(x + 1, z) && inside(x - 1, z) && inside(x, z + 1) && inside(x, z - 1));
        if (p.shape !== 'cylinder' && !edge) continue;
        for (let y = 0; y < hh; y++) put(o.x + x, o.y + y, o.z + z);
      }
      break;
    }
    case 'cone': {
      for (let y = 0; y < h; y++) {
        const rr = r * (1 - y / h);
        for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) if (x * x + z * z <= rr * rr + rr * 0.5) put(o.x + x, o.y + y, o.z + z);
      }
      break;
    }
    case 'pyramid': case 'hollow-pyramid': {
      for (let y = 0; y <= r; y++) {
        const half = r - y;
        for (let x = -half; x <= half; x++) for (let z = -half; z <= half; z++) {
          if (p.shape === 'hollow-pyramid' && Math.abs(x) !== half && Math.abs(z) !== half && y !== 0) continue;
          put(o.x + x, o.y + y, o.z + z);
        }
      }
      break;
    }
    case 'line': {
      const t = p.to ?? o;
      const n = Math.max(Math.abs(t.x - o.x), Math.abs(t.y - o.y), Math.abs(t.z - o.z), 1);
      for (let i = 0; i <= n; i++) {
        put(Math.round(o.x + (t.x - o.x) * i / n), Math.round(o.y + (t.y - o.y) * i / n), Math.round(o.z + (t.z - o.z) * i / n));
      }
      break;
    }
  }
  return v;
}

export interface Blueprint {
  /** layers[y][z] is a string; each char is a block from the palette (x axis). Layer 0 is the bottom. */
  layers: string[][];
  palette: Record<string, string>;
}

export type Rotation = 0 | 90 | 180 | 270;

const CW: Record<string, string> = { north: 'east', east: 'south', south: 'west', west: 'north' };

/** Rotate directional block states clockwise by 90/180/270 (facing, axis, north/east/south/west sides, sign rotation). */
export function rotateBlockState(block: string, rotation: Rotation): string {
  const steps = rotation / 90;
  if (!steps || !block.includes('[')) return block;
  const [id, rest] = block.split('[', 2);
  const props = rest.replace(/\]$/, '').split(',').map((kv) => kv.split('='));
  const turn = (d: string) => { let r = d; for (let i = 0; i < steps; i++) r = CW[r] ?? r; return r; };
  const sides: Record<string, string> = {};
  const out: [string, string][] = [];
  for (const [k, v] of props) {
    if (k === 'facing' || k === 'horizontal_facing') out.push([k, turn(v)]);
    else if (k === 'axis' && steps % 2 === 1 && (v === 'x' || v === 'z')) out.push([k, v === 'x' ? 'z' : 'x']);
    else if (k === 'rotation' && /^\d+$/.test(v)) out.push([k, String((parseInt(v, 10) + steps * 4) % 16)]);
    else if (k in CW) sides[turn(k)] = v;
    else out.push([k, v]);
  }
  for (const [k, v] of Object.entries(sides)) out.push([k, v]);
  return `${id}[${out.map(([k, v]) => `${k}=${v}`).join(',')}]`;
}

/** Render a blueprint at origin. ' ' and '.' are skipped; map a char to "air" to carve. */
export function blueprintVoxels(bp: Blueprint, origin: Vec, rotation: Rotation = 0): VoxelSet {
  const v = new VoxelSet();
  const depth = Math.max(...bp.layers.map((l) => l.length));
  const width = Math.max(...bp.layers.flatMap((l) => l.map((row) => row.length)));
  bp.layers.forEach((layer, y) => {
    layer.forEach((row, z) => {
      [...row].forEach((ch, x) => {
        if (ch === ' ' || ch === '.') return;
        const block = bp.palette[ch];
        if (!block) throw new Error(`Blueprint char "${ch}" has no palette entry`);
        let rx = x, rz = z;
        if (rotation === 90) { rx = depth - 1 - z; rz = x; }
        else if (rotation === 180) { rx = width - 1 - x; rz = depth - 1 - z; }
        else if (rotation === 270) { rx = z; rz = width - 1 - x; }
        v.set(origin.x + rx, origin.y + y, origin.z + rz, rotateBlockState(block, rotation));
      });
    });
  });
  return v;
}

// ---------------- prefabs ----------------

export interface PrefabOptions {
  width?: number;
  depth?: number;
  height?: number;
  material?: string;
  roof?: string;
  floor?: string;
  accent?: string;
  glass?: string;
  light?: string;
}

function rect(w: number, d: number, fn: (x: number, z: number) => string): string[] {
  const rows: string[] = [];
  for (let z = 0; z < d; z++) {
    let row = '';
    for (let x = 0; x < w; x++) row += fn(x, z);
    rows.push(row);
  }
  return rows;
}

export const PREFABS = ['house', 'tower', 'spawn-hub', 'arena', 'pvp-arena', 'bridge', 'maze', 'stage', 'portal-frame'] as const;
export type PrefabName = typeof PREFABS[number];

export function prefab(name: PrefabName, o: PrefabOptions = {}, seed = Date.now()): Blueprint {
  const M = o.material ?? 'oak_planks';
  const R = o.roof ?? 'dark_oak_planks';
  const F = o.floor ?? 'spruce_planks';
  const A = o.accent ?? 'oak_log';
  const G = o.glass ?? 'glass_pane';
  const L = o.light ?? 'lantern';
  const palette: Record<string, string> = { M, R, F, A, G, L, _: 'air', D: 'oak_door[half=lower,facing=north]', d: 'oak_door[half=upper,facing=north]', S: 'smooth_stone', Q: 'quartz_block', W: 'water', B: 'barrier', O: 'obsidian', T: 'torch', E: 'sea_lantern', C: 'chiseled_stone_bricks', P: 'polished_andesite' };

  switch (name) {
    case 'house': {
      const w = o.width ?? 9, d = o.depth ?? 7, h = o.height ?? 4;
      const layers: string[][] = [];
      layers.push(rect(w, d, () => 'F'));
      for (let y = 1; y <= h; y++) {
        layers.push(rect(w, d, (x, z) => {
          const corner = (x === 0 || x === w - 1) && (z === 0 || z === d - 1);
          const wall = x === 0 || x === w - 1 || z === 0 || z === d - 1;
          if (corner) return 'A';
          if (!wall) return y === h && x === Math.floor(w / 2) && z === Math.floor(d / 2) ? 'L' : '_';
          if (z === d - 1 && x === Math.floor(w / 2)) return y === 1 ? 'D' : y === 2 ? 'd' : 'M';
          if (y === 2 && ((x === 0 || x === w - 1) && z % 2 === 0 || (z === 0) && x % 2 === 0)) return 'G';
          return 'M';
        }));
      }
      // stepped roof
      for (let i = 0; i <= Math.ceil(Math.min(w, d) / 2); i++) {
        const row = rect(w + 2, d + 2, (x, z) => (x >= i && x <= w + 1 - i && z >= i && z <= d + 1 - i ? 'R' : '.'));
        if (row.every((r) => !r.includes('R'))) break;
        layers.push(row);
      }
      // roof overhangs by one: shift house layers by 1
      for (let y = 0; y <= h; y++) layers[y] = ['.'.repeat(w + 2), ...layers[y].map((r) => '.' + r + '.'), '.'.repeat(w + 2)];
      return { layers, palette };
    }
    case 'tower': {
      const r = Math.floor((o.width ?? 7) / 2), h = o.height ?? 16, size = r * 2 + 1;
      const layers: string[][] = [];
      const ring = (x: number, z: number) => {
        const dx = x - r, dz = z - r, d2 = dx * dx + dz * dz;
        return { inside: d2 <= r * r + r * 0.5, edge: d2 > (r - 1) * (r - 1) + (r - 1) * 0.5 };
      };
      layers.push(rect(size, size, (x, z) => (ring(x, z).inside ? 'F' : '.')));
      for (let y = 1; y < h; y++) {
        layers.push(rect(size, size, (x, z) => {
          const c = ring(x, z);
          if (!c.inside) return '.';
          if (!c.edge) return y % 5 === 0 ? 'F' : '_';
          if (y % 4 === 2 && (x === r || z === r)) return 'G';
          return 'M';
        }));
      }
      // crenellated top: full floor then alternating merlons on the rim
      layers.push(rect(size, size, (x, z) => (ring(x, z).inside ? 'C' : '.')));
      layers.push(rect(size, size, (x, z) => (ring(x, z).inside && ring(x, z).edge && (x + z) % 2 === 0 ? 'C' : '.')));
      return { layers, palette };
    }
    case 'spawn-hub': {
      const s = o.width ?? 21, c = Math.floor(s / 2);
      const base = rect(s, s, (x, z) => {
        const dx = x - c, dz = z - c, d2 = dx * dx + dz * dz;
        if (d2 > c * c) return '.';
        if (d2 <= 2) return 'E';
        if (dx === 0 || dz === 0) return 'Q';
        return d2 > (c - 1) * (c - 1) ? 'C' : 'P';
      });
      const rail = rect(s, s, (x, z) => {
        const dx = x - c, dz = z - c, d2 = dx * dx + dz * dz;
        if (d2 > c * c || d2 <= (c - 1) * (c - 1)) return '.';
        if (dx === 0 || dz === 0) return '_';
        return (x + z) % 4 === 0 ? 'A' : 'G';
      });
      const lights = rect(s, s, (x, z) => {
        const dx = x - c, dz = z - c, d2 = dx * dx + dz * dz;
        return d2 <= c * c && d2 > (c - 1) * (c - 1) && (x + z) % 4 === 0 ? 'L' : '.';
      });
      return { layers: [base, rail, lights], palette: { ...palette, G: o.glass ?? 'oak_fence' } };
    }
    case 'arena': case 'pvp-arena': {
      const s = o.width ?? 31, h = o.height ?? 5, c = Math.floor(s / 2);
      const layers: string[][] = [rect(s, s, (x, z) => ((x - c) ** 2 + (z - c) ** 2 <= c * c ? ((x + z) % 2 ? 'S' : 'P') : '.'))];
      for (let y = 1; y <= h; y++) {
        layers.push(rect(s, s, (x, z) => {
          const d2 = (x - c) ** 2 + (z - c) ** 2;
          if (d2 > c * c) return '.';
          if (d2 > (c - 1) * (c - 1)) return y === h ? 'C' : (name === 'pvp-arena' && y >= 3 ? 'G' : 'M');
          return '_';
        }));
      }
      if (name === 'pvp-arena') layers.push(rect(s, s, (x, z) => ((x - c) ** 2 + (z - c) ** 2 <= c * c && (x - c) ** 2 + (z - c) ** 2 > (c - 1) ** 2 ? 'B' : '.')));
      return { layers, palette: { ...palette, M: o.material ?? 'stone_bricks', G: o.glass ?? 'glass' } };
    }
    case 'bridge': {
      const len = o.depth ?? 20, w = o.width ?? 5;
      return {
        layers: [
          rect(w, len, () => 'F'),
          rect(w, len, (x, z) => (x === 0 || x === w - 1 ? (z % 4 === 0 ? 'A' : 'G') : '.')),
          rect(w, len, (x, z) => ((x === 0 || x === w - 1) && z % 4 === 0 ? 'L' : '.'))
        ],
        palette: { ...palette, G: o.glass ?? 'oak_fence' }
      };
    }
    case 'maze': {
      const cells = Math.max(3, Math.floor(((o.width ?? 21) - 1) / 2));
      const size = cells * 2 + 1, h = o.height ?? 3;
      const grid = Array.from({ length: size }, () => Array(size).fill(true) as boolean[]);
      let s = seed >>> 0;
      const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000);
      const stack: [number, number][] = [[0, 0]];
      const seen = new Set(['0,0']);
      grid[1][1] = false;
      while (stack.length) {
        const [cx, cz] = stack[stack.length - 1];
        const next = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
          .map(([dx, dz]) => [cx + dx, cz + dz] as [number, number])
          .filter(([nx, nz]) => nx >= 0 && nz >= 0 && nx < cells && nz < cells && !seen.has(`${nx},${nz}`));
        if (!next.length) { stack.pop(); continue; }
        const [nx, nz] = next[Math.floor(rand() * next.length)];
        grid[nz * 2 + 1][nx * 2 + 1] = false;
        grid[cz + nz + 1][cx + nx + 1] = false;
        seen.add(`${nx},${nz}`);
        stack.push([nx, nz]);
      }
      grid[0][1] = false;
      grid[size - 1][size - 2] = false;
      const wall = grid.map((row) => row.map((w) => (w ? 'M' : '_')).join(''));
      const layers = [rect(size, size, () => 'F'), ...Array.from({ length: h }, () => wall)];
      return { layers, palette: { ...palette, M: o.material ?? 'oak_leaves[persistent=true]' } };
    }
    case 'stage': {
      const w = o.width ?? 15, d = o.depth ?? 9, h = o.height ?? 6;
      const layers: string[][] = [rect(w, d, () => 'Q'), rect(w, d, (x, z) => (z === 0 ? (x % 2 ? 'E' : 'Q') : 'F'))];
      for (let y = 2; y < h; y++) layers.push(rect(w, d, (x, z) => (z === d - 1 || ((x === 0 || x === w - 1) && z > d / 2) ? 'M' : '.')));
      layers.push(rect(w, d, (x, z) => (z >= Math.floor(d / 2) ? 'R' : (x === 0 || x === w - 1) && z === 0 ? 'L' : '.')));
      return { layers, palette };
    }
    case 'portal-frame': {
      const layers: string[][] = [];
      for (let y = 0; y < 5; y++) layers.push([[...Array(4)].map((_, x) => (y === 0 || y === 4 || x === 0 || x === 3 ? 'O' : '_')).join('')]);
      return { layers, palette };
    }
  }
}

// ---------------- block text (5x7 font) ----------------

const FONT: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'], D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'], H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'], J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'], V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'], X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'], Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10011', '10101', '10101', '10101', '11001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'], '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'], '.': ['00000', '00000', '00000', '00000', '00000', '00000', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

/** Vertical block letters along +x (facing north/south), or along +z when axis = 'z'. */
export function textVoxels(text: string, origin: Vec, block: string, axis: 'x' | 'z' = 'x', scale = 1): VoxelSet {
  const v = new VoxelSet();
  const chars = [...text.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')];
  let cursor = 0;
  for (const ch of chars) {
    const glyph = FONT[ch] ?? FONT['?'];
    glyph.forEach((row, gy) => {
      [...row].forEach((bit, gx) => {
        if (bit !== '1') return;
        for (let sx = 0; sx < scale; sx++) for (let sy = 0; sy < scale; sy++) {
          const along = cursor + gx * scale + sx;
          const y = origin.y + (6 - gy) * scale + sy;
          if (axis === 'x') v.set(origin.x + along, y, origin.z, block);
          else v.set(origin.x, y, origin.z + along, block);
        }
      });
    });
    cursor += 6 * scale;
  }
  return v;
}
