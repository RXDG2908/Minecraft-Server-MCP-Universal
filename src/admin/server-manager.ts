import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { RconClient } from './rcon.js';
import { Syntax } from './syntax.js';
import { availableVersions, atLeast } from './knowledge.js';

export const USER_AGENT = 'minecraft-mcp-server/2.1 (+https://github.com/yuniko-software/minecraft-mcp-server)';

export interface ServerManagerOptions {
  serverDir: string;
  javaPath?: string;
  memory: string;
  rconHost: string;
  /** Overrides for remote servers (no local server.properties needed). */
  rconPort?: number;
  rconPassword?: string;
  /** Force the Minecraft version (useful for remote/vanilla servers). Otherwise auto-detected. */
  mcVersion?: string;
}

export interface LogLine {
  seq: number;
  time: number;
  line: string;
}

export type ServerEvent =
  | { type: 'join'; player: string }
  | { type: 'leave'; player: string }
  | { type: 'chat'; player: string; message: string }
  | { type: 'death'; player: string; message: string }
  | { type: 'advancement'; player: string; advancement: string }
  | { type: 'log'; line: string }
  | { type: 'started' }
  | { type: 'stopped' };

const MAX_LOG_LINES = 2000;

const DEATH_RE = new RegExp('^([A-Za-z0-9_]{1,16}) (?:' + [
  'was (?:slain|shot|killed|blown up|fireballed|pummeled|squashed|squished|impaled|stung|poked|pricked|struck by lightning|burnt|frozen|skewered|obliterated|doomed|roasted|sniped|spitballed|stabbed)',
  'drowned', 'died', 'blew up', 'burned to death', 'hit the ground too hard', 'fell ', 'experienced kinetic energy',
  'went up in flames', 'went off with a bang', 'walked into', 'tried to swim in lava', 'starved to death', 'suffocated',
  'discovered the floor was lava', 'froze to death', 'withered away', 'left the confines', 'didn\'t want to live',
  'was squashed', 'was killed'
].join('|') + ')');

/** Parses and rewrites a server.properties file while keeping comments and order. */
export class PropertiesFile {
  static read(file: string): Map<string, string> {
    const map = new Map<string, string>();
    if (!fs.existsSync(file)) return map;
    for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx < 0) continue;
      map.set(line.slice(0, idx).trim(), PropertiesFile.unescape(line.slice(idx + 1)));
    }
    return map;
  }

  static write(file: string, updates: Record<string, string>): void {
    const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : ['#Minecraft server properties'];
    const remaining = new Map(Object.entries(updates));
    const out = lines.map((raw) => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) return raw;
      const idx = line.indexOf('=');
      if (idx < 0) return raw;
      const key = line.slice(0, idx).trim();
      if (!remaining.has(key)) return raw;
      const value = remaining.get(key)!;
      remaining.delete(key);
      return `${key}=${PropertiesFile.escape(value)}`;
    });
    while (out.length && out[out.length - 1] === '') out.pop();
    for (const [key, value] of remaining) out.push(`${key}=${PropertiesFile.escape(value)}`);
    fs.writeFileSync(file, out.join('\n') + '\n', 'utf8');
  }

  private static escape(value: string): string {
    // Java properties files are ISO-8859-1: escape anything outside ASCII.
    return value.replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  }

  private static unescape(value: string): string {
    return value.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\(.)/g, '$1');
  }
}

export class ServerManager extends EventEmitter {
  readonly rcon: RconClient;
  private logLines: LogLine[] = [];
  private logOffset = -1;
  private logTimer: ReturnType<typeof setInterval> | null = null;
  private partial = '';
  private wasRunning = false;
  private logSeq = 0;
  private cachedVersion?: string;

  constructor(private options: ServerManagerOptions) {
    super();
    this.rcon = new RconClient(options.rconHost, 25575, '');
  }

  get serverDir(): string {
    return this.options.serverDir;
  }

  get propertiesPath(): string {
    return path.join(this.serverDir, 'server.properties');
  }

  get pluginsDir(): string {
    return path.join(this.serverDir, 'plugins');
  }

