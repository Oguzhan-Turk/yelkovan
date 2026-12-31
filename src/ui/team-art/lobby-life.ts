import { LOBBY_FUN } from '../../content/lobby-fun';
import type { Box, Point } from '../../engine';
import { TEAM } from '../../team/config';
import { LOBBY_OBJECTS, onEmblem, within } from '../../team/lobby-objects';
import type { LobbyFun } from '../../team/protocol';
import { SNACK_COLORS } from './people';

/**
 * What the things in the lobby answer to whoever stands at them (docs/game-design-faz-9.md §11.2). All
 * of it follows from where people are, for how long they have not moved, and the little that the room
 * counts (team/lobby-fun.ts). Every screen knows the same of all three, and so shows the same.
 *
 * What is said shows once, in the first seconds of a stay: nobody who just stands there is talked at.
 */

export interface Guest {
  readonly id: number;
  readonly name: string;
  readonly at: Point;
  /** Seconds since their last step; 0 while they walk, and for whoever has not taken one since they came. */
  readonly still: number;
  /** A co-worker: a body like any other, but nobody waits for one. */
  readonly bot?: boolean;
}

export interface Speech {
  readonly text: string;
  readonly age: number;
}

/** What somebody who stands still is doing with whatever is next to them. */
export interface Pastime {
  /** Where they are drawn instead: on a sofa, or close to somebody under the same umbrella. */
  readonly seat?: Point;
  readonly sitting?: 'front' | 'back';
  /** Turned to what they are busy with. */
  readonly look?: Point;
  /** Colour of the can they hold. */
  readonly snack?: string;
  readonly slice?: boolean;
  /** They hold it, for themselves and whoever stands next to them. */
  readonly umbrella?: 'alone' | 'shared';
  /** The sofa throws them up: seconds since. */
  readonly bounce?: number;
  readonly dances?: boolean;
  readonly says?: Speech;
}

export interface LobbyLife {
  readonly doing: ReadonlyMap<number, Pastime>;
  /** `at`: 0..1 along the glass, by fish. `fed`: seconds since somebody threw something in. */
  readonly fish: { readonly mood: 'free' | 'follow' | 'full' | 'shuttle' | 'hide'; readonly at: readonly number[]; readonly fed: number | null; readonly says: Speech | null };
  /** The letters of the directory have something else to say. */
  readonly board: Speech | null;
  /** Of the machine: cans on their way, each with its colour; stuck, or everything at once. */
  readonly vending: { readonly cans: readonly { readonly age: number; readonly color: string }[]; readonly stuck: number | null; readonly spill: number | null };
  /** Seconds since somebody rang, and who it was; since the cat took the bell; and whether it is gone. */
  readonly bell: { readonly rung: number; readonly by: number | null; readonly stolen: number; readonly gone: boolean };
  /** By sofa, seconds since it was full. */
  readonly creaks: readonly { readonly at: Point; readonly age: number }[];
  /** How many stand on it; `party`: seconds since the last of at least three has come, `everyone` is here. */
  readonly emblem: { readonly count: number; readonly party: number | null; readonly everyone: boolean };
  readonly slices: number;
  /** Seconds since both poufs have been taken, and the game between them goes on. */
  readonly tavla: number | null;
  /** Seconds since somebody stopped at each plant. */
  readonly plants: { readonly window: number | null; readonly door: number | null };
}

