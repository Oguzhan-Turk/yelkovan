import { describe, expect, it } from 'vitest';
import { noStats, type Stats } from './person';
import { awardTitles, type Candidate } from './titles';

const player = (id: number, home: number, stats: Partial<Stats> = {}): Candidate => ({ id, home, watch: false, stats: { ...noStats(), ...stats } });

describe('titles', () => {
  it('make a hero of whoever solved most on each floor, never of whoever got most wrong', () => {
    const titles = awardTitles([
      player(1, 0, { solved: 12, wrong: 1 }), player(2, 0, { solved: 9, wrong: 30 }),
      player(3, 1, { solved: 4, wrong: 9 }), player(4, 1, { solved: 7 }),
    ], 1);
    expect([1, 2, 3, 4].map((id) => titles.get(id) === 'hero')).toEqual([true, false, false, true]);
  });

  it('go to whoever did most of something, once each', () => {
    const titles = awardTitles([
      player(1, 0, { solved: 20, rides: 9 }), player(2, 0, { solved: 3, rides: 5 }), player(3, 0, { solved: 3, rides: 2, asGuest: 4 }),
      player(4, 0, { basement: 1 }), player(5, 0, { queuedMs: 9000 }), { ...player(6, 0), watch: true, home: null },
    ], 1);
    expect([...titles].sort((a, b) => a[0] - b[0]).map(([, t]) => t)).toEqual(['hero', 'elevator', 'guest', 'basement', 'coffee', 'owl']);
  });

  it('leave nobody without one, even when nobody did anything', () => {
    const titles = awardTitles(Array.from({ length: 20 }, (_, i) => player(i + 1, i % 4)), 3);
    expect(titles.size).toBe(20);
    expect([...titles.values()]).not.toContain('hero');
  });

  it('say nothing that is not true: a good neighbour has been next door, a light has mended something, a dawn has come', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const idle = Array.from({ length: 8 }, (_, i) => player(i + 1, i % 2));
      expect([...awardTitles(idle, seed, false).values()].filter((t) => ['neighbour', 'light', 'dawn', 'guest', 'elevator', 'walker'].includes(t))).toEqual([]);
      expect(awardTitles([...idle, player(9, 0, { visits: 1, rides: 1 })], seed).get(9)).toBe('neighbour');
    }
  });
});
