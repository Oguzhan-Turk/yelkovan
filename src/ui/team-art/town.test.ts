import { expect, it } from 'vitest';
import { lotsOf, panesIn } from './town';

it('the town fills the street on both sides, stays out of our house, and nobody lives in two', () => {
  for (const side of [60, 120, 260]) {
    const lots = [...lotsOf(side)].sort((a, b) => a.x - b.x);
    expect(lots[0]!.x).toBeLessThanOrEqual(50 - side);
    expect(lots.at(-1)!.x + lots.at(-1)!.w).toBeGreaterThanOrEqual(50 + side);
    lots.slice(1).forEach((lot, i) => expect(lot.x).toBeGreaterThanOrEqual(lots[i]!.x + lots[i]!.w));
    for (const { x, w } of lots) expect(x + w <= -3 || x >= 103).toBe(true);
  }
  // A phone has no room for any of it
  expect(lotsOf(50)).toEqual([]);
});

it('its windows are inside its walls, above the shops', () => {
  for (const lot of lotsOf(260)) for (const p of panesIn(lot)) {
    expect(p.x).toBeGreaterThanOrEqual(lot.x);
    expect(p.x + p.w).toBeLessThanOrEqual(lot.x + lot.w);
    expect(p.y).toBeGreaterThan(-lot.h);
    expect(p.y + p.h).toBeLessThan(-3);
  }
});
