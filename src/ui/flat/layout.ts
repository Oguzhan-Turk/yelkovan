/**
 * Where everything in the flat stands. The wide picture is a page of 1173 by 781 that is made
 * as large as the window allows; the numbers below are its own. Pure: the page puts its buttons
 * where this says, and the drawing draws there.
 */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const PAGE = { w: 1173, h: 781 } as const;
export const FLOOR = 552;
export const GLASS: Box = { x: 26, y: 54, w: 206, h: 470 };
export const SCREEN: Box = { x: 256, y: 44, w: 590, h: 332 };
export const UNIT: Box = { x: 262, y: 514, w: 578, h: 46 };
/** The record player: 96 wide, on the right end of the unit. */
export const PLAYER: Box = { x: UNIT.x + UNIT.w - 104, y: UNIT.y - 82, w: 96, h: 80 };
export const DESK = { x: 874, y: 470, w: 288 } as const;
export const PEGS: Box = { x: 876, y: 96, w: 158, h: 124 };
/** What each pressable piece covers, in the wide picture. */
export const BADGE_BOARD: Box = { x: 864, y: 84, w: 182, h: 150 };
export const RAIL: Box = { x: 1058, y: 96, w: 115, h: 104 };
export const DUCK: Box = { x: 994, y: 312, w: 34, h: 32 };
export const LAMP: Box = { x: 1108, y: 378, w: 60, h: 94 };
export const ROBOT: Box = { x: 898, y: 662, w: 58, h: 46 };
export const CAT: Box = { x: 636, y: 618, w: 58, h: 68 };
/** Whoever sits there and the sofa, as far as they are looked at. */
export const SOFA: Box = { x: 266, y: 590, w: 568, h: 190 };

/** A model is this much of its own size (110 by 158) in the wide picture. */
export const MODEL = { w: 110, h: 158, k: 0.68, x: 286, step: 92 } as const;

export interface Layout {
  readonly kind: 'wide' | 'tall';
  /** The window. */
  readonly w: number;
  readonly h: number;
  /** Where the wall ends, in pixels of the window. */
  readonly floor: number;
  /** How large the words on the screen are set, against the wide picture. */
  readonly s: number;
  readonly door: Box;
  readonly screen: Box;
  /** The models as they are drawn, one per game. */
  readonly models: readonly Box[];
  /** The top of the unit or shelf they stand on. */
  readonly unit: Box;
  readonly badges: Box;
  readonly rail: Box;
  readonly duck: Box;
  readonly sofa: Box;
  readonly cat: Box;
  /** The desk corner is left out on a narrow screen. */
  readonly robot: Box | null;
  readonly lamp: Box | null;
  /** There is no room for it on the shelf of a narrow screen. */
  readonly player: Box | null;
}

/** Where a piece of the wide picture goes: `from` is its box there, `to` its box on the screen. */
export const mapped = (from: Box, to: Box, piece: Box): Box => {
  const k = to.w / from.w;
  return { x: to.x + (piece.x - from.x) * k, y: to.y + (piece.y - from.y) * k, w: piece.w * k, h: piece.h * k };
};

/** The area a finger has: never smaller than 44 either way. */
export function reach({ x, y, w, h }: Box, least = 44): Box {
  const [width, height] = [Math.max(w, least), Math.max(h, least)];
  return { x: x - (width - w) / 2, y: y - (height - h) / 2, w: width, h: height };
}

/** `games`: how many models there are to stand on the unit. */
export function layoutOf(w: number, h: number, games: number): Layout {
  return w < h * 1.05 ? tall(w, h, games) : wide(w, h, games);
}

const clamp = (v: number, least: number, most: number): number => Math.min(most, Math.max(least, v));
/** Under the two buttons of the corner. */
const UNDER_DOCK = 64;

/**
 * A composition of its own for a screen that is higher than wide: the window and the wall of
 * hooks on top, the big screen over the full width, the models under it on a shelf, and the
 * sofa at the foot. No desk, rack or lamp.
 */
