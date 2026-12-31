import { describe, expect, it } from 'vitest';
import { createRng, type Rng } from '../engine/rng';
import { mixed, type Sides } from './mix';
import type { Id, Team } from './rules';

const range = (n: number): Id[] => Array.from({ length: n }, (_, i) => i + 1);
const sides = (t: Readonly<Record<Team, readonly Id[]>>): Sides => new Map((['blue', 'red'] as const).flatMap((team) => t[team].map((id) => [id, team] as const)));
/** The two teams whatever their colours. */
const split = (s: Sides, among: readonly Id[] = [...s.keys()].sort((a, b) => a - b)): string => among.map((id) => (s.get(id) === s.get(among[0]!) ? 1 : 0)).join('');
const NOBODY: Sides = new Map();
const evening = (n: number, games: number, roll: Rng): Sides[] => {
  const played: Sides[] = [];
  for (let i = 0; i < games; i++) played.push(sides(mixed(range(n), played, played.at(-1) ?? NOBODY, roll)));
  return played;
};
const pairs = (played: readonly Sides[], n: number): number[] => range(n).flatMap((a) => range(a - 1).map((b) => played.filter((g) => g.get(a) === g.get(b)).length));

describe('two teams by the lever', () => {
  it('are of one size, or one more, and hold everybody once', () => {
    for (let n = 4; n <= 18; n++) {
      const { blue, red } = mixed(range(n), [], NOBODY, createRng(n));
      expect(Math.abs(blue.length - red.length), String(n)).toBe(n % 2);
      expect([...blue, ...red].sort((a, b) => a - b)).toEqual(range(n));
    }
  });
  it('let everybody sit with everybody: four people have three ways, and each comes once', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const played = evening(4, 6, createRng(seed));
      for (const three of [played.slice(0, 3), played.slice(3)]) expect(new Set(three.map((g) => split(g))).size).toBe(3);
      expect(new Set(pairs(played, 4))).toEqual(new Set([2]));
    }
  });
  it('never come back at once, and pairs repeat as little as they can', () => {
    for (let seed = 1; seed <= 6; seed++) for (const n of [5, 7, 8, 11]) {
      const roll = createRng(seed);
      const played = evening(n, 10, roll);
      played.slice(1).forEach((g, i) => expect(split(g)).not.toBe(split(played[i]!)));
      const times = pairs(played, n);
      expect(Math.max(...times) - Math.min(...times), `${n} people: ${times.join()}`).toBeLessThanOrEqual(4);
    }
  });
  it('are not the last ones in other colours, nor with somebody more or less', () => {
    const last: Sides = sides({ blue: [1, 2, 3], red: [4, 5, 6] });
    for (let seed = 1; seed <= 60; seed++) for (const ids of [range(6), range(7), range(5)]) {
      const g = sides(mixed(ids, [last], NOBODY, createRng(seed)));
      const old = ids.filter((id) => last.has(id));
      expect(split(g, old)).not.toBe(split(last, old));
    }
  });
  it('a second pull before a game gives others, if they are as good', () => {
    const seated: Sides = sides({ blue: [1, 2], red: [3, 4] });
    const seen = new Set(range(40).map((seed) => split(sides(mixed(range(4), [], seated, createRng(seed))))));
    expect([...seen].sort()).toEqual(['1001', '1010']);
  });
});
