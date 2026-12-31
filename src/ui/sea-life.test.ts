import { describe, expect, it } from 'vitest';
import { compose, isSea, isSky, lensOf, shoreAt, type Composition } from './panorama';
import { flipRock, leapFrom, leapsAboard, ringAt, rowboatIn, swimmerAt, toRowboat, type Leap } from './sea-life';
import { QUAY_END } from './town';

const WIDE = compose(1173, 781, { x: 12, y: 34, w: 838, h: 640 }, { x: 860, y: 34, w: 300, h: 640 });
const PHONE = compose(375, 812, { x: 0, y: 99, w: 412, h: 310 }, { x: 0, y: 416, w: 375, h: 266 });
const TALL = compose(375, 1000, { x: 12, y: 96, w: 351, h: 262 }, { x: 12, y: 540, w: 351, h: 186 });
const ALL = [['a laptop', WIDE], ['a phone', PHONE], ['a tall phone', TALL]] as const;

/** Everywhere on the water, a few pixels apart. */
const waters = (c: Composition): { x: number; y: number }[] => {
  const spots = [];
  for (let x = 1; x < c.w; x += 17) for (let y = 1; y < c.h; y += 11) if (isSea(c, x, y)) spots.push({ x, y });
  return spots;
};

describe.each(ALL)('the water, on %s', (_, c) => {
  const { house: { x, y, u }, quay, tower } = c;
  const spots = waters(c);

  it('is open, and nothing that stands in it or beside it is part of it', () => {
    expect(isSea(c, 6, c.h - 6)).toBe(true);
    expect(isSea(c, x, y + quay + 8 * u)).toBe(true);
    const boat = rowboatIn(c);
    const at = tower!;
    const lens = lensOf(at);
    const solid = {
      quay: [x, y + quay / 2], foot: [x - 20 * u, y + quay], jetty: [x + (QUAY_END + 6) * u, y + quay - u], post: [x + (QUAY_END + 11.6) * u, y + quay + 2 * u], rowboat: [boat.x, boat.y],
      lamp: [lens.x, lens.y], tower: [at.x, at.y - 9 * at.u], rocks: [at.x - 14 * at.u, at.y + 2 * at.u], pusula: [at.x + 11.2 * at.u, at.y - at.u], hills: [c.w - 4, c.horizon - 3], house: [x, y - 20 * u], sky: [c.w * 0.6, 8],
    };
    for (const [name, [px, py]] of Object.entries(solid)) expect(isSea(c, px!, py!), name).toBe(false);
    for (let px = 0; px < c.w; px += 5) expect(isSea(c, px, shoreAt(c, px)), `shore at ${px}`).toBe(false);
  });

  it('and the sky have nothing in common', () => {
    expect(spots.length).toBeGreaterThan(300);
    for (const at of spots) expect(isSky(c, at.x, at.y)).toBe(false);
  });

  it('is where every fish comes from and where it falls back, to the side it wanted if there is room', () => {
    let asWanted = 0;
    for (const from of spots) for (const dir of [-1, 1] as const) {
      const leap = leapFrom(c, from, dir);
      const [start, end] = [swimmerAt(leap, 0), swimmerAt(leap, 1)];
      expect([start.x, start.y]).toEqual([from.x, from.y]);
      expect(isSea(c, end.x, end.y), `${from.x},${from.y}`).toBe(true);
      asWanted += Number(Math.sign(end.x - from.x) === dir);
    }
    expect(asWanted / spots.length / 2).toBeGreaterThan(0.9);
  });

  it('lies on both sides of a leap into the rowing boat', () => {
    const boat = rowboatIn(c);
    for (const from of spots.filter((at) => toRowboat(c, at) < 70)) {
      const { into, out } = leapsAboard(c, from);
      expect(into.from).toBe(from);
      expect(out.from).toEqual(into.to);
      expect(Math.abs(into.to.x - boat.x)).toBeLessThan(3 * u);
      expect(isSea(c, out.to.x, out.to.y)).toBe(true);
    }
  });

  it('makes everything smaller the further out it is', () => {
    const column = spots.filter((at) => at.x === spots.at(-1)!.x).sort((a, b) => a.y - b.y);
    const measures = column.map((at): number[] => { const leap = leapFrom(c, at, 1); return [ringAt(c, at.y), leap.high, leap.long[0]]; });
    measures.forEach((m, i) => m.forEach((v, k) => expect(v).toBeGreaterThanOrEqual(measures[i - 1]?.[k] ?? 0)));
    expect(measures.at(-1)![1]!).toBeGreaterThan(measures[0]![1]! * 1.3);
    // Never so small that it is only a dot
    expect(measures[0]![2]!).toBeGreaterThan(6);
  });
});

it('a fish goes up nose first, over, and down nose first, whichever way it goes', () => {
  for (const dir of [-1, 1] as const) {
    const leap: Leap = { from: { x: 100, y: 200 }, to: { x: 100 + 30 * dir, y: 200 }, high: 40, long: [20, 20] };
    const [up, top, down] = [0.05, 0.5, 0.95].map((k) => swimmerAt(leap, k));
    expect(up!.turn).toBeLessThan(-1);
    expect(top!.turn).toBeCloseTo(0);
    expect(down!.turn).toBeGreaterThan(1);
    expect(top!.y).toBeCloseTo(160);
    expect(new Set([up!.dir, top!.dir, down!.dir])).toEqual(new Set([dir]));
    // A little before and after that it is under water
    expect(swimmerAt(leap, -0.09).y).toBeGreaterThan(200);
    expect(swimmerAt(leap, 1.09).y).toBeGreaterThan(200);
  }
});

it('the boat rocks with what is in it, and lies still before and after', () => {
  const rocks = Array.from({ length: 101 }, (_, i) => flipRock(i / 100));
  expect([rocks[0], rocks.at(-1)]).toEqual([0, 0]);
  expect(Math.max(...rocks)).toBeGreaterThan(0.08);
  expect(Math.min(...rocks)).toBeLessThan(-0.08);
});
