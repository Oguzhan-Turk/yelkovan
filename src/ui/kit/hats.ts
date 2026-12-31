import type { PartOf } from '../../meta/wardrobe';
import type { Accessory } from '../scene/wardrobe';
import { around, turnOf } from './hair';
import { BRASS, CREAM, INK, dusky, fill, lamps, light, limb, line, lit, tone, within, type Lamps, type Pen } from './light';
import { box, ell, lerp, once, shape, warped } from './path';

/** What is on a head. The origin is the middle of the head, whose skull is 52 wide and whose hair ends at -28. */

/** How a head is turned: -1..1 to the left or right of the picture, seen from the front or from behind. */
export interface Turned {
  readonly t: number;
  readonly back: boolean;
  /** Without hair on top: what lies on it lies lower. */
  readonly bald?: boolean;
}

const PHONES = '#3a446e';
/** The side that comes towards us when the head turns: behind the face, or in front of the neck. */
const nearOf = ({ t, back }: Turned): 1 | -1 => ((back ? t : -t) >= 0 ? 1 : -1);
/** So little turned that both sides are the same. */
const isStraight = (t: number): boolean => Math.abs(t) < 0.2;

/** Drawn in two goes: the far half before the head, the near one on it. */
export function drawHeadphones(pen: Pen, turned: Turned, hoodie: string, part: 'far' | 'near'): void {
  const near = nearOf(turned);
  const a = turnOf(turned.t);
  const straight = isStraight(turned.t);
  const across = Math.cos(a);
  const reach = 29.6;
  const over = (side: 0 | 1 | -1): void => {
    pen.c.save();
    pen.c.translate(0, turned.bald ? 2.6 : 0);
    band(pen, reach * across, side);
    pen.c.restore();
  };
  if (part === 'far') {
    if (straight) return;
    over(-near as 1 | -1);
    cup(pen, -near * 27.8 * across, 9.4, -near as 1 | -1, hoodie, 0);
    return;
  }
  over(straight ? 0 : near);
  // From the side it is a disc, from the front only its rim
  cup(pen, near * 27.8 * across, lerp(9.4, 15.6, Math.sin(Math.abs(a))), near, hoodie, Math.sin(Math.abs(a)));
  if (straight) cup(pen, -near * 27.8 * across, 9.4, -near as 1 | -1, hoodie, 0);
}

/** A narrow thing around a wide one: light for its own width would colour all of it. */
const BAND: Lamps = { warm: 3.4, cool: 1.6, shade: 0, blur: 0.5 };
function band(pen: Pen, rx: number, half: 0 | 1 | -1): void {
  const wide = 3.6;
  // A ribbon, not a line, so that it can be lit like everything else
  const path = new Path2D();
  const [from, to] = half === 0 ? [1.035, 1.965] : half < 0 ? [1.035, 1.5] : [1.5, 1.965];
  path.ellipse(0, -1, rx + wide / 2, 29.6 + wide / 2, 0, Math.PI * from, Math.PI * to);
  path.ellipse(0, -1, Math.max(1, rx - wide / 2), 29.6 - wide / 2, 0, Math.PI * to, Math.PI * from, true);
  path.closePath();
  lit(pen, path, PHONES, BAND);
}

function cup(pen: Pen, x: number, w: number, d: 1 | -1, hoodie: string, flat: number): void {
  const [top, h] = [-4.4, 16.4];
  if (!pen.plain && flat < 0.3) fill(pen, box(x - d * 4.4 - 1.6, top + 1.4, 3.2, h - 2.8, 1.5), '#1d2238');
  lit(pen, box(x - w / 2, top, w, h, w * 0.46), PHONES, lamps(w, flat > 0.3 ? 'both' : d > 0 ? 'warm' : 'cool'));
  const inner = w * lerp(0.48, 0.56, flat);
  lit(pen, box(x + d * 0.6 * (1 - flat) - inner / 2, top + h * 0.2, inner, h * 0.6, inner / 2), hoodie, lamps(inner, d > 0 ? 'warm' : 'cool'));
}

