import { describe, expect, it } from 'vitest';
import { CARD, cardAt } from '../yarisma/art';
import { STRIP, nameCards, standingUnder, strip, type At } from './names';

const names = (count: number, claimed?: number) => ({ rows: Array.from({ length: count }, (_, i) => [i + 1, `Ad${i + 1}`, 100 - i] as const), ...(claimed !== undefined && { claimed }) });
const empty = { seated: false, board: false, standing: 1 };

describe('the names on the board', () => {
  it('lie in the places after those who stand there, on the empty board', () => {
    const cards = nameCards(names(3), empty);
    expect(cards.map((c) => c.name)).toEqual(['Ad1', 'Ad2', 'Ad3']);
    // The middle place is ours
    expect(cards.some((c) => c.at.x === cardAt(12).x && c.at.y === cardAt(12).y + CARD.h / 2)).toBe(false);
    expect(new Set(cards.map((c) => `${c.at.x}:${c.at.y}`)).size).toBe(3);
  });

  it('never fill more than the board', () => {
    expect(nameCards(names(40), { ...empty, standing: 4 })).toHaveLength(21);
  });

  /** A plate lies under the shelf of the owls, on the picture, and between the lever and the invitation. */
  const clear = (at: At): void => {
    expect(at.y - at.plate!.h / 2).toBeGreaterThan(730);
    expect(at.y + at.plate!.h / 2).toBeLessThanOrEqual(781);
    expect(at.x - at.plate!.w / 2).toBeGreaterThanOrEqual(STRIP.left);
    expect(at.x + at.plate!.w / 2).toBeLessThanOrEqual(STRIP.right);
  };
  const apart = (all: readonly At[]): boolean => all.every((a, i) => all.every((b, j) => i === j || Math.abs(a.x - b.x) >= (a.plate!.w + b.plate!.w) / 2 || Math.abs(a.y - b.y) >= (a.plate!.h + b.plate!.h) / 2));

  it('are five at most beside an open board, the latest first, and never on a word of it', () => {
    const cards = nameCards(names(9), { ...empty, board: true });
    expect(cards.map((c) => c.n)).toEqual([1, 2, 3, 4, 5]);
    for (const { at } of cards) clear(at);
    expect(cardAt(20).y + CARD.h).toBeLessThan(730);
  });

  it('lie apart from each other and on the strip, however many stand there', () => {
    for (let n = 1; n <= 30; n++) {
      const all = Array.from({ length: n }, (_, i) => strip(i, n));
      all.forEach(clear);
      expect([n, apart(all)]).toEqual([n, true]);
    }
  });

  it('leave the middle of the strip to those who stand, without touching them', () => {
    for (const standing of [1, 3, 8, 25]) {
      const cards = nameCards(names(5), { ...empty, board: true, standing });
      const theirs = Array.from({ length: standing }, (_, i) => standingUnder(i, standing, 5));
      expect(apart([...cards.map((c) => c.at), ...theirs])).toBe(true);
    }
    const cards = nameCards(names(5), { ...empty, board: true });
    expect(standingUnder(0, 1, 5).x).toBeGreaterThan(cards[1]!.at.x);
    expect(standingUnder(0, 1, 5).x).toBeLessThan(cards[2]!.at.x);
  });

  it('are gone once we sit, have said who we are, or the building knows us', () => {
    expect(nameCards(names(3), { ...empty, seated: true })).toEqual([]);
    expect(nameCards(names(3, 2), empty)).toEqual([]);
    expect(nameCards(names(0), empty)).toEqual([]);
    expect(nameCards(null, empty)).toEqual([]);
  });
});