  /** Resolve a path inside the server directory, refusing to escape it. */
  resolveInside(relative: string): string {
    const full = path.resolve(this.serverDir, relative);
    const root = path.resolve(this.serverDir);
    if (full !== root && !full.startsWith(root + path.sep)) {
      throw new Error(`Path "${relative}" is outside the server directory`);
    }
    return full;
  }

  isInstalled(): boolean {
    return fs.existsSync(path.join(this.serverDir, 'server.jar'));
  }

  readProperties(): Map<string, string> {
    return PropertiesFile.read(this.propertiesPath);
  }

  writeProperties(updates: Record<string, string>): void {
    fs.mkdirSync(this.serverDir, { recursive: true });
    PropertiesFile.write(this.propertiesPath, updates);
  }

  /** Run a console command over RCON. */
  /** Minecraft version of the managed server: override > Paper version_history.json > `version` over RCON > latest known. */
  async mcVersion(): Promise<string> {
    if (this.options.mcVersion) return this.options.mcVersion;
    const file = path.join(this.serverDir, 'version_history.json');
    if (fs.existsSync(file)) {
      try {
        const m = (JSON.parse(fs.readFileSync(file, 'utf8')) as { currentVersion?: string }).currentVersion?.match(/MC: ([0-9.]+)/);
        if (m) return (this.cachedVersion = m[1]);
      } catch {
        // ignore
      }
    }
    if (this.cachedVersion) return this.cachedVersion;
    try {
      const out = (await this.command('version')).replace(/§./g, '');
      const m = out.match(/MC: ([0-9][0-9.]*)/) ?? out.match(/\b(1\.\d+(?:\.\d+)?|2\d\.\d+(?:\.\d+)?)\b/);
      if (m) return (this.cachedVersion = m[1]);
    } catch {
      // not reachable
    }
    const known = availableVersions();
    return known[known.length - 1] ?? '1.21.11';
  }

  async syntax(): Promise<Syntax> {
    return new Syntax(await this.mcVersion());
  }

  get isRemote(): boolean {
    return !!this.options.rconPassword;
  }

  async command(cmd: string): Promise<string> {
    const body = cmd.replace(/^\//, '');
    if (Buffer.byteLength(body, 'utf8') > RconClient.MAX_COMMAND_BYTES && !this.isRemote) {
      return this.longCommand(body);
    }
    return this.rconCommand(body);
  }

  /**
   * RCON refuses commands over 1446 bytes (long tellraw/summon/give with components).
   * On a local server with McpBridge, write the command to the plugin's queue folder and
   * let the plugin run it as console, returning the captured output.
   */
  private async longCommand(body: string): Promise<string> {
    const jar = path.join(this.serverDir, 'plugins', 'McpBridge.jar');
    if (!fs.existsSync(jar)) {
      throw new Error(`Command is ${Buffer.byteLength(body, 'utf8')} bytes but RCON accepts at most ${RconClient.MAX_COMMAND_BYTES}. Run bridge-install so long commands go through the McpBridge plugin, or shorten it.`);
    }
    const queue = path.join(this.serverDir, 'plugins', 'McpBridge', 'queue');
    fs.mkdirSync(queue, { recursive: true });
    const id = crypto.randomUUID();
    const file = path.join(queue, `${id}.cmd`);
    fs.writeFileSync(file, body, 'utf8');
    const log = path.join(this.serverDir, 'logs', 'latest.log');
    const start = fs.existsSync(log) ? fs.statSync(log).size : 0;
    try {
      const out = await this.rconCommand(`mcpbridge exec ${id}`);
      if (/unknown subcommand/i.test(out)) throw new Error('McpBridge is too old for long commands: run bridge-install to update it.');
      if (!/exec ok/.test(out)) throw new Error(out || 'McpBridge exec failed');
      // The plugin runs it as console; console feedback lands in latest.log.
      await new Promise((r) => setTimeout(r, 400));
      let feedback = '';
      if (fs.existsSync(log) && fs.statSync(log).size > start) {
        const fd = fs.openSync(log, 'r');
        const buf = Buffer.alloc(fs.statSync(log).size - start);
        fs.readSync(fd, buf, 0, buf.length, start);
        fs.closeSync(fd);
        feedback = buf.toString('utf8').split(/\r?\n/)
          .filter((l) => l && !/RCON (Client|Listener)/.test(l))
          .map((l) => l.replace(/^\[[\d:]+\] \[[^\]]+\/\w+\]: /, ''))
          .join('\n');
      }
      return feedback;
    } finally {
      fs.rmSync(file, { force: true });
    }
  }

