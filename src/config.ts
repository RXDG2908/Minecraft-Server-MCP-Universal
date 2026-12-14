import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';

export interface ServerConfig {
  host: string;
  port: number;
  username: string;
  auth: 'offline' | 'microsoft';
  version?: string;
  serverDir?: string;
  java?: string;
  memory: string;
  rconHost: string;
  rconPort?: number;
  rconPassword?: string;
  mcVersion?: string;
  bot: boolean;
  admin: boolean;
}

export function parseConfig(): ServerConfig {
  return yargs(hideBin(process.argv))
    .option('host', {
      type: 'string',
      description: 'Minecraft server host',
      default: 'localhost'
    })
    .option('port', {
      type: 'number',
      description: 'Minecraft server port',
      default: 25565
    })
    .option('username', {
      type: 'string',
      description: 'Bot username (or Microsoft account email when --auth microsoft)',
      default: 'LLMBot'
    })
    .option('auth', {
      type: 'string',
      choices: ['offline', 'microsoft'] as const,
      description: 'Authentication mode',
      default: 'offline' as const
    })
    .option('version', {
      type: 'string',
      description: 'Force a specific Minecraft protocol version to use when connecting'
    })
    .option('server-dir', {
      type: 'string',
      description: 'Folder of the self-hosted Paper server managed by the admin tools (default: <package>/server)'
    })
    .option('java', {
      type: 'string',
      description: 'Path to java executable (Java 21+). Auto-detected if omitted'
    })
    .option('memory', {
      type: 'string',
      description: 'Server heap size (-Xms/-Xmx), e.g. 2G',
      default: '2G'
    })
    .option('rcon-host', {
      type: 'string',
      description: 'RCON host of the managed server',
      default: '127.0.0.1'
    })
    .option('rcon-port', {
      type: 'number',
      description: 'RCON port override (for remote servers without a local server.properties)'
    })
    .option('rcon-password', {
      type: 'string',
      description: 'RCON password override (remote servers). Prefer env MC_RCON_PASSWORD',
      default: process.env.MC_RCON_PASSWORD
    })
    .option('mc-version', {
      type: 'string',
      description: 'Minecraft version of the managed server (auto-detected if omitted)'
    })
    .option('bot', {
      type: 'boolean',
      description: 'Connect the Mineflayer bot (use --no-bot for admin-only mode)',
      default: true
    })
    .option('admin', {
      type: 'boolean',
      description: 'Enable server administration tools (RCON, plugins, automation)',
      default: true
    })
    .help()
    .alias('help', 'h')
    .parseSync() as ServerConfig;
}
