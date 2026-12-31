import type { Action } from './types';

/** Kinds of surprise nights. What a place calls them, and which ones it has, is up to its setting. */
export type ConditionKind = 'dark' | 'mix-scale' | 'mix-rollback' | 'rest-broken' | 'mix-ignore' | 'sparse-costly' | 'storm';

/** What a condition does to a night. Everything is optional, and effects of several conditions add up. */
export interface ConditionEffect {
  /** Above 1: incidents come faster. */
  readonly tempo?: number;
  /** Multiplies everything the meter loses. */
  readonly cost?: number;
  /** Multiplies how fast energy runs out. */
  readonly energyDrain?: number;
  /** How likely an action is to be the answer, relative to the others at 1. */
  readonly weights?: Partial<Readonly<Record<Action, number>>>;
  /** Replaces the usual chance of `spentDice`. */
  readonly spentDice?: number;
  /** Resting does not work before this hour. */
  readonly restBrokenUntil?: number;
  /** Only what is near the character can be seen. */
  readonly dark?: boolean;
}

export type PerkId =
  | 'shoes' | 'thermos' | 'quick-brew' | 'patience' | 'fuse' | 'soft-landing' | 'glasses' | 'long-arm' | 'cool-head' | 'cat-pact'
  | 'bonus' | 'warm-up';

/** One perk, once. All effects of a run stack by applying this per copy taken. */
export interface PerkEffect {
  /** How often it can be taken in one run; Infinity for no limit. */
  readonly max: number;
  readonly speed?: number;
  readonly energyDrain?: number;
  readonly restSeconds?: number;
  readonly incidentDuration?: number;
  /**
   * Added to the meter the moment it is taken, a full one too: it may then stand above full by at
   * most this much, until it is lost (`highestMeter`).
   */
  readonly meter?: number;
  /** Points, paid the moment it is taken. */
  readonly score?: number;
  readonly timeoutCost?: number;
  /** Stations whose clues are highlighted from now on. */
  readonly clueStations?: number;
  readonly reach?: number;
  /** Mistakes per night that cost nothing. */
  readonly forgives?: number;
  /** The cat goes to a ringing station whose words are a bluff, the nearest of them (`World.catMark`). */
  readonly guide?: boolean;
  /** Share of the bluffs the guiding cat notices; all of them when left out. */
  readonly catRight?: number;
  /**
   * Seconds the guiding cat takes to get to another station. It has to be clearly longer than a
   * look at an alarm: were it there at once, its staying away would prove a station honest.
   */
  readonly catSeconds?: number;
  /** Multiplier the coming night starts with; gone the night after. */
  readonly startCombo?: number;
  /** Mistakes of the coming night that leave the combo as it is; gone the night after. */
  readonly keepsCombo?: number;
  /** At its stations (`clueStations`) the fact is there at once: nothing to wait for. */
  readonly factAtOnce?: boolean;
}

export interface Range {
  readonly first: number;
  readonly plateau: number;
}

