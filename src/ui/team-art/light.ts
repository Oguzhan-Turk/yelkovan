import { fade, rgba, sprite, type Ctx, type Rgb } from '../scene/paint';

/** Light has no edges, so a picture of it can be this small and still look the same. */
const MOST_PIXELS = 160;

/**
 * A pool of light that thins out the way light does, without a visible rim. Painted once per
 * colour and size, then copied: gradients cost the most of all drawing.
 */
export function softGlow(ctx: Ctx, x: number, y: number, r: number, color: Rgb, alpha: number): void {
  if (alpha <= 0) return;
  const { a, b } = ctx.getTransform();
  const pixels = Math.min(MOST_PIXELS, Math.max(8, Math.ceil((r * Math.hypot(a, b)) / 8) * 8));
  const picture = sprite(`soft ${rgba(color)} ${pixels}`, pixels * 2, pixels * 2, (c) => {
    const g = c.createRadialGradient(pixels, pixels, 0, pixels, pixels, pixels);
    for (const [at, share] of [[0, 1], [0.2, 0.68], [0.42, 0.34], [0.66, 0.11], [1, 0]] as const) g.addColorStop(at, rgba(color, share));
    c.fillStyle = g;
    c.fillRect(0, 0, pixels * 2, pixels * 2);
  });
  ctx.save();
  fade(ctx, ctx.globalAlpha * alpha);
  ctx.drawImage(picture, x - r, y - r, r * 2, r * 2);
  ctx.restore();
}
