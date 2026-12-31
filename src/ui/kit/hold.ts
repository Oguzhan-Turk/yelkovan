import type { PartOf } from '../../meta/wardrobe';
import { BRASS, fill, lamps, light, line, lit, tone, within, type Lamps, type Pen } from './light';
import { box, ell, once, placed, shape, warped, type At } from './path';

/** What a hand does, and what is in it. The origin of a thing is the middle of the fist around it. */

/** Everything that can be in one hand: the wardrobe's things, and what the lobby and the island put there. */
export type Held = PartOf<'hand'> | 'can' | 'slice' | 'lantern';

/** How large hands and what they hold are against the head. */
export const HAND = 0.9;

/** A mitten: four fingers as one, and a thumb on the side of the body. `turn`: where the arm points, 0 is down. */
export function drawMitten(pen: Pen, [x, y]: At, turn: number, thumb: 1 | -1 | 0, skin: string, lamp: Lamps, size = HAND): void {
  const put = placed(x, y, turn - thumb * 0.14, size);
  const palm = warped('M -3.5 -5 Q -5 0 -4.2 3.6 Q -3 6.5 0.2 6.3 Q 3.5 6.2 4.3 2.6 Q 4.8 -1 3.5 -5 Z', put);
  if (!pen.plain && thumb !== 0) {
    const [tx, ty] = put(thumb * 4.1, -0.4);
    const tip = ell(tx, ty, 1.95 * size, 3.5 * size, turn + thumb * 0.4);
    fill(pen, tip, skin);
    fill(pen, palm, skin);
    light(pen, [palm, tip], lamp);
  } else lit(pen, palm, skin, lamp);
}

const GRIP: Lamps = { warm: 2.4, cool: 0, shade: 0, blur: 0.4 };

/** The fingers around a thing: as one in front of it, the thumb over its upper side. `side`: the way outwards. */
function drawFingers(pen: Pen, side: 1 | -1, skin: string, x: number, y = 0.4, high = 9.6): void {
  const lamp = side > 0 ? GRIP : { ...GRIP, warm: 0, cool: 2 };
  const fist = box(side * x - 3.8, y - high / 2, 7.6, high, 3.6);
  fill(pen, fist, skin);
  if (pen.plain) return light(pen, [fist], lamp);
  const thumb = ell(side * x, y - high / 2 - 0.8, 2.9, 1.9, -side * 0.3);
  fill(pen, thumb, skin);
  light(pen, [fist, thumb], lamp);
}

/** A steaming one has just been filled. `time` moves the steam. */
export function drawSteam(pen: Pen, x: number, y: number, time: number): void {
  if (pen.plain) return;
  for (const [dx, tall, late] of [[-2.2, 9, 0], [2, 12, 1.7]] as const) {
    const sway = 2.2 + Math.sin(time * 2 + late) * 0.7;
    line(pen, once(`M ${x + dx} ${y} Q ${x + dx - sway} ${y - tall * 0.25} ${x + dx} ${y - tall * 0.5} Q ${x + dx + sway} ${y - tall * 0.75} ${x + dx} ${y - tall}`), '#ffffff', 1.1, 0.3);
  }
}

export interface Grip {
  /** The way outwards: 1 is the right hand of the picture. */
  readonly side: 1 | -1;
  readonly skin: string;
  readonly accent: string;
  /** Moves its steam; null: whoever draws it does that. */
  readonly time: number | null;
  /** Nobody has it in their hand. */
  readonly lying?: boolean;
  /** Colour of a can. */
  readonly can?: string;
  /** Bites taken of a slice, 0..1 of the way to the mouth. */
  readonly sway?: number;
  /** 0..1: the arm comes from behind the thing, as it does from the side, and the fist is in the middle of it. */
  readonly ahead?: number;
}

