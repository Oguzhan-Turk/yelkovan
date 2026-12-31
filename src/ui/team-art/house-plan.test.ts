import { describe, expect, it } from 'vitest';
import { DOWN, HOUSE_W, PERSON, PERSON_PX, besidePlan, phonePlan, betweenPlans, closedPlan, levelAt, lobbyPlan, lookInto, openPlan, roomRect, rowsOf, standApart, type HousePlan } from './house-plan';

/** Windows, with what the interface takes of each (night.css). */
const WINDOWS = [
  { name: 'phone', w: 375, h: 812, taken: { top: 44, right: 0, bottom: 306 } },
  { name: 'small phone', w: 320, h: 568, taken: { top: 44, right: 0, bottom: 290 } },
  { name: 'phone on its side', w: 812, h: 375, taken: { top: 0, right: 330, bottom: 0 } },
  { name: 'tablet', w: 820, h: 1180, taken: { top: 48, right: 0, bottom: 320 } },
  { name: 'laptop', w: 1280, h: 800, taken: { top: 0, right: 366, bottom: 0 } },
  { name: 'the owner', w: 1994, h: 1244, taken: { top: 0, right: 455, bottom: 0 } },
  { name: 'large', w: 2560, h: 1440, taken: { top: 0, right: 455, bottom: 0 } },
] as const;
/** Every floor of every building there can be, and the basement. */
const PLACES = [1, 2, 3, 4, 5].flatMap((floors) => [DOWN, ...Array.from({ length: floors }, (_, i) => i)].map((open) => ({ floors, open })));

const height = (p: HousePlan): number => (rowsOf(p).bottom - rowsOf(p).roof.y) * p.unit;

describe('the building around the room', () => {
  for (const { name, w, h, taken } of WINDOWS) {
    it(`fits beside the interface with all its floors (${name})`, () => {
      for (const { floors, open } of PLACES) {
        const plan = openPlan(w, h, floors, open, taken);
        const rows = rowsOf(plan);
        expect(plan.street + rows.roof.y * plan.unit).toBeGreaterThanOrEqual(taken.top - 0.01);
        expect(plan.street + rows.bottom * plan.unit).toBeLessThanOrEqual(h - taken.bottom + 0.01);
        expect(plan.unit * HOUSE_W).toBeLessThanOrEqual(w - taken.right + 0.01);
        expect(rows.floors).toHaveLength(floors);
        // One part on top of the other, without a gap
        const parts = [...rows.floors, rows.room, rows.lobby, rows.base].filter((p) => p.h > 0).sort((a, b) => a.y - b.y);
        parts.slice(1).forEach((p, i) => expect(p.y).toBeCloseTo(parts[i]!.y + parts[i]!.h));
      }
    });

    it(`leaves the room large enough for a finger (${name})`, () => {
      for (const { floors, open } of PLACES) {
        const { side } = roomRect(openPlan(w, h, floors, open, taken));
        // A station is 16 to 17 units of the room
        expect(side * 0.16, `${floors} floors, ${open}`).toBeGreaterThanOrEqual(name === 'small phone' ? 29 : 40);
      }
    });
  }

  it('gives most to the floors next to ours, and keeps every other one in sight', () => {
    const { floors } = openPlan(1994, 1244, 5, 0, WINDOWS[5].taken);
    expect(floors[1]).toBeGreaterThan(floors[2]!);
    for (const row of floors) expect(row).toBeGreaterThan(3);
  });

  it('shows more of the world in a larger window, and not only larger people', () => {
    const [small, large] = [WINDOWS[4], WINDOWS[6]].map(({ w, h, taken }) => openPlan(w, h, 3, 1, taken)) as [HousePlan, HousePlan];
    expect(large.unit / small.unit).toBeLessThan(2560 / 1280);
  });
});

describe('a press beside the room', () => {
  const plan = openPlan(1280, 800, 4, 1, WINDOWS[4].taken);
  const rows = rowsOf(plan);
  const at = (y: number, x = 20): number | null => levelAt(plan, plan.middle + (x - 50) * plan.unit, plan.street + y * plan.unit);

  it('means the floor it is on, the basement, or nothing', () => {
    rows.floors.forEach((r, i) => expect(at(r.y + r.h / 2)).toBe(i));
    expect(at(rows.room.y + 50)).toBe(1);
    expect(at(rows.base.h / 2)).toBe(DOWN);
    expect(at(rows.lobby.y + rows.lobby.h / 2)).toBeNull();
    expect(at(rows.roof.y + 1)).toBeNull();
    expect(at(rows.floors[2]!.y + 1, -20)).toBeNull();
  });
});

