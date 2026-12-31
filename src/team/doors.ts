import type { Rng } from '../engine/rng';
import { shuffled } from '../engine/rng';
import { TEAM, floorsFor } from './config';

/**
 * Who plays on which floor: a standing state of the waiting room.
 * As many doors as the head count gives; a seat is a tag on the rack over a door. Pure: who has which seat and the dice
 * go in, the new seats come out. The room (room.ts) says who may do what, the picture asks here whether a click will do.
 */
export interface Seated {
  readonly id: number;
  /** Index of the door; null: nowhere yet, a grey tag. */
  readonly seat: number | null;
  readonly bot: boolean;
}
export type Seats = ReadonlyMap<number, number | null>;

/** So far apart may the fullest and the emptiest floor be, when people have chosen. */
const APART = 2;

export const countsOf = (people: readonly Pick<Seated, 'seat'>[], doors: number): number[] =>
  Array.from({ length: doors }, (_, i) => people.filter((p) => p.seat === i).length);

/** How far apart the doors end up once `loose` more people have gone to the emptiest. */
function spread(counts: readonly number[], loose: number): number {
  const filled = [...counts];
  for (let i = 0; i < loose; i++) filled[emptiest(filled)]! += 1;
  return Math.max(...filled) - Math.min(...filled);
}
const emptiest = (counts: readonly number[]): number => counts.indexOf(Math.min(...counts));

/** What happens when somebody clicks a door: nothing, or they sit there, and perhaps a co-worker gives way to `to`. */
export type Move = { readonly gives: { readonly id: number; readonly to: number } | null };
export function moveTo(people: readonly Seated[], doors: number, id: number, to: number): Move | null {
  const me = people.find((p) => p.id === id);
  if (!me || me.seat === to || to < 0 || to >= doors) return null;
  const before = countsOf(people, doors);
  const after = [...before];
  if (me.seat !== null) after[me.seat]! -= 1;
  after[to]! += 1;
  const loose = people.filter((p) => p.seat === null && p.id !== id).length;
  const apart = spread(after, loose);
  if (apart <= 1) return { gives: null };
  const bot = people.filter((p) => p.bot && p.seat === to).at(-1);
  // Nobody gives way on a floor that is not full
  if (bot && after[to]! > Math.ceil(people.length / doors)) {
    after[to]! -= 1;
    return { gives: { id: bot.id, to: me.seat ?? emptiest(after) } };
  }
  // Others may have left: whatever makes it more even than it is, is welcome
  return apart <= APART || apart < spread(before, loose + (me.seat === null ? 1 : 0)) ? { gives: null } : null;
}

/**
 * Hooks over each door: the tags, and a free one for everybody who still belongs there when all are spread evenly.
 * Never fewer than the tags that hang there.
 */
export function hooksOf(people: readonly Pick<Seated, 'seat'>[], doors: number): number[] {
  const hooks = countsOf(people, doors);
  for (let left = people.filter((p) => p.seat === null).length; left > 0; left--) hooks[emptiest(hooks)]! += 1;
  return hooks;
}

/** The door that is two short: nobody has to go, but it shows. */
export function shortDoor(people: readonly Pick<Seated, 'seat'>[], doors: number): number | null {
  const counts = hooksOf(people, doors);
  return Math.max(...counts) - Math.min(...counts) >= APART ? emptiest(counts) : null;
}

/** Whoever has no seat gets one at the emptiest door, co-workers last. */
export function dealt(people: readonly Seated[], doors: number, roll: Rng): Map<number, number> {
  const seats = new Map(people.flatMap((p) => (p.seat === null ? [] : [[p.id, p.seat] as const])));
  const counts = countsOf(people, doors);
  // Among doors that are equally empty the dice decide
  const order = shuffled(roll, counts.map((_, i) => i));
  const loose = shuffled(roll, people.filter((p) => p.seat === null));
  for (const { id } of [...loose.filter((p) => !p.bot), ...loose.filter((p) => p.bot)]) {
    const door = order.reduce((a, b) => (counts[b]! < counts[a]! ? b : a));
    counts[door]! += 1;
    seats.set(id, door);
  }
  return seats;
}