export interface BaseConfig {
  readonly secondsPerHour: number;
  readonly hoursPerNight: number;
  /** Seconds before the very first incident. */
  readonly firstSpawnDelay: number;
  /** How a night gets harder with its tier. A run's night N is tier N. */
  readonly difficulty: {
    /** Tier where the steep part ends. */
    readonly plateauTier: number;
    /** Below 1 most of the change comes early, above 1 late. */
    readonly curve: number;
    /** Seconds between incidents. */
    readonly spawnInterval: Range;
    /** Seconds an incident stays open. */
    readonly incidentDuration: Range;
    /** Both shrink by this factor per tier after the plateau, so every run ends one day. */
    readonly creep: number;
    /** Tempo inside a night, one factor on the spawn interval per hour. */
    readonly hourFactors: readonly number[];
  };
  /** Actions that open per hour, by tier; the last entry holds for all later tiers. */
  readonly unlocks: readonly (readonly (readonly Action[])[])[];
  /** Hours with every clue highlighted, by tier; none after the last entry. */
  readonly highlightHours: readonly number[];
  /** When stations say something else than the truth (docs/game-design-faz-10.md §4). */
  readonly bluff: {
    /**
     * Share of the alarms at which a station gives in to its temper, by tier; the last entry holds
     * for all later ones. Where the temper happens to be right that is no bluff. Never much above
     * two thirds: a station that always lies tells the truth to whoever turns it around.
     */
    readonly byTier: readonly number[];
    /** Extra share of the points for a right answer in spite of a bluff. */
    readonly bonus: number;
    /**
     * Extra share of the points for a right answer given on the words alone, before there was
     * a fact to see. Adds to `bonus`; a wrong one costs what it always costs.
     */
    readonly blindBonus: number;
    /**
     * Seconds in front of an alarm until there is anything to see but what the station says:
     * about what it takes to read that. Whoever trusts the words need not wait (§13).
     */
    readonly lookSeconds: number;
  };
  /**
   * Alarms used to have a misleading second line, and dice were thrown for it in between those
   * for the alarms themselves. They still are, and nobody looks at them: without them every
   * seed that is out there in a link would become another night (pinned.test.ts).
   */
  readonly spentDice: { readonly fromTier: number; readonly chance: number };
  /** The one big moment of the night: three linked incidents at once. */
  readonly chain: {
    readonly fromTier: number;
    /** Starts at a moment between these hours, picked by the seed. */
    readonly fromHour: number;
    readonly toHour: number;
    /** Share of a regular incident's time its incidents get, on top of `extraSeconds`. */
    readonly durationFactor: number;
    readonly extraSeconds: number;
    /** No regular incidents this many seconds before and after it. */
    readonly quietBefore: number;
    readonly quietAfter: number;
    /** Points for solving all three. */
    readonly bonus: number;
  };
  /**
   * How long before and after a scripted call its station gets no regular incidents, in
   * lifetimes of a plain incident at that tier. Has to cover every stretch of patience.
   */
  readonly callClearance: number;
  /**
   * The meter is counted in thousandths of a percent (100000 = %100.000), because
   * repeatedly subtracting 0.08 from a float would drift around the floor.
   */
  readonly meter: {
    readonly max: number;
    /** Below this the night, and the run, is over. */
    readonly floor: number;
    readonly cost: { readonly wrong: number; readonly timeout: number; readonly needless: number };
    /** Comes back every morning. */
    readonly morning: number;
    /** Price of walking out in the middle of a night. */
    readonly abandoned: number;
    /**
     * Comes back with every right answer given at the top of the combo, never above where the
     * night started. 0: nothing does. Set for whoever keeps watch alone, see `alone`.
     */
    readonly heal: number;
  };
  /** Breaks in a single-player night (docs/game-design-faz-7.md §2). Enforced by the interface. */
  readonly pause: {
    readonly perNight: number;
    readonly countdownSeconds: number;
    /** A page that has stood still for longer than this counts as left, whatever stopped it. */
    readonly awaySeconds: number;
  };
  readonly score: {
    readonly base: number;
    readonly maxCombo: number;
    readonly speedBonus: number;
    /** Extra share of the night's score for making it through a surprise. */
    readonly surpriseBonus: number;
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
    /** Seconds standing at the resting place for a refill. */
    readonly restSeconds: number;
    readonly restReach: number;
    /** No refill above this level, otherwise standing there would brew forever. */
    readonly refillBelow: number;
    /**
     * Tired eyes are slow: below `below` the wait in front of an alarm (`bluff.lookSeconds`) grows,
     * up to `factor` times that with no energy left. Not before `fromTier`: the first night teaches.
     */
    readonly tiredLook: { readonly below: number; readonly factor: number; readonly fromTier: number };
  };
  readonly surprises: {
    readonly fromNight: number;
    /** One surprise in every stretch of this many nights. */
    readonly every: number;
    /** From this night on a surprise may bring a second one along, where the place knows such pairs. */
    readonly pairsFromNight: number;
    readonly pairChance: number;
  };
  readonly conditions: Readonly<Record<ConditionKind, ConditionEffect>>;
  /**
   * What is only so for somebody who keeps watch alone: the series, the daily and the story.
   * Team nights and the trial night plan without it. Folded in by `aloneConfig`.
   */
  readonly alone: {
    /** See `meter.heal`. */
    readonly heal: number;
    /** Surprises that are something else alone. */
    readonly conditions: Partial<Readonly<Record<ConditionKind, ConditionEffect>>>;
  };
  /**
   * On top of `alone`, in a series only: its nights are all there is to compare a surprise with,
   * while the daily and the story have numbers of their own to begin with.
   */
  readonly series: {
    /** Instead of `alone.heal`: with the perks of a long run the full amount carries too far. */
    readonly heal: number;
    readonly conditions: Partial<Readonly<Record<ConditionKind, ConditionEffect>>>;
  };
  readonly perks: Readonly<Record<PerkId, PerkEffect>>;
  readonly perkChoices: number;
  /**
   * How hard the daily shift always is. `patience` stretches the time incidents stay open
   * and `cost` everything that is lost. With a series tier alone the slope is a cliff: one
   * bot always makes it and a slightly slower one never does.
   */
  readonly daily: { readonly tier: number; readonly patience: number; readonly cost: number };
  /** Nights told as a story, the same for everybody. */
  readonly story: {
    readonly seed: number;
    /** The story counts its steps from 1 to this... */
    readonly steps: number;
    /** ...and they cover the tiers from 1 to this. */
    readonly lastTier: number;
    /** Stretches the time incidents stay open: a story should be lived, not ground through. */
    readonly patience: number;
    /** Like `bluff.byTier`, by chapter. None before `fromNight`. */
    readonly bluff: { readonly fromNight: number; readonly byChapter: readonly number[] };
    /** On top of that, for somebody who has failed a night twice and accepts it. */
    readonly gentle: number;
    /** What is lost per mistake shrinks by this factor with every failure after accepting, so nobody stays stuck. */
    readonly mercy: number;
  };
}

