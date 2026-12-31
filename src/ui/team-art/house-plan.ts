import { mix } from '../scene/paint';
import { ease } from './light-map';

/**
 * Where the building stands in the window and how high its parts are, in units of a room (0..100 across).
 * The room one is in is cut open and takes 100 of them downwards; everything else is a row. Pure.
 */

/** The basement, among the floors. */
export const DOWN = -1;

export interface HousePlan {
  /** Pixels of the page in a unit. */
  readonly unit: number;
  /** Middle of the building, and the pavement in front of it, in pixels of the page. */
  readonly middle: number;
  readonly street: number;
  /** Heights in units: the roof with its sign, every floor from the lowest up, the ground floor, the basement. */
  readonly roof: number;
  readonly floors: readonly number[];
  readonly lobby: number;
  readonly base: number;
  /** Which floor is cut open (`DOWN`: the basement; null: none), and how high the hole is, up to 100. */
  readonly open: number | null;
  readonly room: number;
}

export interface Taken {
  /** Pixels at the edges that belong to the interface. */
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left?: number;
}

interface Tier {
  readonly roof: number;
  /** A floor next to ours, and one further away. */
  readonly near: number;
  readonly far: number;
  /** Our own front wall, cut low, with our windows in it. */
  readonly front: number;
  readonly lobby: number;
  readonly base: number;
  /** Good enough from this many pixels in a unit on. */
  readonly from: number;
}

/**
 * From a window with room for everything down to a phone on its side. What gives way first is the roof
 * and the floors that are not ours: they end as strips of windows. The room itself never does.
 */
const TIERS: readonly Tier[] = [
  { roof: 16, near: 17, far: 8, front: 6, lobby: 7.5, base: 13, from: 4.2 },
  { roof: 9, near: 12, far: 5, front: 5, lobby: 0, base: 9, from: 3 },
  { roof: 4, near: 8, far: 4, front: 4, lobby: 0, base: 6, from: 2.7 },
  { roof: 0, near: 4, far: 3.4, front: 3, lobby: 0, base: 4, from: 0 },
];
/**
 * How large our own room is at least, where there is room for it: a person in it is `PERSON` units high, and so
 * many pixels. A floor, not a fixed size: large windows go beyond it. What a short window lacks the other floors give (docs/game-design-faz-12.md §6).
 */
export const PERSON = 13.47;
export const PERSON_PX = 80;
const TARGET = PERSON_PX / PERSON;
/** Nothing stands beside the building but what opens there: in a short window our room takes this much of its height, up to so many pixels in a unit. */
const SHARE = 0.82;
const MOST = 6.4;
/** Walls, and a little street to either side. */
export const HOUSE_W = 106;
/** Ground under the basement. */
const GROUND = 1.5;
/** From this height on a row shows who is there; below it only its windows. */
export const PEOPLED = 7.5;

const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0);

type Rows = Pick<HousePlan, 'roof' | 'floors' | 'lobby' | 'base'>;
function rowsIn(tier: Tier, floors: number, open: number): Rows {
  const rows = Array.from({ length: floors }, (_, i) => (i === open ? tier.front : open === DOWN ? Math.min(tier.near, (tier.near + tier.far) / 2) : Math.abs(i - open) === 1 ? tier.near : tier.far));
  // Whoever is in the basement has nothing under them
  return { roof: tier.roof, floors: rows, lobby: tier.lobby, base: open === DOWN ? 0 : tier.base };
}
/** The basement is where the answers appear (bubble-plan.ts): in a short window it keeps so many pixels for them. */
const KEYS_PX = 58;
const highOf = ({ roof, floors, lobby, base }: Rows): number => roof + sum(floors) + lobby + base + 100 + GROUND;
const mixRows = (a: Rows, b: Rows, t: number): Rows => ({ roof: mix(a.roof, b.roof, t), floors: a.floors.map((h, i) => mix(h, b.floors[i]!, t)), lobby: mix(a.lobby, b.lobby, t), base: mix(a.base, b.base, t) });

/**
 * With the device beside the building. Our room has at least its size (`PERSON_PX`), and the other floors are as open
 * as the rest of the height lets them; a window with room for all of it larger than that shows it larger.
 */
