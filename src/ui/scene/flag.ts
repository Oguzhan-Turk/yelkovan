import { drawPortrait } from './bust';
import { box, clamp01, disc, shade, type Ctx } from './paint';
import type { Dress } from './wardrobe';

/** The flag on the clock tower: cloth in the colour of a hoodie, and the face of whoever it belongs to. */
export interface FlagCloth {
  readonly long: number;
  readonly high: number;
  /** Seconds; stands still for whoever wants no movement. */
  readonly time: number;
  readonly calm?: boolean;
  /** 0..1: no wind. It hangs down along the pole. */
  readonly slack?: number;
}
const STEPS = 10;

/** The origin is where its upper corner is tied to the pole. */
export function drawFlag(ctx: Ctx, dress: Dress, { long, high, time, calm = false, slack = 0 }: FlagCloth): void {
  const { hoodie } = dress;
  const reach = long * (1 - 0.42 * slack);
  const wave = (k: number): number => (Math.sin((calm ? 1.2 : time * 3.1) - k * 5) * 0.075 * k * (1 - 0.6 * slack) + 0.05 * k + slack * 0.42 * k * k) * high;
  const at = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
  const cloth = (): void => {
    ctx.beginPath();
    for (const k of at) ctx.lineTo(k * reach, wave(k));
    for (const k of [...at].reverse()) ctx.lineTo(k * reach, high + wave(k));
    ctx.closePath();
  };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20, 16, 38, 0.75)';
  ctx.lineWidth = high * 0.09;
  cloth();
  ctx.stroke();
  cloth();
  ctx.fillStyle = hoodie;
  ctx.fill();
  ctx.clip();
  // Two bands, so that it is a flag and no towel
  ctx.fillStyle = shade(hoodie, -0.28);
  for (const edge of [0, 0.86]) {
    ctx.beginPath();
    for (const k of at) ctx.lineTo(k * reach, edge * high + wave(k));
    for (const k of [...at].reverse()) ctx.lineTo(k * reach, (edge + 0.14) * high + wave(k));
    ctx.fill();
  }
  const middle = 0.5;
  const r = high * 0.35;
  ctx.save();
  ctx.translate(middle * reach, high / 2 + wave(middle));
  ctx.rotate(Math.atan2(wave(middle + 0.1) - wave(middle - 0.1), 0.2 * reach) * 0.7);
  disc(ctx, 0, 0, r, r, '#fff1d6');
  drawPortrait(ctx, dress, r);
  ctx.restore();
  // Folds go through the picture as well: it is printed on
  for (let i = 0; i < STEPS; i++) {
    const [k, next] = [at[i]!, at[i + 1]!];
    const light = (wave(k) - wave(next)) / high;
    ctx.fillStyle = light > 0 ? `rgba(255, 255, 255, ${clamp01(light * 5)})` : `rgba(16, 12, 40, ${clamp01(-light * 5) * 0.8})`;
    ctx.fillRect(k * reach, -high, reach / STEPS + 0.02 * high, high * 3);
  }
  ctx.restore();
}

/** A small one to carry. The origin is the hand; it goes `up` from there, and the cloth to the right. */
export function flagOnStick(ctx: Ctx, dress: Dress, up: number, time: number): void {
  box(ctx, -0.42, -up, 0.84, up + 1.6, 0.4, '#1b1630');
  box(ctx, -0.26, -up + 0.2, 0.52, up + 1.2, 0.26, '#d9b978');
  ctx.save();
  ctx.translate(0.2, -up + 0.5);
  drawFlag(ctx, dress, { long: 8.4, high: 6, time });
  ctx.restore();
}
