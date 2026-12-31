import { describe, expect, it } from 'vitest';
import { TWISTS, twistOf } from './week';

describe('the twist of an evening', () => {
  const year = Array.from({ length: 156 }, (_, evenings) => twistOf(evenings));

  it('is an ordinary evening the first time and every third after it, and the others take turns', () => {
    year.forEach((twist, n) => expect(twist === 'plain', String(n)).toBe(n % 3 === 0));
    const special = year.filter((t) => t !== 'plain');
    for (let i = 0; i + 4 <= special.length; i += 4) expect(new Set(special.slice(i, i + 4)).size).toBe(4);
    special.slice(1).forEach((t, i) => expect(t).not.toBe(special[i]));
    expect(new Set(year)).toEqual(new Set(TWISTS));
  });

  it('is the same for whoever asks, and never fails', () => {
    // Pinned: a new version must not change what a building is told is on tonight
    expect(year.slice(0, 12)).toEqual(PINNED);
    for (const odd of [-5, 0.5, 1e4]) expect(TWISTS).toContain(twistOf(odd));
  });
});
const PINNED: readonly string[] = ['plain', 'crowd', 'quiet', 'plain', 'cat', 'blackout', 'plain', 'quiet', 'crowd', 'plain', 'cat', 'blackout'];
