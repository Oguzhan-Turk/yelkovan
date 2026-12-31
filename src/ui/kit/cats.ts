import type { Point } from '../../engine';
import type { Coat } from '../scene/cat';
import type { Ctx } from '../scene/paint';
import { drawCatFromBehind, drawCrossCat, drawFish as drawKitFish, drawNappingCat, drawSittingCat, drawStretchingCat, drawWalkingCat } from './cat';
import { PER_UNIT, inKit } from './pen';

/**
 * The cats of the kit under the names and in the measures of `scene/cat.ts` and `scene/cat-poses.ts`, so that
 * they can stand in for them: the ground under it is the origin, it is about eight units tall and looks to the right.
 */

export const walkingCat = (ctx: Ctx, coat: Coat, stride: number): void => inKit(ctx, (pen) => drawWalkingCat(pen, coat, stride));
export const sittingCat = (ctx: Ctx, coat: Coat, time: number, calm: boolean): void => inKit(ctx, (pen) => drawSittingCat(pen, coat, { time, calm }));
export const nappingCat = (ctx: Ctx, coat: Coat, time: number, calm: boolean): void => inKit(ctx, (pen) => drawNappingCat(pen, coat, time, calm));

/** How far a face is turned at most, in the measures of the game. */
const TURN = 0.6;
export interface SeatOfGame {
  readonly tail?: number;
  readonly awake?: boolean;
  readonly look?: Point;
  readonly lean?: number;
  readonly mouth?: number;
  readonly paw?: Point | null;
}
export const seatedCat = (ctx: Ctx, coat: Coat, { tail = 0, awake = true, look, lean = 0, mouth = 0, paw }: SeatOfGame): void => inKit(ctx, (pen) => drawSittingCat(pen, coat, {
  wag: tail, awake, look: (look?.x ?? 0) / TURN, up: (look?.y ?? 0) / TURN, lean, mouth, paw: paw ? [paw.x * PER_UNIT, paw.y * PER_UNIT] : null,
}));
export const catFromBehind = (ctx: Ctx, coat: Coat, sway: number, lift = 0): void => inKit(ctx, (pen) => drawCatFromBehind(pen, coat, { sway, lift }));
export const stretchingCat = (ctx: Ctx, coat: Coat, far: number): void => inKit(ctx, (pen) => drawStretchingCat(pen, coat, far));
export const crossCat = (ctx: Ctx, coat: Coat, shake: number): void => inKit(ctx, (pen) => drawCrossCat(pen, coat, shake));
export const drawFish = (ctx: Ctx, x: number, y: number, turn = 0): void => inKit(ctx, (pen) => drawKitFish(pen, x * PER_UNIT, y * PER_UNIT, turn));

/** Where the eyes of a cat are that walks or sits, for when nothing else of it is seen. */
export const CAT_EYES = { walks: { x: 3.65, y: -5.25 }, sits: { x: 0.17, y: -5.95 }, apart: 0.87 } as const;
