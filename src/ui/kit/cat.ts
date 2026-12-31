import type { Coat } from '../scene/cat';
import { INK, fill, ground, lamps, light, line, lit, tone, within, type Pen } from './light';
import { box, capsule, ell, lerp, once, shape, type At } from './path';

/** Cats in the same hand: the two lights, paws like mittens, a face that is two eyes and a nose. Feet at the origin, in the kit's units. */

export const OFFICE_CAT: Coat = { fur: '#e39a4f', stripe: '#b96f30', cream: '#fbe6c8' };

export interface CatHead {
  readonly awake: boolean;
  /** Which way it looks, -1..1 to the left or right, and up or down. */
  readonly look?: number;
  readonly up?: number;
  readonly back?: boolean;
  readonly k?: number;
  /** 0..1: how wide its mouth is open. */
  readonly mouth?: number;
  /** Ears flat, eyes narrow, a tooth: somebody woke it. */
  readonly cross?: boolean;
}

export function drawCatHead(pen: Pen, { fur, stripe, cream, eyes = '#d9f59a', collar }: Coat, x: number, y: number, { awake, look = 0, up = 0, back = false, k = 1, mouth = 0, cross = false }: CatHead): void {
  const { c, plain } = pen;
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  for (const d of [-1, 1]) {
    const ear = cross ? `M ${d * 11.4} 2 L ${d * 17.4} -8 Q ${d * 17.6} -10.4 ${d * 15} -10 L ${d * 4} -8.4 Z` : `M ${d * 11.4} -0.6 L ${d * 10.6} -13 Q ${d * 10} -15.4 ${d * 8} -13.6 L ${d * 2} -7.2 Z`;
    lit(pen, shape(ear), stripe, lamps(10));
    if (!plain && !back) fill(pen, shape(cross ? `M ${d * 11.2} -1.6 L ${d * 15.2} -7.8 L ${d * 7} -7.6 Z` : `M ${d * 9.6} -3.6 L ${d * 9.2} -10.6 L ${d * 4.6} -6.6 Z`), '#f2a6a0');
  }
  if (collar) lit(pen, box(-7.4, 7.6, 14.8, 4.6, 2.3), collar, lamps(8));
  const skull = ell(0, 0, 12.2, 10.2);
  fill(pen, skull, fur);
  // Further round than this and an eye would lie on the edge of the head
  const f = Math.max(-1, Math.min(1, look)) * 3.4;
  const e0 = Math.max(-1, Math.min(1, up)) * 3 - 0.8;
  within(pen, skull, () => {
    if (!plain) for (const s of [-3.4, 0, 3.4]) fill(pen, box(s + f * 0.6 - 0.8, -11.6, 1.6, (back ? 9 : 5.2) - Math.abs(s) * 0.3, 0.8), stripe);
    if (back) return;
    fill(pen, ell(0.6 + f, 5.8 + e0, 6.4, 4.6), cream);
    for (const e of [-5, 5]) {
      const at = e + f;
      if (!awake) {
        line(pen, once(`M ${at - 2.6} ${e0 + 0.2} Q ${at} ${e0 + 2.8} ${at + 2.6} ${e0 + 0.2}`), INK, plain ? 1.5 : 1);
        continue;
      }
      fill(pen, ell(at, e0, 2.6, 3), eyes);
      fill(pen, ell(at + look * 0.8, e0 + up * 0.7, plain ? 1.3 : 0.95, 2.5), INK);
      if (cross) {
        // The lid falls towards the nose
        const n = -Math.sign(e);
        fill(pen, once(`M ${at - n * 4} ${e0 - 5} L ${at + n * 3.4} ${e0 - 5} L ${at + n * 3.4} ${e0 + 0.6} L ${at - n * 4} ${e0 - 2.6} Z`), fur);
        line(pen, once(`M ${at - n * 3.4} ${e0 - 2.8} L ${at + n * 3.2} ${e0 + 0.4}`), INK, plain ? 1.6 : 1.2);
      } else if (!plain) line(pen, once(`M ${at - 2.8} ${e0 - 1.2} Q ${at} ${e0 - 4.1} ${at + 2.8} ${e0 - 1.2}`), INK, 0.75);
    }
    const nose = e0 + 3.2;
    if (mouth > 0) {
      const throat = ell(f + 0.6, nose + 2 + mouth * 1.6, 1.8 + mouth * 1.7, 0.8 + mouth * 2.6);
      fill(pen, throat, '#8a2f3c');
      if (!plain && mouth > 0.4) within(pen, throat, () => fill(pen, ell(f + 0.6, nose + 3 + mouth * 3.4, 2.4, 1.8), '#e8787c'));
    } else if (cross) {
      line(pen, once(`M ${f - 2.4} ${nose + 3.4} Q ${f + 0.6} ${nose + 1.4} ${f + 3.6} ${nose + 3.4}`), INK, plain ? 1.3 : 0.9);
      fill(pen, once(`M ${f + 1.8} ${nose + 2.4} L ${f + 3.2} ${nose + 3} L ${f + 2.2} ${nose + 5} Z`), '#ffffff');
    }
    fill(pen, once(`M ${f - 0.7} ${nose} L ${f + 1.9} ${nose} L ${f + 0.6} ${nose + 1.6} Z`), '#d8707c');
  });
  light(pen, [skull], { warm: 6, cool: 3, shade: 1.8, blur: 0.5 });
  if (!plain && !back) for (const d of [-1, 1]) for (const tip of [2.6, 5]) line(pen, once(`M ${f + 0.6 + d * 5.6} ${5.2 + e0} L ${f + 0.6 + d * 15} ${tip + 0.8 + e0}`), '#fff8ea', 0.45, 0.8);
  c.restore();
}

