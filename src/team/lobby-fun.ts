import { distance, type Box, type Point } from '../engine';
import { TEAM } from './config';
import { LOBBY_OBJECTS, within } from './lobby-objects';
import type { LobbyFun } from './protocol';

/**
 * What the waiting room has to keep count of (docs/game-design-faz-9.md §11): who has the phone of
 * the watch, the slices in the box, and whether the cat has run off with the bell. Pure: people and the
 * time go in, the next state comes out, the very same one when nothing has happened. Clients only walk.
 */

/** A player in the lobby, as the room knows them. Neither cats, nor whoever is away or in a lift. */
export interface Walker {
  readonly id: number;
  readonly at: Point;
  readonly walking: boolean;
  /** Since when they have not moved at all. */
  readonly still: number;
  /** Has not taken a step since they came. */
  readonly fresh: boolean;
  /** A co-worker: takes the phone from others, but never picks it up. */
  readonly bot?: boolean;
}

export interface FunState extends LobbyFun {
  /** When the phone was put back last: whoever stood there already has to come again. */
  readonly backAt: number;
  /** Who has rung lately. */
  readonly rings: readonly { readonly id: number; readonly at: number }[];
  /** Who stands at the bell and has rung, and who stands at the box and has had their turn: once per stay. */
  readonly atBell: readonly number[];
  readonly atBox: readonly number[];
}

export const NEW_FUN: FunState = { pager: null, slices: TEAM.lobby.slices, eating: [], bell: 0, backAt: -1, rings: [], atBell: [], atBox: [] };

/** What everybody is told. */
export const toldOf = ({ pager, slices, eating, bell }: FunState): LobbyFun => ({ pager, slices, eating, bell });

const { zone: AT_PAGER } = LOBBY_OBJECTS.pager;
const stands = (p: Walker, zone: Box): boolean => !p.walking && !p.fresh && within(p.at, zone);
const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function stepFun(state: FunState, people: readonly Walker[], now: number): FunState {
  return stepBox(stepBell(stepPager(state, people, now), people, now), people);
}

/** How much faster than everybody else somebody may walk. */
export function hasteOf({ pager }: Pick<LobbyFun, 'pager'>, id: number, now: number): number {
  const { haste, lateHaste } = TEAM.lobby.pager;
  return pager?.by !== id ? 1 : isLate(pager, now) ? lateHaste : haste;
}
export const isLate = (pager: NonNullable<LobbyFun['pager']>, now: number): boolean => now - pager.since >= TEAM.lobby.pager.lateMs;

// --- "Nöbet kimde?" ---------------------------------------------------------------------

function stepPager(state: FunState, people: readonly Walker[], now: number): FunState {
  const { takeMs, backMs, idleMs, reach, noReturnMs, graceMs } = TEAM.lobby.pager;
  const { pager, backAt } = state;
  if (!pager) {
    const [taker] = people.filter((p) => !p.bot && stands(p, AT_PAGER) && p.still > backAt && now - p.still >= takeMs).sort((a, b) => a.still - b.still || a.id - b.id);
    return taker ? { ...state, pager: { by: taker.id, since: now, from: null } } : state;
  }
  const back = { ...state, pager: null, backAt: now };
  const holder = people.find((p) => p.id === pager.by);
  // Gone home, or a cat now
  if (!holder) return back;
  if (!holder.walking) {
    // Whoever has just picked it up stands there too, but has not come back to it
    const returned = holder.still > pager.since && within(holder.at, AT_PAGER) && now - holder.still >= backMs;
    return returned || now - Math.max(holder.still, pager.since) >= idleMs ? back : state;
  }
  // It is passed on by walking into somebody, not by standing next to them
  if (now - pager.since < graceMs) return state;
  const [touched] = people
    .filter((p) => p !== holder && distance(p.at, holder.at) <= reach && !(p.id === pager.from && now - pager.since < noReturnMs))
    .sort((a, b) => distance(a.at, holder.at) - distance(b.at, holder.at) || a.id - b.id);
  return touched ? { ...state, pager: { by: touched.id, since: now, from: holder.id } } : state;
}

// --- What is counted -----------------------------------------------------------------------

/**
 * Who is somewhere now, those of before in their order first, and who has just stopped there. Shuffling
 * one's feet is no new stay: for that one has to leave.
 */
function stay(before: readonly number[], people: readonly Walker[], zone: Box): { readonly there: readonly number[]; readonly fresh: readonly Walker[] } {
  const inside = people.filter((p) => within(p.at, zone));
  const fresh = inside.filter((p) => stands(p, zone) && !before.includes(p.id)).sort((a, b) => a.still - b.still || a.id - b.id);
  return { there: [...before.filter((id) => inside.some((p) => p.id === id)), ...fresh.map((p) => p.id)], fresh };
}

function stepBell(state: FunState, people: readonly Walker[], now: number): FunState {
  const { people: enough, withinMs, goneMs } = TEAM.lobby.bell;
  const bell = state.bell > now ? state.bell : 0;
  const { there, fresh } = stay(state.atBell, people, LOBBY_OBJECTS.bell.zone);
  if (bell === state.bell && same(there, state.atBell)) return state;
  // Nobody rings a bell that is not there
  const rings = bell ? [] : [...state.rings, ...fresh.map((p) => ({ id: p.id, at: now }))].filter((r) => now - r.at <= withinMs);
  const robbed = new Set(rings.map((r) => r.id)).size >= enough;
  return { ...state, atBell: there, rings: robbed ? [] : rings, bell: robbed ? now + goneMs : bell };
}

function stepBox(state: FunState, people: readonly Walker[]): FunState {
  const { there, fresh } = stay(state.atBox, people, LOBBY_OBJECTS.table.zone);
  if (same(there, state.atBox)) return state;
  const served = fresh.slice(0, state.slices).map((p) => p.id);
  return { ...state, atBox: there, slices: state.slices - served.length, eating: [...state.eating.filter((id) => there.includes(id)), ...served] };
}

/** In how many milliseconds time alone changes something; null when only a step can. */
export function untilFun({ pager, bell, backAt }: FunState, people: readonly Walker[], now: number): number | null {
  const { takeMs, backMs, idleMs } = TEAM.lobby.pager;
  const moments: number[] = bell > 0 ? [bell] : [];
  if (!pager) moments.push(...people.filter((p) => !p.bot && stands(p, AT_PAGER) && p.still > backAt).map((p) => p.still + takeMs));
  else {
    const holder = people.find((p) => p.id === pager.by);
    if (!holder) return 0;
    moments.push(Math.max(holder.still, pager.since) + idleMs);
    if (!holder.walking && holder.still > pager.since && within(holder.at, AT_PAGER)) moments.push(holder.still + backMs);
  }
  return moments.length === 0 ? null : Math.max(0, Math.min(...moments) - now);
}
