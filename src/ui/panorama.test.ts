import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Panorama, STILL, type Attention, type Look, type Town } from './panorama';
import { Places } from './places';
import { fakeCanvas, type Call } from './scene/testing';
import { Signboards } from './signboards';
import { fakeFrames, fakePage, type FakePage } from './testing-dom';

let page: FakePage;
let frames: ReturnType<typeof fakeFrames>;
let calls: Call[];
beforeEach(() => {
  page = fakePage();
  vi.useFakeTimers();
  frames = fakeFrames();
  calls = [];
  const create = document.createElement.bind(document);
  Object.assign(document, { createElement: (tag: string) => (tag === 'canvas' ? Object.assign(create('div'), fakeCanvas(calls)) : create(tag)) });
  vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: false, query }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const TOWN: Town = {
  team: true, bottle: null, plant: true, name: 'Pusula Plaza', busy: true,
};

function show(town: Partial<Town> = {}, attention: Attention | null = null, onCompose?: (c: Parameters<Attention['look']>[0]) => void): Panorama {
  const picture = new Panorama(() => new Date(2026, 0, 1, 3, 10));
  Object.assign(picture.canvas, { offsetWidth: 1280, offsetHeight: 800, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 800 }) });
  const spot = (offsetLeft: number, offsetTop: number, offsetWidth: number, offsetHeight: number): HTMLElement => Object.assign(document.createElement('div'), { offsetLeft, offsetTop, offsetWidth, offsetHeight });
  picture.show(page.root as unknown as HTMLElement, { office: spot(13, 16, 845, 680), light: spot(845, 160, 435, 512) }, { town: { ...TOWN, ...town }, attention, ...(onCompose ? { onCompose: (c) => onCompose(c) } : {}) });
  return picture;
}
const crooked = (): Call[] => calls.filter(([, args]) => args.some((a) => typeof a === 'number' && !Number.isFinite(a)));

it('draws whatever the places have to tell, without a slip', () => {
  for (const town of [
    {}, { team: false }, { name: 'Bir', busy: false }, { name: 'ABCDEFGHİJKLMNOPQRSTUVWX' },
  ] satisfies Partial<Town>[]) {
    show(town);
    frames.run(0.5);
  }
  expect(calls.length).toBeGreaterThan(5000);
  expect(crooked()).toEqual([]);
});

it('draws every moment of the way over the roof, in and out, without a slip, and is still again afterwards', () => {
  const picture = show();
  for (const way of ['in', 'out'] as const) {
    picture.walk(way);
    calls.length = 0;
    frames.run(1.2);
    expect(calls.length).toBeGreaterThan(5000);
    expect(crooked()).toEqual([]);
  }
});

it('comes closer without painting everything anew, and knows what is under the mouse meanwhile', () => {
  let look: Look = STILL;
  const seen: Look[] = [];
  const picture = show({}, { isMoving: () => true, look: () => look, light: () => 1, shade: () => {}, follow: (_, now) => void seen.push(now) });
  frames.run(0.2);
  const perFrame = (): number => {
    calls.length = 0;
    frames.run(0.02);
    return calls.length;
  };
  const quiet = perFrame();
  look = { x: -40, y: -20, s: 1.05 };
  // The first frame of a movement only lays the same painting down differently
  expect(perFrame()).toBeLessThan(quiet * 1.2);
  expect(picture.under(100, 100)).toEqual({ x: (100 + 40) / 1.05, y: (100 + 20) / 1.05 });
  // Once it rests, it is painted sharp, and only once
  expect(perFrame()).toBeGreaterThan(quiet * 2);
  expect(perFrame()).toBeLessThan(quiet * 1.2);
  expect(seen.at(-1)).toEqual(look);
});

it('a chosen place moves the picture, its names and its board, and never shows what is beyond the edge', () => {
  const boards: Signboards = new Signboards((['team', 'office', 'bottle'] as const).map((id) => ({ id, heading: id, line: 'x', main: null })), () => places, { calm: () => false, last: 'office', wake: () => {} });
  const places: Places = new Places((['team', 'office', 'bottle'] as const).map((id) => ({ id, button: boards.doorOf(id) })));
  const layer = document.createElement('div');
  Object.assign(boards, { page: document.createElement('main'), layer });
  let c: Parameters<Attention['look']>[0] | null = null;
  show({}, boards, (now) => { places.arrange((c = now)); });
  for (const id of ['team', 'office', 'bottle'] as const) {
    boards.choose(id);
    frames.run(2);
    const { x, y, s } = boards.look(c!, performance.now());
    expect(s).toBeGreaterThan(1.05);
    expect(s).toBeLessThan(1.1);
    for (const [at, whole] of [[x, 1280], [y, 800]] as const) {
      expect(at).toBeLessThanOrEqual(0);
      expect(at + whole * s).toBeGreaterThanOrEqual(whole - 1e-6);
    }
    expect(layer.style.transform).toContain('scale(');
    expect(boards.elements.filter((e) => e.classList.contains('is-seen')).map((e) => e.getAttribute('data-place'))).toEqual([id]);
  }
  boards.choose(null);
  frames.run(2);
  expect(layer.style.transform).toBe('');
  expect(crooked()).toEqual([]);
});
