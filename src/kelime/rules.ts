/**
 * One floor against an imaginary rival (docs/game-design-faz-13.md §2.1): the rules of a trial, pure and without a clock.
 * Words are not guessed one by one: cords are plugged into them, in an order, and one pull of the lever tries them all.
 */
export type Owner = 'ours' | 'theirs' | 'none' | 'cat';
export type End = 'won' | 'lost' | 'cat';
export interface Clue { readonly word: string; readonly number: number }
export interface Game {
  readonly owner: Readonly<Record<string, Owner>>;
  readonly open: Readonly<Record<string, Owner>>;
  readonly clue: Clue | null;
  /** Words that have been tried with this clue. */
  readonly used: number;
  /** Plugged in and not yet tried, in the order in which the light will reach them. */
  readonly cords: readonly string[];
  readonly over: End | null;
}
export const start = (owner: Game['owner']): Game => ({ owner, open: {}, clue: null, used: 0, cords: [], over: null });
type Table = Pick<Game, 'owner' | 'open'>;
export const left = (g: Table, whose: Owner): string[] => Object.keys(g.owner).filter((w) => g.owner[w] === whose && !g.open[w]);
export const give = (g: Game, clue: Clue): Game => (g.over || g.clue ? g : { ...g, clue, used: 0, cords: [] });
/** The number and one more, less what has been tried and what is plugged in. */
export const plugs = (g: Game): number => (g.clue ? g.clue.number + 1 - g.used - g.cords.length : 0);
export const plug = (g: Game, word: string): Game => (g.over || plugs(g) < 1 || g.open[word] || !g.owner[word] || g.cords.includes(word) ? g : { ...g, cords: [...g.cords, word] });
export const unplug = (g: Game, word: string): Game => (g.cords.includes(word) ? { ...g, cords: g.cords.filter((w) => w !== word) } : g);
/** So many have to hang on the lever before it gives way: more than half. */
export const heavy = (people: number): number => Math.floor(people / 2) + 1;
/** Without a single cord a pull ends the turn, but not before anything has been tried. */
export const canPull = (g: Game): boolean => !g.over && g.clue !== null && (g.cords.length > 0 || g.used > 0);
export const pass = (g: Game): Game => (canPull(g) && g.cords.length === 0 ? { ...g, clue: null, used: 0 } : g);

export const ended = (g: Table): End | null => (Object.values(g.open).includes('cat') ? 'cat' : !left(g, 'ours').length ? 'won' : !left(g, 'theirs').length ? 'lost' : null);
/** The light reaches the next word. A wrong one tears out every cord behind it. */
export function light(g: Game): Game {
  const [word, ...rest] = g.cords;
  if (!word || g.over || !g.clue) return g;
  const what = g.owner[word]!;
  const next: Game = { ...g, open: { ...g.open, [word]: what }, used: g.used + 1, cords: rest };
  const over = ended(next);
  const goesOn = what === 'ours' && !over && next.used <= g.clue.number;
  return goesOn ? next : { ...next, clue: null, used: 0, cords: [], over };
}
/** The rival finds one word of its own in each of its turns. */
export function rival(g: Game, word: string): Game {
  if (g.over || g.clue || g.owner[word] !== 'theirs' || g.open[word]) return g;
  const next: Game = { ...g, open: { ...g.open, [word]: 'theirs' } };
  return { ...next, over: ended(next) };
}