describe('the way from the whole building to our floor', () => {
  it('begins closed, ends open, and only ever opens', () => {
    const rest = openPlan(1280, 800, 4, 2, WINDOWS[4].taken);
    const all = { ...closedPlan(1280, 800, 4, WINDOWS[4].taken, rest.unit), street: rest.street, middle: rest.middle };
    expect(all.room).toBe(0);
    let before = -1;
    for (let t = 0; t <= 1; t += 0.05) {
      const p = betweenPlans({ ...all, open: 2 }, rest, t);
      expect(p.room).toBeGreaterThan(before);
      expect(height(p)).toBeLessThanOrEqual(800);
      before = p.room;
    }
    expect(betweenPlans(all, rest, 1)).toBe(rest);
    // Our own wall goes down where the room opens: it is no second floor under it, and the rest does not leap
    const sizes = Array.from({ length: 101 }, (_, i) => betweenPlans({ ...all, open: 2 }, rest, i / 100));
    for (const p of sizes) if (p.room > all.floors[2]!) expect(p.floors[2]).toBeCloseTo(rest.floors[2]!, 1);
    sizes.slice(1).forEach((p, i) => expect(p.floors[2]! + p.room).toBeGreaterThanOrEqual(sizes[i]!.floors[2]! + sizes[i]!.room - 1e-6));
  });
});

it('on a large window the device and the signs stand next to the building, and the rest is the same on both sides', () => {
  for (const [w, h, large] of [[1280, 800, 1], [1994, 1244, 1.25], [2560, 1440, 1.25], [1440, 900, 1.12]] as const) {
    const beside = { column: 170 * large, panel: 336 * large, gap: 18 * large, least: 20 };
    const at = (edge: number, open: number): HousePlan => openPlan(w, h, 3, open, { top: 0, bottom: 0, left: edge + beside.column + beside.gap, right: edge + beside.panel + beside.gap });
    const house = HOUSE_W * at(0, 1).unit;
    const edge = standApart(w, house, beside);
    expect(edge).toBeGreaterThanOrEqual(beside.least);
    const { middle, unit } = at(edge, 1);
    // As large as without anything beside it, and no more than a hand away from it
    expect(unit * HOUSE_W).toBeCloseTo(house, 0);
    const right = w - edge - beside.panel;
    expect(right - (middle + house / 2)).toBeLessThan(beside.gap + 3);
    expect(middle - house / 2 - (edge + beside.column)).toBeLessThan(beside.gap + 3);
  }
  // Too narrow for a margin: the edge of the window is the limit
  expect(standApart(700, 400, { column: 100, panel: 300, gap: 10, least: 20 })).toBe(20);
});

describe('beside the device', () => {
  const at = (w: number, h: number, floors: number, open: number): HousePlan => besidePlan(w, h, floors, open, { top: 0, bottom: 0, left: 230, right: 230 });
  const SIZES = [[1173, 781], [1280, 800], [1440, 900], [1512, 982], [1728, 1117], [1994, 1244], [2560, 1440]] as const;

  it('a person in our room has at least their size, and is never smaller than the whole house would have them', () => {
    for (const [w, h] of SIZES) for (const { floors, open } of PLACES) {
      const tall = at(w, h, floors, open).unit * PERSON;
      const whole = openPlan(w, h, floors, open, { top: 0, bottom: 0, left: 230, right: 230 }).unit * PERSON;
      expect(tall, `${w}x${h}, ${floors} floors, ${open}`).toBeGreaterThan(64);
      expect(tall).toBeGreaterThanOrEqual(whole);
      // Larger than that only where all of the house is, or as four fifths of a short window
      if (tall > whole + 0.01) expect((tall / PERSON) * 100).toBeLessThanOrEqual(Math.max((PERSON_PX / PERSON) * 100, 0.82 * h) + 0.01);
      if (w > 1200 && floors < 5) expect(tall).toBeGreaterThan(PERSON_PX - 0.01);
    }
  });

  it('everything stays in the window, and where strips are needed the street does not move, whichever floor is ours', () => {
    for (const [w, h] of SIZES) for (let floors = 1; floors <= 5; floors++) {
      const plans = Array.from({ length: floors }, (_, open) => at(w, h, floors, open));
      for (const p of plans) {
        expect(p.street + rowsOf(p).roof.y * p.unit).toBeGreaterThanOrEqual(-0.01);
        expect(p.street + rowsOf(p).bottom * p.unit).toBeLessThanOrEqual(h + 0.01);
        if (Math.max(...plans.map((q) => q.unit * PERSON)) > PERSON_PX + 0.01) continue;
        expect(p.street).toBeCloseTo(plans[0]!.street, 5);
        expect(p.unit).toBeCloseTo(plans[0]!.unit, 5);
      }
    }
  });

  it('gives a short window strips, and a tall one floors to look into', () => {
    expect(at(1173, 781, 3, 1).floors[0]).toBeLessThan(13);
    expect(at(1994, 1244, 3, 1).floors[0]).toBeGreaterThanOrEqual(17);
  });

  it('looks into a floor without moving our room by a pixel, and gives back what it took', () => {
    for (const [w, h] of SIZES) for (const { floors, open } of PLACES) {
      const rest = at(w, h, floors, open);
      for (let level = DOWN; level < floors; level++) for (const share of [0, 0.3, 1]) {
        const p = lookInto(rest, level, share);
        const [a, b] = [roomRect(p), roomRect(rest)];
        for (const key of ['left', 'top', 'side'] as const) expect(a[key]).toBeCloseTo(b[key], 6);
        expect(height(p)).toBeCloseTo(height(rest), 6);
        for (const r of p.floors) expect(r).toBeGreaterThan(2.5);
        expect(p.roof).toBeGreaterThanOrEqual(0);
        if (share === 0) expect(p).toBe(rest);
      }
    }
    const [rest, looked] = [at(1173, 781, 3, 1), lookInto(at(1173, 781, 3, 1), 0, 1)];
    expect(looked.floors[0]).toBeGreaterThan(rest.floors[0]! + 1.5);
  });
});

