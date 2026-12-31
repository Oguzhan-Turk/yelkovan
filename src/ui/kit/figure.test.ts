import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NOTHING_CHOSEN, WARDROBE } from '../../meta/wardrobe';
import { HAIRS, PLAIN, type Hair } from '../scene/features';
import type { Ctx } from '../scene/paint';
import { ACCESSORIES } from '../scene/wardrobe';
import { BODY } from './body';
import { OFFICE_CAT, drawNappingCat, drawSittingCat, drawWalkingCat } from './cat';
import { catFromBehind, crossCat, drawFish, seatedCat, stretchingCat } from './cats';
import { MOODS, MOUTH_Y } from './face';
import { GESTURES, PER_UNIT, SWITCH, TINY, drawBust, drawFigure, inKit, isPlain, marksOf, type Bust, type Figure } from './figure';
import { SKULL } from './hair';

type Call = readonly [name: string, ...args: unknown[]];
const numbersIn = (call: Call): number[] => call.filter((v): v is number => typeof v === 'number');

/** Paths that notice a number that is none. */
class FakePath {
  readonly steps: string[] = [];
  constructor(d?: string | FakePath) {
    if (d) this.steps.push(typeof d === 'string' ? d : d.steps.join());
    if (typeof d === 'string' && /NaN|undefined|Infinity/.test(d)) throw new Error(`Not a path: ${d}`);
  }
}
for (const name of ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'closePath', 'addPath']) {
  (FakePath.prototype as unknown as Record<string, unknown>)[name] = function add(this: FakePath, ...args: unknown[]) {
    if (numbersIn([name, ...args]).some((v) => !Number.isFinite(v))) throw new Error(`${name}(${args.join(', ')})`);
    this.steps.push(`${name} ${args.map((a) => (a instanceof FakePath ? a.steps.join() : String(a))).join(' ')}`);
  };
}
beforeAll(() => vi.stubGlobal('Path2D', FakePath));
afterAll(() => vi.unstubAllGlobals());

/** A canvas on which one unit is `scale` pixels, that remembers what is done to it. */
function canvas(scale: number) {
  const calls: Call[] = [];
  let deep = 0;
  const state: Record<string, unknown> = { globalAlpha: 1, canvas: { width: 2000, height: 2000 } };
  const ctx = new Proxy(state, {
    get: (target, name: string) => {
      if (name in target) return target[name];
      if (name === 'getTransform') return () => ({ a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 });
      if (name === 'measureText') return (text: string) => ({ width: text.length * 2 });
      return (...args: unknown[]) => {
        if (numbersIn([name, ...args]).some((v) => !Number.isFinite(v))) throw new Error(`${name}(${args.join(', ')})`);
        if (name === 'save') deep += 1;
        if (name === 'restore') deep -= 1;
        if (deep < 0) throw new Error('One restore too many');
        calls.push([name, ...args.map((a) => (a instanceof FakePath ? a.steps.join() : typeof a === 'object' ? '' : a))]);
        return { addColorStop: () => {} };
      };
    },
  }) as unknown as Ctx;
  return { ctx, calls, deep: () => deep };
}

/** Draws somebody that tall, in pixels of the page. */
function draw(figure: Partial<Figure>, tall = 165): readonly Call[] {
  const { ctx, calls, deep } = canvas((tall * PER_UNIT) / 100);
  drawFigure(ctx, { at: { x: 3, y: 5 }, hoodie: '#6fb7ff', ratio: 1, ...figure });
  expect(deep()).toBe(0);
  expect(calls.length).toBeGreaterThan(20);
  return calls;
}
function drawFace(bust: Partial<Bust>, r: number): void {
  const { ctx, calls, deep } = canvas(1);
  drawBust(ctx, { hoodie: '#6fb7ff', ratio: 1, ...bust }, r);
  expect(deep()).toBe(0);
  expect(calls.length).toBeGreaterThan(10);
}

