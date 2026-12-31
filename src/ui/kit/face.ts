import type { Features } from '../scene/features';
import { around } from './hair';
import { INK, fill, flush, line, spot, tone, within, type Pen } from './light';
import { box, clamp01, ell, lerp, once, shape, warped } from './path';

/** What somebody's face says. How awake, how cold and how loud they are comes on top of it. */
export const MOODS = ['idle', 'pleased', 'caught', 'startled', 'cross', 'asleep'] as const;
export type Mood = (typeof MOODS)[number];

export interface Expression {
  readonly mood: Mood;
  /** 0..1: the lids come down, bags appear, the smile goes. */
  readonly tired: number;
  /** 0..1: the mouth trembles and the cheeks are red. */
  readonly cold: number;
  /** 0..1: how wide the mouth is open to say something. */
  readonly talk: number;
  /** 0..1: how wide it is open in a yawn. */
  readonly yawn: number;
  readonly blink: boolean;
}
export const CALM_FACE: Expression = { mood: 'idle', tired: 0, cold: 0, talk: 0, yawn: 0, blink: false };

/** Measured from the middle of the head, whose skull is 52 wide. */
export const EYES = { y: 7, gap: 10, rx: 4.2, ry: 5.5 } as const;
export const MOUTH_Y = 17.2;
/** How much of an eye the lid covers when nothing is the matter: somebody who has seen it before. */
const LEVEL = 0.14;
const DARK = '#2a1a24';
const THROAT = '#7a2f3a';

/** An eye on a head that has turned: where it is, and how narrow the turn makes it. */
export function eyeAt(d: 1 | -1, yaw: number): { readonly x: number; readonly k: number } {
  const a = Math.asin(EYES.gap / 26) * d + yaw;
  return { x: Math.sin(a) * 26, k: Math.max(0.68, Math.cos(a) / Math.cos(Math.asin(EYES.gap / 26))) };
}

/** The dark of an eye below a lid that lies straight across it. */
function dark(x: number, y: number, rx: number, ry: number, lid: number): Path2D {
  const path = new Path2D();
  const a = Math.asin(Math.min(1, Math.max(-1, (lid - y) / ry)));
  path.ellipse(x, y, rx, ry, 0, a, Math.PI - a);
  path.closePath();
  return path;
}

