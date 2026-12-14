import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ServerManager } from './server-manager.js';
import { atLeast } from './knowledge.js';

const run = promisify(execFile);

/** Read entries from a zip/jar without dependencies. */
export function readZip(file: string): Map<string, () => Buffer> {
  return readZipBuffer(fs.readFileSync(file));
}

/** Same as readZip, for a jar already in memory. */
export function readZipBuffer(buf: Buffer): Map<string, () => Buffer> {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a zip/jar file');
  const count = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);
  const entries = new Map<string, () => Buffer>();
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOffset = buf.readUInt32LE(ptr + 42);
    const name = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    entries.set(name, () => {
      const lNameLen = buf.readUInt16LE(localOffset + 26);
      const lExtraLen = buf.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + compSize);
      return method === 0 ? Buffer.from(data) : zlib.inflateRawSync(data);
    });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

export interface NewPluginSpec {
  name: string;
  description?: string;
  author?: string;
  version?: string;
  commands?: { name: string; description?: string; permission?: string }[];
  depend?: string[];
  softdepend?: string[];
}

export class PluginDev {
  constructor(private server: ServerManager) {}

  get workspace(): string {
    return path.join(this.server.serverDir, 'plugin-dev');
  }

  private projectDir(name: string): string {
    if (!/^[A-Za-z][A-Za-z0-9_]{1,40}$/.test(name)) throw new Error('Plugin name must be alphanumeric (start with a letter)');
    return path.join(this.workspace, name);
  }

  static packageFor(name: string): string {
    return `com.mcpserver.${name.toLowerCase()}`;
  }

  listProjects(): { name: string; files: string[] }[] {
    if (!fs.existsSync(this.workspace)) return [];
    return fs.readdirSync(this.workspace, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => ({
      name: d.name,
      files: walk(path.join(this.workspace, d.name, 'src')).map((f) => path.relative(path.join(this.workspace, d.name), f).replace(/\\/g, '/'))
    }));
  }

  create(spec: NewPluginSpec, mainSource?: string, mcVersion = '1.21'): string {
    const dir = this.projectDir(spec.name);
    if (fs.existsSync(dir)) throw new Error(`Project ${spec.name} already exists. Use plugin-dev-write to change it.`);
    const pkg = PluginDev.packageFor(spec.name);
    const javaDir = path.join(dir, 'src', 'main', 'java', ...pkg.split('.'));
    const resDir = path.join(dir, 'src', 'main', 'resources');
    fs.mkdirSync(javaDir, { recursive: true });
    fs.mkdirSync(resDir, { recursive: true });

    const commands = spec.commands ?? [];
    const yml = [
      `name: ${spec.name}`,
      `version: '${spec.version ?? '1.0.0'}'`,
      `main: ${pkg}.${spec.name}`,
      ...(atLeast(mcVersion, '1.13') ? [`api-version: '${mcVersion.split('.').slice(0, 2).join('.')}'`] : []),
      `description: ${JSON.stringify(spec.description ?? 'Created with minecraft-mcp-server')}`,
      `author: ${JSON.stringify(spec.author ?? 'minecraft-mcp')}`,
      ...(spec.depend?.length ? [`depend: [${spec.depend.join(', ')}]`] : []),
      ...(spec.softdepend?.length ? [`softdepend: [${spec.softdepend.join(', ')}]`] : []),
      ...(commands.length ? ['commands:', ...commands.flatMap((c) => [
        `  ${c.name}:`,
        `    description: ${JSON.stringify(c.description ?? c.name)}`,
        ...(c.permission ? [`    permission: ${c.permission}`] : [])
      ])] : [])
    ].join('\n') + '\n';
    fs.writeFileSync(path.join(resDir, 'plugin.yml'), yml);
    fs.writeFileSync(path.join(resDir, 'config.yml'), '# Configuration for ' + spec.name + '\nmessages:\n  prefix: "&6[' + spec.name + ']&r "\n');

    const main = mainSource ?? PluginDev.mainTemplate(pkg, spec.name, commands.map((c) => c.name));
    fs.writeFileSync(path.join(javaDir, `${spec.name}.java`), main);
    return `Created plugin project ${spec.name} at plugin-dev/${spec.name} (package ${pkg}). Edit with plugin-dev-write, then plugin-dev-build.`;
  }

  static mainTemplate(pkg: string, name: string, commands: string[]): string {
    const cases = commands.map((c) => `            case "${c.toLowerCase()}" -> {
                sender.sendMessage(color(prefix() + "&aComando /${c} funcionando. Edita ${name}.java para darle lógica."));
                return true;
            }`).join('\n');
    return `package ${pkg};

import org.bukkit.ChatColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.plugin.java.JavaPlugin;

public final class ${name} extends JavaPlugin implements Listener {

    @Override
    public void onEnable() {
        saveDefaultConfig();
        getServer().getPluginManager().registerEvents(this, this);
        getLogger().info("${name} enabled");
    }

    @Override
    public void onDisable() {
        getLogger().info("${name} disabled");
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        // Example hook: runs when a player joins.
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        switch (command.getName().toLowerCase()) {
${cases || '            // no commands declared'}
        }
        return false;
    }

    private String prefix() {
        return getConfig().getString("messages.prefix", "");
    }

    @SuppressWarnings("deprecation")
    static String color(String s) {
        return ChatColor.translateAlternateColorCodes('&', s);
    }
}
`;
  }

  private projectFile(project: string, file: string): string {
    const dir = this.projectDir(project);
    const full = path.resolve(dir, file);
    if (!full.startsWith(path.resolve(dir) + path.sep)) throw new Error('File must be inside the project');
    return full;
  }

