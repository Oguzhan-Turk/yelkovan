import type { Point } from '../engine';
import type { SoundName } from '../ui/sound';
import type { Team } from '../word-game/rules';
import { W } from '../yarisma/art';
import { FILLS, type Fill } from '../yarisma/fills';
import { JAR } from '../yarisma/jars';

/**
 * Where the shelf of jars stands for the team that waits, in front of the other team's tower: red waits on the left,
 * blue on the right, where it has the shelf of the owls on one side and the loudspeaker on the other. And how it gets
 * there: the bell goes into the floor first, then the shelf rolls in on its wheels; backwards is the way out, and
 * backwards both curves draw back a little before they go.
 */
export const SHELF = { k: 0.95, y: 734, x: { red: 160, blue: 979 }, away: { red: -160, blue: W + 150 } } as const;
/** What a press takes for a jar: its slot, from the lid down to the faces under it. */
export const PRESS_JAR = { w: JAR.step * SHELF.k, up: 64, down: 34 } as const;
/** Seconds in and out; the share of them in which the bell moves; how far down it has to go to be gone. */
export const SWAP = { in: 0.85, out: 0.65, bell: 0.35, deep: 110 } as const;
/** The chosen jar leaves for its booth, and only after a moment of nothing does what was in it come in. */
export const LEAVE = 0.45, QUIET = 0.5;
/** So long nobody of the team wishes before a jar hops, and how long the hop is. */
export const HOP = { after: 4, lasts: 0.5 } as const;

/** The middle of the plank under a jar, with the shelf where it stands. */
export const jarPoint = (viewer: Team, fill: Fill): Point => ({ x: SHELF.x[viewer] + (FILLS.indexOf(fill) - (FILLS.length - 1) / 2) * PRESS_JAR.w, y: SHELF.y });
/** Where the face of a wish stands: under its jar. */
export const slotOf = (viewer: Team, fill: Fill): Point => { const p = jarPoint(viewer, fill); return { x: p.x, y: p.y + 19.5 * SHELF.k }; };
export function jarUnder(viewer: Team, at: Point): Fill | null {
  return FILLS.find((fill) => { const p = jarPoint(viewer, fill); return Math.abs(at.x - p.x) < PRESS_JAR.w / 2 && at.y > p.y - PRESS_JAR.up && at.y < p.y + PRESS_JAR.down; }) ?? null;
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** A little past its mark and back. */
const beyond = (t: number): number => { const u = clamp(t) - 1; return 1 + u * u * (1.8 * u + 0.8); };
/** A little back first. */
const drawn = (t: number): number => { const u = clamp(t); return u * u * (2.2 * u - 1.2); };
/** How far down the bell is, and how far in the shelf is, `swap` of the way from the one to the other. */
export const bellDrop = (swap: number): number => drawn(swap / SWAP.bell) * SWAP.deep;
export const shelfX = (viewer: Team, swap: number): number => SHELF.away[viewer] + (SHELF.x[viewer] - SHELF.away[viewer]) * beyond((swap - SWAP.bell) / (1 - SWAP.bell));
/** A crouch, and up. */
export const hopOf = (t: number): number => { const u = clamp(t / HOP.lasts); return u < 0.2 ? -2 * Math.sin((u / 0.2) * Math.PI) : 10 * Math.sin(((u - 0.2) / 0.8) * Math.PI); };

/** What each filling sounds like as it comes in: when, after it starts. */
export const POURS: Readonly<Record<Fill, readonly (readonly [at: number, name: SoundName])[]>> = {
  water: [[0, 'plop'], [0.32, 'plop'], [0.68, 'plop']],
  popcorn: [[0, 'press'], [0.11, 'press'], [0.27, 'press'], [0.36, 'press'], [0.58, 'press']],
  balloons: [[0, 'squeak'], [0.45, 'squeak']],
  snow: [[0, 'showsNothing']],
  cats: [[0.2, 'meow']],
};
