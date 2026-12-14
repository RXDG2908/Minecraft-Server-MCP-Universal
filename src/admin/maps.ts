/**
 * Real-world maps: OpenStreetMap buildings (with real heights), parks and water → fill commands.
 * Also installs ready-made world downloads (.zip with a level.dat) into the server folder.
 */
import fs from 'node:fs';
import path from 'node:path';
import { USER_AGENT } from './server-manager.js';
import { readZipBuffer } from './plugin-dev.js';
import { FILL_LIMIT } from './builder.js';

export interface LatLon { lat: number; lon: number }
export interface BBox { south: number; west: number; north: number; east: number }
interface OsmWay { type: string; id: number; tags?: Record<string, string>; geometry?: LatLon[] }

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

/** Place name → bounding box (Nominatim). */
export async function geocode(place: string): Promise<{ name: string; center: LatLon; bbox: BBox }> {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(place)}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Geocoding failed: HTTP ${res.status}`);
  const hits = await res.json() as { display_name: string; lat: string; lon: string; boundingbox: string[] }[];
  if (!hits.length) throw new Error(`Place not found: ${place}`);
  const h = hits[0];
  const [s, n, w, e] = h.boundingbox.map(Number);
  return { name: h.display_name, center: { lat: Number(h.lat), lon: Number(h.lon) }, bbox: { south: s, north: n, west: w, east: e } };
}

/** A square box of radiusM meters around a point. */
export function bboxAround(c: LatLon, radiusM: number): BBox {
  const dLat = radiusM / 110540;
  const dLon = radiusM / (111320 * Math.cos((c.lat * Math.PI) / 180));
  return { south: c.lat - dLat, north: c.lat + dLat, west: c.lon - dLon, east: c.lon + dLon };
}

export async function fetchOsm(b: BBox): Promise<OsmWay[]> {
  const box = `${b.south},${b.west},${b.north},${b.east}`;
  const q = `[out:json][timeout:120];(way["building"](${box});way["building:part"](${box});` +
    `way["leisure"~"^(park|garden|pitch)$"](${box});way["landuse"~"^(grass|recreation_ground)$"](${box});` +
    `way["natural"="water"](${box});way["highway"="pedestrian"]["area"="yes"](${box}););out body geom;`;
  const errors: string[] = [];
  for (const url of OVERPASS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(q)}`,
        signal: AbortSignal.timeout(150_000),
      });
      const text = await res.text();
      if (!res.ok || !text.trimStart().startsWith('{')) { errors.push(`${new URL(url).host}: HTTP ${res.status}`); continue; }
      return (JSON.parse(text) as { elements: OsmWay[] }).elements.filter((e) => e.type === 'way' && e.geometry && e.geometry.length >= 3);
    } catch (e) {
      errors.push(`${new URL(url).host}: ${e instanceof Error ? e.message : e}`);
    }
  }
  throw new Error(`OpenStreetMap (Overpass) did not answer: ${errors.join('; ')}. Try again in a minute or with a smaller area.`);
}

// ───────── geometry ─────────

export type Pt = [number, number]; // [x, z] in blocks

