import { ACTIONS, type Action, type ConditionKind, type Perk, type Point } from '../engine';
import { isPlayerId, MAX_FORMER_IDS } from '../meta/buildings';
import { cleanName, MAX_NAME_LENGTH } from '../meta/challenge';
import { toLook, type Look } from '../meta/look';
import { isWearCode } from '../meta/wardrobe';
import type { Place } from './building';
import { LOOT, THINGS, type Loose, type Loot, type Supply, type Thing, type Tool } from './things';
import { PRANKS, type PrankKind, type Trace, type VerdictKind } from './cat';
import { TEAM } from './config';
import type { FlagSign } from './flag';
import type { RoofStage } from './roof';
import type { GazetteStat } from '../content/gazette';
import { readLift, type LiftNow, type LiftSetting } from './lift';
import type { Twist } from './week';
import type { TitleId } from './word-titles';
import type { Farewell, Notice, TeamTitle } from './words';

export const MAX_BUILDING_LENGTH = 24;

/**
 * Cleans the name of a building by the rules for nicknames, which only know short names:
 * so it goes through them in pieces, word by word.
 */
export function cleanBuilding(raw: string): string {
  const words = raw.normalize('NFC').split(/\s+/).map((word) => {
    const letters = [...word];
    let clean = '';
    for (let i = 0; i < letters.length; i += MAX_NAME_LENGTH) clean += cleanName(letters.slice(i, i + MAX_NAME_LENGTH).join(''));
    return clean;
  });
  return [...words.filter((w) => w !== '').join(' ')].slice(0, MAX_BUILDING_LENGTH).join('').trim();
}

/**
 * What travels between a client and the room, as JSON text. docs/team-protocol.md explains
 * it. Raise the version whenever an older client would misunderstand something: it is then
 * told to reload.
 */
export const PROTOCOL = 12;

/** Sent and answered by the connection itself, without waking the room. See the document. */
export const PING = 'p';
export const PONG = 'q';

export const EMOTES = ['ok', 'help', 'coffee', 'laugh', 'hoot'] as const;
/** The first four are the players' signals, the last one belongs to the owls. */
export type Sign = (typeof EMOTES)[number];
/**
 * The same as the picture of the floors knows them: it still draws the last one as a cat's. session.ts turns
 * its `meow` into a hoot on the way out, wire.ts a hoot into a `meow` on the way in. Goes with the first owl drawn.
 */
export type Emote = Exclude<Sign, 'hoot'> | 'meow';
export const toSign = (k: Emote | Sign): Sign => (k === 'meow' ? 'hoot' : k);
export const toEmote = (k: Emote | Sign): Emote => (k === 'hoot' ? 'meow' : k);

// --- From the client -----------------------------------------------------------

/**
 * How somebody looks to the others. All of it is their own word: the room passes it on after a
 * look at its shape, and never asks who has earned what.
 */
export interface Appearance {
  readonly look: Look;
  /** Code of what they wear (meta/wardrobe.ts); left out by whoever has chosen nothing. */
  readonly wear?: string;
  readonly card?: Card;
}

/** Numbers from somebody's own profile, for the card behind their name. */
export interface Card {
  /** Team nights played, those that ended with the whole building, and badges. */
  readonly games: number;
  readonly full: number;
  readonly badges: number;
}
const MAX_ON_CARD = 9999;

