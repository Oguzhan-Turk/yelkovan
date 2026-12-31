import type { PartOf } from '../../meta/wardrobe';
import type { Coat } from '../scene/cat';
import { drawNappingCat, drawSittingCat, drawWalkingCat } from './cat';
import { INK, fill, ground, lamps, light, line, lit, tone, within, type Pen } from './light';
import { box, ell, once, shape } from './path';
import { moment, stepped, type Extent } from './sprites';

/** What keeps somebody company, with its feet at the origin, in the kit's units. */

/** A silver one, not to be taken for the cats that live here. */
export const KITTEN: Coat = { fur: '#d3d9e6', stripe: '#8c96ad', cream: '#ffffff' };

export interface PalMotion {
  readonly stride: number;
  readonly gait: number;
  readonly time: number;
  readonly calm: boolean;
  /** Asleep, beside somebody who is. */
  readonly naps?: boolean;
}

/** What a pal does right now. Whoever has the same moment looks the same. */
export interface PalMoment {
  readonly does: 'naps' | 'walks' | 'sits';
  /** Where in its round its motion is; what that means is its own business. */
  readonly beat: number;
  readonly blink: boolean;
  readonly calm: boolean;
}

/** `few`: only a handful of moments are told apart, for pictures that are kept. */
export function momentOf(kind: PartOf<'pal'>, { stride, gait, time, calm, naps = false }: PalMotion, few = false): PalMoment {
  const walks = gait > 0.3 && !calm;
  const does = naps ? 'naps' : walks ? 'walks' : 'sits';
  const n = few ? 10 : 0;
  const is = (beat: number, blink = false): PalMoment => ({ does, beat, blink, calm });
  if (calm) return is(0);
  if (kind === 'kitten') return naps ? is(moment(time * 1.6, n)) : walks ? is(moment(stride * 2.4, n)) : is(moment((time + 1.3) * 2.4, n), (time + 1.3) % 5.3 <= 0.16);
  // Never quite still: a nod every few seconds
  if (kind === 'gull') return is(walks ? moment(stride * 2, n) : stepped(Math.max(0, Math.sin(time * 1.1) - 0.86) * 1.4, few ? 0.05 : 0));
  if (kind === 'robot') return is(walks ? 0 : moment(time * 0.9, few ? 24 : 0));
  return is(walks ? moment(stride * 1.6, n) : moment(time * 1.3, n));
}

/** How much room each of them takes. */
export function reachOf(kind: PartOf<'pal'>): Extent {
  if (kind === 'kitten') return { left: -29, top: -42, right: 29, bottom: 5 };
  if (kind === 'gull') return { left: -31, top: -38, right: 31, bottom: 7 };
  return kind === 'robot' ? { left: -21, top: -22, right: 21, bottom: 6 } : { left: -24, top: -52, right: 24, bottom: 6 };
}

/** `heading` 1 looks to the right. */
export function drawCompanion(pen: Pen, kind: PartOf<'pal'>, heading: 1 | -1, { does, beat, blink, calm }: PalMoment): void {
  if (kind === 'none') return;
  const { c } = pen;
  const walks = does === 'walks';
  const size = kind === 'kitten' ? 0.72 : 1;
  c.save();
  c.scale(heading * size, size);
  const own: Pen = { ...pen, px: pen.px * size, flip: heading < 0 !== (pen.flip ?? false) };
  if (kind === 'kitten') {
    if (does === 'naps') drawNappingCat(own, KITTEN, beat / 1.6, calm);
    else if (walks) drawWalkingCat(own, KITTEN, beat);
    else drawSittingCat(own, KITTEN, { wag: calm ? 0 : Math.sin(beat), awake: !blink });
  } else if (kind === 'gull') {
    ground(own, 0, 0, 12.6, 3.6, 0.4);
    c.rotate(walks ? Math.sin(beat) * 0.09 : beat);
    gull(own);
  } else if (kind === 'robot') robot(own, does === 'naps' ? 1 : 0, walks || calm ? 0 : Math.sin(beat) * 2.6);
  else plant(own, walks ? Math.sin(beat) : 0, calm || walks ? 0 : Math.sin(beat) * 1.4);
  c.restore();
}

