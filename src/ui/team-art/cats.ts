import { drawNappingCat, drawSittingCat, drawWalkingCat } from '../kit/cat';
import { inKit } from '../kit/pen';
import type { Coat } from '../scene/cat';
import type { Ctx } from '../scene/paint';

/** Cats that only pass through. The orange cat of the office is not among them: it works here. */
export const CAT_COATS = {
  duman: { fur: '#8f9bb0', stripe: '#66728a', cream: '#d5dce8', eyes: '#f6d860', collar: '#ff8a83' },
  smokin: { fur: '#3d445e', stripe: '#2b3148', cream: '#f6f4ee', eyes: '#b8ef8a', collar: '#f5b83d' },
  alaca: { fur: '#f5ede0', stripe: '#d9803c', cream: '#ffffff', collar: '#45d69a' },
  karamel: { fur: '#ecd9bb', stripe: '#8a604a', cream: '#f7ecd8', eyes: '#8cc8ff', collar: '#b9a2ff' },
  tekir: { fur: '#a58a68', stripe: '#5f4a38', cream: '#e8d8bd', eyes: '#c6e06a', collar: '#5fd3e6' },
} as const satisfies Readonly<Record<string, Coat>>;

export type CatCoatId = keyof typeof CAT_COATS;
export type CatPose = 'sit' | 'walk' | 'loaf' | 'nap';

/** Drawn at the origin, looking right, about 8 units tall. */
export function drawCatFigure(ctx: Ctx, coatId: CatCoatId, pose: CatPose, time: number, { stride = 0, calm = false, cross = false } = {}): void {
  const coat: Coat = CAT_COATS[coatId];
  inKit(ctx, (pen) => {
    if (pose === 'walk') drawWalkingCat(pen, coat, stride);
    else if (pose === 'sit') drawSittingCat(pen, coat, { time, calm, cross });
    else drawNappingCat(pen, coat, time, calm, pose === 'loaf');
  });
}

export function heart(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.bezierCurveTo(x - r * 1.7, y - r * 0.2, x - r * 0.8, y - r * 1.4, x, y - r * 0.45);
  ctx.bezierCurveTo(x + r * 0.8, y - r * 1.4, x + r * 1.7, y - r * 0.2, x, y + r);
  ctx.fill();
}