/** Two eyes, a hint of brow, and a mouth. Lids are of the skin's own colour, so that the light falls on them as on the face. */
export function drawFeatures(pen: Pen, { skin, hairColor, beard }: Features, { mood, tired, cold, talk, yawn, blink }: Expression, yaw: number): void {
  const { plain, tiny } = pen;
  const { y, rx, ry } = EYES;
  const shut = blink || yawn > 0.2 || mood === 'asleep';
  const stroke = plain ? (tiny ? 2.9 : 2.3) : 1.5;

  for (const d of [-1, 1] as const) {
    const { x, k } = eyeAt(d, yaw);
    const w = rx * k * (tiny ? 1.12 : 1);
    if (mood === 'pleased' && !shut) {
      line(pen, once(`M ${x - w} ${y + 1.6} Q ${x} ${y - ry - 0.6} ${x + w} ${y + 1.6}`), INK, plain ? stroke : 1.9);
      continue;
    }
    if (shut) {
      line(pen, once(`M ${x - w} ${y + 1.2} Q ${x} ${y + 4.6} ${x + w} ${y + 1.2}`), INK, plain ? stroke : 1.7);
      if (tired > 0 && !plain) bag(pen, skin, x, k, tired);
      continue;
    }
    const caught = mood === 'caught';
    const startled = mood === 'startled';
    const cross = mood === 'cross';
    if (plain || !(caught || startled)) {
      // No white: a dark eye and its gleam
      const lid = startled || caught ? 0 : lerp(plain ? LEVEL * 0.6 : LEVEL, 0.52, tired);
      const top = y - ry + ry * 2 * lid;
      const look = caught ? 1.2 * k : 0;
      const tall = ry * (startled ? 1.2 : 1.03) * (tiny ? 1.08 : 1);
      fill(pen, dark(x + look, y + 0.3, w, tall, lid > 0 ? top : -40), DARK);
      fill(pen, ell(x - w * 0.3 + look, Math.max(y - ry * 0.28, top + ry * 0.42), w * 0.38, ry * 0.32), '#ffffff');
      if (tired > 0 && !plain) {
        line(pen, once(`M ${x - w - 0.6} ${top - 0.2} L ${x + w + 0.6} ${top - 0.2}`), flush(skin, 0.5), 1.3, clamp01(tired * 2));
        bag(pen, skin, x, k, tired);
      }
      // Drawn together over the nose, the lid falls towards it
      if (cross) {
        fill(pen, once(`M ${x - d * w * 1.5} ${y - ry * 1.4} L ${x + d * w * 1.5} ${y - ry * 1.4} L ${x + d * w * 1.5} ${y - ry * 1.05} L ${x - d * w * 1.5} ${y - ry * 0.05} Z`), skin);
        line(pen, once(`M ${x - d * w * 1.15} ${y - ry * 0.14} L ${x + d * w * 1.2} ${y - ry * 0.98}`), INK, plain ? stroke * 0.8 : 1.5);
      }
      continue;
    }
    const white = ell(x, y, w * (startled ? 1.12 : 1), ry * (startled ? 1.16 : 1.05));
    fill(pen, white, '#fffaf3');
    within(pen, white, () => {
      const [px, py, size] = caught ? [x + w * 0.36, y + ry * 0.12, 0.8] : [x, y + ry * 0.05, 0.62];
      fill(pen, ell(px, py, w * 0.82 * size, ry * 0.85 * size), DARK);
      fill(pen, ell(px - w * 0.28 * size, py - ry * 0.38 * size, w * 0.34 * size, ry * 0.3 * size), '#ffffff');
      if (caught) fill(pen, once(`M ${x - d * w * 1.4} ${y - ry * 1.3} L ${x - d * w * 1.4} ${y - ry * 0.98} L ${x + d * w * 1.4} ${y - ry * 0.3} L ${x + d * w * 1.4} ${y - ry * 1.3} Z`), skin);
    });
    if (caught) line(pen, once(`M ${x - d * w * 1.08} ${y - ry * 0.9} L ${x + d * w * 1.12} ${y - ry * 0.32}`), INK, 1.45);
    else {
      line(pen, white, INK, 1.1);
      line(pen, once(`M ${x - w} ${y - ry - 4.6} Q ${x} ${y - ry - 7.6} ${x + w} ${y - ry - 4.6}`), tone(hairColor, -0.2), 1.3, 0.9);
    }
  }
  // A hint of brow, one a little higher: somebody who has an opinion about what they see
  if (mood === 'idle' && !plain) {
    for (const d of [-1, 1] as const) {
      const { x, k } = eyeAt(d, yaw);
      const up = 1 - tired;
      const at = y - ry - (d > 0 ? 2.7 + 1.2 * up : 2.7) + tired * 1.6;
      const half = 3.7 * k;
      line(pen, once(`M ${x - half} ${at + (d > 0 ? 0.9 * up : 0.2)} Q ${x} ${at - 1.1} ${x + half} ${at + (d > 0 ? 0 : 0.5)}`), tone(hairColor, -0.2), 1.25, 0.9);
    }
  }

  const over = around(yaw, 26);
  const mouth = (d: string): Path2D => warped(d, (mx, my) => [over(mx, 0)[0], my + MOUTH_Y]);
  const lip = beard === 'full' ? '#f7d9cf' : INK;
  if (yawn > 0.05 || talk > 0.05) {
    const [w, h] = yawn > 0.05 ? [2.6 + yawn * 2.6, 1.6 + yawn * 5.4] : [4.6 - talk * 0.8, 1 + talk * 3.4];
    const open = mouth(`M ${-w} 0 C ${-w} ${-h * 0.9} ${w} ${-h * 0.9} ${w} 0 C ${w} ${h * 1.3} ${-w} ${h * 1.3} ${-w} 0 Z`);
    fill(pen, open, THROAT);
    if (!plain && h > 3) within(pen, open, () => fill(pen, ell(over(0, 0)[0], MOUTH_Y + h, w * 0.7, h * 0.5), '#e8787c'));
    if (beard === 'full') line(pen, open, lip, plain ? 1.2 : 0.8);
    return;
  }
  if (mood === 'pleased') {
    const grin = mouth('M -6.4 -1.6 Q 0 0.2 6.4 -1.6 Q 5.6 6.4 0 6.4 Q -5.6 6.4 -6.4 -1.6 Z');
    fill(pen, grin, THROAT);
    if (!plain) within(pen, grin, () => fill(pen, ell(over(0, 0)[0], MOUTH_Y + 6.4, 3.8, 2.6), '#e8787c'));
    return;
  }
  if (mood === 'caught') {
    // Teeth, shown by somebody who hopes that it passes for a smile
    const teeth = mouth('M -3.6 -1.8 L 3.6 -1.8 Q 6.2 -1.8 6.2 0.9 Q 6.2 3.6 3.6 3.6 L -3.6 3.6 Q -6.2 3.6 -6.2 0.9 Q -6.2 -1.8 -3.6 -1.8 Z');
    fill(pen, teeth, '#ffffff');
    if (!plain) line(pen, mouth('M -6 0.9 L 6 0.9'), '#b9b2c4', 0.55);
    line(pen, teeth, lip, plain ? 1.5 : 1.05);
    return;
  }
  if (mood === 'startled') {
    fill(pen, mouth('M 0 -2.2 C 3.6 -2.2 3.8 4.4 0 4.4 C -3.8 4.4 -3.6 -2.2 0 -2.2 Z'), THROAT);
    return;
  }
  const said = cold > 0.5 ? 'M -5.6 0.8 Q -4 -1.6 -2 0.6 Q 0 2.6 2 0.4 Q 4 -1.6 5.6 0.8'
    : mood === 'cross' ? 'M -5 2.4 Q 0 -1.6 5.2 1.6'
      : mood === 'asleep' ? 'M -2.6 0.6 Q 0 2.2 2.6 0.4'
        : tired > 0.5 ? 'M -4.2 1 Q 0.4 0.2 4.8 0.8'
          : 'M -4.6 0.7 Q 0.8 2.7 5 -0.5 Q 5.9 -1.3 6.2 -2.5';
  line(pen, mouth(said), lip, plain ? stroke : 1.4);
}