  private async rconCommand(cmd: string): Promise<string> {
    if (this.options.rconPassword) {
      this.rcon.setCredentials(this.options.rconHost, this.options.rconPort ?? 25575, this.options.rconPassword);
      return this.rcon.send(cmd);
    }
    const props = this.readProperties();
    if (props.get('enable-rcon') !== 'true') {
      throw new Error('RCON is disabled in server.properties. Use server-properties to set enable-rcon=true, then restart.');
    }
    this.rcon.setCredentials(
      this.options.rconHost,
      parseInt(props.get('rcon.port') ?? '25575', 10),
      props.get('rcon.password') ?? ''
    );
    return this.rcon.send(cmd);
  }

  async isRunning(): Promise<boolean> {
    try {
      await this.command('list');
      return true;
    } catch {
      return false;
    }
  }

  /** Minimum Java major version a Minecraft version needs. */
  static requiredJava(mc: string): number {
    if (atLeast(mc, '26.1')) return 25;
    if (atLeast(mc, '1.20.5')) return 21;
    if (atLeast(mc, '1.18')) return 17;
    if (atLeast(mc, '1.17')) return 16;
    return 8;
  }

  /** All installed JDKs/JREs found in the usual places, with their major version. */
  listJavas(): { path: string; major: number }[] {
    const found: { path: string; major: number }[] = [];
    const exe = process.platform === 'win32' ? 'java.exe' : 'java';
    const add = (p: string, hint?: string) => {
      if (!fs.existsSync(p) || found.some((f) => f.path === p)) return;
      const m = (hint ?? p).match(/(?:jdk|jre|zulu|temurin|openjdk)[^0-9]*?(1\.8|\d{1,2})[.\-_]/i) ?? (hint ?? p).match(/[\\/-](\d{2})[.\\/]/);
      const major = m ? (m[1] === '1.8' ? 8 : parseInt(m[1], 10)) : 0;
      found.push({ path: p, major });
    };
    if (this.options.javaPath) add(this.options.javaPath);
    if (process.env.JAVA_HOME) add(path.join(process.env.JAVA_HOME, 'bin', exe));
    const bases = process.platform === 'win32'
      ? ['C:\\Program Files\\Microsoft', 'C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Java', 'C:\\Program Files\\Zulu', 'C:\\Program Files\\BellSoft']
      : ['/usr/lib/jvm', '/Library/Java/JavaVirtualMachines'];
    for (const base of bases) {
      if (!fs.existsSync(base)) continue;
      for (const d of fs.readdirSync(base)) {
        if (!/jdk|jre|zulu|java|openjdk|temurin/i.test(d)) continue;
        add(path.join(base, d, 'bin', exe), d);
        add(path.join(base, d, 'Contents', 'Home', 'bin', exe), d);
      }
    }
    return found;
  }

  /** Minimum Java major chosen for this server (file <server>/.mcp-java), e.g. 25 for plugins built for Java 25. 0 = none. */
  javaPreference(): number {
    try { return parseInt(fs.readFileSync(path.join(this.serverDir, '.mcp-java'), 'utf8').trim(), 10) || 0; } catch { return 0; }
  }

  setJavaPreference(major: number): void {
    const f = path.join(this.serverDir, '.mcp-java');
    if (major > 0) fs.writeFileSync(f, `${major}\n`); else fs.rmSync(f, { force: true });
  }

