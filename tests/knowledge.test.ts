import test from 'ava';
import { compareVersions, flattenTree, availableVersions, searchCommands, diffVersions, normalizeGamerule, resolveVersion, BrigadierNode } from '../src/admin/knowledge.js';
import { Syntax } from '../src/admin/syntax.js';
import { validateCommand } from '../src/tools/knowledge-tools.js';
import { ServerManager } from '../src/admin/server-manager.js';

test('compareVersions handles 1.x and 26.x schemes', (t) => {
  t.true(compareVersions('1.21.11', '1.21.2') > 0);
  t.true(compareVersions('26.1', '1.21.11') > 0);
  t.is(compareVersions('1.20', '1.20.0'), 0);
});

test('flattenTree supports both report formats', (t) => {
  const oldFmt: BrigadierNode = { type: 'root', children: { give: { type: 'literal', children: { targets: { type: 'argument', parser: 'minecraft:entity', properties: { type: 'players', amount: 'multiple' }, children: { count: { type: 'argument', parser: 'brigadier:integer', properties: { min: 1 }, executable: true } } } } } } };
  const newFmt: BrigadierNode = { type: 'root', children: { give: { type: 'literal', children: { targets: { type: 'argument', argument: { type: 'minecraft:entity', players_only: true, single_result: false }, children: { count: { type: 'argument', argument: { type: 'minecraft:integer', min: 1 }, executable: true } } } } } } };
  t.deepEqual(flattenTree(oldFmt), ['give <targets:players> <count:integer(1..)>']);
  t.deepEqual(flattenTree(newFmt), flattenTree(oldFmt));
});

test('knowledge base covers 1.13 through 1.21.11+', (t) => {
  const v = availableVersions();
  t.true(v.includes('1.13'));
  t.true(v.includes('1.21.11'));
  t.is(resolveVersion('1.21.11'), '1.21.11');
  t.is(resolveVersion('1.20.4.5'), '1.20.4');
  t.true(searchCommands('1.21.11', 'tick').length > 0);
  t.is(searchCommands('1.20.2', 'tick').filter((l) => l.startsWith('tick')).length, 0);
  t.true(diffVersions('1.18.2', '1.19', 'locate').added.some((l) => l.startsWith('locate structure')));
});

test('gamerule names are translated per version', (t) => {
  t.is(normalizeGamerule('1.21.11', 'keepInventory'), 'keep_inventory');
  t.is(new Syntax('1.21.11').gamerule('keepInventory', true), 'gamerule keep_inventory true');
  t.is(new Syntax('1.21.11').gamerule('doDaylightCycle', false), 'gamerule advance_time false');
  t.is(new Syntax('1.21.11').gamerule('disableRaids', true), 'gamerule raids false');
  t.is(new Syntax('1.20.4').gamerule('keep_inventory', true), 'gamerule keepInventory true');
  t.is(new Syntax('1.20.4').gamerule('raids', false), 'gamerule disableRaids true');
  t.is(new Syntax('1.21.11').gamerule('doFireTick', false), 'gamerule fire_spread_radius_around_player 0');
  t.is(new Syntax('1.20.4').gamerule('fire_spread_radius_around_player', 0), 'gamerule doFireTick false');
});

test('Syntax emits legacy and modern forms', (t) => {
  const old = new Syntax('1.12.2'), now = new Syntax('1.21.11');
  t.is(old.effectGive('@a', 'speed', 10, 1, true), 'effect @a speed 10 1 true');
  t.is(now.effectGive('@a', 'speed', 10, 1, true), 'effect give @a speed 10 1 true');
  t.is(old.asAt('@a', 'say hi'), 'execute @a ~ ~ ~ say hi');
  t.is(now.asAt('@a', 'say hi'), 'execute as @a at @s run say hi');
  t.is(old.xpLevels('Steve', 5), 'xp 5L Steve');
  t.is(old.team('join', 'red', 'Steve'), 'scoreboard teams join red Steve');
  t.is(new Syntax('1.18.2').place('feature', 'oak', 0, 64, 0), 'placefeature oak 0 64 0');
  t.throws(() => new Syntax('1.17.1').place('structure', 'village_plains', 0, 64, 0));
  t.is(old.forceload(true, 0, 0, 1, 1), null);
});

test('validateCommand matches exact syntax', (t) => {
  t.true(validateCommand('1.21.11', 'give @p diamond 5').ok);
  t.true(validateCommand('1.21.11', 'tp @a 0 64 0').ok);
  t.false(validateCommand('1.21.11', 'effect @a speed 10').ok);
  t.false(validateCommand('1.12', 'tick freeze').ok || validateCommand('1.20.2', 'tick freeze').ok);
});

test('requiredJava per version', (t) => {
  t.is(ServerManager.requiredJava('1.16.5'), 8);
  t.is(ServerManager.requiredJava('1.20.4'), 17);
  t.is(ServerManager.requiredJava('1.21.11'), 21);
  t.is(ServerManager.requiredJava('26.4'), 25);
});

test('validateCommand keeps item components and text as one token', (t) => {
  t.true(validateCommand('1.21.11', 'give @p diamond_sword[custom_name={text:"Espada de Claude"},enchantments={sharpness:5}] 1').ok);
  t.true(validateCommand('1.21.11', 'tellraw @a {text:"hola mundo",color:"gold"}').ok);
});
