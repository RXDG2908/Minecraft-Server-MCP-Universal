/**
 * Music pipeline: audio/video/MIDI/text → piano notes → Minecraft note blocks.
 *
 *  - decodeAudio: any file ffmpeg reads (mp3, mp4, wav, ogg, m4a, webm…) → mono PCM
 *  - transcribeAudio: YIN pitch tracking (melody, works great on voice), low-band bass line, band-onset drums
 *  - parseMidi / writeMidi: standard MIDI files in and out (so notes open in any piano roll)
 *  - parseNoteText: "C4 E4 G4/2 R C4+E4+G4" written by hand
 *  - arrange: piano notes → note block sounds + pitches (picks instruments by range, folds octaves)
 *  - MusicPlayer: plays an arrangement live over RCON with visuals, lyrics and cues
 *  - buildDatapack: the same arrangement as a datapack that plays with no MCP running
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// ───────────────────────── model ─────────────────────────

/** One piano note. Times in milliseconds, pitch as a MIDI number (60 = C4). */
export interface PianoNote { t: number; d: number; midi: number; vel: number }
export type TrackRole = 'melody' | 'bass' | 'drums' | 'chords' | 'midi';
export interface Track { name: string; role: TrackRole; notes: PianoNote[] }
export interface Song {
  name: string;
  source: string;
  createdAt: string;
  durationMs: number;
  bpm?: number;
  tracks: Track[];
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function midiToName(midi: number): string {
  const m = Math.round(midi);
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}
export function nameToMidi(name: string): number {
  const m = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(name.trim());
  if (!m) throw new Error(`Invalid note "${name}" (use C4, F#3, Bb5…)`);
  const base = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase() as 'c'];
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + base + acc;
}

export function songDuration(tracks: Track[]): number {
  let end = 0;
  for (const tr of tracks) for (const n of tr.notes) end = Math.max(end, n.t + n.d);
  return Math.round(end);
}

// ───────────────────────── external tools ─────────────────────────

export function ffmpegPath(): string {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

export function hasCommand(cmd: string, args: string[] = ['--help']): boolean {
  try {
    const r = spawnSync(cmd, args, { stdio: 'ignore', timeout: 20000, shell: process.platform === 'win32' });
    return r.status === 0 || r.status === 1 || r.status === 2;
  } catch {
    return false;
  }
}

function run(cmd: string, args: string[], timeoutMs = 30 * 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], shell: process.platform === 'win32' && cmd !== ffmpegPath() });
    let err = '';
    child.stderr.on('data', (d) => { err = (err + d).slice(-3000); });
    const timer = setTimeout(() => { child.kill(); reject(new Error(`${cmd} timed out`)); }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited with ${code}: ${err.trim().split('\n').slice(-4).join(' | ')}`));
    });
  });
}

/** Decodes any audio/video file to mono float PCM at `sampleRate`, optionally through an ffmpeg filter chain. */
export function decodeAudio(file: string, sampleRate: number, opts: { filter?: string; start?: number; duration?: number } = {}): Promise<Float32Array> {
  const args = ['-hide_banner', '-loglevel', 'error'];
  if (opts.start) args.push('-ss', String(opts.start));
  if (opts.duration) args.push('-t', String(opts.duration));
  args.push('-i', file, '-vn', '-ac', '1', '-ar', String(sampleRate));
  if (opts.filter) args.push('-af', opts.filter);
  args.push('-f', 'f32le', 'pipe:1');
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath(), args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let err = '';
    child.stdout.on('data', (d: Buffer) => chunks.push(d));
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => reject(new Error(`ffmpeg not found (${e.message}). Install it (winget install Gyan.FFmpeg) or set FFMPEG_PATH.`)));
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg could not decode ${path.basename(file)}: ${err.trim().slice(-400)}`));
      const buf = Buffer.concat(chunks);
      const out = new Float32Array(Math.floor(buf.length / 4));
      for (let i = 0; i < out.length; i++) out[i] = buf.readFloatLE(i * 4);
      resolve(out);
    });
  });
}

// ───────────────────────── pitch tracking (YIN) ─────────────────────────

export interface PitchFrame { t: number; midi: number | null; rms: number }

/** YIN fundamental frequency estimate of one frame. Returns 0 when the frame has no clear pitch. */
export function yin(frame: Float32Array, sampleRate: number, fmin: number, fmax: number, threshold = 0.15): number {
  const tauMin = Math.max(2, Math.floor(sampleRate / fmax));
  const tauMax = Math.min(Math.floor(sampleRate / fmin), Math.floor(frame.length / 2));
  const W = frame.length - tauMax;
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let j = 0; j < W; j++) {
      const diff = frame[j] - frame[j + tau];
      sum += diff * diff;
    }
    d[tau] = sum;
  }
  // cumulative mean normalized difference
  let running = 0;
  d[0] = 1;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += d[tau];
    d[tau] = running > 0 ? (d[tau] * tau) / running : 1;
  }
  let best = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (d[tau] < threshold) {
      while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++;
      best = tau;
      break;
    }
  }
  if (best < 0) return 0;
  // parabolic interpolation
  const a = best > 1 ? d[best - 1] : d[best];
  const c = best < tauMax ? d[best + 1] : d[best];
  const denom = a + c - 2 * d[best];
  const shift = denom !== 0 ? (a - c) / (2 * denom) : 0;
  return sampleRate / (best + shift);
}

