import { expect, it } from 'vitest';
import { BEGIN_MS, Choice } from './choice';

const steps = (from: number, to: number, value: (at: number) => number): number[] => Array.from({ length: (to - from) / 10 + 1 }, (_, i) => value(from + i * 10));

it('the picture leans towards a place slowly at both ends, and the light is there first', () => {
  const choice = new Choice();
  choice.set('office', 1000);
  const lean = steps(1000, 1700, (at) => choice.lean('office', at));
  expect([lean[0], lean.at(-1)]).toEqual([0, 1]);
  const speed = lean.slice(1).map((v, i) => v - lean[i]!);
  expect(Math.min(...speed)).toBeGreaterThanOrEqual(0);
  expect(speed[0]).toBeLessThan(Math.max(...speed) / 5);
  for (let at = 1050; at < 1550; at += 50) expect(choice.light('office', at)).toBeGreaterThan(choice.lean('office', at));
  expect(choice.lean('bottle', 1500)).toBe(0);
});

it('a change of mind turns around where it is, without a jump', () => {
  const choice = new Choice();
  choice.set('office', 0);
  const before = choice.lean('office', 300);
  choice.set('team', 300);
  expect(choice.lean('office', 300)).toBeCloseTo(before);
  expect(choice.lean('team', 300)).toBe(0);
  expect([choice.lean('office', 1000), choice.lean('team', 1000)]).toEqual([0, 1]);
});

it('the board falls, swings past its rest, settles, and folds away', () => {
  const choice = new Choice();
  expect(choice.board('bottle', 0)).toBeNull();
  choice.set('bottle', 0);
  expect(choice.board('bottle', 60)).toBeNull();
  const angles = steps(130, 1400, (at) => choice.board('bottle', at)!);
  expect(angles[0]).toBeLessThan(-80);
  expect(Math.max(...angles)).toBeGreaterThan(8);
  expect(angles.at(-1)).toBe(0);
  expect([choice.isMoving(1000), choice.isMoving(1300)]).toEqual([true, false]);
  choice.set(null, 2000);
  expect(choice.board('bottle', 2060)).toBeGreaterThan(0);
  expect(choice.board('bottle', 2300)).toBeLessThan(-40);
  expect(choice.board('bottle', 2340)).toBeNull();
});

it('without motion it is simply there, and still knows when it was asked for', () => {
  const choice = new Choice();
  choice.set('team', 5000, true);
  expect([choice.lean('team', 5000), choice.board('team', 5000), choice.isMoving(5000), choice.since('team', 5200)]).toEqual([1, 0, false, 200]);
  choice.set(null, 6000, true);
  expect([choice.lean('team', 6000), choice.board('team', 6000)]).toEqual([0, null]);
});

it('goes dark before a night, and comes back if nothing came of it', () => {
  const choice = new Choice();
  expect(choice.beginning(100)).toBe(0);
  choice.begin(100);
  expect(choice.beginning(100 + BEGIN_MS)).toBe(1);
  choice.begin(null);
  expect(choice.beginning(5000)).toBe(0);
});

it('glows under the mouse without coming any closer', () => {
  const choice = new Choice();
  choice.hover('bottle', 0);
  expect([choice.glow('bottle', 400), choice.lean('bottle', 400), choice.light('bottle', 400), choice.board('bottle', 400)]).toEqual([1, 0, 0, null]);
  choice.hover(null, 1000);
  expect(choice.glow('bottle', 1300)).toBe(0);
});