/** Everything that can be different about a cat that sits; what is left out, it does by itself as time passes. */
export interface Seat {
  readonly time?: number;
  readonly calm?: boolean;
  /** How far the tip of the tail is up, -1..1. */
  readonly wag?: number;
  readonly awake?: boolean;
  /** Where the face is turned to, -1..1 each way. */
  readonly look?: number;
  readonly up?: number;
  /** How far the head leans to the right, in radians. */
  readonly lean?: number;
  readonly mouth?: number;
  readonly cross?: boolean;
  /** Where its right front paw is, if not on the ground. */
  readonly paw?: At | null;
}

const SITTING = 'M -12.5 -1.2 Q -15.5 -18 -7.5 -27 L 7.5 -27 Q 15.5 -18 12.5 -1.2 Q 0 1.4 -12.5 -1.2 Z';

/** Upright, its tail around it and moving at the tip. */
export function drawSittingCat(pen: Pen, coat: Coat, { time = 0, calm = false, wag = calm ? 0 : Math.sin(time * 2.4), awake = calm || time % 5.3 > 0.16, look = 0, up = 0, lean = 0, mouth = 0, cross = false, paw = null }: Seat = {}): void {
  const { fur, stripe, cream } = coat;
  const { c } = pen;
  ground(pen, -3, 0, 19, 4.6, 0.45);
  const w = wag * 3.4;
  line(pen, once(`M -8 -4 Q -25 -2.5 -24.5 -13 Q ${-24 - w * 0.4} ${-19 - Math.max(0, w) * 0.5} ${-19.5 + w} ${-19.4 - Math.max(0, w) * 0.5}`), stripe, 5.2);
  const body = shape(SITTING);
  fill(pen, body, fur);
  within(pen, body, () => {
    for (const y of [-19.4, -14.6, -9.7]) fill(pen, box(-16, y, 6.6, 2.2, 1.1), stripe);
    fill(pen, ell(1.5, -12.2, 6.6, 10.8), cream);
  });
  light(pen, [body], lamps(25));
  for (const x of paw ? [-4.6] : [-4.6, 3.6]) fill(pen, box(x - 3.1, -5.4, 6.2, 5.6, 2.6), cream);
  c.save();
  c.translate(1, -26);
  c.rotate(lean);
  drawCatHead(pen, coat, 0, -7.4, { awake, look, up, mouth, cross });
  c.restore();
  if (!paw) return;
  const arm = capsule([7, -16], paw, 4.4, 3.6);
  lit(pen, arm, fur, lamps(8));
  lit(pen, ell(paw[0], paw[1], 4.6, 4.1), cream, lamps(8));
}