export function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

export function trackPitch(samples: Float32Array, sampleRate: number, opts: { fmin: number; fmax: number; hopMs?: number; windowMs?: number }): PitchFrame[] {
  const hop = Math.max(1, Math.round((sampleRate * (opts.hopMs ?? 10)) / 1000));
  const win = Math.max(64, Math.round((sampleRate * (opts.windowMs ?? 46)) / 1000));
  const frames: PitchFrame[] = [];
  const frame = new Float32Array(win);
  for (let start = 0; start + win <= samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < win; i++) { frame[i] = samples[start + i]; energy += frame[i] * frame[i]; }
    const rms = Math.sqrt(energy / win);
    const hz = rms > 1e-4 ? yin(frame, sampleRate, opts.fmin, opts.fmax) : 0;
    frames.push({ t: (start / sampleRate) * 1000, midi: hz > 0 ? hzToMidi(hz) : null, rms });
  }
  return frames;
}

/** Groups pitch frames into notes: smooths, gates quiet frames, splits on pitch changes and re-attacks. */
export function framesToNotes(frames: PitchFrame[], opts: { minNoteMs?: number; gateRatio?: number } = {}): PianoNote[] {
  if (frames.length < 2) return [];
  const hopMs = frames[1].t - frames[0].t;
  const minNoteMs = opts.minNoteMs ?? 80;
  const rmsSorted = frames.map((f) => f.rms).sort((a, b) => a - b);
  const loud = rmsSorted[Math.floor(rmsSorted.length * 0.95)] || 1;
  const gate = loud * (opts.gateRatio ?? 0.08);
  // median filter (5 frames) over voiced frames
  const pitch = frames.map((f, i) => {
    if (f.midi === null || f.rms < gate) return null;
    const win: number[] = [];
    for (let k = i - 2; k <= i + 2; k++) { const m = frames[k]?.midi; if (m != null && frames[k].rms >= gate) win.push(m); }
    win.sort((a, b) => a - b);
    return win[Math.floor(win.length / 2)];
  });
  const notes: PianoNote[] = [];
  let cur: { start: number; midi: number; sum: number; count: number; peak: number; floor: number } | null = null;
  const close = (endIdx: number) => {
    if (!cur) return;
    const d = (endIdx - cur.start) * hopMs;
    if (d >= minNoteMs) notes.push({ t: Math.round(frames[cur.start].t), d: Math.round(d), midi: Math.round(cur.sum / cur.count), vel: Math.min(1, cur.peak / loud) });
    cur = null;
  };
  for (let i = 0; i < frames.length; i++) {
    const p = pitch[i];
    if (p == null) { close(i); continue; }
    const r = Math.round(p);
    if (cur) {
      const avg = cur.sum / cur.count;
      const reattack = frames[i].rms > cur.floor * 2.2 && frames[i].rms > gate * 3 && i - cur.start > 3;
      if (Math.abs(p - avg) > 0.7 || reattack) close(i);
    }
    if (!cur) cur = { start: i, midi: r, sum: 0, count: 0, peak: 0, floor: frames[i].rms };
    cur.sum += p;
    cur.count++;
    cur.peak = Math.max(cur.peak, frames[i].rms);
    cur.floor = Math.min(cur.floor, frames[i].rms);
  }
  close(frames.length);
  return notes;
}

// ───────────────────────── drums (band onsets) ─────────────────────────

function envelope(samples: Float32Array, sampleRate: number, hopMs: number): Float32Array {
  const hop = Math.round((sampleRate * hopMs) / 1000);
  const env = new Float32Array(Math.floor(samples.length / hop));
  for (let i = 0; i < env.length; i++) {
    let e = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) e += samples[j] * samples[j];
    env[i] = Math.sqrt(e / hop);
  }
  return env;
}

/** Onset times (ms) where the band energy jumps well above its recent average. */
export function detectOnsets(samples: Float32Array, sampleRate: number, opts: { hopMs?: number; sensitivity?: number; minGapMs?: number } = {}): { t: number; strength: number }[] {
  const hopMs = opts.hopMs ?? 10;
  const env = envelope(samples, sampleRate, hopMs);
  const flux = new Float32Array(env.length);
  for (let i = 1; i < env.length; i++) flux[i] = Math.max(0, env[i] - env[i - 1]);
  const out: { t: number; strength: number }[] = [];
  const W = 30;
  const k = opts.sensitivity ?? 2.2;
  const minGap = (opts.minGapMs ?? 90) / hopMs;
  let last = -Infinity;
  const peak = Math.max(...Array.from(env)) || 1;
  for (let i = 1; i < flux.length - 1; i++) {
    let sum = 0, sq = 0, n = 0;
    for (let j = Math.max(0, i - W); j < i; j++) { sum += flux[j]; sq += flux[j] * flux[j]; n++; }
    const mean = n ? sum / n : 0;
    const std = n ? Math.sqrt(Math.max(0, sq / n - mean * mean)) : 0;
    if (flux[i] > mean + k * std && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1] && env[i] > peak * 0.12 && i - last >= minGap) {
      out.push({ t: i * hopMs, strength: Math.min(1, env[i] / peak) });
      last = i;
    }
  }
  return out;
}

