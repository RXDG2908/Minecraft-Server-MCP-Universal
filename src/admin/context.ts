import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ServerManager, ServerManagerOptions } from './server-manager.js';
import { PluginManager } from './plugin-manager.js';
import { Automation } from './automation.js';
import { BuildRunner } from './build-runner.js';
import { PluginDev } from './plugin-dev.js';
import { Bridge } from './bridge.js';

export interface ServerProfile {
  serverDir: string;
  rconHost?: string;
  rconPort?: number;
  rconPassword?: string;
  memory?: string;
  java?: string;
  version?: string;
}

/** Global config shared by every MCP instance: ~/.minecraft-mcp/profiles.json */
export const GLOBAL_DIR = path.join(os.homedir(), '.minecraft-mcp');
const PROFILES_FILE = path.join(GLOBAL_DIR, 'profiles.json');

export function loadProfiles(): { active?: string; profiles: Record<string, ServerProfile> } {
  try {
    return JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf8'));
  } catch {
    return { profiles: {} };
  }
}

export function saveProfiles(data: { active?: string; profiles: Record<string, ServerProfile> }): void {
  fs.mkdirSync(GLOBAL_DIR, { recursive: true });
  fs.writeFileSync(PROFILES_FILE, JSON.stringify(data, null, 2));
}

/** Holds the managers of the currently selected server; can be switched at runtime. */
export class ServerContext {
  server!: ServerManager;
  plugins!: PluginManager;
  automation!: Automation;
  builder!: BuildRunner;
  dev!: PluginDev;
  bridge!: Bridge;
  profileName = 'default';

  constructor(private defaults: ServerManagerOptions, private log: (level: string, msg: string) => void) {
    this.activate('default', defaults);
  }

  activate(name: string, options: ServerManagerOptions): void {
    if (this.server) {
      this.server.stopLogWatcher();
      this.automation.dispose();
      this.server.rcon.close();
    }
    this.profileName = name;
    this.server = new ServerManager(options);
    this.plugins = new PluginManager(this.server);
    this.automation = new Automation(this.server, this.log);
    this.builder = new BuildRunner(this.server);
    this.dev = new PluginDev(this.server);
    this.bridge = new Bridge(this.server, this.dev);
    this.server.startLogWatcher();
    // If the McpBridge plugin runs the automation in-server, don't run it twice from here.
    const automation = this.automation;
    this.bridge.hasAutomation().then((v) => automation.setDelegated(v)).catch(() => undefined);
  }

  useProfile(name: string): string {
    if (name === 'default') {
      this.activate('default', this.defaults);
    } else {
      const p = loadProfiles().profiles[name];
      if (!p) throw new Error(`Unknown profile "${name}"`);
      this.activate(name, {
        serverDir: p.serverDir,
        rconHost: p.rconHost ?? '127.0.0.1',
        rconPort: p.rconPort,
        rconPassword: p.rconPassword,
        memory: p.memory ?? this.defaults.memory,
        javaPath: p.java ?? this.defaults.javaPath,
        mcVersion: p.version
      });
    }
    const data = loadProfiles();
    data.active = name;
    saveProfiles(data);
    return `Now managing "${name}" (${this.server.serverDir}${this.server.isRemote ? ', remote RCON' : ''})`;
  }
}
