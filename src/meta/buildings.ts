import { isObject, toList } from './saved';
import { weekOf } from './team-record';

/** A building of the team mode that this player has been in. */
export interface KnownBuilding {
  /** As in its link. */
  readonly id: string;
  readonly name: string;
  /** Number of the last week it was played in, as far as this player knows. */
  readonly week: number | null;
  /** When the player was last in there, as a moment (see `momentOf`). Missing in older records, where only the week tells. */
  readonly seen?: number;
}

/** A building that was taken off the list, so that an older record does not put it back. */
export interface LeftBuilding {
  readonly id: string;
  readonly at: number;
}

export interface Buildings {
  /** The latest last. */
  readonly buildings: readonly KnownBuilding[];
  readonly leftBuildings: readonly LeftBuilding[];
}

export const MAX_BUILDINGS = 8;
/** Ids a player had before the one they have. */
export const MAX_FORMER_IDS = 8;
export const MAX_LEFT = 16;
const MAX_NAME = 24;

/** Moments are days with room in between: what happens on one day still has an order. */
const PER_DAY = 10_000;
const MAX_MOMENT = 1e12;
const momentOf = (day: number): number => Math.max(0, day) * PER_DAY;
const BUILDING_ID = /^[0-9a-f]{64}$/;

const roundIn = (week: number | null): number => (week === null ? 0 : momentOf(week * 7 + 1));
const lastIn = ({ week, seen = 0 }: KnownBuilding): number => Math.max(seen, roundIn(week));
/** `seen` is only written down where it says more than the week does. */
const building = (id: string, name: string, week: number | null, moment: number): KnownBuilding => ({ id, name, week, ...(moment > roundIn(week) ? { seen: moment } : {}) });
/** The last `most` of them, in the order of their moments. */
const latest = <T extends { readonly id: string }>(all: readonly T[], when: (one: T) => number, most: number): readonly T[] =>
  [...all].sort((a, b) => when(a) - when(b) || (a.id < b.id ? -1 : 1)).slice(-most);
const latestLeft = (all: readonly LeftBuilding[]): readonly LeftBuilding[] => latest(all, (b) => b.at, MAX_LEFT);

/**
 * The player is in a building: it goes to the end, where the latest is, also if it had been taken
 * off the list. `day`: a round has ended there. `today`: the day it is, if anybody knows.
 */
export function withBuilding(
  { buildings, leftBuildings }: Buildings,
  { id, name, day }: { readonly id: string; readonly name: string; readonly day?: number },
  today = day,
): Buildings {
  const known = buildings.find((b) => b.id === id);
  const left = leftBuildings.find((b) => b.id === id);
  const week = day === undefined ? (known?.week ?? null) : laterOf(known?.week ?? null, weekOf(day));
  const now = today === undefined ? 0 : momentOf(today);
  const isLatest = known !== undefined && known === buildings.at(-1);
  if (isLatest && !left && known.name === name && known.week === week && lastIn(known) >= now) return { buildings, leftBuildings };
  const others = buildings.filter((b) => b !== known);
  const seen = Math.max(now, known ? lastIn(known) : 0, left ? left.at + 1 : 0, ...others.map((b) => lastIn(b) + 1));
  return {
    buildings: [...others, building(id, name, week, seen)].slice(-MAX_BUILDINGS),
    leftBuildings: left ? leftBuildings.filter((b) => b !== left) : leftBuildings,
  };
}

/** Takes a building off the list, and remembers that. */
export function withoutBuilding({ buildings, leftBuildings }: Buildings, id: string, today = 0): Buildings {
  const known = buildings.find((b) => b.id === id);
  if (!known) return { buildings, leftBuildings };
  return {
    buildings: buildings.filter((b) => b !== known),
    leftBuildings: latestLeft([...leftBuildings.filter((b) => b.id !== id), { id, at: Math.max(momentOf(today), lastIn(known)) }]),
  };
}

export const laterOf = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : Math.max(a, b));

/** One building as two records know it: the later week and moment, and the name it had at the later one. */
function sameBuilding(a: KnownBuilding, b: KnownBuilding): KnownBuilding {
  const later = lastIn(a) > lastIn(b) || (lastIn(a) === lastIn(b) && a.name >= b.name) ? a : b;
  return building(a.id, later.name, laterOf(a.week, b.week), lastIn(later));
}

/**
 * The latest of both. Whatever was taken off one list stays off, unless the player has been in
 * there again since. The same from both sides and however often.
 */
export function mergeBuildings(a: Buildings, b: Buildings): Buildings {
  const known = new Map<string, KnownBuilding>();
  for (const one of [...a.buildings, ...b.buildings]) known.set(one.id, known.has(one.id) ? sameBuilding(known.get(one.id)!, one) : one);
  const left = new Map<string, number>();
  for (const { id, at } of [...a.leftBuildings, ...b.leftBuildings]) left.set(id, Math.max(at, left.get(id) ?? 0));
  const isBack = (id: string): boolean => known.has(id) && lastIn(known.get(id)!) > (left.get(id) ?? -1);
  const buildings = latest([...known.values()].filter((one) => isBack(one.id)), lastIn, MAX_BUILDINGS);
  return { buildings, leftBuildings: latestLeft([...left].filter(([id]) => !buildings.some((one) => one.id === id)).map(([id, at]) => ({ id, at }))) };
}

const toMoment = (value: unknown): number | null => (Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= MAX_MOMENT ? Number(value) : null);

function parseKnown(value: unknown): readonly KnownBuilding[] {
  const found = new Map<string, KnownBuilding>();
  for (const item of toList(value)) {
    if (!isObject(item) || typeof item.id !== 'string' || !BUILDING_ID.test(item.id)) continue;
    const name = typeof item.name === 'string' ? [...item.name.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()].slice(0, MAX_NAME).join('') : '';
    const seen = toMoment(item.seen);
    const week = Number.isSafeInteger(item.week) && Math.abs(Number(item.week)) < 1e6 ? Number(item.week) : null;
    if (name) found.set(item.id, building(item.id, name, week, seen ?? 0));
  }
  // The order of an older record says what its weeks do not: which one the player was in last
  let last = -1;
  return [...found.values()].slice(-MAX_BUILDINGS).map((one) => {
    const inOrder = lastIn(one) > last ? one : { ...one, seen: last + 1 };
    last = lastIn(inOrder);
    return inOrder;
  });
}

export function parseBuildings(buildings: unknown, leftBuildings: unknown): Buildings {
  const left = toList(leftBuildings).flatMap((item) => {
    const at = isObject(item) ? toMoment(item.at) : null;
    return at !== null && isObject(item) && typeof item.id === 'string' && BUILDING_ID.test(item.id) ? [{ id: item.id, at }] : [];
  });
  const known = parseKnown(buildings);
  // Nothing is on both lists
  const stillLeft = new Map(left.filter(({ id }) => !known.some((b) => b.id === id)).map((one) => [one.id, one]));
  return { buildings: known, leftBuildings: latestLeft([...stillLeft.values()]) };
}

/** Secret: whoever knows it is this player, in every building. */
export const isPlayerId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
