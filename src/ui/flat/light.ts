import { roundedPath, type Ctx, type Rgb } from '../scene/paint';
import { softGlow } from '../team-art/light';

/** A glow laid over what is there, `flat` squeezed for a pool of light on the floor. */
export const light = (ctx: Ctx, x: number, y: number, r: number, color: Rgb, alpha: number, flat = 1): void => {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.translate(x, y);
  ctx.scale(1, flat);
  softGlow(ctx, 0, 0, r, color, alpha);
  ctx.restore();
};

/** Paints inside a rounded rectangle only. */
export const within = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number, paint: () => void): void => {
  ctx.save();
  roundedPath(ctx, x, y, w, h, r);
  ctx.clip();
  paint();
  ctx.restore();
};

/** Runs `paint` with the origin moved to x, y and everything `s` times as large. */
export const at = (ctx: Ctx, x: number, y: number, s: number, paint: () => void): void => {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  paint();
  ctx.restore();
};
