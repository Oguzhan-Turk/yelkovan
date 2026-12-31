import { hexToRgb, mixRgb, rgba, type Ctx, type Rgb } from '../scene/paint';
import { ell } from './path';

/**
 * How everything in the kit is lit: between the lamp of a room to the right, which makes colours warmer
 * and brighter, and the glow of a screen to the left. Both are broad shapes on a form, never a line around
 * it. It is done with clipping alone, without a second canvas and without a blur: a dozen people are drawn
 * anew in every frame, they lean and turn, and not every browser can blur a canvas.
 */

/** What is drawn with: how many pixels a unit is, and whether the figure is small enough for the plain drawing. */
export interface Pen {
  readonly c: Ctx;
  readonly px: number;
  readonly plain: boolean;
  /** Smaller still, like a face on a dart: whatever says something is drawn bolder. */
  readonly tiny: boolean;
  /** Everything is drawn mirrored, but the lamp stays where it is. */
  readonly flip?: boolean;
}

export const INK = '#2a1a24';
export const LINE = '#221a24';
export const CREAM = '#fff1d6';
export const BRASS = '#ffc94d';

const NIGHT: Rgb = [30, 22, 78];
const WARM: Rgb = [255, 246, 224];
const BLOOD: Rgb = [150, 62, 92];

const tones = new Map<string, string>();
function remember(key: string, make: () => string): string {
  let color = tones.get(key);
  if (color === undefined) {
    if (tones.size > 600) tones.clear();
    tones.set(key, (color = make()));
  }
  return color;
}
const rgbOf = (color: string): Rgb => {
  if (color.startsWith('#')) return hexToRgb(color);
  const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b];
};
/** Towards the night below 0, towards warm light above. */
export const tone = (color: string, by: number): string => remember(`t${color}${by}`, () => rgba(mixRgb(rgbOf(color), by < 0 ? NIGHT : WARM, Math.abs(by))));
/** Skin in shadow keeps its blood. */
export const flush = (skin: string, by: number): string => remember(`f${skin}${by}`, () => rgba(mixRgb(rgbOf(skin), BLOOD, by)));

export function fill({ c }: Pen, path: Path2D, color: string, alpha = 1): void {
  c.globalAlpha = alpha;
  c.fillStyle = color;
  c.fill(path);
  c.globalAlpha = 1;
}

export function line({ c }: Pen, path: Path2D, color: string, width: number, alpha = 1): void {
  c.globalAlpha = alpha;
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke(path);
  c.globalAlpha = 1;
}

/** Draws inside a shape only. */
export function within({ c }: Pen, path: Path2D, paint: () => void): void {
  c.save();
  c.clip(path);
  paint();
  c.restore();
}

/** A soft spot of colour, for a cheek or a gleam. */
export function spot({ c }: Pen, x: number, y: number, rx: number, ry: number, color: Rgb, alpha: number): void {
  c.save();
  c.translate(x, y);
  c.scale(1, ry / rx);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.55, rgba(color, alpha * 0.6));
  g.addColorStop(1, rgba(color, 0));
  c.fillStyle = g;
  c.fillRect(-rx, -rx, rx * 2, rx * 2);
  c.restore();
}

