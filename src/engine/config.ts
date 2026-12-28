import type { Action } from './types';

export interface HourConfig {
  /** Seconds between spawns. */
  readonly spawnInterval: number;
  /** Seconds a card spawned in this hour stays alive. */
  readonly cardDuration: number;
  /** Alarm categories that start appearing in this hour. */
  readonly unlocks: readonly Action[];
}

export interface GameConfig {
  readonly secondsPerHour: number;
  /** One entry per in-game hour; the length is the length of the shift. */
  readonly hours: readonly HourConfig[];
  readonly maxCards: number;
  /** Seconds before the very first card. */
  readonly firstSpawnDelay: number;
  readonly misleading: { readonly fromHour: number; readonly chance: number };
  /**
   * Uptime is counted in thousandths of a percent (100000 = %100.000), because
   * repeatedly subtracting 0.08 from a float would drift around the SLA line.
   */
  readonly uptime: {
    readonly start: number;
    readonly sla: number;
    readonly cost: { readonly wrong: number; readonly timeout: number; readonly needless: number };
  };
  readonly score: {
    readonly base: number;
    readonly maxCombo: number;
    readonly speedBonus: number;
  };
}

/** Every balance number in the game lives here. Tune after playtests. */
export const CONFIG: GameConfig = {
  secondsPerHour: 30,
  hours: [
    { spawnInterval: 3.2, cardDuration: 9, unlocks: ['restart', 'ignore'] },
    { spawnInterval: 2.8, cardDuration: 8.5, unlocks: ['scale'] },
    { spawnInterval: 2.5, cardDuration: 8, unlocks: ['rollback'] },
    { spawnInterval: 2.2, cardDuration: 7.5, unlocks: [] },
    { spawnInterval: 1.9, cardDuration: 7, unlocks: [] },
    { spawnInterval: 1.7, cardDuration: 6.5, unlocks: [] },
    { spawnInterval: 1.5, cardDuration: 6, unlocks: [] },
    { spawnInterval: 1.3, cardDuration: 5.5, unlocks: [] },
  ],
  maxCards: 6,
  firstSpawnDelay: 1,
  misleading: { fromHour: 3, chance: 0.5 },
  uptime: {
    start: 100_000,
    sla: 99_000,
    cost: { wrong: 80, timeout: 120, needless: 50 },
  },
  score: { base: 100, maxCombo: 5, speedBonus: 50 },
};
