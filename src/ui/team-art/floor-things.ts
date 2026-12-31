import { distance, type Point, type Station } from '../../engine';
import type { Goods } from '../../team/protocol';
import { CLOCK_HOOK, LOOT, LOOT_SPOTS, SHELVES, SUPPLIES, TOOL_SPOTS, isLoot, isSupply, spotOf, type Loot, type Supply, type Thing, type Tool } from '../../team/things';
import { box, clamp01, disc, fade, type Ctx } from '../scene/paint';
import { TEAM } from '../../team/config';
import type { Prop } from './people';
import { drawCrate, drawCup, drawFuseBox, drawGlint, drawMissing, drawShape, drawThing, drawToolPlace, padlock } from './things-art';

/** Where the things of a floor (team/things.ts) are seen, beside the spots where people stand for them, and how a finger means them. */

/** Lower middle of each, in the picture; clear of the clocks and badges over the stations, which are in front of everything. The lamp is the one next to the entrance: it has been there all along. */
const CRATES: Readonly<Record<Supply, Point>> = { spare: { x: 28.6, y: 88.4 }, toner: { x: 71.8, y: 61.6 }, cable: { x: 28.4, y: 61.6 } };
const VALUABLES: Readonly<Record<Loot, Point>> = { cup: { x: 67.6, y: 91.5 }, file: { x: 20.6, y: 31.4 }, flower: { x: 78.6, y: 87.4 }, lamp: { x: 82.4, y: 28 } };
const TOOLS_AT: Readonly<Record<Tool, Point>> = {
  megaphone: { x: 54.6, y: 70.4 }, fuse: { x: 42.4, y: 32.6 }, thermos: { x: 33.6, y: 76.4 }, lock: { x: 40.4, y: 66.4 }, chair: { x: 58.4, y: 64.4 }, clock: { x: 31.8, y: 44.4 },
};
/** Against the figures, which are drawn at two thirds. */
const [CRATE, THING, TOOL, FUSE] = [0.82, 0.72, 0.74, 0.52];
/** What is held in front of the body, and the thing on its own way from hand to hand. */
export const IN_HAND = 0.72;
/** A finger needs this much around the middle of a thing. */
const NEAR = { x: 5.4, y: 6.2 } as const;

export const placeOf = (thing: Loot | Tool): Point => (isLoot(thing) ? VALUABLES[thing] : TOOLS_AT[thing]);
export const crateOf = (kind: Supply): Point => CRATES[kind];

/** The hole in a station, in the shape of what is missing: lower middle of the holder. */
export const holderOf = ({ box: b, wall }: Station): Point => ({ x: b.x + b.w / 2, y: b.y + b.h * (wall === 'top' ? 0.66 : 0.74) });
export const HOLDER = 0.8;

export interface ThingsLook {
  readonly goods: Goods | null;
  /** Kinds that something rings for, and the one we stand in front of an alarm without. */
  readonly asked: ReadonlySet<Supply>;
  readonly missing: Supply | null;
  /** In our own hands. */
  readonly hands: Thing | null;
  /** 1 while nobody has shown yet that they know what these are for; less from then on. */
  readonly fresh: number;
  /** 0..1 of the time it takes to pull the spare fuse. */
  readonly pulled: number;
  readonly dark: boolean;
  /** We could take something that is not ours. */
  readonly tempted: boolean;
  /** On the room's clock. */
  readonly now: number;
  /** How far something is shaken out of its place just now, because it has refused somebody. */
  readonly shake?: (thing: Thing) => number;
  /** 0..1: how far it has come out for whoever stands there and waits for it. */
  readonly risen?: (thing: Thing) => number;
  /** We are the hidden cat, and there are mugs to knock over. */
  readonly mugs?: boolean;
}

/** Whether a tool can be had where it stands. One that does its work somewhere else tonight has left its place, whatever the list says. */
export const stands = ({ tool, at: where }: Goods['tools'][number], { locked: on, hung }: Goods, now: number): boolean =>
  where === 'home' && !(tool === 'lock' && on !== null) && !(tool === 'clock' && hung > now);