export function drawHeld(pen: Pen, kind: Held, [x, y]: At, { side, skin, accent, time, lying = false, can = '#e2655a', sway = 0, ahead = 0 }: Grip): void {
  const { c, plain } = pen;
  const L = (wide: number): Lamps => lamps(wide, side > 0 ? 'warm' : 'cool');
  const s = side;
  const fist = (x: number): number => x * (1 - ahead * 0.72);
  c.save();
  c.translate(x, y);
  c.scale(HAND, HAND);
  switch (kind) {
    case 'mug': {
      // From the side the hand comes from the body: the fingers go through the handle, and the mug is in front of them
      const beside = ahead > 0.5 && !lying;
      if (beside) lit(pen, box(-s * 7.4 - 4.6, -4.8, 9.2, 10.2, 4), skin, s > 0 ? { ...GRIP, warm: 0, cool: 2 } : GRIP);
      else if (!plain) line(pen, ell(-6.6 * s, 0.6, 3.1, 3.7), '#e9e2d2', 1.9);
      const cup = shape('M -6.5 -7 L 6.5 -7 L 6.5 3 Q 6.4 7 2.4 7 L -2.4 7 Q -6.4 7 -6.5 3 Z');
      fill(pen, cup, '#f8f4ea');
      if (!plain) fill(pen, box(-6.5, 0.4, 13, 2.2, 0), accent);
      fill(pen, ell(0, -7, 6.5, 1.9), '#ffffff');
      fill(pen, ell(0, -6.9, 5.3, 1.25), '#6d4327');
      light(pen, [cup], { warm: s > 0 ? 3.6 : 0, cool: s > 0 ? 0 : 3, shade: 0, blur: 0.4 });
      if (beside) lit(pen, ell(-s * 5.2, -4.4, 3, 2.1, s * 0.3), skin, GRIP);
      else if (!lying) drawFingers(pen, s, skin, fist(5.4));
      if (time !== null) drawSteam(pen, 0, -10, time);
      break;
    }
    case 'flask': {
      const body = box(-6.4, -15, 12.8, 27, 4.2);
      lit(pen, box(-4.8, -21.6, 9.6, 8.4, 2.4), '#e9eef6', L(9));
      fill(pen, body, '#2e8a6a');
      within(pen, body, () => {
        fill(pen, box(-7, 7.4, 14, 5, 0), '#c3ccdb');
        if (!plain) fill(pen, box(-4.2, -11, 2.4, 15, 1.2), '#6fcfaa', 0.8);
      });
      light(pen, [body], L(11));
      if (!lying) drawFingers(pen, s, skin, fist(4.6), 1);
      break;
    }
    case 'tea': {
      // Narrow at the waist, on its saucer
      fill(pen, ell(0, 9, 12.4, 3.6), '#ffffff');
      fill(pen, ell(0, 8.2, 9, 2.2), '#e2574c');
      const glass = shape('M -7.4 -12.4 Q -4.6 -4.4 -6.4 2 Q -6.6 8.4 0 8.4 Q 6.6 8.4 6.4 2 Q 4.6 -4.4 7.4 -12.4 Z');
      fill(pen, glass, '#fff3e4');
      const tea = shape('M -5.4 -9 Q -3 -3.6 -4.8 2.2 Q -4.8 6.8 0 6.8 Q 4.8 6.8 4.8 2.2 Q 3 -3.6 5.4 -9 Z');
      fill(pen, tea, '#c8401f');
      light(pen, [tea], L(10));
      if (time !== null) drawSteam(pen, 0, -15, time);
      if (!lying) drawFingers(pen, s, skin, fist(7.6), 7, 8);
      break;
    }
    case 'cactus': {
      const green = '#4fae62';
      for (const [d, top] of [[-1, -15], [1, -18.6]] as const) {
        lit(pen, once(`M ${d * 3} -8.6 L ${d * 7.4} -8.6 L ${d * 7.4} ${top} Q ${d * 7.6} ${top - 2.8} ${d * 10} ${top - 2.8} Q ${d * 12.4} ${top - 2.8} ${d * 12.4} ${top} L ${d * 12.4} -6.6 Q ${d * 12.2} -3.4 ${d * 9} -3.4 L ${d * 3} -3.4 Z`), green, L(8));
      }
      const trunk = box(-5.4, -24, 10.8, 26, 5.4);
      lit(pen, trunk, green, L(11));
      if (!plain) for (const [px, py] of [[-2, -19], [1.8, -15], [-2, -11], [1.6, -7]] as const) fill(pen, ell(px, py, 0.6, 1.5), '#d8f5c8');
      fill(pen, ell(1.4, -24.4, 4.4, 3.6), '#ff8fb8');
      lit(pen, shape('M -7 -2 L 7 -2 L 5.4 9 Q 0 10.4 -5.4 9 Z'), '#c4693d', L(13));
      fill(pen, box(-8, -4, 16, 4.6, 1.6), '#e08a5a');
      if (!lying) drawFingers(pen, s, skin, fist(5.4), 4.6, 8);
      break;
    }
    case 'torch': {
      const put = placed(0, 0, -s * 0.12, s, 1);
      fill(pen, warped('M 11 -7 L 46 -18 Q 52 -2 46 14 L 11 5 Z', put), '#ffe996', 0.3);
      lit(pen, warped('M -13 -4.4 Q -13 -5.4 -12 -5.4 L 6 -5.4 L 6 3.4 L -12 3.4 Q -13 3.4 -13 2.4 Z', put), '#e2574c', L(9));
      lit(pen, warped('M 4 -5.6 L 9 -8.4 L 11.4 -8.4 L 11.4 6.4 L 9 6.4 L 4 3.6 Z', put), '#2c3244', L(9));
      fill(pen, warped('M 11.2 -7.4 Q 14.6 -1 11.2 5.4 Z', put), '#fff3b8');
      if (!lying) drawFingers(pen, s, skin, 0.6, -0.4, 9);
      break;
    }
    case 'can': {
      const tin = box(-6.6, -11, 13.2, 21.6, 3);
      fill(pen, tin, can);
      within(pen, tin, () => {
        fill(pen, box(-7, -11.4, 14, 3.6, 0), '#e4eaf5');
        fill(pen, box(-7, 8.4, 14, 3, 0), tone(can, -0.34));
        if (!plain) fill(pen, shape('M -7 -1 Q 0 -6 7 -3 L 7 1.6 Q 0 -1.4 -7 3.6 Z'), '#ffffff', 0.55);
      });
      light(pen, [tin], L(12));
      if (!lying) drawFingers(pen, s, skin, fist(5), 2.4);
      break;
    }
    case 'slice': {
      const put = placed(0, 0, s * (0.3 - sway * 0.5), s, 1);
      lit(pen, warped('M -9.4 -8 Q 0 -13.4 9.4 -8 Q 10 -5.6 8 -5 L 1 12.6 Q 0 14 -1 12.6 L -8 -5 Q -10 -5.6 -9.4 -8 Z', put), '#c98a3e', L(14));
      fill(pen, warped('M -7 -4.8 Q 0 -8.6 7 -4.8 L 0.4 11 L -0.4 11 Z', put), '#ffc64d');
      for (const [px, py, r] of [[-1.8, -2, 2.5], [1.8, 3.2, 1.8]] as const) fill(pen, ell(...put(px, py), r, r), '#c94f3d');
      if (!lying) drawFingers(pen, s, skin, 7.6, -4.4, 8);
      break;
    }
    case 'lantern': {
      // Hangs from the fist and swings with it
      const swing = placed(0, 3, sway * 0.4, 1);
      line(pen, warped('M -6 11 Q 0 -4 6 11', swing), '#3a3f4c', 1.8);
      const [gx, gy] = swing(0, 19);
      c.save();
      c.globalCompositeOperation = 'screen';
      const g = c.createRadialGradient(gx, gy, 0, gx, gy, 38);
      g.addColorStop(0, 'rgba(255, 196, 104, 0.42)');
      g.addColorStop(1, 'rgba(255, 196, 104, 0)');
      c.fillStyle = g;
      c.fillRect(gx - 38, gy - 38, 76, 76);
      c.restore();
      fill(pen, warped('M -6 9 Q 0 5.4 6 9 L 6.4 12 L -6.4 12 Z', swing), '#3a3f4c');
      fill(pen, warped('M -5.4 12 L 5.4 12 Q 6.6 18 5.4 25 L -5.4 25 Q -6.6 18 -5.4 12 Z', swing), '#ffd98a');
      fill(pen, warped('M 0 14 Q 3.6 19 2 22.4 Q 0 24.4 -2 22.4 Q -3.6 19 0 14 Z', swing), '#fffbe6');
      fill(pen, warped('M -6.8 24.6 L 6.8 24.6 L 6.8 28 Q 0 29.4 -6.8 28 Z', swing), '#3a3f4c');
      if (!lying) lit(pen, box(-4.4, -4.6, 8.8, 9, 4), skin, { ...GRIP, warm: s > 0 ? 2.4 : 0, cool: s > 0 ? 0 : 2 });
    }
  }
  c.restore();
}

