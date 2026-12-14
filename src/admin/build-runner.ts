import { Box, splitBox, VoxelSet } from './builder.js';
import { ServerManager } from './server-manager.js';
import { atLeast } from './knowledge.js';

const BUFFER_X = 29_000_000;
const BUFFER_Z = 29_000_000;
const SLOT_SPACING = 1024;
const MAX_UNDO = 8;
const MAX_FORCELOAD_CHUNKS = 256;

interface UndoEntry {
  id: string;
  label: string;
  box: Box;
  slot: number;
  dimension: string;
}

export interface BuildResult {
  id: string;
  commands: number;
  errors: string[];
  box: Box | null;
  undo: boolean;
}

function chunkCount(b: Box): number {
  return (Math.floor(b.max.x / 16) - Math.floor(b.min.x / 16) + 1) * (Math.floor(b.max.z / 16) - Math.floor(b.min.z / 16) + 1);
}

export class BuildRunner {
  private undo: UndoEntry[] = [];
  private nextSlot = 0;
  private counter = 0;

  constructor(private server: ServerManager) {}

  private exec(dimension: string, cmd: string): Promise<string> {
    return this.server.command(dimension === 'minecraft:overworld' ? cmd : `execute in ${dimension} run ${cmd}`);
  }

  private async forceload(dimension: string, b: Box, add: boolean): Promise<void> {
    const c = (await this.server.syntax()).forceload(add, b.min.x, b.min.z, b.max.x, b.max.z);
    if (c) await this.exec(dimension, c).catch(() => undefined);
  }

  private bufferBox(slot: number, b: Box): Box {
    const ox = BUFFER_X + slot * SLOT_SPACING;
    return {
      min: { x: ox, y: b.min.y, z: BUFFER_Z },
      max: { x: ox + (b.max.x - b.min.x), y: b.max.y, z: BUFFER_Z + (b.max.z - b.min.z) }
    };
  }

  private async cloneBox(dimension: string, src: Box, dst: Box): Promise<void> {
    for (const part of splitBox(src)) {
      const dx = dst.min.x + (part.min.x - src.min.x);
      const dz = dst.min.z + (part.min.z - src.min.z);
      await this.exec(dimension, `clone ${part.min.x} ${part.min.y} ${part.min.z} ${part.max.x} ${part.max.y} ${part.max.z} ${dx} ${part.min.y} ${dz} replace force`);
    }
  }

  /** Execute generated commands inside a box, with optional snapshot for undo. */
  async run(params: {
    label: string;
    commands: string[];
    box: Box | null;
    dimension?: string;
    snapshot?: boolean;
    clearFirst?: boolean;
  }): Promise<BuildResult> {
    const dimension = params.dimension ?? 'minecraft:overworld';
    const id = `b${++this.counter}`;
    const errors: string[] = [];
    let undoable = false;
    const box = params.box;
    // Fail fast with one clear error if the server can't be reached.
    await this.server.command('list').catch((err: Error) => {
      throw new Error(`Server not reachable over RCON: ${err.message}`);
    });
    const sx = await this.server.syntax();
    if (!sx.modern && params.commands.some((c) => /\[[a-z_]+=/.test(c) || /\s[a-z_]+:[a-z_]+/.test(c))) {
      throw new Error(`Builds use 1.13+ block ids/states; this server runs ${sx.version}. Use legacy ids with data values via build-commands (see commands-search).`);
    }
    // Undo snapshots rely on forceload (1.14+).
    if (!atLeast(sx.version, '1.14')) params.snapshot = false;

    const loadable = box && chunkCount(box) <= MAX_FORCELOAD_CHUNKS;
    if (box && loadable) {
      await this.forceload(dimension, box, true);
      await new Promise((r) => setTimeout(r, 600));
    }

    try {
      if (box && loadable && params.snapshot !== false) {
        const slot = this.nextSlot++ % MAX_UNDO;
        const buf = this.bufferBox(slot, box);
        if (chunkCount(buf) <= MAX_FORCELOAD_CHUNKS) {
          await this.forceload(dimension, buf, true);
          await new Promise((r) => setTimeout(r, 600));
          try {
            await this.cloneBox(dimension, box, buf);
            this.undo = this.undo.filter((u) => u.slot !== slot);
            this.undo.push({ id, label: params.label, box, slot, dimension });
            undoable = true;
          } catch (err) {
            errors.push(`snapshot failed: ${(err as Error).message}`);
          } finally {
            await this.forceload(dimension, buf, false);
          }
        }
      }

      if (box && params.clearFirst) {
        for (const part of splitBox(box)) {
          await this.exec(dimension, `fill ${part.min.x} ${part.min.y} ${part.min.z} ${part.max.x} ${part.max.y} ${part.max.z} air`);
        }
      }

      for (const cmd of params.commands) {
        try {
          const out = await this.exec(dimension, cmd);
          if (/not loaded|Unknown|Incorrect|Expected|Invalid|error/i.test(out) && errors.length < 20) errors.push(`${cmd} -> ${out}`);
        } catch (err) {
          errors.push(`${cmd} -> ${(err as Error).message}`);
          if (errors.length > 20) break;
        }
      }
    } finally {
      if (box && loadable) await this.forceload(dimension, box, false);
    }

    return { id, commands: params.commands.length, errors, box, undo: undoable };
  }

  async runVoxels(label: string, voxels: VoxelSet, opts: { dimension?: string; snapshot?: boolean; clearFirst?: boolean } = {}): Promise<BuildResult> {
    return this.run({ label, commands: voxels.toCommands(), box: voxels.bounds(), ...opts });
  }

  listUndo(): UndoEntry[] {
    return [...this.undo];
  }

  /** Restore the area of a previous build (default: the latest). */
  async undoBuild(id?: string): Promise<string> {
    const entry = id ? this.undo.find((u) => u.id === id) : this.undo[this.undo.length - 1];
    if (!entry) throw new Error('Nothing to undo');
    const buf = this.bufferBox(entry.slot, entry.box);
    await this.forceload(entry.dimension, entry.box, true);
    await this.forceload(entry.dimension, buf, true);
    await new Promise((r) => setTimeout(r, 600));
    try {
      await this.cloneBox(entry.dimension, buf, entry.box);
    } finally {
      await this.forceload(entry.dimension, entry.box, false);
      await this.forceload(entry.dimension, buf, false);
    }
    this.undo = this.undo.filter((u) => u !== entry);
    return `Undid ${entry.id} (${entry.label})`;
  }
}
