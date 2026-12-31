import { describe, expect, it } from 'vitest';
import { FRONTS, type Door } from './panorama';
import type { Ctx } from './scene/paint';
import { fakeCanvas, type Call } from './scene/testing';
import { FLASH, REACH, STEADY, WASH, bandAt, beamAngle, drawShoreLight, flash, litPart, rayOver, reaching, stepsBack } from './shore-light';
import { CLOCK_TOWER, NEIGHBOURS, TEAM_HOUSE, TOWN } from './town';

const nobody = (): number => 0;
const at = (time: number, turn = 0): number => bandAt(beamAngle(time, false, turn));
const frontAt = (x: number) => FRONTS.find((front) => front.x === x)!;
const [plaza, home, tower] = [frontAt(TEAM_HOUSE.x), frontAt(0), frontAt(CLOCK_TOWER.x)];
/** Every hundredth of a second of one turn, from the moment the lamp points away from the town. */
const TURN = Array.from({ length: 1100 }, (_, i) => i / 100 - 5);

const drawn = (angle: number, { calm = false, isHome = true, power = 1, doors = nobody as (door: Door) => number } = {}): readonly Call[] => {
  const calls: Call[] = [];
  drawShoreLight(fakeCanvas(calls).getContext('2d') as Ctx, FRONTS, angle, power, calm, isHome, doors);
  return calls;
};
const named = (calls: readonly Call[], name: string): readonly Call[] => calls.filter(([n]) => n === name);

describe('the band along the waterfront', () => {
  it('reaches one front after the other, from the lighthouse outwards, once in every turn', () => {
    const order: number[] = [];
    for (const time of TURN) for (const front of FRONTS) if (litPart(front, at(time)) && !order.includes(front.x)) order.push(front.x);
    expect(order).toEqual([CLOCK_TOWER.x, NEIGHBOURS[1].x, 0, NEIGHBOURS[0].x, TEAM_HOUSE.x]);
    for (const front of FRONTS) {
      const lit = TURN.map((time) => litPart(front, at(time)) !== null);
      expect(lit.filter((is, i) => is && !lit[i - 1])).toHaveLength(1);
    }
  });

  it('moves evenly, also from one building to the next', () => {
    const over = TURN.map((time) => at(time)).filter((x) => x < TOWN.right && x > TOWN.left - 30);
    const steps = over.slice(1).map((x, i) => over[i]! - x);
    expect(over.length).toBeGreaterThan(200);
    for (const step of steps) expect(step).toBeCloseTo(steps[0]!, 6);
    expect(steps[0]).toBeGreaterThan(0);
  });

  it('comes while the ray points to the left and has all its strength, which it has from -0.43 on', () => {
    for (const time of TURN) {
      if (!FRONTS.some((front) => litPart(front, at(time)))) continue;
      expect(Math.cos(beamAngle(time, false))).toBeLessThan(-0.5);
    }
    expect(at(0.33)).toBeCloseTo(0, 6);
  });

  it('goes along when somebody turns the lamp', () => {
    expect(at(0.33, 0.2)).toBeCloseTo(at(0.33 + (0.2 / (Math.PI * 2)) * 11), 6);
    expect(at(0.33, Math.PI * 2)).toBeCloseTo(at(0.33), 6);
  });

  it('is on a front only as far as the front goes, and nowhere else', () => {
    expect(litPart(home, 0)!.left).toBeCloseTo(-REACH);
    expect(litPart(home, home.half + REACH + 1)).toBeNull();
    expect(litPart(home, -home.half - REACH - home.tall)).toBeNull();
    for (let band = -120; band < 80; band++) for (const front of FRONTS) {
      const part = litPart(front, band);
      if (!part) continue;
      expect(part.left).toBeGreaterThanOrEqual(front.x - front.half);
      expect(part.right).toBeLessThanOrEqual(front.x + front.half);
    }
    expect(plaza.tall).toBeGreaterThan(home.tall * 1.5);
  });

  it('gets weaker with the distance from the lamp, and never strong', () => {
    const order = [tower.x, NEIGHBOURS[1].x, 0, NEIGHBOURS[0].x, plaza.x].map(reaching);
    expect(order).toEqual([...order].sort((a, b) => b - a));
    expect(order.at(-1)).toBeGreaterThan(0.6);
    expect(order.at(-1)).toBeLessThan(1);
    expect(WASH).toBeLessThanOrEqual(0.21);
  });
});

