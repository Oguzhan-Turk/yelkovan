import { disc, fade, shade, type Ctx } from '../ui/scene/paint';
import { SHOW } from './config';

/**
 * The opening: the towers come out of the floor of the stage like lifts. The four decisions of docs/yonetmen.md:
 *
 * - Movement: the shafts open first, a moment before anything comes out of them. Each tower starts slowly, stops
 *   slowly, goes a little too high and settles back. Ours starts first, the other a little later.
 * - Light: the board is dark, with empty places; the brightest things are the rims of the shafts and the towers. When
 *   the towers stand the words turn up, and the light moves to the board.
 * - Camera: it does not move.
 * - Sound: the shafts, a hum for each tower, a knock when it stops; then nothing for a moment, and the words.
 */
const A = SHOW.arrive;
export const RISE_STARTS = { up: A.shaft, down: A.shaft + A.apart } as const;
export const RISE_ENDS = { up: RISE_STARTS.up + A.rise, down: RISE_STARTS.down + A.rise } as const;
export const BLINDS = RISE_ENDS.down;
export const WORDS_UP = BLINDS + A.blinds + A.quiet;

const smooth = (x: number): number => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

/** How far below its place a tower is, in pixels, for one that stands `depth` under the floor at the start. */
export function sunk(side: 'up' | 'down', t: number, depth: number): number {
  const after = (t - RISE_ENDS[side]) / A.settle;
  if (after >= 0) return after < 1 ? -A.overshoot * Math.sin(Math.PI * after) * (1 - after * 0.4) : 0;
  return depth * (1 - smooth((t - RISE_STARTS[side]) / A.rise));
}
/** The rims of the shafts: how far they are open, 0..1, and gone again once both towers stand. */
export const shafts = (t: number): number => smooth(t / A.shaft) * (1 - smooth((t - BLINDS) / A.blinds));
/** How far the blinds of the booths are still up. */
export const blindsUp = (t: number): number => 1 - smooth((t - BLINDS) / A.blinds);
/** 0..1 of the turn of the card in column `col` of row `row`: they go across the board like a wave. */
export const turned = (t: number, col: number, row: number): number => Math.min(1, Math.max(0, (t - WORDS_UP - ((col + row) / 8) * A.wave) / A.flip));

/** Where a tower comes out of the stage: everything below the edge is still in the shaft. `open` 0..1: how much of the rim there is. */
export function rising(ctx: Ctx, x: number, y: number, color: string, down: number, draw: () => void, open = 1): void {
  const [rx, ry] = [122, 15];
  if (open > 0.01) {
    ctx.save();
    fade(ctx, ctx.globalAlpha * open);
    disc(ctx, x, y, (rx + 5) * open, (ry + 3.5) * open, '#d9a441');
    disc(ctx, x, y, rx * open, ry * open, '#07060f');
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath(); ctx.rect(x - rx - 40, -20, rx * 2 + 80, y + 20); ctx.ellipse(x, y, rx - 2, ry - 1, 0, 0, Math.PI); ctx.clip();
  ctx.translate(0, down); draw();
  ctx.restore();
  if (open > 0.01) {
    ctx.save();
    fade(ctx, ctx.globalAlpha * open);
    ctx.strokeStyle = shade(color, 0.2); ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y, rx * open, ry * open, 0, 0, Math.PI); ctx.stroke();
    ctx.restore();
  }
}
