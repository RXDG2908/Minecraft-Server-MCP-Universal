import { z } from 'zod';
import { ToolFactory } from '../tool-factory.js';
import { ServerContext, loadProfiles, saveProfiles } from '../admin/context.js';
import { component } from '../admin/automation.js';
import { target } from './admin-tools.js';

export function registerProTools(factory: ToolFactory, ctx: ServerContext): void {
  const ok = (t: string) => factory.createResponse(t);
  const cmd = (c: string) => ctx.server.command(c);
  const strip = (s: string) => s.replace(/§./g, '');

  // ================= plugin development =================

  factory.registerAdminTool(
    'plugin-dev-create',
    'Create a NEW custom Paper plugin project (Java 21, Bukkit/Paper API) in <server>/plugin-dev/<Name>: plugin.yml, config.yml and a main class with the declared commands and a join listener. Then write real logic with plugin-dev-write and compile with plugin-dev-build.',
    {
      name: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{1,40}$/).describe('PascalCase, e.g. SpawnRules'),
      description: z.string().optional(),
      author: z.string().optional(),
      commands: z.array(z.object({ name: z.string().regex(/^[a-z0-9_-]+$/), description: z.string().optional(), permission: z.string().optional() })).optional(),
      depend: z.array(z.string()).optional().describe('Hard dependencies (plugin names), e.g. ["Vault"]'),
      softdepend: z.array(z.string()).optional(),
      mainSource: z.string().optional().describe('Full Java source of the main class (package com.mcpserver.<lowercasename>; class <Name> extends JavaPlugin). Omit to get a template.')
    },
    async ({ mainSource, ...spec }) => ok(ctx.dev.create(spec, mainSource, await ctx.server.mcVersion()))
  );

  factory.registerAdminTool(
    'plugin-dev-write',
    'Write/overwrite a file of a custom plugin project. "Foo.java" or "listeners/Foo.java" go into the plugin package (src/main/java/com/mcpserver/<name>/); "plugin.yml", "config.yml" go to resources; paths starting with src/ are literal.',
    { project: z.string(), file: z.string(), content: z.string() },
    async ({ project, file, content }) => ok(ctx.dev.write(project, file, content))
  );

  factory.registerAdminTool('plugin-dev-read', 'Read a file of a custom plugin project (same path rules as plugin-dev-write).',
    { project: z.string(), file: z.string() },
    async ({ project, file }) => ok(ctx.dev.read(project, file)));

  factory.registerAdminTool('plugin-dev-list', 'List custom plugin projects and their files.', {},
    async () => ok(ctx.dev.listProjects().map((p) => `${p.name}\n  ${p.files.join('\n  ')}`).join('\n') || '(no projects)'));

  factory.registerAdminTool(
    'plugin-dev-build',
    'Compile a custom plugin with the JDK against the server\'s own Paper jars (+ other plugins in plugins/ for dependencies), package the .jar and install it in plugins/. Returns compiler errors to fix. Optionally restarts the server and reports the plugin\'s load log.',
    {
      project: z.string(),
      install: z.boolean().default(true),
      restart: z.boolean().default(false).describe('Restart the server after installing and return the load log')
    },
    async ({ project, install, restart }) => {
      const r = await ctx.dev.build(project, install);
      if (!r.ok) return { ...ok(`BUILD FAILED\n${r.output}`), isError: true };
      let text = `BUILD OK: ${r.output} -> ${r.jar}`;
      if (install && restart && !ctx.server.isRemote) {
        const cursor = ctx.server.logCursor;
        await ctx.server.stop();
        text += `\n${await ctx.server.start()}`;
        await new Promise((res) => setTimeout(res, 1500));
        const log = ctx.server.getLogSince(cursor).lines.filter((l) => l.toLowerCase().includes(project.toLowerCase()) || /exception|error/i.test(l));
        text += `\n--- load log ---\n${log.slice(-40).join('\n') || '(no lines mentioning the plugin)'}`;
      } else if (install) {
        text += '\nRestart the server (server-restart) to load it.';
      }
      return ok(text);
    }
  );

  factory.registerAdminTool(
    'plugin-inspect',
    'Inspect an installed plugin jar (any third-party plugin): plugin.yml (commands, permissions, dependencies), bundled resources, packages. Pass entry to read one resource file (e.g. config.yml, messages_es.yml) from inside the jar.',
    { file: z.string().describe('Jar name in plugins/'), entry: z.string().optional() },
    async ({ file, entry }) => ok(ctx.dev.inspectJar(file, entry))
  );

  factory.registerAdminTool(
    'plugin-dev-addon',
    'Create an addon plugin project that extends an existing third-party plugin (softdepends on it), to "improve" plugins without their source: add commands, listeners, integrations.',
    { target: z.string().describe('Name of the plugin to extend (as in plugin.yml)'), name: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{1,40}$/) },
    async ({ target: t, name }) => ok(ctx.dev.createAddon(t, name, await ctx.server.mcVersion()))
  );

  // ================= custom rules engine =================

  factory.registerAdminTool(
    'trigger-set',
    'Create/replace a custom server rule: WHEN event (join, first-join, leave, chat, death, advancement, log, interval) [AND text matches regex] THEN run console commands. Placeholders: {player}, {message}, {advancement}, {line}, {1}..{9} regex groups, &-colors. Cooldowns global or per player. Examples: chat "^!kit$" -> give kit (cooldown 600 perPlayer); death -> tellraw + effect; log "Can\'t keep up" -> alert ops.',
    {
      id: z.string(),
      event: z.enum(['join', 'first-join', 'leave', 'chat', 'death', 'advancement', 'log', 'interval']),
      match: z.string().optional().describe('Case-insensitive regex'),
      commands: z.array(z.string()).min(1),
      cooldownSeconds: z.number().min(0).optional(),
      perPlayer: z.boolean().optional(),
      intervalMinutes: z.number().min(1).optional().describe('For event=interval'),
      enabled: z.boolean().default(true),
      description: z.string().optional()
    },
    async (t) => {
      ctx.automation.setTrigger(t);
      return ok(`Rule "${t.id}" saved: WHEN ${t.event}${t.match ? ` ~ /${t.match}/` : ''} THEN ${t.commands.length} command(s)`);
    }
  );

  factory.registerAdminTool('trigger-remove', 'Delete a custom rule/trigger by id.', { id: z.string() },
    async ({ id }) => ok(ctx.automation.removeTrigger(id) ? `Removed ${id}` : `No rule ${id}`));

  factory.registerAdminTool('trigger-list', 'List custom rules/triggers.', {},
    async () => ok(ctx.automation.get().triggers.map((t) => `${t.enabled ? '✔' : '✖'} ${t.id}: WHEN ${t.event}${t.match ? ` ~ /${t.match}/` : ''}${t.cooldownSeconds ? ` (cd ${t.cooldownSeconds}s${t.perPlayer ? '/player' : ''})` : ''} THEN ${t.commands.join(' ; ')}`).join('\n') || '(no rules)'));

  factory.registerAdminTool(
    'chat-filter-set',
    'Moderate chat: banned words -> private warning, after maxWarnings kick or ban. Messages support {player} {count} {max} and &-colors.',
    {
      enabled: z.boolean().optional(),
      words: z.array(z.string()).optional(),
      addWords: z.array(z.string()).optional(),
      warnMessage: z.string().optional(),
      maxWarnings: z.number().int().min(1).optional(),
      action: z.enum(['kick', 'ban', 'none']).optional(),
      actionReason: z.string().optional()
    },
    async ({ addWords, ...patch }) => {
      const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      const current = ctx.automation.get().chatFilter;
      if (addWords) clean.words = [...new Set([...(patch.words ?? current.words), ...addWords])];
      const f = ctx.automation.setChatFilter({ enabled: true, ...clean });
      return ok(`Chat filter ${f.enabled ? 'ON' : 'OFF'}: ${f.words.length} words, ${f.maxWarnings} warnings -> ${f.action}`);
    }
  );

  // ================= insight =================

  factory.registerAdminTool(
    'player-info',
    'Detailed info for a player: position, dimension, health, food, XP level, gamemode, held item.',
    { player: z.string() },
    async ({ player }) => {
      const p = target.parse(player);
      const q = async (path: string) => strip(await cmd(`data get entity ${p} ${path}`)).replace(/^.*?has the following entity data: /, '');
      const fields: [string, string][] = [['Pos', 'Pos'], ['Dimension', 'Dimension'], ['Health', 'Health'], ['Food', 'foodLevel'], ['XP level', 'XpLevel'], ['Gamemode', 'playerGameType'], ['Held item', 'SelectedItem']];
      const out: string[] = [];
      for (const [label, path] of fields) out.push(`${label}: ${await q(path).catch((e) => `n/a (${e.message})`)}`);
      return ok(`${p}\n${out.join('\n')}`);
    }
  );

  factory.registerAdminTool(
    'server-snapshot',
    'Live overview: players online with position/health/gamemode, world time, day count, TPS, entity counts. Use it to understand the current situation before acting.',
    {},
    async () => {
      const list = strip(await cmd('list'));
      const names = (list.split(':')[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      const out = [list, `TPS: ${strip(await cmd('tps').catch(() => 'n/a'))}`, `Time: ${strip(await cmd('time query daytime'))} | Day: ${strip(await cmd('time query day'))}`];
      for (const n of names.slice(0, 30)) {
        const pos = await ctx.server.playerPos(n).catch(() => null);
        const hp = strip(await cmd(`data get entity ${n} Health`).catch(() => '')).split(': ').pop();
        const gm = strip(await cmd(`data get entity ${n} playerGameType`).catch(() => '')).split(': ').pop();
        const dim = strip(await cmd(`data get entity ${n} Dimension`).catch(() => '')).split(': ').pop();
        out.push(`- ${n}: ${pos ? `${pos.x} ${pos.y} ${pos.z}` : '?'} ${dim} hp=${hp} gm=${gm}`);
      }
      for (const type of ['player', 'item', 'zombie', 'skeleton', 'creeper', 'villager']) {
        const r = strip(await cmd((await ctx.server.syntax()).countEntities(`@e[type=minecraft:${type}]`)).catch(() => ''));
        const m = r.match(/count: (\d+)/);
        out.push(`entities ${type}: ${m ? m[1] : 0}`);
      }
      return ok(out.join('\n'));
    }
  );

  factory.registerAdminTool(
    'entity-manage',
    'Entities: summon (with NBT, e.g. a named villager NPC that never moves), kill/remove by selector (clear lag: items, xp orbs, hostile mobs), or count by selector.',
    {
      action: z.enum(['summon', 'kill', 'count']),
      type: z.string().optional().describe('summon: entity id, e.g. villager, zombie, armor_stand, lightning_bolt, firework_rocket'),
      at: z.string().optional().describe('summon: "x y z" or player name'),
      nbt: z.string().optional().describe('summon: NBT, e.g. {CustomName:\'"Guía"\',NoAI:1b,Invulnerable:1b,PersistenceRequired:1b}'),
      count: z.number().int().min(1).max(100).default(1),
      selector: z.string().optional().describe('kill/count: e.g. @e[type=item], @e[type=!player,distance=..50]')
    },
    async (a) => {
      if (a.action === 'summon') {
        if (!a.type || !a.at) throw new Error('type and at required');
        let pos = a.at;
        if (/^[A-Za-z0-9_]{1,16}$/.test(a.at)) {
          const p = await ctx.server.playerPos(a.at);
          pos = `${p.x} ${p.y} ${p.z}`;
        }
        const out: string[] = [];
        for (let i = 0; i < a.count; i++) out.push(strip(await cmd(`summon ${a.type} ${pos}${a.nbt ? ' ' + a.nbt : ''}`)));
        return ok(out.join('\n'));
      }
      if (!a.selector?.startsWith('@e') && !a.selector?.startsWith('@a')) throw new Error('selector must start with @e or @a');
      if (a.action === 'kill') return ok(strip(await cmd(`kill ${a.selector}`)));
      return ok(strip(await cmd((await ctx.server.syntax()).countEntities(a.selector))));
    }
  );

  factory.registerAdminTool(
    'scoreboard-manage',
    'Scoreboards & teams: create objectives (kills, deaths, custom points, health), show in sidebar/list/below_name, set/add scores, create teams with colors and prefixes.',
    {
      action: z.enum(['objective-create', 'objective-remove', 'display', 'score-set', 'score-add', 'scores-list', 'team-create', 'team-join', 'team-modify', 'team-remove']),
      name: z.string().optional().describe('Objective or team name'),
      criteria: z.string().optional().describe('dummy, playerKillCount, deathCount, health, minecraft.mined:minecraft.diamond_ore, ...'),
      displayName: z.string().optional().describe('&-colors supported'),
      slot: z.enum(['sidebar', 'list', 'below_name']).optional(),
      player: z.string().optional(),
      value: z.number().int().optional(),
      option: z.string().optional().describe('team-modify option: color, prefix, suffix, friendlyFire, nametagVisibility, collisionRule'),
      optionValue: z.string().optional()
    },
    async (a) => {
      const n = a.name ?? '';
      const sx = await ctx.server.syntax();
      const map: Record<string, () => string> = {
        'objective-create': () => `scoreboard objectives add ${n} ${a.criteria ?? 'dummy'}${a.displayName ? ' ' + component(a.displayName) : ''}`,
        'objective-remove': () => `scoreboard objectives remove ${n}`,
        'display': () => `scoreboard objectives setdisplay ${a.slot ?? 'sidebar'} ${n}`,
        'score-set': () => `scoreboard players set ${target.parse(a.player ?? '')} ${n} ${a.value ?? 0}`,
        'score-add': () => `scoreboard players add ${target.parse(a.player ?? '')} ${n} ${a.value ?? 1}`,
        'scores-list': () => `scoreboard players list${a.player ? ' ' + target.parse(a.player) : ''}`,
        'team-create': () => sx.team('add', n, a.displayName ? (sx.modern ? component(a.displayName) : a.displayName) : ''),
        'team-join': () => sx.team('join', n, target.parse(a.player ?? '')),
        'team-modify': () => sx.team('modify', n, `${a.option} ${a.option === 'prefix' || a.option === 'suffix' ? component(a.optionValue ?? '') : a.optionValue}`),
        'team-remove': () => sx.team('remove', n)
      };
      return ok(strip(await cmd(map[a.action]())));
    }
  );

  factory.registerAdminTool(
    'bossbar-manage',
    'Boss bars on top of the screen: create, set text/color/style/progress/max/players, show/hide, remove. Great for events, countdowns, goals.',
    {
      action: z.enum(['create', 'set', 'remove', 'list']),
      id: z.string().regex(/^[a-z0-9_:]+$/).optional().describe('e.g. mcp:evento'),
      text: z.string().optional(),
      color: z.enum(['blue', 'green', 'pink', 'purple', 'red', 'white', 'yellow']).optional(),
      style: z.enum(['progress', 'notched_6', 'notched_10', 'notched_12', 'notched_20']).optional(),
      value: z.number().int().min(0).optional(),
      max: z.number().int().min(1).optional(),
      players: z.string().optional().describe('Selector, default @a'),
      visible: z.boolean().optional()
    },
    async (a) => {
      if (a.action === 'list') return ok(strip(await cmd('bossbar list')));
      const id = a.id?.includes(':') ? a.id : `mcp:${a.id}`;
      if (!a.id) throw new Error('id required');
      if (a.action === 'remove') return ok(strip(await cmd(`bossbar remove ${id}`)));
      const out: string[] = [];
      if (a.action === 'create') {
        out.push(await cmd(`bossbar add ${id} ${component(a.text ?? id)}`));
        out.push(await cmd(`bossbar set ${id} players ${a.players ?? '@a'}`));
      }
      if (a.text && a.action === 'set') out.push(await cmd(`bossbar set ${id} name ${component(a.text)}`));
      if (a.color) out.push(await cmd(`bossbar set ${id} color ${a.color}`));
      if (a.style) out.push(await cmd(`bossbar set ${id} style ${a.style}`));
      if (a.max !== undefined) out.push(await cmd(`bossbar set ${id} max ${a.max}`));
      if (a.value !== undefined) out.push(await cmd(`bossbar set ${id} value ${a.value}`));
      if (a.players && a.action === 'set') out.push(await cmd(`bossbar set ${id} players ${a.players}`));
      if (a.visible !== undefined) out.push(await cmd(`bossbar set ${id} visible ${a.visible}`));
      return ok(out.map(strip).join('\n'));
    }
  );

  // ================= memory & profiles =================

  factory.registerAdminTool(
    'server-notes',
    'Persistent memory for this server (survives restarts and new chats): coordinates of builds, decisions, player info, TODOs. Set value to remember, value=null to forget, omit key to list all.',
    { key: z.string().optional(), value: z.string().nullable().optional() },
    async ({ key, value }) => {
      if (key && value !== undefined) {
        ctx.automation.setNote(key, value);
        return ok(value === null ? `Forgot ${key}` : `Remembered ${key}`);
      }
      const notes = ctx.automation.get().notes;
      if (key) return ok(notes[key] ?? '(not set)');
      return ok(Object.entries(notes).map(([k, v]) => `${k}: ${v}`).join('\n') || '(no notes)');
    }
  );

  factory.registerAdminTool(
    'server-profiles',
    'Manage several servers from one MCP: list profiles, add a local server folder or a REMOTE server by RCON (host/port/password), and switch the active one. Stored in ~/.minecraft-mcp/profiles.json.',
    {
      action: z.enum(['list', 'add', 'use', 'remove']),
      name: z.string().regex(/^[a-z0-9_-]+$/).optional(),
      serverDir: z.string().optional().describe('Local folder (also used for automation data of remote servers)'),
      rconHost: z.string().optional(),
      rconPort: z.number().int().optional(),
      rconPassword: z.string().optional(),
      memory: z.string().optional(),
      version: z.string().optional().describe('Minecraft version of a remote server (else auto-detected)')
    },
    async (a) => {
      const data = loadProfiles();
      if (a.action === 'list') {
        const rows = Object.entries(data.profiles).map(([n, p]) => `${n === ctx.profileName ? '*' : ' '} ${n}: ${p.serverDir}${p.rconPassword ? ` (remote ${p.rconHost}:${p.rconPort ?? 25575})` : ''}`);
        return ok([`${ctx.profileName === 'default' ? '*' : ' '} default: ${ctx.server.serverDir}`, ...rows].join('\n'));
      }
      if (!a.name) throw new Error('name required');
      if (a.action === 'add') {
        if (!a.serverDir) throw new Error('serverDir required');
        data.profiles[a.name] = { serverDir: a.serverDir, rconHost: a.rconHost, rconPort: a.rconPort, rconPassword: a.rconPassword, memory: a.memory, version: a.version };
        saveProfiles(data);
        return ok(`Profile ${a.name} saved`);
      }
      if (a.action === 'remove') {
        delete data.profiles[a.name];
        saveProfiles(data);
        return ok(`Profile ${a.name} removed`);
      }
      return ok(ctx.useProfile(a.name));
    }
  );
}
