// Clean the stage after a rehearsal/show so it is ready for the real group.
import { cmds, closeRcon } from './ss-lib.mjs';
const out = await cmds([
  'execute if block 0 -36 -30 air',
  'fill -64 -40 -30 64 -16 -30 air',
  'ss reset', 'ss pet all off', 'ss fx all trail',
  'kill @e[tag=show3]', 'kill @e[tag=ss_mob]', 'kill @e[type=item]', 'kill @e[type=firework_rocket]',
  'clear @a', 'effect clear @a', 'gamemode adventure @a',
  'time set 6000', 'weather clear'
]);
console.log(out.split('\n').filter((l) => /Successfully filled|Test|error/i.test(l)).join('\n'));
closeRcon();
