// Prepare the SUPER SHOW stage (run after every server restart; SuperShow keeps positions in memory).
import { cmds, closeRcon } from './ss-lib.mjs';
console.log((await cmds([
  'forceload add -64 -64 64 64',
  'ss expected 3',
  'ss pos pad1 -5.5 -60 11.5 180',
  'ss pos pad2 0.5 -60 11.5 180',
  'ss pos pad3 6.5 -60 11.5 180',
  'ss pos podium1 0.5 -57 -13.5 0',
  'ss pos podium2 -3.5 -58 -13.5 0',
  'ss pos podium3 4.5 -59 -13.5 0',
  'ss pos lobby1 -2.5 -60 3.5 180',
  'ss pos lobby2 0.5 -60 3.5 180',
  'ss pos lobby3 3.5 -60 3.5 180',
  'ss board 0.5 -53.5 -19.5',
  'ss stage 0.5 -50 0.5',
  'ss piano -40 -61 -7 14',
  'gamerule respawn_radius 0',
  'setworldspawn 0 -60 2',
  'time set 6000',
  'weather clear',
  'kill @e[type=item]'
])).split('\n').filter((l) => /error|Unknown|Incorrect|SuperShow/i.test(l)).join('\n') || 'setup ok');
closeRcon();