// ───────────────────────── transcription ─────────────────────────

export type TranscribeMode = 'melody' | 'melody+bass' | 'full';
export interface TranscribeOptions {
  mode?: TranscribeMode;
  focus?: 'voice' | 'instrument';
  drums?: boolean;
  start?: number;
  duration?: number;
  minNoteMs?: number;
  /** Optional files from source separation (demucs): vocals for the melody, accompaniment for bass/drums. */
  melodyFile?: string;
  accompanimentFile?: string;
}

export async function transcribeAudio(file: string, opts: TranscribeOptions = {}): Promise<Track[]> {
  const mode = opts.mode ?? 'melody+bass';
  const clip = { start: opts.start, duration: opts.duration };
  const tracks: Track[] = [];
  const SR = 11025;
  const voice = (opts.focus ?? 'voice') === 'voice';
  const melodySrc = opts.melodyFile ?? file;
  const accSrc = opts.accompanimentFile ?? file;

  const melodyPcm = await decodeAudio(melodySrc, SR, { ...clip, filter: voice ? 'highpass=f=120,highpass=f=120,lowpass=f=1400' : 'highpass=f=170,highpass=f=170,lowpass=f=2500' });
  const melodyFrames = trackPitch(melodyPcm, SR, { fmin: voice ? 80 : 110, fmax: voice ? 1100 : 2000 });
  tracks.push({ name: 'melody', role: 'melody', notes: framesToNotes(melodyFrames, { minNoteMs: opts.minNoteMs }) });

  if (mode !== 'melody') {
    const bassPcm = await decodeAudio(accSrc, SR, { ...clip, filter: 'lowpass=f=220,lowpass=f=220,lowpass=f=220,highpass=f=35' });
    const bassFrames = trackPitch(bassPcm, SR, { fmin: 35, fmax: 260, windowMs: 80, hopMs: 15 });
    tracks.push({ name: 'bass', role: 'bass', notes: framesToNotes(bassFrames, { minNoteMs: Math.max(120, opts.minNoteMs ?? 0), gateRatio: 0.15 }) });
  }

  if (opts.drums || mode === 'full') {
    const bands: [string, number, string][] = [['lowpass=f=140', 36, 'kick'], ['highpass=f=200,lowpass=f=2500', 38, 'snare'], ['highpass=f=6000', 42, 'hat']];
    const notes: PianoNote[] = [];
    for (const [filter, midi] of bands) {
      const pcm = await decodeAudio(accSrc, 8000 * (midi === 42 ? 2 : 1), { ...clip, filter });
      for (const o of detectOnsets(pcm, 8000 * (midi === 42 ? 2 : 1), { sensitivity: midi === 42 ? 2.8 : 2.2 })) notes.push({ t: o.t, d: 50, midi, vel: o.strength });
    }
    notes.sort((a, b) => a.t - b.t);
    tracks.push({ name: 'drums', role: 'drums', notes });
  }
  return tracks;
}

/** Splits vocals from the accompaniment with demucs (pip install demucs), if installed. */
export async function separateVocals(file: string): Promise<{ vocals: string; accompaniment: string }> {
  if (!hasCommand('demucs')) throw new Error('separate=true needs demucs: pip install demucs (it runs locally, the first run downloads its model).');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-demucs-'));
  await run('demucs', ['--two-stems=vocals', '-o', out, file]);
  const base = path.parse(file).name;
  const dir = fs.readdirSync(out).map((m) => path.join(out, m, base)).find((d) => fs.existsSync(d));
  if (!dir) throw new Error('demucs finished but produced no output');
  return { vocals: path.join(dir, 'vocals.wav'), accompaniment: path.join(dir, 'no_vocals.wav') };
}

/** Polyphonic transcription (chords, piano, full arrangements) with Spotify's basic-pitch, if installed. */
export async function transcribePolyphonic(file: string): Promise<Track[]> {
  if (!hasCommand('basic-pitch')) throw new Error('mode=poly needs basic-pitch: pip install basic-pitch (Python 3.10–3.11 recommended). Or import a .mid file instead.');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-bp-'));
  await run('basic-pitch', [out, file]);
  const mid = fs.readdirSync(out).find((f) => f.endsWith('.mid'));
  if (!mid) throw new Error('basic-pitch produced no MIDI file');
  return parseMidi(fs.readFileSync(path.join(out, mid))).tracks.map((t) => ({ ...t, role: 'chords' as TrackRole }));
}

// ───────────────────────── MIDI ─────────────────────────