const SIT_AFTER = 0.3;
/** Where one can sit: where to stop for it, and the row of seats. `creak`: it has springs, and says so from there. */
const SOFAS: readonly { readonly sitting: 'front' | 'back'; readonly zone: Box; readonly from: number; readonly to: number; readonly y: number; readonly creak?: Point }[] = [
  { sitting: 'front', zone: LOBBY_OBJECTS.sofa.zone, from: 73.2, to: 88.8, y: 50, creak: { x: 94.8, y: 42.4 } },
  { sitting: 'back', zone: LOBBY_OBJECTS.secondSofa.zone, from: 73.8, to: 88.9, y: 67.6, creak: { x: 94.4, y: 66.4 } },
  { sitting: 'back', zone: LOBBY_OBJECTS.bench.zone, from: 41.6, to: 55.2, y: 93 },
  ...[LOBBY_OBJECTS.poufLeft, LOBBY_OBJECTS.poufRight].map(({ zone, footprint: { x, y, w, h } }) => ({ sitting: 'front' as const, zone, from: x + w / 2, to: x + w / 2, y: y + h - 0.2 })),
];
const ELBOW_ROOM = 5.3;
/** Three cushions. More will squeeze in. */
const SOFA_FULL = 3;
/** Between somebody and a sofa, or a neighbour: longer than a hiccup, shorter than a decision. */
const STOPPED = 0.12;
export const BUY = { falls: 0.7, lands: 1.1, taken: 1.5, gone: 8 } as const;
export const BELL_SHOWS = { dings: 0.45, peeks: 0.95, over: 4.2 } as const;
const FISH_COUNT = 3;
const UP: Point = { x: 0, y: -1 };
const DOWN: Point = { x: 0, y: 1 };

const tenth = (v: number): number => Math.round(v * 10) / 10;

/** Says something from `from` on for `seconds`, counted from when they stopped. */
const say = (text: string, still: number, from: number, seconds = 3): Speech | null => (still >= from && still < from + seconds ? { text, age: still - from } : null);
const speech = (says: Speech | null): Pick<Pastime, 'says'> => (says ? { says } : {});

/**
 * `present`: real players in the room, wherever they stand. `now` is the room's clock in milliseconds.
 */
