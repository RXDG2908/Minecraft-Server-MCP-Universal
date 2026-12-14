import { atLeast, normalizeGamerule } from './knowledge.js';

/** Renamed gamerules (1.21.11 moved to snake_case registry ids and renamed several). Old name -> new name. */
export const GAMERULE_RENAMES: Record<string, string> = {
  announceAdvancements: 'show_advancement_messages',
  commandBlockOutput: 'command_block_output',
  doDaylightCycle: 'advance_time',
  doWeatherCycle: 'advance_weather',
  doEntityDrops: 'entity_drops',
  doTileDrops: 'block_drops',
  doMobLoot: 'mob_drops',
  doMobSpawning: 'spawn_mobs',
  doImmediateRespawn: 'immediate_respawn',
  doInsomnia: 'spawn_phantoms',
  doLimitedCrafting: 'limited_crafting',
  doPatrolSpawning: 'spawn_patrols',
  doTraderSpawning: 'spawn_wandering_traders',
  doWardenSpawning: 'spawn_wardens',
  drowningDamage: 'drowning_damage',
  fallDamage: 'fall_damage',
  fireDamage: 'fire_damage',
  freezeDamage: 'freeze_damage',
  forgiveDeadPlayers: 'forgive_dead_players',
  keepInventory: 'keep_inventory',
  logAdminCommands: 'log_admin_commands',
  maxCommandChainLength: 'max_command_sequence_length',
  maxEntityCramming: 'max_entity_cramming',
  mobGriefing: 'mob_griefing',
  naturalRegeneration: 'natural_health_regeneration',
  playersSleepingPercentage: 'players_sleeping_percentage',
  randomTickSpeed: 'random_tick_speed',
  reducedDebugInfo: 'reduced_debug_info',
  sendCommandFeedback: 'send_command_feedback',
  showDeathMessages: 'show_death_messages',
  spawnRadius: 'respawn_radius',
  spectatorsGenerateChunks: 'spectators_generate_chunks',
  universalAnger: 'universal_anger',
  disableRaids: 'raids',
  disableElytraMovementCheck: 'elytra_movement_check'
};

/** Rules whose meaning flipped when renamed (disableX -> X). */
export const GAMERULE_INVERTED = new Set(['disableRaids', 'disableElytraMovementCheck']);

/**
 * Emits the right command syntax for a given Minecraft version.
 * 1.8-1.12: legacy syntax; 1.13+: Brigadier; feature gates for commands that don't exist yet.
 */
export class Syntax {
  constructor(readonly version: string) {}

  get modern(): boolean {
    return atLeast(this.version, '1.13');
  }

  require(feature: string, min: string): void {
    if (!atLeast(this.version, min)) throw new Error(`"${feature}" needs Minecraft ${min}+, this server runs ${this.version}`);
  }

  effectGive(target: string, effect: string, seconds: number, amplifier: number, hide: boolean): string {
    return this.modern
      ? `effect give ${target} ${effect} ${seconds} ${amplifier} ${hide}`
      : `effect ${target} ${effect.replace(/^minecraft:/, '')} ${seconds} ${amplifier} ${hide}`;
  }

  effectClear(target: string): string {
    return this.modern ? `effect clear ${target}` : `effect ${target} clear`;
  }

  /** Run a command as each target at their position. */
  asAt(target: string, cmd: string): string {
    return this.modern ? `execute as ${target} at @s run ${cmd}` : `execute ${target} ~ ~ ~ ${cmd}`;
  }

  playsoundAtSelf(sound: string, volume = 1, pitch = 1): string {
    if (!atLeast(this.version, '1.9')) return `playsound ${sound} @p ~ ~ ~ ${volume} ${pitch}`;
    return `playsound ${sound} master ${this.modern ? '@s' : '@p'} ~ ~ ~ ${volume} ${pitch}`;
  }

  particleAtSelf(particle: string, spread: number, count: number): string {
    return `particle ${particle} ~ ~1 ~ ${spread} ${spread} ${spread} 0.1 ${count} force`;
  }

  xpLevels(target: string, levels: number): string {
    return this.modern ? `experience add ${target} ${levels} levels` : `xp ${levels}L ${target}`;
  }

  team(action: 'add' | 'remove' | 'join' | 'modify', team: string, rest = ''): string {
    if (this.modern) return `team ${action} ${team}${rest ? ' ' + rest : ''}`;
    const legacy = action === 'modify' ? 'option' : action;
    return action === 'join' ? `scoreboard teams join ${team} ${rest}` : `scoreboard teams ${legacy} ${team}${rest ? ' ' + rest : ''}`;
  }

  gamerule(name: string, value: string | number | boolean): string {
    let rule = name;
    let val = value;
    const invert = (v: string | number | boolean) => (v === true || v === 'true' ? 'false' : v === false || v === 'false' ? 'true' : v);
    if (atLeast(this.version, '1.21.11')) {
      // doFireTick (bool) became a numeric radius: false -> 0 (no spread), true -> 128 (default)
      if (name === 'doFireTick') {
        return `gamerule fire_spread_radius_around_player ${value === false || value === 'false' ? 0 : value === true || value === 'true' ? 128 : value}`;
      }
      if (GAMERULE_RENAMES[name]) {
        rule = GAMERULE_RENAMES[name];
        if (GAMERULE_INVERTED.has(name)) val = invert(value);
      }
    } else {
      if (name.replace(/^minecraft:/, '') === 'fire_spread_radius_around_player') {
        return `gamerule doFireTick ${Number(value) > 0}`;
      }
      const back = Object.entries(GAMERULE_RENAMES).find(([, n]) => n === name.replace(/^minecraft:/, ''));
      if (back) {
        rule = back[0];
        if (GAMERULE_INVERTED.has(back[0])) val = invert(value);
      }
    }
    return `gamerule ${normalizeGamerule(this.version, rule)} ${val}`;
  }

  countEntities(selector: string): string {
    return this.modern ? `execute if entity ${selector}` : `testfor ${selector}`;
  }

  heal(target: string): string[] {
    return [this.effectGive(target, 'instant_health', 1, 10, true), this.effectGive(target, 'saturation', 1, 10, true)];
  }

  place(kind: 'structure' | 'feature' | 'template', id: string, x: number, y: number, z: number, extra = ''): string {
    if (atLeast(this.version, '1.19')) return `place ${kind} ${id} ${x} ${y} ${z}${extra}`;
    if (kind === 'feature' && atLeast(this.version, '1.18.2')) return `placefeature ${id} ${x} ${y} ${z}`;
    throw new Error(`place ${kind} needs Minecraft 1.19+ (1.18.2 has placefeature only); server is ${this.version}`);
  }

  /** Entity position query (1.13+). */
  posQuery(player: string): string {
    this.require('data get entity (read positions)', '1.13');
    return `data get entity ${player} Pos`;
  }

  forceload(add: boolean, x1: number, z1: number, x2: number, z2: number): string | null {
    if (!atLeast(this.version, '1.14')) return null;
    return `forceload ${add ? 'add' : 'remove'} ${x1} ${z1} ${x2} ${z2}`;
  }

  titleActionbar(target: string, json: string): string {
    this.require('title actionbar', '1.11');
    return `title ${target} actionbar ${json}`;
  }
}
