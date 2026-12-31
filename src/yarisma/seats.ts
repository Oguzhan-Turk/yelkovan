import type { Point } from '../engine';

/**
 * Where everything in the studio stands, in pixels of the laptop window it is drawn for: the two towers, who sits where
 * in them, and what is on the floor in front of them. Nothing here draws; the towers are `stand.ts`.
 */
export type Wing = 'up' | 'down';
/** Ours stands on the left, the other on the right. */
export const TOWER = { x: { up: 106, down: 1067 } } as const;

/** Rows of a team of so many, from the back to the front; the shorter ones at the back. */
const ROWS: Readonly<Record<number, readonly number[]>> = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [2, 2, 3], 8: [2, 3, 3], 9: [3, 3, 3] };
export function seating<T>(names: readonly T[]): readonly (readonly T[])[] {
  const sizes = ROWS[names.length];
  if (!sizes) throw new Error(`no desk for ${names.length}`);
  let from = 0;
  return sizes.map((n) => names.slice(from, (from += n)));
}

/**
 * The three floors of a tower, from the back: wider, nearer and larger towards us. A small team has a low tower and uses
 * the lower ones. `half` is half the width of a desk, `feet` where somebody in its middle would stand.
 */
export const TIERS = [{ half: 84, k: 1.0, feet: 284 }, { half: 93, k: 1.06, feet: 405 }, { half: 98, k: 1.13, feet: 529 }] as const;
export const tierOf = (rows: number, row: number): number => TIERS.length - rows + row;
/** A desk is curved: this much nearer is its middle. `u`: -1 at one end, 1 at the other. */
export const BOW = 9;
export const near = (u: number): number => BOW * (1 - u * u);
/** The top of a desk is so far above the feet, and its front is so high. */
export const DESK_TOP = 27;
export const DESK_FRONT = 45;
/** As tall as somebody is from their feet to the top of what they wear, for each unit of `k`. */
export const TALL = 84;
/** How much lower the booth sits on a tower of `rows` floors: not quite what the floors differ, the first one being larger. */
export function lowered(rows: number): number {
  const first = TIERS[TIERS.length - rows]!;
  return first.feet - TIERS[0].feet - Math.round((first.k - TIERS[0].k) * TALL);
}

export interface Seat {
  /** Of their feet. */
  readonly x: number;
  readonly y: number;
  /** How large they are drawn. */
  readonly k: number;
  /** The top of the desk in front of them. */
  readonly desk: number;
}
/** The `q`th of `n` on a floor of the tower at `x`. */
export function seatAt(x: number, tier: number, q: number, n: number): Seat {
  const { half, k, feet } = TIERS[tier]!;
  const dx = (q - (n - 1) / 2) * (n > 2 ? half * 0.655 : half * 0.86);
  const bow = near(dx / half);
  return { x: x + dx, y: feet + bow - 5, k, desk: feet - DESK_TOP + bow };
}
/** Where `name` sits in the tower of their team, or nowhere. */
export function placeOf<T>(x: number, rows: readonly (readonly T[])[], name: T): Seat | null {
  const i = rows.findIndex((row) => row.includes(name));
  return i < 0 ? null : seatAt(x, tierOf(rows.length, i), rows[i]!.indexOf(name), rows[i]!.length);
}
/** Where a dart leaves their hand, and where it comes back to. */
export const handOf = (side: Wing, { x, y, k }: Seat): Point => ({ x: x + (side === 'up' ? 24 : -24), y: y - 62 * k });
/** The little stand with their darts, and the `z`th paper that says what the others think of them. */
export const rackAt = (side: Wing, { x, desk }: Seat): Point => ({ x: x + (side === 'up' ? 25 : -25), y: desk + 1 });
export const noteAt = (side: Wing, { x, desk }: Seat, z: number): Point => ({ x: x + (side === 'up' ? -1 : 1) * (21 - z * 13), y: desk + 6 + z * 2 });
/** The name on the front of their desk: `n` on that floor. */
export const plateOf = (tier: number, { x, desk }: Seat, n: number): { x: number; y: number; w: number; h: number } => {
  const w = n > 2 ? TIERS[tier]!.half * 0.6 : 64;
  return { x: x - w / 2, y: desk + 21, w, h: 20 };
};

/** The booth sits on top of a tower of three at this height; on a lower one it comes down with it. The ledge carries it. */
export const BOOTH = { y: 13, w: 178, h: 126 } as const;
export const LEDGE_Y = 179;
/** The first of the lamps of the score, in the foot of the tower. */
export const SCORE_Y = TIERS[2].feet + 28 + 34;
/** The floor of the stage: the towers stand on it, and rise out of it. */
export const FLOOR = 676;

/** What is in front of the towers: the walk to the board, the bell that ends a turn, the audience and its sign. */
export const STAGE = {
  lane: 765,
  /** How large whoever walks on it is drawn. */
  walker: 1.12,
  bell: { x: 62, y: 726 },
  /** The owls sit close to the sign, on a shelf as wide as they need; beside it there is room for the trolley. */
  owls: { at: [-226, -168, -110, 110, 168, 226], y: 706, k: 5.2 },
  shelf: { half: 250, y: 703 },
  applause: 664,
} as const;