export function parseMidi(buf: Buffer): { tracks: Track[]; bpm?: number } {
  let p = 0;
  const str = (n: number) => { const s = buf.toString('latin1', p, p + n); p += n; return s; };
  const u32 = () => { const v = buf.readUInt32BE(p); p += 4; return v; };
  const u16 = () => { const v = buf.readUInt16BE(p); p += 2; return v; };
  const vlq = () => { let v = 0; for (;;) { const b = buf[p++]; v = (v << 7) | (b & 0x7f); if (!(b & 0x80)) return v; } };
  if (str(4) !== 'MThd') throw new Error('Not a MIDI file');
  const hlen = u32();
  u16(); // format
  const ntracks = u16();
  const division = u16();
  p = 8 + hlen;
  if (division & 0x8000) throw new Error('SMPTE-timed MIDI files are not supported');

  type Ev = { tick: number; kind: 'on' | 'off' | 'tempo'; ch?: number; note?: number; vel?: number; tempo?: number; track: number };
  const events: Ev[] = [];
  const names: string[] = [];
  for (let t = 0; t < ntracks && p < buf.length; t++) {
    if (str(4) !== 'MTrk') break;
    const len = u32();
    const end = p + len;
    let tick = 0;
    let status = 0;
    while (p < end) {
      tick += vlq();
      let b = buf[p];
      if (b & 0x80) { status = b; p++; } else b = status;
      const type = status & 0xf0;
      const ch = status & 0x0f;
      if (status === 0xff) {
        const meta = buf[p++];
        const l = vlq();
        if (meta === 0x51 && l === 3) events.push({ tick, kind: 'tempo', tempo: (buf[p] << 16) | (buf[p + 1] << 8) | buf[p + 2], track: t });
        if (meta === 0x03) names[t] = buf.toString('latin1', p, p + l);
        p += l;
      } else if (status === 0xf0 || status === 0xf7) {
        p += vlq();
      } else if (type === 0x90 || type === 0x80) {
        const note = buf[p++], vel = buf[p++];
        events.push({ tick, kind: type === 0x90 && vel > 0 ? 'on' : 'off', ch, note, vel, track: t });
      } else if (type === 0xa0 || type === 0xb0 || type === 0xe0) {
        p += 2;
      } else if (type === 0xc0 || type === 0xd0) {
        p += 1;
      } else {
        p++;
      }
    }
    p = end;
  }
  // tempo map → ms
  const tempos = events.filter((e) => e.kind === 'tempo').sort((a, b) => a.tick - b.tick);
  const toMs = (tick: number) => {
    let ms = 0, lastTick = 0, uspq = 500000;
    for (const tp of tempos) {
      if (tp.tick > tick) break;
      ms += ((tp.tick - lastTick) * uspq) / division / 1000;
      lastTick = tp.tick;
      uspq = tp.tempo!;
    }
    return ms + ((tick - lastTick) * uspq) / division / 1000;
  };
  const byKey = new Map<string, Track>();
  const open = new Map<string, { t: number; vel: number }[]>();
  for (const e of events.filter((x) => x.kind !== 'tempo').sort((a, b) => a.tick - b.tick)) {
    const drums = e.ch === 9;
    const key = drums ? 'drums' : `${e.track}:${e.ch}`;
    if (!byKey.has(key)) byKey.set(key, { name: drums ? 'drums' : names[e.track] || `track ${byKey.size + 1}`, role: drums ? 'drums' : 'midi', notes: [] });
    const nk = `${key}:${e.note}`;
    if (e.kind === 'on') {
      if (!open.has(nk)) open.set(nk, []);
      open.get(nk)!.push({ t: toMs(e.tick), vel: (e.vel ?? 100) / 127 });
    } else {
      const st = open.get(nk)?.shift();
      if (st) byKey.get(key)!.notes.push({ t: Math.round(st.t), d: Math.max(20, Math.round(toMs(e.tick) - st.t)), midi: e.note!, vel: st.vel });
    }
  }
  const tracks = [...byKey.values()].filter((t) => t.notes.length).map((t) => ({ ...t, notes: t.notes.sort((a, b) => a.t - b.t) }));
  const bpm = tempos.length ? Math.round(60_000_000 / tempos[0].tempo!) : undefined;
  return { tracks, bpm };
}

