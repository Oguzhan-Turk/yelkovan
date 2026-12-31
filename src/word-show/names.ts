import { W } from '../yarisma/art';
import { FROM_THE_MIDDLE, slotAt, type Spot } from './mixing';
import type { Client } from './model';

/**
 * Who we may be, for somebody the building does not know (docs/kelime-oyunu.md §11.4): the names lie on the board as
 * pale cards beside our own. Where each of them lies; nothing here draws.
 */
/** Where a name lies: a card of the board, or a small plate of this size. */
export interface At extends Spot { readonly plate?: { readonly w: number; readonly h: number } }
export interface NameCard { readonly n: number; readonly name: string; readonly at: At }

/**
 * A board that is still open takes no name on it: they get the strip under the shelf, between the lever and the button
 * of the invitation, as small plates. `row`: so many in one row, then there are two. `pale`: so many names at most.
 */
export const STRIP = { left: 118, right: 918, row: 13, apart: 104, pale: 5 } as const;
/** The `i`th of `n` plates of the strip. */
export function strip(i: number, n: number): At {
  const rows = n > STRIP.row ? 2 : 1;
  const per = Math.ceil(n / rows);
  const row = Math.floor(i / per);
  const apart = Math.min(STRIP.apart, (STRIP.right - STRIP.left) / per);
  const wide = per * apart;
  // In the middle of the picture while it fits there, else in the middle of what is free
  const middle = wide / 2 <= Math.min(W / 2 - STRIP.left, STRIP.right - W / 2) ? W / 2 : (STRIP.left + STRIP.right) / 2;
  const many = row === rows - 1 ? n - per * row : per;
  const h = rows === 1 ? 34 : 21;
  return { x: middle + (i - per * row - (many - 1) / 2) * apart, y: rows === 1 ? 757 : 746 + row * 23, k: h / 63, plate: { w: apart - 6, h } };
}
/** Those who stand, ours among them, take the middle of the strip; the `shown` names lie to both sides. */
export const standingUnder = (i: number, standing: number, shown: number): At => strip(Math.floor(shown / 2) + i, shown + standing);

export function nameCards(names: Client['names'], where: { readonly seated: boolean; readonly board: boolean; readonly standing: number }): readonly NameCard[] {
  if (!names || names.claimed !== undefined || where.seated) return [];
  // Whoever was here last comes first, from the server
  if (where.board) {
    const rows = names.rows.slice(0, STRIP.pale);
    const left = Math.floor(rows.length / 2);
    return rows.map(([n, name], i) => ({ n, name, at: strip(i < left ? i : i + where.standing, rows.length + where.standing) }));
  }
  // On the empty board: in the places after those who stand there, from the middle out
  return names.rows.slice(0, Math.max(0, FROM_THE_MIDDLE.length - where.standing)).map(([n, name], i) => ({ n, name, at: slotAt(FROM_THE_MIDDLE[where.standing + i]!) }));
}
