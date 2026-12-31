import type { Point } from '../../engine';
import { FONT, box, clamp01, disc, fade, mix, type Ctx } from '../scene/paint';
import { ease } from './light-map';
import { softGlow } from './light';
import { write } from './text';

/** Small signs that say why nothing has happened, or that something has. They shine by themselves and are gone again soon. */

const INK = '#0c111c';
const PAPER = '#fff1d6';
export const TRAIL_S = 2.6;

/** Dots that run from where something is missing to where it is, and stay for a moment. */
export function drawTrail(ctx: Ctx, from: Point, to: Point, age: number, color: string, calm: boolean): void {
  if (age < 0 || age > TRAIL_S) return;
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  if (far < 5) return;
  const rise = Math.min(9, far * 0.16);
  const spot = (t: number): Point => ({ x: mix(from.x, to.x, t), y: mix(from.y, to.y, t) - Math.sin(t * Math.PI) * rise });
  const head = calm ? 1 : ease(age, 0.12, 0.75);
  const gone = 1 - ease(age, TRAIL_S - 0.5, TRAIL_S);
  const dots = Math.max(5, Math.round(far / 3.1));
  ctx.save();
  fade(ctx, gone);
  for (let i = 1; i < dots; i++) {
    const t = i / dots;
    if (t > head) break;
    const { x, y } = spot(t);
    // They keep walking towards it
    const beat = calm ? 0.6 : Math.max(0, Math.sin((age * 2.6 - t * 2.4) * Math.PI)) ** 2;
    const r = 0.7 + 0.5 * beat;
    disc(ctx, x, y, r + 0.45, r + 0.45, INK);
    disc(ctx, x, y, r, r, beat > 0.35 ? '#ffffff' : color);
  }
  const tip = spot(head);
  if (head < 1) disc(ctx, tip.x, tip.y, 1.5, 1.5, '#ffffff');
  ctx.globalCompositeOperation = 'screen';
  if (head >= 1) softGlow(ctx, to.x, to.y, 11, [255, 226, 150], 0.55 * (calm ? 1 : 0.6 + 0.4 * Math.sin(age * 9)));
  ctx.restore();
}

/** The outline of something, thrown wide open: this is what is missing. */
export function drawBurst(ctx: Ctx, at: Point, half: { readonly w: number; readonly h: number }, age: number, color: string, calm: boolean): void {
  if (age < 0 || age > 0.95) return;
  ctx.save();
  ctx.translate(at.x, at.y);
  for (const late of calm ? [0] : [0, 0.17, 0.34]) {
    const t = clamp01((age - late) / 0.6);
    if (t <= 0 || t >= 1) continue;
    const grow = calm ? 1.2 : 1 + 0.95 * (1 - (1 - t) ** 2);
    ctx.lineWidth = 2.6 * (1 - t) + 0.5;
    ctx.strokeStyle = late === 0 ? '#ffffff' : color;
    ctx.save();
    fade(ctx, 1 - t);
    ctx.strokeRect(-half.w * grow, -half.h * grow, half.w * 2 * grow, half.h * 2 * grow);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, 0, 0, 17, [255, 236, 190], 0.8 * (1 - clamp01(age / 0.9)));
  ctx.restore();
}

/** It has arrived: over whoever has it now. */
export function drawTick(ctx: Ctx, at: Point, age: number, calm: boolean): void {
  if (age < 0 || age > 1.3) return;
  const pop = calm ? 1 : clamp01(age / 0.16) * (1 + 0.35 * Math.sin(clamp01(age / 0.36) * Math.PI));
  ctx.save();
  ctx.translate(at.x, at.y - (calm ? 0 : ease(age, 0.8, 1.3) * 2.5));
  ctx.scale(pop, pop);
  fade(ctx, 1 - ease(age, 1, 1.3));
  disc(ctx, 0, 0, 3.5, 3.5, INK);
  disc(ctx, 0, 0, 2.95, 2.95, '#35c98c');
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.95;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-1.45, 0.1);
  ctx.lineTo(-0.4, 1.2);
  ctx.lineTo(1.5, -1.05);
  ctx.stroke();
  ctx.restore();
}

