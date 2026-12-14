import { cmds, closeRcon } from './ss-lib.mjs';
console.log(await cmds(process.argv.slice(2)));
closeRcon();
