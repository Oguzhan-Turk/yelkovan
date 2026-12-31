import { CONFIG, type BaseConfig, type ConditionKind, type Range } from './config';
import type { Perk } from './perks';
import { createBag, createRng, deriveSeed, pick } from './rng';
import { createScript, type NightScript } from './script';
import type { Setting } from './setting';
import { byAction, type Action, type ScriptedCall } from './types';

export interface HourConfig {
  /** Seconds between incidents. */
  readonly spawnInterval: number;
  /** Seconds an incident that appears in this hour stays open. */
  readonly incidentDuration: number;
  /** Answers that start appearing in this hour. */
  readonly unlocks: readonly Action[];
}

/** The numbers of one night, with its tier, perks and conditions worked in. */
export interface NightConfig {
  readonly secondsPerHour: number;
  /** One entry per in-game hour; the length is the length of the night. */
  readonly hours: readonly HourConfig[];
  readonly firstSpawnDelay: number;
  /** How likely each action is to be the answer, relative to the others. */
  readonly weights: Readonly<Record<Action, number>>;
  /** How often stations give in to their temper; the rest as in `BaseConfig.bluff`. */
  readonly bluff: { readonly rate: number; readonly bonus: number; readonly blindBonus: number; readonly lookSeconds: number };
  /** See `BaseConfig.spentDice`. */
  readonly spentDice: number;
  /** null: no chain failure tonight. */
  readonly chain: {
    readonly fromHour: number;
    readonly toHour: number;
    readonly duration: number;
    readonly quietBefore: number;
    readonly quietAfter: number;
    readonly bonus: number;
  } | null;
  /** Seconds. */
  readonly callClearance: number;
  /** Which clues are highlighted: everything in the first hours, some stations all night. */
  readonly highlight: { readonly hours: number; readonly stations: readonly string[] };
  readonly meter: Pick<BaseConfig['meter'], 'max' | 'floor' | 'cost' | 'heal'>;
  /** Mistakes that cost nothing. */
  readonly forgives: number;
  /** Multiplier of the first correct answer. */
  readonly startCombo: number;
  /** Mistakes that leave the combo as it is. */
  readonly keepsCombo: number;
  /** Stations whose fact is there at once. */
  readonly factAtOnce: readonly string[];
  /** `surpriseBonus` is 0 on an ordinary night. */
  readonly score: BaseConfig['score'];
  readonly walk: BaseConfig['walk'];
  /** Resting does not work before hour `brokenUntil`. */
  /** `tiredLook.factor` is 1 on a night where tiredness does not slow the look. */
  readonly energy: BaseConfig['energy'] & { readonly brokenUntil: number };
  readonly dark: boolean;
  readonly guide: boolean;
  /** See `PerkEffect.catRight` and `catSeconds`. */
  readonly catRight: number;
  readonly catSeconds: number;
}

export interface NightFactors {
  /** Difficulty step, 1 is the gentlest. Steps in between are fine. */
  readonly tier: number;
  readonly perks?: readonly Perk[];
  readonly conditions?: readonly ConditionKind[];
  /** Hours with every clue highlighted; the tier decides when left out. */
  readonly highlightHours?: number;
  /** How often stations give in to their temper; the tier decides when left out. */
  readonly bluff?: number;
  /** Stretches the time incidents stay open; 1 when left out. */
  readonly patience?: number;
  /** Multiplies everything the meter loses; 1 when left out. */
  readonly cost?: number;
}

const product = (factors: readonly (number | undefined)[]): number => factors.reduce<number>((all, f) => all * (f ?? 1), 1);

/** How often stations give in to their temper on a night of this tier. */
export const bluffRate = ({ byTier }: BaseConfig['bluff'], tier: number): number => byTier[Math.min(Math.floor(tier), byTier.length) - 1] ?? 0;

/** The night of a series on which stations begin to bluff. */
export const isFirstWithBluffs = (night: number, { bluff }: BaseConfig = CONFIG): boolean =>
  bluffRate(bluff, night) > 0 && (night === 1 || bluffRate(bluff, night - 1) === 0);