/** Seen from behind: nobody is there for you. `sway` -1..1 swings the tail from side to side, `lift` 0..1 raises the head. */
export function drawCatFromBehind(pen: Pen, coat: Coat, { sway = 0, lift = 0 }: { readonly sway?: number; readonly lift?: number } = {}): void {
  const { fur, stripe } = coat;
  ground(pen, 0, 0, 19, 4.6, 0.45);
  const rise = lift * 6;
  if (lift > 0) fill(pen, box(-7.2, -33 - rise, 14.4, 14 + rise, 5), fur);
  const body = shape(SITTING);
  fill(pen, body, fur);
  within(pen, body, () => {
    for (const [y, half] of [[-22, 5.4], [-16.4, 7.4], [-10.8, 6.4]] as const) fill(pen, box(-half, y, half * 2, 2.4, 1.2), stripe);
  });
  light(pen, [body], lamps(25));
  drawCatHead(pen, coat, 0, -33.4 - rise, { awake: true, back: true });
  // The tail stands up before the back, and only its tip has a mind of its own
  line(pen, once(`M 0 -3 C ${sway * 19} 2 ${sway * 29} -9 ${sway * 23} -27 Q ${sway * 21} -32 ${sway * 21 + (sway < 0 ? -5 : 5) * Math.min(1, Math.abs(sway) * 3)} -34`), tone(stripe, -0.08), 5.4);
}

/** Front down, back up, eyes shut. `far` 0..1. */
export function drawStretchingCat(pen: Pen, coat: Coat, far: number): void {
  const { fur, stripe, cream } = coat;
  const { c } = pen;
  ground(pen, 4 + far * 4, 0, 23 + far * 7, 4.6, 0.45);
  const chest = lerp(-19, -9.4, far);
  const toes = lerp(13, 31, far);
  line(pen, once(`M -16 -21 Q ${lerp(-28, -27, far)} -25 ${lerp(-26, -23, far)} ${lerp(-36, -42, far)} Q ${lerp(-25, -21, far)} ${lerp(-40, -48, far)} ${lerp(-20, -15, far)} ${lerp(-40, -47.4, far)}`), stripe, 5);
  // On the far side first
  for (const near of [false, true]) {
    const [hind, front] = near ? [-12.6, toes] : [-8.6, toes + 3];
    const color = near ? fur : stripe;
    lit(pen, capsule([hind, -18], [hind + 0.4, -2.6], 4.6, 2.8), color, lamps(7));
    lit(pen, capsule([lerp(9, 7, far), chest - 0.6], [front - 2, -2.6], 3.6, 2.6), color, lamps(7));
    if (near) for (const x of [hind + 1.2, front]) fill(pen, ell(x, -2, 3.6, 2.2), cream);
  }
  const back = lerp(-27, -30, far);
  const body = once(`M -19.4 -17 C -20.6 ${back} -10 ${back - 1} -3 ${lerp(-27, -25, far)} C 5 ${lerp(-26.6, -20, far)} 15 ${chest - 8} 17 ${chest - 2} C 17 ${chest + 6} 8 ${chest + 7.4} 0 ${lerp(-10.4, -9.4, far)} C -9 -9.4 -18.4 -8.6 -19.4 -17 Z`);
  fill(pen, body, fur);
  within(pen, body, () => {
    for (const [i, x] of [-13, -6.6, -0.2].entries()) fill(pen, box(x, lerp(-30, -32 + i * 3.4, far), 2.6, 9.6, 1.3), stripe);
  });
  light(pen, [body], lamps(26));
  c.save();
  c.translate(lerp(18.4, 19, far), lerp(-29.4, -16.6, far));
  c.rotate(far * 0.14);
  drawCatHead(pen, coat, 0, 0, { awake: false, look: 0.7, up: far * 0.3, k: 0.94, mouth: Math.max(0, far - 0.5) * 1.2 });
  c.restore();
}

