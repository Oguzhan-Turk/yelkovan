import { expect, it } from 'vitest';
import { RobotShow } from './robot-show';

const STEP = 0.02;
const HERE = { x: 40, y: 86 };
/** Shows it for so many seconds and gives every picture. */
const run = (show: RobotShow, seconds: number, rider: number | null, at = (_: number) => HERE, calm = false) =>
  Array.from({ length: Math.round(seconds / STEP) }, (_, i) => show.follow(at(i * STEP), rider, STEP, calm));

it('looks where it goes, and ahead when it stands', () => {
  const show = new RobotShow();
  expect(run(show, 1, null, (t) => ({ x: 40 + t * 3, y: 86 })).at(-1)!.look).toBeGreaterThan(0.9);
  expect(run(show, 1, null, (t) => ({ x: 43 - t * 3, y: 86 })).at(-1)!.look).toBeLessThan(-0.9);
  expect(Math.abs(run(show, 1.5, null).at(-1)!.look)).toBeLessThan(0.01);
});

it('turns its back on whoever wants it while it is taken, once, and comes round again', () => {
  const show = new RobotShow();
  expect(run(show, 1, 2).every((l) => l.away === 0)).toBe(true);
  show.refuse();
  const turn = run(show, 2, 2).map((l) => l.away);
  expect(turn[0]).toBeLessThan(0.1);
  expect(turn[25]).toBe(1);
  expect(turn.at(-1)).toBe(0);
  // Pressed over and over it stays turned, and does not twitch
  show.refuse();
  run(show, 0.5, 2);
  show.refuse();
  expect(run(show, 1, 2).every((l) => l.away === 1)).toBe(true);
});

it('rolls to whoever sits down on it, blinks once, and never jumps', () => {
  const show = new RobotShow();
  run(show, 0.5, null);
  const pictures = run(show, 1, 2, () => ({ x: 44, y: 86 }));
  expect(pictures[0]!.at.x).toBeLessThan(41);
  expect(pictures[0]!.shut).toBeGreaterThan(0.9);
  expect(pictures.at(-1)).toMatchObject({ at: { x: 44, y: 86 }, shut: 0, load: 1 });
  expect(run(show, 0.1, null, () => ({ x: 44, y: 86 })).at(-1)!.load).toBe(0);
});

it('does all of it without a movement of its own for whoever wants it calm', () => {
  const show = new RobotShow();
  run(show, 0.1, null, undefined, true);
  expect(run(show, 0.02, 2, () => ({ x: 44, y: 86 }), true)[0]).toMatchObject({ at: { x: 44, y: 86 }, shut: 0, load: 1 });
  show.refuse();
  expect(new Set(run(show, 2, 2, () => ({ x: 44, y: 86 }), true).map((l) => l.away))).toEqual(new Set([0, 1]));
});
