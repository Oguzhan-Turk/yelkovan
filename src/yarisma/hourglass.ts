import { INK } from '../ornek-salon/hall';
import { box, disc, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';
import { SANS, write } from '../ui/team-art/text';
import type { Pace } from '../word-game/config';
import { BRASS } from './art';

/**
 * The hourglass of docs/kelime-oyunu.md §15: brass and dark wood like the rest of the studio, a glass with sand in the colour
 * of the team whose turn it is. Three sizes for the three paces. It paints what it is told and keeps no time.
 */
export const GLASS: Readonly<Record<Pace, { readonly w: number; readonly h: number }>> = { fast: { w: 36, h: 60 }, normal: { w: 48, h: 80 }, slow: { w: 60, h: 98 } };
/** Where the one that stands by the clue board has its foot, and the three of the shelf before the game. */
export const STANDS = { x: 300, y: 106 } as const;
const WOOD = '#6d4a30', PALE = '#b98455';

export interface GlassLook {
  /** 0..1: what is still in the upper half. */
  readonly left: number;
  readonly tint: string;
  /** Grains are on their way down. */
  readonly flowing?: boolean;
  /** 0..1: the last seconds; it glows. */
  readonly glow?: number;
  /** 0..1 of turning over: 0 just begun, upside down. */
  readonly turned?: number;
  readonly time?: number;
}
const CAP = 8;

/** The glass alone, from the upper cap to the lower one. */
function bulbs(ctx: Ctx, w: number, top: number, bottom: number): void {
  const mid = (top + bottom) / 2;
  ctx.beginPath();
  ctx.moveTo(-w / 2, top);
  ctx.lineTo(w / 2, top);
  ctx.bezierCurveTo(w / 2, top + (mid - top) * 0.55, 3, mid - (mid - top) * 0.3, 3, mid);
  ctx.bezierCurveTo(3, mid + (bottom - mid) * 0.3, w / 2, bottom - (bottom - mid) * 0.55, w / 2, bottom);
  ctx.lineTo(-w / 2, bottom);
  ctx.bezierCurveTo(-w / 2, bottom - (bottom - mid) * 0.55, -3, mid + (bottom - mid) * 0.3, -3, mid);
  ctx.bezierCurveTo(-3, mid - (mid - top) * 0.3, -w / 2, top + (mid - top) * 0.55, -w / 2, top);
  ctx.closePath();
}
function cap(ctx: Ctx, w: number, y: number): void {
  box(ctx, -w / 2 - 9, y - 2, w + 18, CAP + 4, 4, INK);
  box(ctx, -w / 2 - 7, y, w + 14, CAP, 3, BRASS);
  box(ctx, -w / 2 - 7, y, w + 14, 2.4, 1.2, '#f3dcae');
}
/** (x, y): the middle of its foot. */
export function hourglass(ctx: Ctx, x: number, y: number, pace: Pace, { left, tint, flowing = false, glow = 0, turned = 1, time = 0 }: GlassLook): void {
  const { w, h } = GLASS[pace];
  const [top, bottom] = [-h / 2 + CAP, h / 2 - CAP];
  const mid = 0;
  ctx.save();
  ctx.translate(x, y - h / 2);
  if (glow > 0) softGlow(ctx, 0, 0, h * 1.15, [255, 214, 130], glow);
  if (turned < 1) ctx.rotate(Math.PI * (1 - turned * turned * (3 - 2 * turned)));
  // The posts behind the glass
  for (const d of [-1, 1]) {
    box(ctx, d * (w / 2 + 3.5) - 3, -h / 2 + 3, 6, h - 6, 2, INK);
    box(ctx, d * (w / 2 + 3.5) - 1.8, -h / 2 + 3, 3.6, h - 6, 1.6, WOOD);
    box(ctx, d * (w / 2 + 3.5) - 1.8, -h / 2 + 3, 1.2, h - 6, 0.6, PALE);
  }
  bulbs(ctx, w, top, bottom);
  ctx.fillStyle = 'rgba(190, 220, 255, 0.2)';
  ctx.fill();
  ctx.save();
  bulbs(ctx, w, top, bottom);
  ctx.clip();
  const deep = (bottom - mid) * 0.9;
  // In the last seconds the sand itself lights up, not only the air around it
  const lit = `rgba(255, 255, 255, ${0.22 * glow})`;
  const sand = (from: number, to: number): void => {
    for (const paint of glow > 0 ? [tint, lit] : [tint]) { ctx.fillStyle = paint; ctx.fillRect(-w, from, w * 2, to - from); }
  };
  if (left > 0.004) {
    const surface = mid - deep * left;
    sand(surface, mid);
    disc(ctx, 0, surface, w * 0.45, 1.6, 'rgba(255, 255, 255, 0.45)');
  }
  if (left < 0.996) {
    const surface = bottom - deep * (1 - left);
    sand(surface, bottom + 1);
    // Heaped under the neck
    ctx.beginPath();
    ctx.moveTo(-w / 2, surface + 0.5);
    ctx.quadraticCurveTo(0, surface - Math.min(8, h * 0.09), w / 2, surface + 0.5);
    ctx.fillStyle = tint;
    ctx.fill();
  }
  if (flowing && left > 0.004) {
    box(ctx, -1, mid - 1, 2, bottom - mid - deep * (1 - left), 1, tint);
    for (let q = 0; q < 3; q++) disc(ctx, ((q * 5) % 3) - 1, mid + (((time * 46 + q * 11) % 24) / 24) * (bottom - mid - deep * (1 - left)), 1.4, 1.4, '#fff3d6');
  }
  ctx.restore();
  bulbs(ctx, w, top, bottom);
  ctx.strokeStyle = INK; ctx.lineWidth = 3.2; ctx.stroke();
  ctx.strokeStyle = '#cfe0f7'; ctx.lineWidth = 1.2; ctx.stroke();
  if (glow > 0) { ctx.strokeStyle = `rgba(255, 214, 130, ${glow})`; ctx.lineWidth = 2.4; ctx.stroke(); }
  for (const [from, to] of [[top + 4, mid - 10], [mid + 10, bottom - 4]] as const) box(ctx, -w / 2 + 6, from, 2.6, Math.max(2, to - from) * 0.7, 1.3, 'rgba(255, 255, 255, 0.6)');
  cap(ctx, w, -h / 2);
  cap(ctx, w, h / 2 - CAP);
  ctx.restore();
}

/**
 * The three of the shelf before a game, right of the sign where nothing is on air: a little smaller than by the board,
 * the foot of all three on one plank with their names, and under it room for what is written under the pointer. All of
 * it ends above the frame of the board.
 */
export const SHELF_GLASS = { k: 0.74, y: 84, x: { fast: 845, normal: 896, slow: 953 }, from: 828, to: 976, names: 13.5, slip: 113 } as const;
export function glassShelf(ctx: Ctx): void {
  const { from, to, y } = SHELF_GLASS;
  box(ctx, from - 2, y - 1, to - from + 4, 20, 5, INK);
  box(ctx, from, y + 1, to - from, 16, 4, WOOD);
  box(ctx, from, y + 1, to - from, 3, 1.5, PALE);
}
/** What is written under the pointer: how long each gets, on a slip of its own, one line or two. */
export function slip(ctx: Ctx, x: number, y: number, ...lines: readonly string[]): void {
  ctx.font = `700 13px ${SANS}`;
  const w = Math.max(...lines.map((text) => ctx.measureText(text).width)) + 16;
  const h = 4 + lines.length * 15;
  box(ctx, x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4, 7, INK);
  box(ctx, x - w / 2, y - h / 2, w, h, 5, '#fff8e6');
  lines.forEach((text, i) => write(ctx, text, x, y + 1 + (i - (lines.length - 1) / 2) * 15, { size: 13, fill: INK, align: 'center', weight: 700, family: SANS }));
}

/** The little bracket it stands on, with what is written on it. */
export function bracket(ctx: Ctx, x: number, y: number, w: number, name = ''): void {
  box(ctx, x - w / 2 - 2, y - 1, w + 4, 19, 5, INK);
  box(ctx, x - w / 2, y + 1, w, 15, 4, WOOD);
  box(ctx, x - w / 2, y + 1, w, 3, 1.5, PALE);
  for (const d of [-1, 1]) disc(ctx, x + d * (w / 2 - 7), y + 9, 2.4, 2.4, BRASS);
  if (name) write(ctx, name, x, y + 10, { size: 13.5, fill: '#fff8e6', align: 'center', weight: 800, family: SANS, maxWidth: w - 18 });
}

/** The seconds that are left, on its foot: large enough to be read from the corner of an eye. */
export function seconds(ctx: Ctx, x: number, y: number, left: number): void {
  box(ctx, x - 20, y - 11, 40, 22, 7, INK);
  box(ctx, x - 17.5, y - 9, 35, 18, 5, '#fff8e6');
  write(ctx, String(left), x, y + 1, { size: 18, fill: INK, align: 'center', weight: 800, family: SANS });
}