/** The numbers for somebody who keeps watch alone: `base` with its `alone` folded in. */
export const aloneConfig = (base: BaseConfig = CONFIG): BaseConfig => ({
  ...base,
  meter: { ...base.meter, heal: base.alone.heal },
  conditions: { ...base.conditions, ...base.alone.conditions },
});

/** The numbers of a night in a series: `aloneConfig`, and what only a series has (`series`). */
export function seriesConfig(base: BaseConfig = CONFIG): BaseConfig {
  const alone = aloneConfig(base);
  return { ...alone, meter: { ...alone.meter, heal: base.series.heal }, conditions: { ...alone.conditions, ...base.series.conditions } };
}

/** The one place where tier, perks and conditions turn into numbers. */
export function nightConfig(
  base: BaseConfig,
  { tier, perks = [], conditions = [], highlightHours, bluff, patience = 1, cost: costFactor = 1 }: NightFactors,
): NightConfig {
  const { difficulty, meter, chain, spentDice } = base;
  const owned = perks.map((p) => base.perks[p.id]);
  const effects = conditions.map((kind) => base.conditions[kind]);

  const progress = Math.min(1, (tier - 1) / (difficulty.plateauTier - 1)) ** difficulty.curve;
  const creep = difficulty.creep ** Math.max(0, tier - difficulty.plateauTier);
  const at = ({ first, plateau }: Range): number => (first + (plateau - first) * progress) * creep;

  const interval = at(difficulty.spawnInterval) / product(effects.map((e) => e.tempo));
  const incidentDuration = at(difficulty.incidentDuration) * patience * product(owned.map((p) => p.incidentDuration));
  const unlocks = base.unlocks[Math.min(Math.round(tier), base.unlocks.length) - 1]!;
  const cost = costFactor * product(effects.map((e) => e.cost));

  return {
    secondsPerHour: base.secondsPerHour,
    hours: Array.from({ length: base.hoursPerNight }, (_, hour) => ({
      spawnInterval: interval * (difficulty.hourFactors[hour] ?? 1),
      incidentDuration,
      unlocks: unlocks[hour] ?? [],
    })),
    firstSpawnDelay: base.firstSpawnDelay,
    weights: byAction((action) => product(effects.map((e) => e.weights?.[action]))),
    bluff: { rate: bluff ?? bluffRate(base.bluff, tier), bonus: base.bluff.bonus, blindBonus: base.bluff.blindBonus, lookSeconds: base.bluff.lookSeconds },
    spentDice: tier < spentDice.fromTier ? 0 : Math.max(spentDice.chance, ...effects.map((e) => e.spentDice ?? 0)),
    chain:
      tier < chain.fromTier
        ? null
        : {
            fromHour: chain.fromHour,
            toHour: chain.toHour,
            duration: incidentDuration * chain.durationFactor + chain.extraSeconds,
            quietBefore: chain.quietBefore,
            quietAfter: chain.quietAfter,
            bonus: chain.bonus,
          },
    // Without perks and patience, so the script stays the same with them
    callClearance: at(difficulty.incidentDuration) * base.callClearance,
    highlight: {
      hours: highlightHours ?? base.highlightHours[tier - 1] ?? 0,
      stations: perks.flatMap((p) => p.stations),
    },
    meter: {
      max: meter.max,
      floor: meter.floor,
      heal: meter.heal,
      cost: {
        wrong: Math.round(meter.cost.wrong * cost),
        needless: Math.round(meter.cost.needless * cost),
        timeout: Math.round(meter.cost.timeout * cost * product(owned.map((p) => p.timeoutCost))),
      },
    },
    forgives: owned.reduce((sum, p) => sum + (p.forgives ?? 0), 0),
    // For one night only: it counts while it is the latest perk taken.
    startCombo: owned.at(-1)?.startCombo ?? 1,
    keepsCombo: owned.at(-1)?.keepsCombo ?? 0,
    factAtOnce: perks.flatMap((p) => (base.perks[p.id].factAtOnce ? p.stations : [])),
    score: { ...base.score, surpriseBonus: conditions.length > 0 ? base.score.surpriseBonus : 0 },
    walk: {
      ...base.walk,
      speed: base.walk.speed * product(owned.map((p) => p.speed)),
      reach: base.walk.reach * product(owned.map((p) => p.reach)),
    },
    energy: {
      ...base.energy,
      drainSeconds: base.energy.drainSeconds / product([...owned, ...effects].map((e) => e.energyDrain)),
      restSeconds: base.energy.restSeconds * product(owned.map((p) => p.restSeconds)),
      tiredLook: { ...base.energy.tiredLook, factor: tier < base.energy.tiredLook.fromTier ? 1 : base.energy.tiredLook.factor },
      brokenUntil: Math.max(0, ...effects.map((e) => e.restBrokenUntil ?? 0)),
    },
    dark: effects.some((e) => e.dark),
    guide: owned.some((p) => p.guide),
    catRight: Math.max(0, ...owned.map((p) => (p.guide ? (p.catRight ?? 1) : 0))),
    catSeconds: Math.max(0, ...owned.map((p) => (p.guide ? (p.catSeconds ?? 0) : 0))),
  };
}