  /** Pick the lowest installed Java that satisfies the version (most compatible), else the newest. */
  findJava(mcVersion?: string): string {
    if (this.options.javaPath && fs.existsSync(this.options.javaPath)) return this.options.javaPath;
    const javas = this.listJavas().filter((j) => j.major > 0).sort((a, b) => a.major - b.major);
    const need = Math.max(mcVersion ? ServerManager.requiredJava(mcVersion) : 0, this.javaPreference());
    const ok = javas.filter((j) => j.major >= need);
    // Very old servers (< 1.17) dislike modern Java: prefer the lowest one that is >= 8.
    const pick = need ? ok[0] : javas[javas.length - 1];
    if (pick) return pick.path;
    if (javas.length && need) {
      throw new Error(`Minecraft ${mcVersion} needs Java ${need}+, found only: ${javas.map((j) => j.major).join(', ')}. Install it (e.g. winget install Microsoft.OpenJDK.${need === 8 ? 17 : need}).`);
    }
    try {
      execFileSync('java', ['-version'], { stdio: 'ignore' });
      return 'java';
    } catch {
      throw new Error('Java not found. Install a JDK (e.g. `winget install Microsoft.OpenJDK.21`) or pass --java <path>.');
    }
  }

  /** Download a Paper build from the official PaperMC Fill API and prepare the folder. */
  async install(params: {
    version: string;
    acceptEula: boolean;
    motd?: string;
    port?: number;
    onlineMode?: boolean;
    maxPlayers?: number;
  }): Promise<string> {
    if (!params.acceptEula) {
      throw new Error('You must accept the Minecraft EULA (https://aka.ms/MinecraftEULA) to install a server. Ask the user, then pass acceptEula=true.');
    }
    fs.mkdirSync(this.serverDir, { recursive: true });

    const res = await fetch(`https://fill.papermc.io/v3/projects/paper/versions/${encodeURIComponent(params.version)}/builds/latest`, {
      headers: { 'User-Agent': USER_AGENT }
    });
    if (!res.ok) throw new Error(`PaperMC API returned ${res.status} for version ${params.version}`);
    const build = await res.json() as {
      id: number;
      downloads: Record<string, { name: string; url: string; checksums: { sha256: string } }>;
    };
    const dl = build.downloads['server:default'];
    if (!dl) throw new Error('No server download found for that build');

    const jarRes = await fetch(dl.url, { headers: { 'User-Agent': USER_AGENT } });
    if (!jarRes.ok) throw new Error(`Download failed: ${jarRes.status}`);
    const bytes = Buffer.from(await jarRes.arrayBuffer());
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha !== dl.checksums.sha256) throw new Error('Checksum mismatch on downloaded Paper jar');
    fs.writeFileSync(path.join(this.serverDir, 'server.jar'), bytes);

    fs.writeFileSync(path.join(this.serverDir, 'eula.txt'), '# Accepted via minecraft-mcp-server\neula=true\n');

    const props = this.readProperties();
    const updates: Record<string, string> = {
      'enable-rcon': 'true',
      'rcon.port': props.get('rcon.port') ?? '25575',
      'rcon.password': props.get('rcon.password') || crypto.randomBytes(18).toString('base64url'),
      'broadcast-rcon-to-ops': 'false'
    };
    if (params.motd !== undefined) updates['motd'] = params.motd.replace(/&([0-9a-fk-or])/gi, '§$1');
    if (params.port !== undefined) updates['server-port'] = String(params.port);
    if (params.onlineMode !== undefined) updates['online-mode'] = String(params.onlineMode);
    if (params.maxPlayers !== undefined) updates['max-players'] = String(params.maxPlayers);
    this.writeProperties(updates);
    fs.mkdirSync(this.pluginsDir, { recursive: true });