export function lobbyLife(guests: readonly Guest[], { fun, present, now }: { readonly fun: LobbyFun | null; readonly present: number; readonly now: number }): LobbyLife {
  // The others are known to a tenth only. A screen must not know better about its own player, or two screens seat them differently.
  const people = guests.map((p) => ({ ...p, at: { x: tenth(p.at.x), y: tenth(p.at.y) } })).sort((a, b) => a.id - b.id);
  const doing = new Map<number, Pastime>();
  /** Whoever has stopped in there, longest first. */
  const at = (zone: Box, after = STOPPED): Guest[] => people.filter((p) => p.still > after && within(p.at, zone)).sort((a, b) => b.still - a.still || a.id - b.id);

  // The sofas, the bench and the poufs
  const creaks: { at: Point; age: number }[] = [];
  for (const { sitting, zone, from, to, y, creak } of SOFAS) {
    // Whoever stands further left sits further left; the ids settle it for two on one spot.
    // A pouf is for one
    const there = at(zone, SIT_AFTER).slice(0, from === to ? 1 : undefined);
    const row = [...there].sort((a, b) => a.at.x - b.at.x || a.id - b.id);
    const gap = Math.min(ELBOW_ROOM, (to - from) / Math.max(1, row.length - 1));
    let last = from - gap;
    const xs = row.map((p) => (last = Math.max(last + gap, Math.min(to, p.at.x))));
    let next = to + gap;
    for (let i = xs.length - 1; i >= 0; i--) xs[i] = next = Math.min(next - gap, xs[i]!);
    const newest = creak && there.length >= SOFA_FULL ? there.at(-1)! : null;
    const bounce = newest ? newest.still - SIT_AFTER : Infinity;
    row.forEach((p, i) => doing.set(p.id, { sitting, seat: { x: xs[i]!, y }, look: sitting === 'front' ? DOWN : UP, ...(p === newest && bounce < 0.5 ? { bounce } : {}) }));
    if (creak && bounce < 1.8) creaks.push({ at: creak, age: bounce });
  }

  // The two on the poufs look at each other, and play
  const [left, right] = [LOBBY_OBJECTS.poufLeft, LOBBY_OBJECTS.poufRight].map(({ zone }) => at(zone, SIT_AFTER)[0]);
  if (left) doing.set(left.id, { ...doing.get(left.id), look: { x: 0.8, y: 0.6 } });
  if (right) doing.set(right.id, { ...doing.get(right.id), look: { x: -0.8, y: 0.6 } });
  const tavla = left && right ? Math.min(left.still, right.still) - SIT_AFTER : null;

  // The machine: one gets a can, two at once get nothing, three get all of it
  const buyers = at(LOBBY_OBJECTS.vending.zone);
  const colorOf = (p: Guest): string => SNACK_COLORS[p.id % SNACK_COLORS.length]!;
  const latest = buyers.at(-1)?.still ?? 0;
  const spill = buyers.length > 2 ? latest : null;
  // Whoever had theirs in hand already keeps it, and the next one buys in peace
  const stuck = buyers.length === 2 && buyers[0]!.still - latest < BUY.taken ? latest : null;
  const cans: { age: number; color: string }[] = [];
  for (const p of buyers) {
    if (stuck !== null) doing.set(p.id, { look: UP });
    else if (spill !== null) doing.set(p.id, spill < BUY.lands ? { look: UP } : spill < BUY.gone ? { snack: colorOf(p) } : {});
    else if (p.still < BUY.taken) {
      cans.push({ age: p.still, color: colorOf(p) });
      doing.set(p.id, { look: UP });
    } else if (p.still < BUY.gone) doing.set(p.id, { snack: colorOf(p) });
  }

  // The bell, and the cat that has had enough of it
  const gone = (fun?.bell ?? 0) > now;
  const ringers = at(LOBBY_OBJECTS.bell.zone);
  const latestRing = gone ? undefined : ringers.at(-1);
  const rung = latestRing?.still ?? Infinity;
  const stolen = gone ? (now - (fun!.bell - TEAM.lobby.bell.goneMs)) / 1000 : Infinity;
  for (const [i, p] of ringers.entries()) if (p.still < BELL_SHOWS.over) doing.set(p.id, { look: UP, ...(gone && i === 0 && stolen > 4 ? speech(say(LOBBY_FUN.bell.gone, p.still, 0.4)) : {}) });

  // The directory greets one, and has a word with several
  const readers = at(LOBBY_OBJECTS.directory.zone, 0.4);
  for (const p of readers) doing.set(p.id, { look: UP });
  const board = readers.length > 1 ? say(LOBBY_FUN.board.queue, readers.at(-1)!.still, 0.4, 4)
    : readers.length === 1 ? say(LOBBY_FUN.board.hello.replace('{ad}', readers[0]!.name), readers[0]!.still, 0.5, 4.5) : null;

  // Under umbrellas, two by two
  const wet = [...at(LOBBY_OBJECTS.umbrellas.zone, 0.3), ...at(LOBBY_OBJECTS.umbrellasBehind.zone, 0.3)].sort((a, b) => b.still - a.still || a.id - b.id);
  for (let i = 0; i < wet.length; i += 2) {
    const [first, second] = [wet[i]!, wet[i + 1]];
    const says = speech(i === 0 ? say(LOBBY_FUN.umbrella.inside, first.still, 4) : null);
    if (!second) doing.set(first.id, { umbrella: 'alone', ...says });
    else {
      const side = second.at.x < first.at.x ? -1 : 1;
      doing.set(first.id, { umbrella: 'shared', seat: { x: first.at.x - side * 1.9, y: first.at.y }, look: { x: side * 0.35, y: 1 }, ...says });
      doing.set(second.id, { seat: { x: first.at.x + side * 1.9, y: first.at.y - 0.05 }, look: { x: -side * 0.35, y: 1 } });
    }
  }

  // The pizza. Who has got a slice is counted by the room.
  let told = false;
  for (const p of at(LOBBY_OBJECTS.table.zone)) {
    const has = fun?.eating.includes(p.id) === true;
    const says = has ? say(LOBBY_FUN.pizza.cold, p.still, 1.8) : fun?.slices === 0 ? say(LOBBY_FUN.pizza.gone, p.still, 0.5) : null;
    doing.set(p.id, { look: { x: 0.8, y: 0.6 }, slice: has && p.still < BUY.gone, ...(told ? {} : speech(says)) });
    told ||= says !== null;
  }

  const plantAt = (zone: Box): number | null => {
    const [p] = at(zone);
    if (!p) return null;
    doing.set(p.id, { look: { x: 0.8, y: 0.3 }, ...speech(say(LOBBY_FUN.plant.dry, p.still, 3)) });
    return p.still;
  };
  const plants = { window: plantAt(LOBBY_OBJECTS.windowPlant.zone), door: plantAt(LOBBY_OBJECTS.plant.zone) };

  const dancers = people.filter((p) => p.still > 0.4 && onEmblem(p.at));
  const party = dancers.length > 2 ? Math.min(...dancers.map((p) => p.still)) - 0.4 : null;
  if (party !== null) for (const p of dancers) doing.set(p.id, { dances: true });

  return {
    doing, creaks, board, plants, tavla, slices: fun?.slices ?? TEAM.lobby.slices, vending: { cans, stuck, spill }, bell: { rung, by: latestRing?.id ?? null, stolen, gone },
    emblem: { count: dancers.length, party, everyone: party !== null && dancers.filter((p) => !p.bot).length >= present },
    fish: fishOf(people, doing, now),
  };
}

