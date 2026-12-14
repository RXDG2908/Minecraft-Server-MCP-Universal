import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ToolFactory } from '../tool-factory.js';
import { ServerContext } from '../admin/context.js';
import {
  Catalog, CatalogEntry, loadCatalog, scanInstalled, liveInfo, mapLimit, recommend, essentialsFor, withDependencies,
  checkUpdates, applyUpdate, ServerState,
} from '../admin/plugin-library.js';

const fmtDownloads = (n?: number) => (n === undefined ? '' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

export function registerPluginLibraryTools(factory: ToolFactory, ctx: ServerContext): void {
  const ok = (t: string) => factory.createResponse(t);
  let catalog: Catalog | undefined;
  const cat = () => (catalog ??= loadCatalog());
  const pluginsDir = () => ctx.server.pluginsDir;
  const version = () => ctx.server.mcVersion();
  const state = (): ServerState => {
    const props = fs.existsSync(path.join(ctx.server.serverDir, 'server.properties')) ? ctx.server.readProperties() : new Map<string, string>();
    const installed = scanInstalled(pluginsDir(), cat());
    return {
      onlineMode: (props.get('online-mode') ?? 'true') !== 'false',
      maxPlayers: Number(props.get('max-players') ?? 20),
      installedIds: new Set(installed.map((p) => p.catalogId).filter((x): x is string => !!x)),
    };
  };
  const line = (e: CatalogEntry, installed: boolean, live?: { latest?: string; compatible: boolean; downloads?: number; prerelease?: boolean; error?: string }) => {
    const status = installed ? '✅ instalado' : live ? (live.compatible ? `⬇ ${live.latest}${live.prerelease ? ' (beta)' : ''}` : live.error ? `? ${live.error}` : '❌ sin versión para tu server') : '';
    return `• **${e.name}** \`${e.id}\` ${status}${live?.downloads ? ` · ${fmtDownloads(live.downloads)} descargas` : ''}\n  ${e.description}`;
  };

  const installEntries = async (ids: string[]) => {
    const report: string[] = [];
    const v = await version();
    for (const id of ids) {
      const e = cat().plugins.find((p) => p.id === id)!;
      let done = false;
      for (const src of e.sources) {
        try {
          report.push(`✅ ${await ctx.plugins.install({ source: src.source, id: src.id, gameVersion: src.source === 'url' ? undefined : v, fileName: src.file })}`);
          done = true;
          break;
        } catch (err) {
          report.push(`  ${e.name} via ${src.source}: ${err instanceof Error ? err.message : err}`);
        }
      }
      if (!done) report.push(`❌ ${e.name} no se pudo instalar`);
    }
    return report;
  };

  factory.registerAdminTool(
    'plugin-library',
    'Plugin workshop: browse a curated library of trusted Paper plugins with descriptions for the person building the server (Spanish), grouped by category (esenciales, proteccion, admin, versiones, chat, mapas, economia, mundos, diversion, comunidad, seguridad). Shows which are installed and the latest build compatible with the server version (live from Modrinth/Hangar, cached 6 h). Use it to propose plugins; install with plugin-library-install.',
    {
      category: z.string().optional().describe('Only one category'),
      query: z.string().optional().describe('Filter by text in name/description/tags'),
      live: z.boolean().optional().describe('Check latest versions online (default true)'),
      refresh: z.boolean().optional().describe('Ignore the 6 h cache'),
    },
    async ({ category, query, live, refresh }) => {
      const c = cat();
      const installed = state().installedIds;
      const q = query?.toLowerCase();
      const list = c.plugins.filter((p) => (!category || p.category === category) && (!q || `${p.name} ${p.description} ${p.tags.join(' ')} ${p.id}`.toLowerCase().includes(q)));
      if (!list.length) return ok(`Nada coincide. Categorías: ${Object.keys(c.categories).join(', ')}`);
      const v = await version();
      const infos = live === false ? [] : await mapLimit(list, 8, (p) => liveInfo(p, v, refresh));
      const out = [`🧩 Biblioteca de plugins para Paper ${v} (${list.length} de ${c.plugins.length}; catálogo ${c.updated})`];
      for (const [key, label] of Object.entries(c.categories)) {
        const items = list.map((p, i) => ({ p, i })).filter(({ p }) => p.category === key);
        if (!items.length) continue;
        out.push(`\n## ${label} (${key})`);
        for (const { p, i } of items) out.push(line(p, installed.has(p.id), infos[i]));
      }
      out.push('\n⬇ = última versión publicada para tu Minecraft. Al instalar se abre el jar y, si pide un Java más nuevo que el del server, se elige la build más reciente que sí corre.');
      out.push('\nInstalar: plugin-library-install {ids:[...]} · Pack esencial: plugin-library-install {essentials:true} · Sugerencias: plugin-recommend');
      return ok(out.join('\n'));
    }
  );

  factory.registerAdminTool(
    'plugin-recommend',
    'Suggest plugins for this server from the curated library, based on its state (installed plugins, online-mode, slots) and a profile: amigos (friends survival), publico (public server), minijuegos, creativo, shows, comunidad. Returns reasons in Spanish to present to the user; nothing is installed. Ask which ones they want, then plugin-library-install.',
    {
      profile: z.enum(['amigos', 'publico', 'minijuegos', 'creativo', 'shows', 'comunidad']).optional(),
      limit: z.number().int().min(1).max(30).optional(),
    },
    async ({ profile, limit }) => {
      const c = cat();
      const st = state();
      const recs = recommend(c, st, profile, limit ?? 10);
      const v = await version();
      const infos = await mapLimit(recs, 8, (r) => liveInfo(r.entry, v));
      const out = [`💡 Sugerencias para tu server (Paper ${v}, online-mode=${st.onlineMode}${profile ? `, perfil: ${c.profiles[profile].label}` : ''}):`];
      recs.forEach((r, i) => {
        const live = infos[i];
        if (!live.compatible && !live.error) return;
        out.push(`${line(r.entry, false, live)}\n  Por qué: ${r.reasons.join('; ')}${r.entry.tip ? `\n  Tip: ${r.entry.tip}` : ''}`);
      });
      if (out.length === 1) out.push('Ya tienes todo lo recomendado para este perfil. Mira plugin-library para más.');
      out.push(`\nYa instalados del catálogo: ${[...st.installedIds].join(', ') || 'ninguno'}`);
      out.push('⬇ = última versión publicada; al instalar se verifica que corra en el Java del server.');
      out.push('Pregunta al usuario cuáles quiere y usa plugin-library-install {ids:[...]}.');
      return ok(out.join('\n'));
    }
  );

  factory.registerAdminTool(
    'plugin-library-install',
    'Install plugins from the library by id (dependencies are added, conflicts and already-installed ones skipped), or the essentials pack (LuckPerms, EssentialsX, VaultUnlocked, CoreProtect, WorldEdit, WorldGuard, Chunky, plus SkinsRestorer when online-mode=false). Picks the newest stable build for the server version. Show the list to the user and get their OK first. dryRun shows the plan without installing.',
    {
      ids: z.array(z.string()).optional(),
      essentials: z.boolean().optional().describe('Install the essentials pack'),
      exclude: z.array(z.string()).optional(),
      dryRun: z.boolean().optional(),
      restart: z.boolean().optional().describe('Restart the server afterwards to load them (default false)'),
    },
    async ({ ids, essentials, exclude, dryRun, restart }) => {
      const c = cat();
      const st = state();
      const wanted = [...(essentials ? essentialsFor(c, st).map((p) => p.id) : []), ...(ids ?? [])].filter((id) => !(exclude ?? []).includes(id));
      if (!wanted.length) throw new Error('Pass ids or essentials:true.');
      const plan = withDependencies(c, [...new Set(wanted)], st.installedIds);
      const skipped: string[] = [];
      const final = plan.filter((id) => {
        const e = c.plugins.find((p) => p.id === id)!;
        const clash = (e.conflicts ?? []).find((x) => st.installedIds.has(x) || plan.indexOf(x) > -1 && plan.indexOf(x) < plan.indexOf(id));
        if (clash) { skipped.push(`${e.name} (choca con ${clash})`); return false; }
        return true;
      });
      const already = wanted.filter((id) => st.installedIds.has(id));
      const head = [
        `Plan: ${final.map((id) => c.plugins.find((p) => p.id === id)!.name).join(', ') || '(nada nuevo)'}`,
        already.length ? `Ya instalados: ${already.join(', ')}` : '',
        skipped.length ? `Omitidos: ${skipped.join(', ')}` : '',
      ].filter(Boolean);
      if (dryRun || !final.length) return ok(head.join('\n'));
      const report = await installEntries(final);
      let tail = 'Reinicia el server para cargarlos (server-restart).';
      if (restart) {
        await ctx.server.stop().catch(() => undefined);
        await ctx.server.start();
        tail = `Server reiniciado. Cargados: ${(await ctx.server.command('plugins').catch(() => '')).replace(/§./g, '')}`;
      }
      const tips = final.map((id) => c.plugins.find((p) => p.id === id)!).filter((e) => e.tip).map((e) => `  ${e.name}: ${e.tip}`);
      return ok([...head, '', ...report, '', tail, tips.length ? `\nPrimeros pasos:\n${tips.join('\n')}` : ''].join('\n'));
    }
  );

  factory.registerAdminTool(
    'plugin-updates',
    'Check every installed plugin jar for a newer build compatible with the server version (identified by file hash on Modrinth, so it works for any Modrinth plugin, not only the library). apply=true downloads the updates and keeps the old jars in plugins/.mcp-old/<date>/ as backup; restart to load them. Pre-releases are skipped unless allowPrerelease.',
    {
      apply: z.boolean().optional(),
      only: z.array(z.string()).optional().describe('Only these jar files or plugin names'),
      allowPrerelease: z.boolean().optional(),
      allowDowngrade: z.boolean().optional().describe('Also replace jars built for a newer Minecraft with the newest build made for this version'),
      restart: z.boolean().optional(),
    },
    async ({ apply, only, allowPrerelease, allowDowngrade, restart }) => {
      const v = await version();
      const installed = scanInstalled(pluginsDir(), cat()).filter((p) => !only || only.some((o: string) => o.toLowerCase() === p.file.toLowerCase() || o.toLowerCase() === p.name.toLowerCase()));
      const res = await checkUpdates(installed, v);
      const usable = res.updates.filter((u) => (allowPrerelease || !u.prerelease) && (allowDowngrade || !u.downgrade));
      const held = res.updates.filter((u) => !usable.includes(u));
      const out = [`🔄 Plugins en Paper ${v}: ${res.upToDate.length} al día, ${res.updates.length} con cambios, ${res.unknown.length} sin datos en Modrinth.`];
      for (const u of usable) out.push(`  ${u.downgrade ? '↩' : '⬆'} ${u.name}: ${u.current} → ${u.latest}${u.downgrade ? ' (versión hecha para tu Minecraft)' : ''}`);
      for (const u of held) {
        const why = u.downgrade
          ? 'el jar instalado es de una versión más nueva de Minecraft y puede no cargar; usa allowDowngrade para poner la compatible'
          : 'pre-release; usa allowPrerelease';
        out.push(`  ⏸ ${u.name}: ${u.current} → ${u.latest} (${why})`);
      }
      if (res.unknown.length) out.push(`  Sin datos (otro origen o hechos a mano): ${res.unknown.map((p) => `${p.name} ${p.version}`).join(', ')}`);
      const java = await ctx.plugins.serverJava(v);
      const broken = installed.filter((p) => p.javaNeeded > java);
      if (broken.length) {
        out.push(`  ⚠ No cargan con Java ${java}: ${broken.map((p) => `${p.name} (pide Java ${p.javaNeeded})`).join(', ')}. Reinstálalos con plugin-library-install o plugin-install: eligen solo builds que funcionan.`);
      }
      if (apply && usable.length) {
        out.push('');
        const java = await ctx.plugins.serverJava(v);
        for (const u of usable) out.push(await applyUpdate(pluginsDir(), u, java).then((t) => `✅ ${t}`, (e) => `❌ ${u.name}: ${e instanceof Error ? e.message : e}`));
        if (restart) {
          await ctx.server.stop().catch(() => undefined);
          await ctx.server.start();
          out.push('Server reiniciado.');
        } else out.push('Reinicia el server para cargar las versiones nuevas.');
      } else if (usable.length) out.push('\nPara actualizar: plugin-updates {apply:true}. Haz server-backup antes si son muchos.');
      fs.writeFileSync(path.join(ctx.server.serverDir, '.mcp-plugin-updates.json'), JSON.stringify({ checkedAt: new Date().toISOString(), version: v, updates: res.updates.map((u) => ({ name: u.name, current: u.current, latest: u.latest })) }, null, 2));
      return ok(out.join('\n'));
    }
  );
}
