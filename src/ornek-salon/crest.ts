import { disc, type Ctx } from '../ui/scene/paint';
import type { Side } from './data';

/** Two animals that are up at night: the bats and the frogs. A shape besides the colour, for eyes that mix colours up. */
export type Mark = 'number' | 'animal' | 'none';
let mark: Mark = 'number';
/** What tells two teams apart besides their colour: the older sketches keep the numbers of the floors. */
export const wear = (next: Mark): void => { mark = next; };
export const marked = (): Mark => mark;

function bat(ctx: Ctx, eye: string, ink: string): void {
  ctx.beginPath();
  ctx.moveTo(0, 0.78);
  for (const d of [1, -1]) {
    // Down under the wing and back over it, left as right
    const q: readonly (readonly [number, number, number, number])[] = d > 0
      ? [[0.22, 0.42, 0.46, 0.5], [0.62, 0.12, 0.92, 0.34], [1.05, -0.02, 1.42, 0.1], [1.3, -0.6, 0.86, -0.74], [0.8, -0.34, 0.4, -0.3]]
      : [[-0.8, -0.34, -0.86, -0.74], [-1.3, -0.6, -1.42, 0.1], [-1.05, -0.02, -0.92, 0.34], [-0.62, 0.12, -0.46, 0.5], [-0.22, 0.42, 0, 0.78]];
    if (d < 0) { ctx.lineTo(0.36, -0.86); ctx.lineTo(0.12, -0.58); ctx.lineTo(-0.12, -0.58); ctx.lineTo(-0.36, -0.86); ctx.lineTo(-0.4, -0.3); }
    for (const [ax, ay, bx, by] of q) ctx.quadraticCurveTo(ax, ay, bx, by);
  }
  ctx.closePath();
  ctx.fill();
  // A round, friendly one: big eyes, a grin and two small teeth
  disc(ctx, 0, -0.2, 0.52, 0.48, ink);
  for (const d of [-1, 1]) { disc(ctx, d * 0.21, -0.3, 0.16, 0.19, eye); disc(ctx, d * 0.18, -0.27, 0.07, 0.1, ink); }
  ctx.strokeStyle = eye; ctx.lineWidth = 0.08; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-0.26, -0.02); ctx.quadraticCurveTo(0, 0.2, 0.26, -0.02); ctx.stroke();
  ctx.fillStyle = eye;
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * 0.2, 0.02); ctx.lineTo(d * 0.13, 0.2); ctx.lineTo(d * 0.06, 0.06); ctx.fill(); }
}
function frog(ctx: Ctx, eye: string, ink: string): void {
  disc(ctx, 0, 0.16, 1.08, 0.7, ink);
  for (const d of [-1, 1]) { disc(ctx, d * 0.56, -0.42, 0.42, 0.42, ink); disc(ctx, d * 0.56, -0.44, 0.24, 0.26, eye); disc(ctx, d * 0.52, -0.42, 0.11, 0.17, ink); }
  ctx.strokeStyle = eye; ctx.lineWidth = 0.13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-0.66, 0.2); ctx.quadraticCurveTo(0, 0.72, 0.66, 0.2); ctx.stroke();
}
/** `r`: half its height, about; it is wider than high. `eye` is what is behind it. */
export function crest(ctx: Ctx, side: Side, x: number, y: number, r: number, ink: string, eye: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.fillStyle = ink;
  if (side === 'up') bat(ctx, eye, ink); else frog(ctx, eye, ink);
  ctx.restore();
}