/** They do not mind whether somebody stands or walks past: they are curious. */
function fishOf(people: readonly Guest[], doing: Map<number, Pastime>, now: number): LobbyLife['fish'] {
  const { tank, tankLeft, tankRight } = LOBBY_OBJECTS;
  const { x, w } = tank.footprint;
  const [above, left, right] = [tank.zone, tankLeft.zone, tankRight.zone].map((zone) => people.filter((p) => within(p.at, zone))) as [Guest[], Guest[], Guest[]];
  const all = [...above, ...left, ...right].sort((a, b) => a.id - b.id);
  const placeOf = (p: Guest): number => (left.includes(p) ? 0.04 : right.includes(p) ? 0.96 : Math.min(0.92, Math.max(0.08, (p.at.x - x) / w)));
  for (const p of all) if (p.still > STOPPED) doing.set(p.id, { ...doing.get(p.id), look: left.includes(p) ? { x: 1, y: 0.3 } : right.includes(p) ? { x: -1, y: 0.3 } : DOWN });
  const nobody = { fed: null, says: null };
  const stands = all.filter((p) => p.still > STOPPED);
  if (all.length === 0) return { mood: 'free', at: [], ...nobody };
  // Three pairs of eyes are too many
  if (stands.length > 2) return { mood: 'hide', at: [], fed: null, says: say(LOBBY_FUN.fish.crowd, Math.min(...stands.map((p) => p.still)), 0.4) };
  if (left.some((p) => stands.includes(p)) && right.some((p) => stands.includes(p))) {
    const turn = (now / 1000) % 2.2;
    const across = turn < 1.1 ? turn / 1.1 : 2 - turn / 1.1;
    return { mood: 'shuttle', at: Array.from({ length: FISH_COUNT }, (_, i) => Math.min(0.95, Math.max(0.05, across + (i - 1) * 0.09))), ...nobody };
  }
  const patient = [...stands].sort((a, b) => b.still - a.still || a.id - b.id)[0];
  const still = patient?.still ?? 0;
  const full = still >= 8 && still !== Infinity;
  const guest = patient && still >= 2 ? [patient] : all;
  return {
    mood: full ? 'full' : 'follow', at: Array.from({ length: FISH_COUNT }, (_, i) => placeOf(guest[i % guest.length]!)),
    fed: still >= 2 && still < 8 ? still - 2 : null, says: say(LOBBY_FUN.fish.full, still, 8),
  };
}

// --- All together ---------------------------------------------------------------------

const TOGETHER_MS = 2_000;
/** Once is funny. */
const QUIET_MS = 6_000;

/** Listens for half of the room saying the same at once. */
export class Chorus<K extends string> {
  private readonly heard: { readonly by: number; readonly k: K; readonly at: number }[] = [];
  private lastAt = -Infinity;

  /** `at`: on the room's clock, as it came with the message. True when this one makes it a chorus. */
  hear(k: K, by: number, at: number, present: number): boolean {
    this.heard.push({ by, k, at });
    while (this.heard.length > 0 && at - this.heard[0]!.at > TOGETHER_MS) this.heard.shift();
    const voices = new Set(this.heard.filter((h) => h.k === k).map((h) => h.by)).size;
    if (voices < Math.max(2, present / 2) || at - this.lastAt < QUIET_MS) return false;
    this.lastAt = at;
    return true;
  }
}
