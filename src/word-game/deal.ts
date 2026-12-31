import { createRng, shuffled } from '../engine/rng';
import { WORD_GAME } from './config';

export type Team = 'blue' | 'red';
export type Owner = Team | 'none' | 'cat';
export const other = (team: Team): Team => (team === 'blue' ? 'red' : 'blue');

/**
 * Two, because the words lie open on the board: whoever finds out how they were mixed (boards.ts) must not have the key with
 * it. Both are the server's, and neither is ever sent.
 */
export interface Seeds {
  readonly words: number;
  /**
   * Several numbers of 32 bits. One alone would leave four thousand million keys, and late in a game the open cards
   * rule out so many of them that a program could tell what the rest are.
   */
  readonly key: readonly number[];
}
export interface Deal {
  readonly words: readonly string[];
  /** Whose each word is, in the same order. */
  readonly key: readonly Owner[];
  /** Has nine and begins. */
  readonly first: Team;
}
const { board } = WORD_GAME;
export const CARDS = board.first + board.second + board.none + board.cat;

/** Gives the words of one board (boards.ts) their owners. `first`: only where it is not for the dice, as against an imaginary rival. */
export function deal(words: readonly string[], seeds: Seeds, first?: Team): Deal {
  if (words.length !== CARDS) throw new Error(`a board is ${CARDS} words`);
  const dice = seeds.key.map((seed) => createRng(seed));
  const rng = (): number => dice.reduce((sum, die) => sum + die(), 0) % 1;
  const starts = first ?? (rng() < 0.5 ? 'blue' : 'red');
  const counts: readonly (readonly [Owner, number])[] = [[starts, board.first], [other(starts), board.second], ['none', board.none], ['cat', board.cat]];
  return { words, key: shuffled(rng, counts.flatMap(([owner, n]) => Array.from({ length: n }, () => owner))), first: starts };
}
