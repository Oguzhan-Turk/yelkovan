import { describe, expect, it } from 'vitest';
import { BASEMENT, RIDING } from '../../team/building';
import { TEAM } from '../../team/config';
import type { Here } from './model';
import { rideAt } from './ride';

const here = (from: number, to: number): Here => ({ at: RIDING, from, to, opens: 10_000 + TEAM.ride.ms, rules: null, perks: [] });

describe('a ride', () => {
  for (const later of [false, true]) for (const [from, to] of [[0, 2], [3, 0], [1, BASEMENT]] as const) {
    it(`from ${from} to ${to} is over when the room says so, and never jumps${later ? ', with something to see first' : ''}`, () => {
      const at = (ms: number) => rideAt(here(from, to), 10_000 + ms, later)!;
      expect(at(0)).toMatchObject({ at: from, open: 1, way: 0, inside: 0, shut: 0 });
      expect(at(TEAM.ride.ms)).toMatchObject({ at: to, open: 1, way: 1, inside: 1, shut: 1 });
      let before = at(0);
      for (let ms = 10; ms <= TEAM.ride.ms; ms += 10) {
        const now = at(ms);
        expect(Math.abs(now.open - before.open)).toBeLessThan(0.06);
        expect(now.way).toBeGreaterThanOrEqual(before.way);
        // The rooms change places only while neither is to be seen
        if (now.at !== before.at) expect(now.open).toBe(0);
        // And nobody travels before the doors have closed on them
        if (now.way > 0.02) expect(now.shut).toBe(1);
        before = now;
      }
    });
  }

  it('is none while we stand somewhere', () => {
    expect(rideAt({ ...here(0, 1), at: 0 }, 11_000, false)).toBeNull();
  });
});
