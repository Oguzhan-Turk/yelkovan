import { distance, type Point } from '../../engine';
import { TEAM } from '../../team/config';
import { isLoot, isSupply, isTool, type Thing } from '../../team/things';

/**
 * When the picture invites somebody to do what they have not done before: hand something over, or put it
 * down. Only who stands where decides; nothing in here knows how it is drawn.
 */

export interface Someone {
  readonly id: number;
  readonly at: Point;
  readonly hands: Thing | null;
  readonly walking: boolean;
  /** 0..100. */
  readonly energy: number;
}

/** Colleagues further away than this are not asked to hold out a hand. */
const CLOSE = 30;
/** Somebody has to be so much nearer to the station than we are, or we may as well go ourselves. */
const WORTH = 6;

/** Whom what we carry would help most: whoever stands where it is missing, or else on the way there. Null: nobody. */
export function takerFor(own: { readonly at: Point; readonly hands: Thing | null }, others: readonly Someone[], lacking: readonly { readonly front: Point; readonly thing: Thing }[], reach: number): number | null {
  const { hands, at } = own;
  if (hands === null) return null;
  const near = (list: readonly Someone[]): number | null => [...list].sort((a, b) => distance(a.at, at) - distance(b.at, at))[0]?.id ?? null;
  if (hands === 'coffee') return near(others.filter((o) => o.energy < TEAM.energy.welcomeBelow * 100 && distance(o.at, at) < CLOSE));
  if (!isSupply(hands)) return null;
  const fronts = lacking.filter((l) => l.thing === hands).map((l) => l.front);
  if (fronts.length === 0 || fronts.some((front) => distance(front, at) <= reach)) return null;
  const free = others.filter((o) => o.hands === null && !o.walking);
  const there = near(free.filter((o) => fronts.some((front) => distance(front, o.at) <= reach)));
  if (there !== null) return there;
  const way = (from: Point): number => Math.min(...fronts.map((front) => distance(front, from)));
  return near(free.filter((o) => distance(o.at, at) < CLOSE && way(o.at) + WORTH < way(at)));
}

/** Who has what the station in front of us lacks, and is close by with it, while our hands are free. Null: nobody. */
export function giverFor(own: { readonly at: Point; readonly hands: Thing | null }, others: readonly Someone[], lacks: Thing | null): number | null {
  if (lacks === null || own.hands !== null) return null;
  return others.filter((o) => o.hands === lacks && distance(o.at, own.at) < CLOSE).sort((a, b) => distance(a.at, own.at) - distance(b.at, own.at))[0]?.id ?? null;
}

/** So long somebody holds a thing that nobody wants before the floor offers to take it, in milliseconds. */
export const LOITER_MS = 4_500;
const LOITER_TOOL_MS = 14_000;

/** What we hold is of no use to anybody here just now. */
export function isIdle(hands: Thing | null, heldMs: number, asked: ReadonlySet<Thing>, taker: number | null): boolean {
  if (hands === null || isLoot(hands) || asked.has(hands) || taker !== null) return false;
  // A tool is held for a while before it is used
  return heldMs >= (isTool(hands) ? LOITER_TOOL_MS : LOITER_MS);
}

/** The nearest one to give what we have to, or to take from, for whoever has no finger to point with. */
export function nearestHand(own: { readonly at: Point; readonly hands: Thing | null }, others: readonly Someone[]): number | null {
  const passable = (thing: Thing | null): boolean => thing !== null && !isLoot(thing);
  const fits = own.hands === null ? (o: Someone) => passable(o.hands) : passable(own.hands) ? (o: Someone) => o.hands === null : () => false;
  return others.filter((o) => fits(o) && distance(o.at, own.at) < CLOSE).sort((a, b) => distance(a.at, own.at) - distance(b.at, own.at))[0]?.id ?? null;
}
