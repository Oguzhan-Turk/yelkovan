import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NOTHING_CHOSEN } from '../../meta/wardrobe';
import { HAIRS, PLAIN } from '../scene/features';
import type { Ctx } from '../scene/paint';
import { GESTURES, LIVE_FROM, PER_UNIT, drawBust, drawFigure, sprites, type Figure } from './figure';
import { SETTLED, moment, stepped } from './sprites';
import { FIRST_MOMENTS, warm } from './warm';

class FakePath {
  readonly steps: string[] = [];
  constructor(d?: string) { if (d) this.steps.push(d); }
}
for (const name of ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'closePath', 'addPath']) {
  (FakePath.prototype as unknown as Record<string, unknown>)[name] = function add(this: FakePath, ...args: unknown[]) { this.steps.push(name + args.map((a) => (a instanceof FakePath ? a.steps.join() : a)).join()); };
}

interface Matrix { readonly a: number; readonly b: number; readonly c: number; readonly d: number; readonly e: number; readonly f: number }
interface Sheet { width: number; height: number; readonly calls: string[]; getContext: () => unknown }
/** A canvas that writes down what is done to it, and of a picture laid on it all that was done to that one. Being given a size empties it, as it does a real one. */
function sheet(start: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }): Sheet {
  const calls: string[] = [];
  const state: Record<string, unknown> = { globalAlpha: 1 };
  let m = start;
  const saved: Matrix[] = [];
  const moves: Record<string, (...n: number[]) => void> = {
    save: () => saved.push(m), restore: () => { m = saved.pop() ?? m; },
    translate: (x, y) => { m = { ...m, e: m.e + m.a * x! + m.c * y!, f: m.f + m.b * x! + m.d * y! }; },
    scale: (x, y) => { m = { ...m, a: m.a * x!, b: m.b * x!, c: m.c * y!, d: m.d * y! }; },
  };
  const ctx: unknown = new Proxy(state, {
    get: (target, name: string) => {
      if (name === 'canvas') return self;
      if (name in target) return target[name];
      if (name === 'getTransform') return () => m;
      if (name === 'setTransform') return (a: number | Matrix, b: number, c: number, d: number, e: number, f: number) => { m = typeof a === 'number' ? { a, b, c, d, e, f } : a; };
      if (name === 'measureText') return () => ({ width: 3 });
      if (name === 'drawImage') return (from: Sheet, x: number, y: number) => { laid.push([x, y]); calls.push(`picture ${from.width} ${from.height} ${x} ${y}: ${from.calls.join('\n')}`); };
      return (...args: unknown[]) => {
        moves[name]?.(...(args as number[]));
        calls.push(`${name} ${args.map((a) => (a instanceof FakePath ? a.steps.join() : typeof a === 'object' ? '' : a)).join(' ')}`);
        return { addColorStop: () => {} };
      };
    },
    set: (target, name: string, value) => { target[name] = value; if (name !== 'globalAlpha') calls.push(`${name}=${value}`); return true; },
  });
  let [width, height] = [0, 0];
  const self: Sheet = {
    get width() { return width; }, set width(w) { width = w; calls.length = 0; m = start; },
    get height() { return height; }, set height(h) { height = h; calls.length = 0; m = start; },
    calls, getContext: () => ctx,
  };
  return self;
}
const laid: [number, number][] = [];

beforeAll(() => {
  vi.stubGlobal('Path2D', FakePath);
  vi.stubGlobal('document', { createElement: () => sheet() });
});
afterEach(() => { sprites.clear(); sprites.most = 96 * 1024 * 1024; laid.length = 0; });
afterAll(() => vi.unstubAllGlobals());

const figure = (more: Partial<Figure> = {}): Figure => ({ at: { x: 0, y: 0 }, hoodie: '#6fb7ff', ratio: 1, ...more });
const at = (tall: number, more = {}): Sheet => sheet({ a: (tall * PER_UNIT) / 100, b: 0, c: 0, d: (tall * PER_UNIT) / 100, e: 200.4, f: 300.7, ...more });
const draw = (on: Sheet, f: Figure): string => { on.calls.length = 0; drawFigure(on.getContext() as Ctx, f); return on.calls.join('\n'); };
/** Until the kit has seen that this is a size to stay. */
const settle = (on: Sheet): void => { for (let i = 0; i < SETTLED; i++) draw(on, figure({ calm: true, afloat: true })); };

