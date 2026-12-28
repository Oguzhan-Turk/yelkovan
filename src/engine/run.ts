import type { Action, Result, Team } from './types';
import type { World } from './world';

/** Everything about a finished shift that titles, badges and result screens need. */
export interface Run {
  readonly seed: number;
  readonly role: Team;
  readonly won: boolean;
  /** Real seconds played, and the full length of a shift. */
  readonly elapsed: number;
  readonly shiftSeconds: number;
  /** In-game minutes since 00:00. */
  readonly clockMinutes: number;
  readonly uptime: number;
  readonly score: number;
  readonly resolved: number;
  /** Longest row of correct answers. */
  readonly bestStreak: number;
  readonly coffees: number;
  readonly chain: 'solved' | 'failed' | 'none';
  readonly hourlyScores: readonly number[];
  readonly results: readonly Result[];
  readonly worstTeam: Team | null;
  readonly worstAction: Action | null;
}

export function summarizeRun({ game, role, seed, coffees }: World): Run {
  let streak = 0;
  let bestStreak = 0;
  for (const { outcome } of game.results) {
    streak = outcome === 'correct' ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
  }
  return {
    seed, role, coffees, bestStreak,
    won: game.status === 'won',
    elapsed: game.elapsed,
    shiftSeconds: game.shiftSeconds,
    clockMinutes: game.clockMinutes,
    uptime: game.uptime,
    score: game.score,
    resolved: game.resolved,
    chain: game.chainOutcome,
    hourlyScores: game.hourlyScores,
    results: game.results,
    worstTeam: game.worstTeam?.team ?? null,
    worstAction: game.worstCategory?.action ?? null,
  };
}