function tall(w: number, h: number, games: number): Layout {
  const pad = Math.max(8, w * 0.025);
  const gap = 8;
  let top = clamp(h * 0.21, 140, 300);
  const unitH = clamp(h * 0.15, 86, 230);
  let bottom = clamp(h * 0.135, 80, 220);
  let screenH = h - pad - top - unitH - bottom - 2 * gap;
  // A very long screen gives what the big screen does not need to the room above and below
  const spare = screenH - w * 1.1;
  if (spare > 0) {
    screenH -= spare;
    top += spare * 0.45;
    bottom += spare * 0.55;
  }
  const door = { x: pad + 8, y: pad + 10, w: Math.min(w * 0.44, top * 1.25), h: top - 26 };

  // Right of the window, under the corner: the badge board and the rail side by side
  const left = door.x + door.w + 14;
  const column = w - pad - left;
  const k = Math.min(column / 305, (pad + top - UNDER_DOCK - 4) / BADGE_BOARD.h, 1.2);
  const badges = { x: left + (column - 305 * k) / 2, y: UNDER_DOCK, w: BADGE_BOARD.w * k, h: BADGE_BOARD.h * k };
  const rail = { x: badges.x + 190 * k, y: UNDER_DOCK + 12 * k, w: RAIL.w * k, h: RAIL.h * k };

  const screen = { x: pad, y: pad + top + gap, w: w - 2 * pad, h: screenH };
  const shelfH = clamp(unitH * 0.2, 16, 40);
  const unit = { x: pad, y: screen.y + screenH + gap + unitH - shelfH, w: w - 2 * pad, h: shelfH };

  // One slot for each model, and one more for the duck
  const slot = unit.w / (games + 1);
  const m = Math.min((slot * 0.94) / MODEL.w, (unitH - shelfH - 6) / MODEL.h, 1.3);
  const models = Array.from({ length: games }, (_, i) => ({ x: unit.x + slot * (i + 0.5) - (MODEL.w * m) / 2, y: unit.y - MODEL.h * m, w: MODEL.w * m, h: MODEL.h * m }));
  const d = clamp(slot / 48, 1, 2.2);
  const duck = { x: unit.x + slot * (games + 0.5) - (DUCK.w * d) / 2, y: unit.y - DUCK.h * d, w: DUCK.w * d, h: DUCK.h * d };

  const floor = unit.y + shelfH + 6;
  const z = Math.min((w - 12) / 600, (h - floor) / 130, 1.25);
  const sofa = { x: w / 2 - (SOFA.w / 2) * z, y: h - 130 * z, w: SOFA.w * z, h: SOFA.h * z };

  return { kind: 'tall', w, h, floor, s: clamp(screen.w / SCREEN.w, 0.5, 1.2), door, screen, models, unit, badges, rail, duck, sofa, cat: mapped(SOFA, sofa, CAT), robot: null, lamp: null, player: null };
}

/** Where the wide picture stands in a window. */
export function frameOfWide(w: number, h: number): { readonly s: number; readonly ox: number; readonly oy: number } {
  const s = Math.min(w / PAGE.w, h / PAGE.h);
  return { s, ox: (w - PAGE.w * s) / 2, oy: Math.max(0, h - PAGE.h * s) * 0.35 };
}

function wide(w: number, h: number, games: number): Layout {
  const { s, ox, oy } = frameOfWide(w, h);
  const put = (b: Box): Box => ({ x: ox + b.x * s, y: oy + b.y * s, w: b.w * s, h: b.h * s });
  const models = Array.from({ length: games }, (_, i) => put({ x: MODEL.x + i * MODEL.step, y: UNIT.y - MODEL.h * MODEL.k, w: MODEL.w * MODEL.k, h: MODEL.h * MODEL.k }));
  return {
    kind: 'wide', w, h, s, floor: oy + FLOOR * s,
    door: put(GLASS), screen: put(SCREEN), models, unit: put(UNIT),
    badges: put(BADGE_BOARD), rail: put(RAIL), duck: put(DUCK), sofa: put(SOFA), cat: put(CAT), robot: put(ROBOT), lamp: put(LAMP), player: put(PLAYER),
  };
}
