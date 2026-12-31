import { describe, expect, it } from 'vitest';
import { WORDS } from '../content/word-list';
import { CARDS, deal, other } from './deal';

const seeds = (n: number) => ({ words: n, key: [n * 7919 + 1, n, 3, 4] });

const on = WORDS.slice(0, CARDS);

describe('dealing', () => {
  it('every key has nine, eight, seven and the cat, and whoever has nine begins', () => {
    const firsts = new Set<string>();
    for (let n = 0; n < 200; n++) {
      const { words, key, first } = deal(on, seeds(n));
      const count = (o: string) => key.filter((k) => k === o).length;
      expect([words, count(first), count(other(first)), count('none'), count('cat')]).toEqual([on, 9, 8, 7, 1]);
      firsts.add(first);
    }
    expect(firsts.size).toBe(2);
  });
  it('the same seeds deal the same key, another with another seed, and every part of it counts', () => {
    const a = deal(on, { words: 1, key: [2, 5] });
    expect(deal(on, { words: 3, key: [2, 5] })).toEqual(a);
    expect(deal(on, { words: 1, key: [2, 6] }).key).not.toEqual(a.key);
    expect(() => deal(on.slice(1), seeds(1))).toThrow();
  });
  it('can be told who begins', () => {
    for (let n = 0; n < 20; n++) expect(deal(on, seeds(n), 'red').key.filter((k) => k === 'red')).toHaveLength(9);
  });
});
