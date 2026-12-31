import { isPlayerId, MAX_FORMER_IDS } from '../meta/buildings';
import { cleanName } from '../meta/challenge';
import { toLook, type Look } from '../meta/look';
import { isWearCode } from '../meta/wardrobe';
import { PACES, WORD_GAME, WORD_ROOM, type Pace } from './config';
import { CARDS, isStroke, type Action, type Game, type Id, type Target, type Team } from './rules';
import type { View } from './view';

/** What travels between a client and the room of the word game, as JSON text: docs/word-protocol.md. Raise it when an older client would misunderstand something. */
export const WORD_PROTOCOL = 4;

/** A sign of life and its answer. No JSON. */
export const PING = 'p';
export const PONG = 'q';

/** Where somebody sits in the next game. Null: has not chosen yet, which the lever does for them. */
export type Seat = Team | 'owl' | null;

export interface Hello {
  readonly t: 'hello';
  readonly v: number;
  readonly name: string;
  readonly look: Look;
  /** Code of what they wear (meta/wardrobe.ts). */
  readonly wear?: string;
  /** The one from an earlier `welcome`, to come back as the same person. */
  readonly key: string | null;
  /** The secret id of the profile (meta/profile.ts), and those it had before: the building keeps the numbers by it. Nobody ever hears it. */
  readonly who?: string;
  readonly former?: readonly string[];
  /** A script for trying things out: it counts for nothing. Believed on one's own machine alone. */
  readonly bot?: true;
}
/** An action of the rules under its own name; `t` is its `type`. */
type Move<A extends Action = Action> = A extends Action ? { readonly t: A['type'] } & Omit<A, 'type'> : never;
export type ClientMessage =
  | Hello
  // Between two games:
  | { readonly t: 'seat'; readonly to: Exclude<Seat, null> }
  /** The lever: everybody but the owls into two teams that have sat together least. For the host, like `start`. */
  | { readonly t: 'mix' }
  /** Whoever holds the microphone gives it to somebody of their team, or hangs it up again with 0. */
  | { readonly t: 'hand'; readonly to: Id }
  /** The die next to one's own microphone. */
  | { readonly t: 'die' }
  | { readonly t: 'start' }
  /** A sand glass for the next games, or none. For whoever may start. */
  | { readonly t: 'pace'; readonly pace: Pace | null }
  /** At any time, from whoever only watches: the sign lights up and all the owls clap. */
  | { readonly t: 'clap' }
  /** While a game is on the board, also when it is over: the ready paper instead of the one for this opening. For the host alone. */
  | { readonly t: 'tear'; readonly opening: number }
  /** At any time: that is me, by a number of `names`. Only from somebody the building does not know. */
  | { readonly t: 'claim'; readonly n: number }
  /** No, it was not. On the same evening. */
  | { readonly t: 'unclaim' }
  // In a game. `mic` works between two games as well
  | Move;

type Fields = Readonly<Record<string, unknown>>;
const KEY = /^[\w-]{8,64}$/;
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isCard = (v: unknown): v is number => isInt(v, 0, CARDS - 1);
const isTarget = (v: unknown): v is Target => v === 'bell' || isCard(v);
const isTeam = (v: unknown): v is Team => v === 'blue' || v === 'red';

/**
 * One word in capitals: Latin letters with a hyphen inside, for other alphabets have letters that look like ours and are not.
 * `a^` is the "â" of whoever cannot find it. Null for anything else.
 */
export function cleanClue(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 2 * WORD_ROOM.clueLetters) return null;
  const word = raw.replace(/\^/g, '\u0302').normalize('NFC').toLocaleUpperCase('tr');
  return [...word].length <= WORD_ROOM.clueLetters && /^(?:(?=\p{L})\p{Script=Latin})+(?:-(?:(?=\p{L})\p{Script=Latin})+)*$/u.test(word) ? word : null;
}

function readFormer(value: unknown, who: string): { readonly former?: readonly string[] } {
  const ids = Array.isArray(value) ? value.filter((id): id is string => isPlayerId(id) && id !== who).slice(-MAX_FORMER_IDS) : [];
  return ids.length > 0 ? { former: ids } : {};
}