/** Cells covered by a polygon, as horizontal runs per row: [z, x1, x2]. Cell (x,z) is in if its center is. */
export function rasterize(poly: Pt[]): [number, number, number][] {
  let minZ = Infinity; let maxZ = -Infinity;
  for (const [, z] of poly) { minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const runs: [number, number, number][] = [];
  for (let z = Math.floor(minZ); z <= Math.ceil(maxZ); z++) {
    const zc = z + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const [x1, z1] = poly[i];
      const [x2, z2] = poly[(i + 1) % poly.length];
      if ((z1 <= zc && z2 > zc) || (z2 <= zc && z1 > zc)) xs.push(x1 + ((zc - z1) / (z2 - z1)) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = Math.ceil(xs[i] - 0.5) || 0; // no -0
      const b = Math.floor(xs[i + 1] - 0.5);
      if (b >= a) runs.push([z, a, b]);
    }
  }
  return runs;
}

export function pointInPolygon([x, z]: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]; const [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

const centroid = (p: Pt[]): Pt => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

// ───────── materials ─────────

const PALETTE: [string, [number, number, number]][] = [
  ['white_concrete', [207, 213, 214]], ['light_gray_concrete', [125, 125, 115]], ['gray_concrete', [55, 58, 62]],
  ['black_concrete', [8, 10, 15]], ['smooth_sandstone', [216, 203, 155]], ['bricks', [150, 97, 83]],
  ['red_nether_bricks', [69, 7, 9]], ['terracotta', [152, 94, 67]], ['brown_terracotta', [77, 51, 35]],
  ['light_gray_terracotta', [135, 106, 97]], ['white_terracotta', [209, 178, 161]], ['stone_bricks', [122, 121, 122]],
  ['quartz_block', [235, 229, 222]], ['blue_stained_glass', [51, 76, 178]], ['light_blue_stained_glass', [102, 153, 216]],
  ['cyan_terracotta', [86, 91, 91]], ['polished_andesite', [132, 134, 133]], ['mud_bricks', [137, 103, 79]],
];
const NAMED: Record<string, [number, number, number]> = {
  white: [255, 255, 255], black: [0, 0, 0], grey: [128, 128, 128], gray: [128, 128, 128], silver: [192, 192, 192],
  red: [180, 40, 40], brown: [120, 80, 50], beige: [220, 205, 170], tan: [210, 180, 140], yellow: [220, 200, 80],
  blue: [60, 90, 180], lightblue: [150, 190, 230], green: [80, 140, 80], maroon: [110, 30, 30], orange: [210, 120, 50],
};

export function colourBlock(colour: string): string | undefined {
  const c = colour.trim().toLowerCase().replace(/\s/g, '');
  let rgb: [number, number, number] | undefined = NAMED[c];
  const hex = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/.exec(c)?.[1];
  if (hex) {
    const full = hex.length === 3 ? hex.split('').map((h) => h + h).join('') : hex;
    rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
  }
  if (!rgb) return undefined;
  let best = PALETTE[0][0]; let bestD = Infinity;
  for (const [block, p] of PALETTE) {
    const d = (p[0] - rgb[0]) ** 2 + (p[1] - rgb[1]) ** 2 + (p[2] - rgb[2]) ** 2;
    if (d < bestD) { bestD = d; best = block; }
  }
  return best;
}

const MATERIAL: Record<string, string> = {
  glass: 'light_blue_stained_glass', brick: 'bricks', stone: 'stone_bricks', concrete: 'light_gray_concrete',
  limestone: 'smooth_sandstone', sandstone: 'smooth_sandstone', metal: 'polished_andesite', steel: 'polished_andesite',
  wood: 'spruce_planks', granite: 'polished_granite', marble: 'quartz_block', plaster: 'white_terracotta',
};
const FALLBACK_LOW = ['bricks', 'light_gray_terracotta', 'white_terracotta', 'stone_bricks', 'terracotta', 'brown_terracotta', 'smooth_sandstone', 'light_gray_concrete'];
const FALLBACK_TALL = ['light_blue_stained_glass', 'gray_concrete', 'light_gray_concrete', 'blue_stained_glass', 'polished_andesite', 'white_concrete', 'cyan_terracotta', 'quartz_block'];

export function buildingBlock(tags: Record<string, string>, heightM: number, id: number): string {
  const colour = tags['building:colour'] ?? tags.colour;
  if (colour) { const b = colourBlock(colour); if (b) return b; }
  const mat = (tags['building:material'] ?? tags['building:facade:material'] ?? '').toLowerCase();
  if (MATERIAL[mat]) return MATERIAL[mat];
  const list = heightM >= 80 ? FALLBACK_TALL : FALLBACK_LOW;
  return list[Math.abs(id) % list.length];
}

// ───────── plan ─────────

export interface CityOptions {
  origin: { x: number; y: number; z: number }; // block where the area's center goes; y = first block above the ground
  center: LatLon;
  scale?: number; // blocks per meter (default 1)
  rotate?: number; // degrees, turns the map so a street grid lines up with the block axes (Manhattan ≈ 29)
  ground?: string;
  maxY?: number;
  roofLights?: boolean;
}

export interface Landmark { name: string; heightM: number; top: { x: number; y: number; z: number }; footprint: number }
export interface CityPlan {
  tiles: Map<string, { box: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }; commands: string[] }>;
  buildings: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  landmarks: Landmark[];
  commandCount: number;
}

const TILE = 128;

function heightOf(tags: Record<string, string>, key: 'height' | 'min_height'): number | undefined {
  const raw = tags[key];
  if (raw) { const v = parseFloat(raw.replace(',', '.')); if (Number.isFinite(v)) return v; }
  const lv = tags[key === 'height' ? 'building:levels' : 'building:min_level'];
  if (lv) { const v = parseFloat(lv); if (Number.isFinite(v)) return v * 3.2 + (key === 'height' ? 1 : 0); }
  return undefined;
}

export function planCity(ways: OsmWay[], o: CityOptions): CityPlan {
  const scale = o.scale ?? 1;
  // rotate = how far the street grid is turned clockwise from north; turning the map back by that aligns it
  const theta = (-(o.rotate ?? 0) * Math.PI) / 180;
  const cos = Math.cos(theta); const sin = Math.sin(theta);
  const mLon = 111320 * Math.cos((o.center.lat * Math.PI) / 180);
  const project = (p: LatLon): Pt => {
    const ex = (p.lon - o.center.lon) * mLon;
    const sz = (o.center.lat - p.lat) * 110540; // south = +z
    // rotate counter-clockwise by theta (a grid tilted clockwise from north becomes axis-aligned)
    const rx = ex * cos - sz * sin;
    const rz = ex * sin + sz * cos;
    return [o.origin.x + rx * scale, o.origin.z + rz * scale];
  };
  const gy = o.origin.y;
  const maxY = o.maxY ?? 319;
  const tiles: CityPlan['tiles'] = new Map();
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const push = (x1: number, x2: number, z: number, y1: number, y2: number, block: string) => {
    // split at tile borders so every command sits inside one forceloaded tile
    for (let a = x1; a <= x2;) {
      const tx = Math.floor(a / TILE); const tz = Math.floor(z / TILE);
      const b = Math.min(x2, (tx + 1) * TILE - 1);
      const key = `${tx},${tz}`;
      let t = tiles.get(key);
      if (!t) {
        t = { box: { min: { x: tx * TILE, y: gy - 1, z: tz * TILE }, max: { x: tx * TILE + TILE - 1, y: maxY, z: tz * TILE + TILE - 1 } }, commands: [] };
        tiles.set(key, t);
      }
      const per = Math.max(1, Math.floor(FILL_LIMIT / (b - a + 1)));
      for (let y = y1; y <= y2; y += per) t.commands.push(`fill ${a} ${y} ${z} ${b} ${Math.min(y2, y + per - 1)} ${z} ${block}`);
      a = b + 1;
    }
  };

  const shapes = ways.map((w) => ({ w, poly: w.geometry!.map(project) }));
  for (const { poly } of shapes) for (const [x, z] of poly) {
    bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minZ = Math.min(bounds.minZ, z); bounds.maxZ = Math.max(bounds.maxZ, z);
  }
  for (const k of Object.keys(bounds) as (keyof typeof bounds)[]) bounds[k] = Math.round(bounds[k]);

  // 1. ground (asphalt) over the whole area, then parks, plazas, water
  const ground = o.ground ?? 'gray_concrete';
  for (let z = bounds.minZ; z <= bounds.maxZ; z++) push(bounds.minX, bounds.maxX, z, gy - 1, gy - 1, ground);
  const surface = (tags: Record<string, string>) =>
    tags.natural === 'water' ? 'water' : tags.highway === 'pedestrian' ? 'smooth_stone' : 'grass_block';
  for (const { w, poly } of shapes) {
    const t = w.tags ?? {};
    if (t.building || t['building:part']) continue;
    for (const [z, a, b] of rasterize(poly)) push(a, b, z, gy - 1, gy - 1, surface(t));
  }

  // 2. buildings; an outline that has parts inside is drawn by its parts (setbacks, spires)
  const parts = shapes.filter(({ w }) => w.tags?.['building:part']);
  const partCentroids = parts.map(({ poly }) => centroid(poly));
  const landmarks: Landmark[] = [];
  let count = 0;
  for (const { w, poly } of shapes) {
    const t = w.tags ?? {};
    if (!t.building && !t['building:part']) continue;
    if (t['building:part'] === 'no' || t.building === 'roof' || t.building === 'construction') continue;
    if (t.building && !t['building:part']) {
      const xs = poly.map((p) => p[0]); const zs = poly.map((p) => p[1]);
      const bx = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      const hasParts = partCentroids.some(([x, z]) => x >= bx[0] && x <= bx[1] && z >= bx[2] && z <= bx[3] && pointInPolygon([x, z], poly));
      if (hasParts) {
        if (t.name) landmarks.push({ name: t.name, heightM: heightOf(t, 'height') ?? 0, top: { x: 0, y: 0, z: 0 }, footprint: -1 });
        continue;
      }
    }
    const hM = heightOf(t, 'height') ?? 10;
    const minM = heightOf(t, 'min_height') ?? 0;
    const y1 = gy + Math.round(minM * scale);
    const y2 = Math.min(maxY, gy + Math.max(1, Math.round(hM * scale)) - 1);
    if (y2 < y1) continue;
    const block = buildingBlock(t, hM, w.id);
    const runs = rasterize(poly);
    if (!runs.length) continue;
    count++;
    for (const [z, a, b] of runs) push(a, b, z, y1, y2, block);
    if (o.roofLights !== false && hM >= 60) for (const [z, a, b] of runs) push(a, b, z, y2, y2, 'sea_lantern');
    if (t.name) {
      const [cx, cz] = centroid(poly);
      landmarks.push({ name: t.name, heightM: hM, top: { x: Math.round(cx), y: y2 + 1, z: Math.round(cz) }, footprint: runs.reduce((s, r) => s + r[2] - r[1] + 1, 0) });
    }
  }
  // outlines drawn by parts: point them at their tallest part
  for (const l of landmarks.filter((x) => x.footprint === -1)) {
    const outline = shapes.find(({ w }) => w.tags?.name === l.name && !w.tags?.['building:part']);
    if (!outline) continue;
    let best: Landmark | undefined;
    parts.forEach(({ w, poly }, i) => {
      if (!pointInPolygon(partCentroids[i], outline.poly)) return;
      const hM = heightOf(w.tags ?? {}, 'height') ?? 0;
      const y = Math.min(maxY, gy + Math.round(hM * scale));
      const runs = rasterize(poly);
      const fp = runs.reduce((s, r) => s + r[2] - r[1] + 1, 0);
      // the highest part that is still a usable roof (at least 4 cells)
      if (fp >= 4 && (!best || y > best.top.y)) best = { name: l.name, heightM: hM, top: { x: Math.round(partCentroids[i][0]), y, z: Math.round(partCentroids[i][1]) }, footprint: fp };
    });
    if (best) Object.assign(l, best);
  }
  const named = landmarks.filter((l) => l.footprint > 0).sort((a, b) => b.heightM - a.heightM);
  let commandCount = 0;
  for (const t of tiles.values()) commandCount += t.commands.length;
  return { tiles, buildings: count, bounds, landmarks: named, commandCount };
}

// ───────── world downloads ─────────

/** Extracts the world folder (the one holding level.dat) from a zip into destDir. Guards against zip-slip. */
export function extractWorld(zip: Buffer, destDir: string): { files: number; root: string } {
  const entries = readZipBuffer(zip);
  const levels = [...entries.keys()].filter((n) => /(^|\/)level\.dat$/.test(n)).sort((a, b) => a.length - b.length);
  if (!levels.length) throw new Error('The zip has no level.dat: it is not a Minecraft world.');
  const root = levels[0].slice(0, -'level.dat'.length); // '' or 'Folder/'
  let files = 0;
  const base = path.resolve(destDir);
  for (const [name, read] of entries) {
    if (!name.startsWith(root) || name.endsWith('/')) continue;
    const rel = name.slice(root.length);
    if (!rel || rel.startsWith('__MACOSX')) continue;
    const target = path.resolve(base, rel);
    if (target !== base && !target.startsWith(base + path.sep)) throw new Error(`Unsafe path in zip: ${name}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, read());
    files++;
  }
  return { files, root: root || '(zip root)' };
}