export type ClientMessage =
  /** Always first. `key` is the one from an earlier `welcome`, to come back as the same person. */
  | { readonly t: 'hello'; readonly v: number; readonly name: string; readonly watch: boolean; readonly key: string | null; /** Does not want to be the hidden cat. */ readonly shy?: boolean; /** The secret id of the profile (meta/profile.ts): the building keeps the numbers by it. The others never hear it. */ readonly who?: string; /** Ids it had before two records became one, as secret as that one: what was theirs is still this player's. */ readonly former?: readonly string[] } & Appearance
  /** Only while walking, at most 8 times a second, and once more with `w` false when stopping. */
  | { readonly t: 'move'; readonly x: number; readonly y: number; readonly w: boolean }
  /** `early`: before the fact of the alarm was on their screen. Their own word, good for a few more points and nothing else. */
  | { readonly t: 'act'; readonly id: number; readonly a: Action; readonly early?: true }
  /** Takes the elevator to a floor or to the basement. An owl is there at once. */
  | { readonly t: 'ride'; readonly to: Place }
  | { readonly t: 'emote'; readonly k: Emote | Sign }
  /** Not read any more (votes are taken on foot, owls do not purr): here until the views stop sending them. */
  | { readonly t: 'purr'; readonly on: boolean }
  | { readonly t: 'vote'; readonly n: number }
  | { readonly t: 'accuse'; readonly who: number }
  /** On the way to somebody, or 0 for nobody any more: only then does anything change hands. */
  | { readonly t: 'meet'; readonly id: number }
  /** Puts down what is in the hands, or gets off the chair, right here. */
  | { readonly t: 'put' }
  /** Once more on the intercom of the lobby, by whoever stands at it: another co-worker. */
  | { readonly t: 'buzz' }
  /** Onto the vacuum cleaner of the lobby, by whoever is next to it, or down again. */
  | { readonly t: 'hop'; readonly on: boolean }
  /** The hidden cat has stood still at a prank spot for long enough; `station` only for fur. */
  | { readonly t: 'prank'; readonly k: PrankKind; readonly station: string | null }
  /** The hidden cat, with a guest on its floor, has stood still next to something a guest could take: it is gone, and who was it? */
  | { readonly t: 'hide'; readonly thing: Loot }
  /** Does not want to be the hidden cat. */
  | { readonly t: 'shy'; readonly on: boolean }
  /** Hangs the own tag over a door of the lobby. */
  | { readonly t: 'seat'; readonly to: number }
  /** The lever that mixes the floors: from whoever may press the button of the lift. */
  | { readonly t: 'mix' }
  | { readonly t: 'look' } & Appearance
  /** Watch the next game as an owl, or play in it. */
  | { readonly t: 'role'; readonly watch: boolean }
  /** The button of the lift: it counts down, and pressed again it does not. From whoever may start; from anybody at the doors while `open`. */
  | { readonly t: 'call'; /** What is wanted, so that two presses at the same moment do not undo each other. */ readonly on: boolean }
  /** On the roof: our dart, at somebody. Again while it lasts: it flies on to somebody else. */
  | { readonly t: 'throw'; readonly at: number }
  /** On the way out to the studio, by oneself: nobody keeps a place for them down here. */
  | { readonly t: 'up' }
  // Host only:
  /** What the lift is set to: which game, and what can be set about it. */
  | ({ readonly t: 'dial' } & LiftSetting)
  /** After the end: everybody back to the lobby. */
  | { readonly t: 'again' }
  /** After the end, when a vote about the flag is due: everybody is on the roof already, so it is held right there. */
  | { readonly t: 'roof' }
  /** Only in the lobby: whether there are hidden cats in the next game, and whether guests may loot. */
  | { readonly t: 'cats'; readonly on: boolean }
  | { readonly t: 'loot'; readonly on: boolean }
  /** Ends the running round for everybody. Only from whoever started it. */
  | { readonly t: 'finish' }
  /** Only in the lobby: co-workers fill the building up to this many people, one of `TEAM.bots.sizes`; 0 sends them home. */
  | { readonly t: 'crew'; readonly n: number }
  /** Sends somebody out of this room for good. */
  | { readonly t: 'kick'; readonly id: number }
  // Between two rounds, for everybody: the season's table and the guest book
  | { readonly t: 'season' }
  | { readonly t: 'book' }
  /** That is me: from somebody the building does not know, with a number of `names` in the guest book. It gives them the name and the numbers, never the building. */
  | { readonly t: 'claim'; readonly n: number }
  /** No, it was not. On the same evening. */
  | { readonly t: 'unclaim' }
  // Between two rounds, only from the owner of the building:
  /** An empty name brings back the one the building came with. */
  | { readonly t: 'building'; readonly name: string }
  /** Closes the season with this number, and never by accident the one after it. */
  | { readonly t: 'close'; readonly n: number }
  /** The building belongs to somebody else from now on: a person in the room, by their id. */
  | { readonly t: 'pass'; readonly id: number }
  /** Two people of the guest book, by their numbers there, are one. */
  | { readonly t: 'merge'; readonly a: number; readonly b: number }
  /** Deletes the building with everything in it. */
  | { readonly t: 'raze' };

export type Refused = 'broken' | 'version' | 'retired';
export type DecodedClient = { readonly ok: true; readonly message: ClientMessage } | { readonly ok: false; readonly why: Refused };

const BROKEN: DecodedClient = { ok: false, why: 'broken' };
const KEY = /^[\w-]{8,64}$/;

const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isCoordinate = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1000;
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

type Fields = Readonly<Record<string, unknown>>;

/** null for what is no card. */
export function readCard(value: unknown): Card | null {
  if (typeof value !== 'object' || value === null) return null;
  const { games, full, badges } = value as Fields;
  return isInt(games, 0, MAX_ON_CARD) && isInt(full, 0, games) && isInt(badges, 0, MAX_ON_CARD) ? { games, full, badges } : null;
}

/** The hoodie has to be one; anything odd about the rest only costs the rest. */
function readAppearance({ look, wear, card }: Fields): Appearance | null {
  const known = toLook(look);
  const numbers = readCard(card);
  return known && { look: known, ...(isWearCode(wear) ? { wear } : {}), ...(numbers ? { card: numbers } : {}) };
}

/** Only what could be an id, and no more than a profile keeps. */
function readFormer(value: unknown, who: string): { readonly former?: readonly string[] } {
  const ids = Array.isArray(value) ? value.filter((id): id is string => isPlayerId(id) && id !== who).slice(-MAX_FORMER_IDS) : [];
  return ids.length > 0 ? { former: ids } : {};
}

