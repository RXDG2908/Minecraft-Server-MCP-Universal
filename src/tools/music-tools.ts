import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ToolFactory } from '../tool-factory.js';
import { ServerContext } from '../admin/context.js';
import { readZip } from '../admin/plugin-dev.js';
import {
  Song, Track, ArrangeOptions, PlayOptions, MusicPlayer, Cue,
  transcribeAudio, transcribePolyphonic, separateVocals, parseMidi, writeMidi, parseNoteText, parseNoteTable, looksLikeNoteTable, notesAsText,
  arrange, parseLyrics, buildDatapack, midiToName, songDuration, slug, INSTRUMENT_BASE, PERCUSSION, PackVersion,
} from '../admin/music.js';

const INSTRUMENTS = [...Object.keys(INSTRUMENT_BASE), ...PERCUSSION, 'off'];

/** Scene: a song plus how to present it. Saved as <server>/music/scenes/<name>.json. */
interface Scene extends ArrangeOptions, Omit<PlayOptions, 'lyrics' | 'version'> {
  song: string;
  lyricsFile?: string;
}

export function registerMusicTools(factory: ToolFactory, ctx: ServerContext): void {
  const ok = (t: string) => factory.createResponse(t);
  const player = new MusicPlayer((c) => ctx.server.command(c), (level, msg) => process.stderr.write(`[music:${level}] ${msg}\n`));

  const musicDir = (...p: string[]) => {
    const dir = path.join(ctx.server.serverDir, 'music', ...p);
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    return dir;
  };
  const ensure = (d: string) => { fs.mkdirSync(d, { recursive: true }); return d; };
  const resolveInput = (file: string) => {
    const candidates = [file, path.join(ctx.server.serverDir, 'music', 'input', file), path.join(ctx.server.serverDir, file)];
    const found = candidates.find((f) => path.isAbsolute(f) ? fs.existsSync(f) : false) ?? candidates.slice(1).find((f) => fs.existsSync(f));
    if (!found) throw new Error(`File not found: ${file}. Put tracks in ${path.join(ctx.server.serverDir, 'music', 'input')} or pass an absolute path.`);
    return found;
  };
  const loadSong = (name: string): Song => {
    const f = path.join(musicDir('songs'), `${slug(name)}.json`);
    if (!fs.existsSync(f)) throw new Error(`No song "${name}". Use music-import first, or music-list.`);
    return JSON.parse(fs.readFileSync(f, 'utf8')) as Song;
  };
  const loadScene = (name: string): Scene => {
    const f = path.join(musicDir('scenes'), `${slug(name)}.json`);
    if (!fs.existsSync(f)) throw new Error(`No scene "${name}". Create it with music-scene-set.`);
    return JSON.parse(fs.readFileSync(f, 'utf8')) as Scene;
  };
  const summary = (song: Song) => song.tracks.map((t) => {
    const ms = t.notes.map((n) => n.midi);
    const range = t.role === 'drums' ? 'drums' : ms.length ? `${midiToName(Math.min(...ms))}–${midiToName(Math.max(...ms))}` : '-';
    return `  ${t.name} (${t.role}): ${t.notes.length} notes, ${range}`;
  }).join('\n');

  const arrangeSchema = {
    instruments: z.record(z.string(), z.enum(INSTRUMENTS as [string, ...string[]])).optional()
      .describe('Instrument per track name or role, e.g. {"melody":"flute","bass":"bass","drums":"off"}. Melodic: harp, pling, bit, banjo, iron_xylophone, bell, chime, xylophone, flute, cow_bell, guitar, bass, didgeridoo. "off" mutes a track.'),
    transpose: z.number().int().min(-36).max(36).optional().describe('Semitones up/down'),
    tracks: z.array(z.string()).optional().describe('Only these tracks'),
    autoRange: z.boolean().optional().describe('Send notes out of range to a lower/higher instrument before folding octaves (default true)'),
  };
  const playSchema = {
    target: z.string().optional().describe('Who hears it (selector or name). Default @a'),
    at: z.string().optional().describe('"x y z" stage position (directional sound). Omit to play at each listener'),
    speed: z.number().min(0.25).max(4).optional(),
    volume: z.number().min(0.05).max(4).optional(),
    minVolume: z.number().min(0).max(1).optional().describe('Stage mode: 1 = everyone hears it at full volume (default), 0 = fades with distance'),
    particles: z.enum(['players', 'stage', 'none']).optional().describe('Note particles over players (default) or over the stage'),
    bossbar: z.boolean().optional().describe('Progress bar with the song name'),
    title: z.string().optional(),
    subtitle: z.string().optional(),
    lyricsFile: z.string().optional().describe('.lrc or .srt file (in music/input or absolute): lines appear in the actionbar on time'),
    cues: z.array(z.object({ at: z.number().describe('ms from start'), commands: z.array(z.string()) })).optional()
      .describe('Commands at exact moments (lightning, fireworks, time set, titles). {song} and {target} placeholders'),
    startCommands: z.array(z.string()).optional(),
    endCommands: z.array(z.string()).optional(),
    loop: z.boolean().optional(),
  };

  // ───────── import ─────────
  factory.registerAdminTool(
    'music-import',
    'Turn a track into piano notes and note blocks. Input: any audio or video ffmpeg reads (mp3, mp4, wav, ogg, m4a, webm: covers, the user singing, a music video), a MIDI file (.mid, exact notes), or hand-written notes ("C4 E4 G4/2 R C4+E4+G4"). Audio: YIN pitch tracking for the melody (best on voice or one instrument), plus bass line and drums. separate=true isolates the voice first with demucs; mode=poly transcribes chords with basic-pitch (both optional, if installed). Saves <server>/music/songs/<name>.json, a .mid (opens in any piano roll) and a .notes.txt piano note list. Then use music-play.',
    {
      file: z.string().optional().describe('Path (absolute, or a file name inside <server>/music/input): audio/video, .mid, or a .txt note table ("0:01.04 | G1 G2 A#2" per line)'),
      notes: z.string().optional().describe('Instead of a file: notes like "C4 D4 E4/8 E4/8 F4/2 R/4 C4+E4+G4". Length after / (4 = quarter, 8 = eighth, 2 = half, 4. = dotted)'),
      bpm: z.number().min(30).max(300).optional().describe('Tempo for written notes (default 100)'),
      name: z.string().optional().describe('Song name (default: file name)'),
      mode: z.enum(['melody', 'melody+bass', 'full', 'poly']).optional().describe('Audio: melody only; melody+bass (default); full = melody+bass+drums; poly = chords via basic-pitch'),
      focus: z.enum(['voice', 'instrument']).optional().describe('voice (default: singing, covers) or instrument (whistle, flute, guitar solo, piano melody)'),
      drums: z.boolean().optional().describe('Add drums from the beat (kick, snare, hi-hat)'),
      separate: z.boolean().optional().describe('Isolate vocals from the music first with demucs (pip install demucs). Best for full songs and music videos'),
      start: z.number().min(0).optional().describe('Start at this second of the file'),
      duration: z.number().min(1).optional().describe('Seconds to take (default whole file)'),
      minNoteMs: z.number().min(30).max(1000).optional().describe('Shortest note kept (default 80 ms). Raise it to clean up fast, wobbly singing'),
    },
    async ({ file, notes, bpm, name, mode, focus, drums, separate, start, duration, minNoteMs }) => {
      if (!file && !notes) throw new Error('Give a file or notes.');
      let tracks: Track[];
      let songBpm = bpm;
      let source = 'notes';
      if (notes) {
        tracks = [parseNoteText(notes, bpm ?? 100)];
      } else {
        const input = resolveInput(file!);
        source = path.basename(input);
        const ext = path.extname(input).toLowerCase();
        if (ext === '.txt' || ext === '.csv') {
          const text = fs.readFileSync(input, 'utf8');
          if (!looksLikeNoteTable(text)) throw new Error('Text files must be a note table: one line per moment, "0:01.04 | G1 G2 A#2" (names in English, optionally in parentheses).');
          tracks = parseNoteTable(text);
        } else if (ext === '.mid' || ext === '.midi') {
          const m = parseMidi(fs.readFileSync(input));
          tracks = m.tracks;
          songBpm = m.bpm;
        } else if (mode === 'poly') {
          tracks = await transcribePolyphonic(input);
        } else {
          let stems: { vocals: string; accompaniment: string } | undefined;
          if (separate) stems = await separateVocals(input);
          tracks = await transcribeAudio(input, { mode: mode as 'melody' | 'melody+bass' | 'full' | undefined, focus, drums, start, duration, minNoteMs, melodyFile: stems?.vocals, accompanimentFile: stems?.accompaniment });
        }
      }
      tracks = tracks.filter((t) => t.notes.length);
      if (!tracks.length) throw new Error('No notes found. Try focus=instrument, a lower minNoteMs, separate=true, or a cleaner track (voice or one instrument).');
      const songName = name ?? (file ? path.parse(file).name : 'notes');
      const song: Song = { name: songName, source, createdAt: new Date().toISOString(), durationMs: songDuration(tracks), bpm: songBpm, tracks };
      const base = path.join(ensure(musicDir('songs')), slug(songName));
      fs.writeFileSync(`${base}.json`, JSON.stringify(song));
      fs.writeFileSync(`${base}.mid`, writeMidi(tracks));
      fs.writeFileSync(`${base}.notes.txt`, tracks.map((t) => `# ${t.name} (${t.role})\n${notesAsText(t)}`).join('\n\n') + '\n');
      const lead = tracks.find((t) => t.role !== 'drums') ?? tracks[0];
      return ok([
        `🎵 "${songName}" imported from ${source}: ${(song.durationMs / 1000).toFixed(1)} s`,
        summary(song),
        `Files: music/songs/${slug(songName)}.json, .mid (piano roll), .notes.txt (piano notes)`,
        `First notes (${lead.name}):`,
        notesAsText(lead, 12),
        `Next: music-play {song:"${songName}"} or music-scene-set.`,
      ].join('\n'));
    }
  );

  // ───────── list / notes ─────────
  factory.registerAdminTool(
    'music-list',
    'List imported songs, saved scenes, tracks waiting in <server>/music/input, and what is playing now.',
    {},
    async () => {
      const songs = fs.existsSync(musicDir('songs')) ? fs.readdirSync(musicDir('songs')).filter((f) => f.endsWith('.json')) : [];
      const scenes = fs.existsSync(musicDir('scenes')) ? fs.readdirSync(musicDir('scenes')).filter((f) => f.endsWith('.json')) : [];
      const input = fs.existsSync(musicDir('input')) ? fs.readdirSync(musicDir('input')) : [];
      const lines = ['Songs:'];
      for (const f of songs) {
        const s = JSON.parse(fs.readFileSync(path.join(musicDir('songs'), f), 'utf8')) as Song;
        lines.push(`  ${s.name} (${(s.durationMs / 1000).toFixed(0)} s, ${s.tracks.map((t) => `${t.name}:${t.notes.length}`).join(', ')}) from ${s.source}`);
      }
      if (!songs.length) lines.push('  (none: use music-import)');
      lines.push('Scenes:', ...(scenes.length ? scenes.map((f) => `  ${path.parse(f).name} → ${(JSON.parse(fs.readFileSync(path.join(musicDir('scenes'), f), 'utf8')) as Scene).song}`) : ['  (none)']));
      lines.push(`Input folder (${path.join(ctx.server.serverDir, 'music', 'input')}):`, ...(input.length ? input.map((f) => `  ${f}`) : ['  (empty: drop mp3/mp4/mid/lrc files here)']));
      const now = player.list();
      lines.push('Playing:', ...(now.length ? now.map((p) => `  ${p.id}: ${p.song} (${Math.round((Date.now() - p.startedAt) / 1000)}/${Math.round(p.durationMs / 1000)} s)`) : ['  (nothing)']));
      return ok(lines.join('\n'));
    }
  );

  factory.registerAdminTool(
    'music-notes',
    'Show the piano notes of an imported song (time, note name like C4/F#3, length), per track.',
    { song: z.string(), track: z.string().optional(), from: z.number().min(0).optional().describe('Start second'), count: z.number().min(1).max(500).optional() },
    async ({ song, track, from, count }) => {
      const s = loadSong(song);
      const out: string[] = [];
      for (const t of s.tracks.filter((x) => !track || x.name === track)) {
        const notes = t.notes.filter((n) => n.t >= (from ?? 0) * 1000);
        out.push(`# ${t.name} (${t.role}): ${t.notes.length} notes`, notesAsText({ ...t, notes }, count ?? 40));
      }
      return ok(out.join('\n') || 'No such track.');
    }
  );

  // ───────── scenes ─────────
  factory.registerAdminTool(
    'music-scene-set',
    'Save a music scene: a song plus how to stage it (instruments, transpose, speed, stage position, particles, bossbar, title, lyrics file, timed cues like lightning/fireworks, start/end commands, loop). Play it with music-play {scene} or export it with music-export-datapack.',
    { name: z.string(), song: z.string(), ...arrangeSchema, ...playSchema },
    async ({ name, ...scene }) => {
      loadSong(scene.song);
      if (scene.lyricsFile) resolveInput(scene.lyricsFile);
      fs.writeFileSync(path.join(ensure(musicDir('scenes')), `${slug(name)}.json`), JSON.stringify(scene, null, 2));
      return ok(`Scene "${name}" saved (music/scenes/${slug(name)}.json). Play it: music-play {scene:"${name}"}`);
    }
  );

  const prepare = async (args: { song?: string; scene?: string } & Partial<Scene>) => {
    const base: Partial<Scene> = args.scene ? loadScene(args.scene) : {};
    const merged = { ...base, ...Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined)) } as Scene & { scene?: string };
    const songName = merged.song ?? base.song;
    if (!songName) throw new Error('Give song or scene.');
    const song = loadSong(songName);
    const events = arrange(song, merged);
    if (!events.length) throw new Error('Nothing to play: all tracks are muted or empty.');
    const version = await ctx.server.mcVersion().catch(() => '1.21');
    const lyrics = merged.lyricsFile ? parseLyrics(fs.readFileSync(resolveInput(merged.lyricsFile), 'utf8')) : undefined;
    const opts: PlayOptions = { ...merged, version, lyrics, cues: merged.cues as Cue[] | undefined };
    return { song, events, opts };
  };

  // ───────── play / stop ─────────
  factory.registerAdminTool(
    'music-play',
    'Play an imported song (or a saved scene) live in the server with note block sounds, in sync, with note particles, optional bossbar, title, lyrics in the actionbar and timed cues. Returns at once with a playback id; use music-stop to stop. Options passed here override the scene.',
    { song: z.string().optional(), scene: z.string().optional(), ...arrangeSchema, ...playSchema },
    async (args) => {
      const { song, events, opts } = await prepare(args);
      const pb = player.play(song.name, events, opts);
      return ok(`▶ ${pb.id}: "${song.name}", ${events.length} note block sounds, ${(pb.durationMs / 1000).toFixed(1)} s${opts.loop ? ' (loop)' : ''} → ${opts.target ?? '@a'}${opts.at ? ` from ${opts.at}` : ''}. Stop: music-stop {id:"${pb.id}"}`);
    }
  );

  factory.registerAdminTool(
    'music-stop',
    'Stop music playing from music-play (one id, or all).',
    { id: z.string().optional() },
    async ({ id }) => {
      const n = player.stop(id);
      await ctx.server.command('stopsound @a record').catch(() => '');
      return ok(n ? `Stopped ${n} playback(s).` : 'Nothing was playing.');
    }
  );

  // ───────── datapack ─────────
  factory.registerAdminTool(
    'music-export-datapack',
    'Export a song or scene as a datapack in the world, so it plays with /function mcp_music:<song>/play even without the MCP or Claude (command blocks, triggers, other plugins). Stop with /function mcp_music:<song>/stop. Needs a local server, 1.13+.',
    { song: z.string().optional(), scene: z.string().optional(), ...arrangeSchema, target: playSchema.target, at: playSchema.at, speed: playSchema.speed, volume: playSchema.volume, minVolume: playSchema.minVolume, particles: playSchema.particles },
    async (args) => {
      if (ctx.server.isRemote) throw new Error('Datapack export needs the server files (local server).');
      const { song, events, opts } = await prepare(args);
      const version = opts.version ?? '1.21';
      const props = ctx.server.readProperties();
      const world = props.get('level-name') || 'world';
      const pack = packVersion(ctx.server.serverDir, version);
      const dir = path.join(ctx.server.serverDir, world, 'datapacks', 'mcp_music');
      const folder = compare(version, '1.21') >= 0 ? 'function' : 'functions';
      const res = buildDatapack(dir, song.name, events, { ...opts, pack, functionFolder: folder });
      const reload = await ctx.server.command('reload').catch((e) => `reload failed: ${e instanceof Error ? e.message : e}`);
      const list = await ctx.server.command('datapack list enabled').catch(() => '');
      const enabled = /mcp_music/.test(list);
      if (!enabled && /mcp_music/.test(await ctx.server.command('datapack list available').catch(() => ''))) await ctx.server.command('datapack enable "file/mcp_music"').catch(() => '');
      return ok([
        `Datapack written: ${world}/datapacks/mcp_music (${res.files} functions, pack format ${pack.data}${pack.minor ? '.' + pack.minor : ''}).`,
        reload ? `reload: ${reload.replace(/§./g, '').slice(0, 200)}` : 'reloaded',
        `Play: /function mcp_music:${res.name}/play   Stop: /function mcp_music:${res.name}/stop`,
      ].join('\n'));
    }
  );
}

