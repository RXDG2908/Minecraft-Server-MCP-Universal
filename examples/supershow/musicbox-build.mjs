// Giant music box west of the plaza: box, velvet, comb, drum, ballerina stage, open lid with mirror, floor piano, walkway.
import { mcp, cmds, closeRcon } from './ss-lib.mjs';
const keyColors = ['red', 'orange', 'yellow', 'lime', 'green', 'cyan', 'light_blue', 'blue', 'purple', 'magenta', 'pink', 'red', 'orange', 'yellow'];
const C = [
  // box body (solid base, open top) + gold rim
  'fill -60 -60 -9 -44 -56 9 dark_oak_planks',
  'fill -60 -55 -9 -44 -55 9 dark_oak_planks', 'fill -59 -55 -8 -45 -55 8 air',
  'fill -60 -54 -9 -44 -54 9 gold_block', 'fill -59 -54 -8 -45 -54 8 air',
  'fill -59 -56 -8 -45 -56 8 red_wool',
  'fill -60 -58 -9 -44 -58 9 stripped_dark_oak_wood outline', 'fill -60 -60 -9 -44 -56 9 dark_oak_planks outline',
  'fill -59 -58 -10 -45 -58 -10 gold_block', 'fill -59 -58 10 -45 -58 10 gold_block', 'fill -43 -58 -8 -43 -58 8 gold_block',
  // comb (spine + 15 teeth) and drum
  'fill -47 -55 -8 -47 -55 8 iron_block', 'fill -46 -55 -7 -46 -55 7 quartz_block',
  'fill -50 -55 -7 -49 -55 7 gold_block',
  // ballerina stage
  'fill -57 -55 -2 -53 -55 2 pink_concrete', 'setblock -55 -55 0 amethyst_block',
  // lid with mirror and stars
  'fill -61 -60 -9 -61 -42 9 dark_oak_planks', 'fill -61 -42 -9 -61 -42 9 gold_block',
  'fill -60 -53 -8 -60 -43 8 gold_block', 'fill -60 -52 -7 -60 -44 7 light_blue_stained_glass',
  'setblock -60 -46 -4 sea_lantern', 'setblock -60 -49 3 sea_lantern', 'setblock -60 -45 5 sea_lantern', 'setblock -60 -50 -6 sea_lantern', 'setblock -60 -47 0 sea_lantern',
  // crank + lanterns
  'setblock -52 -57 10 gold_block', 'setblock -52 -57 11 lightning_rod[facing=south]', 'setblock -52 -57 12 gold_block',
  'setblock -44 -53 -9 lantern', 'setblock -44 -53 9 lantern', 'setblock -60 -53 -9 lantern', 'setblock -60 -53 9 lantern',
  // floor piano (14 keys along z, 3 deep) with black frame + walkway to the plaza
  'fill -41 -61 -8 -37 -61 7 black_concrete',
  ...keyColors.map((c, i) => `fill -40 -61 ${-7 + i} -38 -61 ${-7 + i} ${c}_concrete`),
  'fill -36 -61 -2 -25 -61 2 polished_andesite', 'fill -36 -61 -3 -25 -61 -3 gold_block', 'fill -36 -61 3 -25 -61 3 gold_block'
];
console.log(mcp('build-commands', { commands: C, areaFrom: '-62 -61 -11', areaTo: '-24 -41 13' }).split('\n').filter((l) => /Build|Error|ERROR/.test(l)).join('\n'));
// entities: ballerina, labels
console.log((await cmds([
  'kill @e[tag=mbox]',
  'summon armor_stand -54.5 -54 0.5 {Tags:["mbox","ballerina"],Invulnerable:1b,NoGravity:1b,ShowArms:1b,NoBasePlate:1b,Rotation:[90f,0f],Pose:{RightArm:[-170f,0f,15f],LeftArm:[-170f,0f,-15f],RightLeg:[-30f,0f,0f],LeftLeg:[0f,0f,0f],Head:[-10f,0f,0f]},equipment:{head:{id:"player_head",count:1},chest:{id:"leather_chestplate",count:1,components:{dyed_color:16758465}},legs:{id:"leather_leggings",count:1,components:{dyed_color:16758465}},feet:{id:"leather_boots",count:1,components:{dyed_color:16777215}}},attributes:[{id:"minecraft:scale",base:2.5}]}',
  'summon text_display -52 -46 0.5 {Tags:["mbox"],billboard:"center",text:{text:"🎵 CAJA MUSICAL 🎵",color:"#ff8de0",bold:true},background:1677721600,transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],translation:[0f,0f,0f],scale:[3f,3f,3f]}}',
  'summon text_display -38.5 -58 -0.5 {Tags:["mbox"],billboard:"center",text:{text:"🎹 PIANO GIGANTE · ¡písalo!",color:"#ffffff",bold:true},background:1677721600,transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],translation:[0f,0f,0f],scale:[1.5f,1.5f,1.5f]}}',
  'execute positioned -52 -54 0 run particle end_rod ~ ~2 ~ 6 3 6 0.02 300',
  'playsound block.amethyst_block.resonate master @a -52 -54 0 3 1'
])).split('\n').filter((l) => /Summoned|error/i.test(l)).join('\n'));
closeRcon();
