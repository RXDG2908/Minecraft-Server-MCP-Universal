import fs from 'node:fs';
import path from 'node:path';
import { ServerManager, ServerEvent } from './server-manager.js';

export interface EffectSpec {
  effect: string;
  seconds: number;
  amplifier: number;
}

export interface WelcomeConfig {
  enabled: boolean;
  firstJoinOnly: boolean;
  title?: string;
  subtitle?: string;
  actionbar?: string;
  chat: string[];
  broadcast?: string;
  sound?: string;
  effects: EffectSpec[];
  commands: string[];
  firstJoinCommands: string[];
}

export interface RulesConfig {
  enabled: boolean;
  triggers: string[];
  header: string;
  lines: string[];
  showOnFirstJoin: boolean;
}

export interface Announcement {
  id: string;
  intervalMinutes: number;
  message: string;
  title?: string;
  sound?: string;
}

export type TriggerEvent = 'join' | 'first-join' | 'leave' | 'chat' | 'death' | 'advancement' | 'log' | 'interval';

export interface Trigger {
  id: string;
  event: TriggerEvent;
  /** Case-insensitive regex tested against the chat message / death message / advancement / raw log line. Groups -> {1},{2}... */
  match?: string;
  commands: string[];
  cooldownSeconds?: number;
  perPlayer?: boolean;
  intervalMinutes?: number;
  enabled: boolean;
  description?: string;
}

export interface ChatFilterConfig {
  enabled: boolean;
  words: string[];
  warnMessage: string;
  maxWarnings: number;
  action: 'kick' | 'ban' | 'none';
  actionReason: string;
}

export interface AutomationConfig {
  welcome: WelcomeConfig;
  goodbye?: string;
  rules: RulesConfig;
  chatCommands: Record<string, string[]>;
  announcements: Announcement[];
  triggers: Trigger[];
  chatFilter: ChatFilterConfig;
  notes: Record<string, string>;
  seenPlayers: string[];
}

const DEFAULT_CONFIG: AutomationConfig = {
  welcome: {
    enabled: false,
    firstJoinOnly: false,
    chat: [],
    effects: [],
    commands: [],
    firstJoinCommands: []
  },
  rules: {
    enabled: false,
    triggers: ['!reglas', '!rules'],
    header: '&6&l=== Reglas del servidor ===',
    lines: [],
    showOnFirstJoin: true
  },
  chatCommands: {},
  announcements: [],
  triggers: [],
  chatFilter: {
    enabled: false,
    words: [],
    warnMessage: '&c{player}, cuida tu lenguaje. Advertencia {count}/{max}.',
    maxWarnings: 3,
    action: 'kick',
    actionReason: 'Lenguaje inapropiado'
  },
  notes: {},
  seenPlayers: []
};

/** Converts &-color codes to § codes (Minecraft legacy formatting) and fills placeholders. */
export function formatText(text: string, vars: Record<string, string> = {}): string {
  let out = text.replace(/\{(\w+)\}/g, (m, key) => (key in vars ? vars[key] : m));
  out = out.replace(/&([0-9a-fk-orA-FK-OR])/g, '§$1');
  return out;
}

/** JSON text component for tellraw/title, supporting &-codes and placeholders. */
export function component(text: string, vars: Record<string, string> = {}): string {
  return JSON.stringify({ text: formatText(text, vars) });
}

export class Automation {
  private config: AutomationConfig;
  private timers = new Map<string, ReturnType<typeof setInterval>>();
  private cooldowns = new Map<string, number>();
  /** When McpBridge runs the engine inside the server, this process only handles "log" triggers. */
  private delegated = false;
  private warnings = new Map<string, number>();
  private listener = (e: ServerEvent) => {
    this.handle(e).catch((err) => this.log('error', `Automation error: ${err instanceof Error ? err.message : err}`));
  };

  constructor(private server: ServerManager, private log: (level: string, msg: string) => void) {
    this.config = this.load();
    server.on('event', this.listener);
    this.scheduleAnnouncements();
  }

  private get file(): string {
    return path.join(this.server.serverDir, 'mcp-automation.json');
  }

