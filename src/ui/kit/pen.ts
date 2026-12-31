import type { Ctx } from '../scene/paint';
import type { Pen } from './light';

/** How large the kit is against the game's drawings, and how much of it is drawn at a size. */

/** One unit of the game in units of the kit, of which a hundred reach from the feet to the top of the head. */
export const PER_UNIT = 100 / 17.4;
/** Shorter than this many pixels of the page, a figure is drawn the plain way: no cuffs, no soles, no whites in its eyes, bolder strokes. */
export const SWITCH = 120;
/** And shorter than this its face is drawn bolder still. */
export const TINY = 52;

export interface Manner {
  /** Overrides the choice by size. */
  readonly detail?: 'full' | 'plain';
  /** Pixels of the canvas in one of the page; left out, that of the screen. */
  readonly ratio?: number;
}

export const screenRatio = (): number => (globalThis as { readonly devicePixelRatio?: number }).devicePixelRatio || 1;

/** How a figure is drawn at the size the canvas is at, `units` of the kit in one of the current ones. */
export function penFor(ctx: Ctx, units: number, { detail, ratio = screenRatio() }: Manner): Pen & { readonly tall: number } {
  const { a, b, c, d } = ctx.getTransform();
  const px = Math.hypot(a, b) / units;
  const tall = (px * 100) / ratio;
  return { c: ctx, px, tall, flip: a * d - b * c < 0, plain: detail ? detail === 'plain' : tall < SWITCH, tiny: tall < TINY && detail !== 'full' };
}
/** For the other things of the kit, a cat, a mug on a table: draws in its units around the origin of the game's. */
export function inKit(ctx: Ctx, draw: (pen: Pen) => void, how: Manner = {}): void {
  const pen = penFor(ctx, PER_UNIT, how);
  ctx.save();
  ctx.scale(1 / PER_UNIT, 1 / PER_UNIT);
  draw(pen);
  ctx.restore();
}
/** Whether a person that tall on the page is drawn the plain way. */
export const isPlain = (tall: number): boolean => tall < SWITCH;
