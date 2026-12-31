import type { Point } from '../../engine';
import type { Thing } from '../../team/things';
import { FONT, box, clamp01, disc, fade, type Ctx } from '../scene/paint';
import { drawCause, type Mark } from './hints-art';
import { floorColor } from './status';
import { write } from './text';
import { drawShape } from './things-art';

/**
 * A price tag on a string, hung on whatever has cost us something: the station nobody came to, the guest who
 * was shown out for nothing, the shelf that is empty now, the lift for what one of ours has done elsewhere. A
 * picture on it says what it was. It drops, swings, and falls.
 */

export const LOSS_S = 3.2;
/** One colour for everything that is lost, everywhere. */
export const LOSS_COLOR = '#ff8a7a';
const INK = '#0c111c';

export interface LossLook {
  /** Null: too little to be worth a number. Only the picture hangs there. */
  readonly text: string | null;
  readonly causes: readonly Mark[];
  readonly thing?: Thing;
  /** The floor it happened on, or the one that pays, if that is not ours. */
  readonly floor?: number;
  readonly at: Point;
  /** Seconds since. */
  readonly age: number;
  /** Tags on the same nail hang below each other. */
  readonly nth: number;
}

export function drawLoss(ctx: Ctx, { text, causes, thing, floor, at, age, nth }: LossLook, unit: number, calm: boolean): void {
  if (age < 0 || age > LOSS_S) return;
  const size = Math.max(3.3, 13 / unit) * (text === null ? 0.85 : 1);
  const down = calm ? 1 : clamp01(age / 0.22);
  // It goes a little too far and comes back up
  const drop = calm ? 1 : 1 + Math.exp(-age * 5) * Math.sin(age * 17) * 0.35 - (1 - down) ** 2;
  const swing = calm ? 0 : Math.sin(age * 5.2) * 0.2 * Math.exp(-age * 1.1);
  const gone = clamp01((age - (LOSS_S - 0.5)) / 0.5);
  const cell = size * 1.6;
  const cells = causes.length + (thing ? 1 : 0) + (floor === undefined ? 0 : 1);
  const w = cells * cell + (text === null ? size * 0.3 : text.length * size * 0.61 + size * 0.9);
  const string = 4 + nth * size * 2;
  const x = Math.min(98 - w / 2, Math.max(2 + w / 2, at.x));
  ctx.save();
  fade(ctx, 1 - gone);
  ctx.translate(at.x, at.y);
  // The nail, and the string to it
  disc(ctx, 0, 0, 1, 1, INK);
  disc(ctx, 0, 0, 0.6, 0.6, LOSS_COLOR);
  const [tx, ty] = [x - at.x + Math.sin(swing) * string, string * drop + (calm ? 0 : gone * gone * 12)];
  ctx.strokeStyle = 'rgba(255, 200, 190, 0.85)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.translate(tx, ty + size * 0.8);
  ctx.rotate(swing * 0.7);
  box(ctx, -w / 2 - 0.5, -size * 0.95, w + 1, size * 1.9, size * 0.4, INK);
  box(ctx, -w / 2, -size * 0.82, w, size * 1.64, size * 0.32, '#4a1f28');
  let left = -w / 2 + size * 0.15;
  const next = (): number => (left += cell) - cell / 2;
  if (floor !== undefined) {
    const middle = next();
    box(ctx, middle - size * 0.6, -size * 0.55, size * 1.2, size * 1.1, size * 0.25, floorColor(floor));
    write(ctx, String(floor + 1), middle, size * 0.05, { size: size * 0.8, fill: INK, align: 'center', weight: 800, family: FONT });
  }
  for (const cause of causes) drawCause(ctx, cause, { x: next(), y: 0 }, size * 0.6, '#ffd2ca');
  if (thing) drawShape(ctx, thing, { x: next(), y: size * 0.55 }, size * 0.13, '#ffd2ca', 1);
  if (text !== null) write(ctx, text, left + (w / 2 - left) / 2 - size * 0.1, size * 0.06, { size, fill: LOSS_COLOR, align: 'center', weight: 800, family: FONT });
  ctx.restore();
}
