import { packHostRunning, sha1, startPackHost } from '../admin/pack-host.js';
import { ServerManager } from '../admin/server-manager.js';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ToolFactory } from '../tool-factory.js';
import { ServerContext } from '../admin/context.js';
import { component } from '../admin/automation.js';
import { loadCatalog, essentialsFor, withDependencies } from '../admin/plugin-library.js';

const effectSchema = z.object({
  effect: z.string().describe('Effect id, e.g. speed, night_vision, regeneration, glowing, jump_boost'),
  seconds: z.number().int().min(1).max(1000000).default(30),
  amplifier: z.number().int().min(0).max(255).default(0)
});

const textHelp = 'Supports &-color codes (&a green, &6 gold, &l bold, &o italic, &r reset) and {player}/{online} placeholders.';

export const target = z.string()
  .regex(/^(@[aprsen](\[[^\s]*\])?|[A-Za-z0-9_]{1,16})$/, 'Must be a player name or selector like @a, @p, @a[distance=..10]')
  .describe('Player name or selector (@a, @p, @r, @s, @e[...])');

export function registerAdminTools(factory: ToolFactory, ctx: ServerContext): void {
  const ok = (text: string) => factory.createResponse(text);
  const cmd = (c: string) => ctx.server.command(c);

  // ---------------- lifecycle ----------------

  factory.registerAdminTool(
    'server-status',
    'Show the Minecraft server status: installed, running, players online, TPS, key server.properties values',
    {},
    async () => {
      const props = ctx.server.readProperties();
      const lines = [`Server dir: ${ctx.server.serverDir}`, `Installed: ${ctx.server.isInstalled()}`];
      const running = await ctx.server.isRunning();
      lines.push(`Running: ${running}`);
      if (running) {
        lines.push(`Players: ${await cmd('list')}`);
        lines.push(`TPS: ${(await cmd('tps').catch(() => 'n/a')).replace(/§./g, '')}`);
        lines.push(`Version: ${(await cmd('version').catch(() => 'n/a')).replace(/§./g, '').split('\n')[0]}`);
      }
      for (const key of ['motd', 'server-port', 'online-mode', 'max-players', 'difficulty', 'gamemode', 'pvp', 'white-list', 'level-name']) {
        if (props.has(key)) lines.push(`${key}=${props.get(key)}`);
      }
      lines.push(`Plugins: ${ctx.plugins.list().map((p) => p.file).join(', ') || '(none)'}`);
      return ok(lines.join('\n'));
    }
  );

  factory.registerAdminTool(
    'server-java',
    'Show the installed JDKs and which one starts the server; with major, require at least that Java for this server (saved in <server>/.mcp-java). Use it when a plugin needs a newer Java than the version minimum (e.g. BetterModel needs 25 on 1.21.11; Paper runs fine on newer Java). Restart after changing. major 0 clears it.',
    { major: z.number().int().min(0).max(40).optional() },
    async ({ major }) => {
      if (ctx.server.isRemote) throw new Error('Remote server: Java is chosen where it runs.');
      const javas = ctx.server.listJavas().filter((j) => j.major > 0).sort((a, b) => a.major - b.major);
      if (major !== undefined) {
        if (major > 0 && !javas.some((j) => j.major >= major)) throw new Error(`No Java ${major}+ installed (found ${javas.map((j) => j.major).join(', ') || 'none'}). Install it, e.g. winget install Microsoft.OpenJDK.${major}`);
        ctx.server.setJavaPreference(major);
      }
      const mc = await ctx.server.mcVersion().catch(() => '');
      let chosen = '';
      try { chosen = ctx.server.findJava(mc || undefined); } catch (e) { chosen = String(e instanceof Error ? e.message : e); }
      return ok([
        `Installed: ${javas.map((j) => `Java ${j.major} (${j.path})`).join('\n  ') || 'none'}`,
        `Minecraft ${mc || '?'} needs Java ${mc ? ServerManager.requiredJava(mc) : '?'}+; preference for this server: ${ctx.server.javaPreference() || 'none'}.`,
        `Starts with: ${chosen}`,
        major !== undefined ? 'Restart the server (server-restart) to use it.' : '',
      ].filter(Boolean).join('\n'));
    }
  );

  factory.registerAdminTool(
    'resource-pack-host',
    'Serve a resource pack zip to players from this PC (local HTTP host that survives the MCP) and point server.properties at it. Default file: the pack BetterModel builds (BetterModel/build.zip), so custom models show up. Without sha1 the client downloads it fresh on each join, so a rebuilt pack needs no new setup. publicHost: the LAN/public IP players use (default 127.0.0.1 = only this PC). Restart the server after the first setup.',
    {
      file: z.string().optional().describe('Zip relative to the server folder or absolute. Default plugins/BetterModel/build.zip'),
      port: z.number().int().min(1024).max(65535).optional().describe('Default 8765'),
      publicHost: z.string().optional().describe('Host/IP in the URL clients get. Default 127.0.0.1'),
      require: z.boolean().optional().describe('Kick players who decline the pack (require-resource-pack). Default false'),
      pinHash: z.boolean().optional().describe('Also set resource-pack-sha1 (client caches it, but you must run this again after every rebuild). Default false'),
      prompt: z.string().optional().describe('Message shown when asking players to accept the pack')
    },
    async ({ file, port = 8765, publicHost = '127.0.0.1', require = false, pinHash = false, prompt }) => {
      if (ctx.server.isRemote) throw new Error('Remote server: host the zip somewhere public and set resource-pack with server-properties.');
      const zip = path.resolve(ctx.server.serverDir, file ?? 'plugins/BetterModel/build.zip');
      if (!fs.existsSync(zip)) throw new Error(`Not found: ${zip}. For BetterModel, start the server once so it builds the pack.`);
      let note = 'already running';
      if (!await packHostRunning(port)) {
        const pid = startPackHost(zip, port, path.join(ctx.server.serverDir, 'logs', 'pack-host.log'));
        await new Promise((r) => setTimeout(r, 800));
        if (!await packHostRunning(port)) throw new Error(`The pack host did not answer on port ${port}; see logs/pack-host.log`);
        note = `started (pid ${pid})`;
      }
      const url = `http://${publicHost}:${port}/pack.zip`;
      const updates: Record<string, string> = { 'resource-pack': url, 'resource-pack-sha1': pinHash ? sha1(zip) : '', 'require-resource-pack': String(require) };
      if (prompt) updates['resource-pack-prompt'] = JSON.stringify({ text: prompt });
      ctx.server.writeProperties(updates);
      const kb = Math.round(fs.statSync(zip).size / 1024);
      return ok(`Pack host ${note}: ${url} -> ${zip} (${kb} KB). server.properties updated; restart the server (server-restart) if this is the first time. The host stops when the PC restarts: run this tool again then.`);
    }
  );

  factory.registerAdminTool(
    'server-install',
    'Download the official Paper server jar (papermc.io) into the server folder and enable RCON. Requires the user to accept the Minecraft EULA (https://aka.ms/MinecraftEULA) - ask them first.',
    {
      version: z.string().default('1.21.11').describe('Minecraft version (1.21.11 is the one the bot supports)'),
      acceptEula: z.boolean().describe('Must be true: the user has explicitly accepted the Minecraft EULA'),
      motd: z.string().optional().describe('Server list message'),
      port: z.number().int().optional().describe('Game port (default 25565)'),
      onlineMode: z.boolean().optional().describe('false allows offline/cracked accounts (needed for the offline LLM bot). true = only premium accounts'),
      maxPlayers: z.number().int().optional(),
      essentials: z.boolean().default(true).describe('Also install the essential plugin pack (LuckPerms, EssentialsX, VaultUnlocked, CoreProtect, WorldEdit, WorldGuard, Chunky; SkinsRestorer when onlineMode=false). false = bare server')
    },
    async ({ essentials, ...args }) => {
      if (ctx.server.isRemote) throw new Error('Remote profile: install on its host.');
      const installed = await ctx.server.install(args);
      if (!essentials) return ok(installed);
      const lines = [installed, '', '🧩 Plugins esenciales (desactiva con essentials:false):'];
      const catalog = loadCatalog();
      const pack = withDependencies(catalog, essentialsFor(catalog, { onlineMode: args.onlineMode ?? true, installedIds: new Set() }).map((p) => p.id), new Set());
      for (const id of pack) {
        const entry = catalog.plugins.find((p) => p.id === id)!;
        const src = entry.sources[0];
        lines.push(await ctx.plugins.install({ source: src.source, id: src.id, gameVersion: src.source === 'url' ? undefined : args.version, fileName: src.file })
          .then((t) => `✅ ${t}`, (e) => `⚠ ${entry.name}: ${e instanceof Error ? e.message : e}`));
      }
      lines.push('', 'Más plugins: plugin-recommend / plugin-library.');
      return ok(lines.join('\n'));
    }
  );

  factory.registerAdminTool('server-start', 'Start the Minecraft server (runs detached; survives MCP restarts). Waits until RCON answers.', {},
    async () => { if (ctx.server.isRemote) throw new Error('Remote profile: start the server on its host.'); return ok(await ctx.server.start()); });

  factory.registerAdminTool('server-stop', 'Gracefully stop the Minecraft server (saves worlds).', {},
    async () => ok(await ctx.server.stop()));

  factory.registerAdminTool('server-restart', 'Stop and start the Minecraft server (needed after installing plugins or editing server.properties).',
    {
      warnSeconds: z.number().int().min(0).max(300).default(0).describe('Countdown shown to players before restarting')
    },
    async ({ warnSeconds }) => {
      if (warnSeconds > 0 && await ctx.server.isRunning()) {
        await cmd(`title @a title ${component('&c&lReinicio')}`);
        await cmd(`title @a subtitle ${component(`&fEl servidor se reinicia en ${warnSeconds}s`)}`);
        await new Promise((r) => setTimeout(r, warnSeconds * 1000));
      }
      const stopped = await ctx.server.stop();
      const started = await ctx.server.start();
      return ok(`${stopped}\n${started}`);
    });

  factory.registerAdminTool(
    'server-command',
    'Run ANY console command on the server via RCON (vanilla or plugin commands, without the leading slash) and return the output. Full control.',
    {
      command: z.string().min(1),
      captureLogMs: z.number().int().min(0).max(30000).default(0).describe('Also wait this long and return console log lines produced (plugin output, errors)')
    },
    async ({ command, captureLogMs }) => {
      if (captureLogMs > 0) {
        const r = await ctx.server.commandWithLog(command, captureLogMs);
        return ok(`${r.reply.replace(/§./g, '') || '(no output)'}\n--- console ---\n${r.log.join('\n') || '(nothing logged)'}`);
      }
      return ok((await cmd(command)).replace(/§./g, '') || '(no output)');
    }
  );

  factory.registerAdminTool(
    'server-commands-batch',
    'Run several console commands in order (e.g. to build a scene or set up an event). Stops on first error unless continueOnError.',
    {
      commands: z.array(z.string().min(1)).min(1).max(500),
      continueOnError: z.boolean().default(false)
    },
    async ({ commands, continueOnError }) => {
      const out: string[] = [];
      for (const c of commands) {
        try {
          out.push(`> ${c}\n${(await cmd(c)).replace(/§./g, '')}`);
        } catch (err) {
          out.push(`> ${c}\nERROR: ${(err as Error).message}`);
          if (!continueOnError) break;
        }
      }
      return ok(out.join('\n'));
    }
  );

  factory.registerAdminTool(
    'server-logs',
    'Read the latest server console log lines (joins, chat, errors, plugin output).',
    {
      lines: z.number().int().min(1).max(1000).default(50),
      filter: z.string().optional().describe('Only lines containing this text (case-insensitive)'),
      sinceCursor: z.number().int().optional().describe('Return only lines after this cursor (from a previous call) - incremental reading')
    },
    async ({ lines, filter, sinceCursor }) => {
      if (sinceCursor !== undefined) {
        const r = ctx.server.getLogSince(sinceCursor, filter);
        return ok(`${r.lines.slice(-lines).join('\n') || '(no new lines)'}\n[cursor=${r.cursor}]`);
      }
      return ok(`${ctx.server.getLogLines(lines, filter).join('\n') || '(log is empty)'}\n[cursor=${ctx.server.logCursor}]`);
    }
  );

  factory.registerAdminTool(
    'server-properties',
    'Read or change server.properties (motd, max-players, difficulty, gamemode, pvp, online-mode, white-list, spawn-protection, view-distance, level-seed...). Most changes need a restart.',
    {
      set: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().describe('Keys to set, e.g. {"motd":"&6Mi server","pvp":false}'),
      keys: z.array(z.string()).optional().describe('Only return these keys')
    },
    async ({ set, keys }) => {
      if (set && Object.keys(set).length > 0) {
        const updates: Record<string, string> = {};
        for (const [k, v] of Object.entries(set)) updates[k] = k === 'motd' ? String(v).replace(/&([0-9a-fk-or])/gi, '§$1') : String(v);
        ctx.server.writeProperties(updates);
      }
      const props = ctx.server.readProperties();
      const entries = [...props.entries()].filter(([k]) => !keys || keys.includes(k));
      // never print secrets (rcon.password, management-server-secret, keystore passwords...)
      const secret = (k: string) => /password|secret/i.test(k);
      return ok((set ? 'Updated. Restart the server to apply.\n' : '') + entries.map(([k, v]) => `${k}=${secret(k) && v ? '******' : v}`).join('\n'));
    }
  );

  factory.registerAdminTool(
    'server-backup',
    'Create a zip backup of the world folders in <server>/backups (flushes saves first if running).',
    { name: z.string().optional() },
    async ({ name }) => ok(await ctx.server.backup(name))
  );

  // ---------------- files (plugin configs etc.) ----------------

  factory.registerAdminTool(
    'server-file-list',
    'List files in a folder inside the server directory (e.g. "plugins", "plugins/EssentialsX").',
    { dir: z.string().default('.') },
    async ({ dir }) => {
      const full = ctx.server.resolveInside(dir);
      const entries = fs.readdirSync(full, { withFileTypes: true })
        .map((e) => e.isDirectory() ? `${e.name}/` : `${e.name} (${Math.round(fs.statSync(path.join(full, e.name)).size / 1024)} KB)`);
      return ok(entries.join('\n') || '(empty)');
    }
  );

  factory.registerAdminTool(
    'server-file-read',
    'Read a text file inside the server directory (plugin config.yml, messages, bukkit.yml, paper configs...).',
    { file: z.string() },
    async ({ file }) => {
      const full = ctx.server.resolveInside(file);
      const text = fs.readFileSync(full, 'utf8');
      return ok(text.length > 60000 ? text.slice(0, 60000) + '\n...[truncated]' : text);
    }
  );

  factory.registerAdminTool(
    'server-file-write',
    'Write (overwrite) a text file inside the server directory, e.g. to edit a plugin config. A .bak copy of the old file is kept. Reload/restart afterwards.',
    { file: z.string(), content: z.string() },
    async ({ file, content }) => {
      const full = ctx.server.resolveInside(file);
      if (/\.(jar|exe|bat|cmd|ps1|sh)$/i.test(full)) throw new Error('Refusing to write executable files');
      if (path.basename(full) === 'server.properties' && /rcon\.password=\s*$/m.test(content)) throw new Error('Refusing to blank the RCON password');
      if (fs.existsSync(full)) fs.copyFileSync(full, full + '.bak');
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
      return ok(`Wrote ${file} (${content.length} chars).`);
    }
  );

  // ---------------- presentation: titles, chat, effects, sounds ----------------

  factory.registerAdminTool(
    'broadcast',
    `Send a formatted chat message to players (tellraw). ${textHelp}`,
    { message: z.string(), target: target.default('@a') },
    async ({ message, target: t }) => {
      await cmd(`tellraw ${t} ${component(message)}`);
      return ok(`Sent to ${t}`);
    }
  );

  factory.registerAdminTool(
    'show-title',
    `Show a big on-screen title, subtitle and/or actionbar to players. ${textHelp}`,
    {
      target: target.default('@a'),
      title: z.string().optional(),
      subtitle: z.string().optional(),
      actionbar: z.string().optional(),
      fadeIn: z.number().int().min(0).default(10).describe('ticks'),
      stay: z.number().int().min(0).default(70).describe('ticks'),
      fadeOut: z.number().int().min(0).default(20).describe('ticks')
    },
    async ({ target: t, title, subtitle, actionbar, fadeIn, stay, fadeOut }) => {
      await cmd(`title ${t} times ${fadeIn} ${stay} ${fadeOut}`);
      if (subtitle) await cmd(`title ${t} subtitle ${component(subtitle)}`);
      if (title || subtitle) await cmd(`title ${t} title ${component(title ?? '')}`);
      if (actionbar) await cmd(`title ${t} actionbar ${component(actionbar)}`);
      return ok(`Title shown to ${t}`);
    }
  );

  factory.registerAdminTool(
    'give-effect',
    'Give or clear potion effects (speed, jump_boost, night_vision, regeneration, levitation, glowing, invisibility, resistance, haste...).',
    {
      target: target.default('@a'),
      effects: z.array(effectSchema).default([]),
      clear: z.boolean().default(false).describe('Clear all effects first'),
      hideParticles: z.boolean().default(false)
    },
    async ({ target: t, effects, clear, hideParticles }) => {
      const out: string[] = [];
      const sx = await ctx.server.syntax();
      if (clear) out.push(await cmd(sx.effectClear(t)));
      for (const e of effects) out.push(await cmd(sx.effectGive(t, e.effect, e.seconds, e.amplifier, hideParticles)));
      return ok(out.join('\n') || 'Nothing to do');
    }
  );

  factory.registerAdminTool(
    'play-sound',
    'Play a sound to players at their position (e.g. entity.player.levelup, ui.toast.challenge_complete, entity.ender_dragon.growl, block.note_block.pling).',
    {
      sound: z.string(),
      target: target.default('@a'),
      volume: z.number().min(0).max(10).default(1),
      pitch: z.number().min(0).max(2).default(1)
    },
    async ({ sound, target: t, volume, pitch }) =>
      ok(await cmd(await ctx.server.syntax().then((sx) => sx.asAt(t, sx.playsoundAtSelf(sound, volume, pitch)))))
  );

  factory.registerAdminTool(
    'spawn-particles',
    'Spawn particles around players (e.g. firework, heart, totem_of_undying, end_rod, happy_villager, flame).',
    {
      particle: z.string(),
      target: target.default('@a'),
      count: z.number().int().min(1).max(5000).default(100),
      spread: z.number().min(0).max(20).default(1)
    },
    async ({ particle, target: t, count, spread }) =>
      ok(await cmd(await ctx.server.syntax().then((sx) => sx.asAt(t, sx.particleAtSelf(particle, spread, count)))))
  );

  // ---------------- players & world ----------------

  factory.registerAdminTool(
    'manage-player',
    'Moderate and manage players: op, deop, kick, ban, pardon, whitelist-add, whitelist-remove, gamemode, teleport, give, heal, clear-inventory, xp.',
    {
      action: z.enum(['op', 'deop', 'kick', 'ban', 'pardon', 'whitelist-add', 'whitelist-remove', 'gamemode', 'teleport', 'give', 'heal', 'clear-inventory', 'xp']),
      player: z.string().describe('Player name or selector'),
      reason: z.string().optional().describe('kick/ban reason'),
      gamemode: z.enum(['survival', 'creative', 'adventure', 'spectator']).optional(),
      destination: z.string().optional().describe('teleport: "x y z" or another player name'),
      item: z.string().optional().describe('give: item id, e.g. diamond_sword or diamond_sword[enchantments={sharpness:5}]'),
      amount: z.number().int().min(1).max(10000).optional()
    },
    async ({ action, player, reason, gamemode, destination, item, amount }) => {
      const p = target.parse(player);
      const r = reason ? ` ${reason}` : '';
      const sx = await ctx.server.syntax();
      const commands: Record<string, () => string[]> = {
        'op': () => [`op ${p}`],
        'deop': () => [`deop ${p}`],
        'kick': () => [`kick ${p}${r}`],
        'ban': () => [`ban ${p}${r}`],
        'pardon': () => [`pardon ${p}`],
        'whitelist-add': () => [`whitelist add ${p}`],
        'whitelist-remove': () => [`whitelist remove ${p}`],
        'gamemode': () => { if (!gamemode) throw new Error('gamemode required'); return [`gamemode ${gamemode} ${p}`]; },
        'teleport': () => { if (!destination) throw new Error('destination required'); return [`tp ${p} ${destination}`]; },
        'give': () => { if (!item) throw new Error('item required'); return [`give ${p} ${item} ${amount ?? 1}`]; },
        'heal': () => sx.heal(p),
        'clear-inventory': () => [`clear ${p}`],
        'xp': () => [sx.xpLevels(p, amount ?? 10)]
      };
      const out: string[] = [];
      for (const c of commands[action]()) out.push(await cmd(c));
      return ok(out.join('\n'));
    }
  );

  factory.registerAdminTool(
    'world-settings',
    'Change world state: time, weather, difficulty, gamerules, world spawn, world border.',
    {
      time: z.string().optional().describe('day, night, noon, midnight or ticks'),
      weather: z.enum(['clear', 'rain', 'thunder']).optional(),
      difficulty: z.enum(['peaceful', 'easy', 'normal', 'hard']).optional(),
      gamerules: z.record(z.string(), z.union([z.boolean(), z.number()])).optional().describe('Any spelling/version: {"keepInventory":true,"doDaylightCycle":false} is translated to the server version (1.21.11+: keep_inventory, advance_time...)'),
      worldSpawn: z.string().optional().describe('"x y z"'),
      worldBorder: z.number().optional().describe('Border diameter in blocks')
    },
    async (a) => {
      const out: string[] = [];
      if (a.time) out.push(await cmd(`time set ${a.time}`));
      if (a.weather) out.push(await cmd(`weather ${a.weather}`));
      if (a.difficulty) out.push(await cmd(`difficulty ${a.difficulty}`));
      const sx = await ctx.server.syntax();
      for (const [k, v] of Object.entries(a.gamerules ?? {})) {
        const c = sx.gamerule(k, v as boolean | number);
        out.push(`${c} -> ${await cmd(c)}`);
      }
      if (a.worldSpawn) out.push(await cmd(`setworldspawn ${a.worldSpawn}`));
      if (a.worldBorder) out.push(await cmd(`worldborder set ${a.worldBorder}`));
      return ok(out.join('\n') || 'Nothing to change');
    }
  );

  // ---------------- automation: welcome, rules, chat commands, announcements ----------------

  factory.registerAdminTool(
    'welcome-configure',
    `Configure the automatic welcome when a player joins: title, subtitle, actionbar, private chat lines, public broadcast, sound, effects, extra commands (first join kit etc.). ${textHelp} Runs while this MCP server is running.`,
    {
      enabled: z.boolean().optional(),
      firstJoinOnly: z.boolean().optional(),
      title: z.string().optional(),
      subtitle: z.string().optional(),
      actionbar: z.string().optional(),
      chat: z.array(z.string()).optional().describe('Lines sent privately to the player'),
      broadcast: z.string().optional().describe('Line sent to everyone else, e.g. "&e{player} &7se unió"'),
      sound: z.string().optional(),
      effects: z.array(effectSchema).optional(),
      commands: z.array(z.string()).optional().describe('Console commands run on every join, with {player}'),
      firstJoinCommands: z.array(z.string()).optional().describe('Console commands only on first join, e.g. "give {player} bread 16"'),
      goodbye: z.string().optional().describe('Message broadcast when a player leaves ("" to disable)')
    },
    async ({ goodbye, ...patch }) => {
      const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      const w = ctx.automation.setWelcome({ enabled: true, ...clean });
      if (goodbye !== undefined) ctx.automation.setGoodbye(goodbye || undefined);
      return ok(`Welcome config saved:\n${JSON.stringify(w, null, 2)}`);
    }
  );

  factory.registerAdminTool(
    'welcome-preview',
    'Run the configured welcome sequence on a player right now to test it.',
    { player: z.string(), asFirstJoin: z.boolean().default(false) },
    async ({ player, asFirstJoin }) => {
      await ctx.automation.runWelcome(target.parse(player), asFirstJoin);
      return ok(`Welcome played for ${player}`);
    }
  );

  factory.registerAdminTool(
    'rules-set',
    'Set the server rules. Players see them by typing a trigger in chat (default !reglas / !rules) and on their first join.',
    {
      lines: z.array(z.string()).optional(),
      header: z.string().optional(),
      triggers: z.array(z.string()).optional(),
      showOnFirstJoin: z.boolean().optional(),
      enabled: z.boolean().optional()
    },
    async (patch) => {
      const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      return ok(`Rules saved:\n${JSON.stringify(ctx.automation.setRules({ enabled: true, ...clean }), null, 2)}`);
    }
  );

  factory.registerAdminTool(
    'rules-show',
    'Show the rules in chat to a player or everyone now.',
    { target: target.default('@a') },
    async ({ target: t }) => {
      await ctx.automation.sendRules(t);
      return ok('Rules shown');
    }
  );

  factory.registerAdminTool(
    'chat-command-set',
    `Create a custom chat command without plugins: when a player types the trigger (e.g. "!discord", "!spawn", "!info") they get these lines. Pass lines=[] to delete. ${textHelp}`,
    { trigger: z.string().regex(/^\S+$/), lines: z.array(z.string()) },
    async ({ trigger, lines }) => {
      ctx.automation.setChatCommand(trigger, lines.length ? lines : null);
      return ok(lines.length ? `Chat command ${trigger} saved` : `Chat command ${trigger} removed`);
    }
  );

  factory.registerAdminTool(
    'announcement-add',
    `Add or replace a repeating announcement (chat + optional title + sound) every N minutes. ${textHelp}`,
    {
      id: z.string(),
      intervalMinutes: z.number().min(1),
      message: z.string(),
      title: z.string().optional(),
      sound: z.string().optional(),
      sendNow: z.boolean().default(false)
    },
    async ({ sendNow, ...a }) => {
      ctx.automation.addAnnouncement(a);
      if (sendNow) await ctx.automation.announce(a);
      return ok(`Announcement "${a.id}" every ${a.intervalMinutes} min saved`);
    }
  );

  factory.registerAdminTool('announcement-remove', 'Remove a repeating announcement by id.', { id: z.string() },
    async ({ id }) => ok(ctx.automation.removeAnnouncement(id) ? `Removed ${id}` : `No announcement ${id}`));

  factory.registerAdminTool('automation-get', 'Show the whole automation config (welcome, goodbye, rules, chat commands, announcements).', {},
    async () => {
      const { seenPlayers, ...rest } = ctx.automation.get();
      if (await ctx.bridge.hasAutomation().catch(() => false)) ctx.automation.setDelegated(true);
      const engine = ctx.automation.isDelegated
        ? 'Engine: McpBridge plugin inside the server (runs 24/7, even with Claude closed)'
        : 'Engine: this MCP process (stops when Claude closes). Run bridge-install to make it 24/7.';
      return ok(`${engine}\n${JSON.stringify({ ...rest, seenPlayersCount: seenPlayers.length }, null, 2)}`);
    });

  // ---------------- plugins ----------------

  factory.registerAdminTool(
    'plugin-search',
    'Search Paper plugins on Modrinth and Hangar (PaperMC). Returns source + id to use with plugin-install.',
    { query: z.string(), gameVersion: z.string().optional(), limit: z.number().int().min(1).max(25).default(8) },
    async ({ query, gameVersion, limit }) => {
      const results = await ctx.plugins.search(query, gameVersion, limit);
      if (results.length === 0) return ok('No plugins found');
      return ok(results.map((r) => `[${r.source}] id=${r.id} | ${r.name} | ${r.downloads.toLocaleString()} downloads\n   ${r.description}`).join('\n'));
    }
  );

  factory.registerAdminTool(
    'plugin-install',
    'Install a plugin jar into plugins/ from Modrinth (id=slug), Hangar (id=project slug) or a direct https URL. Restart the server afterwards.',
    {
      source: z.enum(['modrinth', 'hangar', 'url']),
      id: z.string(),
      gameVersion: z.string().optional().describe('Defaults to the installed server version')
    },
    async (args) => ok(await ctx.plugins.install(args))
  );

  factory.registerAdminTool('plugin-list', 'List installed plugin jars (and loaded plugins if the server is running).', {},
    async () => {
      const files = ctx.plugins.list().map((p) => `${p.file} (${p.sizeKb} KB)`).join('\n') || '(no jars)';
      const loaded = await cmd('plugins').then((s) => s.replace(/§./g, '')).catch(() => 'server not running');
      return ok(`Jars in plugins/:\n${files}\n\nLoaded: ${loaded}`);
    });

  factory.registerAdminTool('plugin-remove', 'Delete a plugin jar from plugins/ (restart to unload).', { file: z.string() },
    async ({ file }) => ok(ctx.plugins.remove(file)));
}