/** The soft dark under somebody's feet. */
export function ground(pen: Pen, x: number, y: number, rx: number, ry: number, alpha = 0.5): void {
  // A gradient for every pair of feet is the dearest thing in a full room: small ones get two flat discs
  if (pen.plain) {
    fill(pen, ell(x, y, rx * 0.9, ry * 0.9), '#040614', alpha * 0.4);
    fill(pen, ell(x, y, rx * 0.68, ry * 0.68), '#040614', alpha * 0.55);
    return;
  }
  const { c } = pen;
  c.save();
  c.translate(x, y);
  c.scale(1, ry / rx);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(4, 6, 20, ${alpha})`);
  g.addColorStop(0.6, `rgba(4, 6, 20, ${alpha * 0.75})`);
  g.addColorStop(1, 'rgba(4, 6, 20, 0)');
  c.fillStyle = g;
  c.fillRect(-rx, -rx, rx * 2, rx * 2);
  c.restore();
}

export interface Lamps {
  /** How broad the lamp's light lies on the right of a form; 0: something stands in its way. */
  readonly warm: number;
  /** How broad the glow of the screen lies on its left. */
  readonly cool: number;
  /** How broad the shadow beside the glow is: only what stands free, like a head, turns a side away from both. */
  readonly shade: number;
  /** How soft the borders are. */
  readonly blur: number;
  /** No screen glows where this is worn: its left side only turns darker. Blue light on yellow cloth would look like skin. */
  readonly dusk?: boolean;
}

/** Which of the two lights reaches a form: what is on the right of the figure keeps the glow from itself, and the other way round. */
export type Side = 'both' | 'warm' | 'cool';

/** Light for a form that wide. */
export const lamps = (wide: number, side: Side = 'both'): Lamps => ({
  warm: side === 'cool' ? 0 : wide * (side === 'warm' ? 0.4 : 0.26),
  cool: side === 'warm' ? 0 : wide * (side === 'cool' ? 0.34 : 0.14),
  shade: side === 'both' ? wide * 0.17 : 0,
  blur: Math.min(0.5, wide * 0.03),
});

/** For an arm or a leg that both lights reach: too narrow for a shadow between them. */
export const limb = (wide: number, side: Side = 'both'): Lamps => ({ ...lamps(wide, side), shade: 0 });
/** The same light where no screen glows. */
export const dusky = (lamp: Lamps): Lamps => ({ ...lamp, cool: lamp.cool * 1.2, shade: 0, dusk: true });

/** What the lights do to a colour, spread over that many layers, so that a soft border can be made of them. */
const layered = (rgb: readonly number[], n: number): string => rgba(rgb.map((v) => 255 * (1 - (1 - v) ** (1 / n))) as unknown as Rgb);
const DODGE = [0x2d / 255, 0x1e / 255, 0x0e / 255];
const GLOW = [0x5a / 255, 0x7c / 255, 1].map((v) => v * 0.55);
/** Multiplied: how much is left of each colour. */
const SHADE = [0xa1 / 255, 0x95 / 255, 0xdc / 255];
const DUSK = [0.87, 0.74, 0.7];
const shades = (left: readonly number[], n: number): string => rgba(left.map((v) => 255 * v ** (1 / n)) as unknown as Rgb);
const LAYERS = Array.from({ length: 7 }, (_, n) => (n ? { warm: layered(DODGE, n), cool: layered(GLOW, n), shade: shades(SHADE, n), dusk: shades(DUSK, n) } : { warm: '', cool: '', shade: '', dusk: '' }));

const FAR = 600;
const outsides = new WeakMap<Path2D, Path2D>();
/** Everything but the shape, for filling by the even-odd rule. */
function outside(path: Path2D): Path2D {
  let all = outsides.get(path);
  if (!all) {
    all = new Path2D();
    all.rect(-FAR, -FAR, FAR * 2, FAR * 2);
    all.addPath(path);
    outsides.set(path, all);
  }
  return all;
}

/** Fills what a copy of the form leaves uncovered when it is moved by (dx, dy): that is the side the light falls on. */
function uncovered(c: Ctx, parts: readonly Path2D[], dx: number, dy: number): void {
  if (parts.length === 1) {
    c.translate(dx, dy);
    c.fill(outside(parts[0]!), 'evenodd');
    c.translate(-dx, -dy);
    return;
  }
  c.save();
  c.translate(dx, dy);
  parts.forEach((part, i) => (i < parts.length - 1 ? c.clip(outside(part), 'evenodd') : c.fill(outside(part), 'evenodd')));
  c.restore();
}

/** Too narrow to be seen: not worth its clipping. */
const LEAST_PX = 0.45;

/**
 * Lays the two lights on what has just been painted. `parts` are the outlines of the form, each of them
 * a simple shape; together they are lit as one, so that a sleeve has no seam at the elbow.
 */
export function light(pen: Pen, parts: readonly Path2D[], { warm, cool, shade, blur, dusk }: Lamps): void {
  const { c, px } = pen;
  const m = pen.flip ? -1 : 1;
  const [w, k] = [warm * px >= LEAST_PX, cool * px >= LEAST_PX];
  if (!w && !k) return;
  const n = Math.min(pen.plain ? 1 : 4, Math.max(1, Math.ceil(blur * px * 1.4)));
  const paint = LAYERS[n]!;
  /** Where the border lies in each of the layers. */
  const soft = (i: number): number => (n === 1 ? 0 : (i / (n - 1) - 0.5) * 2.6 * blur);
  let whole = parts[0]!;
  if (parts.length > 1) {
    whole = new Path2D();
    for (const part of parts) whole.addPath(part);
  }
  c.save();
  c.clip(whole);
  if (k && shade * px >= LEAST_PX * 2) {
    // Between the glow and what the lamp reaches
    c.save();
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = paint.shade;
    const far = cool + shade;
    for (let i = 0; i < n; i++) {
      c.save();
      c.translate(m * (cool + soft(i)), 0);
      c.clip(whole);
      c.translate(-m * (cool + soft(i)), 0);
      uncovered(c, parts, m * (far + soft(i)), -far * 0.06);
      c.restore();
    }
    c.restore();
  }
  if (k) {
    c.globalCompositeOperation = dusk ? 'multiply' : 'screen';
    c.fillStyle = dusk ? paint.dusk : paint.cool;
    for (let i = 0; i < n; i++) uncovered(c, parts, m * (cool + soft(i)), -cool * 0.06);
  }
  if (w) {
    // The lamp makes every colour more of what it is, never greyer: dark stays dark, a blue hoodie stays blue
    c.globalCompositeOperation = 'color-dodge';
    c.fillStyle = paint.warm;
    for (let i = 0; i < n; i++) uncovered(c, parts, -m * (warm + soft(i)), warm * 0.04);
  }
  c.restore();
}

/** One shape in one colour, between the lamps. */
export function lit(pen: Pen, path: Path2D, color: string, lamp: Lamps): void {
  fill(pen, path, color);
  light(pen, [path], lamp);
}