export function besidePlan(width: number, height: number, floors: number, open: number, taken: Taken): HousePlan {
  const [sized, whole] = [sizedPlan(width, height, floors, open, taken), openPlan(width, height, floors, open, taken)];
  return whole.unit > sized.unit ? whole : sized;
}
function sizedPlan(width: number, height: number, floors: number, open: number, taken: Taken): HousePlan {
  const { left = 0 } = taken;
  const [w, h] = [Math.max(1, width - left - taken.right), Math.max(1, height - taken.top - taken.bottom)];
  // The floor in the middle has the most beside it: by that one the house is measured, so that it stands in one
  // place and in one size, whichever of its floors we are on
  const most = open === DOWN ? DOWN : Math.floor((floors - 1) / 2);
  const wish = Math.min(Math.max(TARGET, Math.min(MOST, (SHARE * h) / 100)), w / HOUSE_W);
  const base = h > 500 && open !== DOWN ? KEYS_PX / wish : 0;
  const fit = (at: number) => TIERS.map((tier) => rowsIn(tier, floors, at)).map((rows) => ({ ...rows, base: Math.max(rows.base, base) }));
  const [worst, all] = [fit(most), fit(open)];
  const unit = Math.min(wish, h / highOf(worst.at(-1)!));
  const room = h / unit;
  const fits = worst.findIndex((rows) => highOf(rows) <= room + 1e-6);
  const nth = fits < 0 ? worst.length - 1 : fits;
  /** How much of the next better one there is room for. */
  const t = nth === 0 || fits < 0 ? 0 : (room - highOf(worst[nth]!)) / (highOf(worst[nth - 1]!) - highOf(worst[nth]!));
  const mixed = (of: readonly Rows[]): Rows => (t > 0 ? mixRows(of[nth]!, of[nth - 1]!, t) : of[nth]!);
  const spare = Math.max(0, room - highOf(mixed(worst)));
  const rows = mixed(all);
  // Under the basement there is nothing to see; over the roof there is the sky
  const street = taken.top + h - unit * (Math.min(spare / 2, 5) + GROUND + (open === DOWN ? 100 : rows.base));
  return { unit, middle: left + w / 2, street, ...rows, open, room: 100 };
}

/**
 * How much of a floor's windows is to be seen, 0..1. The wall before a floor that opens is no storey: its lights go
 * out as soon as it moves, it sinks as a bare wall, and what is left of it is the sill of the open floor.
 */
export function windowsOf({ open, room }: HousePlan, floor: number): number {
  if (open !== floor || room <= 0) return 1;
  return 1 - ease(room, 0, 3);
}
/** The sill of an open floor carries its meter, 0..1: one long bar, nothing that looks like windows. */
export const sillOf = ({ open, room }: HousePlan, floor: number): number => (open === floor ? ease(room, 60, 100) : 0);

/** So high a floor is while one looks into it, and the basement while the fuse is out. */
const OPENED = { floor: 17, base: 13 } as const;
/** What the others keep meanwhile. */
const KEPT = { roof: 0, floor: 2.6, front: 2.6, lobby: 0, base: 0 } as const;
/**
 * One floor (or `DOWN`) opens, and those on the same side of our room make place for it: our room stays where it
 * is to the pixel, and nothing leaves the window. `share`: how far it is, 0..1.
 */
export function lookInto(plan: HousePlan, level: number, share: number): HousePlan {
  const { open } = plan;
  if (share <= 0 || open === null || open === DOWN || level === open || level >= plan.floors.length) return plan;
  const above = level > open;
  const now = level === DOWN ? plan.base : plan.floors[level]!;
  const others = plan.floors.map((h, i) => (i === level || (i > open) !== above || (above && i === open) ? 0 : Math.max(0, h - (i === open ? KEPT.front : KEPT.floor))));
  const roof = above ? Math.max(0, plan.roof - KEPT.roof) : 0;
  const lobby = above ? 0 : Math.max(0, plan.lobby - KEPT.lobby);
  const base = above || level === DOWN ? 0 : Math.max(0, plan.base - KEPT.base);
  const spare = sum(others) + roof + lobby + base;
  const need = Math.max(0, (level === DOWN ? OPENED.base : OPENED.floor) - now);
  if (spare <= 0 || need === 0) return plan;
  const taken = Math.min(need, spare) * Math.min(1, share);
  const left = 1 - taken / spare;
  const under = level === DOWN ? plan.base + taken : plan.base - base * (1 - left);
  return {
    ...plan, roof: plan.roof - roof * (1 - left), lobby: plan.lobby - lobby * (1 - left), base: under,
    floors: plan.floors.map((h, i) => (i === level ? h + taken : h - others[i]! * (1 - left))), street: plan.street + (plan.base - under) * plan.unit,
  };
}

