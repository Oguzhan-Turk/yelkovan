import { describe, expect, it } from 'vitest';
import { BLUE, DUSK, NIGHT, STOPS, WATER, mixSky, skyAt, skyStep, type Sky } from './daylight';

const at = (hour: number, minute = 0): Date => new Date(2026, 11, 30, hour, minute);
/** Every number a sky is made of, in one row. */
const numbers = (sky: Sky): readonly number[] => Object.values(sky).flat(2) as number[];
const light = ([r, g, b]: readonly [number, number, number]): number => r * 0.3 + g * 0.59 + b * 0.11;

describe('the sky by the clock', () => {
  it('is a dusk while people work, blue in the evening, and night at night', () => {
    for (const hour of [9, 10, 12, 14, 17]) expect(skyAt(at(hour)), `${hour}`).toBe(DUSK);
    for (const [hour, minute] of [[19, 0], [19, 40], [20, 20]] as const) expect(skyAt(at(hour, minute)), `${hour}`).toEqual(BLUE);
    for (const hour of [22, 23, 0, 1, 3, 5]) expect(skyAt(at(hour)), `${hour}`).toBe(NIGHT);
  });

  it('goes over from one to the next so slowly that nobody sees it', () => {
    let before = numbers(skyAt(at(0)));
    const steps: number[] = [];
    for (let minute = 1; minute <= 24 * 60; minute++) {
      const now = numbers(skyAt(at(0, minute)));
      steps.push(Math.max(...now.map((n, i) => Math.abs(n - before[i]!))));
      before = now;
    }
    // Colours count to 255
    expect(Math.max(...steps)).toBeLessThan(4.5);
  });

  it('gives the same sky for as long as a step lasts', () => {
    const [early, late] = [new Date(2026, 11, 30, 18, 1, 2), new Date(2026, 11, 30, 18, 1, 58)];
    expect(skyStep(early)).toBe(skyStep(late));
    expect(skyStep(early)).not.toBe(skyStep(at(18, 2)));
    expect(skyAt(early)).toEqual(skyAt(late));
  });

  it('is never day: the lamps, the moon, the beam and some stars are always there', () => {
    for (const sky of [NIGHT, BLUE, DUSK, mixSky(BLUE, DUSK, 0.5)]) {
      for (const share of [sky.lamps, sky.moon, sky.beam]) expect(share).toBeGreaterThan(0.5);
      expect(sky.stars).toBeGreaterThan(0.1);
      // Above it is dark enough for the name of the game and for the player's own stars
      expect(light(sky.air[0]!)).toBeLessThan(60);
      expect([sky.air.length, sky.sea.length]).toEqual([STOPS.length, WATER.length]);
    }
  });

  it('is lighter towards the horizon, and whatever stands before it is darker the nearer it is', () => {
    for (const { air, hills, walls, sea } of [NIGHT, BLUE, DUSK]) {
      for (const row of [[...air].reverse(), hills, walls, sea]) row.slice(1).forEach((c, i) => expect(light(c)).toBeLessThan(light(row[i]!)));
      expect(light(hills[0]!)).toBeLessThan(light(air.at(-1)!));
    }
  });
});
