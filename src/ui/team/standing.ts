import { CONFIG, distance, type Point } from '../../engine';
import { OFFICE } from '../../settings/office';
import { TEAM } from '../../team/config';
import type { Goods } from '../../team/protocol';
import { CLOCK_HOOK, LOOT, PORTABLE, SHELVES, SUPPLIES, TOOL_SPOTS, isLoot, isSupply, isTool, spotOf, type Supply, type Thing, type Tool } from '../../team/things';

/**
 * What comes of standing somewhere on a floor: what we are about to pick up or to use, or why nothing will
 * come of it. The room decides all of this (goods.ts, floor.ts) and says nothing when it is a no; so this
 * reads the same places in the same order, for the picture. Pure: it knows nothing of how it is drawn.
 */

export interface Own {
  readonly at: Point;
  /** Milliseconds on this spot, 0 while walking. */
  readonly still: number;
  readonly hands: Thing | null;
  readonly riding: boolean;
  /** 0..1. */
  readonly energy: number;
  /** One of those the floor belongs to. */
  readonly athome: boolean;
}

export interface Floor {
  readonly goods: Goods;
  readonly asked: ReadonlySet<Supply>;
  readonly now: number;
  readonly dark: boolean;
  /** The machine gives something. */
  readonly brews: boolean;
  /** Whether a thing on the floor was there before we came to a stop: whoever has just put it down does not want it back. */
  readonly cameFor: (id: number) => boolean;
  /** An alarm is in front of us. */
  readonly busy: boolean;
}

/** What we get, or do, by staying, and 0..1 of how long it takes. */
export interface Picking {
  readonly thing: Thing;
  readonly share: number;
}

export function pickingUp({ at, still, hands, riding, athome }: Own, { goods, now, cameFor }: Floor): Picking | null {
  const { reach, cupReach, takeMs } = TEAM.things;
  const near = (spot: Point, within: number = reach): boolean => distance(spot, at) <= within;
  const pick = (thing: Thing): Picking => ({ thing, share: Math.min(1, still / takeMs) });
  if (hands === null) {
    const loose = goods.loose.find((l) => cameFor(l.id) && near(l, isSupply(l.thing) ? reach : cupReach) && !(isTool(l.thing) && (riding || !athome)));
    if (loose) return pick(loose.thing);
  }
  if (hands === null || isSupply(hands)) {
    const kind = SUPPLIES.find((s) => s !== hands && near(SHELVES[s]));
    if (kind) return pick(kind);
  }
  if (!athome) return null;
  const use = (thing: Thing): Picking => ({ thing, share: Math.min(1, still / TEAM.tools.useMs) });
  const kept = (tool: Tool) => goods.tools.find((t) => t.tool === tool);
  if (kept('chair') && near(TOOL_SPOTS.chair) && (riding || kept('chair')!.at === 'home')) return use('chair');
  if (hands === null) {
    const tool = goods.tools.find((t) => PORTABLE.includes(t.tool) && isThere(t.tool, goods, now) && near(TOOL_SPOTS[t.tool]));
    return tool ? use(tool.tool) : null;
  }
  if (hands === 'clock' && near(CLOCK_HOOK)) return use('clock');
  if (hands === 'lock' && lockable(at, goods) !== null) return use('lock');
  return isTool(hands) && near(TOOL_SPOTS[hands]) ? use(hands) : null;
}

export type Hindrance =
  /** Our hands are full, and this wants free ones. */
  | { readonly k: 'full'; readonly wants: Thing }
  /** The place is empty: somebody has it, or it does its work somewhere else. */
  | { readonly k: 'taken'; readonly tool: Tool; readonly by: number | null; readonly to: Point | null }
  /** A few steps more. */
  | { readonly k: 'short'; readonly thing: Supply; readonly front: Point }
  /** Nothing to do for it while the lights are on. */
  | { readonly k: 'idle'; readonly tool: Tool };

/** Somebody who only passes is not told anything. */
export const LINGER_MS = 450;
/** From here one means the box, and is not at it yet. */
const SHORT = 9.5;