/** Every size the game shows its people in. */
const SIZES = [20, 30, 50, 80, 119, 122, 165, 330, 450];
const VIEWS = [{ x: 0, y: 1 }, { x: 0.35, y: 0.95 }, { x: 0.6, y: 0.8 }, { x: 1, y: 0.1 }, { x: -1, y: 0.1 }, { x: 0.7, y: -0.7 }, { x: -0.7, y: -0.7 }, { x: 0, y: -1 }];
const paint = (): void => {};
const POSES: Readonly<Record<string, Partial<Figure>>> = {
  stands: {}, mug: { mug: true }, left: { mug: true, holds: -1 }, calm: { calm: true, time: 3 },
  walks: { gait: 1, stride: 1.2 }, 'walks on': { gait: 1, stride: 4.4, mug: true }, starts: { gait: 0.4, stride: 0.7 },
  carries: { carry: { paint } }, 'carries, walking': { carry: { paint, off: { x: 1, y: -1 } }, gait: 1, stride: 2 },
  works: { working: true, time: 1 }, waves: { wave: 0.4, waveArm: 1 }, 'has waved': { wave: 1, waveArm: -1 }, reaches: { reach: { side: 1, turn: 1.6, long: 5 } },
  sips: { reach: { side: 1, turn: -1.9, long: 4, holds: 'mug' } }, 'empty hand': { reach: { side: -1, turn: 0.4, long: 5, holds: null } }, yawns: { yawn: 1 },
  cheers: { cheer: 'both', hop: 2 }, 'one arm': { cheer: 'right' }, 'other arm': { cheer: 'left' },
  tired: { energy: 0.1, time: 4 }, caught: { dismay: 1 }, 'almost over it': { dismay: 0.3 }, talks: { talk: 0.7 },
  sits: { sitting: 'front', mug: true }, 'on the sofa': { sitting: 'back' }, 'on the floor': { sitting: 'floor', mug: true }, 'on an edge': { sitting: 'sill', time: 1 }, naps: { nap: { plaid: '#8a5fd0' }, time: 2 },
  hooded: { hood: 1 }, 'loses the hood': { hood: 1.4 }, 'half hooded': { hood: 0.5 },
  snacks: { snack: '#39c0c8' }, eats: { slice: true, time: 1.4 }, floats: { afloat: true },
  keeper: { coat: true, lantern: true, gait: 0.6, stride: 2 }, 'keeper sits': { coat: true, sitting: 'front' }, 'keeper on the rocks': { coat: true, sitting: 'floor' }, 'keeper on the ledge': { coat: true, sitting: 'sill' }, 'keeper freezes': { coat: true, energy: 0 },
  ...Object.fromEntries(GESTURES.map((gesture) => [gesture, { gesture, time: 1 }])),
  ...Object.fromEntries(MOODS.map((mood) => [`feels ${mood}`, { mood }])),
};

describe('the build of a person', () => {
  /** The lowest point of the head, and the mouth, from the feet up. */
  const ys = [...SKULL.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]));
  const chin = BODY.headY + Math.max(...ys) * BODY.head;
  const crown = BODY.headY + Math.min(...ys) * BODY.head;

  it('has a head of about two fifths of its height, hundred units with its hair', () => {
    expect((chin - crown) / 100).toBeCloseTo(0.42, 1);
    expect((chin - crown) / 100).toBeLessThan(0.45);
    expect(-crown).toBeGreaterThan(94);
    expect(-crown).toBeLessThan(101);
  });

  it('has shoulders just above the chin: no neck, no head that floats, no hunched back', () => {
    const mouth = BODY.headY + MOUTH_Y * BODY.head;
    expect(BODY.top).toBeLessThan(chin - 1);
    expect(BODY.top).toBeGreaterThan(chin - 5);
    expect(BODY.top).toBeGreaterThan(mouth);
  });

  it('is as tall as the drawing it stands in for', () => {
    expect(100 / PER_UNIT).toBeCloseTo(17.4);
    const { crown: top, mouth, eyes, chest } = marksOf({});
    expect(top.y).toBeLessThan(eyes.y);
    expect(eyes.y).toBeLessThan(mouth.y);
    expect(mouth.y).toBeLessThan(chest.y);
    expect(marksOf({ sitting: 'front' }).crown.y).toBeLessThan(top.y);
  });
});

describe('every pose', () => {
  it.each(Object.entries(POSES))('%s: from every side and at every size', (_, pose) => {
    for (const facing of VIEWS) for (const tall of SIZES) draw({ ...pose, facing }, tall);
  });

  it('looks the same whenever it is drawn, and stands still where nothing should move', () => {
    const pose: Partial<Figure> = { mug: true, energy: 0.2, facing: { x: 0.6, y: 0.8 } };
    expect(draw({ ...pose, time: 7.3 })).toEqual(draw({ ...pose, time: 7.3 }));
    expect(draw({ ...pose, time: 7.3, calm: true })).toEqual(draw({ ...pose, time: 91, calm: true }));
  });
});

describe('everything that is worn', () => {
  it.each(HAIRS)('hair: %s', (hair) => {
    for (const facing of VIEWS) for (const tall of SIZES) for (const beard of ['full', 'moustache', undefined] as const) {
      draw({ facing, features: { ...PLAIN, hair, ...(beard && { beard }) } }, tall);
    }
  });

  it.each(['head', 'face', 'hand', 'pal', 'back'] as const)('the wardrobe: %s', (slot) => {
    for (const { id } of WARDROBE[slot].parts) for (const hair of HAIRS) for (const facing of VIEWS) for (const tall of [30, 80, 165]) {
      draw({ facing, features: { ...PLAIN, hair }, wear: { ...NOTHING_CHOSEN, [slot]: id } }, tall);
    }
  });

  it.each(ACCESSORIES)('what comes with a name: %s', (kind) => {
    for (const facing of VIEWS) for (const tall of [30, 80, 165]) draw({ facing, extra: { kind, color: '#ff7a6b' } }, tall);
  });

  it('is seen: every part of a slot is another picture', () => {
    for (const slot of ['head', 'face', 'hand', 'pal', 'back'] as const) {
      const facing = slot === 'back' ? { x: 0, y: -1 } : { x: 0, y: 1 };
      const seen = WARDROBE[slot].parts.map(({ id }) => JSON.stringify(draw({ facing, mug: true, wear: { ...NOTHING_CHOSEN, [slot]: id } })));
      expect(new Set(seen).size).toBe(seen.length);
    }
  });
});

