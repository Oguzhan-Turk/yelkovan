export type Ctx = CanvasRenderingContext2D;
export type Rgb = readonly [number, number, number];

export const FONT = "ui-monospace, 'SF Mono', 'Cascadia Mono', 'Roboto Mono', Menlo, Consolas, monospace";

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

export function rgba([r, g, b]: Rgb, alpha = 1): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

/** Walks through evenly spaced colour stops. */
export function ramp(stops: readonly Rgb[], t: number): Rgb {
  const at = clamp01(t) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(at));
  return mixRgb(stops[i]!, stops[i + 1]!, at - i);
}

/** Darkens (< 0) or lightens (> 0) a hex colour. */
export function shade(hex: string, amount: number): string {
  const key = `${hex}${amount}`;
  let color = shades.get(key);
  if (color === undefined) {
    color = rgba(mixRgb(hexToRgb(hex), amount < 0 ? [8, 11, 20] : [255, 255, 255], Math.abs(amount)));
    if (shades.size >= MAX_SHADES) shades.clear();
    shades.set(key, color);
  }
  return color;
}
/** Every character asks for the same dozen in every frame. */
const shades = new Map<string, string>();
const MAX_SHADES = 500;

/** Starts a path around a rounded rectangle. Safari before 16 has no roundRect, so its corners are arcs there. */
export function roundedPath(ctx: Ctx, x: number, y: number, w: number, h: number, radius: number): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') return ctx.roundRect(x, y, w, h, radius);
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Filled rounded rectangle. */
export function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  ctx.fillStyle = fill;
  roundedPath(ctx, x, y, w, h, r);
  ctx.fill();
}

/**
 * Sets how opaque the next things are, never fully clear: WebKit keeps text invisible for
 * good if its very first drawing had an alpha of 0. Use this for everything that fades.
 */
export function fade(ctx: Ctx, alpha: number): void {
  ctx.globalAlpha = Math.max(0.02, clamp01(alpha));
}

