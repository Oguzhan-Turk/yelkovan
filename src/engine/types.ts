export const ACTIONS = ['restart', 'rollback', 'scale', 'ignore'] as const;
/** The four things a player can do. An alarm's category is its correct action. */
export type Action = (typeof ACTIONS)[number];

export const byAction = <T>(value: (action: Action) => T): Record<Action, T> => ({
  restart: value('restart'), rollback: value('rollback'), scale: value('scale'), ignore: value('ignore'),
});

export interface Alarm {
  /** Name of the station the alarm comes from. */
  readonly source: string;
  readonly text: string;
  /** The part of `text` that gives the answer away, as [start, end). */
  readonly clue: readonly [start: number, end: number];
}

/**
 * What a station says about its alarm, in its own voice (docs/game-design-faz-10.md). Only the
 * alarm's own text is to be trusted: the answer always follows from that alone.
 */
export interface Speech {
  readonly say: string;
  /** The action a careless listener would pick; null when it tells nothing. */
  readonly sounds: Action | null;
  /** It sounds like an action, and that is the wrong one. */
  readonly bluff: boolean;
  /** What the station says when it is over: after a right answer, after a wrong one, and when nobody came. */
  readonly after: string;
  readonly wrong: string;
  readonly late: string;
}

/** An incident a night is told to have, at a fixed moment, on top of its regular ones. */
export interface ScriptedCall {
  /** In-game minutes since 00:00. */
  readonly clockMinutes: number;
  /** Station id. */
  readonly station: string;
  readonly alarm: Alarm;
  readonly answer: Action;
  /** Nothing the player does or leaves undone costs anything; the right action still scores. */
  readonly free: boolean;
}

export interface Incident {
  readonly id: number;
  /** Station id; a station holds at most one incident. */
  readonly station: string;
  /** What there is to see. Always true. */
  readonly alarm: Alarm;
  /** null for parts of a chain and for calls: they tell their own story. */
  readonly speech: Speech | null;
  readonly answer: Action;
  /** Part of the night's chain failure. */
  readonly chain: boolean;
  /** The scripted call it is, if it is one. */
  readonly call: ScriptedCall | null;
  /** In-game hour it appeared in. */
  readonly hour: number;
  /** Total lifetime in seconds, fixed at spawn; the team's floors stretch it right then (team/floor.ts). */
  duration: number;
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
  /** Wrong in just the way the station's words suggested. */
  readonly fooled: boolean;
  /** Right on the station's words alone, before there was a fact to see. */
  readonly blind: boolean;
  /** Seconds that were left. */
  readonly left: number;
  /** Seconds into the night. */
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
      /** Meter lost, in thousandths of a percent. */
      readonly cost: number;
      /** Meter given back, in thousandths of a percent; only at the top of the combo. */
      readonly healed: number;
      /** A mistake that would have cost something, but was let off. */
      readonly forgiven: boolean;
      /** Wrong in just the way the station's words suggested. */
      readonly fooled: boolean;
      /** Right on the station's words alone, before there was a fact to see. */
      readonly blind: boolean;
    }
  | {
      readonly type: 'chain';
      readonly phase: 'open' | 'solved' | 'failed';
      readonly title: string;
      readonly points: number;
    }
  /** `bonus`: extra points for making it through a surprise night, already in the score. */
  | { readonly type: 'end'; readonly status: 'won' | 'lost'; readonly bonus: number };

export interface Point {
  readonly x: number;
  readonly y: number;
}