/** One reader per kind of message. Each builds a new object, so nothing unexpected gets through. */
const READERS: { readonly [T in ClientMessage['t']]: (f: Fields) => Extract<ClientMessage, { t: T }> | null } = {
  hello: ({ v, name, watch, key, shy, who, former, ...rest }) => {
    const seen = readAppearance(rest);
    if (!isInt(v, 0, 1e6) || typeof name !== 'string' || !seen || !isBool(watch)) return null;
    if (key !== null && (typeof key !== 'string' || !KEY.test(key))) return null;
    return { t: 'hello', v, name: cleanName(name), ...seen, watch, key, ...(shy === true ? { shy } : {}), ...(isPlayerId(who) ? { who, ...readFormer(former, who) } : {}) };
  },
  move: ({ x, y, w }) => (isCoordinate(x) && isCoordinate(y) && isBool(w) ? { t: 'move', x, y, w } : null),
  act: ({ id, a, early }) => {
    const action = ACTIONS.find((k) => k === a);
    return isInt(id, 1, 1e6) && action ? { t: 'act', id, a: action, ...(early === true ? { early } : {}) } : null;
  },
  ride: ({ to }) => (isInt(to, -2, TEAM.floors.length - 1) && to !== -1 ? { t: 'ride', to } : null),
  emote: ({ k }) => {
    const emote = EMOTES.find((e) => e === k);
    return emote ? { t: 'emote', k: emote } : null;
  },
  meet: ({ id }) => (isInt(id, 0, 1e6) ? { t: 'meet', id } : null),
  put: () => ({ t: 'put' }),
  buzz: () => ({ t: 'buzz' }),
  hop: ({ on }) => (isBool(on) ? { t: 'hop', on } : null),
  purr: () => null,
  vote: () => null,
  accuse: () => null,
  prank: ({ k, station }) => {
    const prank = PRANKS.find((p) => p === k);
    if (!prank || (prank === 'fur' ? typeof station !== 'string' || !/^[a-z-]{1,20}$/.test(station) : station !== null)) return null;
    return { t: 'prank', k: prank, station: station as string | null };
  },
  hide: ({ thing }) => {
    const known = LOOT.find((l) => l === thing);
    return known ? { t: 'hide', thing: known } : null;
  },
  shy: ({ on }) => (isBool(on) ? { t: 'shy', on } : null),
  cats: ({ on }) => (isBool(on) ? { t: 'cats', on } : null),
  loot: ({ on }) => (isBool(on) ? { t: 'loot', on } : null),
  finish: () => ({ t: 'finish' }),
  seat: ({ to }) => (isInt(to, 0, TEAM.floors.length - 1) ? { t: 'seat', to } : null),
  mix: () => ({ t: 'mix' }),
  look: (f) => {
    const seen = readAppearance(f);
    return seen && { t: 'look', ...seen };
  },
  role: ({ watch }) => (isBool(watch) ? { t: 'role', watch } : null),
  dial: (f) => {
    const setting = readLift(f);
    return setting && { t: 'dial', ...setting };
  },
  call: ({ on }) => (isBool(on) ? { t: 'call', on } : null),
  up: () => ({ t: 'up' }),
  again: () => ({ t: 'again' }),
  roof: () => ({ t: 'roof' }),
  throw: ({ at }) => (isInt(at, 1, 1e6) ? { t: 'throw', at } : null),
  building: ({ name }) => (typeof name === 'string' ? { t: 'building', name: cleanBuilding(name) } : null),
  crew: ({ n }) => (isInt(n, 0, TEAM.maxPlayers) && (n === 0 || TEAM.bots.sizes.some((size) => size === n)) ? { t: 'crew', n } : null),
  kick: ({ id }) => (isInt(id, 1, 1e6) ? { t: 'kick', id } : null),
  season: () => ({ t: 'season' }),
  book: () => ({ t: 'book' }),
  claim: ({ n }) => (isInt(n, 1, 1e9) ? { t: 'claim', n } : null),
  unclaim: () => ({ t: 'unclaim' }),
  close: ({ n }) => (isInt(n, 1, 1e6) ? { t: 'close', n } : null),
  pass: ({ id }) => (isInt(id, 1, 1e6) ? { t: 'pass', id } : null),
  merge: ({ a, b }) => (isInt(a, 1, 1e9) && isInt(b, 1, 1e9) && a !== b ? { t: 'merge', a, b } : null),
  raze: () => ({ t: 'raze' }),
};

const RETIRED: ReadonlySet<string> = new Set(['purr', 'vote', 'accuse']);

/** Reads what a client sent. Never throws, whatever it is: anybody can write to an open socket. */
export function decodeClient(data: unknown): DecodedClient {
  if (typeof data !== 'string' || data.length > TEAM.limits.messageLength) return BROKEN;
  try {
    const fields: unknown = JSON.parse(data);
    if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) return BROKEN;
    const { t, v } = fields as Fields;
    // Before anything else: a hello from another version may look different altogether.
    if (t === 'hello' && v !== PROTOCOL) return { ok: false, why: 'version' };
    if (typeof t !== 'string' || !Object.hasOwn(READERS, t)) return BROKEN;
    // Does nothing, but is no reason to send anybody away: buttons for it may still be on somebody's screen
    if (RETIRED.has(t)) return { ok: false, why: 'retired' };
    const message = READERS[t as ClientMessage['t']](fields as Fields);
    return message ? { ok: true, message } : BROKEN;
  } catch {
    return BROKEN;
  }
}

export const encodeClient = (message: ClientMessage): string => JSON.stringify(message);

// --- From the server -----------------------------------------------------------

/** All moments are on the room's clock, in milliseconds. Every timed message carries `now`. */
type Moment = number;

export interface PersonInfo extends Appearance {
  readonly id: number;
  /** Cleaned, but still a stranger's text: never render it as HTML. */
  readonly name: string;
  readonly watch: boolean;
  /** Index of their floor; null outside a game and for owls. */
  readonly home: number | null;
  /** The door their tag hangs over, during a round and after it; left out: nowhere. */
  readonly seat?: number;
  /** False: on a coffee break until the connection is back. */
  readonly here: boolean;
  /** From the last round in this building, if they were in it. */
  readonly title?: TeamTitle;
  /** The building is theirs. */
  readonly owner?: true;
  /** The flag on the clock tower is theirs: they have a small one with them. */
  readonly flag?: true;
  /** The mirror holds their face for this evening (mirror.ts): they cannot choose another one in this building. */
  readonly held?: true;
  /** Nobody real: one of the co-workers. */
  readonly bot?: true;
  /** A co-worker on the way to the lift: still to be seen, but no player any more. */
  readonly leaving?: true;
}