export function drawBeanie(pen: Pen, color: string): void {
  lit(pen, ell(0, -36, 6.8, 6.6), tone(color, 0.45), lamps(13.6));
  const dome = shape('M -27.8 -7 Q -28.8 -33.4 0 -34 Q 28.8 -33.4 27.8 -7 Z');
  fill(pen, dome, color);
  if (!pen.plain) within(pen, dome, () => {
    for (const x of [-9, 9]) line(pen, shape(`M ${x} -10 Q ${x * 0.9} -24 ${x * 0.4} -34`), tone(color, -0.16), 1.1);
  });
  light(pen, [dome], lamps(56));
  lit(pen, shape('M -24 -15.2 L 24 -15.2 Q 29.6 -15.2 29.6 -9.4 Q 29.6 -3.6 24 -3.6 L -24 -3.6 Q -29.6 -3.6 -29.6 -9.4 Q -29.6 -15.2 -24 -15.2 Z'), tone(color, 0.22), lamps(58));
}

export function drawPartyHat(pen: Pen, color: string): void {
  const cone = shape('M -14.5 -21 L 2.6 -55 Q 4 -57.4 5.4 -55 L 17.5 -19 Q 1.6 -14.4 -14.5 -21 Z');
  fill(pen, cone, color);
  within(pen, cone, () => {
    for (const [x, y] of [[-5, -25], [8.4, -24], [1.6, -36], [8, -42]] as const) fill(pen, ell(x, y, 2.5, 2.5), '#ffffff', 0.92);
  });
  light(pen, [cone], lamps(22));
  lit(pen, ell(4, -56, 5.2, 5.2), CREAM, lamps(10));
}

function drawCap(pen: Pen, { t, back }: Turned, hair: string): void {
  const [cloth, dark] = ['#e2574c', '#a93a36'];
  const dome = shape('M -28.2 -6.6 C -29.4 -24 -18 -32.6 0 -32.6 C 18 -32.6 29.4 -24 28.2 -6.6 Q 0 -1.6 -28.2 -6.6 Z');
  fill(pen, ell(0, -32.4, 4, 2.2), dark);
  fill(pen, dome, cloth);
  if (back) {
    // The gap above the strap
    within(pen, dome, () => {
      fill(pen, ell(t * 10, -4.4, 9.6, 10), hair);
      fill(pen, box(t * 10 - 12, -8.4, 24, 4.4, 2), dark);
    });
    light(pen, [dome], lamps(56));
    return;
  }
  // A light panel in front
  within(pen, dome, () => fill(pen, ell(t * 15, -14.6, 13.6 - Math.abs(t) * 3, 16), CREAM));
  light(pen, [dome], lamps(56));
  // The peak: it points where the face does
  const [x, w] = [t * 20, 25.6 - Math.abs(t) * 5];
  fill(pen, once(`M ${x - w} -8.4 Q ${x} -18 ${x + w} -8.4 Q ${x + w + 1} -3.4 ${x + w * 0.7} -3 Q ${x} 0.4 ${x - w * 0.7} -3 Q ${x - w - 1} -3.4 ${x - w} -8.4 Z`), dark);
  lit(pen, once(`M ${x - w} -9 Q ${x} -18.6 ${x + w} -9 Q ${x + w + 0.6} -5.8 ${x + w * 0.7} -5.6 Q ${x} -2.6 ${x - w * 0.7} -5.6 Q ${x - w - 0.6} -5.8 ${x - w} -9 Z`), cloth, lamps(48));
}

function drawBucket(pen: Pen): void {
  const [cloth, dark, ribbon] = ['#d9b36a', '#a67f3c', '#3f6f8a'];
  const crown = shape('M -25 -12 L -21.6 -34 Q -20.6 -38.6 -14 -39.4 Q 0 -41.4 14 -39.4 Q 20.6 -38.6 21.6 -34 L 25 -12 Q 0 -5 -25 -12 Z');
  // A soft brim that hangs down all around: that is what makes it this hat
  fill(pen, shape('M -24 -20 Q -28 -11 -34.6 -3.6 Q -34 -0.6 -31 -0.8 Q 0 3.6 31 -0.8 Q 34 -0.6 34.6 -3.6 Q 28 -11 24 -20 Z'), dark);
  lit(pen, shape('M -24 -20 Q -28 -11.6 -34.6 -4.6 Q -33 -3.4 -30 -3.6 Q 0 0.4 30 -3.6 Q 33 -3.4 34.6 -4.6 Q 28 -11.6 24 -20 Z'), cloth, lamps(66));
  fill(pen, crown, cloth);
  within(pen, crown, () => fill(pen, shape('M -30 -20.6 Q 0 -13.6 30 -20.6 L 30 -12 Q 0 -5 -30 -12 Z'), ribbon));
  light(pen, [crown], lamps(48));
  // A lure, still on it
  fill(pen, ell(14.4, -18.4, 4.2, 3), '#ff7a5c');
  if (!pen.plain) fill(pen, ell(12.6, -19, 0.9, 0.9), INK);
}

