import { drawFigure, type Figure } from '../kit/figure';
import { box, disc, glow, shade, type Ctx } from './paint';
import { itemAlone, palAlone } from '../kit/alone';
import type { Dress } from './wardrobe';

/** The size of the picture, in units of the watchkeeper, who is about 17 of them tall, and the room around things for their light. */
export const BREAK_PICTURE = { w: 58, h: 37 } as const;
const MARGIN = { x: 5.5, y: 6 } as const;

/** Where the feet are. */
const FEET = { x: 21, y: 28.4 } as const;
const STILL = { stride: 0, gait: 0, time: 1, calm: true } as const;

/*
 * The watchkeeper on a break, on the cover that hides the night: with a cup in an armchair, or on
 * a crate by the stove of the lighthouse. Both stand still, and tell nothing of what goes on outside.
 */

/** What follows them around lies on the floor. */
function seated(ctx: Ctx, { wear, ...dress }: Dress, pose: Partial<Figure>): void {
  ctx.save();
  ctx.translate(FEET.x, FEET.y);
  drawFigure(ctx, { ...STILL, at: { x: 0, y: 0 }, energy: 1, mug: true, sitting: 'front', ...dress, ...(wear && { wear: { ...wear, pal: null } }), ...pose });
  if (wear?.pal) {
    ctx.translate(-9.4, 1);
    palAlone(ctx, wear.pal);
  }
  ctx.restore();
}

/** The cup, when the hand that would hold it is full. */
function cupAside(ctx: Ctx, { wear }: Dress, x: number, y: number): void {
  if (wear?.hand && wear.hand !== 'mug') itemAlone(ctx, 'mug', x, y);
}

export function inTheArmchair(ctx: Ctx, dress: Dress): void {
  const { x, y } = FEET;
  ctx.save();
  ctx.translate(MARGIN.x, MARGIN.y);
  glow(ctx, 37, 8.5, 14.4, [255, 196, 112], 0.42);
  disc(ctx, x + 2, y + 0.4, 19, 2.2, '#26345c');
  disc(ctx, x + 2, y + 0.2, 17, 1.7, '#31427a');
  // Floor lamp
  box(ctx, 36.6, 9.6, 0.8, 18.2, 0.3, '#8a7a5c');
  box(ctx, 34.4, 27.2, 5.2, 1.1, 0.5, '#6d5f48');
  ctx.fillStyle = '#ffe2a0';
  ctx.beginPath();
  ctx.moveTo(34.8, 4.4);
  ctx.lineTo(39.2, 4.4);
  ctx.lineTo(41.2, 10);
  ctx.lineTo(32.8, 10);
  ctx.fill();
  // Armchair
  const cloth = '#a8573f';
  box(ctx, x - 8.6, y - 16.4, 17.2, 15, 4, shade(cloth, -0.18));
  box(ctx, x - 7, y - 14.8, 14, 11, 3, cloth);
  box(ctx, x - 7.4, y - 5.8, 14.8, 4.6, 1.6, shade(cloth, 0.1));
  for (const side of [-1, 1]) box(ctx, x + side * 8.4 - 1.9, y - 8.6, 3.8, 8.2, 1.7, shade(cloth, -0.08));
  for (const side of [-1, 1]) box(ctx, x + side * 7.6 - 0.6, y - 0.8, 1.2, 1.4, 0.3, '#3a2622');
  // A low table for whatever else there is
  box(ctx, 39, 21.4, 6.2, 1, 0.4, '#8b6848');
  box(ctx, 41.7, 22.2, 0.9, 6, 0.3, '#6d4d37');
  box(ctx, 40, 27.6, 4.3, 0.8, 0.4, '#6d4d37');
  cupAside(ctx, dress, 42, 21.5);
  seated(ctx, dress, {});
  ctx.restore();
}

export function byTheStove(ctx: Ctx, dress: Dress): void {
  const { x, y } = FEET;
  ctx.save();
  ctx.translate(MARGIN.x, MARGIN.y);
  glow(ctx, 37.2, 17, 14, [255, 140, 66], 0.6);
  disc(ctx, x + 2, y + 0.4, 19, 2.2, '#3b2a22');
  disc(ctx, x + 2, y + 0.2, 17, 1.7, '#4d372b');
  // The stove with its pipe and the pot of tea
  const pipe = ctx.createLinearGradient(0, -MARGIN.y, 0, 3);
  pipe.addColorStop(0, 'rgba(42, 46, 59, 0)');
  pipe.addColorStop(1, 'rgb(42, 46, 59)');
  ctx.fillStyle = pipe;
  ctx.fillRect(37.6, -MARGIN.y, 2.6, MARGIN.y + 14);
  box(ctx, 37, 5.4, 3.8, 1, 0.3, '#3d4252');
  box(ctx, 31, 13, 12.4, 14, 1.4, '#232733');
  box(ctx, 30.2, 12.2, 14, 1.8, 0.7, '#3d4252');
  box(ctx, 32.4, 26.4, 1.6, 2.2, 0.4, '#1a1d27');
  box(ctx, 40.4, 26.4, 1.6, 2.2, 0.4, '#1a1d27');
  box(ctx, 33, 17, 8.4, 6.8, 1.2, '#12141c');
  box(ctx, 33.8, 17.8, 6.8, 5.2, 0.8, '#ff8a3c');
  disc(ctx, 36, 21.4, 1.5, 1.7, '#ffd27a');
  disc(ctx, 38.7, 21.8, 1.2, 1.3, '#ffe9b0');
  for (const bar of [35.4, 37.2, 39]) box(ctx, bar - 0.2, 17.4, 0.4, 6, 0.1, '#12141c');
  disc(ctx, 34.2, 10, 2.5, 2.2, '#b9463c');
  box(ctx, 32.8, 7.3, 2.8, 0.9, 0.4, '#8d3229');
  disc(ctx, 34.2, 7.1, 0.5, 0.5, '#f1e2c4');
  box(ctx, 30.6, 8.8, 1.7, 0.8, 0.4, '#b9463c');
  cupAside(ctx, dress, 41.9, 12.3);
  // The crate
  box(ctx, x - 6, y - 6.4, 12, 6.8, 0.6, '#7a5638');
  for (const row of [0, 1, 2]) box(ctx, x - 6, y - 6.2 + row * 2.2, 12, 1.8, 0.3, row % 2 ? '#946b47' : '#a67a52');
  seated(ctx, dress, { coat: true, facing: { x: 0.3, y: 0.95 } });
  ctx.restore();
}
