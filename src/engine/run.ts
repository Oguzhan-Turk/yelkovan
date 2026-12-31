import type { ConditionKind } from './config';
import { ACTIONS, byAction, type Action, type Result } from './types';
import type { World } from './world';

/** Seconds left that count as the last moment, and the share of time left that counts as quick. */
const LAST_MOMENT = 2;
const QUICK = 0.7;
/** Incidents a clean hour needs at least. */
const CLEAN_HOUR_MIN = 5;

/** What happened to the incidents, as plain counts, so nights can be added up and stored. */
export interface Tally {
  readonly solved: Readonly<Record<Action, number>>;
  /** By the right answer: wrong, needless and unanswered. */
  readonly missed: Readonly<Record<Action, number>>;
  /** Mistakes by the action that was chosen instead. */
  readonly misused: Readonly<Record<Action, number>>;
  readonly unanswered: number;
  /** Solved with two seconds or less to go. */
  readonly lastMoment: number;
  /** Solved with most of the time left. */
  readonly quick: number;
  /** Solved on the station's words alone, before there was a fact to see. */
  readonly blind: number;
  /** Station id to misses; stations without any are left out. */
  readonly missedAt: Readonly<Record<string, number>>;
  /** Station id to how often its words were believed when they should not have been; the others are left out. */
  readonly fooledAt: Readonly<Record<string, number>>;
}

const noneOf = (): Record<Action, number> => byAction(() => 0);
export const EMPTY_TALLY: Tally = {
  solved: noneOf(), missed: noneOf(), misused: noneOf(), unanswered: 0, lastMoment: 0, quick: 0, blind: 0, missedAt: {}, fooledAt: {},
};

export const totalOf = (counts: Readonly<Record<string, number>>): number => Object.values(counts).reduce((a, b) => a + b, 0);

export function tallyOf(results: readonly Result[]): Tally {
  const solved = noneOf();
  const missed = noneOf();
  const misused = noneOf();
  const missedAt: Record<string, number> = {};
  const fooledAt: Record<string, number> = {};
  let unanswered = 0;
  let lastMoment = 0;
  let quick = 0;
  let blind = 0;
  for (const { incident, outcome, action, fooled, blind: early, left } of results) {
    if (outcome === 'correct') {
      solved[incident.answer] += 1;
      if (left <= LAST_MOMENT) lastMoment += 1;
      if (left >= incident.duration * QUICK) quick += 1;
      if (early) blind += 1;
      continue;
    }
    // Not answering a call that wants no answer is no miss.
    if (incident.call?.free) continue;
    missed[incident.answer] += 1;
    missedAt[incident.station] = (missedAt[incident.station] ?? 0) + 1;
    if (fooled) fooledAt[incident.station] = (fooledAt[incident.station] ?? 0) + 1;
    if (action === null) unanswered += 1;
    else misused[action] += 1;
  }
  return { solved, missed, misused, unanswered, lastMoment, quick, blind, missedAt, fooledAt };
}

export function addTallies(a: Tally, b: Tally): Tally {
  const sum = (x: Readonly<Record<Action, number>>, y: Readonly<Record<Action, number>>) => byAction((k) => x[k] + y[k]);
  const at = (x: Readonly<Record<string, number>>, y: Readonly<Record<string, number>>): Record<string, number> => {
    const all = { ...x };
    for (const [station, n] of Object.entries(y)) all[station] = (all[station] ?? 0) + n;
    return all;
  };
  return {
    solved: sum(a.solved, b.solved),
    missed: sum(a.missed, b.missed),
    misused: sum(a.misused, b.misused),
    unanswered: a.unanswered + b.unanswered,
    lastMoment: a.lastMoment + b.lastMoment,
    quick: a.quick + b.quick,
    blind: a.blind + b.blind,
    missedAt: at(a.missedAt, b.missedAt),
    fooledAt: at(a.fooledAt, b.fooledAt),
  };
}

/** Everything about a finished night that series, titles, badges and screens need. */
export interface NightRun {
  readonly seed: number;
  readonly night: number;
  readonly conditions: readonly ConditionKind[];
  readonly won: boolean;
  /** Real seconds played, and the full length of a night. */
  readonly elapsed: number;
  readonly nightSeconds: number;
  /** In-game minutes since 00:00. */
  readonly clockMinutes: number;
  /** The meter at the end. */
  readonly meter: number;
  readonly score: number;
  /** The part of the score that was a surprise bonus. */
  readonly bonus: number;
  /** Longest row of correct answers. */
  readonly bestStreak: number;
  readonly rests: number;
  readonly chain: 'solved' | 'failed' | 'none';
  /** An hour played to its end with a fair number of incidents and no mistake. */
  readonly cleanHour: boolean;
  /** Seconds that were left at the tightest save; null without one. */
  readonly closest: number | null;
  readonly hourlyScores: readonly number[];
  readonly tally: Tally;
  /**
   * For each scripted call of the night, in order: whether it was met the right way. One
   * that costs nothing and asks to be left alone is also met by leaving it alone.
   */
  readonly calls: readonly boolean[];
}

export function summarizeNight({ game, plan, rests, config }: World): NightRun {
  const { elapsed } = game;
  // A free call that went wrong costs nothing, so it breaks no streak and spoils no hour either.
  const results = game.results.filter((r) => r.outcome === 'correct' || !r.incident.call?.free);
  let streak = 0;
  let bestStreak = 0;
  for (const { outcome } of results) {
    streak = outcome === 'correct' ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
  }
  const cleanHour = config.hours.some((_, hour) => {
    if (elapsed < (hour + 1) * config.secondsPerHour) return false;
    const inHour = results.filter((r) => Math.floor(r.at / config.secondsPerHour) === hour);
    return inHour.length >= CLEAN_HOUR_MIN && inHour.every((r) => r.outcome === 'correct');
  });
  const saves = results.filter((r) => r.outcome === 'correct').map((r) => r.left);
  return {
    seed: plan.seed,
    night: plan.night,
    conditions: plan.conditions,
    won: game.status === 'won',
    elapsed,
    nightSeconds: game.nightSeconds,
    clockMinutes: game.clockMinutes,
    meter: game.meter,
    score: game.score,
    bonus: game.bonus,
    bestStreak, rests, cleanHour,
    chain: game.chainOutcome,
    closest: saves.length > 0 ? Math.min(...saves) : null,
    hourlyScores: game.hourlyScores,
    tally: tallyOf(game.results),
    calls: plan.script.calls.map(({ call }) => {
      const result = game.results.find((r) => r.incident.call === call);
      const leftAlone = (result?.action ?? null) === null;
      return result?.outcome === 'correct' || (leftAlone && call.free && call.answer === 'ignore');
    }),
  };
}

/** The action whose alarms went wrong most, or null after a flawless run. */
export function worstAction({ missed }: Tally): Action | null {
  const worst = ACTIONS.reduce((a, b) => (missed[b] > missed[a] ? b : a));
  return missed[worst] > 0 ? worst : null;
}

/** Id of the station that was missed most, or null after a flawless run. */
export const worstStation = ({ missedAt }: Tally): string | null => mostIn(missedAt);

/** Id of the station whose words fooled the player most, or null if none did. */
export const craftiestStation = ({ fooledAt }: Tally): string | null => mostIn(fooledAt);

function mostIn(counts: Readonly<Record<string, number>>): string | null {
  const entries = Object.entries(counts);
  return entries.length === 0 ? null : entries.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
