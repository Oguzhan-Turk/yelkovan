import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NEW_PROFILE } from '../meta/profile';
import { backdrop, portrait, vista } from './parts';
import type { SceneArt } from './scene/art';
import { dotsFor, keepSharp } from './sharp-canvas';
import closet from './wardrobe.css?raw';
import wardrobe from './wardrobe.ts?raw';
import { FakeElement, fakePage } from './testing-dom';

let resized: () => void;
let calls: [name: string, ...args: number[]][];
const drawVignette = vi.fn();
const art = { drawVignette } as unknown as SceneArt;

beforeEach(() => {
  fakePage();
  calls = [];
  drawVignette.mockClear();
  resized = () => {};
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly tell: () => void) {}
    observe(): void { resized = this.tell; }
    disconnect(): void { resized = () => {}; }
  });
  vi.stubGlobal('getComputedStyle', () => ({ objectPosition: '72% 100%' }));
  vi.spyOn(FakeElement.prototype, 'getContext').mockReturnValue({
    scale: (...args: number[]) => calls.push(['scale', ...args]), translate: (...args: number[]) => calls.push(['translate', ...args]),
  } as unknown as null);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const show = (canvas: unknown, width: number, height: number, density: number): FakeElement => {
  Object.assign(window, { devicePixelRatio: density });
  Object.assign(canvas as FakeElement, { clientWidth: width, clientHeight: height });
  resized();
  return canvas as FakeElement;
};

it('the pictures of the story and of the pages have as many dots as the screen, at any size', () => {
  const pictures = [
    () => backdrop(art, NEW_PROFILE, 0.1, 'tale__picture'),
    () => (vista(art, NEW_PROFILE, 1, []) as unknown as FakeElement).byClass('vista__picture')[0],
    () => (vista(art, NEW_PROFILE, 1, [], true) as unknown as FakeElement).byClass('vista__picture')[0],
  ];
  for (const make of pictures) for (const [w, h, density] of [[1994, 1244, 2], [375, 812, 3], [1994, 535, 2], [812, 375, 3], [1280, 800, 1], [320, 148, 2]] as const) {
    const canvas = show(make(), w, h, density);
    expect(canvas.width).toBeGreaterThanOrEqual(w * density);
    expect(canvas.height).toBeGreaterThanOrEqual(h * density);
    expect(drawVignette).toHaveBeenCalled();
  }
});

it('are cut to their box as the stylesheet would, without drawing what nobody sees', () => {
  show(backdrop(art, NEW_PROFILE, 0.1, 'x'), 400, 800, 2);
  // 800 high makes it 1290 wide: 890 too many, of which 72 in a hundred go on the left
  const [dots, move, size] = calls;
  expect(dots).toEqual(['scale', 2, 2]);
  expect(move![1]).toBeCloseTo(-0.72 * ((800 * 100) / 62 - 400));
  expect(move![2]).toBeCloseTo(0);
  expect(size![1]).toBeCloseTo(800 / 62);
});

it('are drawn again only when the box has another size, and never take more memory than a limit', () => {
  const draw = vi.fn();
  const canvas = new FakeElement('canvas', fakePage());
  keepSharp(canvas as unknown as HTMLCanvasElement, draw);
  show(canvas, 100, 50, 2);
  resized();
  expect(draw).toHaveBeenCalledTimes(1);
  show(canvas, 200, 50, 2);
  expect(draw).toHaveBeenCalledTimes(2);
  const { w, h } = dotsFor(3840, 2160, 2);
  expect(w * h).toBeLessThanOrEqual(16_010_000);
  expect(w / h).toBeCloseTo(3840 / 2160, 2);
});

it('a portrait is drawn in the size that the stylesheet shows it in', () => {
  for (const [name, css, code] of [['closet-door__portrait', closet, wardrobe]] as const) {
    const shown = Number(new RegExp(`\\.${name} \\{[^}]*?width: (\\d+)px`).exec(css)![1]);
    const drawn = [...code.matchAll(new RegExp(`'${name}', (\\d+)`, 'g'))].map(([, size]) => Number(size));
    expect(drawn.length).toBeGreaterThan(0);
    for (const size of drawn) expect(size, name).toBeGreaterThanOrEqual(shown);
  }
  Object.assign(window, { devicePixelRatio: 2, innerWidth: 1994, innerHeight: 1244 });
  vi.restoreAllMocks();
  expect(portrait(NEW_PROFILE, 'x', 46).width).toBeGreaterThanOrEqual(46 * 1.5 * 2 - 1);
});
