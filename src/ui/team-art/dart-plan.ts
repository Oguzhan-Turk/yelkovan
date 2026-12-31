import type { Point } from '../../engine';

/** Where everybody stands on the roof while the darts fly (team/roof.ts), whatever the window looks like. Pure. */
export interface DartPlan {
  /** Pixels to a unit. The picture is as high as it takes to fill the window, 1600 units wide at most. */
  readonly k: number;
  readonly left: number;
  readonly w: number;
  readonly h: number;
  readonly horizon: number;
  /** The railing. */
  readonly far: number;
  /** The foot of the clock tower, and units to one of its own (town.ts). */
  readonly tower: Point & { readonly size: number };
  /** Feet, in the order in which they came. */
  readonly spots: readonly (Point & { readonly row: number })[];
  /** Units to one of a figure. */
  readonly size: number;
}
const WHOLE = 1600;
const TALL = 900;
const LARGEST = 12.5;
/** A figure with its darts around it, and its name under its feet, in its own units. */
const SLOT = 19.6;
const PITCH = 27.5;
const TAG = 40;
const TOWER_TALL = 72;

export function planDarts(width: number, height: number, count: number): DartPlan {
  const k = Math.max(height / TALL, width / WHOLE);
  const [w, h] = [width / k, height / k];
  // Narrow windows look where the sun comes up
  const middle = 800 + 150 * Math.min(1, Math.max(0, (1100 - w) / 700));
  const left = Math.min(WHOLE - w, Math.max(0, middle - w / 2));
  const far = Math.round(h * 0.52);
  const [top, bottom] = [far - 34, h - TAG - 18];
  const best = Array.from({ length: Math.min(6, Math.max(1, count)) }, (_, i) => i + 1).map((rows) => {
    const widest = Math.ceil(count / rows);
    const size = Math.min(LARGEST, (w - 40) / ((widest + (rows > 1 && widest * rows > count ? 0.5 : 0)) * SLOT), (bottom - top - (rows - 1) * TAG) / (rows * PITCH));
    return { rows, widest, size };
  }).reduce((a, b) => (b.size > a.size + 0.05 ? b : a));
  const { rows, widest, size } = best;
  const slot = Math.min((w - 40) / Math.max(1, widest), size * SLOT * 1.25);
  const step = rows === 1 ? 0 : Math.min((bottom - top - PITCH * size) / (rows - 1), PITCH * size * 1.12 + TAG);
  const last = rows === 1 ? Math.min(bottom, far + PITCH * size * 1.12) : bottom;
  const spots = Array.from({ length: count }, (_, i) => {
    // The first ones stand in front, where the full rows are
    const row = Math.floor(i / widest);
    const inRow = Math.min(widest, count - row * widest);
    return { x: left + w / 2 + ((i % widest) - (inRow - 1) / 2) * slot, y: last - row * step, row };
  });
  // On a phone there is a button on either side, right where the flag would be
  const above = w < 700 ? 96 : 0;
  return { k, left, w, h, horizon: Math.round(far * 0.74), far, tower: { x: left + w / 2 + (w > 700 ? -w * 0.02 : 0), y: far + 4, size: (far + 6 - above) / (TOWER_TALL + 3) }, spots, size };
}

/** What sticks to a figure: where its cup is, and where the head of the dart, in units of the figure, from its feet. */
export interface Stuck {
  readonly cup: Point;
  readonly head: Point;
}
/** Around the shoulders first, then lower, then over the hat: the face stays free. */
const ANGLES = [-150, -30, -172, -8, -128, -52, 166, 14, -108, -72, 146, 34] as const;
export function stuckAt(slot: number): Stuck {
  const ring = Math.floor(slot / ANGLES.length);
  const a = ((ANGLES[slot % ANGLES.length]! + ring * 11) * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const out = 1 + ring * 0.24;
  return { cup: { x: c * 4.4, y: -9.4 + s * 9.6 }, head: { x: c * 7.9 * out, y: -9.8 + s * 14 * out } };
}
/** Everybody's dart keeps its place while it sticks where it is; a new one takes the first that is free. */
export function slotsOf(darts: readonly (readonly [by: number, at: number])[], before: ReadonlyMap<number, { readonly at: number; readonly slot: number }>): Map<number, { readonly at: number; readonly slot: number }> {
  const next = new Map<number, { readonly at: number; readonly slot: number }>();
  for (const [by, at] of darts) if (before.get(by)?.at === at) next.set(by, before.get(by)!);
  for (const [by, at] of darts) {
    if (next.has(by)) continue;
    const taken = new Set([...next.values()].filter((d) => d.at === at).map((d) => d.slot));
    let slot = 0;
    while (taken.has(slot)) slot += 1;
    next.set(by, { at, slot });
  }
  return next;
}