  /** Shorthand: "Main.java" or "listeners/Foo.java" resolve inside the plugin package; anything starting with src/ is literal. */
  private resolveSource(project: string, file: string): string {
    const norm = file.replace(/\\/g, '/');
    if (norm.startsWith('src/')) return this.projectFile(project, norm);
    if (norm.endsWith('.java')) {
      return this.projectFile(project, path.join('src/main/java', ...PluginDev.packageFor(project).split('.'), norm));
    }
    return this.projectFile(project, path.join('src/main/resources', norm));
  }

  write(project: string, file: string, content: string): string {
    const full = this.resolveSource(project, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
    return `Wrote ${path.relative(this.projectDir(project), full).replace(/\\/g, '/')}`;
  }

  read(project: string, file: string): string {
    return fs.readFileSync(this.resolveSource(project, file), 'utf8');
  }

  private classpath(exclude: string): string[] {
    const dir = this.server.serverDir;
    const jars = [
      ...walk(path.join(dir, 'versions')),
      ...walk(path.join(dir, 'libraries')),
      ...walk(path.join(dir, 'plugins')).filter((f) => path.dirname(f) === path.join(dir, 'plugins'))
    ].filter((f) => f.endsWith('.jar') && path.basename(f).toLowerCase() !== exclude.toLowerCase());
    if (!jars.some((j) => /paper|bukkit/i.test(path.basename(j)))) {
      throw new Error('Paper libraries not found. Install and start the server once (it extracts versions/ and libraries/) before building plugins.');
    }
    return jars;
  }

  private jdkTool(tool: 'javac' | 'jar', mcVersion?: string): string {
    const java = this.server.findJava(mcVersion);
    if (java === 'java') return tool;
    const exe = path.join(path.dirname(java), process.platform === 'win32' ? `${tool}.exe` : tool);
    if (!fs.existsSync(exe)) throw new Error(`${tool} not found next to ${java}. Install a full JDK (not just a JRE).`);
    return exe;
  }

  /** Compile + package + copy to plugins/. Returns compiler output on failure. */
  async build(project: string, install = true): Promise<{ ok: boolean; output: string; jar?: string }> {
    const dir = this.projectDir(project);
    if (!fs.existsSync(dir)) throw new Error(`No project ${project}`);
    const sources = walk(path.join(dir, 'src', 'main', 'java')).filter((f) => f.endsWith('.java'));
    if (sources.length === 0) throw new Error('No .java sources');
    const out = path.join(dir, 'build');
    const classes = path.join(out, 'classes');
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(classes, { recursive: true });

    const mc = await this.server.mcVersion();
    const release = String(Math.max(ServerManager.requiredJava(mc), 8));
    const jarName = `${project}.jar`;
    const cp = this.classpath(jarName);
    const argfile = path.join(out, 'javac.args');
    const q = (s: string) => `"${s.replace(/\\/g, '/')}"`;
    fs.writeFileSync(argfile, [
      '-encoding', 'UTF-8', '--release', release, '-nowarn', '-proc:none',
      '-cp', q(cp.join(path.delimiter)),
      '-d', q(classes),
      ...sources.map(q)
    ].join('\n'));

    try {
      await run(this.jdkTool('javac', mc), [`@${argfile}`], { cwd: dir, maxBuffer: 16 * 1024 * 1024 });
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message: string };
      const text = `${e.stdout ?? ''}${e.stderr ?? ''}` || e.message;
      return { ok: false, output: text.replace(new RegExp(dir.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'), 'g'), '').slice(0, 20000) };
    }

    const jarPath = path.join(out, jarName);
    const resources = path.join(dir, 'src', 'main', 'resources');
    await run(this.jdkTool('jar', mc), ['cf', jarPath, '-C', classes, '.', ...(fs.existsSync(resources) ? ['-C', resources, '.'] : [])], { cwd: dir });

    if (install) {
      fs.mkdirSync(this.server.pluginsDir, { recursive: true });
      fs.copyFileSync(jarPath, path.join(this.server.pluginsDir, jarName));
    }
    return { ok: true, output: `Compiled ${sources.length} source file(s).`, jar: install ? `plugins/${jarName}` : path.relative(this.server.serverDir, jarPath) };
  }

  /** Inspect any plugin jar in plugins/: plugin.yml / paper-plugin.yml, config files, class list. */
  inspectJar(file: string, entry?: string): string {
    const full = this.server.resolveInside(path.join('plugins', path.basename(file)));
    const zip = readZip(full);
    if (entry) {
      const get = zip.get(entry);
      if (!get) throw new Error(`Entry ${entry} not in jar`);
      if (entry.endsWith('.class')) throw new Error('Class files are binary; read .yml/.json/.properties/.txt resources instead');
      return get().toString('utf8').slice(0, 60000);
    }
    const desc = ['paper-plugin.yml', 'plugin.yml'].map((n) => zip.get(n)).find(Boolean);
    const names = [...zip.keys()];
    const resources = names.filter((n) => !n.endsWith('/') && !n.endsWith('.class') && !n.startsWith('META-INF/'));
    const classes = names.filter((n) => n.endsWith('.class'));
    return [
      desc ? `--- descriptor ---\n${desc().toString('utf8')}` : '(no plugin.yml)',
      `--- resources (${resources.length}) ---\n${resources.slice(0, 80).join('\n')}`,
      `--- classes: ${classes.length} (top packages: ${[...new Set(classes.map((c) => c.split('/').slice(0, 3).join('.')))].slice(0, 10).join(', ')})`
    ].join('\n\n');
  }

  /** Copy a third-party plugin's resources (configs, messages) into a new editable project skeleton isn't possible without sources;
   *  instead extend it: create an addon plugin that depends on it. */
  createAddon(target: string, name: string, mcVersion?: string): string {
    return this.create({ name, description: `Addon for ${target}`, softdepend: [target] }, undefined, mcVersion);
  }
}
