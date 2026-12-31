import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ACTIONS, type Action } from '../../engine';
import type { RoomEvent } from '../../team/protocol';
import { drawPerson, type TeamPerson } from '../team-art/people';
import type { Pose, Poses } from './poses';
import { RoomScene } from './room-scene';

const poses = vi.hoisted(() => [] as { wave?: number; waveArm?: number }[]);
vi.mock('../kit/figure', async (original) => ({ ...(await original<object>()), drawFigure: (_: unknown, pose: object) => void poses.push(pose) }));

const ME = 1;
const MATE = 2;
/** What of the scene this test looks into. */
interface Inside {
  readonly poses: Poses;
  personOf(figure: unknown, info: unknown, own: boolean, at: { x: number; y: number }, pose: Pose, age: number, place: number): TeamPerson;
}

beforeEach(() => {
  poses.length = 0;
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => vi.unstubAllGlobals());

/** Somebody answers at the payment desk, at the left of the room's middle; how do the two look right after? */
function after(by: number, action: Action | null, how: 'correct' | 'wrong' = 'correct', calm = false) {
  const model = { id: ME, holds: () => false };
  const walker = { shown: { x: 40, y: 34 } };
  const scene = new RoomScene({ getContext: () => null } as unknown as HTMLCanvasElement, model as never, walker as never, { calm, postcard: false });
  const inside = scene as unknown as Inside;
  const spot = { x: 40, y: 34 };
  for (const id of [ME, MATE]) inside.poses.follow(id, spot, 0.1);
  scene.react({ e: 'close', id: 7, station: 'odeme', how, points: 90, cost: 0, by } as RoomEvent, 0, action);
  const look = (id: number) => {
    const figure = { id, energy: 100, emote: null, is: () => false };
    return inside.personOf(figure, { name: 'Ada', look: 'blue', home: null, here: true }, id === ME, spot, inside.poses.get(id)!, Infinity, 0);
  };
  return { own: look(ME), mate: look(MATE), hops: (id: number) => inside.poses.get(id)!.hop < 1 };
}

it('waves our own "Boş ver" away instead of jumping for joy', () => {
  const { own, mate, hops } = after(ME, 'ignore');
  expect(own.wave).toBeDefined();
  // The desk is on the left, so the arm with room is the right one
  expect(own.waveArm).toBe(1);
  expect(hops(ME)).toBe(false);
  expect(mate.wave).toBeUndefined();
});

it('jumps for everything else, and for the others, of whom nobody says what they pressed', () => {
  for (const action of ACTIONS.filter((a) => a !== 'ignore')) {
    const { own, hops } = after(ME, action);
    expect(own.wave, action).toBeUndefined();
    expect(hops(ME), action).toBe(true);
  }
  const { own, mate, hops } = after(MATE, null);
  expect([own.wave, mate.wave, hops(MATE), hops(ME)]).toEqual([undefined, undefined, true, false]);
  expect(after(ME, 'ignore', 'wrong').own.wave).toBeUndefined();
});

it('stands still where motion is not wanted', () => {
  expect(after(ME, 'ignore', 'correct', true).own.wave).toBeUndefined();
});

it('is handed on to the figure', () => {
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true }) as CanvasRenderingContext2D;
  drawPerson(ctx, { id: 'Ada', name: 'Ada', hoodie: '#6fb7ff', at: { x: 0, y: 0 }, wave: 0.5, waveArm: -1 }, 1);
  expect(poses[0]).toMatchObject({ wave: 0.5, waveArm: -1 });
});
