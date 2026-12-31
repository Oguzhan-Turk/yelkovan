import { expect, it } from 'vitest';
import { distance } from '../../engine';
import { TEAM } from '../../team/config';
import { OFFER_SPOTS } from '../../team/things';
import { VERDICT, beside, standWith } from './dawn-show';
import { Strolls } from './neighbours';

it('whoever walks up to somebody stops close enough to be with them, from every side, and not in front of them', () => {
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    for (const [reach, most] of [[6.4, TEAM.vote.reach], [5.4, TEAM.things.passReach]] as const) {
      for (const target of [{ x: 50, y: 74 }, ...OFFER_SPOTS]) {
        const spot = beside(target, { x: target.x + Math.cos(a) * 25, y: target.y + Math.sin(a) * 25 }, reach);
        expect(distance(spot, target)).toBeLessThanOrEqual(most);
        expect(Math.abs(spot.x - target.x)).toBeGreaterThan(2.9);
      }
    }
  }
  expect(distance(beside({ x: 50, y: 50 }, { x: 50, y: 50 }), { x: 50, y: 50 })).toBeGreaterThan(3);
});

it('nothing moves and nothing is said before the hood is down', () => {
  expect(VERDICT.falls).toBeGreaterThanOrEqual(VERDICT.lifts[1]);
  for (const later of [VERDICT.sun[0], VERDICT.moves[0], VERDICT.said, VERDICT.then]) expect(later).toBeGreaterThan(VERDICT.falls);
  expect(VERDICT.then + 1).toBeLessThan(TEAM.cat.verdictMs / 1000);
});

it('people on other floors walk between the places we are told, and stand when they have got there', () => {
  const strolls = new Strolls();
  let now = 0;
  let x = strolls.follow('a', 20, now).x;
  expect(x).toBe(20);
  let walked = 0;
  for (; now < 3000; now += 80) {
    const next = strolls.follow('a', 60, now);
    expect(next.x).toBeGreaterThanOrEqual(x);
    expect(next.x - x).toBeLessThan(16);
    walked = Math.max(walked, next.gait);
    x = next.x;
  }
  expect(walked).toBeGreaterThan(0.5);
  expect(x).toBeGreaterThan(59);
  expect(strolls.follow('a', 60, now).gait).toBeLessThan(0.1);
  // Not looked at for a while: there, and no walking
  expect(strolls.follow('a', 10, now + 9_000)).toMatchObject({ x: 10, gait: 0 });
});

it('in a row of people one ends up with the one that was meant, not with a neighbour or whom they point at', () => {
  const row = [32, 42, 52, 62].map((x) => ({ x, y: 74 }));
  row.forEach((target, i) => {
    const others = row.filter((_, j) => j !== i);
    for (const from of [{ x: 22, y: 74 }, { x: 72, y: 74 }, { x: 50, y: 40 }]) {
      const spot = standWith(target, from, others, null);
      expect(distance(spot, target)).toBeLessThan(TEAM.vote.reach);
      for (const o of others) expect(distance(spot, o)).toBeGreaterThan(distance(spot, target) + 0.9);
    }
  });
  expect(distance(standWith({ x: 50, y: 80 }, { x: 50, y: 60 }, [], null), { x: 50, y: 84 })).toBeGreaterThan(TEAM.vote.machine);
  // They stand next to somebody themselves: whoever joins them there would be counted for that one
  const [target, blamed] = [{ x: 50, y: 60 }, { x: 56, y: 60 }];
  expect(distance(standWith(target, { x: 70, y: 60 }, [blamed], blamed), blamed)).toBeGreaterThan(TEAM.vote.reach);
});