/** When the lever was pulled, and by whom. */
export interface Mix { readonly n: number; readonly at: Moment; readonly by: number }

/** An open alarm as a client may know it. As long as it is open the right answer stays on the server, and so does whether the station bluffs. */
export interface AlarmInfo {
  readonly id: number;
  readonly station: string;
  /** What the station says about it, not to be trusted, and the action that sounds like; null when it tells nothing. */
  readonly say: string | null;
  readonly sounds: Action | null;
  /** What there is to see. Always true. */
  readonly text: string;
  /** The part to highlight, only where highlighting is on. */
  readonly clue: readonly [number, number] | null;
  readonly chain: boolean;
  /** Cannot be fixed with empty hands: whoever answers has to hold this. */
  readonly needs?: Supply;
  /** Of an alarm that needs a thing: somebody stands there and props it up, so its time runs slowly. */
  readonly held?: true;
  readonly ends: Moment;
  readonly lasts: number;
}

/** Bits of the last number in a `Dot`. */
export const DOT = {
  walking: 1,
  /** Their coffee is brewing; `waiting` for the machine otherwise. */
  brewing: 2,
  waiting: 4,
  /** Holds a part of the chain, or a switch. */
  holding: 8,
  /** An owl that has settled on a station and watches it. */
  perched: 16,
  /** Never set any more; the picture of the floors still asks. */
  purring: 0,
  away: 32,
  /** Has not taken a step since they were put here: nothing in the lobby minds them yet. */
  fresh: 128,
  /** Uses the megaphone. */
  speaking: 256,
  /** Sits on the chair. Their hands are free all the same. */
  riding: 512,
} as const;
/** What somebody holds is in the flags above these bits: a place in `THINGS` (things.ts). */
export const HANDS_SHIFT = 10;
export const handsOf = (flags: number): Thing | null => THINGS[flags >> HANDS_SHIFT] ?? null;

/** One figure in a room: id, x, y, energy 0..100, flags. */
export type Dot = readonly [id: number, x: number, y: number, energy: number, flags: number];

/** One floor in the strip that everybody always sees. */
export interface FloorBrief {
  /** Thousandths of a percent. */
  readonly meter: number;
  readonly score: number;
  readonly alive: boolean;
  /** Players on the floor right now, guests included, and how many of them are guests. */
  readonly heads: number;
  readonly guests: number;
  /** Calling for help until then; 0 when not. */
  readonly help: Moment;
  /** A chain is open until then; 0 when not. */
  readonly chain: Moment;
  /** So low that a mistake or two would put out the lights; nothing can be looted here. */
  readonly danger: boolean;
  /** Stations that ring, by their order in the setting, and how much of their time is gone, in quarters: 0 just now, 4 any moment. */
  readonly rings: readonly (readonly [station: number, quarters: number])[];
  /** Lamps of its streak. */
  readonly lamps: number;
  /**
   * Everybody who is there right now, owls too: where along the room they are, from 0 to 100 in steps of
   * `TEAM.briefStep`, and 1 for whoever stands at a station that rings. Nothing about hands, and nothing about
   * quiet stations: from outside the hidden cat looks like anybody who stands about.
   */
  readonly who: readonly (readonly [id: number, x: number, working: 0 | 1])[];
}

/** What lies and stands about on a floor. Sent whole, to the people there, whenever something of it changes. */
export interface Goods {
  /** Put down or fallen. */
  readonly loose: readonly Loose[];
  /** The floor's own tools, wherever they are. `by`: who has it in their hands or sits on it; `home`: it stands in its place. */
  readonly tools: readonly { readonly tool: Tool; readonly at: 'home' | 'carried' | 'away'; readonly by?: number; /** Of the thermos: cups left. */ readonly cups?: number; /** Of the spare fuse: used up tonight. */ readonly used?: true }[];
  /** Missing by now, as anybody can see. */
  readonly gone: readonly (Loot | Tool)[];
  /** Has the lock on it tonight. */
  readonly locked: Loot | Tool | null;
  /** The heavy clock hangs on the wall and runs until then; 0 while it does not. */
  readonly hung: Moment;
  /** No coffee until then. */
  readonly dry: Moment;
}

/** For the small print of the gazette: the last tool a floor has chosen, one that was carried off, and who got away with what. */
export interface RoundNews {
  readonly chosen?: { readonly floor: number; readonly tool: Tool };
  readonly stolen?: Tool;
  readonly looted?: { readonly by: number; readonly thing: Loot | Tool };
}

/** One stay of a guest on a floor, for the morning's count. */
export interface Visit {
  readonly who: number;
  readonly to: number;
  readonly helped: number;
  readonly loot?: Loot | Tool;
  /** They were thrown out, by whom, and whether they had it coming. */
  readonly out?: 'caught' | 'rude';
  readonly by?: number;
}

export interface BlackoutInfo {
  readonly ends: Moment;
  /** By floor: somebody stands at its switch, or nobody is left who could. */
  readonly held: readonly boolean[];
  /** All switches are held; the light comes back then if they stay. 0 when not. */
  readonly lit: Moment;
  /** Everybody down there: where along the room, like `who` of a floor, and the floor whose switch they hold, or -1. */
  readonly down: readonly (readonly [id: number, x: number, floor: number])[];
}