describe('the glass', () => {
  it('lies on the fronts it belongs to', () => {
    for (const { x, half, tall, panes, lamp } of FRONTS) for (const pane of [...panes, ...(lamp ? [lamp] : [])]) {
      expect(pane.x).toBeGreaterThan(x - half);
      expect(pane.x + pane.w).toBeLessThan(x + half);
      expect(pane.y).toBeGreaterThan(-tall);
      expect(pane.y + pane.h).toBeLessThan(0);
    }
    expect(home.panes).toHaveLength(10);
  });

  it('answers only while the band is on it, pane after pane, and upper floors a little later', () => {
    const peak = (pane: (typeof home.panes)[number]): number => TURN.reduce((best, time) => (flash(pane, at(time)) > flash(pane, at(best)) ? time : best));
    const [left, right] = [home.panes[0]!, home.panes[2]!];
    expect(peak(right)).toBeLessThan(peak(left));
    const [top, low] = [plaza.panes[0]!, plaza.panes[42]!];
    expect(peak(low)).toBeLessThan(peak(top));
    expect(FLASH).toBeLessThan(REACH);
    for (const { panes } of FRONTS) for (const pane of panes) {
      expect(flash(pane, at(peak(pane)))).toBeGreaterThan(0.95);
      expect(flash(pane, at(peak(pane) + 0.2))).toBe(0);
    }
  });

  it('never lights up everywhere at once', () => {
    const all = FRONTS.flatMap(({ panes }) => panes);
    for (const time of TURN) expect(all.filter((pane) => flash(pane, at(time)) > 0).length).toBeLessThan(all.length / 2);
  });
});

describe('where there is other light', () => {
  it('steps back at a place that is pointed at, and at that place only', () => {
    expect(stepsBack(0)).toBe(1);
    // As much as a door has under the mouse
    expect(stepsBack(0.55)).toBeCloseTo(0.15);
    expect(stepsBack(1)).toBeCloseTo(0.15);
    const pointed = (door: Door) => (id: Door): number => (id === door ? 0.55 : 0);
    expect(rayOver(FRONTS, 0, pointed('office'))).toBeLessThan(rayOver(FRONTS, 0, nobody) * 0.2);
    expect(rayOver(FRONTS, plaza.x, pointed('office'))).toBe(rayOver(FRONTS, plaza.x, nobody));
    const angle = beamAngle(0.33, false);
    expect(named(drawn(angle, { doors: pointed('office') }), 'fillRect').length).toBeLessThanOrEqual(named(drawn(angle), 'fillRect').length);
  });

  it('lets the ray be softer over the town than over the water, without a hard edge', () => {
    expect(rayOver(FRONTS, 90, nobody)).toBe(1);
    expect(rayOver(FRONTS, 0, nobody)).toBeCloseTo(0.5);
    for (let x = -95; x < 90; x += 0.5) for (const door of [nobody, () => 1]) expect(Math.abs(rayOver(FRONTS, x + 0.5, door) - rayOver(FRONTS, x, door))).toBeLessThan(0.05);
  });

  it('leaves the window alone behind which a lamp burns', () => {
    const angle = beamAngle(0.33, false);
    const hole = (isHome: boolean): boolean => named(drawn(angle, { isHome }), 'rect').some(([, [, y, , h]]) => y === home.lamp!.y && h === home.lamp!.h);
    expect(hole(true)).toBe(true);
    expect(hole(false)).toBe(false);
    expect(named(drawn(angle, { isHome: false }), 'fillRect').length).toBe(named(drawn(angle), 'fillRect').length + 1);
  });
});

it('without motion it lies on every front, faint and without a flash', () => {
  const calls = drawn(beamAngle(1, true), { calm: true });
  expect(named(calls, 'fill')).toHaveLength(FRONTS.length);
  expect(named(calls, 'fillRect')).toHaveLength(0);
  expect(STEADY).toBeLessThan(WASH / 2);
  expect(beamAngle(1, true)).toBe(beamAngle(7, true, 2));
});

it('draws nothing while the lamp is dark or points elsewhere', () => {
  expect(drawn(beamAngle(0.33, false), { power: 0 })).toEqual([]);
  expect(drawn(beamAngle(5, false))).toEqual([]);
});
