import type { Action } from './types';

export interface HourConfig {
  /** Seconds between spawns. */
  readonly spawnInterval: number;
  /** Seconds an incident that appears in this hour stays open. */
  readonly incidentDuration: number;
  /** Alarm categories that start appearing in this hour. */
  readonly unlocks: readonly Action[];
}

export interface GameConfig {
  readonly secondsPerHour: number;
  /** One entry per in-game hour; the length is the length of the shift. */
  readonly hours: readonly HourConfig[];
  /** Seconds before the very first incident. */
  readonly firstSpawnDelay: number;
  readonly misleading: { readonly fromHour: number; readonly chance: number };
  /** The one big moment of the night: three linked incidents at once. */
  readonly chain: {
    /** Starts at a moment between these hours, picked by the seed. */
    readonly fromHour: number;
    readonly toHour: number;
    /** Seconds its incidents stay open. */
    readonly duration: number;
    /** No regular incidents this many seconds before and after it. */
    readonly quietBefore: number;
    readonly quietAfter: number;
    /** Points for solving all three. */
    readonly bonus: number;
  };
  /** Before this hour every clue is highlighted, whatever the role. */
  readonly learningHours: number;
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
  readonly walk: {
    /** Units per second at full energy. */
    readonly speed: number;
    /** Share of the speed left at zero energy. */
    readonly tiredFactor: number;
    /** How close to a station's front the character has to be to act. */
    readonly reach: number;
  };
  readonly energy: {
    /** Seconds from full to empty. */
    readonly drainSeconds: number;
    /** Seconds standing at the coffee machine for a refill. */
    readonly coffeeSeconds: number;
    readonly coffeeReach: number;
    /** No refill above this level, otherwise standing there would brew forever. */
    readonly refillBelow: number;
  };
}

/** Every balance number in the game lives here. Tune after playtests. */
export const CONFIG: GameConfig = {
  secondsPerHour: 30,
  hours: [
    { spawnInterval: 4, incidentDuration: 14, unlocks: ['restart', 'ignore'] },
    { spawnInterval: 3.4, incidentDuration: 13.5, unlocks: ['scale'] },
    { spawnInterval: 2.9, incidentDuration: 13, unlocks: ['rollback'] },
    { spawnInterval: 2.4, incidentDuration: 11.5, unlocks: [] },
    { spawnInterval: 2.1, incidentDuration: 10.5, unlocks: [] },
    { spawnInterval: 1.9, incidentDuration: 9.5, unlocks: [] },
    { spawnInterval: 1.8, incidentDuration: 9, unlocks: [] },
    { spawnInterval: 1.7, incidentDuration: 8.5, unlocks: [] },
  ],
  firstSpawnDelay: 1.5,
  misleading: { fromHour: 3, chance: 0.5 },
  chain: { fromHour: 3, toHour: 6, duration: 14, quietBefore: 3, quietAfter: 5, bonus: 1000 },
  learningHours: 1,
  uptime: {
    start: 100_000,
    sla: 99_000,
    cost: { wrong: 80, timeout: 120, needless: 50 },
  },
  score: { base: 100, maxCombo: 5, speedBonus: 50 },
  walk: { speed: 38, tiredFactor: 0.6, reach: 12 },
  energy: { drainSeconds: 75, coffeeSeconds: 1.2, coffeeReach: 10, refillBelow: 0.95 },
};