function compare(a: string, b: string): number {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d; }
  return 0;
}

/** Data pack format of the installed server, read from its jar's version.json; falls back to a table. */
export function packVersion(serverDir: string, version: string): PackVersion {
  const jars = [path.join(serverDir, 'versions', version), serverDir];
  for (const dir of jars) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jar'))) {
      try {
        const entry = readZip(path.join(dir, f)).get('version.json');
        if (!entry) continue;
        const pv = JSON.parse(entry().toString('utf8')).pack_version;
        if (typeof pv === 'number') return { data: pv };
        if (pv?.data_major !== undefined) return { data: pv.data_major, minor: pv.data_minor };
        if (pv?.data !== undefined) return { data: pv.data };
      } catch { /* try next */ }
    }
  }
  const table: [string, number][] = [['1.21.11', 94], ['1.21.9', 88], ['1.21.6', 80], ['1.21.5', 71], ['1.21.4', 61], ['1.21.2', 57], ['1.21', 48], ['1.20.5', 41], ['1.20.3', 26], ['1.20.2', 18], ['1.20', 15], ['1.19.4', 12], ['1.19', 10], ['1.18', 8], ['1.17', 7], ['1.16.2', 6], ['1.15', 5], ['1.13', 4]];
  for (const [v, n] of table) if (compare(version, v) >= 0) return { data: n };
  return { data: 4 };
}
