// Build the SUPER SHOW venue in the flat world through the MCP build tools.
import { execFileSync } from 'node:child_process';
import { ROOT } from './ss-lib.mjs';
const calls = [];
const T = (name, args) => calls.push(name, JSON.stringify(args));
const G = -61; // floor level (grass) in the default flat world; players stand at -60

// plaza
T('build-shape', { shape: 'cylinder', at: `0 ${G} 0`, radius: 25, height: 1, block: 'white_concrete' });
T('build-shape', { shape: 'ring', at: `0 ${G} 0`, radius: 25, block: 'purple_concrete' });
T('build-shape', { shape: 'ring', at: `0 ${G} 0`, radius: 24, block: 'magenta_concrete' });
T('build-shape', { shape: 'ring', at: `0 ${G} 0`, radius: 17, block: 'light_blue_concrete' });
T('build-shape', { shape: 'ring', at: `0 ${G} 0`, radius: 9, block: 'yellow_concrete' });
T('build-shape', { shape: 'cylinder', at: `0 ${G} 0`, radius: 3, height: 1, block: 'sea_lantern' });
T('build-shape', { shape: 'ring', at: `0 ${G} 0`, radius: 4, block: 'amethyst_block' });
// lights around the plaza
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2, x = Math.round(Math.cos(a) * 22), z = Math.round(Math.sin(a) * 22);
  T('build-fill', { from: `${x} -60 ${z}`, to: `${x} -57 ${z}`, block: i % 2 ? 'quartz_pillar' : 'purpur_pillar' });
  T('build-fill', { from: `${x} -56 ${z}`, to: `${x} -56 ${z}`, block: 'sea_lantern' });
}
// player pads (south)
[['-6', 'red'], ['0', 'lime'], ['6', 'light_blue']].forEach(([x, c]) => {
  T('build-shape', { shape: 'cylinder', at: `${x} ${G} 11`, radius: 2, height: 1, block: `${c}_concrete` });
  T('build-shape', { shape: 'ring', at: `${x} ${G} 11`, radius: 2, block: `${c}_stained_glass` });
});
// podium (north)
T('build-fill', { from: '-1 -60 -15', to: '1 -58 -13', block: 'gold_block' });
T('build-fill', { from: '-5 -60 -15', to: '-3 -59 -13', block: 'iron_block' });
T('build-fill', { from: '3 -60 -15', to: '5 -60 -13', block: 'waxed_copper_block' });
T('build-fill', { from: '-7 -61 -17', to: '7 -61 -11', block: 'black_concrete' });
// giant title behind podium
T('build-text', { text: 'SUPER SHOW', at: '-30 -60 -26', block: 'magenta_concrete', axis: 'x', scale: 1 });
T('build-text', { text: 'MCP', at: '-9 -51 -26', block: 'gold_block', axis: 'x', scale: 1 });
// zombie arena (east)
T('build-shape', { shape: 'cylinder', at: `50 ${G} 0`, radius: 13, height: 1, block: 'polished_blackstone' });
T('build-shape', { shape: 'hollow-cylinder', at: '50 -60 0', radius: 13, height: 3, block: 'red_stained_glass' });
T('build-shape', { shape: 'ring', at: '50 -57 0', radius: 13, block: 'redstone_lamp[lit=true]' });
T('build-text', { text: 'ARENA', at: '35 -56 -15', block: 'red_concrete', axis: 'x', scale: 1 });
// bridge plaza -> arena
T('build-fill', { from: '25 -61 -2', to: '37 -61 2', block: 'polished_andesite' });
T('build-fill', { from: '25 -60 -2', to: '37 -60 -2', block: 'glass_pane' });
T('build-fill', { from: '25 -60 2', to: '37 -60 2', block: 'glass_pane' });
// trees around
for (const [x, z] of [[-30, 20], [30, 22], [-32, -10], [-22, 32], [20, -34], [-14, -36]]) T('place-structure', { kind: 'feature', id: 'minecraft:cherry', at: `${x} -60 ${z}` });

const out = execFileSync(process.execPath, [`${ROOT}/scripts/mcp-call.mjs`, ...calls], { encoding: 'utf8', cwd: ROOT, maxBuffer: 1 << 24 });
const lines = out.split('\n').filter((l) => l.startsWith('===') || /Build b|ERROR|error|Unknown|Invalid/i.test(l));
console.log(lines.filter((l) => /ERROR|error|Unknown|Invalid/i.test(l)).join('\n') || 'no errors');
console.log((out.match(/Build b\d+/g) ?? []).length, 'builds ok');