/** Standard MIDI file (format 1, 480 ppq, 120 bpm) so the notes open in any piano roll or notation app. */
export function writeMidi(tracks: Track[]): Buffer {
  const PPQ = 480;
  const msToTick = (ms: number) => Math.round((ms * PPQ) / 500);
  const vlq = (n: number) => { const bytes = [n & 0x7f]; while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80); return bytes; };
  const chunk = (id: string, data: number[]) => { const h = Buffer.alloc(8); h.write(id, 0, 'latin1'); h.writeUInt32BE(data.length, 4); return Buffer.concat([h, Buffer.from(data)]); };
  const tempoTrack = [0, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, 0, 0xff, 0x2f, 0];
  const out = [chunk('MThd', [0, 1, 0, tracks.length + 1, (PPQ >> 8) & 0xff, PPQ & 0xff]), chunk('MTrk', tempoTrack)];
  let melodic = 0;
  for (const tr of tracks) {
    const ch = tr.role === 'drums' ? 9 : (melodic++ % 15) + (melodic > 9 ? 1 : 0);
    const evs: { tick: number; bytes: number[] }[] = [];
    const nameBytes = [...Buffer.from(tr.name, 'latin1')];
    evs.push({ tick: 0, bytes: [0xff, 0x03, ...vlq(nameBytes.length), ...nameBytes] });
    for (const n of tr.notes) {
      const note = Math.max(0, Math.min(127, Math.round(n.midi)));
      const vel = Math.max(1, Math.min(127, Math.round(n.vel * 127)));
      evs.push({ tick: msToTick(n.t), bytes: [0x90 | ch, note, vel] });
      evs.push({ tick: msToTick(n.t + n.d), bytes: [0x80 | ch, note, 0] });
    }
    evs.sort((a, b) => a.tick - b.tick || (a.bytes[0] & 0xf0) - (b.bytes[0] & 0xf0));
    const data: number[] = [];
    let last = 0;
    for (const e of evs) { data.push(...vlq(e.tick - last), ...e.bytes); last = e.tick; }
    data.push(0, 0xff, 0x2f, 0);
    out.push(chunk('MTrk', data));
  }
  return Buffer.concat(out);
}

// ───────────────────────── text notes ─────────────────────────

/**
 * Hand-written notes: tokens separated by spaces.
 *   C4        a quarter note        C4/2   half note      C4/8  eighth   C4/4.  dotted quarter
 *   C4+E4+G4  a chord               R/4    a rest         |     bar line (ignored)
 */
export function parseNoteText(text: string, bpm = 100): Track {
  const beatMs = 60000 / bpm;
  const notes: PianoNote[] = [];
  let t = 0;
  for (const tok of text.split(/\s+/).filter((x) => x && x !== '|')) {
    const [body, lenRaw = '4'] = tok.split('/');
    const dotted = lenRaw.endsWith('.');
    const div = Number(lenRaw.replace('.', '')) || 4;
    const d = beatMs * (4 / div) * (dotted ? 1.5 : 1);
    if (!/^r$/i.test(body)) for (const n of body.split('+')) notes.push({ t: Math.round(t), d: Math.round(d * 0.95), midi: nameToMidi(n), vel: 0.85 });
    t += d;
  }
  return { name: 'notes', role: 'melody', notes };
}

/**
 * Timed note tables, as exported by many transcription apps:
 *   0:01.04  | Sol1 (G1)  Sol2 (G2)  La#2 (A#2)
 *   1:02.88  | Mi1 (E1)  Mi2 (E2)
 * Each line is "time | notes". Note names are read in English (C4, F#3, Bb5), from parentheses when present.
 * A note lasts until the next line (at most 1.5 s). Pitches split into bass (< C3), chords (C3–B3) and melody (C4+).
 */
export function looksLikeNoteTable(text: string): boolean {
  return text.split(/\r?\n/).filter((l) => /^\s*\d+:\d{1,2}(?:\.\d+)?\s*\|/.test(l)).length >= 3;
}