/** One reader per kind of message. Each builds a new object, so nothing unexpected gets through. */
const READERS: { readonly [T in ClientMessage['t']]: (f: Fields) => Extract<ClientMessage, { t: T }> | null } = {
  hello: ({ v, name, look, wear, key, who, former, bot }) => {
    const known = toLook(look);
    if (!isInt(v, 0, 1e6) || typeof name !== 'string' || !known || (key !== null && (typeof key !== 'string' || !KEY.test(key)))) return null;
    return { t: 'hello', v, name: cleanName(name), look: known, ...(isWearCode(wear) ? { wear } : {}), key, ...(isPlayerId(who) ? { who, ...readFormer(former, who) } : {}), ...(bot === true ? { bot } : {}) };
  },
  seat: ({ to }) => (isTeam(to) || to === 'owl' ? { t: 'seat', to } : null),
  mix: () => ({ t: 'mix' }),
  hand: ({ to }) => (isInt(to, 0, 1e9) ? { t: 'hand', to } : null),
  die: () => ({ t: 'die' }),
  start: () => ({ t: 'start' }),
  pace: ({ pace }) => {
    const known = PACES.find((p) => p === pace);
    return known || pace === null ? { t: 'pace', pace: known ?? null } : null;
  },
  clap: () => ({ t: 'clap' }),
  tear: ({ opening }) => (isInt(opening, 0, CARDS - 1) ? { t: 'tear', opening } : null),
  claim: ({ n }) => (isInt(n, 1, 1e9) ? { t: 'claim', n } : null),
  unclaim: () => ({ t: 'unclaim' }),
  clue: ({ word, number }) => {
    const clean = cleanClue(word);
    return clean && isInt(number, WORD_GAME.clue.least, WORD_GAME.clue.most) ? { t: 'clue', word: clean, number } : null;
  },
  dart: ({ on }) => (isTarget(on) ? { t: 'dart', on } : null),
  undart: ({ on }) => (isTarget(on) ? { t: 'undart', on } : null),
  open: ({ card }) => (isCard(card) ? { t: 'open', card } : null),
  pass: () => ({ t: 'pass' }),
  walk: ({ card }) => (isCard(card) ? { t: 'walk', card } : null),
  recall: () => ({ t: 'recall' }),
  duck: () => ({ t: 'duck' }),
  jab: () => ({ t: 'jab' }),
  rival: ({ card }) => (isCard(card) ? { t: 'rival', card } : null),
  mic: ({ team }) => (isTeam(team) ? { t: 'mic', team } : null),
  sit: ({ to }) => (isTeam(to) || to === 'owl' ? { t: 'sit', to } : null),
  pose: ({ pose }) => (isInt(pose, 0, WORD_GAME.poses - 1) ? { t: 'pose', pose } : null),
  wish: ({ fill }) => {
    const known = WORD_GAME.fills.find((f) => f === fill);
    return known ? { t: 'wish', fill: known } : null;
  },
  unwish: () => ({ t: 'unwish' }),
  pencil: () => ({ t: 'pencil' }),
  // As a whole or not at all
  stroke: ({ points }) => (isStroke(points) ? { t: 'stroke', points: points.map(([x, y]) => [x, y] as const) } : null),
  drawn: () => ({ t: 'drawn' }),
  hold: ({ on }) => (isTarget(on) ? { t: 'hold', on } : null),
  unhold: () => ({ t: 'unhold' }),
};

export type Decoded = { readonly ok: true; readonly message: ClientMessage } | { readonly ok: false; readonly why: 'broken' | 'version' };
const BROKEN: Decoded = { ok: false, why: 'broken' };

/** Reads what a client sent. Never throws, whatever it is: anybody can write to an open socket. */
export function decodeClient(data: unknown): Decoded {
  if (typeof data !== 'string' || data.length > WORD_ROOM.messageLength) return BROKEN;
  try {
    const fields: unknown = JSON.parse(data);
    if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) return BROKEN;
    const { t, v } = fields as Fields;
    if (t === 'hello' && v !== WORD_PROTOCOL) return { ok: false, why: 'version' };
    if (typeof t !== 'string' || !Object.hasOwn(READERS, t)) return BROKEN;
    const message = READERS[t as ClientMessage['t']](fields as Fields);
    return message ? { ok: true, message } : BROKEN;
  } catch {
    return BROKEN;
  }
}
export const encodeClient = (message: ClientMessage): string => JSON.stringify(message);

