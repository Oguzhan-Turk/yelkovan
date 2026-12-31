import type { Station } from '../../engine';

/**
 * What a station says opens outside of the wall on its own side, so that nothing of the room is covered, and as near
 * as that allows. The two at the back wall read over the windows beside them, where nothing can be pressed.
 * The four answers do not go along: they are in one place all night, under the room in the middle of the house,
 * and a cable along the wall says which words they answer. In pixels of the page. Pure.
 */

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Field {
  readonly w: number;
  readonly h: number;
  /** Outer walls of the building, and the open room. */
  readonly house: { readonly left: number; readonly right: number };
  readonly room: { readonly left: number; readonly top: number; readonly side: number };
  /** Where the answers are (`keysOf`). */
  readonly keys: Box;
  /** Width of the column beside the building. */
  readonly column: number;
  /** `--px` of the stylesheet. */
  readonly px: number;
  /** Height of what else stands over the lamps: the list of the hidden cat. */
  readonly list?: number;
}

type Point = Pick<Box, 'x' | 'y'>;
export interface BubblePlan {
  readonly text: Box;
  /** Around all four answers: the cable ends here, for at a key it would say "this one". */
  readonly row: Box;
  /** From the words to the station, and from the words to that frame. */
  readonly line: readonly Point[];
  readonly cable: readonly Point[];
}

/** Between the wall and the bubble. */
export const OUTSIDE = 20;
/** The least between a key and anything else that can be pressed. */
export const FINGER = 44;
/** The row of the answers: high enough for a name and what it is for, so that it never has to change. */
export const KEYS = { h: 54, w: 600, low: 380 } as const;
/** Rows of the interface at the foot: the lamps and the signs, over the signs the two keys for the hands, and what has just happened. */
const FOOT = { edge: 20, row: 46, hands: 50, news: 50 } as const;
/** Under the clock, or the score. */
const HEAD = { west: 62, east: 66 } as const;
/** Between the answers and the frame around them. */
const ROW = { side: 7, over: 3 } as const;
const LOW = 500;
const TEXT = { usual: 146, wide: 126, low: 112 } as const;

/** What the column beside the building can have: enough to read in, and no more than one can read at a glance. */
export const COLUMN = { least: 200, most: 290 } as const;

/**
 * The same for every station. `house` and `base`, the basement as a row of it: as they are with our own floor open.
 * On a large window the house is a little different on every floor, and the answers are not.
 */
export function keysOf({ h, house, base, px }: Pick<Field, 'h' | 'house' | 'px'> & { readonly base: { readonly y: number; readonly h: number } }): Box {
  const low = h <= LOW;
  // In a low window the house is narrower than four names
  const w = low ? KEYS.low * px : Math.min(KEYS.w * px, house.right - house.left - 24 * px);
  const high = (low ? 44 : KEYS.h) * px;
  return { x: (house.left + house.right - w) / 2, y: Math.min(h - high - (low ? 4 : 7) * px, base.y + (base.h - high) / 2), w, h: high };
}

export function bubbleOf({ box, wall }: Pick<Station, 'box' | 'wall'>, field: Field): BubblePlan {
  const { h, house, room, keys, column, px, list = 0 } = field;
  const west = box.x < 50;
  const low = h <= LOW;
  const u = room.side / 100;
  const station = { left: room.left + box.x * u, right: room.left + (box.x + box.w) * u, y: room.top + (box.y + box.h / 2) * u };
  const near = west ? station.left : station.right;
  const x = west ? house.left - OUTSIDE * px - column : house.right + OUTSIDE * px;
  const top = (low ? 44 : west ? HEAD.west : HEAD.east) * px;
  const foot = h - (low ? 96 : FOOT.edge + FOOT.row + 8 + (west ? FOOT.hands + FOOT.news : list > 0 ? list + 10 : 0)) * px;
  let text: Box;
  if (wall === 'top') {
    const w = Math.min(300 * px, west ? near - 10 * px - x : x + column - near - 10 * px);
    const high = (low ? TEXT.low : TEXT.wide) * px;
    // The clocks of the stations below hang from about here
    text = { x: west ? near - 10 * px - w : near + 10 * px, y: Math.max(top, Math.min(station.y - high / 2, room.top + 27 * u - high)), w, h: high };
  } else {
    const high = (low ? TEXT.low : TEXT.usual) * px;
    text = { x, y: Math.max(top, Math.min(station.y - high / 2, foot - high)), w: column, h: high };
  }
  const inner = west ? text.x + text.w : text.x;
  const level = Math.min(text.y + text.h - 14 * px, Math.max(text.y + 14 * px, station.y));
  // Down the outside of the wall, and in to the row
  const wallAt = west ? house.left - (OUTSIDE / 2) * px : house.right + (OUTSIDE / 2) * px;
  const from = wall === 'top' ? { x: wallAt, y: text.y + text.h } : { x: inner, y: text.y + text.h - 16 * px };
  const middle = keys.y + keys.h / 2;
  const [side, over] = [ROW.side * px, ROW.over * px];
  const row: Box = { x: keys.x - side, y: keys.y - over, w: keys.w + side * 2, h: keys.h + over * 2 };
  return {
    text, row,
    line: [{ x: inner, y: level }, { x: near, y: wall === 'top' ? level : station.y }],
    cable: [from, { x: wallAt, y: from.y }, { x: wallAt, y: middle }, { x: west ? row.x : row.x + row.w, y: middle }],
  };
}
