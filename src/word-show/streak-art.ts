import { INK } from '../ornek-salon/hall';
import { box, disc, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';
import { BOOTH, type Seat, type Wing } from '../yarisma/seats';
import type { Streak } from './model';

/**
 * Three games in a row: a small flame on the desk of whoever keeps winning, a small cloud over whoever keeps losing.
 * Both are quiet: they sway where they are, nothing sounds and nothing moves towards them (docs/yonetmen.md).
 */
function flame(ctx: Ctx, x: number, y: number, time: number): void {
  const lick = Math.sin(time * 7 + x) * 1.2;
  softGlow(ctx, x, y - 7, 17, [255, 170, 80], 0.6 + 0.1 * Math.sin(time * 9 + x));
  const tongue = (w: number, h: number, lean: number, fill: string): void => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - w * 1.3, y - h * 0.1, x - w * 0.5, y - h * 0.62, x + lean, y - h);
    ctx.bezierCurveTo(x + w * 0.45, y - h * 0.55, x + w * 1.3, y - h * 0.1, x, y);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  ctx.lineJoin = 'round';
  tongue(8, 19, lick, INK);
  tongue(6, 16, lick, '#ff8a3d');
  tongue(3, 9, lick * 0.5, '#ffe08a');
}
function cloud(ctx: Ctx, x: number, y: number, time: number): void {
  const drift = Math.sin(time * 1.1 + x) * 1.4;
  const puffs = [[-7, 1, 5.5], [0, -2.5, 7], [7.5, 0.5, 5.5]] as const;
  for (const [ink, more] of [[INK, 1.8], ['#9d9abb', 0]] as const) {
    for (const [dx, dy, r] of puffs) disc(ctx, x + drift + dx, y + dy, r + more, r + more, ink);
    box(ctx, x + drift - 12 - more, y + 1 - more, 25 + 2 * more, 5.5 + 2 * more, 3, ink);
  }
  disc(ctx, x + drift - 1, y - 4.5, 3.4, 2.2, '#cbc6de');
  // Two slow drops: it is a cloud and not a hat
  for (const [dx, late] of [[-6, 0], [5, 0.5]] as const) {
    const fall = (time * 0.8 + x * 0.013 + late) % 1;
    box(ctx, x + drift + dx, y + 9 + fall * 9, 2.2, 4.6, 1.1, `rgba(143, 198, 255, ${1 - fall * 0.7})`);
  }
}

/** Over the head of somebody at a desk, whichever of the two it is: there it can only be theirs. */
export function streakAtDesk(ctx: Ctx, streak: Streak, { x, y, k }: Seat, time: number): void {
  if (streak === 'flame') flame(ctx, x, y - 93 * k + 8, time);
  else if (streak === 'cloud') cloud(ctx, x, y - 93 * k, time);
}
/** By a narrator, whose blind stays clear: at the outer end of the name under their booth, whose upper edge is at `top`. */
export function streakAtBooth(ctx: Ctx, streak: Streak, side: Wing, x: number, top: number, time: number): void {
  const end = x + (side === 'up' ? -1 : 1) * (BOOTH.w / 2 - 12);
  if (streak === 'flame') flame(ctx, end, top + BOOTH.h + 22, time);
  else if (streak === 'cloud') cloud(ctx, end, top + BOOTH.h + 13, time);
}