// --- From the server. Moments are milliseconds on the room's clock; every timed message carries `now`

export interface PersonInfo {
  readonly id: Id;
  /** Cleaned, but still a stranger's text: never render it as HTML. */
  readonly name: string;
  readonly look: Look;
  readonly wear?: string;
  readonly seat: Seat;
  readonly here: boolean;
  /** Has told this evening: for a hint of light on the others, and nothing else. */
  readonly told: boolean;
}
export interface Played {
  /** Null: broken off. */
  readonly winner: Team | null;
  readonly why: NonNullable<Game['over']>['why'];
  readonly rival: Team | null;
  readonly ms: number;
}
/** The same for everybody. */
export interface RoomInfo {
  /** `end`: like waiting, with the last game still on the board. Once the lever is pulled the board is empty, and it is `waiting` again. */
  readonly phase: 'waiting' | 'game' | 'end';
  readonly people: readonly PersonInfo[];
  /** Who holds the microphones for the next game. */
  readonly mics: Readonly<Record<Team, Id | null>>;
  /** Whether a game could start: two teams that fit, or a small one alone, and nobody's microphone hangs. */
  readonly ready: boolean;
  /** Who may pull the lever and start: whoever came first of those who are here. */
  readonly host: Id | null;
  /** They have let it wait: everybody who sits may as well. */
  readonly open: boolean;
  /** Who pulled the lever last, and how often it has been pulled: for the show. The seats are in `people` already. */
  readonly mix: { readonly by: Id; readonly count: number } | null;
  /** Every game of this evening, the latest last. */
  readonly played: readonly Played[];
  /** Wins in a row in this building's season, defeats below zero, for whoever is here and has any. */
  readonly streaks: Readonly<Record<Id, number>>;
  /** Who has picked their name from the list last, and how many have this evening. Their new name is in `people` already. */
  readonly came: { readonly id: Id; readonly name: string; readonly count: number } | null;
  /** The glass that stands on the stage: for the next game, and in a game the one it is played with. */
  readonly pace: Pace | null;
  /** Who has made the owls clap last, and how often anybody has this evening. */
  readonly clap: { readonly by: Id; readonly count: number } | null;
}
/** `version`: reload. `replaced`: open in another tab. `full`, `idle`, `too-much`: as they say. */
export type Farewell = 'version' | 'replaced' | 'full' | 'idle' | 'too-much';

export type ServerMessage =
  | { readonly t: 'welcome'; readonly v: number; readonly now: number; readonly id: Id; /** For the next hello, and for nobody else. */ readonly key: string; readonly back: boolean }
  | ({ readonly t: 'room' } & RoomInfo)
  /** Everything this person may know of a game: when it starts, and on arrival. */
  | { readonly t: 'game'; readonly now: number; readonly view: View }
  /** What has changed in it since. Every field is whole: `Object.assign(view, set)`. */
  | { readonly t: 'g'; readonly now: number; readonly set: Partial<View> }
  /**
   * To one person: names of the building they may be, for whoever it does not know; whoever was here last comes first, and
   * nobody who is here is among them. Empty as soon as they are somebody. `claimed`: whose name they have picked this evening.
   */
  | { readonly t: 'names'; readonly rows: readonly (readonly [n: number, name: string, evening: number])[]; readonly claimed?: number }
  /** To the sender alone: that did nothing. Never why. */
  | { readonly t: 'no' }
  /** The last message on a connection. */
  | { readonly t: 'bye'; readonly why: Farewell };

const SERVER_KINDS: ReadonlySet<unknown> = new Set(['welcome', 'room', 'game', 'g', 'names', 'no', 'bye'] satisfies ServerMessage['t'][]);
export const encodeServer = (message: ServerMessage): string => JSON.stringify(message);
/** Null for what is none. A client trusts the fields: its server's address is built into the game. */
export function decodeServer(data: unknown): ServerMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const message: unknown = JSON.parse(data);
    return typeof message === 'object' && message !== null && SERVER_KINDS.has((message as Fields)['t']) ? (message as ServerMessage) : null;
  } catch {
    return null;
  }
}
