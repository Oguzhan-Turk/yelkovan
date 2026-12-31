import type { Point } from '../engine';
import { createRng, shuffled } from '../engine/rng';
import type { Id, Team } from '../word-game/rules';
import { CARD, cardAt } from '../yarisma/art';
import { easeOut, smooth } from '../yarisma/pieces';

/**
 * The lever: everybody's name leaves the towers as a card, the cards change places, turn one by one to what they are,
 * and fly to their towers. Where each card is at every moment, for whoever draws it; nothing here draws. The seats are
 * the server's from the first moment on. The four decisions of docs/yonetmen.md:
 *
 * - Movement: the arm goes up a little before it comes down, and the cards leave only then; all start and stop slowly;
 *   those that change places go past each other in bows. The last ones land together, and people wave from their desks.
 * - Light: the board is the brightest; while the cards turn, the one that turns is, in the colour of its team.
 * - Camera: it does not move.
 * - Sound: the arm, a roll on the drum as long as they move, nothing at all just before the first one turns, a small
 *   lamp for each, one knock when all sit.
 */
export const MIX = {
  /** The arm: up a little, down, and slowly back. */
  arm: { up: 0.1, down: 0.3, back: 0.9 },
  leaves: 0.2, leavesFor: 0.16, flight: 0.44,
  /** Twice they change places. */
  swaps: 0.82, swap: 0.33,
  /** The roll of the drum is over, and nothing is heard. */
  quiet: 1.5,
  turns: 1.66, turnsFor: 0.52, flip: 0.2,
  goes: 2.44, goesFor: 0.14, home: 0.4,
  end: 3,
} as const;

/** The places of the board, the middle one first. */
export const FROM_THE_MIDDLE = Array.from({ length: 25 }, (_, i) => i).sort((a, b) => far(a) - far(b) || a - b);
function far(i: number): number {
  return Math.abs((i % 5) - 2) + 2 * Math.abs(Math.floor(i / 5) - 2);
}

/** The middle of a card, and how large it is. */
export interface Spot extends Point { readonly k: number }
export interface Mixed {
  readonly id: Id;
  readonly team: Team | null;
  /** Where they were, and where they are going to sit; null: they stay on the board. */
  readonly from: Spot | null;
  readonly to: Spot | null;
  /** Places on the board: first, after one change, after the other. */
  readonly slots: readonly [number, number, number];
  /** 0..1: when it leaves its tower, and when it turns. */
  readonly first: number;
  readonly turn: number;
}
export const slotAt = (slot: number): Spot => { const { x, y } = cardAt(slot); return { x, y: y + CARD.h / 2, k: 1 }; };

/** Whoever stands on the board already comes first in `people`: they are where they have been. `seed`: the same on every screen. */
export function mixing(people: readonly Pick<Mixed, 'id' | 'team' | 'from' | 'to'>[], seed: number): readonly Mixed[] {
  const all = people.slice(0, FROM_THE_MIDDLE.length);
  const n = all.length;
  const roll = createRng(seed);
  // Every one of them moves each time: along a ring in an order of chance
  const change = (): ((at: number) => number) => {
    const ring = shuffled(roll, all.map((_, i) => i));
    const next = new Map(ring.map((at, i) => [at, ring[(i + 1) % n]!]));
    return (at) => next.get(at)!;
  };
  const [one, two] = [change(), change()];
  const cards = all.map((p, i) => ({ ...p, slots: [i, one(i), two(one(i))].map((at) => FROM_THE_MIDDLE[at]!) as [number, number, number], first: n > 1 ? i / (n - 1) : 0 }));
  // They turn as one reads
  const order = cards.map((c) => c.slots[2]).sort((a, b) => a - b);
  return cards.map((c) => ({ ...c, turn: n > 1 ? order.indexOf(c.slots[2]) / (n - 1) : 0 }));
}

export const leftAt = (c: Mixed): number => MIX.leaves + c.first * MIX.leavesFor;
export const turnAt = (c: Mixed): number => MIX.turns + c.turn * MIX.turnsFor;
export const landsAt = (c: Mixed): number => MIX.goes + c.turn * MIX.goesFor + MIX.home;

/** `s` 0..1 of the way from one to the other, over a bow so high. */
function bow(a: Spot, b: Spot, s: number, high: number): Spot {
  return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s - Math.sin(Math.PI * s) * high, k: a.k + (b.k - a.k) * s };
}
/** Where the card is, or null while it is none: still, or again, somebody at a desk. `turned` 0..1. */
export function cardOn(c: Mixed, t: number): (Spot & { readonly turned: number }) | null {
  if (c.from && t < leftAt(c)) return null;
  const turned = c.team ? Math.min(1, Math.max(0, (t - turnAt(c)) / MIX.flip)) : 0;
  const [a, b, d] = c.slots.map(slotAt) as [Spot, Spot, Spot];
  const flown = c.from ? (t - leftAt(c)) / MIX.flight : 1;
  if (flown < 1) return { ...bow(c.from!, a, smooth(flown), 46), turned };
  if (t < MIX.swaps) return { ...a, turned };
  const side = c.slots[0] % 2 ? 1 : -1;
  if (t < MIX.swaps + MIX.swap) return { ...bow(a, b, smooth((t - MIX.swaps) / MIX.swap), 34 * side), turned };
  if (t < MIX.swaps + 2 * MIX.swap) return { ...bow(b, d, smooth((t - MIX.swaps - MIX.swap) / MIX.swap), -34 * side), turned };
  if (!c.to) return { ...d, turned };
  const home = (t - landsAt(c) + MIX.home) / MIX.home;
  if (home >= 1) return null;
  return { ...bow(d, c.to, smooth(home), 40), turned };
}
/** How far down the arm is: a little below 0 when it is raised, 1 at the bottom. */
export function armOf(t: number): number {
  const { up, down, back } = MIX.arm;
  if (t < up) return -0.12 * smooth(t / up);
  if (t < down) return -0.12 + 1.12 * easeOut((t - up) / (down - up));
  return 1 - smooth((t - down - 0.1) / (back - down - 0.1));
}
