export const ACTIONS = ['restart', 'rollback', 'scale', 'ignore'] as const;
/** The four things a player can do. An alarm's category is its correct action. */
export type Action = (typeof ACTIONS)[number];

export const TEAMS = ['backend', 'frontend', 'mobile'] as const;
/** Teams own stations and alarms. The player's role is one of them too. */
export type Team = (typeof TEAMS)[number];

export interface Alarm {
  /** Fictional service or app the alarm comes from. */
  readonly source: string;
  readonly text: string;
  /** The part of `text` that gives the answer away, as [start, end). */
  readonly clue: readonly [start: number, end: number];
}

export interface Incident {
  readonly id: number;
  readonly team: Team;
  /** Station id; a station holds at most one incident. */
  readonly station: string;
  readonly alarm: Alarm;
  /** Misleading secondary detail; never the real clue. */
  readonly detail: string | null;
  readonly answer: Action;
  /** Part of the night's chain failure. */
  readonly chain: boolean;
  /** In-game hour it appeared in. */
  readonly hour: number;
  /** Total lifetime in seconds, fixed at spawn. */
  readonly duration: number;
  /** Seconds left. */
  remaining: number;
}

export type Outcome = 'correct' | 'wrong' | 'needless' | 'timeout';
/** How one incident ended. */
export interface Result {
  readonly incident: Incident;
  readonly outcome: Outcome;
  /** What the player did; null when nobody came. */
  readonly action: Action | null;
  readonly points: number;
  /** Seconds that were left. */
  readonly left: number;
  /** Seconds into the shift. */
  readonly at: number;
}

export type Status = 'playing' | 'won' | 'lost';

export type GameEvent =
  | { readonly type: 'hour'; readonly hour: number; readonly unlocked: readonly Action[] }
  | { readonly type: 'spawn'; readonly incident: Incident }
  | {
      readonly type: 'resolve';
      readonly incident: Incident;
      readonly outcome: Outcome;
      readonly points: number;
      /** Uptime lost, in thousandths of a percent. */
      readonly cost: number;
    }
  | {
      readonly type: 'chain';
      readonly phase: 'open' | 'solved' | 'failed';
      readonly title: string;
      readonly points: number;
    }
  | { readonly type: 'end'; readonly status: 'won' | 'lost' };

export interface Point {
  readonly x: number;
  readonly y: number;
}