/** How much a crate asks to be opened. */
export const glintOf = (kind: Supply, { asked, missing, hands, fresh }: Pick<ThingsLook, 'asked' | 'missing' | 'hands' | 'fresh'>): number =>
  hands !== null && !isSupply(hands) ? 0 : hands !== null && missing !== kind ? 0 : missing === kind ? 1 : asked.has(kind) ? 0.35 + 0.5 * fresh : 0;

/** Everything that stands on the floor, to be sorted in with the people. */
export function thingProps(look: ThingsLook, time: number): readonly Prop[] {
  const { goods, shake = () => 0, risen = () => 0, mugs = false } = look;
  if (!goods) return [];
  const props: Prop[] = SUPPLIES.map((kind) => at(CRATES[kind], 6, (ctx) => {
    const spot = CRATES[kind];
    const up = risen(kind);
    // It comes up out of its box, and is only ours when it is out
    if (up > 0) drawThing(ctx, kind, { x: spot.x, y: spot.y - 3 - 6 * up }, THING, time);
    drawCrate(ctx, kind, { x: spot.x + shake(kind), y: spot.y }, CRATE, time);
    drawGlint(ctx, CRATES[kind], 8, time, glintOf(kind, look));
  }));
  for (const { id, thing, x, y, cold } of goods.loose) {
    props.push(at({ x, y }, 5, (ctx) => {
      disc(ctx, x, y + 0.2, 3.4, 1.1, 'rgba(5, 8, 18, 0.45)');
      const spot = { x: x + shake(thing), y: y - 3 * risen(thing) };
      if (cold === undefined) drawThing(ctx, thing, spot, THING, time);
      else drawCup(ctx, spot, THING, clamp01((cold - look.now) / TEAM.things.warmMs), time + id);
      if (thing === 'coffee' && mugs) drawGlint(ctx, { x, y }, 5, time, 0.6);
      if (isSupply(thing)) drawGlint(ctx, { x, y }, 6, time + id, look.hands === null ? Math.max(0.3, glintOf(thing, look)) : 0);
    }));
  }
  for (const thing of LOOT) {
    if (thing === 'lamp' && !goods.gone.includes(thing) && goods.locked !== thing && look.hands !== 'lock') continue;
    const spot = VALUABLES[thing];
    props.push(at(spot, 5, (ctx) => {
      if (thing === 'cup') stool(ctx, spot);
      if (goods.gone.includes(thing) || look.hands === thing) drawMissing(ctx, thing, spot, thing === 'lamp' ? 1.5 : THING);
      else if (thing !== 'lamp') drawThing(ctx, thing, { x: spot.x + shake(thing), y: spot.y - 3 * risen(thing) }, THING, time);
      if (thing === 'cup' && mugs && !goods.gone.includes(thing)) drawGlint(ctx, spot, 5, time, 0.6);
      locked(ctx, look, thing, spot);
    }));
  }
  for (const kept of goods.tools) {
    const { tool, at: where, cups, used } = kept;
    const here = stands(kept, goods, look.now);
    const spot = TOOLS_AT[tool];
    props.push(at(spot, 6, (ctx) => {
      if (where === 'away' && goods.gone.includes(tool)) return drawMissing(ctx, tool, spot, TOOL);
      if (tool === 'fuse') drawFuseBox(ctx, { x: spot.x + shake(tool) * 0.6, y: spot.y }, FUSE, { used: used === true, needed: look.dark && !used, pulled: look.pulled }, time);
      else drawToolPlace(ctx, tool, { x: spot.x + shake(tool), y: spot.y - 2.4 * risen(tool) }, TOOL, { here, cups }, time);
      if (look.dark || !here) return;
      locked(ctx, look, tool, spot);
    }));
  }
  return props;
}

const at = (spot: Point, half: number, draw: (ctx: Ctx) => void): Prop => ({ y: spot.y, draw, covers: { x: spot.x - half, y: spot.y - 11, w: half * 2, h: 12 } });

function stool(ctx: Ctx, { x, y }: Point): void {
  disc(ctx, x, y + 5.2, 4.2, 1.2, 'rgba(5, 8, 18, 0.45)');
  for (const d of [-1, 1]) box(ctx, x + d * 2.6 - 0.45, y, 0.9, 5, 0.3, '#5a4036');
  box(ctx, x - 4, y - 0.3, 8, 1.7, 0.6, '#0c111c');
  box(ctx, x - 3.7, y - 0.1, 7.4, 1.2, 0.5, '#8a5f49');
}