/** Woken up: back arched, tail like a bottle brush. `shake` -1..1. */
export function drawCrossCat(pen: Pen, coat: Coat, shake: number): void {
  const { fur, stripe, cream } = coat;
  const { c, plain } = pen;
  ground(pen, 0, 0, 21, 4.6, 0.45);
  c.save();
  c.translate(shake * 1.4, 0);
  // Every hair on end
  const brush = shape('M -13.6 -23 L -20.4 -25.6 L -18.6 -28.8 L -24.8 -31.6 L -21.4 -35 L -27.4 -39.4 L -22.8 -42 L -26.4 -48 L -20.6 -48.6 L -19.4 -55 L -14.8 -49.6 L -10.4 -52.4 L -11.6 -45.8 L -6.8 -45.4 L -10.8 -39.6 L -7 -36.6 L -11.6 -32.6 L -8.8 -28.4 Z');
  lit(pen, brush, stripe, lamps(15));
  for (const [x, foot, far] of [[-6.6, -4.4, true], [9, 6.8, true], [-11, -8.6, false], [12.4, 11, false]] as const) {
    lit(pen, capsule([x, -18], [foot, -2.8], 4, 2.6), far ? stripe : fur, lamps(7));
    if (!far) fill(pen, ell(foot + 0.9, -2, 3.4, 2.2), cream);
  }
  const spine = shape('M -16 -19 L -19 -25 L -13.8 -26.4 L -15.4 -32.6 L -9.6 -31.8 L -9.4 -38 L -4 -35 L -1.4 -41 L 2.4 -35.6 L 7 -39.6 L 8.4 -33 L 14.4 -34.4 L 13.4 -28 L 18 -26 L 15 -18 Z');
  fill(pen, spine, stripe);
  const body = shape('M -16 -16 C -17.6 -28 -9 -36.4 0 -36 C 9 -36 17 -28 16.4 -17.6 C 15 -12.4 10 -14.6 6 -18.6 C 3 -21.6 -3 -21.6 -6 -17.6 C -9 -12.6 -14.6 -10.6 -16 -16 Z');
  fill(pen, body, fur);
  within(pen, body, () => {
    if (!plain) for (const x of [-9, -2, 5]) fill(pen, box(x, -38, 2.6, 11, 1.3), stripe);
  });
  light(pen, [body], lamps(27));
  drawCatHead(pen, coat, 19, -26, { awake: true, look: 0.5, k: 0.96, cross: true });
  c.restore();
}

/** What a cat brings home: about seventeen units long, its head to the right; it hangs from its middle. */
export function drawFish(pen: Pen, x: number, y: number, turn = 0): void {
  const { c, plain } = pen;
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  lit(pen, shape('M -5.4 0 Q -10 -2 -14.4 -6.4 Q -15.6 -6.6 -15.2 -5 Q -13 0 -15.2 5 Q -15.6 6.6 -14.4 6.4 Q -10 2 -5.4 0 Z'), '#6f9fc4', lamps(9));
  const body = shape('M -9 0 C -5 -6.8 5 -7 10 -0.6 Q 10.6 0.2 10 1 C 5 7 -5 6.6 -9 0 Z');
  fill(pen, body, '#a9d3ee');
  within(pen, body, () => {
    fill(pen, ell(0, 4.4, 9.4, 3.8), '#e8f5ff');
    if (!plain) for (const at of [-3.6, 0]) line(pen, once(`M ${at} -3.4 Q ${at + 2.2} -1 ${at} 1.6`), '#6f9fc4', 0.8);
  });
  light(pen, [body], lamps(19));
  fill(pen, ell(6, -1.2, 1.3, 1.5), INK);
  c.restore();
}