// --- On the back -----------------------------------------------------------------

/** A round patch with the emblem, its middle at the origin. `loose`: only the emblem. */
export function drawPatch(pen: Pen, kind: PartOf<'back'>, loose = false): void {
  if (kind === 'none' || kind === 'scarf') return;
  if (!loose) {
    fill(pen, ell(0, 0, 9.4, 9.4), '#fff1d6');
    fill(pen, ell(0, 0, 8.1, 8.1), '#1a2447');
  }
  switch (kind) {
    case 'window':
      for (const x of [-4.4, 0.6]) for (const y of [-5, 0.6]) fill(pen, box(x, y, 3.8, 4.3, 0.7), BRASS);
      return;
    case 'lighthouse':
      for (const d of [-1, 1]) fill(pen, once(`M ${d * 2.2} -4 L ${d * 6.8} -5.9 L ${d * 7.2} -2.2 Z`), BRASS);
      fill(pen, shape('M -1.9 -2.6 L 1.9 -2.6 L 3.5 6.3 L -3.5 6.3 Z'), '#fff6e6');
      fill(pen, shape('M -2.4 0.6 L 2.4 0.6 L 2.9 3 L -2.9 3 Z'), '#e2574c');
      fill(pen, box(-2.2, -5.6, 4.4, 3.4, 0.9), BRASS);
      return;
    case 'paw':
      fill(pen, ell(0, 2.2, 3.9, 3.2), '#ffd9a6');
      for (const [x, y] of [[-4.3, -1.1], [-1.6, -3.9], [1.6, -3.9], [4.3, -1.1]] as const) fill(pen, ell(x, y, 1.55, 1.9), '#ffd9a6');
      return;
    case 'bolt':
      fill(pen, shape('M 1.7 -6.7 L -4.1 1.1 L -0.4 1.1 L -1.7 6.7 L 4.1 -1.3 L 0.4 -1.3 Z'), BRASS);
  }
}