export function disc(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Soft round pool of light. */
export function glow(ctx: Ctx, x: number, y: number, r: number, color: Rgb, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// Gradients cost the most of all drawing: every pixel is worked out again in every frame.
// What keeps its shape is therefore painted once and then only copied, pixel on pixel.

const MAX_SPRITES = 80;
const sprites = new Map<string, HTMLCanvasElement>();

/** A small picture in device pixels, painted the first time its key is asked for. */
export function sprite(key: string, w: number, h: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  const known = sprites.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  paint(canvas.getContext('2d')!);
  // Sizes change with the window; what has not been painted lately goes first.
  if (sprites.size >= MAX_SPRITES) sprites.delete(sprites.keys().next().value!);
  sprites.set(key, canvas);
  return canvas;
}

/** Copies a picture so that it starts at a whole device pixel near (x, y). Returns that pixel. */
function stamp(ctx: Ctx, picture: HTMLCanvasElement, x: number, y: number): readonly [left: number, top: number] {
  const { a, d, e, f } = ctx.getTransform();
  const at = [Math.round(x * a + e), Math.round(y * d + f)] as const;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(picture, at[0], at[1]);
  ctx.restore();
  return at;
}

/**
 * The same as `glow`, for the ones that are there in every frame. Keep `r`, `color` and
 * `flat` steady and let `alpha` do the changing. `flat` squashes it, 1 is round.
 */
export function halo(ctx: Ctx, x: number, y: number, r: number, color: Rgb, alpha: number, flat = 1): void {
  if (alpha <= 0) return;
  const { a: scale } = ctx.getTransform();
  const px = Math.max(1, Math.round(r * scale));
  const py = Math.max(1, Math.round(r * flat * scale));
  const picture = sprite(`halo ${rgba(color)} ${px} ${py}`, px * 2, py * 2, (c) => {
    c.scale(1, py / px);
    glow(c, px, px, px, color, 1);
  });
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  stamp(ctx, picture, x - r, y - r * flat);
  ctx.restore();
}

/** A pool of darkness: solid to well past half its reach, then soft. Painted once per size, like `halo`. */
export function darkness(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: Rgb, alpha: number): void {
  if (alpha <= 0) return;
  const { a: scale } = ctx.getTransform();
  const px = Math.max(1, Math.round(rx * scale));
  const py = Math.max(1, Math.round(ry * scale));
  const picture = sprite(`darkness ${rgba(color)} ${px} ${py}`, px * 2, py * 2, (c) => {
    c.scale(1, py / px);
    const g = c.createRadialGradient(px, px, 0, px, px, px);
    for (const [at, a] of [[0, 1], [0.66, 0.96], [0.82, 0.6], [1, 0]] as const) g.addColorStop(at, rgba(color, a));
    c.fillStyle = g;
    c.fillRect(0, 0, px * 2, px * 2);
  });
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  stamp(ctx, picture, x - rx, y - ry);
  ctx.restore();
}

/** Darkness over the whole scene, `units` across, with a clear hole of radius `r` around (x, y). `stops` go from there outwards. */
export function gloom(ctx: Ctx, units: number, x: number, y: number, r: number, color: Rgb, stops: readonly (readonly [at: number, alpha: number])[]): void {
  const { a: scale } = ctx.getTransform();
  const pr = Math.round(r * scale);
  const picture = sprite(`gloom ${rgba(color)} ${pr} ${stops.join()}`, pr * 2, pr * 2, (c) => {
    const g = c.createRadialGradient(pr, pr, 0, pr, pr, pr);
    for (const [at, alpha] of stops) g.addColorStop(at, rgba(color, alpha));
    c.fillStyle = g;
    c.fillRect(0, 0, pr * 2, pr * 2);
  });
  const [left, top] = stamp(ctx, picture, x - r, y - r);
  const size = Math.ceil(units * scale);
  const [right, bottom] = [left + pr * 2, top + pr * 2];
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = rgba(color, stops.at(-1)![1]);
  ctx.fillRect(0, 0, size, top);
  ctx.fillRect(0, bottom, size, size - bottom);
  ctx.fillRect(0, Math.max(0, top), left, Math.min(size, bottom) - Math.max(0, top));
  ctx.fillRect(right, Math.max(0, top), size - right, Math.min(size, bottom) - Math.max(0, top));
  ctx.restore();
}

/** How something is looked at, in pixels of the canvas: how large, and where its origin is. */
export interface Seen { readonly a: number; readonly e: number; readonly f: number }

/** One picture the size of the whole canvas, painted again only when its key or the canvas changes. */
export class Backcloth {
  private canvas: HTMLCanvasElement | null = null;
  private key = '';

  /**
   * `from`: paints it as it is seen like that, and lays it down as it is seen now: larger or a
   * little aside, without painting it again.
   */
  paint(ctx: Ctx, key: string, paint: (ctx: Ctx) => void, from?: Seen): void {
    const { width, height } = ctx.canvas;
    const canvas = (this.canvas ??= document.createElement('canvas'));
    if (this.key !== key || canvas.width !== width || canvas.height !== height) {
      this.key = key;
      canvas.width = width;
      canvas.height = height;
      const c = canvas.getContext('2d')!;
      if (from) c.setTransform(from.a, 0, 0, from.a, from.e, from.f);
      else c.setTransform(ctx.getTransform());
      paint(c);
    }
    const now = ctx.getTransform();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (from) {
      const k = now.a / from.a;
      ctx.drawImage(canvas, now.e - from.e * k, now.f - from.f * k, width * k, height * k);
    } else ctx.drawImage(canvas, 0, 0);
    ctx.restore();
  }
}

export function label(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  { weight = 700, outline = '' }: { weight?: number; outline?: string } = {},
): void {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = size * 0.28;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Stable pseudo-random 0..1 for decoration, so nothing flickers between frames. */
export function noise(a: number, b = 0): number {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** A line icon from icons.ts, `size` units wide, centred on (x, y). */
export function drawIcon(ctx: Ctx, paths: readonly string[], x: number, y: number, size: number, color: string, weight = 2): void {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of paths) ctx.stroke(new Path2D(d));
  ctx.restore();
}

/** Breaks a text into lines no wider than `maxWidth` in the current font. */
export function wrap(ctx: Ctx, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= maxWidth) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}