    return `Installed ${dl.name} (Paper ${params.version} build ${build.id}) in ${this.serverDir}. RCON enabled on port ${updates['rcon.port']}.`;
  }

  /** Start the server as a detached process so it survives MCP restarts. Console output goes to logs/latest.log. */
  async start(): Promise<string> {
    if (!this.isInstalled()) throw new Error('Server is not installed. Use server-install first.');
    if (await this.isRunning()) return 'Server is already running.';

    const java = this.findJava(await this.mcVersion());
    const args = [
      `-Xms${this.options.memory}`, `-Xmx${this.options.memory}`,
      '-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200',
      '-Dfile.encoding=UTF-8',
      '-jar', 'server.jar', '--nogui'
    ];
    const child = spawn(java, args, {
      cwd: this.serverDir,
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();
    if (child.pid) fs.writeFileSync(path.join(this.serverDir, '.server.pid'), String(child.pid));

    // Start reading latest.log from the beginning of the new file.
    this.logOffset = 0;
    this.partial = '';

    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2000));
      if (child.exitCode !== null) throw new Error(`Java exited with code ${child.exitCode}. Check server-logs.`);
      if (await this.isRunning()) {
        this.wasRunning = true;
        this.emit('event', { type: 'started' } satisfies ServerEvent);
        return `Server started (pid ${child.pid}). RCON is up.`;
      }
    }
    return `Server process launched (pid ${child.pid}) but RCON is not answering yet. Check server-logs.`;
  }

  async stop(): Promise<string> {
    if (!(await this.isRunning())) return 'Server is not running.';
    try {
      await this.command('stop');
    } catch {
      // the connection usually drops as the server shuts down
    }
    this.rcon.close();
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      if (!(await this.isRunning())) {
        this.wasRunning = false;
        this.emit('event', { type: 'stopped' } satisfies ServerEvent);
        return 'Server stopped.';
      }
    }
    return 'Stop requested but server still answers RCON after 60s.';
  }

  // ---------- log tailing & events ----------

  startLogWatcher(intervalMs = 700): void {
    if (this.logTimer) return;
    this.logTimer = setInterval(() => this.pollLog(), intervalMs);
    this.logTimer.unref();
  }

  stopLogWatcher(): void {
    if (this.logTimer) clearInterval(this.logTimer);
    this.logTimer = null;
  }

  getLogLines(count: number, filter?: string): string[] {
    this.pollLog();
    let lines = this.logLines.map((l) => l.line);
    if (filter) {
      const f = filter.toLowerCase();
      lines = lines.filter((l) => l.toLowerCase().includes(f));
    }
    if (lines.length === 0) {
      // Nothing captured in memory yet: fall back to reading the file tail.
      const file = path.join(this.serverDir, 'logs', 'latest.log');
      if (fs.existsSync(file)) {
        lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
        if (filter) lines = lines.filter((l) => l.toLowerCase().includes(filter.toLowerCase()));
      }
    }
    return lines.slice(-count);
  }

  private pollLog(): void {
    const file = path.join(this.serverDir, 'logs', 'latest.log');
    let size: number;
    try {
      size = fs.statSync(file).size;
    } catch {
      return;
    }
    if (this.logOffset < 0) {
      // First poll: skip history so we don't replay old joins.
      this.logOffset = size;
      return;
    }
    if (size < this.logOffset) {
      this.logOffset = 0; // log rotated (server restarted)
      this.partial = '';
    }
    if (size === this.logOffset) return;

    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(size - this.logOffset);
      fs.readSync(fd, buf, 0, buf.length, this.logOffset);
      this.logOffset = size;
      const text = this.partial + buf.toString('utf8');
      const parts = text.split(/\r?\n/);
      this.partial = parts.pop() ?? '';
      for (const line of parts) if (line) this.ingestLine(line);
    } finally {
      fs.closeSync(fd);
    }
  }

  private ingestLine(line: string): void {
    this.logLines.push({ seq: ++this.logSeq, time: Date.now(), line });
    if (this.logLines.length > MAX_LOG_LINES) this.logLines.splice(0, this.logLines.length - MAX_LOG_LINES);

    const event = ServerManager.parseEvent(line);
    if (event) this.emit('event', event);
    this.emit('event', { type: 'log', line } satisfies ServerEvent);
  }

  /** Cursor-based incremental log reading: pass the returned cursor next time to get only new lines. */
  getLogSince(cursor: number, filter?: string): { lines: string[]; cursor: number } {
    this.pollLog();
    let lines = this.logLines.filter((l) => l.seq > cursor);
    if (filter) lines = lines.filter((l) => l.line.toLowerCase().includes(filter.toLowerCase()));
    return { lines: lines.map((l) => l.line), cursor: this.logSeq };
  }

  get logCursor(): number {
    this.pollLog();
    return this.logSeq;
  }

  /** Run a command, wait, and return console lines produced meanwhile (plugin output, errors). */
  async commandWithLog(cmd: string, waitMs: number): Promise<{ reply: string; log: string[] }> {
    const start = this.logCursor;
    const reply = await this.command(cmd);
    await new Promise((r) => setTimeout(r, waitMs));
    return { reply, log: this.getLogSince(start).lines };
  }

  /** Player position via /data get entity. */
  async playerPos(player: string): Promise<{ x: number; y: number; z: number }> {
    const out = await this.command((await this.syntax()).posQuery(player));
    const m = out.match(/\[(-?[\d.]+)d, (-?[\d.]+)d, (-?[\d.]+)d\]/);
    if (!m) throw new Error(`Could not read position of ${player}: ${out}`);
    return { x: Math.floor(+m[1]), y: Math.floor(+m[2]), z: Math.floor(+m[3]) };
  }

  /** bsdtar (can write .zip). On Windows use System32's, not Git's GNU tar. */
  static tarPath(): string {
    const sys = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    return process.platform === 'win32' && fs.existsSync(sys) ? sys : 'tar';
  }

  static parseEvent(line: string): ServerEvent | null {
    const msg = line.replace(/^\[[^\]]*\]\s*(\[[^\]]*\]\s*)?:?\s*/, '').replace(/^\[[^\]]*\]:\s*/, '');
    let m = msg.match(/^(?:\[Not Secure\]\s*)?<([A-Za-z0-9_]{1,16})>\s(.*)$/);
    if (m) return { type: 'chat', player: m[1], message: m[2] };
    m = msg.match(/^([A-Za-z0-9_]{1,16}) joined the game$/);
    if (m) return { type: 'join', player: m[1] };
    m = msg.match(/^([A-Za-z0-9_]{1,16}) left the game$/);
    if (m) return { type: 'leave', player: m[1] };
    m = msg.match(/^([A-Za-z0-9_]{1,16}) has (?:made the advancement|completed the challenge|reached the goal) \[(.+)\]$/);
    if (m) return { type: 'advancement', player: m[1], advancement: m[2] };
    m = msg.match(DEATH_RE);
    if (m) return { type: 'death', player: m[1], message: msg };
    return null;
  }

  /** Copy world folders into backups/<name>.zip using the OS tar (bsdtar on Windows 10+). */
  async backup(name?: string): Promise<string> {
    const running = await this.isRunning();
    if (running) {
      await this.command('save-off');
      await this.command('save-all flush');
    }
    try {
      const props = this.readProperties();
      const level = props.get('level-name') ?? 'world';
      const worlds = [level, `${level}_nether`, `${level}_the_end`].filter((w) => fs.existsSync(path.join(this.serverDir, w)));
      if (worlds.length === 0) throw new Error('No world folders found to back up');
      const backupsDir = path.join(this.serverDir, 'backups');
      fs.mkdirSync(backupsDir, { recursive: true });
      const file = `${(name ?? 'backup').replace(/[^A-Za-z0-9_-]/g, '_')}-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`;
      // Copy to a staging folder first: a running server keeps region files open, and tar cannot
      // read them on Windows, while Node opens files in shared mode. session.lock is skipped.
      const staging = path.join(backupsDir, `.staging-${Date.now()}`);
      try {
        for (const w of worlds) {
          fs.cpSync(path.join(this.serverDir, w), path.join(staging, w), {
            recursive: true,
            filter: (src) => path.basename(src) !== 'session.lock'
          });
        }
        execFileSync(ServerManager.tarPath(), ['-a', '-c', '-f', path.join('..', file), ...worlds], { cwd: staging, stdio: 'pipe' });
      } finally {
        fs.rmSync(staging, { recursive: true, force: true });
      }
      const mb = (fs.statSync(path.join(backupsDir, file)).size / 1048576).toFixed(1);
      return `Backup created: backups/${file} (${mb} MB: ${worlds.join(', ')})`;
    } finally {
      if (running) await this.command('save-on');
    }
  }
}