function locked(ctx: Ctx, { goods, hands }: ThingsLook, thing: Loot | Tool, spot: Point): void {
  if (goods!.locked === thing) {
    ctx.save();
    ctx.translate(spot.x + 2.6, spot.y + 0.6);
    padlock(ctx, 0.5);
    ctx.restore();
  } else if (hands === 'lock' && thing !== 'lock') {
    // Every place it would fit on
    ctx.save();
    ctx.translate(spot.x + 2.6, spot.y + 0.6);
    fade(ctx, 0.5);
    padlock(ctx, 0.4);
    ctx.restore();
  }
}

/** Marks on the floor where what we carry belongs. */
export function drawWhereTo(ctx: Ctx, { goods, hands }: ThingsLook, time: number, calm: boolean): void {
  if (!goods || hands === null) return;
  const beat = calm ? 0.7 : 0.5 + 0.5 * Math.sin(time * 4);
  if (hands === 'clock') {
    ring(ctx, CLOCK_HOOK, 0.35 + 0.5 * beat, '#ffd98a');
    drawShape(ctx, 'clock', { x: CLOCK_HOOK.x, y: CLOCK_HOOK.y + 0.6 }, 0.55, '#ffd98a', 0.3 + 0.4 * beat);
  }
}
function ring(ctx: Ctx, { x, y }: Point, alpha: number, color: string): void {
  ctx.save();
  fade(ctx, alpha);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(x, y, 5.2, 2.1, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export interface Spot {
  /** Where to stand. */
  readonly front: Point;
  readonly thing: Thing;
}

/** What a finger at this point means to fetch, use or take; null when it means nothing of all this. */
export function spotAt(point: Point, { goods, hands, tempted, now }: Pick<ThingsLook, 'goods' | 'hands' | 'tempted' | 'now'>): Spot | null {
  if (!goods) return null;
  const found: { readonly spot: Spot; readonly away: number }[] = [];
  const add = (thing: Thing, seen: Point, front: Point): void => {
    const [dx, dy] = [Math.abs(point.x - seen.x) / NEAR.x, Math.abs(point.y - (seen.y - 3)) / NEAR.y];
    if (dx <= 1 && dy <= 1) found.push({ spot: { front, thing }, away: Math.hypot(dx, dy) });
  };
  for (const kind of SUPPLIES) add(kind, CRATES[kind], SHELVES[kind]);
  for (const { thing, x, y } of goods.loose) add(thing, { x, y }, { x, y });
  // Back to its place with what we carry, too
  for (const kept of goods.tools) if (kept.tool === hands || stands(kept, goods, now)) add(kept.tool, TOOLS_AT[kept.tool], TOOL_SPOTS[kept.tool]);
  // Of no use to those who live here, unless they have a lock for it
  if (tempted || hands === 'lock') for (const thing of LOOT) if (!goods.gone.includes(thing)) add(thing, VALUABLES[thing], LOOT_SPOTS[thing]);
  if (hands === 'clock' && Math.abs(point.x - CLOCK_HOOK.x) < 9 && (Math.abs(point.y - CLOCK_HOOK.y) < 5)) found.push({ spot: { front: CLOCK_HOOK, thing: 'clock' }, away: 0.5 });
  return found.sort((a, b) => a.away - b.away)[0]?.spot ?? null;
}

/** Whom, standing there, somebody with bad manners could rob of something; `null` when nothing is in reach. */
export function lootNear(point: Point, goods: Goods, reach: number): Loot | Tool | null {
  const there = [...LOOT, ...goods.tools.filter((t) => t.at === 'home' && !t.used).map((t) => t.tool)];
  return there.find((thing) => thing !== goods.locked && !goods.gone.includes(thing) && distance(point, spotOf(thing)) <= reach) ?? null;
}

/** 0..1 of the time somebody has to stand still, from when they stopped. */
export const shareOf = (still: number, needed: number): number => clamp01(still / needed);