/** `rude`: somebody innocent was shown the door. `caught`: one of ours, elsewhere. `theft`: somebody got away with it. `guest`: a mistake of ours on `floor`. */
export const LOSSES = ['rude', 'caught', 'theft', 'guest', 'prank', 'blackout'] as const;
export interface Loss {
  readonly e: 'loss';
  readonly of: 'score' | 'meter';
  readonly n: number;
  readonly why: (typeof LOSSES)[number];
  /** In the room, always; and what stands there, or the floor it happened on, if that is to be known. */
  readonly x: number;
  readonly y: number;
  readonly station?: string;
  readonly thing?: Loot | Tool;
  readonly floor?: number;
}

export type RoomEvent =
  | { readonly e: 'open'; readonly alarm: AlarmInfo }
  /** `by` only for a right answer: whose mistake it was is nobody's business. */
  | { readonly e: 'close'; readonly id: number; readonly station: string; readonly how: 'correct' | 'wrong' | 'needless' | 'timeout'; readonly points: number; readonly cost: number; readonly by: number | null; /** What the station says when nobody came. */ readonly says?: string }
  | { readonly e: 'chain'; readonly is: 'open' | 'solved' | 'failed'; readonly title: string; readonly points: number }
  | { readonly e: 'hour'; readonly hour: number }
  | { readonly e: 'emote'; readonly by: number; /** On the wire a `Sign`; see `Emote`. */ readonly k: Emote }
  /** Coffee is ready. */
  | { readonly e: 'rested'; readonly by: number }
  | { readonly e: 'fell'; readonly floor: number }
  /** The clock of an alarm is put right: somebody props the station up, or has just let go of it. */
  | { readonly e: 'ease'; readonly id: number; readonly ends: Moment; readonly held: boolean }
  /** What a station lacked is in its holder: from now on this is an alarm like any other. */
  | { readonly e: 'fit'; readonly id: number; readonly station: string; readonly thing: Supply; readonly by: number }
  /** Points (`score`) or light (`meter`) have gone, why, and where to show it. Alarms and `lamps` say so themselves. */
  | Loss
  /** Somebody is on the way to somebody else with what is in their hands, as everybody can see. `to` null: not any more. */
  | { readonly e: 'coming'; readonly by: number; readonly to: number | null; readonly thing: Thing }
  /** To one person only: it does not work for them. `guest`: a tool of this floor; `full`: nobody here needs that cup. */
  | { readonly e: 'shut'; readonly thing: Thing; readonly why: 'guest' | 'full' }
  /** Nobody has done anything for a long time: the building falls asleep then. 0: somebody has. */
  | { readonly e: 'drowsy'; readonly ends: Moment }
  /** A thing has changed hands. `coffee`: they have drunk it. */
  | { readonly e: 'pass'; readonly by: number; readonly to: number; readonly thing: Thing }
  /** The streak: so many lamps are lit now. `by`: whose wrong answer has put them out. */
  | { readonly e: 'lamps'; readonly n: number; readonly by?: number }
  /** An owl turns its head: this station rings at `at`. */
  | { readonly e: 'owl'; readonly by: number; readonly station: string; readonly at: Moment }
  /** Something is not where it should be. Who has it is not said. */
  | { readonly e: 'gone'; readonly thing: Loot | Tool }
  /** A guest was thrown out: with somebody else's things, or for nothing. */
  | { readonly e: 'out'; readonly who: number; readonly by: number; readonly is: 'caught' | 'rude'; readonly thing?: Loot | Tool }
  /** Somebody on the chair has met the wall. */
  | { readonly e: 'bump'; readonly by: number }
  /** Somebody has been up to something here, a moment ago. Who is never said. */
  | { readonly e: 'trace'; readonly trace: Trace }
  /** `floor`: the light came back from there, with a spare fuse, and nobody had to stand in the basement. */
  | { readonly e: 'blackout'; readonly is: 'on' | 'solved' | 'missed'; readonly cost: number; readonly floor?: number };

/** The rules of tonight on one floor, for a client to walk and draw by. */
export interface NightRules {
  readonly speed: number;
  readonly tiredFactor: number;
  readonly reach: number;
  readonly drainSeconds: number;
  readonly restSeconds: number;
  readonly restBrokenUntil: number;
  readonly guide: boolean;
}

export interface MorningFloor {
  readonly meter: number;
  /** After what the morning brings back. */
  readonly next: number;
  readonly score: number;
  readonly alive: boolean;
}

export interface FinalFloor {
  /** 1 is the floor of the night; floors that are level share a rank. */
  readonly rank: number;
  /** Nights played and seen through to the morning. */
  readonly nights: number;
  /** Nights slept through because nobody of the crew was connected. They count for nothing. */
  readonly slept: number;
  readonly score: number;
  readonly meter: number;
  readonly alive: boolean;
}

export interface FinalPerson {
  readonly id: number;
  readonly name: string;
  readonly look: Look;
  readonly wear?: string;
  readonly home: number | null;
  readonly title: TeamTitle;
  /** What they did in the round. Not there for whoever did not play, nor from a server older than the gazette. */
  readonly numbers?: NightNumbers;
  /** One of the co-workers. */
  readonly bot?: true;
}