const ALL_AT_ONCE: readonly (readonly Action[])[] = [['restart', 'rollback', 'scale', 'ignore']];

/** Every balance number in the game lives here. Tuned with the bots in bot.ts. */
export const CONFIG: BaseConfig = {
  secondsPerHour: 20,
  hoursPerNight: 6,
  firstSpawnDelay: 1.5,
  difficulty: {
    plateauTier: 15,
    curve: 0.33,
    spawnInterval: { first: 5, plateau: 1.15 },
    incidentDuration: { first: 16.5, plateau: 6.5 },
    creep: 0.98,
    hourFactors: [1.1, 1.06, 1.02, 0.98, 0.94, 0.9],
  },
  unlocks: [[['restart', 'ignore'], [], [], ['scale']], ALL_AT_ONCE],
  highlightHours: [6, 2],
  bluff: { byTier: [0, 0, 1 / 3, 1 / 2, 1 / 2, 2 / 3], bonus: 0.25, blindBonus: 0.3, lookSeconds: 0.8 },
  spentDice: { fromTier: 3, chance: 0.5 },
  chain: { fromTier: 3, fromHour: 2, toHour: 4.5, durationFactor: 1, extraSeconds: 3, quietBefore: 3, quietAfter: 5, bonus: 1000 },
  callClearance: 1.7,
  meter: {
    max: 100_000,
    floor: 99_000,
    cost: { wrong: 50, timeout: 75, needless: 35 },
    morning: 250,
    abandoned: 300,
    heal: 0,
  },
  pause: { perNight: 2, countdownSeconds: 3, awaySeconds: 2 },
  // No points for hurry alone: nobody ever saw or learnt them. The team nights bring their own (team/config.ts).
  score: { base: 100, maxCombo: 5, speedBonus: 0, surpriseBonus: 0.25 },
  walk: { speed: 38, tiredFactor: 0.6, reach: 12 },
  energy: { drainSeconds: 75, restSeconds: 1.2, restReach: 10, refillBelow: 0.95, tiredLook: { below: 0.35, factor: 2, fromTier: 2 } },
  surprises: { fromNight: 4, every: 3, pairsFromNight: 7, pairChance: 0.5 },
  conditions: {
    dark: { dark: true },
    'mix-scale': { weights: { scale: 4 }, tempo: 1.1 },
    'mix-rollback': { weights: { rollback: 3.5 }, spentDice: 0.85 },
    'rest-broken': { restBrokenUntil: 3 },
    'mix-ignore': { weights: { ignore: 4 } },
    'sparse-costly': { tempo: 0.5, cost: 2 },
    storm: { energyDrain: 1.5, tempo: 1.1 },
  },
  // Until 3 nobody needs coffee yet, so a broken machine took nothing
  alone: { heal: 12, conditions: { 'rest-broken': { restBrokenUntil: 4 } } },
  // Announced as dear and was the easiest night of all: with half the alarms a mistake has to cost this much
  series: { heal: 8, conditions: { 'sparse-costly': { tempo: 0.5, cost: 4.5 } } },
  perks: {
    shoes: { max: 3, speed: 1.12 },
    thermos: { max: 2, energyDrain: 0.6 },
    'quick-brew': { max: 1, restSeconds: 0 },
    patience: { max: 3, incidentDuration: 1.1 },
    fuse: { max: Infinity, meter: 400 },
    'soft-landing': { max: 2, timeoutCost: 0.75 },
    glasses: { max: 3, clueStations: 2, factAtOnce: true },
    'long-arm': { max: 1, reach: 1.3 },
    'cool-head': { max: 1, forgives: 3 },
    'cat-pact': { max: 1, guide: true, catRight: 1, catSeconds: 1.5 },
    // Without a limit, like the fuse: with these three there is always something to choose.
    bonus: { max: Infinity, score: 1500 },
    'warm-up': { max: Infinity, startCombo: 5, keepsCombo: 1 },
  },
  perkChoices: 3,
  story: { seed: 333, steps: 10, lastTier: 8, patience: 1.25, bluff: { fromNight: 4, byChapter: [1 / 3, 1 / 2, 2 / 3] }, gentle: 1.2, mercy: 0.5 },
  daily: { tier: 7, patience: 1.64, cost: 2.3 },
};
