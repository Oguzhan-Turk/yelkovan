import { drawBust as bust, type Bust } from '../kit/figure';
import { fade, type Ctx } from './paint';
import type { Dress } from './wardrobe';

/** Head and shoulders of somebody of whom there is no room for more, `r` the half width of the head. */
export function drawBust(ctx: Ctx, dress: Bust, x: number, y: number, r: number, dim = false): void {
  ctx.save();
  if (dim) fade(ctx, 0.75);
  ctx.translate(x, y);
  bust(ctx, dress, r / 0.66);
  ctx.restore();
}

/** The same in a round frame of radius `r`, which is what the origin is the middle of. A hat reaches over the edge: one that stays inside is none. */
export function drawPortrait(ctx: Ctx, dress: Dress, r: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(-r * 1.6, -r * 2.4, r * 3.2, r * 2.4);
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  drawBust(ctx, dress, 0, r * 0.02, r * 0.6);
  ctx.restore();
}