function gull(pen: Pen): void {
  for (const x of [-2, 4]) {
    line(pen, once(`M ${x} -7 L ${x} -0.8`), '#e2944a', 1.7);
    line(pen, once(`M ${x - 0.4} -0.7 L ${x + 2.8} -0.7`), '#e2944a', 1.7);
  }
  const body = shape('M 12.4 -16.6 C 11.6 -7 3 -5.4 -4 -6.4 C -12 -7.4 -18 -11.4 -21.6 -14.4 C -13 -16.4 -9 -21.4 -2 -21.6 C 3.4 -21.8 4 -25 5 -27 C 7.6 -31.4 14.6 -31 16.4 -26 C 17.4 -22.4 14 -20 12.4 -16.6 Z');
  lit(pen, body, '#f5f7fa', lamps(30));
  lit(pen, shape('M 5.4 -18.4 C -4 -21 -14 -18.6 -23.4 -12.4 C -14 -8.4 0 -8.6 5.4 -18.4 Z'), '#93a0b4', lamps(20));
  fill(pen, shape('M -23.6 -12.4 L -16 -12.6 L -17.4 -9.8 Z'), '#4a556c');
  lit(pen, shape('M 15.4 -27.4 L 24.4 -24.4 Q 25.4 -23.4 24 -22.6 L 15.4 -22.8 Z'), '#f0a43c', lamps(8));
  fill(pen, ell(12.4, -25.8, 1.3, 1.5), '#1c2233');
}

function robot(pen: Pen, shut: number, x: number): void {
  ground(pen, x, 0, 17, 4.8, 0.45);
  lit(pen, once(`M ${x - 14.6} -7 L ${x + 14.6} -7 L ${x + 14} -2.6 Q ${x} 2 ${x - 14} -2.6 Z`), '#39435f', lamps(28));
  const lid = once(`M ${x - 14.8} -7 C ${x - 14.4} -12.8 ${x - 7} -14.4 ${x} -14.4 C ${x + 7} -14.4 ${x + 14.4} -12.8 ${x + 14.8} -7 Q ${x} -3 ${x - 14.8} -7 Z`);
  lit(pen, lid, '#dfe5f2', lamps(29));
  fill(pen, ell(x, -12.4, 6.4, 1.9), '#b4c0d6');
  for (const d of [-4, 4]) {
    if (shut) {
      line(pen, once(`M ${x + d - 2.6} -15.6 Q ${x + d} -13.6 ${x + d + 2.6} -15.6`), INK, 1.4);
      continue;
    }
    fill(pen, ell(x + d, -16.4, 3.5, 3.9), '#ffffff');
    fill(pen, ell(x + d + 1.2, -15.8, 1.7, 2), INK);
  }
}

/** A flowerpot that has grown feet. `step` lifts them in turn. */
function plant(pen: Pen, step: number, sway: number): void {
  const { c } = pen;
  ground(pen, 0, 0, 15, 4.2, 0.4);
  for (const d of [-1, 1]) lit(pen, box(d * 5.4 - 3.6, -4.6 - Math.max(0, step * d) * 4, 7.2, 5, 2.2), '#8f4a2b', lamps(7));
  c.save();
  c.translate(0, -3.4 - Math.abs(step) * 2.2);
  c.rotate(step * 0.08);
  line(pen, once(`M 0 -14 Q 0 -25 ${sway} -32`), '#3f8a52', 3);
  for (const [x, y, turn, long, color] of [[-9.2, -23, 0.5, 10.4, '#58b56c'], [9.2, -25, -0.5, 10.4, '#86d68d'], [-5 + sway, -34, 0.9, 8.6, '#4aa45e'], [5.8 + sway, -35, -0.9, 8.6, '#74cb80']] as const) {
    lit(pen, ell(x, y, long, 5.2, turn), color, lamps(16));
  }
  const pot = shape('M -11 -15 L 11 -15 L 8 0 Q 0 2 -8 0 Z');
  fill(pen, pot, '#d67a4a');
  within(pen, pot, () => fill(pen, shape('M -12 -13 L 12 -13 L 12 -10.4 L -12 -10.4 Z'), tone('#d67a4a', -0.26)));
  light(pen, [pot], lamps(20));
  lit(pen, box(-12.6, -18, 25.2, 6, 2.2), '#ee9a68', lamps(25));
  for (const d of [-3.4, 3.4]) fill(pen, ell(d, -6.8, 1.5, 2), INK);
  line(pen, shape('M -1.6 -3.6 Q 0 -2.2 1.6 -3.6'), INK, 0.9);
  c.restore();
}