describe('on a phone', () => {
  const PHONES = [[375, 812, 232], [390, 844, 232], [320, 568, 208], [360, 640, 232], [820, 1180, 232]] as const;

  it('our room is as wide as the window lets it, and nothing that comes up from below covers any of it', () => {
    for (const [w, h, sheet] of PHONES) for (const { floors, open } of PLACES) {
      const plan = phonePlan(w, h, floors, open, { top: 44, right: 0, bottom: 64 }, sheet);
      const { top, side } = roomRect(plan);
      const name = `${w}x${h}, ${floors} floors, ${open}`;
      expect(top + side, name).toBeLessThanOrEqual(h - sheet + 0.01);
      expect(plan.street + rowsOf(plan).roof.y * plan.unit, name).toBeGreaterThanOrEqual(43.9);
      expect(side, name).toBeGreaterThan(Math.min(w, 640) * (floors > 3 ? 0.74 : 0.82));
      const rows = rowsOf(plan);
      const parts = [...rows.floors, rows.room, rows.lobby, rows.base].filter((p) => p.h > 0).sort((a, b) => a.y - b.y);
      parts.slice(1).forEach((p, i) => expect(p.y, name).toBeCloseTo(parts[i]!.y + parts[i]!.h));
    }
  });
});

describe('the waiting room in its street', () => {
  /** Windows with what the interface takes there (play-view.ts), and how wide the room was while a panel stood beside it. */
  const LOBBIES = [
    { w: 1173, h: 781, taken: { top: 0, left: 223, right: 223, bottom: 0 }, before: 543 },
    { w: 1280, h: 800, taken: { top: 0, left: 230, right: 230, bottom: 0 }, before: 646 },
    { w: 1994, h: 1244, taken: { top: 0, left: 288, right: 288, bottom: 0 }, before: 1078 },
    { w: 768, h: 1024, taken: { top: 72, left: 0, right: 0, bottom: 262 }, before: 534 },
    { w: 375, h: 812, taken: { top: 66, left: 0, right: 0, bottom: 252 }, before: 355 },
    { w: 320, h: 568, taken: { top: 66, left: 0, right: 0, bottom: 176 }, before: 295 },
    { w: 1024, h: 768, taken: { top: 0, left: 176, right: 176, bottom: 0 }, before: 630 },
    { w: 812, h: 375, taken: { top: 0, left: 176, right: 176, bottom: 0 }, before: 357 },
  ] as const;

  for (const { w, h, taken, before } of LOBBIES) for (const floors of [1, 2, 3, 4]) {
    it(`has all of the room in sight, no smaller than with the panel beside it (${w} by ${h}, ${floors} floors)`, () => {
      const plan = lobbyPlan(w, h, floors, taken);
      const { left, top, side } = roomRect(plan);
      expect(side).toBeGreaterThanOrEqual(before);
      expect(left).toBeGreaterThanOrEqual(taken.left);
      expect(left + side).toBeLessThanOrEqual(w - taken.right);
      expect(top).toBeGreaterThan(taken.top);
      expect(top + side).toBeLessThan(h - taken.bottom);
    });
    it(`goes on over it, floor by floor (${w} by ${h}, ${floors} floors)`, () => {
      const { floors: rows, room, roof } = rowsOf(lobbyPlan(w, h, floors, taken));
      expect(rows).toHaveLength(floors + 1);
      expect(rows[0]!.h).toBe(0);
      expect(rows[1]!.y + rows[1]!.h).toBeCloseTo(room.y);
      for (const row of rows.slice(1)) expect(row.h).toBeGreaterThan(3);
      expect(roof.y).toBeLessThan(rows.at(-1)!.y + 0.01);
    });
  }
});