/**
 * On a phone everything one reads and presses comes up from below, over whatever is there: only our room has to
 * stay clear of that. So the room is as wide as the window lets it, and ends above `sheet`; the floors over it share what is
 * left there, and those under it go on behind the sheet, down to `taken.bottom`.
 */
export function phonePlan(width: number, height: number, floors: number, open: number, taken: Taken, sheet: number): HousePlan {
  const all = TIERS.map((tier) => rowsIn(tier, floors, open));
  const least = all.at(-1)!;
  // Everything else is over the basement, and nothing under it
  const down = open === DOWN;
  const over = ({ roof, floors: rows, lobby }: Rows): number => roof + sum(rows.filter((_, i) => i > open)) + (down ? lobby : 0);
  const under = ({ floors: rows, lobby, base }: Rows): number => (down ? GROUND : sum(rows.filter((_, i) => i <= open)) + lobby + base + GROUND);
  const clear = Math.max(1, height - taken.top - sheet);
  const unit = Math.min(width / HOUSE_W, MOST, clear / (100 + over(least)));
  /** As much of the better rows as there is room for. */
  const fit = (size: (rows: Rows) => number, room: number): Rows => {
    const fits = all.findIndex((rows) => size(rows) <= room + 1e-6);
    if (fits <= 0) return fits < 0 ? least : all[0]!;
    const [low, high] = [all[fits]!, all[fits - 1]!];
    return mixRows(low, high, (room - size(low)) / (size(high) - size(low)));
  };
  const upper = fit(over, clear / unit - 100);
  const bottom = Math.min(height - sheet, taken.top + (over(upper) + 100) * unit + Math.max(0, clear - (over(upper) + 100) * unit) / 2);
  const lower = fit(under, (height - taken.bottom - bottom) / unit);
  const rows: Rows = { roof: upper.roof, floors: least.floors.map((_, i) => (i > open ? upper : lower).floors[i]!), lobby: (down ? upper : lower).lobby, base: lower.base };
  return { unit, middle: width / 2, street: down ? bottom - 100 * unit : bottom + (under(rows) - rows.base - GROUND) * unit, ...rows, open, room: 100 };
}

/** The building around the room one is in, as large as all of it fits. */
export function openPlan(width: number, height: number, floors: number, open: number, taken: Taken): HousePlan {
  const { left = 0 } = taken;
  const [w, h] = [Math.max(1, width - left - taken.right), Math.max(1, height - taken.top - taken.bottom)];
  const widest = w / HOUSE_W;
  let plan: HousePlan | null = null;
  for (const tier of TIERS) {
    const rows = rowsIn(tier, floors, open);
    const total = highOf(rows);
    const unit = Math.min(widest, h / total);
    const spare = h - unit * total;
    const below = open === DOWN ? 100 : rows.base;
    plan = { unit, middle: left + w / 2, street: taken.top + spare / 2 + unit * (total - below - GROUND), ...rows, open, room: 100 };
    if (unit >= Math.min(tier.from, widest * 0.97)) break;
  }
  return plan!;
}

/** Street in front of the waiting room, and how much of the house is seen over it at least. */
const STREET = 2.4;
const OVER = 5;
/** On a phone on its side the room needs every pixel, and the edge of the house has to do. */
const LOW = { under: 500, over: 2.4 } as const;
/** So many pixels in a unit the waiting room has at most: a larger window shows more of the town instead. */
const LOBBY_MOST = 10.8;
/**
 * The ground floor cut open, on the street: the waiting room in the middle between what the interface takes, as
 * large as that lets it. The offices of the round to come are over it, as far as the window goes, and with their
 * roof where there is room for it. Its row in `floors` is empty: the room has no wall of its own in front.
 */
export function lobbyPlan(width: number, height: number, floors: number, taken: Taken): HousePlan {
  const { left = 0 } = taken;
  const [w, h] = [Math.max(1, width - left - taken.right), Math.max(1, height - taken.top - taken.bottom)];
  // On a phone the outermost of the walls may leave the window
  const unit = Math.min(LOBBY_MOST, w / (HOUSE_W - 1), h / ((h < LOW.under && w > h ? LOW.over : OVER) + 100 + STREET));
  const spare = h / unit - 100 - STREET;
  // The whole house, unless its floors would be slits: then it goes on past the edge of the window
  const top = Math.min(16, spare * 0.4);
  const whole = Math.min(17, (spare - top - 2) / floors);
  const [roof, near] = spare > 14 && whole >= 4 ? [top, whole] : [0, 8];
  const air = roof > 0 ? Math.max(0, (spare - roof - near * floors) / 3) : 0;
  return { unit, middle: left + w / 2, street: height - taken.bottom - (STREET + air) * unit, roof, floors: [0, ...Array.from({ length: floors }, () => near)], lobby: 0, base: 0, open: 0, room: 100 };
}

