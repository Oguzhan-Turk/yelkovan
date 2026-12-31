import { CONFIG, type BaseConfig, type ConditionKind } from './config';
import { planNight, seriesConfig, surprisesFor, type NightPlan } from './night';
import { offerPerks, type Perk } from './perks';
import { EMPTY_TALLY, addTallies, totalOf, type NightRun, type Tally } from './run';
import type { Setting } from './setting';

/** What is kept of a night that is over. */
export interface NightRecord {
  readonly score: number;
  /** The meter when it ended, before the morning brought some back. */
  readonly meter: number;
  readonly solved: number;
  readonly missed: number;
  /** In-game minutes it lasted. */
  readonly clockMinutes: number;
  /** The player walked out in the middle of it. */
  readonly abandoned: boolean;
}

/**
 * A run of nights in one place. Plain data, so it can be stored between nights.
 *   morning: waiting to start `night`; from the second one on a perk has to be picked first.
 *   night:   `night` is being played and `meter` is where it stands right now. Found like
 *            this in storage, with nobody playing it, it was abandoned.
 *   over:    the meter fell below the floor in `night`.
 */
export interface Series {
  readonly seed: number;
  readonly phase: 'morning' | 'night' | 'over';
  readonly night: number;
  readonly meter: number;
  readonly score: number;
  readonly perks: readonly Perk[];
  /** One entry per night that is over, the last one included. */
  readonly nights: readonly NightRecord[];
  /** Totals over all nights, for the title and the result. */
  readonly tally: Tally;
  readonly rests: number;
  readonly bestStreak: number;
  readonly chainsSolved: number;
  readonly chainsFailed: number;
}

export function newSeries(seed: number, { meter }: BaseConfig = CONFIG): Series {
  return {
    seed, phase: 'morning', night: 1, meter: meter.max, score: 0, perks: [], nights: [], tally: EMPTY_TALLY,
    rests: 0, bestStreak: 0, chainsSolved: 0, chainsFailed: 0,
  };
}

/** Nights seen through to the morning. Walking out does not count as holding out. */
export function nightsSurvived({ nights, phase }: Pick<Series, 'nights' | 'phase'>): number {
  const stayed = nights.filter((n) => !n.abandoned).length;
  return phase === 'over' && !nights.at(-1)?.abandoned ? stayed - 1 : stayed;
}

export function conditionsOf(setting: Setting, { seed, night }: Pick<Series, 'seed' | 'night'>, config = CONFIG): ConditionKind[] {
  return surprisesFor(setting, seed, night, config);
}

/** The perks to choose from before the coming night; none before the first. */
export function currentOffer(setting: Setting, { seed, night, perks }: Series, config = CONFIG): Perk[] {
  return night === 1 ? [] : offerPerks(setting, seed, night, perks, config);
}

/** Full, and above that what a spare fuse holds: no meter ever stands higher. */
export const highestMeter = ({ meter, perks }: BaseConfig = CONFIG): number =>
  meter.max + Math.max(...Object.values(perks).map((p) => p.meter ?? 0));

/** The meter as it would stand after taking a perk. What a perk adds goes on top of a full meter too, that far and no further. */
export function meterWith(meter: number, perk: Perk | null, config = CONFIG): number {
  const amount = (perk && config.perks[perk.id].meter) ?? 0;
  return amount > 0 ? Math.min(config.meter.max + amount, meter + amount) : meter;
}

/** Goes from the morning into the night, with the picked perk. */
export function startNight(series: Series, perk: Perk | null, config = CONFIG): Series {
  if (series.phase !== 'morning') throw new Error('A night starts from a morning');
  return {
    ...series,
    phase: 'night',
    meter: meterWith(series.meter, perk, config),
    score: series.score + (perk ? (config.perks[perk.id].score ?? 0) : 0),
    perks: perk ? [...series.perks, perk] : series.perks,
  };
}

export function planSeriesNight(setting: Setting, series: Series, config = CONFIG): NightPlan {
  const { seed, night, perks, meter } = series;
  return planNight(setting, { seed, night, tier: night, perks, meter, conditions: conditionsOf(setting, series, config) }, seriesConfig(config));
}

/** Points a night brought, with what a perk paid before it. All nights together make the total. */
const nightScore = (total: number, { nights }: Series): number => total - nights.reduce((sum, n) => sum + n.score, 0);

/** Keeps the meter of a running night up to date, so walking out is charged from where it stood. */
export function trackMeter(series: Series, meter: number): Series {
  return series.phase === 'night' ? { ...series, meter } : series;
}

/** Books a finished night: on to the next morning, or the end. */
export function finishNight(series: Series, run: NightRun, config = CONFIG): Series {
  const record: NightRecord = {
    score: nightScore(series.score + run.score, series), meter: run.meter, solved: totalOf(run.tally.solved), missed: totalOf(run.tally.missed),
    clockMinutes: run.clockMinutes, abandoned: false,
  };
  const next: Series = {
    ...series,
    score: series.score + run.score,
    nights: [...series.nights, record],
    tally: addTallies(series.tally, run.tally),
    rests: series.rests + run.rests,
    bestStreak: Math.max(series.bestStreak, run.bestStreak),
    chainsSolved: series.chainsSolved + (run.chain === 'solved' ? 1 : 0),
    chainsFailed: series.chainsFailed + (run.chain === 'failed' ? 1 : 0),
  };
  if (!run.won) return { ...next, phase: 'over', meter: run.meter };
  // The morning fills up to full; what stands above that stays
  const meter = Math.max(run.meter, Math.min(config.meter.max, run.meter + config.meter.morning));
  return { ...next, phase: 'morning', night: series.night + 1, meter };
}

/**
 * Settles a night the player walked out of. It costs a fixed share of the meter as it
 * stood at that moment, brings nothing back in the morning and does not count as held
 * out. So walking out right before falling is falling.
 */
export function abandonNight(series: Series, config = CONFIG): Series {
  const meter = series.meter - config.meter.abandoned;
  const nights = [...series.nights, { score: nightScore(series.score, series), meter, solved: 0, missed: 0, clockMinutes: 0, abandoned: true }];
  if (meter < config.meter.floor) return { ...series, phase: 'over', meter, nights };
  return { ...series, phase: 'morning', night: series.night + 1, meter, nights };
}
