import { describe, expect, it } from 'vitest';
import { OFFICE } from '../../settings/office';
import { HOUSE_W, besidePlan, roomRect, rowsOf, type HousePlan } from '../team-art/house-plan';
import { COLUMN, FINGER, OUTSIDE, bubbleOf, keysOf, type Box, type Field } from './bubble-plan';

const WINDOWS = [[1024, 700], [1173, 781], [1280, 800], [1440, 900], [1728, 1117], [1994, 1244], [2560, 1440]] as const;
const { stations } = OFFICE.room;

/** As play-view.ts puts it together. */
function fieldOf(w: number, h: number, floors: number, open: number, home: number): Field {
  const px = w > 1280 && h > 800 ? Math.min(1.25, w / 1280, h / 800) : 1;
  const [gap, edge] = [OUTSIDE * px, 10];
  const least = COLUMN.least * px + gap + edge;
  const [plan, own] = [open, home].map((floor) => besidePlan(w, h, floors, floor, { top: 0, bottom: 0, left: least, right: least })) as [HousePlan, HousePlan];
  const wallsOf = ({ middle, unit }: HousePlan) => ({ left: middle - (HOUSE_W / 2) * unit, right: middle + (HOUSE_W / 2) * unit });
  const house = wallsOf(plan);
  const column = Math.floor(Math.min(COLUMN.most * px, house.left - gap - edge));
  const { base } = rowsOf(own);
  return { w, h, column, px, house, room: roomRect(plan), keys: keysOf({ h, px, house: wallsOf(own), base: { y: own.street + base.y * own.unit, h: base.h * own.unit } }) };
}
const apart = (a: Box, b: Box): number => Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), a.y - (b.y + b.h), b.y - (a.y + a.h));
const all = WINDOWS.flatMap(([w, h]) => [2, 3, 4].flatMap((floors) => Array.from({ length: floors }, (_, home) => home).flatMap((home) => Array.from({ length: floors }, (_, open) => ({ name: `${w}x${h}, ${floors} floors, from ${home} on ${open}`, f: fieldOf(w, h, floors, open, home) })))));
const seenAt = (f: Field, { x, y, w, h }: Box): Box => ({ x: f.room.left + (x * f.room.side) / 100, y: f.room.top + (y * f.room.side) / 100, w: (w * f.room.side) / 100, h: (h * f.room.side) / 100 });

describe('the four answers', () => {
  it('are under the room, in the middle of the house, a finger away from every station, and as high as their words need', () => {
    for (const { name, f } of all) {
      const keys = f.keys;
      expect(keys.x + keys.w / 2, name).toBeCloseTo((f.house.left + f.house.right) / 2, 1);
      expect(keys.y, name).toBeGreaterThan(f.room.top + f.room.side);
      expect(keys.y + keys.h, name).toBeLessThanOrEqual(f.h - 4);
      // Never as far as the cable that comes down beside the wall
      expect(keys.x, name).toBeGreaterThan(f.house.left - 6);
      expect(keys.h, name).toBeGreaterThanOrEqual(54);
      expect(keys.w / 4, name).toBeGreaterThanOrEqual(110);
      for (const { box } of stations) expect(apart(keys, seenAt(f, box)), name).toBeGreaterThanOrEqual(FINGER);
    }
  });

  it('fit between the signs and the lamps of a phone on its side', () => {
    const keys = keysOf({ h: 375, px: 1, house: { left: 236, right: 576 }, base: { y: 360, h: 15 } });
    expect(keys.w / 4).toBeGreaterThanOrEqual(90);
    expect(keys.y + keys.h).toBeLessThanOrEqual(375);
  });
});

describe('where a station opens', () => {
  it('is in the window, covers no station and no answer, and leaves the hands and the lamps free', () => {
    for (const { name, f } of all) for (const s of stations) {
      const { text } = bubbleOf(s, f);
      const which = `${name}, ${s.id}`;
      expect(text.x, which).toBeGreaterThanOrEqual(8);
      expect(text.x + text.w, which).toBeLessThanOrEqual(f.w - 8);
      expect(text.y, which).toBeGreaterThanOrEqual(60);
      expect(text.w, which).toBeGreaterThanOrEqual(186);
      expect(text.y + text.h, which).toBeLessThanOrEqual(f.h - (20 + 46 + (s.box.x < 50 ? 100 : 0)) * f.px);
      expect(apart(text, f.keys), which).toBeGreaterThan(0);
      for (const { box } of stations) expect(apart(text, seenAt(f, box)), which).toBeGreaterThan(0);
    }
  });

  it('leaves the list of the hidden cat in sight', () => {
    for (const { name, f } of all) for (const s of stations.filter((q) => q.box.x > 50)) {
      const { text } = bubbleOf(s, { ...f, list: 104 });
      expect(text.y + text.h, `${name}, ${s.id}`).toBeLessThanOrEqual(f.h - (20 + 46 + 10 + 104) * f.px);
    }
  });

  it('is joined to its station and to the answers, on its own side of the house', () => {
    for (const { name, f } of all) for (const s of stations) {
      const { text, row, line, cable } = bubbleOf(s, f);
      const which = `${name}, ${s.id}`;
      const west = s.box.x < 50;
      const box = seenAt(f, s.box);
      const end = line.at(-1)!;
      expect(end.x, which).toBeCloseTo(west ? box.x : box.x + box.w, 3);
      expect(end.y, which).toBeGreaterThanOrEqual(box.y);
      expect(end.y, which).toBeLessThanOrEqual(box.y + box.h);
      if (s.wall !== 'top') expect(west ? text.x + text.w <= f.house.left - 12 : text.x >= f.house.right + 12, which).toBe(true);
      const [first, last, keys] = [cable[0]!, cable.at(-1)!, f.keys];
      expect(first.x, which).toBeGreaterThanOrEqual(text.x);
      expect(first.x, which).toBeLessThanOrEqual(text.x + text.w);
      expect(last.x, which).toBeCloseTo(west ? row.x : row.x + row.w, 3);
      // It ends at the frame around all four, a clear gap before the first of them: at a key it would say "this one"
      expect(west ? keys.x - last.x : last.x - (keys.x + keys.w), which).toBeGreaterThanOrEqual(6 * f.px);
      expect([row.x < keys.x, row.y < keys.y, row.x + row.w > keys.x + keys.w, row.y + row.h > keys.y + keys.h], which).toEqual([true, true, true, true]);
      expect(row.y + row.h, which).toBeLessThanOrEqual(f.h);
      // Down the outside: never through the room
      for (const { x } of cable.slice(0, -1)) expect(west ? x < f.house.left : x > f.house.right, which).toBe(true);
    }
  });
});