  private load(): AutomationConfig {
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<AutomationConfig>;
      return {
        ...DEFAULT_CONFIG,
        ...data,
        welcome: { ...DEFAULT_CONFIG.welcome, ...data.welcome },
        rules: { ...DEFAULT_CONFIG.rules, ...data.rules },
        chatFilter: { ...DEFAULT_CONFIG.chatFilter, ...data.chatFilter },
        triggers: data.triggers ?? [],
        notes: data.notes ?? {}
      };
    } catch {
      return structuredClone(DEFAULT_CONFIG);
    }
  }

  save(): void {
    fs.mkdirSync(this.server.serverDir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.config, null, 2), 'utf8');
  }

  /** Hand the events to the McpBridge plugin (true) or run them here (false). */
  setDelegated(value: boolean): void {
    if (value === this.delegated) return;
    this.delegated = value;
    this.scheduleAnnouncements();
    this.log('info', value ? 'Automation runs inside the server (McpBridge, 24/7)' : 'Automation runs in this MCP process');
  }

  get isDelegated(): boolean {
    return this.delegated;
  }

  get(): AutomationConfig {
    return this.config;
  }

  setWelcome(patch: Partial<WelcomeConfig>): WelcomeConfig {
    this.config.welcome = { ...this.config.welcome, ...patch };
    this.save();
    return this.config.welcome;
  }

  setGoodbye(message: string | undefined): void {
    this.config.goodbye = message;
    this.save();
  }

  setRules(patch: Partial<RulesConfig>): RulesConfig {
    this.config.rules = { ...this.config.rules, ...patch };
    this.save();
    return this.config.rules;
  }

  setChatCommand(trigger: string, lines: string[] | null): void {
    const key = trigger.toLowerCase();
    if (lines === null) delete this.config.chatCommands[key];
    else this.config.chatCommands[key] = lines;
    this.save();
  }

  addAnnouncement(a: Announcement): void {
    this.config.announcements = this.config.announcements.filter((x) => x.id !== a.id);
    this.config.announcements.push(a);
    this.save();
    this.scheduleAnnouncements();
  }

  removeAnnouncement(id: string): boolean {
    const before = this.config.announcements.length;
    this.config.announcements = this.config.announcements.filter((x) => x.id !== id);
    this.save();
    this.scheduleAnnouncements();
    return this.config.announcements.length < before;
  }

  dispose(): void {
    this.server.off('event', this.listener);
    for (const t of this.timers.values()) clearInterval(t);
    this.timers.clear();
  }

  // ----- triggers / custom rules -----

  setTrigger(t: Trigger): void {
    if (t.match) new RegExp(t.match, 'i'); // validate
    this.config.triggers = this.config.triggers.filter((x) => x.id !== t.id);
    this.config.triggers.push(t);
    this.save();
    this.scheduleAnnouncements();
  }

  removeTrigger(id: string): boolean {
    const before = this.config.triggers.length;
    this.config.triggers = this.config.triggers.filter((x) => x.id !== id);
    this.save();
    this.scheduleAnnouncements();
    return this.config.triggers.length < before;
  }

  setChatFilter(patch: Partial<ChatFilterConfig>): ChatFilterConfig {
    this.config.chatFilter = { ...this.config.chatFilter, ...patch };
    this.save();
    return this.config.chatFilter;
  }

  setNote(key: string, value: string | null): void {
    if (value === null) delete this.config.notes[key];
    else this.config.notes[key] = value;
    this.save();
  }

  private async fireTriggers(event: TriggerEvent, text: string, vars: Record<string, string>): Promise<void> {
    for (const t of this.config.triggers) {
      if (!t.enabled || t.event !== event) continue;
      let groups: string[] = [];
      if (t.match) {
        const m = text.match(new RegExp(t.match, 'i'));
        if (!m) continue;
        groups = m.slice(1).map((g) => g ?? '');
      }
      if (t.cooldownSeconds) {
        const key = t.perPlayer && vars.player ? `${t.id}:${vars.player}` : t.id;
        const now = Date.now();
        if ((this.cooldowns.get(key) ?? 0) > now) continue;
        this.cooldowns.set(key, now + t.cooldownSeconds * 1000);
      }
      const all: Record<string, string> = { ...vars };
      groups.forEach((g, i) => { all[String(i + 1)] = g.replace(/[^\w .,:!?#@-]/g, ''); });
      for (const c of t.commands) {
        await this.server.command(formatText(c, all)).catch((err) => this.log('error', `Trigger ${t.id}: ${err.message}`));
      }
    }
  }

  private async checkChatFilter(player: string, message: string): Promise<boolean> {
    const f = this.config.chatFilter;
    if (!f.enabled || f.words.length === 0) return false;
    const norm = message.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!f.words.some((w) => new RegExp(`(^|\\W)${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\W|$)`).test(norm))) return false;
    const count = (this.warnings.get(player) ?? 0) + 1;
    this.warnings.set(player, count);
    const vars = { player, count: String(count), max: String(f.maxWarnings) };
    if (count >= f.maxWarnings && f.action !== 'none') {
      this.warnings.delete(player);
      await this.server.command(`${f.action} ${player} ${formatText(f.actionReason, vars).replace(/§./g, '')}`);
    } else {
      await this.server.command(`tellraw ${player} ${component(f.warnMessage, vars)}`);
    }
    return true;
  }

  private scheduleAnnouncements(): void {
    for (const t of this.timers.values()) clearInterval(t);
    this.timers.clear();
    if (this.delegated) return;
    for (const t of this.config.triggers) {
      if (!t.enabled || t.event !== 'interval') continue;
      const timer = setInterval(() => {
        this.fireTriggers('interval', '', {}).catch(() => undefined);
      }, Math.max(1, t.intervalMinutes ?? 10) * 60_000);
      timer.unref();
      this.timers.set(`trigger:${t.id}`, timer);
    }
    for (const a of this.config.announcements) {
      const ms = Math.max(1, a.intervalMinutes) * 60_000;
      const timer = setInterval(() => {
        this.announce(a).catch(() => undefined);
      }, ms);
      timer.unref();
      this.timers.set(a.id, timer);
    }
  }

  async announce(a: Pick<Announcement, 'message' | 'title' | 'sound'>): Promise<void> {
    await this.server.command(`tellraw @a ${component(a.message)}`);
    if (a.title) await this.server.command(`title @a title ${component(a.title)}`);
    if (a.sound) {
      const sx = await this.server.syntax();
      await this.server.command(sx.asAt('@a', sx.playsoundAtSelf(a.sound)));
    }
  }

  async sendRules(target: string): Promise<void> {
    const r = this.config.rules;
    if (r.lines.length === 0) return;
    await this.server.command(`tellraw ${target} ${component(r.header)}`);
    for (let i = 0; i < r.lines.length; i++) {
      await this.server.command(`tellraw ${target} ${component(`&e${i + 1}. &f${r.lines[i]}`)}`);
    }
  }

  /** Run the welcome sequence for a player (used on join and for previews). */
  async runWelcome(player: string, firstJoin: boolean): Promise<void> {
    const w = this.config.welcome;
    const online = await this.server.command('list').then((r) => r.match(/There are (\d+)/)?.[1] ?? '?').catch(() => '?');
    const vars = { player, online };

    if (w.title || w.subtitle) {
      await this.server.command(`title ${player} times 10 70 20`);
      if (w.subtitle) await this.server.command(`title ${player} subtitle ${component(w.subtitle, vars)}`);
      await this.server.command(`title ${player} title ${component(w.title ?? '', vars)}`);
    }
    if (w.actionbar) await this.server.command(`title ${player} actionbar ${component(w.actionbar, vars)}`);
    for (const line of w.chat) await this.server.command(`tellraw ${player} ${component(line, vars)}`);
    if (w.broadcast) await this.server.command(`tellraw @a[name=!${player}] ${component(w.broadcast, vars)}`);
    const sx = await this.server.syntax();
    if (w.sound) await this.server.command(sx.asAt(player, sx.playsoundAtSelf(w.sound)));
    for (const e of w.effects) await this.server.command(sx.effectGive(player, e.effect, e.seconds, e.amplifier, true));
    for (const c of w.commands) await this.server.command(formatText(c, vars));
    if (firstJoin) for (const c of w.firstJoinCommands) await this.server.command(formatText(c, vars));
  }

  private async handle(e: ServerEvent): Promise<void> {
    if (e.type === 'log') {
      if (/McpBridge ready \(automation/.test(e.line)) this.setDelegated(true);
      else if (/Disabling McpBridge/.test(e.line) || /Stopping (the )?server/i.test(e.line)) this.setDelegated(false);
    }
    if (this.delegated && e.type !== 'log') return;
    if (e.type === 'join') {
      const firstJoin = !this.config.seenPlayers.includes(e.player);
      if (firstJoin) {
        this.config.seenPlayers.push(e.player);
        this.save();
      }
      // Give the client a moment to finish loading before sending titles.
      await new Promise((r) => setTimeout(r, 1500));
      const w = this.config.welcome;
      if (w.enabled && (!w.firstJoinOnly || firstJoin)) await this.runWelcome(e.player, firstJoin);
      if (this.config.rules.enabled && this.config.rules.showOnFirstJoin && firstJoin) await this.sendRules(e.player);
      await this.fireTriggers('join', e.player, { player: e.player });
      if (firstJoin) await this.fireTriggers('first-join', e.player, { player: e.player });
    } else if (e.type === 'leave') {
      if (this.config.goodbye) await this.server.command(`tellraw @a ${component(this.config.goodbye, { player: e.player })}`);
      await this.fireTriggers('leave', e.player, { player: e.player });
    } else if (e.type === 'death') {
      await this.fireTriggers('death', e.message, { player: e.player, message: e.message });
    } else if (e.type === 'advancement') {
      await this.fireTriggers('advancement', e.advancement, { player: e.player, advancement: e.advancement });
    } else if (e.type === 'log') {
      if (this.config.triggers.some((t) => t.enabled && t.event === 'log')) await this.fireTriggers('log', e.line, { line: e.line });
    } else if (e.type === 'chat') {
      if (await this.checkChatFilter(e.player, e.message)) return;
      await this.fireTriggers('chat', e.message, { player: e.player, message: e.message.replace(/[^\w .,:!?#@-]/g, '') });
      const trigger = e.message.trim().split(/\s+/)[0].toLowerCase();
      if (this.config.rules.enabled && this.config.rules.triggers.map((t) => t.toLowerCase()).includes(trigger)) {
        await this.sendRules(e.player);
        return;
      }
      const lines = this.config.chatCommands[trigger];
      if (lines) for (const l of lines) await this.server.command(`tellraw ${e.player} ${component(l, { player: e.player })}`);
    }
  }
}