/** Sent to the player on their own; the rest of the building reads it in the gazette. */
export interface OwnNumbers {
  readonly solved: number;
  readonly wrong: number;
  readonly asGuest: number;
  readonly rides: number;
  readonly coffees: number;
  readonly chains: number;
  /** Right answers before there was a fact to see. Not from a server older than that. */
  readonly blind?: number;
}

/** Everything the gazette (gazette.ts) may write about a player. */
export interface NightNumbers extends OwnNumbers {
  readonly basement: number;
  readonly lastMoment: number;
  readonly emotes: number;
  /** Units of a room that is 100 wide, rounded. */
  readonly walked: number;
  /** Nights as the hidden cat, won and caught; nights with the right vote, and nights blamed for nothing. */
  readonly paws: number;
  readonly caught: number;
  readonly detective: number;
  readonly slandered: number;
  /** Things carried off from other floors; guests caught with one, or after it; times thrown out for nothing. */
  readonly loots: number;
  readonly grabs: number;
  readonly shamed: number;
  /** Cups brought to others, and walls met on the chair. */
  readonly brought: number;
  readonly bumps: number;
}

/** Somebody in a verdict. With everything needed to draw them: they may have been sent out since. */
export interface Named extends Omit<Appearance, 'card'> {
  readonly id: number;
  readonly name: string;
  readonly bot?: true;
}

/**
 * What became of somebody's own press. `needs`: the right thing is not in their hands. That costs nothing. `hold`: the right action on a part of the chain, which
 * they hold now. `late`: somebody else had already decided this alarm; that costs nothing.
 */
export interface Verdict {
  readonly r: 'right' | 'wrong' | 'late' | 'hold' | 'needs';
  /** What it cost the floor; only for `wrong`. */
  readonly cost?: number;
  /** Only for `wrong`: what would have been right, now that the alarm is closed. */
  readonly answer?: Action;
  /** Only for `right`. */
  readonly points?: number;
  /** `wrong`: they did what the station's words suggested. `right`: they did not, although it bluffed. */
  readonly bluff?: true;
  /** Only for `right`: before the fact was on their screen, by their own word. */
  readonly blind?: true;
  /** What the station says to that. */
  readonly says?: string;
}

/** Everything it takes to draw the team on the roof again. */
export interface Photo {
  readonly round: number;
  readonly day: number;
  readonly building: string;
  readonly floors: readonly FinalFloor[];
  readonly full: boolean;
  readonly asleep: boolean;
  readonly bonus: number;
  readonly solo?: true;
  /** Without their numbers. */
  readonly people: readonly FinalPerson[];
}

/** What the lobby shows of the building's past. */
export interface House {
  /** Whoever gets this owns the building. */
  readonly mine: boolean;
  /** The building does not know whoever gets this: they may find themselves in the guest book (`book`, then `claim`). */
  readonly stranger?: true;
  /** Number of the running season, and its first three so far. */
  readonly season: number;
  /** Enough has been played for it to be closed (`close`); left out before that. */
  readonly ripe?: true;
  readonly top: readonly (readonly [name: string, score: number])[];
  /** Over its whole life: rounds, those the whole building saw through, and different weeks. */
  readonly rounds: number;
  readonly full: number;
  readonly weeks: number;
  /** One per closed season, the latest last. More than one name when they were level. */
  readonly plaques: readonly { readonly n: number; readonly names: readonly string[] }[];
  /** The latest first. */
  readonly photos: readonly Photo[];
  /** Tonight's change to every round. */
  readonly twist: Twist;
  /** Whose flag flies on the clock tower; left out before the first vote. */
  readonly flag?: FlagSign;
  /** The next vote about it is due, and enough people are here. */
  readonly vote?: true;
}

/** One line of the season's table: a number for the person, their name, and the counts of record.ts in order. */
export type Row = readonly [
  n: number, name: string, rounds: number, full: number, solved: number, wrong: number, coffees: number, paws: number, caught: number, detective: number, slandered: number, short?: number, loots?: number, grabs?: number,
];
export interface SeasonTable {
  readonly n: number;
  readonly rows: readonly Row[];
}

/**
 * One line of the season's wall, for both games. `streak`: wins in a row, defeats below zero. `last`: the last ten games, the
 * latest last, `1` for a win and `0` for a defeat. `score`: of the nights (`scoreOf` in record.ts).
 */
export type WallRow = readonly [n: number, name: string, wins: number, losses: number, streak: number, last: string, score: number];
/** A title and who has it: one, or two. `n`: the number that has to be beaten. `line`: what stands next to it. `game`: the game of this season it changed hands in. */
export interface WallTitle {
  readonly title: TitleId;
  readonly who: readonly (readonly [n: number, name: string])[];
  readonly n: number;
  readonly line: string;
  readonly game: number;
}

/** What a closed season kept of the word game: its first three with wins and night points, and who had which title. */
export interface PastWords {
  /** `last`: wins among their own last games, which came before all wins; missing in the first days of the wall. */
  readonly top: readonly (readonly [name: string, wins: number, score: number, last?: number])[];
  readonly titles: readonly (readonly [title: TitleId, names: readonly string[]])[];
}

/** The vacuum cleaner of the lobby, once somebody has ridden it (robot.ts): who sits on it, or null since `since`, and where it was then. */
export interface Robot {
  readonly by: number | null;
  readonly since: Moment;
  readonly from: Point;
}

