import { describe, expect, it } from 'vitest';
import { ROOM_SIZE } from '../../engine';
import { dailySurprise } from '../../meta/daily';
import { framing } from './frame';
import { gamesOf } from './games';
import { layoutOf } from './layout';

const games = gamesOf().filter((g) => g.picture);
/** Two weeks of days: every kind of night comes by. */
const DAYS = Array.from({ length: 14 }, (_, i) => 100 + i);
const covers = games.flatMap((g) => DAYS.map((day) => ({ id: g.id, day, cover: g.picture!(day) })));
const SCREENS = [[1173, 781], [1994, 1244], [768, 1024], [375, 812], [320, 568]].map(([w, h]) => layoutOf(w!, h!, 4).screen);

describe('the covers on the big screen', () => {
  it.each(SCREENS.map((s) => [Math.round(s.w), Math.round(s.h), s] as const))('on a screen of %i by %i whoever lives here stands above the name', (_w, _h, { w, h }) => {
    for (const { cover } of covers) {
      const { k, x, y } = framing(cover, w, h);
      const [px, py] = [x + cover.hero.x * k, y + cover.hero.y * k];
      expect(px).toBeGreaterThan(w * 0.08);
      expect(px).toBeLessThan(w * 0.92);
      expect(py).toBeGreaterThan(h * 0.2);
      expect(py).toBeLessThanOrEqual(h * 0.56);
      // Never past a side of the room
      expect(x).toBeLessThanOrEqual(0.001);
      expect(x + ROOM_SIZE * k).toBeGreaterThanOrEqual(w - 0.001);
    }
  });

  it('shows the weather of tonight on the daily one, and has nothing calling on any', () => {
    const daily = games.find((g) => g.id === 'daily')!;
    for (const day of DAYS) {
      const kind = dailySurprise(day);
      expect(daily.picture!(day).conditions).toEqual(kind ? [kind] : []);
    }
    for (const g of games.filter((g) => g.id !== 'daily')) expect(g.picture!(DAYS[0]!).conditions).toEqual([]);
  });

  it('keeps the three apart: the office, the lighthouse, and another corner of the office for each night', () => {
    const [office, daily, lighthouse] = games.map((g) => DAYS.map((day) => g.picture!(day)));
    expect(lighthouse![0]!.place).toBe('lighthouse');
    expect(office![0]!.place).toBe('office');
    for (const [i, cover] of daily!.entries()) expect(cover.hero).not.toEqual(office![i]!.hero);
    // Each kind of weather is looked at where it shows
    expect(new Set(daily!.map((c) => JSON.stringify(c.hero))).size).toBeGreaterThan(3);
  });
});
