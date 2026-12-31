import { expect, it } from 'vitest';
import { SHOW } from './config';
import { BOOTH, BOW, DESK_FRONT, DESK_TOP, FLOOR, LEDGE_Y, SCORE_Y, STAGE, TALL, TIERS, TOWER, lowered, placeOf, plateOf, seatAt, seating, tierOf } from './seats';

const sizes = Array.from({ length: SHOW.team.most }, (_, i) => i + 1);

it.each(sizes)('a team of %i has a seat for everybody, in a tower as high as it needs', (n) => {
  const team = Array.from({ length: n }, (_, i) => i);
  const rows = seating(team);
  expect(rows.flat()).toEqual(team);
  const tiers = rows.map((_, i) => tierOf(rows.length, i));
  // The front row is always on the lowest floor, and the floors have no gaps
  expect(tiers).toEqual(tiers.map((_, i) => TIERS.length - rows.length + i));
  for (const name of team) expect(placeOf(TOWER.x.up, rows, name)).not.toBeNull();
});

it.each(sizes)('a team of %i: nobody stands on another', (n) => {
  const rows = seating(Array.from({ length: n }, (_, i) => i));
  rows.forEach((row, i) => {
    const tier = tierOf(rows.length, i);
    const seats = row.map((_, q) => seatAt(TOWER.x.up, tier, q, row.length));
    for (let q = 1; q < seats.length; q++) {
      const [a, b] = [plateOf(tier, seats[q - 1]!, row.length), plateOf(tier, seats[q]!, row.length)];
      // Names stay apart
      expect(b.x - (a.x + a.w)).toBeGreaterThanOrEqual(1);
    }
    // Inside the tower
    for (const s of seats) expect(Math.abs(s.x - TOWER.x.up)).toBeLessThanOrEqual(TIERS[tier]!.half - 20);
    if (i) {
      // A head is under the desk of the row behind, not over its name
      const above = TIERS[tier - 1]!.feet - DESK_TOP + BOW + DESK_FRONT - 4;
      for (const s of seats) expect(s.y - TALL * s.k).toBeGreaterThanOrEqual(above - 26);
    }
  });
  // The first floor under the booth: its ledge and lamps (14 under it) are over their heads
  const under = seatAt(TOWER.x.up, tierOf(rows.length, 0), 1, 3);
  expect(under.y - TALL * under.k).toBeGreaterThanOrEqual(LEDGE_Y + lowered(rows.length) + 14);
  expect(BOOTH.y + BOOTH.h + 31).toBeLessThan(LEDGE_Y);
  // The names of the front row are over the lamps of the score
  const front = seatAt(TOWER.x.up, TIERS.length - 1, 0, 3);
  expect(plateOf(TIERS.length - 1, front, 3).y + 20).toBeLessThan(SCORE_Y - 10);
  expect(SCORE_Y).toBeLessThan(FLOOR);
});

it('the two towers mirror each other, and the floor in front of them is inside the window', () => {
  expect(TOWER.x.up + TOWER.x.down).toBe(1173);
  expect(STAGE.lane).toBeLessThan(781);
  expect(STAGE.bell.y).toBeLessThan(781);
});
