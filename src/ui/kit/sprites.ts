import type { Ctx } from '../scene/paint';

/**
 * What has been drawn once is kept as a picture and laid down again. A figure of the kit takes half a
 * millisecond, a picture of it a few thousandths, and a full room shows the same moments of a walk over
 * and over. Whoever draws a figure does not notice, but for one thing: it stands on whole pixels, so that
 * a picture is never drawn between two of them and never blurred.
 */

/** What a layer covers, in the units of whoever draws it. */
export interface Extent {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface Sprite {
  readonly canvas: HTMLCanvasElement;
  readonly ox: number;
  readonly oy: number;
  readonly bytes: number;
  used: number;
}

const kept = new Map<string, Sprite>();
/** Canvases of thrown out pictures, to be drawn on again. */
const spare: HTMLCanvasElement[] = [];
let bytes = 0;
/** How often a picture has been asked for. There is no other clock in here. */
let clock = 0;
let drawn = 0;
let turnedAway = 0;
const setting = { on: true, most: 96 * 1024 * 1024 };

/** A size has to be asked for this often before pictures are made for it: while a camera comes closer, every frame has another one. */
export const SETTLED = 60;
/** Pictures that were used within so many askings are part of a cycle: throwing one out for another would only make both again and again. */
const PATIENCE = 6000;
const SPARE = 24;

const sizes = new Map<number, number>();
/** Whoever draws right now knows that this size will be needed. */
let foreseen = false;
function isSettled(scale: number): boolean {
  if (foreseen) sizes.set(scale, SETTLED);
  const seen = (sizes.get(scale) ?? 0) + 1;
  if (seen > SETTLED) return true;
  if (sizes.size > 64) for (const [size, times] of sizes) if (times < SETTLED) sizes.delete(size);
  sizes.set(scale, seen);
  return seen >= SETTLED;
}

/** Draws something that nobody sees yet, for the pictures it leaves behind: they are made whatever the size, which counts as settled from then on. */
export function foresee(draw: () => void): void {
  foreseen = true;
  try {
    draw();
  } finally {
    foreseen = false;
  }
}
/** Pictures nobody has asked for in a while, and none that has come since `then`. */
const isPast = ({ used }: Sprite, then: number): boolean => used <= then && clock - used >= PATIENCE;
/**
 * Whether there is still room for what is only expected, from now on: it may not fill all there is nor push out what
 * is in use, or what was expected before it. The pictures of the room we come from may go.
 */
export function roomAhead(): () => boolean {
  const then = clock;
  return () => {
    if (!setting.on) return false;
    if (bytes < setting.most * 0.75) return true;
    const [oldest] = kept.values();
    return !!oldest && isPast(oldest, then);
  };
}

/** Lays one layer down, its origin `x`, `y` units from that of the figure. */
export type Put = (key: () => string, x: number, y: number, extent: () => Extent, paint: (c: Ctx, px: number) => void) => void;

/**
 * For a figure whose origin is that of `ctx`: how its layers are laid down as pictures, or null if they have to
 * be drawn: on a canvas that is turned or stretched, at a size that is still changing, or where there are no canvases.
 */
export function layers(ctx: Ctx, units: number): Put | null {
  if (!setting.on || typeof document === 'undefined') return null;
  const m = ctx.getTransform();
  if (!(m.a > 0) || Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6 || Math.abs(m.a - m.d) > 1e-6 * m.a) return null;
  const px = Math.round((m.a / units) * 1e4) / 1e4;
  if (!isSettled(px)) return null;
  const [x0, y0] = [Math.round(m.e), Math.round(m.f)];
  return (key, x, y, extent, paint) => {
    const id = `${px}/${key()}`;
    const [px0, py0] = [x0 + Math.round(x * px), y0 + Math.round(y * px)];
    const sprite = kept.get(id) ?? make(id, px, extent(), paint);
    if (!sprite) {
      ctx.setTransform(px, 0, 0, px, px0, py0);
      paint(ctx, px);
    } else {
      // The one asked for last is the last one in the map: the first one has waited longest
      kept.delete(id);
      kept.set(id, sprite);
      sprite.used = ++clock;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(sprite.canvas, px0 - sprite.ox, py0 - sprite.oy);
    }
    ctx.setTransform(m);
  };
}

function make(id: string, px: number, { left, top, right, bottom }: Extent, paint: (c: Ctx, px: number) => void): Sprite | null {
  const [ox, oy] = [Math.ceil(-left * px) + 1, Math.ceil(-top * px) + 1];
  const [w, h] = [ox + Math.ceil(right * px) + 1, oy + Math.ceil(bottom * px) + 1];
  const size = w * h * 4;
  while (bytes + size > setting.most) {
    const [oldest] = kept;
    if (!oldest || clock - oldest[1].used < PATIENCE) {
      turnedAway += 1;
      clock += 1;
      return null;
    }
    throwOut(...oldest);
  }
  const canvas = spare.pop() ?? document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.setTransform(px, 0, 0, px, ox, oy);
  paint(c, px);
  drawn += 1;
  const sprite = { canvas, ox, oy, bytes: size, used: clock };
  kept.set(id, sprite);
  bytes += size;
  return sprite;
}

function throwOut(id: string, sprite: Sprite): void {
  kept.delete(id);
  bytes -= sprite.bytes;
  // Some browsers hold on to the memory of a canvas until it has no size
  sprite.canvas.width = sprite.canvas.height = 0;
  if (spare.length < SPARE) spare.push(sprite.canvas);
}

/** For tests and measurements; the game needs none of it. */
export const sprites = {
  /** Without pictures everything is drawn anew, as smoothly as it can move. */
  set on(on: boolean) { setting.on = on; },
  /** How much memory they may take. */
  set most(most: number) { setting.most = most; },
  /** Throws all of them out, and keeps in mind which sizes there are. */
  forget(): void {
    for (const entry of [...kept]) throwOut(...entry);
  },
  clear(): void {
    this.forget();
    sizes.clear();
    clock = drawn = turnedAway = 0;
  },
  /** All that are kept: what they are, and where in them the origin is. */
  get all(): readonly { readonly id: string; readonly canvas: HTMLCanvasElement; readonly ox: number; readonly oy: number }[] { return [...kept].map(([id, { canvas, ox, oy }]) => ({ id, canvas, ox, oy })); },
  get state() { return { pictures: kept.size, bytes, drawn, turnedAway }; },
};

// --- A few moments out of many ----------------------------------------------------

/** One of so many moments of something that goes round, for an angle; `moments` 0 leaves it as it is. */
export function moment(angle: number, moments: number): number {
  if (!moments) return angle;
  const n = Math.round((angle / (Math.PI * 2)) * moments) % moments;
  return (((n + moments) % moments) / moments) * Math.PI * 2;
}
/** The nearest step of that size; `size` 0 leaves it as it is. */
export const stepped = (value: number, size: number): number => (size ? Math.round(value / size) * size + 0 : value);