function drawCrown(pen: Pen): void {
  const gold = shape('M -23.6 -15.4 L -27 -41 L -13 -29 L 0 -46 L 13 -29 L 27 -41 L 23.6 -15.4 Q 0 -8.6 -23.6 -15.4 Z');
  fill(pen, gold, BRASS);
  within(pen, gold, () => fill(pen, shape('M -30 -21 Q 0 -14 30 -21 L 30 -6 L -30 -6 Z'), '#e09a24'));
  light(pen, [gold], lamps(48));
  for (const [x, y] of [[-27, -41], [0, -46], [27, -41]] as const) fill(pen, ell(x, y, 3.5, 3.5), '#fff1c4');
  fill(pen, ell(0, -25.4, 4.4, 5), '#e2475a');
  if (!pen.plain) fill(pen, ell(-1.4, -27, 1.3, 1.5), '#ffffff', 0.7);
}

function drawEars(pen: Pen, { t, back }: Turned): void {
  const white = '#f4f1ea';
  const ribbon = new Path2D();
  const rx = 29.4 * Math.cos(turnOf(t));
  ribbon.ellipse(0, -1, rx, 29.4, 0, Math.PI * 1.1, Math.PI * 1.9);
  ribbon.ellipse(0, -1, Math.max(1, rx - 3.4), 26, 0, Math.PI * 1.9, Math.PI * 1.1, true);
  ribbon.closePath();
  // Short, wide and pointed: anything longer is a rabbit
  for (const d of [-1, 1] as const) {
    const m = (x: number): number => d * x * Math.cos(turnOf(t) * 0.8) - t * 2;
    lit(pen, once(`M ${m(4.6)} -25 L ${m(22.4)} -45 Q ${m(24.6)} -46.2 ${m(25)} -43.4 L ${m(27.6)} -12.6 Z`), white, lamps(20));
    fill(pen, once(`M ${m(10)} -26.6 L ${m(21.4)} -38.6 L ${m(23.8)} -19 Z`), back ? '#ddd5c8' : '#ff9fb4');
  }
  lit(pen, ribbon, white, BAND);
}

/** Pushed up on the forehead: ready to sleep, not sleeping. */
export function drawSleepMask(pen: Pen, { t, back }: Turned, color: string): void {
  fill(pen, shape('M -28.4 -15.4 Q 0 -19 28.4 -15.4 L 28.6 -10.4 Q 0 -14 -28.6 -10.4 Z'), tone(color, -0.42));
  if (back) return;
  const over = around(t * 0.5);
  const pads = warped('M 0 -20.4 C 5 -24 18.6 -23 18.6 -14 C 18.6 -6.4 7 -5.4 2.6 -11.6 Q 0 -14 -2.6 -11.6 C -7 -5.4 -18.6 -6.4 -18.6 -14 C -18.6 -23 -5 -24 0 -20.4 Z', over);
  lit(pen, pads, color, lamps(37));
  for (const d of [-1, 1]) line(pen, warped(`M ${d * 9.6 - 4.4} -14.6 Q ${d * 9.6} -10.6 ${d * 9.6 + 4.4} -14.6`, over), INK, pen.plain ? 2.2 : 1.5);
}

/** Hides the hair that stands up, whatever is worn over it. */
export const covers = (kind: PartOf<'head'> | Accessory | null | undefined): boolean => kind === 'beanie' || kind === 'cap' || kind === 'bucket';
/** Stands where a cowlick would be. */
export const crowds = (kind: PartOf<'head'> | Accessory | null | undefined): boolean => covers(kind) || kind === 'party' || kind === 'crown' || kind === 'sprout';

export function drawHat(pen: Pen, kind: PartOf<'head'>, turned: Turned, hoodie: string, hair: string): void {
  switch (kind) {
    case 'headphones': return drawHeadphones(pen, turned, hoodie, 'near');
    case 'bare': return;
    case 'beanie': return drawBeanie(pen, '#3f9e8f');
    case 'cap': return drawCap(pen, turned, hair);
    case 'party': return drawPartyHat(pen, '#8a6fd6');
    case 'bucket': return drawBucket(pen);
    case 'crown': return drawCrown(pen);
    case 'ears': return drawEars(pen, turned);
    case 'headband': return drawExtra(pen, 'headband', '#e2655a', turned);
  }
}