/** On its way to the right of the picture; `stride` moves its legs. */
export function drawWalkingCat(pen: Pen, coat: Coat, stride: number): void {
  const { fur, stripe, cream } = coat;
  ground(pen, 0, 0, 23, 4.6, 0.45);
  const bob = Math.abs(Math.cos(stride)) * 0.9;
  const legs = [[-11.5, 0, true], [9, Math.PI, true], [-14, Math.PI, false], [12.4, 0, false]] as const;
  for (const [x, late, far] of legs) {
    const swing = Math.sin(stride + late);
    const up = Math.max(0, Math.cos(stride + late)) * 2.2;
    const leg = capsule([x, -14 - bob], [x + swing * 5, -2.4 - up], 3.4, 2.4);
    if (far) {
      fill(pen, leg, stripe);
      continue;
    }
    lit(pen, leg, fur, lamps(6));
    fill(pen, ell(x + swing * 5 + 0.7, -1.9 - up, 3.2, 2.1), cream);
  }
  line(pen, once(`M -17 ${-20 - bob} Q -27 -21 ${-27 + Math.sin(stride * 0.5) * 2} -33 Q -26.6 -38 -23 ${-39 + Math.sin(stride * 0.5) * 2}`), stripe, 5);
  const body = once(`M -19 ${-17 - bob} C -20 ${-27 - bob} -8 ${-28 - bob} 2 ${-26.6 - bob} C 14 ${-26.6 - bob} 18.6 ${-25 - bob} 18 ${-17 - bob} C 17 ${-9.6 - bob} 6 ${-10.4 - bob} -2 ${-10.2 - bob} C -12 ${-9.6 - bob} -18 ${-9.4 - bob} -19 ${-17 - bob} Z`);
  fill(pen, body, fur);
  within(pen, body, () => {
    for (const x of [-12, -5.4, 1.2]) fill(pen, box(x, -29 - bob, 2.6, 8.6, 1.3), stripe);
  });
  light(pen, [body], lamps(26));
  drawCatHead(pen, coat, 18.4, -29.4 - bob, { awake: true, look: 0.8, k: 0.94 });
}

/** Rolled up, breathing; `awake`: only resting, its head up. */
export function drawNappingCat(pen: Pen, coat: Coat, time: number, calm: boolean, awake = false): void {
  const { fur, stripe } = coat;
  ground(pen, 0, 0, 24, 4.8, 0.45);
  const breath = calm ? 0 : Math.sin(time * 1.6) * 0.8;
  const body = once(`M -20.6 -7 C -21 ${-19 - breath} -9 ${-20.6 - breath} 0 ${-20.4 - breath} C 10 ${-20.2 - breath} 20 -16 19.6 -6 C 19 1.4 -19.6 1.8 -20.6 -7 Z`);
  fill(pen, body, fur);
  within(pen, body, () => {
    for (const x of [-11, -4.4, 2.2]) fill(pen, box(x, -23 - breath, 2.6, 9.4, 1.3), stripe);
  });
  light(pen, [body], lamps(30));
  drawCatHead(pen, coat, awake ? 10 : 11.4, awake ? -19.4 : -9.4, { awake: awake && (calm || time % 4.7 > 0.16), look: 0.3, k: 0.92 });
  // The tail comes around in front, up to the nose
  lit(pen, once('M -17.6 -8.4 Q -20.6 -1.4 -12 0.2 Q -2 1.8 5.4 -0.6 Q 7.4 -2 5.6 -3.8 Q 4.6 -5 2.6 -4.4 Q -5 -2.6 -11 -4.6 Q -14 -5.6 -14 -8.4 Q -15.8 -11 -17.6 -8.4 Z'), stripe, lamps(16));
}