const WAYS = [{ x: 0, y: 1 }, { x: 0.6, y: 0.8 }, { x: -1, y: 0.1 }, { x: 0.7, y: -0.7 }, { x: 0, y: -1 }];
const POSES: readonly Partial<Figure>[] = [
  {}, { mug: true }, { mug: true, holds: -1 }, { gait: 1, stride: 1.2 }, { gait: 0.4, stride: 4, mug: true }, { carry: { paint: () => {} } }, { carry: { paint: () => {}, off: { x: 1, y: 0 } }, gait: 1, stride: 2 },
  { working: true }, { wave: 0.4 }, { wave: 0.4, waveArm: -1 }, { reach: { side: 1, turn: 1.6, long: 5 } }, { reach: { side: 1, turn: -1.9, long: 4, holds: 'mug' } }, { reach: { side: -1, turn: -1.9, long: 4, holds: null } },
  { yawn: 1 }, { talk: 0.6 }, { cheer: 'both' }, { cheer: 'left', mug: true }, { energy: 0.1 }, { dismay: 1 }, { dismay: 0.4 }, { mood: 'cross' }, { mood: 'pleased', mug: true }, { hood: 1 }, { hood: 0.5 }, { snack: '#39c0c8' }, { snack: '#ff0000' }, { slice: true },
  { sitting: 'front' }, { sitting: 'back' }, { sitting: 'floor' }, { sitting: 'sill' }, { nap: { plaid: '#8a5fd0' } }, { nap: { plaid: '#111111' } },
  { coat: true }, { coat: true, lantern: true, gait: 1, stride: 2 }, { coat: true, energy: 0 }, { coat: true, sitting: 'sill' }, ...GESTURES.map((gesture) => ({ gesture })),
];
const LOOKS: readonly Partial<Figure>[] = [
  {}, { hoodie: '#c3dc6a' }, { features: { ...PLAIN, skin: '#8a5a3c' } }, { features: { ...PLAIN, hairColor: '#ffffff' } }, { features: { ...PLAIN, beard: 'full' } }, ...HAIRS.map((hair) => ({ features: { ...PLAIN, hair } })),
  { wear: { ...NOTHING_CHOSEN, hand: 'cactus' } }, { wear: { ...NOTHING_CHOSEN, pal: 'gull' } }, { wear: { ...NOTHING_CHOSEN, pal: 'kitten' } }, { wear: { ...NOTHING_CHOSEN, back: 'paw' } }, { wear: { ...NOTHING_CHOSEN, back: 'bolt' } }, { wear: { ...NOTHING_CHOSEN, head: 'crown', face: 'glasses' } },
  ...['up', 'down'].map((key) => ({ bib: { key, paint: (ctx: Ctx) => { ctx.fillStyle = key; ctx.fillRect(-3, -8, 6, 4); } } })),
  { extra: { kind: 'scarf', color: '#ff0000' } }, { extra: { kind: 'scarf', color: '#00ff00' } }, { extra: { kind: 'note', color: '#ff0000' } }, { extra: { kind: 'beanie', color: '#ff0000' } },
];

describe('pictures of figures', () => {
  it('are made once a size has settled, and then only laid down', () => {
    const on = at(80);
    for (let i = 0; i < SETTLED - 1; i++) expect(draw(on, figure())).not.toContain('picture');
    draw(on, figure());
    const { drawn } = sprites.state;
    expect(drawn).toBeGreaterThan(1);
    const again = draw(on, figure());
    expect(sprites.state.drawn).toBe(drawn);
    expect(on.calls.some((call) => call.startsWith('fill') || call.startsWith('clip'))).toBe(false);
    expect(draw(on, figure())).toBe(again);
  });

  it('lie on whole pixels, wherever the figure is', () => {
    const on = at(83.3, { e: 11.37 });
    settle(on);
    laid.length = 0;
    for (const x of [0, 0.31, 1.77]) draw(on, figure({ at: { x, y: x }, gait: 1, stride: x, hop: x }));
    expect(laid.length).toBeGreaterThan(5);
    for (const [x, y] of laid) expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
  });

  it('are never mistaken for each other: what others have left behind is what would be drawn', () => {
    sprites.most = 1e9;
    for (const tall of [40, 80, 160]) {
      sprites.clear();
      const on = at(tall);
      settle(on);
      const all = POSES.flatMap((pose, p) => LOOKS.map((look, l): Figure => figure({ ...look, ...pose, facing: WAYS[(p + l) % WAYS.length]!, time: (p * 7 + l) * 0.37 })));
      for (const f of all) draw(on, f);
      const kept = all.map((f) => draw(on, f));
      for (let i = 0; i < all.length; i += 5) {
        sprites.forget();
        expect(draw(on, all[i]!)).toBe(kept[i]);
      }
    }
  });

  it('are few for somebody who walks on and on, or stands there', () => {
    const on = at(80);
    settle(on);
    for (let n = 0; n < 1200; n++) draw(on, figure({ gait: 1, stride: n / 7, facing: { x: 1, y: 0 }, mug: true, time: n / 60 }));
    expect(sprites.state.pictures).toBeLessThan(45);
    sprites.forget();
    for (let n = 0; n < 6000; n++) draw(on, figure({ mug: true, time: n / 60 }));
    expect(sprites.state.pictures).toBeLessThan(25);
  });

  it('take no more memory than they may, and do not chase each other out', () => {
    const on = at(80);
    settle(on);
    sprites.forget();
    sprites.most = 300_000;
    for (let round = 0; round < 3; round++) for (let i = 0; i < 40; i++) draw(on, figure({ hoodie: `#0000${10 + i}` }));
    const { bytes, drawn, turnedAway } = sprites.state;
    expect(bytes).toBeLessThanOrEqual(300_000);
    expect(turnedAway).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(40);
    // Long after nobody has asked for them any more, there is room again
    for (let i = 0; i < 4000; i++) draw(on, figure({ hoodie: '#ff0000', calm: true }));
    expect(sprites.state.drawn).toBeGreaterThan(drawn);
    expect(sprites.state.bytes).toBeLessThanOrEqual(300_000);
  });

  it('are not used for somebody who is large, turned or mirrored', () => {
    for (const on of [at(LIVE_FROM + 1), at(80, { b: 1, c: -1 }), at(80, { a: (-80 * PER_UNIT) / 100 })]) {
      settle(on);
      expect(draw(on, figure())).not.toContain('picture');
    }
  });

  it('are made of faces in frames too', () => {
    const on = sheet();
    for (let i = 0; i <= SETTLED; i++) { on.calls.length = 0; drawBust(on.getContext() as Ctx, { hoodie: '#6fb7ff', ratio: 1 }, 14); }
    expect(on.calls.join('\n')).toContain('picture');
  });
});

