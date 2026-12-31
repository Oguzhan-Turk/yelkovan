import { clampToBox, distance, type Box, type Point } from '../engine';
import { TEAM } from './config';

/**
 * What lies about on a floor and can be carried (docs/game-design-faz-12.md §4, §8, §9): supplies that an
 * alarm asks for, coffee, what a guest may take, and the tools. Pure tables and rules; who stands where,
 * and for how long, is the floor's business (goods.ts).
 */

/** Each station asks for one kind, always the same, and each kind lives far from the stations that ask for it. */
export const SUPPLIES = ['spare', 'toner', 'cable'] as const;
export type Supply = (typeof SUPPLIES)[number];
/** Always there, and of some use: while one is missing something on the floor goes worse. */
export const LOOT = ['cup', 'file', 'flower', 'lamp'] as const;
export type Loot = (typeof LOOT)[number];
export const TOOLS = ['megaphone', 'fuse', 'thermos', 'lock', 'chair', 'clock'] as const;
export type Tool = (typeof TOOLS)[number];
/** `coffee`: a full cup on its way to somebody. */
export type Thing = Supply | 'coffee' | Loot | Tool;

/** By the number that travels in the flags of a dot; 0 is an empty hand. New ones go to the end. */
export const THINGS: readonly (Thing | null)[] = [null, ...SUPPLIES, 'coffee', ...LOOT, ...TOOLS];

export const isSupply = (thing: Thing | null): thing is Supply => SUPPLIES.some((s) => s === thing);
export const isLoot = (thing: Thing | null): thing is Loot => LOOT.some((l) => l === thing);
export const isTool = (thing: Thing | null): thing is Tool => TOOLS.some((t) => t === thing);

/** Where to stand to take a supply. */
export const SHELVES: Readonly<Record<Supply, Point>> = { spare: { x: 35, y: 84 }, toner: { x: 78, y: 62 }, cable: { x: 22, y: 62 } };
export const NEEDS: Readonly<Record<string, Supply>> = {
  odeme: 'spare', giris: 'spare', 'ana-sayfa': 'toner', arama: 'toner', uygulama: 'cable', bildirim: 'cable',
};

/** Where to stand to take one of these, for somebody who should not. None is where one stands for anything else. */
export const LOOT_SPOTS: Readonly<Record<Loot, Point>> = { cup: { x: 66, y: 84 }, file: { x: 23, y: 33 }, flower: { x: 74, y: 84 }, lamp: { x: 77, y: 33 } };
/** Whose alarms wait less while it is gone. The cup stops the coffee, the flower everybody's good mood (`TEAM.guest`). */
export const SLOWED: Readonly<Partial<Record<Loot, string>>> = { file: 'odeme', lamp: 'giris' };

/** Where a tool stands while nobody has it, and where to stand for it. */
export const TOOL_SPOTS: Readonly<Record<Tool, Point>> = {
  megaphone: { x: 50, y: 70 }, fuse: { x: 42, y: 34 }, thermos: { x: 38, y: 76 }, lock: { x: 36, y: 66 }, chair: { x: 64, y: 66 }, clock: { x: 36, y: 44 },
};
/** Those that are carried. The chair is sat on, the other two are used where they stand. */
export const PORTABLE: readonly Tool[] = ['thermos', 'lock', 'clock'];
/** Under the clock on the wall. */
export const CLOCK_HOOK: Point = { x: 58, y: 34 };

/** In the morning: where the three on offer stand. */
export const OFFER_SPOTS: readonly Point[] = [{ x: 34, y: 58 }, { x: 50, y: 58 }, { x: 66, y: 58 }];

/** Where a guest, or a cat who wants to blame one, stands for something. */
export const spotOf = (thing: Loot | Tool): Point => (isLoot(thing) ? LOOT_SPOTS[thing] : TOOL_SPOTS[thing]);

/** Something that was put down on the way, or fell. */
export interface Loose {
  readonly id: number;
  readonly thing: Thing;
  readonly x: number;
  readonly y: number;
  /** Of a cup: when it is cold, and gone. */
  readonly cold?: number;
}

/**
 * How fast somebody is with this in their hands, next to somebody without. `passedMs`: a colleague has just put it
 * there, this long ago. Whoever takes over a load takes the swing with it, so a chain of hands is faster than a runner.
 */
export function paceWith(thing: Thing | null, passedMs: number | null = null): number {
  if (thing === null) return 1;
  const { pace, relay } = TEAM.things;
  return isSupply(thing) && passedMs !== null && passedMs < relay.ms ? relay.pace : (pace[thing] ?? pace.usual);
}

// --- The chair --------------------------------------------------------------------------------------

/** Rolling: which way, since when, and until when it has to recover from a wall. */
export interface Roll {
  readonly dir: Point | null;
  readonly since: number;
  readonly stunned: number;
  readonly bumps: number;
}
export const STANDING: Roll = { dir: null, since: 0, stunned: 0, bumps: 0 };

/** How fast the chair goes right now. The room and the client's own walker ask the same question. */
export function chairPace({ dir, since, stunned }: Roll, now: number): number {
  const { speed, windUpMs } = TEAM.tools.chair;
  if (now < stunned) return 0;
  return dir !== null && now - since >= windUpMs ? speed : 1;
}

/** One stretch on the chair, from one point towards another. A turn costs the swing, a wall more than that. */
export function roll(state: Roll, from: Point, to: Point, box: Box, now: number): Roll {
  const far = distance(from, to);
  if (far < 0.05) return state.dir === null ? state : { ...state, dir: null };
  const dir = { x: (to.x - from.x) / far, y: (to.y - from.y) / far };
  const straight = state.dir !== null && state.dir.x * dir.x + state.dir.y * dir.y >= TEAM.tools.chair.straight;
  const next: Roll = straight ? state : { ...state, dir, since: now };
  // A client keeps itself inside the room, so what counts is where the next bit of the way would lead
  const ahead = { x: to.x + dir.x, y: to.y + dir.y };
  if (chairPace(next, now) <= 1 || distance(clampToBox(ahead, box), ahead) < 0.5) return next;
  return { dir: null, since: now, stunned: now + TEAM.tools.chair.stunMs, bumps: state.bumps + 1 };
}
