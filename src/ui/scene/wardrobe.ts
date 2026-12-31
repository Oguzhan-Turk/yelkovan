import type { Point } from '../../engine';
import type { PartOf, Wear } from '../../meta/wardrobe';
import type { Features } from './features';
import { clamp01, disc, mix, type Ctx } from './paint';

/**
 * What there is to wear, for every figure of the game: the developer of the office, the keeper of the
 * lighthouse and the whole team. The kit draws it (`ui/kit`). Units are those of the character, about 17 tall.
 */

/** What a figure has on, as the drawings want it. */
export interface Dress {
  /** Hex colour of the hoodie; the scarf of the keeper. */
  readonly hoodie: string;
  readonly wear?: Wear;
  /** A face and hair of their own; without it, those of the game's character. */
  readonly features?: Features;
  /** A small thing to wear that belongs to them, over what `wear` says; without it, the one that comes with a name. */
  readonly extra?: { readonly kind: Accessory; readonly color: string };
}

/** Only that of somebody, out of all there is to know about them. */
export const outfitOf = ({ hoodie, wear, features, extra }: Dress): Dress => ({ hoodie, ...(wear && { wear }), ...(features && { features }), ...(extra && { extra }) });

export const ACCESSORIES = ['none', 'beanie', 'scarf', 'mask', 'party', 'glasses', 'headband', 'sprout', 'note', 'bow'] as const;
export type Accessory = (typeof ACCESSORIES)[number];

const INK = '#221a24';

// --- On the head -----------------------------------------------------------------

/** Reaches so far above the head that a name over it has to make room. */
export const isTall = (kind: PartOf<'head'> | null | undefined): boolean => kind === 'party' || kind === 'crown';

/** From the feet to the top of the tallest hats, in the thicker of the two hoods. */
const HIGHEST = { party: 24.4, others: 22.4 } as const;

/** Draws somebody at `at` a little smaller where what they have on the head would not fit under the edge of the picture. */
export function withHeadroom(ctx: Ctx, at: Point, { wear }: Dress, draw: () => void): void {
  const scale = Math.min(1, (at.y - 0.7) / (wear?.head === 'party' ? HIGHEST.party : HIGHEST.others));
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  ctx.translate(-at.x, -at.y);
  draw();
  ctx.restore();
}

// --- At the feet -----------------------------------------------------------------

/**
 * `away` 0..1: it turns its back on somebody, and its eyes go round the edge with it. `load` 0..1: somebody sits on
 * it, and it looks out from under them.
 */
export function drawRobot(ctx: Ctx, x: number, y: number, look: number, shut = 0, { away = 0, load = 0 }: { readonly away?: number; readonly load?: number } = {}): void {
  disc(ctx, x, y + 0.6, 2.8, 1.3, 'rgba(5, 8, 18, 0.45)');
  disc(ctx, x, y, 2.7, 1.6, '#39435f');
  disc(ctx, x, y - 0.5, 2.6, 1.5, '#dfe5f2');
  disc(ctx, x, y - 0.6, 1.4, 0.7, '#b4c0d6');
  const eyes = y - 1.5 + load * 1.35;
  for (const d of [-0.7, 0.7]) {
    const open = 1 - shut * 0.85;
    // Round to the far side, where they are narrow, and then out of sight
    const wide = Math.max(0, 1 - away * 1.25);
    if (wide === 0) continue;
    const at = x + d * wide + away * 2;
    disc(ctx, at, eyes, 0.6 * wide, 0.65 * open, '#ffffff');
    disc(ctx, at + look * wide, eyes + 0.1, 0.28 * wide, 0.32 * open, INK);
  }
}

/** Looks to the right for a `dir` of 1. */
export function gull(ctx: Ctx, x: number, y: number, s: number, dir: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * s, s);
  ctx.strokeStyle = '#e2944a';
  ctx.lineWidth = 0.25;
  ctx.beginPath();
  ctx.moveTo(-0.3, -0.7);
  ctx.lineTo(-0.3, 0);
  ctx.moveTo(0.4, -0.7);
  ctx.lineTo(0.4, 0);
  ctx.stroke();
  disc(ctx, 0, -1.6, 1.7, 1, '#f5f7fa');
  ctx.fillStyle = '#93a0b4';
  ctx.beginPath();
  ctx.moveTo(1, -2.2);
  ctx.quadraticCurveTo(-1, -2.6, -2.7, -1.3);
  ctx.quadraticCurveTo(-0.6, -0.8, 1, -2.2);
  ctx.fill();
  disc(ctx, 1.4, -2.7, 0.75, 0.7, '#ffffff');
  disc(ctx, 1.65, -2.8, 0.14, 0.16, '#1c2233');
  ctx.fillStyle = '#f0a43c';
  ctx.beginPath();
  ctx.moveTo(2, -2.9);
  ctx.lineTo(3, -2.5);
  ctx.lineTo(2, -2.4);
  ctx.fill();
  ctx.restore();
}

/** How far from the feet the pal keeps. */
const NEAR = 6.4;

/** Where it is for somebody who looks that way: behind while they walk, at their right hand while they stand. */
export function palSpot({ x: fx }: Point): Point {
  // It runs around behind the feet once somebody has really turned to the left, not for a glance
  const x = mix(-NEAR, NEAR, clamp01((-fx - 0.35) / 0.5));
  return { x, y: 0.7 - 2.6 * clamp01(1 - Math.abs(x) / 5) };
}

/** Whether the pal belongs behind the legs of its person right now. */
export const isPalBehind = (facing: Point): boolean => palSpot(facing).y < 0;
