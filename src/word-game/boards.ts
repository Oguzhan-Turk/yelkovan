import { createRng, deriveSeed, shuffled } from '../engine/rng';
import { WORD_GAME } from './config';

/**
 * Which words a game has (docs/kelime-oyunu.md §13.1). The list is mixed once and dealt out in boards, a pass: no word
 * comes a second time before every board of the pass has been played. Pure: the list, a number to mix by and the number of
 * the game go in. The key is none of this; its dice are its own.
 */
export interface Draw {
  /** What the mixing goes by. */
  readonly base: number;
  /** Games that have started on it. */
  readonly game: number;
  /** Of the list it was begun with: another list begins anew. */
  readonly list: string;
}

const { board } = WORD_GAME;
const CARDS = board.first + board.second + board.none + board.cat;
/** Boards at the start of a pass that have none of the words of as many at the end of the pass before. */
const APART = 4;

/** A short name for a list: any change to it gives another. */
export function fingerprint(list: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const char of list.join('\n')) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193);
  return `${list.length}-${(hash >>> 0).toString(36)}`;
}

/** For every word, those it may not lie with: they contain it, or it contains them. */
function clashes(list: readonly string[]): ReadonlyMap<string, ReadonlySet<string>> {
  return new Map(list.map((a) => [a, new Set(list.filter((b) => a !== b && (a.includes(b) || b.includes(a))))]));
}

/**
 * One pass: every word goes on a board that still has room for it and holds nothing it clashes with. The hardest to place
 * go first; should the last ones find no place all the same, the whole pass is mixed again.
 */
function pass(list: readonly string[], against: ReadonlyMap<string, ReadonlySet<string>>, base: number, no: number, banned: ReadonlySet<string>): readonly (readonly string[])[] {
  const count = Math.floor(list.length / CARDS);
  // A list too short to keep passes apart does not try
  const apart = count >= 2 * APART ? APART : 0;
  for (let attempt = 0; attempt < 100; attempt++) {
    const rng = createRng(deriveSeed(base, no, attempt));
    // Where the list does not come out even, it is up to the dice who sits this pass out
    const words = shuffled(rng, list).slice(0, count * CARDS);
    const weight = (word: string): number => (apart && banned.has(word) ? 1000 : 0) + against.get(word)!.size;
    words.sort((a, b) => weight(b) - weight(a));
    const boards: string[][] = Array.from({ length: count }, () => []);
    const placed = words.every((word) => {
      const open = boards.filter((on, i) => on.length < CARDS && !(i < apart && banned.has(word)) && !on.some((other) => against.get(word)!.has(other)));
      // By the room that is left, so that they fill evenly
      let at = rng() * open.reduce((sum, on) => sum + CARDS - on.length, 0);
      const to = open.find((on) => (at -= CARDS - on.length) < 0);
      to?.push(word);
      return to !== undefined;
    });
    // Their places on the board are dice too
    if (placed) return boards.map((on) => shuffled(rng, on));
  }
  throw new Error('the list cannot be dealt into boards');
}

/** The words of game number `game`, from 0, of the mix that goes by `base`. */
export function boards(list: readonly string[], base: number, game: number): readonly string[] {
  const count = Math.floor(list.length / CARDS);
  if (count < 1) throw new Error(`the list has no ${CARDS} words`);
  const against = clashes(list);
  let last: ReadonlySet<string> = new Set();
  let dealt: readonly (readonly string[])[] = [];
  // Every pass depends on the one before it, so they are all dealt again: a few milliseconds each
  for (let no = 0; no <= Math.floor(game / count); no++) {
    dealt = pass(list, against, base, no, last);
    last = new Set(dealt.slice(-APART).flat());
  }
  return dealt[game % count]!;
}