describe('pictures made ahead', () => {
  /** Frames of a page, one after the other; every look at the clock takes a millisecond. */
  const page = () => {
    let [now, waiting] = [0, null as (() => void) | null];
    const frame = (): boolean => { const run = waiting; waiting = null; run?.(); return run !== null; };
    return { pace: { budget: 4, clock: () => now++, next: (then: () => void) => { waiting = then; } }, frame };
  };
  const { at: _, ...ece } = figure({ mug: true });
  const { at: __, ...ali } = figure({ hoodie: '#c3dc6a' });
  const scale = (80 * PER_UNIT) / 100;

  it('are all there on the first step into the room', () => {
    const { pace, frame } = page();
    warm([{ figure: ece, scale }, { figure: ali, scale }], pace);
    let frames = 0;
    while (frame()) frames += 1;
    expect(frames).toBeGreaterThan(10);
    const { drawn } = sprites.state;
    const on = at(80);
    for (const who of [ece, ali]) for (const moment of FIRST_MOMENTS) expect(draw(on, { ...who, ...moment, at: { x: 3, y: 4 } })).toContain('picture');
    expect(sprites.state.drawn).toBe(drawn);
  });

  it('are made a few in a frame, and no more after it is stopped', () => {
    const { pace, frame } = page();
    const stop = warm([{ figure: ece, scale }], pace);
    frame();
    const { drawn } = sprites.state;
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(20);
    stop();
    expect(frame()).toBe(true);
    expect(frame()).toBe(false);
    expect(sprites.state.drawn).toBe(drawn);
  });

  it('leave room for those that are needed at once', () => {
    sprites.most = 400_000;
    const { pace, frame } = page();
    warm([{ figure: ece, scale }, { figure: ali, scale }], pace);
    while (frame());
    expect(sprites.state.bytes).toBeLessThan(400_000);
    expect(sprites.state.turnedAway).toBe(0);
  });

  it('wait for room that comes late, but not for ever', () => {
    const { pace, frame } = page();
    sprites.most = 0;
    warm([{ figure: ece, scale }], pace);
    for (let i = 0; i < 5; i++) expect(frame()).toBe(true);
    expect(sprites.state.drawn).toBe(0);
    sprites.most = 96 * 1024 * 1024;
    frame();
    expect(sprites.state.drawn).toBeGreaterThan(0);
    sprites.most = 0;
    let frames = 0;
    while (frame()) frames += 1;
    expect(frames).toBeLessThan(2000);
  });

  it('are not made of anybody when there is nobody', () => {
    const { pace, frame } = page();
    warm([], pace);
    while (frame());
    expect(sprites.state.pictures).toBe(0);
  });
});

describe('moments', () => {
  it('go round, and leave everything as it is where none are asked for', () => {
    expect(moment(1.234, 0)).toBe(1.234);
    expect(new Set(Array.from({ length: 500 }, (_, i) => moment(i / 9, 12))).size).toBe(12);
    expect(moment(-0.01, 12)).toBe(0);
    expect(moment(Math.PI * 2 - 0.01, 12)).toBe(0);
    expect(stepped(0.33, 0.25)).toBe(0.25);
    expect(stepped(0.33, 0)).toBe(0.33);
  });
});