/** Why nothing happens here; null where nobody would expect anything to. */
export function inTheWay(own: Own, floor: Floor): Hindrance | null {
  const { at, still, hands, energy, athome } = own;
  const { goods, now } = floor;
  if (still < LINGER_MS || pickingUp(own, floor)) return null;
  const near = (spot: Point): boolean => distance(spot, at) <= TEAM.things.reach;
  const tool = goods.tools.find((t) => near(TOOL_SPOTS[t.tool]));
  if (tool && !tool.used) {
    if (tool.tool === 'fuse' && tool.at === 'home') return floor.dark ? null : { k: 'idle', tool: 'fuse' };
    if (tool.at === 'carried' && tool.tool !== hands) return { k: 'taken', tool: tool.tool, by: tool.by ?? null, to: null };
    if (tool.tool === 'clock' && goods.hung > now) return { k: 'taken', tool: 'clock', by: null, to: CLOCK_HOOK };
    if (tool.tool === 'lock' && goods.locked !== null) return { k: 'taken', tool: 'lock', by: null, to: spotOf(goods.locked) };
    // The guests' own answer comes from the room
    if (athome && hands !== null && PORTABLE.includes(tool.tool)) return { k: 'full', wants: tool.tool };
  }
  const crate = SUPPLIES.find((s) => near(SHELVES[s]));
  if (crate && hands !== null && hands !== crate) return { k: 'full', wants: crate };
  if (floor.brews && hands !== null && energy >= CONFIG.energy.refillBelow && distance(OFFICE.room.rest.front, at) <= CONFIG.energy.restReach) return { k: 'full', wants: 'coffee' };
  if (floor.busy || (hands !== null && !isSupply(hands))) return null;
  const short = SUPPLIES.filter((s) => s !== hands && floor.asked.has(s) && (hands === null || !floor.asked.has(hands as Supply)))
    .map((thing) => ({ thing, front: SHELVES[thing], away: distance(SHELVES[thing], at) }))
    .filter(({ away }) => away <= SHORT).sort((a, b) => a.away - b.away)[0];
  return short ? { k: 'short', thing: short.thing, front: short.front } : null;
}

/** Whether a tool can be had where it stands: one that does its work somewhere else tonight has left its place, whatever the list says. */
const isThere = (tool: Tool, goods: Goods, now: number): boolean =>
  goods.tools.some((t) => t.tool === tool && t.at === 'home') && !(tool === 'lock' && goods.locked !== null) && !(tool === 'clock' && goods.hung > now);

function lockable(at: Point, goods: Goods): Thing | null {
  const there = [...LOOT.filter((l) => !goods.gone.includes(l)), ...goods.tools.filter((t) => t.at === 'home' && !t.used).map((t) => t.tool)];
  return there.find((thing) => thing !== 'lock' && distance(at, spotOf(thing)) <= TEAM.guest.reach) ?? null;
}

/** Where a part that is missing can be had quickest: in somebody's hands, on the floor, or in its box. */
export function whereIsPart(part: Supply, from: Point, goods: Goods | null, others: readonly { readonly id: number; readonly at: Point; readonly hands: Thing | null }[]): { readonly who: number } | { readonly loose: Point } | { readonly crate: Supply } {
  const all = [
    { away: distance(SHELVES[part], from), is: { crate: part } },
    ...others.filter((o) => o.hands === part).map((o) => ({ away: distance(o.at, from), is: { who: o.id } })),
    ...(goods?.loose ?? []).filter((l) => l.thing === part).map(({ x, y }) => ({ away: distance({ x, y }, from), is: { loose: { x, y } } })),
  ];
  return all.sort((a, b) => a.away - b.away)[0]!.is;
}

/** Why the one we have come to show the door does not go. */
export type Reason =
  /** They belong here. */
  | 'ours'
  /** Something is in our hands. */
  | 'full'
  /** An alarm rings right next to us: they may have come for that. */
  | 'rings'
  /** Something has just gone from hand to hand between us. */
  | 'friends'
  /** They have come to us, and not we to them: a step, and it begins. */
  | 'step';

export function whyNotOut({ guest, hands, rings, friends, cameFirst }: { readonly guest: boolean; readonly hands: Thing | null; readonly rings: boolean; readonly friends: boolean; readonly cameFirst: boolean }): Reason | null {
  if (!guest) return 'ours';
  if (hands !== null) return 'full';
  if (rings) return 'rings';
  if (friends) return 'friends';
  return cameFirst ? null : 'step';
}

export const canPutDown = (hands: Thing | null): boolean => hands !== null && !isLoot(hands);
