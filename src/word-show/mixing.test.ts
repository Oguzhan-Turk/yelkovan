import { describe, expect, it } from 'vitest';
import { MIX, cardOn, landsAt, leftAt, mixing, slotAt, turnAt } from './mixing';

const seat = (x: number) => ({ x, y: 400, k: 0.4 });
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, team: i % 2 ? 'red' as const : 'blue' as const, from: i ? seat(100) : null, to: seat(900) }));

describe('the lever', () => {
  for (const n of [2, 4, 18, 25]) {
    it(`mixes ${n} in three seconds`, () => {
      const cards = mixing(people(n), 3);
      expect(mixing(people(n), 3)).toEqual(cards);
      for (const step of [0, 1, 2] as const) expect(new Set(cards.map((c) => c.slots[step])).size).toBe(n);
      for (const c of cards) {
        // Everybody changes places, both times
        expect(c.slots[0]).not.toBe(c.slots[1]);
        expect(c.slots[1]).not.toBe(c.slots[2]);
        expect(turnAt(c) + MIX.flip).toBeLessThan(MIX.goes);
        expect(landsAt(c)).toBeLessThanOrEqual(MIX.end);
        expect(cardOn(c, MIX.end)).toBeNull();
        // No colour before the silence is over
        expect(cardOn(c, MIX.turns)!.turned).toBe(0);
        if (c.from) expect(cardOn(c, leftAt(c) - 0.01)).toBeNull();
        else expect(cardOn(c, 0)).toMatchObject(slotAt(c.slots[0]));
        // It jumps nowhere
        let was = cardOn(c, leftAt(c) + 0.001)!;
        for (let t = leftAt(c) + 0.01; t < landsAt(c); t += 0.01) {
          const is = cardOn(c, t)!;
          expect(Math.hypot(is.x - was.x, is.y - was.y)).toBeLessThan(75);
          was = is;
        }
      }
    });
  }
  it('leaves whoever has got no seat on the board, uncoloured', () => {
    const [last] = mixing([{ id: 1, team: null, from: null, to: null }, ...people(3)], 1);
    expect(cardOn(last!, MIX.end)).toMatchObject({ ...slotAt(last!.slots[2]), turned: 0 });
  });
});