function bag(pen: Pen, skin: string, x: number, k: number, tired: number): void {
  const { y, rx, ry } = EYES;
  line(pen, once(`M ${x - rx * k * 0.8} ${y + ry + 1.6} Q ${x} ${y + ry + 3} ${x + rx * k * 0.8} ${y + ry + 1.6}`), flush(skin, 0.42), 1.2, tired * 0.9);
}

/** Red cheeks: of somebody who was caught, or who is cold. A blush always means something. */
export function drawBlush(pen: Pen, much: number, yaw: number): void {
  for (const d of [-1, 1]) {
    const x = Math.sin(Math.asin(15.5 / 26) * d + yaw) * 26;
    spot(pen, x, EYES.y + 8, 6.4, 3.8, [255, 92, 92], much);
  }
}

/** Under the mouth, and over what the hair leaves free. */
export function drawBeard(pen: Pen, { beard, hairColor }: Features, yaw: number, edge: string | null = null): void {
  const over = around(yaw, 26);
  const paint = (path: Path2D, wide: number): void => {
    // Half of it lies under the beard
    if (edge) line(pen, path, edge, pen.plain ? wide * 2.2 : wide);
    fill(pen, path, hairColor);
  };
  if (beard === 'full') paint(warped('M -30 5 Q -17 17.5 -7 14.6 Q 0 12.4 7 14.6 Q 17 17.5 30 5 L 30 30 L -30 30 Z', (x, y) => (Math.abs(x) > 26 ? [x, y] : over(x, y))), 1.7);
  // On a small face it is bolder, or the mouth under it swallows it
  const big = pen.tiny ? 1.3 : 1;
  if (beard === 'moustache') paint(warped('M 0 11.6 Q -4.4 9.8 -9 14.4 Q -4.6 16 0 14.2 Q 4.6 16 9 14.4 Q 4.4 9.8 0 11.6 Z', (x, y) => over(x * big, 14.6 + (y - 14.6) * big)), 1.2);
}

/** Round ones, with the bow that goes to the ear of a head that has turned. */
export function drawGlasses(pen: Pen, color: string, yaw: number): void {
  const { y, rx } = EYES;
  const r = rx + 2.9;
  const wide = pen.plain ? 2.3 : 1.5;
  const [l, m] = [eyeAt(-1, yaw), eyeAt(1, yaw)];
  for (const { x, k } of [l, m]) {
    const lens = ell(x, y, r * k, r);
    fill(pen, lens, '#e0f0ff', 0.14);
    line(pen, lens, color, wide);
  }
  line(pen, once(`M ${l.x + r * l.k} ${y - 1} Q ${(l.x + m.x) / 2} ${y - 2.6} ${m.x - r * m.k} ${y - 1}`), color, wide * 0.9);
  bows(pen, color, yaw, l.x - r * l.k, m.x + r * m.k, wide * 0.9);
}

function bows(pen: Pen, color: string, yaw: number, left: number, right: number, width: number): void {
  const { y } = EYES;
  if (yaw > 0.1) line(pen, once(`M ${left} ${y - 1} L ${-26 * Math.cos(yaw * 1.4)} ${y - 2}`), color, width);
  if (yaw < -0.1) line(pen, once(`M ${right} ${y - 1} L ${26 * Math.cos(yaw * 1.4)} ${y - 2}`), color, width);
}

export function drawShades(pen: Pen, yaw: number): void {
  const { y } = EYES;
  const [l, m] = [eyeAt(-1, yaw), eyeAt(1, yaw)];
  const black = '#12131f';
  const r = 7.6;
  bows(pen, black, yaw, l.x, m.x, 2.2);
  fill(pen, box(l.x - r * l.k - 0.8, y - 6.4, m.x - l.x + r * (l.k + m.k) + 1.6, 4, 1.8), black);
  for (const { x, k } of [l, m]) {
    const w = r * k;
    fill(pen, once(`M ${x - w} ${y - 5.6} L ${x + w} ${y - 5.6} Q ${x + w} ${y + 7} ${x} ${y + 7} Q ${x - w} ${y + 7} ${x - w} ${y - 5.6} Z`), black);
    line(pen, once(`M ${x - w * 0.5} ${y + 2.4} L ${x + w * 0.1} ${y - 3}`), '#8fc4ff', pen.plain ? 2.2 : 1.6, 0.9);
  }
}

/** A drop beside the forehead of somebody who was caught. */
export function drawSweat(pen: Pen, side: 1 | -1, much: number): void {
  const { c } = pen;
  c.save();
  c.translate(side * 34, -22);
  c.rotate(side * 0.35);
  fill(pen, shape('M 0 -5.4 Q 3.6 0.2 3.2 2.4 C 3 6.6 -3 6.6 -3.2 2.4 Q -3.6 0.2 0 -5.4 Z'), '#a9dcff', much);
  c.restore();
}