/** Two soles on the floor: here. */
export function drawSoles(ctx: Ctx, { x, y }: Point, beat: number): void {
  ctx.save();
  ctx.strokeStyle = `rgba(255, 226, 160, ${0.45 + 0.5 * beat})`;
  ctx.lineWidth = 0.8;
  ctx.setLineDash([1.7, 1.2]);
  ctx.beginPath();
  ctx.ellipse(x, y, 5.6 + beat * 0.8, 2.5 + beat * 0.35, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  for (const d of [-1, 1]) {
    disc(ctx, x + d * 1.5, y - 0.5, 0.9, 1.15, `rgba(255, 226, 160, ${0.6 + 0.4 * beat})`);
    disc(ctx, x + d * 1.5, y + 1.05, 0.65, 0.5, `rgba(255, 226, 160, ${0.6 + 0.4 * beat})`);
  }
}

/** Around the feet of somebody who is not shown out, and will not be: the ring is there, and does not close. */
export function drawShutRing(ctx: Ctx, at: Point, beat: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const [width, color] of [[2, 'rgba(12, 17, 28, 0.7)'], [1, `rgba(190, 199, 220, ${0.55 + 0.35 * beat})`]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash([2.4, 2.2]);
    ctx.beginPath();
    ctx.ellipse(at.x, at.y, 5.4, 2.2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** A round sign over somebody's head with something in it. */
export function drawBalloon(ctx: Ctx, at: Point, age: number, lasts: number, calm: boolean, draw: (ctx: Ctx) => void): void {
  if (age < 0 || age > lasts) return;
  const pop = calm ? 1 : clamp01(age / 0.14) * (1 + 0.25 * Math.sin(clamp01(age / 0.32) * Math.PI));
  ctx.save();
  ctx.translate(Math.min(94, Math.max(6, at.x)) + (calm || age > 0.7 ? 0 : Math.sin(age * 34) * (0.7 - age) * 1.4), at.y);
  ctx.scale(pop, pop);
  fade(ctx, 1 - ease(age, lasts - 0.3, lasts));
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(-1.4, 3.2);
  ctx.lineTo(0, 5.6);
  ctx.lineTo(1.4, 3.2);
  ctx.fill();
  disc(ctx, 0, 0, 4.4, 4.4, INK);
  disc(ctx, 0, 0, 3.8, 3.8, '#2a3654');
  draw(ctx);
  ctx.restore();
}

// --- What a loss was ----------------------------------------------------------------------------

export type Mark = 'missed' | 'wrong' | 'prank' | 'theft' | 'caught' | 'rude' | 'guest' | 'blackout';

/** About one unit to either side of the middle, before `size`. */
export function drawCause(ctx: Ctx, cause: Mark, at: Point, size: number, color = PAPER): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(size, size);
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = 0.26;
  CAUSES[cause](ctx, color);
  ctx.restore();
}

const path = (ctx: Ctx, points: readonly (readonly [number, number])[]): void => {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
};

/** A key of the device, with a cross through it. */
function wrongKey(ctx: Ctx, color: string): void {
  box(ctx, -0.95, -0.8, 1.9, 1.6, 0.4, color);
  ctx.strokeStyle = '#7a2130';
  ctx.lineWidth = 0.32;
  for (const d of [-1, 1]) {
    path(ctx, [[-0.42 * d, -0.42], [0.42 * d, 0.42]]);
    ctx.stroke();
  }
}

/** Out of somebody's pocket, or into it. */
function pocket(ctx: Ctx): void {
  box(ctx, -1.05, -0.95, 2.1, 0.5, 0.15, String(ctx.fillStyle));
  path(ctx, [[-0.85, -0.3], [0.85, -0.3], [0.85, 0.55], [0.45, 0.95], [-0.45, 0.95], [-0.85, 0.55]]);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7a2130';
  ctx.lineWidth = 0.16;
  ctx.setLineDash([0.26, 0.2]);
  path(ctx, [[-0.6, -0.2], [-0.6, 0.45], [-0.34, 0.7], [0.34, 0.7], [0.6, 0.45], [0.6, -0.2]]);
  ctx.stroke();
  ctx.setLineDash([]);
}

const CAUSES: Readonly<Record<Mark, (ctx: Ctx, color: string) => void>> = {
  missed: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-0.85, 0.5);
    ctx.quadraticCurveTo(-0.5, 0.2, -0.52, -0.25);
    ctx.arc(0, -0.3, 0.52, Math.PI, 0);
    ctx.quadraticCurveTo(0.5, 0.2, 0.85, 0.5);
    ctx.closePath();
    ctx.fill();
    disc(ctx, 0, 0.75, 0.24, 0.24, String(ctx.fillStyle));
    for (const d of [-1, 1]) {
      ctx.lineWidth = 0.18;
      ctx.beginPath();
      ctx.arc(d * 0.5, -0.35, 0.62, d > 0 ? -0.9 : Math.PI + 0.9 - 0.7, d > 0 ? -0.2 : Math.PI + 0.9);
      ctx.stroke();
    }
  },
  wrong: wrongKey,
  guest: wrongKey,
  prank: (ctx, color) => {
    disc(ctx, 0, 0.38, 0.56, 0.46, color);
    for (const [x, y] of [[-0.75, -0.08], [-0.3, -0.58], [0.3, -0.58], [0.75, -0.08]] as const) disc(ctx, x, y, 0.23, 0.29, color);
  },
  theft: pocket,
  caught: pocket,
  // A door that has been slammed behind somebody
  rude: (ctx, color) => {
    ctx.lineWidth = 0.2;
    ctx.strokeRect(-0.8, -0.95, 1.05, 1.85);
    path(ctx, [[-0.8, -0.95], [-0.1, -0.68], [-0.1, 1.15], [-0.8, 0.9]]);
    ctx.fill();
    path(ctx, [[0.45, 0], [1.05, 0]]);
    ctx.stroke();
    path(ctx, [[0.8, -0.3], [1.1, 0], [0.8, 0.3]]);
    ctx.stroke();
    disc(ctx, -0.26, 0.2, 0.1, 0.1, color === PAPER ? '#7a2130' : INK);
  },
  // Blown: glass tube, wire torn in the middle
  blackout: (ctx) => {
    ctx.lineWidth = 0.17;
    ctx.strokeRect(-0.55, -0.45, 1.1, 0.9);
    ctx.fillRect(-1.05, -0.5, 0.5, 1);
    ctx.fillRect(0.55, -0.5, 0.5, 1);
    path(ctx, [[-0.5, 0], [-0.18, -0.1], [-0.1, 0.2]]);
    ctx.stroke();
    path(ctx, [[0.5, 0], [0.18, 0.1], [0.1, -0.2]]);
    ctx.stroke();
  },
};

/** What is in the round signs over a guest who stays. */
export const SIGNS = {
  rings: (ctx: Ctx): void => drawCause(ctx, 'missed', { x: 0, y: 0 }, 2.5, '#ffd98a'),
  /** Two hands that have just met. */
  friends: (ctx: Ctx): void => {
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    for (const [d, color] of [[-1, '#ffd2a8'], [1, '#c98a62']] as const) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(d * 2.7, 0.9);
      ctx.lineTo(d * 0.1, -0.3 * d);
      ctx.stroke();
    }
  },
  /** Their energy, and it is full. */
  awake: (ctx: Ctx): void => {
    box(ctx, -2.6, -1.35, 4.7, 2.7, 0.6, '#0c111c');
    box(ctx, 2.2, -0.6, 0.6, 1.2, 0.2, '#0c111c');
    box(ctx, -2.2, -0.95, 3.9, 1.9, 0.35, '#45d69a');
  },
  /** A bulb that burns: nobody needs a fuse. */
  lit: (ctx: Ctx): void => {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    softGlow(ctx, 0, -0.5, 4.5, [255, 214, 130], 0.8);
    ctx.restore();
    disc(ctx, 0, -0.6, 1.6, 1.7, '#ffe6a6');
    box(ctx, -0.8, 0.9, 1.6, 0.5, 0.2, '#b9c4de');
    box(ctx, -0.6, 1.6, 1.2, 0.5, 0.2, '#b9c4de');
  },
  /** The plate of the floor they live on, which is this one. */
  home: (color: string, name: string) => (ctx: Ctx): void => {
    box(ctx, -2.1, -2.1, 4.2, 4.2, 0.9, color);
    write(ctx, name, 0, 0.15, { size: 3.4, fill: INK, align: 'center', weight: 800, family: FONT });
  },
} as const;