/** The small thing that comes with a name, as far as it is on the head. */
export function drawExtra(pen: Pen, kind: Accessory, color: string, turned: Turned): void {
  const { t, back } = turned;
  switch (kind) {
    case 'beanie': return drawBeanie(pen, color);
    case 'party': return drawPartyHat(pen, color);
    case 'mask': return drawSleepMask(pen, turned, color);
    case 'headband': {
      const cloth = shape('M -26.8 -13.6 Q 0 -18.4 26.8 -13.6 Q 28.2 -13.2 28.2 -9.6 Q 28.4 -5.4 27 -5.2 Q 0 -9.8 -27 -5.2 Q -28.4 -5.4 -28.2 -9.6 Q -28.2 -13.2 -26.8 -13.6 Z');
      lit(pen, cloth, color, lamps(57));
      if (!back) within(pen, cloth, () => fill(pen, shape('M -30 -10.4 Q 0 -15 30 -10.4 L 30 -8 Q 0 -12.6 -30 -8 Z'), tone(color, 0.6)));
      return;
    }
    case 'sprout':
      line(pen, shape('M 0 -25 Q 1.8 -36 0 -43'), '#3f8a68', 2.9);
      lit(pen, ell(-8.4, -46.6, 9.4, 5, 0.5), '#5cb888', lamps(18));
      lit(pen, ell(8.4, -46.6, 9.4, 5, -0.5), '#7ed0a0', lamps(18));
      return;
    case 'bow': {
      const x = 14 - t * 4;
      lit(pen, once(`M ${x} -24 L ${x - 11} -33 Q ${x - 13.6} -34 ${x - 13.6} -31 L ${x - 13.2} -18 Q ${x - 13} -15.4 ${x - 10.6} -17 Z`), color, lamps(13));
      lit(pen, once(`M ${x} -24 L ${x + 11} -33 Q ${x + 13.6} -34 ${x + 13.6} -31 L ${x + 13.2} -18 Q ${x + 13} -15.4 ${x + 10.6} -17 Z`), tone(color, -0.08), lamps(13));
      fill(pen, ell(x, -24, 3.6, 4.2), tone(color, 0.4));
      return;
    }
    default:
  }
}

/** Yellow, of the island's raincoats. */
export const RAINCOAT = '#f2b632';
const PEAKED = 'M -28 27.4 C -35.6 14 -36.6 -14 -20 -28 C -13.6 -33.4 -7 -35.4 2 -36.8 C 8 -35.8 14.6 -33.4 20 -28 C 36.6 -14 35.6 14 28 27.4 Q 0 34.6 -28 27.4 Z';

const opening = (t: number, down: number): readonly [x: number, rx: number, ry: number] => [t * 9.6, 23.2 - Math.abs(t) * 2.6, 23.4 * (1 - down * 0.5)];

/** The dark in a hood, behind the head that is in it. */
export function drawHoodInside(pen: Pen, { t }: Turned, color: string, up: number): void {
  if (up < 0.85 || up > 1.05) return;
  const [x, rx, ry] = opening(t, 0);
  fill(pen, ell(x - t * 1.6, 2.6, rx, ry), tone(color, -0.5));
}

/**
 * A hood that is up, around a head that has been drawn. `up` 1 is all the way, towards 0 it falls
 * back on the shoulders; over 1 it is pulled off upwards. Open in front: the face stays free.
 */
export function drawHood(pen: Pen, { t, back }: Turned, color: string, up: number): void {
  if (up <= 0.02) return;
  const lamp = color === RAINCOAT ? dusky(lamps(66)) : limb(66);
  const { c } = pen;
  const down = Math.max(0, 1 - up);
  c.save();
  c.translate(-t * 1.6, down * 31 - Math.max(0, up - 1) * 17);
  c.scale(1 + down * 0.06, 1 - down * 0.62);
  const cloth = shape(PEAKED);
  if (back) {
    lit(pen, cloth, color, lamp);
    line(pen, once(`M 2 -34 Q ${4 + t * 14} -4 ${t * 6} 27`), tone(color, -0.24), 1.6, 0.8);
    c.restore();
    return;
  }
  const [x, rx, ry] = opening(t, down);
  const open = new Path2D();
  open.addPath(cloth);
  open.ellipse(x, 2.6, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = color;
  c.globalAlpha = 1;
  c.fill(open, 'evenodd');
  c.save();
  c.clip(open, 'evenodd');
  light(pen, [cloth], lamp);
  c.restore();
  // The inside of the rim, in its own shadow
  line(pen, ell(x, 2.6, rx - 0.6, ry - 0.6), tone(color, -0.42), 3);
  c.restore();
}
