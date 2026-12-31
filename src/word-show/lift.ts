import { INK } from '../ornek-salon/hall';
import { box, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';
import { BRASS } from '../yarisma/art';
import type { Rect } from '../yarisma/pieces';
import type { Client } from './model';

/**
 * The way back to the waiting room of the building: a small lift in the top right corner, where nothing else of the studio
 * ever is. When a game has ended it lights up once and its name shows.
 */
export const LIFT: Rect = { x: 1116, y: 32, w: 40, h: 46 };
/** Seconds the doors take to open before the page goes, and seconds it glows at the end of a game. */
export const DOORS = 0.45, GLOWS = 3;

/** The waiting room of the building: the main page of the game, with the same sixty-four characters. */
export const roomPage = (room: string): string => `./#oda.${room}`;
/** Whoever plays in a running game is asked before they leave; whoever only watches just goes. */
export function asksFirst(c: Client): boolean {
  const v = c.view;
  return c.room?.phase === 'game' && !!v && !v.over && v.you.role !== 'owl';
}

/** `open` 0..1: how far the doors are apart. `lit` 0..1: the lamp over them and the air around them. */
export function lift(ctx: Ctx, { x, y, w, h }: Rect, open: number, lit: number): void {
  if (lit > 0) softGlow(ctx, x + w / 2, y + h / 2, w * 1.5, [255, 207, 107], 0.75 * lit);
  box(ctx, x - 4, y - 4, w + 8, h + 7, 7, INK);
  box(ctx, x - 2, y - 2, w + 4, h + 4, 6, BRASS);
  // The lamp over the door, with its arrow: down, to the floor where we came from
  box(ctx, x + 9, y + 1, w - 18, 9, 3, INK);
  ctx.beginPath();
  ctx.moveTo(x + w / 2 - 5, y + 3);
  ctx.lineTo(x + w / 2 + 5, y + 3);
  ctx.lineTo(x + w / 2, y + 8.5);
  ctx.closePath();
  ctx.fillStyle = lit > 0.3 || open > 0 ? '#ffd873' : '#8d7a5a';
  ctx.fill();
  const [top, high, half] = [y + 12, h - 12, (w - 6) / 2];
  box(ctx, x + 2, top - 1, w - 4, high + 1, 2, INK);
  // The light inside, and the two leaves over it
  box(ctx, x + 3, top, w - 6, high, 1, '#ffe7a8');
  const leaf = half * (1 - 0.75 * open);
  for (const at of [x + 3, x + w - 3 - leaf]) {
    box(ctx, at, top, leaf, high, 1, '#6d4a30');
    box(ctx, at + 1.5, top + 3, Math.max(0, leaf - 3), high - 6, 1, '#825a3b');
  }
  if (open <= 0) box(ctx, x + w / 2 - 0.8, top, 1.6, high, 0.5, INK);
}
