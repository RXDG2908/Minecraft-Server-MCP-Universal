import test from 'ava';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  midiToName, nameToMidi, yin, hzToMidi, trackPitch, framesToNotes, parseNoteText, parseMidi, writeMidi,
  arrange, noteSound, notePitch, parseLyrics, noteCommand, buildDatapack, slug, Song, Track,
} from '../src/admin/music.js';

const sine = (hz: number, sr: number, seconds: number) => {
  const out = new Float32Array(Math.round(sr * seconds));
  for (let i = 0; i < out.length; i++) out[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / sr);
  return out;
};

test('note names round-trip', (t) => {
  t.is(midiToName(60), 'C4');
  t.is(midiToName(54), 'F#3');
  t.is(nameToMidi('C4'), 60);
  t.is(nameToMidi('Bb3'), 58);
  t.is(nameToMidi('f#5'), 78);
  t.throws(() => nameToMidi('H2'));
});

test('YIN finds the pitch of pure tones within a few cents', (t) => {
  for (const hz of [65.41, 110, 261.63, 440, 880]) {
    const est = yin(sine(hz, 11025, 0.08), 11025, 50, 1100);
    t.true(Math.abs(hzToMidi(est) - hzToMidi(hz)) < 0.1, `${hz} → ${est}`);
  }
});

test('pitch frames become notes with the right timing', (t) => {
  const sr = 11025;
  const parts = [261.63, 329.63, 392].map((hz) => sine(hz, sr, 0.3));
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0) + sr * 0.1);
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  const notes = framesToNotes(trackPitch(all, sr, { fmin: 80, fmax: 1100 }));
  t.deepEqual(notes.map((n) => midiToName(n.midi)), ['C4', 'E4', 'G4']);
  t.true(Math.abs(notes[1].t - 300) < 40);
});

test('written notes: lengths, rests and chords', (t) => {
  const tr = parseNoteText('C4 E4/8 R/8 C4+E4+G4/2', 120);
  t.deepEqual(tr.notes.map((n) => [midiToName(n.midi), n.t]), [['C4', 0], ['E4', 500], ['C4', 1000], ['E4', 1000], ['G4', 1000]]);
});

test('MIDI write then parse keeps notes, tracks and drums', (t) => {
  const tracks: Track[] = [
    { name: 'melody', role: 'melody', notes: [{ t: 0, d: 250, midi: 72, vel: 0.8 }, { t: 500, d: 250, midi: 74, vel: 0.6 }] },
    { name: 'drums', role: 'drums', notes: [{ t: 0, d: 50, midi: 36, vel: 1 }] },
  ];
  const back = parseMidi(writeMidi(tracks));
  const mel = back.tracks.find((x) => x.name === 'melody')!;
  t.deepEqual(mel.notes.map((n) => [n.midi, n.t]), [[72, 0], [74, 500]]);
  t.is(back.tracks.find((x) => x.role === 'drums')!.notes[0].midi, 36);
  t.is(back.bpm, 120);
});

test('arrange picks instruments by range, folds octaves and maps drums', (t) => {
  const song: Song = { name: 's', source: 'x', createdAt: '', durationMs: 1000, tracks: [
    { name: 'melody', role: 'melody', notes: [{ t: 0, d: 100, midi: 66, vel: 1 }, { t: 100, d: 100, midi: 90, vel: 1 }, { t: 200, d: 100, midi: 20, vel: 1 }] },
    { name: 'drums', role: 'drums', notes: [{ t: 0, d: 50, midi: 36, vel: 1 }, { t: 50, d: 50, midi: 42, vel: 1 }] },
  ] };
  const ev = arrange(song, { instruments: { melody: 'harp' } });
  const mel = ev.filter((e) => e.track === 'melody');
  t.deepEqual(mel.map((e) => [e.instrument, e.note]), [['harp', 12], ['bell', 12], ['bass', 2]]);
  t.is(mel[0].pitch, 1);
  t.deepEqual(ev.filter((e) => e.track === 'drums').map((e) => e.instrument), ['basedrum', 'hat']);
  t.true(arrange(song, { instruments: { melody: 'harp' }, autoRange: false }).filter((e) => e.track === 'melody').every((e) => e.instrument === 'harp' && e.note >= 0 && e.note <= 24));
  t.is(arrange(song, { instruments: { drums: 'off', melody: 'off' } }).length, 0);
});

test('note pitch and sound ids follow the version', (t) => {
  t.is(notePitch(0), 0.5);
  t.is(notePitch(24), 2);
  t.is(noteSound('pling', '1.21.11'), 'minecraft:block.note_block.pling');
  t.is(noteSound('pling', '1.12.2'), 'minecraft:block.note.harp');
  t.is(noteSound('flute', '1.11'), 'minecraft:block.note.harp');
});

test('lyrics from .lrc and .srt', (t) => {
  t.deepEqual(parseLyrics('[00:01.50]Hola\n[00:03.00][00:10.00]Coro'), [{ t: 1500, text: 'Hola' }, { t: 3000, text: 'Coro' }, { t: 10000, text: 'Coro' }]);
  t.deepEqual(parseLyrics('1\n00:00:02,250 --> 00:00:04,000\nPrimera línea\n\n2\n00:00:05,000 --> 00:00:06,000\nSegunda'), [{ t: 2250, text: 'Primera línea' }, { t: 5000, text: 'Segunda' }]);
});

test('note commands for listeners and for a stage', (t) => {
  const e = { t: 0, instrument: 'harp', note: 12, pitch: 1, vol: 1, track: 'm' };
  t.is(noteCommand(e, { version: '1.21.11' }), 'execute as @a at @s run playsound minecraft:block.note_block.harp record @s ~ ~ ~ 1 1');
  t.is(noteCommand(e, { version: '1.21.11', at: '0 -60 0', target: 'Steve', volume: 2, minVolume: 0 }), 'playsound minecraft:block.note_block.harp record Steve 0 -60 0 2 1 0');
});

test('datapack has pack.mcmeta, tick functions and play/stop', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-dp-'));
  const events = [{ t: 0, instrument: 'harp', note: 12, pitch: 1, vol: 1, track: 'm' }, { t: 500, instrument: 'bass', note: 0, pitch: 0.5, vol: 1, track: 'b' }];
  const res = buildDatapack(dir, 'Mi Canción', events, { version: '1.21.11', pack: { data: 94, minor: 1 }, functionFolder: 'function' });
  t.is(res.name, 'mi_cancion');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'pack.mcmeta'), 'utf8'));
  t.deepEqual(meta.pack.min_format, [94, 1]);
  const fdir = path.join(dir, 'data', 'mcp_music', 'function', 'mi_cancion');
  t.true(fs.readFileSync(path.join(fdir, 'play.mcfunction'), 'utf8').includes('schedule function mcp_music:mi_cancion/t11 11t append'));
  t.true(fs.readFileSync(path.join(fdir, 't1.mcfunction'), 'utf8').includes('block.note_block.harp'));
  t.true(fs.readFileSync(path.join(fdir, 'stop.mcfunction'), 'utf8').includes('schedule clear mcp_music:mi_cancion/t1'));
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-dp-'));
  buildDatapack(old, 'x', events, { version: '1.20.4', pack: { data: 26 }, functionFolder: 'functions' });
  t.is(JSON.parse(fs.readFileSync(path.join(old, 'pack.mcmeta'), 'utf8')).pack.pack_format, 26);
  t.is(slug('¡Hola Mundo!'), 'hola_mundo');
});