/** Somebody the lever deals. `past`: their floor in every round of this evening, one character each, the latest last. */
export interface Player extends Seated {
  readonly past: string;
}
const NONE = '-';
/** How it goes on for somebody who was not there for so many rounds. */
export const pastAfter = (past: string, missed: number): string => (past + NONE.repeat(Math.min(missed, TEAM.mix.remembers))).slice(-TEAM.mix.remembers);
export const pastWith = (past: string, floor: number | null): string => (past + (floor === null ? NONE : String(floor))).slice(-TEAM.mix.remembers);

/** In how many rounds the two were on the same floor. */
export function roundsTogether(a: string, b: string): number {
  let n = 0;
  for (let i = 1; i <= Math.min(a.length, b.length); i++) if (a.at(-i) !== NONE && a.at(-i) === b.at(-i)) n += 1;
  return n;
}

/**
 * The lever: new seats for everybody, whatever they had. The floors are as even as they can be. Real people never sit
 * alone among co-workers where that can be helped; co-workers are dealt last, onto the short floors. Of a few hundred
 * ways it takes the one in which the fewest pairs sit together again, and never the one that hangs there now.
 */
export function mixed(people: readonly Player[], doors: number, roll: Rng): Map<number, number> {
  const real = people.filter((p) => !p.bot);
  const bots = people.filter((p) => p.bot);
  const n = real.length;
  const together = real.map((a) => real.map((b) => roundsTogether(a.past, b.past)));
  const isSeated = real.every((p) => p.seat !== null);
  // Two of them on a floor at least, so with co-workers about some doors may have none of them
  const shared = bots.length === 0 ? doors : Math.max(1, Math.min(doors, Math.floor(n / 2)));
  let best: readonly number[] = [];
  let least = Infinity;
  for (let i = 0; i < TEAM.mix.tries; i++) {
    const order = shuffled(roll, Array.from({ length: doors }, (_, d) => d)).slice(0, shared);
    const seats: number[] = Array(n);
    shuffled(roll, real.map((_, k) => k)).forEach((who, k) => (seats[who] = order[k % shared]!));
    let again = 0;
    let isSamePeople = true;
    let isSameDoors = true;
    for (let a = 0; a < n; a++) {
      if (seats[a] !== real[a]!.seat) isSameDoors = false;
      for (let b = 0; b < a; b++) {
        if (seats[a] === seats[b]) again += together[a]![b]!;
        if ((seats[a] === seats[b]) !== (real[a]!.seat === real[b]!.seat)) isSamePeople = false;
      }
    }
    // The present seats, then the present company under another number, then the pairs
    const cost = (isSeated && isSameDoors ? 1e8 : 0) + (isSeated && isSamePeople ? 1e6 : 0) + again;
    if (cost < least) [best, least] = [seats, cost];
    if (cost === 0) break;
  }
  return dealt([...real.map((p, i) => ({ ...p, seat: best[i]! })), ...bots.map((p) => ({ ...p, seat: null }))], doors, roll);
}

/** When the lifts leave: everybody who is here has a floor, and nobody is alone on one because others have gone. */
export function finalSeats(people: readonly Seated[], doors: number, roll: Rng): { readonly doors: number; readonly seats: ReadonlyMap<number, number> } {
  const seats = dealt(people, doors, roll);
  // Where somebody has gone meanwhile, co-workers come over
  for (;;) {
    const counts = countsOf([...seats.values()].map((seat) => ({ seat })), doors);
    const full = counts.indexOf(Math.max(...counts));
    const bot = people.find((p) => p.bot && seats.get(p.id) === full);
    if (!bot || counts[full]! - Math.min(...counts) <= 1) break;
    seats.set(bot.id, emptiest(counts));
  }
  if (doors === 1 || Math.min(...countsOf([...seats.values()].map((seat) => ({ seat })), doors)) >= 2) return { doors, seats };
  const fewer = Math.min(doors, floorsFor(people.length));
  return { doors: fewer, seats: dealt(people.map((p) => ({ ...p, seat: null })), fewer, roll) };
}

/** Everybody has been on the floor they hang at for the last two rounds already. */
export const isStale = (people: readonly Player[]): boolean => {
  const real = people.filter((p) => !p.bot);
  return real.length > 1 && real.every(({ seat, past }) => past.length > 1 && seat !== null && past.at(-1) === String(seat) && past.at(-2) === String(seat));
};
