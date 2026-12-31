import type { Point } from '../engine';
import type { Side } from './data';

/** Where everything in the hall is, in pixels of a laptop window; a larger window shows it `scale` times as large. */
export interface Plan {
  readonly scale: number;
  readonly w: number;
  readonly h: number;
  /** Of the first row. */
  readonly top: number;
  /** Also how wide the place of each floor at the side is. */
  readonly left: number;
  readonly tile: { readonly w: number; readonly h: number };
}
export const COLUMNS = 5;
export const ROWS = 5;
/** Height of a person, and what the character's own units have to be multiplied by for it. */
export const PERSON_PX = 80;
export const BODY = PERSON_PX / 17.7;
/** The label on the back edge of its own tile; people stand in front of it. */
export const LABEL = { top: 2, h: 30 } as const;
/** From the feet to the front edge. */
const FEET = 6;
const LAPTOP = { w: 1173, h: 781 };
/** Large windows show more hall, not only a larger one. */
const MOST = 1.35;
const SIDE = 126;

export function planHall(width: number, height: number): Plan {
  const scale = Math.min(MOST, width / LAPTOP.w, height / LAPTOP.h);
  const [w, h] = [width / scale, height / scale];
  const tile = { w: Math.min(226, (w - SIDE * 2) / COLUMNS), h: Math.min(134, Math.max(118, (h - 230) / ROWS)) };
  return { scale, w, h, tile, left: (w - tile.w * COLUMNS) / 2, top: h - tile.h * ROWS - 6 };
}
export const tileAt = (p: Plan, i: number): Point => ({ x: p.left + (i % COLUMNS) * p.tile.w, y: p.top + Math.floor(i / COLUMNS) * p.tile.h });

/** A word that is a telephone on a table: the card is the front of the table, and nothing is ever in front of it. */
export const TABLE = { w: 138, card: 27, foot: 9, back: 9 } as const;
let round = false;
export const setRound = (next: boolean): void => { round = next; };
/** The middle of the front edge of a table's top, right over its card. */
export const tableAt = (p: Plan, i: number): Point => { const t = tileAt(p, i); return { x: t.x + p.tile.w / 2, y: t.y + p.tile.h - TABLE.foot - TABLE.card }; };
/** Feet of those who walk along a row: behind its tables, and between columns in the aisles. */
export const laneAt = (p: Plan, i: number): number => tableAt(p, i).y - 8;
/** Around a table: beside the telephone first, and behind it once there are three. */
const AROUND: Readonly<Record<number, readonly number[]>> = { 1: [43], 2: [-43, 43], 3: [-46, 0, 46], 4: [-76, -34, 34, 76], 5: [-80, -40, 0, 40, 80], 6: [-88, -53, -18, 18, 53, 88] };

/** Where people stand on a tile: in one row along its front edge. */
export function slots(p: Plan, i: number, n: number, up = 0): readonly Point[] {
  if (round && n > 0) return AROUND[n]!.map((dx) => ({ x: tableAt(p, i).x + dx, y: laneAt(p, i) }));
  const at = tileAt(p, i);
  const step = n < 2 ? 0 : Math.min(46, (p.tile.w - 44) / (n - 1));
  return Array.from({ length: n }, (_, k) => ({ x: at.x + p.tile.w / 2 + (k - (n - 1) / 2) * step, y: at.y + p.tile.h - FEET - up }));
}

const middleOf = (p: Plan, side: Side): number => (side === 'up' ? p.left / 2 : p.w - p.left / 2);
const down = (p: Plan, y: number): number => p.top + (y * p.tile.h * ROWS) / 590;
/** The feet of those who sit on a floor's bench, or stand in front of it: two in each of three rows. */
export const BENCH_ROWS = [92, 182, 272] as const;
export const benchRow = (p: Plan, row: number): number => down(p, BENCH_ROWS[row]!);
export function besides(p: Plan, side: Side, n: number): readonly Point[] {
  const mid = middleOf(p, side);
  return Array.from({ length: n }, (_, k) => ({ x: mid + (k % 2 ? 27 : -27), y: benchRow(p, Math.floor(k / 2)) }));
}
/** Whoever plays has left the bench: they stand on the open floor in front of it. */
export function ready(p: Plan, side: Side, n: number): readonly Point[] {
  const mid = middleOf(p, side);
  return Array.from({ length: n }, (_, k) => ({ x: mid + (k % 2 ? 27 : -27), y: down(p, [376, 474, 572][Math.floor(k / 2)]! - (k % 2 ? 10 : 0)) }));
}
export const glassAt = (p: Plan, side: Side): Point => ({ x: middleOf(p, side), y: down(p, 352) });
export const BETS = ['ours', 'theirs', 'none', 'cat'] as const;
export type Bet = (typeof BETS)[number];
export const markAt = (p: Plan, side: Side, bet: Bet): Point => {
  const i = BETS.indexOf(bet);
  return { x: middleOf(p, side) + (i % 2 ? 30 : -30), y: down(p, i < 2 ? 440 : 562) };
};