/** The whole building with all its walls, for its evening and its morning. `most`: no larger than this many pixels in a unit. */
export function closedPlan(width: number, height: number, floors: number, taken: Taken, most = Infinity): HousePlan {
  const [{ roof, near, lobby, base }] = TIERS as readonly [Tier];
  const total = roof + near * floors + lobby + base + GROUND;
  const { left = 0 } = taken;
  const [w, h] = [Math.max(1, width - left - taken.right), Math.max(1, height - taken.top - taken.bottom)];
  const unit = Math.min(most, (w * 0.94) / HOUSE_W, h / total);
  return { unit, middle: left + w / 2, street: taken.top + (h - unit * total) / 2 + unit * (total - base - GROUND), roof, floors: Array.from({ length: floors }, () => near), lobby, base, open: null, room: 0 };
}

/**
 * Beside the building stand its clock and signs on the left and its device on the right: next to it, and
 * not at the edges of the window. What a large window has left is the town's, the same on both sides.
 * Returns that rest: how far from either edge the interface begins.
 */
export function standApart(width: number, house: number, { column, panel, gap, least }: { readonly column: number; readonly panel: number; readonly gap: number; readonly least: number }): number {
  return Math.max(least, Math.floor((width - column - panel - house - 2 * gap) / 2));
}

/** Somewhere between two plans of the same building: the front wall comes down while the camera comes closer. */
export function betweenPlans(a: HousePlan, b: HousePlan, t: number): HousePlan {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const room = mix(a.room, b.room, t);
  // Our own wall goes down by as much as the hole behind it opens: what is left of it is never a second floor under the first
  const wall = (h: number, was: number): number => Math.min(was, Math.max(h, was - (room - a.room)));
  return {
    unit: mix(a.unit, b.unit, t), middle: mix(a.middle, b.middle, t), street: mix(a.street, b.street, t), roof: mix(a.roof, b.roof, t),
    floors: b.floors.map((h, i) => (i === b.open && b.room > a.room && h < (a.floors[i] ?? h) ? wall(h, a.floors[i]!) : mix(a.floors[i] ?? h, h, t))), lobby: mix(a.lobby, b.lobby, t), base: mix(a.base, b.base, t), open: b.open ?? a.open, room,
  };
}

export interface Row {
  /** Upper edge, seen from the pavement: up is negative. */
  readonly y: number;
  readonly h: number;
}

/** Every part in its place. The row of the open floor is its front wall; `room` is the hole above it. */
export function rowsOf(plan: HousePlan) {
  const floors: Row[] = [];
  let y = -plan.lobby;
  const lobby: Row = { y, h: plan.lobby };
  let room: Row = { y: 0, h: plan.room };
  plan.floors.forEach((h, i) => {
    y -= h;
    floors.push({ y, h });
    if (i !== plan.open) return;
    y -= plan.room;
    room = { y, h: plan.room };
  });
  const base: Row = { y: 0, h: plan.open === DOWN ? 0 : plan.base };
  return { floors, lobby, room, base, roof: { y: y - plan.roof, h: plan.roof } as Row, top: y, bottom: plan.open === DOWN ? plan.room : plan.base };
}

/** Upper left corner of the open room in pixels of the page, and its side. */
export function roomRect(plan: HousePlan): { readonly left: number; readonly top: number; readonly side: number } {
  return { left: plan.middle - 50 * plan.unit, top: plan.street + rowsOf(plan).room.y * plan.unit, side: 100 * plan.unit };
}

/** What a press on the building outside of the room means: a floor, `DOWN`, or nothing. */
export function levelAt(plan: HousePlan, x: number, y: number): number | null {
  const [ux, uy] = [(x - plan.middle) / plan.unit, (y - plan.street) / plan.unit];
  if (Math.abs(ux) > HOUSE_W / 2) return null;
  const { floors, room, bottom } = rowsOf(plan);
  if (uy >= 0) return uy <= bottom ? DOWN : null;
  if (plan.open !== null && uy >= room.y && uy < room.y + room.h) return plan.open;
  const found = floors.findIndex((r) => uy >= r.y && uy < r.y + r.h);
  return found < 0 ? null : found;
}