/** The little that the lobby has to count for everybody (lobby-fun.ts). All else follows from where people stand. */
export interface LobbyFun {
  /** Who has the phone, since when, and who had it before; null while it is at the reception. */
  readonly pager: { readonly by: number; readonly since: Moment; readonly from: number | null } | null;
  /** Left in the box, and who stands there with one in their hand. */
  readonly slices: number;
  readonly eating: readonly number[];
  /** When the cat brings the bell back; 0 while it is there. */
  readonly bell: Moment;
  /** Null: nobody has ridden it yet. Missing: a room from before one could, which would not know what a `hop` is. */
  readonly robot?: Robot | null;
}

export type ServerMessage =
  /** `building` is always sent; whoever comes in the middle of a game hears its name nowhere else. */
  | { readonly t: 'welcome'; readonly v: number; readonly now: Moment; readonly id: number; readonly key: string; readonly back: boolean; readonly building?: string; readonly house?: House; /** The room's clock runs this much slower than the one on the wall; only on a server for trying things out. */ readonly slow?: number }
  /** The same again after something in it has changed: a round is over, a season closed, the building changed hands. */
  | { readonly t: 'house'; readonly house: House }
  /** Answers `season`. The best first; `me`: the reader's own number. Closed seasons, the latest first. */
  | ({ readonly t: 'season'; readonly me: number | null; readonly past: readonly (SeasonTable & { readonly words?: PastWords })[]; /** The wall, as soon as the word game was played this season or anybody has a title: how many games, everybody in one table (then not in `rows` order: by wins), the titles with the latest change first. */ readonly games?: number; readonly table?: readonly WallRow[]; readonly titles?: readonly WallTitle[] } & SeasonTable)
  /** Answers `book`: everybody who has been here for a round, and on how many evenings. */
  | { readonly t: 'book'; readonly rows: readonly (readonly [n: number, name: string, visits: number])[]; /** Only for somebody the building does not know: everybody, whoever was here last first; `here`: that one is in the building now, and cannot be picked. */ readonly names?: readonly (readonly [n: number, name: string, evening: number, here?: true])[]; /** In answer to a `claim` that could not be. */ readonly refused?: true; /** Whose name the reader has pressed this evening; `unclaim` takes it back. */ readonly claimed?: number }
  | { readonly t: 'people'; readonly host: number; /** Who has pressed whose name last, and how many have this evening. */ readonly came?: { readonly name: string; readonly count: number }; /** While a round runs: who may end it for everybody. */ readonly ender?: number; readonly people: readonly PersonInfo[] }
  /** On arrival, and again whenever the name over the door changes. */
  | { readonly t: 'lobby'; readonly now: Moment; readonly building: string; /** Hidden cats in the next game. */ readonly cats: boolean; /** Guests may loot; on when left out. */ readonly loot?: boolean; /** What co-workers fill the building up to; 0 or left out: nobody has called any. */ readonly crew?: number; /** Somebody holds the support line, and nobody has picked up yet. */ readonly ringing?: boolean; /** What is on tonight. */ readonly twist?: Twist; readonly lift: LiftNow; /** Lifts, by the head count. */ readonly doors: number; /** The lever was pulled for the `n`th time. */ readonly mix?: Mix; /** Two rounds on the same floors already. */ readonly stale?: true }
  /**
   * The vote about the flag, all of it, whenever something of it changes. `me`: where the reader stands, who may be here with
   * another tab, too. `stand`: everybody, and what they are: `1` can have the flag, `2` has it, `0` is new here. `darts`: who
   * threw at whom, in the order they have landed. `judge`: decides between `tied`. `winner` and `flag`: whose it is from now on.
   * `away`: those of them who have no tab open right now.
   */
  | { readonly t: 'roof'; readonly now: Moment; readonly stage: Exclude<RoofStage, 'off'>; readonly ends: Moment; readonly me: number; readonly stand: readonly (readonly [id: number, is: 0 | 1 | 2])[]; readonly darts: readonly (readonly [by: number, at: number])[]; readonly tied?: readonly number[]; readonly judge?: number; readonly winner?: number; readonly flag?: FlagSign; readonly away?: readonly number[] }
  /** The lift goes up to the studio of the word game, with everybody: the page of that game is the next one. */
  | { readonly t: 'up' }
  /** The floors are settled (`home`), the doors are open until `ends`, and everybody walks to their own. */
  | { readonly t: 'draw'; readonly now: Moment; readonly ends: Moment; readonly floors: number }
  | {
      readonly t: 'night'; readonly now: Moment; readonly night: number; readonly of: number; readonly floors: number;
      readonly starts: Moment; readonly ends: Moment; readonly hourMs: number; readonly surprise: ConditionKind | null;
      /** There may be a hidden cat on your floor. That there is none tonight is not said. */
      readonly cats: boolean;
      /** Only to the cat itself: the pranks it has finished. */
      readonly pranks?: readonly PrankKind[];
      /** Who had the phone of the waiting room when the lifts closed. */
      readonly pager?: number;
    }
  /** Only to the cat: another prank is finished. The others see its trace a little later. */
  | { readonly t: 'pranks'; readonly done: readonly PrankKind[] }
  /** Everything about the place somebody has just come to. Snapshots go on from here. */
  | {
      readonly t: 'place'; readonly now: Moment; readonly at: Place; readonly x: number; readonly y: number;
      /** In the elevator: where to, and when it opens. */
      readonly to: Place | null; readonly opens: Moment;
      /** null where nobody keeps watch: lobby, basement, elevator, a fallen floor. */
      readonly rules: NightRules | null; readonly alarms: readonly AlarmInfo[];
      /** null where nobody keeps watch. */
      readonly goods: Goods | null;
      /** Always empty: the team has tools now. Here until the view stops asking. */
      readonly perks: readonly Perk[];
      /** Left behind here tonight. */
      readonly traces: readonly Trace[];
    }
  /** The regular heartbeat. Whatever is left out has not changed. */
  | {
      readonly t: 's'; readonly now: Moment; readonly at: Place; readonly p?: readonly Dot[]; readonly ev?: readonly RoomEvent[];
      readonly b?: readonly FloorBrief[]; readonly x?: BlackoutInfo | null; readonly g?: Goods;
    }
  | {
      readonly t: 'morning'; readonly now: Moment; readonly night: number; readonly of: number; readonly floors: readonly MorningFloor[];
      /** Always empty, like the perks of `place`. */
      readonly offer: readonly Perk[];
      /** Three things stand in the middle of the floor (`OFFER_SPOTS`); the floor takes the one most people stand at. */
      readonly tools: readonly Tool[];
      /** Who was where last night, and what for. */
      readonly visits: readonly Visit[];
      readonly voteEnds: Moment; readonly next: Moment; readonly surprise: ConditionKind | null;
      /** On your floor "Who was the cat?" comes first: ballots until `ends`, the verdict until `shows`, then the perks. */
      readonly trial?: { readonly ends: Moment; readonly shows: Moment };
      /** No night follows: at `next` everybody goes up to the roof. */
      readonly last?: true;
    }
  /** The timetable of your morning has moved: everybody had made up their mind. */
  | { readonly t: 'clock'; readonly now: Moment; readonly trial?: { readonly ends: Moment; readonly shows: Moment }; readonly voteEnds: Moment; readonly next: Moment }
  /**
   * The vote about the cat on your floor: who is on the list, and who stands with whom right now, as everybody can
   * see. `stands`: whoever has taken a side, and the person they stand next to; 0: at the coffee machine, for "no cat".
   */
  | { readonly t: 'ballot'; readonly suspects: readonly number[]; readonly stands: readonly (readonly [who: number, by: number])[]; readonly cast: number; readonly mine: number | null }
  /** To the floor it is about. `counts`: ballots by person, 0 for "no cat". `worth`: what it did to the meter. */
  | { readonly t: 'verdict'; readonly k: VerdictKind; readonly accused: Named | null; readonly cat: Named | null; readonly counts: readonly (readonly [who: number, n: number])[]; readonly worth: number; /** For the floor's score. */ readonly points: number; /** The trace of the night was the office's own cat's: this one. */ readonly resident: 'cup' | 'fur' | null }
  /** How the vote on your floor stands; `won` once it is settled. */
  | { readonly t: 'votes'; readonly counts: readonly number[]; readonly won: number | null }
  /** `asleep`: nobody did anything any more, so the game ended early. `round`: how many rounds this building has seen in its whole life, this one included.
   * For the gazette: `lit`, the light came back in time after the fuse; `last`, what its previous issue wrote about. */
  | { readonly t: 'end'; readonly building: string; /** Number of the day it ended on, the same for everybody. */ readonly day?: number; readonly round?: number; readonly lit?: boolean; readonly last?: readonly GazetteStat[]; /** Who went through the round with the phone of the waiting room. */ readonly pager?: number; readonly full: boolean; readonly asleep: boolean; /** Only one real person played: nothing of it goes into the season. */ readonly solo?: true; /** Whoever had started it has ended it early. */ readonly cut?: { readonly by: string }; /** From then on anybody may take everybody down (`again`), and not only the host. */ readonly opens?: Moment; readonly news?: RoundNews; readonly bonus: number; readonly floors: readonly FinalFloor[]; readonly people: readonly FinalPerson[] }
  /** On arrival in the lobby, and whenever something of it changes. */
  | ({ readonly t: 'fun'; readonly now: Moment } & LobbyFun)
  | { readonly t: 'own'; readonly numbers: OwnNumbers }
  | { readonly t: 'note'; readonly k: Notice }
  /** To whoever sent an `act` and nobody else. A press out of reach, or for nothing, gets none. */
  | ({ readonly t: 'answer'; readonly id: number } & Verdict)
  /** The last message on a connection. `version`: reload the page. */
  | { readonly t: 'bye'; readonly why: Farewell };

const SERVER_KINDS: { readonly [T in ServerMessage['t']]: true } = {
  welcome: true, people: true, lobby: true, draw: true, night: true, place: true, s: true, morning: true, votes: true,
  end: true, own: true, pranks: true, ballot: true, clock: true, verdict: true, note: true, answer: true, bye: true, house: true, season: true, book: true, fun: true, up: true, roof: true,
};

export const encodeServer = (message: ServerMessage): string => JSON.stringify(message);

/**
 * Reads what the server sent; null for anything else. It only checks the kind: a client
 * talks to one server whose address is built into the game, so its fields are trusted.
 */
export function decodeServer(data: unknown): ServerMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const message: unknown = JSON.parse(data);
    if (typeof message !== 'object' || message === null) return null;
    const { t } = message as Fields;
    return typeof t === 'string' && Object.hasOwn(SERVER_KINDS, t) ? (message as ServerMessage) : null;
  } catch {
    return null;
  }
}

