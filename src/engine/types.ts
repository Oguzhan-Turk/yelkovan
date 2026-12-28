export const ACTIONS = ['restart', 'rollback', 'scale', 'ignore'] as const;
/** The four things a player can do. An alarm's category is its correct action. */
export type Action = (typeof ACTIONS)[number];

export const SERVICES = [
  'api-gateway',
  'payment-service',
  'auth-service',
  'order-db',
  'notification-worker',
] as const;
export type Service = (typeof SERVICES)[number];

export interface AlarmTemplate {
  readonly service: Service;
  readonly text: string;
}

export interface Card {
  readonly id: number;
  readonly service: Service;
  readonly text: string;
  /** Misleading secondary detail; never the real clue. */
  readonly detail: string | null;
  readonly answer: Action;
  /** Total lifetime in seconds, fixed when the card spawns. */
  readonly duration: number;
  /** Seconds left. */
  remaining: number;
}

export type Outcome = 'correct' | 'wrong' | 'needless' | 'timeout';
export type Status = 'playing' | 'won' | 'lost';

export type GameEvent =
  | { readonly type: 'hour'; readonly hour: number; readonly unlocked: readonly Action[] }
  | { readonly type: 'spawn'; readonly card: Card }
  | {
      readonly type: 'resolve';
      readonly card: Card;
      readonly outcome: Outcome;
      readonly points: number;
      /** Uptime lost, in thousandths of a percent. */
      readonly cost: number;
    }
  | { readonly type: 'end'; readonly status: 'won' | 'lost' };
