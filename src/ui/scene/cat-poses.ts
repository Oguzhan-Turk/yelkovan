import type { Ctx } from './paint';

/** What the cats behind the menu do when somebody pokes them. The cats themselves are the kit's. */
export { catFromBehind, crossCat, drawFish, seatedCat, stretchingCat, type SeatOfGame as Seat } from '../kit/cats';

/** Lines of a sound going out from (x, y), to the right for a `dir` of 1. `t` 0..1. */
export function drawCall(ctx: Ctx, x: number, y: number, dir: 1 | -1, t: number, color = '#fff3d9'): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.45;
  ctx.lineCap = 'round';
  for (const [i, r] of [1.6, 2.9, 4.2].entries()) {
    if (t * 3.4 < i) continue;
    ctx.beginPath();
    ctx.arc(x, y, r, dir > 0 ? -0.55 : Math.PI - 0.55, dir > 0 ? 0.55 : Math.PI + 0.55);
    ctx.stroke();
  }
}
