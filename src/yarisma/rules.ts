import { ended, left, type Clue, type End, type Game as Cords, type Owner } from '../kelime/rules';
import { SHOW } from './config';

/**
 * The word game as a quiz show: pure, and without a clock. Darts only say what somebody thinks.
 * A word is opened from the desk once enough of the team think so, and otherwise by walking up to it, alone.
 */
export type { Clue, End, Owner };
export { left };
export interface Game extends Pick<Cords, 'owner' | 'open'> {
  readonly clue: Clue | null;
  /** Words opened with this clue. */
  readonly used: number;
  /** Whose darts are on a word, in the order they landed. */
  readonly darts: Readonly<Record<string, readonly string[]>>;
  /** Wrong words that somebody has opened alone in this game. */
  readonly wrongs: Readonly<Record<string, number>>;
  /** Right ones. */
  readonly dared: Readonly<Record<string, number>>;
  readonly over: End | null;
  /** So many darts open a word from the desk. */
  readonly need: number;
}
/** In a large team two agree about almost anything. And it is never more than there are guessers: one alone at the desks could not open anything. */
export const needed = (team: number): number => Math.max(1, Math.min(team, SHOW.together + (team >= SHOW.many ? 1 : 0)));
export const start = (owner: Game['owner'], team = 5): Game => ({ need: needed(team), owner, open: {}, clue: null, used: 0, darts: {}, wrongs: {}, dared: {}, over: null });
export const give = (g: Game, clue: Clue): Game => (g.over || g.clue ? g : { ...g, clue, used: 0, darts: {} });

export const on = (g: Game, word: string): readonly string[] => g.darts[word] ?? [];
const thrown = (g: Game, name: string): number => Object.values(g.darts).filter((names) => names.includes(name)).length;
/** However large the number, nobody has more darts than this in their hand. */
export const MOST_DARTS = 4;
/** As many as the number and one more: enough to show everything somebody thinks of at once. */
export const quiver = (g: Game, name: string): number => (g.clue ? Math.min(MOST_DARTS, g.clue.number + 1) - thrown(g, name) : 0);
export const canThrow = (g: Game, name: string, word: string): boolean => !g.over && !!g.owner[word] && !g.open[word] && !on(g, word).includes(name) && quiver(g, name) > 0;
export const toss = (g: Game, name: string, word: string): Game => (canThrow(g, name, word) ? { ...g, darts: { ...g.darts, [word]: [...on(g, word), name] } } : g);
export const takeBack = (g: Game, name: string, word: string): Game => (on(g, word).includes(name) ? { ...g, darts: { ...g.darts, [word]: on(g, word).filter((n) => n !== name) } } : g);

/** It opens from the desk. */
export const agreed = (g: Game, word: string): boolean => on(g, word).length >= g.need;
export const canOpen = (g: Game, word: string): boolean => !g.over && g.clue !== null && !!g.owner[word] && !g.open[word];
/** How often somebody has to go around the cone first. */
export const laps = (g: Game, name: string): number => Math.min(SHOW.walk.laps, g.wrongs[name] ?? 0);
export const stopped = (hits: number): boolean => hits >= SHOW.hits;

const count = (all: Readonly<Record<string, number>>, name: string): Readonly<Record<string, number>> => ({ ...all, [name]: (all[name] ?? 0) + 1 });
/** `alone`: who walked up to it. A word that enough darts were on was nobody's own doing. */
export function open(g: Game, word: string, alone: string | null = null): Game {
  if (!canOpen(g, word) || (!alone && !agreed(g, word))) return g;
  const what = g.owner[word]!;
  const next: Game = {
    ...g, open: { ...g.open, [word]: what }, used: g.used + 1, darts: { ...g.darts, [word]: [] },
    ...(alone && (what === 'ours' ? { dared: count(g.dared, alone) } : { wrongs: count(g.wrongs, alone) })),
  };
  const over = ended(next);
  if (what === 'ours' && !over && next.used <= g.clue!.number) return next;
  return { ...next, clue: null, used: 0, darts: {}, over };
}
export const canPass = (g: Game): boolean => !g.over && g.clue !== null && g.used > 0;
export const pass = (g: Game): Game => (canPass(g) ? { ...g, clue: null, used: 0, darts: {} } : g);
/** How full the booth is after a word. A joke at the expense of whoever sits in it: it ends nothing. */
export const soak = (level: number, right: boolean): number => Math.min(SHOW.water.most, Math.max(0, level + (right ? -SHOW.water.right : SHOW.water.wrong)));
/** The other team opens one: its own, or nobody's by mistake. It never wakes the cat in this trial. */
export function rival(g: Game, word: string): Game {
  if (g.over || g.clue || !['theirs', 'none'].includes(g.owner[word] ?? '') || g.open[word]) return g;
  const next: Game = { ...g, open: { ...g.open, [word]: g.owner[word]! } };
  return { ...next, over: ended(next) };
}
