import { describe, expect, it } from 'vitest';
import { CabinTrip, FUSE_S, FuseShow } from './fuse';

const FLOORS = [-1, 0, 1, 2, 3, 4];

describe('the fuse', () => {
  it('goes with a flicker that is no strobe, and then there is nothing for a moment', () => {
    const fuse = new FuseShow();
    fuse.blow(0, true);
    expect(fuse.out).toBe(true);
    let flashes = 0;
    let rising = false;
    for (let t = 0; t < 1_000; t += 5) {
      const up = fuse.power(1, t + 5, false) > fuse.power(1, t, false) + 1e-6;
      if (up && !rising) flashes += 1;
      rising = up;
    }
    expect(flashes).toBeLessThanOrEqual(2);
    const silence = (FUSE_S.gone + 0.05) * 1000;
    expect(fuse.power(1, silence, false)).toBe(0);
    expect([fuse.lamp(silence), fuse.doors(silence, false)]).toEqual([0, 0]);
    // The lamp first, then the way
    expect(fuse.lamp(1_300)).toBeGreaterThan(0.5);
    expect(fuse.doors(FUSE_S.doors[1] * 1000, false)).toBe(1);
  });

  it('is simply out for whoever comes later', () => {
    const fuse = new FuseShow();
    fuse.blow(5_000, false);
    expect([fuse.power(2, 5_000, false), fuse.lamp(5_000), fuse.doors(5_000, false)]).toEqual([0, 1, 1]);
  });

  it('lets a floor glimmer while somebody holds its switch, and no longer', () => {
    const fuse = new FuseShow();
    fuse.blow(0, false);
    for (let i = 0; i < 60; i++) fuse.follow([false, true], 1 / 30, false);
    expect(fuse.power(2, 2_000, false)).toBeGreaterThan(0.3);
    expect(fuse.power(2, 2_000, false)).toBeLessThan(0.5);
    expect(fuse.power(1, 2_000, false)).toBeLessThan(0.01);
    for (let i = 0; i < 60; i++) fuse.follow([false, false], 1 / 30, false);
    expect(fuse.power(2, 4_000, false)).toBeLessThan(0.01);
  });

  it('comes back from the ground up, and stays', () => {
    const fuse = new FuseShow();
    fuse.blow(0, false);
    fuse.restore(10_000, true);
    for (let t = 10_000; t < 13_000; t += 50) {
      const powers = FLOORS.map((l) => fuse.power(l, t, false));
      powers.slice(1).forEach((p, i) => expect(p).toBeLessThanOrEqual(powers[i]! + 1e-9));
    }
    expect(FLOORS.map((l) => fuse.power(l, 13_000, false))).toEqual(FLOORS.map(() => 1));
    expect(fuse.lamp(13_000)).toBe(0);
    fuse.settle(20_000);
    expect(fuse.power(3, 20_000, false)).toBe(1);
  });

  it('does not move for those who want it still', () => {
    const fuse = new FuseShow();
    fuse.blow(0, true);
    expect(fuse.power(1, 100, true)).toBe(0);
    fuse.restore(1_000, true);
    expect(fuse.power(4, 1_001, true)).toBe(1);
  });
});

it('the cabin goes where it is sent, slowly at both ends, and is gone after that', () => {
  const trip = new CabinTrip();
  expect(trip.level(0)).toBeNull();
  trip.send(3, -1, 1_000);
  expect(trip.level(1_000)).toBe(3);
  expect(trip.level(1_000 + CabinTrip.MS / 2)).toBeCloseTo(1);
  expect(trip.level(1_000 + CabinTrip.MS)).toBeCloseTo(-1);
  expect(trip.level(1_000 + CabinTrip.MS * 2)).toBeNull();
});