export function parseNoteTable(text: string): Track[] {
  const rows: { t: number; midis: number[] }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d+):(\d{1,2}(?:\.\d+)?)\s*\|(.*)$/.exec(line);
    if (!m) continue;
    const t = (Number(m[1]) * 60 + Number(m[2])) * 1000;
    const inParens = [...m[3].matchAll(/\(([A-Ga-g][#b]?-?\d)\)/g)].map((x) => x[1]);
    const names = inParens.length ? inParens : m[3].split(/[\s,]+/).filter((x) => /^[A-Ga-g][#b]?-?\d$/.test(x));
    const midis = [...new Set(names.map(nameToMidi))];
    if (midis.length) rows.push({ t, midis });
  }
  rows.sort((a, b) => a.t - b.t);
  const tracks: Record<'bass' | 'chords' | 'melody', Track> = {
    bass: { name: 'bass', role: 'bass', notes: [] },
    chords: { name: 'chords', role: 'chords', notes: [] },
    melody: { name: 'melody', role: 'melody', notes: [] },
  };
  rows.forEach((r, i) => {
    const next = rows[i + 1]?.t ?? r.t + 500;
    const d = Math.max(80, Math.min(1500, next - r.t));
    for (const midi of r.midis) {
      const role = midi < 48 ? 'bass' : midi < 60 ? 'chords' : 'melody';
      tracks[role].notes.push({ t: Math.round(r.t), d: Math.round(d), midi, vel: role === 'melody' ? 0.9 : 0.75 });
    }
  });
  return Object.values(tracks).filter((t) => t.notes.length);
}

/** Piano notes as readable text: one line per note. */
export function notesAsText(track: Track, limit = Infinity): string {
  return track.notes.slice(0, limit).map((n) => `${(n.t / 1000).toFixed(2).padStart(7)}s  ${midiToName(n.midi).padEnd(4)} ${(n.d / 1000).toFixed(2)}s`).join('\n');
}

// ───────────────────────── note blocks ─────────────────────────

/** MIDI number of each instrument's lowest note (note block pitch 0); every instrument spans 2 octaves. */
export const INSTRUMENT_BASE: Record<string, number> = {
  bass: 30, didgeridoo: 30, guitar: 42, harp: 54, pling: 54, bit: 54, banjo: 54, iron_xylophone: 54,
  cow_bell: 66, flute: 66, bell: 78, chime: 78, xylophone: 78,
};
export const PERCUSSION = ['basedrum', 'snare', 'hat'];

function atLeast(v: string, min: string): boolean {
  const a = v.split('.').map(Number), b = min.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d > 0; }
  return true;
}

/** Sound id for a note block instrument on a given Minecraft version (falls back to harp when missing). */
export function noteSound(instrument: string, version = '1.21'): string {
  let ins = instrument;
  const v114 = ['pling', 'bit', 'banjo', 'iron_xylophone', 'cow_bell', 'didgeridoo'];
  const v112 = ['bell', 'chime', 'flute', 'guitar', 'xylophone'];
  if (!atLeast(version, '1.14') && v114.includes(ins)) ins = ins === 'didgeridoo' ? 'bass' : 'harp';
  if (!atLeast(version, '1.12') && v112.includes(ins)) ins = ins === 'guitar' ? 'bass' : 'harp';
  if (!atLeast(version, '1.13')) return `minecraft:block.note.${ins === 'harp' ? 'harp' : ins}`;
  return `minecraft:block.note_block.${ins}`;
}

export function notePitch(n: number): number {
  return Math.round(2 ** ((n - 12) / 12) * 10000) / 10000;
}

export interface NoteEvent { t: number; instrument: string; note: number; pitch: number; vol: number; track: string }
export interface ArrangeOptions {
  /** Instrument per track name or role, e.g. { melody: "pling", bass: "bass" }. */
  instruments?: Record<string, string>;
  transpose?: number;
  /** Move notes outside the instrument range to a neighbour instrument before folding octaves. Default true. */
  autoRange?: boolean;
  /** Only these tracks (names). */
  tracks?: string[];
  /** Max sounds per 50 ms tick; the quietest are dropped. Default 10. */
  maxPerTick?: number;
}

function defaultInstrument(tr: Track): string {
  if (tr.role === 'bass') return 'bass';
  if (tr.role === 'melody') return 'pling';
  const ms = tr.notes.map((n) => n.midi).sort((a, b) => a - b);
  const median = ms[Math.floor(ms.length / 2)] ?? 60;
  if (median < 50) return 'bass';
  if (median < 58) return 'guitar';
  if (median > 80) return 'bell';
  return 'harp';
}

const LOWER = ['guitar', 'bass'];
const HIGHER = ['flute', 'bell'];

export function arrange(song: Song, opts: ArrangeOptions = {}): NoteEvent[] {
  const events: NoteEvent[] = [];
  const transpose = opts.transpose ?? 0;
  for (const tr of song.tracks) {
    if (opts.tracks && !opts.tracks.includes(tr.name)) continue;
    const chosen = opts.instruments?.[tr.name] ?? opts.instruments?.[tr.role];
    if (chosen === 'off' || chosen === 'none') continue;
    if (tr.role === 'drums') {
      for (const n of tr.notes) {
        const instrument = [35, 36].includes(n.midi) ? 'basedrum' : [37, 38, 39, 40].includes(n.midi) ? 'snare' : [41, 43, 45, 47, 48, 50].includes(n.midi) ? 'basedrum' : 'hat';
        const pitch = instrument === 'basedrum' ? 0.8 : instrument === 'hat' ? 1.4 : 1;
        events.push({ t: n.t, instrument, note: 0, pitch, vol: 0.35 + 0.65 * n.vel, track: tr.name });
      }
      continue;
    }
    const main = chosen && INSTRUMENT_BASE[chosen] !== undefined ? chosen : defaultInstrument(tr);
    for (const n of tr.notes) {
      const midi = Math.round(n.midi + transpose);
      let instrument = main;
      let rel = midi - INSTRUMENT_BASE[main];
      if ((rel < 0 || rel > 24) && opts.autoRange !== false) {
        // prefer an instrument where the note fits, closest to the middle of its range; else the nearest one
        const outside = (r: number) => (r < 0 ? -r : r > 24 ? r - 24 : 0);
        const pick = [main, ...(rel < 0 ? LOWER : HIGHER)]
          .map((i) => ({ i, r: midi - INSTRUMENT_BASE[i] }))
          .sort((a, b) => outside(a.r) - outside(b.r) || Math.abs(a.r - 12) - Math.abs(b.r - 12))[0];
        instrument = pick.i;
        rel = pick.r;
      }
      while (rel < 0) rel += 12;
      while (rel > 24) rel -= 12;
      events.push({ t: n.t, instrument, note: rel, pitch: notePitch(rel), vol: 0.45 + 0.55 * n.vel, track: tr.name });
    }
  }
  events.sort((a, b) => a.t - b.t);
  const max = opts.maxPerTick ?? 10;
  const out: NoteEvent[] = [];
  for (let i = 0; i < events.length;) {
    const tick = Math.floor(events[i].t / 50);
    let j = i;
    while (j < events.length && Math.floor(events[j].t / 50) === tick) j++;
    out.push(...events.slice(i, j).sort((a, b) => b.vol - a.vol).slice(0, max).sort((a, b) => a.t - b.t));
    i = j;
  }
  return out;
}

// ───────────────────────── lyrics ─────────────────────────

export interface LyricLine { t: number; text: string }

/** Reads .lrc ([mm:ss.xx] line) or .srt subtitle files. */
export function parseLyrics(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  const lrc = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
  for (const raw of text.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(lrc)];
    if (stamps.length) {
      const line = raw.replace(lrc, '').trim();
      for (const s of stamps) out.push({ t: Math.round((Number(s[1]) * 60 + Number(s[2])) * 1000), text: line });
    }
  }
  if (out.length) return out.sort((a, b) => a.t - b.t);
  // SRT
  const blocks = text.split(/\r?\n\r?\n/);
  for (const b of blocks) {
    const m = /(\d+):(\d+):(\d+)[,.](\d+)\s*-->/.exec(b);
    if (!m) continue;
    const lines = b.split(/\r?\n/);
    const idx = lines.findIndex((l) => l.includes('-->'));
    const t = ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4].padEnd(3, '0').slice(0, 3));
    out.push({ t, text: lines.slice(idx + 1).join(' ').trim() });
  }
  return out.sort((a, b) => a.t - b.t);
}

// ───────────────────────── playback ─────────────────────────

export interface Cue { at: number; commands: string[] }
export interface PlayOptions {
  target?: string;
  /** "x y z" to play from a stage (directional); omitted = at each listener. */
  at?: string;
  speed?: number;
  volume?: number;
  /** minVolume for stage mode: 1 = everyone hears it at full volume, 0 = fades with distance. */
  minVolume?: number;
  particles?: 'players' | 'stage' | 'none';
  bossbar?: boolean;
  title?: string;
  subtitle?: string;
  lyrics?: LyricLine[];
  cues?: Cue[];
  startCommands?: string[];
  endCommands?: string[];
  loop?: boolean;
  version?: string;
}

export interface Playback { id: string; song: string; startedAt: number; durationMs: number; stopped: boolean; done: Promise<void> }

function json(text: string): string {
  return JSON.stringify({ text: text.replace(/&([0-9a-fk-orA-FK-OR])/g, '§$1') });
}

export function noteCommand(e: NoteEvent, o: PlayOptions): string {
  const sound = PERCUSSION.includes(e.instrument) ? noteSound(e.instrument, o.version) : noteSound(e.instrument, o.version);
  const vol = Math.round(e.vol * (o.volume ?? 1) * 100) / 100;
  const target = o.target ?? '@a';
  if (o.at) return `playsound ${sound} record ${target} ${o.at} ${vol} ${e.pitch} ${o.minVolume ?? 1}`;
  return `execute as ${target} at @s run playsound ${sound} record @s ~ ~ ~ ${vol} ${e.pitch}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

export class MusicPlayer {
  private playing = new Map<string, Playback>();
  private seq = 0;

  constructor(private send: (cmd: string) => Promise<string>, private log: (level: string, msg: string) => void = () => {}) {}

  list(): Playback[] {
    return [...this.playing.values()];
  }

  stop(id?: string): number {
    let n = 0;
    for (const p of this.playing.values()) if (!id || p.id === id) { p.stopped = true; n++; }
    return n;
  }

  play(songName: string, events: NoteEvent[], o: PlayOptions = {}): Playback {
    const id = `m${++this.seq}`;
    const speed = o.speed ?? 1;
    const durationMs = Math.round((events.length ? events[events.length - 1].t + 500 : 0) / speed);
    const pb: Playback = { id, song: songName, startedAt: Date.now(), durationMs, stopped: false, done: Promise.resolve() };
    pb.done = this.run(pb, events, o, speed).catch((e) => this.log('error', `Music ${id}: ${e instanceof Error ? e.message : e}`)).finally(() => this.playing.delete(id));
    this.playing.set(id, pb);
    return pb;
  }

  private fire(cmd: string): void {
    this.send(cmd).catch((e) => this.log('warning', `Music command failed: ${e instanceof Error ? e.message : e}`));
  }

  private async run(pb: Playback, events: NoteEvent[], o: PlayOptions, speed: number): Promise<void> {
    const target = o.target ?? '@a';
    const bar = `mcp:music_${pb.id}`;
    const vars = (c: string) => c.replace(/\{song\}/g, pb.song).replace(/\{target\}/g, target);
    for (const c of o.startCommands ?? []) await this.send(vars(c));
    if (o.title || o.subtitle) {
      await this.send(`title ${target} times 10 60 20`);
      if (o.subtitle) await this.send(`title ${target} subtitle ${json(o.subtitle)}`);
      await this.send(`title ${target} title ${json(o.title ?? '')}`);
    }
    const totalSec = Math.max(1, Math.ceil(pb.durationMs / 1000));
    if (o.bossbar) {
      await this.send(`bossbar add ${bar} ${json(`♫ ${pb.song}`)}`).catch(() => '');
      await this.send(`bossbar set ${bar} max ${totalSec}`);
      await this.send(`bossbar set ${bar} color pink`);
      await this.send(`bossbar set ${bar} players ${target}`);
    }
    // timeline: notes, lyrics, cues, bossbar ticks — all on one absolute schedule
    type Item = { t: number; kind: 'notes' | 'lyric' | 'cue' | 'bar'; notes?: NoteEvent[]; text?: string; commands?: string[] };
    do {
      const items: Item[] = [];
      for (let i = 0; i < events.length;) {
        const t = events[i].t;
        let j = i;
        while (j < events.length && events[j].t - t < 15) j++;
        items.push({ t: t / speed, kind: 'notes', notes: events.slice(i, j) });
        i = j;
      }
      for (const l of o.lyrics ?? []) items.push({ t: l.t / speed, kind: 'lyric', text: l.text });
      for (const c of o.cues ?? []) items.push({ t: c.at / speed, kind: 'cue', commands: c.commands });
      if (o.bossbar) for (let s = 1; s <= totalSec; s++) items.push({ t: s * 1000, kind: 'bar', text: String(s) });
      items.sort((a, b) => a.t - b.t);
      const t0 = Date.now();
      for (const it of items) {
        if (pb.stopped) break;
        await sleep(t0 + it.t - Date.now());
        if (pb.stopped) break;
        if (it.kind === 'notes') {
          for (const e of it.notes!) this.fire(noteCommand(e, o));
          const p = o.particles ?? 'players';
          if (p !== 'none') {
            const color = (it.notes![0].note / 24).toFixed(2);
            this.fire(p === 'stage' && o.at
              ? `particle note ${o.at.split(' ').map((v, k) => (k === 1 ? Number(v) + 2 : Number(v) + (Math.random() * 4 - 2)).toFixed(1)).join(' ')} ${color} 0 0 1 0 force`
              : `execute at ${target} run particle note ~ ~2.3 ~ ${color} 0 0 1 0 force`);
          }
        } else if (it.kind === 'lyric') {
          this.fire(`title ${target} actionbar ${json(`&f♪ ${it.text}`)}`);
        } else if (it.kind === 'cue') {
          for (const c of it.commands!) this.fire(vars(c));
        } else if (it.kind === 'bar') {
          this.fire(`bossbar set ${bar} value ${Math.min(totalSec, Number(it.text))}`);
        }
      }
    } while (o.loop && !pb.stopped);
    if (o.bossbar) await this.send(`bossbar remove ${bar}`).catch(() => '');
    if (pb.stopped) await this.send(`stopsound ${target} record`).catch(() => '');
    for (const c of o.endCommands ?? []) await this.send(vars(c));
  }
}

// ───────────────────────── datapack ─────────────────────────

export function slug(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'song';
}

export interface PackVersion { data: number; minor?: number }

/** Writes a datapack that plays the arrangement with `/function mcp_music:<song>/play` (no MCP needed). */
export function buildDatapack(dir: string, songName: string, events: NoteEvent[], o: PlayOptions & { pack: PackVersion; functionFolder: 'function' | 'functions' }): { name: string; files: number } {
  const s = slug(songName);
  const fdir = path.join(dir, 'data', 'mcp_music', o.functionFolder, s);
  fs.rmSync(fdir, { recursive: true, force: true });
  fs.mkdirSync(fdir, { recursive: true });
  const meta = o.pack.data >= 82
    ? { pack: { description: 'MCP music (note blocks)', min_format: [o.pack.data, o.pack.minor ?? 0], max_format: [o.pack.data, o.pack.minor ?? 0] } }
    : { pack: { pack_format: o.pack.data, description: 'MCP music (note blocks)' } };
  fs.writeFileSync(path.join(dir, 'pack.mcmeta'), JSON.stringify(meta, null, 2));
  const byTick = new Map<number, NoteEvent[]>();
  for (const e of events) {
    const tick = Math.max(1, Math.round(e.t / 50 / (o.speed ?? 1)) + 1);
    if (!byTick.has(tick)) byTick.set(tick, []);
    byTick.get(tick)!.push(e);
  }
  const ticks = [...byTick.keys()].sort((a, b) => a - b);
  for (const tick of ticks) {
    const lines = byTick.get(tick)!.map((e) => noteCommand(e, { ...o, target: o.target ?? '@a' }));
    if ((o.particles ?? 'players') !== 'none') lines.push(`execute at ${o.target ?? '@a'} run particle note ~ ~2.3 ~ ${(byTick.get(tick)![0].note / 24).toFixed(2)} 0 0 1 0 force`);
    fs.writeFileSync(path.join(fdir, `t${tick}.mcfunction`), lines.join('\n') + '\n');
  }
  fs.writeFileSync(path.join(fdir, 'play.mcfunction'), ticks.map((t) => `schedule function mcp_music:${s}/t${t} ${t}t append`).join('\n') + '\n');
  fs.writeFileSync(path.join(fdir, 'stop.mcfunction'), ticks.map((t) => `schedule clear mcp_music:${s}/t${t}`).join('\n') + `\nstopsound ${o.target ?? '@a'} record\n`);
  return { name: s, files: ticks.length + 2 };
}