describe('what is in two hands', () => {
  const same = (a: Partial<Figure>, b: Partial<Figure>): boolean => JSON.stringify(draw(a)) === JSON.stringify(draw(b));
  it('their own thing stays with them while they drink or eat', () => {
    for (const given of [{ snack: '#39c0c8' }, { slice: true }]) expect(same(given, { ...given, wear: { ...NOTHING_CHOSEN, hand: 'cactus' } })).toBe(false);
    expect(same({ snack: '#39c0c8', slice: true }, { snack: '#39c0c8' })).toBe(false);
  });
  it('long hair does not hang over it, and other hair is not in its way', () => {
    const strokes = (hair: Hair, hand: 'mug' | null): number => draw({ features: { ...PLAIN, hair }, wear: { ...NOTHING_CHOSEN, hand } }).length;
    const [long, curls] = (['long', 'curls'] as const).map((hair) => strokes(hair, 'mug') - strokes(hair, null));
    expect(long!).toBeGreaterThan(curls!);
  });
  it('the lantern stays where it is while its keeper waves, whichever arm was asked for', () => {
    const waves = { coat: true, lantern: true, wave: 0.4 } as const;
    expect(same({ ...waves, waveArm: 1 }, { ...waves, waveArm: -1 })).toBe(true);
    expect(same(waves, { ...waves, lantern: false })).toBe(false);
  });
});

describe('faces in a frame', () => {
  it.each(MOODS)('%s, for every hair, from 28 pixels up', (mood) => {
    for (const hair of HAIRS) for (const r of [10, 14, 31, 60]) for (const hood of [0, 1]) drawFace({ mood, hood, talk: 0.4, energy: 0.2, features: { ...PLAIN, hair } }, r);
  });
});

describe('what cannot be seen when it is small', () => {
  it('is done in another way: hands before the eyes become a head that turns away', () => {
    const fills = (tall: number): string => JSON.stringify(draw({ gesture: 'hides' }, tall));
    expect(fills(TINY - 2)).toBe(fills(TINY - 2));
    expect(fills(TINY - 2)).not.toBe(fills(TINY + 2));
  });
});

describe('seats that are none', () => {
  it('are lower than standing, and an edge is lower than the floor', () => {
    expect(marksOf({ sitting: 'floor' }).crown.y).toBeGreaterThan(marksOf({}).crown.y);
    expect(marksOf({ sitting: 'sill' }).crown.y).toBeGreaterThan(marksOf({ sitting: 'floor' }).crown.y);
  });
});

describe('how much is drawn', () => {
  it('is less below the size where it could not be seen', () => {
    expect(SWITCH).toBe(120);
    expect(isPlain(SWITCH - 1)).toBe(true);
    expect(isPlain(SWITCH)).toBe(false);
    // The size alone decides: just under it the drawing is the plain one, just over it the full one
    const [under, over] = [draw({ mug: true }, SWITCH - 1).length, draw({ mug: true }, SWITCH + 1).length];
    expect(under).toBe(draw({ mug: true, detail: 'plain' }, SWITCH - 1).length);
    expect(over).toBe(draw({ mug: true, detail: 'full' }, SWITCH + 1).length);
    expect(under).toBeLessThan(over * 0.85);
  });

  it('goes by the pixels of the page and not by those of a sharper screen', () => {
    const on = (tall: number, ratio: number): number => draw({ mug: true, ratio }, tall * ratio).length;
    expect(on(80, 2)).toBeLessThan(on(130, 2) * 0.85);
  });
});

describe('the cat', () => {
  it('sits, walks and naps at every size', () => {
    for (const scale of [1, 5, 18]) for (const detail of ['plain', 'full'] as const) {
      const { ctx, deep } = canvas(scale);
      inKit(ctx, (pen) => {
        drawSittingCat(pen, OFFICE_CAT, { time: 2, look: 0.5 });
        for (const stride of [0, 1, 4]) drawWalkingCat(pen, OFFICE_CAT, stride);
        drawNappingCat(pen, OFFICE_CAT, 2, false);
      }, { detail, ratio: 1 });
      expect(deep()).toBe(0);
    }
  });

  it('answers whoever pokes it, at every size', () => {
    for (const scale of [1, 3, 18]) {
      const { ctx, calls, deep } = canvas(scale);
      for (const k of [0, 0.4, 1]) {
        seatedCat(ctx, OFFICE_CAT, { tail: k, mouth: k, lean: k * 0.3, look: { x: k - 0.5, y: -k }, paw: k ? { x: 2 + k, y: -4 } : null, awake: k < 0.5 });
        for (const sway of [-1, 0, 1]) catFromBehind(ctx, OFFICE_CAT, sway, k);
        stretchingCat(ctx, OFFICE_CAT, k);
        crossCat(ctx, OFFICE_CAT, k);
        drawFish(ctx, 1, -2, k);
      }
      expect(deep()).toBe(0);
      expect(calls.length).toBeGreaterThan(200);
    }
  });
});
