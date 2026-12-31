import { WORD_GAME } from '../word-game/config';
import { FLAG, TEAM } from './config';

/**
 * The lift of the lobby is where a game is chosen and started.
 * Pure: who is there and what time it is go in, what the lift does next comes out. The room
 * (room.ts) says who may press what, and does what happens at zero.
 */
export const LIFT_GAMES = ['night', 'words', 'roof'] as const;
/** `roof`: no game, but the vote about the flag that ends an evening (roof.ts). */
export type LiftGame = (typeof LIFT_GAMES)[number];

export interface LiftSetting {
  readonly game: LiftGame;
  readonly nights: number;
}
export const NEW_LIFT: LiftSetting = { game: 'night', nights: TEAM.nights.usual };

/** Who is in the studio of the word game right now, and whether they are playing. */
export interface Studio {
  readonly n: number;
  readonly live: boolean;
}
export const NOBODY_UP: Studio = { n: 0, live: false };

/** What everybody in the lobby is told about it. */
export interface LiftNow extends LiftSetting {
  /** The moment it leaves; left out while nobody has called it. */
  readonly leaves?: number;
  /** Who has called it, and may think better of it. */
  readonly by?: number;
  /** Whoever may start has kept the others waiting: anybody at the doors may press the button now. */
  readonly open?: true;
  /** It has been a long sitting (`TEAM.sitting`): the next press of the button only says that it goes on. */
  readonly rest?: true;
  /** Left out while nobody is there. */
  readonly studio?: Studio;
  /** Games since the last vote about the flag, as many as it takes at most; `due`: the roof can be chosen. Left out: none, and it cannot. */
  readonly roof?: { readonly games: number; readonly due: boolean };
}

/** null for whatever is no setting, whoever sent or stored it. */
export function readLift(value: unknown): LiftSetting | null {
  if (typeof value !== 'object' || value === null) return null;
  const { game, nights } = value as Readonly<Record<string, unknown>>;
  const known = LIFT_GAMES.find((g) => g === game);
  const { min, max } = TEAM.nights;
  if (!known || typeof nights !== 'number' || !Number.isInteger(nights) || nights < min || nights > max) return null;
  return { game: known, nights };
}

/**
 * Fewer than this cannot start. A colleague is as good as anybody on a night shift, but plays no word game;
 * there one team is enough, against an imaginary rival. Up on the roof they have no darts.
 */
export const LEAST: Readonly<Record<LiftGame, number>> = { night: TEAM.minPlayers, words: WORD_GAME.team.least + 1, roof: FLAG.people };

/** Somebody who counts: here, and not an owl unless the game lets owls change their mind. */
export interface Rider {
  readonly bot: boolean;
  readonly watch: boolean;
}
export const ridersFor = <T extends Rider>(game: LiftGame, people: readonly T[]): readonly T[] => people.filter((p) => (game === 'night' ? !p.watch : !p.bot));

export const canLeave = (game: LiftGame, people: readonly Rider[]): boolean => {
  const riders = ridersFor(game, people);
  return riders.length >= LEAST[game] && riders.some((p) => !p.bot);
};

/** What runs by itself. */
export interface LiftClock {
  /** Counting down to this moment; null: nobody has called it. */
  readonly leaves: number | null;
  /** Since when it could leave, most are at the doors, and nobody has pressed. */
  readonly waitingSince: number | null;
}
export const STILL: LiftClock = { leaves: null, waitingSince: null };

export interface LiftSight {
  readonly now: number;
  readonly ready: boolean;
  /** Real people who play and do not have the button, and how many of those stand at the doors. */
  readonly others: number;
  readonly atDoors: number;
}

/** The very same clock when nothing has changed. */
export function stepLift(clock: LiftClock, { now, ready, others, atDoors }: LiftSight): LiftClock {
  // Somebody has left in the last second: nobody goes up alone
  const leaves = ready ? clock.leaves : null;
  const waits = ready && leaves === null && atDoors > others * TEAM.lift.standIn.share;
  const waitingSince = waits ? (clock.waitingSince ?? now) : null;
  return leaves === clock.leaves && waitingSince === clock.waitingSince ? clock : { leaves, waitingSince };
}

export const isOpen = ({ waitingSince }: LiftClock, now: number): boolean => waitingSince !== null && now - waitingSince >= TEAM.lift.standIn.afterMs;

/** Milliseconds until it does something by itself; null when only somebody can. */
export function untilLift({ leaves, waitingSince }: LiftClock, now: number): number | null {
  if (leaves !== null) return Math.max(0, leaves - now);
  if (waitingSince === null || isOpen({ leaves, waitingSince }, now)) return null;
  return waitingSince + TEAM.lift.standIn.afterMs - now;
}
