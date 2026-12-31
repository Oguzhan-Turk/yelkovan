import type { Team } from '../word-game/rules';
import type { View } from '../word-game/view';

/**
 * The hourglass of docs/kelime-oyunu.md §15 as this screen shows it. The server keeps the time; here it is only decided which
 * clock the glass goes by (never one that would tell a card before it has turned) and what is to be seen and heard of it.
 * Pure. Moments are milliseconds on the room's clock.
 */
export type Running = NonNullable<View['clock']> & { readonly team: Team };
export interface Sand {
  /** The clock in the glass. */
  readonly shown: Running | null;
  /** Since when the glass keeps the one from before, or has none to go by. */
  readonly held: number | null;
  /** Turns that time has ended, as far as this screen has sounded them. */
  readonly rung: number;
  /** The last second that was ticked. */
  readonly said: number;
}
export type Grain = 'turns' | 'other' | 'gong' | 'tick';
/** The glass glows and the owls lean, and the last seconds are ticked. */
export const LOW_MS = 10_000, TICK_MS = 3000;

export const newSand = (v: View | null): Sand => ({ shown: v?.clock ? { ...v.clock, team: v.turn } : null, held: null, rung: v?.rung ?? 0, said: 0 });

/** What is left in the glass. It does not run while it stands still, nor while this screen keeps it from before. */
export function sandLeft(s: Sand, now: number): number | null {
  const c = s.shown;
  return c ? Math.max(0, Math.min(c.full, c.ends - Math.max(s.held ?? now, c.still))) : null;
}
export const flows = (s: Sand, now: number): boolean => !!s.shown && s.held === null && now >= s.shown.still && (sandLeft(s, now) ?? 0) > 0;

/** `hold`: something has happened that this screen has not shown yet. */
export function turnSand(before: Sand, v: View, hold: boolean, now: number): readonly [Sand, readonly Grain[]] {
  const events: Grain[] = [];
  let s = before;
  if (hold || !v.clock) s = s.held === null ? { ...s, held: now } : s;
  else {
    const was = s.shown;
    const is: Running = { ...v.clock, team: v.turn };
    if (was && was.team !== is.team) events.push('other');
    else if (was?.part === 'clue' && is.part === 'guess') events.push('turns');
    s = { ...s, shown: is, held: null };
  }
  if (!hold && v.rung > s.rung) {
    events.push('gong');
    s = { ...s, rung: v.rung };
  }
  const left = sandLeft(s, now);
  if (left === null || left > TICK_MS) s = s.said ? { ...s, said: 0 } : s;
  else if (flows(s, now) && Math.ceil(left / 1000) !== s.said) {
    events.push('tick');
    s = { ...s, said: Math.ceil(left / 1000) };
  }
  return [s, events];
}
