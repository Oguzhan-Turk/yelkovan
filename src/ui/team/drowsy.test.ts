import { expect, it } from 'vitest';
import { TEAM } from '../../team/config';
import { sleepiness, staysLit } from './drowsy';

it('falls asleep over the last half minute, and is awake at once', () => {
  expect(sleepiness(null, 5_000)).toBe(0);
  expect(sleepiness(100_000, 100_000 - TEAM.drowsyMs)).toBe(0);
  expect(sleepiness(100_000, 100_000 - TEAM.drowsyMs / 2)).toBeCloseTo(0.5);
  expect(sleepiness(100_000, 101_000)).toBe(1);
});

it('one window after the other, and none comes back by itself', () => {
  const lit = (sleepy: number): string[] => Array.from({ length: 18 }, (_, n) => n).filter((n) => staysLit(Math.floor(n / 6), n % 6, 6, 3, sleepy)).map(String);
  let before = lit(0);
  expect(before).toHaveLength(18);
  for (let s = 0.05; s <= 1.0001; s += 0.05) {
    const now = lit(s);
    expect(before.length - now.length).toBeLessThanOrEqual(1);
    for (const n of now) expect(before).toContain(n);
    before = now;
  }
  expect(before).toEqual([]);
});
