// "La Torre Heroica": an original heroic theme (G minor → E minor → E major), 120 bpm, 110 s.
// Writes <server>/music/songs/torre-heroica.{json,mid,notes.txt}. Sections line up with the scene cues:
//   0 intro · 8 call · 16 theme · 32 theme high · 48 bridge · 62 boss · 78 climax · 94 finale · 108 last chord
// Usage: node examples/torre-heroica/compose.mjs   (SERVER=<server dir> to override)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const { writeMidi, notesAsText, songDuration, nameToMidi } = await import(new URL(`file:///${path.join(root, 'dist/admin/music.js').replace(/\\/g, '/')}`));
const SERVER = process.env.SERVER ?? path.join(root, 'server');

const BEAT = 500; // ms per quarter note
const BAR = 4 * BEAT;
const N = (n) => nameToMidi(n);
const tracks = {
  melody: { name: 'melody', role: 'melody', notes: [] },
  chords: { name: 'chords', role: 'chords', notes: [] },
  bass: { name: 'bass', role: 'bass', notes: [] },
  drums: { name: 'drums', role: 'drums', notes: [] },
};
const add = (tr, t, d, midi, vel = 0.85) => tracks[tr].notes.push({ t: Math.round(t), d: Math.round(d), midi, vel });

// chord symbols → pitches (root in bass octave 2, triad around octave 3/4)
const CH = {
  Gm: ['G', 'Bb', 'D'], Eb: ['Eb', 'G', 'Bb'], F: ['F', 'A', 'C'], Bb: ['Bb', 'D', 'F'], D: ['D', 'F#', 'A'],
  C: ['C', 'E', 'G'], Ab: ['Ab', 'C', 'Eb'], Em: ['E', 'G', 'B'], G: ['G', 'B', 'D'], B: ['B', 'D#', 'F#'],
  Am: ['A', 'C', 'E'], E: ['E', 'G#', 'B'], Cm: ['C', 'Eb', 'G'],
};
const tri = (sym, oct) => CH[sym].map((n, i) => N(n + (i && N(n + oct) < N(CH[sym][0] + oct) ? oct + 1 : oct)));

/** One bar of harmony: bass 8ths, arpeggio 8ths, drums by intensity (0 none, 1 kick, 2 full, 3 double kick). */
function bar(t, sym, { arp = true, bass = 'eighths', drums = 2, vel = 0.8 } = {}) {
  const root = N(CH[sym][0] + 2);
  const chord = tri(sym, 3);
  if (bass === 'eighths') for (let i = 0; i < 8; i++) add('bass', t + i * BEAT / 2, BEAT / 2 - 20, i % 4 === 2 ? root + 12 : root, vel);
  else if (bass === 'pedal') for (let i = 0; i < 8; i++) add('bass', t + i * BEAT / 2, BEAT / 2 - 20, root, vel * (i % 2 ? 0.7 : 1));
  else if (bass === 'long') add('bass', t, BAR - 40, root, vel);
  if (arp) {
    const seq = [chord[0], chord[1], chord[2], chord[1] + 12 > chord[2] ? chord[1] + 12 : chord[2], chord[2], chord[1], chord[0], chord[1]];
    seq.forEach((m, i) => add('chords', t + i * BEAT / 2, BEAT / 2 - 30, m, vel * 0.7));
  } else {
    for (const m of chord) add('chords', t, BAR - 60, m, vel * 0.7);
  }
  for (let b = 0; b < 4; b++) {
    const bt = t + b * BEAT;
    if (drums >= 1 && (b === 0 || b === 2)) add('drums', bt, 100, 36, 0.9);
    if (drums >= 3) add('drums', bt + BEAT / 2, 100, 36, 0.7);
    if (drums >= 2 && (b === 1 || b === 3)) add('drums', bt, 100, 38, 0.85);
    if (drums >= 2) { add('drums', bt, 60, 42, 0.5); add('drums', bt + BEAT / 2, 60, 42, 0.4); }
  }
}

/** A melody line: tokens "NOTE:beats" or "R:beats". */
function line(t, text, shift = 0, vel = 0.9) {
  for (const tok of text.trim().split(/\s+/)) {
    const [n, len] = tok.split(':');
    const d = Number(len) * BEAT;
    if (n !== 'R') for (const p of n.split('+')) add('melody', t, d - 25, N(p) + shift, vel);
    t += d;
  }
  return t;
}

// The theme (8 bars, G minor). Original.
const THEME = [
  'G4:1 Bb4:0.5 C5:0.5 D5:2', 'Eb5:1 D5:0.5 C5:0.5 Bb4:1 G4:1', 'F4:1.5 G4:0.5 A4:1 Bb4:1', 'C5:3 R:1',
  'D5:1 F5:1 Eb5:1 D5:1', 'C5:0.5 Bb4:0.5 A4:1 Bb4:1 G4:1', 'A4:1 Bb4:1 C5:1 A4:1', 'G4:4',
].join(' ');
const THEME_CHORDS = ['Gm', 'Eb', 'F', 'F', 'Bb', 'Eb', 'D', 'Gm'];

