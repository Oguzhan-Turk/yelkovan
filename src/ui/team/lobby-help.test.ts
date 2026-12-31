import { expect, it } from 'vitest';
import { GUIDE } from '../../content/team-guide';
import { helpSigns, isLit } from './lobby-help';

/** The room on a phone 375 wide, and the letters there: a little more than half as wide as high. */
const ROOM_PX = 350;
const wide = (text: string): number => ((text.length * 12.5 * 0.55 + 18) / ROOM_PX) * 100;

it('names everything lit, clear of each other and of the lit things, also on a phone', () => {
  for (const doors of [1, 2, 3, 4]) for (const studio of [true, false]) {
    const signs = Object.entries(helpSigns(doors, studio)).map(([thing, { at, lit }]) => {
      const w = wide(GUIDE.help.things[thing as keyof typeof GUIDE.help.things]);
      return { thing, lit, x: at.x - w / 2, y: at.y - (thing === 'mix' ? 5.4 : 3.6), w, h: thing === 'mix' ? 10.8 : 7.2 };
    });
    const apart = (a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    for (const a of signs) {
      expect(a.x, a.thing).toBeGreaterThan(-2);
      expect(a.x + a.w, a.thing).toBeLessThan(102);
      for (const b of signs) {
        if (a !== b) expect(apart(a, b), `${a.thing} ${b.thing}, ${doors}`).toBe(true);
        expect(apart(a, b.lit), `${a.thing} over ${b.thing}, ${doors}`).toBe(true);
      }
      expect(isLit({ x: a.lit.x + a.lit.w / 2, y: a.lit.y + a.lit.h / 2 }, doors, studio)).toBe(true);
    }
    expect(isLit({ x: 50, y: 60 }, doors, studio)).toBe(false);
  }
});

it('stays short: a glance, not a page', () => {
  const { things, night } = GUIDE.help;
  for (const name of Object.values(things)) expect(name.split(' ').length).toBeLessThanOrEqual(3);
  expect(night).toHaveLength(3);
  expect(night.join(' ').split(' ').length).toBeLessThan(18);
});