const SURPRISE_SALT = 0x7a3d;

/**
 * The surprise of a night in a series, if it has one. Every stretch of three nights holds
 * exactly one, at a random place, so nobody waits long. Kinds come from a bag: none
 * repeats before all have been seen, and never twice in a row.
 */
export function surpriseFor(setting: Setting, seed: number, night: number, { surprises }: BaseConfig = CONFIG): ConditionKind | null {
  const kinds = setting.surprises.map((s) => s.kind);
  if (night < surprises.fromNight || kinds.length === 0) return null;
  const stretch = Math.floor((night - surprises.fromNight) / surprises.every);
  const slot = (night - surprises.fromNight) % surprises.every;
  if (Math.floor(createRng(deriveSeed(seed, SURPRISE_SALT, stretch))() * surprises.every) !== slot) return null;
  const draw = createBag(createRng(deriveSeed(seed, SURPRISE_SALT)), kinds);
  for (let i = 0; i < stretch; i++) draw();
  return draw();
}

/** All conditions of a night in a series: its surprise, and sometimes what tends to come with it. */
export function surprisesFor(setting: Setting, seed: number, night: number, config: BaseConfig = CONFIG): ConditionKind[] {
  const kind = surpriseFor(setting, seed, night, config);
  if (!kind) return [];
  const { pairsFromNight, pairChance } = config.surprises;
  const partners = (setting.pairs ?? []).flatMap(([a, b]) => (a === kind ? [b] : b === kind ? [a] : []));
  if (night < pairsFromNight || partners.length === 0) return [kind];
  const rng = createRng(deriveSeed(seed, SURPRISE_SALT, night, 2));
  return rng() < pairChance ? [kind, pick(rng, partners)] : [kind];
}

export interface NightOptions extends NightFactors {
  /** Seed of the whole run; each night gets its own dice from it. */
  readonly seed: number;
  /** Which night of the run it is, from 1. */
  readonly night: number;
  /** What the meter starts at; full when left out. */
  readonly meter?: number;
  readonly calls?: readonly ScriptedCall[];
}

/** Everything about a night that is settled before it starts. */
export interface NightPlan {
  readonly seed: number;
  readonly night: number;
  readonly tier: number;
  readonly perks: readonly Perk[];
  readonly conditions: readonly ConditionKind[];
  readonly startMeter: number;
  readonly config: NightConfig;
  readonly script: NightScript;
}

/**
 * Plans a night. The script depends on the seed, the night, its tier, conditions and
 * scripted calls; never on perks or on anything the player did.
 */
export function planNight(setting: Setting, options: NightOptions, base: BaseConfig = CONFIG): NightPlan {
  const { seed, night, tier, perks = [], conditions = [], meter = base.meter.max, calls = [] } = options;
  const config = nightConfig(base, options);
  return {
    seed, night, tier, perks, conditions, config,
    startMeter: meter,
    script: createScript(setting, seed, night, config, calls),
  };
}
