import type { Look } from '../meta/look';
import type { Place } from './building';
import type { Card, NightNumbers, OwnNumbers } from './protocol';
import type { Loot, Thing, Tool } from './things';
import { STANDING, type Roll } from './things';
import type { TeamTitle } from './words';

/** What a player did in one game, for the title, their own numbers and the gazette. */
export interface Stats {
  solved: number;
  asGuest: number;
  wrong: number;
  lastMoment: number;
  /** Right answers before the fact was on their screen, by their own word. */
  blind: number;
  /** Milliseconds that were left, over all right answers. */
  spareMs: number;
  chains: number;
  rides: number;
  /** Times they stood at the switch when the light came back, or almost. */
  basement: number;
  queuedMs: number;
  coffees: number;
  emotes: number;
  walked: number;
  /** Nights as the hidden cat: won, and caught. */
  paws: number;
  caught: number;
  /** Nights with the right vote in the morning, and nights blamed for nothing. */
  detective: number;
  slandered: number;
  /** Things carried off from other floors, guests caught, times thrown out for nothing, cups brought to others, walls met on the chair. */
  loots: number;
  grabs: number;
  shamed: number;
  brought: number;
  bumps: number;
  /** Times they got out of the lift on somebody else's floor. */
  visits: number;
}

export const noStats = (): Stats => ({
  solved: 0, asGuest: 0, wrong: 0, lastMoment: 0, blind: 0, spareMs: 0, chains: 0, rides: 0, basement: 0, queuedMs: 0, coffees: 0, emotes: 0, walked: 0,
  paws: 0, caught: 0, detective: 0, slandered: 0, loots: 0, grabs: 0, shamed: 0, brought: 0, bumps: 0, visits: 0,
});

/** What everybody hears about somebody's game at its end. */
export const numbersOf = ({ solved, wrong, asGuest, rides, coffees, chains, basement, lastMoment, emotes, walked, paws, caught, detective, slandered, loots, grabs, shamed, brought, bumps }: Stats): NightNumbers =>
  ({ solved, wrong, asGuest, rides, coffees, chains, basement, lastMoment, emotes, walked: Math.round(walked), paws, caught, detective, slandered, loots, grabs, shamed, brought, bumps });

/** Somebody in the room: a player, or an owl who watches. */
export interface Person {
  readonly id: number;
  /** Proves on reconnecting that it is them. Never sent to anybody else. */
  readonly key: string;
  /** The id from their profile, for the building's record. Never sent to anybody. */
  who: string | null;
  /** Ids the same profile had before; just as secret. */
  former: readonly string[];
  name: string;
  /** What they called themselves before they picked a name from the list this evening. */
  called?: string;
  /** A co-worker: this many were called before it. null for real people. */
  readonly bot: number | null;
  look: Look;
  /** Code of what else they wear, and the numbers they came with. */
  wear: string | undefined;
  card: Card | undefined;
  /** From their last game in this room. */
  title: TeamTitle | undefined;
  /** An owl in this game. */
  watch: boolean;
  /** What they want to be in the next one. */
  watchNext: boolean;
  here: boolean;
  /** When the connection was lost; only means something while not here. */
  leftAt: number;
  /** Index of their floor during a game. */
  home: number | null;
  at: Place;
  ride: { readonly to: Place; readonly opens: number } | null;
  /** Where they took the elevator to the basement. */
  cameFrom: Place;
  x: number;
  y: number;
  walking: boolean;
  /** Since when they have not moved at all. */
  stillSince: number;
  /** Has not taken a step since they were put here. */
  fresh: boolean;
  /** When they set out for the studio of the word game; -Infinity for whoever has not. */
  goesUp: number;
  /** Last word about where they are. */
  movedAt: number;
  /** Distance they may cover right now; refills with time. */
  allowance: number;
  energy: number;
  /** What they carry, since when, and who has handed it to them. */
  hands: Thing | null;
  handsSince: number;
  gotFrom: number | null;
  /** Whom they are on the way to, by their own word, and since when: nothing changes hands by accident. */
  meets: { readonly id: number; readonly since: number } | null;
  /** Carried off from this floor, on its way to the lift. */
  loot: { readonly thing: Loot | Tool; readonly from: number } | null;
  /** Has had their one try tonight. */
  tried: boolean;
  /** Floors that have thrown them out tonight. */
  barred: number[];
  /** The lift has been called with something in the hands: where to, and when the doors shut. */
  leaving: { readonly to: Place; readonly at: number } | null;
  /** Sits on the chair, and how it rolls. */
  rides: boolean;
  roll: Roll;
  emotedAt: number;
  /** Whom they take for the cat, by where they stand; `NOBODY` for none, null for nobody in particular. */
  accuses: number | null;
  /** Has had their say since they last walked, and whom they stopped with. */
  hadSay: boolean;
  eyes: number | null;
  /** Does not want to be the cat. Nobody else is told. */
  shy: boolean;
  /** Has been the cat in this round. */
  wasCat: boolean;
  /** The door over which their tag hangs (doors.ts), also between two rounds; null: nowhere, and always for owls. */
  seat: number | null;
  /** Their floors in the rounds of this evening. */
  past: string;
  /** Last change of looks, role or building. */
  changedAt: number;
  stats: Stats;
  /** Their numbers in the game that just ended; null for owls. */
  own: OwnNumbers | null;
}

/** Hands and everything that hangs on them, as somebody comes to a floor in the evening. */
export const emptyHands = (now: number): Pick<Person, 'hands' | 'handsSince' | 'gotFrom' | 'loot' | 'tried' | 'leaving' | 'rides' | 'roll' | 'barred' | 'meets'> => ({ hands: null, handsSince: now, gotFrom: null, loot: null, tried: false, leaving: null, rides: false, roll: STANDING, barred: [], meets: null });