// 0–8 s: intro. Pedal on G, rising horn call every bar.
['Gm', 'Gm', 'Eb', 'F'].forEach((c, i) => bar(i * BAR, c, { bass: 'pedal', arp: false, drums: 1, vel: 0.7 }));
line(0, 'R:2 G3:0.5 Bb3:0.5 D4:1', 0, 0.7);
line(BAR, 'R:2 G3:0.5 C4:0.5 Eb4:1', 0, 0.75);
line(2 * BAR, 'R:2 Bb3:0.5 Eb4:0.5 G4:1', 0, 0.8);
line(3 * BAR, 'C4:0.5 F4:0.5 A4:1 C5:2', 0, 0.85);

// 8–16 s: the call. Chords move, short fanfares.
['Gm', 'Eb', 'Bb', 'F'].forEach((c, i) => bar(8000 + i * BAR, c, { drums: 2 }));
line(8000, 'D5:1.5 D5:0.5 G5:2 Eb5:1.5 Eb5:0.5 Bb4:2 F5:1.5 F5:0.5 D5:2 C5:1 A4:1 F4:2');

// 16–32 s: theme. 32–48 s: theme an octave up over double kick, with a run into it.
THEME_CHORDS.forEach((c, i) => bar(16000 + i * BAR, c, { drums: 2 }));
line(16000, THEME);
line(31000, 'G4:0.25 A4:0.25 Bb4:0.25 C5:0.25');
THEME_CHORDS.forEach((c, i) => bar(32000 + i * BAR, c, { drums: 3, vel: 0.9 }));
line(32000, THEME, 12, 1);
line(32000, 'D5:4 Eb5:4 C5:4 F5:4 F5:4 G5:4 F#5:4 G5:4', -12, 0.55);

// 48–62 s: bridge. Bright C major, then Ab–Bb–C (hope), 7 bars.
['C', 'Am', 'F', 'G', 'Ab', 'Bb', 'C'].forEach((c, i) => bar(48000 + i * BAR, c, { bass: 'long', drums: i < 4 ? 0 : 1, vel: 0.7 }));
line(48000, 'E5:2 G5:2 F5:1 E5:1 D5:2 C5:2 A4:2 F4:2 A4:1 C5:1 D5:4 R:2 Eb5:2 C5:2 F5:2 D5:2 G5:4 E5:2');

// 62–78 s: the boss. E minor, driving.
['Em', 'Em', 'C', 'D', 'Em', 'Em', 'C', 'B'].forEach((c, i) => bar(62000 + i * BAR, c, { drums: 3, vel: 0.9 }));
line(62000, 'E4:0.5 E4:0.5 G4:0.5 E4:0.5 B4:1 A4:1 G4:0.5 F#4:0.5 E4:1 R:2 ' +
  'E4:0.5 E4:0.5 G4:0.5 B4:0.5 E5:1 D5:1 C5:1.5 B4:0.5 A4:2 D5:1 C5:1 B4:1 A4:1 ' +
  'E5:0.5 E5:0.5 D5:0.5 B4:0.5 G4:1 B4:1 E5:2 F#5:1 G5:1 E5:1 C5:1 G4:1 E4:1 D#4:1 F#4:1 B4:2', 0, 0.95);

// 78–94 s: climax. The theme again, in E minor.
const EM = ['Em', 'C', 'D', 'D', 'G', 'C', 'B', 'Em'];
EM.forEach((c, i) => bar(78000 + i * BAR, c, { drums: 3, vel: 1 }));
line(78000, THEME, -3 + 12, 1);
line(78000, THEME, -3, 0.6);

// 94–108 s: finale. Em – C – D – E major and a held last chord.
['Em', 'C', 'D', 'B', 'Em', 'C', 'D'].forEach((c, i) => bar(94000 + i * BAR, c, { drums: i === 6 ? 1 : 3, vel: 1 }));
line(94000, 'B5:2 G5:1 E5:1 C6:2 G5:2 D6:2 A5:1 F#5:1 D#6:3 B5:1 E6:2 B5:1 G5:1 C6:2 E6:2 D6:2 F#6:2');
for (const m of ['E2', 'E3', 'B3', 'E4', 'G#4', 'B4', 'E5', 'G#5', 'B5', 'E6']) add(N(m) < 48 ? 'bass' : N(m) < 72 ? 'chords' : 'melody', 108000, 1800, N(m), 1);
add('drums', 108000, 200, 36, 1); add('drums', 108000, 200, 38, 1);

const list = Object.values(tracks).map((t) => ({ ...t, notes: t.notes.sort((a, b) => a.t - b.t) }));
const song = { name: 'La Torre Heroica', source: 'original (examples/torre-heroica/compose.mjs)', createdAt: new Date().toISOString(), durationMs: songDuration(list), bpm: 120, tracks: list };
const dir = path.join(SERVER, 'music', 'songs');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'torre-heroica.json'), JSON.stringify(song));
fs.writeFileSync(path.join(dir, 'torre-heroica.mid'), writeMidi(list));
fs.writeFileSync(path.join(dir, 'torre-heroica.notes.txt'), list.map((t) => `# ${t.name} (${t.role})\n${notesAsText(t)}`).join('\n\n') + '\n');
console.log(`La Torre Heroica: ${(song.durationMs / 1000).toFixed(1)} s, ${list.map((t) => `${t.name} ${t.notes.length}`).join(', ')}`);
